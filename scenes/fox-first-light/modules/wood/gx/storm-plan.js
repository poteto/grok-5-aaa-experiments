import {
  makeNoise,
  rng,
  sstep,
  smin,
  smax,
  clamp,
  lerp,
  sat,
  polyDist,
  segDist,
  offLane,
  sunLimit,
  pathDist,
  viewAt,
} from './wild-core.js';

export const N = makeNoise(7311);

export const FALL = (() => {
  const x = 0.72,
    z = -0.69,
    l = Math.hypot(x, z);
  return [x / l, z / l];
})();
export const FALL_A = Math.atan2(FALL[1], FALL[0]);

export const HERO = { x: 1.0, z: -8.6, r: 0.21 };

export const HERO2 = { x: 4.9, z: -10.6, r: 0.19, s: 1, rot: 0.25 };

export const LOGS = [
  {
    a: [-1.5, -8.6],
    b: [1.2, -11.9],
    r: 0.135,
    ya: 0.1,
    yb: 0.0,
    sag: 0.0,
    brk: 1,
    big: 1,
    bark: 1.0,
    snow: 0.7,
    br: 1.0,
    seed: 11,
    bend: 0.2,
    hero: 1,
    top: 1.2,
  },
  {
    a: [1.1, -12.7],
    b: [2.8, -15.6],
    r: 0.09,
    ya: 0.02,
    yb: 0.12,
    bark: 0.75,
    snow: 0.7,
    br: 1.2,
    seed: 13,
    brk: 1,
    bend: -0.15,
  },
  {
    a: [2.7, -10.2],
    b: [5.6, -13.4],
    r: 0.15,
    ya: 0.04,
    yb: 0.55,
    sag: 0.06,
    brk: 1,
    bark: 0.9,
    snow: 0.8,
    br: 1.3,
    seed: 17,
    bend: -0.3,
    hero: 1,
    taper: 0.5,
  },
  {
    a: [5.6, -9.4],
    b: [8.8, -11.4],
    r: 0.13,
    ya: 0.05,
    yb: 0.3,
    sag: 0.05,
    brk: 1,
    bark: 0.95,
    snow: 0.7,
    br: 1.2,
    seed: 12,
    bend: 0.2,
    hero: 1,
  },
];

export const SNAGS = [
  { x: -1.9, z: -8.75, r: 0.15, h: 0.55, lean: 0.08, seed: 30, big: 1 },
  { x: 2.3, z: -9.9, r: 0.14, h: 0.55, lean: 0.06, seed: 33 },
  { x: -3.6, z: -14.6, r: 0.13, h: 1.9, lean: 0.04, seed: 32 },
];

export const MOUNDS = (() => {
  const R = rng(404),
    out = [
      [-0.2, -15.5, 1.1, -0.2],
      [4.0, -7.6, 0.7, 1.2],
      [8.5, -8.0, 1.0, -0.9],
      [-2.2, -19, 1.3, 0.1],
      [5, -17, 1.2, 2.0],
      [-3.8, -11.5, 1.1, 0.8],
      [1.3, -11.2, 0.6, 2.0],
    ];
  for (let i = 0; i < 400 && out.length < 46; i++) {
    const x = R.range(-16, 20),
      z = R.range(-34, 6);
    if ((x > -4 && x < 9 && z > -16) || pathDist(x, z) < 4 || (z > -1 && Math.abs(x + 1) < 8)) continue;
    if (out.some((m) => Math.hypot(m[0] - x, m[1] - z) < 3.5) || Math.hypot(x - HERO.x, z - HERO.z) < 2.5) continue;
    out.push([x, z, R.range(0.7, 1.4), R() * 6.28]);
  }
  return out;
})();

