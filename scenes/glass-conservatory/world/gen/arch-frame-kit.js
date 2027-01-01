import { Iron, finish } from './arch-iron-geo.js';
import { clearProtos } from './arch-iron-cast.js';
import { Glass } from './arch-geo.js';
import { shapeData } from './arch-surf.js';
import { buildFrame } from './arch-frame.js';

export function genFrame(rng, o) {
  clearProtos();
  const K = { iron: new Iron(1 << 16), glass: new Glass() };
  K.iron.paint();
  buildFrame(K, rng, o);
  finish(K.iron, 0, K.iron.n, []);
  return shapeData([
    { name: 'arch-frame-iron', mat: 'iron', geometry: K.iron.build() },
    { name: 'arch-frame-glass', mat: 'glass', geometry: K.glass.m.build(), doubleSided: true },
  ]);
}
