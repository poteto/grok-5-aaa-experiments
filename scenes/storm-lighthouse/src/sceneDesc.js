import { WORLD } from './core/world.js';
const L = WORLD.layout,
  G = WORLD.light;
export const SCENE = {
  duration: WORLD.loop,
  wind: WORLD.wind,
  sea: WORLD.sea,
  stack: L.stack || { center: [0, 0, 0], topY: 20, radiusX: 30, radiusZ: 22 },
  lighthouse: { base: [L.tower.c[0], L.tower.base, L.tower.c[1]], height: L.tower.lampY - L.tower.base, baseRadius: 8 },
  beam: G.beam,
  key: G.key,
  fog: G.fog,
};
