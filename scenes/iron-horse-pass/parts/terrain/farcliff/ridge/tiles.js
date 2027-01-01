import { noiseTile } from '../../range/grid.js';
let TILES = null;
export function tiles() {
  if (!TILES)
    TILES = {
      a: noiseTile(11, 256, 4, 5, 0.55).a,
      b: noiseTile(12, 256, 16, 4, 0.6).a,
      c: noiseTile(13, 256, 64, 2, 0.6).a,
      s: noiseTile(14, 256, 32, 3, 0.55, 8).a,
      s2: noiseTile(15, 256, 8, 3, 0.5, 4).a,
    };
  return TILES;
}
export function tb(T, x, y) {
  const fx = Math.floor(x),
    fy = Math.floor(y),
    u = x - fx,
    v = y - fy,
    i = fx & 255,
    j = (fy & 255) * 256,
    i1 = (i + 1) & 255,
    j1 = ((fy + 1) & 255) * 256;
  const p = T[j + i] + (T[j + i1] - T[j + i]) * u,
    q = T[j1 + i] + (T[j1 + i1] - T[j1 + i]) * u;
  return p + (q - p) * v;
}
