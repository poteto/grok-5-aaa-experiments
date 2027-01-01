//
const m = await import(new URL('../eng/features.js', import.meta.url).href).catch(() => null);
export const SEAM = (m && m.ENGINE_SEAM) || {};