export function land(x, z) {
  const d = -z;
  let h = 0.02 + 0.16 * sstep(1.5, 6, d) + 0.3 * sstep(6, 30, d);
  const sh = (x - 1.5) * 0.8 + (d - 9) * 0.6 + 1.2 * N.simplex2(x * 0.12 + 3, z * 0.12);
  h += 0.32 * sstep(-1, 7, sh) * sstep(2, 7, d);
  h += 0.22 * Math.exp(-(((x + 5) / 4) ** 2 + ((z + 16) / 5) ** 2));
  h += 0.16 * N.fbm2(x * 0.11 + 7, z * 0.11, 3) * sstep(2, 8, d);
  h += 0.06 * N.fbm2(x * 0.45, z * 0.45 + 20, 2) * sstep(1.5, 4, d);
  const su = x * -0.57 - z * 0.82,
    sv = x * 0.82 - z * 0.57;
  h += 0.045 * N.simplex2(su * 0.55 + 11, sv * 0.25) * sstep(1.5, 3.5, d);
  h += 0.14 * Math.exp(-(((x - HERO.x) / 1.8) ** 2 + ((z - HERO.z) / 1.5) ** 2));
  return h;
}
export function mounds(x, z) {
  let h = 0;
  for (const m of MOUNDS) {
    const dx = x - m[0],
      dz = z - m[1];
    if (dx > 4 || dx < -4 || dz > 4 || dz < -4) continue;
    const c = Math.cos(m[3]),
      s = Math.sin(m[3]),
      k = m[2];
    const u = (dx * c + dz * s) / k + 0.18 * N.simplex2(x * 1.1, z * 1.1),
      v = (-dx * s + dz * c) / k + 0.12 * N.simplex2(x * 1.7 + 9, z * 1.7);
    const um = (u - 0.45 - 0.25 * v * v) / 0.75,
      vm = v / 1.3;
    h += 0.2 * k * Math.exp(-(um * um + vm * vm));
    const up = (u + 0.6) / 0.7,
      vp = v / 0.85;
    h -= 0.14 * k * Math.exp(-(up * up + vp * vp));
  }
  return h;
}

export function zone(x, z) {
  const e = Math.hypot((x - 2) / 15, (z + 13) / 17);
  return (1 - sstep(0.75, 1.35, e)) * offLane(x, z, 1.0, 3.2) * sstep(-0.6, -2.5, z);
}

export function gap(x, z) {
  const dx = x - 1.5,
    dz = z + 10,
    c = 0.86,
    s = -0.51;
  const u = (dx * c + dz * s) / 11,
    v = (-dx * s + dz * c) / 10;
  const e = Math.hypot(u, v) + 0.22 * N.simplex2(x * 0.15 + 40, z * 0.15);
  return 1 - sstep(0.8, 1.15, e);
}

export function logDist(x, z) {
  let m = 1e9;
  for (const l of LOGS) m = Math.min(m, segDist(x, z, l.a, l.b) - l.r);
  return m;
}
export function taken(x, z, pad = 0) {
  if (Math.hypot(x - HERO.x, z - HERO.z) < HERO.r + 0.3 + pad) return true;
  if (Math.hypot(x - HERO2.x, z - HERO2.z) < 0.6 + pad) return true;
  for (const s of SNAGS) if (Math.hypot(x - s.x, z - s.z) < s.r + 0.15 + pad) return true;
  for (const l of LOGS) {
    if (segDist(x, z, l.a, l.b) < l.r + 0.1 + pad) return true;
    if (l.plate && Math.hypot(x - l.a[0], z - l.a[1]) < l.plate * 0.8 + pad) return true;
  }
  return false;
}

export const HARE = [
  [-4.6, -1.5],
  [-3.3, -1.8],
  [-2.3, -2.5],
  [-1.7, -3.5],
  [-1.5, -4.8],
  [-1.3, -6.2],
  [-1.0, -7.4],
  [-0.2, -8.6],
  [0.5, -10.4],
];
export const HARE2 = [
  [-0.2, -2.0],
  [0.6, -2.6],
  [1.3, -3.5],
  [1.8, -4.8],
  [2.0, -6.5],
  [2.6, -8.5],
];
export const HARE3 = null;
export const DEER = [
  [1.5, -5.6],
  [2.8, -6.3],
  [4.2, -6.6],
  [5.6, -7.6],
  [7.5, -8.2],
];
export const SHED = [];

