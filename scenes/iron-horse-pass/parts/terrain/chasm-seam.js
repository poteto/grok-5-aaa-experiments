//
import * as NEW from './cross.js';
import * as WAS from './chasm-was.js';
import { eastW, seamX, seamBand } from '../../world/geo/forge-seam.js';
const stash = new Map();
const KEYS = ['w', 'floor', 'wall', 'lock', 'bed', 'rock', 'xk', 'xrock', 'xscree', 'xopen'];
export function shapeCross(gi, H, F, n, half) {
  if (gi > 1) return NEW.shapeCross(gi, H, F, n, half);
  const H0 = H.slice(),
    F0 = {};
  for (const k in F) F0[k] = F[k]?.slice ? F[k].slice() : F[k];
  //
  const cs = (2 * half) / n,
    upTo = new Int32Array(n);
  for (let j = 0; j < n; j++) {
    const z = -half + (j + 0.5) * cs;
    upTo[j] = Math.min(n, Math.ceil((seamX(z) + seamBand(z) + half) / cs));
  }
  WAS.shapeCross(gi, H0, F0, n, half, upTo);
  NEW.shapeCross(gi, H, F, n, half);
  const cell = (2 * half) / n,
    W = new Float32Array(n * n).fill(1);
  for (let j = 0; j < n; j++) {
    const z = -half + (j + 0.5) * cell,
      sx = seamX(z),
      i1 = Math.min(n, Math.ceil((sx + seamBand(z) + half) / cell));
    for (let i = 0; i < i1; i++) {
      const k = j * n + i,
        w = (W[k] = eastW(-half + (i + 0.5) * cell, z));
      H[k] = H0[k] + (H[k] - H0[k]) * w;
      for (const q of KEYS) if (F[q] && F0[q]) F[q][k] = F0[q][k] + (F[q][k] - F0[q][k]) * w;
    }
  }
  stash.set(F, { F0, W });
}
export function coverCross(gi, H, F, I, n, half) {
  const S = stash.get(F);
  if (!S) return NEW.coverCross(gi, H, F, I, n, half);
  stash.delete(F);
  const I0 = {};
  for (const k of ['vrock', 'vscree', 'vfor', 'vstat', 'vlarch', 'vgrav']) I0[k] = I[k].slice();
  WAS.coverCross(gi, H, S.F0, I0, n, half);
  NEW.coverCross(gi, H, F, I, n, half);
  for (const q in I0) {
    const A = I[q],
      B = I0[q];
    for (let k = 0; k < A.length; k++) {
      const w = S.W[k];
      if (w < 1) A[k] = B[k] + (A[k] - B[k]) * w;
    }
  }
}
