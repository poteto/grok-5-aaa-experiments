import { GROUPS } from '../../world/focus/foliage/j7/atelier-flowers/groups.js';
import { grow as trumpets } from '../../world/j8/atelier/trumpets-gen.js';
import { grow as spikes } from '../../world/j8/atelier/spikes-grow.js';
const GROW = {
  trumpets() {
    const G = GROUPS.find((g) => g.name === 'perch-trumpets'),
      S = { sp: G.sp, pal: G.pal, ...G.plants[0] };
    return [trumpets(S, false), trumpets(S, true)];
  },
  spikes() {
    const G = GROUPS.find((g) => g.name === 'perch-spikes');
    return G.plants.map((p) => spikes({ sp: G.sp, pal: G.pal, ...p }, {}));
  },
};
export function growAll(names) {
  const out = {};
  for (const n of names) out[n] = GROW[n]();
  return out;
}
