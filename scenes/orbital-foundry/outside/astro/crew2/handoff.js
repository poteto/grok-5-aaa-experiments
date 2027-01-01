//
//
//
//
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
  dist,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  smoother,
  reject,
  qaxis,
  qmul,
  qinv,
  qrot,
  qslerp,
  qlook,
  qlog,
  qexp,
  qfromto,
  xf,
  xinv,
  mat,
  D2R,
} from '../math.js';
import { DIM, fromCom, ik2 } from '../rig.js';
import { perform } from '../motion.js';
import { repair } from './repair.js';
import {
  Z3,
  sgn,
  turn,
  comFor,
  frameOf,
  shoulder,
  flow,
  keyed,
  plate,
  slot,
  braced,
  plateBoots,
  publish,
  RINGS,
  fitHold,
  loose,
  TOP_HANDLES,
  CATCH_HANDLE,
  unitSpec,
  freeLegs,
  gripAt,
  forearm,
  placed,
  wristOf,
  swingArm,
  turnPole,
  pace,
  glide,
  glideOut,
  course,
  wander,
} from './kit.js';

/*                                */
export const BEAT = { reach: 0.8, free: 1.3, touch: 2.4, release: 3.6, lean: 5.0, held: 5.6, end: 7 };

//
//
//
//
//
export const STAGE = {
  footYaw: -14,
  handle: 'splitR',
  rest: [0.108, 0.922, 0.876],
  dir: [-0.092, 0.443, 0.892],
  unit: [119.397, -44.919, 29.563],
  spin: [-3.072, 4.134, 0.386],
  tip: [-6.129, 9.529, -3.955],
  b0: [0.754, -0.708, -0.114, 0.081, 0.491, 0.144],
  b1: [0.754, -0.598, 0.231, -0.123, 0.707, 0.298],
  b2: [0.754, -0.602, -0.301, 0.164, 0.544, 0.243],
  gripX: 6.596,
  a0: [33.384, 4.417, -93.697],
  off: [-0.162, 0.416, 0.325],
  a1: [27.917, 1.581, -88.783],
  off1: [-0.29, 0.298, 0.384],
  hold: [0.422, 0.387, 0.393],
  a2: [-5, 4, 4],
  drift: [1, 0.1, -0.1],
  camAz: 62,
  camEl: 6,
  camDist: 3.1,
  fov: 45.5,
  roll: 0,
  cx: 0.05,
  cy: 0.16,
  back: 0.33,
  camAz1: -27,
  camEl1: -5,
  cx1: -0.45,
  cy1: 0.52,
  mid: [6.751537010137657, 2.2815392649596173, 4.731098466096867],
  sun: [-0.866, 0.235, 0.441],
  frame: [0.0, 0.12, 0.3],
  aim: [0.0, 0.12],
  frame1: [0.25, 0.08, 0.2],
  aim1: [0.06, 0.05],
  frameT: 1.5,
  swing: 0.4,
};

//
const [TL, TR] = TOP_HANDLES,
  SD = CATCH_HANDLE;
export const GRIPS = { top: [TL, TL, TR], side: [SD, TL, TR], splitR: [TR, SD, TL] };
const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const blend = (a, b, w) => a.map((v, i) => lerp(v, b[i], w));
const beyond = (a, b, w) => qmul(qexp(mul(qlog(qmul(b, qinv(a))), w)), a);
const rotv = (v) => {
  const a = len(v);
  return { ax: a > 1e-6 ? mul(v, 1 / a) : [0, 1, 0], a: a * D2R };
};

