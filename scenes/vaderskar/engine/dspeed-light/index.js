import { CONFIG } from './config.js';
import { switches } from './switch.js';
import * as lean from './lean.js';

const MODULES = { 'herb-shadows': lean, 'shrub-shadows': lean };

export function installDspeedLight(E) {
  const on = switches(E.host?.options || {});
  const state = {};
  const P = (E.dspeedLight = {
    version: CONFIG.version,
    on,
    state,
    cfg: CONFIG.changes,
    toggles: {},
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
    async toggle(k, v) {
      const f = P.toggles[k];
      if (!f) return false;
      await f(!!v);
      return true;
    },
    indoors: () => !!E.interior?.active,
  });
  globalThis.__vkDspeedLight = P;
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
        console.info(`[dspeed-light] ${k} skipped: ${s.skipped}`);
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
      late(f) {
        P.late.push(async () => {
          try {
            await f();
          } catch (e) {
            r.skip(e);
          }
        });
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
  const done = async () => {
    await Promise.all(P.late.map((f) => f()));
    const st = P.stats().changes;
    console.info(
      '[dspeed-light] on: ' +
        (Object.keys(st)
          .filter((k) => st[k].on)
          .join(', ') || 'none') +
        Object.keys(st)
          .filter((k) => st[k].skipped && CONFIG.changes[k].on)
          .map((k) => `; ${k} skipped (${st[k].skipped})`)
          .join(''),
    );
  };
  done.label = 'dspeed-light';
  (E.lateInit ||= []).push(done);
  return P;
}
