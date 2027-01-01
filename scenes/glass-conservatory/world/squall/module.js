import * as rain from './rain.js';
import * as downpour from './downpour.js';
const PARTS = { rain, downpour };
export default {
  prepare(parts, ctx) {
    for (const k in PARTS) if (PARTS[k].prepare) parts = PARTS[k].prepare(parts, ctx) || parts;
    return parts;
  },
  async build(ctx) {
    const { engine } = ctx,
      r = engine.renderer,
      tune = engine.options.tune || {},
      U = [],
      objects = [];
    if (tune.squall !== 0)
      for (const k in PARTS) {
        if (tune[k] === 0) continue;
        const P = await PARTS[k].build({ ...ctx, r, M: engine.mats, parts: engine.parts || [] });
        if (P) {
          U.push(P);
          objects.push(...(P.objects || []));
        }
      }
    const show = (t, tp) => {
      for (const P of U) P.update?.(t, tp);
    };
    const dispose = () => {
      for (const P of U) P.dispose?.();
    };
    if (r?.frameHooks && r.temporal) {
      show(0, 0);
      r.frameHooks.push((cam, t) => {
        const T = r.temporal;
        show(t, T.reset ? t : Math.max(0, t - T.dt));
      });
      return { objects, dispose };
    }
    return {
      objects,
      dispose,
      update(t) {
        show(t, Math.max(0, t - 1 / 60));
      },
    };
  },
};
