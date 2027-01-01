import land from './land.js';
import shedC from './shedC.js';
import steps from './steps.js';
export const GENERATORS = { land, shedC, steps };
export const GENS_DEFAULT = {
  gens: ['shedC', 'steps', 'land'],
  shedGain: 0.6,
  landPowder: 0.75,
  retain: { shedC: [0.2, 0.08], land: [0.6, 0.9, 0.6] },
  trim: { shedC: [0.6, 0.3], land: [0.55, 0.35] },
};
import { exAir } from '../../../ext/reg.js';
exAir(GENERATORS, GENS_DEFAULT);
