import {
  sub,
  mul,
  norm,
  clamp,
  smoother,
  reject,
  qaxis,
  qmul,
  qrot,
  qexp,
  qfromto,
  qbasis,
  xf,
  xinv,
  xmul,
  D2R,
} from './math.js';
import { DIM, ik2, boneQ, wristAngles } from './rig.js';
/*                                                                                               */
const ramp = (t, from, ease, rate) => {
  const u = t - from;
  if (u <= 0) return 0;
  if (u >= ease) return rate * (u - ease / 2);
  const x = u / ease;
  return rate * ease * (x * x * x - (x * x * x * x) / 2);
};
/*
 */
export const SWING = {
  work: { turn: [0, -1, -0.7], elbow: -0.3, at: (t) => ramp(Math.min(t, 7.5), 1.95, 1.9, 3.9) },
  close: { turn: [0, -1, 0], elbow: 0, at: (t) => 4.1 * smoother(0.0, 1.55, t) * (1 - smoother(1.8, 3.0, t)) },
};
const fromMat = (m) => ({
  q: qbasis(norm([m[0], m[1], m[2]]), norm([m[4], m[5], m[6]]), norm([m[8], m[9], m[10]])),
  p: [m[12], m[13], m[14]],
});
/*                                                                                                     */
function rearm(P, s, wrist, hq, swivel) {
  const A = P.arm[s],
    N = s ? 'R' : 'L',
    sg = s ? -1 : 1;
  let pole = reject(sub(A.el, A.sh), norm(sub(A.wr, A.sh)));
  if (swivel) pole = qrot(qaxis(norm(sub(wrist, A.sh)), swivel), pole);
  const k = ik2(A.sh, wrist, DIM.upper, DIM.fore, pole, 0.12);
  const d1 = norm(sub(k.mid, A.sh)),
    d2 = norm(sub(k.end, k.mid));
  const q1 = boneQ(d1, mul(k.pole, -1)),
    q2 = boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1])));
  const wa = wristAngles(q2, hq, s),
    tw = clamp(-sg * (wa.pron - 60) * D2R, -2.2, 2.2),
    qf = qmul(q2, qaxis([0, 1, 0], tw * 0.7));
  const B = {
    ...P.B,
    ['scye' + N]: { q: qaxis(norm([sg, -0.25, 0.1]), -sg * Math.atan2(d1[2], -d1[1]) * 0.8), p: A.sh },
    ['uarm' + N]: { q: q1, p: A.sh },
    ['farm' + N]: { q: q2, p: k.mid },
    ['cuff' + N]: { q: qf, p: k.mid },
    ['hand' + N]: { q: hq, p: k.end },
  };
  const arm = P.arm.slice();
  arm[s] = { ...A, el: k.mid, wr: k.end, bend: k.bend, twist: tw, q1, q2, qf, hq, over: k.over, wrist: wa };
  return { ...P, B, arm };
}
/* 
                                                                                        
                                                                                                
 */
export function swingTool({ shot, sample: base, side: s, tool, ext, contact, on = true }) {
  const C = SWING[shot],
    G = globalThis.__cfg || {};
  if (!C || !on || s !== 0 || G.toolSwing === false) return null;
  const tip = [0, 0.125, 0.24 + ext];
  const frame = (t) => {
    const W = tool(t);
    return W.q ? W : fromMat(W);
  };
  /*                                                    */
  const delta = (t) => {
    const a = C.at(t);
    if (!(a > 1e-6)) return null;
    const W = frame(t),
      q = qexp(qrot(W.q, mul(C.turn, a * D2R))),
      piv = xf(W, tip);
    return { q, p: sub(piv, qrot(q, piv)) };
  };
  const cache = new Map();
  const sample = (t) => {
    const r = base(t),
      hit = cache.get(t);
    if (hit && hit.r === r) return hit.out;
    const D = delta(t);
    if (!D) return r;
    const A = r.P.arm[s],
      L = xmul(xinv(r.T), xmul(D, r.T));
    const out = { ...r, P: rearm(r.P, s, xf(L, A.wr), qmul(L.q, A.hq), C.elbow * C.at(t) * D2R) };
    if (cache.size > 512) cache.clear();
    cache.set(t, { r, out });
    return out;
  };
  if (contact) {
    const val = (v, t) => (typeof v === 'function' ? v(t) : v);
    const follow = (k, f) => {
      const v = contact[k];
      if (v)
        contact[k] = (t) => {
          const x = val(v, t),
            D = delta(t);
          return D ? f(D, x) : x;
        };
    };
    follow('p', xf);
    follow('axis', (D, x) => qrot(D.q, x));
    follow('up', (D, x) => qrot(D.q, x));
  }
  return {
    sample,
    tool: (t) => {
      const W = frame(t),
        D = delta(t);
      return D ? xmul(D, W) : W;
    },
    angle: C.at,
  };
}
