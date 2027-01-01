//
import { PLAN } from '../../../world/geo/ascent.js';
import { ballastY } from '../track.js';

const V = PLAN.viaduct;
/*                                                                         */
export const GAP = [V.s0 - 3, V.s1 + 3];
export const inGap = (s) => s > GAP[0] && s < GAP[1];
const KERB = 2.24,
  FLOOR = -0.5;

/*                                                                                                      */
export function deckBed(W, M, v0, i0, lod) {
  const A = M.v;
  for (let k = v0; k < M.n; k++) {
    const o = k * 16,
      s = A[o + 3];
    if (!inGap(s)) continue;
    const f = W.site.F(s),
      l0 = A[o + 7],
      al = Math.abs(l0),
      sd = l0 < 0 ? -1 : 1;
    //
    const e = Math.min(1, Math.min(s - GAP[0], GAP[1] - s) / 2.5);
    const l = sd * (al < 1.5 ? al : 1.5 + (KERB - 1.5) * (1 - Math.exp(-(al - 1.5) / 0.9)));
    const y = Math.max(FLOOR + 0.02 * lod, Math.min(ballastY(l * 0.93, s), -0.16) + 0.04 * Math.max(0, al - 1.5));
    const yy = Math.max(y, FLOOR);
    const L2 = l0 + (l - l0) * e,
      Y2 = (A[o + 1] - f.p[1]) * (1 - e) + yy * e;
    A[o] = f.p[0] + f.R[0] * L2;
    A[o + 1] = f.p[1] + Y2;
    A[o + 2] = f.p[2] + f.R[2] * L2;
    A[o + 7] = L2;
    A[o + 11] *= 1 - e;
    if (e > 0.5) {
      const sl = al > 1.5 ? sd * 0.35 : 0,
        n = Math.hypot(sl, 1);
      A[o + 4] = (f.R[0] * sl) / n;
      A[o + 5] = 1 / n;
      A[o + 6] = (f.R[2] * sl) / n;
    }
  }
}
