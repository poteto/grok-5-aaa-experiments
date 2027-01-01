import { TAP, watchStandIns, forget } from './tap.js';

export const DEFAULTS = {
  on: 1,
  tol: 0.015,
  debug: 0,
  res: 1.3,
  move: 90,
  mb: 32,
  err: 1,
  most: 5,
  least: 0.7,
  rate: 5,
  copies: 2,
  avg: 3,
  crisp: 0.38,
  serve: 0.4,
  grow: 1,
  gain: 0.2,
  peak: 1,
  post: 1,
  aim: 0.994,
  warm: 4,
  spend: 700,
  lod: 1,
};
let K = null,
  live = true,
  S = null,
  cfg = {};

function report() {
  const R = { state: 'idle', served: 0, total: 0, why: [], note: [], stretches: [], mb: 0 };
  Object.defineProperty(R, 'health', {
    configurable: true,
    value() {
      if (!K || R.off) return { state: 'off', served: R.served, total: R.total, why: [R.off || 'not loaded'] };
      if (!live || !(K.on > 0)) return { state: 'off', served: R.served, total: R.total, why: ['switched off'] };
      const why = R.why.slice();
      if (!R.stretches.length)
        return {
          state: 'off',
          served: R.served,
          total: R.total,
          why: why.length ? why : [R.state === 'idle' ? 'not built' : 'nothing worth keeping'],
        };
      if (R.total >= 30 && R.served < R.total * 0.8)
        why.push(`${R.total - R.served} of ${R.total} frames fell back (${R.miss || '?'})`);
      return { state: why.length ? 'partial' : 'on', served: R.served, total: R.total, why };
    },
  });
  return R;
}

export const ext = {
  name: 'spcrust',
  order: 3200,
  early(ctx, api) {
    const o = ctx.options?.spcrust;
    cfg = o && typeof o === 'object' ? { ...o } : {};
    K = Object.assign(api.params, DEFAULTS);
    for (const k in DEFAULTS) {
      const v = ctx.options?.tune?.['spcrust.' + k] ?? cfg[k];
      if (v !== undefined && Number.isFinite(+v)) K[k] = +v;
    }
    live = true;
    S = report();
    if (o === false || o === 0) {
      S.off = 'switched off at mount';
      forget();
      TAP.pipes.clear();
      return;
    }
    TAP.on = true;
    try {
      watchStandIns(ctx.renderer.device);
    } catch {}
  },
  async create(ctx, api) {
    S ||= report();
    ctx.world.spcrust = S;
    if (S.off) return null;
    const r = ctx.renderer,
      post = r.stages?.post,
      R = S;
    if (!TAP.raw || !post || !r.frameData) {
      R.off = !TAP.raw ? 'no device hooks' : 'no post stage';
      forget();
      return null;
    }
    const loading = import('./main.js');
    loading
      .then((M) => {
        if (r.device) M.compile(r.device);
      })
      .catch(() => {});
    import('./learned.js').then((M) => M.ahead(ctx.options)).catch(() => {});
    const prepare = post.prepare;
    post.prepare = async function (...a) {
      post.prepare = prepare;
      const v = prepare ? await prepare.apply(this, a) : undefined;
      const t0 = performance.now();
      try {
        const others = Object.keys(ctx.world)
          .filter((k) => /^sp/.test(k) && k !== 'spcrust' && ctx.world[k]?.done?.then)
          .map((k) => Promise.resolve(ctx.world[k].done).catch(() => {}));
        if (others.length) {
          let tm;
          await Promise.race([
            Promise.all(others),
            new Promise((ok) => {
              tm = setTimeout(ok, 8000);
            }),
          ]);
          clearTimeout(tm);
        }
        const M = await loading,
          t1 = performance.now();
        try {
          await M.build(ctx, K, cfg, R, () => live && K.on > 0);
        } finally {
          R.build = Math.round(performance.now() - t1);
        }
      } catch (e) {
        const m = String(e?.message || e).slice(0, 140);
        if (/^(no |terrain: |unknown terrain pipeline|lookup does not fit)/.test(m)) {
          R.off = 'terrain not supported: ' + m;
          console.log('[spcrust] aside:', m);
        } else {
          R.off = 'failed: ' + m;
          console.warn('[spcrust] off:', e?.stack || e);
        }
      }
      forget();
      R.ms = Math.round(performance.now() - t0);
      console.log('[spcrust]', JSON.stringify(R));
      return v;
    };
    return null;
  },
  off(v) {
    live = !!v;
  },
};
