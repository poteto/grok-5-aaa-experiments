import { TAP, watchStandIns } from './tap.js';

export const DEFAULTS = {
  on: 1,
  mb: 160,
  err: 1.5,
  res: 1,
  sharp: -1,
  move: 40,
  least: 24,
  most: 48,
  cost: 0.15,
  bits: 8,
  cal: 1,
  aim: 1,
  post: 1,
  reuse: 1,
  lod: 1,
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
    mb: 0,
    note: [],
    stretches: [],
    tried: [],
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
          why: why.length ? why : [R.state === 'idle' ? 'not built' : 'no distant cards worth keeping'],
        };
      if (R.total >= 30 && R.served < R.total * 0.8)
        why.push(`${R.total - R.served} of ${R.total} draws fell back (${R.miss || '?'})`);
      return { state: why.length ? 'partial' : 'on', served: R.served, total: R.total, why };
    },
  };
}

export const ext = {
  name: 'spcards',
  order: 3105,
  early(ctx, api) {
    const o = ctx.options?.spcards;
    cfg = o && typeof o === 'object' ? { ...o } : {};
    K = Object.assign(api.params, DEFAULTS);
    for (const k in DEFAULTS) {
      const v = ctx.options?.tune?.['spcards.' + k] ?? cfg[k];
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
    ctx.world.spcards = S;
    if (S.off) return null;
    const r = ctx.renderer,
      post = r.stages?.post,
      R = S;
    if (!TAP.raw || !post || !r.frameData) {
      R.off = !TAP.raw ? 'no device hooks' : 'no post stage';
      TAP.on = false;
      return null;
    }
    const prepare = post.prepare;
    post.prepare = async function (...a) {
      post.prepare = prepare;
      let v,
        ran = null;
      const inner = () =>
        (ran ||= (async () => {
          v = prepare ? await prepare.apply(this, a) : undefined;
        })());
      const settle = async () => {
        const others = Object.keys(ctx.world)
          .filter((k) => /^sp/.test(k) && k !== 'spcards' && ctx.world[k]?.done?.then)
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
      };
      const early = !!(prepare && ctx.world.spstill && !ctx.world.spstill.off && r.hdr && r.depth);
      if (!early) await inner();
      const t0 = performance.now();
      try {
        await settle();
        const M = await import('./main.js');
        await M.build(
          ctx,
          K,
          cfg,
          R,
          () => live && K.on > 0,
          early
            ? async () => {
                await inner();
                await settle();
              }
            : null,
        );
      } catch (e) {
        R.off = 'failed: ' + String(e?.message || e).slice(0, 140);
        console.warn('[spcards] off:', e?.stack || e);
      }
      await inner();
      TAP.on = false;
      R.ms = Math.round(performance.now() - t0 - (R.waited || 0));
      console.log('[spcards]', JSON.stringify(R));
      return v;
    };
    return null;
  },
  off(v) {
    live = !!v;
  },
};
