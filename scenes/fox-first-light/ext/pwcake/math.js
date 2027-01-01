export const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const len = (v) => Math.hypot(v[0], v[1], v[2]);
export const nrm = (v) => {
  const l = len(v);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0];
};
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const xp = (m, b, p) => {
  const o = 16 * b;
  return [
    m[o] * p[0] + m[o + 4] * p[1] + m[o + 8] * p[2] + m[o + 12],
    m[o + 1] * p[0] + m[o + 5] * p[1] + m[o + 9] * p[2] + m[o + 13],
    m[o + 2] * p[0] + m[o + 6] * p[1] + m[o + 10] * p[2] + m[o + 14],
  ];
};
export const xd = (m, b, p) => {
  const o = 16 * b;
  return [
    m[o] * p[0] + m[o + 4] * p[1] + m[o + 8] * p[2],
    m[o + 1] * p[0] + m[o + 5] * p[1] + m[o + 9] * p[2],
    m[o + 2] * p[0] + m[o + 6] * p[1] + m[o + 10] * p[2],
  ];
};
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (a, b) => a + (b - a) * r();
  r.gauss = () => (r() + r() + r() + r() - 2) * 1.732;
  r.v = (s) => [r.gauss() * s, r.gauss() * s, r.gauss() * s];
  return r;
}
