import { VF, MAT } from '../../../core/geo.js';
import { painted, boards, roof, deck } from './maps.js';

const face = (P, ax, sg) => P.N[ax] * sg > 0.4;
const RED = {
  type: 'painted',
  v2: true,
  mean: [0.127, 0.035, 0.029],
  ease: [0.2, 0, 0],
  j0: 0.42,
  relief: 1.0,
  shK: 0.6,
  k: 1.25,
  grain: 1.5,
  line: 0.3,
  maxFoot: 1.3,
  ppm: 88,
  chalkC: [0.19, 0.062, 0.047],
  woodC: [0.13, 0.092, 0.072],
  grp: 0.12,
  own2: 0.06,
  hue: 0.1,
  fadeK: 1.5,
  wear: 1.25,
  wearA: 0.7,
  grey: 0.4,
  scuff: 0.7,
  edge: 0.4,
  tide: 0.3,
  kick: 0.6,
  chkK: 1.0,
  runK: 1.4,
  tallK: 1.5,
  chalk: 0.45,
  damp: 1.2,
};
const TILE = {
  type: 'roof',
  ease: [0.8, 0, 0],
  keepMul: 0.4,
  lichC: [0.36, 0.33, 0.27],
  lich2: [0.38, 0.27, 0.12],
  mossC: [0.085, 0.08, 0.04],
  lichA: 0.45,
  ochre: 0.8,
  skinA: 0.8,
  film: 0.2,
  soft: 0.035,
  drift: 0.7,
  vary: 0.3,
  con: 1.6,
  washK: 0.75,
  crisp: 0.9,
  occ: 1.0,
  tilt: 0.07,
};

