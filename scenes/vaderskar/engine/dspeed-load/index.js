import { CONFIG } from './config.js';
import * as fuse from './fuse-hook.js';
import { switches } from './switch.js';
import * as defer from './defer.js';
import * as trees from './trees.js';
import * as late from './late.js';
import { early } from './boot.js';

const bake = {
  install(E, r) {
    const L = globalThis.__vkLoad;
    if (!L) return r.skip('load accelerators not installed');
    if (!L.active) return r.skip(L.stats?.off || 'off');
    r.ok();
    r.live(() => {
      const s = L.stats.steps || {};
      return {
        info: {
          steps: Object.keys(s).join(','),
          pipes: s.pipes && `${s.pipes.hits}/${s.pipes.total} miss ${s.pipes.misses}`,
          jobs: s.jobs && `${s.jobs.hits}/${s.jobs.total}`,
        },
      };
    });
  },
};
const MODULES = { 'fuse-kernels': fuse, 'defer-setup': defer, 'trees-load': trees, 'late-draws': late, bake };

export function installPerf(E) {
  const on = switches(E.host?.options || {});
  const state = {};
  const P = (E.lb = {
    version: CONFIG.version,
    on,
    state,
    early,
    cfg: CONFIG.changes,
    toggles: {},
    stats() {
      const o = { version: CONFIG.version, changes: {} };
      for (const k in state) {
        const s = state[k];
        o.changes[k] = { ...s, ...(s.live ? s.live() : {}) };
        delete o.changes[k].live;
      }
      return o;
    },
    async toggle(k, v) {
      const f = P.toggles[k];
      if (!f) return false;
      await f(!!v);
      return true;
    },
    wrapInit(p, fn) {
      const init = p.mod.init;
      p.mod = { ...p.mod, init: (ctx, ...a) => fn(ctx, (c = ctx) => init.call(p.mod, c, ...a)) };
    },
    part: (slot) => E.parts.find((p) => p.slot === slot && !p.standin),
  });
  globalThis.__vkLB = P;
  for (const k in CONFIG.changes) {
    const c = CONFIG.changes[k];
    const s = (state[k] = { on: false });
    if (c.skipped) {
      s.skipped = c.skipped;
      continue;
    }
    if (!on[k] && !(c.live && on.__live)) {
      s.off = true;
      continue;
    }
    if (!on[k]) s.off = true;
    const r = {
      name: k,
      cfg: c.cfg || {},
      E,
      P,
      on: !!on[k],
      idle(info) {
        delete s.skipped;
        s.off = true;
        if (info !== undefined) s.info = info;
      },
      ok(info) {
        s.on = true;
        delete s.skipped;
        if (info !== undefined) s.info = info;
      },
      skip(why) {
        s.on = false;
        s.skipped = String(why?.message || why).slice(0, 300);
        console.info(`[dspeed-load] ${k} skipped: ${s.skipped}`);
      },
      live(f) {
        s.live = f;
      },
      toggle(f) {
        P.toggles[k] = async (v) => {
          await f(v);
          s.on = v;
          if (v) delete s.off;
          else s.off = true;
        };
      },
    };
    if (on[k]) s.skipped = 'not reached';
    try {
      const m = MODULES[k];
      if (m) m.install(E, r);
      else r.ok('applied at install');
    } catch (e) {
      r.skip(e);
    }
  }
  if (!state['trees-load']?.on) globalThis.__vkLoad?.pipes?.need?.(/^trees\/hero-/);
  const done = async () => {
    for (const f of P.late || [])
      try {
        await f();
      } catch (e) {
        console.warn('[dspeed-load] ' + (e?.message || e));
      }
    const st = P.stats().changes;
    console.info(
      '[dspeed-load] on: ' +
        (Object.keys(st)
          .filter((k) => st[k].on)
          .join(', ') || 'none') +
        Object.keys(st)
          .filter((k) => st[k].skipped && CONFIG.changes[k].on)
          .map((k) => `; ${k} skipped (${st[k].skipped})`)
          .join(''),
    );
  };
  done.label = 'lb';
  (E.lateInit ||= []).push(done);
  return P;
}
