export * from './util.js';
export * from './materials.js';
export * from './ground.js';
export {
  SWITCHES,
  PHASE,
  Collider,
  World,
  Kinematic,
  Lumps,
  contactRecord,
  pressKinematic,
  supportRecord,
} from './world.js';
export * from './timeline.js';
export * from './codec.js';
export * from './rft.js';
export * from './external.js';

export * from './body.js';
export * from './follower.js';
export * from './gait.js';
export * from './locomotion.js';
export * from './feasible.js';
export * from './take.js';
export * from './chain.js';

export * from './plants.js';
export * from './soft.js';
export * from './tufts.js';
export * from './measured.js';
export * from './debris.js';
export * from './air.js';
export { Log as AirLog } from './air.js';
export * from './airborne.js';
export { KIND as AIRBORNE_KIND } from './airborne.js';

export * from './probe.js';
export { LIMITS as PROBE_LIMITS, UNITS as PROBE_UNITS, B as PROBE_BODY, C as PROBE_CONTACT } from './probe.js';
export * from './audit.js';

export { default as AIR_MATERIALS } from './materials-air.js';
export { default as BODY_MATERIALS } from './materials-body.js';
export { default as CHAIN_MATERIALS } from './materials-chain.js';
export { default as DEBRIS_MATERIALS } from './materials-debris.js';
export { default as LOCOMOTION_MATERIALS } from './materials-locomotion.js';
export { default as PLANT_MATERIALS } from './materials-plants.js';
export { default as SOFT_MATERIALS, DEFAULTS as SOFT_DEFAULTS } from './materials-soft.js';

import { World } from './world.js';
import { Air } from './air.js';
import { Plants } from './plants.js';
import { Soft } from './soft.js';
import { Debris } from './debris.js';
import { Airborne } from './airborne.js';

export function createScene({ air, plants, soft, debris, airborne, ...rest } = {}) {
  const w = new World(rest);
  for (const [o, S] of [
    [air, Air],
    [plants, Plants],
    [soft, Soft],
    [debris, Debris],
    [airborne, Airborne],
  ])
    if (o) w.add(new S(w, o === true ? {} : o));
  return w;
}
