//
export const V = (x = 0, y = 0, z = 0) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smoother = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const reject = (a, n) => mad(a, n, -dot(a, n));
export const D2R = Math.PI / 180;

export const QI = [0, 0, 0, 1];
export const qaxis = (a, r) => {
  const s = Math.sin(r / 2);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(r / 2)];
};
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qnorm = (q) => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
export function qrot(q, v) {
  const [x, y, z, w] = q,
    [a, b, c] = v;
  const tx = 2 * (y * c - z * b),
    ty = 2 * (z * a - x * c),
    tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
}
export function qslerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  let ka = 1 - t,
    kb = t;
  if (d < 0.9995) {
    const th = Math.acos(d),
      sn = Math.sin(th);
    ka = Math.sin((1 - t) * th) / sn;
    kb = Math.sin(t * th) / sn;
  }
  kb *= s;
  return qnorm([a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb, a[3] * ka + b[3] * kb]);
}
export function qfromto(a, b) {
  const d = dot(a, b);
  if (d < -0.99999) {
    const ax = norm(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    return [ax[0], ax[1], ax[2], 0];
  }
  const c = cross(a, b);
  return qnorm([c[0], c[1], c[2], 1 + d]);
}
/*                        */
export function qlog(q) {
  let [x, y, z, w] = q;
  if (w < 0) {
    x = -x;
    y = -y;
    z = -z;
    w = -w;
  }
  const s = Math.hypot(x, y, z);
  if (s < 1e-9) return [2 * x, 2 * y, 2 * z];
  const k = (2 * Math.atan2(s, w)) / s;
  return [x * k, y * k, z * k];
}
export function qexp(r) {
  const a = len(r);
  return a < 1e-12 ? [0, 0, 0, 1] : qaxis(mul(r, 1 / a), a);
}
/*                                             */
export function qbasis(X, Y, Z) {
  const [m00, m10, m20] = X,
    [m01, m11, m21] = Y,
    [m02, m12, m22] = Z,
    tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    w = 0.25 / s;
    x = (m21 - m12) * s;
    y = (m02 - m20) * s;
    z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }
  return qnorm([x, y, z, w]);
}
/*                                                    */
export function qlook(fwd, up) {
  const Y = norm(up);
  let X = cross(Y, fwd);
  if (len(X) < 1e-6) X = cross(Y, Math.abs(Y[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]);
  X = norm(X);
  return qbasis(X, Y, cross(X, Y));
}
/*                                                    */
export function qaim(fwd, up) {
  const Z = norm(fwd);
  let X = cross(up, Z);
  if (len(X) < 1e-6) X = cross(Math.abs(Z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], Z);
  X = norm(X);
  return qbasis(X, cross(Z, X), Z);
}
export const qeuler = (x, y, z) =>
  qmul(qaxis([0, 1, 0], y * D2R), qmul(qaxis([1, 0, 0], x * D2R), qaxis([0, 0, 1], z * D2R)));
export const qx = (d) => qaxis([1, 0, 0], d * D2R),
  qy = (d) => qaxis([0, 1, 0], d * D2R),
  qz = (d) => qaxis([0, 0, 1], d * D2R);

export function mat(q, p, s = 1) {
  const [x, y, z, w] = q,
    m = new Float32Array(16);
  m[0] = (1 - 2 * (y * y + z * z)) * s;
  m[1] = 2 * (x * y + z * w) * s;
  m[2] = 2 * (x * z - y * w) * s;
  m[4] = 2 * (x * y - z * w) * s;
  m[5] = (1 - 2 * (x * x + z * z)) * s;
  m[6] = 2 * (y * z + x * w) * s;
  m[8] = 2 * (x * z + y * w) * s;
  m[9] = 2 * (y * z - x * w) * s;
  m[10] = (1 - 2 * (x * x + y * y)) * s;
  m[12] = p[0];
  m[13] = p[1];
  m[14] = p[2];
  m[15] = 1;
  return m;
}
export function mmul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
/*                          */
export const xf = (T, v) => add(T.p, qrot(T.q, v));
export const xmul = (A, B) => ({ q: qmul(A.q, B.q), p: add(A.p, qrot(A.q, B.p)) });
export const xinv = (A) => {
  const q = qinv(A.q);
  return { q, p: qrot(q, mul(A.p, -1)) };
};

export function rng(seed = 1) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
const H = (i, j, k) => {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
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
  const a = lerp(lerp(H(i, j, k), H(i + 1, j, k), u), lerp(H(i, j + 1, k), H(i + 1, j + 1, k), u), v);
  const b = lerp(lerp(H(i, j, k + 1), H(i + 1, j, k + 1), u), lerp(H(i, j + 1, k + 1), H(i + 1, j + 1, k + 1), u), v);
  return lerp(a, b, w) * 2 - 1;
}
