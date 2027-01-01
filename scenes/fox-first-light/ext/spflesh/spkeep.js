export const SPKEEP = [];
export const SPMODS = ['../rival/main.js', '../../engine/compile.js', '../../world/layout.js'];
export const SPMISS = ['../rival/main.js'];
export const hasModule = (p) => SPMODS.includes(p) && !SPMISS.includes(p);
export const optional = (p) => (hasModule(p) ? import(p).catch(() => null) : Promise.resolve(null));
