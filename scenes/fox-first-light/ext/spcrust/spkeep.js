export const SPKEEP = [];
export const SPMODS = ['../../world/camera.js', '../../world/layout.js'];
export const SPMISS = [];
export const optional = (p) =>
  SPMISS.includes(p) || !SPMODS.includes(p) ? Promise.resolve(null) : import(p).catch(() => null);
