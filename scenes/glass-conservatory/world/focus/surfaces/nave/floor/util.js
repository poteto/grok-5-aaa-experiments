export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const hash = (i, j = 0, k = 0) => {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export function vn(x, y, k = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return mix(mix(hash(i, j, k), hash(i + 1, j, k), u), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v);
}
export const fbm = (x, y, k = 0, o = 3) => {
  let a = 0.5,
    t = 0,
    n = 0;
  for (let i = 0; i < o; i++) {
    t += a * vn(x, y, k + i * 17);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 7.1;
    y = y * 2.03 + 3.7;
  }
  return t / n;
};
export const sn = (x, y, k = 0, o = 3) => (fbm(x, y, k, o) - 0.5) * 2.8;
export function rng(seed) {
  let s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 10; i++) f();
  f.r = (a, b) => a + (b - a) * f();
  f.g = () => (f() + f() + f() + f() - 2) * 1.7;
  f.pick = (a) => a[Math.floor(f() * a.length)];
  return f;
}
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

export function tri(m, a, b, c) {
  const d = m.d,
    A = a * 20,
    B = b * 20,
    C = c * 20;
  const ux = d[B] - d[A],
    uy = d[B + 1] - d[A + 1],
    uz = d[B + 2] - d[A + 2],
    vx = d[C] - d[A],
    vy = d[C + 1] - d[A + 1],
    vz = d[C + 2] - d[A + 2];
  const s =
    (uy * vz - uz * vy) * (d[A + 3] + d[B + 3] + d[C + 3]) +
    (uz * vx - ux * vz) * (d[A + 4] + d[B + 4] + d[C + 4]) +
    (ux * vy - uy * vx) * (d[A + 5] + d[B + 5] + d[C + 5]);
  if (s < 0) m.tri(a, c, b);
  else m.tri(a, b, c);
}
export const quad = (m, a, b, c, d) => {
  tri(m, a, b, c);
  tri(m, a, c, d);
};
