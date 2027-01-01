import { create as createOwn } from './index.js';
import { attachFxSnow } from './fxsnow.js';
export const ISOLATE = true;

export async function create(ctx) {
  const W = ctx.world,
    O = ctx.options || {};
  let legacy = null,
    host = null;
  const t0 = performance.now();
  if ((O.isolate ?? ISOLATE) && !O.hero?.ownHost) {
    try {
      legacy = O.perfLoad
        ? await (await import('../../ext/perf/standin.js')).createStandIn(ctx)
        : await (await import('../fox/index.js')).create(ctx);
      host = W.fox;
    } catch (e) {
      console.warn('[hero] inherited fox unavailable; the scene reads our own body', e);
      legacy = host = null;
    }
  }
  const ms = performance.now() - t0;
  const snow = attachFxSnow(ctx, !!host);
  let own;
  try {
    own = await createOwn(ctx);
  } finally {
    snow.detach();
  }
  const mine = W.fox,
    H = mine.hero;
  snow.arm(own, H);
  if (host) {
    host.hero = H;
    H.body = mine;
    H.shared = true;
    W.fox = host;
    if (H.stats?.loadMs) H.stats.loadMs.inherited = ms;
  }
  H.evaluate ||= (t) => mine.evaluate(t);
  H.rest ||= mine.rest;
  const up = own.update,
    pre = own.encodePre;
  own.update = (f) => {
    legacy?.update?.(f);
    snow.fill(f.time, H);
    up?.(f);
  };
  own.encodePre = (enc, ...a) => {
    legacy?.encodePre?.(enc, ...a);
    pre?.(enc, ...a);
  };
  if (O.perfLoad && host) {
    const { lazySkin } = await import('../../ext/perf/standin.js');
    H.ownIdle = lazySkin(mine.skin);
  }
  return own;
}
