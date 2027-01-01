import { vnoise, sstep, clamp, lerp } from '../trees/util.js';

export const WOOD = {
  on: 1,
  rise: 1.0,
  roll: 1.0,
  fill: 1.0,
  conifer: 1.0,
  snow: 0.6,
  shade: 0.6,
  brush: 1.0,
  logs: 1,
};

const D2R = Math.PI / 180;
export const O = [-2.8, 11.5],
  AX = 9.5 * D2R;
export const FX = Math.sin(AX),
  FZ = -Math.cos(AX),
  RX = -FZ,
  RZ = FX;
export const at = (s, d) => [O[0] + FX * d + RX * s, O[1] + FZ * d + RZ * s];
export const loc = (x, z) => {
  const dx = x - O[0],
    dz = z - O[1];
  return [dx * RX + dz * RZ, dx * FX + dz * FZ];
};

export const huntB = (x, z) => Math.atan2(x - 0.33, -(z - 2.62)) / D2R;

const LANE = [
  [30, 0.014],
  [50, 0.012],
  [68, 0.002],
  [88, -0.012],
  [108, -0.002],
  [130, 0.014],
  [170, 0.02],
];
export function laneU(d) {
  if (d <= LANE[0][0]) return LANE[0][1];
  for (let i = 1; i < LANE.length; i++)
    if (d < LANE[i][0]) {
      const a = LANE[i - 1],
        b = LANE[i];
      return lerp(a[1], b[1], sstep(a[0], b[0], d));
    }
  return LANE[LANE.length - 1][1];
}
export const laneW = (d) => (1.0 + 0.01 * d) * (1 - sstep(108, 130, d));
export const inLane = (s, d, pad = 0) => d < 130 && Math.abs(s - laneU(d) * d) < laneW(d) + pad;

export const CORE = 0.115;

export const GAPS = [
  [0.012, 0.016, 60, 100],
  [-0.036, 0.011, 76, 112],
  [0.04, 0.01, 88, 122],
];
export const inGap = (u, d, pad = 0) => GAPS.some((g) => d > g[2] && d < g[3] && Math.abs(u - g[0]) < g[1] + pad);

export const CLUMPS = [
  [-0.15, 64, 3, 'mature2', 1, 0.9],
  [-0.14, 104, 4, 'clump1', 1, 0.6],
  [-0.205, 96, 4, 'veteran2', 1, 0.85],
  [-0.175, 138, 4, 'mature6', 1, 0.7],
  [-0.25, 130, 4, 'clump1', 1, 0.6],
  [-0.15, 170, 4, 'mature1', 1, 0.8],
  [-0.24, 168, 4, 'mature2', 1, 0.7],
  [0.15, 72, 3, 'mature1', -1, 0.7],
  [0.15, 120, 3, 'clump2', -1, 0.7],
];

export const CONIFERS = [
  [0.04, 62, 3.0, 'spruce2'],
  [-0.058, 66, 3.4, 'spruce4'],
  [-0.07, 69, 2.3, 'spruce2'],
  [0.03, 84, 3.6, 'spruce2'],
  [-0.024, 104, 4.6, 'spruce2'],
  [0.062, 108, 5.0, 'spruce4'],
  [-0.175, 76, 4.4, 'spruce2'],
  [-0.16, 80, 2.9, 'spruce2'],
  [-0.215, 112, 6.5, 'spruce2'],
];

export const LOGS = [
  [0.016, 78, 22, 1],
  [-0.165, 86, 12, 0],
];

export const BRUSH = [
  [-0.072, 54, 0.75],
  [0.074, 63, 0.8],
  [-0.058, 78, 0.85],
  [0.062, 80, 0.85],
  [-0.056, 98, 1.0],
  [0.064, 97, 1.0],
  [-0.01, 120, 1.0],
  [-0.15, 61, 1.0],
  [-0.2, 93, 1.1],
  [-0.14, 101, 1.1],
];

const KEEP = [
  [3.36, -10.24, 3],
  [-0.66, -15.18, 3],
  [4.1, -16.22, 4],
  [2.41, -25.78, 4],
  [8.1, -32.75, 4.5],
  [1.92, -48.37, 5],
  [6.93, -20.73, 2.5],
  [5.18, -12.92, 3],
];

const SWELLS = [
  ...CLUMPS.filter((c) => c[1] > 55).map(([u, d, n]) => [u * d, d + 1, 3 + d * 0.05, 5 + d * 0.06, 0.22 + d * 0.0025]),
  [4, 70, 5, 6, 0.25],
  [-4, 76, 5, 6, 0.28],
  [1.5, 84, 8, 6, 0.3],
  [6, 100, 6, 7, 0.35],
  [-3, 112, 12, 8, 0.42],
  [5, 140, 18, 10, 0.5],
  [-14, 100, 10, 8, 0.5],
];

export function lift(x, z, h, W = WOOD) {
  if (z > -25 || z < -260 || x < -80 || x > 110) return 0;
  const [s, d] = loc(x, z);
  if (d < 40 || d > 260) return 0;
  const u = s / d;
  let w = sstep(-0.3, -0.1, u) * (1 - sstep(0.1, 0.26, u)) * sstep(-12, 0, huntB(x, z)) * (1 - sstep(185, 255, d));
  if (w <= 0) return 0;
  for (const k of KEEP) {
    const q = Math.hypot(x - k[0], z - k[1]);
    if (q < k[2] + 8) {
      w *= sstep(k[2], k[2] + 8, q);
      if (w <= 0) return 0;
    }
  }
  const t = clamp((d - 46) / 110, 0, 1);
  const want = -0.3 + 3.3 * (t * t * (1.8 - 0.8 * t)) + 0.012 * clamp(s, -20, 20);
  const k = sstep(46, 70, d) * W.rise;
  let y = clamp(want - h, -0.5, 2.2) * k;
  let r = 0;
  for (const q of SWELLS) {
    const a = (s - q[0]) / q[2],
      b = (d - q[1]) / q[3],
      e = a * a + b * b;
    if (e < 6) r += q[4] * Math.exp(-e);
  }
  r = 1.1 * (1 - Math.exp(-r / 1.1));
  r += 0.35 * (vnoise(s / 13 + 3.1, d / 17, 77) - 0.5) * 2;
  const l = (s - laneU(d) * d) / (laneW(d) + 2.5);
  r -= 0.22 * Math.exp(-l * l) * (1 - sstep(120, 150, d));
  return w * (y + W.roll * r * sstep(44, 64, d));
}
