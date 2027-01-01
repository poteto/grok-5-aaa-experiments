const PALE_LD = [5.2, 3.9, 3.2];
const BROWN_LD = [1.16, 0.81, 0.62];

export const DENDRO_COLORS = {
  rose: { tip: [0.4, 0.21, 0.19], trunk: [0.62, 0.52, 0.5] },
  blush: { tip: [0.42, 0.28, 0.24], trunk: [0.62, 0.54, 0.51] },
  plum: { tip: [0.34, 0.18, 0.2], trunk: [0.58, 0.5, 0.5] },
  coral: { tip: [0.48, 0.23, 0.12], trunk: [0.62, 0.54, 0.47] },
  peach: { tip: [0.5, 0.32, 0.21], trunk: [0.62, 0.56, 0.49] },
  brick: { tip: [0.38, 0.19, 0.12], trunk: [0.58, 0.5, 0.45] },
  ochre: { tip: [0.44, 0.28, 0.17], trunk: [0.62, 0.57, 0.48] },
  honey: { tip: [0.45, 0.32, 0.22], trunk: [0.62, 0.58, 0.5] },
  amber: { tip: [0.38, 0.23, 0.14], trunk: [0.58, 0.52, 0.44] },
  rust: { tip: [0.4, 0.22, 0.14], trunk: [0.54, 0.45, 0.39] },
  clay: { tip: [0.42, 0.28, 0.21], trunk: [0.54, 0.47, 0.42] },
  sienna: { tip: [0.32, 0.19, 0.13], trunk: [0.5, 0.43, 0.38] },
  tan: { tip: [0.38, 0.28, 0.18], trunk: [0.52, 0.46, 0.39] },
  sand: { tip: [0.43, 0.35, 0.25], trunk: [0.54, 0.49, 0.43] },
  umber: { tip: [0.29, 0.22, 0.16], trunk: [0.48, 0.43, 0.38] },
  straw: { tip: [0.43, 0.35, 0.2], trunk: [0.55, 0.51, 0.42] },
  olive: { tip: [0.33, 0.29, 0.18], trunk: [0.5, 0.47, 0.4] },
  wheat: { tip: [0.39, 0.3, 0.17], trunk: [0.53, 0.48, 0.4] },
  dusk: { tip: [0.35, 0.23, 0.22], trunk: [0.52, 0.46, 0.44] },
  mauve: { tip: [0.3, 0.21, 0.23], trunk: [0.5, 0.46, 0.46] },
  fawn: { tip: [0.41, 0.3, 0.27], trunk: [0.54, 0.48, 0.46] },
};

export function muted(c, k, earth = [1.16, 0.98, 0.82]) {
  const l = 0.3 * c[0] + 0.5 * c[1] + 0.2 * c[2];
  return c.map((v, i) => v + (l * earth[i] - v) * k);
}

export const FAMILIES = [
  {
    accent: true,
    dendro: ['coral', 'peach', 'brick'],
    fan: ['orange', 'rust'],
    whip: ['orange', 'tan'],
    crinoid: ['rust', 'ochre'],
  },
  { dendro: ['rose', 'blush', 'plum'], fan: ['red', 'clay'], whip: ['red', 'tan'], crinoid: ['rust'] },
  { dendro: ['ochre', 'honey', 'amber'], fan: ['ochre', 'tan'], whip: ['ochre', 'tan'], crinoid: ['ochre'] },
  { dendro: ['rust', 'clay', 'sienna'], fan: ['rust', 'clay'], whip: ['orange', 'tan'], crinoid: ['rust', 'black'] },
  { dendro: ['tan', 'sand', 'umber'], fan: ['tan', 'brown'], whip: ['tan', 'ochre'], crinoid: ['ochre', 'black'] },
  {
    dendro: ['straw', 'olive', 'wheat'],
    fan: ['ochre', 'brown'],
    whip: ['ochre', 'olive'],
    crinoid: ['olive', 'ochre'],
  },
  { dendro: ['dusk', 'mauve', 'fawn'], fan: ['purple', 'clay'], whip: ['red', 'tan'], crinoid: ['black', 'rust'] },
];

export function dendroMats(kit, name) {
  const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const c1 = DENDRO_COLORS[name];
  const rich = FAMILIES.some((f) => f.accent && f.dendro.includes(name));
  const dim = rich ? 0.85 : 0.62;
  const c0 = { tip: muted(c1.tip, rich ? 0.25 : 0.4).map((v) => v * dim), trunk: c1.trunk.map((v) => v * dim) };
  const trunk = mixc(c0.trunk, c0.tip, 0.32).map((v) => v * 0.95);
  return {
    trunk: kit.material('dendro.trunk.' + name, {
      base: trunk,
      mid: mixc(trunk, c0.tip, 0.5),
      tip: c0.tip,
      gradStart: 0.2,
      gradEnd: 0.7,
      tipStart: 0.78,
      trans: 0.8,
      rough: 0.6,
      spec: 0.0,
      thickMM: 1.6,
      thickTip: 0.8,
      ldMM: [4.0, 3.3, 2.8],
      wrap: 32.6,
      pattern: 30,
      patFreq: 4.0,
      patStrength: 0.6,
      variation: 0.15,
    }),
    polyp: kit.material('dendro.polyp.' + name, {
      base: c0.tip.map((v) => v * 0.85),
      mid: c0.tip,
      tip: mixc(c0.tip, c0.trunk, 0.2),
      gradStart: 0.1,
      gradEnd: 0.6,
      tipStart: 0.72,
      trans: 0.7,
      rough: 0.7,
      spec: 0.02,
      thickMM: 3.0,
      thickTip: 0.8,
      ldMM: [3.8, 3.4, 3.1],
      wrap: 24.6,
      variation: 0.35,
    }),
  };
}

