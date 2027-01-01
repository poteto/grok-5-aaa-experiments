import { wrapSea } from './wrap.js';
import { ENABLED } from './switch-mesh-cull.js';
import { meshCull } from './cull.js';
import * as RINGS from '../parcel/rings.js';
export function install(Sea) {
  if (ENABLED) wrapSea(Sea, meshCull({ RING: RINGS.RING, buildRings: RINGS.buildRings }));
}
