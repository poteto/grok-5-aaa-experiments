import { cameraAt, DURATION, SHOTS } from '../camera.js';
import { CLOSE } from './close.js';
import { PATHS } from '../j8/core/paths.js';
import { camAt, timeAt } from '../j8/core/path.js';
import { sampleViews, viewOf, footprint as footprintOf } from '../../engine/lod/views.js';
import * as G from '../../engine/lod/geo.js';
import { relief, noise } from '../../engine/lod/kit/densify.js';
export { buildLevels } from '../../engine/lod/build.js';
export { lodBake as bakeShade } from '../../engine/lod/bake.js';
export { bindMotion } from '../../engine/lod/motion.js';
export { bindToCage } from '../../engine/lod/deform.js';
export const { densify, transform, heightMap, pieces } = G;
export { relief, noise };

let ALL = null;
const more = [];

function closePaths() {
  const P = Object.values(PATHS || {});
  return P.length && P.every((p) => (p.dur || 8) <= 5) ? PATHS : CLOSE;
}
export { closePaths };

export function views(o = {}) {
  if (!ALL) {
    ALL = [];
    for (const v of sampleViews(cameraAt, DURATION, 0.5))
      ALL.push({ ...v, set: 'film', name: SHOTS[v.shot]?.name || String(v.shot) });
    for (const [name, p] of Object.entries(closePaths())) {
      const dur = p.dur || 3,
        st = Math.min(0.5, dur / 4);
      for (let s = 0; s <= dur + 1e-6; s += st) {
        const t = timeAt(p, s);
        ALL.push({ ...viewOf({ ...camAt(p, s), shot: cameraAt(t).shot }, t), set: 'close', name });
      }
    }
  }
  const L = more.length ? [...ALL, ...more] : ALL;
  return o.sets || o.names
    ? L.filter((v) => (!o.sets || o.sets.includes(v.set)) && (!o.names || o.names.includes(v.name)))
    : L;
}

export const footprint = (o = {}) => footprintOf(views(o), { radius: 0.1, ...o });

export function edge(px = 2, { min = 0.0005, max = Infinity, ...o } = {}) {
  const f = footprint({ radius: 0.2, ...o });
  return (x, y, z) => {
    const e = f(x, y, z) * px;
    return e > max ? Infinity : Math.max(min, e);
  };
}
