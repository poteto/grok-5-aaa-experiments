//
//

export const STEAM = {
  viaduct: { size: 1, dens: 1, bright: 1, shift: 0, life: 1 }, //
  close: { size: 1, dens: 1, bright: 1, shift: 0, life: 1 }, //
  reveal: { size: 1, dens: 1, bright: 1, shift: 0, life: 1 }, //
  run: { size: 1, dens: 1, bright: 1, shift: 0, life: 1 }, //
  entry: { size: 1, dens: 1, bright: 1, shift: 0, life: 1 }, //
  gorge: { size: 1, dens: 1, bright: 1, shift: 0, life: 1 }, //
};

//
//
export const PLACED = [
  ['reveal', 7.45, 0.95, 0.8, 0.0],
  ['reveal', 8.6, 1.08, 1.3, 0.1],
  ['reveal', 9.75, 1.0, 1.0, -0.05],
  ['reveal', 10.95, 1.0, 1.2, 0.1],
  ['run', 12.9, 1.0, 1.0, 0.1],
  ['run', 13.95, 1.1, 1.3, 0.15],
  ['run', 15.0, 0.95, 0.9, 0.0],
  ['entry', 16.25, 1.0, 1.0, 0.0],
  ['entry', 17.3, 1.05, 1.2, 0.0],
];

//
//
//
const B0 = {
  head: 0.9,
  headS: 0.95,
  headL: 0.8,
  body: 0.6,
  str: 1.55,
  strand: 0.5,
  wisp: 0.25,
  size: 0.9,
  tau: 1.0,
  life: 1.0,
  lift: 0.2,
  soft: 0.65,
  lod: 0.3,
  field: 0.8,
  trim: 1,
};
export const SHAPE = {
  close: {
    ...B0,
    head: 0.85,
    headS: 0.9,
    headL: 0.8,
    body: 0.75,
    str: 1.5,
    strand: 0,
    wisp: 0.2,
    lift: 0.12,
    size: 0.95,
    tau: 0.95,
  },
  reveal: { ...B0, size: 0.95, head: 1.05, wisp: 0.22, strand: 0.4, trim: 0.8 },
  run: { ...B0, trim: 0.45, size: 1.1, tau: 1.25, life: 1.0, head: 1.15, lift: 0.3, headS: 1.1 },
  entry: { ...B0, trim: 0.2, size: 1.0, tau: 1.05, life: 1.1, head: 1.2, lift: 0.45, headS: 1.2 },
  gorge: { ...B0, trim: 0.5, size: 1.0, tau: 1.0, head: 0.8, str: 1.9, lift: 0.1 },
};
