import { GENS as HEIR } from '../../heir/gens.js';
import { generate } from './veil/grow.js';
export const GENS = { veil: generate, ...HEIR };
