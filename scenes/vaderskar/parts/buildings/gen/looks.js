const W = (x, o = {}) => ({ x, ...o });
const D = (x, o = {}) => ({ x, kind: 'door', ...o });
const tall = { w: 0.8, h: 1.45, y: 0.45, cols: 2, rows: 3 };
const lit = { curtain: 0.5, room: 1 };
const sheer = { curtain: 1.8, room: 1 };
const plain = { band: false, frieze: false, skirt: false, gutter: false, skylight: false, ladder: false };

export const LOOKS = {
  'cottage-meadow': {
    form: 'simple',
    roofCol: [0.19, 0.125, 0.095],
    roofAge: 0.6,
    win: { w: 0.95, h: 0.95, cols: 2, rows: 2 },
    set: {
      ...plain,
      chim: null,
      upper: [],
      dbl: true,
      bargeW: 0.25,
      trimW: 0.14,
      waves: 1,
      foundKind: 'stone',
      lichen: 0.4,
      doorAt: 0.3,
      doorCol: [0.05, 0.05, 0.05],
      ops: {
        E: [
          W(0.53, { y: 0.85, room: 1, curtain: 1.65 }),
          { x: 0.5, y: 3.25, w: 0.25, h: 0.2, kind: 'vent', trim: { mat: 'trim', col: [0.1, 0.03, 0.02], w: 0.03 } },
        ],
      },
    },
  },
  'shed-meadow': {
    roofCol: [0.22, 0.14, 0.1],
    roofAge: 0.6,
    doorCol: [0.06, 0.05, 0.05],
    set: { monoTurn: 1, monoDoor: 'W', doorAt: 0.3 },
  },
  'house-e3': {
    form: 'simple',
    roofCol: [0.16, 0.1, 0.075],
    roofAge: 0.6,
    eave: 3.05,
    set: {
      ...plain,
      lift: 0.35,
      found: 'concrete',
      foundCol: [0.36, 0.34, 0.3],
      foundAge: 0.6,
      chim: 'render',
      chimAt: 0.25,
      bargeW: 0.24,
      dbl: true,
      upper: [W(0.5, { y: 2.85, w: 0.95, h: 1.05, rows: 2 })],
      ops: { E: [W(0.5, { y: 0.95, w: 1.05, h: 1.15, cols: 2, rows: 2 })] },
    },
  },
  'cottage-e2': {
    form: 'deck',
    roofCol: [0.15, 0.115, 0.09],
    roofAge: 0.75,
    doorCol: [0.08, 0.07, 0.06],
    set: {
      ...plain,
      chim: null,
      doorAt: 0.27,
      frieze: true,
      vary: 1.5,
      lichen: 0.5,
      caseW: 0.12,
      deckO: { w: 4.2, at: 0.4, d: 1.4, rail: false },
      upper: [W(0.5, { y: 2.55, w: 0.5, h: 0.5, cols: 2, rows: 1 })],
      ops: {
        S: [D(0.27, { w: 0.9, style: 'glazed' }), W(0.76, { ...tall, y: 0.35, h: 1.6 })],
        E: [W(0.5, { ...tall, y: 0.7, h: 1.2, ...lit })],
      },
    },
  },
  'cottage-e4': {
    form: 'simple',
    trimMode: 'full',
    roofCol: [0.13, 0.105, 0.088],
    set: {
      ...plain,
      chim: null,
      upper: [],
      doorEnd: 'W',
      ops: {
        S: [
          W(0.28, { y: 1.2, w: 0.75, h: 0.5, cols: 2, rows: 1 }),
          W(0.72, { y: 1.2, w: 0.75, h: 0.5, cols: 2, rows: 1 }),
        ],
      },
    },
  },
  'cottage-east': {
    form: 'simple',
    roofCol: [0.3, 0.17, 0.11],
    roofAge: 0.6,
    set: {
      ...plain,
      chim: null,
      lichen: 0.5,
      doorAt: 0.84,
      upper: [W(0.5, { y: 2.6, w: 0.9, h: 0.9, rows: 2 })],
      ops: { W: [W(0.5)], S: [D(0.84, { style: 'glazed', col: [0.62, 0.6, 0.55] })] },
    },
  },
  'house-main': {
    form: 'simple',
    roofCol: [0.115, 0.036, 0.026],
    roofAge: 0.45,
    doorCol: [0.62, 0.6, 0.55],
    set: {
      ...plain,
      chim: null,
      lichen: 0.05,
      caseW: 0.08,
      upper: [W(0.5, { y: 2.8, w: 0.85, h: 1.05, rows: 2 })],
      doorAt: 0.3,
      ops: {
        S: [
          D(0.3, { w: 1.25, h: 2.0, style: 'glazed' }),
          W(0.71, { y: 0.8, w: 1.15, h: 1.2, cols: 2, rows: 3, ...lit }),
          W(0.3, { y: 2.8, w: 0.9, h: 0.55, cols: 2, rows: 1 }),
          W(0.71, { y: 2.8, w: 0.9, h: 0.55, cols: 2, rows: 1 }),
        ],
        W: [W(0.32, { y: 0.7, w: 0.9, h: 1.4 }), W(0.68, { y: 0.7, w: 0.9, h: 1.4 })],
      },
    },
  },
  'house-main-wing': { roofCol: [0.2, 0.065, 0.035], roofAge: 0.6, set: { upper: [], vary: 1.6 } },
  'shed-point': {
    set: {
      style: 'board',
      upper: [],
      bargeCol: [0.07, 0.065, 0.06],
      bargeW: 0.2,
      dbl: false,
      trimW: 0.12,
      found: 'stone',
      ops: { W: [W(0.46, { y: 0.75, w: 1.2, h: 0.8, cols: 3, rows: 2, curtain: 1.7, room: 1 })] },
    },
  },
  'boathouse-red': {
    form: 'simple',
    roofCol: [0.31, 0.068, 0.052],
    roofAge: 0.7,
    keepDraw: true,
    set: {
      upper: [],
      chim: null,
      doorEnd: 'N',
      foundCol: [0.21, 0.195, 0.17],
      trimCol: [0.46, 0.445, 0.41],
      gateO: { open: 0 },
      foot: { gap: 0.36, max: 1.25, level: 0.3, size: 1.1 },
      gateOpen: false,
      gateDark: false,
      brace: true,
      ops: { E: [], S: [] },
    },
  },
  'house-upper': {
    form: 'simple',
    roofCol: [0.52, 0.11, 0.04],
    roofAge: 0.1,
    set: {
      ...plain,
      chim: null,
      vent: [0.6, 0.4],
      vary: 0.6,
      bargeW: 0.26,
      dbl: true,
      upper: [W(0.5, { y: 3.6, w: 0.7, h: 0.75, rows: 1, cols: 1 })],
      ops: {
        E: [
          W(0.22, { y: 0.9, w: 1.0, h: 1.2, cols: 2, rows: 2 }),
          W(0.6, { y: 0.9, w: 1.0, h: 1.2, cols: 2, rows: 2 }),
        ],
      },
    },
  },
  'house-hill': {
    form: 'simple',
    roofCol: [0.36, 0.15, 0.07],
    set: {
      ...plain,
      chim: null,
      bargeW: 0.25,
      dbl: true,
      trimW: 0.14,
      foundKind: 'stone',
      upper: [W(0.5, { y: 2.8, w: 0.8, h: 0.85 })],
      ops: {
        E: [
          W(0.3, { y: 0.85, w: 1.0, h: 1.15, cols: 2, rows: 2, ...sheer }),
          W(0.7, { y: 0.85, w: 1.0, h: 1.15, cols: 2, rows: 2, ...sheer }),
        ],
        N: [
          W(0.14, { y: 0.6, w: 0.95, h: 1.5, cols: 2, rows: 3, ...sheer }),
          W(0.33, { y: 0.6, w: 0.95, h: 1.5, cols: 2, rows: 3, ...sheer }),
        ],
      },
    },
  },
  'house-cross': {
    form: 'simple',
    roofCol: [0.3, 0.11, 0.05],
    roofAge: 0.5,
    set: {
      trimMode: 'gable',
      bargeCol: [0.06, 0.03, 0.025],
      skylight: false,
      ladder: false,
      chim: 'pipe',
      ops: {
        E: [
          W(0.5, {
            y: 1.0,
            w: 2.6,
            h: 1.2,
            cols: 4,
            rows: 1,
            trim: { mat: 'trim', col: [0.05, 0.05, 0.05], w: 0.08 },
            sash: [0.05, 0.05, 0.05],
          }),
        ],
      },
      upper: [],
    },
  },
  'shed-grey': {
    trimMode: 'full',
    set: { doorEnd: 'E', upper: [], ops: { W: [W(0.5, { y: 0.9, w: 0.8, h: 0.9, cols: 2, rows: 2, ...lit })] } },
  },
  'cottage-north': {
    form: 'endveranda',
    roofCol: [0.4, 0.1, 0.035],
    set: {
      ...plain,
      chim: null,
      bargeW: 0.28,
      dbl: true,
      evD: 1.5,
      ops: { S: [W(0.4, { y: 0.5, w: 1.0, h: 1.4, cols: 2, rows: 2 })] },
    },
  },
  'barn-long': {
    roofCol: [0.2, 0.1, 0.065],
    roofAge: 0.7,
    set: {
      chim: null,
      upper: [],
      trimMode: 'none',
      found: 'stone',
      ops: {
        W: [],
        S: [
          D(0.5, {
            kind: 'gate',
            w: 2.4,
            h: 2.5,
            style: 'plank',
            col: [0.06, 0.035, 0.03],
            mat: 'siding',
            trim: { mat: 'siding', col: [0.07, 0.035, 0.03], w: 0.08 },
          }),
        ],
      },
    },
  },
  'house-big': {
    form: 'simple',
    trimMode: 'full',
    roofCol: [0.3, 0.17, 0.1],
    set: { skylight: false, chim: null, ladder: false },
  },
  'house-harbor': { form: 'simple', set: { chim: null, ladder: false } },
  'cottage-e1': { form: 'simple', roofCol: [0.26, 0.17, 0.12], set: { chim: null } },
  'cottage-lawn': { roofCol: [0.4, 0.13, 0.05] },
  'shed-h4': {
    trimMode: 'full',
    set: {
      chim: null,
      doorEnd: 'E',
      upper: [],
      foot: { kind: 'posts', gap: 0.2, max: 1.2, level: 1, joint: 0 },
      bargeW: 0.24,
      dbl: true,
      ops: {
        S: [W(0.5, { y: 0.85, w: 0.95, h: 1.0, cols: 2, rows: 2, ...lit })],
        W: [W(0.5, { y: 0.95, w: 0.95, h: 1.1, cols: 2, rows: 2, ...sheer })],
      },
    },
  },
  'shed-ne': {
    trimMode: 'full',
    doorCol: [0.1, 0.02, 0.015],
    roofCol: [0.42, 0.12, 0.04],
    roofAge: 0.3,
    set: { doorEnd: 'W' },
  },
  'shed-mid': {
    form: 'simple',
    trimMode: 'full',
    roofCol: [0.17, 0.09, 0.06],
    roofAge: 0.6,
    set: { doorEnd: 'E', upper: [], ops: { W: [W(0.58, { y: 0.8, w: 0.75, h: 0.85, cols: 2, rows: 2, ...lit })] } },
  },
  'boathouse-h1': {
    form: 'deck',
    roofCol: [0.24, 0.125, 0.07],
    roofAge: 0.75,
    set: {
      doorEnd: 'E',
      gateOpen: false,
      gateDark: false,
      gateW: 2.3,
      brace: true,
      lichen: 0.6,
      deckO: { w: 4.2, d: 1.8 },
      foot: { gap: 0.3, max: 0.3, level: 0.6, keepDoors: true, loose: 0, size: 1.3 },
      foundCol: [0.17, 0.158, 0.142],
      gateO: {
        trim: { mat: 'trim', col: [0.5, 0.49, 0.455], w: 0.07, age: 0.75 },
        stile: [0.45, 0.44, 0.41],
        rough: 1,
        open: 0,
      },
    },
  },
  'boathouse-h2': {
    form: 'simple',
    style: 'batten',
    roofCol: [0.27, 0.135, 0.075],
    roofAge: 0.75,
    set: {
      doorEnd: 'S',
      gateOpen: false,
      gateDark: true,
      gateW: 2.4,
      brace: false,
      lichen: 0.6,
      foot: { gap: 0.24, max: 0.25, level: 0.5, keepDoors: true, loose: 0.1, size: 1.3 },
      foundCol: [0.17, 0.158, 0.142],
      gateO: {
        col: [0.045, 0.042, 0.04],
        mat: 'siding',
        trim: { mat: 'trim', col: [0.05, 0.048, 0.046], w: 0.09 },
        rough: 1,
      },
      ops: { E: [W(0.5, { y: 1.0, w: 0.9, h: 0.9, cols: 2, rows: 2 })] },
    },
  },
  'house-hill-wing': {
    roofCol: [0.36, 0.15, 0.07],
    roofAge: 0.35,
    set: {
      ...plain,
      bargeW: 0.22,
      dbl: true,
      trimW: 0.14,
      foundKind: 'stone',
      upper: [],
      ops: {
        S: [W(0.72, { y: 1.05, w: 0.85, h: 0.9, cols: 2, rows: 2, ...sheer })],
        E: [W(0.5, { y: 0.35, w: 1.0, h: 1.7, cols: 2, rows: 3, ...sheer })],
        N: [],
      },
    },
  },
};

