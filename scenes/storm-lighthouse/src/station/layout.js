import { WORLD } from '../core/world.js';
import * as geometryShare from '../teams/geometry/share.js';
export const LAYOUT = Object.freeze({
  ...WORLD.layout,
  ext: WORLD.ext,
  wind: WORLD.wind.dir,
  strikes: WORLD.impacts.map((e) => [e.pos[0], e.pos[2], e.t]),
});

const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function segDist(x, z, pts) {
  let best = 1e9,
    s = 0,
    acc = 0,
    side = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1],
      dx = bx - ax,
      dz = bz - az,
      L = Math.hypot(dx, dz);
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (L * L)));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) {
      best = d;
      s = acc + t * L;
      side = (x - ax) * dz - (z - az) * dx > 0 ? 1 : -1;
    }
    acc += L;
  }
  return { d: best, s, len: acc, side };
}

export function guideRock(x, z) {
  if (geometryShare.guideRock) return geometryShare.guideRock(x, z);
  const lobes = LAYOUT.massing?.lobes || [[...LAYOUT.tower.c, 40, 30, LAYOUT.tower.base]];
  let h = -30;
  for (const [a, b, rx, rz, top] of lobes) {
    const r = Math.hypot((x - a) / rx, (z - b) / rz);
    h = Math.max(h, -30 + (top + 30) * sstep(1.25, 0.7, r));
  }
  const sd = segDist(x, z, LAYOUT.mole.spine);
  h = Math.max(h, -30 + 26 * sstep(22, 4, sd.d));
  if (z > 22 && x > -4 && h > -12) h = h + (-12 - h) * sstep(22, 28, z);
  return h;
}
