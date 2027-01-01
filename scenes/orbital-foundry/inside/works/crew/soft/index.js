import { MATS as SOFT } from './mats.js';
import { HARD_MATS } from './hard.js';
import { SPEC } from './spec.js';
import { gripFrame } from './glove.js';
import { leverGrip } from './deployer.js';
export { glove, gripFrame } from './glove.js';
export { sat } from './sat.js';
export { deployer, leverGrip } from './deployer.js';
export { lines, SOCKETS } from './lines.js';
export { liner } from './liner.js';
import { SHADERS as SH0 } from './shaders.js';
import { GLOVE_MATS, GLOVE_SHADERS } from './glove-mats.js';
export const SHADERS = { ...SH0, ...GLOVE_SHADERS };
export const MATS = { ...SOFT, ...HARD_MATS, ...GLOVE_MATS };
/*                                     */
export const INFO = {
  grip: {
    L: gripFrame('L', 'rail'),
    R: gripFrame('R', 'rail'),
    flatL: gripFrame('L', 'flat'),
    flatR: gripFrame('R', 'flat'),
  },
  sat: {
    handles: [1, -1].map((s) => ({
      at: [SPEC.handle.at[0] * s, SPEC.handle.at[1], SPEC.handle.at[2]],
      dir: SPEC.handle.dir,
      r: SPEC.handle.r,
      len: SPEC.handle.len,
    })),
    ring: SPEC.ring,
    tether: SPEC.tether,
  },
  lever: leverGrip,
};
import * as FOIL from './foil.js';
Object.assign(SHADERS, FOIL.FOIL_SHADERS || {});
for (const [k, m] of Object.entries(MATS))
  if (m && m.kind === 'foil' && !/tape/i.test(k) && FOIL.foilMat) MATS[k] = FOIL.foilMat(k, { ...m });
Object.assign(MATS, FOIL.FOIL_MATS || {});
/*foil-hook*/
