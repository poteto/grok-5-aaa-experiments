//
//
import { D2R, dot, mad, sub, mul, len, norm, clamp, perp, merge, camBasis } from '../util.js';

export const TERM = {
  az: 65, //
  lo: -0.01, //
  hi: 0.13, //
};

const ground = (x, y, R) => {
  const c = Math.hypot(x, y) || 1,
    a = c / R;
  return [(x / c) * Math.sin(a), Math.cos(a), (y / c) * Math.sin(a)];
};

function hidden(h, p, d) {
  if (!h?.o || !h.x) return false;
  const w = sub(p, h.o),
    b = dot(d, h.x),
    dd = dot(d, w),
    e = dot(h.x, w),
    den = 1 - b * b;
  let s = clamp(den > 1e-6 ? (e - b * dd) / den : e, h.x0, h.x1);
  const t = Math.max(0, s * b - dd);
  s = clamp(e + t * b, h.x0, h.x1);
  return t > 0 && len(mad(mad(w, d, t), h.x, -s)) < (h.at ? Math.max(h.at(s), 0.5) : h.r);
}

/*                                                                                                      */
export function earthLight(B, up, sun, az = TERM.az) {
  const u = norm(up),
    ahead = perp(B.f, u),
    side = perp(B.r, u),
    k = dot(sun, side) < 0 ? -1 : 1,
    a = az * D2R;
  return norm(mad(mul(ahead, Math.cos(a)), side, k * Math.sin(a)));
}

/*                                                                                                             */
export function fitTerm(rec, cam, K0, { place, virtual }, o = {}) {
  if (!place || !virtual || !cam) return null;
  const O = { ...TERM, ...o },
    dur = rec.ctx?.duration || 5;
  const cams = [0.5, 0.1, 0.9]
    .map((f) => cam(f * dur))
    .filter(Boolean)
    .map(camBasis);
  if (!cams.length) return null;
  const K = merge(K0, { sunEl: 3 }),
    ca = K.placedAt != null ? cam(clamp(K.placedAt) * dur) : null;
  const G = place(K, cams[0], norm(K.light || [0, 1, 0]), ca ? camBasis(ca) : cams[0]);
  const V = virtual(K, G),
    L = G.toE(G.L),
    g = [];
  //
  let cx = 0,
    cy = 0,
    W = 0;
  cams.forEach((B, ci) => {
    const w = ci ? 0.4 : 1;
    for (let j = 0; j < 18; j++)
      for (let i = 0; i < 32; i++) {
        const d = norm(
          mad(mad(B.f, B.r, ((((i + 0.5) / 32) * 2 - 1) * B.ty * 16) / 9), B.u, (((j + 0.5) / 18) * 2 - 1) * B.ty),
        );
        const q = V.hit(G.toE(d));
        if (!q || q.mv < 0.1 || hidden(rec.hull, B.p, d)) continue;
        cx += q.x * w;
        cy += q.y * w;
        W += w;
        if (!ci) g.push(dot(ground(q.x, q.y, V.R), L));
      }
  });
  if (g.length < 12) return null;
  const anchor = dot(ground(cx / W, cy / W, V.R), L);
  g.sort((a, b) => a - b);
  const a = g[Math.floor(g.length * 0.1)] - anchor,
    b = g[Math.floor(g.length * 0.9)] - anchor;
  const termSpan = clamp((O.hi - O.lo) / Math.max(b - a, 0.01), 0.4, 4);
  const mu = clamp(O.lo - a * termSpan, Math.sin(-4 * D2R), Math.sin(12 * D2R));
  return { sunEl: +(Math.asin(mu) / D2R).toFixed(2), termSpan: +termSpan.toFixed(3) };
}
