import * as __fm from '../../join-fast/motion/setup.js';

import { BIND, PARENT, JOINTS, solve } from './skel.js';
import {
  sub,
  add,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  perp,
  clamp,
  smooth,
  lerp,
  QI,
  qmul,
  qinv,
  qaxis,
  qrot,
  qslerp,
  qfromto,
  qalign,
  qnorm,
  qangle,
  twistOf,
  m4,
  m4inv,
  D2R,
  TAU,
} from './util.js';
export const SIDES = [
  ['L', 1],
  ['R', -1],
];
const dir = (a, b) => norm(sub(BIND[b], BIND[a]));
export const AX = {};
for (const [s] of SIDES) {
  AX['arm' + s] = dir('arm' + s, 'fore' + s);
  AX['fore' + s] = dir('fore' + s, 'hand' + s);
  AX['hand' + s] = AX['fore' + s];
  AX['thigh' + s] = dir('thigh' + s, 'shin' + s);
  AX['shin' + s] = dir('shin' + s, 'foot' + s);
  AX['elbow' + s] = norm(cross(AX['fore' + s], [0, 0, 1]));
  AX['knee' + s] = norm(cross(AX['shin' + s], [0, 0, -1]));
}
export const LEN = {
  arm: len(sub(BIND.foreL, BIND.armL)),
  fore: len(sub(BIND.handL, BIND.foreL)),
  thigh: len(sub(BIND.shinL, BIND.thighL)),
  shin: len(sub(BIND.footL, BIND.shinL)),
};
export const BONES = ['pelvis', 'spine', 'chest', 'neck', 'waist', 'mid', 'head'];
export const TW = 4;
export const HB = 3;
for (const [s] of SIDES) {
  BONES.push('clav' + s, 'sh' + s, 'sh2' + s, 'sh3' + s);
  for (let k = 0; k < TW; k++) BONES.push(`arm${s}${k}`);
  for (let k = 0; k < HB; k++) BONES.push(`el${s}${k}`);
  for (let k = 0; k < TW; k++) BONES.push(`fore${s}${k}`);
  BONES.push('wr' + s, 'hand' + s, 'hip' + s, 'hip2' + s, 'hip3' + s);
  for (let k = 0; k < TW; k++) BONES.push(`thigh${s}${k}`);
  for (let k = 0; k < HB; k++) BONES.push(`kn${s}${k}`);
  for (let k = 0; k < TW; k++) BONES.push(`shin${s}${k}`);
  BONES.push('an' + s, 'foot' + s, 'toe' + s);
}
export const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));
export const NB = BONES.length;
/*                                     */
export const SIGS = ['waistF', 'waistB', 'waistL', 'waistR', 'waistT', 'waistT2'];
export const SH_KEYS = {
  up: [0.75, 0.55, 0.35],
  fw: [0.25, -0.15, 0.95],
  dn: [0.25, -0.97, 0.05],
  bk: [0.45, -0.8, -0.4],
  hi: [0.3, 0.6, 0.75],
};
export const HIP_KEYS = {
  f1: [0.1, -0.75, 0.65],
  f2: [0.15, -0.1, 0.98],
  ab: [0.5, -0.85, 0.1],
  bk: [0.05, -0.97, -0.25],
};
for (const [s] of SIDES) {
  SIGS.push('elbow' + s, 'knee' + s, 'ankle' + s, 'grip' + s, 'wrist' + s, 'twist' + s, 'twist2' + s);
  for (const k in SH_KEYS) SIGS.push(`sh_${k}${s}`);
  for (const k in HIP_KEYS) SIGS.push(`hp_${k}${s}`);
}
export const FOLD = ['elL', 'elR', 'knL', 'knR', 'hpL', 'hpR', 'waist', 'shL', 'shR'];
for (const c of FOLD) SIGS.push('f_' + c);
export const SI = Object.fromEntries(SIGS.map((b, i) => [b, i]));
export const F0 = SI.f_elL;
/*                                                            */
export const hingeDrive = (phi, span = 1.7) => clamp((phi - 0.12) / span);
/*                             */
export const HINGES = [];
for (const [s, sg] of SIDES) {
  HINGES.push({
    name: 'elbow' + s,
    up: 'arm' + s,
    lo: 'fore' + s,
    at: BIND['fore' + s],
    d1: AX['arm' + s],
    d2: AX['fore' + s],
    sg,
    o: {
      rho: 0.024,
      aRef: 0.065,
      spread: 0.06,
      maxIn1: 0.13,
      maxIn2: 0.15,
      outSpread: 0.07,
      maxOut1: 0.13,
      maxOut2: 0.15,
      keep: 0.82,
      corner: 0.08,
    },
    fold: 0.55,
    bulge: 0.08,
    span: 1.9,
  });
  HINGES.push({
    name: 'knee' + s,
    up: 'thigh' + s,
    lo: 'shin' + s,
    at: BIND['shin' + s],
    d1: AX['thigh' + s],
    d2: AX['shin' + s],
    sg,
    o: {
      rho: 0.03,
      aRef: 0.086,
      spread: 0.07,
      maxIn1: 0.16,
      maxIn2: 0.13,
      outSpread: 0.09,
      maxOut1: 0.16,
      maxOut2: 0.13,
      keep: 0.82,
      corner: 0.06,
    },
    fold: 0.55,
    bulge: 0.08,
    span: 1.25,
  });
}
for (const h of HINGES) {
  h.straight = qfromto(h.d2, h.d1);
  h.reach1 = h.o.maxIn1;
  h.reach2 = h.o.maxIn2;
}
const swingOf = (q, ax, near) => {
  let t = twistOf(q, ax);
  if (near != null) t += TAU * Math.round((near - t) / TAU);
  return { t, swing: qmul(q, qaxis(ax, -t)) };
};
const TWISTED = [];
for (const [s] of SIDES)
  for (const [j, ax] of [
    ['arm', 'arm'],
    ['fore', 'fore'],
    ['hand', 'hand'],
    ['thigh', 'thigh'],
    ['shin', 'shin'],
    ['foot', 'shin'],
  ])
    TWISTED.push([j + s, AX[ax + s]]);
