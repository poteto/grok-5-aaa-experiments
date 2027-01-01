import { skin } from './yard-base.js';
//
//
//
//
//

const paint = (color, o = {}) => ({
  layer: 'trim',
  paintOver: true,
  color,
  wear: 0.8,
  grime: 0.3,
  detail: 0.3,
  decals: 0.06,
  macro: 0.4,
  ...o,
});
const trimMetal = (color, o = {}) => ({
  layer: 'trim',
  colorize: true,
  color,
  rough: 1.05,
  wear: 0.3,
  grime: 0.3,
  detail: 0.5,
  decals: 0,
  macro: 0.4,
  aniso: -0.4,
  ...o,
});
const plating = (layer, color, o = {}) => ({
  layer,
  paintize: true,
  color,
  wear: 0.8,
  grime: 0.3,
  detail: 0.15,
  decals: 0.25,
  macro: 0.7,
  tintVar: 0.03,
  ...o,
});
const lamp = (color, emissive) => ({ untextured: true, color, rough: 0.3, metal: 0, emissive, emissiveMode: 1 });

//
//
const finish = (color, rough, metal, o = {}) => ({
  finish: true,
  layer: metal > 0.5 ? 'trim' : 'hullB',
  color,
  rough,
  metal,
  normalStrength: 0.25,
  uvScale: 0.5,
  wear: 0.35,
  grime: 0.4,
  detail: 0.15,
  macro: 0.6,
  tintVar: 0.03,
  ...o,
});

const HOTN = 24;
export const hotMat = (t) =>
  t < 0.06 ? 'fDark' : 'hGlow' + Math.max(0, Math.min(HOTN - 1, Math.round(t * (HOTN - 1))));
