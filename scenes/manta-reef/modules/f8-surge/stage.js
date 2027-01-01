export const K = {
  on: 1,
  flow: 1,
  sway: 1,
  growth: 1,
  fish: 1,
  host: 1,
  ride: 1,
  gain: 0.62,
  sat: 1.1,
  glow: 0.9,
  water: 0.1,
  form: 0.7,
  fan: 0.95,
};

export const AMP = 1;

export const AXIS = [Math.cos(0.14), Math.sin(0.14)];

export const DRIVE = [
  [-12, 0],
  [-10.6, 0.9],
  [-9.2, 0],
  [-7.8, -1.0],
  [-6.4, 0],
  [-4.9, 1.1],
  [-3.5, 0],
  [-2.2, -0.95],
  [-1.0, 0],
  [0.5, 1.0],
  [1.0, 0.95],
  [2.0, 0],
  [3.6, -1.4],
  [4.2, -1.36],
  [5.4, 0],
  [6.1, 0.7],
  [6.6, 0.58],
  [7.4, 1.05],
  [7.9, 1.0],
  [8.8, 0],
  [10.1, -1.05],
  [10.6, -1.0],
  [11.6, 0],
  [13.4, 1.4],
  [13.7, 1.36],
  [14.5, 0],
  [15.5, -1.25],
  [15.8, -1.2],
  [16.7, 0],
  [18.0, 1.2],
  [18.6, 1.15],
  [20.5, 0],
];

export const DRIVE3 = [
  [8.6, 0],
  [10.2, 1.0],
  [11.8, 0],
  [13.4, -1.1],
  [15.0, 0],
  [16.9, 1.0],
  [18.5, 0],
  [20.0, -1.1],
  [20.4, -1.05],
  [21.7, 0],
  [23.5, 1.4],
  [24.1, 1.36],
  [25.3, 0],
  [26.6, -1.2],
  [27.2, -1.15],
  [28.6, 0],
  [30.1, 1.0],
  [31.6, 0],
];

export const DRIVE4 = [
  [18, 0],
  [19.6, -1.0],
  [21.2, 0],
  [22.8, 1.1],
  [24.4, 0],
  [26.0, -1.0],
  [27.0, 0],
  [28.0, 1.0],
  [28.4, 0.95],
  [29.5, 0],
  [31.3, -1.4],
  [32.0, -1.36],
  [33.3, 0],
  [34.8, 1.2],
  [35.4, 1.15],
  [36.8, 0],
  [38.3, -1.0],
  [39.5, 0],
];

export const GRID = { o: [-12, -16, -20], h: 0.6, n: [47, 22, 50] };
export const GRID3 = { o: [-14.4, -16, -16.4], h: 0.6, n: [52, 22, 54] };
export const GRID4 = { o: [-14.4, -16, -26], h: 0.6, n: [52, 22, 54] };
export const SIM = {
  seed: 11,
  current: 0,
  sweep: 0.5,
  gain: 1.08,
  hold: 4,
  shape: 0.6,
  cap: 0.3,
  spin: 0.7,
  stir: 0.35,
  aside: 0.6,
  rise: 0.4,
  heave: 0.15,
  cross: 0.08,
  loop: 0.22,
  lead: 1.0,
};

export const FOCUS = [
  [10.3, -12.0],
  [9.6, -8.6],
  [8.6, -5.6],
  [9.2, -2.2],
  [-5.4, -4.6],
  [-6.2, 0.2],
  [-1.2, -12.0],
];
export const FOCUS3 = [
  [-6.5, 0.6],
  [-5.8, -2.6],
  [-4.5, 4.0],
  [9.4, -3.0],
  [7.2, -0.6],
  [9.0, 2.0],
  [6.5, -4.0],
];
export const FOCUS4 = [
  [9.4, -3.0],
  [10.3, -7.3],
  [9.6, -11.6],
  [12.0, -15.0],
  [-2.6, -16.2],
  [-0.9, -11.2],
  [-6.5, -13.0],
  [-4.0, -20.0],
];

export const BEND = {
  px: 120,
  lo: 68,
  hi: 78,
  gain: 1,
  own: 0.45,
  rate: 65,
  ease: 50,
  even: 0.8,
  f: 1.05,
  emph: 0.3,
  order: 0.35,
  lag: -0.1,
  carry: 0.15,
  smooth: 4,
  lags: 0.5,
  couple: 0.15,
  spread: 0.8,
  reach: 1.0,
  limbOwn: 1.3,
  stalk: 0.4,
  limbFit: 1.03,
  lift: 0.25,
  cross: 0.6,
  across: 0.75,
  fanAcross: 1,
  base: 0.85,
  fanRate: 0.95,
  shared: 0.75,
  fanLimb: 0.4,
  trail: 1.1,
  crownTrail: 0.55,
  tipK: 0.2,
};

