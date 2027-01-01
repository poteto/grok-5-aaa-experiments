//
//
//
import { seamDist } from '../../world/geo/forge-seam.js';
import { clamp, mix, ss, vn, rng } from './snoise.js';
import { camera } from './vista.js';
import { trainCap } from '../terrain/flint/p4/plan.js';

const WAKE = (await import(new URL('../../lib/motion/foliage/wake.js', import.meta.url).href).then(
  (m) => m.WAKE,
  () => null,
)) || { s: -63, eye: [1.6, 5.6, 1.05] };

export function bench(S, ctx) {
  if (S.bench !== undefined) return S.bench;
  return (S.bench = +(ctx.param?.('cw.bench', 1) ?? 1) > 0 ? make(S, ctx) : null);
}

function make(S, ctx) {
  const T = ctx.terrain,
    L = ctx.layout,
    W = ctx.works || {},
    C = S.C;
  const s0 = C.s0 - 30,
    s1 = C.s0 + 5,
    l0 = -44,
    l1 = 40,
    NS = s1 - s0 + 1,
    NL = l1 - l0 + 1;
  const gy = new Float32Array(NS * NL),
    cap = new Float32Array(NS * NL),
    ok = new Uint8Array(NS * NL),
    rail = new Float32Array(NS);
  const X = new Float32Array(NS * NL),
    Z = new Float32Array(NS * NL);
  const busy = [];
  for (const p of W.poles || []) if (p.base) busy.push([p.base[0], p.base[2], 1.2]);
  for (const p of W.spoil || []) if (Array.isArray(p)) busy.push([p[0], p[2], 5]);
  const A = W.anchors || {};
  for (const p of [A.watchHut, ...(A.piles || [])]) if (Array.isArray(p) || p?.length === 3) busy.push([p[0], p[2], 5]);
  const feet = (W.footings || []).filter((f) => f.s1 > s0 - 3 && f.s0 < s1 + 3);
  const wakeS = WAKE.s,
    wakeE = WAKE.eye || [1.6, 5.6];
  const inWake = (s, l) => l > 0 && l < wakeE[1] + 3.2 && s > wakeS - 7 && s < wakeS + wakeE[0] + 4;
  for (let i = 0; i < NS; i++) {
    const s = s0 + i,
      c = S.at(s, 0),
      e = S.at(s, 1),
      ux = e[0] - c[0],
      uz = e[2] - c[2];
    rail[i] = c[1];
    for (let j = 0; j < NL; j++) {
      const l = l0 + j,
        k = i * NL + j,
        x = c[0] + ux * l,
        z = c[2] + uz * l,
        d = Math.abs(l);
      const h = T.heightAt(x, z),
        r = T.rockTopAt ? T.rockTopAt(x, z) : null,
        over = r != null && Number.isFinite(r);
      //
      const rock = over && (r > h - 0.1 || h < c[1] - 3.6 || l < 0 || (T.rockClaim?.(x, z) || 0) > 0.3);
      const sunk = over && l > 0 && r < h - 0.3;
      X[k] = x;
      Z[k] = z;
      gy[k] = sunk ? r : over ? Math.max(h, r) : h;
      let good =
        !rock &&
        d >= 3 &&
        seamDist(x, z) > 0.8 &&
        !inWake(s, l) &&
        (W.footprintAt?.(x, z) || 0) < 0.15 &&
        S.water(x, z) == null;
      if (good && sunk && (r < h - 1.2 || (T.rockClaim?.(x, z) || 0) > 0.3)) good = false;
      if (good && s > C.s0 - 6 && d < 7) good = false;
      if (good)
        for (const f of feet)
          if (s > f.s0 - 1.5 && s < f.s1 + 1.5 && l > f.l0 - 1.5 && l < f.l1 + 1.5) {
            good = false;
            break;
          }
      if (good)
        for (const b of busy)
          if (Math.hypot(b[0] - x, b[1] - z) < b[2]) {
            good = false;
            break;
          }
      ok[k] = good ? 1 : 0;
      //
      cap[k] =
        l > 0
          ? Math.min(2.3, 0.4 + 0.3 * (d - 3), trainCap(x, z) + 0.6 - gy[k])
          : Math.min(2.6 + 3.6 * ss(14, 24, d), 0.4 + 0.3 * (d - 3));
    }
  }
  const cellOf = (s, l) => {
    const i = Math.round(s - s0),
      j = Math.round(l - l0);
    return i < 0 || j < 0 || i >= NS || j >= NL ? -1 : i * NL + j;
  };
  //
  const eyes = [];
  (S.films || []).forEach((M, mi) => {
    try {
      for (const sh of M.FILM_SHOTS || []) {
        //
        if (sh.t0 > 26 || (mi && S.recut && sh.t0 >= 15.9)) continue;
        const n = clamp(Math.ceil((sh.t1 - sh.t0) / 0.6), 3, 8);
        for (let q = 0; q <= n; q++) {
          const t = mix(sh.t0 + 0.05, sh.t1 - 0.05, q / n),
            k = M.filmCamera(t);
          if (!k?.position) continue;
          const p = Array.from(k.position),
            f = { ...S.track(p[0], p[2]) };
          if (f.s < s0 - 70 || f.s > s1 + 110 || f.d > 130 || p[1] < f.y - 20) continue;
          if (eyes.some((e) => Math.hypot(e.p[0] - p[0], e.p[1] - p[1], e.p[2] - p[2]) < 3)) continue;
          const c = camera({ t, p, q: Array.from(k.target), fov: k.fovY || sh.fov || 40 });
          c.f0 = f;
          c.front = L.trainFrontS(t);
          eyes.push(c);
        }
      }
    } catch {}
  });
  const lower = (s, l, y, w) => {
    const i = Math.round(s - s0),
      j = Math.round(l - l0);
    for (let a = Math.max(0, i - w - 1); a <= Math.min(NS - 1, i + w + 1); a++)
      for (let b = Math.max(0, j - w); b <= Math.min(NL - 1, j + w); b++) {
        const k = a * NL + b,
          c = y - gy[k];
        if (c < cap[k]) cap[k] = c;
      }
  };
  for (const c of eyes) {
    const f = c.f0,
      near = Math.hypot(f.s - clamp(f.s, s0, s1), f.d) < 45;
    //
    for (let o = 2; o >= -70; o -= near ? 4 : 6) {
      const t = c.front + o;
      if (Math.max(f.s, t) < s0 - 2 || Math.min(f.s, t) > s1 + 2) continue;
      const sd = f.lat > 0 ? 1.3 : -1.3,
        q = S.at(t, sd, 0.15),
        v = c.proj(q[0], q[1], q[2]);
      if (!v || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.2) continue;
      const len = Math.hypot(t - f.s, sd - f.lat),
        n = Math.ceil(len / 1.2),
        dl = sd - f.lat || 1e-6;
      //
      const ua = (l0 - 1 - f.lat) / dl,
        ub = (l1 + 1 - f.lat) / dl;
      for (
        let m = Math.max(1, Math.floor(Math.min(ua, ub) * n)), me = Math.min(n, Math.ceil(Math.max(ua, ub) * n));
        m < me;
        m++
      ) {
        const u = m / n,
          s = mix(f.s, t, u),
          l = mix(f.lat, sd, u);
        if (s < s0 - 1 || s > s1 + 1 || l < l0 - 1 || l > l1 + 1) continue;
        lower(s, l, mix(c.p[1], q[1], u) - (near ? 0 : 0.1), 1);
      }
    }
    //
    if (f.d < 54 && f.s > s0 - 14 && f.s < s1 + 14)
      for (let i = Math.max(0, Math.floor(f.s - s0 - 14)); i < Math.min(NS, f.s - s0 + 15); i++)
        for (let j = Math.max(0, Math.floor(f.lat - l0 - 14)); j < Math.min(NL, f.lat - l0 + 15); j++) {
          const k = i * NL + j,
            dx = X[k] - c.p[0],
            dz = Z[k] - c.p[2],
            d = Math.hypot(dx, dz);
          if (d > 14) continue;
          const above = c.p[1] - gy[k];
          if (above > 8) continue;
          let lim = d < 3 ? above - 1.2 : 1e9;
          const fw = (dx * c.f[0] + dz * c.f[2]) / (d || 1);
          if (fw > 0.5) lim = Math.min(lim, c.yAt(X[k], Z[k], mix(-0.55, -0.2, ss(4, 14, d))) - gy[k]);
          if (lim < cap[k]) cap[k] = Math.max(lim, 0.35);
        }
  }
  const H = (x, z) => {
    const h = T.heightAt(x, z),
      r = T.flintTopAt ? T.flintTopAt(x, z) : null;
    return r != null && r < h - 0.3 ? r : Math.max(h, S.H(x, z));
  };
  const at = (s, l) => {
    const p = S.at(s, l);
    return [p[0], H(p[0], p[2]), p[2]];
  };
  const free = (s, l) => {
    const k = cellOf(s, l);
    return k >= 0 && ok[k] === 1;
  };
  const capAt = (s, l) => {
    const k = cellOf(s, l);
    return k < 0 ? 0 : Math.max(0, cap[k]);
  };
  const slopeAt = (s, l) => {
    const k = cellOf(s, l),
      i = (k / NL) | 0,
      j = k % NL;
    if (k < 0) return 9;
    const a = gy[Math.max(0, i - 1) * NL + j],
      b = gy[Math.min(NS - 1, i + 1) * NL + j],
      c = gy[i * NL + Math.max(0, j - 1)],
      d = gy[i * NL + Math.min(NL - 1, j + 1)];
    return Math.hypot(a - b, c - d) / 2;
  };
  const along = (s) => {
    const d = L.trackTangent(s),
      n = Math.hypot(d[0], d[2]) || 1;
    return [d[0] / n, 0, d[2] / n];
  };
  //
  const rim = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    let l = 6;
    while (l < 12 || (l < l1 && ok[i * NL + l - l0 + 1] + ok[i * NL + Math.min(NL - 1, l - l0 + 2)] > 0)) l++;
    rim[i] = l;
  }
  const rimAt = (s) => rim[clamp(Math.round(s - s0), 0, NS - 1)];
  //
  const R = rng(55081),
    items = [],
    taken = [];
  const clear = (s, l, r) => !taken.some((b) => Math.hypot(b[0] - s, b[1] - l) < b[2] + r);
  const fits = (s, l, r, h, sl = 0.5) => {
    for (const [a, b] of [
      [0, 0],
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ])
      if (!free(s + a, l + b)) return false;
    return capAt(s, l) >= h && slopeAt(s, l) < sl;
  };
  const seek = (kind, a, b, c, d, r, h, make, n = 40, sl = 0.5) => {
    for (let i = 0; i < n; i++) {
      const s = mix(a, b, R()) + C.s0,
        l = mix(c, d, R());
      if (!clear(s, l, r) || !fits(s, l, Math.min(r, 1.0), h, sl)) continue;
      const it = make(s, l);
      if (!it) continue;
      Object.assign(it, { kind, s, l, p: at(s, l), r });
      items.push(it);
      taken.push([s, l, r]);
      return it;
    }
    return null;
  };
  //
  //
  const lanes = [];
  const open = (s, l, w) => {
    if (l > 0) lanes.push([s, l, w]);
  };
  //
  const rock = (a, b, c, d, r, sl) => {
    const it = seek('rock', a, b, c, d, r * 0.9, 0.9, (s, l) => ({ size: Math.min(r, capAt(s, l) * 0.85) }), 80, sl);
    if (it) open(it.s, it.l, r * 0.8);
  };
  rock(-27.5, -26, 19, 24, 1.8);
  rock(-23.5, -22, 24, 28, 1.6);
  rock(-20, -18.5, 16, 21, 1.7);
  rock(-16, -14.5, 19, 24, 1.7);
  rock(-12, -10, 13, 17, 1.6);
  rock(-27, -22, -30, -21, 2.6, 0.7);
  rock(-20, -14, -32, -23, 3.0, 0.7);
  rock(-11, -7, -22, -12, 2.2, 0.7);
  rock(-26, -12, -42, -33, 3.0, 0.8);
  //
  for (const [a, b, c, d] of [
    [-26, -18, 26, 31],
    [-17, -12, 11, 15],
    [-26, -10, -28, -20],
  ]) {
    const it = seek(
      'log',
      a,
      b,
      c,
      d,
      1.6,
      0.8,
      (s, l) => {
        const len = 6 + 2 * R(),
          an = (R() - 0.5) * 0.7,
          ds = (Math.cos(an) * len) / 2,
          dl = (Math.sin(an) * len) / 2;
        for (let u = -1; u <= 1; u += 0.5) if (!free(s + ds * u, l + dl * u)) return null;
        const p = at(s - ds, l - dl),
          q = at(s + ds, l + dl);
        if (Math.abs(p[1] - q[1]) > len * 0.25) return null;
        return { a: p, b: q, rad: 0.45 + 0.08 * R(), ds, dl };
      },
      120,
    );
    if (it) {
      open(it.s, it.l, it.ds * 0.5);
      taken.push([it.s - it.ds * 0.7, it.l - it.dl * 0.7, 1.0], [it.s + it.ds * 0.7, it.l + it.dl * 0.7, 1.0]);
    }
  }
  for (let i = 0; i < 3; i++)
    seek('stump', -29, -9, i < 2 ? 10 : -30, i < 2 ? 30 : -10, 0.8, 0.6, (s, l) => ({
      rad: 0.42 + 0.15 * R(),
      h: Math.min(0.9 + 0.5 * R(), capAt(s, l)),
    }));
  //
  const lane = (s, l) => {
    let m = 9;
    if (l > 0)
      for (const q of lanes)
        if (l > q[1] - 0.5 && l < q[1] + 10 && Math.abs(s - q[0]) < q[2] + 0.5)
          m = Math.min(m, 0.6 + 0.06 * (l - q[1]));
    return m;
  };
  //
  const thick = (x, z) => ss(-0.15, 0.3, vn(x / 7, z / 7, 871) + 0.4 * vn(x / 2.6, z / 2.6, 872));
  return {
    s0,
    s1,
    l0,
    l1,
    H,
    at,
    free,
    capAt,
    slopeAt,
    along,
    rimAt,
    items,
    thick,
    clear,
    lane,
    eyes: eyes.length,
    rel: (s, l) => {
      const k = cellOf(s, l);
      return k < 0 ? -99 : gy[k] - rail[(k / NL) | 0];
    },
  };
}
