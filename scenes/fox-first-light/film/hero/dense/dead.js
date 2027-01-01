import { makeBuild } from './dead-build.js';
import { thinHidden } from './dead-seen.js';

export const on = true;

export const STRENGTH = 1;

const CFG = {
  'short:6': {
    depth: 1.1,
    snowGain: 0.2,
    woodGain: 0.1,
    rag: 1,
    glow: 0.45,
    edge: 0.0048,
    aspect: 1.5,
    fine: 0.7,
    snowEdge: 0.007,
    limb: 0.7,
    bold: 1.4,
    wins: [
      [0.45, 1.5, 0.3, 0.07],
      [0.8, 1.5, 0.25, 0.06],
    ],
    plan: {
      brk: 1,
      gap: 1.0,
      flat: 0.4,
      even: 0.6,
      rise: 0.45,
      hang: 0.6,
      wide: 0.93,
      clump: 0.9,
      chip: 0.75,
      crease: 0.22,
      lens: [
        [0.5, 1.08, 0.0, 1.5, 0.1],
        [0.68, 0.95, 0.28, 1.6, -0.1],
        [1, 0.85, 0.04, 1.35, -0.15],
      ],
    },
  },
  'short:7': {
    depth: 0.95,
    edge: 0.006,
    snowEdge: 0.009,
    solid: 1,
    bold: 1.8,
    tone: 1.0,
    lift: 0,
    limb: 0.8,
    strips: 0,
    stubs: 2,
    sheets: 4,
    bands: 1,
    snowGain: -0.15,
    wins: [
      [0.24, 1.5, 0.26, 0.075],
      [0.6, 1.5, 0.26, 0.07],
    ],
    plan: {
      brk: 0,
      gap: 2.2,
      trim: 0.12,
      rise: 0.15,
      hang: 0.8,
      even: 0.6,
      flat: 0.5,
      chip: 0.7,
      lens: [
        [0.3, 1.15, 0.0, 1.1, 0.15],
        [0.46, 0.95, 0.28, 1.35, -0.1],
        [1, 1.02, 0.04, 1.0, -0.12],
      ],
    },
  },
  'prop:5': {
    depth: 1.1,
    edge: 0.008,
    snowEdge: 0.011,
    solid: 1,
    stubs: 2,
    sheets: 5,
    snowGain: -0.1,
    plan: {
      brk: 0,
      gap: 1.6,
      lens: [
        [0.42, 1.05, 0, 1.1, 0.1],
        [0.84, 1.0, 0.03, 1.0, -0.1],
        [1, 0.95, 0.28, 1.3, 0.1],
      ],
    },
  },
  ':6': {
    depth: 1.1,
    edge: 0.009,
    snowEdge: 0.012,
    solid: 1,
    strips: 3,
    stubs: 3,
    sheets: 8,
    plan: {
      brk: 1,
      gap: 1.3,
      wide: 1.05,
      lens: [
        [0.5, 1.0, 0, 1.05, 0.1],
        [0.64, 0.95, 0.3, 1.35, -0.1],
        [1, 1.05, 0.04, 1.0, -0.12],
      ],
    },
  },
  'snag:short:4': { edge: 0.007, snowEdge: 0.01, solid: 1, strips: 2, stubs: 2, sheets: 5, bands: 3 },
};
const key = (info) => `${info.kind === 'log' ? '' : info.kind + ':'}${info.form}:${info.seed}`;
export const wants = (info) => !!CFG[key(info)];
let cur = null;
export const genOpts = (info) => {
  cur = makeBuild(info, { k: STRENGTH, ...CFG[key(info)] });
  return { deadx: cur };
};
export function source(g, info) {
  const hid = Uint8Array.from({ length: g.material.length }, (_, i) => cur.hidden[i] || 0);
  if (info.seen) {
    const S = info.seen(g, { spread: 4 });
    for (let i = 0; i < hid.length; i++) if (!(S.foot[i] < Infinity) && g.material[i] <= 1) hid[i] = 1;
  }
  g = thinHidden(g, hid, info.kit);
  const sh = info.kit.sunBake(g.positions, g.normals, g.indices, info.sun, { texel: 0.005, reach: 0.25, bias: 0.012 });
  const B = g.grown.B;
  for (let i = 0; i < sh.length; i++) {
    const m = g.material[i];
    B[i * 8 + 7] = m === 6 ? 0 : (1 - sh[i]) * (m === 2 ? (cur.cfg.glow ? 0.2 : 0.4) : 0.7 - 0.25 * (cur.calm[i] || 0));
  }
  g.info = { ...g.info, hoops: cur.snag ? 0.72 : 0.99 };
  return g;
}

export const hierarchy = (g) => {
  const n = g.material.length,
    f = new Float32Array(n),
    B = g.grown.B,
    G = g.grown.G;
  for (let i = 0; i < n; i++)
    f[i] = g.material[i] === 2 ? 0.5 + 0.5 * G[i * 2] : g.material[i] <= 1 ? B[i * 8 + 4] : 0.5;
  return {
    attrError: 0.3,
    attributes: { form: { data: f, weight: 0.015 }, B7: 0.012, aux1: { weight: 0.01, only: 0 } },
  };
};
export { baked } from './dead-baked.js'; // added by bake.mjs
