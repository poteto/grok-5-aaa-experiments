//
//
//
//
//
import * as V from '../../../world/geo/vast.js';
import { clamp, mix, ss, ih, vn, fbm } from '../../forest/snoise.js';
import { family } from '../../forest/chasm-wild.js';
import { brink, WEST, EAST } from './scarp-alt-ground.js';
import { DEEP } from './scarp-alt-river.js';
import { packLook, lookOf } from '../../forest/chasm-wild-look.js';

//
const EYES = [
  [35, -65, 217],
  [24, -61, 227],
  [16, -58, 234],
  [4, 34, 175],
  [62, 31, 232],
  [106, 100, 383],
];
//
//
const LINE = [
  [100, 6],
  [112, 16],
  [124, 28],
  [136, 34],
  [148, 40],
  [158, 34],
  [170, 31],
  [184, 29],
  [194, 35],
  [204, 46],
  [214, 46],
  [226, 58],
  [240, 72],
  [270, 80],
  [400, 80],
];
const tab = (K, x) => {
  if (x <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++)
    if (x <= K[i][0]) return mix(K[i - 1][1], K[i][1], (x - K[i - 1][0]) / (K[i][0] - K[i - 1][0]));
  return K[K.length - 1][1];
};
//
const ceiling = (x, z) => {
  const f = family(x, z, 13, 7104);
  return tab(LINE, x) + 7 * fbm(x / 14, z / 14, 2, 7103) + 10 * (f.a - 0.5) + 30 * ss(-160, -185, z);
};
const CON = { fir: 1, spruce: 1, larch: 1, pine: 1 };
const fuller = (t, w, g = 1) => {
  if (t.cwk > 0) {
    const l = lookOf(t.cwk);
    t.cwk = packLook(l.gain * g, l.fade, l.calm, Math.min(1.37, l.wide * w), l.taper * 0.5, l.bare, l.air);
  } else t.wide = (t.wide || 1) * w;
};

