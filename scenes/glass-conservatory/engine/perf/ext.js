import * as A from '../../world/focus/engine/ext.js';
import * as B from '../../world/focus/light/ext.js';
export const WGSL = A.WGSL + '\n' + B.WGSL;
export function bindings(device) {
  return [...A.bindings(device), ...B.bindings(device)];
}
export function write(put, r, cam, t) {
  A.write(put, r, cam, t);
  B.write((k, v) => put(4 + k, v), r, cam, t);
}
