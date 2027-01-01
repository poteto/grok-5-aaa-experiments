import {
  add,
  sub,
  scale,
  dot,
  cross,
  len,
  norm,
  mix3,
  madd,
  clamp,
  lerp,
  qAxis,
  qMul,
  qRot,
  qNorm,
  qSlerp,
  qFromBasis,
  qFromTo,
} from '../../engine/math.js';
import { BALL_Y } from './skeleton.js';

export const LEGS = ['FL', 'FR', 'HL', 'HR'];
const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1];
export const qYaw = (a) => qAxis(Y, -a);
export const qPitch = (a) => qAxis(Z, a);
export const qRoll = (a) => qAxis(X, a);
export const qYPR = (y, p, r) => qMul(qMul(qYaw(y), qPitch(p)), qRoll(r));
export const fwdOf = (h) => [Math.cos(h), 0, Math.sin(h)];
export const rightOf = (h) => [-Math.sin(h), 0, Math.cos(h)];

export function defaultControls(skel) {
  const c = {
    com: skel.marks.com.slice(),
    heading: 0,
    pitch: 0,
    roll: 0,
    arch: 0,
    archBias: 0,
    gather: 0,
    bend: 0,
    twist: 0,
    hipRoll: 0,
    neckPitch: 0,
    neckYaw: 0,
    neckRoll: 0,
    neckCurve: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    jaw: 0,
    gazeYaw: 0,
    gazePitch: 0,
    blinkL: 0,
    blinkR: 0,
    pupil: 0.4,
    breath: 0,
    earL: { yaw: 0, pitch: 0, spread: 0, tip: 0 },
    earR: { yaw: 0, pitch: 0, spread: 0, tip: 0 },
    tailLift: 0,
    tailYaw: 0,
    tailCurl: 0,
    tailSide: 0,
    tailP: [0, 0, 0, 0, 0, 0, 0, 0],
    tailY: [0, 0, 0, 0, 0, 0, 0, 0],
    tailFloor: 0.05,
    shake: 0,
    snow: 0,
    legs: {},
  };
  for (const l of LEGS)
    c.legs[l] = {
      target: skel.legs[l].joints.ball.slice(),
      heading: 0,
      flex: 0,
      toe: 0,
      toeFree: 0,
      splay: 0,
      scap: 0,
      upright: 0,
      steady: 0,
      planted: 1,
    };
  return c;
}

export function cloneControls(c) {
  const o = {
    ...c,
    com: c.com.slice(),
    earL: { ...c.earL },
    earR: { ...c.earR },
    tailP: c.tailP.slice(),
    tailY: c.tailY.slice(),
    legs: {},
  };
  for (const l of LEGS) o.legs[l] = { ...c.legs[l], target: c.legs[l].target.slice() };
  return o;
}
export function mixControls(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const m = (x, y) =>
    typeof x === 'number'
      ? x + (y - x) * t
      : Array.isArray(x)
        ? x.map((v, i) => v + (y[i] - v) * t)
        : Object.fromEntries(Object.keys(x).map((k) => [k, m(x[k], y[k])]));
  const o = m(a, b);
  for (const l of LEGS)
    o.legs[l].planted =
      a.legs[l].planted && b.legs[l].planted && len(sub(a.legs[l].target, b.legs[l].target)) < 1e-4 ? 1 : 0;
  return o;
}

export const bodyQ = (c) => qYPR(c.heading, c.pitch, c.roll);

export const toWorld = (skel, c, p) => add(c.com, qRot(bodyQ(c), sub(p, skel.marks.com)));

export const standAt = (H, x, z, sink = 0.03) => [x, H(x, z) - sink + BALL_Y, z];

function aim(d0, d1, s1) {
  const f = (d, s) => {
    const z = norm(sub(s, scale(d, dot(s, d))));
    return qFromBasis(d, cross(z, d), z);
  };
  const a = f(norm(d0), Z),
    b = f(norm(d1), s1);
  return qNorm(qMul(b, [-a[0], -a[1], -a[2], a[3]]));
}

