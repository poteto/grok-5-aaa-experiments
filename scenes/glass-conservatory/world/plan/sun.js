import { noise, fbm } from './lib.js';
import { gather } from '../stage/index.js';
import { CFG as PERCH } from '../stage/perch.js';
import { ALT } from './alt.js';

const el = (36 * Math.PI) / 180,
  az = (130 * Math.PI) / 180;
export const SUN_DIR = [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];

const [sx, sy, sz] = SUN_DIR,
  hl = Math.hypot(sx, sz);
export const SUN_U = [-sz / hl, 0, sx / hl];
export const SUN_V = (() => {
  const v = [sy * SUN_U[2], sz * SUN_U[0] - sx * SUN_U[2], -sy * SUN_U[0]];
  return v[1] < 0 ? v.map((a) => -a) : v;
})();

const atPerch = (dx, dy, dz) =>
  [PERCH.x + dx, PERCH.ground + PERCH.h + dy, PERCH.z + dz].map((v) => Math.round(v * 1000) / 1000);

const MAIN_OPENINGS = [
  {
    id: 'fountain',
    shot: 'clearing',
    role: 'key',
    at: [-1.7, 1.4, -3.5],
    w: 1.7,
    h: 1.6,
    rot: 0,
    beam: 1.3,
    cols: 3,
    rag: 0.3,
    fleck: 0.05,
    rim: 0.9,
    clear: [1.5, 1.2],
  },
  {
    id: 'bank',
    shot: 'clearing',
    role: 'accent',
    at: [0.9, 0.6, -3.4],
    w: 1,
    h: 0.8,
    rot: 0,
    beam: 0.6,
    cols: 2,
    rag: 0.3,
    fleck: 0.2,
    rim: 0.7,
    clear: [1.4, 0.7],
  },
  {
    id: 'walk',
    shot: 'doorway',
    role: 'key',
    at: [2.3, 0.2, 1.8],
    w: 1.6,
    h: 1.5,
    rot: -10,
    beam: 1.8,
    cols: 3,
    rag: 0.25,
    fleck: 0.1,
    rim: 1,
    clear: [0.9, 1.2],
    size: 0.9,
    open: 0.86,
    from: 1.2,
  },
  {
    id: 'perch',
    shot: 'perch',
    role: 'event',
    at: [0.85, 0.82, 3.6],
    w: 0.9,
    h: 0.9,
    rot: 0,
    beam: 0.6,
    cols: 2,
    rag: 0.2,
    fleck: 0.1,
    rim: 0.8,
    clear: [0.7, 0.8],
    site: 'perch',
    open: 0.85,
    from: 0.9,
  },
  {
    id: 'south',
    shot: 'doorway',
    role: 'far',
    at: [1.4, 1, 7],
    w: 1.3,
    h: 1.4,
    rot: 0,
    beam: 1,
    cols: 3,
    rag: 0.3,
    fleck: 0.25,
    rim: 0.6,
    clear: [1, 0.9],
    size: 0.9,
    open: 0.8,
  },
  {
    id: 'west',
    shot: 'doorway',
    role: 'accent',
    at: [-1.8, 1.2, 4.8],
    w: 1.2,
    h: 1,
    rot: 0,
    beam: 0,
    cols: 2,
    rag: 0.35,
    fleck: 0.3,
    rim: 0.6,
    clear: [1.8, 0.8],
    size: 0.9,
    open: 0.8,
  },
  {
    id: 'north',
    shot: 'perch',
    role: 'far',
    at: [2.6, 1, -6.5],
    w: 1.2,
    h: 1.1,
    rot: 0,
    beam: 0.6,
    cols: 2,
    rag: 0.3,
    fleck: 0.3,
    rim: 0.6,
    clear: [1.5, 0.8],
  },
  {
    id: 'drop',
    shot: 'drop',
    role: 'event',
    at: [-3.1, 0.3, -19.3],
    w: 0.95,
    h: 0.95,
    rot: 0,
    beam: 0.8,
    cols: 1,
    rag: 0.15,
    fleck: 0.1,
    rim: 1,
    clear: [0.6, 0.7],
    site: 'drop',
    size: 0.9,
    open: 0.9,
    from: 0.7,
  },
  {
    id: 'blade1',
    shot: 'corridor',
    role: 'key',
    at: [-3, 0.3, -21.8],
    w: 0.7,
    h: 1.4,
    rot: -20,
    beam: 1.5,
    cols: 1,
    rag: 0.15,
    fleck: 0.1,
    rim: 1,
    clear: [0.9, 0.6],
    from: 1.1,
  },
  {
    id: 'brick',
    shot: 'corridor',
    role: 'accent',
    at: [-5.2, 1.6, -23],
    w: 1.3,
    h: 1,
    rot: 0,
    beam: 0.8,
    cols: 2,
    rag: 0.25,
    fleck: 0.15,
    rim: 0.8,
    clear: [1.5, 0.8],
    size: 1.15,
    open: 0.95,
    collar: 0.3,
  },
  {
    id: 'blade3',
    shot: 'corridor',
    role: 'accent',
    at: [-2.6, 0.5, -24.8],
    w: 0.6,
    h: 1.3,
    rot: -20,
    beam: 1.2,
    cols: 1,
    rag: 0.15,
    fleck: 0.15,
    rim: 1,
    clear: [1, 0.55],
  },
  {
    id: 'end',
    shot: 'corridor',
    role: 'far',
    at: [-3.4, 1.9, -27.3],
    w: 1.4,
    h: 1.6,
    rot: 0,
    beam: 0.2,
    cols: 3,
    rag: 0.35,
    fleck: 0.3,
    rim: 0.4,
    clear: [2.2, 0.8],
    size: 1.2,
    open: 0.92,
    collar: 0.2,
  },
  {
    id: 'brick-near',
    role: 'accent',
    at: [-5.2, 2.9, -20],
    w: 1.4,
    h: 0.8,
    rot: 0,
    beam: 0,
    cols: 2,
    rag: 0.3,
    fleck: 0.3,
    rim: 0.3,
    shot: 'corridor',
    open: 0.9,
    collar: 0,
    from: 1.3,
  },
  {
    id: 'brick-far',
    role: 'accent',
    at: [-5.3, 2.7, -27.3],
    w: 0.9,
    h: 0.9,
    rot: 0,
    beam: 0,
    cols: 2,
    rag: 0.3,
    fleck: 0.3,
    rim: 0.3,
    shot: 'corridor',
    open: 0.95,
    collar: 0,
    from: 1,
  },
  {
    id: 'vines',
    role: 'accent',
    at: [4.8, 2.5, 0.2],
    w: 0.8,
    h: 0.9,
    rot: 0,
    beam: 0,
    cols: 2,
    rag: 0.3,
    fleck: 0.3,
    rim: 0.3,
    shot: 'doorway',
    open: 0.5,
    collar: 0,
    from: 0.5,
  },
  {
    id: 'east-back',
    role: 'accent',
    at: [3.4, 1.1, -3.8],
    w: 0.9,
    h: 0.7,
    rot: 0,
    beam: 0,
    cols: 2,
    rag: 0.3,
    fleck: 0.3,
    rim: 0.3,
    shot: 'perch',
    open: 0.6,
    collar: 0,
    from: 1,
  },
];

