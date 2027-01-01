import { rng, clamp, sstep, mix, fbm3, noise3 } from './util.js';

const REPOSE = Math.tan((33 * Math.PI) / 180);

export function screeField(sources, box, ground, o = {}) {
  const r = rng(o.seed || 5),
    cell = o.cell || 1,
    [x0, z0, x1, z1] = box;
  const nx = Math.ceil((x1 - x0) / cell) + 1,
    nz = Math.ceil((z1 - z0) / cell) + 1,
    N = nx * nz;
  const G = new Float32Array(N),
    H = new Float32Array(N).fill(-1e9);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) G[k * nx + i] = ground(x0 + i * cell, z0 + k * cell);
  for (const s of sources) {
    const i = Math.round((s.x - x0) / cell),
      k = Math.round((s.z - z0) / cell);
    if (i < 0 || k < 0 || i >= nx || k >= nz) continue;
    const q = k * nx + i;
    if (s.y > H[q]) H[q] = s.y;
  }
  const d1 = cell * REPOSE,
    d2 = d1 * 1.4142,
    d3 = d1 * 2.2361;
  const F = [
    [-1, 0, d1],
    [0, -1, d1],
    [-1, -1, d2],
    [1, -1, d2],
    [-2, -1, d3],
    [2, -1, d3],
    [-1, -2, d3],
    [1, -2, d3],
  ];
  for (let it = 0; it < 2; it++) {
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const q = k * nx + i;
        for (const [a, b, w] of F) {
          const ii = i + a,
            kk = k + b;
          if (ii >= 0 && ii < nx && kk >= 0) {
            const v = H[kk * nx + ii] - w;
            if (v > H[q]) H[q] = v;
          }
        }
      }
    for (let k = nz - 1; k >= 0; k--)
      for (let i = nx - 1; i >= 0; i--) {
        const q = k * nx + i;
        for (const [a, b, w] of F) {
          const ii = i - a,
            kk = k - b;
          if (ii >= 0 && ii < nx && kk < nz) {
            const v = H[kk * nx + ii] - w;
            if (v > H[q]) H[q] = v;
          }
        }
      }
  }
  const S = o.scale || 10,
    seed = (o.seed || 5) * 1.3,
    sink = Math.max(0.15, cell * 0.6);
  const Y = new Float32Array(N),
    D = new Float32Array(N),
    C = new Float32Array(N);
  const cx = o.cx ?? (x0 + x1) / 2,
    cz = o.cz ?? z0;
  let maxD = 1e-3;
  for (let q = 0; q < N; q++) {
    D[q] = H[q] - G[q];
    if (D[q] > maxD) maxD = D[q];
  }
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const q = k * nx + i,
        x = x0 + i * cell,
        z = z0 + k * cell;
      const kk = S * 0.12,
        d = D[q],
        sm = Math.max(kk - Math.abs(d), 0) / kk;
      let y = Math.max(H[q], G[q]) + sm * sm * kk * 0.25;
      const ang = Math.atan2(x - cx, z - cz),
        rad = Math.hypot(x - cx, z - cz);
      const run = noise3(ang * 9 + seed, rad / (S * 1.5), 0.5),
        lump = fbm3(x / (S * 0.5), seed, z / (S * 0.5), 3);
      const on = sstep(-kk, kk, d);
      y += (run * 0.035 + lump * 0.03) * S * on;
      const border = sstep(0, 4, Math.min(i, k, nx - 1 - i, nz - 1 - k));
      const w = on * border;
      Y[q] = mix(G[q] - sink, y, w);
      D[q] = Math.max(0, Y[q] - G[q]);
      C[q] = clamp(
        (o.snow ?? 0.62) - run * 0.35 + lump * 0.25 + 0.25 * (1 - sstep(0, maxD * 0.35, D[q])) + (1 - w) * 0.6,
      );
    }
  const P = [],
    I = [],
    A = [],
    id = new Int32Array(N).fill(-1);
  const V = (q) => {
    if (id[q] < 0) {
      id[q] = P.length / 3;
      P.push(x0 + (q % nx) * cell, Y[q], z0 + ((q / nx) | 0) * cell);
      A.push(C[q]);
    }
    return id[q];
  };
  for (let k = 0; k < nz - 1; k++)
    for (let i = 0; i < nx - 1; i++) {
      const q = k * nx + i;
      if (Math.max(D[q], D[q + 1], D[q + nx], D[q + nx + 1]) <= 0) continue;
      const a = V(q),
        b = V(q + 1),
        c = V(q + nx),
        d = V(q + nx + 1);
      I.push(a, c, d, a, d, b);
    }
  const at = (x, z) => {
    const fx = clamp((x - x0) / cell, 0, nx - 1.001),
      fz = clamp((z - z0) / cell, 0, nz - 1.001),
      i = fx | 0,
      k = fz | 0,
      u = fx - i,
      v = fz - k,
      q = k * nx + i;
    return Math.max(G[q], (Y[q] * (1 - u) + Y[q + 1] * u) * (1 - v) + (Y[q + nx] * (1 - u) + Y[q + nx + 1] * u) * v);
  };
  const blocks = [],
    nb = o.blocks ?? 60,
    dmin = o.dmin || S * 0.06,
    dmax = o.dmax || S * 0.35;
  for (let t = 0; t < nb * 12 && blocks.length < nb; t++) {
    const i = r.int(1, nx - 2),
      k = r.int(1, nz - 2),
      q = k * nx + i,
      rel = (H[q] - G[q]) / maxD;
    const d = Math.min(dmax, dmin / Math.sqrt(1 - r() * (1 - (dmin / dmax) ** 2)));
    const big = (d - dmin) / (dmax - dmin);
    const want = mix(0.3, -0.05, big);
    if (Math.abs(rel - want) > 0.25 + 0.1 * (1 - big) || r() > 0.8) continue;
    const x = x0 + (i + r() - 0.5) * cell,
      z = z0 + (k + r() - 0.5) * cell;
    blocks.push([x, at(x, z), z, d, r() * 6.283]);
  }
  return { pos: new Float32Array(P), tri: new Uint32Array(I), cover: new Float32Array(A), blocks };
}
