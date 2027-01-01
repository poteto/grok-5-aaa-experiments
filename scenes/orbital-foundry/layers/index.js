//
//
export const LAYERS = {
  engine: () => import('./engine/layer.js'),
  event: () => import('./event/layer.js'),
  hull: () => import('./hull/layer.js'),
  melt: () => import('./melt/layer.js'),
  work: () => import('./work/layer.js'),
  motion: () => import('./motion/layer.js'),
  surfaces: () => import('./surfaces/layer.js'),
  sky: () => import('./sky/layer.js'),
  owner: () => import('./owner/layer.js'),
  blocking: () => import('./blocking/layer.js'),
};
