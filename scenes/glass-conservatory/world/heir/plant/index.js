import * as L from './layout.js';
import { replant, stageOf } from './lib.js';
import { planFor } from './world.js';
import { begin, end, forget, pending, watch } from './queue.js';
import { KITS } from './kits.js';
import { installKit } from './stock.js';
import { remember, arm } from './finish.js';
import { warm } from './warm.js';
import { hold, loadStable } from './stable.js';

async function plan(engine) {
  const s = begin(engine);
  if (!s.layout) s.layout = [].concat((typeof L.LAYOUT === 'function' ? await L.LAYOUT(engine) : L.LAYOUT) || []);
  return { ops: [...s.layout, ...pending(engine)], o: { ...(L.OPTIONS || {}) } };
}
const opts = (engine, o, late) => ({
  ...o,
  late,
  stage: undefined,
  strict: o.strict ?? !!engine.options?.tune?.plantstrict,
});

async function runLate(parts, ctx) {
  const E = ctx.engine,
    s = begin(E),
    { ops, o } = await plan(E);
  const mine = stageOf(ops, 'late', o.stage).concat(
    stageOf(
      pending(E).filter((q) => !s.early.has(q)),
      'early',
      o.stage,
    ),
  );
  end(E);
  if (!mine.length) return parts;
  const out = await replant(parts, ctx, mine, { ...opts(E, o, true), hold });
  return E.hrBloomJob ? (await import('./flora.js')).shapeFlora(out, E) : out;
}

export default {
  async env(E) {
    begin(E);
    watch(E);
    loadStable(E);
    await arm(E);
  },
  async materials(M, E) {
    remember(E);
    if (E.hrFol?.on.length)
      try {
        await warm(E);
      } catch (e) {
        console.warn('foliage warm: ' + e);
      }
    if (!Object.keys(KITS).length || L.OPTIONS?.installKits === false) return;
    for (const m of Object.values(KITS))
      await installKit(E, m.SPECIES ? m : m.default || m, {
        engine: E,
        renderer: E.renderer || E.fol7?.k?.r,
        device: E.device,
        mats: M,
      });
  },
  async pre(parts, ctx) {
    for (const r of ctx.engine.canopyRecs || []) if (r?.hrExtra) r.hrCanopy = 1;
    const E = ctx.engine,
      s = begin(E);
    remember(E);
    const { ops, o } = await plan(E),
      mine = stageOf(ops, 'early', o.stage);
    if (!mine.length) return parts;
    s.early = new Set(pending(E));
    return replant(parts, ctx, mine, opts(E, o, false));
  },
  async late(parts, ctx) {
    const E = ctx.engine,
      { o } = await plan(E);
    const job = async (ps, c) => {
      try {
        const out = await runLate(ps, c);
        if (E.hrPlant) E.loadLog?.push(`heir.plant: ${E.hrPlant.stats.ms} ms`);
        return out;
      } catch (e) {
        console.error('plant failed: ' + (e.stack || e));
        E.hrPlantError = String(e.stack || e);
        return ps;
      }
    };
    if ('garden' in ctx || E.hrGarden || (planFor(E) && E.hrPending === false)) return runLate(parts, ctx);
    if (o.defer !== false) {
      const A = E.atSwap?.jobs,
        Q = E.folSwap;
      if (A?.length) {
        const perf = (await import('../../perf/module.js')).default;
        if (Q?.jobs?.length) {
          if (!perf.hrPlantWrapped) {
            perf.hrPlantWrapped = true;
            const fin = perf.finish;
            perf.finish = function (ps, c) {
              const e = c?.engine,
                j = e?.hrPlantJob;
              if (j && e.folSwap?.jobs) {
                e.hrPlantJob = null;
                const J = e.folSwap.jobs,
                  sp = J.splice.bind(J);
                J.splice = (...a) => {
                  const out = sp(...a);
                  delete J.splice;
                  out.push(j);
                  return out;
                };
              }
              return fin.call(this, ps, c);
            };
          }
          E.hrPlantJob = job;
          return parts;
        }
        A.push([
          'plant',
          {
            last: (ps, c) => {
              E.hrPlantPlain = true;
              return job(ps, c);
            },
          },
        ]);
        return parts;
      }
      if (Q?.jobs?.length) {
        Q.jobs.push(job);
        return parts;
      }
      const H = E.heir,
        i = H ? H.findIndex((h) => h[0] === 'plant') : -1;
      let j = -1;
      if (i >= 0)
        for (let k = H.length - 1; k > i; k--)
          if (H[k][1]?.late) {
            j = k;
            break;
          }
      if (j > i) {
        const [n, s] = H[j],
          f = s.late;
        H[j] = [n, { ...s, late: async (ps, c) => runLate((await f(ps, c)) || ps, c) }];
        return parts;
      }
    }
    return runLate(parts, ctx);
  },
  afterLoad(E) {
    forget(E);
  },
  object(p, o, E) {
    if (E?.hrPlantError && E.options?.tune?.hstrict) throw new Error('plant failed: ' + E.hrPlantError);
    return o;
  },
};
