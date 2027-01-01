export const ATLAS = 2048;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function rng(seed) {
  let s = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(((seed * 7919) | 0) + 17, 0xc2b2ae35)) >>> 0 || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f();
  f();
  f.r = (a, b) => a + (b - a) * f();
  f.s = (a = 1) => (f() * 2 - 1) * a;
  f.pick = (arr) => arr[Math.floor(f() * arr.length) % arr.length];
  return f;
}

export const PAD = 12;
const rect = (x, y, w, h) => ({
  x,
  y,
  w,
  h,
  u0: (x + PAD) / ATLAS,
  v0: (y + PAD) / ATLAS,
  du: (w - 2 * PAD) / ATLAS,
  dv: (h - 2 * PAD) / ATLAS,
});

export const LEAF_RECTS = [0, 1, 2, 3, 4, 5].map((i) => rect(i * 341, 0, 341, 960));

export const LOBE_RECTS = Array.from({ length: 10 }, (_, i) => rect(i * 204, 960, 204, 448));
export const LOBE_FADING = 8,
  LOBE_SPENT = 9;

const strip = (i, w = 192) => rect(i * 192, 1408, w, 640);
export const STRIPS = {
  tube: strip(0),
  tube2: strip(1),
  bud: strip(2),
  bud2: strip(3),
  spent: strip(4),
  calyx: strip(5),
  stem: strip(6),
  wood: strip(7),
  bract: strip(8),
  anther: rect(1728, 1408, 160, 320),
  throat: rect(1888, 1408, 160, 320),
  capsule: rect(1728, 1728, 160, 320),
  hair: rect(1888, 1728, 160, 320),
};

export const LEAVES = [
  { aspect: 0.37, peak: 0.4, tip: 1.0, n: 8, rise: 0.32, depth: 1.0, age: 0.45, seed: 11 },
  { aspect: 0.29, peak: 0.34, tip: 1.4, n: 9, rise: 0.36, depth: 0.7, age: 0.6, seed: 23 },
  { aspect: 0.41, peak: 0.45, tip: 0.7, n: 6, rise: 0.28, depth: 0.8, age: 0.15, seed: 37 },
  { aspect: 0.35, peak: 0.37, tip: 1.2, n: 8, rise: 0.3, depth: 1.1, age: 0.9, seed: 51 },
  { aspect: 0.33, peak: 0.43, tip: 1.1, n: 7, rise: 0.38, depth: 0.6, age: 0.35, seed: 67 },
  { aspect: 0.4, peak: 0.36, tip: 1.3, n: 9, rise: 0.3, depth: 0.9, age: 0.7, seed: 83 },
].map((L) => {
  const R = rng(L.seed * 101);
  L.veins = [-1, 1].map((side) => {
    const v = [];
    let t = R.r(0.06, 0.12) + (side > 0 ? 0.035 : 0);
    const gaps = Array.from({ length: L.n }, (_, k) => (1 - (0.4 * k) / L.n) * R.r(0.65, 1.45)),
      sum = gaps.reduce((x, y) => x + y);
    for (let k = 0; k < L.n; k++) {
      v.push(t);
      t += (gaps[k] / sum) * 0.72;
    }
    return v;
  });
  L.gain = L.veins.map((v) => Array.from({ length: v.length + 2 }, () => R.r(0.25, 1.4)));
  L.wob = [R.r(0, 6.28), R.r(0, 6.28), R.r(5, 9)];
  let mx = 0;
  const ex = Math.log(0.5) / Math.log(L.peak);
  const raw = (t) => {
    const g = Math.pow(t, ex),
      b = Math.pow(Math.sin(Math.PI * g), 0.95);
    return b * (0.55 + 0.45 * smooth(0, 0.22, t)) * (1 - 0.45 * L.tip * smooth(0.62, 1, t));
  };
  for (let i = 1; i < 200; i++) mx = Math.max(mx, raw(i / 200));
  const tab = new Float32Array(257);
  for (let i = 0; i <= 256; i++) {
    const t = i / 256;
    tab[i] = Math.max(0.007 * (1 - smooth(0, 0.3, t)) + 0.0015 * (1 - t), (raw(t) / mx) * L.aspect * 0.5);
  }
  tab[256] = 0;
  L.tab = tab;
  return L;
});
export function leafHalf(L, t) {
  const x = clamp(t) * 256,
    i = Math.min(255, x | 0);
  return L.tab[i] + (L.tab[i + 1] - L.tab[i]) * (x - i);
}

