import { add, sub, mul, norm, clamp, reject, qaxis, qmul, qrot, qexp, qfromto, xf, xinv, xmul, D2R } from './math.js';
import { DIM, ik2, boneQ, wristAngles } from './rig.js';
/*
 */
export const EASE = {
  body: [0.05, 0.007, -0.017],
  turn: [-5, 12.8, -0.8],
  elbow: -26,
  tether: { anchor: [8.017437, 1.077181, 4.4721], side: 1, keep: true },
};
/*                                                                     */
function rearm(P, s, wrist, hq, swivel = 0) {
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
const about = (q, piv, off = [0, 0, 0]) => ({ q, p: add(sub(piv, qrot(q, piv)), off) });
const rad = (v) => mul(v, D2R);
/*                                                                                 */
export function easeB(r, E = EASE) {
  const turn = qexp(rad(E.turn)),
    off = E.body,
    sw = E.elbow * D2R;
  const L = about(turn, DIM.waist, off),
    I = xinv(L);
  let P = r.P;
  for (const s of [0, 1]) {
    const A = P.arm[s];
    P = rearm(P, s, xf(I, A.wr), qmul(I.q, A.hq), s ? sw : 0);
  }
  const pq = qmul(I.q, P.B.pelvis.q),
    pel = { q: pq, p: sub(DIM.waist, qrot(pq, DIM.waist)) };
  const B = { ...P.B, pelvis: pel },
    leg = P.leg.slice();
  for (const s of [0, 1]) {
    const G = P.leg[s],
      N = s ? 'R' : 'L',
      hp = xf(pel, [DIM.hip[0] * G.sg, DIM.hip[1], DIM.hip[2]]);
    const an = xf(I, G.an),
      pole = qrot(I.q, reject(sub(G.kn, G.hp), norm(sub(G.an, G.hp))));
    const m = ik2(hp, an, DIM.thigh, DIM.shin, pole, 0.15),
      e1 = norm(sub(m.mid, hp)),
      e2 = norm(sub(m.end, m.mid));
    const t1 = boneQ(e1, m.pole),
      t2 = boneQ(e2, qrot(qfromto(e1, e2), qrot(t1, [0, 0, 1]))),
      fq = qmul(I.q, G.fq);
    B['thigh' + N] = { q: t1, p: hp };
    B['shin' + N] = { q: t2, p: m.mid };
    B['foot' + N] = { q: fq, p: m.end };
    leg[s] = { ...G, hp, kn: m.mid, an: m.end, bend: m.bend, q1: t1, q2: t2, fq };
  }
  return { ...r, T: xmul(r.T, L), P: { ...P, B, leg } };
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
export function wideArmB(B, shot, cfg, ok = true) {
  if (
    shot !== 'wide' ||
    !ok ||
    globalThis.__cfg?.wideArmB === false ||
    cfg?.work ||
    cfg?.shift != null ||
    cfg?.ext != null
  )
    return B;
  if (!B.sample(0).P.arm[1].hold?.held) return B;
  const base = B.sample,
    c = new Map();
  B.sample = (t) => {
    const r = base(t);
    if (raw()) return r;
    const h = c.get(t);
    if (h && h.r === r) return h.o;
    const o = easeB(r);
    if (c.size > 1024) c.clear();
    c.set(t, { r, o });
    return o;
  };
  (B.props ||= []).push((ctx, crew) => {
    splitCache(crew?.B);
    return null;
  });
  B.softContacts = (B.softContacts || []).map((c) =>
    c.tether === 'B' && !c.from && !c.local && !c.anchor ? { ...c, ...EASE.tether } : c,
  );
  return B;
}