export const LIMB = [
  [0.02, 0.36, 0, 0.135],
  [-0.17, 0.52, 0.04, 0.122],
  [-0.3, 0.74, 0.08, 0.11],
  [-0.4, 0.98, 0.11, 0.102],
  [-0.62, 1.2, 0.15, 0.088],
  [-0.9, 1.36, 0.17, 0.08],
  [-1.12, 1.6, 0.14, 0.066],
  [-1.45, 1.8, 0.08, 0.056],
  [-1.7, 2.15, 0.02, 0.046],
  [-2.05, 2.45, -0.06, 0.036],
  [-2.3, 3.0, -0.1, 0.026],
];
export const LIMB2 = [
  [0.1, 1.3, 0, 0.1],
  [0.33, 1.55, -0.08, 0.088],
  [0.55, 1.9, -0.14, 0.076],
  [0.9, 2.2, -0.2, 0.062],
  [1.15, 2.7, -0.2, 0.05],
  [1.45, 3.4, -0.15, 0.035],
];
export const LIMB_KIDS = [
  [0.4, [0.05, 1, -0.3], 1.9, 0.032],
  [0.52, [-1, 0.45, 0.4], 1.5, 0.028],
  [0.66, [-0.3, 1, -0.5], 1.7, 0.026],
  [0.8, [-1, 0.35, 0.3], 1.4, 0.022],
  [0.98, [-0.5, 1, 0], 1.8, 0.024],
  [0.9, [-0.4, 0.8, 0.7], 1.2, 0.018],
];

export const TREES = [
  [-1.6, -19.5, 0.2, 'birch', { fam: 0 }],
  [1.6, -17.5, 0.16, 'clump', { fam: 1 }],
  [3.8, -20, 0.25, 'birch', { fam: 3, st: 3 }],
  [-3.8, -21, 0.2, 'birch', { fam: 1 }],
  [0.4, -23, 0.2, 'birch', { fam: 0 }],
  [4.6, -16.0, 0.16, 'birch', { fam: 2 }],
  [8.0, -9.0, 0.25, 'birch', { fam: 1, st: 3 }],
  [7.2, -15.5, 0.2, 'clump', { fam: 0 }],
  [10.5, -14, 0.2, 'birch', { fam: 3 }],
  [5.8, -19, 0.2, 'birch', { fam: 1 }],
];

export const THICKETS = [
  [-2.6, -12.5, 5, 1.4],
  [-0.2, -15.8, 5, 1.6],
  [2.0, -15.5, 5, 2.0],
  [-1.2, -18, 6, 2.2],
  [4.0, -14.2, 4, 1.6],
  [6.6, -14, 4, 1.8],
  [5.5, -16.5, 5, 2.2],
  [9.5, -14.5, 4, 2.0],
  [-4.2, -10, 4, 1.0],
  [3.5, -18, 6, 2.4],
  [9, -17, 6, 2.4],
  [-0.5, -21, 6, 2.5],
];

export function veils(x, z) {
  for (const [t, s] of [
    [13.5, HERO2],
    [6, SNAGS[0]],
  ]) {
    if (z < s.z - 0.2 || z > s.z + 5) continue;
    const v = viewAt(t);
    if (segDist(x, z, [v.p[0], v.p[2]], [s.x, s.z]) < 0.7) return true;
  }
  return false;
}

const KEEP_L = [
  [[-1.85, -8.6], [0.5, -12.8], 0.14, 0.62],
  [[0.7, -13.3], [2.6, -16.0], 0.09],
  [[2.7, -10.2], [5.6, -13.4], 0.15],
  [[3.6, -9.6], [4.4, -13.0], 0.1],
  [[6.0, -9.0], [8.2, -11.2], 0.14],
];
const KEEP_S = [
  [-1.3, -12.6, 0.11],
  [2.3, -9.9, 0.14],
  [6.6, -13.8, 0.14],
  [-3.6, -14.6, 0.13],
];
export function cleared(x, z, pad = 0) {
  if (Math.hypot(x - HERO.x, z - HERO.z) < HERO.r + 0.3 + pad) return true;
  for (const s of KEEP_S) if (Math.hypot(x - s[0], z - s[1]) < s[2] + 0.15 + pad) return true;
  for (const [a, b, r, pl] of KEEP_L) {
    if (segDist(x, z, a, b) < r + 0.1 + pad) return true;
    if (pl && Math.hypot(x - a[0], z - a[1]) < pl * 0.8 + pad) return true;
  }
  return false;
}
