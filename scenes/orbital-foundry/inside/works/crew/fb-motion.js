import { L } from './layout.js';
import { solve, BIND } from './skel.js';
import { reach, grab, plant, look, elbow, knee, armTo, legTo } from './posing.js';
import { leverRig } from './fb-soft.js';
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
  lerp,
  smooth,
  gauss,
  qmul,
  qinv,
  qaxis,
  qrot,
  qeul,
  qlook,
  qslerp,
  qfromto,
  QI,
} from './util.js';
const SAT = L.sat,
  DEP = L.deployer,
  BERTH = L.berth;
const H = SAT.handle,
  HA = SAT.handleAxis || [0, 0, 1],
  HR = SAT.handleR || 0.016;
const onSat = (s, v) => add(s.pos, qrot(s.quat, v));
const handle = (s, k) => onSat(s, [H[0] * k, H[1], H[2]]);
const hdir = (s) => qrot(s.quat, HA);
function float(pos, quat, e = 1, ph = 0) {
  return {
    pos,
    quat,
    grip: { L: 0.35, R: 0.35 },
    gripKind: { L: 'open', R: 'open' },
    rot: {
      spine: qeul(5),
      chest: qeul(5),
      armL: armTo('L', [0.45, -0.75, 0.45], [-0.3, 0.3, 1]),
      foreL: elbow('L', 55),
      armR: armTo('R', [-0.45, -0.75, 0.45], [0.3, 0.3, 1]),
      foreR: elbow('R', 55),
      thighL: legTo('L', [0.14, -0.88, 0.45 + 0.06 * ph * e]),
      shinL: knee('L', 40 + 6 * ph * e),
      footL: qeul(12),
      thighR: legTo('R', [-0.14, -0.93, 0.32 - 0.06 * ph * e]),
      shinR: knee('R', 32 - 6 * ph * e),
      footR: qeul(12),
    },
  };
}
const ARMJ = ['arm', 'fore', 'hand'],
  LEGJ = ['thigh', 'shin', 'foot'];
function mixJ(p, J, s, w, fn) {
  if (w <= 0) return;
  const keep = J.map((j) => p.rot[j + s] || QI);
  fn();
  if (w < 1) J.forEach((j, i) => (p.rot[j + s] = qslerp(keep[i], p.rot[j + s], w)));
}
function hold(C, who, p, s, on, at, dir, w = 1, r = 0.018, o) {
  if (w <= 0) return;
  mixJ(p, ARMJ, s, w, () => (dir ? grab(p, s, at, dir, o) : reach(p, s, at, o)));
  p.grip[s] = lerp(p.grip[s], dir ? 1 : 0.1, w);
  if (w > 0.8) {
    p.gripKind[s] = dir ? 'rail' : 'flat';
    C.push(dir ? { who, hand: s, on, at, dir, r } : { who, hand: s, on, at });
  }
}
const twist = (p, yaw, pitch = 0) => {
  p.rot.spine = qeul(5 + pitch / 2, yaw / 2);
  p.rot.chest = qeul(5 + pitch / 2, yaw / 2);
};

const feetUp = norm(L.feet.up || [0, 1, 0]);
function standB(face, lean = 0, shift = [0, 0, 0], h = 0.88) {
  const f = norm(perp(face, feetUp)),
    q = qlook(f, feetUp),
    base = L.feet.at;
  const pos = add(add(mad(base, feetUp, h), shift), qrot(q, [0, 0, -0.05]));
  const p = float(pos, qmul(q, qeul(lean)));
  for (const [s, k] of [
    ['L', 1],
    ['R', -1],
  ])
    plant(p, s, add(base, qrot(q, [BIND['foot' + s][0] * 1.2, 0.095, -0.025])), {
      foot: q,
      pole: qrot(q, [k * 0.2, 0, 1]),
    });
  return p;
}
const AXIS = norm(DEP.axis || [0, 1, 0]),
  QS = DEP.quat || qfromto([0, 1, 0], AXIS);
const SEATED = mad(DEP.seat, AXIS, SAT.size[1] / 2);
const LV = leverRig();

const Q0 = qlook(BERTH.out),
  OUT = norm(BERTH.out);
const P0 = mad(BERTH.at, OUT, 0.3),
  P1 = mad(BERTH.at, OUT, 0.8);
const PAD = L.pad || { at: add(BERTH.at, [0, 1, 0]), normal: OUT },
  PN = norm(PAD.normal);
const BH = BERTH.hold || { at: add(mad(BERTH.at, OUT, 0.3), qrot(Q0, [0.7, 0, 0])), dir: [0, 1, 0] };

const KA = dot(sub(BH.at, BERTH.at), qrot(Q0, [1, 0, 0])) > 0 ? 1 : -1,
  KB = -KA;
const SIDE0 = qrot(Q0, [KA, 0, 0]);
const MEET = [-0.62, 2.68, 1.8],
  GIVE = [-0.8, 2.55, 1.98];
