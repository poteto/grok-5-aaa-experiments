const N = 256,
  M = N - 1,
  A = N * N;

export function coarseHeight(raw, base, l, tile) {
  const ho = l * 2 * A,
    bo = l * A * 4,
    H = new Float32Array(A);
  let mean = 0;
  for (let i = 0; i < A; i++) mean += raw[ho + i];
  mean = Math.min(0.999, Math.max(0.001, mean / A / 255));
  const gam = Math.log(0.5) / Math.log(mean),
    lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) lut[i] = Math.pow(i / 255, gam);
  for (let i = 0; i < A; i++) H[i] = lut[raw[ho + i]];
  let num = 0,
    den = 0;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const o = bo + (y * N + x) * 4;
      const gx = (H[y * N + ((x + 1) & M)] - H[y * N + ((x - 1) & M)]) * 0.5,
        gy = (H[((y + 1) & M) * N + x] - H[((y - 1) & M) * N + x]) * 0.5;
      const sx = (base[o] / 255 - 0.5) * 5,
        sy = (base[o + 1] / 255 - 0.5) * 5;
      if (Math.abs(sx) < 2.4) {
        num += gx * sx;
        den += gx * gx;
      }
      if (Math.abs(sy) < 2.4) {
        num += gy * sy;
        den += gy * gy;
      }
    }
  const depth = den > 0 ? Math.max(0, num / den) * (tile / N) : 0;
  for (let i = 0; i < A; i++) H[i] = (H[i] - 0.5) * depth;
  return H;
}

export function addCoarse(out, res, H, k) {
  const idx = new Int32Array(res * 4),
    wt = new Float32Array(res * 4);
  for (let s = 0; s < res; s++) {
    const p = ((s + 0.5) / res) * N - 0.5,
      i = Math.floor(p),
      f = p - i,
      f2 = f * f,
      f3 = f2 * f;
    wt.set(
      [(1 - 3 * f + 3 * f2 - f3) / 6, (4 - 6 * f2 + 3 * f3) / 6, (1 + 3 * f + 3 * f2 - 3 * f3) / 6, f3 / 6],
      s * 4,
    );
    for (let j = 0; j < 4; j++) idx[s * 4 + j] = (i - 1 + j) & M;
  }
  const row = new Float32Array(N);
  for (let y = 0; y < res; y++) {
    row.fill(0);
    for (let j = 0; j < 4; j++) {
      const o = idx[y * 4 + j] * N,
        w = wt[y * 4 + j] * k;
      for (let x = 0; x < N; x++) row[x] += H[o + x] * w;
    }
    for (let x = 0, q = 0; x < res; x++, q += 4)
      out[y * res + x] +=
        row[idx[q]] * wt[q] + row[idx[q + 1]] * wt[q + 1] + row[idx[q + 2]] * wt[q + 2] + row[idx[q + 3]] * wt[q + 3];
  }
  return out;
}
