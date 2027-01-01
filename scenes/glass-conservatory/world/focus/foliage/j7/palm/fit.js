import * as W from '../../../../layout.js';
import { nearEvent } from '../geo.js';
import { TUNE, HEROES } from './compose.js';

export const GX = 32,
  GY = 18;
export function cellOf(v, x, y, z) {
  const dx = x - v.e[0],
    dy = y - v.e[1],
    dz = z - v.e[2],
    d = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
  if (d < 0.15) return -1;
  const sx = (dx * v.r[0] + dy * v.r[1] + dz * v.r[2]) / ((d * v.tv * 16) / 9),
    sy = (dx * v.u[0] + dy * v.u[1] + dz * v.u[2]) / (d * v.tv);
  const i = Math.floor((sx * 0.5 + 0.5) * GX),
    j = Math.floor((sy * 0.5 + 0.5) * GY);
  return i < 0 || j < 0 || i >= GX || j >= GY ? -1 : j * GX + i;
}
export function fitOf({ O, L0, top, old, near, hero: h, tx, tz }) {
  const cache = new Map(),
    hold = TUNE.hold,
    hero = h >= 0 ? HEROES[h] : null;
  const cost = (q) => {
    const x = q[0] + O[0],
      y = q[1] + O[1],
      z = q[2] + O[2];
    const key = (Math.floor(x * 8) + 512) * 1048576 + (Math.floor(y * 8) + 512) * 1024 + Math.floor(z * 8) + 512;
    let s = cache.get(key);
    if (s !== undefined) return s;
    s = 0;
    if (W.blocked(x, y, z, 0.02)) s += 3;
    if (y < O[1] + 0.2) s += 2;
    if (nearEvent(x, y, z, 0.2)) s += 4;
    if (W.sightlineDist(x, y, z) < 0) s += 2;
    let d = 1e9;
    for (let i = 0; i < old.length; i++) {
      const o = old[i],
        e = (o[0] - x) ** 2 + (o[1] - y) ** 2 + (o[2] - z) ** 2;
      if (e < d) d = e;
    }
    s += Math.max(0, Math.sqrt(d) - 0.3 * L0) * hold;
    if (hero?.avoid?.(x, y, z)) s += 3;
    for (const q of near) {
      const c = cellOf(q.v, x, y, z);
      if (c >= 0 && !q.A[c]) s += TUNE.keep ?? 1.5;
    }
    if (y > top + 0.3) s += 1;
    cache.set(key, s);
    return s;
  };
  const prefer = (x, z) => {
    const a = x * tx + z * tz;
    return (1 - Math.abs(a)) * 0.8 - Math.max(0, a - 0.7) * 3;
  };
  return { cost, prefer };
}

export function probe() {
  const out = [];
  for (let z = -21; z < 8; z += 0.9)
    for (let x = -5; x < 5; x += 0.8)
      for (let y = 0.2; y < 5; y += 1.1)
        out.push(W.blocked(x, y, z, 0.02) ? 1 : 0, W.sightlineDist(x, y, z), nearEvent(x, y, z, 0.2) ? 1 : 0);
  return Float64Array.from(out);
}
