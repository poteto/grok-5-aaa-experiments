const met = (f, color, rough, x = {}, t = {}) => ({
  over: {
    kind: 'metal',
    pattern: 'turned',
    baseColor: color,
    metallic: 1,
    roughness: rough,
    anisotropy: 0.3,
    clearcoat: 0,
    doubleSided: false,
  },
  d: {
    pattern: 'turned',
    metal: 1,
    color,
    rough,
    aniso: f === 1 ? 0.1 : 0.5,
    tarnish: 0.2,
    age: 0.4,
    ...x,
    _tune: { con: 0.5, haze: 0.1, fin: f, big: 60, ...t },
  },
});
const die = (f, pattern, color, rough, x = {}, t = {}, o = {}) => ({
  over: {
    kind: 'generic',
    pattern: 'plain',
    baseColor: color,
    metallic: 0,
    roughness: rough,
    clearcoat: x.coat || 0,
    clearcoatRoughness: x.coatRough ?? 0.3,
    doubleSided: false,
    ...o,
  },
  d: { pattern, metal: 0, color, rough, translucency: 0, coat: 0, age: 0.5, ...x, _tune: { fin: f, ...t } },
});
export const MATS = {
  prBlued: { ...met(1, [0.17, 0.2, 0.38], 0.28), mode: 10 },
  prPolish: { ...met(1, [0.6, 0.61, 0.63], 0.2), mode: 10 },
  prBevel: { ...met(1, [0.62, 0.63, 0.65], 0.14, {}, { con: 0.1 }), mode: 10 },
  prStripe: { ...met(2, [0.52, 0.53, 0.55], 0.3, { aniso: 0.5 }), mode: 10 },
  prSun: { ...met(3, [0.48, 0.49, 0.51], 0.3, { aniso: 0.6 }), mode: 10 },
  prSatin: { ...met(4, [0.47, 0.48, 0.5], 0.3), mode: 10 },
  prDull: { ...met(4, [0.36, 0.37, 0.39], 0.4), mode: 10 },
  prGilt: { ...met(4, [0.88, 0.73, 0.48], 0.3), mode: 10 },
  prRim: { ...met(1, [0.78, 0.64, 0.46], 0.26), mode: 10 },
  prGold: { ...met(1, [0.9, 0.74, 0.5], 0.22), mode: 10 },
  prDish: { ...met(4, [0.7, 0.56, 0.38], 0.34, { tarnish: 0.6 }), mode: 10 },
  prRuby: {
    ...die(5, 'plain', [0.2, 0.02, 0.08], 0.1, { coat: 1, coatRough: 0.06 }, { f0: 0.08, con: 0, haze: 0 }),
    mode: 10,
  },
  prHole: { ...die(13, 'plain', [0.012, 0.011, 0.01], 0.8, {}, { f0: 0.01, con: 0 }), mode: 10 },
  prLinen: {
    ...die(9, 'felt', [0.2, 0.17, 0.125], 0.95, { sheen: 0.5 }, { style: 'chamois', scale: 0.5, big: 40 }),
    mode: 10,
  },
  prSteel: { ...met(6, [0.58, 0.59, 0.6], 0.27, { tarnish: 0.5, aniso: 0.4 }, { big: 90 }), mode: 0 },
  prBrass: { ...met(6, [0.86, 0.66, 0.36], 0.3, { tarnish: 0.7, aniso: 0.45 }, { big: 110 }), mode: 0 },
  prKnurl: { ...met(10, [0.56, 0.56, 0.57], 0.3, { aniso: 0.1 }, { scale: 1.1 }), mode: 0 },
  prKnurlB: { ...met(10, [0.84, 0.64, 0.34], 0.32, { aniso: 0.1 }, { scale: 1.0 }), mode: 0 },
  prEbony: {
    ...die(11, 'wood', [0.055, 0.036, 0.028], 0.4, { coat: 0.7, coatRough: 0.22, scale: 0.8 }, { sub: 8 }),
    mode: 1,
  },
  prRose: {
    ...die(11, 'wood', [0.2, 0.075, 0.04], 0.4, { coat: 0.7, coatRough: 0.22, scale: 1.0 }, { sub: 8 }),
    mode: 1,
  },
  prBox: {
    ...die(11, 'wood', [0.55, 0.38, 0.19], 0.45, { coat: 0.4, coatRough: 0.3, scale: 0.7 }, { sub: 8 }),
    mode: 1,
  },
  prCap: {
    ...die(14, 'bakelite', [0.4, 0.4, 0.4], 0.34, { coat: 0.6, coatRough: 0.2, scale: 2 }, { con: 0.15 }),
    mode: 0,
  },
  prPith: {
    ...die(7, 'plain', [0.56, 0.5, 0.4], 0.9, { translucency: 0.2, sheen: 0.3 }, { f0: 0.02, fuzz: 0.5 }),
    mode: 11,
  },
  prPaper: {
    ...die(
      8,
      'print',
      [0.7, 0.63, 0.5],
      0.85,
      { translucency: 0.25, tex: 2 },
      { sub: 8, big: 150 },
      { kind: 'paper', pattern: 'printed', doubleSided: true },
    ),
    mode: 0,
  },
  prManila: {
    ...die(
      8,
      'paper',
      [0.58, 0.43, 0.24],
      0.85,
      { translucency: 0.15 },
      { sub: 8, big: 150 },
      { kind: 'paper', pattern: 'paper', doubleSided: true },
    ),
    mode: 0,
  },
  prPlain: {
    ...die(
      8,
      'paper',
      [0.62, 0.56, 0.45],
      0.85,
      { translucency: 0.2 },
      { sub: 8, big: 150 },
      { kind: 'paper', pattern: 'paper', doubleSided: true },
    ),
    mode: 0,
  },
  prSlip: {
    ...die(
      15,
      'paper',
      [0.62, 0.56, 0.45],
      0.85,
      { translucency: 0.2 },
      { sub: 8, big: 150 },
      { kind: 'paper', pattern: 'paper', doubleSided: true },
    ),
    mode: 11,
  },
  prGlaze: {
    ...die(12, 'ceramic', [0.5, 0.5, 0.5], 0.22, { coat: 1, coatRough: 0.1 }, { sub: 8, haze: 0.1 }),
    mode: 0,
  },
  prChamois: {
    ...die(
      9,
      'felt',
      [0.3, 0.19, 0.095],
      0.95,
      { sheen: 0.5 },
      { style: 'chamois', con: 1.0, f0: 0.04, tone3: [1.25, 1.27, 1.4], big: 110, p: [14, 0.8, 2.0] },
      { kind: 'leather', pattern: 'chamois', doubleSided: true },
    ),
    mode: 3,
  },
};
export function addMaterials(A) {
  const base = A.materials.matte;
  for (const [n, m] of Object.entries(MATS))
    A.materials[n] = {
      ...base,
      ...m.over,
      patternId: 0,
      substrate: null,
      prDesc: { name: n, source: 'bench', ...m.d },
      prMode: m.mode,
    };
}
