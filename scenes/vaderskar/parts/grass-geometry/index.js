import { mountGrass, bridgeParams, bridgePreload } from './bridge.js';
import * as m0 from './blades/index.js';
import * as m1 from './shrubs/index.js';
import * as m2 from './juniper/index.js';
import * as m3 from './herbs/index.js';
import * as m4 from './scrub/index.js';
export const slot = 'grass';
export const preload = bridgePreload([
  ['blades', m0.preload, ['floor.bin']],
  ['scrub', m4.preload, ['cover.bin', 'tex.bin']],
]);
export const params = bridgeParams(['', 'shrub_', 'juniper_', 'herb_', 'scrub_'], {});
export const init = (ctx) =>
  mountGrass(ctx, [
    { name: 'blades', mod: m0, prefix: '', layers: 'ground', tex: true, packs: ['floor.bin'], files: ['sward.bin'] },
    { name: 'shrubs', mod: m1, prefix: 'shrub_', layers: 'shrubs', files: ['plants.bin'] },
    { name: 'juniper', mod: m2, prefix: 'juniper_', layers: 'shrubs', files: ['juniper.bin'] },
    { name: 'herbs', mod: m3, prefix: 'herb_', layers: 'herbs', files: ['plants.bin'] },
    {
      name: 'scrub',
      mod: m4,
      prefix: 'scrub_',
      layers: 'scrub',
      plan: 'plan/',
      tex: true,
      packs: ['cover.bin', 'tex.bin'],
    },
  ]);