export const SHAPE = ALT ? 0.2 : 1;

const ALT_OPENINGS = {
  fountain: { rim: 0, fleck: 0, beam: 0.8, pool: 1 },
  walk: { rim: 0, fleck: 0, beam: 0.8, pool: 0.5 },
  perch: { rim: 0, fleck: 0, beam: 0.4 },
  south: { rim: 0, fleck: 0, beam: 0.3 },
  drop: { rim: 0, fleck: 0, beam: 0.4 },
  blade1: { rim: 0, fleck: 0, beam: 0.6, pool: 0.3 },
  blade3: { rim: 0, fleck: 0, beam: 0.5 },
  end: { rim: 0, beam: 0.1 },
};
export const OPENINGS = ALT ? MAIN_OPENINGS.map((o) => ({ ...o, ...ALT_OPENINGS[o.id] })) : MAIN_OPENINGS;

const SHAFT_SRC = MAIN_OPENINGS;

for (const o of OPENINGS) {
  const a = ((o.rot || 0) * Math.PI) / 180;
  o.c = Math.cos(a);
  o.s = Math.sin(a);
  o.m = Math.min(o.w, o.h);
  o.u0 = o.at[0] * SUN_U[0] + o.at[2] * SUN_U[2];
  o.v0 = o.at[0] * SUN_V[0] + o.at[1] * SUN_V[1] + o.at[2] * SUN_V[2];
  o.t0 = o.at[0] * sx + o.at[1] * sy + o.at[2] * sz;
}

