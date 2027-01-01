import * as __fm from '../../../join-fast/motion/setup.js';

import { L } from '../layout.js';
import * as m from './math.js';
import { elbowFix } from '../x13clip-in-suit-elbow.js';
import { f2Fix } from '../x13clip-f2-in-pose.js';
import { pose, poseAt, com, solve, chestOf, pelvisFor, BODY_MASS } from './rig.js';
import { path, spin, follow, pushSeg, brakeSeg } from './path.js';
import { handTrack } from './hands.js';
import { quickFitC, ARM } from './arm.js';
import {
  SAT,
  DEP,
  Z0,
  qxy,
  qI,
  SEAT as S,
  handleAt,
  satGrips,
  satGap,
  withHands,
  emit,
  bake,
  keepReach,
} from './body.js';
const {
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
  comb,
  clamp,
  lerp,
  smooth,
  smoother,
  snap,
  bump,
  ring,
  track,
  qmul,
  qrot,
  qaxis,
  qinv,
  qslerp,
  qlook,
  qface,
  qlog,
  qexp,
  perp,
  X,
  Y,
  Z,
  QI,
} = m;
export const T = {
  push0: 1.0,
  fly1: 4.8,
  turn0: 5.5,
  turn1: 6.9,
  press0: 6.7,
  seat: 8.2,
  lever0: 8.75,
  lever1: 9.1,
  free: 9.2,
};
const ax = norm(DEP.axis || Y);
const r3 = (v) => v.map((x) => Math.round(x * 1000) / 1000);
const SH = 0.165;
const chestFrom = (sh, q) => ({ pos: sub(sh, qrot(q, [0, SH, 0])), quat: q });
const shOf = (ch, s) => add(ch.pos, qrot(ch.quat, ARM[s].sh));

const Cstop = add(S, [0.0, 0.3, 0.44]);
const TURN = -0.4,
  TAX = norm([0.41, 0.25, -0.88]);
const qTurn = qmul(qaxis(TAX, TURN), qI);
const pivot = handleAt(Z0, qI, 0);
const about = (c, a) => {
  const q = qmul(qaxis(TAX, a), qI);
  return { pos: sub(add(c, pivot), qrot(q, [0, SAT.handle[1], 0])), quat: q };
};

const GS = 'L',
  HS = 'R';
const qW = qlook([-0.82, 0.42, -0.38], [-0.51, -0.85, 0.16]);
const HA = [0.25, 0.08, 0.46];

const qEnd = qmul(qaxis(TAX, TURN * 0.5), qW);
const HP = HA;
const qRel = qmul(qinv(qEnd), qTurn);
const relC = sub(HP, qrot(qRel, SAT.handle));
const Arr = about(Cstop, TURN);
const shW = sub(handleAt(S, qI, 1), qrot(qW, HA));
const shW0 = sub(Arr.pos, qrot(qEnd, relC));

const HOLD_LEN = 0.5,
  HOLD_IN = 0.12;
