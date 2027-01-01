//
//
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
  lerp,
  clamp,
  smooth,
  reject,
  QI,
  qaxis,
  qmul,
  qinv,
  qrot,
  qslerp,
  qfromto,
  qbasis,
  qlog,
  qexp,
  xf,
  xmul,
  D2R,
} from './math.js';

export const DIM = {
  waist: [0, 0.12, 0], //
  chest: [0, 0.36, 0],
  com: [0, 0.2, -0.08], //
  neck: [0, 0.565, 0.03],
  head: [0, 0.7, 0.05],
  shoulder: [0.215, 0.445, -0.005],
  hip: [0.125, -0.06, 0],
  upper: 0.3,
  fore: 0.275,
  thigh: 0.43,
  shin: 0.41,
  tether: [0.17, 0.14, 0.17],
  ring: [0.18, 0.11, 0.16], //
};

/*                                                                            */
export function boneQ(dir, front) {
  const Y = mul(norm(dir), -1);
  let Z = reject(front, Y);
  if (len(Z) < 1e-5) Z = reject(Math.abs(Y[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], Y);
  Z = norm(Z);
  return qbasis(cross(Y, Z), Y, Z);
}

/* 
                                                                               
                                                                  
 */
export function ik2(a, target, l1, l2, pole, minBend = 0.12) {
  let d = sub(target, a);
  let L = len(d);
  d = norm(d);
  const maxL = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(minBend));
  const soft = maxL * (minBend < 0.15 ? 0.985 : 0.94);
  let R = L;
  if (L > soft) {
    const s = maxL - soft;
    R = soft + s * (1 - Math.exp(-(L - soft) / s));
  }
  R = Math.max(R, Math.abs(l1 - l2) + 0.45 * Math.min(l1, l2));
  const x = (l1 * l1 - l2 * l2 + R * R) / (2 * R),
    h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let p = reject(pole, d);
  if (len(p) < 1e-4) p = reject([0, 0, 1], d);
  p = norm(p);
  const mid = mad(mad(a, d, x), p, h),
    end = mad(a, d, R);
  const bend = Math.acos(clamp((R * R - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1));
  return { mid, end, bend, over: Math.max(0, L - R), pole: p };
}

/*                               */
export function twistOf(q, ax) {
  const d = q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2];
  let a = 2 * Math.atan2(d, q[3]);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
/*                                             */
export function limitRot(q, max) {
  const r = qlog(q),
    a = len(r);
  return a > max ? qexp(mul(r, max / a)) : q;
}

//
//
export const GRIP = [0, -0.088, -0.037]; //

/*                                                                                                                                  */
export function gripQ(side, axis, approach) {
  const X = side > 0 ? mul(norm(axis), -1) : norm(axis);
  let Y = reject(mul(approach, -1), X);
  Y = norm(Y);
  return qbasis(X, Y, cross(X, Y));
}
export const wristFor = (grip, q) => sub(grip, qrot(q, GRIP));

/*                                                                                                           */
export const WRIST = { flex: 40, dev: 15, mid: 20, turn: 90, c0: -4, d0: 3 };
/* 
                                                                                   
                                                                                                       
 */
export function wristAngles(q2, hq, s) {
  const sg = s ? -1 : 1;
  const f = qrot(qinv(hq), qrot(q2, [0, -1, 0]));
  const flex = Math.atan2(f[2], -f[1]) / D2R,
    dev = Math.asin(clamp(-sg * f[0], -1, 1)) / D2R;
  const rel = qmul(qinv(q2), hq);
  const tw = twistOf(qmul(qinv(qaxis([0, 1, 0], (sg * Math.PI) / 2)), rel), [0, 1, 0]);
  const pron = (-sg * tw) / D2R;
  return { flex, dev, pron, load: wristLoad(flex, dev) };
}
export const wristLoad = (flex, dev) => Math.hypot((flex - WRIST.c0) / WRIST.flex, (dev - WRIST.d0) / WRIST.dev);
/*                                                   */
export function handFrom(q2, s, flex, dev, pron) {
  const sg = s ? -1 : 1,
    a = flex * D2R,
    b = dev * D2R;
  const f = [-sg * Math.sin(b), -Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b)];
  //
  const sw = qfromto([0, -1, 0], f);
  return qmul(q2, qmul(qaxis([0, 1, 0], sg * (Math.PI / 2 - pron * D2R)), qinv(sw)));
}
/*                                                  */
export function limitWrist(q2, hq, s, cap = 1) {
  const A = wristAngles(q2, hq, s);
  let l = A.load;
  const knee = 0.7 * cap;
  if (l > knee) l = knee + (cap - knee) * (1 - Math.exp(-(l - knee) / (cap - knee)));
  const k = A.load > 1e-6 ? l / A.load : 1;
  const pron = clamp(A.pron, WRIST.mid - WRIST.turn, WRIST.mid + WRIST.turn);
  return handFrom(q2, s, WRIST.c0 + (A.flex - WRIST.c0) * k, WRIST.d0 + (A.dev - WRIST.d0) * k, pron);
}

