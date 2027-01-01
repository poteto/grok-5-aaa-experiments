export const O = {
  glint: 1.4,
  dens: 0.8,
  size: 0.75,
  cell: 5,
  life: 0.006,
  beta: 0.92,
  patch: 1,
  relief: 1,
  room: 0,
  halo: 1,
  clip: 0.7,
  far: 0.01,
  moved: 0.35,
  bleed: 1,
  crest: 1,
  drift: 1,
  edge: 1,
  reach: 0.05,
  blue: 1,
  rim: 1,
  dbg: 0,
};
export const KEYS = Object.keys(O);
export const ROW0 = 2;
export const ROWS = ROW0 + Math.ceil(KEYS.length / 4);
export const DECL = KEYS.map(
  (k, i) => `fn rs_${k}() -> f32 { return ex_rsnow_data(${ROW0 + (i >> 2)}).${'xyzw'[i & 3]}; }`,
).join('\n');
