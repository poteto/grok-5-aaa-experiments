import { WEAR, WEAR_LOCO } from '../../../../lib/wear/switch.js';
import { LOCO as L } from '../../model/locoSpec.js';
export const MACH = !!WEAR.loco && WEAR_LOCO.mach !== false;
export const machOn = () => MACH && !globalThis.HERO_BAKE && !globalThis.WEAR_BAKE && !globalThis.WEAR_GEAR_BAKE;
export function retire(g, fn, on = true) {
  const v0 = g.nv;
  fn();
  if (on && MACH && g.nv > v0) (g.machGone ||= []).push(v0, g.nv);
}
export const SEED = 192;
export const MK = {
  cast: 0,
  pipe: 1,
  lag: 2,
  clad: 3,
  brass: 4,
  copper: 5,
  steel: 6,
  bright: 7,
  forged: 8,
  spring: 9,
  iron: 10,
  graph: 11,
  frame: 12,
  trim: 13,
  web: 14,
  drum: 15,
};
export const HEATER = { s: 3.0, y: 3.99, r: 0.19, hw: 0.6 };
export const FEED = { s: 2.86, y: 1.72, z: 1.08 };
export const CHECK = { s: 5.22, y: 2.94 };
export const REV = { s: 9.35, y: L.runY + 0.4, z: 1.27, r: 0.16 };
export const BW = {
  rim: 0.072,
  spokes: 12,
  face: 0.07,
  back: -0.1,
  wz: 0.094,
  spokeF: 0.03,
  hubW: 0.086,
  w0: 0.13,
  w1: 0.088,
};
export const BRIN = L.R - 0.09 - BW.rim;
