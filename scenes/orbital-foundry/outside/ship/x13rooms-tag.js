import * as G from '../../models/yard-geo.js';
import { turn } from './fine.js';
const VS = G.VS;

export const key = (K, m) => {
  m = K.remap?.[m] || m;
  let k = K.fill ? m + '#' + K.fill : m;
  return K.zone ? (k.includes('#') ? k : k + '#') + '#' + K.zone : k;
};
export function shift(g, from, du, dv = 0) {
  if (!g) return;
  for (let i = from; i < g.nv; i++) {
    g.v[i * VS + 6] += du;
    g.v[i * VS + 7] += dv;
  }
}
export const stripU = (hw) => 100 + 10 * Math.max(1, Math.min(80, Math.round(hw / 0.002))) + 5;
/*                                                                                                */
export function topStrip(g, from) {
  if (!g) return;
  const V = g.v;
  let n = null;
  for (let i = from; i < g.nv; i++) {
    const o = i * VS;
    if (!n || V[o + 4] > n[1]) n = [V[o + 3], V[o + 4], V[o + 5]];
  }
  if (!n) return;
  const ax = Math.abs(n[0]) > 0.9 ? 0 : Math.abs(n[1]) > 0.9 ? 1 : Math.abs(n[2]) > 0.9 ? 2 : -1;
  if (ax < 0) return;
  const a = (ax + 1) % 3,
    b = (ax + 2) % 3,
    ids = [],
    lo = [9, 9],
    hi = [-9, -9];
  for (let i = from; i < g.nv; i++) {
    const o = i * VS;
    if (V[o + 3 + ax] < 0.99) continue;
    ids.push(o);
    lo[0] = Math.min(lo[0], V[o + a]);
    hi[0] = Math.max(hi[0], V[o + a]);
    lo[1] = Math.min(lo[1], V[o + b]);
    hi[1] = Math.max(hi[1], V[o + b]);
  }
  const L = hi[0] - lo[0] >= hi[1] - lo[1] ? 0 : 1,
    A = L ? b : a,
    C = L ? a : b,
    hw = (hi[1 - L] - lo[1 - L]) / 2,
    mid = (hi[1 - L] + lo[1 - L]) / 2;
  if (hw > 0.15 || hw < 0.01) return;
  const u0 = stripU(hw);
  for (const o of ids) {
    V[o + 6] = u0 + V[o + A];
    V[o + 7] = V[o + C] - mid;
  }
}

let surf = null;
export const useSurf = (f) => {
  surf = f;
};
const turn1 = (g, c, r) =>
  g.with(G.T(...c), () =>
    turn(
      g,
      [
        [r * 1.5, 0],
        [r * 1.5, r * 0.3],
        [r, r * 0.3],
        [r, r * 0.9],
        [r * 0.8, r * 1.1],
        [0, r * 1.1],
      ],
      8,
    ),
  );
/*                                                                                                                     */
export function clamp(K, W, t, hh, hw, w = 0.026) {
  if (K.far) return;
  const j = Math.max(0, Math.min(W.n, Math.round(t * W.n)));
  K.at(G.basis(W.F.T[j], W.F.N[j], W.F.B[j], W.P[j]), () => {
    const ring = (m, x0, x1, e) =>
      surf(
        K.g(m),
        14,
        3,
        (i, q) => {
          const a = (i / 14) * Math.PI * 2,
            x = [x0, x0 + 0.002, x1 - 0.002, x1][q],
            g = q % 3 ? e : e - 0.006;
          return [x, Math.cos(a) * (hh + g), Math.sin(a) * (hw + g), i * 0.01, x];
        },
        (x, y, z) => [0, y, z],
        true,
      );
    ring('rubber', -w * 0.7, w * 0.7, 0.004);
    ring('mill', -w / 2, w / 2, 0.008);
    G.cbox(K.g('mill'), w, 0.012, 0.03, 0.003, [0, hh + 0.012, 0]);
    turn1(K.g('millT'), [0, hh + 0.018, 0], 0.007);
  });
}
/*                                                                  */
export function doubler(K, x, z, w, d, y = 0, m = 'wallF') {
  if (K.far) return;
  const t = 0.008;
  G.cbox(K.g(m), w, t, d, 0.003, [x, y + t / 2, z]);
  const n = Math.max(2, Math.round(d / 0.07));
  for (let i = 0; i < n; i++)
    for (const s of [-1, 1])
      turn1(K.g('millT'), [x + s * (w / 2 - 0.016), y + t, z - d / 2 + 0.02 + (i * (d - 0.04)) / (n - 1)], 0.008);
}