export const SHOTS = [
  { id: 'c1', t0: 0, t1: 9, len: 9, axis: AXIS, fish: 1.6, hold: 4.5, push: 3.9, grow: { holds: [] } },
  {
    id: 'c2',
    calm: { 'west-crest': 0.1, 'west-late': 0.3 },
    t0: 9,
    t1: 17.5,
    len: 8.5,
    axis: AXIS,
    fish: 1.6,
    hold: 4.25,
    push: 13.7,
    grow: { holds: [] },
  },
  {
    id: 'c3',
    specks: 1.2,
    leg: 23.0,
    calm: { 'west-crest': 0, 'west-late': 0, 'south-crown:1': 0.2 },
    stagger: { 'south-crown': [-0.15, 0.25, -0.3, 0.1, 0.3] },
    maxSwing: { 'south-crown': 76 },
    bend: { spread: 1.0, order: 0.45, fanLag: 0.45 },
    t0: 17.5,
    t1: 27,
    len: 9.5,
    axis: AXIS,
    fish: 1.6,
    hold: 6.3,
    push: 23.8,
    drive: DRIVE3,
    grid: GRID3,
    focus: FOCUS3,
    probe: [-4, -8],
    grow: { holds: [] },
  },
  {
    id: 'c4',
    leg: 30.5,
    drop: ['west-early', 'south-foot:0'],
    calm: { 'south-foot': 0.4 },
    bend: { lo: 72, hi: 80, px: 130 },
    t0: 27,
    t1: 36,
    len: 9,
    axis: AXIS,
    fish: 1.6,
    hold: 4.5,
    push: 31.6,
    sim: { gain: 1.18, loop: 0.19 },
    drive: DRIVE4,
    grid: GRID4,
    focus: FOCUS4,
    probe: [-4, -18],
    grow: { holds: [] },
  },
];

export const MORE = [
  {
    name: 'c3-open',
    only: ['c3'],
    at: [-5.0, 2.4],
    eye: [1.5, 11],
    full: 1,
    lean: 0.06,
    reach: 0.4,
    pal: ['ochre', 'tan', 'brown'],
    m: [
      ['fan', 0, 0, 2.2, { slant: -0.45, layers: 3, shape: 3, pal: 'rust2' }],
      ['bush', -1.3, -0.6, 2.0],
      ['bush', 0.9, 0.8, 1.9, { crowns: 2 }],
      ['fan', -0.9, 1.0, 1.9, { slant: 0.5, shape: 6, pal: 'ochre2' }],
    ],
  },
  {
    name: 'c3-near',
    only: ['c3'],
    at: [8.6, 2.0],
    eye: [4.8, 9.5],
    full: -1,
    lean: -0.05,
    reach: 0.3,
    calm: 0.2,
    pal: ['tan', 'ochre', 'brown'],
    m: [
      ['fan', 0, 0, 1.7, { slant: 0.45, layers: 3, shape: 2, pal: 'ochre2' }],
      ['bush', 0, 0, 1.5, { at: [9.2, 1.2], crowns: 2 }],
    ],
  },
  {
    name: 'c3-low',
    only: ['c3'],
    at: [-4.3, -2.8],
    eye: [5, 9],
    full: 1,
    reach: 0.35,
    lift: 1,
    pal: ['rust', 'ochre', 'tan'],
    m: [
      ['fan', 0, 0, 2.2, { slant: -0.45, layers: 3, shape: 0, pal: 'ochre2', dy: 0.2 }],
      ['bush', 1.4, 0.2, 2.2, { dy: 0.3 }],
      ['bush', -1.2, -0.5, 2.0, { crowns: 2 }],
      ['fan', 0, 0, 2.1, { at: [-4.0, -4.6], slant: 0.5, shape: 5, pal: 'rust2' }],
    ],
  },
  {
    name: 'c4-late',
    only: ['c4'],
    at: [-5.2, -9.4],
    eye: [-1.0, -2.5],
    full: 1,
    lean: 0.05,
    reach: 0.3,
    calm: 0.15,
    pal: ['ochre', 'tan', 'brown'],
    m: [
      ['fan', 0, 0, 2.1, { at: [-5.2, -9.4], slant: -0.45, layers: 3, shape: 2, pal: 'ochre2', calm: 0.25 }],
      ['bush', 0, 0, 2.0, { at: [-4.0, -9.8] }],
      ['fan', 0, 0, 2.1, { at: [-5.6, -11.0], slant: 0.5, shape: 3, pal: 'umber2', body: 1, calm: 0 }],
      ['fan', 0, 0, 1.9, { at: [-3.0, -9.9], slant: 0.45, shape: 6, pal: 'rust2', calm: 0.25 }],
    ],
  },
  {
    name: 'c4-west',
    only: ['c4'],
    at: [-6.6, -16.2],
    eye: [1.5, -1],
    full: 1,
    reach: 0.4,
    pal: ['rust', 'ochre', 'tan'],
    m: [
      ['fan', 0, 0, 2.2, { slant: -0.45, layers: 3, shape: 7, pal: 'rust2' }],
      ['bush', 0, 0, 2.1, { at: [-6.8, -14.2] }],
    ],
  },
  {
    name: 'c4-east',
    only: ['c4'],
    at: [8.0, -7.8],
    eye: [2, 0],
    full: -1,
    reach: 0.3,
    lift: 0.9,
    pal: ['tan', 'ochre', 'brown'],
    m: [
      ['fan', 0, 0, 1.9, { at: [8.0, -7.8], slant: 0.45, layers: 3, shape: 5, pal: 'ochre2' }],
      ['bush', 0, 0, 1.9, { at: [10.1, -9.2] }],
      ['fan', 0, 0, 2.0, { at: [11.5, -11.6], slant: -0.5, shape: 1, pal: 'rust2' }],
    ],
  },
  {
    name: 'c4-mound',
    only: ['c4'],
    at: [4.3, -13.0],
    eye: [1, -1.5],
    full: -1,
    reach: 0.3,
    lift: 0.9,
    pal: ['ochre', 'brown', 'tan'],
    m: [
      ['fan', 0, 0, 1.9, { at: [4.3, -13.0], slant: 0.45, layers: 3, shape: 4, pal: 'rust2' }],
      ['bush', 0, 0, 1.7, { at: [3.6, -12.2], crowns: 2 }],
      ['bush', 0, 0, 1.9, { at: [5.0, -14.2] }],
    ],
  },
];

