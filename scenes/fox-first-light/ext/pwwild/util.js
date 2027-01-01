export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smax = (a, b, k) => {
  const q = sat(0.5 + (0.5 * (a - b)) / k);
  return mix(b, a, q) + q * (1 - q) * k * 0.5;
};
export const smin = (a, b, k) => -smax(-a, -b, k);

export function rng(seed) {
  let a = (Math.imul(seed | 0, 2654435761) + 12345) >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (lo, hi) => lo + (hi - lo) * f();
  f.g = () => (f() + f() + f() + f() - 2) * 1.73;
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
  (vn(x, y, s) * 0.55 +
    vn(x * 1.9 - y * 0.9 + 5, y * 1.9 + x * 0.9, s + 1) * 0.3 +
    vn(x * 3.1 + y * 3.3, y * 3.1 - x * 3.3 + 9, s + 2) * 0.15 -
    0.5) *
  3;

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

export function poly(P) {
  const L = [0];
  for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const tot = L[L.length - 1] || 1,
    o = { d: 0, u: 0, k: 0, f: 0, side: 0 };
  o.at = (x, z) => {
    let best = 1e9;
    for (let i = 0; i < P.length - 1; i++) {
      const ax = P[i][0],
        az = P[i][1],
        bx = P[i + 1][0] - ax,
        bz = P[i + 1][1] - az,
        l2 = bx * bx + bz * bz || 1e-9;
      const f = sat(((x - ax) * bx + (z - az) * bz) / l2),
        dx = x - ax - bx * f,
        dz = z - az - bz * f,
        d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        o.k = i;
        o.f = f;
        o.side = bx * dz - bz * dx > 0 ? 1 : -1;
      }
    }
    o.d = Math.sqrt(best);
    o.u = (L[o.k] + (L[o.k + 1] - L[o.k]) * o.f) / tot;
    return o;
  };
  o.val = (c) => mix(P[o.k][c], P[o.k + 1][c], o.f);
  return o;
}

export function cells(x, y, s, o) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let d1 = 9,
    d2 = 9;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const ci = i + a,
        cj = j + b,
        ex = x - (ci + 0.1 + 0.8 * hash(ci, cj, s)),
        ey = y - (cj + 0.1 + 0.8 * hash(ci, cj, s + 1)),
        d = Math.sqrt(ex * ex + ey * ey);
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

export function noiseTile(seed, n = 256) {
  const R = rng(seed),
    out = new Float32Array(n * n),
    M = n - 1;
  for (const [p, a] of [
    [4, 0.55],
    [8, 0.3],
    [16, 0.15],
  ]) {
    const G = Float32Array.from({ length: p * p }, () => R());
    for (let j = 0; j < n; j++) {
      const fy = (j / n) * p,
        y = fy | 0;
      let v = fy - y;
      v = v * v * (3 - 2 * v);
      const y1 = (y + 1) % p;
      for (let i = 0; i < n; i++) {
        const fx = (i / n) * p,
          x = fx | 0;
        let u = fx - x;
        u = u * u * (3 - 2 * u);
        const x1 = (x + 1) % p;
        out[j * n + i] += a * mix(mix(G[y * p + x], G[y * p + x1], u), mix(G[y1 * p + x], G[y1 * p + x1], u), v);
      }
    }
  }
  let m = 0,
    s2 = 0;
  for (const v of out) m += v;
  m /= out.length;
  for (const v of out) s2 += (v - m) ** 2;
  const sd = Math.sqrt(s2 / out.length);
  for (let i = 0; i < out.length; i++) out[i] = clamp((out[i] - m) / (sd * 2.2), -1.3, 1.3);
  return (x, z, f) => {
    const s = (f * n) / 4,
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
    return (out[a + c] * (1 - u) + out[a + d] * u) * (1 - v) + (out[b + c] * (1 - u) + out[b + d] * u) * v;
  };
}
