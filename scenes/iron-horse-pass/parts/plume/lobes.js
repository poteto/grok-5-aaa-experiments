//
//
export function createLobes(d, nest = 0) {
  const N = nest > 0 ? 96 : 64,
    out = new Uint8Array(N * N * N * 4);
  let s = 977;
  const R = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const H = new Float32Array(N * N * N).fill(-1),
    G = new Float32Array(N * N * N * 3);
  const layer = (C, rad, base, amp) => {
    const cell = N / C;
    for (let cz = 0; cz < C; cz++)
      for (let cy = 0; cy < C; cy++)
        for (let cx = 0; cx < C; cx++) {
          const px = (cx + 0.15 + 0.7 * R()) * cell,
            py = (cy + 0.15 + 0.7 * R()) * cell,
            pz = (cz + 0.15 + 0.7 * R()) * cell;
          const r = cell * rad * (0.65 + 0.7 * R()),
            ir = 1 / (r * r);
          const b0 =
            base < 0
              ? Math.max(0, H[((Math.floor(pz) % N) * N + (Math.floor(py) % N)) * N + (Math.floor(px) % N)]) - 0.1
              : base;
          for (let z = Math.floor(pz - r); z <= pz + r; z++)
            for (let y = Math.floor(py - r); y <= py + r; y++)
              for (let x = Math.floor(px - r); x <= px + r; x++) {
                const dx = x + 0.5 - px,
                  dy = y + 0.5 - py,
                  dz = z + 0.5 - pz,
                  q = (dx * dx + dy * dy + dz * dz) * ir;
                if (q >= 1) continue;
                const i = (((z + N) % N) * N + ((y + N) % N)) * N + ((x + N) % N),
                  h = b0 + amp * (1 - q);
                if (h > H[i]) {
                  H[i] = h;
                  const k = base < 0 ? 0.5 : 1;
                  G[i * 3] += k * (dx / r - G[i * 3]);
                  G[i * 3 + 1] += k * (dy / r - G[i * 3 + 1]);
                  G[i * 3 + 2] += k * (dz / r - G[i * 3 + 2]);
                }
              }
        }
  };
  if (nest > 0) {
    //
    //
    const W = (v) => ((v % N) + N) % N;
    const idx = (x, y, z) => (W(z) * N + W(y)) * N + W(x);
    const lay = (C, rad, spread, amp, k, first, skip, prev) => {
      const cell = N / C,
        L = [];
      for (let cz = 0; cz < C; cz++)
        for (let cy = 0; cy < C; cy++)
          for (let cx = 0; cx < C; cx++) {
            const px = (cx + 0.1 + 0.8 * R()) * cell,
              py = (cy + 0.1 + 0.8 * R()) * cell,
              pz = (cz + 0.1 + 0.8 * R()) * cell;
            const u = R(),
              r = cell * rad * (1 + spread * (2 * u - 1));
            if (R() < skip) continue;
            const i0 = idx(Math.floor(px), Math.floor(py), Math.floor(pz));
            L.push([px, py, pz, r, first ? 0.15 * u : prev[i0] - 0.45 * amp, amp * (0.75 + 0.5 * u)]);
          }
      for (const [px, py, pz, r, b0, A] of L) {
        const ir = 1 / (r * r);
        for (let z = Math.floor(pz - r); z <= pz + r; z++)
          for (let y = Math.floor(py - r); y <= py + r; y++)
            for (let x = Math.floor(px - r); x <= px + r; x++) {
              const dx = x + 0.5 - px,
                dy = y + 0.5 - py,
                dz = z + 0.5 - pz,
                q = (dx * dx + dy * dy + dz * dz) * ir;
              if (q >= 1) continue;
              const i = idx(x, y, z),
                h = b0 + A * Math.sqrt(1 - q);
              if (h > H[i]) {
                H[i] = h;
                G[i * 3] += k * (dx / r - G[i * 3]);
                G[i * 3 + 1] += k * (dy / r - G[i * 3 + 1]);
                G[i * 3 + 2] += k * (dz / r - G[i * 3 + 2]);
              }
            }
      }
    };
    H.fill(0);
    lay(4, 1.0, 0.45, 0.8, 1, true, 0);
    lay(8, 0.9, 0.4, 0.4, 0.75, false, 0.05, H.slice());
    lay(16, 0.95, 0.35, 0.2, 0.6, false, 0.1, H.slice());
    //
    const Q = [
      [0, 0.3],
      [0.05, 0.482],
      [0.1, 0.533],
      [0.25, 0.616],
      [0.5, 0.694],
      [0.75, 0.765],
      [0.9, 0.824],
      [0.95, 0.855],
      [0.99, 0.906],
      [1, 1],
    ];
    const S = Float32Array.from({ length: 4096 }, (_, i) => H[(i * 7919 * 31) % H.length]).sort();
    const lut = Q.map(([p, v]) => [S[Math.min(4095, Math.floor(p * 4095))], v]);
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      let j = 1;
      while (j < lut.length - 1 && h > lut[j][0]) j++;
      const [a, va] = lut[j - 1],
        [b, vb] = lut[j];
      H[i] = va + (vb - va) * Math.min(1, Math.max(0, (h - a) / Math.max(b - a, 1e-6)));
    }
    let gm = 0;
    for (let i = 0; i < H.length; i++) gm += Math.hypot(G[i * 3], G[i * 3 + 1], G[i * 3 + 2]);
    gm /= H.length;
    for (let i = 0; i < G.length; i++) G[i] *= 0.45 / gm;
  } else {
    layer(4, 0.95, 0, 0.75);
    for (let i = 0; i < H.length; i++) if (H[i] < 0) H[i] = 0;
    layer(8, 0.8, -1, 0.28);
  }
  const u8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < H.length; i++) {
    out[i * 4] = u8(H[i]);
    out[i * 4 + 1] = u8(G[i * 3] * 0.5 + 0.5);
    out[i * 4 + 2] = u8(G[i * 3 + 1] * 0.5 + 0.5);
    out[i * 4 + 3] = u8(G[i * 3 + 2] * 0.5 + 0.5);
  }
  const mips = 4,
    tex = d.createTexture({
      size: [N, N, N],
      dimension: '3d',
      format: 'rgba8unorm',
      mipLevelCount: mips,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
  let cur = out,
    n = N;
  for (let m = 0; m < mips; m++) {
    d.queue.writeTexture({ texture: tex, mipLevel: m }, cur, { bytesPerRow: n * 4, rowsPerImage: n }, [n, n, n]);
    if (m === mips - 1) break;
    const h = n >> 1,
      nx = new Uint8Array(h * h * h * 4);
    for (let z = 0; z < h; z++)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < h; x++)
          for (let c = 0; c < 4; c++) {
            let a = 0;
            for (let k = 0; k < 8; k++)
              a += cur[(((2 * z + (k >> 2)) * n + 2 * y + ((k >> 1) & 1)) * n + 2 * x + (k & 1)) * 4 + c];
            nx[((z * h + y) * h + x) * 4 + c] = a >> 3;
          }
    cur = nx;
    n = h;
  }
  return tex;
}
