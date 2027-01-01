import * as g0 from './gen/carve/index.js';
import * as g1 from './gen/clump/index.js';
import * as g2 from './gen/sculpt/index.js';
export const GENS = [
  { name: 'carve', mod: g0, only: ['table', 'shelf', 'whorl'] },
  { name: 'clump', mod: g1, only: ['corymb', 'bush', 'hispid', 'branch'] },
  { name: 'sculpt', mod: g2, only: ['massive', 'column', 'crust'] },
];
