export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, v) => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function hash(a, b = 0, c = 0) {
  let h =
    Math.imul(a | 0, 0x27d4eb2d) ^
    Math.imul((b | 0) + 0x165667b1, 0x9e3779b1) ^
    Math.imul((c | 0) + 0x85ebca6b, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}

export class Rng {
  constructor(seed) {
    this.s = hash(seed, 17, 91) || 1;
    this.next();
    this.next();
  }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) {
    return a + (b - a) * this.next();
  }
  int(a, b) {
    return a + Math.floor(this.next() * (b - a + 1));
  }
  pick(a) {
    return a[Math.floor(this.next() * a.length)];
  }
  sym(a = 1) {
    return (this.next() * 2 - 1) * a;
  }
  gauss() {
    return (this.next() + this.next() + this.next() + this.next() - 2) * 1.732;
  }
  chance(p) {
    return this.next() < p;
  }
}

const NT = new Float32Array(4096);
{
  const r = new Rng(4242);
  for (let i = 0; i < 4096; i++) NT[i] = r.next() * 2 - 1;
}
const at = (i, j, k) => NT[(Math.imul(i, 0x1f1f1f1f) ^ Math.imul(j, 0x5bd1e995) ^ Math.imul(k, 0x27d4eb2f)) >>> 20];

export function noise(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = at(i, j, k),
    b = at(i + 1, j, k),
    c = at(i, j + 1, k),
    d = at(i + 1, j + 1, k);
  const e = at(i, j, k + 1),
    f = at(i + 1, j, k + 1),
    g = at(i, j + 1, k + 1),
    h = at(i + 1, j + 1, k + 1);
  const p = a + (b - a) * u,
    q = c + (d - c) * u,
    r = e + (f - e) * u,
    s = g + (h - g) * u;
  const m = p + (q - p) * v,
    n = r + (s - r) * v;
  return m + (n - m) * w;
}
export function fbm(x, y, z, o = 3) {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < o; i++) {
    s += a * noise(x, y, z);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 11.3;
    y = y * 2.03 + 5.1;
    z = z * 2.03 + 7.7;
  }
  return s / n;
}

export function frameOf(ax, ay, az, out = new Float64Array(6)) {
  let rx = 1,
    ry = 0,
    rz = 0;
  if (Math.abs(ax) > 0.9) {
    rx = 0;
    rz = 1;
  }
  const d = rx * ax + ry * ay + rz * az;
  let ux = rx - ax * d,
    uy = ry - ay * d,
    uz = rz - az * d;
  const l = Math.hypot(ux, uy, uz);
  ux /= l;
  uy /= l;
  uz /= l;
  out[0] = ux;
  out[1] = uy;
  out[2] = uz;
  out[3] = uy * az - uz * ay;
  out[4] = uz * ax - ux * az;
  out[5] = ux * ay - uy * ax;
  return out;
}
