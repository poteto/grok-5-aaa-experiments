export function bindMap(P, { cell = 0.015, pad = 0.12, max = 400000 } = {}) {
  const n = P.length / 3;
  if (!n) return () => -1;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n * 3; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = P[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  const ext = lo.map((v, k) => hi[k] - v + 2 * pad);
  cell = Math.max(cell, Math.cbrt((ext[0] * ext[1] * ext[2]) / max));
  const inv = 1 / cell,
    [nx, ny, nz] = ext.map((e) => Math.floor(e * inv) + 1),
    N = nx * ny * nz,
    sx = ny * nz;
  const x0 = lo[0] - pad,
    y0 = lo[1] - pad,
    z0 = lo[2] - pad;
  const G = new Int32Array(N).fill(-1),
    Q = new Int32Array(N);
  let tail = 0;
  for (let v = 0; v < n; v++) {
    const c =
      (((P[v * 3] - x0) * inv) | 0) * sx + (((P[v * 3 + 1] - y0) * inv) | 0) * nz + (((P[v * 3 + 2] - z0) * inv) | 0);
    if (G[c] < 0) {
      G[c] = v;
      Q[tail++] = c;
    }
  }
  for (let h = 0; h < tail; h++) {
    const c = Q[h],
      v = G[c],
      k = c % nz,
      r = (c - k) / nz,
      j = r % ny,
      i = (r - j) / ny;
    let d;
    if (i > 0 && G[(d = c - sx)] < 0) {
      G[d] = v;
      Q[tail++] = d;
    }
    if (i < nx - 1 && G[(d = c + sx)] < 0) {
      G[d] = v;
      Q[tail++] = d;
    }
    if (j > 0 && G[(d = c - nz)] < 0) {
      G[d] = v;
      Q[tail++] = d;
    }
    if (j < ny - 1 && G[(d = c + nz)] < 0) {
      G[d] = v;
      Q[tail++] = d;
    }
    if (k > 0 && G[(d = c - 1)] < 0) {
      G[d] = v;
      Q[tail++] = d;
    }
    if (k < nz - 1 && G[(d = c + 1)] < 0) {
      G[d] = v;
      Q[tail++] = d;
    }
  }
  return (x, y, z) => {
    let i = ((x - x0) * inv) | 0,
      j = ((y - y0) * inv) | 0,
      k = ((z - z0) * inv) | 0;
    i = i < 0 ? 0 : i >= nx ? nx - 1 : i;
    j = j < 0 ? 0 : j >= ny ? ny - 1 : j;
    k = k < 0 ? 0 : k >= nz ? nz - 1 : k;
    return G[i * sx + j * nz + k];
  };
}
