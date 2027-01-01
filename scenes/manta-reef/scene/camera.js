import { DURATION } from './shots/curve.js';
import { makeRig } from './shots/rig.js';
import { SHOTS } from './shots/edit.js';

export function createShots(world) {
  const k = world.duration / DURATION;
  const rig = makeRig(SHOTS, (t) => world.mantaAt(t / DURATION), { span: world.layout.MANTA_DISC_WIDTH });
  return {
    loop: false,
    shots: SHOTS.map((S, i) => ({
      id: S.id,
      start: S.t0 * k,
      end: i === SHOTS.length - 1 ? world.duration : S.t1 * k,
      at: (localT) => rig.inShot(i, S.t0 + localT / k),
    })),
    stills: SHOTS.map((S) => ({ name: S.id, t: ((S.t0 + S.t1) / 2) * k })),
  };
}

export { PHYSICS as PHYSICS_STAGING } from './shots/edit.js';