const WEATHER = {
  'boathouse-red': 1,
  'shed-point': 1,
  'boathouse-h1': 1,
  'boathouse-h2': 1,
  'shed-h3': 0.9,
  'shed-long': 0.8,
  'shed-h4': 0.8,
  'cottage-meadow': 0.85,
  'shed-meadow': 0.8,
  'house-big': 0.5,
  'house-hill': 0.4,
  'house-hill-wing': 0.4,
  'house-e3': 0.4,
  'cottage-e4': 0.5,
  'house-main': 0.4,
  'house-main-wing': 0.4,
  'shed-mid': 0.6,
  'cottage-north': 0.4,
  'shed-tiny1': 0.6,
  'shed-grey': 0.5,
  'shed-west': 0.6,
};
for (const [id, k] of Object.entries(WEATHER)) {
  const l = LOOKS[id] || (LOOKS[id] = {});
  l.set = { weather: k, ...(l.set || {}) };
}

LOOKS['shed-point'].roofCol = [0.3, 0.13, 0.075];
LOOKS['shed-point'].roofAge = 0.7;
LOOKS['shed-point'].keepDraw = true;
LOOKS['shed-point'].set.foot = { gap: 0.2, max: 0 };
Object.assign(LOOKS['shed-h3'].set, { lodDist: [40, 90], foot: { gap: 0.2, max: 0 } });
LOOKS['shed-long'].roofCol = [0.3, 0.13, 0.07];
LOOKS['shed-h4'].roofCol = [0.28, 0.13, 0.07];
LOOKS['cottage-meadow'].set.foot = { gap: 0.25, max: 0, loose: 0 };
LOOKS['cottage-meadow'].set.lichen = 0.55;

