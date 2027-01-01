export const RIDE0 = {
  travel: 1.6,
  px: 175,
  swing: 0.78,
  tau: 1.5,
  pitch: 0.21,
  tilt: 1.5,
  splay: 0.22,
  drift: 0.32,
  loose: 0.8,
  wander: 0.12,
  stagger: 0.75,
  even: 1,
  back: 0.55,
  morph: 0.08,
};
export const SKIN0 = { around: 0, fill: 0, gain: 1 };

export const STOCK = {
  on: 1,
  travel: 0.75,
  near: 10,
  far: 15,
  back: 0.3,
  backFar: 22,
  turn: 0.25,
  wall: 0.8,
  reef: 1.0,
  keep: 1,
  clear: 3,
  spare: ['wall-river', 'wall-e', 'wall-h'],
  shots: {
    0: { travel: 0.65, back: 0.3 },
    1: { travel: 0.75, near: 11, far: 16, back: 0.45, wall: 0.9, turn: 0.3 },
    2: { travel: 0.9, near: 12, far: 18, back: 0.6, wall: 1.0, turn: 0.3 },
    3: { travel: 0.8, near: 11, far: 16, back: 0.5, wall: 0.9, turn: 0.3 },
  },
};

export const HOST = false;

export const TRAVEL = 1,
  COUNT = 1;

export const LEAD = 0.4;

export const REPLACES = [['jacks'], ['column'], ['chub'], ['emperors']];
const MIX = [
  ['jack', 0.85],
  ['chub', 0.15],
];
const LONG = {
  shape: 'lens',
  forms: MIX,
  n: 160,
  L: 0.36,
  ext: [1.9, 1.0, 1.3],
  face: 2.84,
  lay: 2.95,
  tilt: 0.15,
  spread: 0.13,
  vary: 0.8,
  lobes: [
    [0.35, 0.1, 0, 0.7, 0.55],
    [-0.3, -0.15, 0.15, 0.64, 0.33],
    [-0.8, 0.25, -0.2, 0.42, 0.12],
  ],
  gapAt: [0.1, 0.5, 0.2],
};
export const FALLBACK = {
  ...LONG,
  lay: undefined,
  face: undefined,
  find: { x: [0.3, 0.62], y: [-0.5, -0.25], d: [6.6, 8.4], oblique: 1.2, climb: 0.3, room: 0.8, ext: [1.4, 0.7] },
};

const CORE = {
  ...LONG,
  ext: [1.8, 1.2, 1.4],
  taper: 0.55,
  lobes: [
    [0.34, 0.1, 0, 0.67, 0.62],
    [-0.3, -0.14, 0.14, 0.62, 0.28],
    [-0.82, 0.22, -0.18, 0.41, 0.1],
  ],
  gapAt: [0.06, 0.52, 0.2],
};
export const SCHOOLS = [
  {
    id: 's1',
    shot: 0,
    shape: 'lens',
    forms: MIX,
    n: 170,
    L: 0.37,
    ext: [1.8, 1.15, 1.3],
    face: 2.84,
    lay: 3.0,
    spread: 0.13,
    taper: 0.25,
    vary: 0.8,
    lobes: [
      [0.2, 0.3, 0, 0.72, 0.5],
      [-0.2, -0.3, 0.15, 0.72, 0.42],
      [-0.65, -0.6, -0.2, 0.4, 0.08],
    ],
    gapAt: [0.4, -0.25, 0.18],
    pts: [
      [0.65, -9.5, -11.07],
      [0.77, -9.11, -9.83],
      [0.45, -8.92, -8.2],
      [0.14, -8.48, -6.47],
      [-1.77, -8.33, -4.44],
    ],
  },
  {
    ...CORE,
    id: 's2',
    shot: 1,
    n: 200,
    face: 0.3,
    lay: 0.2,
    most: 0.35,
    give: 0.4,
    spread: 0.15,
    vary: 0.88,
    flex: 1.25,
    ride: { travel: 1.65, splay: 0.26, stagger: 0.85, jitter: 0.11, front: 3.1, morph: 0.1 },
    pts: [
      [1.82, -9.57, -2.97],
      [0.89, -9.38, -1.6],
      [0.01, -9.15, 0.07],
      [-0.14, -8.88, 1.52],
      [1.06, -9.4, 3],
    ],
  },
  {
    ...CORE,
    id: 's3',
    shot: 2,
    n: 200,
    ext: [1.9, 1.2, 1.4],
    face: undefined,
    lay: undefined,
    ride: { travel: 1.9, px: 200 },
    pts: [
      [-0.63, -9.61, 3.44],
      [0.7, -9.14, 3.54],
      [1.52, -9, 2.78],
      [2.6, -9.15, 1.34],
      [3.93, -9.89, -0.7],
    ],
  },
  {
    ...CORE,
    id: 's4',
    shot: 3,
    n: 190,
    ext: [1.8, 1.12, 1.4],
    face: undefined,
    lay: undefined,
    ride: { travel: 1.75, px: 210 },
    pts: [
      [4.46, -8.8, -5.4],
      [2.52, -9.11, -7.22],
      [0.98, -9.39, -8.81],
      [-0.17, -9.62, -10.17],
      [-0.93, -9.82, -11.29],
    ],
  },
];
