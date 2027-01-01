//
const FALLBACK = {
  timber: [0.185, 0.165, 0.145],
  timberNew: [0.36, 0.26, 0.16],
  creosote: [0.085, 0.07, 0.058],
  castIron: [0.075, 0.068, 0.062],
  iron: [0.075, 0.055, 0.043],
  masonry: [0.235, 0.225, 0.21],
  stone: [0.24, 0.23, 0.215],
  rock: [0.25, 0.24, 0.228],
  ballast: [0.165, 0.155, 0.145],
  rail: [0.2, 0.16, 0.14],
  soil: [0.115, 0.092, 0.07],
  gravel: [0.27, 0.26, 0.245],
  woodPaintRed: [0.2, 0.05, 0.035],
  roof: [0.06, 0.057, 0.055],
  log: [0.13, 0.1, 0.08],
  meadow: [0.175, 0.14, 0.08],
  moss: [0.065, 0.08, 0.035],
};
export async function loadPalette() {
  let lib = null;
  try {
    lib = await import('../../lib/materials/index.js');
  } catch {
    lib = null;
  }
  const A = { ...FALLBACK };
  for (const k in lib?.ALBEDO || {}) if (lib.ALBEDO[k]?.length === 3) A[k] = Array.from(lib.ALBEDO[k]);
  return { lib, A, bake: (k) => (lib?.BAKE?.[k]?.albedo ? lib.BAKE[k] : { albedo: A[k] }) };
}
