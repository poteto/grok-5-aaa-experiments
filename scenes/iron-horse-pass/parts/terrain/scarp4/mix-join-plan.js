//
//
//
//
import { WALLS, frameOf } from '../flint-gorge-frame.js';

export const OFF = 14;
export const LINES = {
  //
  jw: [
    [-16.5, 106, -107],
    [-16, 100, -107],
    [-19, 92, -106],
    [-20.5, 82, -105.5],
    [-18.5, 73, -104],
    [-16.5, 65, -102.5],
    [-18, 57, -100.5],
    [-20, 50, -99],
    [-20, 43, -99],
    [-18, 37, -99],
    [-15, 33, -99],
  ],
  //
  je: [
    [80, 17, -110.5],
    [87, 22.5, -110],
    [93, 29.5, -109.5],
    [98, 42, -109.5],
    [98.5, 50, -110.5],
    [96.5, 60, -110.5],
    [94, 70, -110.5],
    [92.5, 80, -110],
    [93.5, 90, -108.5],
    [93, 99, -108],
    [89.5, 107, -108.5],
  ],
};
export function frameLine(L) {
  return L.map((p, i) => {
    const a = L[Math.max(0, i - 2)],
      b = L[Math.min(L.length - 1, i + 2)],
      tx = b[0] - a[0],
      tz = b[1] - a[1],
      l = Math.hypot(tx, tz) || 1;
    return [+(p[0] + (tz / l) * OFF).toFixed(2), +(p[1] - (tx / l) * OFF).toFixed(2)];
  });
}
const up = (name, of, s0, s1, u0) => {
  const W = WALLS.find((w) => w.name === of);
  return { name, up: of, s0, len: s1 - s0, path: W.path, off: W.off, y0: -138, h: 56, u0, v0: 98, reach: 50, far: 60 };
};
export const JWALLS = [
  up('xw', 'west', 4, 32, 4),
  up('xe', 'east', 27, 73, 36),
  { name: 'jw', path: frameLine(LINES.jw), off: OFF, y0: -140, h: 56, u0: 86, v0: 98, reach: 38, far: 48 },
  { name: 'je', path: frameLine(LINES.je), off: OFF, y0: -142, h: 56, u0: 170, v0: 98, reach: 38, far: 48 },
];
/*                             */
export function jframe(W, step = 1) {
  const F = frameOf(W, step);
  if (!W.up) return F;
  const a = Math.round(W.s0 / step),
    n = Math.min(F.n - a, Math.round(W.len / step) + 1),
    c = (A) => A.slice(a, a + n);
  return { n, step, len: (n - 1) * step, X: c(F.X), Z: c(F.Z), NX: c(F.NX), NZ: c(F.NZ) };
}
const hit = { d: 0, y: 0 };
/*                                                                    */
export function lineAt(w, x, z) {
  const L = LINES[w];
  let best = 1e9;
  for (let i = 0; i + 1 < L.length; i++) {
    const a = L[i],
      b = L[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      l = Math.hypot(ex, ez);
    const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[1]) * ez) / (l * l))),
      dx = x - a[0] - ex * t,
      dz = z - a[1] - ez * t,
      d2 = dx * dx + dz * dz;
    if (d2 < best) {
      best = d2;
      hit.d = (dz * ex - dx * ez < 0 ? -1 : 1) * Math.sqrt(d2);
      hit.y = a[2] + (b[2] - a[2]) * t;
    }
  }
  return hit;
}
