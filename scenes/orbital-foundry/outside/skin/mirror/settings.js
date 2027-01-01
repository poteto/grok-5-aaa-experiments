//
//
export const DEFAULTS = {
  wear: 1, //
  satin: 1, //
  claim: null, //
  wave: 1, //
  lift: 1, //
  waveGain: 1, //
  streaks: 0, //
  linger: 0, //
  spread: 1, //
  shiftUp: 0, //
  //
  stage: true,
  keepTrue: true,
  dark: 0.42,
  darkFar: 0.42,
  slant: 0.5,
  truth: 0.5,
  upright: 1.2,
  along: 0.8,
  turn: null,
  shift: 0,
  depth: 1.2,
  depthNear: 1.3,
  kMin: 0.7,
  kMax: 2.4,
  even: 0.8,
  cover: 0.5,
  stretch: 0.9,
  az: null,
  //
  level: 0.78, //
  meter: 0.9, //
  gain: 1.0,
  contrast: 1.0,
  detail: 0.8,
  local: 0.4,
  skip: 0.06,
  sat: 0.55,
  seaLift: 0.28,
  cloud: 1.28,
  blue: 0.4,
  fall: 0.45,
  air: 0.5,
  glow: 0.35,
  streak: 0.045,
  soft: 1.2, //
  darkTone: [0.022, 0.025, 0.031],
  form: 0.6,
  edge: 0.9,
  hold: [0.8, 0.9],
  tint: 1.25,
  tintKeep: 0.6, //
  //
  lobe: 0.5,
  envAniso: 0.4,
  roughBase: null,
  flapRough: null,
  brush: 0.4,
  aniso: 1.0,
  haze: 0.1,
  hazeWidth: 0.1,
  aa: 0.5,
  aaMax: 0.015,
  //
  glint: 0.1,
  glintCeil: 2.5,
  glintWidth: 1.0,
  stageGlint: true,
  glintKeep: 5,
  glintPull: 50,
  glintAt: -0.25,
  sunHaze: 0.03,
  sunHazeWidth: 0.12,
  scatter: 0.035,
  //
  shadow: 0.8,
  shadowCurve: 1.6,
  shadowTint: [0.88, 0.97, 1.15],
  shadowOnFig: 0.45,
  cast: 1.0,
  castStage: true,
  castKeep: 0.4,
  castTurn: 40,
  castFill: 0.0,
  castSoft: 0.012,
  castReach: 5,
  //
  weldBreak: 1,
  relief: 1,
  //
  near: 1.0,
  nearReach: 6,
  crewGain: 1.0,
  railGain: 1.0,
  screen: 0.3,
  ssr: 0.0,
  lean: true,
  leanSquash: 0.6,
  leanRelief: 0.15,
  figContrast: 0.8,
  figLift: 0.85,
  figOnLit: 0.4,
  figSoft: 0.045,
  figCover: 0.65,
  figFade: 1.0,
  figForm: 0.5,
  flap: 0.7,
  flapBend: 0.8,
  occ: 0.8,
  fill: 1.0,
  door: false,
  refit: true,
  fallback: true,
  debug: 0,
  skyTint: 0, //
  dusk: { level: 0.6, skyTint: 0.7, sat: 0.8, blue: 0.3, figLift: 0.7 }, //
  shots: {
    work: { lift: 1.12, shiftUp: 0.05, linger: 0.2, spread: 1.1, waveGain: 1.3, streaks: 1 },
    close: { waveGain: 1.2 },
  }, //
};

/* 
                                                                                                                         
                                                                                
 */
export const SATIN = {
  earth: [0.38, 0.36, 0.29], //
  dome: [0.41, 0.33, 0.18], //
  domeTo: [0.75, 0.83, 0.98], //
  under: [0.5, 0.35, 0.0], //
  floor: [0.045, 0.04, 0.08], //
  stripe: [10, 9.5, 3.0], //
  stripeW: [0.07, 0.08, 0.2], //
  stripeSoft: [0.5, 0.65, 1.0], //
  stripeNear: [0.85, 0.52, 0.0], //
  nearW: [0.13, 0.17, 0.25], //
  stripe2: [0.4, 0.35, 0.12], //
  halo: [0.03, 0.035, 0.1], //
  breaks: [1.0, 1.0, 0.5], //
  form: [1.0, 1.0, 0.45], //
  crewShade: [0.7, 0.7, 0.7], //
  shadeSoft: [0.025, 0.03, 0.04], //
  farBody: [0.28, 0.3, 0.75], //
  cloud: [0.45, 0.22, 0.03], //
  blur: [0.05, 0.1, 0.2], //
  sat: [1.1, 1.1, 1.05], //
  wave: [0.032, 0.038, 0.02], //
  waveTone: [0.42, 0.4, 0.16], //
  relief: [3.5, 3.5, 2.0], //
  sunA: [0.07, 0.1, 0.2], //
  sunPeak: [1.2, 0.9, 0.3], //
  sunWide: [0.3, 0.38, 0.5], //
  sunTail: [0.03, 0.03, 0.025], //
  body: [0.03, 0.035, 0.04], //
  marks: [0.3, 0.4, 0.5], //
  tone: [1.1, 1.2, 1.3], //
  rings: [0.03, 0.035, 0.035], //
  near: [0.1, 0.18, 0.3], //
  nearCover: [0.65, 0.45, 0.15],
  rough: [0.3, 0.45, 0.65], //
  shadow: [0.9, 0.9, 0.9],
  ease: [1, 1, 1], //
  follow: [0.7, 0.7, 0.7], //
  bias: [0.02, 0.02, 0.02], //
  linger: [0, 0, 0.08], //
  earthShade: [0.66, 0.7, 0.7], //
};
/*                                */
export const ALTS = { duller: { satin: 1.5 } };

export function satinOf(S) {
  const c = Math.max(0, Math.min(2, +S.satin || 0));
  if (c <= 0) return null;
  const o = { c };
  for (const k in SATIN) {
    const [a, b, d] = SATIN[k],
      t = (c - 0.5) / 0.5;
    const v = t <= 1 ? a + (b - a) * Math.max(t, -0.5) : b + (d - b) * (t - 1);
    o[k] = k === 'dome' || k === 'bias' || k === 'domeTo' ? v : Math.max(0, v);
  }
  return { ...o, ...(S.satinLook || {}) };
}

/*                                                                         */
export function worn(S) {
  const w = Math.max(0, Math.min(2, +S.wear || 0)) - 1,
    o = { ...S };
  o.Z = satinOf(S);
  if (o.Z) {
    //
    Object.assign(o, {
      stage: false,
      stageGlint: false,
      lean: false,
      castStage: false,
      castFill: 0,
      ssr: 0,
      screen: 0,
    });
    //
    const own = Math.max(0, Math.min(1, (1 - (o.wave ?? 1)) / 0.6));
    o.Z.relief = 1 + (o.Z.relief - 1) * (1 - 0.3 * own);
    o.Z.form *= 1 - 0.3 * own;
    o.waveGain = 1 + ((o.waveGain ?? 1) - 1) * (1 - own);
    o.Z.sunA *= 1 + 0.15 * w;
    o.Z.body *= 1 + 0.3 * w;
    o.Z.earth *= 1 - 0.08 * w;
  }
  return {
    ...o,
    lobe: o.lobe * (1 + 0.25 * w),
    haze: o.haze * (1 + 0.5 * w),
    scatter: o.scatter * (1 + 0.5 * w),
    sunHaze: o.sunHaze * (1 + 0.4 * w),
    level: o.level * (1 - 0.08 * w),
  };
}