export const shotAt = (t) => {
  for (let i = 0; i < SHOTS.length; i++) if (t >= SHOTS[i].t0 - 1e-6 && t < SHOTS[i].t1) return i;
  return -1;
};

const VARY = {
  'c3-open': [
    { wide: 1.3 },
    { trim: [0, 0, 0, 0.86], wide: 1.35, pal: 'rose', pal2: 'brick' },
    { trim: [0.2, 0, 0, 1.08], wide: 0.9, pal: 'straw', lean: 0.12 },
    { trim: [0, 0, 0, 0.85], wide: 0.95, pal: 'straw2' },
  ],
  'c3-near': [
    { wide: 1.0, pal: 'rose2' },
    { trim: [0, 0, 0, 0.85], wide: 1.4, pal: 'moss', pal2: 'straw', lean: -0.15 },
  ],
  'c3-low': [
    { wide: 1.05 },
    { trim: [0.2, 0, 0, 0.88], wide: 1.35, pal: 'brick', pal2: 'rose', lean: 0.15 },
    { trim: [0, 0, 0, 1.05], wide: 0.85, pal: 'straw', lean: -0.12 },
    { trim: [0, 0, 0, 0.92], wide: 1.35, pal: 'rose2' },
  ],
  'c4-late': [
    { wide: 1.25, pal: 'straw2' },
    { trim: [0, 0, 0, 0.95], wide: 1.4, pal: 'rose', pal2: 'tan', lean: 0.15 },
    { trim: [0, 0, 0, 1.05], wide: 0.95 },
    { trim: [0.2, 0, 0, 0.88], wide: 1.35, pal: 'rust2', lean: 0.12 },
  ],
  'c4-west': [{ pal: 'rose2' }, { trim: [0, 0, 0, 0.85], wide: 1.4, pal: 'moss', pal2: 'straw', lean: 0.15 }],
  'c4-east': [
    { wide: 1.35 },
    { trim: [0, 0, 0, 1.1], wide: 0.88, pal: 'straw', pal2: 'ochre', lean: -0.12 },
    { trim: [0, 0, 0, 0.92], wide: 1.3, pal: 'rose2' },
  ],
  'c4-mound': [
    { wide: 1.3, pal: 'rose2' },
    { trim: [-0.2, 0, 0, 0.85], wide: 1.4, pal: 'moss', pal2: 'olive', lean: -0.18 },
    { trim: [0, 0, 0, 1.08], wide: 0.9, pal: 'straw', pal2: 'tan', lean: 0.1 },
  ],
};
for (const S of MORE) {
  const V = VARY[S.name];
  if (!V) continue;
  S.vary = 1;
  S.m = S.m.map(([k, x, z, h, o = {}], i) => [k, x, z, h, { ...o, ...V[i] }]);
}

const VARY0 = {
  'south-crown': [null, { pal2: 'straw' }, null, { pal: 'moss', wide: 1.3 }, { pal: 'brick' }],
  'south-foot': [{ pal: 'rose', pal2: 'brick', wide: 1.3 }, { pal: 'straw2' }, { pal: 'moss' }],
  'west-early': [null, { pal2: 'rose' }, null, { pal: 'moss', wide: 1.35 }],
  'west-crest': [null, { pal2: 'straw' }, { pal: 'brick', wide: 1.3 }],
  'left-shoulder': [null, { pal2: 'straw' }, null, { pal: 'rose', wide: 1.3 }, null],
  'left-front': [null, { pal2: 'brick' }, { pal: 'moss', wide: 1.3 }, null],
  'right-crest': [null, { pal2: 'straw' }, null, { pal: 'rose' }],
};
export const varyStands = (L) =>
  L.map((S) =>
    VARY0[S.name]
      ? { ...S, m: S.m.map(([k, x, z, h, o = {}], i) => [k, x, z, h, { ...o, ...(VARY0[S.name][i] || {}) }]) }
      : S,
  );
