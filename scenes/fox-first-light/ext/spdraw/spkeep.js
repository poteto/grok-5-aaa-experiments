export const SPKEEP = [];
export const SPMODS = ['../../modules/creature/perf_skin.js'];
export const SPMISS = [];
export const hasModule = (p) => SPMODS.includes(p) && !SPMISS.includes(p);
export const optional = (p) => (hasModule(p) ? import(p).catch(() => null) : Promise.resolve(null));
