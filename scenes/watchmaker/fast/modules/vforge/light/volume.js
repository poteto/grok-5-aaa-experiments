export function sh1(c0, x, y, z, N) {
  if (c0 <= 1e-6) return 0;
  const l = 0.5 * Math.hypot(x, y, z);
  if (l < 1e-7) return c0;
  const R = Math.min(l / c0, 0.98),
    q = 0.5 * (1 + (0.5 * (x * N[0] + y * N[1] + z * N[2])) / l),
    p = 1 + 2 * R,
    a = (1 - R) / (1 + R);
  return c0 * (a + (1 - a) * (p + 1) * Math.pow(Math.max(q, 0), p));
}
export const evalSH = (a, N, o = 0) =>
  [0, 1, 2].map((k) => sh1(a[o + k * 4], a[o + k * 4 + 1], a[o + k * 4 + 2], a[o + k * 4 + 3], N));
export function sampleGrid(g, A, W, P, out, off = 0) {
  const gx = g.n[0],
    gy = g.n[1],
    gz = g.n[2];
  const fx = Math.min(gx - 1.001, Math.max(0, (P[0] - g.lo[0]) / g.cell - 0.5)),
    fy = Math.min(gy - 1.001, Math.max(0, (P[1] - g.lo[1]) / g.cell - 0.5)),
    fz = Math.min(gz - 1.001, Math.max(0, (P[2] - g.lo[2]) / g.cell - 0.5));
  const bx = Math.floor(fx),
    by = Math.floor(fy),
    bz = Math.floor(fz),
    ux = fx - bx,
    uy = fy - by,
    uz = fz - bz;
  for (let m = 0; m < W; m++) out[off + m] = 0;
  for (let c = 0; c < 8; c++) {
    const x = c & 1,
      y = (c >> 1) & 1,
      z = c >> 2,
      w = (x ? ux : 1 - ux) * (y ? uy : 1 - uy) * (z ? uz : 1 - uz);
    const o = (bx + x + gx * (by + y + gy * (bz + z))) * W;
    for (let m = 0; m < W; m++) out[off + m] += A[o + m] * w;
  }
  return out;
}
export function fineW(g, P) {
  let m = 1e9;
  for (let k = 0; k < 3; k++) m = Math.min(m, P[k] - g.lo[k], g.lo[k] + g.n[k] * g.cell - P[k]);
  const t = Math.min(1, Math.max(0, m / (1.5 * g.cell)));
  return t * t * (3 - 2 * t);
}
export function sampleAll(G, As, W, P, out = new Float32Array(W)) {
  const w = fineW(G[0], P);
  if (w >= 1) return sampleGrid(G[0], As[0], W, P, out);
  sampleGrid(G[1], As[1], W, P, out);
  if (w > 0) {
    const t = sampleGrid(G[0], As[0], W, P, new Float32Array(W));
    for (let m = 0; m < W; m++) out[m] += (t[m] - out[m]) * w;
  }
  return out;
}
export function pack(G, As) {
  const W = Math.max(...G.map((g) => g.n[0] * g.n[1])),
    H = G.reduce((a, g) => a + g.n[2] * 4, 0),
    data = new Float32Array(W * H * 4);
  const lo = new Float32Array(8),
    n = new Float32Array(8);
  let row = 0;
  G.forEach((g, gi) => {
    const [gx, gy, gz] = g.n,
      A = As[gi];
    lo.set([...g.lo, g.cell], gi * 4);
    n.set([gx, gy, gz, row], gi * 4);
    for (let k = 0; k < gz; k++)
      for (let j = 0; j < gy; j++)
        for (let i = 0; i < gx; i++)
          for (let c = 0; c < 4; c++) {
            const s = (i + gx * (j + gy * k)) * 16 + c * 4,
              d = ((row + c * gz + k) * W + i + j * gx) * 4;
            data[d] = A[s];
            data[d + 1] = A[s + 1];
            data[d + 2] = A[s + 2];
            data[d + 3] = A[s + 3];
          }
    row += gz * 4;
  });
  return { data, W, H, lo, n };
}
