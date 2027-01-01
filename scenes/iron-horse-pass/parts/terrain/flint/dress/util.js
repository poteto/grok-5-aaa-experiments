export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function rng(seed) {
  let s = (Math.imul(seed | 0, 747796405) + 2891336453) >>> 0;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (a, b) => a + (b - a) * r();
  r.g = () => (r() + r() + r() - 1.5) * 2;
  r.pick = (a) => a[Math.floor(r() * a.length)];
  return r;
}
export function hash(x, y, z = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = mix(hash(i, j, k), hash(i + 1, j, k), u),
    b = mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), u);
  const c = mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), u),
    d = mix(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u);
  return mix(mix(a, b, v), mix(c, d, v), w);
}
export const norm = (v) => {
  const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const len3 = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const fbm2 = (x, z, s = 0) =>
  noise3(x, s + 0.5, z) * 0.6 +
  noise3(x * 2.3 + 7, s + 3.5, z * 2.3) * 0.28 +
  noise3(x * 5.1, s + 9.5, z * 5.1 + 3) * 0.12;
export const perp = (d) => norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
export function tilt(d, a, b) {
  const u = perp(d),
    v = cross(d, u),
    s = Math.sin(a),
    c = Math.cos(a),
    cb = Math.cos(b) * s,
    sb = Math.sin(b) * s;
  return [d[0] * c + u[0] * cb + v[0] * sb, d[1] * c + u[1] * cb + v[1] * sb, d[2] * c + u[2] * cb + v[2] * sb];
}
export const bez = (a, b, c, t) => {
  const u = 1 - t,
    p = u * u,
    q = 2 * u * t,
    r = t * t;
  return [p * a[0] + q * b[0] + r * c[0], p * a[1] + q * b[1] + r * c[1], p * a[2] + q * b[2] + r * c[2]];
};