export const NO_DRESS = new Set(['dress-boathouse-red-fish-cleaning', 'fuel-cans', 'dress-shed-mid-wood-cutting']);

export const CAL = { wallGain: [0.98, 1.12, 1.12], roofGain: [1.02, 0.95, 1.0] };

const PAINT = {
  'shed-point': [0.1679, 0.0728, 0.0603],
  'boathouse-red': [0.0997, 0.0164, 0.0101],
  'house-main': [0.0946, 0.0148, 0.0148],
  'shed-mid': [0.0933, 0.0263, 0.0167],
  'shed-grey': [0.118, 0.0215, 0.0165],
  'cottage-east': [0.1617, 0.0511, 0.0343],
  'shed-h4': [0.1771, 0.0252, 0.0153],
  'house-hill': [0.1971, 0.0322, 0.0259],
  'house-e3': [0.1509, 0.0298, 0.0216],
  'cottage-e4': [0.1307, 0.0289, 0.0195],
  'cottage-meadow': [0.1376, 0.0252, 0.0177],
};

export function wallPaint(id, p) {
  if (PAINT[id]) return PAINT[id];
  const c = p.wallCol.map((v, i) => v * CAL.wallGain[i]),
    k = Math.min(p.weather || 0, 1);
  if (p.wk === 'red') {
    const r = c[0] * 0.97,
      [r0, g0, b0] = p.wallCol;
    return [
      r,
      (r * 0.215 * Math.sqrt(g0 / r0 / 0.155)) / (1 + 0.25 * k),
      (r * 0.16 * Math.sqrt(b0 / r0 / 0.095)) / (1 + 0.38 * k),
    ];
  }
  const m = p.wk === 'darkred' ? [1.2, 1.15, 1.3] : p.wk === 'brown' ? [1.3, 1.1, 1.2] : [1, 1, 1];
  return c.map((v, i) => v * m[i]);
}
export const FLAGS = { flagpole2: 'sweden', flagpole4: 'sweden' };

