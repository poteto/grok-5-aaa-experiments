export const TILE = 2.4;
export const CELLS = 8;
export const CELL = TILE / CELLS;
export const FW = 8;
export const OFF = 0.8;
export const CN = 512;

export const M_BLADE = 0,
  M_CULM = 1,
  M_HEAD = 2,
  M_NEEDLE = 3,
  M_THATCH = 4,
  M_MOSS = 5,
  M_BRONZE = 6,
  M_STALK = 7,
  M_GLUME = 8,
  M_RUSSET = 9,
  M_AWN = 10,
  M_LEAF = 11,
  M_YOUNG = 12,
  M_BROAD = 13;
export const isHeadMat = (m) => m === 2 || m === 6 || m === 8 || m === 9 || m === 10 || m === 12;

export const TYPES = [
  {
    name: 'lawn',
    h: 0.11,
    dry: 0.16,
    sheen: 0.8,
    fold: 0.6,
    flex: 0.7,
    lam: 0.7,
    k: 1.45,
    gain: 1.68,
    tint: [1.08, 1.0, 0.96],
  },
  {
    name: 'grazed',
    h: 0.07,
    dry: 0.5,
    sheen: 0.4,
    fold: 0.5,
    flex: 0.5,
    lam: 0.6,
    k: 1.9,
    gain: 1.08,
    tint: [1.02, 1.0, 0.96],
    max: 34000,
    widen: 1.15,
  },
  {
    name: 'straw',
    h: 0.16,
    dry: 0.78,
    sheen: 0.6,
    fold: 0.5,
    flex: 0.9,
    lam: 0.7,
    k: 2.2,
    gain: 1.1,
    tint: [0.99, 1.01, 1.0],
  },
  {
    name: 'seeding',
    h: 0.26,
    dry: 0.55,
    sheen: 0.7,
    fold: 0.6,
    flex: 1.2,
    lam: 0.7,
    k: 2.4,
    gain: 1.08,
    tint: [0.99, 1.01, 1.0],
  },
  {
    name: 'hollow',
    h: 0.16,
    dry: 0.27,
    sheen: 0.9,
    fold: 0.8,
    flex: 0.9,
    lam: 0.8,
    k: 2.2,
    gain: 1.15,
    tint: [1.04, 1.0, 1.05],
  },
  { name: 'thatch', h: 0.06, dry: 0.85, sheen: 0.5, fold: 0.4, flex: 0.15, lam: 0.7, k: 2.0, gain: 1.1 },
  {
    name: 'fescue',
    h: 0.11,
    dry: 0.55,
    sheen: 0.4,
    fold: 0.2,
    flex: 0.6,
    lam: 0.6,
    k: 2.0,
    gain: 1.0,
    tint: [1.0, 1.0, 1.04],
  },
  { name: 'hair', h: 0.2, dry: 0.45, sheen: 0.8, fold: 0.2, flex: 1.2, lam: 0.6, k: 2.6, gain: 1.05 },
  {
    name: 'oats',
    as: 'seeding',
    meadow: 1,
    h: 0.31,
    dry: 0.55,
    sheen: 0.7,
    fold: 0.7,
    flex: 1.0,
    lam: 0.75,
    k: 2.4,
    gain: 0.95,
    tint: [0.96, 1.0, 1.0],
    max: 26000,
  },
  {
    name: 'calm',
    as: 'straw',
    meadow: 1,
    h: 0.2,
    dry: 0.42,
    sheen: 0.6,
    fold: 0.5,
    flex: 0.8,
    lam: 0.65,
    k: 2.2,
    gain: 0.74,
    tint: [0.92, 1.0, 1.15],
    max: 24000,
  },
  {
    name: 'lush',
    as: 'hollow',
    meadow: 1,
    h: 0.28,
    dry: 0.15,
    sheen: 0.9,
    fold: 0.8,
    flex: 0.95,
    lam: 0.8,
    k: 2.4,
    gain: 1.08,
    tint: [0.98, 1.02, 1.12],
    max: 26000,
  },
  {
    name: 'pale',
    as: 'straw',
    meadow: 1,
    h: 0.3,
    dry: 0.75,
    sheen: 0.6,
    fold: 0.5,
    flex: 1.0,
    lam: 0.68,
    k: 2.3,
    gain: 0.74,
    tint: [0.92, 1.0, 1.15],
    max: 24000,
  },
  {
    name: 'mixed',
    as: 'seeding',
    meadow: 1,
    h: 0.3,
    dry: 0.36,
    sheen: 0.8,
    fold: 0.7,
    flex: 1.0,
    lam: 0.75,
    k: 2.4,
    gain: 0.89,
    tint: [0.96, 1.0, 1.05],
    max: 26000,
  },
  {
    name: 'rough',
    as: 'hollow',
    meadow: 1,
    h: 0.15,
    dry: 0.18,
    sheen: 0.8,
    fold: 0.7,
    flex: 0.7,
    lam: 0.75,
    k: 1.9,
    gain: 0.95,
    tint: [0.98, 1.02, 1.3],
    max: 30000,
  },
  {
    name: 'heath',
    as: 'straw',
    meadow: 1,
    h: 0.26,
    dry: 0.68,
    sheen: 0.6,
    fold: 0.5,
    flex: 0.8,
    lam: 0.68,
    k: 2.1,
    gain: 1.14,
    tint: [0.97, 1.04, 1.1],
    max: 30000,
  },
];
export const MEADOW0 = 8;
export const TY = Object.fromEntries(TYPES.map((t, i) => [t.name, i]));

