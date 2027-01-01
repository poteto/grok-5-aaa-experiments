//
import { sat, ss, mix, clamp, vnoise } from './util.js';

export function traceMeshes(C, B, rowsF, t = 0) {
  const { V, I } = B,
    ST = 12,
    nv = V.length / ST;
  const P = new Float32Array(nv * 3),
    N = new Float32Array(nv * 3),
    alb = new Float32Array(nv * 3),
    rough = new Float32Array(nv),
    idx = [];
  for (const c of B.chunks) {
    const [s, n] = c.lods[1];
    for (let k = s; k < s + n; k++) idx.push(I[k]);
  }
  for (let v = 0; v < nv; v++) {
    const o = v * ST,
      i = clamp(Math.floor(V[o + 4] * C.NX), 0, C.NX - 1),
      j = clamp(Math.floor(V[o + 5] * C.NZ), 0, C.NZ - 1),
      k = j * C.NX + i,
      f = 4 * k;
    const a = V[o + 8],
      s = V[o + 9] - t * 1.3;
    const n1 = vnoise(a / 1.6, s / 2.0, 3),
      n2 = vnoise(a / 0.7 + 9, s / 0.9, 4),
      n = 0.65 * n1 + 0.35 * n2;
    const white = B.white[k],
      foam = rowsF[f + 2],
      turb = rowsF[f + 3],
      air = rowsF[f + 1];
    const w = ss(0.35, 0.6, white * 1.15 + (n - 0.5) * 0.9 * ss(0, 0.2, white));
    const cov = Math.max(w, 0.55 * ss(0.3, 0.7, foam + (n - 0.5) * 0.8) * ss(0.05, 0.3, foam));
    const d = rowsF[f];
    //
    const floor = C.level[j] + C.dl[k];
    P[3 * v] = V[o];
    P[3 * v + 1] =
      (d > 0 && floor - V[o + 1] < 0.6 ? Math.max(V[o + 1], floor) : V[o + 1]) + 0.06 + w * (0.08 + 0.25 * n1);
    P[3 * v + 2] = V[o + 2];
    const base = mix(0.07, 0.012, ss(0.1, 1.0, d)) + 0.12 * air * air,
      sh = 0.7 + 0.4 * n1;
    alb[3 * v] = mix(base * 0.75, 0.78 * sh, cov);
    alb[3 * v + 1] = mix(base * 1.05, 0.79 * sh, cov);
    alb[3 * v + 2] = mix(base, 0.8 * sh, cov);
    rough[v] = mix(0.06 + 0.16 * turb, 0.9, cov);
    const e = 0.05 + 0.25 * turb + 0.5 * w,
      gx = (vnoise(a / 0.8 + 0.3, s / 0.8, 7) - vnoise(a / 0.8 - 0.3, s / 0.8, 7)) * e * 2,
      gz = (vnoise(a / 0.8, s / 0.8 + 0.3, 7) - vnoise(a / 0.8, s / 0.8 - 0.3, 7)) * e * 2;
    const dx = C.fr[4 * j + 2],
      dz = C.fr[4 * j + 3];
    const Gx = B.grad[2 * k] + dz * gx + dx * gz,
      Gz = B.grad[2 * k + 1] - dx * gx + dz * gz,
      l = Math.hypot(Gx, 1, Gz);
    N[3 * v] = -Gx / l;
    N[3 * v + 1] = 1 / l;
    N[3 * v + 2] = -Gz / l;
  }
  //
  const keep = [];
  for (let q = 0; q < idx.length; q += 3)
    if (V[idx[q] * ST + 10] + V[idx[q + 1] * ST + 10] + V[idx[q + 2] * ST + 10] > 0.6)
      keep.push(idx[q], idx[q + 1], idx[q + 2]);
  const out = [{ positions: P, normals: N, indices: Uint32Array.from(keep), albedo: alb, rough, f0: 0.03 }];
  if (B.FI.length) {
    const F = B.FV,
      m = F.length / 20,
      p = new Float32Array(m * 3),
      nn = new Float32Array(m * 3),
      al = new Float32Array(m * 3),
      r = new Float32Array(m),
      ix = [];
    for (let v = 0; v < m; v++) {
      const o = v * 20,
        u = sat(F[o + 3]),
        nz = vnoise(F[o + 8] / 0.5 + F[o + 7], (F[o + 9] - t) / 0.18, 11),
        aer = sat(1.3 * ss(-0.1 + 0.1 * F[o + 14], 0.2 + 0.3 * F[o + 14], u + (nz - 0.5) * 0.3));
      for (let c = 0; c < 3; c++) {
        p[3 * v + c] = F[o + c] + F[o + 4 + c] * (nz - 0.5) * 0.4 * u;
        nn[3 * v + c] = F[o + 4 + c];
        al[3 * v + c] =
          (F[o + 18] === 2 ? 0.7 : F[o + 18] === 1 ? 1 - 0.4 * F[o + 16] ** 2 * F[o + 19] : 1) *
          mix([0.05, 0.08, 0.08][c], 0.5 + 0.2 * nz + 0.15 * F[o + 14], aer);
      }
      r[v] = mix(0.15, 0.9, aer);
    }
    //
    for (let q = 0; q < B.FI.length; q += 3) {
      const o = B.FI[q] * 20,
        core =
          F[o + 18] === 1
            ? 1 - Math.max(F[o + 13], Math.abs(F[o + 16]) * F[o + 17] * F[o + 19])
            : 1 - Math.abs(F[o + 13]);
      if (F[o + 3] < -1.2) continue;
      if (F[o + 18] === 2 && F[o + 3] < 0.15) continue;
      if (core < 0.1 + 0.3 * vnoise(F[o + 8] * 1.5, (F[o + 9] - t) * 3) * (0.4 + sat(F[o + 3]))) continue;
      ix.push(B.FI[q], B.FI[q + 1], B.FI[q + 2]);
    }
    out.push({ positions: p, normals: nn, indices: Uint32Array.from(ix), albedo: al, rough: r, f0: 0.02 });
  }
  if (B.far?.I.length) {
    const F = B.far.V,
      m = F.length / 8,
      p = new Float32Array(m * 3),
      nn = new Float32Array(m * 3),
      al = new Float32Array(m * 3),
      r = new Float32Array(m);
    for (let v = 0; v < m; v++) {
      for (let c = 0; c < 3; c++) {
        p[3 * v + c] = F[8 * v + c];
        al[3 * v + c] = mix(0.02, 0.6, F[8 * v + 3] * 0.5);
      }
      nn[3 * v + 1] = 1;
      r[v] = 0.15;
    }
    out.push({ positions: p, normals: nn, indices: B.far.I, albedo: al, rough: r, f0: 0.03 });
  }
  return out;
}
