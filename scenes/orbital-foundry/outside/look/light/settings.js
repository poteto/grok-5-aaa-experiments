//
//
export const LIGHT = {
  //
  preset: null, //
  //
  sunLevel: 2.5,
  sunGain: 1.0,
  sunTint: [1, 1, 1],
  //
  //
  //
  fill: 1.0,
  fillTint: [1.0, 1.0, 1.0],
  fillSat: 1.0,
  earthLevel: 0.05,
  earthFollow: 0.1,
  earthContrast: 0.9,
  earthMax: 0.6,
  //
  //
  far: { on: true, follow: 0.5, dim: 0.06, least: 0.85, focus: 0.5, lean: 0.05, most: 1.8 },
  //
  //
  side: {
    share: 0.55,
    wrap: 0.15,
    sat: 1.0,
    tint: [0.85, 0.97, 1.19],
    warm: [1.1, 0.99, 0.86],
    warmth: 0,
    shadow: 0.7,
  },
  //
  hullBounce: 1.0,
  bounce: {
    scatter: 0.3,
    gloss: 0.15,
    power: 3,
    earth: 0.5,
    tile: 0.08,
    tint: [0.93, 0.98, 1.08],
    shadow: 0.5,
    level: 0.07,
    steady: 0.6,
  },
  //
  bodies: { occlusion: 0.8, bounce: 0.7, multi: 1.4, pack: true, albedo: [0.7, 0.7, 0.7], tint: [0.98, 1.0, 1.03] },
  //
  shadeGain: 1.0,
  shadeFloor: 0.0,
  shadeLevel: 0.045, //
  backlit: 0.0, //
  shadeShape: 1.6, //
  shadeLift: 0.014, //
  liftLean: 0.7, //
  shadeCeil: 0.28, //
  relief: 2.4, //
  //
  withFolds: { at: 1.8, level: 1.2, lift: 1.5, bounce: 1.2, aoBounce: 0.3, room: 1.25, roomBounce: 1.15 },
  ao: 1.0,
  aoBounce: 0.3, //
  sunCavity: 0.2, //
  reflect: 1.4,
  reflectSteady: 0.5, //
  satin: 0.6, //
  hullMirror: 0.5, //
  //
  //
  //
  //
  metal: {
    on: true,
    amount: 1,
    rough: 0.42,
    calm: 0.6,
    blur: 0.15,
    limb: 0.35,
    sun: 0.6,
    glint: [0.35, 0.6],
    scatter: 0.0,
    aniso: 0.6,
    bodies: 0.3,
    detail: 0.3,
    sat: 0.85,
    gain: 1.0,
    even: 0,
    pivot: 0.2,
  },
  rim: true,
  rimGain: 1.0,
  lean: true, //
  rimSun: [0.05, 0.12, 0.45], //
  diffuseRough: 0.05,
  clothSheen: 1.0,
  shoulder: [0.46, 0.4], //
  shoulderKeep: 0.7, //
  specLimit: 3, //
  interior: 0.8, //
  //
  //
  tiles: { on: true, sun: 1.0, glint: 0.5, fill: 3.5, env: 1.2, sheen: 0.03 },
  //
  //
  room: {
    door: 1.0,
    throat: 0.07,
    bounce: 2.6,
    ambient: 0.28,
    fall: 0.35,
    inSun: 0.6,
    lamps: 0.08,
    lampTint: [0.95, 1, 1.08],
    tint: [0.88, 0.99, 1.2],
    hatch: {},
    bay: { lamps: 2.5, ambient: 2.1, throat: 1.05, bounce: 0.5 },
  },
  keepBaked: false, //
  //
  env: 1.4,
  fillK: 2.2,
  fillFloor: 0.0,
  fillLean: 0.25,
  occ: 0.9,
  keep: 0.8,
  steelRough: [0.14, 0.4],
  sheen: 0.3,
  sheenRough: 0.6,
  aniso: 0.5,
  sunSheen: 0.0,
  //
  //
  steel: {
    env: 2.2,
    hold: [0.5, 0.8],
    rough: 0.17,
    stretch: 0.12,
    contrast: 1.1,
    sat: 1.0,
    keep: 0.18,
    sun: 0.05,
    sunWidth: 0.04,
    wide: [0.7, 0.22],
    sunWide: 0.0,
    floor: 0.02,
    ssr: 0.0,
    //
    //
    //
    //
    mirror: {
      gain: 1.0,
      f0: 1.0,
      flap: 1.0,
      blur: 0.016,
      stretch: 0.015,
      edgeSoft: 0.01,
      sat: 1.0,
      shadow: 0.65,
      scatter: 0.005,
      ringStep: 0.06,
      keep: 0.0,
      sunSheen: 0.015,
      form: 1.0,
      reliefMax: 0,
      skinTint: 0.1,
      glint: 4,
      glintWidth: 0.018,
      halo: 0.15,
      relief: 1.3,
      tilt: 0.025,
      bow: 0.025,
      pull: 0.015,
      extra: 0,
      near: 0.8,
      crewGain: 1.1,
      crewCover: 0.25,
      railGain: 0.9,
      nearSoft: 0.05,
      ssr: 0.6,
      ssrReach: 5,
      ssrGain: 1.0,
      ssrSoft: 0.0,
      march: true,
      hold: 0,
      close: {
        blur: 0.02,
        stretch: 0.03,
        shadow: 0.5,
        ringStep: 0.04,
        hold: 2.0,
        form: 0.6,
        reliefMax: 0.06,
        skinTint: 0.7,
        //
        dull: 0.8,
        grain: 0.05,
        fine: 0.4,
        dullSun: 0.05,
        glint: 5,
        glintWidth: 0.014,
        glintLong: 4,
        halo: 0.1,
        relief: 0.85,
        crewCover: 0.0,
        ssr: 0.4,
        ssrGain: 1.1,
        ssrSoft: 0.03,
        ssrFlat: 0.1,
        ssrCon: 0.6,
        ssrLift: 1.05,
        ssrFar: 2.2,
        march: false,
      },
    },
  },
  sharedSky: true,
  sharedGain: 1.0, //
  sharedSteel: {}, //
  fittings: 0.0,
  tileSheen: 0.03,
  wave: null, //
  dielectric: 0.6,
  visor: 1.3,
  visorTint: [1.0, 0.8, 0.62],
  visorRough: 0.03,
  visorSat: 1.0,
  visorFloor: 0.01,
  visorCompress: 0.4,
  visorOwner: 'gear', //
  //
  visorView: {
    on: 1,
    above: 16,
    spread: 0.55,
    lean: [0.4, 0.3, 1.0],
    turn: 1,
    earth: 1.0,
    shrink: 1.8,
    soft: 0.6,
    hull: 0.5,
    hullGain: 1.0,
    hullSat: 1.0,
    ssr: 0.3,
  },
  headR: 0.3,
  visorByHead: true,
  visorGlassy: 1,
  hull: 1.0,
  hullGain: 1.0, //
  ssr: 0.8,
  ssrReach: 6,
  space: 0.004,
  exposure: null,
  hold: [0.5, 1.2],
  holdWhite: [0.7, 0.8], //
  wrap: 0.4, //
  //
  engine: { rake: 0.1, ind: 0.45, specSky: 0.15, specBounce: 0.6, surround: 0, glint: 0, sunSpec: 0, planet: 0 },
};

//
export const PRESETS = {
  //
  duller: {
    metal: {
      rough: 0.65,
      calm: 1.0,
      blur: 0.3,
      limb: 0.7,
      sun: 0.4,
      glint: [0.18, 0.35],
      scatter: 0.04,
      aniso: 0.2,
      bodies: 0,
      detail: 0,
      sat: 0.8,
      even: 0.5,
      pivot: 0.2,
    },
  },
  //
  warm: {
    side: { warmth: 0.85, tint: [1, 1, 1] },
    bounce: { tint: [1.22, 0.97, 0.76] },
    bodies: { tint: [1.18, 0.98, 0.8] },
    room: { lampTint: [1, 0.95, 0.88], tint: [1.06, 0.99, 0.9] },
  },
};