const TONE = {
  'shed-point': [168, 122, 92],
  'cottage-north': [166, 131, 101],
  'house-main': [105, 81, 68],
  'house-main-wing': [137, 105, 88],
  'shed-mid': [158, 140, 122],
  'barn-long': [193, 135, 96],
  'house-harbor': [160, 134, 107],
  'house-harbor-wing': [152, 123, 100],
  'house-cross': [194, 159, 131],
  'house-cross-wing': [138, 122, 104],
  'cottage-lawn': [204, 160, 125],
  'cottage-south': [127, 114, 95],
  'cottage-east': [162, 145, 123],
  'cottage-east-wing': [146, 106, 88],
  'shed-path': [166, 152, 131],
  'boathouse-h1': [128, 119, 102],
  'boathouse-h2': [115, 102, 87],
  'shed-h3': [133, 125, 105],
  'shed-h4': [144, 120, 100],
  'house-upper': [200, 148, 113],
  'house-hill': [164, 135, 109],
  'house-big': [107, 97, 79],
  'shed-long': [156, 126, 103],
  'shed-ne': [170, 145, 124],
  'cottage-e1': [120, 112, 96],
  'cottage-e2': [128, 123, 107],
  'house-e3': [151, 136, 117],
  'cottage-e4': [116, 107, 93],
  'cottage-meadow': [163, 144, 120],
  'shed-meadow': [170, 154, 131],
  'shed-west': [147, 143, 127],
  'shed-sw1': [148, 133, 116],
  'house-sw': [132, 112, 93],
  'house-sw-wing': [137, 122, 99],
  'shed-sw3': [178, 143, 109],
  'shed-sw4': [104, 86, 70],
  'shed-sw5': [150, 126, 99],
  'shed-sw6': [146, 131, 108],
  'house-sw2': [134, 113, 96],
};

export function roofTone(id) {
  const t = TONE[id];
  if (!t) return null;
  const lin = t.map((v) => Math.pow(v / 255, 2.2));
  const l = (lin[0] + lin[1] + lin[2]) / 3;
  const k = 0.72 * Math.pow(l / 0.25, 0.4);
  const c = lin.map((v, i) => Math.max(0.025, (l + (v - l) * 1.8) * k * [1.1, 0.9, 0.8][i]));
  const m = Math.min(1, 0.5 / c[0]);
  return c.map((v) => v * m);
}