export const FAN_COLORS = {
  purple: [0.32, 0.13, 0.14],
  red: [0.44, 0.16, 0.11],
  orange: [0.52, 0.26, 0.12],
  ochre: [0.52, 0.34, 0.15],
  rust: [0.46, 0.22, 0.12],
  brown: [0.34, 0.22, 0.13],
  tan: [0.46, 0.32, 0.19],
  clay: [0.44, 0.27, 0.18],
};

const aged = (c, k, brown = 0.25) => c.map((v, i) => (v * (1 - brown) + [0.16, 0.09, 0.05][i] * brown) * k);
const young = (c, k, pale = 1) => {
  const l = (c[0] + c[1] + c[2]) / 3;
  return c.map((v) => Math.min(0.8, (v * (1 - 0.15 * pale) + (l * 0.15 + 0.02) * pale) * k));
};
export function fanMats(kit, name) {
  const c0 = FAN_COLORS[name],
    lum = 0.3 * c0[0] + 0.5 * c0[1] + 0.2 * c0[2];
  const c = muted(c0, 0.4).map((v) => v * Math.min(1, Math.pow(0.25 / lum, 0.7)));
  const common = {
    base: aged(c, 0.7, 0.15),
    mid: c,
    tip: young(c, 1.08, 0.2),
    gradStart: 0.1,
    gradEnd: 0.6,
    tipStart: 0.85,
    rough: 0.65,
    spec: 0.03,
    thickMM: 5,
    thickTip: 0.8,
    ldMM: [3.0, 2.3, 1.8],
    variation: 0.5,
  };
  return {
    axis: kit.material('fan.axis.' + name, {
      ...common,
      trans: 0.3,
      wrap: 0.35,
      pattern: 6,
      patFreq: 220,
      patStrength: 0.4,
      sheen: 0.2,
    }),
    plate: kit.material('fan.plate.' + name, { ...common, trans: 0.35, wrap: 28.25 }),
  };
}

export const WHIP_COLORS = {
  red: [0.38, 0.19, 0.14],
  orange: [0.44, 0.29, 0.16],
  white: [0.52, 0.5, 0.45],
  ochre: [0.44, 0.36, 0.2],
  olive: [0.26, 0.24, 0.14],
  tan: [0.38, 0.3, 0.2],
};
export function whipMat(kit, name) {
  const c = WHIP_COLORS[name];
  return kit.material('whip.' + name, {
    base: aged(c, 0.5, 0.4),
    mid: c,
    tip: young(c, 1.1),
    gradStart: 0.02,
    gradEnd: 0.3,
    tipStart: 0.86,
    trans: 0.2,
    rough: 0.7,
    spec: 0.03,
    thickMM: 4,
    ldMM: [3.0, 2.3, 1.8],
    wrap: 0.3,
    pattern: 6,
    patFreq: 90,
    patStrength: 0.8,
    variation: 0.5,
    sheen: 0.25,
  });
}

export const CRINOID_COLORS = {
  ochre: { arm: [0.4, 0.3, 0.14], band: [0.18, 0.1, 0.06] },
  rust: { arm: [0.34, 0.13, 0.09], band: [0.48, 0.42, 0.32] },
  black: { arm: [0.06, 0.05, 0.045], band: [0.4, 0.37, 0.3] },
  olive: { arm: [0.22, 0.22, 0.12], band: [0.44, 0.41, 0.28] },
};
export function crinoidMats(kit, name) {
  const c = CRINOID_COLORS[name];
  return {
    arm: kit.material('crinoid.arm.' + name, {
      base: c.arm,
      mid: c.arm,
      tip: c.band,
      tipStart: 0.97,
      trans: 0.1,
      rough: 0.6,
      spec: 0.03,
      thickMM: 2,
      ldMM: BROWN_LD,
      wrap: 0.4,
      pattern: 4,
      patFreq: 9,
      patStrength: 0.8,
      variation: 0.15,
    }),
    pin: kit.material('crinoid.pin.' + name, {
      base: c.arm,
      mid: c.arm,
      tip: c.band,
      tipStart: 0.97,
      trans: 0.35,
      rough: 0.6,
      spec: 0.03,
      thickMM: 0.6,
      ldMM: PALE_LD,
      wrap: 0.5,
      pattern: 4,
      patFreq: 9,
      patStrength: 0.8,
      variation: 0.2,
      sheen: 0.3,
    }),
  };
}
