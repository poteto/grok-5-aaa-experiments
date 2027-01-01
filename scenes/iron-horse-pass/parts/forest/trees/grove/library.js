import { CHAR } from './gen-char.js';
const L = [];
const DENS = {
  sap: 1.1,
  young: 1.08,
  open: 1.1,
  mid: 1.08,
  stand: 1.06,
  edge: 1.08,
  old: 1.08,
  veteran: 1,
  sparse: 0.85,
  hurt: 1.0,
  flag: 0.95,
  ruler: 1.05,
  under: 1.1,
  bare: 1.05,
};
const LDENS = {
  sap: 1.0,
  young: 0.9,
  open: 0.86,
  mid: 0.85,
  stand: 0.86,
  edge: 0.86,
  old: 0.84,
  veteran: 1,
  sparse: 0.78,
  hurt: 0.8,
  flag: 0.82,
  under: 1.0,
  bare: 0.85,
};
const DIST = { old: 0.9, ruler: 0.8, bare: 0.7, open: 0.5, edge: 0.5, mid: 0.4, stand: 0.3 };
let seed = 101;
const add = (sp, cls, list, o) =>
  list.forEach((v) => {
    seed += 37;
    const c = {};
    for (const n of [].concat(v.char || [])) Object.assign(c, CHAR[n]);
    const D = sp === 'larch' ? LDENS : DENS;
    const e = {
      sp,
      cls,
      seed,
      ...(D[cls] ? { dens: D[cls] } : {}),
      open: +((6.283 + (L.length & 1 ? 0.15 : 3.29) + (((L.length * 0.618) % 1) - 0.5) * 0.6) % 6.283).toFixed(3),
      ...o,
      ...c,
      ...v,
    };
    if (e.size) e.size = +(1 + (e.size - 1) * (sp === 'larch' ? 1.5 : 1.8)).toFixed(3);
    if (sp === 'larch' && v.dens && cls !== 'veteran') e.dens = +(v.dens - 0.08).toFixed(2);
    if ((sp === 'fir' || sp === 'spruce') && DIST[cls] && e.distinct == null) e.distinct = DIST[cls];
    L.push(e);
  });

const HIGH = { pruned: 10, showTrunk: 1, trunk: 1.15, taper: 0.9, vMax: 0.8, tuck: 0.3, skirt: 0.15, lone: 0 };

