import * as fol from '../../world/focus/foliage/ext.js';
import * as srf from '../../world/focus/surfaces/ext.js';
export const WGSL = fol.WGSL + '\n' + srf.WGSL;

export function bindings(device) {
  return [...fol.bindings(device), ...srf.bindings(device)];
}

export function write(put, r, cam, t) {
  fol.write(put, r, cam, t);
  srf.write((k, v) => put(4 + k, v), r, cam, t);
}
