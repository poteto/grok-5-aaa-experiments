import { tidy } from './gobo/tidy.js';
import { late as heirLate } from '../../heir/index.js';
import { late as veil } from './veil/index.js';

const kept = new WeakMap();
const base = {
  prepare(parts, { engine }) {
    if (engine.options.tune?.tidy === 0 || engine.genOpts?.draft) return parts;
    try {
      const t0 = performance.now(),
        was = new Map(),
        r = tidy(parts, engine.canopyRecs, was);
      if (was.size || was.lost) kept.set(engine, was);
      engine.loadLog?.push(`tidy: ${Math.round(performance.now() - t0)} ms ${JSON.stringify(r.stats)}`);
      return r.parts;
    } catch (e) {
      console.warn('tidy skipped: ' + (e.stack || e));
      return parts;
    }
  },
  object(p, o, engine) {
    const was = engine && kept.get(engine);
    if (was && engine.parts) {
      kept.delete(engine);
      engine.parts = engine.parts
        .flatMap((q) => {
          const k = q.instances || q.geometry;
          if (!was.has(k)) return [q];
          const w = was.get(k);
          return w ? [w] : [];
        })
        .concat(was.lost || []);
    }
    return o;
  },
};
export default {
  ...base,
  async prepare(parts, ctx) {
    return heirLate.prepare((await veil.prepare(base.prepare(parts, ctx), ctx)) || parts, ctx);
  },
};
