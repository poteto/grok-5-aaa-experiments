import { select as pick, selectBlend } from './cut.js';
export { proj, transition, wanted, bandWeight, selectBlend, groupError, gather, triangles, tables } from './cut.js';
const tmp = { clusters: null, weight: null, groups: null };

export function select(H, view, out, resident = null, w = null) {
  if (w && view.band > 0) {
    tmp.clusters = out;
    tmp.weight = w;
    tmp.groups = view.morph || null;
    return selectBlend(H, view, tmp, resident, view.morph ? 'morph' : 'fade', view.band);
  }
  return pick(H, view, out, resident);
}