export function mixGrow(ctx, G) {
  try {
    grow(ctx, G);
  } catch (e) {
    console.warn('scarp mix grow:', e?.stack || e);
  }
}
function grow(ctx, { W, plant, st, out, add, resize }) {
  const S = W.S,
    surf = ctx.terrain.surfaceAt || ctx.terrain.heightAt,
    n0 = st.added;
  const put = (x, z, h, o) => {
    const t = plant(x, z, h, {
      ledge: true,
      any: true,
      forced: true,
      tag: 'mix',
      sl: 4,
      step: 11,
      sink: 3,
      gap: 0.85,
      min: 7,
      give: 0.45,
      open: 0.5,
      ...o,
    });
    if (t) {
      const s = surf(x, z);
      if (t.y > s + 0.5) t.y = s - 0.5;
      fuller(t, 1.15, 1.08);
    }
    return t;
  };
  //
  let grown = 0;
  for (const L of [out, add])
    for (const t of L) {
      if (
        t.skip ||
        t.hero ||
        t.wall ||
        t.ruler ||
        !CON[t.species] ||
        t.x < 105 ||
        t.x > 380 ||
        t.z < -230 ||
        t.z > 170 ||
        t.height < 5
      )
        continue;
      const tr = S.track(t.x, t.z),
        north = tr.lat < 0,
        u = ih(t.x * 4, t.z * 4, 7131);
      if (!north && t.x < 128) continue;
      let h = t.height * (t.p4 ? 1.45 : 1.15) * (0.95 + 0.15 * u);
      h = Math.min(h, Math.max(t.height, 32));
      if (north && t.z > -190) h = Math.min(h, Math.max(t.height, ceiling(t.x, t.z) - t.y));
      if (!north)
        h = Math.min(
          h,
          Math.max(
            t.height,
            Math.min(S.faceTop(t.x, t.z, 3, 0.1) - t.y, S.lineRoom(t.x, t.y, t.z, 4), W.openTop(t.x, t.z) - t.y + 6),
          ),
        );
      h = Math.min(h, Math.max(t.height, Math.min(S.wedgeRoom(t.x, t.y, t.z), S.gladeRoom(t.x, t.y, t.z, 2))));
      if (h > t.height + 0.5) {
        resize(t, h);
        if (h > 12 && (t.cls === 'young' || t.cls === 'under' || t.cls === 'sap')) t.cls = 'mid';
        grown++;
      }
      fuller(t, 1.12);
    }
  //
  const step = 3.4;
  for (let z = -200; z < -70; z += step)
    for (let x = 104; x < 340; x += step) {
      const u = ih(x * 5, z * 5, 7101),
        v = ih(x * 5, z * 5, 7102),
        xx = x + (u - 0.5) * step,
        zz = z + (v - 0.5) * step;
      const k = W.idx(xx, zz);
      if (k < 0) continue;
      const y = W.G[k],
        tr = S.track(xx, zz);
      if (tr.lat > -12) continue;
      if (xx > 250 && zz < -175) continue;
      const f = family(xx, zz, 13, 7104),
        room = ceiling(xx, zz) - y;
      if (room < 9) continue;
      const edge = 1 - ss(9, 26, room);
      if (v < edge * 0.5) continue;
      let h = 20 + 8 * f.b + 6 * (u - 0.5);
      //
      if (y < 0 && xx > 115 && xx < 200) h = Math.max(h, Math.min(36, 26 - y + 6 * v));
      h = Math.min(h, room * (0.85 + 0.15 * v));
      put(xx, zz, h, {
        dir: edge > 0.3 ? [W.DX[k], W.DZ[k]] : undefined,
        gold: 0.3,
        habit: edge > 0.5 ? 'edge' : 'wood',
        clump: f.id,
        open: 0.3 + 0.5 * edge,
      });
    }
  //
  for (let z = -100; z < 150; z += 4)
    for (let x = 132; x < 340; x += 4) {
      const u = ih(x * 5, z * 5, 7111),
        v = ih(x * 5, z * 5, 7112),
        xx = x + (u - 0.5) * 4,
        zz = z + (v - 0.5) * 4;
      const k = W.idx(xx, zz);
      if (k < 0) continue;
      const y = W.G[k],
        tr = S.track(xx, zz);
      if (tr.lat < 14) continue;
      const f = family(xx, zz, 16, 7113),
        n = fbm(xx / 20, zz / 20, 2, 7114);
      //
      const core = (1 - ss(18, 34, Math.abs(xx - 172) + 8 * n)) * (1 - ss(4, 16, zz + 6 * n)) * ss(-34, -26, zz);
      if (core > 0.3 + 0.5 * u) continue;
      if (W.SL[k] > 2.2 + 0.4 * n) continue;
      let h = 20 + 9 * f.b + 6 * (u - 0.5);
      if (zz < 30 && xx < 205) h = Math.min(h, 14 + 8 * f.a + Math.max(0, zz) * 0.4);
      put(xx, zz, h, { gold: 0.3, habit: 'wood', clump: f.id, open: 0.35, sl: 3, step: 9, gap: 1.05 });
    }
  //
  for (const [cx, cz, r, h] of [
    [116, 66, 7, 12],
    [108, 84, 6, 10],
    [124, 56, 6, 13],
    [112, 104, 8, 14],
  ])
    for (let i = 0; i < 24; i++) {
      const a = ih(i, cx, 7141) * 6.283,
        d = Math.sqrt(ih(i, cz, 7142)) * r,
        x = cx + Math.cos(a) * d,
        z = cz + Math.sin(a) * d;
      if (brink(x, z).d > -6 || (DEEP.ravine?.length > 1 && segD(DEEP.ravine, x, z) < 3)) continue;
      put(x, z, h * (1 - (0.4 * d) / r) * (0.8 + 0.4 * ih(i, cx, 7143)), {
        tag: 'mixb',
        gold: 0.15,
        habit: 'edge',
        sl: 2,
        step: 6,
        min: 5,
        floor: true,
      });
    }
  console.log(`scarp mix: grew ${st.added - n0} trees, enlarged ${grown}`);
}

const segD = (L, x, z) => {
  let b = 1e9;
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1],
      c = L[i],
      dx = c[0] - a[0],
      dz = c[2] - a[2],
      t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    b = Math.min(b, Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) - mix(a[3], c[3], t));
  }
  return b;
};