const OVER = mad(SEATED, AXIS, 0.35);
const G0 = add(mad(PAD.at, PN, 1.3), [0, -0.15, 0]);
const GD = norm(sub(MEET, G0));
const UPG = norm(perp([0, 1, 0.2], GD));

const QG = qlook(GD, UPG);

const toB = norm([L.feet.at[0] - MEET[0], 0, L.feet.at[2] - MEET[2]]);
const QM = qslerp(qlook(cross(mul(toB, KB), [0, 1, 0])), QS, 0.25);
const QH = qslerp(QM, QS, 0.5);
function satAt(T) {
  let pos, quat;
  if (T < 0.7) {
    pos = mix(P0, P1, smooth(-0.3, 0.8, T));
    quat = Q0;
  } else if (T < 1.5) {
    const u = (T - 0.7) / 0.8;
    pos = mix(P1, G0, u * u * (2 - u));
    quat = qslerp(Q0, QG, smooth(0, 1, u));
  } else if (T < 4.8) {
    const u = (T - 1.5) / 3.3;
    pos = mix(G0, MEET, u);
    quat = qslerp(QG, QM, smooth(0.4, 1, u));
  } else if (T < 6.3) {
    const u = (T - 4.8) / 1.5;
    pos = mix(MEET, GIVE, 1 - (1 - u) * (1 - u));
    quat = qslerp(QM, QH, smooth(0, 1, u));
  } else {
    const a = smooth(6.3, 7.8, T),
      b = smooth(7.7, 8.8, T);
    pos = mix(mix(GIVE, OVER, a), SEATED, b);
    quat = qslerp(QH, QS, a);
  }
  return { pos, quat, press: [], liner: 1 - smooth(0, 0.6, T) };
}