export const ROOF_GAIN = {
  'boathouse-red': [1.3, 0.54, 0.56],
  'shed-tiny1': [0.3, 0.24, 0.2],
  'house-upper': [0.82, 0.74, 0.68],
  'house-main': [0.88, 0.98, 0.9],
  'house-main-wing': [0.56, 0.6, 0.44],
  'cottage-north': [0.78, 0.6, 0.56],
  'house-harbor': [0.66, 0.6, 0.78],
  'house-harbor-wing': [0.7, 0.64, 0.8],
  'house-cross-wing': [0.8, 0.58, 0.58],
  'house-cross': [0.7, 0.6, 0.6],
  'shed-mid': [0.3, 0.34, 0.34],
  'shed-grey2': [0.75, 0.55, 0.36],
};

const adj = (id, top = {}, set = {}) => {
  const l = LOOKS[id] || (LOOKS[id] = {});
  Object.assign(l, top);
  l.set = { ...(l.set || {}), ...set };
  return l.set;
};

const blind = (k) => ({ curtain: 3 + k, room: 1 });
const frameC = (col, w = 0.07) => ({ mat: 'trim', col, w });
const darkF = frameC([0.05, 0.03, 0.028], 0.08);
const darkEave = { fascia: { mat: 'trim', col: [0.07, 0.035, 0.028] } };

adj('house-cross', { rise: 1.35 }, { chim: null });
adj(
  'house-cross-wing',
  { eave: 3.2, rise: 1.08 },
  {
    ...plain,
    upper: [],
    bargeCol: [0.045, 0.03, 0.026],
    bargeW: 0.2,
    dbl: false,
    roofO: { fascia: { mat: 'trim', col: [0.045, 0.03, 0.026] } },
    ops: {
      W: [
        W(0.45, {
          y: 2.02,
          w: 3.7,
          h: 1.1,
          cols: 4,
          rows: 1,
          mullion: 0.02,
          trim: darkF,
          sash: [0.1, 0.1, 0.1],
          cap: false,
          apron: false,
          ...blind(0.55),
        }),
      ],
      S: [
        W(0.1, { y: 2.0, w: 0.5, h: 0.85, cols: 1, rows: 1, trim: frameC([0.4, 0.39, 0.37], 0.06), ...blind(0.3) }),
        D(0.6, { col: [0.06, 0.03, 0.025], style: 'plank', trim: darkF }),
      ],
    },
  },
);

adj(
  'shed-mid',
  { move: [0, 0.15], eave: 1.75, rise: 0.62 },
  {
    lift: 0.2,
    D: 2.6,
    L: 3.0,
    bargeW: 0.16,
    dbl: false,
    trimW: 0.09,
    lichen: 0,
    moss: 0,
    ops: {
      W: [
        W(0.5, {
          y: 1.1,
          w: 0.55,
          h: 0.58,
          cols: 1,
          rows: 1,
          trim: frameC([0.62, 0.61, 0.57], 0.1),
          sash: [0.3, 0.29, 0.27],
          room: 1,
          curtain: 0.9,
          light: 1.5,
        }),
      ],
      N: [],
    },
  },
);
adj('shed-grey2', { rise: 0.5 }, { lift: -0.15, bargeCol: [0.07, 0.06, 0.055], bargeW: 0.14, dbl: false, upper: [] });

adj('barn-long', { eave: 3.0, rise: 1.95 });

adj('boathouse-red', { eave: 1.5, rise: 2.2 }, { bargeW: 0.24, dbl: true, gateH: 1.65, vary: 0.55 });

{
  const up = { y: 2.55, w: 0.95, h: 0.65, cols: 2, rows: 1, ...blind(0.38) };
  const S = adj(
    'house-main',
    { eave: 3.72, rise: 1.07 },
    {
      lift: -0.2,
      over: 0.7,
      overG: 0.4,
      doorAt: 0.28,
      roofO: { ...darkEave, ridgeCol: [0.17, 0.1, 0.07] },
      upper: [W(0.5, { y: 2.78, w: 0.85, h: 1.1, rows: 2, ...blind(0.7) })],
    },
  );
  S.ops = {
    ...S.ops,
    S: [
      D(0.28, {
        w: 1.3,
        h: 1.95,
        style: 'glazed',
        full: true,
        leaves: 2,
        rows: 3,
        col: [0.62, 0.58, 0.53],
        curtain: 6.55,
      }),
      W(0.71, { y: 0.85, w: 1.15, h: 1.05, cols: 2, rows: 2, ...blind(0.8) }),
      W(0.28, up),
      W(0.71, { ...up, ...blind(0.85) }),
    ],
    W: [W(0.3, { y: 0.55, w: 0.95, h: 1.3, ...blind(0.5) }), W(0.66, { y: 0.6, w: 0.95, h: 1.4, ...blind(0.25) })],
  };
}
adj(
  'house-main-wing',
  { move: [0.6, 0] },
  {
    L: 8.46,
    roofO: darkEave,
    ops: { S: [0.46, 0.71].map((x) => W(x, { y: 0.45, w: 1.15, h: 1.35, cols: 2, rows: 2, ...blind(0.45) })) },
  },
);

