import { patchPond, skyCentre } from './shade.js';
import { captureSky } from './capture.js';
import { fitOwnPond } from './fit.js';
export default {
  pool(m, info, { K, engine, tune }) {
    if (!info.streams?.[1]) return m;
    if (info.basin && info.name !== 'ground-bowl') return m;
    if (patchPond(m, K, info.basin)) {
      engine.wtrNavePond = true;
      if (!info.basin) fitOwnPond(m, engine, tune);
    }
    return m;
  },
  async afterLoad(engine, r) {
    if (!engine.wtrNavePond || !r.renderView) return;
    const T = await captureSky(r, skyCentre());
    if (T) engine.addFeature({ dispose: () => T.destroy() });
  },
};
