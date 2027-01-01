import { clamp, mix, ss } from './plants-flora.js';

export function crownAO(d, v0, v1, o, k = 1, lo = 0.62) {
  const n = v1 - v0;
  if (n < 8) return;
  const st = Math.max(1, n >> 9);
  let cx = 0,
    cz = 0,
    c = 0,
    y0 = 1e9,
    y1 = -1e9;
  for (let i = v0; i < v1; i += st) {
    const q = i * 20;
    cx += d[q];
    cz += d[q + 2];
    c++;
    y0 = Math.min(y0, d[q + 1]);
    y1 = Math.max(y1, d[q + 1]);
  }
  cx /= c;
  cz /= c;
  let r2 = 0;
  for (let i = v0; i < v1; i += st) {
    const q = i * 20;
    r2 += (d[q] - cx) ** 2 + (d[q + 2] - cz) ** 2;
  }
  const R = Math.sqrt(r2 / c) * 1.5 + 0.05,
    H = Math.max(0.15, y1 - y0);
  for (let i = v0; i < v1; i++) {
    const q = i * 20,
      rho = Math.sqrt((d[q] - cx) ** 2 + (d[q + 2] - cz) ** 2) / R,
      h = (d[q + 1] - y0) / H;
    const open = clamp(
      0.55 * ss(0.15, 1.15, rho) + 0.55 * ss(0, 0.95, h) + 0.1 * (d[q + 4] > 0 ? 0.5 : -0.5) + 0.06 * (d[q + 7] - 0.5),
    );
    const own = clamp((1 - d[q + 11]) * 1.6, 0, 0.5);
    d[q + 11] = clamp(mix(1, mix(lo, 1, open) - own * 0.4, k), 0.45, 1);
  }
}

export function crowdAO(meshes, extra, k = 0.22, cell = 0.4) {
  const x0 = -7,
    y0 = -1,
    z0 = -30,
    nx = 34,
    ny = 28,
    nz = 104,
    G = new Float32Array(nx * ny * nz),
    inv = 1 / cell;
  const at = (x, y, z) => {
    const i = ((x - x0) * inv) | 0,
      j = ((y - y0) * inv) | 0,
      l = ((z - z0) * inv) | 0;
    return i < 0 || j < 0 || l < 0 || i >= nx || j >= ny || l >= nz ? -1 : (l * ny + j) * nx + i;
  };
  for (const d of meshes) {
    const a = d.d;
    for (let i = 0; i < d.n; i += 2) {
      const q = at(a[i * 20], a[i * 20 + 1], a[i * 20 + 2]);
      if (q >= 0) G[q] += 2;
    }
  }
  for (const [x, y, z, w] of extra) {
    const q = at(x, y, z);
    if (q >= 0) G[q] += w;
  }
  const A = new Float32Array(G.length);
  for (let l = 1; l < nz - 1; l++)
    for (let i = 1; i < nx - 1; i++) {
      let acc = 0;
      for (let j = ny - 1; j >= 0; j--) {
        const q = (l * ny + j) * nx + i,
          here = G[q] + 0.25 * (G[q + 1] + G[q - 1] + G[q + nx * ny] + G[q - nx * ny]);
        A[q] = 1 - k * (1 - Math.exp(-(acc + here * 0.5) / 900));
        acc = acc * 0.6 + here;
      }
    }
  for (const d of meshes) {
    if (d.skip) continue;
    const a = d.d;
    for (let i = 0; i < d.n; i++) {
      const o = i * 20,
        x = (a[o] - x0) * inv - 0.5,
        y = (a[o + 1] - y0) * inv - 0.5,
        z = (a[o + 2] - z0) * inv - 0.5,
        I = x | 0,
        J = y | 0,
        L = z | 0;
      if (I < 1 || J < 0 || L < 1 || I >= nx - 2 || J >= ny - 1 || L >= nz - 2) continue;
      const u = x - I,
        v = y - J,
        w = z - L,
        q = (L * ny + J) * nx + I,
        S = nx * ny;
      const f = (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + nx] * (1 - u) + A[q + nx + 1] * u) * v,
        g = (A[q + S] * (1 - u) + A[q + S + 1] * u) * (1 - v) + (A[q + S + nx] * (1 - u) + A[q + S + nx + 1] * u) * v;
      a[o + 11] = Math.max(0.4, a[o + 11] * (f * (1 - w) + g * w));
    }
  }
}
