import { installSurf } from './surf.js';
import { buildShell, buildDetail } from './body.js';
import { buildEngines } from './engines.js';
import { SHARED_STEEL } from './kit.js';
const cache = {};
export const EVENTS = [];
const off = (v) =>
  v === false ||
  v === 0 ||
  v === 'off' ||
  (v && typeof v === 'object' && (v.strength === 0 || v.on === false || v.enabled === false));

const far = (c) => {
  const p = c?.position;
  return !!p && (Math.hypot(p[0], p[2]) > 9 || p[1] < -3 || p[1] > 12);
};
export async function build(ctx) {
  const outside = ctx.shot === 'wide' || !ctx.shot || far(ctx.cam) || (ctx.camKeys || []).some(far);
  installSurf(outside ? ctx.sun : null);
  cache.shell ||= buildShell();
  const models = { 'ss-shell': cache.shell };
  if (outside) {
    cache.detail ||= buildDetail();
    cache.engines ||= buildEngines(0);
    models['ss-detail'] = cache.detail;
    models['ss-engines'] = cache.engines;
  }
  return {
    models,
    instances: Object.keys(models).map((id) => ({ id, model: id, position: [0, 0, 0], quat: [0, 0, 0, 1] })),
    fx(q) {
      const kit = q.fxKit;
      installSurf(
        outside ? q.works?.sun || ctx.sun : null,
        SHARED_STEEL && !!globalThis.__star?.steel && kit !== false && !off(kit?.steel),
      );
      const r = kit && kit.reflect;
      if (r && !globalThis.__star?.steel)
        q.fxKit.reflect = {
          sky: 1.2,
          bands: 0.35,
          sharp: 0.5,
          tilt: 0.01,
          sweep: 0.02,
          streak: 0.25,
          glint: 0.3,
          hold: 0.6,
          ...(typeof r === 'object' ? r : typeof r === 'number' ? { strength: r } : {}),
        };
    },
  };
}
