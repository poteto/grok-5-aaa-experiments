import { createHost } from './host.js';
import * as WS from '../../lib/whole.js';
const LOOK = ['size', 'wear', 'color', 'glaze', 'rough', 'vary', 'seat', 'gap', 'rotate'];
const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const norm = (v) =>
  v === undefined || v === null
    ? {}
    : v === false || v === 'off' || v === 'false'
      ? { strength: 0 }
      : v === true || v === 'on'
        ? { strength: 1 }
        : typeof v === 'number'
          ? { strength: v }
          : typeof v === 'string'
            ? Number.isFinite(+v)
              ? { strength: +v }
              : { quality: v }
            : obj(v)
              ? v
              : {};
function resolve(cfg, v, id) {
  let o = { ...cfg.o };
  if (id !== undefined && obj(cfg.o.shots) && cfg.o.shots[id] !== undefined) o = { ...o, ...norm(cfg.o.shots[id]) };
  o = { ...o, ...norm(v) };
  const k = o.on === false ? 0 : Math.max(0, Math.min(3, +(o.strength ?? 1) || 0));
  const look = {};
  for (const n of LOOK) if (o[n] !== undefined) look[n] = o[n];
  return { on: k > 0, k, low: o.quality === 'low' || o.quality === 'cheap' || o.low === true, auto: !!o.auto, look };
}
export default {
  async setup(ctx) {
    const v = ctx.config?.fx_tiles ?? globalThis.__cfg?.config?.fx_tiles;
    const o = norm(v),
      cfg = { o, tune: obj(o.tune) ? o.tune : {}, wholeOf: WS.wholeOf };
    const star = (globalThis.__star ??= {});
    const r = resolve(cfg);
    Object.assign(cfg, { look: r.look, auto: r.auto, low: r.low });
    star.tilesHost = r.on || obj(o.shots) ? createHost(cfg, resolve) : null;
  },
  extend(q) {
    globalThis.__star?.tilesHost?.shot(q);
  },
  createMovers(x) {
    globalThis.__star?.tilesHost?.film(x.film);
    return null;
  },
};
