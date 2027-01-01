import { BIND, MARKS, solve } from '../skel.js';
import * as m from './math.js';
import { POLE, basisOf } from './arm.js';
const {
  lerp,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  clamp,
  perp,
  qmul,
  qrot,
  qinv,
  qaxis,
  qfrom,
  qmap,
  qeuler,
  qslerp,
  qsoft,
  qlog,
  qexp,
  X,
  Y,
  Z,
  QI,
} = m;
const SIDES = [
  ['L', 1],
  ['R', -1],
];
const off = (a, b) => sub(BIND[b], BIND[a]);
const LIMB = {};
for (const [s, k] of SIDES) {
  const a0 = norm(off('arm' + s, 'fore' + s));
  const ha = norm(cross(a0, Z));
  const palmN = norm([-k * Math.SQRT1_2, -Math.SQRT1_2, 0]);
  LIMB[s] = {
    k,
    a0,
    ha,
    palmN,
    thumb: Z,
    la: dist(BIND['arm' + s], BIND['fore' + s]),
    lb: dist(BIND['fore' + s], BIND['hand' + s]),
    grip: sub(MARKS['grip' + s][1], BIND['hand' + s]),
    t0: norm(off('thigh' + s, 'shin' + s)),
    s0: norm(off('shin' + s, 'foot' + s)),
    lt: dist(BIND['thigh' + s], BIND['shin' + s]),
    ls: dist(BIND['shin' + s], BIND['foot' + s]),
    sole: sub(MARKS['sole' + s][1], BIND['foot' + s]),
  };
  LIMB[s].hl = norm(cross(LIMB[s].t0, [0, 0, -1]));
}
export const REACH = LIMB.L.la + LIMB.L.lb;

const MASS = [
  ['pelvis', 'spine', 16],
  ['spine', 'chest', 14],
  ['chest', 'neck', 22],
  ['head', 'crown', 9],
  ['armL', 'foreL', 3.2],
  ['armR', 'foreR', 3.2],
  ['foreL', 'gripL', 2.6],
  ['foreR', 'gripR', 2.6],
  ['thighL', 'shinL', 10],
  ['thighR', 'shinR', 10],
  ['shinL', 'footL', 4.6],
  ['shinR', 'footR', 4.6],
  ['footL', 'toeL', 1.6],
  ['footR', 'toeR', 1.6],
];
export const BODY_MASS = MASS.reduce((a, b) => a + b[2], 0);
export function com(S) {
  const P = (n) => (S.joint[n] ? S.joint[n].pos : S.at(n));
  const c = [0, 0, 0];
  for (const [a, b, w] of MASS) {
    const p = P(a),
      q = P(b);
    for (let i = 0; i < 3; i++) c[i] += ((p[i] + q[i]) * 0.5 * w) / BODY_MASS;
  }
  return c;
}
function twoBone(S, T, a, b, pole, softK = 0.96) {
  let d = sub(T, S),
    L = len(d);
  const dir = L > 1e-6 ? mul(d, 1 / L) : [0, -1, 0];
  const max = a + b,
    s0 = max * softK;
  let Lc = L;
  if (L > s0) {
    const r = max * 0.999 - s0;
    Lc = s0 + r * (1 - Math.exp(-(L - s0) / r));
  }
  Lc = Math.max(Lc, 0.5 * max);
  let p = perp(pole, dir);
  if (len(p) < 1e-4) p = perp(Math.abs(dir[1]) < 0.9 ? Y : Z, dir);
  p = norm(p);
  const x = (a * a - b * b + Lc * Lc) / (2 * Lc),
    h = Math.sqrt(Math.max(0, a * a - x * x));
  return { E: add(madd(S, dir, x), mul(p, h)), W: madd(S, dir, Lc), p, over: L - Lc };
}

