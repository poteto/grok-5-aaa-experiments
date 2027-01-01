import { GENS as flags } from './flags/gens.js';
import { GENS as curb } from './curb/gens.js';
import { GENS as litter } from './litter/gens.js';
import { GENS as rocks } from './rocks/gens.js';
import { GENS as spare } from './spare/gens.js';
export const OWNER = {};
const ALL = { flags, curb, litter, rocks, spare };
export const GENS = {};
for (const [o, G] of Object.entries(ALL))
  for (const k in G) {
    GENS[k] = G[k];
    OWNER[k] = o;
  }
