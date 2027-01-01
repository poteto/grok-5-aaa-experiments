export function shoreField(H, nx, nz, cell) {
  const N = nx * nz,
    m = Math.max(nx, nz);
  const f = new Float64Array(m),
    d = new Float64Array(m),
    v = new Int32Array(m),
    z = new Float64Array(m + 1);
  const line = (g, n, off, st) => {
    for (let q = 0; q < n; q++) f[q] = g[off + q * st];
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
    for (let q = 0; q < n; q++) g[off + q * st] = d[q];
  };
  const out = new Float32Array(N),
    inn = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const l = H[i] > 0;
    out[i] = l ? 0 : 1e10;
    inn[i] = l ? 1e10 : 0;
  }
  for (const g of [out, inn]) {
    for (let k = 0; k < nz; k++) line(g, nx, k * nx, 1);
    for (let i = 0; i < nx; i++) line(g, nz, i, nx);
  }
  for (let i = 0; i < N; i++)
    out[i] = Math.max(
      -100,
      Math.min(200, H[i] > 0 ? -(Math.sqrt(inn[i]) - 0.5) * cell : (Math.sqrt(out[i]) - 0.5) * cell),
    );
  return out;
}

export function makeGround(G, H, land = H) {
  const { x0, z0, cell, nx, nz } = G;
  const inside = (x, z) => x >= x0 && z >= z0 && x < x0 + nx * cell && z < z0 + nz * cell;
  const at = (x, z) =>
    H[
      Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / cell))) * nx +
        Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / cell)))
    ];
  const s = Math.max(1, Math.round(1 / cell)),
    sx = Math.floor(nx / s),
    sz = Math.floor(nz / s),
    L = new Float32Array(sx * sz);
  for (let k = 0; k < sz; k++)
    for (let i = 0; i < sx; i++) {
      let a = 0;
      for (let b = 0; b < s; b++) for (let c = 0; c < s; c++) a += land[(k * s + b) * nx + i * s + c];
      L[k * sx + i] = a / (s * s);
    }
  const D = shoreField(L, sx, sz, cell * s),
    sc = cell * s;
  const shore = (x, z) => {
    const fx = Math.min(sx - 1.001, Math.max(0, (x - x0) / sc - 0.5)),
      fz = Math.min(sz - 1.001, Math.max(0, (z - z0) / sc - 0.5));
    const i = fx | 0,
      k = fz | 0,
      u = fx - i,
      w = fz - k,
      o = i + sx * k;
    return (D[o] * (1 - u) + D[o + 1] * u) * (1 - w) + (D[o + sx] * (1 - u) + D[o + sx + 1] * u) * w;
  };
  return { ...G, H, at, inside, shore, field: { x0, z0, cell: sc, nx: sx, nz: sz, D } };
}