/*                                                    */
export function staging(G, E = 1, over = {}) {
  const o = { ...STAGE, ...over };
  const S = plate(G, o.footYaw),
    SL = slot(G),
    af = G.rails.aft;
  const N = SL.out,
    D = SL.left,
    X = [1, 0, 0];
  const V = (v) => add(add(mul(X, v[0]), mul(N, v[1])), mul(D, v[2]));
  const at = (v) => add(SL.p, V(v));
  const head = (az, el = 0) => {
    const a = az * D2R,
      e = el * D2R;
    return V([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]);
  };
  const turned = (q, u) =>
    qmul(q, qmul(qaxis([0, 1, 0], u[0] * D2R), qmul(qaxis([1, 0, 0], u[1] * D2R), qaxis([0, 0, 1], u[2] * D2R))));
  const attA = (a) => {
    const sp = head(a[0], a[1]);
    return qlook(turn(norm(reject(N, sp)), sp, a[2] * D2R), sp);
  };
  const k = pace(E, 1, 0.25 / 0.32);
  const { touch: tC, release: tR, held: tH, lean: tL, end: END } = BEAT;
  //
  //
  const vPk = 0.32 * k,
    vC = 0.15 * k;
  const carry = course([
    [0.3, 0],
    [1.25, vPk],
    [2.0, vC * 1.2],
    [tC, vC],
    [tR, 0],
  ]);
  const dir = norm(V(o.dir)),
    pRest = at(o.rest),
    sAll = carry.s(tR);
  const along = (t) => mad(pRest, dir, carry.s(Math.max(t, 0)) - sAll);
  const qRest = turned(SL.q, o.unit);
  const sp = rotv(V(o.spin)),
    tp = rotv(V(o.tip));
  //
  const spinC = course([
      [0.3, 0],
      [1.4, 1],
      [tC, 1],
      [tR + 0.2, 0],
    ]),
    spinAll = spinC.s(tR + 0.2);
  const qCarry = (t) => qmul(qaxis(sp.ax, -sp.a * k * (1 - spinC.s(Math.max(t, 0)) / spinAll)), qRest);
  //
  const [gA, ...gB] = GRIPS[o.handle] || GRIPS.side,
    piv = gA.point;
  const gAx = norm(sub(af.b, af.a)),
    onRail = (x) => mad(af.a, gAx, (x - af.a[0]) / gAx[0]);
  const grip = onRail(o.gripX),
    shR = shoulder(1);
  const qA0 = attA(o.a0),
    qA1f = attA(o.a1),
    qA1 = beyond(qA0, qA1f, k);
  const r0 = V(o.off),
    r1 = mix(r0, V(o.off1), k);
  const bodyAt = (q, r) => fromCom(q, comFor(q, shR, add(grip, r)));
  const TA0 = bodyAt(qA0, r0),
    TA1 = bodyAt(qA1, r1),
    TA1f = bodyAt(qA1f, V(o.off1));
  const U1 = { q: qRest, p: pRest },
    h1 = xf(U1, piv);
  //
  const qInF = qmul(qaxis(tp.ax, tp.a), qRest),
    hInF = xf(TA1f, o.hold);
  const qIn = qslerp(qRest, qInF, k),
    hIn = mix(h1, hInF, k);
  const U2 = { q: qIn, p: sub(hIn, qrot(qIn, piv)) };
  //
  const dq2 = mul(qlog(qmul(attA(plus(o.a1, o.a2)), qinv(qA1f))), k);
  const dDir = norm(V(o.drift)),
    dLen = (o.lean ?? 0.13) * k;
  const leanW = (t) => glide(tL, END + 0.6, t) / glide(tL, END + 0.6, END);
  const endAt = (t) => {
    const w = leanW(t),
      q = qmul(qexp(mul(dq2, w)), qA1);
    return { q, c: comFor(q, shR, mad(add(grip, r1), dDir, dLen * w)) };
  };
  //
  const pose = (a) => braced(S, { leg: a[0], lean: a[1], side: a[2], pitch: a[3], yaw: a[4], roll: a[5] });
  const b0 = blend(o.b1, o.b0, k),
    b2 = blend(o.b1, o.b2, pace(E, 1, 0.75));
  return {
    o,
    S,
    SL,
    N,
    D,
    X,
    V,
    at,
    head,
    attA,
    k,
    tC,
    tR,
    tH,
    tL,
    END,
    carry,
    vPk,
    dir,
    pRest,
    along,
    qRest,
    qCarry,
    gA,
    gB,
    piv,
    gAx,
    onRail,
    grip,
    qA0,
    qA1,
    r0,
    r1,
    bodyAt,
    TA0,
    TA1,
    U0: { q: qCarry(0), p: along(0) },
    UC: { q: qCarry(tC), p: along(tC) },
    U1,
    h1,
    U2,
    hIn,
    qIn,
    dDir,
    dLen,
    leanW,
    endAt,
    pose,
    b0,
    b2,
    sAll,
  };
}

/*                                                                          */
export function cameraOf(st) {
  const { o, N, head, END } = st;
  const view = (az, el, d, tg, cx = 0, cy = 0) => {
    const look = head(az, -el),
      up = cross(norm(cross(look, N)), look),
      right = cross(look, up);
    const t = mad(mad(tg, right, cx), up, cy);
    return { position: mad(t, look, -d), target: t, up, fov: o.fov };
  };
  const c0 = view(o.camAz, o.camEl, o.camDist, o.mid, o.cx, o.cy);
  const c1 = view(o.camAz + o.camAz1, o.camEl + o.camEl1, o.camDist * (1 + o.back), o.mid, o.cx1, o.cy1);
  //
  const f0 = o.frame || Z3,
    f1 = o.frame1 || f0,
    m0 = o.aim || [0, 0],
    m1 = o.aim1 || m0;
  return (t) => {
    const w = (o.swing ?? 0.5) * glide(3, END, t),
      d = 1 + 0.03 * (1 - smooth(0, 3, t)),
      e = glide(o.frameT ?? 2.5, END, t);
    const az = o.camAz + o.camAz1 * w,
      el = o.camEl + o.camEl1 * w;
    const tg = mix(c0.target, c1.target, w),
      b = mul(head(az, -el), -lerp(o.camDist * d, o.camDist * (1 + o.back), w));
    const up = view(az, el, 1, tg).up,
      look = norm(mul(b, -1)),
      rt = norm(cross(look, up));
    const f = mix(f0, f1, e),
      m = [lerp(m0[0], m1[0], e), lerp(m0[1], m1[1], e)];
    const sh = add(add(mul(rt, f[0]), mul(up, f[1])), mul(look, -f[2]));
    return { position: add(add(tg, b), sh), target: mad(mad(add(tg, sh), rt, m[0]), up, m[1]), up, fov: o.fov };
  };
}

