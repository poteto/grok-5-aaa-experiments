import { GENS as floor } from './floor/gens.js';
import { GENS as stone } from './stone/gens.js';
import { GENS as iron } from './iron/gens.js';
import { GENS as glass } from './glass/gens.js';
import { GENS as bark } from './bark/gens.js';
import { GENS as wood } from './wood/gens.js';
import { GENS as lead } from './lead/gens.js';
export const NAVE_GENS = { ...floor, ...stone, ...iron, ...glass, ...bark, ...wood, ...lead };
export const NAVE_GEN_OWNER = {};
for (const [o, G] of Object.entries({ floor, stone, iron, glass, bark, wood, lead }))
  for (const k in G) NAVE_GEN_OWNER[k] = o;
