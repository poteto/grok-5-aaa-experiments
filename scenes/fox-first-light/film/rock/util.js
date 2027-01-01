export function rng(seed) {
  let s = (hashU(seed * 2654435761 + 0x9e3779b9) || 1) >>> 0;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => a + Math.floor(f() * (b - a + 1));
  f.gauss = () => {
    const u = Math.max(f(), 1e-9),
      v = f();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307 * v);
  };
  f.pick = (a) => a[Math.floor(f() * a.length) % a.length];
  f.dir = () => {
    const z = f() * 2 - 1,
      a = f() * 6.283185307,
      r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), z, r * Math.sin(a)];
  };
  return f;
}
export function hashU(x) {
  x = x >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}
export const hash3 = (x, y, z, s = 0) =>
  hashU(
    Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791) ^ Math.imul(s | 0, 2654435761),
  );
export const hf = (h) => (h & 0xffffff) / 16777216;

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
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const jitter = (n, r, amt) => norm([n[0] + r.gauss() * amt, n[1] + r.gauss() * amt, n[2] + r.gauss() * amt]);
export function basis(n) {
  const a = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const t = norm(cross(a, n));
  return [t, cross(n, t)];
}

export function rotAxis(ax, ang) {
  const [x, y, z] = norm(ax),
    c = Math.cos(ang),
    s = Math.sin(ang),
    t = 1 - c;
  return [
    t * x * x + c,
    t * x * y - s * z,
    t * x * z + s * y,
    t * x * y + s * z,
    t * y * y + c,
    t * y * z - s * x,
    t * x * z - s * y,
    t * y * z + s * x,
    t * z * z + c,
  ];
}
export const rotV = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
export function rotMul(a, b) {
  const o = new Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return o;
}
export const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const PERM = new Uint8Array(512);
{
  const r = rng(9173);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
const G = new Float32Array([
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1,
  -1, 1, 1, 0, -1, 1, 0, 0, -1, 1, 0, -1, -1,
]);
function gd(h, x, y, z) {
  const i = (h & 15) * 3;
  return G[i] * x + G[i + 1] * y + G[i + 2] * z;
}
export function noise3(x, y, z) {
  const fx = Math.floor(x),
    fy = Math.floor(y),
    fz = Math.floor(z);
  const X = fx & 255,
    Y = fy & 255,
    Z = fz & 255;
  x -= fx;
  y -= fy;
  z -= fz;
  const u = x * x * x * (x * (x * 6 - 15) + 10),
    v = y * y * y * (y * (y * 6 - 15) + 10),
    w = z * z * z * (z * (z * 6 - 15) + 10);
  const A = PERM[X] + Y,
    AA = PERM[A] + Z,
    AB = PERM[A + 1] + Z,
    B = PERM[X + 1] + Y,
    BA = PERM[B] + Z,
    BB = PERM[B + 1] + Z;
  const a = gd(PERM[AA], x, y, z),
    b = gd(PERM[BA], x - 1, y, z),
    c = gd(PERM[AB], x, y - 1, z),
    d = gd(PERM[BB], x - 1, y - 1, z);
  const e = gd(PERM[AA + 1], x, y, z - 1),
    f = gd(PERM[BA + 1], x - 1, y, z - 1),
    g = gd(PERM[AB + 1], x, y - 1, z - 1),
    h = gd(PERM[BB + 1], x - 1, y - 1, z - 1);
  const l0 = a + (b - a) * u,
    l1 = c + (d - c) * u,
    l2 = e + (f - e) * u,
    l3 = g + (h - g) * u;
  const m0 = l0 + (l1 - l0) * v,
    m1 = l2 + (l3 - l2) * v;
  return m0 + (m1 - m0) * w;
}
export const noise2 = (x, y, s = 0) => noise3(x, y, s * 7.31 + 0.37);

export function fbm3(x, y, z, oct = 4, gain = 0.57) {
  let s = 0,
    a = 1,
    n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise3(x, y, z);
    n += a;
    a *= gain;
    const nx = (0.8 * x - 0.6 * z) * 2.03 + 17.1,
      ny = y * 2.03 + 3.7,
      nz = (0.6 * x + 0.8 * z) * 2.03 - 9.2;
    x = nx;
    y = ny;
    z = nz;
  }
  return (s / n) * 1.6;
}
export const fbm2 = (x, y, oct = 4, s = 0) => fbm3(x, y, s * 5.17 + 0.5, oct);

export class Buf {
  constructor(T = Float32Array, n = 4096) {
    this.T = T;
    this.a = new T(n);
    this.n = 0;
  }
  need(k) {
    if (this.n + k > this.a.length) {
      const b = new this.T(Math.max(this.a.length * 2, this.n + k));
      b.set(this.a);
      this.a = b;
    }
  }
  push3(x, y, z) {
    this.need(3);
    const a = this.a,
      i = this.n;
    a[i] = x;
    a[i + 1] = y;
    a[i + 2] = z;
    this.n += 3;
  }
  push(x) {
    this.need(1);
    this.a[this.n++] = x;
  }
  out() {
    return this.a.slice(0, this.n);
  }
}
