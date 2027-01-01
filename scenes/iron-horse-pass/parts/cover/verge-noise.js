//
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export function ih(x, y, s = 0) {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
//
export function vn(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = ih(i, j, s),
    b = ih(i + 1, j, s),
    c = ih(i, j + 1, s),
    d = ih(i + 1, j + 1, s);
  return (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v) * 2 - 1;
}
export function fbm(x, y, o = 4, s = 0) {
  let t = 0,
    a = 0.5,
    n = 0;
  for (let k = 0; k < o; k++) {
    t += a * vn(x, y, s + k * 31);
    n += a;
    const q = x * 1.62 - y * 1.21;
    y = x * 1.21 + y * 1.62 + 7.3;
    x = q + 1.9;
    a *= 0.5;
  }
  return (t / n) * 1.7;
}
export function rng(seed) {
  let s = (Math.imul(seed | 0, 747796405) + 2891336453) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const gauss = (r) => (r() + r() + r() + r() - 2) * 1.73;