export function openD(o, x, y, z, rag = 1) {
  const u = x * SUN_U[0] + z * SUN_U[2],
    v = x * SUN_V[0] + y * SUN_V[1] + z * SUN_V[2];
  const du = u - o.u0,
    dv = v - o.v0,
    a = (du * o.c + dv * o.s) / o.w,
    b = (dv * o.c - du * o.s) / o.h;
  let d = (Math.hypot(a, b) - 1) * o.m;
  if (rag && Math.abs(d) < 2) d += rag * o.rag * (fbm(u * 0.8 + 3.1, v * 0.8, 41, 3) - 0.5) * 3;
  return d;
}

export function shaftK(o, x, y, z) {
  const u = x * SUN_U[0] + z * SUN_U[2] - o.u0,
    v = x * SUN_V[0] + y * SUN_V[1] + z * SUN_V[2] - o.v0;
  const a = (u * o.c + v * o.s) / o.w,
    b = (v * o.c - u * o.s) / o.h,
    q = Math.hypot(a, b);
  const n = o.cols || 1;
  if (n < 2) {
    const e = Math.hypot(u * o.c + v * o.s, 0) / Math.max(o.w, 0.3),
      g = Math.hypot(e * 0.8, b);
    return g > 1.0 ? 0 : Math.min(1, (1.0 - g) * 2.5);
  }
  if (q > 1.3) return 0;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const h1 = Math.sin(o.at[0] * 12.9 + o.at[2] * 7.1 + i * 3.7) * 0.5 + 0.5,
      h2 = Math.sin(o.at[2] * 5.3 + i * 9.1) * 0.5 + 0.5;
    const cu = (((i + 0.5) / n) * 2 - 1) * 0.8 + (h1 - 0.5) * 0.3,
      cv = (h2 - 0.5) * 0.8,
      rad = (0.22 + 0.2 * h1) / Math.max(o.w, 0.6);
    const du = (a - cu) / rad,
      dv = (b - cv) / ((rad * 2.2 * o.w) / o.h);
    k = Math.max(k, Math.exp(-(du * du + dv * dv)) * (0.6 + 0.9 * h2));
  }
  return k + 0.25 * Math.max(0, 1 - q);
}
export function openingsD(x, y, z, rag = 1) {
  let d = 9;
  for (const o of OPENINGS) {
    const q = openD(o, x, y, z, rag);
    if (q < d) d = q;
  }
  return d;
}

const MAIN_COVER = [
  { id: 'fore', at: [2.3, 0.3, -1.6], w: 2, h: 1.6, k: 0.92, dens: 1.6, low: 1.3 },
  { id: 'pool', at: [-0.6, -0.1, 0.2], w: 1.6, h: 1.4, k: 0.9, dens: 1.4 },
  { id: 'font-left', at: [-3.8, 1.2, -1.4], w: 1.4, h: 1.4, k: 0.9, dens: 1.4 },
  { id: 'font-right', at: [1.6, 1.4, -5.2], w: 1, h: 1.2, k: 0.85, dens: 1.3, low: 1.6 },
  { id: 'perch-back', at: [1.6, 0.8, -1], w: 1.2, h: 1.4, k: 0.9, dens: 1.4, low: 1.5 },
  { id: 'band', at: [1.8, 0.5, 5.2], w: 1, h: 1.6, k: 0.85, dens: 1.3, low: 1.6 },
  { id: 'wing-near', at: [-2.6, 0.6, -17.6], w: 1.4, h: 1.6, k: 0.9, dens: 1.3, low: 1 },
  { id: 'fig-fore', at: [-2, 0.2, -20.8], w: 0.7, h: 0.8, k: 0.9, dens: 1.3, low: 1 },
  { id: 'wing-mid', at: [-1.2, 0.6, -23.6], w: 0.7, h: 1.2, k: 0.8, dens: 1.1, low: 1 },
  { id: 'fig-back', at: [-2.3, 0.6, -17.6], w: 1, h: 1, k: 0.4, dens: 1.2, over: 1 },
  { id: 'fig-low', at: [-2.5, 0, -19.5], w: 0.6, h: 0.6, k: 0.5, dens: 1.2, over: 1 },
  { id: 'fig-mid', at: [-2.5, 0, -18.5], w: 0.6, h: 0.6, k: 0.6, dens: 1.2, over: 1 },
  { id: 'bench', at: [4.2, 0.6, 2.2], w: 1, h: 0.8, k: 0.55, dens: 1.2, over: 1 },
  { id: 'perch-low', at: [1.1, 0.4, 3.1], w: 0.6, h: 0.4, k: 0.45, dens: 1.2, over: 1 },
  { id: 'path-near', at: [1.6, 0, -1.8], w: 1.2, h: 0.9, k: 0.6, dens: 1.2, over: 1 },
];

