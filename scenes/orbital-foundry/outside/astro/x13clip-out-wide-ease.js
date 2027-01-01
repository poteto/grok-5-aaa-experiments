import {
  add,
  sub,
  mul,
  mad,
  dist,
  norm,
  cross,
  clamp,
  smoother,
  reject,
  qaxis,
  qmul,
  qinv,
  qrot,
  qfromto,
  xf,
  D2R,
} from './math.js';
import { DIM, GRIP, ik2, boneQ, wristAngles, handFrom } from './rig.js';
/*
 */
export const EASE = {
  hand: [
    [0.047, -0.007, 0.168],
    [0.047, -0.007, 0.168],
    [0.047, -0.006, 0.167],
    [0.046, -0.008, 0.162],
    [0.042, -0.014, 0.153],
    [0.037, -0.023, 0.145],
    [0.031, -0.029, 0.147],
    [0.022, -0.032, 0.155],
    [0.013, -0.035, 0.164],
    [0.007, -0.04, 0.171],
    [0.001, -0.044, 0.177],
  ],
  elbow: [-25.4, -25.4, -24.8, -22.1, -17.8, -14.9, -14.7, -15.7, -16.8, -17.9, -19],
  end: [0.001, -0.044, 0.177],
  join: [3, 4.5],
  body: 0.04,
  back: [2, 4.6],
  free: [0.03, 0, 0.011],
  freeElbow: 8,
  legL: [
    [-0.014, 0.049, 0.204],
    [-0.008, 0.049, 0.198],
    [0.003, 0.049, 0.187],
    [0.011, 0.048, 0.173],
    [0.01, 0.043, 0.162],
    [0.004, 0.035, 0.155],
    [0, 0.027, 0.148],
    [-0.001, 0.018, 0.142],
    [0, 0.012, 0.136],
    [0.001, 0.008, 0.131],
    [0.002, 0.005, 0.128],
  ],
  legR: [
    [-0.004, 0.133, -0.061],
    [-0.003, 0.129, -0.064],
    [0, 0.122, -0.078],
    [0.002, 0.117, -0.097],
    [0.002, 0.118, -0.108],
    [0.001, 0.123, -0.103],
    [0.002, 0.124, -0.082],
    [0.003, 0.121, -0.055],
    [0.003, 0.113, -0.042],
    [0.003, 0.102, -0.043],
    [0.003, 0.093, -0.048],
  ],
  knees: [0, 0],
  tether: { ring: [0.5, -0.5, -1], at: [-0.12, 0.27, 0.25], bow: [0, -1, 0] },
};
/*                                                         */
export function curve(K, t) {
  const n = K.length;
  if (n === 1) return K[0];
  const u = clamp(t * 2, 0, n - 1),
    i = Math.min(n - 2, Math.floor(u)),
    f = u - i;
  const g = (a, b, c, d) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  const A = K[Math.max(0, i - 1)],
    B = K[i],
    C = K[i + 1],
    D = K[Math.min(n - 1, i + 2)];
  return typeof B === 'number' ? g(A, B, C, D) : B.map((v, j) => g(A[j], v, C[j], D[j]));
}
/*                                                                                                              */
export function rearm(P, s, wrist, hq, swivel) {
  const A = P.arm[s],
    N = s ? 'R' : 'L',
    sg = s ? -1 : 1;
  const pole = qrot(qaxis(norm(sub(wrist, A.sh)), swivel), reject(sub(A.el, A.sh), norm(sub(A.wr, A.sh))));
  const k = ik2(A.sh, wrist, DIM.upper, DIM.fore, pole, 0.12);
  const d1 = norm(sub(k.mid, A.sh)),
    d2 = norm(sub(k.end, k.mid));
  const q1 = boneQ(d1, mul(k.pole, -1)),
    q2 = boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1])));
  hq ||= handFrom(q2, s, A.wrist.flex, A.wrist.dev, A.wrist.pron);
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
/*                                                                                   */
export function releg(P, s, ankle, swivel) {
  const G = P.leg[s],
    N = s ? 'R' : 'L';
  const pole = qrot(qaxis(norm(sub(ankle, G.hp)), swivel), reject(sub(G.kn, G.hp), norm(sub(G.an, G.hp))));
  const m = ik2(G.hp, ankle, DIM.thigh, DIM.shin, pole, 0.15),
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
/*                            */
export function at(t, E = EASE) {
  const u = smoother(1.2, 4.4, t),
    j = smoother(E.join[0], E.join[1], t),
    k = 1 - smoother(E.back[0], E.back[1], t);
  const h = curve(E.hand, t),
    e = curve(E.elbow, t);
  return {
    hand: mad(mul(h, 1 - j), E.end, j * u),
    elbow: e * (1 - j) - 19 * j * u,
    body: k * E.body,
    free: E.free,
    freeElbow: E.freeElbow,
    legs: [curve(E.legL, t), curve(E.legR, t)],
    knees: E.knees,
  };
}
/*                                                                      */
export function easeC(r, t, V = at(t)) {
  const A = r.P.arm[1],
    F = r.P.arm[0];
  let P = rearm(r.P, 1, add(A.wr, V.hand), A.hq, V.elbow * D2R);
  P = rearm(P, 0, add(F.wr, V.free), null, V.freeElbow * D2R);
  for (const s of [0, 1]) P = releg(P, s, add(P.leg[s].an, V.legs[s]), V.knees[s] * D2R);
  const across = cross([1, 0, 0], norm([0, r.T.p[1], r.T.p[2]])),
    b = mul(across, V.body);
  return { r: { ...r, T: { q: r.T.q, p: add(r.T.p, b) }, P }, off: add(b, qrot(r.T.q, sub(P.arm[1].wr, A.wr))) };
}
const raw = () => !!globalThis.__x13clipRaw;
/*                                                                                                                     */
function splitCache(body) {
  if (typeof body?.state !== 'function') return;
  for (let i = 0; i < 3; i++) {
    const r = body.state(-1e6 - i);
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
export function wideC(C, shot, cfg, { end = 5, ok = true } = {}) {
  if (
    shot !== 'wide' ||
    !ok ||
    cfg?.hatch ||
    globalThis.__cfg?.wideEase === false ||
    !C.bag ||
    !C.sample(0).P.arm[1].hold?.held
  )
    return C;
  const base = C.sample,
    bag0 = C.bag,
    cache = new Map();
  const both = (t) => {
    const r = base(t),
      h = cache.get(t);
    if (h && h.r === r) return h.o;
    const o = easeC(r, t);
    if (cache.size > 1024) cache.clear();
    cache.set(t, { r, o });
    return o;
  };
  const moved = (f, off) => ({ ...f, p: add(f.p, off) });
  C.sample = (t) => (raw() ? base(t) : both(t).r);
  C.bag = (t) => (raw() ? bag0(t) : moved(bag0(t), both(t).off));
  for (const c of C.contacts || [])
    if (c.hand === 1 && typeof c.p === 'function') {
      const p = c.p;
      c.p = (t) => add(p(t), both(t).off);
    }
  (C.props ||= []).push((ctx, crew) => {
    splitCache(crew?.C);
    return null;
  });
  const T = EASE.tether;
  for (const c of C.softContacts || []) {
    if (T && c.tether === 'C' && c.from === 'tool')
      Object.assign(c, { ring: T.ring, at: T.at, slack: 0, bow: norm(qrot(base(2.5).T.q, T.bow)) });
    if (c.bag !== 'tool' || !c.frame) continue;
    if (T) c.spec = { ...(c.spec || {}), ring: T.ring };
    const joint = (r) => xf(r.T, xf(r.P.B.handR, GRIP)),
      K = [];
    for (let i = -30; i <= (end + 1) * 60; i++) {
      const t = i / 60,
        e = both(t);
      K.push([joint(e.r), moved(c.frame({ handR: joint(base(t)) }), e.off)]);
    }
    c.frame = (J) => {
      let b = K[0],
        d = 1e9;
      for (const q of K) {
        const e = dist(q[0], J.handR);
        if (e < d) {
          d = e;
          b = q;
        }
      }
      return moved(b[1], sub(J.handR, b[0]));
    };
  }
  return C;
}
