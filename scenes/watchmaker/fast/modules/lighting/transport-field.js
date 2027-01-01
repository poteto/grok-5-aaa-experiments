export async function decodeTransport(buf) {
  let u8 = new Uint8Array(buf);
  if (u8[0] === 0x1f && u8[1] === 0x8b)
    ((buf = await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
      (u8 = new Uint8Array(buf)));
  const H = new Int32Array(buf, 0, 8);
  if (H[0] !== 0x32525458) throw new Error('transport: bad field file');
  const [, N, gx, gy, gz, K, NP] = H,
    F = new Float32Array(buf, 32, 12);
  const min = [F[0], F[1], F[2]],
    max = [F[3], F[4], F[5]],
    emax = F[6],
    bmax = F[7];
  let o = 80;
  const palette = new Float32Array(NP * 4);
  for (let i = 0; i < NP * 4; i++) {
    const v = u8[o++] / 255;
    palette[i] = (i & 3) === 3 ? v : v * v;
  }
  const bases = [];
  for (let k = 0; k < K; k++, o += 12) bases.push(Array.from(new Float32Array(buf.slice(o, o + 12))));
  const NN = N * N,
    col = u8.subarray(o, o + NN * 8);
  o += NN * 8;
  const top = new Uint8Array(NN);
  for (let i = 0; i < NN; i++)
    top[i] = col[4 * NN + i] < 255 ? col[4 * NN + i] : col[2 * NN + i] < 255 ? col[2 * NN + i] : col[i];
  const R = 8,
    tmp = new Uint8Array(NN),
    near = new Uint8Array(NN);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? tmp : top,
      dst = pass ? near : tmp;
    for (let y = 0; y < N; y++) {
      const blk = new Uint8Array(N / 4);
      for (let x = 0; x < N; x++) {
        const v = src[pass ? x * N + y : y * N + x];
        if (v > blk[x >> 2]) blk[x >> 2] = v;
      }
      for (let b = 0; b < N / 4; b++) {
        let m = 0;
        for (let d = -R / 4; d <= R / 4; d++) {
          const q = b + d;
          if (q >= 0 && q < N / 4 && blk[q] > m) m = blk[q];
        }
        for (let s = 0; s < 4; s++) {
          const x = b * 4 + s;
          dst[pass ? x * N + y : y * N + x] = m;
        }
      }
    }
  }
  const cols = new Uint16Array(NN * 4);
  for (let i = 0; i < NN; i++) {
    const c = (k) => col[k * NN + i];
    cols[i * 4] = c(0) | (c(1) << 8);
    cols[i * 4 + 1] = c(2) | (c(3) << 8);
    cols[i * 4 + 2] = c(4) | (near[i] << 8);
    cols[i * 4 + 3] = c(5) | (c(6) << 5) | ((c(7) & 31) << 10) | (c(7) & 128 ? 32768 : 0);
  }
  const NG = gx * gy * gz,
    P = u8.subarray(o),
    AW = gx * gy;
  const group = (chans) => {
    const d = new Uint8Array(NG * 4);
    for (let y = 0; y < gy; y++)
      for (let z = 0; z < gz; z++)
        for (let x = 0; x < gx; x++) {
          const s = x + gx * (z + gz * y),
            t = (y * gx + x + AW * z) * 4;
          for (let k = 0; k < 4; k++) d[t + k] = chans[k] >= 0 ? P[chans[k] * NG + s] : 0;
        }
    return d;
  };
  const groups = [group([0, 1, 2, 3]), group([4, 5, 6, 10]), group([7, 8, 9, -1])];
  for (let g = 0; g < 3; g++) groups.push(group([0, 1, 2, 3].map((k) => (g * 4 + k < K ? 11 + g * 4 + k : -1))));
  const weights = (d, out = new Float32Array(12), at = 0, gain = 1) => {
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    let mx = -1;
    const c = bases.map((b) => {
      const v = (b[0] * d[0] + b[1] * d[1] + b[2] * d[2]) / l;
      mx = Math.max(mx, v);
      return v;
    });
    let s = 0;
    const w = c.map((v) => {
      const e = Math.exp((v - mx) * 40);
      s += e;
      return e;
    });
    w.forEach((v, k) => {
      out[at + k] = (v / s) * gain;
    });
    return out;
  };
  return {
    N,
    res: [gx, gy, gz],
    min,
    max,
    emax,
    bmax,
    broad: F[8],
    envMean: [F[9], F[10], F[11]],
    palette,
    cols,
    reach: (R * (max[0] - min[0])) / N,
    groups,
    bases,
    weights,
  };
}
