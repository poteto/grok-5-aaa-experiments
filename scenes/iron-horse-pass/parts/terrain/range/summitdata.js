//
export const SUMMIT_NAME = 'terrain-summit-peak.bin';
const MAGIC = 0x53554d31,
  Q = 4;
export const PLANES = 8; //

export function packSummit(p) {
  const n = p.n,
    N = n * n,
    out = new Uint8Array(32 + N * (2 + PLANES)),
    dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, n, true);
  [p.x0, p.z0, p.cell, p.ox, p.oz, 0].forEach((v, i) => dv.setFloat32(8 + i * 4, v, true));
  const v = new Int32Array(N);
  for (let k = 0; k < N; k++) v[k] = Math.round(p.h[k] * Q);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        pr = i && j ? v[k - 1] + v[k - n] - v[k - n - 1] : i ? v[k - 1] : j ? v[k - n] : 0,
        d = v[k] - pr,
        z = d < 0 ? -2 * d - 1 : 2 * d;
      out[32 + k] = z & 255;
      out[32 + N + k] = z >> 8;
    }
  p.planes.forEach((a, i) => out.set(a, 32 + N * (2 + i)));
  return out;
}

export function unpackSummit(buf) {
  if (!buf || buf.byteLength < 32) return null;
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) return null;
  const n = dv.getUint32(4, true),
    N = n * n,
    f = (i) => dv.getFloat32(8 + i * 4, true);
  const b = new Uint8Array(buf, 32, N * 2),
    v = new Int32Array(N),
    h = new Float32Array(N);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        z = b[k] | (b[N + k] << 8),
        d = z & 1 ? -((z + 1) >> 1) : z >> 1;
      v[k] = d + (i && j ? v[k - 1] + v[k - n] - v[k - n - 1] : i ? v[k - 1] : j ? v[k - n] : 0);
      h[k] = v[k] / Q;
    }
  return {
    n,
    x0: f(0),
    z0: f(1),
    cell: f(2),
    ox: f(3),
    oz: f(4),
    h,
    planes: Array.from({ length: PLANES }, (_, i) => new Uint8Array(buf, 32 + N * (2 + i), N)),
  };
}
