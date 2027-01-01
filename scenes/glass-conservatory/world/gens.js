import { makeRng, hashString } from '../engine/math.js';
import * as a from './structures/gens.js';
import * as b from './plants/gens.js';
import * as c from './physics/gens.js';
import * as d from './fx/gens.js';
import * as e from './sprays/gens.js';
import * as foliage from './focus/foliage/gens.js';
import * as surfaces from './focus/surfaces/gens.js';
import * as water from './focus/water/gens.js';
import * as engineSlot from './focus/engine/gens.js';
import * as creatureSlot from './focus/creature/gens.js';
import * as motionSlot from './focus/motion/gens.js';
import * as lightSlot from './focus/light/gens.js';
export const GENS = {
  ...a.GENS,
  ...b.GENS,
  ...c.GENS,
  ...d.GENS,
  ...e.GENS,
  ...foliage.GENS,
  ...surfaces.GENS,
  ...water.GENS,
  ...engineSlot.GENS,
  ...creatureSlot.GENS,
  ...motionSlot.GENS,
  ...lightSlot.GENS,
};
export async function run(name, seed, opts = {}) {
  const parts = await GENS[name](makeRng((seed * 7919) ^ hashString(name)), opts);
  for (const p of parts) p.gen = name;
  return parts;
}
