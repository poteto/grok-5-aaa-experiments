export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => mul(a, 1 / (len(a) || 1));
export const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

const perm = new Uint8Array(512),
  G = [];
{
  const r = rng(7);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  for (let i = 0; i < 16; i++) G.push(Math.cos(i * 0.3927 + 0.1), Math.sin(i * 0.3927 + 0.1));
}
export function noise(x, y) {
  const fx = Math.floor(x),
    fy = Math.floor(y),
    X = fx & 255,
    Y = fy & 255;
  x -= fx;
  y -= fy;
  const u = x * x * x * (x * (x * 6 - 15) + 10),
    v = y * y * y * (y * (y * 6 - 15) + 10);
  const a = (perm[perm[X] + Y] & 15) * 2,
    b = (perm[perm[X + 1] + Y] & 15) * 2,
    c = (perm[perm[X] + Y + 1] & 15) * 2,
    d = (perm[perm[X + 1] + Y + 1] & 15) * 2;
  const va = G[a] * x + G[a + 1] * y,
    vb = G[b] * (x - 1) + G[b + 1] * y,
    vc = G[c] * x + G[c + 1] * (y - 1),
    vd = G[d] * (x - 1) + G[d + 1] * (y - 1);
  return va + (vb - va) * u + (vc + (vd - vc) * u - (va + (vb - va) * u)) * v;
}
export function fbm(x, y, o = 5) {
  let s = 0,
    a = 0.5;
  for (let i = 0; i < o; i++) {
    s += a * noise(x, y);
    const t = 1.6 * x - 1.2 * y + 17.1;
    y = 1.2 * x + 1.6 * y + 3.7;
    x = t;
    a *= 0.5;
  }
  return s;
}
export function ridged(x, y, o = 5) {
  let s = 0,
    a = 0.5,
    w = 1;
  for (let i = 0; i < o; i++) {
    let n = 1 - Math.min(1, Math.abs(noise(x, y)) * 1.8);
    n *= n;
    s += a * n * w;
    w = clamp(n * 1.5);
    const t = 1.6 * x - 1.2 * y + 5.1;
    y = 1.2 * x + 1.6 * y + 9.7;
    x = t;
    a *= 0.5;
  }
  return s;
}
export const smax = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (a - b)) / k);
  return mix(b, a, h) + k * h * (1 - h);
};
