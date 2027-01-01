export const G = 9.81;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

//
export function resistance(h, d) {
  const r = Math.max(h, 0.01) / d;
  return (16.25 * r) / Math.sqrt(42.25 + 6.25 * Math.pow(r, 5 / 3));
}

export function hash2(i, j, s = 0) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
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
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 7;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

//
export function smooth1(a, r) {
  r = Math.max(0, Math.round(r));
  const n = a.length,
    o = new Float64Array(n);
  if (!r) {
    o.set(a);
    return o;
  }
  const P = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) P[i + 1] = P[i] + a[i];
  for (let i = 0; i < n; i++) {
    const l = Math.max(0, i - r),
      h = Math.min(n - 1, i + r);
    o[i] = (P[h + 1] - P[l]) / (h - l + 1);
  }
  return o;
}

//
export function blur(a, nx, nz, rx, rz = rx, w = null, passes = 1) {
  const t = new Float32Array(Math.max(nx, nz));
  const line = (o, st, n, r) => {
    if (r < 1) return;
    let s = 0,
      sw = 0;
    for (let i = 0; i <= Math.min(r, n - 1); i++) {
      const q = w ? w[o + i * st] : 1;
      s += a[o + i * st] * q;
      sw += q;
    }
    for (let i = 0; i < n; i++) {
      t[i] = sw > 1e-6 ? s / sw : a[o + i * st];
      const ia = i + r + 1,
        ir = i - r;
      if (ia < n) {
        const q = w ? w[o + ia * st] : 1;
        s += a[o + ia * st] * q;
        sw += q;
      }
      if (ir >= 0) {
        const q = w ? w[o + ir * st] : 1;
        s -= a[o + ir * st] * q;
        sw -= q;
      }
    }
    for (let i = 0; i < n; i++) a[o + i * st] = t[i];
  };
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < nz; j++) line(j * nx, 1, nx, rx);
    for (let i = 0; i < nx; i++) line(i, nx, nz, rz);
  }
  return a;
}

const _f = new Float32Array(1),
  _u = new Uint32Array(_f.buffer);
export function toHalf(src) {
  if (typeof Float16Array !== 'undefined') return new Uint16Array(new Float16Array(src).buffer);
  const o = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    _f[0] = src[i];
    const x = _u[0],
      sg = (x >>> 16) & 0x8000,
      e = ((x >>> 23) & 255) - 112,
      m = x & 0x7fffff;
    if (e >= 31) o[i] = sg | 0x7bff;
    else if (e > 0) o[i] = sg | ((e << 10) + ((m + 0x1000) >> 13));
    else if (e > -10) o[i] = sg | ((((m | 0x800000) >> (1 - e)) + 0x1000) >> 13);
  }
  return o;
}
