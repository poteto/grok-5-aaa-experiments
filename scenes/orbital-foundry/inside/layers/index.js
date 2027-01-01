export const LAYERS = {
  engine: () => import('./engine/layer.js'),
  event: () => import('./event/layer.js'),
  hull: () => Promise.resolve({ default: {} }),
  melt: () => import('./melt/layer.js'),
  work: () => Promise.resolve({ default: {} }),
  motion: () => import('./motion/layer.js'),
  surfaces: () => import('./surfaces/layer.js'),
  sky: () => import('./sky/layer.js'),
  owner: () => import('./owner/layer.js'),
  earth: () => import('./earth/layer.js'),
  tiles: () => import('./tiles/layer.js'),
  blocking: () => import('./blocking/layer.js'),
};
