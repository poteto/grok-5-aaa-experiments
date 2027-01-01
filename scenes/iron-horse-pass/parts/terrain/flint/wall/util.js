export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => -smin(-a, -b, k);
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 8; i++) f();
  f.r = (a, b) => a + (b - a) * f();
  f.g = () => (f() + f() + f() - 1.5) * 1.4;
  f.pick = (a) => a[Math.floor(f() * a.length)];
  return f;
}
export function hash(i, j = 0, k = 0) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const TN = 256,
  TAB = new Float32Array(TN * TN);
for (let i = 0; i < TAB.length; i++) TAB[i] = hash(i, 77, 3) * 2 - 1;
export function vnoise(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  let fx = x - xi,
    fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = xi & 255,
    b = (xi + 1) & 255,
    c = (yi & 255) << 8,
    d = ((yi + 1) & 255) << 8;
  const p = TAB[c + a] + (TAB[c + b] - TAB[c + a]) * fx,
    q = TAB[d + a] + (TAB[d + b] - TAB[d + a]) * fx;
  return p + (q - p) * fy;
}
export function fbm(x, y, o = 4) {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < o; i++) {
    s += a * vnoise(x, y);
    n += a;
    const t = x * 1.6 - y * 1.2 + 17.3;
    y = x * 1.2 + y * 1.6 + 9.1;
    x = t;
    a *= 0.5;
  }
  return s / n;
}
export function blur(src, w, h, r, it = 2) {
  r = Math.max(1, Math.round(r));
  let a = Float32Array.from(src),
    b = new Float32Array(w * h);
  const inv = 1 / (2 * r + 1),
    acc = new Float64Array(w);
  for (let n = 0; n < it; n++) {
    const w1 = w - 1,
      im = Math.min(w, r),
      ix = Math.max(im, w - r - 1);
    for (let j = 0; j < h; j++) {
      const o = j * w;
      let s = 0;
      for (let i = -r; i <= r; i++) s += a[o + (i < 0 ? 0 : i > w1 ? w1 : i)];
      for (let i = 0; i < im; i++) {
        b[o + i] = s * inv;
        s += a[o + (i + r + 1 > w1 ? w1 : i + r + 1)] - a[o];
      }
      for (let i = im; i < ix; i++) {
        b[o + i] = s * inv;
        s += a[o + i + r + 1] - a[o + i - r];
      }
      for (let i = ix; i < w; i++) {
        b[o + i] = s * inv;
        s += a[o + w1] - a[o + (i - r < 0 ? 0 : i - r)];
      }
    }
    acc.fill(0);
    for (let j = -r; j <= r; j++) {
      const o = clamp(j, 0, h - 1) * w;
      for (let i = 0; i < w; i++) acc[i] += b[o + i];
    }
    for (let j = 0; j < h; j++) {
      const o = j * w,
        p = Math.min(h - 1, j + r + 1) * w,
        m = Math.max(0, j - r) * w;
      for (let i = 0; i < w; i++) {
        a[o + i] = acc[i] * inv;
        acc[i] += b[p + i] - b[m + i];
      }
    }
  }
  return a;
}
export function pl(K, x) {
  if (x <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++)
    if (x <= K[i][0]) {
      const a = K[i - 1],
        b = K[i];
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
    }
  return K[K.length - 1][1];
}