adj(
  'cottage-north',
  { eave: 2.1, rise: 0.72 },
  {
    lift: 0.35,
    evD: 1.9,
    evO: { bal: 0.8, span: 0.7, post: [0.2, 0.17, 0.15] },
    upper: [],
    roofO: darkEave,
    wallO: { trim: null },
    ops: {
      S: [
        W(0.66, {
          y: 0.9,
          w: 1.1,
          h: 1.1,
          cols: 2,
          rows: 2,
          trim: frameC([0.22, 0.22, 0.22], 0.06),
          sash: [0.3, 0.3, 0.3],
          ...blind(0.65),
        }),
      ],
      E: [
        D(0.6, { w: 0.9, h: 1.9, style: 'plank', col: [0.08, 0.025, 0.02], mat: 'siding', trim: darkF, brace: false }),
      ],
    },
  },
);

adj(
  'shed-tiny1',
  { form: 'simple', trimMode: 'full', eave: 2.15, rise: 0.85, move: [-0.7, 0.6] },
  {
    turn: 1,
    L: 2.3,
    D: 1.9,
    lift: -0.25,
    upper: [],
    doorAt: 0.55,
    over: 0.25,
    overG: 0.15,
    frieze: 0.26,
    wallO: { corners: [false, false] },
    trimCol: [0.64, 0.63, 0.59],
    bargeCol: [0.07, 0.065, 0.062],
    bargeW: 0.14,
    dbl: false,
    roofO: { fascia: { mat: 'trim', col: [0.6, 0.59, 0.55] } },
    ops: {
      S: [
        D(0.55, {
          kind: 'gate',
          w: 1.5,
          h: 1.8,
          style: 'plank',
          brace: true,
          col: [0.11, 0.03, 0.025],
          mat: 'siding',
          stile: [0.55, 0.54, 0.5],
          trim: frameC([0.62, 0.61, 0.57], 0.08),
          head: 0.06,
          cap: false,
        }),
      ],
      E: [],
      W: [],
      N: [],
    },
  },
);
adj('shed-grey', { move: [0, -0.4] });
adj('house-harbor', {}, { upper: [] });

LOOKS['house-hill'].set.ops.E = LOOKS['house-hill'].set.ops.E.map((o) => ({ ...o, curtain: 2.0, light: 2.5 }));
LOOKS['shed-h4'].set.ops.W = LOOKS['shed-h4'].set.ops.W.map((o) => ({ ...o, y: 1.15, curtain: 2.0, light: 2 }));

adj('boathouse-h1', { move: [0.3, 0] }, { L: 5.55 });
adj('boathouse-h2', { move: [0.2, -0.15] }, { L: 8.37, D: 5.39 });

const green = [0.045, 0.085, 0.06],
  plankD = { style: 'plank', mat: 'trim', col: green, brace: false };
const pair = (o = {}) => ({ kind: 'gate', w: 1.7, h: 1.95, leaves: 2, ...plankD, ...o });
const darkRoof = { kind: 'seam', col: [0.05, 0.05, 0.05], age: 0.4 };
const sq = { w: 1.0, h: 1.1, cols: 2, rows: 3 };

adj(
  'boathouse-h1',
  {},
  {
    trimMode: 'full',
    ops: {
      E: [W(0.5, { y: 0.85, w: 0.95, h: 1.05, cols: 2, rows: 2, ...blind(0.55) })],
      W: [D(0.5, { style: 'plank', col: [0.05, 0.048, 0.045], mat: 'trim' })],
    },
  },
);

adj(
  'boathouse-h2',
  {},
  {
    trimMode: 'full',
    doorEnd: 'E',
    bargeW: 0.2,
    ops: {
      E: [
        D(0.5, {
          ...plankD,
          w: 1.0,
          h: 2.0,
          mat: 'siding',
          col: [0.1, 0.028, 0.02],
          trim: frameC([0.2, 0.16, 0.14], 0.06),
        }),
      ],
      S: [],
      N: [],
      W: [W(0.5, { y: 1.2, w: 0.8, h: 0.8, cols: 2, rows: 2 })],
    },
    shelter: {
      d: 1.8,
      ridge: -0.3,
      from: 0.36,
      cut: 1.4,
      apron: 1.95,
      floor: 0.04,
      inner: [0.04, 0.034, 0.03],
      ao: 0.45,
      landing: [0.2, 4.185, 5.02],
      landAlongZ: false,
      fascia: { mat: 'wood', col: [0.09, 0.075, 0.065] },
      store: [
        ['boat', 1.6, 1.72, 0.05, { w: 3.5, d: 1.25, h: 0.65 }],
        ['crates', -3.2, 1.35, 0.1, { style: 'wood', tone: 0.55 }],
        ['barrel', -2.2, 1.35, 0, { style: 'wood', tone: 0.6 }],
        ['oars', -1.45, 1.19, 0, { style: 'oars', tone: 0.6 }],
        ['crates', -0.75, 1.4, -0.15, { style: 'wood', w: 1.0, tone: 0.45 }],
        ['net-pile', -2.9, 2.05, 0.2, { w: 1.1, d: 0.8, accent: [0.2, 0.19, 0.17], tone: 0.7 }],
      ],
    },
  },
);

