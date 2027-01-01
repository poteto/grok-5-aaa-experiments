export const WGSL = '';
export function bindings(device) {
  return [];
}
export function write(put, r, cam, t) {
  put(0, [r.crtTight || 0, 0, 0, 0]);
}
