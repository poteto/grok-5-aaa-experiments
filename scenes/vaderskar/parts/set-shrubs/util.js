export function rng(seed) {
  let s = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ 0xc2b2ae35) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  f();
  f();
  f();
  f();
  f.r = (a, b) => a + (b - a) * f();
  f.i = (a, b) => a + Math.floor((b - a + 1) * f());
  f.g = () => (f() + f() + f() - 1.5) * 2;
  f.pick = (a) => a[Math.floor(f() * a.length)];
  f.dir = () => {
    const z = f() * 2 - 1,
      t = f() * 6.2831853,
      r = Math.sqrt(Math.max(0, 1 - z * z));
    return [r * Math.cos(t), z, r * Math.sin(t)];
  };
  return f;
}
export const hash = (a, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2,
  GOLD = 2.39996;

export function noise3(x, y, z, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z),
    u = x - i,
    v = y - j,
    w = z - k;
  const a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v),
    c = w * w * (3 - 2 * w),
    o = i + s * 131;
  const h00 = mix(hash(o, j, k), hash(o + 1, j, k), a),
    h10 = mix(hash(o, j + 1, k), hash(o + 1, j + 1, k), a);
  const h01 = mix(hash(o, j, k + 1), hash(o + 1, j, k + 1), a),
    h11 = mix(hash(o, j + 1, k + 1), hash(o + 1, j + 1, k + 1), a);
  return mix(mix(h00, h10, b), mix(h01, h11, b), c) * 2 - 1;
}
export const fbm3 = (x, y, z, s = 0) =>
  noise3(x, y, z, s) * 0.65 + noise3(x * 2.1 + 5.3, y * 2.1 + 1.7, z * 2.1 + 9.1, s + 3) * 0.35;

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
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const perp = (a) => norm(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
export const ortho = (n, d) => {
  const r = mad(n, d, -dot(n, d));
  return len(r) < 1e-4 ? perp(d) : norm(r);
};
export const jit = (R, d, a) => norm([d[0] + R.g() * a, d[1] + R.g() * a, d[2] + R.g() * a]);
export function cone(axis, tilt, az) {
  const p = perp(axis),
    q = cross(axis, p),
    c = Math.cos(az),
    s = Math.sin(az),
    st = Math.sin(tilt),
    ct = Math.cos(tilt);
  return [
    axis[0] * ct + (p[0] * c + q[0] * s) * st,
    axis[1] * ct + (p[1] * c + q[1] * s) * st,
    axis[2] * ct + (p[2] * c + q[2] * s) * st,
  ];
}
export const bez = (a, b, c, t) => {
  const s = 1 - t;
  return [
    s * s * a[0] + 2 * s * t * b[0] + t * t * c[0],
    s * s * a[1] + 2 * s * t * b[1] + t * t * c[1],
    s * s * a[2] + 2 * s * t * b[2] + t * t * c[2],
  ];
};
export function along(P, t) {
  const f = clamp(t, 0, 1) * (P.length - 1),
    i = Math.min(P.length - 2, f | 0);
  return lerp3(P[i], P[i + 1], f - i);
}
export function plen(P) {
  let l = 0;
  for (let i = 1; i < P.length; i++) l += len(sub(P[i], P[i - 1]));
  return l;
}

export function spline(C, n = 4) {
  const out = [];
  for (let i = 0; i < C.length - 1; i++) {
    const p0 = C[Math.max(0, i - 1)],
      p1 = C[i],
      p2 = C[i + 1],
      p3 = C[Math.min(C.length - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        [0, 1, 2].map(
          (j) =>
            0.5 *
            (2 * p1[j] +
              (p2[j] - p0[j]) * t +
              (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
              (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3),
        ),
      );
    }
  }
  out.push(C[C.length - 1].slice(0, 3));
  return out;
}