export function handoff(G, E = 1, cfg = {}) {
  E = cfg.energy ?? E ?? 1;
  const st = staging(G, E, cfg.stage || {});
  const {
    o,
    S,
    N,
    X,
    V,
    k,
    tC,
    tR,
    tH,
    tL,
    END,
    carry,
    dir,
    along,
    qCarry,
    gA,
    gB,
    piv,
    gAx,
    onRail,
    grip,
    qA0,
    qA1,
    r0,
    r1,
    TA0,
    TA1,
    U1,
    h1,
    U2,
    hIn,
    qIn,
    endAt,
    pose,
    b0,
    b2,
  } = st;
  const size = G.L.bag?.size || [0.7, 0.5, 0.42];
  const nAt = (p) => norm([0, p[1], p[2]]);
  const camAt = cameraOf(st);
  const r3 = (v) => v.map((x) => +x.toFixed(3));
  const proposedCamera = {
    ease: 'linear',
    keys: Array.from({ length: 29 }, (_, i) => {
      const t = (i * END) / 28,
        c = camAt(t);
      return { t, position: r3(c.position), target: r3(c.target), up: r3(c.up), fov: c.fov };
    }),
  };
  const proposedSun = o.sun;
  const info = { camAt, speed: st.vPk, carried: st.sAll };
  if (cfg.dry) return { ...st, info, proposedCamera, proposedSun };
  //
  //
  const goB = (t) => glideOut(0.05, tR + 0.3, t, 0.7);
  const backB = (t) => glide(tR, END + 0.5, t);
  const sway = o.swayB || [0, 0.012, 0.015, 0.02, 0.03, 0.015];
  const arrB = (t) => {
    const a = blend(blend(b0, o.b1, goB(t)), b2, backB(t));
    return a.map((v, i) => v + sway[i] * k * wander(t, i, 0.8));
  };
  const trB = keyed((t) => pose(arrB(t)), -0.5, END + 0.2),
    TB = frameOf(trB);
  //
  const shR = shoulder(1);
  //
  const wq = mul(qlog(qmul(st.attA(plus(o.a0, o.wait || [5, 1, -4])), qinv(qA0))), k),
    wr = mul(V(o.waitOff || [-0.03, 0.02, 0.05]), k);
  const waitW = (t) => 1 - glide(-1.5, tC + 0.3, t);
  //
  const g0 = o.give0 ?? 0.2,
    giveW = (t) => g0 * glide(tC - 0.1, tR + 0.4, t) + (1 - g0) * glide(tR - 0.3, tH + 0.3, t);
  const swingW = (t) => glide(tC + 0.2, tH + 0.4, t);
  const poseA = (t) => {
    const e = endAt(t),
      w = waitW(t);
    const q = qmul(qmul(e.q, qinv(qA1)), qmul(qexp(mul(wq, w)), qslerp(qA0, qA1, swingW(t))));
    return { q, c: comFor(q, shR, mad(add(grip, mad(mix(r0, r1, giveW(t)), wr, w)), st.dDir, st.dLen * st.leanW(t))) };
  };
  const trA = keyed(poseA, -0.5, END + 0.2, true),
    TA = frameOf(trA);
  //
  //
  const inLen = dist(U1.p, U2.p),
    tIn = tR + (o.inDelay ?? 0),
    dIn = tH + (o.inOver ?? 0.2) - tIn,
    rise = 0.75,
    fall = 1.15;
  const vIn = 1 / (dIn - (rise + fall) / 2);
  const inC = course([
    [tIn, 0],
    [tIn + rise, vIn],
    [tIn + dIn - fall, vIn],
    [tIn + dIn, 0],
  ]);
  const tipC = course([
      [tIn, 0],
      [tIn + 0.8, 1],
      [tIn + 1.2, 1],
      [tH + 0.4, 0],
    ]),
    tipAll = tipC.s(tH + 0.4);
  const bow = mul(V(o.bow || Z3), k);
  const I1 = xinv(TA1);
  const bagT = (t) => {
    if (t <= tIn) return { p: along(t), q: qCarry(t) };
    const w = inC.s(t),
      q = qslerp(U1.q, qIn, tipC.s(t) / tipAll);
    //
    const p = mad(mix(U1.p, U2.p, w), bow, Math.sin(Math.PI * w) ** 2);
    if (t <= tL) return { p, q };
    //
    const e = endAt(t),
      F = fromCom(e.q, e.c),
      dq = qmul(F.q, I1.q);
    return { q: qmul(dq, q), p: xf(F, xf(I1, p)) };
  };
  //
  const onBag = (g) => (t) => {
    const b = bagT(t);
    return { p: xf(b, g.point), axis: qrot(b.q, g.axis), q: b.q, out: qrot(b.q, g.up) };
  };
  const gN = nAt(grip);
  const cA = [
    {
      hand: 1,
      t0: -9,
      t1: 99,
      p: grip,
      axis: gAx,
      out: gN,
      hold: 'rail',
      on: 'aft',
      slip: 40,
      rollSpan: 60,
      eye: camAt(2).position,
      pole: o.poleR || [-0.6, -1, 0],
      strain: (t) => 0.3 + 0.3 * glide(tC, tR, t) * (1 - 0.6 * glide(tH - 0.5, tH + 0.5, t)),
    },
  ];
  const cB = [{ hand: 2, t0: -9, t1: 99, p: S.base }];
  const pb = o.poleB || [1, -0.8, 0];
  //
  const offB = [0, 1].map((s) => (gB[s] === gA ? (o.early ?? BEAT.free) : s ? tR : tR - (o.stagger ?? 0.15)));
  const fB = [0, 1].map((s) =>
    fitHold(s, -9, offB[s], onBag(gB[s]), TB, {
      hold: 'strap',
      on: 'cargo',
      slip: 0.6,
      extra: { release: o.relB ?? 0.6, strain: (t) => 0.25 + (0.35 * carry.v(t)) / st.vPk },
      solve: { room: 1, slip: 40, pole: [sgn(s) * pb[0], pb[1], pb[2]] },
    }),
  );
  if (!o.outB) for (const f of fB) delete f.contact.out;
  //
  const meet = (g) => {
    const f = onBag(g),
      e = f(tC),
      v = mul(sub(f(tC + 0.01).p, f(tC - 0.01).p), 50),
      tau = 0.4;
    return (t) => (t >= tC ? f(t) : { ...e, p: mad(e.p, v, -tau * (1 - Math.exp(-(tC - t) / tau))) });
  };
  const tReach = pace(E, o.reachT ?? 1.6, 1.9);
  const fA = fitHold(0, tC, 99, meet(gA), TA, {
    hold: 'strap',
    on: 'cargo',
    slip: 0.4,
    extra: {
      reach: tReach,
      close: 0.3,
      strain: (t) => 0.2 + 0.4 * glide(tC, tC + 0.8, t) * (1 - 0.5 * glide(tH - 0.6, tH + 0.4, t)),
    },
    solve: {
      pole: o.poleA || [0.5, -0.8, 0.2],
      eye: camAt(3.2).position,
      show: o.showA ?? 4,
      rollSpan: o.rollA ?? 100,
      rollPull: 0.2,
      slip: 24,
      ...(o.solA || {}),
    },
  });
  if (o.noOut) delete fA.contact.out;
  cB.push(...fB.map((f) => f.contact));
  cA.push(fA.contact);
  //
  //
  const LG = o.legs || {
    wait: [
      [42, 62, 0, 8],
      [24, 34, 3, 8],
    ],
    take: [
      [48, 68, 1, 10],
      [29, 40, 4, 10],
    ],
    in: [
      [38, 56, 0, 8],
      [21, 30, 3, 8],
    ],
    end: [
      [45, 64, 1, 10],
      [27, 38, 4, 10],
    ],
  };
  const amp = pace(E, 1, 0.75);
  const legKeys = [0, 1].map((s) => {
    const d = s * 0.35,
      sc = (n) => blend(LG.wait[s], LG[n][s], amp);
    return flow([
      [-1.5, plus(LG.wait[s], [-6, -8, -1, 0], amp)],
      [1.2 + d, LG.wait[s]],
      [tC + 0.9 + d, sc('take')],
      [tH - 0.3 + d, sc('in')],
      [END + 1.0 + d, sc('end')],
    ]);
  });
  const pelA = (t) => [
    -0.14 - 0.06 * amp * glide(tC, tR + 0.4, t) + 0.07 * amp * glide(tR + 0.6, tH + 0.6, t),
    (o.pelY ?? 0.12) * amp * (glide(tC + 0.2, tH, t) - 0.5),
    0.04 * amp * wander(t, 7, 0.7),
  ];
  const legsA = freeLegs(trA, {
    pose: (s, t) => legKeys[s](t),
    pelvis: pelA,
    E: 0.5,
    hullR: G.R,
    clear: o.bootClear ?? 0.26,
    k: o.legK ?? 5,
    gain: o.legGain ?? 1.8,
    max: 0.22,
  });
  //
  const shA = shoulder(0);
  const segGap = (a, b) => {
    const d = sub(b, a),
      u = clamp(-dot(a, d) / (dot(d, d) || 1));
    return len(mad(a, d, u));
  };
  const visorGap = (t, el, wr) => {
    const F = TA(t),
      v = xf(F, [0, 0.72, 0.13]),
      eye = norm(sub(camAt(t).position, v));
    const P = (p) => reject(sub(xf(F, p), v), eye),
      a = P(shA),
      b = P(el),
      c = P(wr),
      tip = P(mad(wr, norm(sub(wr, el)), 0.12));
    return Math.min(segGap(mix(a, b, 0.5), b), segGap(b, c), segGap(c, tip));
  };
  const bodyA = { contacts: cA, energy: 0.5, hullR: G.R, clear: 0.24, pelvis: pelA, feet: legsA.feet };
  //
  const cL = fA.contact;
  let pick = null;
  for (const pl of o.poleA
    ? [o.poleA]
    : [
        [0.5, -0.8, 0.2],
        [0.9, -0.2, 0.3],
        [0.2, -0.8, 0.6],
        [0.8, 0.4, 0.3],
        [0.9, -0.3, -0.4],
      ]) {
    const c = { ...cL, pole: pl };
    perform(trA, { ...bodyA, contacts: [c] });
    if (!c.G) break;
    let gap = 9;
    for (let t = tC; t <= END; t += 0.5) {
      const g = c.G[Math.min(c.G.length - 1, Math.round((t - tC) * 120))],
        K = forearm(0, g.w, g.pole).k;
      gap = Math.min(gap, visorGap(t, K.mid, K.end));
    }
    const cost = c.sol.cost + 150 * Math.max(0, 0.28 - gap) + 40 * Math.max(0, c.sol.peak - 0.85);
    if (!pick || cost < pick.cost) pick = { cost, pl, c, gap };
  }
  if (pick) cL.pole = pick.pl;
  info.visorGap = pick?.gap;
  const g0A = pick?.c.G[0],
    meetA = meet(gA);
  const heldAt = (t) => {
    const F = TA(t),
      I = xinv(F),
      q = qmul(I.q, g0A.q);
    return sub(xf(I, g0A.p), qrot(q, pick.c.sol.seat.at));
  };
  const rest0 = o.restA || [0.12, 0.24, 0.42],
    poleRest = o.poleRest || [0.2, -1, 0.3];
  //
  const rest = g0A
    ? mix(rest0, g0A.w, clamp(1 - ((o.reachMax ?? 0.4) * pace(E, 1, 0.62)) / dist(rest0, g0A.w)))
    : rest0;
  const restAt = (t) =>
    add(rest, [
      0.015 * wander(t, 1, 1.1),
      0.02 * wander(t, 2, 1.0) + 0.015 * glide(-0.5, 2.4, t),
      0.01 * glide(-0.5, 2.4, t),
    ]);
  const t0A = tC - tReach,
    tHand = 0.5;
  cL.reach = tHand;
  let via = Z3,
    angA = { flex: 0, dev: 3, pron: 25 };
  //
  const easeA = (t) => {
    const u = clamp((t - t0A) / tReach);
    return 0.5 - 0.5 * Math.cos(Math.PI * u);
  };
  const hEnd = g0A ? heldAt(tC) : Z3,
    vEnd = g0A ? mul(qrot(qinv(TA(tC).q), sub(meetA(tC + 0.05).p, meetA(tC).p)), 8 * tReach) : Z3;
  const reachAt = (t, v = via) => {
    const u = clamp((t - t0A) / tReach),
      e = easeA(t),
      r = restAt(t);
    return mad(mad(mix(r, hEnd, e), vEnd, u * u * (u - 1)), v, 8 * (e * (1 - e)) ** 2);
  };
  if (g0A) {
    angA = wristOf(0, g0A.w, g0A.pole, g0A.lq);
    let bc = 1e9;
    for (const v of [
      Z3,
      [0, -0.05, 0.02],
      [0.05, 0, 0.02],
      [0, 0.04, 0.03],
      [0.04, 0.04, 0.02],
      [-0.03, -0.04, 0.04],
    ]) {
      let c = len(v) * 60;
      for (let t = t0A + 0.2; t < tC; t += 0.2) {
        const e = easeA(t),
          w = reachAt(t, v),
          K = forearm(0, w, turnPole(0, w, poleRest, g0A.pole, e)).k;
        c +=
          60 * Math.max(0, 0.26 - visorGap(t, K.mid, K.end)) +
          60 * Math.max(0, 0.3 - K.end[2]) * (K.end[0] < 0.25 ? 1 : 0);
      }
      if (c < bc) {
        bc = c;
        via = v;
      }
    }
  }
  //
  const outA = cL.out;
  delete cL.sol;
  Object.defineProperty(cL, 'out', { configurable: true, enumerable: true, get: () => (cL.sol ? Z3 : outA) });
  const A = perform(trA, {
    ...bodyA,
    free: (s, t) => {
      if (s === 1) return loose(s, [-0.36, 0.22, 0.32]);
      if (!g0A) return loose(s, rest, { grip: 0.35, pron: 15 });
      const tt = Math.min(t, tC),
        e = easeA(tt),
        w = reachAt(tt),
        r = glide(t0A - 0.3, tC, tt);
      //
      const m = smoother(tC - tHand, tC, tt),
        tgt = heldAt(tt),
        fw = m <= 0 ? w : mad(tgt, sub(w, tgt), 1 / Math.max(0.02, 1 - m));
      return placed(s, fw, turnPole(0, w, poleRest, g0A.pole, e), {
        grip: lerp(0.38, 0.15, r),
        pron: lerp(20, angA.pron, e),
        flex: lerp(10, angA.flex, e),
        dev: lerp(3, angA.dev, e),
      });
    },
  });
  //
  A.gloves = { act: { fist: true, show: o.fistShow ?? 24, strain: 0.6, carry: 'strap', live: 0.5 } };
  //
  //
  //
  //
  const half = size.map((v) => v / 2);
  const gapOf = (p, I) => {
    const l = xf(I, p),
      d = l.map((v, i) => Math.abs(v) - half[i]),
      m = Math.max(...d);
    return m < 0 ? m : Math.hypot(...d.map((v) => Math.max(v, 0)));
  };
  //
  const inTrunk = (p) => {
    if (p[1] < -0.15 || p[1] > 0.6) return Math.max(0, 0.24 - dist(p, DIM.head));
    return Math.max(0, (1 - Math.hypot(p[0] / 0.3, (p[2] - 0.02) / 0.3)) * 0.3);
  };
  const restB = o.restB || [
    [0.26, 0.3, 0.38],
    [-0.38, 0.1, 0.28],
  ];
  const feetB = plateBoots(S, o.splayB ?? 0.25),
    pelB = (t) => pose(arrB(t)).pel;
  //
  perform(trB, { contacts: cB, energy: 0.5, feet: feetB, pelvis: pelB });
  const swing = (sh, a, b, e) => {
    const A = sub(a, sh),
      B = sub(b, sh),
      la = len(A),
      lb = len(B),
      na = mul(A, 1 / la);
    return mad(sh, qrot(qslerp([0, 0, 0, 1], qfromto(na, mul(B, 1 / lb)), e), na), lerp(la, lb, e));
  };
  const armAt = (s, w, pole) => ik2(shoulder(s), w, DIM.upper, DIM.fore, pole, 0.12);
  const planned = [];
  const pathB = [0, 1].map((s) => {
    const t0 = offB[s],
      U = bagT(t0),
      g = gB[s],
      F = TB(t0),
      IF = xinv(F),
      shL = shoulder(s),
      sg = sgn(s),
      c = fB[s].contact;
    const g1 = c.G?.[c.G.length - 1];
    const w0 = g1 ? g1.w : xf(IF, mad(xf(U, g.point), norm(sub(xf(F, shL), xf(U, g.point))), 0.09));
    const pole0 = norm(g1 ? g1.pole : [sg, -0.8, 0]);
    const p = xf(F, w0),
      up = qrot(U.q, g.up),
      back = mul(dir, -1),
      own = qrot(F.q, [sg, 0, 0]),
      fwd = qrot(F.q, [0, 0, 1]),
      home = norm(sub(xf(F, shL), p));
    const early = t0 < tC,
      dur = Math.min(early ? 2.4 : 2.8, Math.max(1.6, END - t0 - 0.5)) + pace(E, 0, 0.6);
    const liftT = (early ? 1.3 : 1.5) * pace(E, 1, 1.3),
      lift = (o.liftB ?? (early ? 0.26 : 0.16)) * pace(E, 1, 0.8),
      vB = pace(E, 0.2, 0.11);
    const lifts = [
      [1, 0.2, 0, 0.2, 0],
      [1, 0.6, 0.3, 0.3, 0],
      [0.8, 1, 0, 0.5, 0],
      [0.6, 0.8, 0.6, 0.2, 0.3],
      [1, 0.3, 0, 0, 0.8],
      [0.5, 0.5, 0.8, 0.6, 0.4],
      [0.6, 1, 0.8, 0, 0],
    ].map(([a, b, cc, d, e]) => {
      const l = xf(
        IF,
        mad(p, norm([up, back, own, home, fwd].reduce((v, q, i) => mad(v, q, [a, b, cc, d, e][i]), Z3)), lift),
      );
      return mad(shL, norm(sub(l, shL)), clamp(dist(l, shL), 0.38, 0.52));
    });
    const route = (off, goal, x) =>
      swing(
        shL,
        swing(shL, w0, off, glide(-0.2, liftT, x)),
        goal,
        glide(early ? 0.2 : 0.4, (early ? 0.2 : 0.4) + dur, x),
      );
    const poleAt = (pole, x) => norm(mix(pole0, pole, glide(0, 2.4, x)));
    const samples = [];
    for (let t = t0 + 0.3; t <= END + 0.01; t += t < t0 + 1.5 ? 0.3 : 0.5)
      samples.push({
        t,
        x: t - t0,
        F: TB(t),
        I: xinv(bagT(t)),
        hW: early ? [gripAt(A, 0, t), xf(A.sample(t).T, A.sample(t).P.arm[0].wr)].map((h) => xf(xinv(TB(t)), h)) : null,
        o2: planned[0]?.(t),
      });
    const poles = [
      [0.8, -0.7, -0.3],
      [1, -0.3, -0.2],
      [0.8, -0.5, 0.4],
      [0.4, -1, 0],
      [0.9, 0.2, 0.1],
      [0.5, 0.6, 0.3],
    ].map((q) => norm([sg * q[0], q[1], q[2]]));
    let best = { c: 1e9, off: lifts[0], goal: restB[s], pole: poles[0] };
    const goals = [];
    for (const x of [0.2, 0.28, 0.36, 0.44, 0.52])
      for (const y of [0.04, 0.12, 0.2, 0.28, 0.36, 0.44])
        for (const z of [0.22, 0.3, 0.38, 0.45]) {
          const goal = [sg * x, y, z],
            d = dist(goal, shL);
          if (d < 0.38 || d > 0.5) continue;
          goals.push({ goal, base: dist(goal, restB[s]) * 10 + Math.max(0, dist(w0, goal) - vB * dur) * 30 });
        }
    goals.sort((a, b) => a.base - b.base);
    const rate = (off, goal, base, pole) => {
      let cost = base + (1 - dot(pole, poles[0])) * 0.8 + (1 - dot(pole, pole0)) * 0.8;
      for (const q of samples) {
        if (cost >= best.c) return;
        const K = armAt(s, route(off, goal, q.x), poleAt(pole, q.x)),
          ramp = smooth(0.2, 1.1, q.x);
        const tip = mad(K.end, norm(sub(K.end, K.mid)), 0.1),
          tw = xf(q.F, tip);
        cost +=
          80 * Math.max(0, 0.08 + 0.1 * ramp - gapOf(tw, q.I)) +
          (early ? 25 * Math.max(0, 0.3 * smooth(0.4, 1.8, q.x) - gapOf(tw, q.I)) : 0);
        if (early)
          for (const h of q.hW)
            cost += 80 * Math.max(0, 0.26 - Math.min(dist(tip, h), dist(K.end, h), dist(mix(K.mid, K.end, 0.6), h)));
        for (const u of [0, 0.4, 0.8]) {
          const f = mix(K.mid, K.end, u);
          cost += 40 * Math.max(0, 0.1 * ramp - gapOf(xf(q.F, f), q.I)) + 60 * ramp * inTrunk(f);
        }
        const d1 = norm(sub(K.mid, shL));
        cost += 8 * ramp * (Math.max(0, -d1[0] * sg - 0.2) + Math.max(0, d1[1] - 0.2) + Math.max(0, -d1[2] - 0.3));
        if (q.o2)
          for (const f of [K.mid, mix(K.mid, K.end, 0.5), K.end, tip])
            for (const h of q.o2) cost += 40 * Math.max(0, 0.2 - dist(f, h));
      }
      if (cost < best.c) best = { c: cost, off, goal, pole };
    };
    for (const { goal, base } of goals) for (const off of lifts) for (const pole of poles) rate(off, goal, base, pole);
    const { off, goal, pole } = best;
    //
    const a0 = g1 ? wristOf(s, g1.w, g1.pole, g1.lq) : { flex: 5, dev: 3, pron: 30 };
    const a1 = { flex: lerp(a0.flex, 8, 0.7), dev: lerp(a0.dev, 3, 0.7), pron: a0.pron + clamp(30 - a0.pron, -35, 35) };
    const at = (t) => {
      const x = Math.max(0, t - t0),
        on = glide(0.5 + dur * 0.5, 0.5 + dur + 2.5, x),
        live = glide(0.5, 2.5, x);
      const w = add(route(off, goal, x), [
        sg * 0.015 * live * wander(t, s + 3),
        0.03 * on + 0.012 * live * wander(t, s + 5),
        0.02 * on,
      ]);
      const u = glide(0.1, 2.3, x);
      return {
        w,
        pole: poleAt(pole, x),
        a: glide(0.2, 0.5 + dur, x),
        ang: [lerp(a0.flex, a1.flex, u), lerp(a0.dev, a1.dev, u), lerp(a0.pron, a1.pron, u)],
      };
    };
    planned[s] = (t) => {
      const q = at(t),
        K = armAt(s, q.w, q.pole);
      return [mix(shL, K.mid, 0.6), K.mid, mix(K.mid, K.end, 0.5), K.end];
    };
    //
    const out0 = c.out;
    Object.defineProperty(c, 'out', { configurable: true, enumerable: true, get: () => (c.sol ? Z3 : out0) });
    delete c.sol;
    return at;
  });
  const B = perform(trB, {
    contacts: cB,
    energy: 0.5,
    feet: feetB,
    pelvis: pelB,
    free: (s, t) => {
      const { w, a, pole, ang } = pathB[s](t);
      return { ...loose(s, w, { grip: lerp(0.15, 0.38, a), pron: ang[2], pole }), ang, stiff: true };
    },
  });
  B.gloves = { act: { fist: true, show: 18, strain: 0.5, carry: 'strap', live: 0.5 } };
  //
  const anchor = onRail(o.anchorX ?? o.gripX - 0.45);
  let span = 0;
  for (let t = 0; t <= END; t += 0.1) span = Math.max(span, dist(anchor, xf(TA(t), RINGS.R)));
  const contacts = [
    {
      bag: 'cargo',
      type: 'cargo',
      kind: 'hold',
      who: 'B',
      hands: 'LR',
      t0: 0,
      t1: tR,
      keepFrame: true,
      spec: unitSpec(gA),
    },
    {
      bag: 'cargo',
      kind: 'catch',
      who: 'A',
      hands: 'L',
      against: 'hand',
      t: tC,
      again: null,
      follow: 0,
      exact: true,
      keepFrame: true,
    },
    {
      tether: 'A',
      local: true,
      anchor,
      side: -1,
      after: tC,
      taut: false,
      keep: true,
      length: +(span + (o.waistSlack ?? 0.25)).toFixed(2),
      slack: 0.3,
      bow: norm(V(o.tbow || [-0.6, 0.5, 0.4])),
      solve: { stop: null },
    },
    //
    { tether: 'A', from: 'cargo', off: true },
    { tether: 'A', off: true },
  ];
  publish(A);
  publish(B);
  const env = { end: END, unit: bagT, spec: unitSpec(gA) };
  if (G.shot && cfg.repair !== false) {
    repair(A, 'work-2', 'A', env);
    repair(B, 'work-2', 'B', env);
  }
  B.softContacts = contacts.filter((c) => c.who === 'B');
  A.softContacts = contacts.filter((c) => !B.softContacts.includes(c));
  B.footYaw = o.footYaw;
  Object.assign(info, { drawn: inLen, st });
  return {
    A,
    B,
    size,
    anchor,
    grip,
    rail: 'aft',
    props: [],
    softCfg: { equipment: false, tool: false },
    proposedCamera,
    proposedSun,
    footYaw: o.footYaw,
    beats: { ...BEAT },
    heading: { face: S.flat, deg: o.footYaw },
    handles: { B: gB, A: [gA] },
    info,
    bag: (t) => {
      const b = bagT(t);
      return {
        position: b.p,
        up: qrot(b.q, [0, 1, 0]),
        forward: qrot(b.q, [0, 0, 1]),
        squash: 0,
        matrix: mat(b.q, b.p),
        size,
        keepFrame: true,
      };
    },
    handoff: {
      t0: tC,
      t1: tR,
      touch: tC,
      release: tR,
      from: 'B',
      to: 'A',
      fromHands: 'LR',
      toHands: 'L',
      anchor,
      held: 'hand',
    },
    events: [
      { t: 0, dur: tC, who: 'B', what: 'carries the unit across to A' },
      { t: tC - tReach, dur: tReach, who: 'A', what: 'reaches for the handle' },
      { t: tC, dur: tR - tC, who: 'A', what: 'hand off: both hold the unit while it comes to rest' },
      { t: tR, dur: 2, who: 'B', what: 'lets go and brings the hands clear' },
      { t: tIn, dur: dIn, who: 'A', what: 'brings the unit in toward the chest' },
      { t: tR + 0.1, dur: END - tR - 0.1, who: 'B', what: 'settles back over the bay' },
      { t: tL, dur: END - tL, who: 'A', what: 'leans slowly toward the hatch' },
    ],
  };
}
