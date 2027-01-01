export { rng, clamp } from '../../physics/util.js';
export const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function hsh(x, y, s) {
  let h = Math.imul(x | 0, 0x8da6b343) ^ Math.imul(y | 0, 0xd8163841) ^ Math.imul(s | 0, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 8) / 16777216;
}
export function vn(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hsh(i, j, s),
    b = hsh(i + 1, j, s),
    c = hsh(i, j + 1, s),
    d = hsh(i + 1, j + 1, s);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
export const fbm = (x, y, s = 0) =>
  vn(x, y, s) * 0.55 +
  vn(x * 2.13 + y * 0.4 + 5, y * 2.13 - x * 0.4, s + 1) * 0.3 +
  vn(x * 4.4, y * 4.4 + 9, s + 2) * 0.15;
export const gauss = (R) => (R() + R() + R() + R() - 2) * 1.73;
