export function lodField(cache, impact) {
  const cell = 0.1,
    M = 2,
    W = cache.nx * cache.cell,
    D = cache.nz * cache.cell;
  const x0 = cache.x0 - M,
    z0 = cache.z0 - M,
    n = Math.ceil((W + 2 * M) / cell) + 1,
    m = Math.ceil((D + 2 * M) / cell) + 1;
  const P = new Float32Array(n * m).fill(1e5),
    C = new Float32Array(n * m);
  for (let j = 0; j < cache.nz; j += 4)
    for (let i = 0; i < cache.nx; i += 4)
      if (Math.abs(cache.final[j * cache.nx + i]) > 0.012)
        P[Math.round((j * cache.cell + M) / cell) * n + Math.round((i * cache.cell + M) / cell)] = 0;
  const r = (k, o, w) => {
    if (P[o] + w < P[k]) P[k] = P[o] + w;
  };
  for (let j = 1; j < m - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      r(k, k - 1, 1);
      r(k, k - n, 1);
      r(k, k - n - 1, 1.414);
      r(k, k - n + 1, 1.414);
    }
  for (let j = m - 2; j > 0; j--)
    for (let i = n - 2; i > 0; i--) {
      const k = j * n + i;
      r(k, k + 1, 1);
      r(k, k + n, 1);
      r(k, k + n - 1, 1.414);
      r(k, k + n + 1, 1.414);
    }
  const data = new Float32Array(n * m * 2);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      P[k] *= cell;
      C[k] = impact
        ? Math.max(0, Math.hypot(x0 + i * cell - impact.position[0], z0 + j * cell - impact.position[2]) - 0.45)
        : 1e4;
      data[k * 2] = P[k];
      data[k * 2 + 1] = C[k];
    }
  const pyr = [{ n, m, P, C }];
  while (pyr.at(-1).n > 1 || pyr.at(-1).m > 1) {
    const o = pyr.at(-1),
      pn = (o.n + 1) >> 1,
      pm = (o.m + 1) >> 1,
      p = new Float32Array(pn * pm).fill(1e4),
      c = new Float32Array(pn * pm).fill(1e4);
    for (let j = 0; j < o.m; j++)
      for (let i = 0; i < o.n; i++) {
        const k = (j >> 1) * pn + (i >> 1),
          s = j * o.n + i;
        p[k] = Math.min(p[k], o.P[s]);
        c[k] = Math.min(c[k], o.C[s]);
      }
    pyr.push({ n: pn, m: pm, P: p, C: c });
  }
  return { x0, z0, x1: x0 + (n - 1) * cell, z1: z0 + (m - 1) * cell, cell, n, m, data, pyr };
}
