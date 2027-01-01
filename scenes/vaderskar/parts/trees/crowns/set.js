import { CRISP } from '../carve.js';

const OPEN = { n: 7, pull: 0.22, cut: 0.1, notch: 0.22, shoot: 0.3, nholes: 2, own: 1, cn: 0.9 };
const SLIM = { n: 7, pull: 0.2, cut: 0.1, notch: 0, nholes: 2, tall: 0.75, shoot: 0, own: 1, cn: 0.9 };

const LOOSE = { air: { cell: 0.7, gap: 0.3, left: 0.15, flat: 1.1, deep: 0.5, grow: 0.95, edge: 1 } };
const SET = {
  pine: [
    [
      'coastal',
      'set-shore-pine',
      {
        fine: 1,
        gain: [0.92, 0.9, 0.85],
        carve: { air: { cell: 0.28, gap: 0.24, left: 0.08, flat: 1.3, deep: 0.25, grow: 1.1 } },
      },
    ],
    [
      'spire',
      'set-pine-a',
      { w: 0.27, cr: 0.62, limbs: { keep: 0.85, inter: 1.2, clumpW: 0.9, depth: 2.5, from: 1.2 }, carve: SLIM },
    ],
    [
      'stand',
      'set-pine-b',
      { w: 0.32, limbs: { keep: 0.8, inter: 1.25, clumpW: 1.0, depth: 2.3, from: 1.2 }, carve: SLIM },
    ],
  ],
  birch: [
    ['open', 'set-birch-a', { carve: OPEN }],
    ['clump', 'set-birch-b', { carve: OPEN }],
    ['crowded', 'set-birch-c', { carve: OPEN }],
    ['tl-birch-oval', 'set-birch-d', { carve: OPEN }],
    ['twin', 'set-birch-loose', { carve: LOOSE }],
  ],
  aspen: [
    ['tl-aspen-tall', 'set-aspen-a', { carve: OPEN }],
    ['tl-aspen-tall-2', 'set-aspen-b', { carve: OPEN }],
  ],
  alder: [
    ['tl-alder-cone', 'set-alder-a', { carve: { ...OPEN, n: 5, taper: 0.2 } }],
    ['shore', 'set-alder-b', { carve: OPEN }],
  ],
  rowan: [
    ['open', 'set-rowan-a', { carve: OPEN }],
    ['crowded', 'set-rowan-b', { carve: OPEN }],
    [
      'open',
      'set-rowan-loose',
      { carve: { air: { cell: 0.8, gap: 0.22, left: 0.2, flat: 0.8, deep: 0.6, grow: 1.0, edge: 1 } } },
    ],
  ],
};

export function withSet(G) {
  const list = CRISP && SET[G.species];
  if (!list || G.set) return G;
  const src = new Map(),
    mine = [];
  for (const [from, id, ch] of list) {
    const i = G.variants.findIndex((v) => v.id === from);
    if (i < 0) continue;
    src.set(id, { v: G.variants[i], i });
    mine.push({ ...G.variants[i], ...ch, id, set: 1, scatter: false, role: 'set', seedOf: i });
  }
  const variants = [...G.variants, ...mine];
  return {
    ...G,
    species: G.species,
    set: 1,
    variants,
    growTree(kit, v, seed) {
      const s = v && v.set && src.get(v.id);
      if (!s) return G.growTree(kit, v, seed);
      const { carve, set, scatter, role, seedOf, fine, ...grow } = v;
      const T = G.growTree(
        kit,
        { ...grow, id: s.v.id, role: s.v.role, scatter: s.v.scatter },
        seed - Math.max(0, variants.indexOf(v)) * 17 + s.i * 17,
      );
      T.variant = v.id;
      return T;
    },
  };
}