export function veinRise(L, t0, a) {
  const sc = (1 - 0.6 * smooth(0.25, 0.85, t0)) * (1 + 0.08 * Math.sin(t0 * 17 + L.wob[0]));
  const bend = 0.5 + 0.12 * Math.sin(t0 * 11 + L.wob[1]);
  return L.rise * sc * ((1 - bend) * a + bend * a * a * (0.4 + 0.6 * a)) + 0.004 * a * Math.sin(a * L.wob[2] + t0 * 23);
}

export function veinPhase(L, side, t, a) {
  const v = L.veins[side > 0 ? 1 : 0],
    n = v.length;
  let prev = -0.12 + veinRise(L, 0, a);
  for (let k = 0; k <= n; k++) {
    const cur = k < n ? v[k] + veinRise(L, v[k], a) : 0.98 + veinRise(L, 0.98, a);
    if (t < cur || k === n) return [k - 1, (t - prev) / (cur - prev), cur - prev];
    prev = cur;
  }
}

export function leafRelief(L, s, t, f, k = 0) {
  const a = Math.abs(s);
  const env =
    smooth(0.02, 0.22, a) * (1 - 0.85 * smooth(0.5, 0.95, a)) * smooth(0.06, 0.22, t) * (1 - smooth(0.68, 0.92, t));
  const g = L.gain[s > 0 ? 1 : 0][clamp(k + 1, 0, L.n + 1)];
  return (leafQuilt(L, s, f, k) - 0.5) * g * 0.0055 * L.depth * env;
}

export function leafQuilt(L, s, f, k = 0) {
  const a = Math.abs(s),
    q = clamp(f),
    ph = k * 2.4 + (s > 0 ? 1.3 : 0) + L.wob[0];
  const pillow = 0.5 - 0.5 * Math.cos(2 * Math.PI * q);
  const c = a * (2.2 + 0.8 * Math.sin(ph)) + ph + 0.25 * (q - 0.5) + 0.25 * Math.sin(a * 5 + ph * 1.7);
  const cellw = Math.sin(Math.PI * (c - Math.floor(c)));
  return pillow * (0.72 + 0.28 * cellw * cellw * (0.6 + 0.4 * Math.sin(c * 1.7 + ph)));
}

export const LOBES = [
  { w: 0.294, peak: 0.44, blush: 0.1, seed: 3 },
  { w: 0.314, peak: 0.42, blush: 0.0, seed: 5 },
  { w: 0.275, peak: 0.46, blush: 0.35, seed: 7 },
  { w: 0.304, peak: 0.41, blush: 0.6, seed: 9 },
  { w: 0.285, peak: 0.45, blush: 0.2, seed: 13 },
  { w: 0.318, peak: 0.43, blush: 0.9, seed: 17 },
  { w: 0.299, peak: 0.47, blush: 0.05, seed: 31 },
  { w: 0.28, peak: 0.4, blush: 0.45, seed: 41 },
  { w: 0.285, peak: 0.44, blush: 0.3, fade: 0.45, seed: 19 },
  { w: 0.257, peak: 0.44, blush: 0.2, fade: 1, seed: 29 },
];

export function lobeHalf(B, t) {
  t = clamp(t);
  if (t < B.peak) {
    const g = 1 - t / B.peak;
    return B.w * (1 - 0.48 * g * g);
  }
  const g = (t - B.peak) / (1 - B.peak);
  return B.w * Math.pow(Math.max(0, 1 - Math.pow(g, 1.8)), 0.9);
}

export const LOBE_X = 0.345;
export const LEAF_X = 0.24;
