import { paint } from './paint.js';
import { timber } from './timber.js';
import { clay } from './clay.js';
import { metal, brass } from './metal.js';
import { usable, tagPots, tagMetal } from './tag.js';
import { rebuildBarrow } from './barrow.js';

export default {
  textures: [
    { name: 'naveWoodDoorA', h: 'doora-h.png', m: 'doora-m.png', gain: 4, cav: 1 },
    { name: 'naveWoodDoorB', h: 'doorb-h.jpg', m: 'doorb-m.jpg', gain: 4, cav: 1 },
    { name: 'naveWoodGrain', h: 'grain-h.jpg', m: 'grain-m.jpg', gain: 4.6, cav: 1.6 },
    { name: 'naveWoodFlake', h: 'flake-h.jpg', m: 'flake-m.jpg', gain: 4, cav: 1 },
    { name: 'naveWoodClay', h: 'clay-h.jpg', m: 'clay-m.jpg', gain: 6, cav: 1.6 },
    { name: 'naveWoodBarrow', h: 'barrow-h.jpg', m: 'barrow-m.jpg', gain: 4, cav: 1 },
    { name: 'naveWoodBench', h: 'bench-h.jpg', m: 'bench-m.jpg', gain: 3, cav: 1 },
  ],
  materials(M, { engine, tex, K, tune }) {
    const on = (engine.naveWood = {});
    if (tex?.naveWoodGrain == null) return;
    for (const [k, fn] of Object.entries({ paint, wood: timber, clay, metal, brass })) {
      const r = M[k] && fn(M[k], tex, K);
      if (r) {
        M[k] = r;
        on[k] = true;
      } else if (tune?.strict) throw new Error('nave wood: no anchor in ' + k);
    }
  },
  late(parts, { engine }) {
    const on = engine.naveWood || {},
      pots = [];
    return parts.map((p) => {
      if (on.paint && usable(p, 'paint')) {
        const g = rebuildBarrow(p.geometry);
        return g ? { ...p, geometry: g } : p;
      }
      if (on.clay && usable(p, 'clay')) return { ...p, geometry: tagPots(p.geometry, pots) };
      if ((on.metal && usable(p, 'metal')) || (on.brass && usable(p, 'brass')))
        return { ...p, geometry: tagMetal(p.geometry) };
      return p;
    });
  },
};