const HOTS = {};
for (let i = 0; i < HOTN; i++) {
  const t = i / (HOTN - 1);
  HOTS['hGlow' + i] = { hot: [0.6 + 7.5 * t ** 1.5, 0.05 + 2.9 * t ** 2.3, 0.005 + 0.8 * t ** 5] };
}
//
const pin = (f, t, zone, ls = 2.2) => ({
  pin: { finishId: f, tint: typeof t === 'number' ? [t, t, t] : t, zone, ls },
  color: [0.5, 0.5, 0.5],
});
export const YARD_MATERIALS = {
  cSeam: pin(1, [0.8, 0.8, 0.82], 'plain', 1.5),
  cHull: pin(1, [1.25, 1.25, 1.24], 'armour', 2.6),
  cHullB: pin(1, [0.95, 0.97, 1.0], 'armour', 2.2),
  cHullD: pin(1, [0.6, 0.62, 0.66], 'plain', 2),
  cHeat: pin(10, [0.8, 0.78, 0.78], 'bare', 2),
  cFrame: pin(9, [0.75, 0.75, 0.76], 'bare', 1.6),
  cCloth: pin(4, [0.78, 0.78, 0.77], 'insulated', 1.5),
  cArm: pin(4, [0.9, 0.9, 0.88], 'insulated', 1.2),
  cRad: pin(14, [0.62, 0.63, 0.66]),
  ...HOTS,
  nLat: plating('trim', [0.46, 0.47, 0.48]),
  nLatB: finish([0.5, 0.52, 0.55], 0.5, 0.6),
  nCrane: plating('trim', [0.5, 0.42, 0.28]),
  nSkin: plating('trim', [0.64, 0.64, 0.63]),
  nSkinB: plating('trim', [0.52, 0.52, 0.52]),
  nSkinD: plating('trim', [0.4, 0.4, 0.41]),
  nSkinC: plating('trim', [0.36, 0.37, 0.39]),
  gPane: lamp([0.05, 0.05, 0.05], [10, 6.6, 3.4]),
  gPaneDim: lamp([0.05, 0.05, 0.05], [4.5, 3.4, 2.2]),
  //
  gCloth: skin('blanketSkin', [0.5, 0.49, 0.45], 0.75, 0, { normalStrength: 0.7 }),
  gChord: finish([0.25, 0.265, 0.285], 0.5, 0.7, { layer: 'structSkin', grime: 0.5 }),
  gClothB: skin('blanketSkin', [0.6, 0.58, 0.53], 0.75, 0, { normalStrength: 0.7 }),
  gGlass: { untextured: true, color: [0.04, 0.04, 0.045], rough: 0.2, metal: 0 },
  //
  sBigGold: skin('blanketSkin', [0.85, 0.5, 0.13], 0.46, 0.75, { kind: 2, scale: 1.0036, offset: 0 }),
  sBigBare: skin('structSkin', [0.6, 0.61, 0.62], 0.45, 0.7, { scale: 0.5018, offset: 0 }),
  sShaft: skin('plateSkin', [0.42, 0.43, 0.45], 0.48, 0.45, { scale: 0.4712, offset: 0 }),
  sHub: skin('plateSkin', [0.44, 0.45, 0.46], 0.5, 0.3, { scale: 1.08, offset: 0 }),
  sSpoke: finish([0.54, 0.55, 0.57], 0.5, 0.6, { layer: 'trim', normalStrength: 0.2 }),
  sCollar: finish([0.3, 0.305, 0.315], 0.5, 0.5, { layer: 'trim', normalStrength: 0.2 }),
  sHull: { layer: 'hullSkin', color: [1.08, 1.08, 1.08], normalStrength: 0.8, detail: 0.8 },
  sRing: { layer: 'ringSkin', color: [1.1, 1.1, 1.1], detail: 0.8, offset: (-Math.PI * 500) / 48 },
  sRad: { layer: 'radSkin', kind: 3, color: [1.2, 1.2, 1.2], detail: 0.3 },
  sTankGold: { layer: 'sphereSkin', kind: 2, color: [1.15, 0.66, 0.16], metal: 0.7, rough: 0.85, detail: 1 },
  sTankWhite: { layer: 'sphereSkin', kind: 2, color: [0.85, 0.84, 0.81], metal: 0.2, rough: 1.1, detail: 1 },
  //
  dKeel: finish([0.36, 0.39, 0.43], 0.5, 0.4, { layer: 'structSkin', normalStrength: 0.8, macro: 0.8 }),
  //
  dRib: finish([0.55, 0.555, 0.56], 0.48, 0.5, { layer: 'structSkin', normalStrength: 0.7, uvScale: 1.5, macro: 0.8 }),
  //
  dChord: finish([0.68, 0.69, 0.7], 0.45, 0.85, { layer: 'trim', normalStrength: 0.3, uvScale: 0.5, aniso: -0.3 }),
  //
  dJoint: finish([0.28, 0.285, 0.295], 0.5, 0.65, { layer: 'plateSkin', normalStrength: 0.6, uvScale: 1, grime: 0.5 }),
  //
  dBrace: finish([0.5, 0.51, 0.52], 0.48, 0.65, { layer: 'trim', normalStrength: 0.3, uvScale: 0.5, wear: 0.1 }),
  //
  dRecess: finish([0.13, 0.135, 0.145], 0.7, 0.1, {
    layer: 'structSkin',
    grime: 0.5,
    normalStrength: 0.9,
    uvScale: 1.5,
  }),
  //
  dMech: finish([0.6, 0.37, 0.1], 0.5, 0.1, { layer: 'trim', normalStrength: 0.3, uvScale: 0.6, wear: 0.6 }),
  //
  dRam: finish([0.75, 0.75, 0.75], 0.34, 1.0, { layer: 'trim', normalStrength: 0.1, uvScale: 0.5, wear: 0 }),
  //
  dModule: skin('blanketSkin', [0.64, 0.63, 0.6], 0.75, 0, { normalStrength: 0.7 }),
  //
  dDeck: finish([0.32, 0.325, 0.33], 0.6, 0.4, {
    layer: 'deck',
    normalStrength: 0.9,
    uvScale: 0.6,
    pitch: 3,
    aspect: 1,
    seam: 0.8,
  }),
  //
  dCargoA: finish([0.36, 0.17, 0.11], 0.65, 0, {
    layer: 'trim',
    normalStrength: 0.2,
    pitch: 1.5,
    aspect: 6,
    seam: 0.8,
    tintVar: 0.12,
  }),
  dCargoB: finish([0.2, 0.27, 0.27], 0.65, 0, {
    layer: 'trim',
    normalStrength: 0.2,
    pitch: 1.5,
    aspect: 6,
    seam: 0.8,
    tintVar: 0.12,
  }),
  dCargoC: finish([0.52, 0.5, 0.45], 0.65, 0, {
    layer: 'trim',
    normalStrength: 0.2,
    pitch: 1.5,
    aspect: 6,
    seam: 0.8,
    tintVar: 0.1,
  }),
  //
  dTankGold: skin('blanketSkin', [0.82, 0.49, 0.14], 0.48, 0.7, { kind: 2 }),
  dTankSilver: skin('blanketSkin', [0.7, 0.7, 0.69], 0.52, 0.6, { kind: 2 }),
  //
  dHot: finish([0.38, 0.36, 0.345], 0.55, 0.6, {
    layer: 'structSkin',
    normalStrength: 0.8,
    uvScale: 1.5,
    grime: 0.7,
    macro: 1.2,
    heat: 1.2,
  }),
  //
  //
  fHot: finish([0.34, 0.35, 0.37], 0.45, 0.9, {
    layer: 'ti',
    normalStrength: 0.6,
    uvScale: 0.6,
    pitch: 5,
    aspect: 3,
    seam: 0.15,
    wear: 0.5,
    grime: 0.8,
    macro: 1,
    heat: 1.3,
  }),
  fShell: finish([0.4, 0.41, 0.43], 0.5, 0.8, {
    layer: 'alu',
    normalStrength: 0.7,
    uvScale: 0.6,
    pitch: 4.5,
    aspect: 2.5,
    seam: 0.35,
    grime: 0.9,
    macro: 1,
    heat: 1.4,
  }),
  fGate: finish([0.17, 0.175, 0.19], 0.52, 0.7, {
    layer: 'ti',
    normalStrength: 0.5,
    uvScale: 0.8,
    grime: 0.7,
    heat: 1.1,
  }),
  fDark: finish([0.22, 0.225, 0.235], 0.5, 0.75, {
    layer: 'ti',
    normalStrength: 0.5,
    uvScale: 0.8,
    grime: 0.7,
    heat: 1.1,
  }),
  fCoil: finish([0.62, 0.38, 0.28], 0.4, 0.9, {
    layer: 'trim',
    normalStrength: 0.3,
    uvScale: 0.8,
    grime: 0.4,
    heat: 0.5,
  }),
  fCeramic: finish([0.15, 0.145, 0.14], 0.85, 0, {
    layer: 'dark',
    normalStrength: 0.6,
    uvScale: 1,
    pitch: 1.5,
    aspect: 1.5,
    seam: 0.15,
    grime: 0.8,
    heat: 1.2,
  }),
  fPaint: finish([0.26, 0.28, 0.3], 0.55, 0.05, {
    layer: 'trim',
    normalStrength: 0.3,
    uvScale: 0.6,
    wear: 0.6,
    grime: 0.5,
    macro: 0.8,
    heat: 0.7,
  }),
  fFrame: finish([0.36, 0.37, 0.39], 0.48, 0.7, {
    layer: 'structSkin',
    normalStrength: 0.7,
    uvScale: 1.5,
    pitch: 4,
    aspect: 3,
    seam: 0.2,
    grime: 0.8,
    macro: 1,
    heat: 1.1,
  }),
  fRoll: finish([0.55, 0.55, 0.56], 0.38, 0.9, {
    layer: 'trim',
    normalStrength: 0.1,
    uvScale: 0.8,
    wear: 0,
    heat: 0.5,
  }),
  fBrace: finish([0.3, 0.3, 0.3], 0.5, 0.85, { layer: 'trim', normalStrength: 0.3, uvScale: 0.5, wear: 0.1 }),
  fMast: finish([0.27, 0.265, 0.26], 0.5, 0.85, {
    layer: 'ti',
    normalStrength: 0.5,
    uvScale: 0.8,
    grime: 0.5,
    macro: 1,
  }),
  //
  dMark: finish([0.62, 0.61, 0.58], 0.6, 0, { layer: 'trim', normalStrength: 0.1, wear: 0.4 }),
  dMarkRed: finish([0.45, 0.09, 0.06], 0.6, 0, { layer: 'trim', normalStrength: 0.1, wear: 0.4 }),
  dWindows: {
    layer: 'windows',
    emissive: [2.4, 1.9, 1.35],
    wear: 0.2,
    grime: 0.2,
    detail: 0.1,
    decals: 0,
    macro: 0.2,
    uvOffset: 0,
  },
  dLampRed: lamp([0.5, 0.05, 0.05], [12, 0.8, 0.4]),
  dLampNav: lamp([0.6, 0.5, 0.4], [9, 6, 3]),
  //
  yPaintGrey: paint([0.39, 0.4, 0.4]),
  yPaintYellow: paint([0.78, 0.51, 0.04], { wear: 0.9 }),
  yPaintOrange: paint([0.8, 0.27, 0.035], { wear: 0.9 }),
  yPaintRed: paint([0.56, 0.05, 0.035]),
  yPaintBlue: paint([0.12, 0.2, 0.32]),
  yPaintGreen: paint([0.15, 0.27, 0.18]),
  //
  yHullGrey: skin('plateSkin', [0.3, 0.315, 0.33], 0.5, 0.2),
  yPrimer: skin('plateSkin', [0.42, 0.42, 0.34], 0.6, 0),
  yPrimerRed: skin('plateSkin', [0.4, 0.18, 0.12], 0.6, 0),
  yHullStripe: skin('plateSkin', [0.3, 0.08, 0.05], 0.5, 0),
  yDeckDark: {
    layer: 'deck',
    color: [0.8, 0.8, 0.82],
    wear: 0.5,
    grime: 0.4,
    detail: 0.4,
    decals: 0,
    macro: 0.5,
    uvOffset: 0,
  },
  //
  yTrussNode: trimMetal([0.42, 0.42, 0.43], { rough: 1.2, grime: 0.4 }),
  yAluTrim: trimMetal([0.86, 0.87, 0.87], { rough: 1.1, grime: 0.2 }), //
  yTiHeat: {
    layer: 'ti',
    color: [1.0, 0.86, 0.72],
    wear: 0.3,
    grime: 0.2,
    detail: 0.45,
    decals: 0,
    macro: 0.5,
    aniso: -0.5,
  },
  yNiobium: trimMetal([0.36, 0.35, 0.38], { rough: 1.15, grime: 0.2 }), //
  yBrass: trimMetal([0.95, 0.75, 0.42], { rough: 0.9 }),
  //
  yCable: paint([0.045, 0.045, 0.05], { wear: 0.1, grime: 0.3, decals: 0, normalStrength: 0.15, rough: 1.3 }),
  yCableOrange: paint([0.48, 0.17, 0.035], { wear: 0.1, grime: 0.3, decals: 0, normalStrength: 0.15, rough: 1.3 }),
  yRubber: paint([0.035, 0.035, 0.037], { wear: 0.05, grime: 0.3, decals: 0, normalStrength: 0.2, rough: 1.5 }),
  yKapton: {
    layer: 'mli',
    colorize: true,
    color: [0.8, 0.42, 0.12],
    rough: 1.3,
    clearcoat: 1.0,
    coatRough: 0.12,
    coatFollow: true,
    wear: 0,
    grime: 0.1,
    detail: 0.1,
    decals: 0,
    macro: 0.4,
    normalStrength: 0.35,
  },
  //
  yRadWarm: {
    layer: 'rad',
    color: [0.42, 0.39, 0.38],
    emissive: [0.05, 0.01, 0.002],
    emissiveMode: 1,
    wear: 0.3,
    grime: 0.4,
    detail: 0.2,
    decals: 0,
    macro: 0.5,
    uvOffset: 0,
  },
  yRadHot: {
    layer: 'ti',
    color: [0.6, 0.55, 0.52],
    emissive: [0.9, 0.18, 0.04],
    emissiveMode: 1,
    wear: 0,
    grime: 0.3,
    detail: 0.4,
    decals: 0,
    macro: 0.4,
  },
  yRefractory: plating('dark', [2.6, 2.4, 2.2], { wear: 0.3, grime: 0.6, decals: 0, rough: 1.4 }),
  //
  yLampWhite: lamp([0.8, 0.8, 0.8], [30, 28, 25]),
  yLampWarm: lamp([0.8, 0.7, 0.6], [24, 15, 7]),
  yLampCool: lamp([0.7, 0.8, 0.9], [16, 22, 30]),
  yLampRed: lamp([0.5, 0.05, 0.05], [30, 1.5, 0.8]),
  yLampGreen: lamp([0.05, 0.5, 0.1], [1.5, 26, 5]),
  yLampAmber: lamp([0.6, 0.4, 0.05], [30, 14, 1.5]),
  yLampDim: lamp([0.5, 0.5, 0.5], [3, 2.6, 2.0]),
  yFieldGlow: lamp([0.3, 0.35, 0.45], [1.2, 2.2, 4.5]),
  yGlowHot: { ...lamp([0.1, 0.05, 0.02], [40, 12, 2.5]), rough: 0.6 },
  yGlowDeep: { ...lamp([0.1, 0.05, 0.02], [12, 2.6, 0.4]), rough: 0.6 },
  yGlassDark: { untextured: true, color: [0.02, 0.025, 0.03], rough: 0.06, metal: 0.2 },
  //
  yWindowsDim: {
    layer: 'windows',
    emissive: [2.2, 1.6, 1.05],
    wear: 0.3,
    grime: 0.2,
    detail: 0.2,
    decals: 0,
    macro: 0.3,
    uvOffset: 0,
  },
  yWindowsHab: {
    layer: 'windows',
    emissive: [2.8, 2.1, 1.4],
    wear: 0.3,
    grime: 0.2,
    detail: 0.2,
    decals: 0,
    macro: 0.3,
    uvOffset: 0,
  },
  yWindowsLow: {
    layer: 'windows',
    emissive: [1.2, 0.92, 0.64],
    wear: 0.3,
    grime: 0.2,
    detail: 0.2,
    decals: 0,
    macro: 0.3,
    uvOffset: 0,
  },
};

export function defineYardMaterials(matLib) {
  for (const [name, def] of Object.entries(YARD_MATERIALS)) matLib.add(name, def);
}

//
//
export const MAT_ALIAS = {
  yTruss: 'steel',
  yGalv: 'yAluTrim',
  yAlu: 'yAluTrim',
  ySteelDark: 'yTrussNode',
  yAluDark: 'yTrussNode',
  yPaintWhite: 'white',
  yTrussWhite: 'white',
  yHullDark: 'dark',
  yBeta: 'betaCloth',
  yMliWhite: 'betaCloth',
  yMliBlack: 'mliBlack',
  ySolar: 'solar',
  yDeckLight: 'deck',
  yRadDark: 'rad',
  yTiBlue: 'ti',
};
export const aliasMat = (m) => MAT_ALIAS[m] || m;