const ALT_COVER = [
  { id: 'fore', at: [2.6, 0.2, -1.9], w: 1.0, h: 1.0, k: 0.75, dens: 1.2, low: 1.3 },
  { id: 'font-left', at: [-3.5, 1.1, -2.0], w: 0.9, h: 0.8, k: 0.75, dens: 1.2 },
  { id: 'wing-near', at: [-2.6, 0.5, -16.8], w: 1.0, h: 1.6, k: 0.6, dens: 1.0, low: 1.0 },
];
export const COVER = ALT ? ALT_COVER : MAIN_COVER;

for (const o of COVER) {
  o.c = 1;
  o.s = 0;
  o.rag = 0;
  o.m = Math.min(o.w, o.h);
  o.u0 = o.at[0] * SUN_U[0] + o.at[2] * SUN_U[2];
  o.v0 = o.at[0] * SUN_V[0] + o.at[1] * SUN_V[1] + o.at[2] * SUN_V[2];
  o.t0 = o.at[0] * sx + o.at[1] * sy + o.at[2] * sz;
}

export function coverAt(x, y, z) {
  let best = null,
    bw = 0;
  const t = x * sx + y * sy + z * sz;
  for (const o of COVER) {
    if (t < o.t0) continue;
    const d = openD(o, x, y, z, 0);
    if (d > 0.4) continue;
    const w = Math.min(1, (0.4 - d) / 0.8);
    if (w * o.k > bw) {
      bw = w * o.k;
      best = { ...o, weight: w };
    }
  }
  return best;
}

export function coverDens(x, y, z) {
  const c = coverAt(x, y, z);
  let k = c ? 1 + (c.dens - 1) * c.weight : 1;
  for (const o of OPENINGS) {
    if (!o.rim) continue;
    const d = openD(o, x, y, z, 0);
    if (d > -0.2 && d < 1.0) k = Math.max(k, 1 + 0.4 * o.rim * (1 - Math.max(0, d)));
  }
  return k;
}

export const THINNED = [];

export const SHAFTS = [
  ...SHAFT_SRC.filter((o) => !o.site).map((o) => ({
    id: o.id,
    at: o.at,
    r: Math.min(1.4, Math.max(0.5, (o.w + o.h) / 2)),
    beam: Math.min(1, o.beam),
    fleck: o.fleck ?? 0.3,
  })),
  ...gather('SHAFTS', 'perch'),
  ...gather('SHAFTS', 'drop'),
];
export function inShaft(x, y, z, pad = 0) {
  for (const s of SHAFTS) {
    const dx = x - s.at[0],
      dy = y - s.at[1],
      dz = z - s.at[2],
      t = dx * SUN_DIR[0] + dy * SUN_DIR[1] + dz * SUN_DIR[2];
    if (t < 0.6) continue;
    const q = dx * dx + dy * dy + dz * dz - t * t;
    const r = (s.r + pad) * (0.8 + 0.4 * noise(t * 0.8, s.at[0] * 3, 7));
    if (q < r * r) return true;
  }
  return false;
}

export const SHADE = [
  ...gather('SHADE'),
  { id: 'drip-back', site: 'drip', at: [1.2, 0.8, -5.6], r: 1.1, k: 0.6, from: 1.0 },
  { id: 'fernery-b', at: [-2.5, 0.5, -17.0], r: 1.5, k: 0.6, from: 2.0 },
];

export function shadeWant(x, y, z) {
  let best = 0;
  for (const s of SHADE) {
    const dx = x - s.at[0],
      dy = y - s.at[1],
      dz = z - s.at[2],
      t = dx * SUN_DIR[0] + dy * SUN_DIR[1] + dz * SUN_DIR[2];
    if (t < s.from) continue;
    const q = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - t * t)) / s.r;
    if (q < 1.2) best = Math.max(best, s.k * Math.min(1, (1.2 - q) / 0.5));
  }
  return best && inShaft(x, y, z, 0.15) ? 0 : best;
}

export const PRUNE = [
  { at: [3.9, 1.8, -1.3], r: 1.0, lo: 2.8 },
  { at: [2.6, 0.5, 1.5], r: 1.0 },
];