export function makeSolver(skel, H = () => 0) {
  const B = skel.bones,
    I = skel.index,
    nb = B.length;
  const seg = B.map((b) => sub(b.tail, b.head));
  const sp = ['pelvis', 'spine1', 'spine2', 'spine3', 'chest'].map((n) => I[n]);
  const nk = ['neck1', 'neck2', 'neck3'].map((n) => I[n]);
  const tl = Array.from({ length: 8 }, (_, i) => I['tail' + i]);
  const ang = (top, bot) => Math.atan2(bot[0] - top[0], top[1] - bot[1]);
  const L = {};
  for (const l of LEGS) {
    const g = skel.legs[l],
      ch = g.chain,
      o = g.fore ? 1 : 0;
    const [u, m, k, t] = ch.slice(o);
    L[l] = {
      ...g,
      scap: g.fore ? ch[0] : -1,
      u,
      m,
      k,
      t,
      a0: ang(B[k].head, B[k].tail),
      off0: B[k].tail[0] - B[u].head[0],
      root: g.fore ? I.chest : I.pelvis,
    };
  }
  const tailRest = tl.map((b) => Math.atan2(seg[b][1], -seg[b][0]));
  const carry = (T, b, r) => add(T[b].p, qRot(T[b].q, sub(r, B[b].head)));
  function trunk(c) {
    const T = new Array(nb);
    const qb = bodyQ(c),
      ql = qYPR(c.heading, c.pitch, 0);
    const w = [0, 1, 2, 3].map((i) => 1 + ((c.archBias * (i - 1.5)) / 1.5) * 0.9),
      ws = w.reduce((a, b) => a + b);
    const q = new Array(5);
    q[2] = qb;
    const joint = (i) => qYPR(c.bend / 4, (-c.arch * w[i]) / ws, c.twist / 4);
    const inv = (a) => [-a[0], -a[1], -a[2], a[3]];
    q[3] = qMul(q[2], qMul(joint(2), qPitch(0.12 * c.neckPitch)));
    q[4] = qMul(q[3], qMul(joint(3), qPitch(0.2 * c.neckPitch)));
    q[1] = qMul(q[2], inv(joint(1)));
    q[0] = qMul(qMul(q[1], inv(joint(0))), qRoll(c.hipRoll));
    if (c.spineOff)
      for (let i = 0; i < 5; i++) {
        const o = c.spineOff[i];
        q[i] = qMul(q[i], qYPR(o[0], o[1], o[2]));
      }
    T[sp[2]] = { q: q[2], p: add(c.com, qRot(qb, sub(B[sp[2]].head, skel.marks.com))) };
    const gl = 1 - clamp(c.gather || 0, -0.1, 0.15);
    for (let i = 3; i < 5; i++)
      T[sp[i]] = { q: q[i], p: add(T[sp[i - 1]].p, qRot(q[i - 1], scale(seg[sp[i - 1]], gl))) };
    for (let i = 1; i >= 0; i--) T[sp[i]] = { q: q[i], p: sub(T[sp[i + 1]].p, qRot(q[i], scale(seg[sp[i]], gl))) };
    const qc = q[4];
    const qn = qMul(ql, qYPR(c.neckYaw + c.bend / 2, c.neckPitch, c.neckRoll));
    const qh = qMul(ql, qYPR(c.headYaw + c.bend / 2, c.headPitch, c.headRoll));
    const fr = [0.5, 0.85, 1.0],
      cv = [1, 0, -1];
    for (let i = 0; i < 3; i++) {
      let qq = qSlerp(qc, qn, fr[i]);
      qq = qMul(qq, qPitch(c.neckCurve * cv[i]));
      if (i === 2) qq = qSlerp(qq, qMul(qh, qPitch(c.neckPitch - c.headPitch)), 0.35);
      T[nk[i]] = { q: qq, p: carry(T, B[nk[i]].parent, B[nk[i]].head) };
    }
    T[I.head] = { q: qh, p: carry(T, nk[2], B[I.head].head) };
    return T;
  }
  function solve(c) {
    const T = trunk(c);
    const child = (b, local) => {
      const pa = B[b].parent;
      T[b] = { q: qMul(T[pa].q, local), p: carry(T, pa, B[b].head) };
    };
    child(I.jaw, qPitch(-c.jaw));
    for (const sd of ['L', 'R']) {
      const s = sd === 'R' ? 1 : -1,
        e = c['ear' + sd];
      child(I['eye' + sd], qYPR(c.gazeYaw, c.gazePitch, 0));
      child(I['lid' + sd], qAxis(skel.marks.lidAxis[sd], c['blink' + sd] * skel.marks.lidClose));
      child(I['ear' + sd], qYPR(s * e.yaw, -e.pitch, s * e.spread));
      child(I['earTip' + sd], qPitch(-e.tip));
    }
    const floor = c.tailFloor,
      tw = c.tailW;
    for (let i = 0; i < 8; i++) {
      const b = tl[i],
        pa = B[b].parent;
      const lift = (i === 0 ? c.tailLift : 0) + c.tailCurl / 8 + c.tailP[i];
      const yaw = (i === 0 ? c.tailYaw : 0) + c.tailSide / 8 + c.tailY[i];
      let q = qMul(T[pa].q, qYPR(-yaw, -lift, 0));
      const p = carry(T, pa, B[b].head);
      if (tw) {
        const qw = qYPR(tw.hd[i], tailRest[i] - tw.el[i], tw.tw[i]);
        q = tw.w >= 1 ? qw : qSlerp(q, qw, tw.w);
      }
      if (floor > 0) {
        const d = qRot(q, seg[b]),
          e = add(p, d),
          g = H(e[0], e[2]) + floor;
        const gap = e[1] - g,
          soft = 0.03;
        if (gap < soft) {
          const y = g + (gap > -soft ? (gap + soft) ** 2 / (4 * soft) : 0);
          const l = B[b].len,
            dy = clamp(y - p[1], -l * 0.95, l * 0.95),
            hl = Math.hypot(d[0], d[2]) || 1e-6,
            k = Math.sqrt(l * l - dy * dy) / hl;
          q = qMul(qFromTo(d, [d[0] * k, dy, d[2] * k]), q);
        }
      }
      T[b] = { q, p };
    }
    let slip = 0;
    for (const l of LEGS) slip = Math.max(slip, leg(T, L[l], c.legs[l], c));
    T.slip = slip;
    return T;
  }
  function leg(T, g, k, c) {
    const root = T[g.root];
    const side0 = qRot(root.q, Z);
    const sideF = rightOf(k.heading);
    const steady = clamp(k.steady || 0, 0, 1),
      upr = g.fore ? clamp(k.upright || 0, 0, 1) : 0;
    const qUp = qYaw(c.heading);
    let side = norm(mix3(side0, sideF, 0.5 * (1 - k.toeFree)));
    if (steady > 0) side = norm(mix3(side, rightOf(c.heading), steady));
    let R;
    if (g.fore) {
      let S = carry(T, g.root, B[g.scap].head);
      const rq = steady > 0 ? qSlerp(root.q, qUp, steady) : root.q;
      const fwd = qRot(rq, X);
      const off = dot(sub(k.target, S), fwd) - (B[g.k].tail[0] - B[g.scap].head[0]);
      const sw = clamp(off * 1.6, -0.35, 0.35) + k.scap;
      if (upr > 0) S = add(S, scale(Y, 0.04 * upr * clamp((0.3 - (S[1] - k.target[1])) / 0.1, 0, 1)));
      const q = qMul(rq, qPitch(sw));
      T[g.scap] = { q, p: S };
      R = carry(T, g.scap, B[g.u].head);
    } else R = carry(T, g.root, B[g.u].head);
    const l1 = B[g.u].len,
      l2 = B[g.m].len,
      l3 = B[g.k].len;
    let tgt = k.target;
    const upB = qRot(root.q, Y);
    const up = norm(mix3(Y, upB, clamp(k.toeFree, 0, 1)));
    const f0 = norm(cross(up, side));
    side = norm(cross(f0, up));
    const rel = sub(tgt, R);
    const off = dot(rel, f0) - g.off0;
    const dirOf = (a) => add(scale(f0, Math.sin(a)), scale(up, -Math.cos(a)));
    const angOf = (d) => Math.atan2(dot(d, f0), -dot(d, up));
    const maxR = (l1 + l2) * 0.985;
    let W;
    if (g.fore) {
      const bend = 0.12 - 1.25 * k.flex;
      let a = angOf(rel) + 0.35 + bend;
      for (let it = 0; it < 3; it++) {
        const w = madd(tgt, dirOf(a), -l3),
          rv = sub(w, R);
        const px = dot(rv, f0),
          py = -dot(rv, up),
          dd = clamp(Math.hypot(px, py), 0.04, maxR);
        const beta = Math.acos(clamp((l2 * l2 + dd * dd - l1 * l1) / (2 * l2 * dd), -1, 1));
        a = lerp(a, Math.atan2(px, py) + beta + bend, 0.7);
      }
      if (upr > 0) a = lerp(a, g.a0 + 0.5 * angOf(rel) + 0.1 - 1.25 * k.flex, upr);
      W = madd(tgt, dirOf(a), -l3);
      const dW = len(sub(W, R));
      if (dW > maxR * 0.95)
        W = madd(tgt, norm(mix3(dirOf(a), norm(rel), clamp((dW - maxR * 0.95) / (l3 * 0.8), 0, 0.8))), -l3);
    } else {
      const a = g.a0 + 1.8 * clamp(off, -0.25, 0.25) - k.flex;
      W = madd(tgt, dirOf(a), -l3);
      const dW = len(sub(W, R));
      if (dW > maxR * 0.93) {
        const over = clamp((dW - maxR * 0.93) / (l3 * 0.9), 0, 1);
        W = madd(tgt, norm(mix3(dirOf(a), norm(rel), over * 0.8)), -l3);
      }
    }
    let v = sub(W, R),
      d = len(v);
    let miss = 0;
    const minR = Math.abs(l1 - l2) + 0.03;
    if (d > maxR) {
      miss = d - maxR;
      const sh = scale(v, -miss / d);
      W = add(W, sh);
      tgt = add(tgt, sh);
      v = sub(W, R);
      d = maxR;
    } else if (d < minR) {
      const sh = scale(v, (minR - d) / d);
      W = add(W, sh);
      tgt = add(tgt, sh);
      v = sub(W, R);
      d = minR;
    }
    const n = scale(v, 1 / d);
    let pole = add(scale(f0, g.fore ? -1 : 1), scale(side, g.side * k.splay * (g.fore ? 1 : 1)));
    pole = norm(sub(pole, scale(n, dot(pole, n))));
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
      h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const J = add(madd(R, n, x), scale(pole, h));
    const bendAxis = norm(cross(f0, up));
    const ls = norm(mix3(bendAxis, norm(cross(pole, n).map((q) => (g.fore ? q : -q))), 0.5));
    T[g.u] = { q: aim(seg[g.u], sub(J, R), ls), p: R };
    T[g.m] = { q: aim(seg[g.m], sub(W, J), ls), p: J };
    const qk = aim(seg[g.k], sub(tgt, W), side);
    T[g.k] = { q: qk, p: W };
    const qLevel = qYaw(k.heading);
    const free = clamp(k.toeFree, 0, 1);
    T[g.t] = {
      q: qMul(qSlerp(qLevel, qk, free), qPitch(-(k.toe * lerp(1, 0.6, free) + (g.fore ? 0.5 : 0.75) * free))),
      p: tgt,
    };
    return k.planted > 0.5 ? miss : 0;
  }
  const point = (c, bone, r) => {
    const T = trunk(c);
    return carry(T, typeof bone === 'string' ? I[bone] : bone, r);
  };
  const legPoint = (c, l, r) => carry(trunk(c), L[l].root, r);
  return { solve, trunk, point, legPoint, carry, legs: L };
}

