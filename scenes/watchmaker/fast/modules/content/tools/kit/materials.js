const M = (fallback, extra = {}) => ({ fallback, ...extra });
export const MATERIALS = {
  'wood.beech.oiled': M(
    { baseColor: [0.5, 0.3, 0.15], roughness: 0.48, metallic: 0, clearcoat: 0.25, clearcoatRoughness: 0.35 },
    {
      family: 'wood',
      note: 'bench top; vertex masks r=wear(polished/rubbed), g=cavity, b=scorch/stain, a=oil sheen; uvs in mm, u along grain',
    },
  ),
  'wood.walnut.oiled': M(
    { baseColor: [0.2, 0.1, 0.05], roughness: 0.45, metallic: 0, clearcoat: 0.3, clearcoatRoughness: 0.3 },
    { family: 'wood' },
  ),
  'wood.boxwood': M(
    { baseColor: [0.62, 0.45, 0.22], roughness: 0.5, metallic: 0, clearcoat: 0.1 },
    { family: 'wood', note: 'pale fine-grained tool handles, dome base' },
  ),
  'wood.mahogany': M(
    { baseColor: [0.25, 0.07, 0.03], roughness: 0.35, metallic: 0, clearcoat: 0.6, clearcoatRoughness: 0.15 },
    { family: 'wood', note: 'cabinet' },
  ),
  'wood.pith': M(
    { baseColor: [0.78, 0.7, 0.52], roughness: 0.95, metallic: 0, sheen: 0.3 },
    { family: 'wood', note: 'soft fibrous elder pith; a=fibre density' },
  ),
  'wood.dark.stained': M(
    { baseColor: [0.1, 0.06, 0.035], roughness: 0.6, metallic: 0 },
    { family: 'wood', note: 'background shelves' },
  ),
  'brass.raw': M(
    { baseColor: [0.86, 0.62, 0.3], roughness: 0.32, metallic: 1 },
    { family: 'metal', note: 'unlacquered brass tools; r=edge polish, b=tarnish' },
  ),
  'brass.polished': M({ baseColor: [0.91, 0.7, 0.36], roughness: 0.18, metallic: 1 }, { family: 'metal' }),
  'brass.gilt': M(
    { baseColor: [0.95, 0.74, 0.38], roughness: 0.28, metallic: 1 },
    { family: 'metal', note: 'spare wheels' },
  ),
  'brass.satin': M(
    { baseColor: [0.85, 0.64, 0.33], roughness: 0.38, metallic: 1, anisotropy: 0.5 },
    { family: 'metal', note: 'lamp arms, brushed along tangent' },
  ),
  'brass.antique': M(
    { baseColor: [0.62, 0.45, 0.22], roughness: 0.42, metallic: 1 },
    { family: 'metal', note: 'aged brass, darker patina in cavities' },
  ),
  'steel.polished': M({ baseColor: [0.62, 0.62, 0.63], roughness: 0.16, metallic: 1 }, { family: 'metal' }),
  'steel.satin': M(
    { baseColor: [0.58, 0.58, 0.59], roughness: 0.34, metallic: 1, anisotropy: 0.6 },
    { family: 'metal', note: 'tweezers; anisotropy along tangent (blade length)' },
  ),
  'steel.blued': M({ baseColor: [0.1, 0.14, 0.38], roughness: 0.25, metallic: 1 }, { family: 'metal' }),
  'steel.dark': M(
    { baseColor: [0.2, 0.2, 0.21], roughness: 0.45, metallic: 1 },
    { family: 'metal', note: 'oiled dark steel, springs' },
  ),
  'steel.hardened': M(
    { baseColor: [0.45, 0.44, 0.43], roughness: 0.3, metallic: 1 },
    { family: 'metal', note: 'screwdriver blades' },
  ),
  'nickel.silver': M({ baseColor: [0.75, 0.73, 0.68], roughness: 0.3, metallic: 1 }, { family: 'metal' }),
  'aluminium.anodized.black': M(
    { baseColor: [0.035, 0.035, 0.038], roughness: 0.42, metallic: 0.6 },
    { family: 'metal', note: 'loupe body; r=edge wear to bare aluminium' },
  ),
  'aluminium.anodized.grey': M({ baseColor: [0.42, 0.43, 0.45], roughness: 0.38, metallic: 1 }, { family: 'metal' }),
  'aluminium.anodized.color': M(
    { baseColor: [0.6, 0.1, 0.08], roughness: 0.35, metallic: 0.8 },
    { family: 'metal', note: 'screwdriver colour rings; baseColor override per size' },
  ),
  'gold.polished': M({ baseColor: [1.0, 0.76, 0.33], roughness: 0.15, metallic: 1 }, { family: 'metal' }),
  'gold.guilloche': M(
    { baseColor: [1.0, 0.77, 0.36], roughness: 0.22, metallic: 1, anisotropy: 0.7 },
    { family: 'metal', note: 'pocket watch case; engine-turned pattern from geometry or uvs; tangent follows turning' },
  ),
  'silver.polished': M({ baseColor: [0.95, 0.93, 0.88], roughness: 0.14, metallic: 1 }, { family: 'metal' }),
  'chrome.polished': M({ baseColor: [0.75, 0.75, 0.76], roughness: 0.1, metallic: 1 }, { family: 'metal' }),
  'enamel.green': M(
    { baseColor: [0.025, 0.11, 0.06], roughness: 0.22, metallic: 0, clearcoat: 1.0, clearcoatRoughness: 0.08 },
    { family: 'enamel', note: 'lamp shade; r=chipped edge wear to dark steel, b=grime' },
  ),
  'enamel.white.interior': M(
    { baseColor: [0.85, 0.83, 0.78], roughness: 0.35, metallic: 0, emissive: [1.0, 0.72, 0.42], emissiveStrength: 2.0 },
    {
      family: 'enamel',
      emissive: true,
      note: 'shade interior lit by bulb; emissive approximates bounce; a=aux falloff from bulb',
    },
  ),
  'enamel.dial.white': M(
    { baseColor: [0.88, 0.86, 0.8], roughness: 0.15, metallic: 0, clearcoat: 1.0, clearcoatRoughness: 0.05 },
    { family: 'enamel', note: 'pocket watch dial' },
  ),
  'paint.black.satin': M({ baseColor: [0.03, 0.03, 0.03], roughness: 0.5, metallic: 0 }, { family: 'paint' }),
  'plastic.black': M({ baseColor: [0.025, 0.025, 0.027], roughness: 0.4, metallic: 0 }, { family: 'plastic' }),
  'plastic.cream': M({ baseColor: [0.75, 0.7, 0.58], roughness: 0.4, metallic: 0 }, { family: 'plastic' }),
  'rubber.mat.green': M(
    { baseColor: [0.06, 0.16, 0.1], roughness: 0.75, metallic: 0, sheen: 0.2 },
    { family: 'rubber', note: 'bench mat; b=dust/grime, a=oil spots, r=scuffs' },
  ),
  'rubber.black': M({ baseColor: [0.03, 0.03, 0.03], roughness: 0.7, metallic: 0 }, { family: 'rubber' }),
  'putty.rodico': M(
    { baseColor: [0.32, 0.42, 0.3], roughness: 0.6, metallic: 0, subsurface: 0.3, sheen: 0.2 },
    { family: 'putty', note: 'grey-green cleaning putty; b=embedded dirt' },
  ),
  'ceramic.white': M(
    { baseColor: [0.85, 0.84, 0.8], roughness: 0.2, metallic: 0, clearcoat: 0.5 },
    { family: 'ceramic', note: 'oil cups' },
  ),
  'glass.loupe': M(
    { baseColor: [1, 1, 1], roughness: 0.02, metallic: 0, transmission: 1, ior: 1.52, thickness: 6 },
    { family: 'glass', note: 'solid lens; closed mesh, outward normals' },
  ),
  'glass.dome': M(
    { baseColor: [1, 1, 1], roughness: 0.03, metallic: 0, transmission: 1, ior: 1.5, thickness: 2 },
    { family: 'glass', note: 'thin-walled dome, closed solid with inner and outer surface; b=dust, r=smudges' },
  ),
  'glass.bulb': M(
    {
      baseColor: [1, 0.95, 0.9],
      roughness: 0.05,
      metallic: 0,
      transmission: 1,
      ior: 1.5,
      thickness: 0.5,
      emissive: [1.0, 0.62, 0.3],
      emissiveStrength: 6,
    },
    { family: 'glass', emissive: true, note: 'warm bulb envelope' },
  ),
  'glass.window': M(
    { baseColor: [0.9, 0.95, 1.0], roughness: 0.05, metallic: 0, transmission: 1, ior: 1.5, thickness: 3 },
    { family: 'glass' },
  ),
  'glass.bottle': M(
    {
      baseColor: [0.55, 0.35, 0.15],
      roughness: 0.08,
      metallic: 0,
      transmission: 1,
      ior: 1.5,
      thickness: 2,
      absorption: [0.5, 0.3, 0.1],
    },
    { family: 'glass', note: 'amber bottles on shelves; baseColor override' },
  ),
  'liquid.oil': M(
    { baseColor: [0.9, 0.6, 0.15], roughness: 0.03, metallic: 0, transmission: 1, ior: 1.47, thickness: 1.5 },
    { family: 'liquid', note: 'oil in cups; baseColor override per oil (red, blue, amber, clear)' },
  ),
  ruby: M(
    { baseColor: [0.8, 0.02, 0.06], roughness: 0.03, metallic: 0, transmission: 1, ior: 1.76, thickness: 0.4 },
    { family: 'jewel' },
  ),
  'filament.tungsten': M(
    { baseColor: [1, 0.7, 0.4], roughness: 0.5, metallic: 0, emissive: [1.0, 0.58, 0.25], emissiveStrength: 40 },
    { family: 'emissive', emissive: true },
  ),
  'felt.green': M({ baseColor: [0.04, 0.12, 0.07], roughness: 0.95, metallic: 0, sheen: 1.0 }, { family: 'cloth' }),
  'velvet.dark': M({ baseColor: [0.12, 0.02, 0.03], roughness: 0.9, metallic: 0, sheen: 1.0 }, { family: 'cloth' }),
  'leather.brown': M({ baseColor: [0.2, 0.09, 0.04], roughness: 0.55, metallic: 0 }, { family: 'leather' }),
  'paper.aged': M(
    { baseColor: [0.7, 0.62, 0.46], roughness: 0.85, metallic: 0 },
    { family: 'paper', note: 'labels, book pages' },
  ),
  'paper.label': M({ baseColor: [0.8, 0.76, 0.64], roughness: 0.8, metallic: 0 }, { family: 'paper' }),
  'cloth.bookcloth': M(
    { baseColor: [0.25, 0.06, 0.05], roughness: 0.85, metallic: 0, sheen: 0.5 },
    { family: 'cloth', note: 'book spines; baseColor override' },
  ),
  'cord.fabric': M(
    { baseColor: [0.12, 0.09, 0.06], roughness: 0.9, metallic: 0, sheen: 0.6 },
    { family: 'cloth', note: 'braided lamp cord' },
  ),
  'plaster.wall': M(
    { baseColor: [0.3, 0.22, 0.15], roughness: 0.9, metallic: 0 },
    { family: 'wall', note: 'warm dark workshop wall' },
  ),
  'plaster.ceiling': M({ baseColor: [0.35, 0.31, 0.26], roughness: 0.95, metallic: 0 }, { family: 'wall' }),
  'floor.boards': M({ baseColor: [0.16, 0.1, 0.06], roughness: 0.7, metallic: 0 }, { family: 'wood' }),
  'sky.bluehour': M(
    { baseColor: [0, 0, 0], roughness: 1, metallic: 0, emissive: [0.2, 0.32, 0.62], emissiveStrength: 3.0 },
    {
      family: 'emissive',
      emissive: true,
      note: 'emissive backdrop behind window glass; vertex a = vertical gradient weight',
    },
  ),
  'emissive.window.cool': M(
    { baseColor: [0, 0, 0], roughness: 1, metallic: 0, emissive: [0.35, 0.5, 0.9], emissiveStrength: 4 },
    { family: 'emissive', emissive: true },
  ),
  'emissive.warm.dim': M(
    { baseColor: [0, 0, 0], roughness: 1, metallic: 0, emissive: [1.0, 0.6, 0.3], emissiveStrength: 3 },
    { family: 'emissive', emissive: true, note: 'distant practicals for bokeh' },
  ),
  'dust.mote': M(
    {
      baseColor: [1.0, 0.9, 0.75],
      roughness: 1,
      metallic: 0,
      emissive: [1.0, 0.75, 0.5],
      emissiveStrength: 1.5,
      opacity: 0.5,
    },
    { family: 'particle', note: 'soft round sprite or tiny icosphere; instanceData r = brightness' },
  ),
  'card.grey': M({ baseColor: [0.4, 0.4, 0.4], roughness: 0.8, metallic: 0 }, { family: 'misc' }),
};
export function materialFallback(name) {
  const m = MATERIALS[name];
  if (m) return { ...m.fallback };
  const fam = name.split('.')[0];
  const guess = Object.keys(MATERIALS).find((k) => k.startsWith(fam + '.'));
  return guess ? { ...MATERIALS[guess].fallback } : { baseColor: [0.5, 0.5, 0.5], roughness: 0.5, metallic: 0 };
}
