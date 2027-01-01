const EPS = 1e-12;
export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const saturate = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smoothstep = (a, b, x) => {
  const t = saturate((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smootherstep = (a, b, x) => {
  const t = saturate((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const fract = (x) => x - Math.floor(x);
export const mod = (x, m) => ((x % m) + m) % m;
export const inverseLerp = (a, b, x) => (x - a) / (b - a);
export const remap = (x, a, b, c, d) => c + (d - c) * ((x - a) / (b - a));
export const vec2 = {
  create: (x = 0, y = 0) => new Float32Array([x, y]),
  set: (o, x, y) => {
    o[0] = x;
    o[1] = y;
    return o;
  },
  add: (o, a, b) => {
    o ||= new Float32Array(2);
    o[0] = a[0] + b[0];
    o[1] = a[1] + b[1];
    return o;
  },
  sub: (o, a, b) => {
    o ||= new Float32Array(2);
    o[0] = a[0] - b[0];
    o[1] = a[1] - b[1];
    return o;
  },
  scale: (o, a, s) => {
    o ||= new Float32Array(2);
    o[0] = a[0] * s;
    o[1] = a[1] * s;
    return o;
  },
  dot: (a, b) => a[0] * b[0] + a[1] * b[1],
  cross: (a, b) => a[0] * b[1] - a[1] * b[0],
  len: (a) => Math.hypot(a[0], a[1]),
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  normalize: (o, a) => {
    o ||= new Float32Array(2);
    const l = Math.hypot(a[0], a[1]) || 1;
    o[0] = a[0] / l;
    o[1] = a[1] / l;
    return o;
  },
  lerp: (o, a, b, t) => {
    o ||= new Float32Array(2);
    o[0] = a[0] + (b[0] - a[0]) * t;
    o[1] = a[1] + (b[1] - a[1]) * t;
    return o;
  },
  rotate: (o, a, ang) => {
    o ||= new Float32Array(2);
    const c = Math.cos(ang),
      s = Math.sin(ang),
      x = a[0],
      y = a[1];
    o[0] = c * x - s * y;
    o[1] = s * x + c * y;
    return o;
  },
};
export const vec3 = {
  create: (x = 0, y = 0, z = 0) => new Float32Array([x, y, z]),
  from: (a) => new Float32Array([a[0], a[1], a[2]]),
  clone: (a) => new Float32Array([a[0], a[1], a[2]]),
  copy: (o, a) => {
    o ||= new Float32Array(3);
    o[0] = a[0];
    o[1] = a[1];
    o[2] = a[2];
    return o;
  },
  set: (o, x, y, z) => {
    o ||= new Float32Array(3);
    o[0] = x;
    o[1] = y;
    o[2] = z;
    return o;
  },
  add: (o, a, b) => {
    o ||= new Float32Array(3);
    o[0] = a[0] + b[0];
    o[1] = a[1] + b[1];
    o[2] = a[2] + b[2];
    return o;
  },
  sub: (o, a, b) => {
    o ||= new Float32Array(3);
    o[0] = a[0] - b[0];
    o[1] = a[1] - b[1];
    o[2] = a[2] - b[2];
    return o;
  },
  mul: (o, a, b) => {
    o ||= new Float32Array(3);
    o[0] = a[0] * b[0];
    o[1] = a[1] * b[1];
    o[2] = a[2] * b[2];
    return o;
  },
  scale: (o, a, s) => {
    o ||= new Float32Array(3);
    o[0] = a[0] * s;
    o[1] = a[1] * s;
    o[2] = a[2] * s;
    return o;
  },
  scaleAdd: (o, a, b, s) => {
    o ||= new Float32Array(3);
    o[0] = a[0] + b[0] * s;
    o[1] = a[1] + b[1] * s;
    o[2] = a[2] + b[2] * s;
    return o;
  },
  negate: (o, a) => {
    o ||= new Float32Array(3);
    o[0] = -a[0];
    o[1] = -a[1];
    o[2] = -a[2];
    return o;
  },
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (o, a, b) => {
    o ||= new Float32Array(3);
    const ax = a[0],
      ay = a[1],
      az = a[2],
      bx = b[0],
      by = b[1],
      bz = b[2];
    o[0] = ay * bz - az * by;
    o[1] = az * bx - ax * bz;
    o[2] = ax * by - ay * bx;
    return o;
  },
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  lenSq: (a) => a[0] * a[0] + a[1] * a[1] + a[2] * a[2],
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  distSq: (a, b) => {
    const x = a[0] - b[0],
      y = a[1] - b[1],
      z = a[2] - b[2];
    return x * x + y * y + z * z;
  },
  normalize: (o, a) => {
    o ||= new Float32Array(3);
    const l = Math.hypot(a[0], a[1], a[2]);
    if (l < EPS) {
      o[0] = 0;
      o[1] = 0;
      o[2] = 0;
      return o;
    }
    o[0] = a[0] / l;
    o[1] = a[1] / l;
    o[2] = a[2] / l;
    return o;
  },
  lerp: (o, a, b, t) => {
    o ||= new Float32Array(3);
    o[0] = a[0] + (b[0] - a[0]) * t;
    o[1] = a[1] + (b[1] - a[1]) * t;
    o[2] = a[2] + (b[2] - a[2]) * t;
    return o;
  },
  min: (o, a, b) => {
    o ||= new Float32Array(3);
    o[0] = Math.min(a[0], b[0]);
    o[1] = Math.min(a[1], b[1]);
    o[2] = Math.min(a[2], b[2]);
    return o;
  },
  max: (o, a, b) => {
    o ||= new Float32Array(3);
    o[0] = Math.max(a[0], b[0]);
    o[1] = Math.max(a[1], b[1]);
    o[2] = Math.max(a[2], b[2]);
    return o;
  },
  reflect: (o, i, n) => {
    const d = 2 * (i[0] * n[0] + i[1] * n[1] + i[2] * n[2]);
    return vec3.scaleAdd(o, i, n, -d);
  },
  transformMat4: (o, a, m) => {
    o ||= new Float32Array(3);
    const x = a[0],
      y = a[1],
      z = a[2];
    let w = m[3] * x + m[7] * y + m[11] * z + m[15];
    w = w || 1;
    o[0] = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
    o[1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
    o[2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) / w;
    return o;
  },
  transformDir: (o, a, m) => {
    o ||= new Float32Array(3);
    const x = a[0],
      y = a[1],
      z = a[2];
    o[0] = m[0] * x + m[4] * y + m[8] * z;
    o[1] = m[1] * x + m[5] * y + m[9] * z;
    o[2] = m[2] * x + m[6] * y + m[10] * z;
    return o;
  },
  transformQuat: (o, a, q) => {
    o ||= new Float32Array(3);
    const x = a[0],
      y = a[1],
      z = a[2],
      qx = q[0],
      qy = q[1],
      qz = q[2],
      qw = q[3];
    const ix = qw * x + qy * z - qz * y,
      iy = qw * y + qz * x - qx * z,
      iz = qw * z + qx * y - qy * x,
      iw = -qx * x - qy * y - qz * z;
    o[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    o[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    o[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return o;
  },
  perpendicular: (o, n) => {
    o ||= new Float32Array(3);
    if (Math.abs(n[0]) < 0.9) return vec3.normalize(o, vec3.cross(o, n, [1, 0, 0]));
    return vec3.normalize(o, vec3.cross(o, n, [0, 1, 0]));
  },
  equals: (a, b, eps = 1e-6) =>
    Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps && Math.abs(a[2] - b[2]) <= eps,
};
export const vec4 = {
  create: (x = 0, y = 0, z = 0, w = 0) => new Float32Array([x, y, z, w]),
  copy: (o, a) => {
    o ||= new Float32Array(4);
    o[0] = a[0];
    o[1] = a[1];
    o[2] = a[2];
    o[3] = a[3];
    return o;
  },
  set: (o, x, y, z, w) => {
    o ||= new Float32Array(4);
    o[0] = x;
    o[1] = y;
    o[2] = z;
    o[3] = w;
    return o;
  },
  lerp: (o, a, b, t) => {
    o ||= new Float32Array(4);
    for (let i = 0; i < 4; i++) o[i] = a[i] + (b[i] - a[i]) * t;
    return o;
  },
  transformMat4: (o, a, m) => {
    o ||= new Float32Array(4);
    const x = a[0],
      y = a[1],
      z = a[2],
      w = a[3];
    for (let i = 0; i < 4; i++) o[i] = m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i] * w;
    return o;
  },
};
export const quat = {
  create: () => new Float32Array([0, 0, 0, 1]),
  identity: (o) => {
    o ||= new Float32Array(4);
    o[0] = 0;
    o[1] = 0;
    o[2] = 0;
    o[3] = 1;
    return o;
  },
  copy: (o, a) => {
    o ||= new Float32Array(4);
    o[0] = a[0];
    o[1] = a[1];
    o[2] = a[2];
    o[3] = a[3];
    return o;
  },
  clone: (a) => new Float32Array([a[0], a[1], a[2], a[3]]),
  set: (o, x, y, z, w) => {
    o ||= new Float32Array(4);
    o[0] = x;
    o[1] = y;
    o[2] = z;
    o[3] = w;
    return o;
  },
  setAxisAngle: (o, axis, rad) => {
    o ||= new Float32Array(4);
    const l = Math.hypot(axis[0], axis[1], axis[2]) || 1,
      s = Math.sin(rad / 2) / l;
    o[0] = axis[0] * s;
    o[1] = axis[1] * s;
    o[2] = axis[2] * s;
    o[3] = Math.cos(rad / 2);
    return o;
  },
  fromAxisAngle: (axis, rad) => quat.setAxisAngle(null, axis, rad),
  fromEuler: (o, x, y, z, order = 'YXZ') => {
    o ||= new Float32Array(4);
    const c1 = Math.cos(x / 2),
      c2 = Math.cos(y / 2),
      c3 = Math.cos(z / 2);
    const s1 = Math.sin(x / 2),
      s2 = Math.sin(y / 2),
      s3 = Math.sin(z / 2);
    switch (order) {
      case 'XYZ':
        o[0] = s1 * c2 * c3 + c1 * s2 * s3;
        o[1] = c1 * s2 * c3 - s1 * c2 * s3;
        o[2] = c1 * c2 * s3 + s1 * s2 * c3;
        o[3] = c1 * c2 * c3 - s1 * s2 * s3;
        break;
      case 'YXZ':
        o[0] = s1 * c2 * c3 + c1 * s2 * s3;
        o[1] = c1 * s2 * c3 - s1 * c2 * s3;
        o[2] = c1 * c2 * s3 - s1 * s2 * c3;
        o[3] = c1 * c2 * c3 + s1 * s2 * s3;
        break;
      case 'ZXY':
        o[0] = s1 * c2 * c3 - c1 * s2 * s3;
        o[1] = c1 * s2 * c3 + s1 * c2 * s3;
        o[2] = c1 * c2 * s3 + s1 * s2 * c3;
        o[3] = c1 * c2 * c3 - s1 * s2 * s3;
        break;
      case 'ZYX':
        o[0] = s1 * c2 * c3 - c1 * s2 * s3;
        o[1] = c1 * s2 * c3 + s1 * c2 * s3;
        o[2] = c1 * c2 * s3 - s1 * s2 * c3;
        o[3] = c1 * c2 * c3 + s1 * s2 * s3;
        break;
      case 'YZX':
        o[0] = s1 * c2 * c3 + c1 * s2 * s3;
        o[1] = c1 * s2 * c3 + s1 * c2 * s3;
        o[2] = c1 * c2 * s3 - s1 * s2 * c3;
        o[3] = c1 * c2 * c3 - s1 * s2 * s3;
        break;
      case 'XZY':
        o[0] = s1 * c2 * c3 - c1 * s2 * s3;
        o[1] = c1 * s2 * c3 - s1 * c2 * s3;
        o[2] = c1 * c2 * s3 + s1 * s2 * c3;
        o[3] = c1 * c2 * c3 + s1 * s2 * s3;
        break;
      default:
        throw new Error('quat.fromEuler: unknown order ' + order);
    }
    return o;
  },
  fromEulerDeg: (o, x, y, z, order = 'YXZ') => quat.fromEuler(o, x * DEG, y * DEG, z * DEG, order),
  mul: (o, a, b) => {
    o ||= new Float32Array(4);
    const ax = a[0],
      ay = a[1],
      az = a[2],
      aw = a[3],
      bx = b[0],
      by = b[1],
      bz = b[2],
      bw = b[3];
    o[0] = ax * bw + aw * bx + ay * bz - az * by;
    o[1] = ay * bw + aw * by + az * bx - ax * bz;
    o[2] = az * bw + aw * bz + ax * by - ay * bx;
    o[3] = aw * bw - ax * bx - ay * by - az * bz;
    return o;
  },
  rotateX: (o, a, rad) => quat.mul(o, a, [Math.sin(rad / 2), 0, 0, Math.cos(rad / 2)]),
  rotateY: (o, a, rad) => quat.mul(o, a, [0, Math.sin(rad / 2), 0, Math.cos(rad / 2)]),
  rotateZ: (o, a, rad) => quat.mul(o, a, [0, 0, Math.sin(rad / 2), Math.cos(rad / 2)]),
  normalize: (o, a) => {
    o ||= new Float32Array(4);
    let l = Math.hypot(a[0], a[1], a[2], a[3]);
    if (l < EPS) return quat.identity(o);
    o[0] = a[0] / l;
    o[1] = a[1] / l;
    o[2] = a[2] / l;
    o[3] = a[3] / l;
    return o;
  },
  invert: (o, a) => {
    o ||= new Float32Array(4);
    const d = a[0] * a[0] + a[1] * a[1] + a[2] * a[2] + a[3] * a[3] || 1;
    o[0] = -a[0] / d;
    o[1] = -a[1] / d;
    o[2] = -a[2] / d;
    o[3] = a[3] / d;
    return o;
  },
  conjugate: (o, a) => {
    o ||= new Float32Array(4);
    o[0] = -a[0];
    o[1] = -a[1];
    o[2] = -a[2];
    o[3] = a[3];
    return o;
  },
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3],
  slerp: (o, a, b, t) => {
    o ||= new Float32Array(4);
    let bx = b[0],
      by = b[1],
      bz = b[2],
      bw = b[3];
    let c = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
    if (c < 0) {
      c = -c;
      bx = -bx;
      by = -by;
      bz = -bz;
      bw = -bw;
    }
    let s0, s1;
    if (1 - c > 1e-6) {
      const om = Math.acos(c),
        so = Math.sin(om);
      s0 = Math.sin((1 - t) * om) / so;
      s1 = Math.sin(t * om) / so;
    } else {
      s0 = 1 - t;
      s1 = t;
    }
    o[0] = s0 * a[0] + s1 * bx;
    o[1] = s0 * a[1] + s1 * by;
    o[2] = s0 * a[2] + s1 * bz;
    o[3] = s0 * a[3] + s1 * bw;
    return quat.normalize(o, o);
  },
  rotationTo: (o, a, b) => {
    o ||= new Float32Array(4);
    const d = vec3.dot(a, b);
    if (d < -0.999999) {
      const ax = vec3.perpendicular(null, a);
      return quat.setAxisAngle(o, ax, Math.PI);
    }
    const c = vec3.cross(null, a, b);
    o[0] = c[0];
    o[1] = c[1];
    o[2] = c[2];
    o[3] = 1 + d;
    return quat.normalize(o, o);
  },
  fromBasis: (o, x, y, z) => quat.fromMat3(o, [x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]]),
  fromMat3: (o, m) => {
    o ||= new Float32Array(4);
    const m00 = m[0],
      m01 = m[3],
      m02 = m[6],
      m10 = m[1],
      m11 = m[4],
      m12 = m[7],
      m20 = m[2],
      m21 = m[5],
      m22 = m[8];
    const tr = m00 + m11 + m22;
    if (tr > 0) {
      const s = 0.5 / Math.sqrt(tr + 1);
      o[3] = 0.25 / s;
      o[0] = (m21 - m12) * s;
      o[1] = (m02 - m20) * s;
      o[2] = (m10 - m01) * s;
    } else if (m00 > m11 && m00 > m22) {
      const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
      o[3] = (m21 - m12) / s;
      o[0] = 0.25 * s;
      o[1] = (m01 + m10) / s;
      o[2] = (m02 + m20) / s;
    } else if (m11 > m22) {
      const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
      o[3] = (m02 - m20) / s;
      o[0] = (m01 + m10) / s;
      o[1] = 0.25 * s;
      o[2] = (m12 + m21) / s;
    } else {
      const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
      o[3] = (m10 - m01) / s;
      o[0] = (m02 + m20) / s;
      o[1] = (m12 + m21) / s;
      o[2] = 0.25 * s;
    }
    return quat.normalize(o, o);
  },
  lookRotation: (o, forward, up = [0, 1, 0]) => {
    const z = vec3.normalize(null, vec3.negate(null, forward));
    let x = vec3.cross(null, up, z);
    if (vec3.lenSq(x) < 1e-10) x = vec3.perpendicular(null, z);
    vec3.normalize(x, x);
    const y = vec3.cross(null, z, x);
    return quat.fromBasis(o, x, y, z);
  },
};
export const mat3 = {
  create: () => new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
  fromMat4: (o, m) => {
    o ||= new Float32Array(9);
    o[0] = m[0];
    o[1] = m[1];
    o[2] = m[2];
    o[3] = m[4];
    o[4] = m[5];
    o[5] = m[6];
    o[6] = m[8];
    o[7] = m[9];
    o[8] = m[10];
    return o;
  },
  normalFromMat4: (o, m) => {
    o ||= new Float32Array(9);
    const a00 = m[0],
      a01 = m[1],
      a02 = m[2],
      a10 = m[4],
      a11 = m[5],
      a12 = m[6],
      a20 = m[8],
      a21 = m[9],
      a22 = m[10];
    const b01 = a22 * a11 - a12 * a21,
      b11 = -a22 * a10 + a12 * a20,
      b21 = a21 * a10 - a11 * a20;
    let det = a00 * b01 + a01 * b11 + a02 * b21;
    if (!det) {
      o.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
      return o;
    }
    det = 1 / det;
    o[0] = b01 * det;
    o[1] = b11 * det;
    o[2] = b21 * det;
    o[3] = (-a22 * a01 + a02 * a21) * det;
    o[4] = (a22 * a00 - a02 * a20) * det;
    o[5] = (-a21 * a00 + a01 * a20) * det;
    o[6] = (a12 * a01 - a02 * a11) * det;
    o[7] = (-a12 * a00 + a02 * a10) * det;
    o[8] = (a11 * a00 - a01 * a10) * det;
    return o;
  },
  fromQuat: (o, q) => {
    o ||= new Float32Array(9);
    const x = q[0],
      y = q[1],
      z = q[2],
      w = q[3];
    const x2 = x + x,
      y2 = y + y,
      z2 = z + z;
    const xx = x * x2,
      yx = y * x2,
      yy = y * y2,
      zx = z * x2,
      zy = z * y2,
      zz = z * z2,
      wx = w * x2,
      wy = w * y2,
      wz = w * z2;
    o[0] = 1 - yy - zz;
    o[1] = yx + wz;
    o[2] = zx - wy;
    o[3] = yx - wz;
    o[4] = 1 - xx - zz;
    o[5] = zy + wx;
    o[6] = zx + wy;
    o[7] = zy - wx;
    o[8] = 1 - xx - yy;
    return o;
  },
};
export const mat4 = {
  create: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  clone: (m) => new Float32Array(m),
  copy: (o, m) => {
    o ||= new Float32Array(16);
    o.set(m);
    return o;
  },
  identity: (o) => {
    o ||= new Float32Array(16);
    o.fill(0);
    o[0] = o[5] = o[10] = o[15] = 1;
    return o;
  },
  mul: (o, a, b) => {
    o ||= new Float32Array(16);
    const a00 = a[0],
      a01 = a[1],
      a02 = a[2],
      a03 = a[3],
      a10 = a[4],
      a11 = a[5],
      a12 = a[6],
      a13 = a[7];
    const a20 = a[8],
      a21 = a[9],
      a22 = a[10],
      a23 = a[11],
      a30 = a[12],
      a31 = a[13],
      a32 = a[14],
      a33 = a[15];
    for (let i = 0; i < 4; i++) {
      const b0 = b[i * 4],
        b1 = b[i * 4 + 1],
        b2 = b[i * 4 + 2],
        b3 = b[i * 4 + 3];
      o[i * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      o[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      o[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      o[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
    }
    return o;
  },
  mulN: (o, ...ms) => {
    o ||= new Float32Array(16);
    const t = mat4.clone(ms[0]);
    for (let i = 1; i < ms.length; i++) mat4.mul(t, t, ms[i]);
    o.set(t);
    return o;
  },
  fromTranslation: (o, v) => {
    o = mat4.identity(o);
    o[12] = v[0];
    o[13] = v[1];
    o[14] = v[2];
    return o;
  },
  fromScaling: (o, v) => {
    o = mat4.identity(o);
    o[0] = v[0];
    o[1] = v[1];
    o[2] = v[2];
    return o;
  },
  fromQuat: (o, q) => mat4.fromTRS(o, [0, 0, 0], q, [1, 1, 1]),
  fromXRotation: (o, r) => {
    o = mat4.identity(o);
    const c = Math.cos(r),
      s = Math.sin(r);
    o[5] = c;
    o[6] = s;
    o[9] = -s;
    o[10] = c;
    return o;
  },
  fromYRotation: (o, r) => {
    o = mat4.identity(o);
    const c = Math.cos(r),
      s = Math.sin(r);
    o[0] = c;
    o[2] = -s;
    o[8] = s;
    o[10] = c;
    return o;
  },
  fromZRotation: (o, r) => {
    o = mat4.identity(o);
    const c = Math.cos(r),
      s = Math.sin(r);
    o[0] = c;
    o[1] = s;
    o[4] = -s;
    o[5] = c;
    return o;
  },
  fromRotation: (o, r, axis) => mat4.fromQuat(o, quat.setAxisAngle(null, axis, r)),
  fromTRS: (o, t, q, s) => {
    o ||= new Float32Array(16);
    const x = q[0],
      y = q[1],
      z = q[2],
      w = q[3];
    const x2 = x + x,
      y2 = y + y,
      z2 = z + z;
    const xx = x * x2,
      xy = x * y2,
      xz = x * z2,
      yy = y * y2,
      yz = y * z2,
      zz = z * z2,
      wx = w * x2,
      wy = w * y2,
      wz = w * z2;
    const sx = typeof s === 'number' ? s : s[0],
      sy = typeof s === 'number' ? s : s[1],
      sz = typeof s === 'number' ? s : s[2];
    o[0] = (1 - (yy + zz)) * sx;
    o[1] = (xy + wz) * sx;
    o[2] = (xz - wy) * sx;
    o[3] = 0;
    o[4] = (xy - wz) * sy;
    o[5] = (1 - (xx + zz)) * sy;
    o[6] = (yz + wx) * sy;
    o[7] = 0;
    o[8] = (xz + wy) * sz;
    o[9] = (yz - wx) * sz;
    o[10] = (1 - (xx + yy)) * sz;
    o[11] = 0;
    o[12] = t[0];
    o[13] = t[1];
    o[14] = t[2];
    o[15] = 1;
    return o;
  },
  compose: (t = [0, 0, 0], r = [0, 0, 0], s = 1) => {
    const q = r.length === 4 ? r : quat.fromEulerDeg(null, r[0], r[1], r[2]);
    return mat4.fromTRS(null, t, q, s);
  },
  translate: (o, m, v) => mat4.mul(o, m, mat4.fromTranslation(null, v)),
  scale: (o, m, v) => mat4.mul(o, m, mat4.fromScaling(null, typeof v === 'number' ? [v, v, v] : v)),
  rotate: (o, m, rad, axis) => mat4.mul(o, m, mat4.fromRotation(null, rad, axis)),
  transpose: (o, m) => {
    o ||= new Float32Array(16);
    if (o === m) m = mat4.clone(m);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[i * 4 + j] = m[j * 4 + i];
    return o;
  },
  invert: (o, m) => {
    o ||= new Float32Array(16);
    const a00 = m[0],
      a01 = m[1],
      a02 = m[2],
      a03 = m[3],
      a10 = m[4],
      a11 = m[5],
      a12 = m[6],
      a13 = m[7];
    const a20 = m[8],
      a21 = m[9],
      a22 = m[10],
      a23 = m[11],
      a30 = m[12],
      a31 = m[13],
      a32 = m[14],
      a33 = m[15];
    const b00 = a00 * a11 - a01 * a10,
      b01 = a00 * a12 - a02 * a10,
      b02 = a00 * a13 - a03 * a10,
      b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11,
      b05 = a02 * a13 - a03 * a12,
      b06 = a20 * a31 - a21 * a30,
      b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30,
      b09 = a21 * a32 - a22 * a31,
      b10 = a21 * a33 - a23 * a31,
      b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return null;
    det = 1 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  },
  determinant3: (m) =>
    m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]),
  perspective: (o, fovY, aspect, near, far) => {
    o ||= new Float32Array(16);
    const f = 1 / Math.tan(fovY / 2),
      nf = 1 / (near - far);
    o.fill(0);
    o[0] = f / aspect;
    o[5] = f;
    o[10] = (far + near) * nf;
    o[11] = -1;
    o[14] = 2 * far * near * nf;
    return o;
  },
  ortho: (o, l, r, b, t, n, f) => {
    o ||= new Float32Array(16);
    o.fill(0);
    o[0] = 2 / (r - l);
    o[5] = 2 / (t - b);
    o[10] = -2 / (f - n);
    o[12] = -(r + l) / (r - l);
    o[13] = -(t + b) / (t - b);
    o[14] = -(f + n) / (f - n);
    o[15] = 1;
    return o;
  },
  lookAt: (o, eye, target, up = [0, 1, 0]) => {
    o ||= new Float32Array(16);
    let z = vec3.sub(null, eye, target);
    if (vec3.lenSq(z) < EPS) z = vec3.create(0, 0, 1);
    vec3.normalize(z, z);
    let x = vec3.cross(null, up, z);
    if (vec3.lenSq(x) < 1e-10) x = vec3.perpendicular(null, z);
    vec3.normalize(x, x);
    const y = vec3.cross(null, z, x);
    o[0] = x[0];
    o[1] = y[0];
    o[2] = z[0];
    o[3] = 0;
    o[4] = x[1];
    o[5] = y[1];
    o[6] = z[1];
    o[7] = 0;
    o[8] = x[2];
    o[9] = y[2];
    o[10] = z[2];
    o[11] = 0;
    o[12] = -vec3.dot(x, eye);
    o[13] = -vec3.dot(y, eye);
    o[14] = -vec3.dot(z, eye);
    o[15] = 1;
    return o;
  },
  getTranslation: (o, m) => {
    o ||= new Float32Array(3);
    o[0] = m[12];
    o[1] = m[13];
    o[2] = m[14];
    return o;
  },
  getScaling: (o, m) => {
    o ||= new Float32Array(3);
    o[0] = Math.hypot(m[0], m[1], m[2]);
    o[1] = Math.hypot(m[4], m[5], m[6]);
    o[2] = Math.hypot(m[8], m[9], m[10]);
    return o;
  },
  getRotation: (o, m) => {
    const s = mat4.getScaling(null, m);
    const r = [
      m[0] / s[0],
      m[1] / s[1],
      m[2] / s[2],
      m[4] / s[1],
      m[5] / s[1],
      m[6] / s[1],
      m[8] / s[2],
      m[9] / s[2],
      m[10] / s[2],
    ];
    return quat.fromMat3(o, r);
  },
  decompose: (m, t, q, s) => {
    t ||= new Float32Array(3);
    q ||= new Float32Array(4);
    s ||= new Float32Array(3);
    mat4.getTranslation(t, m);
    mat4.getScaling(s, m);
    if (mat4.determinant3(m) < 0) s[0] = -s[0];
    const r = [
      m[0] / s[0],
      m[1] / s[1],
      m[2] / s[2],
      m[4] / s[1],
      m[5] / s[1],
      m[6] / s[1],
      m[8] / s[2],
      m[9] / s[2],
      m[10] / s[2],
    ];
    quat.fromMat3(q, r);
    return { t, q, s };
  },
  fromBasis: (o, x, y, z, origin = [0, 0, 0]) => {
    o ||= new Float32Array(16);
    o[0] = x[0];
    o[1] = x[1];
    o[2] = x[2];
    o[3] = 0;
    o[4] = y[0];
    o[5] = y[1];
    o[6] = y[2];
    o[7] = 0;
    o[8] = z[0];
    o[9] = z[1];
    o[10] = z[2];
    o[11] = 0;
    o[12] = origin[0];
    o[13] = origin[1];
    o[14] = origin[2];
    o[15] = 1;
    return o;
  },
};
export function frustumPlanes(m, out = new Float32Array(24)) {
  const rows = [
    [m[0], m[4], m[8], m[12]],
    [m[1], m[5], m[9], m[13]],
    [m[2], m[6], m[10], m[14]],
    [m[3], m[7], m[11], m[15]],
  ];
  let k = 0;
  for (let i = 0; i < 3; i++)
    for (const s of [1, -1]) {
      const p = [
        rows[3][0] + s * rows[i][0],
        rows[3][1] + s * rows[i][1],
        rows[3][2] + s * rows[i][2],
        rows[3][3] + s * rows[i][3],
      ];
      const l = Math.hypot(p[0], p[1], p[2]) || 1;
      out[k++] = p[0] / l;
      out[k++] = p[1] / l;
      out[k++] = p[2] / l;
      out[k++] = p[3] / l;
    }
  return out;
}
export function sphereInFrustum(planes, x, y, z, r) {
  for (let i = 0; i < 24; i += 4)
    if (planes[i] * x + planes[i + 1] * y + planes[i + 2] * z + planes[i + 3] < -r) return false;
  return true;
}
export const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const linearToSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
export function color(c) {
  if (typeof c === 'string') {
    let h = c.replace('#', '');
    if (h.length === 3)
      h = h
        .split('')
        .map((x) => x + x)
        .join('');
    const n = parseInt(h, 16);
    return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255)];
  }
  if (typeof c === 'number') return [c, c, c];
  return [c[0], c[1], c[2]];
}
export function kelvinToRGB(kelvin) {
  const T = clamp(kelvin, 1667, 25000);
  const x =
    T <= 4000
      ? -0.2661239e9 / T ** 3 - 0.2343589e6 / T ** 2 + 0.8776956e3 / T + 0.17991
      : -3.0258469e9 / T ** 3 + 2.1070379e6 / T ** 2 + 0.2226347e3 / T + 0.24039;
  const y =
    T <= 2222
      ? -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683
      : T <= 4000
        ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
        : 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  const X = x / y,
    Y = 1,
    Z = (1 - x - y) / y;
  let r = 3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z;
  let g = -0.969266 * X + 1.8760108 * Y + 0.041556 * Z;
  let b = 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z;
  r = Math.max(r, 0);
  g = Math.max(g, 0);
  b = Math.max(b, 0);
  const m = Math.max(r, g, b);
  return [r / m, g / m, b / m];
}
export function catmullRom(points, closed = false, alpha = 0.5) {
  const P = points.map((p) => [p[0], p[1], p[2]]);
  const n = P.length;
  const get = (i) => {
    if (closed) return P[mod(i, n)];
    if (i < 0) return [2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1], 2 * P[0][2] - P[1][2]];
    if (i >= n) return [2 * P[n - 1][0] - P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1], 2 * P[n - 1][2] - P[n - 2][2]];
    return P[i];
  };
  const segs = closed ? n : n - 1;
  const tj = (ti, a, b) => ti + Math.max(Math.pow(vec3.dist(a, b), alpha), 1e-6);
  return (u) => {
    const f = clamp(u, 0, 1) * segs;
    const i = Math.min(Math.floor(f), segs - 1);
    const p0 = get(i - 1),
      p1 = get(i),
      p2 = get(i + 1),
      p3 = get(i + 2);
    const t0 = 0,
      t1 = tj(t0, p0, p1),
      t2 = tj(t1, p1, p2),
      t3 = tj(t2, p2, p3);
    const t = t1 + (t2 - t1) * (f - i);
    const out = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const a1 = ((t1 - t) * p0[k] + (t - t0) * p1[k]) / (t1 - t0);
      const a2 = ((t2 - t) * p1[k] + (t - t1) * p2[k]) / (t2 - t1);
      const a3 = ((t3 - t) * p2[k] + (t - t2) * p3[k]) / (t3 - t2);
      const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0);
      const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
      out[k] = ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
    }
    return out;
  };
}
export function bezier3(p0, p1, p2, p3, t) {
  const u = 1 - t,
    a = u * u * u,
    b = 3 * u * u * t,
    c = 3 * u * t * t,
    d = t * t * t;
  return [0, 1, 2].map((k) => a * p0[k] + b * p1[k] + c * p2[k] + d * p3[k]);
}
export function halton(i, base) {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}
