import { SLOTS } from './slots.js';

const on = (t, n) => t.heir !== 0 && (t['h_' + n] ?? (SLOTS[n].off ? 0 : 1)) !== 0;
const list = (e) => {
  if (!e) return [];
  if (!e.heir) {
    const t = e.options?.tune || (e.options ? (e.options.tune = {}) : {});
    e.heir = Object.entries(SLOTS).filter(([n]) => on(t, n));
    for (const [, s] of e.heir) for (const [k, v] of Object.entries(s.tune || {})) if (t[k] == null) t[k] = v;
  }
  return e.heir;
};
export const init = list;
const geo = (k) => async (parts, ctx) => {
  for (const [n, s] of list(ctx.engine)) {
    if (!s[k] || (k === 'late' && n === 'plant')) continue;
    if (globalThis.fastBreathe) await globalThis.fastBreathe();
    const t0 = performance.now();
    try {
      parts = (await s[k](parts, ctx)) || parts;
      ctx.engine.loadLog?.push(`heir.${n}.${k}: ${Math.round(performance.now() - t0)} ms`);
    } catch (e) {
      if (ctx.engine.options?.tune?.hstrict) throw e;
      console.warn(`heir ${n}.${k} skipped: ` + (e.stack || e));
    }
  }
  return parts;
};
const any = (k) => Object.values(SLOTS).some((s) => s[k]);
export const pre = { prepare: geo('pre') };
export const early = {
  ahead(e) {
    for (const [, s] of list(e))
      try {
        s.ahead?.(e);
      } catch {}
  },
  async env(e, r) {
    for (const [, s] of list(e)) await s.env?.(e, r);
  },
  async materials(M, e) {
    for (const [, s] of list(e)) await s.materials?.(M, e);
    await j8.materials(M, e);
  },
  prepare: geo('prepare'),
  object(p, o, e) {
    for (const [, s] of list(e)) {
      if (o && s.object) o = s.object(p, o, e);
    }
    return o;
  },
  ...(any('setup')
    ? {
        async setup(c) {
          for (const [, s] of list(c.engine)) await s.setup?.(c);
        },
      }
    : {}),
  ...(any('build')
    ? {
        async build(c) {
          const out = [];
          for (const [, s] of list(c.engine)) {
            const b = await s.build?.(c);
            if (b) out.push(b);
          }
          if (!out.length) return null;
          return {
            objects: out.flatMap((b) => b.objects || []),
            update: (...x) => out.forEach((b) => b.update?.(...x)),
            finalizeOrder: Math.max(0, ...out.map((b) => b.finalizeOrder || 0)),
            finalize: async (...x) => {
              for (const b of out) await b.finalize?.(...x);
            },
            dispose: () => out.forEach((b) => b.dispose?.()),
          };
        },
      }
    : {}),
  async afterLoad(e, r) {
    for (const [, s] of list(e)) await s.afterLoad?.(e, r);
  },
};

import perf from '../perf/module.js';
import { plain } from '../focus/foliage/skin/plain.js';
import { OPENINGS, SUN_DIR, openD } from '../plan/light.js';
import { sightlineDist } from '../plan/timeline.js';
import * as j8 from '../j8/hook.js';

async function codeNew(before, after, ctx) {
  const had = new Set();
  for (const p of before) if (p.geometry?.color) had.add(p.geometry.color);
  const fresh = after.filter(
    (p) => p.mat === 'leaf' && !p.material && !p.occlCoded && !p.far && p.geometry?.color && !had.has(p.geometry.color),
  );
  if (!fresh.length) return after;
  const done = await plain({ prepare: () => fresh.map((p) => ({ ...p })) }).prepare([], ctx),
    m = new Map(fresh.map((p, i) => [p, done[i]]));
  return after.map((p) => m.get(p) || p);
}

export function sunD(x, y, z) {
  let d = 9;
  const t = x * SUN_DIR[0] + y * SUN_DIR[1] + z * SUN_DIR[2];
  for (const o of OPENINGS || []) {
    if (!o.clear || t - o.t0 < o.clear[0] * 0.6) continue;
    const q = openD(o, x, y, z, 0);
    if (q < d) d = q;
  }
  return d;
}
async function last(parts, ctx) {
  const E = ctx.engine,
    t = E.options?.tune || {};
  const c = {
    ...ctx,
    garden: (E.hrGarden ||= {
      spots: {},
      corridors: [],
      clearD: (x, y, z) => sightlineDist(x, y, z),
      sunD,
      evView: () => false,
    }),
  };
  for (const [n, s] of list(E)) {
    if (globalThis.fastBreathe) await globalThis.fastBreathe();
    const t0 = performance.now();
    try {
      if (n === 'plant' && s.late) {
        const Q = E.folSwap;
        E.folSwap = null;
        try {
          parts = (await s.late(parts, c)) || parts;
        } finally {
          E.folSwap = Q;
        }
        E.loadLog?.push(`heir.${n}.late: ${Math.round(performance.now() - t0)} ms`);
      }
      if (s.last) {
        const o = (await s.last(parts, c)) || parts;
        parts = await codeNew(parts, o, c);
        E.loadLog?.push(`heir.${n}.last: ${Math.round(performance.now() - t0)} ms`);
      }
    } catch (e) {
      if (t.hstrict) throw e;
      console.warn(`heir ${n}.last skipped: ` + (e.stack || e));
      E.loadLog?.push(`heir ${n}.last skipped: ` + e);
    }
  }
  if (j8.on(E))
    try {
      parts = (await j8.last(parts, c)) || parts;
    } catch (e) {
      if (t.hstrict) throw e;
      console.warn('heir after skipped: ' + (e.stack || e));
      E.loadLog?.push('heir after skipped: ' + e);
    }
  if (globalThis.fastBreathe) await globalThis.fastBreathe();
  if (E.draftLast) parts = (await E.draftLast(parts, c)) || parts;
  return parts;
}
if (!perf.hrWrapped) {
  perf.hrWrapped = true;
  const finish = perf.finish;
  perf.finish = async function (parts, ctx) {
    const E = ctx?.engine;
    if (E?.hrPending) {
      E.hrPending = false;
      parts = await last(parts, ctx);
    }
    if (globalThis.fastBreathe) await globalThis.fastBreathe();
    return finish.call(this, parts, ctx);
  };
}
export const late = {
  async prepare(parts, ctx) {
    parts = await geo('late')(parts, ctx);
    if (ctx.engine) ctx.engine.hrPending = true;
    return parts;
  },
};
