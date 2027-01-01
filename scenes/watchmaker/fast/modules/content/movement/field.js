export const EXT = 26,
  N = 208,
  CELL = (2 * EXT) / N;
export function raster(P, I, M, n, ext, fn) {
  const k = n / (2 * ext),
    V = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    V[i] = (M[0] * x + M[4] * y + M[8] * z + M[12] + ext) * k - 0.5;
    V[i + 1] = M[1] * x + M[5] * y + M[9] * z + M[13];
    V[i + 2] = (-(M[2] * x + M[6] * y + M[10] * z + M[14]) + ext) * k - 0.5;
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ax = V[a],
      ay = V[a + 2],
      bx = V[b],
      by = V[b + 2],
      cx = V[c],
      cy = V[c + 2];
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(det) < 1e-9) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      x1 = Math.min(n - 1, Math.floor(Math.max(ax, bx, cx)));
    if (x1 < x0) continue;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
      y1 = Math.min(n - 1, Math.floor(Math.max(ay, by, cy))),
      inv = 1 / det;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const w0 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) * inv,
          w1 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) * inv;
        if (w0 < -1e-4 || w1 < -1e-4 || w0 + w1 > 1.0001) continue;
        fn(y * n + x, w0 * V[a + 1] + w1 * V[b + 1] + (1 - w0 - w1) * V[c + 1]);
      }
  }
}
export const cellOf = (x, y) =>
  Math.min(N - 1, Math.max(0, ((y + EXT) / CELL) | 0)) * N + Math.min(N - 1, Math.max(0, ((x + EXT) / CELL) | 0));
export function fixed(m) {
  const f = m.nodeByName.frame;
  return m.parts.filter((p) => !p.extra && (p.node === f || m.nodes[p.node].parent === f));
}
export function heightField(m) {
  const top = new Float32Array(N * N).fill(m.layout.levels.bottom);
  for (const p of fixed(m))
    raster(p.mesh.positions, p.mesh.indices, m.nodes[p.node].world, N, EXT, (i, h) => {
      if (h > top[i]) top[i] = h;
    });
  top.height = (x, y) => top[cellOf(x, y)];
  return top;
}
