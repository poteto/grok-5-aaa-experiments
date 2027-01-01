export const SPKEEP = [];
export const SPMODS = [
  '../core.js',
  '../cast/story.js',
  '../../world/camera.js',
  '../../world/layout.js',
  '../../world/camera_cover.js',
];
export const SPMISS = ['../cast/story.js'];
export const optional = (p) =>
  SPMODS.includes(p) && !SPMISS.includes(p) ? import(p).catch(() => null) : Promise.resolve(null);
