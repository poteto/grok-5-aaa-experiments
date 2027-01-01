import { LEAF_F } from './kit.js';

export function density(recs, extra, vs = 0.1) {
  const lo = [-6, -0.6, -28.5],
    dim = [120, 126, 380].map((d) => Math.round((d * 0.1) / vs));
  const [nx, ny, nz] = dim,
    g = new Float32Array(nx * ny * nz),
    inv = 1 / (vs * vs * vs);
  const lx = lo[0],
    ly = lo[1],
    lz = lo[2];
  const add = (x, y, z, a) => {
    const i = Math.floor((x - lx) / vs),
      j = Math.floor((y - ly) / vs),
      k = Math.floor((z - lz) / vs);
    if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) g[i + nx * (j + ny * k)] += a * inv;
  };
  for (const r of recs) {
    const A = r.leaves;
    for (let i = 0; i < A.length; i += LEAF_F) {
      if (A[i + 12] > 5) continue;
      const h = A[i + 3] * 0.5;
      add(A[i] + A[i + 4] * h, A[i + 1] + A[i + 5] * h, A[i + 2] + A[i + 6] * h, A[i + 3] * A[i + 7] * 0.65);
    }
  }
  if (extra) extra(add);
  const max = 40,
    out = new Uint8Array(g.length);
  for (let i = 0; i < g.length; i++) if (g[i] !== 0) out[i] = Math.min(255, Math.round((g[i] / max) * 255));
  return { lo, dim, vs, max, out };
}

export function meshDensity(parts) {
  return (add) => {
    for (const p of parts) {
      if (p.mat !== 'leaf' || !p.geometry || p.far) continue;
      const P = p.geometry.position,
        I = p.geometry.index,
        M = p.instances;
      const ni = M ? M.length / 16 : 1,
        step = ni > 8 ? 3 : 1;
      for (let t = 0; t < I.length; t += 3 * step) {
        const a = I[t] * 3,
          b = I[t + 1] * 3,
          c = I[t + 2] * 3;
        const ux = P[b] - P[a],
          uy = P[b + 1] - P[a + 1],
          uz = P[b + 2] - P[a + 2],
          vx = P[c] - P[a],
          vy = P[c + 1] - P[a + 1],
          vz = P[c + 2] - P[a + 2];
        const ar = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * step;
        const x = (P[a] + P[b] + P[c]) / 3,
          y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
          z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
        if (!M) add(x, y, z, ar);
        else
          for (let k = 0; k < ni; k++) {
            const m = k * 16;
            add(
              M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3],
              M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7],
              M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11],
              ar,
            );
          }
      }
    }
  };
}