const segD = (p, a, b) => {
  const d = sub(b, a),
    u = clamp(dot(sub(p, a), d) / dot(d, d));
  return dist(p, madd(a, d, u));
};
const holdGeom = (g, d) => {
  const a = madd(g, d, -HOLD_IN),
    b = madd(a, d, HOLD_LEN),
    top = [b[0] + 0.04, b[1] - 0.12, b[2] + 0.1];
  return { a, b, top, foot: [0.4, 1.05, Math.min(4.2, top[2] + 0.4)] };
};
const A_LEGS = [
  [0.12, -0.45, 0],
  [0.15, -0.72, 0.32],
  [0.15, -1.05, 0.05],
  [-0.15, -0.8, 0.25],
  [-0.15, -1.15, 0.1],
];
const { gripA, holdDir } = (() => {
  const sq = (d) => ({ pos: madd(S, ax, d), quat: qI });
  const st = [
    [shW0, qEnd, Arr, 0.3],
    [null, qW, sq(0.44), 1],
    [null, qW, sq(0.22), 1],
    [shW, qW, sq(0), 1],
  ].map(([sh, q, sat, w]) => [sh || sub(handleAt(sat.pos, sat.quat, 1), qrot(q, HA)), q, sat, w]);
  const k = ARM[HS].k;
  let best = null;
  const mid = mix(st[1][0], shW, 0.5);
  for (const x of [0.3, 0.4, 0.5, 0.6, 0.7])
    for (const y of [-0.45, -0.35, -0.25, -0.15, -0.05, 0.05])
      for (const z of [0.2, 0.3, 0.4, 0.5]) {
        const g = add(mid, qrot(qW, [x * k, y, z]));
        if (g[0] < 0.4 || g[1] < 1.9) continue;
        let c0 = 0;
        const fr = [];
        for (const [sh, q, sat, w] of st) {
          const ch = chestFrom(sh, q),
            h = handleAt(sat.pos, sat.quat, 1),
            mv = keepReach([
              [shOf(ch, GS), h, 1, 0.4, 0.58],
              [shOf(ch, HS), g, 1, 0.54, 0.61],
            ]);
          const c2 = { pos: add(ch.pos, mv), quat: q },
            d = dist(shOf(c2, HS), g);
          c0 +=
            w *
            (40 * len(mv) ** 2 +
              400 * Math.max(0, d - 0.61) ** 2 +
              300 * Math.max(0, dist(shOf(c2, GS), h) - 0.61) ** 2 +
              60 * (d - 0.58) ** 2);
          fr.push([c2, sat, w]);
        }
        if (best && c0 > best.c) continue;
        for (const d0 of [
          [0, 0, 1],
          [0, 0.6, 0.8],
          [0, -0.6, 0.8],
          [0.5, 0, 0.85],
          [-0.5, 0, 0.85],
          [0.5, 0.5, 0.7],
          [-0.5, 0.5, 0.7],
          [0.5, -0.5, 0.7],
          [-0.5, -0.5, 0.7],
          [0, 0.9, 0.4],
          [0, -0.9, 0.4],
          [0.9, 0, 0.4],
          [-0.9, 0, 0.4],
          [0.7, -0.6, 0.4],
          [0.7, 0.6, 0.4],
        ]) {
          const d = norm(d0),
            G = holdGeom(g, d);
          let c = c0;
          for (const [ch] of fr) {
            const W = (p) => add(ch.pos, qrot(ch.quat, [p[0], p[1] + SH, p[2]]));
            for (const p of [
              [0, 0.25, 0],
              [0, -0.05, 0],
              [0, -0.28, 0],
              [0, -0.45, 0],
            ]) {
              const e = segD(W(p), G.a, G.b);
              c += 400 * Math.max(0, 0.42 - e) ** 2;
              c += 200 * Math.max(0, 0.35 - segD(W(p), G.top, G.foot)) ** 2;
            }
            for (const p of A_LEGS) {
              const P = W(p);
              c += 300 * Math.max(0, 0.25 - Math.min(segD(P, G.a, G.b), segD(P, G.top, G.foot))) ** 2;
            }
          }
          if (best && c > best.c) continue;
          for (const [ch, sat, w] of fr)
            if (w === 1) c += quickFitC(HS, { ch, at: g, clear: (p) => satGap(sat, p) }, d, Y, 8, [-0.4, 0, 0.4]);
          if (!best || c < best.c) best = { c, gripA: g, holdDir: d };
        }
      }
  return best || { gripA: add(mid, qrot(qW, [0.6 * k, -0.2, 0.4])), holdDir: Z };
})();

const D2R = Math.PI / 180;
const PALM = [-0.31, -0.07, -0.16];
const gripMid = (s) => mix(handleAt(s.pos, s.quat, -1), add(s.pos, qrot(s.quat, PALM)), 0.5);

const bAtt = (tilt, taz, faz) => {
  const t = tilt * D2R,
    a = taz * D2R,
    f = faz * D2R;
  return qlook([Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)], [Math.cos(f), 0, Math.sin(f)]);
};
const BT = 42,
  BA = -49,
  BF = 14;
const bQ = bAtt(BT, BA, BF);
const REL = [0.11, 0.2, 0.47];
const chestAt = (s, rel = REL, q = bQ) => sub(gripMid(s), qrot(q, rel));
const ANCH = 'L',
  FREE = 'R';
const cSeat = chestAt({ pos: S, quat: qI }),
  cStop = chestAt(Arr);

const legDir = norm([-0.35, -0.94, -0.64]);
const pivotB = madd(add(mix(cSeat, cStop, 0.56), qrot(bQ, [-0.1, -0.335, 0.015])), legDir, 0.67);
const ankle = add(pivotB, [-0.05, -0.11, -0.09]);

const bUp = norm(
  mix(norm(sub(add(mix(cSeat, cStop, 0.56), qrot(bQ, [0.1, -0.335, 0.015])), ankle)), [0.5, 0.55, 0.67], 0.5),
);
const bQ0 = qlook(bUp, [0.5, -0.5, 0.7]);
const bL = qrot(bQ0, X),
  bF = qrot(bQ0, Z);
