import { after, lend } from './foliage.js';
let perf = null,
  stop = null;

export async function arm(E) {
  if (stop || (!E?.device && !E?.hrInstall)) return;
  try {
    perf ||= (await import('../../perf/module.js')).default;
  } catch {
    return;
  }
  if (stop || !perf.hrWrapped) return;
  const inner = perf.finish;
  perf.finish = stop = function (parts, ctx) {
    if (ctx?.hrPlantReplay) return parts;
    const e = ctx?.engine;
    if (e?.hrFol?.on.length && e.hrPending)
      return after(parts, ctx).then((ps) => {
        lend(e);
        return inner.call(this, ps, ctx);
      });
    return inner.call(this, parts, ctx);
  };
}
export function remember(E) {
  if (E?.folSwap) E.hrPlantSwap = E.folSwap;
  return E?.folSwap || E?.hrPlantSwap || null;
}

export async function finishLate(parts, ctx) {
  const E = ctx?.engine;
  if (!E || !stop || perf.finish === stop || E.hrPending !== false || !parts.length) return parts;
  const had = E.folSwap,
    Q = remember(E),
    was = Q?.was,
    jobs = Q?.jobs,
    stat = E.fol7?.stats?.swap;
  try {
    if (Q) {
      E.folSwap = Q;
      Q.jobs = [];
    }
    const out = await perf.finish(parts, { ...ctx, hrPlantReplay: true });
    return Array.isArray(out) ? out : parts;
  } catch (e) {
    console.warn('plant: kit finisher failed: ' + (e.message || e));
    return parts;
  } finally {
    if (Q) {
      Q.was = was;
      Q.jobs = jobs;
    }
    E.folSwap = had;
    if (E.fol7?.stats && stat !== undefined) E.fol7.stats.swap = stat;
  }
}
