export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function rng(seed) {
  let s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 12; i++) f();
  f.r = (a, b) => a + (b - a) * f();
  f.g = () => (f() + f() + f() + f() - 2) * 1.7;
  return f;
}

const P = new Uint8Array(512),
  T = new Float32Array(256);
{
  const R = rng(977);
  for (let i = 0; i < 256; i++) {
    P[i] = i;
    T[i] = R() * 2 - 1;
  }
  for (let i = 255; i > 0; i--) {
    const j = (R() * (i + 1)) | 0,
      t = P[i];
    P[i] = P[j];
    P[j] = t;
  }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
}

export function n2(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = P[i & 255] + (j & 255),
    b = P[(i + 1) & 255] + (j & 255);
  const p = T[P[a]],
    q = T[P[b]],
    r = T[P[a + 1]],
    s = T[P[b + 1]];
  return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v;
}

export function l2(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j;
  const a = P[i & 255] + (j & 255),
    b = P[(i + 1) & 255] + (j & 255);
  const p = T[P[a]],
    q = T[P[b]],
    r = T[P[a + 1]],
    s = T[P[b + 1]];
  return u + v < 1 ? p + (q - p) * u + (r - p) * v : s + (r - s) * (1 - u) + (q - s) * (1 - v);
}
export function f2(x, y, o = 3, g = 0.5) {
  let t = 0,
    a = 1;
  for (let i = 0; i < o; i++) {
    t += a * n2(x, y);
    a *= g;
    const X = x * 1.6 - y * 1.2 + 3.1;
    y = x * 1.2 + y * 1.6 + 1.7;
    x = X;
  }
  return t;
}
export function c2(x, y, o = 3, g = 0.55) {
  let t = 0,
    a = 1;
  for (let i = 0; i < o; i++) {
    t += a * l2(x, y);
    a *= g;
    const X = x * 1.6 - y * 1.2 + 3.1;
    y = x * 1.2 + y * 1.6 + 1.7;
    x = X;
  }
  return t;
}
