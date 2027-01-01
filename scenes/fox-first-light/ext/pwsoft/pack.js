export const texels = (n, L) => {
  let s = 0;
  for (let l = 0; l < L; l++) s += (n >> l) ** 2;
  return s;
};

export function pack(A, n, L) {
  const out = new Float32Array(texels(n, L) * 4);
  for (let c = 0; c < 4; c++) {
    const a = A[c];
    for (let q = 0; q < n * n; q++) out[q * 4 + c] = a[q];
  }
  let prev = 0,
    off = n * n * 4;
  for (let l = 1; l < L; l++) {
    const m = n >> l,
      pm = m * 2;
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++)
        for (let c = 0; c < 4; c++) {
          const s = prev + (j * 2 * pm + i * 2) * 4 + c;
          out[off + (j * m + i) * 4 + c] = 0.25 * (out[s] + out[s + 4] + out[s + pm * 4] + out[s + pm * 4 + 4]);
        }
    prev = off;
    off += m * m * 4;
  }
  return out;
}
