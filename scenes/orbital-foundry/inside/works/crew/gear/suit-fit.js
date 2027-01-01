const metal = (color, rough, suit, params) => ({
  kind: 'metal',
  color,
  rough,
  metal: 1,
  bump: 0.3,
  wear: 0.15,
  suit,
  params,
});
const shell = (color, rough, coat) => ({ kind: 'shell', color, rough, coat, coatRough: 0.2, bump: 0.3, wear: 0.15 });
const print = (k, hh, asp) => ({
  kind: 'plain',
  color: [0.56, 0.55, 0.51],
  rough: 0.7,
  suit: 'print',
  params: [k, hh, asp, 0],
});
export function fitMats(M) {
  const web = (m, suit, params) => ({ ...m, suit, params });
  Object.assign(M, {
    suitMetal: metal([0.76, 0.76, 0.77], 0.32),
    suitDarkMetal: metal([0.22, 0.225, 0.235], 0.38),
    suitAnodR: metal([0.6, 0.1, 0.07], 0.36, 'ring', [0.0135, 0.021, 0, 0]),
    suitAnodB: metal([0.12, 0.3, 0.62], 0.36, 'ring', [0.0135, 0.021, 0, 0]),
    suitAnodG: metal([0.78, 0.6, 0.3], 0.38),
    suitAnodB2: metal([0.12, 0.3, 0.62], 0.38),
    suitGrey: shell([0.26, 0.265, 0.27], 0.45, 0.1),
    suitSatin: shell([0.6, 0.6, 0.59], 0.42, 0.15),
    suitTrim: shell([0.035, 0.036, 0.04], 0.4, 0.25),
    suitCheck: print(0, 0.02, 1.3),
    suitLabel: print(1, 0.007, 2.6),
    suitYellow: { kind: 'shell', color: [0.7, 0.44, 0.04], rough: 0.45, coat: 0.1 },
    suitWeb: web(M.strap || { kind: 'webbing', color: [0.05, 0.052, 0.056] }, 'web'),
    suitBelt: web(M.strap || { kind: 'webbing', color: [0.05, 0.052, 0.056] }, 'web', [0.0345, 0.012, 1, 0]),
    suitZipTape: web(M.strap || { kind: 'webbing', color: [0.05, 0.052, 0.056] }, 'web', [0.1, 0.0068, 0, 0]),
    suitZip: { kind: 'zip', color: [0.12, 0.12, 0.13], rough: 0.4, metal: 0.6 },
    suitWebLight: web(M.gearWebLight, 'web'),
    suitPouch: { ...M.gearPouch, suit: 'cover' },
    suitCuff: { ...M.gearCuff, suit: 'cover' },
  });
  for (const n of ['gearBandA', 'gearBandB']) M[n] = web(M[n], 'web', [0.0225, 0.0055, 0, 0]);
}
export const FIT_NAMES = {
  metal: 'suitMetal',
  dark: 'suitDarkMetal',
  grey: 'suitGrey',
  polymer: 'suitSatin',
  trim: 'suitTrim',
  webbing: 'suitWeb',
  webbingLight: 'suitWebLight',
  pouch: 'suitPouch',
  cuff: 'suitCuff',
  charcoal: 'suitCuff',
  belt: 'suitBelt',
  anodR: 'suitAnodR',
  anodB: 'suitAnodB',
  anodG: 'suitAnodG',
  anodB2: 'suitAnodB2',
  check: 'suitCheck',
  label: 'suitLabel',
  dial: 'suitGrey',
  yellow: 'suitYellow',
};
