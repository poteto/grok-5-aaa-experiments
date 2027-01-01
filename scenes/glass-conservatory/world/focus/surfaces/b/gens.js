import { GENS as stoneA } from './stoneA-gen.js';
import { GENS as rockA } from './rockA-gen.js';
import { GENS as ironA } from './ironA-gen.js';
import { GENS as soilA } from './soilA-gen.js';
import { GENS as dressA } from './dressA-gen.js';
export const GEN_OWNER = {};
export const GENS_B = {};
for (const [o, G] of Object.entries({ stoneA, rockA, ironA, soilA, dressA }))
  for (const k in G) {
    GENS_B[k] = G[k];
    GEN_OWNER[k] = o;
  }
