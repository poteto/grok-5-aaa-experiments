export const SHAPE = { level: 17, steelTop: 3 };

export function strengths(G, { sauce = 1, gloss = 1, core = 1 } = {}) {
  const o = { ...G };
  if (sauce !== 1) {
    const k = sauce - 1,
      up = Math.max(0, k),
      dn = Math.max(0, -k);
    o.alb = G.alb * Math.pow(0.8, k);
    o.hue = [G.hue[0] * (1 + 0.15 * up), G.hue[1] * (1 - 0.05 * up), G.hue[2]];
    o.even = Math.min(1, G.even * (1 - 0.8 * dn + 0.4 * up));
    o.sat = Math.max(0.5, G.sat * (1 - 0.45 * dn + 0.2 * up));
    o.sat2 = Math.max(0.6, G.sat2 * (1 - 0.3 * dn + 0.15 * up));
    o.sauceK = G.sauceK * sauce;
    o.spread = G.spread * (1 - 0.5 * dn);
    o.char = G.char * (1 + 0.5 * k);
  }
  o.shine = G.shine * gloss;
  o.dark = G.dark * core;
  return o;
}

export const GRADE = {
  mix: 1,
  steelMix: 1,
  show: 0,
  solo: 0,
  shine: 1,
  dark: 1,
  hue: [1.5, 1.02, 0.06],
  even: 0.55,
  sat: 1.5,
  soy: [1.0, 1.0, 0.8],
  alb: 0.95,
  char: 0.7,
  spread: 1.3,
  key: 1.1,
  fill: 0.38,
  fillAir: 1.1,
  gloss: 0.4,
  haze: 0.5,
  thru: 0.6,
  fire: 0.9,
  fireAir: 0.3,
  shape: 0.8,
  shapeLo: 0.55,
  shapeHi: 1.3,
  core: 0.6,
  coreCol: [0.7, 0.6, 0.42],
  darkAir: 0.9,
  crev: 0.45,
  floor: 0.035,
  inner: 0.2,
  innerCol: [1.0, 0.55, 0.12],
  sat2: 1.3,
  contrast: 1.2,
  pivot: 0.3,
  ceil: 1.0,
  ceilAir: 0.85,
  sheen: 0.6,
  sheenW: 0.35,
  sheenTint: 0.7,
  halo: 0.4,
  glint: 26,
  glintW: 0.16,
  glintAir: 1.8,
  sideAt: 0.5,
  share: 0.5,
  sheenBase: 0.15,
  sheenCol: [1.0, 0.93, 0.8],
  scatter: 4,
  breakup: 1.0,
  oilAt: 0.58,
  bead: 22,
  glow: 0.35,
  rim: 0.35,
  glowCol: [1.0, 0.68, 0.2],
  dodge: 0.35,
  burn: 0.4,
  sauceK: 0.6,
  glowK: 0.8,
  veg: 1.12,
  vegSat: 1.18,
  vegHue: 0.5,
  vegFill: 0.7,
  vegGloss: 0.9,
  carrot: 0.7,
  chili: 1.15,
  pale: 0.7,
  meat: 0.78,
  meatCol: [1.0, 0.85, 0.6],
  meatSat: 1.15,
  meatGloss: 1.1,
  bed: 1.03,
  air: 1.36,
  steel: 0.85,
  steelCol: [1.0, 0.95, 0.9],
  steelGloss: 0.75,
  steelHaze: 0.04,
  film: 0.3,
  filmR: 0.25,
  filmFlat: 0.2,
  probe: 2.6,
  probeR: 0.5,
  probeToe: 1.2,
  probeK: 3.5,
  probeFlat: 0.3,
  smear: 0.8,
  steelTop: 2.5,
  steelSheen: 0.8,
  steelW: 0.22,
  steelOut: 1.0,
  steelRim: 1.2,
};
