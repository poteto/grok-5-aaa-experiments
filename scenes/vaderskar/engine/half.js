const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function toHalf(v) {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  let e = ((x >>> 23) & 0xff) - 127 + 15;
  let m = x & 0x7fffff;
  if (e >= 31) return sign | 0x7bff;
  if (e <= 0) {
    if (e < -10) return sign;
    m = (m | 0x800000) >> (1 - e);
    return sign | (m >> 13);
  }
  return sign | (e << 10) | (m >> 13);
}
export function fromHalf(x) {
  const e = (x >> 10) & 31,
    m = x & 1023,
    s = x & 32768 ? -1 : 1;
  return e ? s * (1 + m / 1024) * 2 ** (e - 15) : (s * m) / 16777216;
}