add('larch', 'sap', [{ name: 'whip' }], { H: 5 });
add('larch', 'young', [{ name: 'vigor', size: 1.05, cr: 0.9, weep: 0.3, sweepUp: 1.3 }], { H: 11 });
add(
  'larch',
  'open',
  [
    { name: 'meadow', seed: 249, size: 1.12, cr: 0.9, dens: 0.96, peak: 0.2, foot: 0.88, lone: 0, waist: 0 },
    { name: 'weeping', size: 1.0, cr: 0.87, weep: 1, hangL: 0.075, hangRoom: 1.3, lift: -0.1, lop: 0.25 },
    { name: 'spire', size: 0.88, cr: 0.9, taper: 1.15, leader: 0.25, sweepUp: 1.3, weep: 0.5, lift: 0.06, windows: 1 },
    { name: 'swept', size: 1.05, cr: 0.86, lop: 0.4, lopHi: 1, lean: 0.05, rag: 0.8, skirt: 0.18 },
  ],
  { H: 20 },
);
add(
  'larch',
  'mid',
  [
    { name: 'grove', size: 1.0, cr: 0.86, lone: 0, seed: 323 },
    { name: 'lean', size: 0.95, cr: 0.84, lop: 0.4, lopHi: 1, taper: 1.1, lean: 0.06, skirt: 0.15 },
    {
      name: 'full',
      size: 1.15,
      cr: 0.89,
      taper: 0.92,
      peak: 0.25,
      dens: 1.0,
      lop: 0.15,
      asym: 0.8,
      waist: 0,
      boughs: 115,
      windows: 1,
    },
    { name: 'airy', size: 1.05, cr: 0.84, dens: 0.84, gaps: 2, air: 1.2, pitch: 0.075, rag: 0.8, windows: 2 },
    {
      name: 'slim',
      seed: 911,
      dens: 1.0,
      boughs: 130,
      size: 0.88,
      cr: 0.87,
      taper: 1.1,
      sweepUp: 1.3,
      weep: 0.5,
      lift: 0.06,
      waist: 0,
      gaps: 1,
      windows: 1,
      rag: 0.4,
    },
    { name: 'weeping', size: 1.02, cr: 0.86, weep: 1, hangL: 0.075, hangRoom: 1.3, lift: -0.1 },
    { name: 'ragged', size: 1.05, cr: 0.85, rag: 1.0, windows: 2, arms: [[0.4, 0.12, 0.35, 1]], wild: 1.1 },
  ],
  { H: 20 },
);
add(
  'larch',
  'stand',
  [
    { name: 'pole', size: 0.95, cr: 0.8 },
    { name: 'high', size: 0.9, cr: 0.75, taper: 0.92, peak: 0.3 },
    { name: 'crowded', size: 1.05, cr: 0.82, strip: 0.5, stripU: [0, 0.6], stripW: 1.7, lop: 0.35 },
    { name: 'wide', size: 1.12, cr: 0.82, taper: 1.1, flare: 0.1 },
  ],
  { H: 22 },
);
add('larch', 'edge', [{ name: 'rim', open: 0.6, cr: 0.88, size: 1.05, skirt: 0.18, lop: 0.4 }], { H: 20 });
add(
  'larch',
  'old',
  [
    { name: 'elder', heavy: 2, heavyL: 1.1, weep: 0.9, hangL: 0.07, size: 1.12, cr: 0.82, dens: 0.94, taper: 0.9 },
    {
      name: 'worn',
      heavy: 1,
      heavyL: 1.1,
      size: 1.08,
      cr: 0.8,
      gnarl: 0.6,
      dens: 0.86,
      taper: 0.88,
      peak: 0.3,
      rag: 1.1,
      windows: 2,
    },
    { name: 'gaunt', size: 0.92, cr: 0.78, dens: 0.82, air: 1.3, pitch: 0.08, gnarl: 0.5, lean: 0.05 },
  ],
  { H: 26 },
);
add(
  'larch',
  'veteran',
  [
    {
      name: 'veteran',
      wr: 0.56,
      ol: 0.28,
      cr: 0.72,
      taper: 0.8,
      peak: 0.35,
      gnarl: 0.9,
      trunk: 2.2,
      sweep: 0.05,
      wob: 0.02,
      weep: 0.8,
      stubs: 12,
      dens: 1.0,
      heavy: 4,
      heavyL: 1.15,
      heavyStep: 0.14,
      boughs: 90,
      wood: 1.8,
      wild: 1.5,
      notch: 3,
      top: 'fork',
      forkAt: 0.6,
      forkW: 0.14,
    },
  ],
  { H: 22 },
);
add('larch', 'sparse', [{ name: 'thin', size: 0.95, cr: 0.82, air: 1.4, pitch: 0.085, shed: 0.3 }], { H: 20 });
add('larch', 'hurt', [{ name: 'stag', top: 'dead', cut: 0.8, cr: 0.8 }], { H: 20 });
add('larch', 'flag', [{ name: 'flag', open: 0.7, windK: 0.5 }], { H: 14 });

