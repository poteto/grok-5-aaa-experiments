export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export function rng(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.g = () => (f() + f() + f() + f() - 2) * 1.73;
  f.r = (a0, b0) => a0 + (b0 - a0) * f();
  return f;
}
export function hash(x, y, s = 0) {
  let h = Math.imul(x | 0, 0x8da6b343) ^ Math.imul(y | 0, 0xd8163841) ^ Math.imul(s | 0, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 8) / 16777216;
}
export function vn(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(i, j, s),
    b = hash(i + 1, j, s),
    c = hash(i, j + 1, s),
    d = hash(i + 1, j + 1, s);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
export const fbm = (x, y, s = 0) =>
  vn(x, y, s) * 0.55 +
  vn(x * 1.9 - y * 0.9 + 5, y * 1.9 + x * 0.9, s + 1) * 0.3 +
  vn(x * 3.1 + y * 3.3, y * 3.1 - x * 3.3 + 9, s + 2) * 0.15;
export const vn3 = (x, y, z, s = 0) => {
  const k = Math.floor(z);
  let w = z - k;
  w = w * w * (3 - 2 * w);
  return mix(vn(x, y, s + k * 131), vn(x, y, s + (k + 1) * 131), w);
};

export function xp(M, b, x, y, z, o = [0, 0, 0]) {
  const i = b * 16;
  o[0] = M[i] * x + M[i + 4] * y + M[i + 8] * z + M[i + 12];
  o[1] = M[i + 1] * x + M[i + 5] * y + M[i + 9] * z + M[i + 13];
  o[2] = M[i + 2] * x + M[i + 6] * y + M[i + 10] * z + M[i + 14];
  return o;
}
export function xd(M, b, x, y, z, o = [0, 0, 0]) {
  const i = b * 16;
  o[0] = M[i] * x + M[i + 4] * y + M[i + 8] * z;
  o[1] = M[i + 1] * x + M[i + 5] * y + M[i + 9] * z;
  o[2] = M[i + 2] * x + M[i + 6] * y + M[i + 10] * z;
  return o;
}
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const dir2 = (x, z) => {
  const l = Math.hypot(x, z);
  return l > 1e-6 ? [x / l, z / l] : [1, 0];
};

export function cells(x, y, s, o) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let d1 = 9,
    d2 = 9;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const ci = i + a,
        cj = j + b,
        ex = x - (ci + 0.15 + 0.7 * hash(ci, cj, s)),
        ey = y - (cj + 0.15 + 0.7 * hash(ci, cj, s + 1)),
        d = Math.hypot(ex, ey);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        o[2] = hash(ci, cj, s + 2);
        o[3] = ex;
        o[4] = ey;
      } else if (d < d2) d2 = d;
    }
  o[0] = d1;
  o[1] = d2 - d1;
  return o;
}

const tiles = new Map();
export function noiseTile(seed, n = 256) {
  const id = seed + ':' + n;
  let f = tiles.get(id);
  if (!f) {
    if (tiles.size > 16) tiles.clear();
    tiles.set(id, (f = makeTile(seed, n)));
  }
  return f;
}
function makeTile(seed, n) {
  const R = rng(seed),
    out = new Float32Array(n * n),
    M = n - 1;
  for (const [p, a] of [
    [4, 0.5],
    [8, 0.28],
    [16, 0.15],
    [32, 0.07],
  ]) {
    const G = new Float32Array(p * p);
    for (let i = 0; i < p * p; i++) G[i] = R();
    octave(out, G, n, p, a);
  }
  let lo = 9,
    hi = -9;
  for (const v of out) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  return (x, z, f) => {
    const s = f * n * 0.25,
      fx = x * s,
      fz = z * s,
      i = Math.floor(fx),
      j = Math.floor(fz),
      u = fx - i,
      v = fz - j;
    const a = (j & M) * n,
      b = ((j + 1) & M) * n,
      c = i & M,
      d = (i + 1) & M;
    const p = out[a + c] + (out[a + d] - out[a + c]) * u,
      q = out[b + c] + (out[b + d] - out[b + c]) * u;
    return p + (q - p) * v;
  };
}
function octave(out, G, n, p, a) {
  const row = new Float64Array(p + 1);
  for (let j = 0; j < n; j++) {
    const fy = (j / n) * p,
      y = fy | 0;
    let v = fy - y;
    v = v * v * (3 - 2 * v);
    const y1 = (y + 1) % p;
    for (let x = 0; x <= p; x++) {
      const c = x % p;
      row[x] = (G[y * p + c] * (1 - v) + G[y1 * p + c] * v) * a;
    }
    for (let i = 0; i < n; i++) {
      const fx = (i / n) * p,
        x = fx | 0;
      let u = fx - x;
      u = u * u * (3 - 2 * u);
      out[j * n + i] += row[x] + (row[x + 1] - row[x]) * u;
    }
  }
}

export function blur(F, w, h, r) {
  if (r < 1) return F;
  const T = new Float32Array(w * h),
    inv = 1 / (2 * r + 1);
  for (let j = 0; j < h; j++) {
    const o = j * w;
    let s = 0;
    for (let a = -r; a <= r; a++) s += F[o + clamp(a, 0, w - 1)];
    for (let i = 0; i < w; i++) {
      T[o + i] = s * inv;
      s += F[o + Math.min(w - 1, i + r + 1)] - F[o + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < w; i++) {
    let s = 0;
    for (let a = -r; a <= r; a++) s += T[clamp(a, 0, h - 1) * w + i];
    for (let j = 0; j < h; j++) {
      F[j * w + i] = s * inv;
      s += T[Math.min(h - 1, j + r + 1) * w + i] - T[Math.max(0, j - r) * w + i];
    }
  }
  return F;
}
