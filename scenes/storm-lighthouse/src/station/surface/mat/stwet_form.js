export function bakeForm(device, g) {
  if (!g?.f || !g.idx || !g.ni) return null;
  const F = g.f,
    B = g.b,
    I = g.idx,
    cell = 1.5;
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < g.nv; i += 7)
    for (let k = 0; k < 3; k++) {
      const v = F[i * 8 + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  lo = [lo[0] - 4, -4, lo[2] - 4];
  hi = [hi[0] + 4, Math.min(hi[1], 60) + 4, hi[2] + 4];
  const [nx, ny, nz] = hi.map((h, k) => Math.ceil((h - lo[k]) / cell)),
    n = nx * ny * nz;
  let A = new Float32Array(n * 5);
  for (let t = 0; t < g.ni; t += 3) {
    const a = I[t] * 8,
      b = I[t + 1] * 8,
      c = I[t + 2] * 8;
    const y = (F[a + 1] + F[b + 1] + F[c + 1]) / 3;
    if (y < lo[1]) continue;
    const ux = F[b] - F[a],
      uy = F[b + 1] - F[a + 1],
      uz = F[b + 2] - F[a + 2],
      vx = F[c] - F[a],
      vy = F[c + 1] - F[a + 1],
      vz = F[c + 2] - F[a + 2];
    let qx = uy * vz - uz * vy,
      qy = uz * vx - ux * vz,
      qz = ux * vy - uy * vx;
    const q = I[t] * 32;
    const s8 = (v) => (v > 127 ? v - 256 : v);
    if (qx * s8(B[q + 12]) + qy * s8(B[q + 13]) + qz * s8(B[q + 14]) < 0) {
      qx = -qx;
      qy = -qy;
      qz = -qz;
    }
    const w = Math.sqrt(qx * qx + qy * qy + qz * qz);
    const i = Math.min(nx - 1, Math.max(0, (((F[a] + F[b] + F[c]) / 3 - lo[0]) / cell) | 0)),
      j = Math.min(ny - 1, ((y - lo[1]) / cell) | 0),
      k = Math.min(nz - 1, Math.max(0, (((F[a + 2] + F[b + 2] + F[c + 2]) / 3 - lo[2]) / cell) | 0));
    const o = ((k * ny + j) * nx + i) * 5;
    A[o] += qx;
    A[o + 1] += qy;
    A[o + 2] += qz;
    A[o + 3] += w * (1 - Math.min(1, B[q + 27] / 204));
    A[o + 4] += w;
  }
  let T = new Float32Array(n * 5);
  for (const [st, len] of [
    [1, nx],
    [nx, ny],
    [nx * ny, nz],
  ]) {
    for (let c = 0; c < n; c++) {
      const p = ((c / st) | 0) % len,
        o = c * 5,
        l = p > 0 ? o - st * 5 : o,
        r = p < len - 1 ? o + st * 5 : o;
      for (let m = 0; m < 5; m++) T[o + m] = 0.25 * A[l + m] + 0.5 * A[o + m] + 0.25 * A[r + m];
    }
    [A, T] = [T, A];
  }
  const out = new Uint8Array(n * 4);
  for (let c = 0; c < n; c++) {
    const o = c * 5,
      w = A[o + 4];
    const s = w > 1e-6 ? 1 / w : 0;
    for (let m = 0; m < 3; m++) out[c * 4 + m] = Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, A[o + m] * s)));
    out[c * 4 + 3] = w > 1e-6 ? Math.round(255 * Math.max(0.02, A[o + 3] * s)) : 0;
  }
  const tex = device.createTexture({
    label: 'crownWetForm',
    size: [nx, ny, nz],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture({ texture: tex }, out, { bytesPerRow: nx * 4, rowsPerImage: ny }, [nx, ny, nz]);
  return { tex, lo, size: [nx * cell, ny * cell, nz * cell] };
}
