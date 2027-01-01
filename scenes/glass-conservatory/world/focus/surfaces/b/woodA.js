import paint from './woodA-paint.js';
import timber from './woodA-timber.js';
const PARTS = { paint, timber };
const on = (ctx, k) => +(ctx.tune?.['woodA_' + k] ?? 1) !== 0;
export default {
  textures: Object.values(PARTS).flatMap((p) => p.textures || []),
  materials(M, ctx) {
    const st = (ctx.engine.woodA = {});
    for (const k in PARTS) if (on(ctx, k)) st[k] = PARTS[k].materials(M, ctx);
  },
  prepare(parts, ctx) {
    for (const k in PARTS) if (ctx.engine.woodA?.[k]) PARTS[k].prepare?.(parts, ctx);
    return parts;
  },
  late(parts, ctx) {
    for (const k in PARTS) if (ctx.engine.woodA?.[k]) PARTS[k].late?.(parts, ctx);
    return parts;
  },
};
