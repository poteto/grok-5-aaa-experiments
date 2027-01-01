export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smoother = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const fin = (x, d) => (Number.isFinite(x) ? x : d);

export function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    let h = (Math.floor(seed * 1000.618) ^ 0x9e3779b9) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }
  let h = 2166136261;
  const s = String(seed ?? 1);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function rng(seed, salt = 0) {
  let a = (hashSeed(seed) + Math.imul(salt + 1, 0x6d2b79f5)) >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.sym = (s) => (f() * 2 - 1) * s;
  f.int = (n) => Math.min(n - 1, Math.floor(f() * n));
  f.sign = () => (f() < 0.5 ? -1 : 1);
  return f;
}

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a, fb = [0, 1, 0]) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 && Number.isFinite(l) ? [a[0] / l, a[1] / l, a[2] / l] : fb.slice();
};
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const okv = (a) => a && a.length >= 3 && Number.isFinite(a[0]) && Number.isFinite(a[1]) && Number.isFinite(a[2]);
export const v3 = (a, fb) => (okv(a) ? [a[0], a[1], a[2]] : fb.slice());

export function perp(n) {
  const t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  return norm(cross(n, t), [1, 0, 0]);
}

export function flat(d, n, fb) {
  const p = mad(d, n, -dot(d, n));
  return len(p) > 1e-5 ? norm(p) : fb ? norm(mad(fb, n, -dot(fb, n)), perp(n)) : perp(n);
}
export function rot(v, k, a) {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
}

export function frame(f, u) {
  f = norm(f, [1, 0, 0]);
  const r = norm(cross(f, u), perp(f));
  return { f, u: cross(r, f), r };
}
export const local = (o, F, x, y, z) => [
  o[0] + F.f[0] * x + F.u[0] * y + F.r[0] * z,
  o[1] + F.f[1] * x + F.u[1] * y + F.r[1] * z,
  o[2] + F.f[2] * x + F.u[2] * y + F.r[2] * z,
];

export class Spring {
  constructor(x = 0, hz = 4, z = 1) {
    this.x = x;
    this.v = 0;
    this.w = hz * TAU;
    this.z = z;
  }
  step(target, dt) {
    const w = this.w,
      f = 1 + 2 * dt * this.z * w,
      oo = dt * w * w,
      hoo = dt * oo,
      inv = 1 / (f + hoo);
    const x = (f * this.x + dt * this.v + hoo * target) * inv;
    this.v = (this.v + oo * (target - this.x)) * inv;
    this.x = x;
    return x;
  }
}

export function holds(r, t0, t1, { gap = [0.5, 1.4], move = [0.08, 0.2], amp = 1, center = 0.25 } = {}) {
  const keys = [[t0 - 1, 0, 0.1]];
  let t = t0 + r.range(0.05, gap[1] * 0.6);
  while (t < t1) {
    keys.push([t, r() < center ? r.sym(amp * 0.2) : r.sym(amp), r.range(move[0], move[1])]);
    t += r.range(gap[0], gap[1]);
  }
  return keysFn(keys);
}
export function keysFn(keys) {
  return (t) => {
    let v = keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const k = keys[i];
      if (t <= k[0]) break;
      v = mix(v, k[1], smoother(k[0], k[0] + k[2], t));
    }
    return v;
  };
}