const DECK = { type: 'deck', own: true };
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const HEROES = {
  'boathouse-h1': {
    id: 1,
    faces: [],
    own: [
      {
        ...RED,
        when: (P) => P.wall && face(P, 0, 1),
        seed: 41,
        target: [0.132, 0.037, 0.03],
        floor: (x) => (x > 0.7 && x < 4.9 ? 0.26 : 0),
        zones: [
          [0, 1.6, 1.0, 1.6],
          [4.0, 5.2, 0.8, 1.3],
        ],
        greys: [
          [0.2, 0.9, 0.8],
          [3.4, 3.9, 0.7],
          [4.9, 5.5, 0.7],
        ],
        hands: [
          [4.2, 4.9, 0.8, 1.4, 1.1],
          [3.35, 3.8, 0.7, 1.25, 0.9],
          [1.6, 2.2, 0.45, 0.95, 0.8],
        ],
        wet: [
          [1.2, 0.7, 0.7],
          [2.8, 0.5, 0.6],
          [5.2, 0.5, 0.75],
        ],
        runs: [
          [2.7, null, 1.6, 0.9, 2],
          [1.3, null, 1.2, 0.8, 1],
          [4.3, null, 1.0, 0.7, 2],
        ],
        sill: 1.1,
      },
      {
        ...RED,
        when: (P) => P.wall && face(P, 2, -1),
        seed: 42,
        mean: [0.114, 0.03, 0.025],
        target: [0.135, 0.037, 0.03],
        relief: 1.2,
        grp: 0.12,
        own2: 0.06,
        chalk: 0.4,
        damp: 1.0,
        tide: 0.35,
        zones: [
          [0, 1.3, 0.8, 1.2],
          [3.6, 4.5, 0.55, 0.9],
        ],
        greys: [
          [1.0, 1.6, 0.7],
          [4.6, 5.2, 0.6],
        ],
        hands: [[3.6, 4.3, 1.0, 1.6, 1.0]],
        wet: [
          [0.7, 0.6, 0.65],
          [2.9, 0.5, 0.5],
          [4.4, 0.5, 0.55],
        ],
        runs: [
          [1.3, null, 1.2, 0.8, 2],
          [4.7, null, 0.9, 0.7, 1],
        ],
        sill: 0.9,
      },
      {
        ...TILE,
        when: (P) => P.roof && face(P, 2, -1),
        seed: 14,
        mean: [0.224, 0.14, 0.096],
        target: [0.235, 0.128, 0.08],
        st: 1.3,
        clay: [0.34, 0.16, 0.092],
        paleC: [0.36, 0.215, 0.145],
        skinC: [0.095, 0.07, 0.054],
        skin2: [0.13, 0.095, 0.07],
        freshC: [0.4, 0.17, 0.09],
        cover: 0.13,
        low: 0.35,
        lich: 0.2,
        moss: 0.3,
        odd: 0.025,
        wash: [
          [0.28, 0.09, 0.95, 1],
          [0.66, 0.11, 1.05, 1],
          [0.88, 0.06, 0.75, 0.8],
        ],
        zones: [
          [0.6, 0.4, 1.1, 0.9],
          [0.2, 0.3, 0.8, 0.7],
        ],
        patches: [
          [0.45, 0.6, 0.9, 1],
          [0.8, 0.35, 0.7, 0.8],
        ],
        patch: [[0.42, 0.4, 4, 2]],
      },
      {
        ...DECK,
        when: (P) => P.kind === 9,
        seed: 61,
        mean: [0.131, 0.124, 0.109],
        target: [0.14, 0.133, 0.122],
        walk: (u, v) => 1 - ss(0.15, 0.6, Math.hypot((u - 0.45) * 1.1, v - 0.45)),
        rim: (x, y, P) => Math.max(1 - ss(0, 0.45, Math.min(x, P.w - x, y)), 0.8 * (1 - ss(0, 0.3, P.h - y))),
      },
    ],
  },
  'boathouse-h2': {
    id: 1,
    faces: [],
    own: [
      {
        type: 'boards',
        bare: true,
        when: (P) => P.wall && face(P, 2, 1),
        seed: 51,
        mean: [0.049, 0.045, 0.039],
        target: [0.06, 0.051, 0.041],
        ease: [0.5, 0.2, 0.2],
        keepMul: 0.8,
        floor: 0.3,
        head: 2.7,
        chalk: 0.35,
        k: 1.3,
        damp: 1.2,
        wearA: 0.7,
        open: (x) => (x < 3.05 ? 1 : 0.3),
        fix: [
          [3.75, 4.35, 0, 1, [1.15, 1.05, 0.92]],
          [7.6, 8.0, 1.1, 1, [1.12, 1.02, 0.9]],
        ],
        worn: [
          [2.2, 3.1, 0.9, 1.7, 0.8],
          [4.0, 7.5, 0.35, 0.95, 0.8],
          [3.1, 3.8, 0.0, 0.6, 0.7],
          [7.5, 8.3, 0.9, 1.5, 0.6],
        ],
        wet: [
          [2.2, 0.8, 0.6],
          [5.5, 0.9, 0.5],
          [7.8, 0.5, 0.5],
        ],
        runs: [
          [2.0, 2.8, 1.5, 0.9, 2],
          [3.1, 2.8, 1.8, 1.0, 3],
          [6.1, 2.6, 1.2, 0.8, 2],
        ],
      },
      {
        ...TILE,
        when: (P) => P.roof && face(P, 2, 1),
        seed: 17,
        mean: [0.248, 0.147, 0.099],
        target: [0.25, 0.135, 0.085],
        clay: [0.36, 0.165, 0.095],
        paleC: [0.38, 0.22, 0.148],
        skinC: [0.095, 0.07, 0.054],
        skin2: [0.13, 0.095, 0.07],
        freshC: [0.42, 0.18, 0.095],
        cover: 0.14,
        low: 0.32,
        lich: 0.2,
        moss: 0.3,
        odd: 0.025,
        ochre: 0.7,
        wash: [
          [0.55, 0.09, 1.05, 1],
          [0.82, 0.07, 0.9, 0.9],
          [0.2, 0.08, 1.05, 0.8],
        ],
        zones: [
          [0.55, 0.45, 1.3, 0.9],
          [0.85, 0.3, 0.9, 0.8],
        ],
        patches: [
          [0.7, 0.65, 1.0, 1],
          [0.42, 0.3, 0.7, 0.8],
          [0.92, 0.7, 0.6, 0.7],
        ],
        patch: [[0.66, 0.25, 4, 2]],
      },
      {
        ...DECK,
        when: (P) => P.kind === 9 && P.h < 6,
        seed: 62,
        mean: [0.161, 0.151, 0.133],
        target: [0.165, 0.157, 0.144],
      },
      {
        ...DECK,
        when: (P) => P.kind === 9 && P.h > 6,
        seed: 63,
        mean: [0.1, 0.094, 0.082],
        target: [0.105, 0.098, 0.088],
        ppm: 70,
        fresh: 0.04,
        walk: (u, v) => (1 - ss(0.2, 0.7, u)) * ss(0.3, 0.6, v),
        rim: (x, y, P) => 1 - ss(0, 0.6, P.w - x),
      },
    ],
  },
};

