import shots, { SUN, INTERIOR_SLOT } from './shotlead/shots.js';
import light from './shotlead/light.js';
import { applyStage } from './shotlead/stage.js';
import EDITS from './shotlead/edits/index.js';
const params = {
  'terrain.tint': [0.923, 0.912, 0.902],
  'grass.tint': [1.011, 1.027, 1.131],
  'light.ambient': 0.969,
  'post.highlights': 0.845,
  'terrain.rockGain': 0.8,
  ...(light.params || {}),
};
const options = { ...(light.options || {}) };
const shotLook = {
  water: { exposure: 1.1 },
  harbour: { exposure: 1.1 },
  island: { exposure: 1.1 },
  ...(light.shotLook || {}),
};
const lodAt = { ...(light.lodAt || {}) };
for (const e of Object.values(EDITS)) {
  Object.assign(params, e.params || {});
  Object.assign(options, e.options || {});
  for (const [k, v] of Object.entries(e.shotLook || {})) shotLook[k] = { ...shotLook[k], ...v };
  for (const [k, v] of Object.entries(e.lodAt || {})) lodAt[k] = { ...lodAt[k], ...v };
}
export default {
  dry: ['chapel'],
  ...light,
  shotLook,
  ...(Object.keys(lodAt).length && { lodAt }),
  params,
  options,
  interior: { after: INTERIOR_SLOT.after },
  sun: SUN,
  layout: applyStage,
  shots,
};
