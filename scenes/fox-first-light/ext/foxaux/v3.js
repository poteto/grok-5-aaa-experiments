export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mir = (a, s = -1) => [a[0], a[1], a[2] * s];
export const perp = (a, n) => norm(mad(a, n, -dot(a, n)));
export function rot(v, ax, ang) {
  const c = Math.cos(ang),
    s = Math.sin(ang),
    d = dot(ax, v) * (1 - c),
    x = cross(ax, v);
  return [v[0] * c + x[0] * s + ax[0] * d, v[1] * c + x[1] * s + ax[1] * d, v[2] * c + x[2] * s + ax[2] * d];
}
export function rng(seed) {
  let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ih(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
const G = new Float32Array(48 * 1);
{
  const g = [
    [1, 1, 0],
    [-1, 1, 0],
    [1, -1, 0],
    [-1, -1, 0],
    [1, 0, 1],
    [-1, 0, 1],
    [1, 0, -1],
    [-1, 0, -1],
    [0, 1, 1],
    [0, -1, 1],
    [0, 1, -1],
    [0, -1, -1],
    [1, 1, 0],
    [-1, 1, 0],
    [0, -1, 1],
    [0, -1, -1],
  ].flat();
  G.set(g);
}
const gd = (x, y, z, a, b, c) => {
  const i = (ih(x, y, z) & 15) * 3;
  return G[i] * a + G[i + 1] * b + G[i + 2] * c;
};
export function noise(x, y, z) {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z);
  x -= X;
  y -= Y;
  z -= Z;
  const u = x * x * (3 - 2 * x),
    v = y * y * (3 - 2 * y),
    w = z * z * (3 - 2 * z);
  const a = mix(gd(X, Y, Z, x, y, z), gd(X + 1, Y, Z, x - 1, y, z), u),
    b = mix(gd(X, Y + 1, Z, x, y - 1, z), gd(X + 1, Y + 1, Z, x - 1, y - 1, z), u);
  const c = mix(gd(X, Y, Z + 1, x, y, z - 1), gd(X + 1, Y, Z + 1, x - 1, y, z - 1), u),
    d = mix(gd(X, Y + 1, Z + 1, x, y - 1, z - 1), gd(X + 1, Y + 1, Z + 1, x - 1, y - 1, z - 1), u);
  return mix(mix(a, b, v), mix(c, d, v), w);
}
export const fbm = (x, y, z) =>
  noise(x, y, z) +
  0.5 * noise(x * 2.1 + 7.3, y * 2.1 + 1.7, z * 2.1) +
  0.25 * noise(x * 4.3, y * 4.3 + 5.1, z * 4.3 + 3.3);
export { ih as ihash };
export const ss = sstep,
  cl = clamp;
export const gs = (x, c, w) => {
  const d = (x - c) / w;
  return Math.exp(-d * d);
};
export const g3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]];
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function curve(K) {
  const n = K.length,
    X = K.map((k) => k[0]),
    Y = K.map((k) => k[1]),
    D = [],
    M = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) D.push((Y[i + 1] - Y[i]) / (X[i + 1] - X[i]));
  for (let i = 1; i < n - 1; i++) M[i] = D[i - 1] * D[i] <= 0 ? 0 : (D[i - 1] + D[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (D[i] === 0) {
      M[i] = M[i + 1] = 0;
      continue;
    }
    const a = M[i] / D[i],
      b = M[i + 1] / D[i],
      h = Math.hypot(a, b);
    if (h > 3) {
      M[i] = ((3 * a) / h) * D[i];
      M[i + 1] = ((3 * b) / h) * D[i];
    }
  }
  return (x) => {
    if (x <= X[0]) return Y[0];
    if (x >= X[n - 1]) return Y[n - 1];
    let i = 0;
    while (x > X[i + 1]) i++;
    const h = X[i + 1] - X[i],
      t = (x - X[i]) / h,
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * Y[i] +
      (t3 - 2 * t2 + t) * h * M[i] +
      (-2 * t3 + 3 * t2) * Y[i + 1] +
      (t3 - t2) * h * M[i + 1]
    );
  };
}
