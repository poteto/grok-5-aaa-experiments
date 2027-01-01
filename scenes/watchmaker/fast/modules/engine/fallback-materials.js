const P = (baseColor, metallic, roughness, extra = {}) => ({
  model: 'standard',
  params: { baseColor, metallic, roughness, ...extra },
});
const glass = (baseColor, ior, thickness, extra = {}) => ({
  model: 'standard',
  params: {
    baseColor,
    metallic: 0,
    roughness: 0.04,
    transmission: 1,
    ior,
    thickness,
    attenuationColor: baseColor,
    attenuationDistance: Math.max(thickness, 0.5) * 2,
    ...extra,
  },
});
export const FALLBACK_PRESETS = {
  default: P([0.6, 0.6, 0.6], 0, 0.5),
  'brass.raw': P([0.86, 0.62, 0.3], 1, 0.32),
  'brass.polished': P([0.91, 0.7, 0.36], 1, 0.18),
  'brass.gilt': P([0.95, 0.74, 0.38], 1, 0.28),
  'brass.satin': P([0.85, 0.64, 0.33], 1, 0.38, { anisotropy: 0.5 }),
  'brass.antique': P([0.62, 0.45, 0.22], 1, 0.42),
  'brass.perlage': P([0.93, 0.72, 0.38], 1, 0.3),
  'gold.polished': P([1.0, 0.76, 0.33], 1, 0.15),
  'steel.polished': P([0.62, 0.62, 0.63], 1, 0.16),
  'steel.satin': P([0.58, 0.58, 0.59], 1, 0.34, { anisotropy: 0.6 }),
  'steel.blued': P([0.1, 0.14, 0.38], 1, 0.25),
  'steel.dark': P([0.2, 0.2, 0.21], 1, 0.45),
  'steel.hardened': P([0.45, 0.44, 0.43], 1, 0.3),
  'nickel.silver': P([0.75, 0.73, 0.68], 1, 0.3),
  'nickel.geneve': P([0.75, 0.73, 0.68], 1, 0.28, { anisotropy: 0.6 }),
  'silver.polished': P([0.95, 0.93, 0.88], 1, 0.14),
  'chrome.polished': P([0.75, 0.75, 0.76], 1, 0.1),
  'aluminium.anodized.black': P([0.035, 0.035, 0.038], 0.6, 0.42),
  'aluminium.anodized.grey': P([0.42, 0.43, 0.45], 1, 0.38),
  ruby: glass([0.8, 0.02, 0.06], 1.76, 0.4),
  'glass.loupe': glass([1, 1, 1], 1.52, 4),
  'glass.dome': glass([1, 1, 1], 1.5, 2),
  'glass.window': glass([0.9, 0.95, 1.0], 1.5, 3),
  'glass.bulb': glass([1, 0.95, 0.9], 1.5, 0.5, { emissive: [1.0, 0.62, 0.3], emissiveStrength: 6 }),
  'liquid.oil': glass([0.9, 0.6, 0.15], 1.47, 1.5),
  'cloth.plain': P([0.75, 0.74, 0.7], 0, 0.9, { sheenColor: [0.3, 0.3, 0.3] }),
  'wood.beech.oiled': P([0.5, 0.3, 0.15], 0, 0.48, { clearcoat: 0.25, clearcoatRoughness: 0.35 }),
  'wood.walnut.oiled': P([0.2, 0.1, 0.05], 0, 0.45, { clearcoat: 0.3, clearcoatRoughness: 0.3 }),
  'wood.boxwood': P([0.62, 0.45, 0.22], 0, 0.5),
  'wood.pith': P([0.78, 0.7, 0.52], 0, 0.95),
  'enamel.green': P([0.025, 0.11, 0.06], 0, 0.22, { clearcoat: 1, clearcoatRoughness: 0.08 }),
  'enamel.white.interior': P([0.85, 0.83, 0.78], 0, 0.35, { emissive: [1.0, 0.72, 0.42], emissiveStrength: 2 }),
  'rubber.mat.green': P([0.03, 0.1, 0.06], 0, 0.7),
  'felt.green': P([0.04, 0.12, 0.07], 0, 0.95, { sheenColor: [0.1, 0.2, 0.12] }),
  'leather.brown': P([0.2, 0.09, 0.04], 0, 0.55),
  'paper.aged': P([0.7, 0.62, 0.46], 0, 0.85),
  'ceramic.white': P([0.85, 0.85, 0.82], 0, 0.15, { clearcoat: 1 }),
  'plastic.black': P([0.03, 0.03, 0.03], 0, 0.4),
  'filament.tungsten': P([1, 0.7, 0.4], 0, 0.5, { emissive: [1.0, 0.58, 0.25], emissiveStrength: 40 }),
};
export function guessPreset(name) {
  const fam = String(name).split('.')[0];
  const table = {
    brass: 'brass.gilt',
    gold: 'gold.polished',
    steel: 'steel.satin',
    nickel: 'nickel.silver',
    silver: 'silver.polished',
    chrome: 'chrome.polished',
    aluminium: 'aluminium.anodized.grey',
    aluminum: 'aluminium.anodized.grey',
    ruby: 'ruby',
    jewel: 'ruby',
    sapphire: 'glass.loupe',
    glass: 'glass.dome',
    liquid: 'liquid.oil',
    oil: 'liquid.oil',
    cloth: 'cloth.plain',
    felt: 'felt.green',
    velvet: 'felt.green',
    wood: 'wood.beech.oiled',
    enamel: 'enamel.green',
    rubber: 'rubber.mat.green',
    leather: 'leather.brown',
    paper: 'paper.aged',
    ceramic: 'ceramic.white',
    plastic: 'plastic.black',
    emissive: 'filament.tungsten',
  };
  if (fam === 'metal') return FALLBACK_PRESETS['steel.satin'];
  return table[fam] ? FALLBACK_PRESETS[table[fam]] : null;
}
export function registerFallbacks(lib) {
  lib.builtin = new Map(Object.entries(FALLBACK_PRESETS));
  for (const [k, v] of Object.entries(FALLBACK_PRESETS)) if (!lib.presets.has(k)) lib.definePreset(k, v);
  lib.guess = guessPreset;
}
