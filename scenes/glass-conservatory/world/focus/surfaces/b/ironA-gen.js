import { sites, prepareSite } from './ironA-site.js';
export const GENS = {
  ironACast: (rng, opts = {}) => {
    if (opts.draft) return [];
    const records = {};
    for (const s of sites()) {
      const { d, idx, touch, wet, joints, live, uo, vo } = prepareSite(s);
      records[s.id] = { d, idx, touch, wet, joints, live, uo, vo };
    }
    return [{ name: 'ironA-cast', mat: 'iron', cast: records }];
  },
};
