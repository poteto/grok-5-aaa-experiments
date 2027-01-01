import { withOwn } from './gen/heroes-gen.js';
import { extend as built, MORE as BUILT } from './crowns/index.js';
import { withSet } from './crowns/set.js';

export const MORE_SPECIES = Object.keys(BUILT);
export const moreGen = (sp) => BUILT[sp] || null;
export const layer = (G) => withSet(built(withOwn(G)));
