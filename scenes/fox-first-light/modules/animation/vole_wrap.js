import { create as make } from './vole/index.js';
import { create as make2 } from './vole2/index.js';
import { spare } from '../../engine/compile.js';
const airParams = () => ({ vole: 1, voleGain: 1 });
export async function create(ctx) {
  const W = ctx.world,
    F = W.fox,
    M = W.motion,
    P = F?.prey || M?.prey;
  if (!P || !F) return null;
  if (W.body === 'custom')
    F.prey = {
      ...P,
      at: (t) => {
        const r = P.at(t);
        if (!r || !r.held) return r;
        const a = M.evaluate(t).mouth,
          b = (F.hero?.evaluate || F.evaluate)(t).mouth;
        return b && a ? { ...r, p: r.p.map((v, k) => v + b[k] - a[k]) } : r;
      },
    };
  const A = airParams(W, ctx.options);
  const m = await (A.vole > 0 ? spare(ctx.renderer.device, () => make(ctx)) : make(ctx));
  if (!m) return m;
  m.name = 'vole';
  m.hero = true;
  let n = null;
  try {
    n = await make2({ ...ctx, airRig: ctx.options?.airRig });
  } catch (e) {
    console.warn('[air] vole failed, keeping the inherited one', e?.stack || e);
  }
  if (!n) return m;
  const out = { ...m, name: 'vole', hero: true, stats: n.stats };
  (W.tunables ||= {}).vole2 = n.params;
  let cur = n;
  out.update = (f) => {
    cur = A.vole > 0 ? n : m;
    n.params.gain = A.voleGain;
    cur.update(f);
  };
  for (const h of ['drawShadow', 'drawOpaque', 'drawTransparent', 'drawTransparentDepth'])
    out[h] = (...a) => cur[h](...a);
  out.dispose = () => {
    m.dispose();
    n.dispose();
  };
  return out;
}
