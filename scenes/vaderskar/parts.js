export const PARTS = {
  buildings: () => import('./parts/buildings/index.js'),
  'grass-geometry': () => import('./parts/grass-geometry/index.js'),
  interior: () => import('./parts/interior/index.js'),
  'set-ground': () => import('./parts/set-ground/index.js'),
  'set-harbour': () => import('./parts/set-harbour/index.js'),
  'set-herbs': () => import('./parts/set-herbs/index.js'),
  'set-lod': () => import('./parts/set-lod/index.js'),
  'set-shrubs': () => import('./parts/set-shrubs/index.js'),
  'set-trees': () => import('./parts/set-trees/index.js'),
  terrain: () => import('./parts/terrain/index.js'),
  trees: () => import('./parts/trees/index.js'),
  'water-spectral': () => import('./parts/water-spectral/index.js'),
};
export const DEFAULTS = { grass: 'grass-geometry', water: 'water-spectral' };
export const HAS_LAYOUT = true;
export const HAS_LIBRARY = false;