export function writeMatrices(skel, T, out) {
  for (let b = 0; b < skel.bones.length; b++) {
    const [x, y, z, w] = T[b].q,
      p = T[b].p,
      r = skel.bones[b].head,
      o = b * 16;
    const m0 = 1 - 2 * (y * y + z * z),
      m1 = 2 * (x * y + z * w),
      m2 = 2 * (x * z - y * w);
    const m4 = 2 * (x * y - z * w),
      m5 = 1 - 2 * (x * x + z * z),
      m6 = 2 * (y * z + x * w);
    const m8 = 2 * (x * z + y * w),
      m9 = 2 * (y * z - x * w),
      m10 = 1 - 2 * (x * x + y * y);
    out[o] = m0;
    out[o + 1] = m1;
    out[o + 2] = m2;
    out[o + 3] = 0;
    out[o + 4] = m4;
    out[o + 5] = m5;
    out[o + 6] = m6;
    out[o + 7] = 0;
    out[o + 8] = m8;
    out[o + 9] = m9;
    out[o + 10] = m10;
    out[o + 11] = 0;
    out[o + 12] = p[0] - (m0 * r[0] + m4 * r[1] + m8 * r[2]);
    out[o + 13] = p[1] - (m1 * r[0] + m5 * r[1] + m9 * r[2]);
    out[o + 14] = p[2] - (m2 * r[0] + m6 * r[1] + m10 * r[2]);
    out[o + 15] = 1;
  }
  return out;
}
