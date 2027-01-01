//
export const TAU = Math.PI * 2;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a, d = [0, 1, 0]) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : d;
};
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
export const ease = (a, b, x) => {
  const u = clamp((x - a) / (b - a));
  return u * u * u * (u * (u * 6 - 15) + 10);
};
export const perp = (v, ax) => mad(v, ax, -dot(v, ax));
export const anyPerp = (ax) => norm(perp(Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], ax));
export const rot = (v, ax, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(ax, v), s)), mul(ax, dot(ax, v) * (1 - c)));
};

/*                                              */
export function frameZY(p, z, y) {
  z = norm(z, [0, 0, 1]);
  let x = cross(y, z);
  x = len(x) < 1e-6 ? anyPerp(z) : norm(x);
  return { p, x, y: cross(z, x), z };
}
/*                                              */
export function frameYZ(p, y, z) {
  y = norm(y);
  let x = cross(y, z);
  x = len(x) < 1e-6 ? anyPerp(y) : norm(x);
  return { p, x, y, z: cross(x, y) };
}
export const toW = (F, v) => [
  F.p[0] + F.x[0] * v[0] + F.y[0] * v[1] + F.z[0] * v[2],
  F.p[1] + F.x[1] * v[0] + F.y[1] * v[1] + F.z[1] * v[2],
  F.p[2] + F.x[2] * v[0] + F.y[2] * v[1] + F.z[2] * v[2],
];
export const dirW = (F, v) => [
  F.x[0] * v[0] + F.y[0] * v[1] + F.z[0] * v[2],
  F.x[1] * v[0] + F.y[1] * v[1] + F.z[1] * v[2],
  F.x[2] * v[0] + F.y[2] * v[1] + F.z[2] * v[2],
];
export const toL = (F, v) => {
  const d = sub(v, F.p);
  return [dot(d, F.x), dot(d, F.y), dot(d, F.z)];
};
export const dirL = (F, d) => [dot(d, F.x), dot(d, F.y), dot(d, F.z)];
export const mat = (F) =>
  new Float32Array([
    F.x[0],
    F.x[1],
    F.x[2],
    0,
    F.y[0],
    F.y[1],
    F.y[2],
    0,
    F.z[0],
    F.z[1],
    F.z[2],
    0,
    F.p[0],
    F.p[1],
    F.p[2],
    1,
  ]);
export const fromMat = (m) => ({
  p: [m[12], m[13], m[14]],
  x: norm([m[0], m[1], m[2]]),
  y: norm([m[4], m[5], m[6]]),
  z: norm([m[8], m[9], m[10]]),
});

export function quatOf(F) {
  const [m00, m10, m20] = F.x,
    [m01, m11, m21] = F.y,
    [m02, m12, m22] = F.z,
    tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  return q;
}
export function frameQ(p, [x, y, z, w]) {
  return {
    p,
    x: [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    y: [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    z: [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  };
}
export function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) {
    b = b.map((v) => -v);
    d = -d;
  }
  let ka = 1 - t,
    kb = t;
  if (d < 0.9995) {
    const th = Math.acos(d),
      s = Math.sin(th);
    ka = Math.sin((1 - t) * th) / s;
    kb = Math.sin(t * th) / s;
  }
  const q = a.map((v, i) => v * ka + b[i] * kb),
    l = Math.hypot(...q);
  return q.map((v) => v / l);
}
export const mixF = (A, B, t) => frameQ(mix(A.p, B.p, t), slerp(quatOf(A), quatOf(B), t));

export function rng(seed = 1) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const h3 = (i, j, k) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/*                       */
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
  const a = lerp(lerp(h3(i, j, k), h3(i + 1, j, k), u), lerp(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v);
  const b = lerp(
    lerp(h3(i, j, k + 1), h3(i + 1, j, k + 1), u),
    lerp(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u),
    v,
  );
  return lerp(a, b, w);
}

/*                                                                                                */
export function track(keys) {
  const vec = Array.isArray(keys[0][1]);
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++)
      if (t <= keys[i][0]) {
        const [t0, a] = keys[i - 1],
          [t1, b, e] = keys[i];
        const u = e === 'lin' ? (t - t0) / (t1 - t0) : ease(t0, t1, t);
        return vec ? mix(a, b, u) : lerp(a, b, u);
      }
    return keys[keys.length - 1][1];
  };
}
