export const BW = 0.2275,
  BH = 0.075;
export const cellU = (c, r) => (c - 0.5 * r) * BW;

export const PANELS = [
  { id: 'bay', part: 'arch-brick', axis: 0, at: -5.5, u0: -25.02, u1: -20.23, v0: -0.15, v1: 4.95, kind: 0 },
  { id: 'far', part: 'arch-brick', axis: 0, at: -5.5, u0: -27.875, u1: -25.48, v0: -0.15, v1: 4.95, kind: 0 },
  {
    id: 'pierA',
    part: 'arch-brick',
    axis: 0,
    at: -5.39,
    u0: -20.23,
    u1: -19.77,
    v0: -0.15,
    v1: 4.68,
    kind: 0,
    pier: 0.11,
    open: [1, 1],
  },
  {
    id: 'pierB',
    part: 'arch-brick',
    axis: 0,
    at: -5.39,
    u0: -25.48,
    u1: -25.02,
    v0: -0.15,
    v1: 4.68,
    kind: 0,
    pier: 0.11,
    open: [1, 1],
    sparse: true,
  },
  { id: 'near', part: 'arch-brick', axis: 0, at: -5.5, u0: -19.77, u1: -19.24, v0: 1.425, v1: 3.0, kind: 0 },
  { id: 'near2', part: 'arch-brick', axis: 0, at: -5.5, u0: -19.24, u1: -18.3, v0: 2.25, v1: 3.0, kind: 0 },
  { id: 'end', part: 'arch-wing-brick', axis: 2, at: -27.875, u0: -5.6, u1: 0.8, v0: -0.45, v1: 5.4, kind: 1 },
];
export const TW = 40,
  TH = 84;
PANELS.forEach((p, i) => {
  p.i = i;
  p.r0 = Math.floor(p.v0 / BH + 1e-6);
  p.rows = Math.ceil(p.v1 / BH - 1e-6) - p.r0;
  p.tx = (i % 6) * 2 * TW + 4;
  p.ty = Math.floor(i / 6) * (TH + 4) + 4;
});

export const Q = { h: 0.08, t: 0.5, jw: 0.02, s: 0.6, w: 0.08, gap: 0.04 };

export const TX3 = 520;

export const MAP = { x: 8, y: 256, n: 256 };

export const F = [
  'p',
  'c',
  'r',
  'u0',
  'u1',
  'v0',
  'v1',
  'h',
  'tu',
  'tv',
  'bed',
  'jw',
  'chip',
  'cs',
  'e0',
  'e1',
  'cr',
  'cg',
  'cb',
  'ca',
  'moss',
  'wet',
  'spall',
  'roll',
  'act',
  'bev',
  'bow',
  'seed',
  'jw8',
  'gap',
  'zone',
  'wear',
];
export const NF = F.length;

export const GS = 0.1;
