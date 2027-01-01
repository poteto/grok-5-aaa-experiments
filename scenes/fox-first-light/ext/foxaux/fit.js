import { ZONE } from './furlib.js';
import { ss, cl } from './v3.js';

export function settle(ctx) {
  const G = ctx.P.fit,
    F = ctx.fur;
  if (!G || !F || ctx.K !== 5) return;
  const C = ctx.C,
    Q = C.pos,
    CC = C.color,
    R = F.rec,
    I = ctx.m.index,
    V = F.v,
    K = 5;
  const get = (k) => {
    const g = G[k] || [];
    return [g[0] || 0, g[1] ?? 1, g[2] || 0];
  };
  const T = {};
  for (const k of ['neck', 'shoulder', 'flank', 'back', 'haunch', 'tail', 'leg', 'chest', 'tip', 'head']) T[k] = get(k);
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const acc = [0, 0, 0];
  const put = (g, w) => {
    acc[0] += (g[0] - acc[0]) * w;
    acc[1] += (g[1] - acc[1]) * w;
    acc[2] += (g[2] - acc[2]) * w;
  };
  let n = 0;
  for (let s = 0; s < C.count; s++) {
    const z = R.zone[s];
    if (!R.on[s] || !z || !(C.width[s] > 0)) continue;
    const o = 15 * s,
      x = Q[o + 6],
      y = Q[o + 7],
      v = I[3 * C.tri[s]],
      wh = cl(R.white[s]),
      dk = cl(R.dark[s]);
    if (z === ZONE.tail) {
      acc[0] = T.tail[0];
      acc[1] = T.tail[1];
      acc[2] = T.tail[2];
      put(T.tip, cl(wh * 2));
    } else {
      acc[0] = T.flank[0];
      acc[1] = T.flank[1];
      acc[2] = T.flank[2];
      const back = ss(0.55, 0.9, V.h[v] ?? 0) * ss(-0.1, 0.6, C.nrm[3 * s + 1]);
      put(T.shoulder, ss(0.0, 0.07, x));
      put(T.haunch, ss(-0.05, -0.11, x) * ss(0.14, 0.2, y));
      put(T.back, back * ss(0.2, 0.12, x));
      put(T.neck, ss(0.13, 0.2, x) * ss(0.26, 0.32, y));
      if (z === ZONE.head) put(T.head, ss(0.27, 0.33, x));
      if (z !== ZONE.head) {
        put(T.leg, dk);
        put(T.chest, wh);
      } else {
        acc[0] *= 1 - Math.max(wh, dk);
        acc[1] = 1 + (acc[1] - 1) * (1 - Math.max(wh, dk));
        acc[2] *= 1 - Math.max(wh, dk);
      }
    }
    const [ev, sat, hu] = acc;
    if (ev === 0 && sat === 1 && hu === 0) continue;
    const g = 2 ** ev,
      hg = 1 + hu,
      hb = 1 - 0.5 * hu,
      hn = 1 / lum(1, hg, hb);
    n++;
    for (let i = 0; i < K; i++) {
      const q = o + 3 * i,
        l = lum(CC[q], CC[q + 1], CC[q + 2]);
      let r = Math.max(0, l + (CC[q] - l) * sat) * hn * g,
        gg = Math.max(0, l + (CC[q + 1] - l) * sat) * hg * hn * g,
        b = Math.max(0, l + (CC[q + 2] - l) * sat) * hb * hn * g;
      const m = Math.max(r, gg, b);
      if (m > 0.98) {
        r *= 0.98 / m;
        gg *= 0.98 / m;
        b *= 0.98 / m;
      }
      CC[q] = r;
      CC[q + 1] = gg;
      CC[q + 2] = b;
    }
  }
  ctx.fx.info.fit = n;
}
