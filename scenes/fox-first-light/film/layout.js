import * as B from './layout-fix3.js';
import * as o_base5 from './over/base5.js';

import * as o_peaks from './over/peaks.js';
import * as o_valley from './over/valley.js';
import * as o_wood from './over/wood.js';
import * as o_dress from './over/dress.js';
import * as o_snow from './over/snow.js';
import * as o_light from './over/light.js';
import * as o_sculpt from './over/sculpt.js';
import * as o_bake from './over/bake.js';
import * as o_fox from './over/fox.js';
import * as o_coat from './over/coat.js';
import * as o_lead from './over/lead.js';
const plain = (v) => v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v);
const merge = (a, b) => {
  for (const k in b) {
    if (plain(b[k]) && plain(a[k])) merge(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
};
const L = { ...B, merge };
for (const [n, m] of [
  ['base5', o_base5],
  ['peaks', o_peaks],
  ['valley', o_valley],
  ['wood', o_wood],
  ['dress', o_dress],
  ['snow', o_snow],
  ['light', o_light],
  ['sculpt', o_sculpt],
  ['bake', o_bake],
  ['fox', o_fox],
  ['coat', o_coat],
  ['lead', o_lead],
]) {
  try {
    m.apply?.(L);
  } catch (e) {
    console.error('[over:' + n + '] ' + (e.stack || e));
  }
}

if (L.remaster?.refresh) L.remaster.refresh();
export const {
  meta,
  sun,
  air,
  light,
  route,
  calmPatch,
  treeStyle,
  rockKit,
  pv,
  shots,
  heroes,
  clumps,
  eventSites,
  coverOpts,
  heroWood,
  trees,
  keepClear,
  massif,
  height,
  rock,
  cover,
  remaster,
} = L;