const sole = add(ankle, qrot(bQ0, [0.003 * ARM[ANCH].k, -0.095, 0.075]));
const feet = madd(madd(sole, bL, -0.14 * ARM[ANCH].k), bF, -0.05);

const PAD = madd(L.pad.at, norm(L.berth.out), 0.2);
export const FIXTURES = {
  pad: { at: r3(PAD), normal: L.pad.normal },
  feet: { at: r3(feet), up: r3(bUp), face: r3(bF) },
  tetherB: r3(comb(feet, 1, bL, 0.4 * ARM[ANCH].k, bF, -0.1, bUp, 0.15)),
  hold: { at: r3(madd(gripA, holdDir, HOLD_LEN / 2 - HOLD_IN)), dir: r3(holdDir), len: HOLD_LEN },
};
export function buildTake(energy = 1) {
  const E = clamp(energy, 0, 1.2),
    e = (a, b) => lerp(a, b, E),
    amp = (k) => k * lerp(0.2, 1, E);
  const pace = e(1.35, 1);
  const pad = PAD,
    padN = norm(L.pad.normal);
  const kS = SAT.mass / (SAT.mass + BODY_MASS);
  const BEND = [0.1, 0, 0];
  const legsFly = (u) => {
    const s = smooth(0, 0.8, u);
    return {
      L: { hip: lerp(0.15, 0.8, s), knee: lerp(0.25, 1.2, s), out: 0.18, ankle: 0.3 },
      R: { hip: lerp(0.1, 0.45, s), knee: lerp(0.2, 0.75, s), out: 0.12, ankle: 0.3 },
    };
  };
  const flyHands = { [GS]: { at: HP }, [HS]: { free: [0.42, 0.1, 0.4] } };
  const local = (u) => ({ pos: pelvisFor(Z0, QI, BEND), quat: QI, bend: BEND, foot: legsFly(u), hand: flyHands });
  const co = com(solve(pose(local(0.5))));
  const Mc = mix(co, relC, kS);
  const Mstop = add(Arr.pos, qrot(qEnd, sub(Mc, relC)));
  const g0 = norm(sub(Mstop, pad));
  const qGo = qlook(comb(g0, 0.75, qrot(qEnd, Y), 0.6), qrot(qEnd, Z));
  const probe = solve(
    pose({
      ...local(0),
      foot: { L: { hip: 0.2, knee: 0.35, out: 0.18, ankle: 0.3 }, R: { hip: 0.15, knee: 0.3, out: 0.12, ankle: 0.3 } },
    }),
  );
  const sole0 = mix(probe.at('soleL'), probe.at('soleR'), 0.5);
  const M0 = (() => {
    const a = amp(0.45) * -1,
      ax0 = norm(qrot(qRel, SAT.handleAxis || Z));
    const ra = qaxis(ax0, -a * 0.25),
      rs = qaxis(ax0, a * 0.75);
    const ca = add(HP, qrot(ra, sub(co, HP))),
      cs = add(HP, qrot(rs, sub(relC, HP)));
    const o = sub(Mc, mix(ca, cs, kS)),
      sl = add(add(HP, qrot(ra, sub(sole0, HP))), o);
    return add(pad, qrot(qGo, sub(Mc, sl)));
  })();
  const give = e(0.3, 0.4),
    stroke = e(0.2, 0.36);
  const g = norm(sub(Mstop, M0));
  const M1 = madd(Mstop, g, -give);
  const tP0 = T.push0 + e(-0.35, 0),
    tF1 = T.fly1;
  const speed = (2 * stroke + dist(M0, M1)) / (tF1 - tP0);
  const vG = mul(g, speed),
    tFly = dist(M0, M1) / speed,
    tF0 = tF1 - tFly;
  const tStop = tF1 + (2 * give) / speed;
  const tCatch = tF1 + 0.7;
  const spinV = qlog(qmul(qEnd, qinv(qGo)));
  const turnAx = norm(qrot(qRel, SAT.handleAxis || Z)),
    turnA = amp(0.45),
    share = 0.25;
  const assembly = (M, u) => {
    const q = qmul(qexp(mul(spinV, u)), qGo);
    const a = turnA * (u - 1);
    const ra = qaxis(turnAx, -a * share),
      rs = qaxis(turnAx, a * (1 - share));
    const ca = add(HP, qrot(ra, sub(co, HP))),
      cs = add(HP, qrot(rs, sub(relC, HP)));
    const o = sub(Mc, mix(ca, cs, kS));
    const W = (p) => add(M, qrot(q, sub(add(p, o), Mc)));
    return { q: qmul(q, ra), sh: W(sub(HP, qrot(ra, HP))), com: W(ca), sat: W(cs), sq: qmul(q, qmul(rs, qRel)) };
  };
  const fly = (t) => assembly(madd(M0, vG, t - tF0), (t - tF0) / tFly);
  const tPush = tF0 - tP0,
    tGive = tStop - tF1;
  const uPre = (t) => (-(tPush / 2) * (1 - clamp((t - tP0) / tPush) ** 2)) / tFly;
  const uPost = (t) => {
    const u = clamp((t - tF1) / tGive);
    return 1 + ((tGive / 2) * (1 - (1 - u) ** 2)) / tFly;
  };
  const F0 = fly(tF0),
    F1 = fly(tF1);
  const depth = (t) =>
    t < tP0 ? stroke * lerp(0.7, 1, smooth(0, tP0, t)) : stroke * (1 - ((t - tP0) / (tF0 - tP0)) ** 2);
  const pre = (t) => assembly(madd(M0, g, -depth(t)), uPre(t));
  const satLate = path([
    { t: tF1, p: F1.sat, v: vG, fn: brakeSeg },
    { t: tStop, p: Arr.pos, v: Z0 },
  ]);
  const tTurn = Math.min(tStop, T.turn0);
  const angAt = (t) => TURN * (1 - smooth(tTurn, T.turn1, t));
  const along = (t) => {
    const o0 = sub(Cstop, S),
      d = 0.44,
      a0 = dot(o0, ax),
      side = madd(o0, ax, -a0);
    const x = clamp(t - T.press0, 0, T.seat - T.press0),
      ta = 0.4,
      th = 0.68,
      tr = T.seat - T.press0 - th;
    const v1 = 0.5 / (th - ta / 2),
      v2 = 1 / tr - v1,
      y = x - th;
    const s =
      x < ta ? (0.5 * v1 * x * x) / ta : x < th ? v1 * (x - ta / 2) : 0.5 + v1 * y + (0.5 * (v2 - v1) * y * y) / tr;
    const k = smooth(tTurn, 7.4, t);
    return add(mul(ax, lerp(a0, d, k) - d * s), mul(side, 1 - k));
  };
  const satAt = (t) => {
    if (t < tF0) {
      const f = pre(t);
      return { pos: f.sat, quat: f.sq };
    }
    if (t < tF1) {
      const f = fly(t);
      return { pos: f.sat, quat: f.sq };
    }
    if (t < tTurn) {
      const f = assembly(F1.com, uPost(t));
      return { pos: satLate(t), quat: qslerp(f.sq, qTurn, smooth(tF1, tTurn, t)) };
    }
    return about(add(S, along(t)), angAt(t));
  };
  const G = satGrips(satAt);
  const hA = (t) => {
    const s = satAt(t);
    return handleAt(s.pos, s.quat, 1);
  };
  const hB = (t) => {
    const s = satAt(t);
    return handleAt(s.pos, s.quat, -1);
  };
  const footQ = qlook(padN, qrot(F0.q, Z)),
    padL = qrot(footQ, X);
  const swingAx = norm(cross(mul(qrot(qEnd, Y), -1), g));
  const qSwing = qmul(qaxis(swingAx, amp(0.15)), qslerp(F1.q, qW, 0.8));
  const qBack = qmul(qaxis(qrot(qW, X), -amp(0.15) - 0.05), qW);
  const qLate = spin([
    { t: tF1, q: F1.q, w: mul(spinV, 1 / tFly) },
    { t: tStop + 0.4, q: qSwing },
    { t: T.turn1 + 0.25, q: qW },
    { t: T.seat + 0.15, q: qmul(qaxis(qrot(qW, X), amp(0.12)), qW), w: Z0 },
    { t: T.free, q: qW, w: Z0 },
    { t: 10.2, q: qBack },
  ]);
  const back = qrot(qW, [0.0, 0.0, -e(0.04, 0.08)]);
  const shRaw = (t) => {
    const k = smoother(tF1, T.turn1, t),
      q = qLate(t);
    const st = madd(sub(hA(Math.min(t, T.free)), qrot(q, mix(HP, HA, k))), back, smoother(T.free - 0.1, 10, t));
    const ga = give * 1.5,
      u = clamp((t - tF1) / ((2 * ga) / speed)),
      piv = [0, -0.4, 0.05];
    const c = madd(add(F1.sh, qrot(F1.q, piv)), g, ga * (1 - (1 - u) ** 2)),
      br = sub(c, qrot(q, piv));
    return mix(br, st, smoother(tF1 + 0.1, tStop + 0.7, t));
  };
  const shFix = bake(
    (t) => {
      if (t < tF1) return Z0;
      const ch = chestFrom(shRaw(t), qLate(t));
      const wA = 1,
        wS = 1 - smooth(T.free - 0.2, T.free + 0.3, t);
      return keepReach([
        [shOf(ch, GS), hA(t), wS, 0.4, 0.58],
        [shOf(ch, HS), gripA, wA, 0.55, 0.61],
      ]);
    },
    10,
    30,
    6,
  );
  const shLate = (t) => madd(shRaw(t), shFix(t), smooth(tF1, tCatch + 0.1, t));
  const f1 = legsFly(1);
  const legK = track([
    [tF1, [f1.L.hip, f1.L.knee, f1.R.hip, f1.R.knee]],
    [tF1 + 0.5, [1.35, 1.5, 1.2, 1.45]],
    [tStop + 0.4, [e(1.35, 1.45), 1.55, e(1.2, 1.3), 1.5]],
    [T.turn1 + 0.3, [1.35, 1.5, 1.0, 1.35]],
    [T.seat + 0.2, [e(1.35, 1.25), e(1.5, 1.45), e(1.0, 1.1), e(1.35, 1.45)]],
    [10, [1.35, 1.5, 1.0, 1.35]],
  ]);
  const legLag = follow(legK, 10.5, 1.8, e(0.9, 0.6), 120, tF1 - 0.2);
  const lookA = follow(
    (t) => (t < tF1 - 1.0 ? add(Cstop, [0, 0.2, 0]) : t < tCatch ? gripA : satAt(t).pos),
    10.5,
    1.6,
    0.9,
    60,
    -0.5,
  );
  function specA(t) {
    if (t >= tF0 && t < tF1) {
      const f = fly(t),
        foot = legsFly((t - tF0) / tFly),
        w = 1 - smoother(tF0 - 0.2, tF0 + 0.4, t);
      if (w > 0)
        for (const [s, k] of [
          ['L', 1],
          ['R', -1],
        ])
          foot[s] = {
            ...foot[s],
            at: madd(madd(pad, padL, 0.14 * k), vG, Math.max(0, t - tF0) * 0.8),
            quat: footQ,
            w,
            pole: add(qrot(footQ, Z), mul(padL, 0.3 * k)),
          };
      return { pos: pelvisFor(f.sh, f.q, BEND), quat: f.q, bend: BEND, look: lookA(t), foot, f };
    }
    if (t < tF0) {
      const f = pre(t),
        ref = legsFly(0),
        w = 1 - smoother(tF0 - 0.2, tF0 + 0.4, t);
      const bend = [BEND[0] + 0.5 * depth(t), 0, 0];
      const foot = {};
      for (const [s, k] of [
        ['L', 1],
        ['R', -1],
      ])
        foot[s] = {
          ...ref[s],
          at: madd(pad, padL, 0.14 * k),
          quat: footQ,
          w,
          pole: add(qrot(footQ, Z), mul(padL, 0.3 * k)),
        };
      return { pos: pelvisFor(f.sh, f.q, bend), quat: f.q, bend, look: lookA(t), foot };
    }
    const q = qLate(t),
      live = smooth(tF1, tF1 + 0.3, t);
    const bend = [
      BEND[0] + live * (amp(0.15) * bump(tF1, T.turn1, t) + amp(0.12) * bump(T.press0, T.seat + 0.5, t)),
      live * amp(0.25) * bump(T.turn0, T.turn1 + 0.2, t),
      0,
    ];
    const a = legK(t),
      b = legLag(t - 0.1);
    const xw = smooth(tF1, tF1 + 0.6, t),
      an = lerp(0.3, 0.4, xw);
    const foot = {
      L: { hip: a[0], knee: a[1], out: lerp(0.18, 0.05, xw), turn: lerp(0.1, -0.15, xw), ankle: an },
      R: { hip: b[2], knee: b[3], out: lerp(0.12, 0.3, xw), turn: 0.1, ankle: an },
    };
    return { pos: pelvisFor(shLate(t), q, bend), quat: q, bend, look: lookA(t), foot };
  }
  const freeA = (t) => {
    const f = smooth(tF0, tF0 + 1, t) * (1 - smooth(tF1, tStop + 0.5, t));
    return [lerp(0.38, 0.45, f), lerp(-0.15, 0.12, f), lerp(0.32, 0.42, f)];
  };
  const corrAt = (t) => {
    const s = specA(t);
    const h = { ...s, hand: { [GS]: { at: hA(t) }, [HS]: { free: freeA(t) } } };
    return sub(poseAt(h, s.f.com, 4).pos, s.pos);
  };
  const c0 = corrAt(tF0),
    c1 = corrAt(tF1 - 1e-5);
  const corr = bake(
    (t) =>
      t >= tF0 && t < tF1 ? corrAt(t) : t < tF0 ? mul(c0, smooth(tP0, tF0, t)) : mul(c1, 1 - smooth(tF1, tStop, t)),
    10,
    30,
    0,
  );
  const placedA = (t) => {
    const s = specA(t);
    s.pos = add(s.pos, corr(t));
    return s;
  };
  const trA = {
    [GS]: handTrack(GS, [G.handle(1, { t0: -1, t1: T.free, out: 0.55 })], (t) => chestOf(placedA(t)), freeA, { pace }),
    [HS]: handTrack(
      HS,
      [{ t0: tCatch, t1: 11, on: 'hold', at: gripA, axis: holdDir, ref: Y, in: 0.9, ease: 1.0, clear: G.clear }],
      (t) => chestOf(placedA(t)),
      freeA,
      { pace },
    ),
  };
  function bodyA(t, contacts) {
    const s = specA(t);
    if (s.f) {
      const h = withHands(placedA(t), trA, t);
      h.pos = poseAt(h, s.f.com, 4).pos;
      return emit(h, 'a', contacts);
    }
    s.pos = add(s.pos, corr(t));
    return emit(withHands(s, trA, t), 'a', contacts);
  }
  const leverAt = (t) => snap(T.lever0, T.lever1, t, 1.6);
  const clampAt = (t) => smooth(T.lever0 + 0.1, T.lever1 + 0.2, t);
  const l0 = DEP.lever,
    l1 = DEP.leverEnd || add(l0, [0, -0.12, -0.15]),
    lc = Math.hypot(l1[1] - l0[1], l1[2] - l0[2]);
  let ln = [-(l1[2] - l0[2]) / lc, (l1[1] - l0[1]) / lc];
  if (ln[0] > 0) ln = [-ln[0], -ln[1]];
  const lh = Math.sqrt(Math.max(0.01, 0.24 * 0.24 - (lc * lc) / 4)),
    lp = [(l0[1] + l1[1]) / 2 + ln[0] * lh, (l0[2] + l1[2]) / 2 + ln[1] * lh];
  const la = (p) => Math.atan2(p[2] - lp[1], p[1] - lp[0]);
  const leverP = (t) => {
    const a = lerp(la(l0), la(l1), leverAt(t));
    return [l0[0], lp[0] + 0.24 * Math.cos(a), lp[1] + 0.24 * Math.sin(a)];
  };
  const lookB = follow(
    (t) =>
      t < 0.5
        ? add(S, [0, 0.3, 0])
        : t > T.seat + 0.2 && t < T.lever1
          ? DEP.lever
          : t < tF1
            ? mix(satAt(t).pos, Cstop, 0.35)
            : satAt(t).pos,
    10.5,
    1.4,
    0.9,
    60,
    -0.5,
  );
  const tPalm = tF1 + 0.08,
    tRel = T.lever0 - 0.8;
  const pB = G.on(PALM);
  const K = (rel, att) => [...add(REL, rel), BT + att[0], BA + att[1], BF + att[2]];
  const AC = [0, 14, 13],
    AG = [-12, 13, 0],
    KE = [-0.03, 0.03, 0.01];
  const kCatch = K([0.04, 0.05, 0.04], AC);
  const kGive = K(
    [0, 0.04, -0.03],
    AG.map((v, i) => lerp((AC[i] + v) / 2, v, clamp(E))),
  );
  const kStop = K([0, 0.03, 0.02], [-2, 0, 0]);
  const kSeat = K(KE, [2, 0, 0]);
  const kLev = K(add(KE, [0, 0.03, 0]), [2, 0, -3]);
  const kEnd = K(KE, [-e(3, 7), 0, 5]);
  const bK = track([
    [tF1, kCatch],
    [tStop + 0.1, kGive],
    [T.turn0 + 0.7, kStop],
    [T.seat - 0.3, kSeat],
    [T.lever0 + 0.1, kLev],
    [T.lever1, kLev],
    [10.3, kEnd],
  ]);
  const midF = follow((t) => gripMid(satAt(Math.max(t, tF1))), 10.5, 2.2, 1.0, 60, tF1 - 0.5);
  const cCalm = mix(cStop, cSeat, 0.3);
  const work = (t) => {
    const k = bK(t),
      q = bAtt(k[3], k[4], k[5]);
    const c = sub(mix(gripMid(satAt(Math.max(t, tF1))), midF(t), 0.5), qrot(q, k.slice(0, 3)));
    return { pos: mix(c, cCalm, e(0.3, 0) * (1 - smooth(T.press0, T.seat, t))), quat: q };
  };
  const W0 = work(tF1);
  const home = mix(cSeat, cStop, 0.8);
  const qLook = bAtt(BT - 14, BA + 20, BF - 45),
    qWait = bAtt(BT - 4, BA, BF - 5);
  const pre0 = add(home, [0.0, 0.0, 0]),
    pre1 = add(home, [0.04, 0.08, -0.1]);
  const preP = track([
    [0, pre0],
    [0.6, pre0],
    [2.2, pre1],
    [tF1 - 1.7, pre1],
    [tF1 - 0.2, W0.pos],
  ]);
  const preQ = spin([
    { t: 0, q: qWait },
    { t: 0.6, q: qWait },
    { t: 2.2, q: qLook },
    { t: tF1 - 1.7, q: qLook },
    { t: tF1 - 0.2, q: W0.quat },
  ]);
  const rawB = (t) => {
    if (t < tF1)
      return {
        pos: add(preP(t), [0, amp(0.015) * Math.sin(t * 1.3) * (1 - smooth(tF1 - 1.3, tF1, t)), 0]),
        quat: preQ(t),
      };
    return work(t);
  };
  const BB = [0.12, 0, 0];
  const bodyFrom = (c, q, bend = BB) => {
    const pq = qmul(q, qinv(chestOf({ pos: Z0, quat: QI, bend }).quat));
    return { pos: sub(c, chestOf({ pos: Z0, quat: pq, bend }).pos), quat: pq, bend };
  };
  const hipAt = (b) => add(b.pos, qrot(b.quat, [-0.1, -0.045, 0]));
  const fixB = bake(
    (t) => {
      const r = rawB(t),
        b = bodyFrom(r.pos, r.quat),
        ch = { pos: r.pos, quat: r.quat };
      const wS = smooth(tF1 - 1.7, tF1 - 0.2, t) * (1 - 0.5 * smooth(T.free, 11, t));
      const wP = smooth(tF1 - 1.7, tF1 - 0.2, t) * (1 - smooth(tRel - 0.3, tRel + 0.2, t));
      const wL = smooth(tRel - 0.9, T.lever0, t) * (1 - 0.5 * smooth(T.lever1 + 0.3, 11, t));
      const pairs = [
        [shOf(ch, 'R'), hB(Math.max(t, tF1)), wS, 0.42, 0.6],
        [shOf(ch, 'L'), pB(Math.max(t, tF1)), wP, 0.42, 0.6],
        [shOf(ch, 'L'), leverP(t), wL, 0.42, 0.6],
      ];
      let mv = Z0;
      for (let i = 0; i < 4; i++) {
        mv = add(mv, keepReach(pairs.map(([s0, g0, w, lo, hi]) => [add(s0, mv), g0, w, lo, hi])));
        const d = sub(add(hipAt(b), mv), pivotB),
          l = len(d),
          lc = clamp(l, 0.65, 0.81);
        mv = madd(mv, d, (lc - l) / l);
        if (t > tF1 - 0.5) {
          const eye = add(add(r.pos, mv), qrot(r.quat, [0, 0.41, 0.11])),
            gap = satGap(satAt(Math.max(t, tF1)), eye),
            want = 0.33;
          if (gap < want) mv = madd(mv, norm([-1, 0.2, 0]), want - gap);
        }
      }
      return mv;
    },
    10,
    30,
    3,
  );
  const easeB = norm([-0.5, 0.8, -0.2]);
  const BBH = [0.12, -0.1, -0.22];
  const placedB = (t) => {
    const r = rawB(t);
    return bodyFrom(madd(add(r.pos, fixB(t)), easeB, e(0.06, 0.13) * smoother(T.lever1 + 0.15, 10.1, t)), r.quat, BBH);
  };
  const drift = follow((t) => placedB(t).pos, 10.5, 0.9, 0.5, 60, -0.5);
  function specB(t) {
    const b = placedB(t),
      lag = qrot(qinv(b.quat), sub(drift(t), b.pos));
    const sw = Math.sin(t * 1.1) * amp(1),
      sw2 = Math.sin(t * 0.8 + 1) * amp(1);
    const kick = 0.12 * Math.tanh(lag[2] * 8),
      side = 0.06 * Math.tanh(-lag[0] * 8);
    const foot = {
      [ANCH]: { at: sole, quat: bQ0, pole: [0.6, 0, 1] },
      [FREE]: {
        hip: -0.08 + 0.06 * sw + kick,
        knee: 1.3 + 0.08 * sw2 - 0.4 * kick,
        out: 0.45 + 0.04 * sw2 + side,
        turn: 0.4,
        ankle: 0.7 + 0.05 * sw,
      },
    };
    return { ...b, look: lookB(t), foot };
  }
  const freeB = (ph) => (t) => {
    const r = smooth(tF1 - 2, tF1 - 0.7, t) * (1 - smooth(tF1, tStop, t)) * e(0.6, 1),
      w = amp(1);
    const f = [
      lerp(0.36, 0.4, r) + 0.03 * w * Math.sin(t * 0.9 + ph),
      lerp(-0.2, 0.0, r) + 0.07 * w * Math.sin(t * 1.4 + ph * 2),
      lerp(0.33, 0.44, r) + 0.1 * w * Math.sin(t * 1.7 + ph * 2.5),
    ];
    return ph ? mix(f, [0.25, -0.15, 0.42], smooth(6, 8, t)) : f;
  };
  const chB = (t) => chestOf(specB(t));
  const oB = { pace, pole: [0.44, -0.85, -0.06], sw: 0.8, strict: true };
  const rp = qrot(qinv(bQ), norm([0, -1, 0.5]));
  const trB = {
    R: handTrack('R', [G.handle(-1, { t0: tF1, t1: T.free, in: 0.8, out: 0.7, lead: true })], chB, freeB(1), {
      ...oB,
      pole: [-rp[0], rp[1], rp[2]],
    }).unwrap(specB),
    L: handTrack(
      'L',
      [
        G.palm(PALM, X, { t0: tPalm, t1: tRel, in: 0.85, out: 0.6, lead: true }),
        {
          t0: T.lever0,
          t1: T.lever1 + 0.2,
          on: 'lever',
          at: leverP,
          axis: DEP.leverAxis || X,
          ref: Y,
          in: 0.8,
          out: 0.6,
          fit: { tilt: 24 },
          via: norm([-0.6, 0.3, 0.3]),
          arc: 0.08,
        },
      ],
      chB,
      freeB(0),
      oB,
    ).unwrap(specB),
  };
  for (const h of 'LR') trA[h].unwrap(placedA);
  function sample(t) {
    const contacts = [];
    const A = bodyA(t, contacts),
      B = emit(withHands(specB(t), trB, t), 'b', contacts);
    const s = satAt(t),
      iq = qinv(s.quat);
    const press = contacts
      .filter((c) => c.on === 'sat')
      .map((c) => ({
        at: qrot(iq, sub(c.at, s.pos)),
        dir: qrot(iq, c.dir),
        depth: c.kind === 'flat' ? 0.01 : 0.005,
        r: c.r,
      }));
    return {
      a: A,
      b: B,
      sat: { pos: s.pos, quat: s.quat, press, liner: 0, tether: null },
      deployer: { slide: 0, clamp: clampAt(t), lever: leverAt(t) },
      contacts,
    };
  }
  sample = f2Fix(elbowFix(sample));
  const fits = {};
  for (const [w, tr] of [
    ['a', trA],
    ['b', trB],
  ])
    for (const h of 'LR')
      for (const H of tr[h].holds)
        fits[w + h + ' ' + H.on] = {
          cost: +H.sol.cost.toFixed(2),
          peak: +H.sol.peak.toFixed(2),
          pron: Math.round(H.sol.pron),
        };
  return {
    sample,
    info: {
      kS,
      speed,
      give,
      stroke,
      tP0,
      tF0,
      tF1,
      tStop,
      tCatch,
      spin: len(spinV) / tFly,
      flights: [{ t0: tF0, t1: tF1, v: vG, speed }],
      Cstop,
      gripA,
      fits,
      push: { pad, from: M0, to: M1, dir: g },
      tRel,
      roll: Object.fromEntries(
        [
          ['a', trA],
          ['b', trB],
        ].flatMap(([w, tr]) =>
          ['L', 'R'].map((h) => [w + h, Math.round(Math.max(...tr[h].roll.map(Math.abs)) * 57.3)]),
        ),
      ),
    },
  };
}
