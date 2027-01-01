import layout from '../teams/geometry/layout.js';
import sea from '../teams/animation/sea.js';
import light from '../teams/lighting/light.js';
import surgeSea from '../teams/surge/sea.js';
import TRACK from './track.js';

export const SEA_DATA = TRACK.name === 'surge' ? surgeSea : sea;
export const LOOP = SEA_DATA.clock?.length ?? 24;
export const LOOPING = SEA_DATA.clock?.loop ?? true;
export const freeze = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    Object.values(o).forEach(freeze);
  }
  return o;
};
export const wrapSim = (t) => (LOOPING ? ((t % LOOP) + LOOP) % LOOP : Math.min(LOOP, Math.max(0, t)));

export function impactRecord(e, i = 0) {
  const pos = e.pos || [e.x ?? 0, e.y ?? 0, e.z ?? 0],
    strength = e.strength ?? e.energy ?? 1;
  return {
    id: e.id ?? 'i' + i,
    kind: e.kind ?? 'rock',
    ...e,
    pos,
    x: pos[0],
    z: pos[2],
    strength,
    energy: e.energy ?? strength,
  };
}

export const WORLD = freeze({
  track: TRACK.name,
  loop: LOOP,
  looping: LOOPING,
  gravity: 9.81,
  ext: layout.ext ?? 128,
  layout,
  wind: SEA_DATA.wind,
  sea: SEA_DATA.sea,
  impacts: (SEA_DATA.impacts || []).map(impactRecord),
  regions: SEA_DATA.regions || [],
  light,
});

export function gustAt(t) {
  const ph = (t / LOOP) * Math.PI * 2;
  return Math.min(1, Math.max(0, 0.5 + 0.3 * Math.sin(ph * 3 + 1.0) + 0.2 * Math.sin(ph * 7 + 2.3)));
}

export function windAt(t, out = [0, 0, 0]) {
  const W = WORLD.wind,
    k = W.speed * (0.85 + 0.3 * gustAt(t));
  out[0] = W.dir[0] * k;
  out[1] = 0;
  out[2] = W.dir[1] * k;
  return out;
}

export const sinceImpact = (e, t) => (LOOPING ? wrapSim(t - e.t) : t - e.t);
