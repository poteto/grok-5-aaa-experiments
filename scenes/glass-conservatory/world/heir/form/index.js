import { L, inside } from '../../plan/ground.js';
import { BOUNCE, bounceAmount, compileBounce, traceBounce, installBounce } from '../../../engine/light/bounce.js';
import { canopyAmount, installCanopy, solveEarly } from './canopy/index.js';
import { expect } from '../../../fast/bakes/index.js';

const split = (L.z0 + L.wz1) / 2;
const house = { room: (x, y, z, m) => (inside(x, y, z, m) ? (z < split ? 1 : 0) : -1), top: (i) => (i ? 0.7 : 1) };
const guard = async (engine, what, f) => {
  try {
    return await f();
  } catch (e) {
    if (engine.options?.tune?.hstrict) throw e;
    console.warn(`form ${what} skipped: ` + (e?.message || e));
    return null;
  }
};

export default {
  env(engine, r) {
    const a = bounceAmount(engine.options?.tune || {});
    if (!a) return;
    let pipe = expect(engine, 'gi') ? null : compileBounce(r.device);
    if (!pipe) engine.bakes.bounceKey = JSON.stringify(BOUNCE);
    engine.options.lighting = {
      ...(engine.options.lighting || {}),
      afterBake: (bake) =>
        guard(engine, 'bounce', async () => {
          r.heirBounceTrace = bake.buffers
            ? await traceBounce(r, bake, { pipe: (pipe ||= compileBounce(r.device)) })
            : engine.bakes.bounce;
        }),
    };
  },
  last(parts, ctx) {
    if (canopyAmount(ctx.engine.options?.tune || {})) ctx.engine.heirCanopyRecs = (ctx.engine.canopyRecs || []).slice();
    return parts;
  },
  build({ engine, renderer }) {
    const c = canopyAmount(engine.options?.tune || {});
    if (c) solveEarly(engine, renderer, engine.heirCanopyRecs || [], { amount: c });
    return null;
  },
  async afterLoad(engine, r) {
    const t = engine.options?.tune || {},
      a = bounceAmount(t),
      c = canopyAmount(t);
    if (a && r.heirBounceTrace) {
      const t0 = performance.now();
      const F = await guard(engine, 'bounce', () => installBounce(r, r.heirBounceTrace, house, { amount: a }));
      if (F) engine.loadLog?.push(`heir.form.bounce: ${F.stats.ms + Math.round(performance.now() - t0)} ms`);
    }
    const recs = engine.heirCanopyRecs || [];
    engine.heirCanopyRecs = null;
    if (c) {
      const F = await guard(engine, 'canopy', () => installCanopy(engine, r, recs, { amount: c }));
      if (F)
        engine.loadLog?.push(
          `heir.form.canopy: ${F.stats.ms} ms${F.stats.early ? ` (${F.stats.early} during the bake)` : ''}, ${F.stats.masses} masses, ${F.stats.mb} MB`,
        );
    }
  },
};
