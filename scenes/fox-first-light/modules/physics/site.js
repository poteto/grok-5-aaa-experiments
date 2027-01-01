import { Materials } from '../../physics/materials.js';

export const FITTED = 0.075;

export function siteMaterials(depth = FITTED) {
  const k = depth > 0.01 ? (depth / FITTED) ** -2.2 : 1;
  return {
    'snow.fresh': { strength: 1250 * k, layer: 0.4, hardening: 11.5, creep: 0.05 },
    'snow.firm': { base: 'snow.settled', strength: 900 * k, layer: 0.4, hardening: 15, displace: 0.12, wall: 3 },
    'snow.loose': { base: 'snow.powder', strength: 600 * k, layer: 0.4, hardening: 10, creep: 0.06, lateral: 0.35 },
    'snow.crust': {
      strength: 700 * k,
      layer: 0.32,
      hardening: 8,
      crust: 8000,
      crustThickness: 0.02,
      creep: 0.03,
      displace: 0.12,
      wall: 4,
    },
    'snow.deep': { strength: 12000 },
  };
}

export function makeSite({ top, given = {}, bounds = [0, 0, 0, 0] }) {
  const known = new Materials({ ...siteMaterials(), ...(given.materials || {}) }).table;
  const name = (m, d = 'snow.fresh') => ((typeof m === 'object' && m) || known[m] ? m : d);
  const base = name(given.material),
    at = given.materialAt,
    firm = given.firmness;
  const { materials = {}, ...rest } = given;
  return {
    zones: (given.regions || []).map((r) => [r.material || base, r.x, r.z, r.r]),
    materials,
    supplied: !!(at || firm || given.regions?.length),
    ground: {
      cell: 0.024,
      ...rest,
      bounds,
      material: base,
      regions: (given.regions || [])
        .filter((r) => r && r.r > 0)
        .map((r) => ({ ...r, material: name(r.material, base) })),
      materialAt: typeof at === 'function' ? (x, z) => name(at(x, z) || base, base) : null,
      firmness:
        typeof firm === 'function'
          ? (x, z) => {
              const g = firm(x, z);
              return g > 0 && g < 100 ? g : 1;
            }
          : Number.isFinite(firm) && firm > 0
            ? () => firm
            : null,
      height: top,
    },
  };
}
