//
export const MODULES = {
  steel: () => import('./steel/index.js'),
  tiles: () => import('./tiles/index.js'),
  features: () => import('./features/index.js'),
  weathering: () => import('./weathering/index.js'),
  mirror: () => import('./mirror/index.js'),
  'dense-tiles': () => import('./dense-tiles/index.js'),
  'dense-steel': () => import('./dense-steel/index.js'),
};
// name -> { mods: { steel: () => import('./steel--name/index.js') }, cfg: { wear: 2 } }
export const ALTS = {
  duller: { cfg: { tiles: { satin: 1.5 } } },
  fresh: { cfg: { wear: 0 } },
  proto1: { cfg: { proto: 'all' } },
};
export const DEFAULTS = {};
export const LOD = true;
