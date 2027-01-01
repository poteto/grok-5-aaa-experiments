import { H, API, claimed, taken } from './hook.js';
import { FAMILIES } from './families.js';
import { optional } from './spkeep.js';

let F = null,
  live = true,
  cfg = null,
  rep = null,
  names = [];
const conf = (ctx) => {
  const O = ctx.options || {},
    o = O.spfold;
  if (o === false || o === 0) return null;
  const c = { defer: true, wait: true, ...(o && typeof o === 'object' ? o : {}) };
  const get = (k) => {
    const v = O.tune?.['spfold.' + k] ?? c[k];
    return v === undefined ? undefined : !!+v;
  };
  for (const k of ['defer', 'more', 'shots', 'lean']) {
    const v = get(k);
    if (v !== undefined) c[k] = v;
  }
  c.names = Object.keys(FAMILIES).filter((n) => get(n) ?? (c.all || !!FAMILIES[n].on));
  c.shut = {
    has: (n) => {
      const v = O.tune?.['spfold.' + n] ?? (o && typeof o === 'object' ? o[n] : undefined);
      return (
        (v === false || v === 0 || v === '0') &&
        !['defer', 'more', 'wait', 'free', 'merge', 'beside', 'all', 'keep', 'bank', 'share', 'shots', 'lean'].includes(
          n,
        )
      );
    },
  };
  return c;
};

export const ext = {
  name: 'spfold',
  order: 2900,
  async early(ctx, api) {
    F = null;
    live = true;
    cfg = conf(ctx);
    rep = {};
    H.late = H.lateWants = H.lateMod = null;
    H.defer = null;
    H.lazy.length = 0;
    H.pick = null;
    H.rec = null;
    H.live = false;
    names = cfg ? cfg.names : [];
    api.params.on = 1;
    for (const n of Object.keys(FAMILIES)) api.params[n] = names.includes(n) ? 1 : 0;
    api.params.defer = cfg?.defer ? 1 : 0;
    api.params.lean = cfg?.lean === false ? 0 : 1;
    if (!API.settle) API.reset();
    if (!cfg || !(names.length || API.users.length) || !H.raw) {
      rep.off = !cfg ? 'switched off at mount' : !H.raw ? 'no hooks' : 'every family switched off';
      cfg = null;
      H.on = false;
      H.mir.clear();
      H.pipes.clear();
      API.done(false);
      return;
    }
    H.on = true;
    H.adopt(false);
    const r = ctx.renderer,
      dev = r.device;
    if (r.frameBuf && !H.mir.has(r.frameBuf)) H.mirror(r.frameBuf);
    if (cfg.defer && cfg.wait) {
      const L = names.map((n) => ({ name: n, ...FAMILIES[n] })).filter((f) => f.defer);
      let exts = [];
      exts = (await optional('../core.js'))?.EXTS || [];
      if (!Array.isArray(exts)) exts = [];
      const peer = (f) => f.peer && ctx.options?.[f.peer] !== false && exts.some((e) => e?.name === f.peer);
      const R = L.map((f) => ({ f, host: !peer(f) }));
      H.defer = (k) => {
        if (k.dev !== dev) return false;
        const c = API.users.length ? claimed(k.label, k.d, k.M.code) : null;
        if (c) return !!c.family && !!c.defer && !taken(c.family) && !cfg.shut.has(c.family);
        return R.some(
          ({ f, host }) => !f.c === !k.c && ((host && f.re.test(k.label)) || f.alt?.test(k.label)) && !taken(f.name),
        );
      };
    }
  },
  async create(ctx, api) {
    const r = ctx.renderer,
      post = r.stages?.post;
    rep ||= {};
    ctx.world.spfold = rep;
    const R = rep;
    Object.defineProperty(rep, 'health', {
      value: () => (F?.health ? F.health() : { state: 'off', served: 0, total: 0, why: [R.off || 'not built'] }),
      configurable: true,
    });
    if (!cfg) return null;
    const hold = () => {
      H.defer = null;
      if (H.lazy.length) {
        H.live = true;
        rep.deferred = H.lazy.length;
      }
    };
    const release = (all) => Promise.all(H.lazy.filter((L) => all || !L.k.L || L.need).map((L) => L.start()));
    if (!post) rep.off = 'no post stage';
    else
      try {
        F = await (await import('./main.js')).setup(ctx, api.params, cfg, rep, names);
      } catch (e) {
        rep.off = 'failed: ' + String(e?.message || e).slice(0, 120);
        console.warn('[spfold] off:', e?.stack || e);
      }
    if (!F) {
      hold();
      API.done(false);
      await release(true);
      return null;
    }
    const me = F;
    me.on = live;
    Object.defineProperties(rep, {
      coverage: { value: me.coverage },
      stats: { value: me.stats },
      dev: { value: me.dev },
    });
    const go = () => {
      if (rep.done) return rep.done;
      const t = performance.now();
      hold();
      const job = (
        API.compiling
          ? Promise.resolve(API.compiling)
              .catch(() => {})
              .then(() => me.learn())
          : me.learn()
      ).then(async () => {
        await release(!cfg.defer);
        rep.ms = Math.round(performance.now() - t);
        console.log('[spfold]', JSON.stringify(rep));
      });
      Object.defineProperty(rep, 'done', { value: job, configurable: true });
      return job;
    };
    const K = globalThis.__spk,
      W = ctx.world;
    let leave = null;
    let passed = false;
    if (typeof K?.use === 'function' && cfg.wait && cfg.beside !== false && ctx.options?.spkernel?.wait !== false)
      try {
        leave = K.use({
          name: 'spfold',
          async build() {
            if (passed) return;
            if ('compiling' in K) {
              if (K.compiling) {
                await K.compiling;
                return;
              }
            } else if (W.spload?.overlap) return;
            if (passed || rep.done) return;
            rep.beside = 1;
            return go();
          },
        });
      } catch {
        leave = null;
      }
    const prepare = post.prepare;
    post.prepare = async function (...a) {
      post.prepare = prepare;
      passed = true;
      try {
        leave?.();
      } catch {}
      hold();
      const st = W.light?.state;
      if (rep.done) await rep.done;
      else if (H.lazy.length) {
        try {
          (await optional('../../world/camera_cover.js'))?.armCoverage?.();
        } catch {}
        try {
          st?.ready?.();
        } catch {}
        await go();
      } else {
        const v = prepare ? await prepare.apply(this, a) : undefined;
        const job = go();
        if (cfg.wait) await job;
        return v;
      }
      return prepare ? await prepare.apply(this, a) : undefined;
    };
    return null;
  },
  off(v) {
    live = !!v;
    if (F) F.on = live;
  },
};
