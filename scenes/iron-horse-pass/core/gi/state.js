//
export const GI = {
  on: true,
  q: 0,
  K: { bounce: 2.0, sky: 0.6, ev: 0, dbg: 0 },
  U: new Float32Array(64 * 4),
  ub: null,
  stats: { patched: {}, missed: [] },
  L: null,
};
//
export const SLOT = { core: [0, 8], world: [8, 8], look: [16, 8], train: [24, 16], near: [40, 12], canopy: [52, 12] };
export const CUTS = [0, 4.5, 7.5, 12.5, 16, 18.5, 22.3, 24.7, 26.8];
export const shotOf = (t) => {
  let i = 0;
  for (let k = 1; k < CUTS.length; k++) if (t >= CUTS[k]) i = k;
  return i;
};
globalThis.__gi = GI;
//
export const QPLAN = [0.3, 0, 0.5, 0.3, 0.3, 0, 0.3, 0, 0];
export const QCOST = [
  [0, 0],
  [0.5, 0.3],
  [1, 0.5],
];
