import { makeNoise } from '../engine/noise.js';
import { smoothstep, clamp } from '../engine/math.js';

const N = makeNoise(7);

export function baseHeight(x, z) {
  let h = 0.35 * N.fbm2(x * 0.035, z * 0.035, 4);
  h += 0.08 * N.fbm2(x * 0.21 + 3.1, z * 0.21, 3);
  h += 0.012 * Math.max(0, -z - 4) * 1.5;
  h -= 0.1 * Math.exp(-((x - 0.2) ** 2 + (z - 0.3) ** 2) / 18);
  return h;
}

export function clearing(x, z) {
  const dx = (x + 0.5) / 11.5,
    dz = (z + 0.5) / 6.5;
  const d = Math.sqrt(dx * dx + dz * dz) + 0.18 * N.fbm2(x * 0.15, z * 0.15, 2);
  return 1 - smoothstep(0.75, 1.15, d);
}

export function forestDensity(x, z) {
  return clamp(1 - clearing(x, z), 0, 1);
}

export const GROUND_OPTIONS = {};

export const GROUND_EDIT = null;

export const GROUND_LOAD = async () => null;

export const GROUND_PHYSICS = { material: 'snow.fresh' };

export const EXTRA_COLLIDERS = [];
export const EXTRA_STEMS = [];

export const DRESSING = { heroes: null, gaps: null, landingGaps: null, sapGaps: null, logs: null };

export const CLEAR_SIGHTLINES = false;
