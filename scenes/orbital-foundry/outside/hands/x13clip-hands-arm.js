import { add, mix, qinv, qmul, qrot, qslerp } from '../astro/math.js';
import { repose } from '../astro/holdlayer.js';
export function moveArm(ctx, glove, tab) {
  const body = ctx?.body;
  if (!tab || !body?.layer?.set) return;
  const base = body.layer.base,
    s = tab.s,
    N = s ? 'handR' : 'handL',
    n = tab.off.length;
  body.layer.set((t) => {
    const r = base(t),
      u = t * 30 - tab.f0;
    if (u <= 0 || u >= n - 1 || !r.P) return r;
    const i = Math.floor(u),
      w = u - i,
      d = mix(tab.off[i], tab.off[i + 1], w),
      q = qslerp(tab.rot[i], tab.rot[i + 1], w);
    const H = r.P.B[N],
      iq = qinv(r.T.q);
    return { ...r, P: repose(r.P, s, add(H.p, qrot(iq, d)), qmul(qmul(qmul(iq, q), r.T.q), H.q)) };
  });
  glove.flush?.();
}
