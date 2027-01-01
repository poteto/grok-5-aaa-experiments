import * as Wd from '../layout.js';
const { L, groundH, PROPS } = Wd;
const K = Wd.CORRIDOR || {
  tank: { c: [-4.85, -23.6], size: [1.1, 1.6] },
  staging: { x0: -0.5, x1: 0.3, z0: -26.5, z1: -21, top: 0.85 },
  bench: { x0: -5.5, x1: -4.75, z0: -26.8, z1: -25.2 },
};
export const floorH = groundH;
export const WALL_X = L.x0 + 0.13,
  PIER_X = L.x1 - 0.24;
export const UNDER_SHELF = 0.288;
const H90 = Math.PI / 2,
  rows = [];
let seed = 1870;
const R = (prop, at, yaw = 0, o = {}) => rows.push({ prop, at, yaw, seed: seed++, ...o });
export const LIMB_PROP = {
  prop: 'limbProp',
  id: 'fig-prop',
  off: true,
  at: [-2.9, 2.6],
  yaw: 0.92,
  seed: 1885,
  top: 3.4,
  lr: 0.12,
  slope: 0.15,
  fit: 'fixed',
};
if (L.wz0 < K.bench.z0) {
  const B = K.bench,
    T = K.tank,
    st = K.staging;
  const bz = B.z0 + 0.64;
  R('bench', [L.wx0 + 0.41, 0, bz], H90, { id: 'potting-bench', W: 1.38 });
  const cx = (st.x0 + st.x1) / 2,
    cz = (st.z0 + st.z1) / 2,
    len_ = st.z1 - st.z0;
  R('staging', [cx, st.top, cz], -H90, { L: len_, D: st.x1 - st.x0, keep: false, seed: 1871 });
  if (UNDER_SHELF !== null) R('underStage', [cx, UNDER_SHELF, cz], -H90, { L: len_, keep: false, seed: 1872 });
  R('basket', [st.x0 - 0.55, 2.15, cz - len_ * 0.3], 0.4, { id: 'basket-north', off: false, slot: 20, seed: 1873 });
  R('basket', [st.x0 - 0.5, 2.05, cz + len_ * 0.15], 2.2, {
    id: 'basket-south',
    off: false,
    slot: 5,
    seed: 1874,
    R: 0.22,
    H: 0.2,
    wet: 0.9,
  });
  R('pail', [T.c[0] + T.size[0] / 2 + 0.3, T.c[1] + 0.35], 0.8, { seed: 1881 });
  const ex = K.end?.x ?? -2.6,
    ez = K.end?.z ?? L.wz0;
  R('urn', [ex - 1.66, 0, ez + 0.69], 0, { id: 'urn-door-west', R: 0.28, r: 0.17, lime: 0.6, slot: 31 });
  R('urn', [ex + 1.66, 0, ez + 0.74], 0, { id: 'urn-door-east', R: 0.28, r: 0.146, lime: 0.45, slot: 23 });
  const fx = st.x0 - 0.03;
  R('cluster', [fx, 0, cz - 1.45], 0, {
    id: 'stock-north',
    items: [
      [-0.2, 0, 'fern', 0.138, 'bell', { slot: 28 }],
      [-0.15, 0.39, 'nest', 0.094, 'pan'],
      [-0.12, -0.37, 'impatiens', 0.078, 'collar'],
    ],
  });
  R('cluster', [fx, 0, cz + 0.9], 0, {
    id: 'stock-south',
    items: [
      [-0.17, 0, 'maiden', 0.1, 'roll', { fat: 1.2 }],
      [-0.11, 0.33, 'calathea', 0.07, 'collar'],
    ],
  });
}
const lad = PROPS.find((p) => p.name === 'ladder'),
  tap = PROPS.find((p) => p.name === 'tap');
seed = 1882;
if (lad) R('ladder', [WALL_X, lad.z + 0.3], H90, { maxTop: 3.45 });
R('heating', [PIER_X - 0.11, 0, L.z0 + 0.75], 0, { L: 12.25, id: 'heating-pipes' });
if (tap)
  R('standpipe', [tap.x + 0.04, tap.z], Math.PI, {
    fit: 'fixed',
    hose: [
      [3.72, 5.8],
      [3.42, 5.42],
      [3.04, 5.36],
    ],
  });
seed++;
rows.push(LIMB_PROP);
R('gardenBench', [3.72, -0.1], -H90 - 0.02, { id: 'garden-bench' });
R('can', [3.6, -0.83], 0.25, { id: 'can-landing', seed: 1889, paint: [0.05, 0.085, 0.07] });
seed = 1890;
R('pot', [-1.3, -8.35], 0.3, {
  R: 0.2,
  kind: 'bell',
  socket: true,
  wired: true,
  q: 0.8,
  chips: 2,
  damp: 1,
  age: 1,
  fit: 'tilt',
  sink: 0.01,
});
[
  [2.8, 5.85, 'iron'],
  [3.12, 6.2, 'stake'],
  [3.5, 6.12, 'iron'],
].forEach(([x, z, kind], i) => R('label', [x, z], -1.4 + i * 0.3, { kind, h: 0.3 + i * 0.02 }));
R('planting', [2.86, -2.6], 2.0);
export const PLACEMENTS = rows;
