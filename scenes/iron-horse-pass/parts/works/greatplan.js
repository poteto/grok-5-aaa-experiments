const used = 32 + 13 + 22 + 11 + 17 + 9.5 + 11,
  k = 122 / used;
const a0 = 60 + 32 * k,
  b0 = a0 + 13 * k,
  a1 = b0 + 22 * k,
  b1 = a1 + 11 * k,
  a2 = b1 + 17 * k,
  b2 = a2 + 9.5 * k;
export const FROZEN = {
  crossing: [-50, 210, 0, 44],
  capBot: -2.0102,
  towers: [
    { len: 12.4, nb: 3, foot: -92.4354, stories: 15, rear: 5.65, fore: 2.4 },
    { len: 16, nb: 3, foot: -93.1993, stories: 16, rear: 5.7, fore: 2.4 },
  ],
  u0: 3.0,
  wFoot: 14.5,
  inset: 0.15,
  rakeF: 1 / 40,
  rakeR: 1 / 16,
  via: [
    { s0: a0, s1: b0, nb: 3, kind: 'arch', feet: [-93.148, -87.5, -81.801, -76.101], stories: 16, depth: 17.66 },
    { s0: a1, s1: b1, nb: 2, kind: 'howe', feet: [-68.358, -59.003, -53.304], stories: 12, depth: 5.4 },
    { s0: a2, s1: b2, nb: 2, kind: 'howe', feet: [-45.321, -39.52, -34.2], stories: 8, depth: 4.99 },
  ],
  viaEnd: 182,
  viaTail: 3.8,
  viaU0: 2.2,
  viaBat: 1 / 7.5,
  viaRake: 1 / 14,
  westGap: 16,
  westDepth: 4.44,
  zones: [
    [-56, -48, 5],
    [-46.88, -44.48, 5.21],
    [-42.56, -40.16, 6.63],
    [-38.24, -35.84, 8.85],
    [-33.92, -31.52, 10.44],
    [-29.6, -27.2, 11.88],
    [-22, 6, 18.5],
  ],
  spring: -24.607,
};
export const zoneAt = (Z, s) => Z?.zones.find((z) => s > z[0] - 0.5 && s < z[1] + 0.5) || null;
export function frozenFor(X0, X1, T0, T1) {
  const c = FROZEN.crossing;
  return Math.abs(X0 - c[0]) + Math.abs(X1 - c[1]) + Math.abs(T0 - c[2]) + Math.abs(T1 - c[3]) < 0.01 ? FROZEN : null;
}
