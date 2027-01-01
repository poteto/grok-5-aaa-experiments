import { install } from './fx.js';
import { LAYERS } from '../index.js';
let per = {};
/*                                                                                 */
export function kitOf(q) {
  const a = q.fxKit,
    b = q.whole?.fxKit;
  if (b === false || (a === false && b?.shadow === undefined)) return false;
  return { ...(a || {}), ...(b || {}) }.shadow;
}
const note = (q) => {
  if (q && q.id != null) {
    const v = kitOf(q);
    if (v !== undefined) per[q.id] = v;
    else delete per[q.id];
  }
};

try {
  const names = Object.keys(LAYERS),
    later = names.slice(names.indexOf('shadow') + 1),
    via = later.includes('blocking') ? 'blocking' : later[later.length - 1];
  const L = via && (await LAYERS[via]()).default;
  if (L && !L.__shadowSeen && !Object.isFrozen(L)) {
    const ext = L.extend;
    L.__shadowSeen = true;
    L.extend = async function (q, ctx) {
      const r = ext ? await ext.call(this, q, ctx) : undefined;
      note(r ? { ...q, ...r } : q);
      return r;
    };
  }
} catch (e) {
  /*                       */
}
export default {
  async setup(ctx) {
    const v = ctx.config?.fx_shadow ?? globalThis.__cfg?.config?.fx_shadow ?? 1;
    per = {};
    globalThis.__shadowFx = v === false || v === 0 || v === 'off' ? null : install(v, per);
  },
  async extend(q) {
    note(q);
  },
};
