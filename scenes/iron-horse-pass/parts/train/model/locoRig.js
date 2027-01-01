//
import { LOCO, makeGear } from './locoSpec.js';

export const LB = {
  body: 0,
  drivers: [1, 2, 3, 4],
  leadTruck: 5,
  leadWheel: 6,
  trailTruck: 35,
  trailWheel: 36,
  side: (s) => 7 + s * 14,
};
export const SB = {
  cpl: [0, 1, 2],
  main: 3,
  xhead: 4,
  ecc: 5,
  link: 6,
  die: 7,
  radius: 8,
  lever: 9,
  union: 10,
  valve: 11,
  lift: 12,
  arm: 13,
};
export const SIDE_NAMES = [
  'couplingRod1',
  'couplingRod2',
  'couplingRod3',
  'mainRod',
  'crosshead',
  'eccRod',
  'expLink',
  'dieBlock',
  'radiusRod',
  'combLever',
  'unionLink',
  'valveStem',
  'liftLink',
  'revArm',
];
export const LOCO_BONES = 37;

let GEAR = null;
export function gear() {
  if (!GEAR) {
    const g = makeGear(),
      tab = g.table(LOCO.cutoff, 720),
      release = g.releaseAngles(tab);
    //
    const phase = release[0].th % (Math.PI / 2);
    GEAR = { g, tab, release, phase };
  }
  return GEAR;
}
