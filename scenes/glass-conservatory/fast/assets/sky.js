export const isSky = (b) => b[0] === 70 && b[1] === 83 && b[2] === 75 && b[3] === 49;
const med = (a, b, c) => {
  const lo = a < b ? a : b,
    hi = a < b ? b : a,
    g = a + b - c;
  return g < lo ? lo : g > hi ? hi : g;
};
function plane(B, o, w, h, nb) {
  const n = w * h,
    A = new Int32Array(n);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const a = x ? A[i - 1] : y ? A[i - w] : 0,
        b = y ? A[i - w] : a,
        c = x && y ? A[i - w - 1] : b;
      let z = 0;
      for (let k = 0; k < nb; k++) z = (z << 8) | B[o + k * n + i];
      A[i] = (med(a, b, c) + ((z >>> 1) ^ -(z & 1))) | 0;
    }
  return A;
}
export function decodeSky(B) {
  const v = new DataView(B.buffer, B.byteOffset, B.byteLength),
    n = v.getUint32(4, true),
    W = v.getUint32(8, true),
    H = v.getUint32(12, true),
    w = v.getUint32(16, true);
  const s1 = v.getUint32(20, true),
    s2 = v.getUint32(24, true),
    E = [v.getFloat64(28, true), v.getFloat64(36, true), v.getFloat64(44, true)];
  let o = 52;
  const half = new Uint16Array(n * 4),
    g = plane(B, o, w, n / w, 2);
  o += 2 * n;
  const r = plane(B, o, w, n / w, 2);
  o += 2 * n;
  const b = plane(B, o, w, n / w, 2);
  o += 2 * n;
  for (let i = 0; i < n; i++) {
    half[i * 4] = (g[i] + r[i]) << s1;
    half[i * 4 + 1] = g[i] << s1;
    half[i * 4 + 2] = (g[i] + b[i]) << s1;
    half[i * 4 + 3] = 0x3c00;
  }
  const m = W * H,
    data = new Float32Array(m * 4),
    U = new Uint32Array(data.buffer);
  const G = plane(B, o, W, H, 4);
  o += 4 * m;
  const R = plane(B, o, W, H, 4);
  o += 4 * m;
  const L = plane(B, o, W, H, 4);
  o += 4 * m;
  if (o !== B.length) throw new Error('length');
  for (let i = 0; i < m; i++) {
    U[i * 4] = (G[i] + R[i]) << s2;
    U[i * 4 + 1] = G[i] << s2;
    U[i * 4 + 2] = (G[i] + L[i]) << s2;
    data[i * 4 + 3] = 1;
  }
  return { half, data, W, H, E };
}
