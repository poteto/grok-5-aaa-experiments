export const TAU = Math.PI * 2;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a) => {
  const l = 1 / (Math.hypot(a[0], a[1], a[2]) || 1);
  return [a[0] * l, a[1] * l, a[2] * l];
};
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const reject = (a, n) => mad(a, n, -dot(a, n));

export function rng(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (x, y) => x + (y - x) * f();
  f.i = (x, y) => x + Math.floor(f() * (y - x + 1));
  f.sph = () => {
    const z = f() * 2 - 1,
      t = f() * TAU,
      r = Math.sqrt(1 - z * z);
    return [r * Math.cos(t), z, r * Math.sin(t)];
  };
  f.jit = (d, k) => norm(mad(d, f.sph(), k));
  return f;
}
const h3 = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const L = (c) =>
    mix(mix(h3(i, j, k + c), h3(i + 1, j, k + c), u), mix(h3(i, j + 1, k + c), h3(i + 1, j + 1, k + c), u), v);
  return mix(L(0), L(1), w) * 2 - 1;
}
export const fbm = (x, y, z) => noise(x, y, z) * 0.65 + noise(x * 2.1 + 5, y * 2.1, z * 2.1 + 9) * 0.35;

export function arclen(P) {
  const c = [0];
  for (let i = 1; i < P.length; i++) c.push(c[i - 1] + dist(P[i], P[i - 1]));
  return c;
}
export function at(P, c, s) {
  const L = c[c.length - 1] * clamp(s);
  let i = 0;
  while (i < P.length - 2 && c[i + 1] < L) i++;
  return mix3(P[i], P[i + 1], clamp((L - c[i]) / (c[i + 1] - c[i] || 1)));
}
export const resample = (P, n) => {
  const c = arclen(P);
  return Array.from({ length: n + 1 }, (_, k) => at(P, c, k / n));
};

export function spline(P, u) {
  const n = P.length - 1,
    f = clamp(u) * n,
    i = Math.min(n - 1, Math.floor(f)),
    t = f - i;
  const b = P[i],
    c = P[i + 1],
    a = i > 0 ? P[i - 1] : mad(b, sub(b, c), 1),
    d = i + 2 <= n ? P[i + 2] : mad(c, sub(c, b), 1);
  const t2 = t * t,
    t3 = t2 * t;
  const o = [0, 0, 0];
  for (let k = 0; k < 3; k++)
    o[k] =
      0.5 *
      (2 * b[k] +
        (c[k] - a[k]) * t +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 +
        (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3);
  return o;
}
