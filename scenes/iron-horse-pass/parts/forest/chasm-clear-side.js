//
import * as SH from '../../shots.js';
import * as V from '../../world/geo/vast.js';
import { eastW } from '../../world/geo/forge-seam.js';
import { RAVINE } from '../../world/geo/chasm-land.js';
import { buildSide } from '../water/chasm-water-side.js';
import { camera } from './vista.js';

export function chasmClearSide(ctx, trees) {
  const T = ctx.terrain;
  let path;
  try {
    const course = RAVINE.map((p) => [p[0], p[1], p[2], p[3]]);
    course.live = true;
    const side = buildSide(
      T,
      course,
      (x, z) => (Math.abs(x - V.riverX(z)) < V.riverHalf(z) ? V.riverY(z) : null),
      () => 0,
    );
    path = side && side.path;
  } catch (e) {
    console.warn('chasm clear side:', e);
  }
  if (!path || path.length < 4) return 0;
  const z0 = RAVINE[5][2] - 6,
    low = path.filter((p) => p[2] > z0);
  const eyes = [];
  for (const S of SH.FILM_SHOTS) {
    if (S.team !== 'chasm' || !S.open) continue;
    for (const u of [0.1, 0.5, 0.9]) {
      const t = S.t0 + (S.t1 - S.t0) * u,
        k = SH.filmCamera(t);
      eyes.push(camera({ p: Array.from(k.position), q: Array.from(k.target), fov: k.fovY, t }));
    }
  }
  const rays = [];
  for (const c of eyes)
    for (let i = 0; i < low.length; i += 2) {
      const g = low[i],
        q = c.proj(g[0], g[1] + 2, g[2]);
      if (!q || Math.abs(q.x) > 1.05 || Math.abs(q.y) > 1.05) continue;
      //
      let hid = false;
      for (let u = 0.5; u < 0.95; u += 0.02) {
        const x = c.p[0] + (g[0] - c.p[0]) * u,
          z = c.p[2] + (g[2] - c.p[2]) * u;
        if (T.heightAt(x, z) > c.p[1] + (g[1] + 3 - c.p[1]) * u + 1) {
          hid = true;
          break;
        }
      }
      if (!hid) rays.push([c.p, [g[0], g[1] + 3, g[2]]]);
    }
  let n = 0,
    cut = 0;
  for (const t of trees) {
    let keep = true;
    if (t.z > z0 - 10 && t.z < 300 && t.x > -20 && t.x < 220 && eastW(t.x, t.z) > 0.5) {
      const r = t.radius || t.height * 0.18;
      for (const g of low) {
        const w = g[3] + 3.5;
        if ((g[0] - t.x) ** 2 + (g[2] - t.z) ** 2 < w * w) {
          keep = false;
          break;
        }
      }
      if (keep)
        for (const [a, g] of rays) {
          const dx = g[0] - a[0],
            dz = g[2] - a[2],
            l2 = dx * dx + dz * dz,
            u = ((t.x - a[0]) * dx + (t.z - a[2]) * dz) / l2;
          if (u < 0 || u > 0.97) continue;
          const ex = a[0] + dx * u - t.x,
            ez = a[2] + dz * u - t.z,
            w = 4 + r;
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
  return cut;
}
