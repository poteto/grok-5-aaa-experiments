import { solve, PARENT } from '../skel.js';
import { L as LAYOUT } from '../layout.js';
import { add, sub, mul, madd, len, dist, norm, perp, smoother, qmul, qinv, qrot, qfrom, qslerp } from './math.js';
/*                                                    */
const win = (t, a, b, c, d) => (t <= a || t >= d ? 0 : smoother(a, b, t) * (1 - smoother(c, d, t)));
const ARM = (s) => ['arm' + s, 'fore' + s, 'hand' + s],
  LEG = (s) => ['thigh' + s, 'shin' + s, 'foot' + s];
/*                                                                                                                     */
function nudge(p, [j0, j1, j2], off, keep = 0) {
  const S = solve(p),
    A = S.joint[j0],
    B = S.joint[j1],
    C = S.joint[j2];
  const a = dist(A.pos, B.pos),
    b = dist(B.pos, C.pos);
  const d = sub(add(C.pos, off), A.pos),
    dir = norm(d);
  const L = Math.min((a + b) * 0.9995, Math.max(Math.abs(a - b) + 0.05, len(d)));
  let pole = perp(sub(B.pos, A.pos), dir);
  if (len(pole) < 1e-4) pole = perp(qrot(A.quat, [0, 0, 1]), dir);
  pole = norm(pole);
  const x = (a * a - b * b + L * L) / (2 * L),
    h = Math.sqrt(Math.max(0, a * a - x * x));
  const E = madd(madd(A.pos, dir, x), pole, h),
    W = madd(A.pos, dir, L);
  const u0 = norm(sub(B.pos, A.pos)),
    f0 = norm(sub(C.pos, B.pos)),
    u1 = norm(sub(E, A.pos)),
    f1 = norm(sub(W, E));
  const r0 = qfrom(u0, u1),
    q0 = qmul(r0, A.quat);
  const r1 = qmul(qfrom(qrot(r0, f0), f1), r0),
    q1 = qmul(r1, B.quat);
  const q2 = keep ? qslerp(qmul(r1, C.quat), C.quat, keep) : qmul(r1, C.quat);
  const par = S.joint[PARENT[j0]].quat;
  p.rot = { ...p.rot, [j0]: qmul(qinv(par), q0), [j1]: qmul(qinv(q0), q1), [j2]: qmul(qinv(q1), q2) };
}
/*                                                                                                                */
function handOff(p, s, [x, y, z]) {
  const k = s === 'L' ? 1 : -1,
    S2 = Math.SQRT1_2;
  return qrot(solve(p).joint['hand' + s].quat, [k * S2 * (x + y), S2 * (y - x), z]);
}
/* 
                                                                                                               
                                                                                                                      
                                                                                  
                                                                                                         
                                              
 */
const bar = (who, s, on, t0, dir, lift, o = {}) => ({
  who,
  s,
  on,
  t0,
  dir,
  lift,
  start: 0,
  rise: 0.2,
  hold: 0.26,
  fall: 0.6,
  lead: 0.1,
  open: 0.18,
  amt: 0.75,
  tlead: 0.1,
  topen: 0.14,
  tamt: 0.8,
  ...o,
});
export const BARS = [
  bar('b', 'L', 'lever', 9.3, 1, [0, 0.028, 0], {
    at: 'lever1',
    dt: 0.2,
    rise: 0.22,
    hold: 0.28,
    fall: 0.68,
    lead: 0.12,
    tlead: 0.1,
    topen: 0.12,
  }),
  bar('b', 'L', 'lever', 8.75, -1, [0, 0.015, 0], {
    at: 'lever0',
    rise: 0.18,
    hold: 0.17,
    fall: 0.4,
    lead: 0.05,
    open: 0.15,
    amt: 0.5,
    tlead: 0.07,
    topen: 0.12,
    tamt: 0.8,
  }),
  bar('a', 'L', 'sat', 9.2, 1, [0, 0.03, 0], {
    at: 'free',
    rise: 0.18,
    fall: 0.65,
    lead: 0.14,
    open: 0.18,
    amt: 0.75,
    tlead: 0.1,
    topen: 0.14,
    tamt: 0.75,
  }),
  bar('b', 'R', 'sat', 9.2, 1, [0, 0.015, 0], {
    at: 'free',
    hold: 0.24,
    lead: 0.1,
    open: 0.16,
    amt: 0.45,
    tlead: 0.1,
    topen: 0.13,
    tamt: 0.85,
  }),
  bar('b', 'R', 'sat', 4.8, -1, [0, 0.03, 0], {
    at: 'tF1',
    rise: 0.16,
    lead: 0.07,
    open: 0.18,
    tlead: 0.08,
    topen: 0.14,
    tamt: 0.85,
  }),
  bar('a', 'R', 'hold', 5.5, -1, [0, 0.028, 0], {
    at: 'tCatch',
    hold: 0.32,
    fall: 0.7,
    amt: 0.65,
    tlead: 0.1,
    topen: 0.14,
    tamt: 0.85,
  }),
];
/*                                  */
export const EV = { tF0: 1.593, tF1: 4.8, tCatch: 5.5, tRel: 7.95 };
function offBar(p, t, o) {
  const u = (t - o.t0) * o.dir;
  const w = win(u, o.start, o.rise, o.hold, o.fall);
  if (w > 0) nudge(p, ARM(o.s), mul(handOff(p, o.s, o.lift), w), 1);
}

const OVER_CRADLE = mul(norm([-0.15, 0.75, 0.65]), 0.065);

const PALM_OUT = 0.009;

const PAD_N = norm(LAYOUT.pad.normal);
/*                                                                  */
export function clearPose(r, t) {
  const a = r.a,
    b = r.b,
    { tF0, tF1, tRel } = EV;
  if (a) {
    const peel = win(t, tF0 - 0.3, tF0 - 0.05, tF0 + 0.02, tF0 + 0.35);
    if (peel > 0) nudge(a, LEG('R'), mul(PAD_N, 0.02 * peel), 1);
  }
  if (b) {
    const w = win(t, tF1 - 1.9, tF1 - 1.15, tF1 - 0.85, tF1 - 0.2);
    if (w > 0) nudge(b, ARM('L'), mul(OVER_CRADLE, w), 0.5);
    const k = win(t, tF1 - 0.4, tF1 + 0.05, tRel + 0.05, tRel + 0.3);
    if (k > 0 && r.sat) {
      const off = mul(qrot(r.sat.quat, [-1, 0, 0]), PALM_OUT * k);
      nudge(b, ARM('L'), off, 1);
      r.contacts = r.contacts.map((c) => (c.who === 'b' && c.hand === 'L' ? { ...c, at: add(c.at, off) } : c));
    }
  }
  for (const o of BARS) if (r[o.who]) offBar(r[o.who], t, o);
  return r;
}
const WRAPPED = new WeakMap();
/*                                                                                                                     */
export function clearTake(take, T, raw) {
  if (raw) return take.sample;
  let f = WRAPPED.get(take);
  if (!f) {
    const ev = { ...T, tF0: take.info.tF0, tF1: take.info.tF1, tCatch: take.info.tCatch, tRel: take.info.tRel };
    const use = () => {
      Object.assign(EV, { tF0: ev.tF0, tF1: ev.tF1, tCatch: ev.tCatch, tRel: ev.tRel });
      for (const o of BARS) if (ev[o.at] != null) o.t0 = ev[o.at] + (o.dt || 0);
    };
    use();
    f = (t) => {
      if (EV.tF0 !== ev.tF0) use();
      return clearPose(take.sample(t), t);
    };
    WRAPPED.set(take, f);
  }
  return f;
}
