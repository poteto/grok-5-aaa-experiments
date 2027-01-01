const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function half(v) {
  f32[0] = v;
  const b = u32[0],
    s = (b >>> 16) & 0x8000;
  let e = ((b >>> 23) & 255) - 112;
  const m = b & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | ((m | 0x800000) >>> (14 - e));
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) + ((m + 0x1000) >>> 13));
}
