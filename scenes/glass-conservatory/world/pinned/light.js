import { noise } from '../plan/lib.js';
const el = (34 * Math.PI) / 180,
  az = (60 * Math.PI) / 180;
export const SUN_DIR = [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];

export const SHAFTS = [
  { id: 'fountain', at: [-1.6, 0.6, -2.9], r: 1.25, beam: 1, fleck: 0.2 },
  { id: 'pool', at: [0.3, -0.2, 0.6], r: 1.25, beam: 0.9, fleck: 0.3 },
  { id: 'path', at: [2.3, 0.3, -2.6], r: 0.7, beam: 0, fleck: 0.5 },
  { id: 'fig', at: [-3.6, 1.0, 3.6], r: 0.7, beam: 0.7, fleck: 0.5 },
  { id: 'perch', site: 'perch', at: [0.8, 0.85, 3.15], r: 0.35, beam: 0, fleck: 0.1 },
  { id: 'contact', site: 'contact', at: [3.9, 1.4, -2.0], r: 0.8, beam: 0, fleck: 0.2 },
  { id: 'fall', site: 'fall', at: [-1.55, 0.15, -0.7], r: 0.7, beam: 0.8, fleck: 0.3 },
  { id: 'drip', site: 'drip', at: [0.55, 0.9, -3.45], r: 0.65, beam: 0.4, fleck: 0.3 },
  { id: 'vines', site: 'drip', at: [-1.35, 1.8, -10.8], r: 0.35, beam: 0, fleck: 0.7 },
  { id: 'fern', at: [-2.9, 0.3, -15.2], r: 0.55, beam: 0.7, fleck: 0.7 },
  { id: 'fernbank', at: [-1.4, 1.0, -13.0], r: 0.6, beam: 0.5, fleck: 0.7 },
  { id: 'fern2', at: [-3.4, 0.8, -18.2], r: 0.6, beam: 0.7, fleck: 0.6 },
  { id: 'landing', at: [2.4, 0.8, 0.6], r: 0.8, beam: 0.3, fleck: 0.4 },
  { id: 'workend', at: [-2.5, 0.9, -23.8], r: 1.5, beam: 0.5, fleck: 0.3 },
];
export function inShaft(x, y, z, pad = 0) {
  for (const s of SHAFTS) {
    const dx = x - s.at[0],
      dy = y - s.at[1],
      dz = z - s.at[2],
      t = dx * SUN_DIR[0] + dy * SUN_DIR[1] + dz * SUN_DIR[2];
    if (t < 0.6) continue;
    const q = dx * dx + dy * dy + dz * dz - t * t;
    const r = (s.r + pad) * (0.8 + 0.4 * noise(t * 0.8, s.at[0] * 3, 7));
    if (q < r * r) return true;
  }
  return false;
}

export const SHADE = [
  { id: 'perch-ground', site: 'perch', at: [0.8, 0.35, 3.0], r: 0.5, k: 0.8, from: 1.0 },
  { id: 'drip-back', site: 'drip', at: [1.2, 0.8, -5.6], r: 1.1, k: 0.6, from: 1.0 },
  { id: 'fernery-b', at: [-2.5, 0.5, -17.0], r: 1.5, k: 0.6, from: 2.0 },
];

export function shadeWant(x, y, z) {
  let best = 0;
  for (const s of SHADE) {
    const dx = x - s.at[0],
      dy = y - s.at[1],
      dz = z - s.at[2],
      t = dx * SUN_DIR[0] + dy * SUN_DIR[1] + dz * SUN_DIR[2];
    if (t < s.from) continue;
    const q = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - t * t)) / s.r;
    if (q < 1.2) best = Math.max(best, s.k * Math.min(1, (1.2 - q) / 0.5));
  }
  return best && inShaft(x, y, z, 0.15) ? 0 : best;
}

export const PRUNE = [
  { at: [3.9, 1.8, -1.3], r: 1.0, lo: 2.8 },
  { at: [2.6, 0.5, 1.5], r: 1.0 },
];
