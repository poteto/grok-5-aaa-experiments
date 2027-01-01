//
import { hasField, moveAt } from '../../core/eng/open-spread-cull.js';

export function spreadFlow(C, V) {
  if (!hasField() || !C.fr || !C.level || !V.length) return;
  const { NZ, dx, W, fr, level } = C,
    ST = 12,
    nv = V.length / ST,
    M = 8,
    G = Math.max(1, Math.round(6 / dx)),
    R = Math.ceil((NZ - 1) / G) + 1;
  const tau = new Float64Array(R),
    cnt = new Float64Array(R);
  for (let v = 0; v < nv; v++) {
    const r = Math.round((V[v * ST + 5] * NZ) / G);
    if (r < R) {
      tau[r] += V[v * ST + 7];
      cnt[r]++;
    }
  }
  //
  const S = M + 3,
    T = new Float32Array(R * S),
    len = G * dx;
  let prev = null,
    rate = 0.4,
    last = -1;
  for (let r = 0; r < R; r++) {
    const j = Math.min(NZ - 1, r * G),
      q = 4 * j,
      o = r * S;
    const off = (a) => moveAt(fr[q] + fr[q + 3] * a, level[j], fr[q + 1] - fr[q + 2] * a);
    if (cnt[r]) {
      tau[r] /= cnt[r];
      if (last >= 0) rate += 0.3 * (Math.min(1.5, Math.max(0.2, (tau[r] - tau[last]) / ((r - last) * len))) - rate);
      last = r;
    }
    const c = Array.from(off(0));
    if (prev) {
      const e = Math.min(2 * len, Math.max(-0.5 * len, (c[0] - prev[0]) * fr[q + 2] + (c[2] - prev[2]) * fr[q + 3]));
      T[o] = T[o - S] + e;
      T[o + 1] = T[o - S + 1] + e * rate;
    }
    prev = c;
    const mid = c[0] * fr[q + 3] - c[2] * fr[q + 2];
    for (let m = 0; m <= M; m++) {
      const d = off((m / M) * W - W / 2);
      T[o + 2 + m] = d[0] * fr[q + 3] - d[2] * fr[q + 2] - mid;
    }
  }
  for (let v = 0; v < nv; v++) {
    const o = v * ST,
      g = Math.min(R - 1.0001, Math.max(0, (V[o + 5] * NZ - 0.5) / G)),
      r = g | 0,
      t = g - r;
    const f = Math.min(M - 1e-4, Math.max(0, ((V[o + 8] + W / 2) / W) * M)),
      m = f | 0,
      u = f - m;
    const at = (k) => T[r * S + k] + (T[(r + 1) * S + k] - T[r * S + k]) * t;
    const e = at(2 + m) + (at(3 + m) - at(2 + m)) * u;
    V[o + 6] += e;
    V[o + 7] += at(1);
    V[o + 8] += e;
    V[o + 9] += at(0);
  }
}
