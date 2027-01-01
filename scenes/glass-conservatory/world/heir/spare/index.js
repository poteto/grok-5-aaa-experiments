import { BASE, KNOBS, apply } from './fit.js';

export default {
  env(e, r) {
    if (!e.naveK) return;
    const t = e.options?.tune || {};
    const vals = {};
    KNOBS.forEach((n) => {
      vals[n] = +(t['hrfit_' + n] ?? 0);
    });
    e.heirFitV = vals;
    if (t.hrfit2live && r.srfSet) {
      const idx = {};
      KNOBS.forEach((n, i) => {
        idx[n] = BASE + i;
        r.srfSet(BASE + i, vals[n]);
      });
      e.heirFitK = { idx, set: (n, v) => r.srfSet(idx[n], v), get: (n) => r.srfB[idx[n]] };
    }
  },
  materials(M, e) {
    if (e.heirFitV) apply(M, e, e.heirFitK ? null : e.heirFitV);
  },
};