export const TUNE = {
  'boathouse-h1': { wall: 1, sat: 1, shade: 101, trim: 1.0, stone: 0.95, glass: 0.8 },
  'boathouse-h2': { wall: 1, sat: 1, shade: 101, trim: 1.0, stone: 0.95, glass: 0.8 },
};

export function plan(P, spec) {
  if (!HEROES[spec.id]) return;
  P.obj = { ...P.obj, lodDist: [50, 150], hero: false };
  if (spec.id === 'boathouse-h1') {
    const H = globalThis.__harbourWx && globalThis.__harbourWx(P, 1).H;
    if (H && H.faces && H.faces.E) {
      Object.assign(H, { k: 0.8, trim: 0.5, relief: 0.6, con: 0.75 });
      H.faces.E = {
        zone: [
          [0.1, 1.5, 0.9, 1.4],
          [4.1, 5.0, 0.6, 1.0],
        ],
        fix: [],
        lap: [],
        wet: [
          [1.2, 0.6, 0.6],
          [5.2, 0.4, 0.6],
        ],
        grey: [
          [0.2, 0.9, 0.8],
          [3.4, 3.9, 0.7],
        ],
        run: [
          [2.7, 1.6, 2, 0.8],
          [1.3, 1.1, 1, 0.7],
        ],
        proud: [
          [0.8, 0.022],
          [4.6, 0.02],
        ],
        sill: [0.9, 0.6],
      };
      H.faces.N = {
        zone: [
          [0.1, 1.3, 0.8, 1.3],
          [3.6, 4.5, 0.6, 1.0],
        ],
        fix: [],
        lap: [],
        wet: [
          [0.7, 0.6, 0.6],
          [4.4, 0.5, 0.5],
        ],
        grey: [[1.0, 1.6, 0.7]],
        run: [
          [1.3, 1.2, 2, 0.8],
          [4.7, 0.9, 1, 0.7],
        ],
      };
    }
  }
}

export function dress(g, name, ctx, maps) {
  const H = HEROES[name];
  if (!H || !H.own) return;
  const V = g.v;
  g.panels.forEach((P, i) => {
    const C = H.own.find((f) => f.when(P));
    if (!C) return;
    const pid = i + 1;
    const M = (C.type === 'roof' ? roof : C.type === 'painted' ? painted : C.type === 'deck' ? deck : boards)(
      g,
      pid,
      P,
      C,
      ctx.sun,
    );
    if (!M) return;
    if (C.type === 'deck')
      for (let k = 0; k < g.nv; k++) {
        const q = k * VF;
        if (V[q + 18] === pid && V[q + 11] === MAT.deck && V[q + 20] === 0) {
          V[q + 11] = MAT.siding;
          V[q + 21] = 0;
        }
      }
    if (C.bare) {
      for (let k = 0; k < g.nv; k++) {
        const q = k * VF;
        if (V[q + 18] === pid && V[q + 11] === MAT.wood && V[q + 20] === 0) V[q + 11] = MAT.siding;
      }
    }
    M.C = C;
    M.P = P;
    M.pid = pid;
    P.heroMap = M;
    maps.push(M);
  });
  if (globalThis.__harbourDeck) globalThis.__harbourDeck(g, ctx, name);
}
