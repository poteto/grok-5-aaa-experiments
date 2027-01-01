export const CONFIG = {
  version: 1,
  changes: {
    'lod-later': { on: true, tier: 'core', group: 'lod', cfg: { part: 'set-lod' } },
    'grass-later': { on: true, tier: 'core', group: 'grass', cfg: { part: 'grass-geometry' } },
    'awaited-first': { on: true, tier: 'core', group: 'load', cfg: { leave: ['buildings', 'set-lod', 'terrain'] } },
    'gpu-waits': {
      on: true,
      tier: 'core',
      group: 'load',
      cfg: { sites: ['terrain/gpu.js', 'terrain/scan.js', 'set-trees/render.js', 'trees/hero/index.js'] },
    },
    'aerial-field': { on: true, tier: 'core', group: 'terrain', cfg: { file: 'parts/terrain/aerial/field.js' } },
    'sward-workers': { on: true, tier: 'core', group: 'grass', cfg: { file: 'parts/grass-geometry/blades/sward.js' } },
    'hero-noise': {
      on: true,
      tier: 'core',
      group: 'buildings',
      cfg: { part: 'buildings', mod: 'parts/buildings/surf/hero/noise.js' },
    },
  },
};
