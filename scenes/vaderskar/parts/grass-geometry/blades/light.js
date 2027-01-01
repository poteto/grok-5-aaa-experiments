import { TILE, bez, profile } from './swardfmt.js';

export const VG = 128,
  VY = 16;
const M = VG - 1,
  SH = 7,
  L2 = VG * VG;

export function makeVolume(top) {
  return { D: new Float32Array(L2 * VY), top, c: TILE / VG, cy: top / VY, area: 0 };
}
const P_ = [0, 0, 0],
  Q_ = [0, 0, 0];
export function splat(V, f, o, w, mat, k = 1) {
  const { D, c, cy } = V;
  const len = Math.hypot(f[o + 9] - f[o], f[o + 10] - f[o + 1], f[o + 11] - f[o + 2]) + 0.02,
    n = Math.max(3, Math.ceil(len / (c * 0.9)));
  bez(f, o, 0, Q_);
  for (let s = 1; s <= n; s++) {
    const t = s / n;
    bez(f, o, t, P_);
    const area = Math.hypot(P_[0] - Q_[0], P_[1] - Q_[1], P_[2] - Q_[2]) * 2 * w * profile(mat, t - 0.5 / n);
    const x = (Math.floor(((P_[0] + Q_[0]) * 0.5) / c) + VG * 4) & M,
      z = (Math.floor(((P_[2] + Q_[2]) * 0.5) / c) + VG * 4) & M,
      y = Math.min(VY - 1, Math.max(0, (((P_[1] + Q_[1]) * 0.5) / cy) | 0));
    D[(y << (2 * SH)) | (z << SH) | x] += (area * 0.5 * k) / (c * c * cy);
    V.area += area;
    Q_[0] = P_[0];
    Q_[1] = P_[1];
    Q_[2] = P_[2];
  }
}

export function sweep(V, d, out = new Float32Array(V.D.length)) {
  const { D, c, cy } = V,
    dy = Math.max(d[1], 0.2),
    path = cy / dy;
  const sx = ((d[0] / dy) * cy) / c,
    sz = ((d[2] / dy) * cy) / c;
  for (let i = 0; i < L2; i++) out[(VY - 1) * L2 + i] = D[(VY - 1) * L2 + i] * path * 0.5;
  const fx = sx + VG * 4,
    fz = sz + VG * 4,
    ix = Math.floor(fx),
    iz = Math.floor(fz),
    u = fx - ix,
    v = fz - iz;
  for (let y = VY - 2; y >= 0; y--) {
    const a = y * L2,
      b = a + L2;
    for (let z = 0; z < VG; z++) {
      const r0 = b + (((z + iz) & M) << SH),
        r1 = b + (((z + iz + 1) & M) << SH),
        ra = a + (z << SH);
      for (let x = 0; x < VG; x++) {
        const x0 = (x + ix) & M,
          x1 = (x0 + 1) & M;
        const t =
          (out[r0 + x0] * (1 - u) + out[r0 + x1] * u) * (1 - v) + (out[r1 + x0] * (1 - u) + out[r1 + x1] * u) * v;
        const up = (D[r0 + x0] * (1 - u) + D[r0 + x1] * u) * (1 - v) + (D[r1 + x0] * (1 - u) + D[r1 + x1] * u) * v;
        out[ra + x] = t + (up + D[ra + x]) * 0.5 * path;
      }
    }
  }
  return out;
}

export function sample(V, A, x, y, z) {
  const fx = x / V.c - 0.5 + VG * 4,
    fz = z / V.c - 0.5 + VG * 4;
  let fy = y / V.cy - 0.5;
  fy = fy < 0 ? 0 : fy > VY - 1.001 ? VY - 1.001 : fy;
  const ix = Math.floor(fx),
    iz = Math.floor(fz),
    iy = fy | 0,
    u = fx - ix,
    v = fz - iz,
    w = fy - iy;
  const x0 = ix & M,
    x1 = (ix + 1) & M,
    z0 = (iz & M) << SH,
    z1 = ((iz + 1) & M) << SH,
    a = iy << (2 * SH),
    b = a + L2;
  const l0 =
    (A[a + z0 + x0] * (1 - u) + A[a + z0 + x1] * u) * (1 - v) + (A[a + z1 + x0] * (1 - u) + A[a + z1 + x1] * u) * v;
  const l1 =
    (A[b + z0 + x0] * (1 - u) + A[b + z0 + x1] * u) * (1 - v) + (A[b + z1 + x0] * (1 - u) + A[b + z1 + x1] * u) * v;
  return l0 + (l1 - l0) * w;
}