const beside = (at, q, s, fwd = 0.36, up = 0.36) => sub(at, qrot(q, [(s === 'L' ? 1 : -1) * 0.2, up, fwd]));
export function perform(shot, t, o = {}) {
  const e = clamp(o.energy ?? 1, 0, 2),
    C = [];
  if (shot === 'wide') {
    const sat = { pos: SEATED, quat: QS, press: [], liner: 0 };
    const b = standB(sub(SEATED, L.feet.at), 14, [0.25, 0, 0.1]);
    hold(C, 'b', b, 'L', 'sat', handle(sat, -1), hdir(sat), 1, HR, { flip: 1 });
    const a = float([1.0 - 0.08 * t, 4.2 - 0.1 * t, 1.4], qlook([-0.6, -0.3, 0.7]));
    return { a, b, sat, deployer: { slide: 0, clamp: 1, lever: 1 }, contacts: C };
  }
  const T = shot === 'work2' ? t + 5 : t;
  const sat = satAt(T),
    hA = handle(sat, KA),
    hB = handle(sat, KB);
  const qa0 = qlook(norm(add(mul(OUT, -1), mul(SIDE0, -0.15))));
  const barHand = dot(SIDE0, qrot(qa0, [1, 0, 0])) > 0 ? 'L' : 'R',
    gHand = barHand === 'L' ? 'R' : 'L',
    gs = gHand === 'L' ? 1 : -1;
  const s0 = { pos: mix(P0, P1, smooth(-0.3, 0.8, Math.min(T, 0.7))), quat: Q0 };
  const mid0 = mix(handle(s0, KA), BH.at, 0.5);
  const a0 = sub(mid0, qrot(qa0, [0, 0.42, 0.4]));
  const qaG = qmul(qlook(GD, UPG), qeul(45 + 15 * e));
  const aG = beside(hA, qaG, gHand, 0.4, 0.5);
  const qaP = qlook(norm(perp(qrot(qaG, [0, 0, 1]), PN)), PN);
  const aPush = mad(PAD.at, PN, 0.72);
  const holdAt = mad(L.hold.at, L.hold.dir, -0.1);
  const qaE = qlook(norm([-1, 0, -0.35 * gs]));
  const aEnd = sub(holdAt, qrot(qaE, [-gs * 0.3, 0.5, -0.28]));
  const toPad = smooth(0.6, 1.1, T),
    push = smooth(1.15, 2.0, T),
    catchK = smooth(4.9, 5.9, T),
    off = smooth(9.3, 10.5, T);
  let ap = mix(mix(a0, aPush, toPad), aG, push),
    aq = qslerp(qslerp(qa0, qaP, toPad), qaG, push);
  ap = mix(ap, add(aEnd, [0.05 * off, 0.25 * off, -0.2 * off]), catchK);
  aq = qslerp(aq, qaE, catchK);
  const a = float(ap, aq, e, Math.sin(T * 1.1));
  const onPad = smooth(0.8, 1.1, T) * (1 - smooth(1.45, 1.75, T));
  for (const [s, k] of [
    ['L', 1],
    ['R', -1],
  ]) {
    mixJ(a, LEGJ, s, onPad, () =>
      plant(a, s, add(PAD.at, qrot(qaP, [k * 0.14, 0.095, 0])), { foot: qaP, pole: qrot(qaP, [k * 0.2, 0, 1]) }),
    );
    const sw = gauss(T, 6.2, 0.5) * e;
    if (sw > 0.01) {
      a.rot['thigh' + s] = qslerp(a.rot['thigh' + s], legTo(s, [k * 0.15, -0.6, 0.8]), clamp(sw));
      a.rot['shin' + s] = qslerp(a.rot['shin' + s], knee(s, 30), clamp(sw));
    }
    const ext = gauss(T, 1.9, 0.35);
    if (ext > 0.01) {
      a.rot['thigh' + s] = qslerp(a.rot['thigh' + s], legTo(s, [k * 0.1, -1, 0.1]), ext);
      a.rot['shin' + s] = qslerp(a.rot['shin' + s], knee(s, 12), ext);
    }
  }
  twist(a, 15 * gs * catchK * (1 - off));
  hold(C, 'a', a, barHand, 'berth', BH.at, BH.dir, 1 - smooth(0.55, 0.9, T), 0.018, { flip: 1 });
  const aHold = 1 - smooth(5.0, 5.5, T);
  hold(C, 'a', a, gHand, 'sat', hA, hdir(sat), aHold, HR, { flip: 1 });
  const reachK = smooth(4.3, 5.3, T) * (1 - smooth(9.3, 9.8, T));
  if (reachK > 0) {
    const sh = solve(a).joint['arm' + barHand].pos,
      d = sub(holdAt, sh),
      far = len(d) > 0.62;
    const n0 = C.length;
    hold(C, 'a', a, barHand, 'hold', far ? mad(sh, norm(d), 0.6) : holdAt, L.hold.dir, reachK, 0.018, { flip: 1 });
    if (far) C.length = n0;
  }
  const steady = smooth(6.6, 7.2, T) * (1 - smooth(8.6, 9.1, T));
  if (steady > 0) {
    const sh = solve(a).joint['arm' + gHand].pos,
      d = sub(hA, sh);
    if (len(d) < 0.8) hold(C, 'a', a, gHand, 'sat', hA, hdir(sat), steady * smooth(0.8, 0.6, len(d)), HR);
  }
  look(a, T > 4.2 && T < 5.3 ? holdAt : sat.pos);
  const toMeet = sub(MEET, L.feet.at),
    toSeat = sub(SEATED, L.feet.at);
  const face = norm(mix(norm(toMeet), norm(add(toSeat, [0, 0, 0.2])), smooth(6.0, 7.8, T)));
  const give = smooth(4.8, 6.3, T) * (1 - smooth(6.5, 8, T)),
    press = smooth(6.5, 8.6, T) * (1 - smooth(9.3, 10, T));
  const k = 0.6 + 0.4 * e,
    fh = norm(perp(face, feetUp));
  const shift = add(mul(fh, 0.27 - 0.12 * give * k + 0.12 * press), [0, 0, 0.12 * press]);
  const b = standB(
    face,
    10 + 4 * (1 - give) * smooth(3.5, 4.8, T) + 14 * press * k - 8 * smooth(9.4, 10, T),
    shift,
    0.88 - 0.05 * press,
  );
  twist(b, 12 * (1 - smooth(4, 5, T)), 8 * press);
  const bHold = smooth(4.3, 4.9, T) * (1 - smooth(8.7, 9.2, T));
  hold(C, 'b', b, 'L', 'sat', hB, hdir(sat), bHold, HR, { flip: 1 });
  const lev = smooth(8.6, 9.0, T) * (1 - smooth(9.6, 10, T)),
    lv = smooth(9.0, 9.5, T);
  if (lev <= 0)
    hold(C, 'b', b, 'R', 'sat', onSat(sat, [KB * 0.32, -0.08, 0.15]), null, bHold * (1 - smooth(8.2, 8.6, T)));
  else hold(C, 'b', b, 'R', 'lever', LV.at(lv), LV.ax, lev, 0.018, { flip: 1 });
  look(b, sat.pos);
  sat.tether = T < 4.9 ? 'a' : T < 5.6 ? ['a', 'b'] : T < 9.4 ? 'b' : null;
  return { a, b, sat, deployer: { slide: 0, clamp: smooth(9.1, 9.6, T), lever: lv }, contacts: C };
}
export const EVENTS = [
  { shot: 'work', t0: 0, dur: 0.7, who: 'a', what: 'draws the satellite out of its berth' },
  { shot: 'work', t0: 0.7, dur: 0.8, who: 'a', what: 'pushes off the pad' },
  { shot: 'work', t0: 1.5, dur: 3.3, who: 'a', what: 'glides down the bay' },
  { shot: 'work', t0: 4.8, dur: 1.5, who: 'b', what: 'takes the satellite' },
  { shot: 'work2', t0: 1.3, dur: 2.5, who: 'b', what: 'seats the satellite' },
  { shot: 'work2', t0: 3.8, dur: 1.2, who: 'b', what: 'throws the lever and the clamps close' },
];
