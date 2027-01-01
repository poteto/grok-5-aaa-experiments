export const SURGE_KIT = {
  swayGain: 1,
  wakeGain: 1,
  fanGroups: 1.4,
  maxFanGroups: 10,
  whipRounds: 0,
  minCamDist: 4,
  maxCamDist: 13,
  seed: 4242,
};

export const SWAY = {
  fan: 1.17,
  colony: 1.55,
  tip: 1.32,
  tentacle: 1.22,
  bulb: 1.22,
  crinoid: 1.42,
  stiff: 1.67,
  whip: 1.5,
  other: 1.3,
};
export const FAN_BEND = 0.48;

export const WAKE = { near: 1.6, far: 5.2, floor: 0.2, outward: 0.35, along: 1.0, rise: 0.6, back: 1.1, apart: 3 };

export const STEM = {
  whip: [1.1, 1.15, 0.6],
  fan: [1, 1, 0.42],
  colony: [1, 1, 0.42],
  tip: [0.9, 0.9, 0.25],
  crinoid: [0.9, 1, 0.4],
};
export const FINE = { fan: [1, 1, 0.5], coral: [1, 1, 0.45] };

export const CLASS = {
  tentacle: 'tentacle',
  anemTentacleL: 'tentacle',
  bulb: 'bulb',
  anemBulb: 'bulb',
  carpet: 'stiff',
  anemCarpet: 'stiff',
  column: 'stiff',
  anemColumn: 'stiff',
  anemColumnL: 'stiff',
  softTrunk: 'colony',
  dendroTrunk: 'colony',
  softTip: 'tip',
  dendroTip: 'tip',
  fan: 'fan',
  seaFan: 'fan',
  whip: 'whip',
  seaWhip: 'whip',
  crinoid: 'crinoid',
  crinoidArm: 'crinoid',
  polyp: 'tip',
};
