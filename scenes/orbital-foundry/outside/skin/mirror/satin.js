//
//
//
import { dot, clamp, mix } from './util.js';
import { samples } from './fit.js';
import { satinRange } from './earth.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const quant = (v, p) => v[Math.min(v.length - 1, Math.floor(v.length * p))];

function one(h, B, hide, G, sg) {
  let s = samples(h, B, hide, 48, 27);
  if (s.length < 12) s = samples(h, B, [], 48, 27);
  if (s.length < 12) return null;
  const st = Math.max(1, Math.floor(s.length / 200)),
    v = [],
    rays = [];
  for (let k = 0; k < s.length; k += st) {
    v.push(Math.acos(clamp(-dot(s[k].R, G.up), -1, 1)) - G.radius);
    rays.push(s[k].R);
  }
  v.sort((a, b) => a - b);
  const o = { q: [0.1, 0.5, 0.9].map((p) => quant(v, p)), rays, v };
  const bar = s.filter((q) => q.p[0] < h.noseX),
    use = bar.length > 10 ? bar : s;
  let my = 0,
    mz = 0;
  for (const q of use) {
    my += q.R[1];
    mz += q.R[2];
  }
  const a0 = Math.atan2(mz, my);
  o.sg = sg || (wrap(Math.atan2(-G.up[2], -G.up[1]) - a0) < 0 ? -1 : 1);
  const an = use.map((q) => wrap(Math.atan2(q.R[2], q.R[1]) - a0) * o.sg).sort((a, b) => a - b);
  //
  o.at = a0 + o.sg * quant(an, 0.6);
  o.span = quant(an, 0.9) - quant(an, 0.1);
  //
  o.at2 = a0 + o.sg * quant(an, 0.2);
  return o;
}

/*                                                                                                             */
export function placeSatin(h, cams, hides, G, E) {
  let sg = 0;
  const L = cams.map((B, i) => {
    const o = one(h, B, hides[i] || [], G, sg);
    if (o) sg = o.sg;
    return o;
  });
  const ok = L.filter(Boolean);
  if (!ok.length) return {};
  const v = ok.flatMap((o) => o.v).sort((a, b) => a - b);
  const all = {
    q: [0.1, 0.5, 0.9].map((p) => quant(v, p)),
    at: ok[0].at,
    at2: ok[0].at + wrap(ok[0].at2 - ok[0].at),
    span: ok[0].span,
  };
  //
  let prev = ok[0];
  const T = L.map((o) => {
    const c = { q: (o || prev).q.slice(), at: (o || prev).at, at2: (o || prev).at2, span: (o || prev).span };
    c.at = prev.at + wrap(c.at - prev.at);
    c.at2 = c.at + wrap(c.at2 - c.at);
    prev = c;
    return c;
  });
  //
  const sm = T.map((_, i) => {
    const acc = { q: [0, 0, 0], at: 0, at2: 0, span: 0 };
    let w = 0;
    for (let j = -2; j <= 2; j++) {
      const c = T[clamp(i + j, 0, T.length - 1)],
        k = 3 - Math.abs(j);
      w += k;
      for (let n = 0; n < 3; n++) acc.q[n] += c.q[n] * k;
      acc.at += c.at * k;
      acc.at2 += c.at2 * k;
      acc.span += c.span * k;
    }
    return { q: acc.q.map((x) => x / w), at: acc.at / w, at2: acc.at2 / w, span: acc.span / w };
  });
  return {
    ...all,
    track: sm,
    r: satinRange(
      E,
      ok.flatMap((o) => o.rays),
    ),
  };
}

/*                                                                                       */
export function satinAt(O, f, follow) {
  if (!O?.q) return null;
  const T = O.track,
    x = clamp(f) * (T.length - 1),
    i = Math.min(Math.floor(x), Math.max(T.length - 2, 0)),
    j = Math.min(i + 1, T.length - 1),
    t = x - i;
  const m = (a, b, c) => mix(a, mix(b, c, t), follow);
  return {
    q: O.q.map((a, n) => m(a, T[i].q[n], T[j].q[n])),
    at: m(O.at, T[i].at, T[j].at),
    at2: m(O.at2, T[i].at2, T[j].at2),
    span: m(O.span, T[i].span, T[j].span),
  };
}