export function pose(spec) {
  const rot = {};
  const [bp, by, br] = spec.bend || [0, 0, 0];
  rot.spine = qeuler(bp * 0.45, by * 0.4, br * 0.5);
  rot.chest = qeuler(bp * 0.55, by * 0.6, br * 0.5);
  const Pq = spec.quat,
    Pp = spec.pos;
  const sp = add(Pp, qrot(Pq, off('pelvis', 'spine'))),
    sq = qmul(Pq, rot.spine);
  const cp = add(sp, qrot(sq, off('spine', 'chest'))),
    cq = qmul(sq, rot.chest);
  const np = add(cp, qrot(cq, off('chest', 'neck')));
  let hy = 0,
    hp = 0,
    hr = 0;
  if (spec.look) {
    const l = qrot(qinv(cq), sub(spec.look, add(np, qrot(cq, [0, 0.16, 0.05]))));
    const w = spec.lookW ?? 1;
    hy = m.soft(Math.atan2(l[0], l[2]) * 0.3, 0.15) * w;
    hp = m.soft(-Math.atan2(l[1], Math.hypot(l[0], l[2])) * 0.3, 0.1) * w;
  }
  if (spec.head) {
    hp += spec.head[0];
    hy += spec.head[1];
    hr += spec.head[2];
  }
  rot.neck = qeuler(hp * 0.4, hy * 0.4, hr * 0.4);
  rot.head = qeuler(hp * 0.6, hy * 0.6, hr * 0.6);
  const grip = {},
    gripKind = {};
  for (const [s, k] of SIDES) {
    const Lb = LIMB[s],
      H = spec.hand?.[s] || {};
    const clp = add(cp, qrot(cq, off('chest', 'clav' + s)));
    const f = H.free || [0.3, -0.12, 0.3];
    const free = add(cp, qrot(cq, [f[0] * k, f[1], f[2]]));
    const w = H.at ? (H.w ?? 1) : 0;
    const G = w > 0 ? mix(free, H.at, w) : free;
    const clq = cq;
    const sh = add(clp, qrot(cq, off('clav' + s, 'arm' + s)));
    const pl = H.pole || POLE;
    const pref = norm(H.poleW || qrot(cq, [pl[0] * k, pl[1], pl[2]]));
    const glen = len(Lb.grip);
    const poleFor = (W, sw) => {
      const dir = norm(sub(W, sh));
      let p0 = perp(pref, dir);
      p0 = len(p0) < 1e-3 ? basisOf(dir)[0] : norm(p0);
      return sw ? qrot(qaxis(dir, sw * k), p0) : p0;
    };
    const hingeOf = (ik) => {
      const ud = norm(sub(ik.E, sh)),
        fd = norm(sub(ik.W, ik.E));
      const c = cross(ud, fd);
      return len(c) > 0.02 ? norm(c) : norm(cross(fd, mul(ik.p, -1)));
    };
    const relax = (ik, tw = 0.35) => {
      const fd = norm(sub(ik.W, ik.E));
      return qmul(qaxis(fd, tw * k), qmap(Lb.a0, Lb.ha, fd, hingeOf(ik)));
    };
    let hq, ik, pole;
    const sw = H.sw || 0;
    if (H.q) {
      const ow = H.ow ?? 1;
      let W = sub(G, qrot(H.q, Lb.grip));
      pole = poleFor(W, sw);
      ik = twoBone(sh, W, Lb.la, Lb.lb, pole, 0.995);
      hq = H.q;
      if (ow < 1) {
        const r0 = twoBone(sh, madd(G, norm(sub(G, sh)), -glen), Lb.la, Lb.lb, poleFor(G, sw), 0.98);
        hq = qslerp(relax(r0), H.q, ow);
        W = sub(G, qrot(hq, Lb.grip));
        pole = poleFor(W, sw);
        ik = twoBone(sh, W, Lb.la, Lb.lb, pole, lerp(0.96, 0.995, ow * ow));
      }
    } else {
      pole = poleFor(G, sw);
      const r0 = twoBone(sh, madd(G, norm(sub(G, sh)), -glen), Lb.la, Lb.lb, pole, 0.98);
      hq = relax(r0, H.tw ?? 0.35);
      const W = sub(G, qrot(hq, Lb.grip));
      pole = poleFor(W, sw);
      ik = twoBone(sh, W, Lb.la, Lb.lb, pole, 0.96);
    }
    const ud = norm(sub(ik.E, sh)),
      fd = norm(sub(ik.W, ik.E));
    const hg = hingeOf(ik);
    const uq = qmap(Lb.a0, Lb.ha, ud, hg);
    const f0 = qmap(Lb.a0, Lb.ha, fd, hg);
    {
      const b = qlog(qfrom(fd, qrot(hq, Lb.a0))),
        l = len(b);
      const cap = lerp(0.7, 1.15, H.q ? (H.ow ?? 1) : 0);
      if (l > cap) hq = qmul(qexp(mul(b, -(l - cap) / l)), hq);
    }
    const hd = qrot(hq, Lb.a0),
      full = qmul(qfrom(fd, hd), f0);
    let tw = dot(qlog(qmul(hq, qinv(full))), hd);
    if (spec.probe) spec.probe[s] = tw;
    if (H.twRef != null) tw = H.twRef + m.wrap(tw - H.twRef);
    tw = clamp(tw, -1.9, 1.9);
    const fq = qmul(qexp(mul(fd, tw * 0.6)), f0);
    rot['arm' + s] = qmul(qinv(clq), uq);
    rot['fore' + s] = qmul(qinv(uq), fq);
    rot['hand' + s] = qmul(qinv(fq), hq);
    grip[s] = H.grip ?? 0.3;
    gripKind[s] = H.kind || (H.q ? 'rail' : 'open');
    const F = spec.foot?.[s] || {};
    const hip = add(Pp, qrot(Pq, off('pelvis', 'thigh' + s)));
    const fl = F.hip ?? 0.6,
      kn = F.knee ?? 0.8,
      o = F.out ?? 0.12,
      tn = F.turn ?? 0.1;
    let r1 = m.qchain(qaxis(Y, tn * k), qaxis(Z, o * k), qaxis(X, -fl)),
      r2 = qaxis(X, kn),
      r3 = qaxis(X, F.ankle ?? 0.3);
    const fw2 = F.at ? (F.w ?? 1) : 0;
    if (fw2 > 0) {
      let ftq = F.quat || Pq;
      let A = sub(F.at, qrot(ftq, Lb.sole));
      let kp = F.pole || qrot(Pq, [0.25 * k, 0, 1]);
      if (fw2 < 1) {
        const t1 = qmul(Pq, r1),
          k1 = add(hip, qrot(t1, off('thigh' + s, 'shin' + s))),
          t2 = qmul(t1, r2),
          a1 = add(k1, qrot(t2, off('shin' + s, 'foot' + s)));
        A = mix(a1, A, fw2);
        ftq = qslerp(qmul(t2, r3), ftq, fw2);
        kp = norm(mix(norm(sub(k1, mix(hip, a1, 0.5))), norm(kp), fw2));
      }
      const l = twoBone(hip, A, Lb.lt, Lb.ls, kp, 0.985);
      const d1 = norm(sub(l.E, hip)),
        d2 = norm(sub(l.W, l.E));
      let h2 = cross(d1, d2);
      h2 = len(h2) > 0.02 ? norm(h2) : norm(cross(d1, mul(l.p, -1)));
      const tq = qmap(Lb.t0, Lb.hl, d1, h2),
        knq = qmap(Lb.s0, Lb.hl, d2, h2);
      r1 = qmul(qinv(Pq), tq);
      r2 = qmul(qinv(tq), knq);
      r3 = qmul(qinv(knq), ftq);
    }
    rot['thigh' + s] = r1;
    rot['shin' + s] = r2;
    rot['foot' + s] = r3;
  }
  return { pos: Pp, quat: Pq, rot, grip, gripKind };
}
/*                                                    */
export function poseAt(spec, c, iters = 3) {
  let p = pose(spec);
  for (let i = 0; i < iters; i++) {
    const e = sub(c, com(solve(p)));
    spec = { ...spec, pos: add(spec.pos, e) };
    p = pose(spec);
  }
  return p;
}
/*                                                                                */
export function chestOf(spec) {
  const [bp, by, br] = spec.bend || [0, 0, 0];
  const sp = add(spec.pos, qrot(spec.quat, off('pelvis', 'spine'))),
    sq = qmul(spec.quat, qeuler(bp * 0.45, by * 0.4, br * 0.5));
  return { pos: add(sp, qrot(sq, off('spine', 'chest'))), quat: qmul(sq, qeuler(bp * 0.55, by * 0.6, br * 0.5)) };
}
export { solve };
/*                                                                  */
export function pelvisFor(p, quat, bend = [0, 0, 0]) {
  const ch = chestOf({ pos: [0, 0, 0], quat, bend });
  return sub(p, add(ch.pos, qrot(ch.quat, [0, 0.165, 0])));
}