/*                                                                          */
export function limitAnkle(rel) {
  const tw = twistOf(rel, [0, 1, 0]),
    sw = qlog(qmul(rel, qinv(qaxis([0, 1, 0], tw))));
  const ease = (v, lo, hi) => {
    const m = v < 0 ? -lo : hi,
      a = Math.abs(v),
      k = m * 0.7;
    return Math.sign(v) * (a < k ? a : k + (m - k) * Math.tanh((a - k) / (m - k)));
  };
  const r = 20 * D2R;
  return qmul(qexp([ease(sw[0], -32 * D2R, 45 * D2R), 0, ease(sw[2], -r, r)]), qaxis([0, 1, 0], ease(tw, -r, r)));
}

/* 
                                        
                                                                                                               
 */
export function solve(inp) {
  const B = {};
  B.chest = { q: QI, p: [0, 0, 0] };
  const pq = inp.pelvisQ || QI;
  const pel = { q: pq, p: sub(DIM.waist, qrot(pq, DIM.waist)) };
  B.pelvis = pel;
  const out = { B, arm: [], leg: [] };
  for (let s = 0; s < 2; s++) {
    const sg = s ? -1 : 1,
      N = s ? 'R' : 'L';
    const A = inp.arm[s];
    const sh = [DIM.shoulder[0] * sg, DIM.shoulder[1], DIM.shoulder[2]];
    const pole = A.pole || [sg * 0.8, -0.5, -0.5];
    let k,
      d1,
      d2,
      q1,
      q2b,
      hq,
      tw,
      target = A.wrist;
    const at = A.at || GRIP;
    const held = A.locked && A.handQ ? add(A.wrist, qrot(A.handQ, at)) : null;
    for (let it = 0; it < (held && !A.exact ? 3 : 1); it++) {
      k = ik2(sh, target, DIM.upper, DIM.fore, pole, held || A.exact ? 0.12 : 0.2);
      d1 = norm(sub(k.mid, sh));
      d2 = norm(sub(k.end, k.mid));
      //
      q1 = boneQ(d1, mul(k.pole, -1));
      q2b = boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1])));
      hq = A.handQ || q2b;
      //
      const rel = qmul(qinv(q2b), hq);
      tw = twistOf(rel, [0, 1, 0]);
      let sw = qmul(rel, qinv(qaxis([0, 1, 0], tw)));
      if (A.exact) {
        if (held && !A.rigid && wristAngles(q2b, hq, s).load > 1) {
          //
          for (let j = 0; j < 6; j++) {
            hq = qslerp(hq, limitWrist(q2b, A.handQ, s, 1.05), j ? 0.6 : 1);
            target = sub(held, qrot(hq, at));
            k = ik2(sh, target, DIM.upper, DIM.fore, pole, 0.12);
            d1 = norm(sub(k.mid, sh));
            d2 = norm(sub(k.end, k.mid));
            q1 = boneQ(d1, mul(k.pole, -1));
            q2b = boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1])));
          }
          if (wristAngles(q2b, hq, s).load > 1.1) hq = limitWrist(q2b, hq, s, 1.1);
        }
        break;
      }
      if (!A.locked) {
        hq = limitWrist(q2b, A.handQ || handFrom(q2b, s, 0, 0, 45), s);
        break;
      }
      sw = limitRot(sw, 1.25);
      hq = qmul(q2b, qmul(sw, qaxis([0, 1, 0], tw)));
      if (held) target = sub(held, qrot(hq, at));
    }
    if (held && !A.exact) {
      k = ik2(sh, target, DIM.upper, DIM.fore, pole, 0.12);
      d1 = norm(sub(k.mid, sh));
      d2 = norm(sub(k.end, k.mid));
      q1 = boneQ(d1, mul(k.pole, -1));
      q2b = boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1])));
    }
    //
    const wa = wristAngles(q2b, hq, s);
    tw = clamp(-sg * (wa.pron - 60) * D2R, -2.2, 2.2);
    const qf = qmul(q2b, qaxis([0, 1, 0], tw * 0.7));
    //
    const ax = norm([sg, -0.25, 0.1]);
    const swing = Math.atan2(d1[2], -d1[1]);
    B['scye' + N] = { q: qaxis(ax, -sg * swing * 0.8), p: sh };
    B['uarm' + N] = { q: q1, p: sh };
    B['farm' + N] = { q: q2b, p: k.mid };
    B['cuff' + N] = { q: qf, p: k.mid };
    B['hand' + N] = { q: hq, p: k.end };
    out.arm.push({
      sh,
      el: k.mid,
      wr: k.end,
      bend: k.bend,
      twist: tw,
      q1,
      q2: q2b,
      qf,
      hq,
      grip: A.grip ?? 0.3,
      over: k.over,
      sg,
      spread: A.spread ?? 0,
      rail: A.rail,
      hold: A.hold || null,
      wrist: wa,
      at,
    });
    const G = inp.leg[s];
    const hp = xf(pel, [DIM.hip[0] * sg, DIM.hip[1], DIM.hip[2]]);
    const lp = G.pole || qrot(pq, [sg * 0.25, 0, 1]);
    const legIK = (at) => {
      const m = ik2(hp, at, DIM.thigh, DIM.shin, lp, 0.15);
      const e1 = norm(sub(m.mid, hp)),
        e2 = norm(sub(m.end, m.mid));
      const t1 = boneQ(e1, m.pole);
      return { m, t1, t2: boneQ(e2, qrot(qfromto(e1, e2), qrot(t1, [0, 0, 1]))) };
    };
    let { m, t1, t2 } = legIK(G.ankle);
    let fq = G.footQ || qmul(t2, qmul(qaxis([1, 0, 0], G.pitch ?? 0.35), qaxis([0, 1, 0], sg * (G.toe ?? 0.12))));
    if (G.footQ) {
      fq = qmul(t2, limitAnkle(qmul(qinv(t2), G.footQ)));
      //
      const nrm = qrot(G.footQ, [0, 1, 0]);
      let sink = 0,
        slide = [0, 0, 0];
      for (const z of [-0.08, 0.06, 0.18]) {
        const c = [0, -0.118, z],
          d = sub(qrot(fq, c), qrot(G.footQ, c));
        sink = Math.max(sink, -dot(d, nrm));
        if (z === 0.06) slide = reject(d, nrm);
      }
      if (sink > 1e-4) {
        ({ m, t1, t2 } = legIK(sub(mad(G.ankle, nrm, sink), slide)));
        fq = qmul(t2, limitAnkle(qmul(qinv(t2), G.footQ)));
      }
    }
    B['thigh' + N] = { q: t1, p: hp };
    B['shin' + N] = { q: t2, p: m.mid };
    B['foot' + N] = { q: fq, p: m.end };
    out.leg.push({ hp, kn: m.mid, an: m.end, bend: m.bend, q1: t1, q2: t2, fq, sg });
  }
  return out;
}

const s2 = (sg) => (sg > 0 ? -0.76 : -0.8);
/*                                                   */
export function neutral(o = {}) {
  const arm = [1, -1].map((sg) => {
    const wrist = [sg * 0.34, 0.12, 0.3];
    const dir = norm([-sg * 0.25, -0.55, 0.8]);
    return { wrist, handQ: boneQ(dir, [sg, 0.3, 0.1]), grip: 0.3, pole: [sg * 0.5, -0.6, -0.6] };
  });
  const leg = [1, -1].map((sg) => ({ ankle: [sg * 0.18, s2(sg), sg > 0 ? 0.06 : -0.04], pitch: 0.18 }));
  return { pelvisQ: qaxis([1, 0, 0], -0.12), arm, leg, ...o };
}

/*                                                              */
export const fromCom = (q, c) => ({ q, p: sub(c, qrot(q, DIM.com)) });
