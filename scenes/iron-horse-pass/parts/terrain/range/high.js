//
//
import { sat, clamp } from './rutil.js';
import { F32, boxBlur, downsample, upsample, field, ss } from './grid.js';
import { receivers, jitterTable, vcut } from './gully.js';

//
export function sharpenHigh(h, n, cell, W, cir, seed) {
  const N = n * n;
  //
  const b = boxBlur(h, n, 3, 1);
  for (let k = 0; k < N; k++)
    if (h[k] > 700 && W[k] > 0) h[k] += clamp((h[k] - b[k]) * 0.6, -12, 22) * W[k] * ss(700, 1000, h[k]);
  const G = F32(N);
  for (let k = 0; k < N; k++) G[k] = h[k] > 700 ? W[k] * (1 - cir[k]) : 0;
  //
  const D1 = vcut(h, n, cell, G, 60, 7, 100, 1.3, 700, seed + 40);
  const D2 = vcut(h, n, cell, G, 10, 7, 32, 1.4, 700, seed + 41);
  const out = F32(N);
  for (let k = 0; k < N; k++) out[k] = sat(D1[k] / 70 + D2[k] / 45);
  return out;
}

//
//
export function highSnow({ h, n, x0, cell, sl, off, glac, cir, cavB, gut, tile, order }) {
  const N = n * n,
    m = n / 4;
  const slB = upsample(boxBlur(downsample(sl, n, 4), m, 1, 1), m, 4, false),
    cav = upsample(boxBlur(downsample(cavB, n, 4), m, 1, 1), m, 4, false);
  const nA = upsample(field(tile, m, x0, cell * 4, 16, 40, 90, 1), m, 4, false);
  const P = F32(N).fill(-4),
    F = F32(N),
    C = F32(N).fill(-3),
    rc = new Float64Array(4),
    jit = jitterTable(9, 0.12);
  for (let s = N - 1; s >= 0; s--) {
    const k = order[s],
      y = h[k];
    if (y < 650) break;
    const e = y - (1250 + off[k] + 80 * nA[k]),
      g = slB[k],
      cb = clamp(cav[k], -1, 1);
    const supply = ss(-250, 250, e) * (0.35 + 0.65 * glac[k]);
    //
    let v =
      Math.min(e, 300) / 200 -
      1.7 +
      1.1 * glac[k] +
      2.6 * ss(1.2, 0.9, g) +
      1.3 * cb +
      3.0 * cir[k] * ss(-500, -100, e) -
      2.5 * ss(1.5, 2.1, g);
    if (supply > 0 || F[k] > 0) {
      const f = F[k] + supply * (0.7 + 0.6 * sat(nA[k] + 0.6));
      receivers(h, k, n, rc, jit);
      const ease = ss(1.2, 0.8, g);
      if (f > 30) C[k] = Math.min(2.6, 0.9 * Math.log2(f / 30) - 0.3 + 1.5 * ease);
      if (rc[0] >= 0) {
        const keep = 0.985 - 0.06 * ease - 0.1 * ss(-200, -600, e),
          w2 = rc[1] >= 0 ? (rc[3] / (rc[2] + rc[3])) ** 2 * 0.6 : 0;
        F[rc[0]] += f * keep * (1 - w2);
        if (w2 > 0) F[rc[1]] += f * keep * w2;
      }
    }
    P[k] = v;
  }
  const spread = (k, a, b, c, d) => {
    let t = Math.max(C[a], C[b], Math.max(C[c], C[d]) - 0.33) - 0.8;
    if (t > C[k]) C[k] = t;
  };
  for (let j = 1; j < n - 1; j++)
    for (let k = j * n + 1, e = j * n + n - 1; k < e; k++) spread(k, k - 1, k - n, k - n - 1, k - n + 1);
  for (let j = n - 2; j > 0; j--)
    for (let k = j * n + n - 2, e = j * n; k > e; k--) spread(k, k + 1, k + n, k + n + 1, k + n - 1);
  const Pb = boxBlur(P, n, 1, 1),
    Cb = boxBlur(C, n, 1, 1);
  for (let k = 0; k < N; k++)
    if (h[k] >= 650) P[k] = Math.max(Pb[k] + 0.6 * gut[k] - 0.2, 1.2 * Cb[k] + 0.4 * gut[k] - 0.1 * (1 - gut[k]));
  return P;
}
