import { add, sub, mad, norm, reject, qinv, qmul, qrot, qfromto } from '../math.js';
import { DIM, ik2, boneQ } from '../rig.js';
import { apply, weight } from './x13clip-out-body-arms.js';

const CURVES = {
  C: {
    arms: [
      {
        s: 0,
        sw: 12,
        off: [0.05, -0.01, 0.015],
        keep: 1,
        k: [
          [0, 0.6],
          [3.6, 0.6],
          [5, 0.75],
          [6, 0.95],
          [7, 1],
        ],
      },
    ],
    legs: [
      {
        s: 0,
        off: [-0.03, 0.09, -0.055],
        k: [
          [0, 0.9],
          [2, 1],
          [4.4, 1],
          [5.4, 0.5],
          [6.6, 0],
        ],
      },
      { s: 1, off: [0.005, 0.07, 0.005], t: [-1, -1, 2.8, 6] },
    ],
  },
  B: { arms: [{ s: 0, sw: 12, t: [-1, -1, 0.6, 2.2] }] },
};
/*                                                                                              */
export function releg(P, s, off) {
  const G = P.leg[s],
    N = s ? 'R' : 'L',
    an = add(G.an, off);
  const pole = reject(sub(G.kn, G.hp), norm(sub(G.an, G.hp)));
  const m = ik2(G.hp, an, DIM.thigh, DIM.shin, pole, 0.15),
    e1 = norm(sub(m.mid, G.hp)),
    e2 = norm(sub(m.end, m.mid));
  const t1 = boneQ(e1, m.pole),
    t2 = boneQ(e2, qrot(qfromto(e1, e2), qrot(t1, [0, 0, 1]))),
    fq = qmul(t2, qmul(qinv(G.q2), G.fq));
  const B = {
    ...P.B,
    ['thigh' + N]: { q: t1, p: G.hp },
    ['shin' + N]: { q: t2, p: m.mid },
    ['foot' + N]: { q: fq, p: m.end },
  };
  const leg = P.leg.slice();
  leg[s] = { ...G, kn: m.mid, an: m.end, bend: m.bend, q1: t1, q2: t2, fq };
  return { ...P, B, leg };
}
export function ease(P, C, t) {
  if (C.arms) P = apply(P, C.arms, t);
  for (let s = 0; s < 2 && C.legs; s++) {
    let off = null;
    for (const c of C.legs) {
      if (c.s !== s) continue;
      const e = weight(c, t);
      if (e > 1e-5) off = mad(off || [0, 0, 0], c.off, e);
    }
    if (off) P = releg(P, s, off);
  }
  return P;
}
const raw = () => !!globalThis.__x13clipRaw;
/*                                                                                                                     */
function splitCache(body) {
  if (typeof body?.state !== 'function') return;
  for (let i = 0; i < 3; i++) {
    const r = body.state(0.00213 + i);
    if (!r || !('t' in r) || !('s' in r) || Object.getOwnPropertyDescriptor(r, 't')?.get) continue;
    let t = r.t,
      mode = raw();
    Object.defineProperty(r, 't', {
      configurable: true,
      enumerable: true,
      get: () => (mode === raw() ? t : NaN),
      set: (v) => {
        t = v;
        mode = raw();
      },
    });
  }
}
/*                                                          */
export function easeLimbs(perf, shot, who, E = 1, on = true) {
  if (shot !== 'work-2' || !perf?.sample || !on || !(E >= 0.99) || globalThis.__cfg?.limbEase === false) return perf;
  const C = CURVES[who];
  if (!C) return perf;
  const base = perf.sample,
    cache = new Map();
  perf.sample = (t) => {
    const r = base(t);
    if (raw()) return r;
    const hit = cache.get(t);
    if (hit && hit.r === r) return hit.out;
    const P = ease(r.P, C, t),
      out = P === r.P ? r : { ...r, P };
    if (cache.size > 256) cache.clear();
    cache.set(t, { r, out });
    return out;
  };
  (perf.props ||= []).push((ctx, crew) => {
    splitCache(crew?.[who]);
    return null;
  });
  return perf;
}
