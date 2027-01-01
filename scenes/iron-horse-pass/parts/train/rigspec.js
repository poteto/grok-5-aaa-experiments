import { LOCO as L, GEAR_PARAMS } from './model/locoSpec.js';
import { LOCO_BONES } from './model/locoRig.js';
import { TRAIN_ANCHORS } from './anchors.js';
import { FLAP } from './model/flap.js';
import { extendSpec } from '../../lib/motion/rig/bind.js';
const SIDE = [
  'cpl0',
  'cpl1',
  'cpl2',
  'main',
  'xhead',
  'ecc',
  'link',
  'die',
  'radius',
  'lever',
  'union',
  'valve',
  'lift',
  'arm',
];
export const LOCO_PARTS = [
  'body',
  'driver0',
  'driver1',
  'driver2',
  'driver3',
  'leadTruck',
  'leadWheel',
  ...['R', 'L'].flatMap((s) => SIDE.map((n) => `${n}.${s}`)),
  'trailTruck',
  'trailWheel',
];
export const CAR_PARTS = ['body', 'truck0', 'truck1', 'wheel0', 'wheel1', 'wheel2', 'wheel3', 'couplerF', 'couplerR'];
export const MAX_EXTRAS = 4;
const hose = (pivot, f = 1.3) => ({ name: 'hose', type: 'swing', pivot, freq: f, damping: 0.2, max: 0.3 });
const carHose = hose([-0.32, 0.926, -0.33]);
const load = (k, x, f) => ({
  name: 'logs' + k,
  type: 'load',
  pivot: [x, 1.27, 0],
  freq: f,
  damping: 0.3,
  max: 0.04,
  maxRoll: 0.012,
});
const tail = { name: 'tail', type: 'swing', pivot: [-9.644, 2.37, 1.56], freq: 1.6, damping: 0.15, max: 0.25 };
const car = (look, length, centres, extras = [], more = {}) => ({
  type: 'car',
  look,
  length,
  trucks: [(length - centres) / 2, (length + centres) / 2],
  truckWB: 1.68,
  wheelR: 0.42,
  couplerF: 0.4,
  couplerR: length - 0.4,
  couplerY: 0.876,
  extras,
  ...more,
});
const pt = (a) => [a[0], a[1], a[2]];
export const rigSpec = {
  space: 'local',
  planesIn: 'mesh',
  anchors: Object.fromEntries(
    Object.entries(TRAIN_ANCHORS)
      .filter(([k]) => k !== 'carriers')
      .map(([k, a]) => [k, /^sand/.test(k) && k !== 'sanders' ? { pos: a, dir: L.sandDir } : a]),
  ),
  vehicles: [
    {
      type: 'loco',
      look: 'loco',
      length: L.length,
      height: L.stackTop,
      driverRadius: L.R,
      drivers: L.drivers,
      mainDriver: 2,
      crank: L.crank,
      rod: L.mainRod,
      cylinder: L.cyl,
      cylinderLength: L.cylLen,
      bore: L.bore,
      quarter: Math.PI / 2,
      cylinderZ: L.cylZ,
      lead: { station: L.lead, radius: L.Rl, arm: L.truckArm },
      trail: { station: L.trail, radius: L.Rt, arm: L.trailArm },
      couplerR: L.rearCoupler,
      couplerY: L.couplerY,
      die: L.cutoff,
      gear: GEAR_PARAMS,
      planes: {
        coupling: L.zCpl,
        main: L.zMain,
        eccentric: L.zEcc,
        link: L.zLink,
        lever: L.zLink + 0.035,
        lift: L.zLink - 0.04,
      },
      extras: [hose([-L.frameFront + 0.02, L.beamY - 0.15, 0.42], 1.5)],
    },
    {
      type: 'car',
      look: 'tender',
      length: 9.4,
      trucks: [2.0, 7.4],
      truckWB: 1.68,
      wheelR: 0.42,
      couplerF: 0.3,
      couplerR: 9.0,
      couplerY: 0.876,
      extras: [hose([-9.1, 0.95, 0.35], 1.2)],
    },
    car('canvas', 13, 9.36, [carHose], { anchors: { flap: pt(TRAIN_ANCHORS.flap) } }),
    car('box', 13, 9.36),
    car('flat', 13, 9.36, [load(0, -9.42, 2.2), load(1, -3.58, 2.6), tail]),
    car('box', 13, 9.36, [hose(carHose.pivot, 1.1)]),
    car('flat', 13, 9.36, [load(0, -6.5, 1.9), { ...tail, freq: 1.4 }]),
    car('canvas', 13, 9.36),
    car('caboose', 12, 7.4),
  ],
};
extendSpec(rigSpec, L);
export const PARTS = rigSpec.vehicles.map((v, i) => [...(i ? CAR_PARTS : LOCO_PARTS), ...v.extras.map((e) => e.name)]);
export const BASE = [];
let n = 0;
for (const p of PARTS) {
  BASE.push(n);
  n += p.length;
}
export const BONE_COUNT = n;
export const extraBase = (i) => (i ? CAR_PARTS.length : LOCO_BONES);
export { FLAP };