adj(
  'shed-h3',
  {},
  {
    trimMode: 'full',
    form: 'simple',
    doorEnd: 'N',
    noSteps: true,
    upper: [],
    ops: {
      N: [D(0.2, { ...plankD, w: 1.15, h: 1.95 }), W(0.4, { y: 1.15, w: 0.9, h: 0.65, cols: 2, rows: 2 })],
      S: [],
      E: [],
      W: [],
    },
  },
);

adj(
  'shed-long',
  {},
  {
    form: 'simple',
    doorEnd: 'W',
    upper: [],
    ops: { N: [], S: [W(0.5, { y: 1.0, w: 0.8, h: 0.7 })], E: [] },
    adds: [
      {
        kind: 'leanto',
        side: 'E',
        at: 0.62,
        w: 1.8,
        d: 1.6,
        h: 1.95,
        low: 1.7,
        front: [],
        sideOps: [],
        steps: false,
        roof: { over: 0.15 },
      },
    ],
  },
);
adj(
  'house-big',
  {},
  { chim: 'render', chimAt: 0.45, chimZ: -1.4, chimH: 0.45, chimO: { w: 0.65, d: 0.65, col: [0.42, 0.41, 0.39] } },
);

{
  const bw = { y: 0.95, w: 1.0, h: 1.2, cols: 2, rows: 3, room: 1 },
    bd = { ...plankD, w: 1.0, h: 2.1, col: [0.05, 0.075, 0.055] };
  adj(
    'barn-long',
    {},
    {
      trimMode: 'full',
      trimCol: [0.6, 0.59, 0.55],
      bargeW: 0.22,
      noSteps: true,
      upper: [W(0.5, { y: 2.95, w: 1.0, h: 1.1, cols: 2, rows: 3, room: 1 })],
      upperBy: {
        W: [W(0.5, { y: 3.05, w: 0.8, h: 0.85, cols: 2, rows: 2, room: 3, trim: frameC([0.4, 0.39, 0.36], 0.07) })],
      },
      ops: {
        W: [D(0.76, bd)],
        S: [D(0.65, bd), W(0.85, bw)],
        E: [D(0.3, bd), W(0.68, bw)],
        N: [W(0.18, bw), D(0.5, bd), D(0.78, bd)],
      },
    },
  );
}
LOOKS['boathouse-red'].set.ops = {
  ...LOOKS['boathouse-red'].set.ops,
  S: [W(0.5, { y: 0.6, w: 0.7, h: 0.65, cols: 2, rows: 2, ...blind(0.35) })],
};

{
  const S = LOOKS['house-main-wing'].set,
    mw = { y: 0.85, w: 1.0, h: 0.95, cols: 2, rows: 2, ...blind(0.5) };
  adj(
    'house-main-wing',
    {},
    {
      ops: {
        ...S.ops,
        S: [W(0.2, { y: 0.45, w: 1.15, h: 1.35, cols: 2, rows: 2, ...blind(0.45) }), ...S.ops.S],
        N: [W(0.54, mw), W(0.7, mw)],
        W: [W(0.5, { y: 0.85, w: 1.1, h: 1.0, cols: 2, rows: 2 })],
      },
      adds: [
        {
          kind: 'gable',
          side: 'N',
          at: 0.316,
          w: 2.9,
          d: 3.2,
          h: 2.15,
          rise: 1.0,
          door: { style: 'glazed', col: [0.6, 0.59, 0.55], h: 1.95 },
          sideOps: [W(0.55, { y: 0.9, w: 1.3, h: 0.95, cols: 2, rows: 2, room: 1, depth: 2 })],
        },
      ],
    },
  );
}

{
  const hw = { y: 0.8, w: 1.15, h: 1.2, cols: 2, rows: 2, ...blind(0.4) };
  adj(
    'house-harbor',
    {},
    {
      noSteps: true,
      ops: {
        S: [W(0.3, hw), W(0.5, hw), W(0.68, { ...hw, w: 0.8, cols: 1 }), W(0.87, hw)],
        E: [W(0.5, hw)],
        N: [W(0.36, hw)],
      },
      adds: [
        {
          kind: 'leanto',
          side: 'N',
          at: 0.681,
          w: 3.0,
          d: 2.8,
          h: 2.3,
          low: 2.05,
          roof: darkRoof,
          front: [
            D(0.3, { style: 'glazed', col: [0.6, 0.59, 0.55], h: 1.9 }),
            W(0.72, { y: 0.85, w: 0.9, h: 0.95, cols: 2, rows: 2, room: 1, depth: 2 }),
          ],
          sideOps: [W(0.5, { y: 0.85, w: 1.3, h: 0.95, cols: 2, rows: 2, room: 1, depth: 2 })],
        },
        {
          kind: 'dormer',
          side: 'N',
          at: 0.42,
          w: 1.9,
          inset: 0.45,
          h: 0.95,
          rise: 0.55,
          win: { w: 0.9, h: 0.75, cols: 2, rows: 2 },
        },
      ],
    },
  );
  adj(
    'house-harbor-wing',
    {},
    {
      chim: 'brick',
      chimAt: 0.55,
      chimZ: 0,
      chimH: 0.8,
      gutter: false,
      upper: [W(0.5, { y: 2.3, w: 0.75, h: 0.7, cols: 2, rows: 2 })],
      ops: {
        E: [W(0.5, { ...hw, w: 1.0, h: 1.1 })],
        W: [W(0.36, { ...hw, w: 1.0, h: 1.1 })],
        N: [W(0.28, { ...hw, w: 1.0, h: 1.1 })],
        S: [],
      },
    },
  );
}

