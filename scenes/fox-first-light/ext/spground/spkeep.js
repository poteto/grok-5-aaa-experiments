export const SPKEEP = [];
export const SPMODS = [
  '../../engine/compile.js',
  '../cast/story.js',
  '../../world/look.js',
  '../core.js',
  '../../film/core/host.js',
  '../../world/layout.js',
];
export const SPMISS = ['../cast/story.js'];
export const optional = (p) =>
  SPMISS.includes(p) || !SPMODS.includes(p) ? Promise.resolve(null) : import(p).catch(() => null);
