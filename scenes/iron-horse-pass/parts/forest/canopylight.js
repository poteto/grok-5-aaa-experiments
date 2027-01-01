/*bk:*/ import * as __bk from '../../core/eng/brisk-forest-kept.js';
/*kb*/ //
//
//
import { clamp, sat, ss } from './snoise.js';

const LIVE = { larch: 0.55, fir: 1, spruce: 1.05, pine: 0.8 };

function box(src, n, r) {
  const a = Float32Array.from(src),
    b = new Float32Array(n * n),
    w = 1 / (2 * r + 1);
  for (let p = 0; p < 2; p++) {
    for (let j = 0; j < n; j++) {
      let s = 0;
      const o = j * n;
      for (let i = -r; i <= r; i++) s += a[o + clamp(i, 0, n - 1)];
      for (let i = 0; i < n; i++) {
        b[o + i] = s * w;
        s += a[o + Math.min(n - 1, i + r + 1)] - a[o + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += b[clamp(j, 0, n - 1) * n + i];
      for (let j = 0; j < n; j++) {
        a[j * n + i] = s * w;
        s += b[Math.min(n - 1, j + r + 1) * n + i] - b[Math.max(0, j - r) * n + i];
      }
    }
  }
  return a;
}

/*bk:function%20build*/ function __bk_build /*kb*/(E, list, n, half) {
  const c = (2 * half) / n,
    N = n * n,
    T = E.T,
    sun = E.L.SUN_DIR;
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    dx = sun[0] / hl,
    dz = sun[2] / hl,
    rise = Math.max(0.2, sun[1] / hl);
  const G = new Float32Array(N),
    top = new Float32Array(N),
    base = new Float32Array(N),
    lai = new Float32Array(N),
    gold = new Float32Array(N),
    area = new Float32Array(N);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      G[k] = top[k] = T.heightAt(-half + (i + 0.5) * c, -half + (j + 0.5) * c);
      base[k] = 1e9;
    }
  for (const t of list) {
    const fx = (t.x + half) / c - 0.5,
      fz = (t.z + half) / c - 0.5,
      r = Math.max(t.r, c * 0.75),
      e = Math.ceil(r / c);
    if (fx < -e || fz < -e || fx > n + e || fz > n + e) continue;
    const scale = (t.r * t.r) / (r * r),
      ci = Math.round(fx),
      cj = Math.round(fz);
    for (let j = Math.max(0, cj - e); j <= Math.min(n - 1, cj + e); j++)
      for (let i = Math.max(0, ci - e); i <= Math.min(n - 1, ci + e); i++) {
        const d = (Math.hypot(i - fx, j - fz) * c) / r;
        if (d >= 1) continue;
        const k = j * n + i,
          w = (1 - d * d) * scale,
          y = t.y + t.h * (1 - 0.6 * d);
        lai[k] += w * t.l * 2;
        area[k] += w;
        if (t.g) gold[k] += w;
        if (y > top[k]) top[k] = y;
        const b = t.y + t.h * 0.25;
        if (b < base[k]) base[k] = b;
      }
  }
  //
  const sh = new Float32Array(N),
    steps = Math.min(40, Math.ceil(70 / c)),
    st = Math.max(c, 70 / 40);
  const ext = 0.5 * 0.7 * 0.35;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let tau = 0;
      const y0 = G[k] + 0.5;
      for (let s = 1; s <= steps; s++) {
        const d = s * st,
          a = Math.round(i + (dx * d) / c),
          b = Math.round(j + (dz * d) / c);
        if (a < 0 || b < 0 || a >= n || b >= n) break;
        const q = b * n + a,
          y = y0 + d * rise;
        if (d * rise > 45) break;
        if (y < top[q] && y > base[q] - 1) {
          tau += Math.min(6, lai[q]) * ext * st * 0.25;
          if (tau > 4) break;
        }
      }
      sh[k] = 1 - Math.exp(-tau);
    }
  const m = (v) => Math.max(1, Math.round(v / c));
  const shS = box(sh, n, m(1.5)),
    sky = box(lai, n, m(5)),
    wide = box(area, n, m(9)),
    near = box(area, n, m(3)),
    gS = box(gold, n, m(6)),
    aS = box(area, n, m(6));
  const px = new Uint8Array(N * 4),
    u8 = (v) => (sat(v) * 255 + 0.5) | 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        o = k * 4,
        x = -half + (i + 0.5) * c,
        z = -half + (j + 0.5) * c;
      let floor = Math.max(ss(0.04, 0.22, wide[k]), ss(0.1, 0.5, near[k]));
      if (floor > 0) {
        const p = E.line(x, z);
        floor *= ss(7, 16, p.d);
      }
      px[o] = u8(shS[k]);
      px[o + 1] = u8(1 - Math.exp(-0.5 * 0.7 * 1.3 * sky[k]));
      px[o + 2] = u8(floor);
      px[o + 3] = u8(aS[k] > 1e-4 ? gS[k] / aS[k] : 0);
    }
  return { n, half, px };
}

export function canopyMaps(E, trees, under, P) {
  const list = [],
    lim = 900;
  for (const t of trees) {
    const l = LIVE[t.species];
    if (!l || t.height < 2.5 || Math.abs(t.x) > lim || Math.abs(t.z) > lim) continue;
    list.push({
      x: t.x,
      y: t.y,
      z: t.z,
      h: t.height,
      r: t.skip ? Math.min(t.radius, t.height * 0.25) : 0.3 + t.height * 0.14,
      l: l * 2.2,
      g: t.species === 'larch',
    });
  }
  for (const u of under) list.push({ x: u.x, y: u.y, z: u.z, h: u.h, r: 0.4 + u.h * 0.2, l: 1.5, g: u.sp === 0 });
  const inner = build(E, list, 512, E.T.grids?.[0]?.half ?? 256),
    outer = build(E, list, 512, 768);
  const res = { sun: 1, sky: 1, floor: 0, gold: 0 };
  return {
    inner,
    outer,
    at(x, z) {
      const M = Math.max(Math.abs(x), Math.abs(z)) < inner.half - 4 ? inner : outer;
      if (Math.max(Math.abs(x), Math.abs(z)) >= M.half) {
        res.sun = 1;
        res.sky = 1;
        res.floor = 0;
        res.gold = 0;
        return res;
      }
      const o = (((((z + M.half) / M.half) * M.n) / 2) | 0) * M.n * 4 + (((((x + M.half) / M.half) * M.n) / 2) | 0) * 4;
      res.sun = 1 - M.px[o] / 255;
      res.sky = 1 - M.px[o + 1] / 255;
      res.floor = M.px[o + 2] / 255;
      res.gold = M.px[o + 3] / 255;
      return res;
    },
  };
}
/*bk:*/
function build(...a) {
  return __bk.call('maps', __bk_build, a);
}
/*kb*/
