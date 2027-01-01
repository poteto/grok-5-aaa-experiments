export const MATERIAL_ALIASES = {
  'brass.gilt.polished': ['brass.polished', 'gold.polished', 'brass.gilt'],
  'nickel.anglage': ['nickel.polished', 'rhodium.polished', 'steel.polished'],
  'nickel.flank': ['nickel.brushed', 'nickel.silver', 'steel.brushed'],
  'nickel.perlage': ['rhodium.perlage', 'brass.perlage'],
  'steel.blackpolish': ['steel.black.polished', 'steel.polished'],
  'steel.snailing': ['nickel.snailing', 'steel.snailed', 'steel.polished'],
  'steel.brushed': ['steel.satin'],
  'steel.satin': ['steel.brushed'],
  'gold.chaton': ['gold.polished'],
  'gold.balance': ['glucydur', 'gold.polished', 'brass.gilt'],
  'gold.guilloche': ['gold.polished'],
  'aluminium.anodized.color': ['aluminium.anodized.grey'],
  'enamel.dial.white': ['enamel.white', 'ceramic.white'],
  'paint.black.satin': ['plastic.black'],
  'plastic.cream': ['ceramic.white'],
  'rubber.black': ['plastic.black'],
  'glass.bottle': ['glass.dome'],
  'velvet.dark': ['felt.green'],
  'paper.label': ['paper.aged'],
  'cloth.bookcloth': ['cloth.plain'],
  'cord.fabric': ['cloth.plain'],
  'wood.mahogany': ['wood.walnut.oiled'],
  'wood.dark.stained': ['wood.walnut.oiled'],
  'floor.boards': ['wood.dark.stained', 'wood.walnut.oiled'],
};
export const MATERIAL_FALLBACKS = {
  'putty.rodico': { baseColor: [0.32, 0.42, 0.3], roughness: 0.6, metallic: 0 },
  'plaster.wall': { baseColor: [0.3, 0.22, 0.15], roughness: 0.9, metallic: 0 },
  'plaster.ceiling': { baseColor: [0.35, 0.31, 0.26], roughness: 0.95, metallic: 0 },
  'sky.bluehour': {
    baseColor: [0, 0, 0],
    roughness: 1,
    metallic: 0,
    emissive: [0.2, 0.32, 0.62],
    emissiveStrength: 3.0,
  },
  'emissive.window.cool': {
    baseColor: [0, 0, 0],
    roughness: 1,
    metallic: 0,
    emissive: [0.35, 0.5, 0.9],
    emissiveStrength: 4,
  },
  'emissive.warm.dim': {
    baseColor: [0, 0, 0],
    roughness: 1,
    metallic: 0,
    emissive: [1.0, 0.6, 0.3],
    emissiveStrength: 3,
  },
  'dust.mote': {
    baseColor: [1.0, 0.9, 0.75],
    roughness: 1,
    metallic: 0,
    emissive: [1.0, 0.75, 0.5],
    emissiveStrength: 1.5,
  },
  'card.grey': { baseColor: [0.4, 0.4, 0.4], roughness: 0.8, metallic: 0 },
  'velvet.dark': { baseColor: [0.12, 0.02, 0.03], roughness: 0.9, metallic: 0 },
  'plastic.cream': { baseColor: [0.75, 0.7, 0.58], roughness: 0.4, metallic: 0 },
  'cord.fabric': { baseColor: [0.12, 0.09, 0.06], roughness: 0.9, metallic: 0 },
  'cloth.bookcloth': { baseColor: [0.25, 0.06, 0.05], roughness: 0.85, metallic: 0 },
  'aluminium.anodized.color': { baseColor: [0.6, 0.1, 0.08], roughness: 0.35, metallic: 0.8 },
  'steel.blackpolish': { baseColor: [0.56, 0.56, 0.57], roughness: 0.05, metallic: 1 },
  'nickel.anglage': { baseColor: [0.78, 0.785, 0.79], roughness: 0.06, metallic: 1 },
  'gold.balance': { baseColor: [0.92, 0.72, 0.4], roughness: 0.22, metallic: 1 },
  'brass.gilt.polished': { baseColor: [0.98, 0.74, 0.36], roughness: 0.12, metallic: 1 },
};
export const materialReport = { used: {}, aliased: {}, fallback: {}, missing: {} };
export function installMaterialSeam(ctx, libNames = new Set()) {
  const lib = ctx.materials;
  const engineGet = lib.get.bind(lib);
  const engineHas = lib.has.bind(lib);
  const has = (n) => libNames.has(n) || engineHas(n);
  const cache = new Map();
  function resolveName(name) {
    if (has(name)) return { name, how: 'direct' };
    for (const a of MATERIAL_ALIASES[name] || []) if (libNames.has(a)) return { name: a, how: 'alias' };
    if (MATERIAL_FALLBACKS[name]) return { name, how: 'fallback' };
    for (const a of MATERIAL_ALIASES[name] || []) if (has(a)) return { name: a, how: 'alias' };
    return { name, how: 'missing' };
  }
  lib.get = (name, overrides = {}) => {
    const r = resolveName(name);
    materialReport.used[name] = (materialReport.used[name] || 0) + 1;
    if (r.how === 'alias') materialReport.aliased[name] = r.name;
    if (r.how === 'fallback') {
      materialReport.fallback[name] = true;
      return fallbackMaterial(lib, name, MATERIAL_FALLBACKS[name], overrides);
    }
    if (r.how === 'missing') materialReport.missing[name] = true;
    const wm = ctx.wmMaterials;
    if (wm && wm.setProp && overrides && overrides.interior && overrides.interior.tint) {
      wm.setProp(false);
      const k = ctx.integration && ctx.integration.look ? (ctx.integration.look.propInteriorScale ?? 1) : 1;
      const interior = { ...overrides.interior, strength: (overrides.interior.strength ?? 0) * k };
      return engineGet(r.name, { ...overrides, interior });
    }
    return engineGet(r.name, overrides);
  };
  lib.has = (n) => has(n);
  mapRef.forget = (gone) => {
    for (const [k, m] of cache) if (gone.has(m)) cache.delete(k);
  };
  return mapRef;
  function mapRef(ref) {
    if (!ref) return ref;
    if (typeof ref === 'string') {
      if (!cache.has(ref)) cache.set(ref, lib.get(ref));
      return cache.get(ref);
    }
    if (ref.preset) {
      const key = JSON.stringify(ref, (k, v) => (v && v.handle ? 'tex' + (v.id || '') : v));
      if (!cache.has(key)) {
        const { preset, fallback, ...o } = ref;
        const r = resolveName(preset);
        if ((r.how === 'missing' || r.how === 'fallback') && fallback && typeof fallback === 'object')
          cache.set(key, fallbackMaterial(lib, preset, fallback, o));
        else cache.set(key, lib.get(preset, o));
      }
      return cache.get(key);
    }
    return ref;
  }
}
function fallbackMaterial(lib, name, fallback, o = {}) {
  const { model, shader, ...rest } = o || {};
  return lib.create({ model: model || shader || 'standard', name, params: { ...fallback } }).set(rest);
}
