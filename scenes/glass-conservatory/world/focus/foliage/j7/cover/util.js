export const TAU = Math.PI * 2,
  GOLD = 2.39996323;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function rng(seed) {
  let s = seed >>> 0 || 0x9e3779b9;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.u = (a, b) => a + (b - a) * r();
  r.j = (k = 1) => (r() - 0.5) * 2 * k;
  r.g = (k = 1) => (r() + r() + r() - 1.5) * 2 * k;
  r.s = () => (r() < 0.5 ? -1 : 1);
  return r;
}
export function hash(x, y, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, y, s = 0) {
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
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y, s = 0) =>
  clamp(
    (noise(x, y, s) * 0.6 +
      noise(x * 2.1 + 5.3, y * 2.1 + 1.7, s + 1) * 0.28 +
      noise(x * 4.3 + 9.1, y * 4.3, s + 2) * 0.12 -
      0.5) *
      1.8 +
      0.5,
  );

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const nrm = (a) => {
  const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dir = (az, el) => {
  const c = Math.cos(el);
  return [Math.cos(az) * c, Math.sin(el), Math.sin(az) * c];
};
export const UP = [0, 1, 0];

export function frame(T, up) {
  let S = cross(T, up),
    l = len(S);
  if (l < 1e-3) {
    S = Math.abs(T[0]) < 0.9 ? cross(T, [1, 0, 0]) : cross(T, [0, 0, 1]);
    l = len(S);
  }
  S = mul(S, 1 / l);
  return [S, cross(S, T)];
}

const RODS = new Map(),
  RN = 8;
function solveRod(el0, G) {
  const th = new Float64Array(RN).fill(el0),
    ds = 1 / RN;
  for (let it = 0; it < 24; it++) {
    const xs = new Float64Array(RN + 1);
    for (let i = 0; i < RN; i++) xs[i + 1] = xs[i] + Math.cos(th[i]) * ds;
    let prev = el0;
    for (let i = 0; i < RN; i++) {
      let m = 0;
      for (let j = i; j < RN; j++) m += ((xs[j] + xs[j + 1]) * 0.5 - xs[i]) * ds;
      const k = 1 - (0.6 * i) / RN;
      const want = prev - (G * m * ds) / k;
      th[i] += (want - th[i]) * 0.5;
      prev = th[i];
    }
  }
  return th;
}
export function rodAngles(el0, G) {
  const a = clamp(Math.round(((el0 + 0.4) / 1.9) * 15), 0, 15),
    b = clamp(Math.round((Math.log2(1 + G) / 5) * 15), 0, 15),
    key = a * 16 + b;
  let t = RODS.get(key);
  if (!t) RODS.set(key, (t = solveRod((a / 15) * 1.9 - 0.4, 2 ** ((b / 15) * 5) - 1)));
  return t;
}

export function spine(p, az, L, el0, G, n, turn = 0, extra = 0) {
  const th = rodAngles(el0, G),
    out = [p];
  let q = p;
  const off = el0 - ((clamp(Math.round(((el0 + 0.4) / 1.9) * 15), 0, 15) / 15) * 1.9 - 0.4);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n,
      f = t * RN - 0.5,
      k = clamp(Math.floor(f), 0, RN - 2),
      e = mix(th[k], th[k + 1], clamp(f - k)) + off + extra * t;
    q = mad(q, dir(az + turn * t, e), L / n);
    out.push(q);
  }
  return out;
}
export function along(P, t) {
  const n = P.length - 1,
    f = clamp(t) * n,
    i = Math.min(n - 1, f | 0);
  return lerp3(P[i], P[i + 1], f - i);
}
export function tang(P, t) {
  const n = P.length - 1,
    i = Math.min(n - 1, (clamp(t) * n) | 0);
  return nrm(sub(P[i + 1], P[i]));
}
