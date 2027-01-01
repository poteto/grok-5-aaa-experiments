//
//
//
export const DECK = 1.27;
const F = DECK,
  HP = Math.PI / 2;
export const box = (xa, xb, ya, yb, za, zb, o = {}) => ({
  t: 0,
  c: [(xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2],
  h: [(xb - xa) / 2, (yb - ya) / 2, (zb - za) / 2],
  r: 0.035,
  lo: [xa, ya, za],
  hi: [xb, yb, zb],
  ...o,
});
export const cylX = (xa, xb, y, z, r, o = {}) => ({
  t: 1,
  c: [(xa + xb) / 2, y, z],
  h: [(xb - xa) / 2, r, r],
  r: 0.04,
  ax: 0,
  ...o,
});
export const cylY = (x, z, ya, yb, r, o = {}) => ({
  t: 1,
  c: [x, (ya + yb) / 2, z],
  h: [(yb - ya) / 2, r, r],
  r: 0.04,
  rot: [0, HP, 0],
  ax: 1,
  ...o,
});
export const cylZ = (x, y, za, zb, r, o = {}) => ({
  t: 1,
  c: [x, y, (za + zb) / 2],
  h: [(zb - za) / 2, r, r],
  r: 0.04,
  rot: [HP, 0, 0],
  ax: 2,
  ...o,
});
export const blob = (x, y, z, a, b, c, o = {}) => ({ t: 2, c: [x, y, z], h: [a, b, c], r: 0, ...o });
//
export const slab = (x, y, z, a, b, c, rot, o = {}) => ({ t: 0, c: [x, y, z], h: [a, b, c], r: 0.03, rot, ...o });

export const ANCHOR_Y = 1.2,
  ANCHOR_Z = 1.47;

//
const soft = { give: 0.05, r: 0.03 };
//
//
const hard = { give: 0.04, r: 0.025 },
  B = F + 0.28;
export const CRIB = 0.28;
export const REAR = [
  box(-11.35, -9.75, B, 2.0, -0.2, 1.12, { k: 'crate', ...hard }),
  box(-11.0, -9.75, B, 2.45, -1.1, -0.2, { k: 'crate', ...hard }),
  box(-9.73, -8.3, B, 2.5, -1.1, 1.08, { k: 'crate', ...hard }),
  box(-10.6, -9.8, 2.0, 2.8, -0.8, 0.35, { k: 'crate', ...hard }),
  box(-10.95, -10.3, 2.0, 2.4, 0.3, 0.85, { k: 'crate', ...hard }),
  box(-9.7, -8.6, 2.5, 3.15, -0.85, 0.65, { k: 'crate', ...hard }),
  cylX(-10.6, -9.9, 2.9, -0.3, 0.2, { k: 'drum', r: 0.05, give: 0.02 }),
];
//
export const MACHINE = [
  box(-6.0, -3.45, B, 2.1, -1.0, 1.0, { k: 'bed', ...hard }),
  box(-5.95, -4.6, 2.05, 2.65, -0.9, 0.85, { k: 'housing', ...hard }),
  box(-5.5, -4.65, 2.6, 3.2, -0.7, 0.55, { k: 'housing', ...hard }),
  box(-4.6, -3.6, 2.05, 2.45, -0.8, 0.75, { k: 'crate', ...hard }),
];

//
function sacks(xa, xb, top, seed, hw = 1.05) {
  const out = [box(xa + 0.05, xb - 0.05, F, top - 0.55, -hw + 0.08, hw - 0.08, { k: 'core', r: 0.1, give: 0.07 })];
  let s = seed;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let x = xa + 0.4; x < xb - 0.3; x += 0.72)
    for (let z = -hw + 0.3; z < hw - 0.2; z += 0.5) {
      const edge = Math.abs(z) / hw,
        y = top - 0.22 - edge * edge * 0.3 + (R() - 0.5) * 0.12;
      out.push(blob(x + (R() - 0.5) * 0.1, y, z, 0.46, 0.24, 0.32, { give: 0.08, k: 'sack' }));
    }
  for (let x = xa + 0.4; x < xb - 0.3; x += 0.8)
    for (const sg of [-1, 1])
      for (let y = F + 0.2; y < top - 0.6; y += 0.3)
        out.push(blob(x + (R() - 0.5) * 0.2, y, sg * (hw - 0.12), 0.48, 0.2, 0.22, { give: 0.07, k: 'sack' }));
  return out;
}
export const SACKS_A = [
  ...sacks(-10.3, -6.2, 3.05, 11),
  box(-8.9, -7.6, 2.6, 3.4, -0.6, 0.45, { k: 'core', r: 0.12, give: 0.07 }),
];
export const SACKS_B = [
  ...sacks(-5.6, -1.5, 2.75, 29),
  box(-3.6, -2.2, 2.3, 3.2, -0.4, 0.75, { k: 'core', r: 0.1, give: 0.02 }),
];

//
export const CANVAS = {
  duck: [0.118, 0.1, 0.08], //
  olive: [0.11, 0.104, 0.08], //
  pale: [0.17, 0.155, 0.13], //
};
