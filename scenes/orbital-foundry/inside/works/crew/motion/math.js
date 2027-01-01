import { QI, qmul, qaxis, qrot, qslerp } from '../skel.js';
export { QI, qmul, qaxis, qrot, qslerp };
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a) => {
  const l = len(a);
  return l > 1e-9 ? mul(a, 1 / l) : [0, 1, 0];
};
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const comb = (...p) => {
  const o = [0, 0, 0];
  for (let i = 0; i < p.length; i += 2) {
    o[0] += p[i][0] * p[i + 1];
    o[1] += p[i][1] * p[i + 1];
    o[2] += p[i][2] * p[i + 1];
  }
  return o;
};
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smoother = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/*                                    */
export const snap = (a, b, x, k = 1.8) => {
  const t = clamp((x - a) / (b - a));
  const u = 1 - (1 - t) ** k;
  return u * u * (3 - 2 * u);
};
export const bump = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return Math.sin(Math.PI * t) ** 2;
};
/*                                                        */
export const ring = (t, f = 1.5, z = 0.45) => {
  if (t <= 0) return 0;
  const w = 2 * Math.PI * f,
    wd = w * Math.sqrt(1 - z * z);
  const tp = Math.atan2(wd, z * w) / wd;
  return (Math.exp(-z * w * (t - tp)) * Math.sin(wd * t)) / Math.sin(wd * tp);
};
export const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1];
export const D2R = Math.PI / 180;
export const flat = (v) => norm([v[0], 0, v[2]]);
export const perp = (v, n) => madd(v, n, -dot(v, n));
export const yawOf = (v) => Math.atan2(v[0], v[2]);
export const dirOf = (a) => [Math.sin(a), 0, Math.cos(a)];
export const wrap = (a) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};
export const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qnorm = (q) => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
export const qchain = (...q) => q.reduce(qmul);
/*                                                  */
export function qfrom(a, b) {
  const d = dot(a, b);
  if (d < -0.99999) {
    const ax = norm(cross(a, Math.abs(a[0]) < 0.9 ? X : Y));
    return [ax[0], ax[1], ax[2], 0];
  }
  const c = cross(a, b);
  return qnorm([c[0], c[1], c[2], 1 + d]);
}
export function qbasis(x, y, z) {
  const m00 = x[0],
    m11 = y[1],
    m22 = z[2],
    tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = 2 * Math.sqrt(tr + 1);
    q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, 0.25 * s];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * s, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(y[0] + x[1]) / s, 0.25 * s, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, 0.25 * s, (x[1] - y[0]) / s];
  }
  return qnorm(q);
}
/*                                                                     */
export function qlook(up, fwd) {
  const y = norm(up);
  let z = perp(fwd, y);
  if (len(z) < 1e-5) z = perp(Math.abs(y[1]) < 0.9 ? Y : Z, y);
  z = norm(z);
  return qbasis(cross(y, z), y, z);
}
/*                                                                */
export function qface(fwd, up = Y) {
  const z = norm(fwd);
  let y = perp(up, z);
  if (len(y) < 1e-5) y = perp(X, z);
  y = norm(y);
  return qbasis(cross(y, z), y, z);
}
/*                                                                   */
export function qmap(a0, b0, a1, b1) {
  return qmul(qlook(a1, b1), qinv(qlook(a0, b0)));
}
export const qeuler = (pitch, yaw, roll) => qchain(qaxis(Y, yaw), qaxis(X, pitch), qaxis(Z, roll));
export function qlog(q) {
  const s = q[3] < 0 ? -1 : 1,
    v = [q[0] * s, q[1] * s, q[2] * s],
    l = len(v);
  return l < 1e-9 ? [0, 0, 0] : mul(v, (2 * Math.atan2(l, q[3] * s)) / l);
}
export const qexp = (v) => {
  const l = len(v);
  return l < 1e-9 ? QI : qaxis(v, l);
};
export const qscale = (q, k) => qexp(mul(qlog(q), k));
export const qlimit = (q, max) => {
  const v = qlog(q),
    l = len(v);
  return l > max ? qexp(mul(v, max / l)) : q;
};
/*              */
export const soft = (x, max, k = 0.7) => {
  const a = Math.abs(x),
    s = max * k;
  if (a <= s) return x;
  const r = max - s;
  return Math.sign(x) * (s + r * (1 - Math.exp(-(a - s) / r)));
};
export const qsoft = (q, max) => {
  const v = qlog(q),
    l = len(v);
  return l < 1e-9 ? q : qexp(mul(v, soft(l, max) / l));
};
/*                                                            */
export function herm(p0, v0, p1, v1, T, t) {
  const u = clamp(t / T),
    u2 = u * u,
    u3 = u2 * u;
  const a = 2 * u3 - 3 * u2 + 1,
    b = (u3 - 2 * u2 + u) * T,
    c = -2 * u3 + 3 * u2,
    d = (u3 - u2) * T;
  if (typeof p0 === 'number') return a * p0 + b * v0 + c * p1 + d * v1;
  return [0, 1, 2].map((i) => a * p0[i] + b * v0[i] + c * p1[i] + d * v1[i]);
}
/*                                                                                      */
export function track(keys) {
  const vec = Array.isArray(keys[0][1]);
  const K = keys.map(([t, v]) => [t, vec ? v : [v]]);
  const n = K.length,
    dim = K[0][1].length;
  const M = K.map((k, i) =>
    k[1].map((_, j) => {
      if (i === 0 || i === n - 1) return 0;
      const a = K[i - 1],
        b = K[i + 1];
      const d0 = (k[1][j] - a[1][j]) / (k[0] - a[0]),
        d1 = (b[1][j] - k[1][j]) / (b[0] - k[0]);
      if (d0 * d1 <= 0) return 0;
      const m = (b[1][j] - a[1][j]) / (b[0] - a[0]);
      return Math.sign(m) * Math.min(Math.abs(m), 3 * Math.abs(d0), 3 * Math.abs(d1));
    }),
  );
  return (t) => {
    let r;
    if (t <= K[0][0]) r = K[0][1];
    else if (t >= K[n - 1][0]) r = K[n - 1][1];
    else {
      let i = 0;
      while (K[i + 1][0] < t) i++;
      const T = K[i + 1][0] - K[i][0];
      r = [];
      for (let j = 0; j < dim; j++) r.push(herm(K[i][1][j], M[i][j], K[i + 1][1][j], M[i + 1][j], T, t - K[i][0]));
    }
    return vec ? r : r[0];
  };
}
