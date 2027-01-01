import * as m0 from './plants-figform.js';
import * as m1 from './plants-palmmech.js';
import * as m2 from './plants-fernlace.js';
import * as m3 from './plants-aroidmech.js';
import * as m4 from './plants-paddleA.js';
import * as m5 from './plants-climbform.js';
import * as m6 from './plants-bloomB.js';
import * as m7 from './plants-underA.js';
import * as m8 from './plants-waterA.js';
import * as m9 from './plants-epiA.js';
import * as LAYOUT from './plants-laybaked.js';
export { LAYOUT };
import * as DRESS2 from './plants-dress2.js';
export { DRESS2 };
import * as SITEMOD from './plants-sites.js';
export { SITEMOD };
export const MODULES = [
  ['figform', m0],
  ['palmmech', m1],
  ['fernlace', m2],
  ['aroidmech', m3],
  ['paddleA', m4],
  ['climbform', m5],
  ['bloomB', m6],
  ['underA', m7],
  ['waterA', m8],
  ['epiA', m9],
];
export const CFG = {
  layout: 'laybaked',
  pick: {
    fig: 'figform',
    palm: 'palmmech',
    treefern: 'fernlace',
    fern: 'fernlace',
    aroid: 'aroidmech',
    broad: 'paddleA',
    climb: 'climbform',
    flower: 'bloomB',
    under: 'underA',
    cover: 'underA',
    water: 'waterA',
    epi: 'epiA',
  },
  budget: 3400000,
  dress: { care: { treefern: 0.7 } },
  fin: { tone: 0.97, red: 0.95, fore: 0.4, ao: 0, desat: 0.08, drift: 0.7, vary: 0.2, flutter: 0.35, petal: 1 },
  per: { fanpalm: 12, strelitzia: 10, begonia: 12 },
  stamp: 2.2,
  fit: {
    grade: 1,
    target: 3300000,
    caps: { fig: 560000 },
    k: { flower: 1.2, fern: 1.05, aroid: 1.25, broad: 1.3, marginal: 1.5, treefern: 1.1 },
    min: { aroid: 0.4, broad: 0.4, marginal: 0.45, lyrata: 0.5 },
    peak: 0.85,
  },
  site: 'sites',
  perFlower: 3,
  tag: 1,
  stampQ: 0.5,
  stampK: 0.85,
  epiBudget: 200000,
  cond: {
    swap: { canna: 'clivia' },
    care: { treefern: 0.9, fern: 0.6, aroid: 0.8, palm: 0.7, broad: 0.7 },
    stressMax: 0.35,
  },
  occl: { k: 1, lo: 0.74, crowd: 0.15, bark: 1 },
  noStamp: ['areca', 'fanpalm', 'colocasia'],
  blooms: { n: 5, mix: ['lantana', 'clivia', 'lantana', 'impatiens', 'lantana'] },
  vined: ['ficus2', 'kentia'],
  fold: 2,
  detail: {},
  kin: { fern: 1, calathea: 1 },
  dress2: 1,
  tend: {
    lens: 0.6,
    comp: {},
    air: [
      [[1.01, 2.92, 0.73], [0.42, 6.17, -10.81], 0.9],
      [[-0.41, 3.04, 1.02], [-3.84, 6.51, -9.95], 0.8],
    ],
    overhead: [[-1.3, 5.2, -0.6, 1.4]],
    cut: 1,
    gapK: 0.6,
    shift: 0.8,
    gapLo: 3.4,
    spot: [
      [-2.4, 0.4, -1.2, 0.7],
      [0.4, 0.6, -5, 0.7],
    ],
    thinCap: 1,
    drift: [0.6, 0.16],
    back: 0.5,
    room: 0.8,
    boost: { broad: 1.6, aroid: 1.2 },
    wing: [0.6, 0.18],
  },
  bed: { passes: [{ fine: { forms: [4, 5, 1, 2], formAt: 7 } }, {}, { edges: 0 }] },
};
