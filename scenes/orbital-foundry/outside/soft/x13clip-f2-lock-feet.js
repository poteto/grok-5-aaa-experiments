import { add, sub, mad, norm, reject, qaxis, qmul, qinv, qrot, qfromto } from '../astro/math.js';
import { DIM, ik2, boneQ } from '../astro/rig.js';
import * as LP from './lockplan.js';

const BACK = 0.02,
  IN = 0.005,
  TURN = 0.1,
  STANCE = 0.125;
const raw = () => !!globalThis.__x13clipRaw;
/*                                                                                                             */
function splitCache(body) {
  for (let i = 0; i < 3; i++) {
    const r = body.state(-2e6 - i);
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
function shift(P, s, at, turn) {
  const L = P.leg[s],
    N = s ? 'R' : 'L',
    fq = qmul(turn, L.fq);
  const m = ik2(L.hp, at, DIM.thigh, DIM.shin, reject(sub(L.kn, L.hp), norm(sub(L.an, L.hp))), 0.15);
  const e1 = norm(sub(m.mid, L.hp)),
    e2 = norm(sub(m.end, m.mid)),
    t1 = boneQ(e1, m.pole),
    t2 = boneQ(e2, qrot(qfromto(e1, e2), qrot(t1, [0, 0, 1])));
  P.B['thigh' + N] = { q: t1, p: L.hp };
  P.B['shin' + N] = { q: t2, p: m.mid };
  P.B['foot' + N] = { q: fq, p: m.end };
  P.leg[s] = { ...L, kn: m.mid, an: m.end, bend: m.bend, q1: t1, q2: t2, fq };
}
/*                               */
export function easeFeet(body, info, W, on) {
  const base = body?.layer?.base;
  if (
    !base ||
    on === false ||
    globalThis.__cfg?.feetEase === false ||
    !info ||
    info.energy < 0.99 ||
    Object.keys(info.o || {}).length
  )
    return false;
  const { normal, forward } = LP.footAxes(),
    W3 = (v) => [0, 1, 2].map((i) => W.x[i] * v[0] + W.y[i] * v[1] + W.z[i] * v[2]);
  const f = W3(forward),
    n = W3(normal),
    left = [n[1] * f[2] - n[2] * f[1], n[2] * f[0] - n[0] * f[2], n[0] * f[1] - n[1] * f[0]];
  const c = add(W.p, W3(LP.FOOT.center));
  const K = [1, -1].map((g) => {
    const o = mad(c, left, g * STANCE);
    return { o, to: mad(mad(o, f, -BACK), left, -g * IN), q: qaxis(n, -g * TURN) };
  });
  const eased = (t) => {
    const r = base(t);
    if (raw() || !r?.P?.leg) return r;
    const qi = qinv(r.T.q),
      P = { ...r.P, B: { ...r.P.B }, leg: r.P.leg.slice() };
    for (const s of [0, 1]) {
      const k = K[s],
        w = add(r.T.p, qrot(r.T.q, P.leg[s].an)),
        w1 = add(k.to, qrot(k.q, sub(w, k.o)));
      shift(P, s, qrot(qi, sub(w1, r.T.p)), qmul(qmul(qi, k.q), r.T.q));
    }
    return { ...r, P };
  };
  splitCache(body);
  body.layer.base = eased;
  body.layer.set(eased);
  return true;
}
