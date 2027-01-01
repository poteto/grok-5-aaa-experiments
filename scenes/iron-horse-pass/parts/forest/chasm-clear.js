//
import * as SH from '../../shots.js';
import * as V from '../../world/geo/vast.js';
import { eastW } from '../../world/geo/forge-seam.js';
import { camera } from './vista.js';
import { chasmClearSide } from './chasm-clear-side.js';

export function chasmClear(ctx, trees) {
  const L = ctx.layout,
    T = ctx.terrain,
    C = V.CROSSING,
    rays = [];
  const goal = [];
  for (const f of V.CROSS.FALLS)
    for (const u of [0.1, 0.5, 0.95])
      for (const o of [-0.8, 0, 0.8])
        goal.push([f.lip[0] + o * f.halfWidth, f.lip[1] + (f.foot[1] - f.lip[1]) * u, f.foot[2], 5]);
  for (let z = -30; z <= 180; z += 15)
    for (const o of [-1.1, -0.5, 0, 0.5, 1.1]) goal.push([V.riverX(z) + o * V.riverHalf(z), V.riverY(z) + 1.5, z, 7]);
  for (const s of [-30, -20, -10, 10, 26, 42, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195]) {
    const p = L.trackAt(s, 8, 0),
      g = T.heightAt(p[0], p[2]);
    goal.push([p[0], g + 6, p[2], 5, 0.92], [p[0], (g + p[1]) / 2, p[2], 4, 0.9]);
  }
  const eyes = [];
  for (const S of SH.FILM_SHOTS) {
    if (S.team !== 'chasm' || !S.open) continue;
    for (const u of [0.05, 0.5, 0.95]) {
      const t = S.t0 + (S.t1 - S.t0) * u,
        k = SH.filmCamera(t),
        c = camera({ p: Array.from(k.position), q: Array.from(k.target), fov: k.fovY, t });
      eyes.push(c);
      for (const g of goal) {
        const q = c.proj(g[0], g[1], g[2]);
        if (q && Math.abs(q.x) < 1.05 && Math.abs(q.y) < 1.05) rays.push([c.p, g]);
      }
    }
  }
  if (!eyes.length) return 0;
  let n = 0,
    cut = 0;
  for (const t of trees) {
    let keep = true;
    if (t.z > -60 && t.z < 460 && t.x > -90 && t.x < 280 && eastW(t.x, t.z) > 0.5) {
      const r = t.radius || t.height * 0.18;
      for (const [a, g] of rays) {
        const dx = g[0] - a[0],
          dz = g[2] - a[2],
          l2 = dx * dx + dz * dz,
          u = ((t.x - a[0]) * dx + (t.z - a[2]) * dz) / l2;
        if (u < 0 || u > (g[4] || 0.93)) continue;
        const ex = a[0] + dx * u - t.x,
          ez = a[2] + dz * u - t.z,
          w = g[3] + r;
        if (ex * ex + ez * ez > w * w) continue;
        const y = a[1] + (g[1] - a[1]) * u;
        if (t.y + t.height > y - 1 && t.y < y + 6) {
          keep = false;
          break;
        }
      }
    }
    if (keep) trees[n++] = t;
    else cut++;
  }
  trees.length = n;
  return cut + chasmClearSide(ctx, trees);
}
