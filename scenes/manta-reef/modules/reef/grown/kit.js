import { traceThicket, packThicket, EXT } from '../material/coral/thicket.js';
import { recoverGrowth, RMAX, REACH } from '../material/coral/growth.js';
import { LAYERS } from '../material/coral/relief.js';
export { traceThicket, packThicket, recoverGrowth, RMAX, REACH };
export const ext = () => EXT;

export const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export const s8 = (v) => (v < -1 ? -127 : v > 1 ? 127 : Math.round(v * 127));

export function skin(M, pat, k = 1) {
  M.mat = pat;
  M.uvs = k / (LAYERS[pat] || LAYERS[0])[3];
}

export function tag(M, t) {
  M.mat = (M.mat & 31) | ((t & 7) << 5);
}

export function mode(M, m) {
  M.extra = m;
}

export function youth(M, i, y) {
  M.U[i * 32 + 31] = q8(y);
}
export function radius(M, i, r) {
  M.S[i * 32 + 27] = s8(r / RMAX);
}
export function soft(M, i, v) {
  M.S[i * 32 + 27] = s8(v);
}

export function pack(M, v0, v1, i0, i1, s) {
  packThicket(M, v0, v1, i0, i1, s);
}

export function vis(M, i, v, m = 0) {
  M.H[i * 16 + 9] = (m << 13) | (v >= 0 ? 4096 | Math.round(Math.min(1, v) * 4095) : 0);
}

export function bounds(M, v0, v1 = M.nv) {
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9],
    F = M.F;
  for (let i = v0 * 8; i < v1 * 8; i += 8)
    for (let k = 0; k < 3; k++) {
      const v = F[i + k];
      if (v < b[k]) b[k] = v;
      if (v > b[k + 3]) b[k + 3] = v;
    }
  return b;
}
