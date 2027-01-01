import { refitHands as refit, LAYERS } from './refit.js';
import { FITS } from './baked.js';
import { moveArm } from './x13clip-hands-arm.js';
import { f2wideC } from '../astro/x13clip-f2-wide-c-pose.js';
export function refitHands(C, opts = {}) {
  const shot = C.shot || C.id;
  if (!LAYERS[shot] || opts.bake) return refit(C, opts);
  const undo = [];
  for (const it of C.items || []) {
    const glove = it.o?.deform?.glove,
      X = glove?.inner,
      ctx = glove?.bound?.ctx;
    if (!X || !ctx) continue;
    const fits = [].concat(FITS[shot]?.[`${ctx.who}.${glove.side}`] || []).filter((q) => q.arm);
    if (!fits.length) continue;
    const flush = X.flush;
    undo.push(() => {
      X.flush = flush;
    });
    X.flush = () => {
      flush();
      const L = glove.refit,
        K = L?.stored && fits.find((q) => q.touches === L.touches);
      if (K) moveArm(ctx, glove, K.arm);
    };
  }
  let out;
  try {
    out = refit(C, opts);
  } finally {
    for (const f of undo) f();
  }
  f2wideC(C);
  return out;
}
