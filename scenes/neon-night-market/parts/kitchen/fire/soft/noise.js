export const NZ = 64;

function hash(x, y, z, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(s, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function lattice(n, seed) {
  const g = new Float32Array(n * n * n * 3);
  for (let k = 0; k < n; k++)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = hash(i, j, k, seed) * 6.2832,
          z = hash(i, j, k, seed + 7) * 2 - 1,
          r = Math.sqrt(1 - z * z),
          o = ((k * n + j) * n + i) * 3;
        g[o] = r * Math.cos(a);
        g[o + 1] = r * Math.sin(a);
        g[o + 2] = z;
      }
  const wrap = (i) => ((i % n) + n) % n;
  return (x, y, z) => {
    x *= n;
    y *= n;
    z *= n;
    const ix = Math.floor(x),
      iy = Math.floor(y),
      iz = Math.floor(z),
      fx = x - ix,
      fy = y - iy,
      fz = z - iz;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
      v = fy * fy * fy * (fy * (fy * 6 - 15) + 10),
      w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const x0 = wrap(ix) * 3,
      x1 = wrap(ix + 1) * 3,
      y0 = wrap(iy) * n * 3,
      y1 = wrap(iy + 1) * n * 3,
      z0 = wrap(iz) * n * n * 3,
      z1 = wrap(iz + 1) * n * n * 3;
    const gx = fx - 1,
      gy = fy - 1,
      gz = fz - 1,
      U = 1 - u,
      V = 1 - v,
      W = 1 - w;
    let s = 0,
      o = z0 + y0 + x0;
    s += (g[o] * fx + g[o + 1] * fy + g[o + 2] * fz) * U * V * W;
    o = z0 + y0 + x1;
    s += (g[o] * gx + g[o + 1] * fy + g[o + 2] * fz) * u * V * W;
    o = z0 + y1 + x0;
    s += (g[o] * fx + g[o + 1] * gy + g[o + 2] * fz) * U * v * W;
    o = z0 + y1 + x1;
    s += (g[o] * gx + g[o + 1] * gy + g[o + 2] * fz) * u * v * W;
    o = z1 + y0 + x0;
    s += (g[o] * fx + g[o + 1] * fy + g[o + 2] * gz) * U * V * w;
    o = z1 + y0 + x1;
    s += (g[o] * gx + g[o + 1] * fy + g[o + 2] * gz) * u * V * w;
    o = z1 + y1 + x0;
    s += (g[o] * fx + g[o + 1] * gy + g[o + 2] * gz) * U * v * w;
    o = z1 + y1 + x1;
    s += (g[o] * gx + g[o + 1] * gy + g[o + 2] * gz) * u * v * w;
    return s;
  };
}

let fireCache = null;
export function fireNoise() {
  return (fireCache ||= makeFireNoise());
}
function makeFireNoise() {
  const N = NZ,
    M = N * N * N;
  const H = 32,
    pot = [0, 1, 2].map((c) => {
      const L = [lattice(4, 10 + c), lattice(8, 20 + c)],
        o = new Float32Array(H * H * H);
      for (let k = 0; k < H; k++)
        for (let j = 0; j < H; j++)
          for (let i = 0; i < H; i++)
            o[(k * H + j) * H + i] = L[0](i / H, j / H, k / H) + 0.45 * L[1](i / H, j / H, k / H);
      return o;
    });
  const J = (i, j, k) => ((k + H) % H) * H * H + ((j + H) % H) * H + ((i + H) % H);
  const vel = new Float32Array(H * H * H * 3);
  let mx = 1e-6;
  for (let k = 0; k < H; k++)
    for (let j = 0; j < H; j++)
      for (let i = 0; i < H; i++) {
        const d = (c, a, b, e) => pot[c][J(i + a, j + b, k + e)] - pot[c][J(i - a, j - b, k - e)],
          o = J(i, j, k) * 3;
        vel[o] = d(2, 0, 1, 0) - d(1, 0, 0, 1);
        vel[o + 1] = d(0, 0, 0, 1) - d(2, 1, 0, 0);
        vel[o + 2] = d(1, 1, 0, 0) - d(0, 0, 1, 0);
        mx = Math.max(mx, Math.hypot(vel[o], vel[o + 1], vel[o + 2]));
      }
  const L = [lattice(4, 1), lattice(8, 2), lattice(16, 3), lattice(32, 4)];
  const disp = new Float32Array(M * 3),
    f = new Float32Array(M),
    st = 0.035 / mx,
    [L0, L1, L2, L3] = L;
  for (let k = 0; k < N; k++)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = i / N,
          y = j / N,
          z = k / N;
        let px = x,
          py = y,
          pz = z;
        for (let s = 0; s < 6; s++) {
          const gx = px * H,
            gy = py * H,
            gz = pz * H,
            gi = Math.floor(gx),
            gj = Math.floor(gy),
            gk = Math.floor(gz),
            a = gx - gi,
            b = gy - gj,
            c = gz - gk;
          const i0 = (gi & 31) * 3,
            i1 = ((gi + 1) & 31) * 3,
            j0 = (gj & 31) * 96,
            j1 = ((gj + 1) & 31) * 96,
            k0 = (gk & 31) * 3072,
            k1 = ((gk + 1) & 31) * 3072;
          let vx = 0,
            vy = 0,
            vz = 0;
          for (let q = 0; q < 4; q++) {
            const wb = q & 1 ? b : 1 - b,
              wc = q & 2 ? c : 1 - c,
              row = (q & 2 ? k1 : k0) + (q & 1 ? j1 : j0);
            let w = (1 - a) * wb * wc,
              o = row + i0;
            vx += vel[o] * w;
            vy += vel[o + 1] * w;
            vz += vel[o + 2] * w;
            w = a * wb * wc;
            o = row + i1;
            vx += vel[o] * w;
            vy += vel[o + 1] * w;
            vz += vel[o + 2] * w;
          }
          px -= vx * st;
          py -= vy * st;
          pz -= vz * st;
        }
        const o = (k * N + j) * N + i;
        disp[o * 3] = px - x;
        disp[o * 3 + 1] = py - y;
        disp[o * 3 + 2] = pz - z;
        f[o] = L0(px, py, pz) + 0.55 * L1(px, py, pz) + 0.3 * L2(px, py, pz) + 0.16 * L3(px, py, pz);
      }
  let mean = 0,
    sd = 0;
  for (let i = 0; i < M; i++) mean += f[i];
  mean /= M;
  for (let i = 0; i < M; i++) sd += (f[i] - mean) ** 2;
  sd = Math.sqrt(sd / M);
  let ds = 0;
  for (let i = 0; i < M * 3; i++) ds += disp[i] ** 2;
  ds = Math.sqrt(ds / (M * 3));
  const out = new Uint8Array(M * 4),
    q8 = (x) => Math.max(0, Math.min(255, Math.round(127.5 + x * 127.5)));
  for (let i = 0; i < M; i++) {
    for (let c = 0; c < 3; c++) out[i * 4 + c] = q8(disp[i * 3 + c] / (ds * 2.5));
    out[i * 4 + 3] = q8((f[i] - mean) / (sd * 2.5));
  }
  return out;
}