/* 
                                                                                                    
                                                                                                                      
 */
export function twistTrackK(key, poseAt, dur, o = {}) {
  const n = Math.max(2, Math.ceil(dur * 30)),
    live = __fm.memo('twist|' + key + '|' + dur, () => {
      __fmLive = [];
      twistTrack(poseAt, dur, o);
      const l = __fmLive;
      __fmLive = null;
      return l;
    });
  return !live.length
    ? null
    : (t) => {
        const x = clamp(t / dur) * n,
          i = Math.min(n - 1, Math.floor(x)),
          f = x - i,
          r = {};
        for (const [j, A] of live) r[j] = lerp(A[i], A[i + 1], f);
        return r;
      };
}
let __fmLive = null;
export function twistTrack(poseAt, dur, o = {}, rate = 30) {
  const n = Math.max(2, Math.ceil(dur * rate)),
    T = TWISTED.map(() => new Float32Array(n + 1)),
    seen = new Uint8Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const p = poseAt((dur * i) / n);
    if (!p) continue;
    const S = prepare(p, o);
    seen[i] = 1;
    TWISTED.forEach(([j, ax], k) => {
      T[k][i] = twistOf(qmul(qinv(S.joint[PARENT[j]].quat), S.joint[j].quat), ax);
    });
  }
  const live = [];
  T.forEach((A, k) => {
    let last = null,
      crossed = false,
      sum = 0,
      cnt = 0;
    for (let i = 0; i <= n; i++) {
      if (!seen[i]) {
        if (last != null) A[i] = last;
        continue;
      }
      if (last != null) {
        const d = TAU * Math.round((last - A[i]) / TAU);
        if (d) crossed = true;
        A[i] += d;
      }
      last = A[i];
      sum += A[i];
      cnt++;
    }
    if (!crossed) return;
    const sh = -TAU * Math.round(sum / cnt / TAU);
    for (let i = 0; i <= n; i++) A[i] += sh;
    live.push([TWISTED[k][0], A]);
  });
  if (__fmLive) __fmLive = live;
  if (!live.length) return null;
  return (t) => {
    const x = clamp(t / dur) * n,
      i = Math.min(n - 1, Math.floor(x)),
      f = x - i,
      r = {};
    for (const [j, A] of live) r[j] = lerp(A[i], A[i + 1], f);
    return r;
  };
}
/*                                                                                           */
export function ik(root, target, l1, l2, pole, ax1, ax2, hinge) {
  const d = sub(target, root);
  let L = len(d);
  const dn = mul(d, 1 / (L || 1));
  L = clamp(L, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.9995);
  const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L),
    h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  let p = perp(pole, dn);
  if (len(p) < 1e-4) p = perp([0, 0, 1], dn);
  if (len(p) < 1e-4) p = perp([1, 0, 0], dn);
  p = norm(p);
  const mid = mad(mad(root, dn, a), p, h),
    end = mad(root, dn, L);
  const d1 = norm(sub(mid, root)),
    d2 = norm(sub(end, mid));
  const hn = norm(cross(p, dn));
  return { q1: qalign(ax1, hinge, d1, hn), q2: qalign(ax2, hinge, d2, hn), mid, end };
}
const soft = (a, k, m) => (a <= k ? a : k + (m - k) * (1 - Math.exp(-(a - k) / (m - k))));
/* 
                                                                                                              
                                                             
 */
