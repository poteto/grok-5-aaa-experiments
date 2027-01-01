import { live } from '../live.js';
import { makeSpace } from './space.js';
import { preload, preparePhysics } from './load.js';
import { flexVisits } from '../../engine/up/flex/index.js';
import { visitAhead } from '../focus/creature/run.js';
import { ahead as j8ahead } from '../j8/hook.js';
export default {
  env(engine) {
    if (engine.options.tune?.acts !== 0) engine.physicsJobs = preload(engine.seed);
  },
  async prepare(parts, { engine }) {
    const T = engine.options.tune || {};
    const on = T.acts !== 0;
    if (on) {
      parts = await preparePhysics(engine, parts);
      flexVisits(engine, engine.acts);
      visitAhead(engine);
      j8ahead(engine, ['cover', 'fern']);
      if (!engine.mats?.blade && (engine.acts || []).some((a) => a.parts.some((p) => p.mat === 'blade')))
        await (await import('../materials/bladesmat.js')).prepareBlades([{ mat: 'blade' }], engine);
    }
    const r = makeSpace(parts, engine.acts || [], { clearOn: on && T.clear !== 0 });
    engine.physicsSpace = r.report;
    return r.parts;
  },
  build: (ctx) => live.build(ctx),
};
