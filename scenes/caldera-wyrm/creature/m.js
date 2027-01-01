export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const dist = (a, b) => {
  const x = a[0] - b[0],
    y = a[1] - b[1],
    z = a[2] - b[2];
  return Math.sqrt(x * x + y * y + z * z);
};
export const norm = (a, fb = [0, 1, 0]) => {
  const x = a[0],
    y = a[1],
    z = a[2],
    l = Math.sqrt(x * x + y * y + z * z);
  return l > 1e-9 ? [x / l, y / l, z / l] : fb;
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smoother = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const bump = (c, w, x) => {
  const u = (x - c) / w;
  return Math.exp(-u * u);
};
export const reject = (v, n) => mad(v, n, -dot(v, n));
export const TAU = Math.PI * 2;
export const D2R = Math.PI / 180;

export const QI = [0, 0, 0, 1];
export const qAxis = (ax, an) => {
  const s = Math.sin(an / 2);
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(an / 2)];
};
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qn = (q) => {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3],
    l = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
  return [x / l, y / l, z / l, w / l];
};
export const qrot = (q, v) => {
  const tx = 2 * (q[1] * v[2] - q[2] * v[1]),
    ty = 2 * (q[2] * v[0] - q[0] * v[2]),
    tz = 2 * (q[0] * v[1] - q[1] * v[0]);
  return [
    v[0] + q[3] * tx + q[1] * tz - q[2] * ty,
    v[1] + q[3] * ty + q[2] * tx - q[0] * tz,
    v[2] + q[3] * tz + q[0] * ty - q[1] * tx,
  ];
};
export const qdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
export function qslerp(a, b, t) {
  let d = qdot(a, b);
  const s = d < 0 ? -1 : 1;
  d = Math.abs(d);
  let ka = 1 - t,
    kb = t;
  if (d < 0.9995) {
    const th = Math.acos(d),
      sn = Math.sin(th);
    ka = Math.sin(ka * th) / sn;
    kb = Math.sin(t * th) / sn;
  }
  kb *= s;
  return qn([a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb, a[3] * ka + b[3] * kb]);
}
export function qBetween(a, b) {
  const d = dot(a, b);
  if (d < -0.99999) {
    let ax = cross([1, 0, 0], a);
    if (len(ax) < 1e-3) ax = cross([0, 1, 0], a);
    return qAxis(norm(ax), Math.PI);
  }
  const c = cross(a, b);
  return qn([c[0], c[1], c[2], 1 + d]);
}

export function qBasis(x, y, z) {
  const m00 = x[0],
    m10 = x[1],
    m20 = x[2],
    m01 = y[0],
    m11 = y[1],
    m21 = y[2],
    m02 = z[0],
    m12 = z[1],
    m22 = z[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
  }
  return qn(q);
}

function frame(d, h) {
  let dx = d[0],
    dy = d[1],
    dz = d[2],
    dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dl > 1e-9) {
    dx /= dl;
    dy /= dl;
    dz /= dl;
  } else {
    dx = 0;
    dy = 1;
    dz = 0;
  }
  const hd = h[0] * dx + h[1] * dy + h[2] * dz;
  let yx = h[0] - dx * hd,
    yy = h[1] - dy * hd,
    yz = h[2] - dz * hd;
  let yl = Math.sqrt(yx * yx + yy * yy + yz * yz);
  if (yl <= 1e-9) {
    if (Math.abs(dx) < 0.9) {
      yx = 0;
      yy = dz;
      yz = -dy;
    } else {
      yx = -dz;
      yy = 0;
      yz = dx;
    }
    yl = Math.sqrt(yx * yx + yy * yy + yz * yz);
    if (yl > 1e-9) {
      yx /= yl;
      yy /= yl;
      yz /= yl;
    } else {
      yx = 0;
      yy = 1;
      yz = 0;
    }
  } else {
    yx /= yl;
    yy /= yl;
    yz /= yl;
  }
  const zx = dy * yz - dz * yy,
    zy = dz * yx - dx * yz,
    zz = dx * yy - dy * yx;
  const tr = dx + yy + zz;
  let qx, qy, qz, qw;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    qx = (yz - zy) / s;
    qy = (zx - dz) / s;
    qz = (dy - yx) / s;
    qw = s * 0.25;
  } else if (dx > yy && dx > zz) {
    const s = Math.sqrt(1 + dx - yy - zz) * 2;
    qx = s * 0.25;
    qy = (yx + dy) / s;
    qz = (zx + dz) / s;
    qw = (yz - zy) / s;
  } else if (yy > zz) {
    const s = Math.sqrt(1 + yy - dx - zz) * 2;
    qx = (yx + dy) / s;
    qy = s * 0.25;
    qz = (zy + yz) / s;
    qw = (zx - dz) / s;
  } else {
    const s = Math.sqrt(1 + zz - dx - yy) * 2;
    qx = (zx + dz) / s;
    qy = (zy + yz) / s;
    qz = s * 0.25;
    qw = (dy - yx) / s;
  }
  const ql = Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw) || 1;
  return [qx / ql, qy / ql, qz / ql, qw / ql];
}

export const qAlign = (d0, h0, d1, h1) => qn(qmul(frame(d1, h1), qinv(frame(d0, h0))));
export const qFrame = frame;

export function qLook(f, up = [0, 1, 0]) {
  const z = mul(norm(f), -1);
  let x = cross(up, z);
  x = norm(x, [1, 0, 0]);
  return qBasis(x, cross(z, x), z);
}
export const rotAbout = (v, ax, an) => qrot(qAxis(ax, an), v);

function h1(i, s) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(s, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return ((h >>> 0) / 4294967296) * 2 - 1;
}
export function noise1(x, s = 1) {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return h1(i, s) * (1 - u) + h1(i + 1, s) * u;
}
export const fbm1 = (x, s = 1) => noise1(x, s) * 0.7 + noise1(x * 2.3 + 7.1, s + 11) * 0.3;

export function keys(K, t) {
  if (t <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (t <= K[i][0]) return lerp(K[i - 1][1], K[i][1], ss(K[i - 1][0], K[i][0], t));
  return K[K.length - 1][1];
}