add('fir', 'sap', [{ name: 'whip', size: 1.15 }], { H: 5 });
add(
  'fir',
  'young',
  [
    { name: 'vigor', size: 1.15, cr: 0.96, rag: 0.6 },
    { name: 'shaded', size: 1.0, cr: 0.94, lop: 0.35, taper: 1.15, rag: 0.8 },
  ],
  { H: 11 },
);
add(
  'fir',
  'open',
  [
    { name: 'broad', char: 'broad', size: 1.2 },
    { name: 'taper', char: 'skirt', size: 0.95 },
    { name: 'swept', char: 'half', size: 1.0, cr: 0.95 },
    { name: 'steps', char: 'level', size: 1.08, cr: 0.96 },
  ],
  { H: 20 },
);
add(
  'fir',
  'mid',
  [
    { name: 'steps', char: 'plain', size: 1.02, cr: 0.95, lone: 0 },
    { name: 'column', char: 'column', size: 0.82, cr: 0.95 },
    { name: 'full', char: 'broad', size: 1.25 },
    { name: 'half', char: 'half' },
    { name: 'bitten', char: 'bitten', size: 1.02 },
    { name: 'stout', char: 'stout', size: 1.1 },
    { name: 'skirt', char: 'skirt', size: 1.08 },
    { name: 'lean', char: 'lean', size: 0.95 },
    { name: 'ladder', char: 'ladder', dens: 0.92 },
  ],
  { H: 20 },
);
add(
  'fir',
  'stand',
  [
    { name: 'pole', char: 'plain', rag: 1.0, taper: 1.05, size: 0.98, cr: 0.92 },
    { name: 'high', char: 'high' },
    { name: 'stout', char: 'stout', size: 1.2 },
    { name: 'crowded', char: 'half', cr: 0.92 },
    { name: 'needle', char: 'needle', size: 0.78 },
    { name: 'arm', char: 'arm', cr: 0.92 },
  ],
  { H: 22 },
);
add(
  'fir',
  'edge',
  [
    { name: 'rim', char: 'half', open: 0.6, cr: 0.95, size: 1.05 },
    { name: 'ledge', char: 'arm', open: 0.6, cr: 0.95, size: 1.1, skirt: 0.15 },
  ],
  { H: 20 },
);
add(
  'fir',
  'old',
  [
    { name: 'elder', char: 'stout', rag: 1.1, irrK: 1.3 },
    { name: 'regrown', char: 'regrown' },
    { name: 'storey', char: 'storey', size: 1.05 },
  ],
  { H: 26 },
);
add(
  'fir',
  'sparse',
  [
    { name: 'ladder', char: 'ladder', dens: 0.85 },
    { name: 'thin', size: 0.9, taper: 1.2, rag: 1.3, strip: 0.45, stripU: [0.2, 0.6] },
  ],
  { H: 20 },
);
add('fir', 'hurt', [{ name: 'stag', top: 'dead', cut: 0.78, seed: 977, scars: 1, rag: 1, showTrunk: 1 }], { H: 20 });
add(
  'fir',
  'ruler',
  [
    { name: 'tower', seed: 323, ol: 0.18, cr: 0.94, taper: 1.0, vMax: 0.8, tuck: 0.2, spire: 0.04 },
    { name: 'spire', seed: 77, ol: 0.165, cr: 0.92, taper: 1.15, vMax: 0.85, tuck: 0.2, spire: 0.03 },
  ],
  {
    H: 28,
    boughs: 135,
    whorl: 0.3,
    shootL: 0.8,
    thick: 0.65,
    sec: 0.85,
    core: 0.5,
    lenV: 0.85,
    bigK: 0.06,
    reachMax: 1.25,
    crisp: 2.5,
    lone: 0,
    notch: 2,
    skirt: 0.04,
    rag: 0.5,
    body: 0,
  },
);

add('spruce', 'sap', [{ name: 'whip', size: 1.15 }], { H: 5 });
add(
  'spruce',
  'young',
  [
    { name: 'vigor', size: 1.15, cr: 0.96, rag: 0.6 },
    { name: 'shaded', size: 1.0, cr: 0.94, lop: 0.35, taper: 1.15, rag: 0.8 },
  ],
  { H: 11 },
);
add(
  'spruce',
  'open',
  [
    { name: 'broad', char: 'broad', size: 1.2, hang: 1.2 },
    { name: 'taper', char: 'needle', size: 0.85 },
    { name: 'swept', char: 'half', size: 1.0, cr: 0.95 },
    { name: 'droop', char: 'droop', size: 1.08, cr: 0.96 },
  ],
  { H: 20 },
);
add(
  'spruce',
  'mid',
  [
    { name: 'comb', char: 'plain', size: 1.02, cr: 0.95, lone: 0 },
    { name: 'spire', char: 'needle', size: 0.78 },
    { name: 'full', char: 'broad', size: 1.25, taper: 0.92 },
    { name: 'droop', char: 'droop', size: 1.02 },
    { name: 'half', char: 'half' },
    {
      name: 'bitten',
      char: 'bitten',
      size: 1.05,
      bites: [
        [0.4, 0.11, 0.9, 1],
        [0.68, 0.06, 0.7, -1],
      ],
    },
    { name: 'skirt', char: 'skirt', size: 1.1 },
    { name: 'lean', char: 'lean', size: 0.95 },
    { name: 'arm', char: 'arm', size: 1.05 },
  ],
  { H: 20 },
);
add(
  'spruce',
  'stand',
  [
    { name: 'pole', char: 'plain', rag: 1.0, taper: 1.05, size: 0.98, cr: 0.92 },
    { name: 'stout', char: 'stout', size: 1.2 },
    { name: 'crowded', char: 'half', cr: 0.9 },
    { name: 'storey', char: 'storey', cr: 0.92 },
    { name: 'column', char: 'column', size: 0.82, cr: 0.93 },
    { name: 'high', char: 'high' },
  ],
  { H: 22 },
);
add('spruce', 'edge', [{ name: 'rim', char: 'half', open: 0.6, cr: 0.95, size: 1.05 }], { H: 20 });
add(
  'spruce',
  'old',
  [
    { name: 'elder', char: ['droop', 'stout'] },
    { name: 'gaunt', char: 'ladder', dens: 0.92, size: 1.0 },
    { name: 'regrown', char: 'regrown', size: 1.05 },
  ],
  { H: 26 },
);
add('spruce', 'sparse', [{ name: 'thin', char: 'ladder', dens: 0.85 }], { H: 20 });
add(
  'spruce',
  'ruler',
  [
    { name: 'tower', seed: 323, ol: 0.18, cr: 0.94, taper: 1.0, vMax: 0.8, tuck: 0.2, spire: 0.03 },
    { name: 'spire', seed: 77, ol: 0.17, cr: 0.92, taper: 1.15, vMax: 0.85, tuck: 0.2, spire: 0.05 },
  ],
  {
    H: 28,
    boughs: 135,
    whorl: 0.3,
    shootL: 0.8,
    thick: 0.65,
    sec: 0.85,
    core: 0.5,
    lenV: 0.85,
    bigK: 0.06,
    reachMax: 1.25,
    crisp: 2.5,
    lone: 0,
    notch: 2,
    skirt: 0.04,
    rag: 0.5,
    body: 0,
  },
);

