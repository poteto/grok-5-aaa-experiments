import { makeDetail, makeVeins } from '../detail.js';
import { fetchSurfaces, uploadSurfaces } from '../surfaces.js';
import { makeMaterials } from '../mats.js';
import { loadMapped } from './mapped/index.js';
import { prepareBlades } from './bladesmat.js';
export default {
  async env(engine, r) {
    const surf = fetchSurfaces(),
      mapped = loadMapped(engine.device);
    mapped.catch(() => {});
    engine.detail = makeDetail(engine.device);
    Object.assign(
      engine.mats,
      makeMaterials(engine.detail, makeVeins(engine.device), await uploadSurfaces(engine.device, surf), await mapped),
    );
  },
  prepare: (parts, ctx) => prepareBlades(parts, ctx.engine),
};
