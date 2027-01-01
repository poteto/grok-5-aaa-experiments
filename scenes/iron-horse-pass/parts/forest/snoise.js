//
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export function ih(x, y, s = 0) {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
//
export function vn(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = ih(i, j, s),
    b = ih(i + 1, j, s),
    c = ih(i, j + 1, s),
    d = ih(i + 1, j + 1, s);
  return (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v) * 2 - 1;
}
export function fbm(x, y, o = 4, s = 0) {
  let t = 0,
    a = 0.5,
    n = 0;
  for (let k = 0; k < o; k++) {
    t += a * vn(x, y, s + k * 31);
    n += a;
    const q = x * 1.62 - y * 1.21;
    y = x * 1.21 + y * 1.62 + 7.3;
    x = q + 1.9;
    a *= 0.5;
  }
  return (t / n) * 1.7;
}
export function rng(seed) {
  let s = (Math.imul(seed | 0, 747796405) + 2891336453) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const gauss = (r) => (r() + r() + r() + r() - 2) * 1.73;

//
export class Field {
  constructor(n, half, fill = 0, cx = 0, cz = 0) {
    this.n = n;
    this.half = half;
    this.c = (2 * half) / n;
    this.inv = 1 / this.c;
    this.x0 = cx - half;
    this.z0 = cz - half;
    this.d = new Float32Array(n * n);
    if (fill) this.d.fill(fill);
  }
  idx(x, z) {
    let i = ((x - this.x0) * this.inv) | 0,
      j = ((z - this.z0) * this.inv) | 0;
    i = i < 0 ? 0 : i >= this.n ? this.n - 1 : i;
    j = j < 0 ? 0 : j >= this.n ? this.n - 1 : j;
    return j * this.n + i;
  }
  inside(x, z) {
    const u = x - this.x0,
      v = z - this.z0,
      w = 2 * this.half;
    return u >= 0 && v >= 0 && u < w && v < w;
  }
  cx(k) {
    return this.x0 + ((k % this.n) + 0.5) * this.c;
  }
  cz(k) {
    return this.z0 + (((k / this.n) | 0) + 0.5) * this.c;
  }
  at(x, z) {
    const n = this.n,
      d = this.d;
    let fx = (x - this.x0) * this.inv - 0.5,
      fz = (z - this.z0) * this.inv - 0.5;
    fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * n + i;
    return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + n] * (1 - u) + d[k + n + 1] * u) * v;
  }
}
export function blur(src, n, r) {
  let a = Float32Array.from(src);
  const b = new Float32Array(n * n),
    w = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < n; j++) {
      let s = 0;
      const o = j * n;
      for (let i = -r; i <= r; i++) s += a[o + clamp(i, 0, n - 1)];
      for (let i = 0; i < n; i++) {
        b[o + i] = s * w;
        s += a[o + Math.min(n - 1, i + r + 1)] - a[o + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += b[clamp(j, 0, n - 1) * n + i];
      for (let j = 0; j < n; j++) {
        a[j * n + i] = s * w;
        s += b[Math.min(n - 1, j + r + 1) * n + i] - b[Math.max(0, j - r) * n + i];
      }
    }
  }
  return a;
}
//
export function skirt(F, rise) {
  const n = F.n,
    d = F.d,
    r1 = rise * F.c,
    r2 = r1 * 1.414;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let v = d[k];
      if (i > 0 && d[k - 1] + r1 < v) v = d[k - 1] + r1;
      if (j > 0) {
        if (d[k - n] + r1 < v) v = d[k - n] + r1;
        if (i > 0 && d[k - n - 1] + r2 < v) v = d[k - n - 1] + r2;
        if (i < n - 1 && d[k - n + 1] + r2 < v) v = d[k - n + 1] + r2;
      }
      d[k] = v;
    }
  for (let j = n - 1; j >= 0; j--)
    for (let i = n - 1; i >= 0; i--) {
      const k = j * n + i;
      let v = d[k];
      if (i < n - 1 && d[k + 1] + r1 < v) v = d[k + 1] + r1;
      if (j < n - 1) {
        if (d[k + n] + r1 < v) v = d[k + n] + r1;
        if (i < n - 1 && d[k + n + 1] + r2 < v) v = d[k + n + 1] + r2;
        if (i > 0 && d[k + n - 1] + r2 < v) v = d[k + n - 1] + r2;
      }
      d[k] = v;
    }
}
