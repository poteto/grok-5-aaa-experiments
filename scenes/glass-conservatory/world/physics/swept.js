export function swept(a, site, cell = 0.2) {
  const D = a.data,
    W = D.bones * 12,
    P = D.pose,
    c = site.center,
    reach = site.radius * 1.3,
    floor = site.kind === 'float' || site.kind === 'hang' ? -9 : site.at[1] + 0.3,
    cells = new Map();
  for (const p of a.parts) {
    const G = p.geometry.position,
      n = G.length / 3,
      st = Math.max(1, (n / 1500) | 0);
    for (let f = 0; f < D.n; f += Math.max(1, (D.n / 10) | 0))
      for (let v = 0; v < n; v += st) {
        const o = f * W + p.bind[v * 3] * 12;
        if (P[o] === 0 && P[o + 1] === 0 && P[o + 2] === 0) continue;
        if (P[o] === 1 && P[o + 5] === 1 && P[o + 10] === 1 && P[o + 3] === 0 && P[o + 7] === 0 && P[o + 11] === 0)
          continue;
        const x = G[v * 3],
          y = G[v * 3 + 1],
          z = G[v * 3 + 2];
        const X = P[o] * x + P[o + 1] * y + P[o + 2] * z + P[o + 3],
          Y = P[o + 4] * x + P[o + 5] * y + P[o + 6] * z + P[o + 7],
          Z = P[o + 8] * x + P[o + 9] * y + P[o + 10] * z + P[o + 11];
        if (Y < floor || Math.hypot(X - c[0], Y - c[1], Z - c[2]) > reach) continue;
        const k =
          (Math.floor(X / cell) + 512) * 1048576 + (Math.floor(Y / cell) + 512) * 1024 + Math.floor(Z / cell) + 512;
        cells.set(k, (cells.get(k) || 0) + 1);
      }
  }
  return [...cells]
    .filter((e) => e[1] > 3)
    .sort((u, v) => v[1] - u[1] || u[0] - v[0])
    .slice(0, 40)
    .map(([k]) => ({
      center: [Math.floor(k / 1048576), Math.floor(k / 1024) % 1024, k % 1024].map((i) => (i - 512 + 0.5) * cell),
      radius: cell * 0.55,
    }));
}
