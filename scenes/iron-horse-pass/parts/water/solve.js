//
import { G, clamp, ss, resistance, smooth1, vnoise } from './util.js';

export function prepare(C, seed = 1) {
  const { NX, NZ, dx, level } = C,
    bed = C.bed.map((v, k) => Math.max(v, Math.min(v + C.vbed[k], level[(k / NX) | 0] - 0.12))),
    N = NX * NZ;
  const win = Math.round(10 / dx);
  const slope = new Float64Array(NZ);
  for (let j = 0; j < NZ; j++) {
    const a = Math.max(0, j - win),
      b = Math.min(NZ - 1, j + win);
    slope[j] = Math.max(0, (level[a] - level[b]) / ((b - a) * dx));
  }
  const steep = smooth1(
    slope.map((s) => ss(0.006, 0.04, s)),
    win,
  );
  const solid = new Float32Array(N),
    rough = new Float32Array(N),
    h = new Float32Array(N),
    cf = new Float32Array(N),
    K = new Float32Array(N);
  const active = new Uint8Array(N);
  const crit = [],
    rowK = new Float64Array(NZ),
    rowA = new Float64Array(NZ),
    rowC = new Float64Array(NZ);
  for (let j = 0; j < NZ; j++) {
    const z = C.Z0 + (j + 0.5) * dx,
      d0 = 0.1 + 0.15 * steep[j] + 0.3 * ss(0.05, 0.3, slope[j]);
    let A = 0,
      Wd = 0,
      Ks = 0;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        x = C.x0[j] + (i + 0.5) * dx,
        y = level[j] + C.dl[k];
      //
      const n = 0.65 * vnoise(x / 3.7, z / 3.7, seed + 11) + 0.35 * vnoise(x / 1.4, z / 1.4, seed + 12);
      rough[k] = ss(0.35, 0.7, n);
      const inside = i > 0 && i < NX - 1 && i >= C.lo[j] && i <= C.hi[j] && bed[k] < y + 2;
      solid[k] = inside ? Math.max(bed[k], y - 7) : y + 6;
      if (!inside) continue;
      active[k] = 1;
      h[k] = Math.max(0, y - solid[k]);
      const hh = Math.max(h[k], 0.15),
        c = clamp(resistance(hh, d0 * (0.6 + 1.2 * rough[k])), 1.5, 20);
      cf[k] = Math.pow(hh, 1 / 3) / (c * c);
      if (h[k] > 0.05) {
        K[k] = h[k] * c * Math.sqrt(G * h[k]);
        A += h[k] * dx;
        Wd += dx;
        Ks += K[k] * dx;
      }
    }
    rowK[j] = Ks;
    rowA[j] = A;
    rowC[j] = A > 0.3 ? A * Math.sqrt((G * A) / Wd) : 0;
    if (A > 0.3 && j % 4 === 0) crit.push(rowC[j]);
  }
  crit.sort((p, q) => p - q);
  const pc = (f) => crit[Math.floor((crit.length - 1) * f)];
  //
  //
  const Q = crit.length ? clamp(0.5 * pc(0.5), 1, 400) : 10;
  const As = smooth1(rowA, 40 / dx),
    Cs = smooth1(rowC, 40 / dx);
  let rowQ = new Float64Array(NZ);
  for (let j = 0; j < NZ; j++) rowQ[j] = clamp((0.4 + 0.3 * ss(0.02, 0.15, slope[j])) * Cs[j], 0.6 * Q, 1.5 * Q);
  rowQ = Float64Array.from(smooth1(rowQ, 40 / dx));
  const q0 = new Float32Array(N);
  for (let j = 0; j < NZ; j++)
    if (rowK[j] > 0)
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        q0[k] = Math.min((rowQ[j] * K[k]) / rowK[j], 5 * h[k]);
      }
  //
  if (rowK[0] < 1e-3) {
    let n = 0;
    for (let i = C.lo[0]; i <= C.hi[0]; i++) n++;
    for (let i = C.lo[0]; i <= C.hi[0]; i++) {
      active[i] = 1;
      solid[i] = Math.min(solid[i], level[0] - 0.6);
      h[i] = 0.6;
      cf[i] = 0.02;
      q0[i] = rowQ[0] / (n * dx);
    }
  }
  return { Q, rowQ, solid, rough, h, cf, active, q0, slope, steep };
}

//
export function fallbackFlow(C, P) {
  const v = new Float32Array(P.h.length);
  for (let k = 0; k < v.length; k++) v[k] = P.h[k] > 0.05 ? P.q0[k] / P.h[k] : 0;
  return { h: Float32Array.from(P.h), u: new Float32Array(v.length), v, steps: 0 };
}
