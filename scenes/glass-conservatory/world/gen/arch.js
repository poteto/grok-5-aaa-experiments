import { AMesh, Glass, stoneAt, ironAt, metalAt } from './arch-geo.js';
import { buildMasonry, W_WEST } from './arch-masonry.js';
import { buildIron } from './arch-iron.js';
const part = (name, m, o = {}) => ({ name: 'arch-' + name, mat: m.mat, geometry: m.build(), ...o });
export function generate(rng, opts = {}) {
  const C = {
    brick: new AMesh('brick'),
    stone: new AMesh('stone'),
    iron: new AMesh('iron'),
    metal: new AMesh('metal'),
    glass: new Glass(),
  };
  buildMasonry(C);
  buildIron(C);
  stoneAt(C.brick, 'brick');
  stoneAt(C.stone, 'stone');
  ironAt(C.iron);
  metalAt(C.metal);
  if (opts.stats) opts.stats.panes = C.glass.count;
  return [
    part('brick', C.brick),
    part('stone', C.stone),
    part('iron', C.iron),
    part('metal', C.metal),
    { name: 'arch-glass', mat: 'glass', geometry: C.glass.m.build(), doubleSided: true },
  ];
}