export function prepare(pose, o = {}) {
  let rot = pose.rot || {},
    own = false;
  const edit = () => {
    if (!own) {
      rot = { ...rot };
      own = true;
    }
    return rot;
  };
  const hl = (o.head ?? 12) * D2R;
  if (hl > 0 && (rot.neck || rot.head)) {
    const q = qmul(rot.neck || QI, rot.head || QI),
      a = qangle(q);
    if (a > hl) {
      const k = soft(a, hl, hl * 1.5) / a,
        r = edit();
      r.neck = qslerp(QI, rot.neck || QI, k);
      r.head = qslerp(QI, rot.head || QI, k);
    }
  }
  let S = solve(own ? { ...pose, rot } : pose);
  if (o.clav === false || o.clav === 0) return S;
  const k = o.clav ?? 1;
  let moved = false;
  for (const [s, sg] of SIDES) {
    const c = 'clav' + s,
      a = 'arm' + s,
      f = 'fore' + s,
      h = 'hand' + s;
    if (pose.rot?.[c]) continue;
    const d = qrot(rot[a] || QI, AX[a]);
    const e = Math.acos(clamp(-d[1], -1, 1)),
      hz = Math.max(Math.hypot(d[0], d[2]), 0.15),
      fw = clamp(d[2] / hz, -1, 1);
    const gate = smooth(20 * D2R, 70 * D2R, e);
    const reachK = smooth(0.6, 0.95, len(sub(S.joint[h].pos, S.joint[a].pos)) / (LEN.arm + LEN.fore)) * Math.max(0, fw);
    const lift = (0.09 * Math.max(0, e - 0.4) + 3 * D2R * (1 - Math.max(0, fw)) * gate) * k;
    const fwd = (-0.06 * e + (10 * Math.max(0, fw) * gate + 6 * reachK - 5 * Math.max(0, -fw)) * D2R) * k;
    if (Math.abs(lift) + Math.abs(fwd) < 0.003) continue;
    const qc = qmul(qaxis([0, 1, 0], -sg * fwd), qaxis([0, 0, 1], sg * lift));
    const C = S.joint.chest,
      cw = qmul(C.quat, qc);
    const sh = add(S.joint[c].pos, qrot(cw, sub(BIND[a], BIND[c])));
    const wr = S.joint[h].pos,
      el = S.joint[f].pos,
      sh0 = S.joint[a].pos;
    const line = norm(sub(wr, sh0));
    const back = qrot(S.joint[a].quat, cross(AX[a], AX['elbow' + s]));
    const pole = add(perp(sub(el, sh0), line), mul(back, 0.02));
    const r = ik(sh, wr, LEN.arm, LEN.fore, pole, AX[a], AX[f], AX['elbow' + s]);
    const q2 = qmul(qfromto(qrot(S.joint[f].quat, AX[f]), qrot(r.q2, AX[f])), S.joint[f].quat);
    const q1 = qmul(qfromto(qrot(S.joint[a].quat, AX[a]), qrot(r.q1, AX[a])), S.joint[a].quat);
    const R = edit();
    moved = true;
    R[c] = qc;
    R[a] = qmul(qinv(cw), q1);
    R[f] = qmul(qinv(q1), q2);
    R[h] = qmul(qinv(q2), S.joint[h].quat);
  }
  return moved ? solve({ ...pose, rot }) : S;
}
export function makeState() {
  const sig = new Float32Array(SIGS.length);
  return { M: new Float32Array(NB * 12), sig, fold: sig.subarray(F0), hinges: HINGES.map(() => ({})) };
}
function put(M, i, b, pos, q) {
  const m = m4(pos, q),
    o = i * 12;
  M[o] = m[0];
  M[o + 1] = m[4];
  M[o + 2] = m[8];
  M[o + 3] = pos[0] - (m[0] * b[0] + m[4] * b[1] + m[8] * b[2]);
  M[o + 4] = m[1];
  M[o + 5] = m[5];
  M[o + 6] = m[9];
  M[o + 7] = pos[1] - (m[1] * b[0] + m[5] * b[1] + m[9] * b[2]);
  M[o + 8] = m[2];
  M[o + 9] = m[6];
  M[o + 10] = m[10];
  M[o + 11] = pos[2] - (m[2] * b[0] + m[6] * b[1] + m[10] * b[2]);
}

