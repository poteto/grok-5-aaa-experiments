import { Geo } from '../../model/geo.js';
import { META } from '../../hero/freightMeta.js';
import { decode, haveCovers } from '../../model/cars/covers.js';
function flatten(g, decals) {
  const W = 1.4,
    z = (d) => W + Math.min(d - W, 0.1) * 0.15 + Math.max(0, d - W - 0.1) * 0.5;
  for (let i = 0; i < g.nv; i++) {
    const o = i * 3,
      x = g.P[o],
      y = g.P[o + 1],
      d = Math.abs(g.P[o + 2]);
    if (g.B[i * 2] || d <= W || y < 1.14 || y > 3.62 || x > -0.3 || x < -12.7) continue;
    const m = g.M[i * 4];
    if (m === 10 || (m === 7 && y > 3.5 && d > 1.505)) continue;
    g.P[o + 2] = Math.sign(g.P[o + 2]) * z(d);
    if (m === 17 && Math.abs(x + 3.6) < 0.06 && y < 3.2) {
      g.M[i * 4] = 7;
      g.M[i * 4 + 1] = 0;
      g.M[i * 4 + 2] = 2;
    }
  }
  for (let i = 0; i < decals.nv; i++) {
    const o = i * 3 + 2,
      d = decals.P[o];
    if (Math.abs(d) > W) decals.P[o] = Math.sign(d) * (z(W + 0.1) + 0.006);
  }
}
const LASH = [[[-5.25, -4.75]], [[-8.9, -10.2]], [], []];
const cache = [];
export function lashings(id) {
  if (cache[id]) return cache[id];
  const { P, n } = decode(META.sheets[id]);
  return (cache[id] = LASH[id].map(([xa, xb]) => {
    const k = (xb - xa) / 2.6,
      at = (z, y) => [xa + (1.3 - z) * k, y, z],
      c = [];
    for (let o = 0; o < n * 3; o += 3)
      if (Math.abs(P[o] - (xa + (1.3 - P[o + 2]) * k)) < 0.12 && Math.abs(P[o + 2]) < 1.28 && P[o + 1] > 1.4)
        c.push([P[o + 2], P[o + 1]]);
    c.sort((a, b) => b[0] - a[0]);
    c.unshift([1.3, 1.3]);
    c.push([-1.3, 1.3]);
    const h = [];
    for (const p of c) {
      while (h.length > 1) {
        const a = h[h.length - 2],
          b = h[h.length - 1];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) <= 0) h.pop();
        else break;
      }
      h.push(p);
    }
    return h.map((p) => at(p[0], p[1]));
  }));
}
function ropes(g, v, l) {
  const f = new Geo(l);
  f.m(20, 5, 3).tint(0.4, 0.36, 0.32);
  META.sheets.forEach((m, id) => {
    if (m.car === v)
      for (const r of lashings(id))
        f.tube(
          r.map((p, i) => (i && i < r.length - 1 ? [p[0], p[1] + 0.012, p[2] * 1.015] : p)),
          l ? 0.03 : 0.015,
          l ? 3 : 6,
          { minSeg: 3, caps: false },
        );
  });
  g.append(f);
}
const SILLS = { 6: [0.86, 0.87, 0.9], 7: [1.1, 1.0, 0.95] };
export function finish(g, v, l, decals) {
  if (globalThis.WEAR_GEAR_BAKE) return;
  if (v === 5) flatten(g, decals);
  const S = SILLS[v],
    cov = l < 2 && (v === 2 || v === 7) && haveCovers;
  if (!S && !cov) return;
  for (let i = 0; i < g.nv; i++) {
    const m = g.M[i * 4];
    if (S && m === 7 && !g.B[i * 2]) for (let c = 0; c < 3; c++) g.C[i * 4 + c] = Math.min(255, g.C[i * 4 + c] * S[c]);
    else if (cov && l && v === 2 && m === 20 && g.M[i * 4 + 1] === 5)
      for (let c = 0; c < 3; c++) g.P[i * 3 + c] += g.N[i * 3 + c] * 0.01;
  }
  if (cov) ropes(g, v, l);
}
