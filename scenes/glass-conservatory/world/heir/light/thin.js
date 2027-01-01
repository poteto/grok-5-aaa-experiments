import * as plan from '../../plan/light.js';
import { fbm, hash } from '../../plan/lib.js';

const { SUN_DIR: S, SUN_U: U, SUN_V: V } = plan;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const across = (x, y, z) => [x * U[0] + z * U[2], x * V[0] + y * V[1] + z * V[2], x * S[0] + y * S[1] + z * S[2]];

function prepare(o) {
  const [, , t0] = across(...o.at),
    y = o.at[1];
  return {
    o,
    t0,
    seed: o.seed ?? 7,
    gaps: o.gaps.map(([x, z, a, b]) => {
      const [u, v] = across(x, y, z);
      return [u, v, a, b * S[1]];
    }),
  };
}

function thinAt(P, x, y, z) {
  const { o } = P;
  if (y < (o.low ?? 1.5)) return 0;
  const [u, v, t] = across(x, y, z);
  if (t < P.t0) return 0;
  let d = 9;
  for (const g of P.gaps)
    d = Math.min(d, (Math.hypot((u - g[0]) / g[2], (v - g[1]) / g[3]) - 1) * Math.min(g[2], g[3]));
  if (d > 0.3) return 0;
  d += (fbm(u * 3.1, v * 3.1, P.seed, 3) - 0.5) * (o.rag ?? 0.5);
  const clump = ss(0.56, 0.64, fbm(u * 6.5 + 9, v * 6.5, P.seed + 5, 2)) * (o.clump ?? 0.8);
  return (1 - ss(-0.04, 0.06, d)) * (1 - clump) * (o.k ?? 1);
}

export function thin(rec, list = plan.THINNED || []) {
  if (!rec?.leaves || !list.length) return 0;
  const L = list.map(prepare),
    A = rec.leaves,
    B = rec.sprays;
  let cut = 0;
  for (let b = 0; b < B.length; b += 16) {
    const f = B[b + 8],
      n = B[b + 9];
    if (!L.some((P) => Math.abs(B[b + 2] - P.o.at[2]) < 6)) continue;
    for (let j = 0; j < n; j++) {
      const i = (f + j) * 16;
      if (A[i + 12] < 5 && A[i + 3] > 0) {
        const h = A[i + 3] * 0.5,
          x = A[i] + A[i + 4] * h,
          y = A[i + 1] + A[i + 5] * h,
          z = A[i + 2] + A[i + 6] * h;
        let k = 0;
        for (const P of L) if (Math.abs(z - P.o.at[2]) < 4) k = Math.max(k, thinAt(P, x, y, z));
        if (k > 0 && hash(f + j, 17, 5) < k) {
          A[i + 3] = 0;
          A[i + 7] = 0;
          cut++;
        }
      }
    }
  }
  return cut;
}
