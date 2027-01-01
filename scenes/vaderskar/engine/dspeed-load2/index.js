import { CONFIG } from './config.js';
import { switches } from './switch.js';
import { MODULES } from './mods.js';

export function installLoad2(E) {
  const on = switches(E.host?.options || {});
  const state = {},
    hooks = {};
  const P = (E.lb2 = {
    version: CONFIG.version,
    on,
    state,
    cfg: CONFIG.changes,
    hooks,
    late: [],
    stats() {
      const o = { version: CONFIG.version, changes: {} };
      for (const k in state) {
        const s = state[k];
        o.changes[k] = { ...s, ...(s.live ? s.live() : {}) };
        delete o.changes[k].live;
      }
      return o;
    },
    wrapInit(p, fn) {
      const init = p.mod.init;
      p.mod = { ...p.mod, init: (ctx, ...a) => fn(ctx, (c = ctx) => init.call(p.mod, c, ...a)) };
    },
    part: (slot) => E.parts.find((p) => (p.slot === slot || p.name === slot) && !p.standin),
    rec: !!globalThis.__vkLoadRec,
  });
  globalThis.__vkL2 = hooks;
  for (const k in CONFIG.changes) {
    const c = CONFIG.changes[k],
      s = (state[k] = { on: false });
    if (c.skipped) {
      s.skipped = c.skipped;
      continue;
    }
    if (!on[k]) {
      s.off = true;
      continue;
    }
    const r = {
      name: k,
      cfg: c.cfg || {},
      E,
      P,
      ok(info) {
        s.on = true;
        delete s.skipped;
        if (info !== undefined) s.info = info;
      },
      skip(why) {
        s.on = false;
        s.skipped = String(why?.message || why).slice(0, 300);
        console.info(`[dspeed-load2] ${k} skipped: ${s.skipped}`);
      },
      live(f) {
        s.live = f;
      },
    };
    s.skipped = 'not reached';
    try {
      const m = MODULES[k];
      if (m) m(E, r);
      else r.ok('applied at install');
    } catch (e) {
      r.skip(e);
    }
  }
  const done = async () => {
    for (const f of P.late)
      try {
        await f();
      } catch (e) {
        console.warn('[dspeed-load2] ' + (e?.message || e));
      }
    const st = P.stats().changes;
    console.info(
      '[dspeed-load2] on: ' +
        (Object.keys(st)
          .filter((k) => st[k].on)
          .join(', ') || 'none') +
        Object.keys(st)
          .filter((k) => st[k].skipped && CONFIG.changes[k].on)
          .map((k) => `; ${k} skipped (${st[k].skipped})`)
          .join(''),
    );
  };
  done.label = 'lb2';
  (E.lateInit ||= []).push(done);
  return P;
}
