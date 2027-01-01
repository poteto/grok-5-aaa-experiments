import '../boot/relay.js';

import { make, packMade, Z0, Z1 } from '../../world/j8/nave/flags/make.js';
import { recover } from '../../world/j8/nave/flags/layout.js';
import { pathX } from '../../world/gen/arch-wing-plan.js';
import { buffers } from './job.js';
export function modelFlags(geo, o) {
  const every = recover(geo, Z0, Z1),
    key = structuredClone(every.map(({ tris, ...f }) => f));
  const R = make(geo, pathX, o, every),
    D = packMade(R);
  if (R)
    D.flags.forEach((f, i) => {
      f.at = every.indexOf(R.M.flags[i]);
      delete f.tris;
    });
  D.every = key;
  return [D, buffers(D)];
}
