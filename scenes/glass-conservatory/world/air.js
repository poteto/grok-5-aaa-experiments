import * as W from './sunlayout.js';
import { airOn, fastAir, spdKept } from '../engine/spd/load/air.js';

export const DENSITY = '// field';

export function airField(cell = 0.3, sources = []) {
  if (airOn && spdKept(116359369, airField)) return fastAir(cell, sources);
  const B = W.WORLD_BOUNDS,
    sun = W.SUN_DIR;
  const min = [B.min[0], -0.4, B.min[2]],
    max = [B.max[0], B.max[1] - 1.5, B.max[2]];
  const dims = min.map((v, i) => Math.max(2, Math.ceil((max[i] - min[i]) / cell)));
  const size = dims.map((n) => n * cell);
  const data = new Uint8Array(dims[0] * dims[1] * dims[2] * 4);
  const shafts = (W.OPENINGS || []).filter((s) => s.beam > 0);
  const hit = W.FONT_PTS?.poolHit;
  const plumes = [...(hit ? [{ at: [hit[0], hit[1] + 0.55, hit[2]], r: 1.1, g: 1 }] : []), ...sources];
  for (const s of [...(W.ROOF_LEAKS || W.LEAKS || []), ...(W.SITES || []).filter((s) => s.kind === 'mist')]) {
    const c = s.p || s.center || s.at || s.pos;
    if (Array.isArray(c) && c.length === 3)
      plumes.push({ at: [c[0], 0.5, c[2]], r: (s.r || 1) * 1.4, g: 0.6 * (s.strength ?? 1) });
  }
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  const b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let k = 0; k < dims[2]; k++)
    for (let i = 0; i < dims[0]; i++) {
      const x = min[0] + (i + 0.5) * cell,
        z = min[2] + (k + 0.5) * cell;
      if (!W.inside(x, 1.0, z, -0.1) && !W.inside(x, 0.3, z, -0.1)) continue;
      const side = W.inMain ? !W.inMain(x, z, -0.2) : false;
      const pd = W.poolSD ? W.poolSD(x, z) : 9,
        wet = W.moisture ? W.moisture(x, z) : 0.5;
      const src = Math.min(1.6, 1 - W.ss(0, 2.2, pd) + (side ? 0.8 : 0.15 + 0.25 * wet));
      const clearAir = 1;
      for (let j = 0; j < dims[1]; j++) {
        const y = min[1] + (j + 0.5) * cell;
        if (!W.inside(x, Math.max(y, 0.3), z, -0.1)) continue;
        let beam = 0;
        const ta = x * sun[0] + y * sun[1] + z * sun[2];
        for (const s of shafts) {
          const a = ta - s.t0;
          if (a < -0.5) continue;
          const k = W.shaftK(s, x, y, z);
          if (k < 0.01) continue;
          beam = Math.max(
            beam,
            k * (side ? 0.6 + 0.4 * W.ss(0, 1, a) : 0.15 + 0.85 * W.ss(0.5, 3, a)) * W.ss(-0.2, 0.6, y) * 0.5 * s.beam,
          );
        }
        beam *= clearAir;
        const air = clearAir * (0.5 + 0.5 * (1 - Math.min(1, Math.max(0, y / 8)))) * (side ? 0.6 : 0.7);
        const mist = src * Math.exp(-Math.max(y + 0.2, 0) * 3.2);
        let pl = 0;
        for (const p of plumes) {
          const e = ((x - p.at[0]) ** 2 + ((y - p.at[1]) * 0.9) ** 2 + (z - p.at[2]) ** 2) / (p.r * p.r);
          if (e < 6) pl += p.g * Math.exp(-e);
        }
        const o = ((k * dims[1] + j) * dims[0] + i) * 4;
        data[o] = b8(air / 2.5);
        data[o + 1] = b8(mist / 1.6);
        data[o + 2] = b8(beam);
        data[o + 3] = b8(pl);
        lo = [Math.min(lo[0], x), Math.min(lo[1], y), Math.min(lo[2], z)];
        hi = [Math.max(hi[0], x), Math.max(hi[1], y), Math.max(hi[2], z)];
      }
    }
  if (lo[0] > hi[0]) {
    lo = min.slice();
    hi = max.slice();
  }
  return { min, size, dims, data, lo: lo.map((v) => v - cell), hi: hi.map((v) => v + cell) };
}
