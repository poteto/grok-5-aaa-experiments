import { BIND, MARKS, solve } from './skel.js';
import { AX, LEN, ik } from './rig.js';
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  perp,
  clamp,
  QI,
  qmul,
  qinv,
  qaxis,
  qrot,
  qeul,
  qalign,
  qfromto,
  qslerp,
  D2R,
} from './util.js';
/*                                  */
export const elbow = (s, deg) => qaxis(AX['elbow' + s], deg * D2R);
export const knee = (s, deg) => qaxis(AX['knee' + s], deg * D2R);
/*                                                                                     */
export const armTo = (s, dir, fold = [0, 0, 1]) => qalign(AX['arm' + s], AX['elbow' + s], dir, cross(norm(dir), fold));
export const legTo = (s, dir, fold = [0, 0, -1]) =>
  qalign(AX['thigh' + s], AX['knee' + s], dir, cross(norm(dir), fold));
/*                                                                    */
export function palm(s) {
  const d = AX['hand' + s],
    sg = s === 'L' ? 1 : -1;
  return { d, n: mul(norm(cross(d, [0, 0, 1])), sg) };
}
/* 
                                                      
                                                                                                      
 */
export function reach(pose, s, target, o = {}) {
  const S = solve(pose),
    a = 'arm' + s,
    f = 'fore' + s,
    h = 'hand' + s,
    c = 'clav' + s;
  const sh = S.joint[a].pos,
    cq = S.joint[c].quat,
    sg = s === 'L' ? 1 : -1;
  const pole = o.pole || qrot(cq, [sg * 0.6, -0.7, -0.3]);
  const P = palm(s),
    off = sub(MARKS['grip' + s][1], BIND[h]);
  let hq = o.fingers ? qalign(P.d, P.n, o.fingers, o.normal || [0, -1, 0]) : null;
  let r;
  if (hq) r = ik(sh, sub(target, qrot(hq, off)), LEN.arm, LEN.fore, pole, AX[a], AX[f], AX['elbow' + s]);
  else {
    r = ik(sh, target, LEN.arm, LEN.fore + 0.09, pole, AX[a], AX[f], AX['elbow' + s]);
    const wr = mad(r.end, qrot(r.q2, AX[f]), -0.09);
    r = ik(sh, wr, LEN.arm, LEN.fore, pole, AX[a], AX[f], AX['elbow' + s]);
    hq = o.twist ? qmul(r.q2, qaxis(AX[h], o.twist * sg)) : r.q2;
  }
  pose.rot[a] = qmul(qinv(cq), r.q1);
  pose.rot[f] = qmul(qinv(r.q1), r.q2);
  pose.rot[h] = qmul(qinv(r.q2), hq);
  return pose;
}
/*                                                                                                                             */
export function grab(pose, s, at, dir, o = {}) {
  const S = solve(pose),
    a = 'arm' + s,
    f = 'fore' + s,
    h = 'hand' + s,
    c = 'clav' + s;
  const sh = S.joint[a].pos,
    cq = S.joint[c].quat,
    sg = s === 'L' ? 1 : -1;
  const pole = o.pole || qrot(cq, [sg * 0.6, -0.7, -0.3]);
  const P = palm(s),
    off = sub(MARKS['grip' + s][1], BIND[h]);
  let to = norm(perp(sub(at, sh), norm(dir)));
  if (len(perp(sub(at, sh), norm(dir))) < 1e-3) to = qrot(cq, [0, 0, 1]);
  let best = null;
  for (const k of o.flip ? [o.flip] : [1, -1]) {
    const ax = mul(norm(dir), k);
    const fing = norm(add(to, mul(o.toward || qrot(cq, [-sg * 0.5, 0, 0]), 0.4)));
    const hq = qalign([0, 0, 1], P.d, ax, fing);
    const r = ik(sh, sub(at, qrot(hq, off)), LEN.arm, LEN.fore, pole, AX[a], AX[f], AX['elbow' + s]);
    const cost = -dot(qrot(r.q2, AX[f]), qrot(hq, P.d)) - 0.3 * dot(ax, qrot(cq, [-sg * 0.5, 0.8, 0.3]));
    if (!best || cost < best.cost) best = { cost, r, hq };
  }
  const { r, hq } = best;
  pose.rot[a] = qmul(qinv(cq), r.q1);
  pose.rot[f] = qmul(qinv(r.q1), r.q2);
  pose.rot[h] = qmul(qinv(r.q2), hq);
  return pose;
}
/*                                                                                                */
export function plant(pose, s, target, o = {}) {
  const S = solve(pose),
    t = 'thigh' + s,
    n = 'shin' + s,
    f = 'foot' + s,
    pq = S.joint.pelvis.quat;
  const pole = o.pole || qrot(pq, [0, 0, 1]);
  const r = ik(S.joint[t].pos, target, LEN.thigh, LEN.shin, pole, AX[t], AX[n], AX['knee' + s]);
  pose.rot[t] = qmul(qinv(pq), r.q1);
  pose.rot[n] = qmul(qinv(r.q1), r.q2);
  pose.rot[f] = o.foot ? qmul(qinv(r.q2), o.foot) : QI;
  return pose;
}
/*                                                     */
export function look(pose, target, k = 1, lim = 10) {
  const S = solve({ ...pose, rot: { ...pose.rot, neck: QI, head: QI } });
  const d = qrot(qinv(S.joint.chest.quat), sub(target, S.joint.head.pos));
  const yaw = clamp(Math.atan2(d[0], d[2]) / D2R, -lim, lim) * k,
    pitch = clamp(-Math.atan2(d[1], Math.hypot(d[0], d[2])) / D2R, -lim * 0.8, lim * 0.8) * k;
  pose.rot.neck = qeul(pitch * 0.4, yaw * 0.4);
  pose.rot.head = qeul(pitch * 0.6, yaw * 0.6);
  return pose;
}
