function edtLine(g, n, off, stride, f, d, v, z) {
  for (let q = 0; q < n; q++) f[q] = g[off + q * stride];
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s;
    for (;;) {
      const p = v[k];
      s = (f[q] + q * q - (f[p] + p * p)) / (2 * (q - p));
      if (s <= z[k]) k--;
      else break;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
  for (let q = 0; q < n; q++) g[off + q * stride] = d[q];
}

function edt(g, nx, ny, nz) {
  const m = Math.max(nx, ny, nz);
  const f = new Float64Array(m),
    d = new Float64Array(m),
    v = new Int32Array(m),
    z = new Float64Array(m + 1);
  const sxy = nx * ny;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) edtLine(g, nx, k * sxy + j * nx, 1, f, d, v, z);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) edtLine(g, ny, k * sxy + i, nx, f, d, v, z);
  if (nz > 1) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) edtLine(g, nz, j * nx + i, sxy, f, d, v, z);
}

export function signedDistance(mask, nx, ny, nz, cell) {
  const n = mask.length,
    out = new Float32Array(n),
    inn = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = mask[i] ? 0 : 1e10;
    inn[i] = mask[i] ? 1e10 : 0;
  }
  edt(out, nx, ny, nz);
  edt(inn, nx, ny, nz);
  for (let i = 0; i < n; i++) out[i] = mask[i] ? -(Math.sqrt(inn[i]) - 0.5) * cell : (Math.sqrt(out[i]) - 0.5) * cell;
  return out;
}
