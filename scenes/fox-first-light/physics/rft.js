const T = [
  [0, 0, 0, 0.00212, -0.06796, -0.02634],
  [3, 0, 0, 0.01992, -0.00736, 0.02927],
  [1, 0, 0, -0.0232, -0.10941, -0.03436],
  [0, 3, 0, -0.45961, 0.63758, 0.95406],
  [0, 1, 0, -0.2089, 0.04725, 0.45256],
  [0, 0, 3, 0.40799, 0.08997, -0.00131],
  [0, 0, 1, -0.43083, -0.06914, 0.00835],
  [1, 2, 0, -0.10107, 0.21069, -0.11028],
  [2, 0, 0, -0.00259, -0.05835, 0.02553],
  [2, 1, 0, -0.06576, 0.04748, 0.01487],
  [0, 2, 0, 0.48872, -0.6588, -1.3129],
  [0, 1, 2, 0.05664, 0.20406, -0.0273],
  [0, 0, 2, -0.00415, -0.11985, -0.05532],
  [0, 2, 1, -0.09269, 0.18519, 0.10911],
  [1, 1, 0, 0.07204, -0.25739, 0.0679],
  [2, 0, 1, 0.01892, 0.04934, -0.04097],
  [0, 1, 1, -0.0275, -0.26834, -0.16404],
  [1, 0, 2, 0.01033, 0.13527, 0.07881],
  [1, 0, 1, -0.08772, 0.02692, 0.02287],
  [1, 1, 1, 0.1512, -0.33207, -0.27519],
];
export const RFT_DOWN = 0.876;

export function rftAlpha(nx, ny, nz, vx, vy, vz, out) {
  const p3 = nx * vx + ny * vy + nz * vz;
  if (p3 < 0) {
    out[0] = out[1] = out[2] = 0;
    return out;
  }
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const p1 = -vy,
    p2 = -ny,
    q3 = nx * vx + ny * vy + nz * vz;
  const A = [1, p1, p1 * p1, p1 * p1 * p1],
    B = [1, p2, p2 * p2, p2 * p2 * p2],
    C = [1, q3, q3 * q3, q3 * q3 * q3];
  let f1 = 0,
    f2 = 0,
    f3 = 0;
  for (let i = 0; i < 20; i++) {
    const r = T[i],
      w = A[r[0]] * B[r[1]] * C[r[2]];
    f1 += w * r[3];
    f2 += w * r[4];
    f3 += w * r[5];
  }
  out[0] = f1 * nx + f2 * vx;
  out[1] = f1 * ny + f2 * vy - f3;
  out[2] = f1 * nz + f2 * vz;
  return out;
}
const DIRS = [];
for (let i = 0; i < 26; i++) {
  const y = 1 - (2 * i + 1) / 26,
    r = Math.sqrt(1 - y * y),
    a = i * 2.39996;
  DIRS.push([r * Math.cos(a), y, r * Math.sin(a)]);
}
const tmp = [0, 0, 0];

export function rftSphere(R, depth, vx, vy, vz, sigma, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  const s = Math.hypot(vx, vy, vz);
  if (s < 1e-9) return out;
  const dA = (4 * Math.PI * R * R) / DIRS.length;
  for (const n of DIRS) {
    const d = depth - n[1] * R;
    if (d <= 0) continue;
    rftAlpha(n[0], n[1], n[2], vx / s, vy / s, vz / s, tmp);
    const k = (sigma(d) * dA) / RFT_DOWN;
    for (let j = 0; j < 3; j++) out[j] += k * tmp[j];
  }
  return out;
}
