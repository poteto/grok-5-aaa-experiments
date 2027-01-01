//
//
//
import { Walschaerts } from './gear.js';

export const LOCO = {
  R: 0.75, //
  Rl: 0.42, //
  Rt: 0.55, //
  crank: 0.381, //
  bore: 0.635, //
  pitch: 1.65,
  lead: 2.4,
  d1: 5.4,
  trail: 13.2,
  truckArm: 1.9, //
  trailArm: 1.6, //
  cyl: 3.92,
  cylLen: 1.12,
  mainRod: 3.3,
  boilerY: 2.98,
  boilerR: 0.95, //
  smokeboxR: 0.98,
  sbFront: 2.15,
  sbBack: 4.75,
  stack: 3.92,
  doorR: 0.8,
  barrelBack: 10.1, //
  fireboxBack: 13.3,
  mud: 1.68,
  cabFront: 12.2,
  cabBack: 14.4,
  frameFront: 0.9,
  frameBack: 14.5,
  beamY: 1.06,
  runY: 2.18,
  stackTop: 4.62,
  stackBore: 0.25,
  bell: 4.95,
  sandDome: 6.2,
  steamDome: 8.35,
  clack: 7.25,
  reservoir: 9.0, //
  pump: 10.6, //
  boilerBar: 13.8,
  cylZ: 1.07,
  zCpl: 0.905,
  zMain: 1.07,
  zEcc: 1.185,
  zLink: 1.235,
  couplerY: 0.876,
  rearCoupler: 14.4,
  length: 14.6,
  guide: 0.185, //
  cutoff: -0.2, //
};
LOCO.drivers = [0, 1, 2, 3].map((i) => +(LOCO.d1 + i * LOCO.pitch).toFixed(3));
LOCO.main = LOCO.drivers[2];
LOCO.cylR = LOCO.bore / 2 + 0.07;
LOCO.cockY = +(LOCO.R - LOCO.cylR - 0.12).toFixed(3);
LOCO.cockF = +(LOCO.cyl - LOCO.cylLen / 2 + 0.15).toFixed(3);
LOCO.cockB = +(LOCO.cyl + LOCO.cylLen / 2 - 0.15).toFixed(3);
//
LOCO.sand = [LOCO.drivers[0], LOCO.drivers[2]].map((d) => +(d - 0.7).toFixed(3));
LOCO.sandY = 0.25;
LOCO.sandDir = (() => {
  const l = Math.hypot(0.3, 0.25);
  return [+(-0.3 / l).toFixed(4), +(-0.25 / l).toFixed(4), 0];
})();
//
LOCO.cone0 = 6.75;
LOCO.cone1 = 7.45;

export const GEAR_PARAMS = {
  r: LOCO.crank,
  L: LOCO.mainRod,
  lap: 0.034,
  lead: 0.006,
  re: 0.2,
  T: [1.98, 0.7],
  foot: [-0.03, -0.6],
  Lr: 1.42,
  a: 0.1,
  Lu: 0.4,
  zvOverride: 0.58,
  liftS: 0.18,
  Llift: 0.42,
  Larm: 0.3,
  W: [2.46, 1.12],
};
export const makeGear = () => new Walschaerts({ ...GEAR_PARAMS });

//
const L = LOCO,
  top = L.boilerY + L.boilerR + 0.06;
const r3 = (a) => a.map((v) => +v.toFixed(3));
export const ANCHORS = {
  stack: [-L.stack, L.stackTop, 0],
  cockRF: [-L.cockF, L.cockY, 1.17],
  cockRB: [-L.cockB, L.cockY, 1.17],
  cockLF: [-L.cockF, L.cockY, -1.17],
  cockLB: [-L.cockB, L.cockY, -1.17],
  sandR1: [-L.sand[0], L.sandY, 0.76],
  sandR2: [-L.sand[1], L.sandY, 0.76],
  sandL1: [-L.sand[0], L.sandY, -0.76],
  sandL2: [-L.sand[1], L.sandY, -0.76],
  whistle: r3([-L.steamDome - 0.3, top + 0.62, 0.25]),
  safety: r3([-L.steamDome - 0.12, top + 0.76, 0.15]),
  headlamp: r3([-L.sbFront + 0.155, L.boilerY + L.smokeboxR + 0.32, 0]),
  injectorR: r3([-L.cabFront - 0.2, 1.1, 1.15]),
  injectorL: r3([-L.cabFront - 0.2, 1.1, -1.15]),
  ashpan: [-12.0, 1.0, 0],
  firehole: [-L.fireboxBack - 0.1, 2.27, 0],
  compressor: [-L.pump, 1.25, -1.3],
  generator: [-11.3, 4.25, 0.35],
};
