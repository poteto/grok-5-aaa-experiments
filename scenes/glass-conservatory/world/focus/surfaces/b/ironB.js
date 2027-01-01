import { enrich } from './ironB-site.js';
export default {
  late(parts, ctx) {
    if (ctx.opts?.draft) return parts;
    const t = ctx.tune || {},
      o = {};
    for (const k of ['wear', 'rail', 'dome', 'door', 'foils', 'rose', 'wall', 'shade'])
      if (t['ironB_' + k] != null) o[k] = +t['ironB_' + k];
    const t0 = performance.now(),
      r = enrich(parts, o);
    if (ctx.r) ctx.r.ironB = { ...r.stats, ms: Math.round(performance.now() - t0) };
    if (ctx.engine && r.swap) ctx.engine.ironB = { was: r.swap.from, now: r.swap.to.geometry.index };
    return r.parts;
  },
  object(p, o, engine) {
    const S = engine?.ironB;
    if (S && engine.parts) {
      engine.ironB = null;
      engine.parts = engine.parts
        .filter((q) => q.name !== 'ironB-work' && q.name !== 'ironB-fine')
        .map((q) => (q.geometry?.index === S.now ? S.was : q));
    }
    if (p.name === 'ironB-fine') {
      o.noGI = true;
      o.castShadow = false;
    }
    return o;
  },
};
