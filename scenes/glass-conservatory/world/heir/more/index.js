import { forEngine } from '../plant/lib.js';

export default {
  tune: { fern_corridor: 0 },
  last(parts, ctx) {
    const E = ctx.engine,
      T = E?.options?.tune || {};
    forEngine(ctx).edit({
      op: 'run',
      name: 'hrMore',
      events: true,
      fn: async (G) => {
        try {
          const { plantWing } = await import('./fernery.js');
          return plantWing(G, ctx);
        } catch (e) {
          E.hrMore = { error: String(e.stack || e) };
          if (T.hstrict) {
            E.hrMoreError = E.hrMore.error;
            throw e;
          }
          console.warn('more: ' + (e.stack || e));
          return 0;
        }
      },
    });
    return parts;
  },
  object(p, o, E) {
    if (E?.hrMoreError) throw new Error('more failed: ' + E.hrMoreError);
    return o;
  },
};
