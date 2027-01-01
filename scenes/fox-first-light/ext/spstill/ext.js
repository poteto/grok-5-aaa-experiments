import { TAP, watchStandIns } from './tap.js';

export const DEFAULTS = {
  on: 1,
  move: 24,
  res: 1,
  mb: 80,
  err: 1,
  views: 3,
  side: 0.7,
  layers: 1,
  fix: 1,
  sharp: -1,
  least: 0.8,
  most: 8,
  debug: 0,
  post: 1,
  cal: 2,
  aim: 1,
  warm: 6,
  wide: 1,
  lod: 1,
  lean: 1,
  heavy: 1,
  fine: 1,
};
let K = null,
  live = true,
  S = null,
  cfg = {};

function report() {
  return {
    state: 'idle',
    served: 0,
    total: 0,
    why: [],
    note: [],
    stretches: [],
    health() {
      const R = this;
      if (!K || R.off) return { state: 'off', served: R.served, total: R.total, why: [R.off || 'not loaded'] };
      if (!live || !(K.on > 0)) return { state: 'off', served: R.served, total: R.total, why: ['switched off'] };
      const why = R.why.slice();
      if (!R.stretches.length)
        return {
          state: 'off',
          served: R.served,
          total: R.total,
          why: why.length ? why : [R.state === 'idle' ? 'not built' : 'no stretch of the film holds still enough'],
        };
      if (R.total >= 30 && R.served < R.total * 0.8)
        why.push(`${R.total - R.served} of ${R.total} draws fell back (${R.miss || '?'})`);
      return { state: why.length ? 'partial' : 'on', served: R.served, total: R.total, why };
    },
  };
}

export const ext = {
  name: 'spstill',
  order: 3100,
  early(ctx, api) {
    const o = ctx.options?.spstill;
    cfg = o && typeof o === 'object' ? { ...o } : {};
    K = Object.assign(api.params, DEFAULTS);
    for (const k in DEFAULTS) {
      const v = ctx.options?.tune?.['spstill.' + k] ?? cfg[k];
      if (v !== undefined && Number.isFinite(+v)) K[k] = +v;
    }
    live = true;
    S = report();
    if (o === false || o === 0) {
      S.off = 'switched off at mount';
      TAP.on = false;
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
    ctx.world.spstill = S;
    if (S.off) return null;
    const r = ctx.renderer,
      post = r.stages?.post,
      R = S;
    if (!TAP.raw || !post || !r.frameData) {
      R.off = !TAP.raw ? 'no device hooks' : 'no post stage';
      TAP.on = false;
      return null;
    }
    import('./main.js')
      .then((M) => {
        M.compile?.(r.device);
        if (K.cal > 1 && K.post > 0) M.compileLay?.(r.device);
      })
      .catch(() => {});
    const prepare = post.prepare;
    post.prepare = async function (...a) {
      post.prepare = prepare;
      const v = prepare ? await prepare.apply(this, a) : undefined;
      const t0 = performance.now();
      try {
        const others = Object.keys(ctx.world)
          .filter((k) => /^sp/.test(k) && k !== 'spstill' && ctx.world[k]?.done?.then)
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
        const M = await import('./main.js');
        await M.build(ctx, K, cfg, R, () => live && K.on > 0);
      } catch (e) {
        R.off = 'failed: ' + String(e?.message || e).slice(0, 140);
        console.warn('[spstill] off:', e?.stack || e);
      }
      TAP.on = false;
      R.ms = Math.round(performance.now() - t0);
      console.log('[spstill]', JSON.stringify(R));
      return v;
    };
    return null;
  },
  off(v) {
    live = !!v;
  },
};
