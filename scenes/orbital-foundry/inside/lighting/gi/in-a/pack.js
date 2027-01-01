export const ORG = [-4.8, -0.4, -4.8];
export function rgb9e5(r, g, b) {
  const m = Math.max(r, g, b);
  if (!(m >= 1e-6)) return 512;
  let e = Math.min(16, Math.max(-15, Math.floor(Math.log2(m)) + 1)),
    s = 2 ** (9 - e);
  if (Math.round(m * s) >= 512) {
    e++;
    s *= 0.5;
  }
  return (
    (Math.min(511, Math.round(r * s)) |
      (Math.min(511, Math.round(g * s)) << 9) |
      (Math.min(511, Math.round(b * s)) << 18) |
      ((e + 15) << 27)) >>>
    0
  );
}
export const hash = (k) => {
  let h = Math.imul(k ^ (k >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
};

export const dec8 = (top) => Float32Array.from({ length: 256 }, (_, i) => (i ? top * 2 ** ((i - 255) / 16) : 0));
export const C8 = Float32Array.from({ length: 256 }, (_, i) => 2 ** ((i - 128) / 100));
