import { survey, packSurvey } from './site.js';
import { growFine } from './fine.js';
import { solids, solidsOf } from './phys.js';
import { attach, sprayRange } from './outline.js';

import { growCover } from '../../../../../fast/cpu/cover.js';

export default {
  late(parts, ctx) {
    const T = ctx.fol?.tune || ctx.engine?.options?.tune || {};
    if (T.cover === 0 || !ctx.engine?.canopyRecs) return parts;
    try {
      const t0 = performance.now(),
        S = survey(parts, { acts: ctx.engine.acts, north: 3 });
      if (!S) return parts;
      const t1 = performance.now(),
        phys = T.coverPhys !== 0;
      if (phys || T.coverAudit) solids(S, parts);
      const o = {
        phys,
        audit: T.coverAudit,
        budget: T.coverN,
        lift: T.coverC,
        gain: T.coverG,
        hk: T.coverH,
        seed: T.coverS,
      };
      const ahead =
        ctx.engine.coverDefer && !T.coverAudit
          ? growCover(ctx.engine, packSurvey(S), solidsOf(S), o, () => growFine(S, o))
          : null;
      const R = ahead ? { rec: ahead.rec } : growFine(S, o);
      const src = new Set(S.src),
        out = parts.filter((p) => !src.has(p)).concat(S.kept);
      ctx.engine.canopyRecs.push(R.rec);
      if (T.coverEdge !== 0) ctx.engine.coverEdge = { rec: R.rec, px: T.coverEdge || 14 };
      const surveyMs = Math.round(t1 - t0),
        stats = (r) => {
          globalThis.coverStats = { before: S.stats.tris, survey: surveyMs, ...r.stats };
        };
      if (ahead) ahead.done = stats;
      else stats(R);
      return out;
    } catch (e) {
      console.warn('cover: ' + (e.stack || e));
      return parts;
    }
  },
  build({ engine }) {
    const c = engine.coverEdge;
    if (!c || !engine.canopyRecs) return null;
    engine.coverEdge = null;
    const range = sprayRange(engine.canopyRecs, c.rec);
    return {
      noMaterialDraw: true,
      finalize() {
        try {
          attach(engine, range, c.px);
        } catch (e) {
          console.warn('cover outline skipped: ' + e);
        }
      },
    };
  },
};