{
  const lw = { y: 0.9, w: 1.15, h: 1.15, cols: 2, rows: 3 };
  adj(
    'cottage-lawn',
    {},
    {
      form: 'simple',
      trimMode: 'full',
      chim: null,
      gutter: false,
      noSteps: true,
      upper: [W(0.5, { y: 2.75, w: 0.8, h: 0.6, cols: 2, rows: 1 })],
      ops: {
        N: [W(0.27, lw), D(0.5, pair({ w: 1.9, h: 2.05 })), W(0.73, lw)],
        S: [W(0.27, lw), W(0.73, lw)],
        W: [W(0.5, { ...lw, w: 1.0 })],
        E: [W(0.5, { ...lw, w: 1.0 })],
      },
      adds: [{ kind: 'steps', side: 'N', at: 0.5, w: 2.2, landing: 0.8 }],
    },
  );
}

{
  const cw = { y: 0.8, ...sq, w: 1.05, h: 1.2 },
    knee = { y: 2.68, w: 0.9, h: 0.38, cols: 2, rows: 1 };
  adj(
    'cottage-south',
    { eave: 3.25, rise: 2.05 },
    {
      form: 'simple',
      lift: 0.1,
      floors: 1.5,
      foundKind: 'concrete',
      found: 'concrete',
      foundCol: [0.4, 0.39, 0.36],
      foundAge: 0.6,
      chim: 'render',
      chimAt: 0.5,
      chimZ: -0.6,
      chimO: { col: [0.45, 0.44, 0.42] },
      ladder: false,
      gutter: false,
      noSteps: true,
      upper: [W(0.5, { y: 2.95, w: 1.0, h: 1.1, cols: 2, rows: 3 })],
      ops: {
        E: [W(0.5, cw)],
        W: [W(0.5, cw)],
        N: [W(0.27, cw), W(0.27, knee), W(0.72, cw), W(0.72, knee)],
        S: [W(0.72, cw), W(0.72, knee), W(0.13, { ...knee, w: 0.8 })],
      },
      adds: [
        {
          kind: 'leanto',
          side: 'S',
          at: 0.43,
          w: 2.7,
          d: 1.9,
          h: 2.5,
          low: 2.25,
          roof: darkRoof,
          stepKind: 'wood',
          front: [
            D(0.5, { style: 'glazed', col: [0.6, 0.59, 0.55] }),
            W(0.18, { y: 0.9, w: 0.5, h: 1.0, cols: 1, rows: 2 }),
            W(0.82, { y: 0.9, w: 0.5, h: 1.0, cols: 1, rows: 2 }),
          ],
        },
      ],
    },
  );
}

{
  const S = LOOKS['cottage-meadow'].set;
  adj(
    'cottage-meadow',
    {},
    {
      doorAt: 0.5,
      ops: {
        ...S.ops,
        S: [W(0.2), D(0.5, pair({ w: 1.6, h: 1.95, col: [0.05, 0.06, 0.055] })), W(0.8)],
        N: [W(0.75)],
        W: [],
      },
    },
  );
}

export const WALKS = [
  {
    id: 'walk-h2',
    near: 'boathouse-h2',
    x0: 96.79,
    z0: -74.16,
    x1: 91.7,
    z1: -82.07,
    w: 1.2,
    y: 0.72,
    material: 'wood',
    style: 'pile',
    look: {
      deck: 'across',
      tone: [0.72, 0.7],
      age: 0.8,
      warm: 0.03,
      clutter: 0,
      tall: false,
      ladder: false,
      tyres: false,
      rail: false,
      lichen: 0.4,
      vary: 1.1,
    },
  },
];

export const STORED = {
  'boathouse-h2-0': {
    pose: 'cradle',
    wood: true,
    pal: 3,
    bow: -1,
    dbl: false,
    age: 0.8,
    stripe: null,
    clutter: 1,
    oars: false,
    tholes: true,
    tar: 1,
    out: [0.046, 0.04, 0.034],
    grime: [0.05, 0.042, 0.032],
    scuff: 0.5,
    dirt: 0.5,
    inn: [0.066, 0.058, 0.05],
    inTar: 0.5,
    rail: [0.085, 0.08, 0.074],
    seatC: [0.095, 0.09, 0.083],
    support: [0.1, 0.092, 0.083],
  },
};
NO_DRESS.add('dress-boathouse-h2-boathouse-wall');
NO_DRESS.add('dress-boathouse-h2-deck');