const q10 = (v) => Math.max(0, Math.min(1023, Math.round(((v / OFF) * 0.5 + 0.5) * 1023)));
const u8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
const s8 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127))) & 255;
export function pack(W, o, f) {
  const [x, y, z] = f.p;
  W[o] = (Math.round((x / TILE) * 65535) | (Math.round((z / TILE) * 65535) << 16)) >>> 0;
  W[o + 1] =
    ((Math.round(Math.max(-1, Math.min(1, y / 0.5)) * 32767) & 65535) |
      (Math.min(255, Math.round(f.w * 20000)) << 16) |
      (f.mat << 24)) >>>
    0;
  for (let i = 0; i < 3; i++)
    W[o + 2 + i] = (q10(f.p[3 + i * 3] - x) | (q10(f.p[4 + i * 3] - y) << 10) | (q10(f.p[5 + i * 3] - z) << 20)) >>> 0;
  W[o + 5] = (s8(f.age / 0.8) | (u8(f.tone / 2) << 8) | (u8(f.roll) << 16) | (s8(f.twist / 4) << 24)) >>> 0;
  W[o + 6] = (u8(f.burn) | (u8(f.flex) << 8) | (u8(f.sky[0]) << 16) | (u8(f.sky[1]) << 24)) >>> 0;
  W[o + 7] = (u8(f.sky[2]) | (u8(f.rank) << 8)) >>> 0;
}
export const LT = [0.15, 0.55, 1.0];
const d10 = (v) => (((v & 1023) / 1023) * 2 - 1) * OFF;

export function points(W, o, out) {
  const x = ((W[o] & 65535) / 65535) * TILE,
    z = ((W[o] >>> 16) / 65535) * TILE,
    y = (((W[o + 1] << 16) >> 16) / 32767) * 0.5;
  out[0] = x;
  out[1] = y;
  out[2] = z;
  for (let i = 0; i < 3; i++) {
    const w = W[o + 2 + i];
    out[3 + i * 3] = x + d10(w);
    out[4 + i * 3] = y + d10(w >>> 10);
    out[5 + i * 3] = z + d10(w >>> 20);
  }
  return out;
}
export const widthOf = (W, o) => ((W[o + 1] >>> 16) & 255) / 20000;
export const matOf = (W, o) => (W[o + 1] >>> 24) & 15;

export function bez(f, o, t, out) {
  const u = 1 - t,
    a = u * u * u,
    b = 3 * u * u * t,
    c = 3 * u * t * t,
    d = t * t * t;
  out[0] = a * f[o] + b * f[o + 3] + c * f[o + 6] + d * f[o + 9];
  out[1] = a * f[o + 1] + b * f[o + 4] + c * f[o + 7] + d * f[o + 10];
  out[2] = a * f[o + 2] + b * f[o + 5] + c * f[o + 8] + d * f[o + 11];
  return out;
}
export function profile(mat, t) {
  if (mat === M_BLADE) return (0.75 + 0.25 * Math.min(1, t * 4)) * (1 - 0.85 * t * t * t);
  if (mat === M_CULM || mat === M_STALK) return 1 - 0.4 * t;
  if (mat === M_NEEDLE) return 1 - 0.7 * t * t;
  if (mat === M_THATCH) return 1 - 0.5 * t * t;
  if (mat === M_MOSS) return 1 - 0.6 * t;
  if (mat === M_AWN) return 1 - 0.75 * t;
  if (mat === M_BROAD) return (0.6 + 0.4 * Math.min(1, t * 3)) * (1 - 0.92 * t * t * t);
  if (mat === M_LEAF) return (0.7 + 0.3 * Math.min(1, t * 3)) * (1 - 0.9 * t * t);
  return 0.35 + 0.65 * Math.sin(Math.PI * Math.min(0.97, 0.15 + t * 0.8));
}