const UNDER = { H: 8, cr: 0.97, lift: 0.12, shootL: 0.8, thick: 0.8, lone: 0, stubs: 0, rag: 0.8, flare: 0.08 };
add(
  'fir',
  'under',
  [
    { name: 'spread', ol: 0.27, taper: 1.05 },
    { name: 'shade', ol: 0.25, taper: 0.95, lop: 0.4, lopHi: 1, skirt: 0.15 },
    { name: 'thicket', ol: 0.29, taper: 1.15, rag: 1.1 },
  ],
  UNDER,
);
add(
  'spruce',
  'under',
  [
    { name: 'spread', ol: 0.27, taper: 1.05 },
    { name: 'shade', ol: 0.25, taper: 0.95, lop: 0.4, lopHi: 1, skirt: 0.15 },
    { name: 'thicket', ol: 0.29, taper: 1.15, rag: 1.1 },
  ],
  UNDER,
);

add('pine', 'mid', [{ name: 'arolla', cone: 0.6 }], { H: 14 });

add(
  'snag',
  'snag',
  [
    { name: 'whole', was: 'spruce', keep: 1.1, stubs: 0.25, lean: 0.05, seed: 11 },
    { name: 'snap', was: 'fir', cut: 0.72, keep: 0.8, stubs: 0.5, trunk: 1.1, lean: 0.07, seed: 12 },
    { name: 'worn', was: 'spruce', keep: 0.7, stubs: 0.6, arms: 3, lean: 0.1, seed: 13 },
    { name: 'fork', was: 'fir', fork: 0.5, keep: 0.8, stubs: 0.3, seed: 14 },
    { name: 'stump', was: 'spruce', cut: 0.62, keep: 0.7, stubs: 0.65, trunk: 1.15, arms: 3, lean: 0.06, seed: 15 },
    { name: 'larch', was: 'larch', keep: 0.9, stubs: 0.3, lop: 0.5, lean: 0.08, seed: 16 },
  ],
  { H: 20 },
);

const BARE = { ...HIGH, H: 24, pruned: 12, rag: 1.0, size: 0.92 };
for (const sp of ['fir', 'spruce'])
  add(
    sp,
    'bare',
    [
      { name: 'mast', cr: 0.6 },
      { name: 'rim', cr: 0.64, lop: 0.45, lopHi: 1, skirt: 0.35, lean: 0.03 },
      { name: 'tall', cr: 0.54, size: 0.86, taper: 1.0 },
      { name: 'worn', cr: 0.62, bites: [[0.4, 0.1, 0.85, -1]], arms: [[0.25, 0.12, 0.4, 1]], pruned: 16 },
    ],
    BARE,
  );
add(
  'larch',
  'bare',
  [
    { name: 'mast', cr: 0.6 },
    { name: 'rim', cr: 0.64, lop: 0.4, lopHi: 1, skirt: 0.3 },
  ],
  { ...BARE, grey: 0 },
);
add('spruce', 'hurt', [{ name: 'stag', top: 'dead', cut: 0.78, scars: 1, rag: 1, showTrunk: 1 }], { H: 20 });
add('fir', 'hurt', [{ name: 'snap', top: 'broken', cut: 0.8, scars: 1, rag: 1, showTrunk: 1 }], { H: 20 });

export const LIBRARY = L;
