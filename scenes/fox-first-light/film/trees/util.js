export const TAU = Math.PI * 2,
  D2R = Math.PI / 180;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function rng(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (lo, hi) => lo + (hi - lo) * f();
  f.i = (lo, hi) => Math.floor(lo + (hi - lo + 1) * f());
  f.g = () => (f() + f() + f() + f() - 2) * 1.73;
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}
export function hash2(x, y, s = 0) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function vnoise(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash2(i, j, s),
    b = hash2(i + 1, j, s),
    c = hash2(i, j + 1, s),
    d = hash2(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, o = 4, s = 0) {
  let t = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < o; i++) {
    t += a * vnoise(x, y, s + i);
    n += a;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 3.7;
    a *= 0.5;
  }
  return t / n;
}

export const nrm = (x, y, z) => {
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  return [x / l, y / l, z / l];
};
export const nv = (v) => nrm(v[0], v[1], v[2]);
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const mixv = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function perp(d) {
  const a = Math.abs(d[1]) < 0.9 ? nrm(d[2], 0, -d[0]) : nrm(0, d[2], -d[1]);
  return [a, cross(d, a)];
}
export function spin(d, ang, az) {
  const [a, b] = perp(d),
    s = Math.sin(ang),
    c = Math.cos(ang),
    ca = Math.cos(az) * s,
    sa = Math.sin(az) * s;
  return [d[0] * c + a[0] * ca + b[0] * sa, d[1] * c + a[1] * ca + b[1] * sa, d[2] * c + a[2] * ca + b[2] * sa];
}

export function rot(v, k, ang) {
  const c = Math.cos(ang),
    s = Math.sin(ang),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
}
export const dirAE = (az, el) => [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];

const c8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export const un8 = (x, y, z, w) => (c8(x) | (c8(y) << 8) | (c8(z) << 16) | (c8(w) << 24)) >>> 0;
const s8 = (v) => (((v < -1 ? -1 : v > 1 ? 1 : v) * 127 + (v < 0 ? -0.5 : 0.5)) | 0) & 255;
export const sn8 = (x, y, z, w) => (s8(x) | (s8(y) << 8) | (s8(z) << 16) | (s8(w) << 24)) >>> 0;

export class Buf {
  constructor(w, cap = 4096) {
    this.w = w;
    this.n = 0;
    this.f = new Float32Array(cap * w);
    this.u = new Uint32Array(this.f.buffer);
  }
  grow(k = 1) {
    if ((this.n + k) * this.w <= this.f.length) return;
    const f = new Float32Array(Math.max(this.f.length * 2, (this.n + k) * this.w));
    f.set(this.f);
    this.f = f;
    this.u = new Uint32Array(f.buffer);
  }
  next() {
    this.grow(1);
    return this.n++ * this.w;
  }
  out() {
    return this.f.slice(0, this.n * this.w);
  }
}
