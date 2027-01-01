export const MILD = false;
const MAIN = {
  k: 1.0,
  spread: 0.45,
  base: -0.06,
  jackBase: -0.08,
  pigBase: 0.0,
  backlit: 0.7,
  backMix: 0.8,
  backFrom: 0.32,
  backTo: 0.62,
  flash: 0.7,
  keep: 0.35,
  field: 0.75,
  own: 0.45,
  hazeStart: 7,
  hazeEnd: 22,
  haze: 0.0,
  haze0: 0.0,
  hue: 0.08,
  warmFar: 0.04,
  ceil: 2.2,
  skin: 1.0,
  tame: 1.0,
  fade: 1.0,
  jackBack: 0.5,
  yaw: 0.1,
  heroYaw: 0.25,
  roll: 0.1,
  size: 0.06,
  flick: 0.08,
  motion: 1.3,
  idle: 0.25,
  lag: 0.35,
};

const OFF = {
  skin: 0,
  tame: 0,
  fade: 0,
  jackBack: 0.3,
  k: 0,
  spread: 0,
  base: 0,
  jackBase: 0,
  pigBase: 0,
  backMix: 0,
  flash: 0,
  keep: 0,
  haze: 0,
  haze0: 0,
  hue: 0,
  warmFar: 0,
  ceil: 3.5,
  yaw: 0,
  heroYaw: 0,
  roll: 0,
  size: 0,
  flick: 0,
  motion: 0.7,
  idle: 0,
};
const MID = 0.6;
export const LOOK = MILD
  ? Object.fromEntries(Object.entries(MAIN).map(([n, v]) => [n, n in OFF ? OFF[n] + (v - OFF[n]) * MID : v]))
  : MAIN;
export const lookConsts = () =>
  Object.entries(LOOK)
    .map(([k, v]) => `const LK_${k}: f32 = ${Number(v).toFixed(4)};`)
    .join('\n') + '\n';

export const CAL = [
  [0.04, 1.2],
  [0.3, 0.1],
  [0.22, 0.08],
  [0.42, 0.45],
  [0.04, 1.2],
  [0.35, 0.2],
  [0.45, 0.1],
  [0.42, 0.1],
  [0.45, 0],
  [0.34, 0],
  [0.28, 0],
  [0.28, 0],
];