export function mixTrees(ctx, trees) {
  try {
    return clear(ctx, trees);
  } catch (e) {
    console.warn('scarp mix trees:', e?.stack || e);
    return 0;
  }
}
function clear(ctx, trees) {
  const P = V.CROSS?.chasm,
    T = ctx.terrain;
  if (!P?.was || !Array.isArray(trees) || !T) return 0;
  const F = P.falls[1],
    surf = T.surfaceAt || T.heightAt,
    R = DEEP.ravine || [];
  const AIM = [];
  for (const z of [F.z1 + 4, F.z1 + 18, F.z1 + 34])
    for (const d of [-14, 0, 14]) AIM.push([V.riverX(z) + d, F.y1 + 3, z]);
  for (const L of [WEST, EAST]) for (const [x, z, y] of L) if (z < 80) AIM.push([x, mix(y, F.y1, 0.5), z + 3]);
  const SIDE = R.filter((p, i) => i % 2 === 0 && p[2] > 5).map((p) => [p[0], p[1] + 2, p[2]]);
  const hides = (t, h, r, eyes, aims) => {
    for (const a of eyes)
      for (const g of aims) {
        const dx = g[0] - a[0],
          dz = g[2] - a[2],
          u = ((t.x - a[0]) * dx + (t.z - a[2]) * dz) / (dx * dx + dz * dz);
        if (u < 0 || u > 0.97) continue;
        const ex = a[0] + dx * u - t.x,
          ez = a[2] + dz * u - t.z,
          w = 1.5 + r;
        if (ex * ex + ez * ez > w * w) continue;
        const y = a[1] + (g[1] - a[1]) * u;
        if (t.y + h > y - 1 && t.y < y + 6) return y - t.y - 2;
      }
    return null;
  };
  const st = { seat: 0, hang: 0, bench: 0, side: 0, hide: 0, low: 0 };
  let n = 0;
  for (const t of trees) {
    let keep = true;
    if (t && !t.skip && !t.hero && t.height > 0 && t.x > -60 && t.x < 300 && t.z > -200 && t.z < 250) {
      const { x, z } = t;
      let h = t.height;
      const r = t.radius || h * 0.2;
      //
      const g = surf(x, z);
      if (t.y - g > 1.2 && !(t.wall && x < 90)) {
        let hi = g;
        for (const [a, b] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          hi = Math.max(hi, surf(x + a, z + b));
        if (t.y - hi > 1.3) {
          if (t.y - g < 10) {
            t.y = g - 0.5;
            st.seat++;
          } else {
            keep = false;
            st.hang++;
          }
        }
      }
      if (keep && !t.wall && t.p4 !== 'mixb' && z > 0 && t.y < -60 && x < 200) {
        const d = brink(x, z).d,
          jit = 7 * vn(x / 18, z / 18, 7121),
          f = family(x, z, 12, 7122);
        //
        const open = x > 40 ? 9 + jit + 14 * (f.a - 0.5) : 6 + jit * 0.6;
        if (z < 150 && -d < open && !(x > 40 && z < 30 && f.b > 0.5)) {
          keep = false;
          st.bench++;
        } else if (R.length > 1 && x > 45 && segD(R, x, z) < -1.5 + 3 * f.c) {
          keep = false;
          st.side++;
        } else if (h > 6) {
          let lim = hides(t, h, r, EYES, AIM);
          if (lim === null && x > 80 && z < 140) lim = hides(t, h, r, [EYES[1], EYES[4]], SIDE);
          if (lim !== null) {
            if (lim > 8 && lim > h * 0.45) {
              const k = (lim * (0.8 + 0.2 * f.c)) / h;
              t.radius = r * Math.pow(k, 0.72);
              t.height = h * k;
              if (t.h0) t.h0 *= k;
              t.seat = true;
              st.low++;
            } else {
              keep = false;
              st.hide++;
            }
          }
        }
      }
    }
    if (keep) trees[n++] = t;
  }
  trees.length = n;
  console.log('scarp mix trees: ' + JSON.stringify(st));
  return st;
}
