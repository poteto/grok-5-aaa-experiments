//
//
export const SX = 128,
  SY = 128,
  BD = 2;
export const BW = SX + 2 * BD,
  BH = 136;
export const BX = 22,
  BY = 26,
  NB = BX * BY;
export const AW = BX * BW,
  AH = BY * BH;
export const CLS = [12, 20, 30, 41, 64, 128]; //
export const T0 = 0.001,
  ASP = 2;
export const NL = 7; //
export const TAB = 16384,
  PROBE = 8,
  TW = 128;
export const FADE0 = 5.3,
  FADE1 = 6.3; //
export const FAC0 = 0.4; //
export const LB = -0.2; //
export const BL0 = 0.25,
  BL1 = 0.75; //
export const keyOf = (m, f, l, x, y) => ((((m * 4 + f) * 8 + l) * 256 + x) * 32 + y) >>> 0;
export const hashOf = (k) => {
  let h = Math.imul(k ^ (k >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b | 0);
  return ((h ^ (h >>> 16)) >>> 0) & (TAB - 1);
};
