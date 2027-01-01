export const G = 9.81;
export const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const lerp = (a, b, u) => a + (b - a) * u;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const ma = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
export const flat = (v) => {
  const l = Math.hypot(v[0], v[2]) || 1;
  return [v[0] / l, 0, v[2] / l];
};
export const UP = [0, 1, 0];
export function perp(t) {
  return nrm(cross(t, Math.abs(t[1]) < 0.9 ? UP : [1, 0, 0]));
}

export function rng(seed) {
  let a = (Math.imul(seed | 0, 2654435761) ^ 0x5bd1e995) >>> 0 || 7;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f();
  f();
  f.r = (x, y) => x + (y - x) * f();
  f.g = (s = 1) => (f() + f() + f() + f() - 2) * 1.732 * s;
  f.v = (s = 1) => [f.g(s), f.g(s), f.g(s)];
  f.dir = () => nrm([f.g(), f.g(), f.g() + 1e-3]);
  f.pick = (L) => L[Math.min(L.length - 1, (f() * L.length) | 0)];
  f.logn = (m, s) => m * Math.exp(f.g(s));
  return f;
}
const hi = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function vn3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = lerp(hi(i, j, k), hi(i + 1, j, k), u),
    b = lerp(hi(i, j + 1, k), hi(i + 1, j + 1, k), u);
  const c = lerp(hi(i, j, k + 1), hi(i + 1, j, k + 1), u),
    d = lerp(hi(i, j + 1, k + 1), hi(i + 1, j + 1, k + 1), u);
  return lerp(lerp(a, b, v), lerp(c, d, v), w);
}
export const vn1 = (x, s = 0) => vn3(x, s * 7.31 + 0.5, 3.5);
export const fbm3 = (x, y, z, o = 3) => {
  let s = 0,
    a = 0.5,
    t = 0;
  for (let i = 0; i < o; i++) {
    s += a * vn3(x, y, z);
    t += a;
    a *= 0.5;
    x = x * 2.03 + 5.1;
    y = y * 2.03 + 1.7;
    z = z * 2.03 + 9.2;
  }
  return s / t;
};

export const QI = [0, 0, 0, 1];
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qax = (ax, an) => {
  const s = Math.sin(an / 2);
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(an / 2)];
};
export const qvec = (v) => {
  const an = len(v);
  return an < 1e-9 ? QI : qax(mul(v, 1 / an), an);
};
export const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];
export function qrot(q, v) {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
export const qnorm = (q) => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
export function qfrom(a, b) {
  const d = dot(a, b);
  if (d < -0.9999) return qax(perp(a), Math.PI);
  const c = cross(a, b);
  return qnorm([c[0], c[1], c[2], 1 + d]);
}
export function rotv(v, ax, an) {
  return qrot(qax(ax, an), v);
}

export function spline(P, s) {
  const n = P.length - 1,
    i = cl(Math.floor(s), 0, n - 1),
    f = cl(s - i, 0, 1);
  const a = P[Math.max(0, i - 1)],
    b = P[i],
    c = P[i + 1],
    d = P[Math.min(n, i + 2)];
  const o = [0, 0, 0];
  for (let k = 0; k < 3; k++)
    o[k] =
      b[k] +
      0.5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + f * (3 * (b[k] - c[k]) + d[k] - a[k])));
  return o;
}
