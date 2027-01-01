//
import * as V from '../../../world/geo/vast.js';
import { brink, WEST, EAST } from './scarp-alt-ground.js';

const mix = (a, b, t) => a + (b - a) * t;
const EYES = [
  [35, -41, 245],
  [-22, 56, 170],
  [97, 49, 244],
];

export function clearAltTrees(ctx, trees) {
  const P = V.CROSS?.chasm;
  if (!P?.was || !Array.isArray(trees)) return 0;
  const F = P.falls[1],
    AIM = [];
  for (const L of [WEST, EAST])
    for (const [x, z, y] of L)
      if (z < (L === EAST ? 95 : 75)) for (const q of [0.45, 0.8]) AIM.push([x, mix(y, F.y1, q), z + 3]);
  for (const z of [F.z1 + 6, F.z1 + 20]) for (const d of [-12, 0, 12]) AIM.push([V.riverX(z) + d, F.y1 + 2, z]);
  let n = 0,
    cut = 0;
  for (const t of trees) {
    let keep = true;
    if (!t.wall && t.x > -45 && t.x < 130 && t.z > 24 && t.z < 230 && t.y < -90) {
      const r = t.radius || (t.height || 10) * 0.2,
        h = t.height || 10,
        s = brink(t.x, t.z).d;
      const jit = 6 * Math.sin(t.x * 0.21 + t.z * 0.13) + 4 * Math.sin(t.z * 0.37 - t.x * 0.11);
      if (s > -5 + jit * 0.6 && t.z < 160 + 3 * jit) keep = false;
      else if (h > 7 && t.x > -30)
        for (const a of EYES) {
          for (const g of AIM) {
            const dx = g[0] - a[0],
              dz = g[2] - a[2],
              u = ((t.x - a[0]) * dx + (t.z - a[2]) * dz) / (dx * dx + dz * dz);
            if (u < 0 || u > 0.98) continue;
            const ex = a[0] + dx * u - t.x,
              ez = a[2] + dz * u - t.z,
              w = 2 + r;
            if (ex * ex + ez * ez > w * w) continue;
            const y = a[1] + (g[1] - a[1]) * u;
            if (t.y + h > y - 1 && t.y < y + 6) {
              keep = false;
              break;
            }
          }
          if (!keep) break;
        }
    }
    if (keep) trees[n++] = t;
    else cut++;
  }
  trees.length = n;
  console.log(`scarp alt: cleared ${cut} trees`);
  return cut;
}
