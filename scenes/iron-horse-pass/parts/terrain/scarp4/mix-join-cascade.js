//
//
//
import { DEEP } from './scarp-alt-river.js';

export const CASCADE = { on: false, z0: -6, z1: 8, wide: 0.42, pool: 0.6, foam: 0.8, calm: 0.3, sway: 1.2, sink: 40 };

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function shapeCascade(S) {
  if (!DEEP.on || !S?.V?.length) return S;
  if (!CASCADE.on) return null;
  const C = CASCADE,
    st = 24,
    nc = 11,
    V = S.V,
    n = Math.floor(V.length / st / nc);
  if (n < 10) return S;
  if (S.stones) S.stones = S.stones.filter((s) => s.z < C.z0);
  if (S.P?.length) {
    const P = [];
    for (let i = 0; i < S.P.length; i += 16) if (S.P[i + 2] < C.z0) for (let q = 0; q < 16; q++) P.push(S.P[i + q]);
    S.P = P;
  }
  for (let i = 0; i < n; i++) {
    const o = (i * nc + 5) * st,
      cx = V[o],
      cy = V[o + 1],
      cz = V[o + 2],
      dx = V[o + 20],
      dz = V[o + 21];
    const k = sm(C.z0, C.z1, cz);
    if (k <= 0) continue;
    const a = (Math.max(0, i - 3) * nc + 5) * st,
      b = (Math.min(n - 1, i + 3) * nc + 5) * st,
      slope = (V[a + 1] - V[b + 1]) / 6;
    //
    const ph = i / 15 + 0.7 * Math.sin(i / 19) + 0.3 * Math.sin(i / 7.3),
      f = ph - Math.floor(ph);
    const chute = Math.max(sm(0.05, 0.2, f) * (1 - sm(0.45, 0.65, f)), 0.8 * sm(0.7, 1.3, slope));
    const w = 1 + k * ((C.pool + (C.wide - C.pool) * chute) * (0.85 + 0.25 * Math.sin(i / 5.1)) - 1);
    const sway = k * C.sway * Math.sin(i / 8) * (1 - sm(n - 15, n, i));
    const gone = C.on ? 0 : sm(C.z0, C.z1 + C.sink * 0.3, cz);
    for (let c = 0; c < nc; c++) {
      const q = (i * nc + c) * st;
      V[q] = cx + (V[q] - cx) * w + dx * sway;
      V[q + 2] = cz + (V[q + 2] - cz) * w + dz * sway;
      V[q + 1] = cy + (V[q + 1] - cy) * (1 - 0.7 * k) - 0.15 * k;
      V[q + 7] += (C.calm + (C.foam - C.calm) * chute - V[q + 7]) * k;
      V[q + 11] *= w;
      V[q + 23] *= 1 - 0.8 * k;
      V[q + 3] *= (1 - gone) * (1 - 0.25 * k * (1 - chute));
    }
  }
  if (S.path)
    for (const p of S.path) {
      const k = sm(C.z0, C.z1, p[2]);
      p[3] *= 1 - k * (1 - C.pool);
    }
  return S;
}
