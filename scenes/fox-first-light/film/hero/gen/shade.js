import { sat, sstep, lerp } from './core.js';

export const UV_M = 1.6;

export const LSC = [
  [2, 2],
  [2, 2],
  [2, 2],
  [1, 1],
];
export const CRUST_DEPTH = 0.03,
  WOOD_DEPTH = 0.018;

export const crustMask = (c, order, w = 0.06) =>
  c <= 0.001 ? 0 : c >= 0.999 ? 1 : sstep(-w, w, c * 1.25 - 0.125 - order + 0.0);
export const lossMask = (c, order, w = 0.05) => (c <= 0.001 ? 0 : c >= 0.999 ? 1 : sstep(-w, w, c * 1.2 - 0.1 - order));
