export const TAU = Math.PI * 2,
  D2R = Math.PI / 180;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const gauss = (x, c, w) => {
  const d = (x - c) / w;
  return Math.exp(-d * d);
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const perp = (a, n) => mad(a, n, -dot(a, n));
export const QI = [0, 0, 0, 1];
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
export const qaxis = (ax, a) => {
  const l = Math.hypot(ax[0], ax[1], ax[2]) || 1,
    s = Math.sin(a / 2) / l;
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)];
};
export const qrot = (q, v) => {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3],
    tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
export const qslerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  let ka = 1 - t,
    kb = t;
  if (d < 0.9995) {
    const th = Math.acos(d),
      sn = Math.sin(th);
    ka = Math.sin(ka * th) / sn;
    kb = Math.sin(t * th) / sn;
  }
  return qnorm([
    a[0] * ka + b[0] * kb * s,
    a[1] * ka + b[1] * kb * s,
    a[2] * ka + b[2] * kb * s,
    a[3] * ka + b[3] * kb * s,
  ]);
};
export const qangle = (q) => 2 * Math.acos(Math.min(1, Math.abs(q[3])));
/*                                                                */
export const qeul = (x = 0, y = 0, z = 0) =>
  qmul(qmul(qaxis([0, 1, 0], y * D2R), qaxis([1, 0, 0], x * D2R)), qaxis([0, 0, 1], z * D2R));
export function qfromto(a, b) {
  a = norm(a);
  b = norm(b);
  const d = dot(a, b);
  if (d < -0.99999) {
    let ax = cross([1, 0, 0], a);
    if (len(ax) < 1e-3) ax = cross([0, 1, 0], a);
    return qaxis(ax, Math.PI);
  }
  const c = cross(a, b);
  return qnorm([c[0], c[1], c[2], 1 + d]);
}
/*                                              */
export function qbasis(x, y, z) {
  const m00 = x[0],
    m10 = x[1],
    m20 = x[2],
    m01 = y[0],
    m11 = y[1],
    m21 = y[2],
    m02 = z[0],
    m12 = z[1],
    m22 = z[2],
    tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
  return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}
/*                                                                    */
export function qalign(a0, b0, a1, b1) {
  const f = (a, b) => {
    a = norm(a);
    let c = cross(a, b);
    if (len(c) < 1e-6) c = cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    c = norm(c);
    return qbasis(a, cross(c, a), c);
  };
  return qnorm(qmul(f(a1, b1), qinv(f(a0, b0))));
}
/*                                        */
export function qlook(fwd, up = [0, 1, 0]) {
  const z = norm(fwd),
    x = norm(cross(up, z)),
    y = cross(z, x);
  return qbasis(x, y, z);
}
/*                                           */
export function twistOf(q, ax) {
  const p = q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2];
  let a = 2 * Math.atan2(p, q[3]);
  if (a > Math.PI) a -= TAU;
  if (a < -Math.PI) a += TAU;
  return a;
}
export const m4 = (p, q) => {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y + w * z),
    2 * (x * z - w * y),
    0,
    2 * (x * y - w * z),
    1 - 2 * (x * x + z * z),
    2 * (y * z + w * x),
    0,
    2 * (x * z + w * y),
    2 * (y * z - w * x),
    1 - 2 * (x * x + y * y),
    0,
    p[0],
    p[1],
    p[2],
    1,
  ];
};
export function m4mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export function m4inv(m) {
  const o = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
  for (let i = 0; i < 3; i++) o[12 + i] = -(o[i] * m[12] + o[4 + i] * m[13] + o[8 + i] * m[14]);
  return o;
}
export const m4p = (m, v) => [
  m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
  m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
  m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
];
export const m4d = (m, v) => [
  m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
  m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
  m[2] * v[0] + m[6] * v[1] + m[10] * v[2],
];
export const hash = (i) => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
export function noise(x, y = 0, z = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z),
    u = x - i,
    v = y - j,
    w = z - k;
  const su = u * u * (3 - 2 * u),
    sv = v * v * (3 - 2 * v),
    sw = w * w * (3 - 2 * w);
  const h = (a, b, c) => hash(a * 17.13 + b * 91.7 + c * 47.3);
  const l = (c) => lerp(lerp(h(i, j, c), h(i + 1, j, c), su), lerp(h(i, j + 1, c), h(i + 1, j + 1, c), su), sv);
  return lerp(l(k), l(k + 1), sw);
}
/*                                                                 */
export function table(rows) {
  const n = rows.length,
    w = rows[0].length - 1;
  return (t, out = new Array(w)) => {
    let i = 0;
    while (i < n - 2 && t > rows[i + 1][0]) i++;
    const a = rows[Math.max(0, i - 1)],
      b = rows[i],
      c = rows[i + 1],
      d = rows[Math.min(n - 1, i + 2)];
    const h = c[0] - b[0],
      u = clamp((t - b[0]) / h),
      u2 = u * u,
      u3 = u2 * u;
    for (let k = 1; k <= w; k++) {
      const m0 = ((c[k] - a[k]) / (c[0] - a[0])) * h,
        m1 = ((d[k] - b[k]) / (d[0] - b[0])) * h;
      out[k - 1] = (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * c[k] + (u3 - u2) * m1;
    }
    return out;
  };
}
