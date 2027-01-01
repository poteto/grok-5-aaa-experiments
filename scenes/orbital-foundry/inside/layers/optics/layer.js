import { install } from './post.js';
const seen = new Map();
function note(q) {
  const a = q.fxKit,
    b = q.whole?.fxKit;
  const kit = b === false || (a === false && b == null) ? false : { ...(a || {}), ...(b || {}) };
  const v = kit === false ? false : kit.optics;
  if (v !== undefined) seen.set(q.id, v);
  else seen.delete(q.id);
}

try {
  const D = (await import('../blocking/layer.js')).default;
  if (D && !D.__optics) {
    const inner = D.extend;
    Object.defineProperty(D, '__optics', { value: true });
    D.extend = async function (q, ctx) {
      const r = await inner?.call(this, q, ctx);
      note(r ? { ...q, ...r } : q);
      return r;
    };
  }
} catch {}
export default {
  async setup(ctx) {
    globalThis.__opticsPost = null;
    seen.clear();
    const v = ctx.config?.fx_optics;
    if (v === false || v === 0 || v === 'off' || typeof GPUDevice === 'undefined') return;
    await install(v, seen);
  },
  extend(q) {
    note(q);
  },
};
