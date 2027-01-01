//
//
import { SIL } from './silhouette.js';
import { DSP, DSPC } from './disperse.js';
import { FL } from './fume-light.js';
import { CAU, CAUC } from './cauli.js';
import { VAP } from './vapor-wisp.js';
import { FSC } from './fume-shape.js';
export const KNOBS = {
  //
  water: 4.2,
  soot: 0.05,
  mixk: 0.065,
  diffuse: 1.0,
  tear: 1.0,
  sun: 1.9,
  amb: 1.4,
  contrast: 0.25,
  detail: 3.4,
  warp: 0.85,
  fade: 0.8, //
  ao: 0.08,
  evap: 0.04,
  hold: 0.75,
  diverge: 0.4,
  cut: 0.58,
  edge: 0.12,
  core: 1.4,
  fine: 0.6,
  big: 1.25,
  lod: 0.25,
  bias: 0.15,
  wake: 0.36,
  haze: 1.0,
  brk: 1.0,
  fluct: 0.4,
  ic: 0.12,
  blend: 0.25,
  relief: 0.3,
  carry: 0.4,
  turn: 0.35,
  fold: 0.2,
  wisps: 0.5,
  old0: 3.5,
  old1: 9, //
  link: 0.38,
  gain: 1.2,
  effort: 0.35,
  strand: 0.12,
  smoothk: 0.6,
  roll2: 0.15,
  skyk: 1.0,
  gnd: 1.2,
  form: 0.85,
  under: 0.55,
  lean: 0.12,
  grow2: 1.6,
  back: 1.1,
  tail: 0.5,
  open: 0.45,
  lift: 0.75,
  neutral: 0.95,
  soft: 0.65,
  knee: 0.085,
  gamma: 0.85,
  grey: 0.35,
  taucap: 1.6,
  front: 0.95,
  warm: 0.4,
  broad: 1.5,
  roll3: 0.1,
  //
  //
  dry: 2.8, //
  dryT: 4.4, //
  //
  tauY: 7, //
  youngD: 0.3, //
  midD: 0.4, //
  midF: 0.8, //
  holdD: 0.35, //
  dvar: 0.4, //
  fringeK: 0.6, //
  axK: 0.8, //
  chuff: 0.6, //
  //
  thinS: 0.8, //
  sagA: 1.4, //
  sootS: 1.0, //
  //
  headK: 1, //
  tubeK: 0.8, //
  holdC: 0.2, //
  hwarp: 1, //
  swellK: 0.3, //
  churn: 0.6, //
  flatK: 0.15, //
  sag: 0.0, //
  jetK: 1, //
  //
  lobeK: 1, //
  lobeT: 4.2, //
  lobeW: 0.8, //
  lobeC: 2.4, //
  curlK: 0.4, //
  lobeS: 1, //
  lobeG: 0.52, //
  crisp0: 0.55, //
  crisp1: 1.0, //
  //
  tailK: 2.2, //
  decay: 0.8, //
  erode: 2.0, //
  frayK: 1.6, //
  tailEnv: 0.12, //
  tailW: 0.25, //
  oblK: 0.8, //
  bridge: 0.4, //
  wispF: 0.35, //
  veil: 0.05, //
  veilT: 8, //
  veilD: 0.1, //
  //
  litS: 0.36, //
  litA: 1.15, //
  shad: 0.7, //
  fwdK: 1.5, //
  glowB: 1.3, //
  fillB: 1.1, //
  rimK: 1, //
  cool: 0.76, //
  knee2: 0.8, //
  formK: 1.05, //
  crownK: 0.62, //
  frontS: 0.85, //
  coreS: 0.3, //
  tailL: 0.85, //
  sootA: 0.035, //
  sootV: 0.02, //
  rootS: 0.3, //
  paleT: 0.15, //
  coolSh: 1.0, //
  absorb: 5.5, //
  //
  smk: 0.34,
  smkT: 1.4,
  smkF: 0.04,
  //
  farK: 1.1,
  farG: 1.15,
  hk2: 1.2,
  //
  nearS: 0.5,
  //
  tailB: 0.8,
  tailSh: 0.7,
  //
  firm: 0.8,
  firmL: 0.65,
  gentle: 0.3,
  //
  //
  ownD: 0.9,
  keepD: 1.0,
  holdF: 0.05,
  farE: 0.6,
  farD: 0.4,
  tailG: 0.35,
  axE: 0.0,
  gapS: 1.8,
  ...DSP, //
  ...FL, //
  ...CAU, //
};

export const PARAMS = {
  life: 15,
  perBeat: 4,
  slices: 2,
  lanes: 24,
  //
  flow: 3.0,
  pulse: 0.8,
  bore: 0.17,
  umin: 11,
  umax: 20,
  surge: 0.3,
  gather: 0.45,
  ent: 1.08,
  alpha: 0.06,
  beta: 0.1,
  diff: 0.9,
  late: 0,
  drag: 6,
  hdrag: 6,
  buoyT: 1.7,
  couple: 1,
  couple0: 2,
  meander: 0.22,
  burst: 1.6,
  //
  gam: 0.35,
  pair: 1.0,
  vlife: 0.8,
  roll: 2.0,
  rollSign: 1,
  grow: 1.0,
  induct: 0.35,
  jet: 0.1,
  world: 0.7,
  leak: 0.03,
  stir: 0.25,
  along: 0.6,
  counter: 0.7,
  bloom: 0.25,
  curl: 0.6,
  fill: 0.15,
  rh: 0.7,
  air: 5,
  room: 2.0,
  step: 1.4,
  lobe: 0.45,
  uidle: 4.5,
  kick: 1,
  floorE: 0.35,
  draught: 1,
  surgeK: 0.15,
  taperG: 0.6,
  cull: 1,
  velcut: 0.5,
  shadow: 1,
  //
  follow: 0.15, //
  take: 23, //
  beatV: 0.1, //
  vary: 0.35, //
  sizeV: 0.18, //
  lifeV: 0.15, //
  sagLife: 0.1, //
  fullK: 1.0, //
  fullT: 0.0, //
  calm: 0.7, //
  fateK: 0.4, //
  heat: 300, //
  early: 0.3, //
  stemK: 0.12, //
  //
  shapeK: 1, //
  col: 0.5, //
  open2: 1.2, //
  openT: 2.2, //
  spread2: 0.15, //
  spreadL: 0.1, //
  fast: 0.22, //
  lip: 1.15, //
  climb: 0.55, //
  //
  headGap: 1, //
  headR: 1.05, //
  headO: 1, //
  oldSt: 1.0, //
  spreadO: 0.4, //
  spreadH: 0.0, //
  pullL0: 0.93,
  pullL1: 1.05, //
  pullF0: 0.95,
  pullF1: 1.05, //
  openF: 1.0,
  openFT: 2.4, //
  climb0: 2.0, //
  punch: 0.8, //
  farStem: 0.8, //
  aliveM: 1.8, //
  sink: 0.1, //
  ...KNOBS,
  ...SIL, //
  ...DSPC, //
  ...CAUC, //
  ...VAP, //
  ...FSC, //
};
export const LIVE = [
  'water',
  'soot',
  'mixk',
  'tear',
  'sun',
  'amb',
  'contrast',
  'detail',
  'warp',
  'evap',
  'cut',
  'edge',
];
