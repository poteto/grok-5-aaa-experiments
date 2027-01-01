const N = 16,
  NN = N * N * N;
const D = new Float32Array(NN),
  ACC = new Float32Array(NN * 4),
  T1 = new Float32Array(N * N),
  T2 = new Float32Array(N * N);
export let EXT = new Float32Array(8192 * 2);

const SW = [
  [0, 0, 1.0],
  [1, 0, 0.8],
  [-1, 0, 0.8],
  [0, 1, 0.8],
  [0, -1, 0.8],
];

export function traceThicket(M, v0, v1, i0, i1, kappa = 1.0) {
  const { F, S, I } = M,
    n = v1 - v0;
  if (EXT.length < n * 2) EXT = new Float32Array(n * 4);
  let limbs = 0;
  for (let i = v0; i < v1; i += 4) if (S[i * 32 + 15] > 0) limbs++;
  if (limbs < 10) return false;
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = v0 * 8, e = v1 * 8; i < e; i += 8) {
    const x = F[i],
      y = F[i + 1],
      z = F[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const ext = Math.max(x1 - x0, y1 - y0, z1 - z0, 0.05),
    h = ext / (N - 3),
    inv = 1 / h;
  x0 -= 1.5 * h;
  y0 -= 1.5 * h;
  z0 -= 1.5 * h;
  D.fill(0);
  ACC.fill(0);
  const k = (0.25 * kappa * 1.6) / (h * h);
  const stp = i1 - i0 > 30000 ? 6 : 3;
  for (let t = i0; t < i1; t += stp) {
    const a = I[t] * 8,
      b = I[t + 1] * 8,
      c = I[t + 2] * 8;
    const ux = F[b] - F[a],
      uy = F[b + 1] - F[a + 1],
      uz = F[b + 2] - F[a + 2],
      vx = F[c] - F[a],
      vy = F[c + 1] - F[a + 1],
      vz = F[c + 2] - F[a + 2];
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx;
    const area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz) * k * (stp / 3);
    splat(
      D,
      (F[a] + (ux + vx) / 3 - x0) * inv - 0.5,
      (F[a + 1] + (uy + vy) / 3 - y0) * inv - 0.5,
      (F[a + 2] + (uz + vz) / 3 - z0) * inv - 0.5,
      area,
    );
  }
  let wsum = 0;
  for (const [sx, sz, w] of SW) {
    wsum += w;
    const len = Math.sqrt(1 + sx * sx + sz * sz),
      dx = -sx / len,
      dy = 1 / len,
      dz = -sz / len,
      kk = -len;
    let A = T1,
      B = T2;
    A.fill(1);
    for (let y = N - 1; y >= 0; y--) {
      for (let z = 0; z < N; z++)
        for (let x = 0; x < N; x++) {
          const qx = x - sx,
            qz = z - sz;
          const tin = qx < 0 || qx >= N || qz < 0 || qz >= N ? 1 : A[qz * N + qx];
          const c = (y * N + z) * N + x,
            d0 = D[c],
            tr = d0 > 1e-4 ? 1 / (1 - d0 * kk * (1 - 0.5 * d0 * kk)) : 1,
            tout = tin * tr;
          B[z * N + x] = tout;
          const v = w * (tin + tout) * 0.5;
          ACC[c * 4] += v * dx;
          ACC[c * 4 + 1] += v * dy;
          ACC[c * 4 + 2] += v * dz;
          ACC[c * 4 + 3] += v;
        }
      const s = A;
      A = B;
      B = s;
    }
  }
  const iw = 1 / wsum;
  for (let i = 0; i < n; i++) {
    const j = v0 + i,
      f = j * 8,
      b = j * 32;
    const o = (0.6 * h) / 127;
    const gx = (F[f] + S[b + 12] * o - x0) * inv - 0.5,
      gy = (F[f + 1] + S[b + 13] * o - y0) * inv - 0.5,
      gz = (F[f + 2] + S[b + 14] * o - z0) * inv - 0.5;
    sample(gx, gy, gz);
    const vis = O[3] * iw;
    EXT[i * 2] = vis;
    if (S[b + 15] > 0) {
      const q = 127 / (Math.sqrt(O[0] * O[0] + O[1] * O[1] + O[2] * O[2]) + 1e-6);
      S[b + 24] = cl(O[0] * q);
      S[b + 25] = cl(O[1] * q);
      S[b + 26] = cl(O[2] * q);
    }
  }
  return true;
}
const cl = (v) => (v < -127 ? -127 : v > 127 ? 127 : Math.round(v));
function splat(G, x, y, z, w) {
  const i = Math.floor(x),
    j = Math.floor(y),
    l = Math.floor(z),
    a = x - i,
    b = y - j,
    c = z - l,
    o = (j * N + l) * N + i,
    Y = N * N;
  G[o] += w * (1 - a) * (1 - b) * (1 - c);
  G[o + 1] += w * a * (1 - b) * (1 - c);
  G[o + N] += w * (1 - a) * (1 - b) * c;
  G[o + N + 1] += w * a * (1 - b) * c;
  G[o + Y] += w * (1 - a) * b * (1 - c);
  G[o + Y + 1] += w * a * b * (1 - c);
  G[o + Y + N] += w * (1 - a) * b * c;
  G[o + Y + N + 1] += w * a * b * c;
}
const O = new Float32Array(4);
function sample(x, y, z) {
  x = x < 0 ? 0 : x > N - 1.01 ? N - 1.01 : x;
  y = y < 0 ? 0 : y > N - 1.01 ? N - 1.01 : y;
  z = z < 0 ? 0 : z > N - 1.01 ? N - 1.01 : z;
  const i = x | 0,
    j = y | 0,
    l = z | 0,
    a = x - i,
    b = y - j,
    c = z - l,
    o = ((j * N + l) * N + i) * 4,
    Y = N * N * 4,
    Z = N * 4;
  for (let q = 0; q < 4; q++) {
    const p = o + q;
    const s0 = (ACC[p] * (1 - a) + ACC[p + 4] * a) * (1 - c) + (ACC[p + Z] * (1 - a) + ACC[p + Z + 4] * a) * c;
    const s1 =
      (ACC[p + Y] * (1 - a) + ACC[p + Y + 4] * a) * (1 - c) + (ACC[p + Y + Z] * (1 - a) + ACC[p + Y + Z + 4] * a) * c;
    O[q] = s0 * (1 - b) + s1 * b;
  }
}

export function packThicket(M, v0, v1, i0, i1, site) {
  if (v1 <= v0) return;
  const H = M.H,
    tr = (site.dist ?? 0) < 24 && traceThicket(M, v0, v1, i0, i1);
  for (let i = v0; i < v1; i++) {
    const o = i * 16 + 9,
      mode = H[o] > 24000 ? 2 : H[o] > 8000 ? 1 : 0;
    H[o] = (mode << 13) | (tr ? 4096 | Math.round(Math.min(1, Math.max(0, EXT[(i - v0) * 2])) * 4095) : 0);
  }
}
