import { replant, forEngine } from '../plant/lib.js';
import { composer } from './compose.js';
import { design } from './design.js';
import { TUNE } from './layout.js';
import { carryDress } from './perch.js';

function plant(G, ctx) {
  const E = ctx.engine,
    tune = E.options?.tune || {},
    t0 = performance.now();
  try {
    const C = composer(G, { ...TUNE, strict: !!tune.hstrict });
    design(C);
    const s = C.stats;
    E.hrBeds = {
      ms: Math.round(performance.now() - t0),
      surveyMs: s.surveyMs,
      findMs: G.stats.findMs,
      placed: s.placed,
      refused: s.refused,
      removed: s.removed,
      ktris: Math.round(s.tris / 1000),
      savedK: Math.round(s.saved / 1000),
      marks: s.marks,
      around: s.around,
      by: Object.fromEntries(Object.entries(s.by).map(([k, v]) => [k, v[0] + '/' + Math.round(v[1] / 1000) + 'k'])),
    };
    E.loadLog?.push('beds: ' + JSON.stringify(E.hrBeds));
    return s.placed;
  } catch (e) {
    if (tune.hstrict) E.hrBedsError = String(e.stack || e);
    throw e;
  }
}

export default {
  late(parts, ctx) {
    carryDress(ctx.engine);
    return parts;
  },
  async last(parts, ctx) {
    const E = ctx.engine;
    if (!E || E.genOpts?.draft) return parts;
    const op = { name: 'beds', op: 'run', fn: (G) => plant(G, ctx) };
    if (Array.isArray(E.heir) && E.heir.some(([n, s]) => n === 'plant' && s?.late)) {
      forEngine(ctx).edit(op);
      return parts;
    }
    return replant(parts, ctx, [op], { litter: false, log: false, strict: !!E.options?.tune?.hstrict });
  },
  object(p, o, E) {
    if (E?.hrBedsError) throw new Error('beds failed: ' + E.hrBedsError);
    return o;
  },
};
