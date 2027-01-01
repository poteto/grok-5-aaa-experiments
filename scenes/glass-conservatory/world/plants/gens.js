import * as g0 from '../gen/canopy.js';
import * as g1 from '../gen/understory.js';
import * as g2 from '../gen/plants-detail.js';
export const DETAIL_OPTS = {};
export const GENS = {
  detail: (rng, o) => g2.generate(rng, { ...o, detail: DETAIL_OPTS }),
  canopy: g0.generate,
  understory: g1.generate,
};
