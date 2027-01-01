import { W } from './hook.js';
import { listen } from './groom.js';

let st = null,
  live = true,
  early = false,
  core0 = null;

try {
  if (!globalThis.__foxInst?.instances) {
    listen();
    early = true;
  }
} catch {}

function asked(ctx, core) {
  const say = (who, v) => who + (typeof v === 'string' && v ? ' (' + v.slice(0, 30) + ')' : '');
  const no = (v) => v === false || v === 0 || (typeof v === 'string' && v !== '');
  const g = globalThis.__spshareAside;
  if (g) return say('the fur', g);
  const o = ctx.options.spshare;
  if (o && typeof o === 'object' && o.aside) return say('the fur', o.aside);
  if (ctx.options.tune?.['spshare.aside'] > 0) return 'the fur';
  for (const e of Array.isArray(core?.EXTS) ? core.EXTS : []) {
    if (!e || e === ext || /^sp[a-z0-9]+$/.test(e.name || '')) continue;
    if (no(e.spshare)) return say(e.name, e.spshare);
    const q = e.options?.spshare;
    if (q === false || q === 0) return say(e.name);
    if (q?.aside) return say(e.name, q.aside);
    if (e.tune?.['spshare.aside'] > 0) return say(e.name);
    if (
      (o === false || o === 0) &&
      typeof e.early === 'function' &&
      /options\.spshare\s*=\s*(false|0)\b/.test(String(e.early))
    )
      return say(e.name);
  }
  for (const h of Array.isArray(globalThis.__foxHooks) ? globalThis.__foxHooks : [])
    if (h && no(h.spshare)) return say(h.name || 'a fox hook', h.spshare);
  return '';
}

const asideWhy = (who) => 'check: ' + String(who).slice(0, 60) + ' wants no shared light between learned moments';

export const ext = {
  name: 'spshare',
  order: 2950,
  async early(ctx, api) {
    st?.leave();
    st = null;
    live = true;
    globalThis.__spshare = null;
    const o = ctx.options.spshare,
      k = ctx.options.spkernel;
    W.on = o !== false && o !== 0;
    const rep = (ctx.world.spshare = {});
    let mine = null;
    let core = null,
      who = '';
    try {
      core = await import('../core.js');
    } catch {}
    try {
      who = asked(ctx, core);
    } catch {}
    core0 = core;
    Object.defineProperty(rep, 'health', {
      enumerable: true,
      value: () => {
        try {
          if (mine && !rep.off) return mine.health();
          if (mine) return { ...mine.health(), state: 'off' };
        } catch {}
        return {
          state: 'off',
          served: 0,
          total: 0,
          why: [String(rep.off || (W.on ? 'not loaded' : 'left out at load')).slice(0, 120)],
        };
      },
    });
    if (who) {
      W.on = false;
      rep.off = asideWhy(who);
      rep.aside = who;
    }
    if (!W.on) {
      W.groom?.stop?.();
      early = false;
      return;
    }
    const off = (why) => {
      W.on = false;
      st = null;
      rep.off = String(why);
      console.warn('[spshare] off:', rep.off);
    };
    const K0 = globalThis.__spk;
    if (!K0?.use || !K0.fold || k === false || k === 0) return off('no spkernel');
    try {
      listen(!early);
      early = false;
      const R = await import('./run.js');
      const cfg = globalThis.__spcfg?.spshare;
      Object.assign(
        api.params,
        R.DEFAULTS,
        cfg && typeof cfg === 'object' ? cfg : {},
        o && typeof o === 'object' ? o : {},
      );
      let set = {};
      try {
        set = core?.exTune?.() || {};
      } catch {}
      for (const [n, v] of Object.entries({ ...set, ...ctx.options.tune }))
        if (n.startsWith('spshare.')) api.params[n.slice(8)] = v;
      st = mine = R.start(ctx, api.params, rep, K0);
      globalThis.__spshare = st;
    } catch (e) {
      off(e?.message || e);
    }
  },
  async create(ctx, api) {
    if (!st) return null;
    let who = '';
    try {
      who = asked(ctx, core0);
    } catch {}
    if (who) {
      st.stop(asideWhy(who), true);
      ctx.world.spshare.aside = who;
      st = null;
      globalThis.__spshare = null;
      return null;
    }
    const post = ctx.renderer?.stages?.post,
      me = st,
      K0 = globalThis.__spk;
    if (typeof post?.prepare !== 'function') {
      me.stop('no load hook');
      return null;
    }
    try {
      me.ahead();
    } catch (e) {
      console.warn('[spshare]', e?.message || e);
    }
    K0.ready?.then?.((ok) => {
      if (!ok && !me.ready) me.stop('spkernel not ready');
    });
    const prepare = post.prepare;
    const w = async function (...a) {
      if (post.prepare === w) post.prepare = prepare;
      const v = await prepare.apply(this, a);
      if (me.dead) return v;
      if (!K0.isReady && ctx.world.spkernel?.done) await Promise.resolve(ctx.world.spkernel.done).catch(() => {});
      if (K0.isReady) {
        await me.load();
        me.on = live;
      } else me.stop('spkernel builds after preparation');
      return v;
    };
    post.prepare = w;
    return null;
  },
  off(v) {
    live = !!v;
    if (st) st.on = live;
  },
};
