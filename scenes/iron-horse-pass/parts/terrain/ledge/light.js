//
import { clamp, sat, blur } from './kit.js';

//
export function makeLight(G, H, sun) {
  const { nx, nz, cell, x0, z0 } = G,
    N = nx * nz;
  //
  const S = new Float32Array(N).fill(-1e4);
  const ax = Math.abs(sun[0]) >= Math.abs(sun[2]),
    a = ax ? sun[0] : sun[2],
    b = ax ? sun[2] : sun[0];
  const dir = a > 0 ? 1 : -1,
    f = b / Math.abs(a),
    jb = f >= 0 ? 1 : -1,
    ff = Math.abs(f),
    drop = (cell * Math.hypot(1, f) * sun[1]) / Math.hypot(sun[0], sun[2]);
  const na = ax ? nx : nz,
    nb = ax ? nz : nx,
    idx = (i, j) => (ax ? j * nx + i : i * nx + j);
  for (let q = 1; q < na; q++) {
    const i = dir > 0 ? na - 1 - q : q,
      ni = i + dir;
    for (let j = 0; j < nb; j++) {
      const k0 = idx(ni, j),
        j2 = clamp(j + jb, 0, nb - 1),
        k1 = idx(ni, j2);
      const s0 = Math.max(S[k0], H[k0]),
        s1 = Math.max(S[k1], H[k1]);
      S[idx(i, j)] = s0 + (s1 - s0) * ff - drop;
    }
  }
  //
  const st = Math.max(1, Math.round(2 / cell)),
    cx = Math.ceil(nx / st),
    cz = Math.ceil(nz / st),
    cc = cell * st;
  const C = new Float32Array(cx * cz),
    K = new Float32Array(cx * cz);
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) C[j * cx + i] = H[Math.min(nz - 1, j * st) * nx + Math.min(nx - 1, i * st)];
  const D = [];
  for (let d = 0; d < 8; d++) D.push([Math.cos(d * 0.7854 + 0.3), Math.sin(d * 0.7854 + 0.3)]);
  const steps = [1, 2, 3, 5, 8, 12, 18, 26];
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) {
      const h = C[j * cx + i] + 0.5;
      let v = 0;
      for (const [dx, dz] of D) {
        let m = 0;
        for (const s of steps) {
          const ii = Math.round(i + dx * s),
            jj = Math.round(j + dz * s);
          if (ii < 0 || jj < 0 || ii >= cx || jj >= cz) break;
          const t = (C[jj * cx + ii] - h) / (s * cc);
          if (t > m) m = t;
        }
        v += 1 - m / Math.hypot(1, m);
      }
      K[j * cx + i] = v / 8;
    }
  const B1 = blur(H, nx, nz, Math.max(1, Math.round(1.5 / cell)), 1),
    B2 = blur(H, nx, nz, Math.max(2, Math.round(6 / cell)), 2);
  const at = (A, x, z) => {
    const fx = clamp((x - x0) / cell, 0, nx - 1.001),
      fz = clamp((z - z0) / cell, 0, nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + nx] * (1 - u) + A[k + nx + 1] * u) * v;
  };
  const sky = (x, z) => {
    const fx = clamp((x - x0) / cc, 0, cx - 1.001),
      fz = clamp((z - z0) / cc, 0, cz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * cx + i;
    return (K[k] * (1 - u) + K[k + 1] * u) * (1 - v) + (K[k + cx] * (1 - u) + K[k + cx + 1] * u) * v;
  };
  return {
    S,
    B1,
    B2,
    at,
    sky,
    //
    sun: (x, y, z) => sat(0.5 + (y - at(S, x, z)) / 0.8),
    //
    ao: (x, y, z, nx_, ny, nz_) => {
      const px = x + nx_ * 1.2,
        pz = z + nz_ * 1.2;
      return sat(
        1 - 0.35 * Math.max(0, at(B1, px, pz) - y - 0.3) - 0.06 * Math.max(0, at(B2, x + nx_ * 3, z + nz_ * 3) - y),
      );
    },
    broad: (x, z) => {
      const e = 4,
        gx = (at(B2, x + e, z) - at(B2, x - e, z)) / (2 * e),
        gz = (at(B2, x, z + e) - at(B2, x, z - e)) / (2 * e),
        l = Math.hypot(gx, 1, gz);
      return [-gx / l, 1 / l, -gz / l];
    },
    //
    fill(M, i, x, y, z, nx_, ny, nz_) {
      const o = i * 32,
        U = M.U,
        I = M.S;
      const px = x + nx_ * 0.8,
        py = y + ny * 0.8 + 0.3,
        pz = z + nz_ * 0.8;
      U[o + 20] = 255 * this.ao(x, y, z, nx_, ny, nz_);
      U[o + 21] = 255 * sat(sky(x + nx_ * 2.5, z + nz_ * 2.5) * 1.25);
      U[o + 22] = 255 * this.sun(px, py, pz);
      U[o + 23] = 255 * sat(0.3 + 0.5 * (1 - ny));
      const e = 4,
        gx = (at(B2, x + e, z) - at(B2, x - e, z)) / (2 * e),
        gz = (at(B2, x, z + e) - at(B2, x, z - e)) / (2 * e),
        l = 127 / Math.hypot(gx, 1, gz);
      I[o + 16] = -gx * l;
      I[o + 17] = l;
      I[o + 18] = -gz * l;
    },
  };
}
