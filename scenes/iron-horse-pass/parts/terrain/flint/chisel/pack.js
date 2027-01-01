const uz = (v) => (v >>> 1) ^ -(v & 1);
export function decStream(E) {
  const { b, stride, q, lo } = E,
    n = b.length / 3 / stride,
    A = new Float32Array(n * stride),
    N = n * stride;
  for (let c = 0; c < stride; c++) {
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const o = c * n + i;
      prev += uz(b[o] | (b[N + o] << 8) | (b[2 * N + o] << 16));
      A[i * stride + c] = prev * q + lo[c];
    }
  }
  return A;
}
export function decIdx(b) {
  const n = b.length / 3,
    I = new Uint32Array(n);
  let hi = 0;
  for (let i = 0; i < n; i++) {
    I[i] = hi - uz(b[i] | (b[n + i] << 8) | (b[2 * n + i] << 16));
    if (I[i] >= hi) hi = I[i] + 1;
  }
  return I;
}
