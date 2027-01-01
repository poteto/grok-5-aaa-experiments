//
//
//
export const EDGE = [
  [-250, 114],
  [-197, 85],
  [-147, 54],
  [-113, 37],
  [-102, 30],
  [-96, 25],
  [-86, 22],
  [-78, 20.5],
  [-68, 18.5],
  [-60, 17.5],
  [-57, 8],
  [-46, 8],
  [-40, 12],
  [-37, 16],
  [-37, 20],
  [-26, 19],
  [-21, 26],
  [-21, 40],
  [-24, 55],
  [-30, 72],
  [-40, 94],
  [-55, 114],
  [-85, 136],
  [-115, 168],
  [-145, 205],
  [-180, 260],
];
const REGION = [...EDGE, [-400, 400], [-400, 180], EDGE[0]];
//
export const EDGE_BAND = 10;

//
export function edgeDist(x, z) {
  let best = 1e18,
    inside = false;
  for (let i = 0; i < REGION.length - 1; i++) {
    const a = REGION[i],
      b = REGION[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1];
    if (a[1] > z !== b[1] > z && x < a[0] + (ex * (z - a[1])) / ez) inside = !inside;
    if (i >= EDGE.length - 1) continue;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)));
    const dx = x - a[0] - ex * t,
      dz = z - a[1] - ez * t,
      d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return (inside ? 1 : -1) * Math.sqrt(best);
}

//
import { wx, wz } from './frame.js';
let TAB = null;
const U0 = -140,
  D0 = -80,
  NU = 270,
  ND = 190;
export function edgeAt(u, d) {
  if (!TAB) {
    TAB = new Float32Array(NU * ND);
    for (let j = 0; j < ND; j++)
      for (let i = 0; i < NU; i++) TAB[j * NU + i] = edgeDist(wx(U0 + i, D0 + j), wz(U0 + i, D0 + j));
  }
  let fi = u - U0,
    fj = d - D0;
  if (fi < 0 || fj < 0 || fi >= NU - 1 || fj >= ND - 1) return edgeDist(wx(u, d), wz(u, d));
  const i = fi | 0,
    j = fj | 0,
    a = fi - i,
    b = fj - j,
    k = j * NU + i;
  return (TAB[k] * (1 - a) + TAB[k + 1] * a) * (1 - b) + (TAB[k + NU] * (1 - a) + TAB[k + NU + 1] * a) * b;
}
//
export const edgeW = (u, d) => {
  const t = (edgeAt(u, d) - 1) / ((u > 4 ? 4 : EDGE_BAND) - 1);
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
};