function keySet(keys, rest, pw) {
  const K = Object.entries(keys).map(([k, v]) => [k, norm(v)]);
  return { K, rest: norm(rest), pw };
}
const SHK = keySet(SH_KEYS, AX.armL, 3),
  HPK = keySet(HIP_KEYS, AX.thighL, 3);
function keyW(KS, d, sg, pre, s, G) {
  const v = [d[0] * sg, d[1], d[2]];
  const w = (x) => 1 / Math.pow(Math.max(0, 1 - dot(v, x)) + 0.01, KS.pw * 0.5);
  let sum = w(KS.rest);
  const ws = KS.K.map(([, x]) => {
    const q = w(x);
    sum += q;
    return q;
  });
  KS.K.forEach(([k], i) => {
    G[SI[`${pre}_${k}${s}`]] = ws[i] / sum;
  });
}
const REST = (() => {
  const G = new Float32Array(SIGS.length);
  for (const [s, sg] of SIDES) {
    keyW(SHK, AX['arm' + s], sg, 'sh', s, G);
    keyW(HPK, AX['thigh' + s], sg, 'hp', s, G);
  }
  return G;
})();
/*                                                                                */
export function drive(S, st, pose = {}) {
  const inv = m4inv(S.skin.pelvis),
    fq = qinv(S.joint.pelvis.quat),
    J = {};
  for (const [n] of JOINTS) {
    const j = S.joint[n],
      p = j.pos;
    J[n] = {
      p: [
        inv[0] * p[0] + inv[4] * p[1] + inv[8] * p[2] + inv[12],
        inv[1] * p[0] + inv[5] * p[1] + inv[9] * p[2] + inv[13],
        inv[2] * p[0] + inv[6] * p[1] + inv[10] * p[2] + inv[14],
      ],
      q: qmul(fq, j.quat),
    };
  }
  const M = st.M,
    G = st.sig;
  G.fill(0);
  const set = (b, j, q) => put(M, BI[b], BIND[j], J[j].p, q || J[j].q);
  const loc = (j) => qmul(qinv(J[PARENT[j]].q), J[j].q);
  for (const b of ['pelvis', 'spine', 'chest', 'neck', 'head']) set(b, b);
  set('waist', 'spine', qslerp(J.pelvis.q, J.spine.q, 0.5));
  set('mid', 'chest', qslerp(J.spine.q, J.chest.q, 0.5));
  const cq = qmul(loc('spine'), loc('chest')),
    upv = qrot(cq, [0, 1, 0]),
    wt = twistOf(cq, [0, 1, 0]);
  G[SI.waistF] = clamp(upv[2] / 0.45, 0, 1.3);
  G[SI.waistB] = clamp(-upv[2] / 0.3);
  G[SI.waistL] = clamp(upv[0] / 0.35);
  G[SI.waistR] = clamp(-upv[0] / 0.35);
  G[SI.waistT] = clamp(wt / 0.6, 0, 1.3);
  G[SI.waistT2] = clamp(-wt / 0.6, 0, 1.3);
  let hi = 0;
  const TR = S.twist || {};
  const hinge = (qUp, qLo, tw2) => {
    const H = HINGES[hi],
      o = st.hinges[hi++];
    const d1 = qrot(qUp, H.d1),
      d2 = qrot(qLo, H.d2);
    const c = clamp(dot(d1, d2), -1, 1),
      phi = Math.acos(c);
    let inn = perp(d2, d1);
    const l = len(inn);
    o.phi = phi;
    o.c = J[H.lo].p;
    o.d1 = d1;
    o.q = qUp;
    o.tw = tw2;
    if (l > 1e-5) {
      inn = mul(inn, 1 / l);
      o.in = inn;
      o.side = cross(d1, inn);
      o.inL = qrot(qinv(qUp), inn);
      o.sideL = cross(H.d1, o.inL);
    } else o.phi = 0;
    return phi;
  };
  for (const [s, sg] of SIDES) {
    const a = 'arm' + s,
      f = 'fore' + s,
      h = 'hand' + s,
      c = 'clav' + s;
    set(c, c);
    const la = loc(a),
      A1 = swingOf(la, AX[a], TR[a]);
    const tw1 = Math.sign(A1.t) * soft(Math.abs(A1.t), 1.2, 1.8);
    const sw1 = qmul(J[c].q, qmul(la, qaxis(AX[a], -tw1)));
    set('sh2' + s, a, qmul(qslerp(J[c].q, sw1, 0.25), qaxis(AX[a], tw1 * 0.05)));
    set('sh' + s, a, qmul(qslerp(J[c].q, sw1, 0.5), qaxis(AX[a], tw1 * 0.12)));
    set('sh3' + s, a, qmul(qslerp(J[c].q, sw1, 0.75), qaxis(AX[a], tw1 * 0.2)));
    for (let k = 0; k < TW; k++) set(`arm${s}${k}`, a, qmul(sw1, qaxis(AX[a], tw1 * (0.3 + (0.7 * k) / (TW - 1)))));
    keyW(SHK, qrot(la, AX[a]), sg, 'sh', s, G);
    const A2 = swingOf(loc(f), AX['fore' + s], TR[f]),
      A3 = swingOf(loc(h), AX['hand' + s], TR[h]);
    const sw2 = qmul(J[a].q, A2.swing),
      tw2 = clamp(A2.t + A3.t, -2.4, 2.4);
    const end1 = qmul(sw1, qaxis(AX[a], tw1));
    for (let k = 0; k < HB; k++) set(`el${s}${k}`, f, qslerp(end1, sw2, (k + 1) / (HB + 1)));
    for (let k = 0; k < TW; k++) set(`fore${s}${k}`, f, qmul(sw2, qaxis(AX[f], tw2 * FORE_TW(k / (TW - 1)))));
    set('wr' + s, h, qslerp(qmul(sw2, qaxis(AX[f], tw2)), J[h].q, 0.5));
    set(h, h);
    const bend = hinge(end1, sw2, tw2);
    G[SI['elbow' + s]] = clamp(bend / 2.0, 0, 1.2);
    G[SI['wrist' + s]] = clamp(Math.acos(clamp(dot(qrot(J[f].q, AX[f]), qrot(J[h].q, AX[h])), -1, 1)));
    G[SI['grip' + s]] = clamp(+(pose.grip?.[s] ?? 0) || 0);
    G[SI['twist' + s]] = clamp(tw2 / 1.4);
    G[SI['twist2' + s]] = clamp(-tw2 / 1.4);
    const t = 'thigh' + s,
      n = 'shin' + s,
      ft = 'foot' + s;
    const lt = loc(t),
      B1 = swingOf(lt, AX[t], TR[t]),
      tt1 = Math.sign(B1.t) * soft(Math.abs(B1.t), 0.8, 1.2),
      tsw = qmul(J.pelvis.q, qmul(lt, qaxis(AX[t], -tt1)));
    set('hip2' + s, t, qmul(qslerp(J.pelvis.q, tsw, 0.25), qaxis(AX[t], tt1 * 0.1)));
    set('hip' + s, t, qmul(qslerp(J.pelvis.q, tsw, 0.5), qaxis(AX[t], tt1 * 0.2)));
    set('hip3' + s, t, qmul(qslerp(J.pelvis.q, tsw, 0.75), qaxis(AX[t], tt1 * 0.3)));
    for (let k = 0; k < TW; k++) set(`thigh${s}${k}`, t, qmul(tsw, qaxis(AX[t], tt1 * (0.4 + (0.6 * k) / (TW - 1)))));
    keyW(HPK, qrot(lt, AX[t]), sg, 'hp', s, G);
    const B2 = swingOf(loc(n), AX[n], TR[n]),
      lft = loc(ft),
      B3 = swingOf(lft, AX[n], TR[ft]);
    const nsw = qmul(J[t].q, B2.swing),
      tt2 = clamp(B2.t + B3.t, -1.0, 1.0),
      tend = qmul(tsw, qaxis(AX[t], tt1));
    for (let k = 0; k < HB; k++) set(`kn${s}${k}`, n, qslerp(tend, nsw, (k + 1) / (HB + 1)));
    for (let k = 0; k < TW; k++) set(`shin${s}${k}`, n, qmul(nsw, qaxis(AX[n], tt2 * FORE_TW(k / (TW - 1)))));
    set('an' + s, ft, qslerp(qmul(nsw, qaxis(AX[n], tt2)), J[ft].q, 0.5));
    set(ft, ft);
    set('toe' + s, 'toe' + s);
    const kb = hinge(tend, nsw, tt2);
    G[SI['knee' + s]] = clamp((kb - 0.1) / 1.8, 0, 1.2);
    G[SI['ankle' + s]] = clamp(qangle(lft) / 0.6);
  }
  for (let i = 0; i < G.length; i++) if (REST[i]) G[i] = Math.max(0, (G[i] - REST[i]) / (1 - REST[i]));
  const Fd = st.fold;
  const hd = (i) => hingeDrive(st.hinges[i].phi, HINGES[i].span);
  Fd[0] = hd(0);
  Fd[2] = hd(1);
  Fd[1] = hd(2);
  Fd[3] = hd(3);
  SIDES.forEach(([s], k) => {
    const td = qrot(loc('thigh' + s), AX['thigh' + s]);
    Fd[4 + k] = clamp((Math.atan2(td[2], -td[1]) - 0.1) / 1.3);
    const ad = qrot(loc('arm' + s), AX['arm' + s]);
    Fd[7 + k] = clamp((Math.acos(clamp(dot(ad, norm([s === 'L' ? 0.3 : -0.3, -0.95, 0])), -1, 1)) - 0.3) / 1.5);
  });
  Fd[6] = clamp(Math.max(upv[2] / 0.36, -upv[2] / 0.3, Math.abs(upv[0]) / 0.3) + Math.abs(wt) / 1.4);
  st.J = J;
  return st;
}
/*                                                         */
export const FORE_TW = (u) => 0.95 * Math.pow(clamp(u), 1.3);
