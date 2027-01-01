//
import { lod } from './core.js';
import PARTS from './parts.js';
import { STRENGTH, strengthen, release } from './strength.js';

const timed = (st, n, f) => {
  const t = performance.now();
  const done = (v) => {
    (st.load ||= {})[n] = Math.round(performance.now() - t);
    return strengthen(v, st.strength ?? STRENGTH);
  };
  try {
    return Promise.resolve(f()).then(done);
  } catch (e) {
    return Promise.reject(e);
  }
};
const load = async (n) => {
  try {
    return PARTS[n] ? await PARTS[n]() : null;
  } catch (e) {
    console.error('lod: ' + n + ' failed to load', e);
    return null;
  }
};
export const OUT = ['sun', 'tilt', 'form'];
const envOf = (ctx, sun) => ({
  ctx,
  device: ctx.device,
  sun,
  out: OUT,
  load: (n) => ctx.loadAsset(n, true),
  param: (k, d) => ctx.param(k, d),
});
const usable = (ctx) => !ctx.flintEnv && !ctx.baking && ctx.engine?.bgl && ctx.engine.drawables && lod(ctx).on;

//
export async function before(ctx, sets, world, sun) {
  if (!usable(ctx) || globalThis.flintRec) return sets;
  const st = lod(ctx),
    env = envOf(ctx, sun);
  env.sets = sets;
  ctx.__lodPre = { env, sources: [] };
  const pre = ctx.__lodPre;
  st.stage = 'rock and stone sources';
  st.strength = +ctx.param('lod.strength', STRENGTH);
  if (st.active('rock'))
    pre.rock = load('rock')
      .then((m) => (m?.relief ? m.relief(env) : null))
      .catch((e) => {
        console.error('lod: rock', e);
        return null;
      });
  //
  pre.more = Object.keys(PARTS)
    .filter((n) => n.startsWith('mass') && st.active(n))
    .map((n) =>
      load(n)
        .then((m) => (m?.relief ? timed(st, n, () => m.relief(env)) : null))
        .then((R) => R && { name: n, R })
        .catch((e) => {
          console.error('lod: ' + n, (e && e.stack) || e);
          return null;
        }),
    );
  if (st.active('stone'))
    try {
      const m = await load('stone');
      if (m?.stones) {
        const r = await m.stones(env, sets);
        if (r) {
          pre.stone = r;
          const S = await import('./stone.js');
          sets = await S.prepareSets(ctx, sets, r, pre);
        }
      }
    } catch (e) {
      console.error('lod: stone', (e && e.stack) || e);
    }
  return sets;
}

export function after(ctx, H) {
  const pre = ctx.__lodPre;
  if (!pre || !usable(ctx)) return;
  H.ready0 = H.ready;
  lod(ctx).host = H;
  const job = (async () => {
    const sources = [],
      st = lod(ctx);
    st.stage = 'gorge source';
    for (const m of await Promise.all(pre.more || [])) if (m) sources.push(m);
    const R = await pre.rock;
    if (R) sources.push({ name: 'rock', R });
    if (pre.stone?.relief) sources.push({ name: 'stone', R: pre.stone.relief });
    //
    const gm = lod(ctx).active('gorge') ? await load('gorge') : null;
    if (gm?.relief || sources.some((s) => s.R.gorge))
      try {
        const A = await import('./gorge.js'),
          t1 = performance.now(),
          g = await A.gorgeOf(ctx);
        if (g) {
          H.gorge = await A.gorgeBatches(ctx, g);
          (st.load ||= {}).gorgeMesh = Math.round(performance.now() - t1);
          if (gm?.relief) {
            const G = await timed(st, 'gorge', () =>
              gm.relief({ ...pre.env, gorge: g.G, pieces: H.gorge.map((b) => b.P), clear: A.keepClear(ctx) }),
            );
            if (G) sources.unshift({ name: 'gorge', R: Object.assign(G, { gorge: true }) });
          }
        }
      } catch (e) {
        console.error('lod: gorge', (e && e.stack) || e);
        H.gorge = null;
      }
    st.stage = 'rock meshes and pipelines';
    if (sources.length) {
      const { attach } = await import('./rock.js');
      const t2 = performance.now(),
        api = await attach(ctx, H, sources);
      if (api) {
        H.host.lod = api;
        await api.ready;
      }
      (st.load ||= {}).attach = Math.round(performance.now() - t2);
      if (api && !(+ctx.param('lod.keep', 0) > 0)) release(sources);
    }
    st.stage = 'stone levels';
    if (pre.stoneSets) {
      const S = await import('./stone.js');
      await S.attach(ctx, H, pre);
    }
    st.stage = 'running';
  })().catch((e) => console.error('lod: attach failed', (e && e.stack) || e));
  ctx.track?.(job);
  H.ready = Promise.all([H.ready0, job]);
}
