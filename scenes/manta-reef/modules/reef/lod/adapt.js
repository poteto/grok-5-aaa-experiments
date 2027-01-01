import * as KS from '../clod/select.js';

export function select(H, view, out, res, w) {
  return KS.select(H, view, out, res, w);
}

export const reach = (band) => 1;

export function wanted(H, view, fn) {
  return KS.wanted(H, view, fn);
}
