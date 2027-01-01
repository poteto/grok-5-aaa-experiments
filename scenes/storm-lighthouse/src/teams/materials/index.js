import { stoneEdit } from '../../stonefx/edit.js';

import { MAT_KNOBS } from '../../station/surface/mat/config.js';
import { STATE } from '../../station/surface/mat/host.js';
export default {
  modules: [],
  disable: [],
  knobs: MAT_KNOBS,
  fieldSize: 65536,
  editWorld: async (world, o) => {
    await stoneEdit(world, o);
    return STATE.prepare(world, o);
  },
  bindings: (info) => STATE.bind(info),
};
