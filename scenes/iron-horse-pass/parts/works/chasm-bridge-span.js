//
import { MAT, SHAPE, CL, add, sub, mul, mad, dot, cross, nrm, mix, clamp, lerp, sstep, rng, UP } from './kit.js';
import { mark } from './greatframe.js';
import { faceOf, cell, runs, pick } from './chasm-bridge-frame.js';
import * as Tiers from './chasm-bridge-tiers.js';

const CHEAP = { shape: SHAPE.TIE };
const DOWN = [0, -1, 0];
const TONES = [1.08, 0.92, 1.0, 0.96, 1.04];

export function kitOf(K) {
  const { W, M } = K;
  const near = { cl: CL.MID, keep: K.KEEP2, shadow: false };
  const iron = (a, b, w, d, hint = UP, o = {}) =>
    W.beam(a, b, w, d, hint, { mat: MAT.IRON, shape: SHAPE.TIE, cast: 1, cl: CL.MAIN, s: K.s, seed: K.R(), ...o });
  const box = (c, A, N, l, h, w, o = {}) => iron(mad(c, A, -l / 2), mad(c, A, l / 2), h, w, N, o);
  const rod = (a, b, r, o = {}) => W.rod(a, b, r, { cl: CL.MAIN, s: K.s, seed: K.R(), ...o });
  const casting = (c, N, A, l, h, w, o = {}) => {
    const ax = nrm(cross(N, A));
    return W.part(SHAPE.CASTING, MAT.IRON, mad(mad(c, N, h / 2), ax, -l / 2), ax, N, l, h / 2, w / 2, {
      cl: CL.MAIN,
      cast: 1,
      s: K.s,
      seed: K.R(),
      ...o,
    });
  };
  const yoke = (c, ax, N0, ta, td, host, w = 0.18, o = near) => {
    const N = nrm(mad(N0, ax, -dot(N0, ax)));
    mark(host, mad(c, N, ta / 2), N);
    return W.part(SHAPE.TIE, MAT.IRON, mad(c, ax, -w / 2), ax, N, w, ta / 2 + 0.035, td / 2 + 0.035, {
      cl: CL.MAIN,
      cast: 1,
      s: host?.s ?? K.s,
      seed: K.R(),
      host: host || null,
      vis1: 1,
      still: 1,
      quiet: 1,
      ...o,
    });
  };
  const strap = (c, A, N, l, w, host, o = near) => {
    mark(host, c, N);
    return box(mad(c, N, 0.02), A, N, l, 0.05, w, { host: host || null, vis1: 1, still: 1, quiet: 1, ...o });
  };
  /*                                                                                             */
  const pack = (role, a, b, N0, ta, td, o = {}) => {
    const { real, nd: nd0, na: na0, gap = 0.06, ...q } = o;
    const nd = nd0 || Math.max(1, Math.round(td / 0.42)),
      na = na0 || Math.max(1, Math.round(ta / 0.4));
    if (!real || nd * na === 1)
      return M(role, a, b, ta, td, N0, { ...(nd * na > 1 ? { ply: [na, nd], gap } : {}), ...q });
    const ax = nrm(sub(b, a)),
      N = nrm(mad(N0, ax, -dot(N0, ax))),
      Dn = cross(ax, N);
    const wd = (td - (nd - 1) * gap) / nd,
      wa = Math.min(0.4, ta / na);
    const slide = (off, n) => (n && Math.abs(dot(ax, n)) > 0.3 ? -dot(off, n) / dot(ax, n) : 0);
    const g0 = q.gain ?? 1;
    let face = null;
    for (let j = 0; j < nd; j++) {
      const off = add(mul(N, ta / 2 - wa / 2), mul(Dn, (j - (nd - 1) / 2) * (wd + gap)));
      const m = M(role, mad(add(a, off), ax, slide(off, q.cut0)), mad(add(b, off), ax, slide(off, q.cut1)), wa, wd, N, {
        ...q,
        skip: j ? 1 : q.skip,
        gain: g0 * TONES[j % 5],
      });
      face ||= m;
    }
    if (ta - wa > 0.1) {
      const off = mul(N, -wa / 2);
      M(
        role,
        mad(add(a, off), ax, slide(off, q.cut0)),
        mad(add(b, off), ax, slide(off, q.cut1)),
        ta - wa - 0.02,
        td - 0.06,
        N,
        { ...q, ...CHEAP, skip: 1, inner: 1, ply: [Math.max(1, na - 1), nd], gap, gain: g0 * 0.8 },
      );
    }
    return face;
  };
  return { iron, box, rod, casting, yoke, strap, pack, near };
}

//
export function archOf({ s0, s1, inset, ys, yc, dc, ds, cc, cs, g0, g1, np, steep = 0, pw = 2 }) {
  const Ln = s1 - s0,
    half = Ln / 2 - inset,
    rise = yc - ys,
    mid = Ln / 2;
  const A = { s0, s1, Ln, half, rise, mid, ys, yc, np, inset, dc, ds };
  //
  const X = (u) => mid + u * half,
    Yc = (u) => yc - rise * Math.pow(Math.abs(u), pw);
  const slope = (u) => (-pw * rise * Math.sign(u) * Math.pow(Math.abs(u), pw - 1)) / half;
  A.nrm = (u) => {
    const m = slope(u) * (1 - steep * sstep(0.6, 1, Math.abs(u))),
      l = Math.hypot(1, m);
    return [-m / l, 1 / l];
  };
  A.tan = (u) => {
    const n = A.nrm(u);
    return [n[1], -n[0]];
  };
  A.depth = (u) => lerp(dc, ds, Math.pow(Math.abs(u), 1.5));
  A.cd = (u) => lerp(cc, cs, Math.abs(u) ** 1.3);
  //
  A.at = (u, r = 0) => {
    const n = A.nrm(u);
    return [X(u) + n[0] * r, Yc(u) + n[1] * r];
  };
  A.ext = (u) => A.at(u, A.depth(u) / 2);
  A.int = (u) => A.at(u, -A.depth(u) / 2);
  A.g = (y) => lerp(g0, g1, clamp((yc - y) / rise));
  A.g0 = g0;
  A.g1 = g1;
  const tab = [];
  for (let i = 0; i <= 200; i++) tab.push(A.ext(-1 + i / 100));
  A.extY = (x) => {
    if (x <= tab[0][0]) return tab[0][1];
    for (let i = 1; i < tab.length; i++)
      if (tab[i][0] >= x) return lerp(tab[i - 1][1], tab[i][1], (x - tab[i - 1][0]) / (tab[i][0] - tab[i - 1][0]));
    return tab[200][1];
  };
  //
  const acc = [0];
  for (let i = 1; i <= 200; i++) {
    const a = A.at(-1 + (i - 1) / 100),
      b = A.at(-1 + i / 100);
    acc.push(acc[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  A.arc = acc[200];
  A.uAt = (t) => {
    t = clamp(t, 0, acc[200]);
    let i = 1,
      j = 200;
    while (i < j) {
      const m = (i + j) >> 1;
      if (acc[m] < t) i = m + 1;
      else j = m;
    }
    return -1 + (i - 1 + (t - acc[i - 1]) / (acc[i] - acc[i - 1])) / 100;
  };
  A.U = [];
  for (let j = 0; j <= np; j++) A.U.push(A.uAt((acc[200] * j) / np));
  A.U[0] = -1;
  A.U[np] = 1;
  //
  A.lo = A.at(-1, -ds / 2 - 0.4);
  A.hi = A.at(-1, ds / 2 + 0.4);
  return A;
}
const TS = 0.46;

/*                                                                                                        */
function seated(K, o) {
  let A = archOf(o);
  const want = A.hi[1] + 0.5 + TS;
  const k = Math.max(2, Math.round((K.CAP_BOT - want) / K.PITCH));
  const d = K.line(k) - want;
  A = archOf({ ...o, ys: o.ys + d });
  A.k0 = k;
  return A;
}

export function planMain(K) {
  const { T0, T1, D, CH } = K,
    Ln = T1 - T0;
  const TOP = K.STR_BOT - 0.4,
    k = Ln / 56;
  const BOT = TOP - (D.trussD ?? 3.9),
    trussD = TOP - BOT;
  const NB = Math.max(6, 2 * Math.round(Ln / 7));
  const TG = 2.9;
  const S = {
    kind: 'arch',
    form: 'arch',
    Ln,
    TOP,
    BOT,
    TG,
    NP: NB,
    pw: Ln / NB,
    CW: 1.0,
    CD: 0.8,
    seat: BOT - 0.5,
    depth: trussD,
  };
  const ys = (CH.spring ?? -40) + (D.springUp ?? 0);
  const dc = (D.dc ?? 4.5) * k,
    ds = (D.ds ?? 7.0) * k;
  const yc = D.crown ?? Math.min(BOT - dc / 2 - 0.1, (D.under ?? -11) + dc / 2);
  const o = {
    s0: T0,
    s1: T1,
    inset: 0,
    ys,
    yc,
    dc,
    ds,
    cc: 1.35 * k,
    cs: 1.85 * k,
    g0: TG,
    g1: 5.0,
    np: 2 * Math.round(Ln / (D.ribP ?? 4.3)),
    pw: D.pw ?? 2.2,
  };
  //
  for (let i = 0; i < 3; i++) o.inset += (D.edge ?? 0.6) - seated(K, o).lo[0];
  S.arch = seated(K, o);
  S.bear = { lo: S.arch.lo, hi: S.arch.hi, w: S.arch.g1 + 1.8, k0: S.arch.k0 };
  return S;
}

/*                                                                      */
export function planSecond(K, [s0, s1, d]) {
  const Ln = s1 - s0,
    TOP = K.STR_BOT - 0.4;
  const BOT = TOP - clamp(d || 5, 4.5, 6) - 1.6;
  const NB = Math.max(4, 2 * Math.round(Ln / 8));
  return { kind: 'truss', s0, s1, Ln, TOP, BOT, TG: 2.5, NP: NB, pw: Ln / NB, depth: TOP - BOT };
}

//
/*                                                                                     */
export function planGreatTower(K, seat, edge, dir, idx, o = {}) {
  const { D, CAP_BOT, line, PITCH, S: St } = K,
    S = o.S || K.span,
    sc = o.sc ?? 1;
  const [a, b, seatUp, hwSeat] = seat;
  const room = dir > 0 ? edge - a : b - edge;
  const F = K.frameAt(edge);
  const g = (t, l) => F.g(-dir * t, l);
  //
  const hi = S.bear?.hi,
    nb = o.nb ?? 3;
  //
  const tF0 = o.tF ?? clamp(-hi[0] * 0.3, 0.8, 1.6),
    tR0 = Math.max(room - 1.2, tF0 + nb * 3.3 * Math.max(sc, 0.9));
  const len = tR0 + 1.2;
  const gr = St.ground(F, -dir * 0, -dir * len, -hwSeat * 0.7, hwSeat * 0.7);
  const ground = clamp(gr.q(0.6), seatUp - 8, seatUp + 10);
  //
  const k0 = S.bear ? S.bear.k0 : Math.max(3, Math.floor((CAP_BOT - ground - 2.2) / PITCH));
  //
  let kMax = k0;
  while (S.bear && kMax < k0 + (o.steps ?? D.straddle ?? 7) && line(kMax + 1) - TS > ground + (D.plinth ?? 2.2)) kMax++;
  const straddle = !!S.bear && kMax > k0;
  const kf = [];
  for (let e = 0; e <= nb; e++) kf.push(kMax);
  //
  const A = S.arch,
    clear = (x) => {
      const xx = -x;
      return !A ? -1e9 : xx < A.hi[0] - 0.8 ? (straddle ? line(k0) - 0.2 : -1e9) : A.extY(xx) + 0.6;
    };
  const kk = kf[nb];
  const foot = line(kk),
    top = foot - TS,
    top0 = line(k0) - TS;
  const H = CAP_BOT - foot;
  const u0 = o.u0 ?? 3.6,
    uF = Math.min(hwSeat - 1.2, u0 + H * (o.bat ?? 0.18));
  const bat = (uF - u0) / H;
  const ub = (y) => {
    const d = clamp(CAP_BOT - y, 0, H + 10);
    return u0 + bat * d * (0.85 + (0.15 * d) / H);
  };
  const rakeR = o.rake ?? D.rakeR ?? 0.05;
  const tx = (e, y) => {
    const d = Math.max(0, CAP_BOT - y);
    return lerp(tF0, tR0 + rakeR * d, e / nb);
  };
  const X = (t) => edge - dir * t;
  const P = (t, l, y) => F.P(-dir * t, l, y + (K.Y(X(t)) - F.o[1]));
  const L = [CAP_BOT];
  for (let k = 1; k <= kk; k++) L.push(line(k));
  const rear = X(tR0);
  const stations = kf.map((_, e) => (e === 0 ? edge : X(tx(e, CAP_BOT)))).sort((p, q) => p - q);
  const t = {
    idx,
    edge,
    dir,
    F,
    g,
    len,
    nb,
    tx,
    X,
    P,
    ub,
    bat,
    u0,
    L,
    kf,
    k0,
    foot,
    base: top,
    top,
    top0,
    TS,
    H,
    ground,
    rear,
    stations,
    hwSeat,
    rakeR,
    S,
    sc,
    fine: o.fine ?? 1,
    tF0,
    clear,
    rw: A ? A.g1 + 1.0 : 0,
    straddle,
    core: A ? A.g1 + 1.7 : 0,
  };
  t.rec = {
    s0: Math.min(edge, rear),
    s1: Math.max(edge, rear),
    top: CAP_BOT,
    base: top,
    H,
    stories: kk,
    feet: [
      [Math.min(edge, rear), -ub(foot)],
      [Math.max(edge, rear), ub(foot)],
    ],
    kind: idx ? 'tower2' : 'tower',
  };
  return t;
}

/*                                                                     */
const sinkOf = (K, t, gr, most) => {
  const d = clamp(Math.min((t.top - gr.med - 1.6) * 0.8, t.top - gr.q(0.85) - 0.8), 0, K.D.sink ?? most);
  return d < 0.6 ? 0 : d;
};

/*                                            */
function footing(K, t) {
  const { S: St } = K,
    { F, dir, top, ground, ub, tx, nb } = t,
    U = (x) => -dir * x;
  St.seed('ft' + t.idx);
  const w = ub(top) + 1.0,
    t0 = tx(0, top) - 1.0,
    t1 = tx(nb, top) + 1.0;
  const tone = St.toneAt(t.P(4, w + 2, top - 2), K.D.pierTone ?? 0.8);
  const gr = St.ground(F, U(t0), U(t1), -w, w),
    bot = Math.max(top - 24, Math.min(gr.lo, ground) - 4);
  const lod = (e) => (e[1] > 0.5 || -dir * e[0] < -0.5 ? 1 : 0);
  const sink = (t.sink = sinkOf(K, t, gr, 2.2)),
    y = top - sink,
    i = 0.3;
  St.body(F, St.rect(U(t0), U(t1), -w, w, 0.6), top, top - 2.4, {
    batter: 0.06,
    cap: 0.55,
    course: 0.7,
    tone,
    lod,
    kind: 'tower-base',
    draw: { poly: St.round(U(t0 + i), U(t1 - i), -w + i, w - i, 1.0), top: y, bot: y - 1.6, batter: 0.12, course: 0.6 },
  });
  St.body(F, St.rect(U(t0 - 0.7), U(t1 + 0.7), -w - 0.7, w + 0.7, 0.8), top - 2.2, bot, {
    batter: 0.12,
    cap: 0.45,
    course: 0.9,
    tone: tone * 0.92,
    lod,
    kind: 'tower-plinth',
    head: top,
    maxLay: 8,
    draw: {
      poly: St.round(U(t0 - 0.2), U(t1 + 0.2), -w - 0.2, w + 0.2, 1.4),
      top: y - 1.4,
      bot: Math.min(bot, y - 4),
      batter: 0.2,
      head: y,
      cap: 0.3,
    },
  });
  const R = St.R();
  for (let i = 0; i < 12; i++) St.rubble(F, U(R.r(t0 - 2, t1 + 2)), w + 1.8 + R() * 3, R.r(0.6, 1.4), 0.65 * tone);
  //
  for (let i = 0; i < 14; i++)
    St.rubble(F, U(lerp(t0 - 1, t1 + 1, (i + R()) / 14)), w + 0.6 + R() * 1.6, R.r(0.8, 1.6), 0.6 * tone);
  for (let i = 0; i < 6; i++) St.rubble(F, U(t0 - 0.8 - R() * 1.2), R.r(-w, w), R.r(0.8, 1.5), 0.6 * tone);
}

/*
 */
function abutment(K, t) {
  const { S: St } = K,
    { F, dir, top, top0, ground, ub, tx, nb, kf, L, sc, S } = t;
  const U = (x) => -dir * x; //
  const R4 = (t0, t1, w, ch) => St.rect(U(t0), U(t1), -w, w, ch);
  St.seed('ab' + t.idx);
  const lo = [-S.bear.lo[0], S.bear.lo[1]],
    hi = [-S.bear.hi[0], S.bear.hi[1]]; //
  const m = 1.6 * sc;
  const tone = St.toneAt(t.P(4, ub(top) + 3, top - 3), K.D.pierTone ?? 0.8);
  const front = (e) => -dir * e[0] < -0.5,
    back = (e) => -dir * e[0] > 0.5;
  const lod = (e) => (e[1] < -0.5 ? 0 : !t.fine ? (e[1] > 0.9 ? 1 : 0) : e[1] > 0.9 || front(e) ? 2 : back(e) ? 0 : 1);
  const tf = lo[0] - 0.5 * sc;
  const tiers = [];
  for (let e = 0; e <= nb; e++) {
    const y = L[kf[e]] - TS,
      last = tiers[tiers.length - 1];
    if (last && last.k === kf[e]) {
      last.e1 = e;
      continue;
    }
    tiers.push({ k: kf[e], y, e0: e, e1: e });
  }
  tiers.forEach((q) => {
    q.t1 = tx(q.e1, q.y) + m;
    q.w = Math.max(S.bear.w, ub(q.y) + m);
  });
  const q0 = tiers[0];
  q0.t1 = Math.max(q0.t1, hi[0] + 1.5);
  for (let i = 1; i < tiers.length; i++) tiers[i].t1 = Math.max(tiers[i].t1, tiers[i - 1].t1 + 1.5);
  const tEnd = tiers[tiers.length - 1].t1,
    wEnd = tiers[tiers.length - 1].w;
  const gr = St.ground(F, U(tf), U(tEnd), -wEnd, wEnd);
  const bot = Math.max(top - 34, Math.min(gr.q(0.2), ground) - 6);
  const yS = Math.min(lo[1] - 1.6 * sc, q0.y - 3);
  const course = 0.9 * Math.max(sc, 0.8);
  //
  const prof = [
    [tf, yS - 0.5],
    [tf, lo[1] - 0.6 * sc],
    [lo[0], lo[1] - 0.05],
    [hi[0], hi[1]],
    [hi[0] + 0.4, q0.y],
    [q0.t1, q0.y],
    [q0.t1, yS - 0.5],
  ];
  St.wedge(
    F,
    prof.map((p) => [U(p[0]), p[1]]),
    -q0.w,
    q0.w,
    { tone: tone * 1.05, course, lod: t.fine ? 1 : 0, sides: t.fine ? 2 : 1, skip: (e) => e[1] > 0.95 },
  );
  //
  const fa = [hi[0] - lo[0], hi[1] - lo[1]],
    fl = Math.hypot(...fa),
    fd = [fa[0] / fl, fa[1] / fl];
  const A3 = nrm(add(mul(F.H, U(fd[0])), [0, fd[1], 0])),
    N3 = nrm(add(mul(F.H, U(-fd[1])), [0, fd[0], 0]));
  for (let v = -q0.w; v < q0.w - 0.5; v += 2.6) {
    const c = F.P(U((lo[0] + hi[0]) / 2), v + 1.3, (lo[1] + hi[1]) / 2 + 0.05);
    St.block(c, A3, F.R, N3, fl + 0.2, Math.min(2.6, q0.w - v), 0.7, {
      cap: 1,
      tone: tone * 1.05,
      s: t.X(3),
      head: c[1] + 3,
    });
  }
  St.solid(F, U(tf), U(q0.t1), q0.w, q0.y, yS, 'skewback');
  t.seatY = (x) => (x <= lo[0] ? lo[1] : x >= hi[0] ? q0.y : lerp(lo[1], hi[1], (x - lo[0]) / (hi[0] - lo[0])));
  let y = yS,
    w = q0.w + 0.6 * sc,
    f0 = tf - 0.3 * sc;
  const bat = 0.08;
  for (let i = 1; i < tiers.length; i++) {
    const q = tiers[i],
      p = tiers[i - 1];
    St.body(F, R4(p.t1 - 1, q.t1, q.w, 0.6), q.y, Math.min(y, q.y - 1) - 0.4, {
      batter: (e) => (front(e) ? 0 : bat),
      cap: 0.7 * sc,
      lip: 0.25,
      course,
      tone,
      lod: (e) => (front(e) ? 0 : lod(e)),
      kind: 'tower-step',
      head: q0.y,
    });
  }
  const yLow = Math.min(y, tiers[tiers.length - 1].y);
  const Hm = Math.max(3, yLow - ground);
  const yMid = yLow - clamp(Hm * 0.45, 2, 6);
  const wS = Math.max(w, wEnd + 0.4);
  if (y - yLow > 0.5)
    St.body(F, R4(f0, q0.t1 + 0.3, w, 1.0), y, yLow - 0.3, {
      batter: (e) => (front(e) ? 0.04 : bat),
      cap: 0.8 * sc,
      lip: 0.3,
      course,
      tone,
      lod,
      kind: 'tower-base',
      head: q0.y,
      long: 2.2,
    });
  const g1 = bat * Math.max(0, y - yLow);
  const w1 = Math.max(wS, w + g1) + 0.6 * sc,
    f1 = f0 - 0.3 * sc;
  St.body(F, R4(f1, tEnd + 0.8, w1, 1.4 * sc), yLow, yMid - 0.3, {
    batter: (e) => (front(e) ? 0.05 : 0.12),
    cap: 0.8 * sc,
    lip: 0.3,
    course: course * 1.15,
    tone: tone * 0.95,
    lod,
    kind: 'tower-base',
    head: q0.y,
    long: 2.2,
  });
  const g2 = 0.12 * (yLow - yMid) + 1.2 * sc;
  St.body(F, R4(f1 - 0.5, tEnd + 0.8 + g2, w1 + g2, 2.6 * sc), yMid, bot, {
    batter: (e) => (front(e) ? 0.08 : 0.28),
    cap: 0.6 * sc,
    lip: 0.2,
    course: course * 1.5,
    tone: tone * 0.85,
    lod,
    kind: 'tower-plinth',
    head: q0.y,
    maxLay: 12,
    long: 1.8,
  });
  //
  if (t.fine)
    for (const sd of [-1, 1])
      for (const [tc, ww] of [
        [lerp(f1, tEnd, 0.3), w1],
        [lerp(f1, tEnd, 0.75), w1],
      ]) {
        const b2 = 1.3;
        St.body(F, St.rect(U(tc - b2), U(tc + b2), sd * (ww - 0.6), sd * (ww + 1.2), 0.4), yLow - 1.0, bot, {
          batter: (n) => (Math.abs(n[1]) > 0.9 ? 0.22 : 0.06),
          cap: 0.6,
          course,
          tone: tone * 1.06,
          lod: sd > 0 ? (n) => (n[1] < -0.9 ? 0 : 2) : null,
          kind: 'buttress',
          head: yLow,
          maxLay: 12,
        });
      }
  St.body(
    F,
    [
      [U(f1 + 1), -w1 - g2 * 0.5],
      [U(tEnd), -w1 - g2 * 0.5],
      [U((f1 + tEnd) / 2), -w1 - g2 - 5 * sc],
    ],
    yMid + 1,
    bot,
    { batter: 0.08, cap: 0.5, course: 1.2, tone: tone * 0.9, kind: 'cutwater' },
  );
  const R = St.R();
  for (let i = 0; i < 36 * sc; i++)
    St.rubble(F, U(R.r(f1, tEnd + g2 + 4)), w1 + g2 + 2 + R() * 6, R.r(1.0, 2.8), 0.7 * tone);
  for (let i = 0; i < 10 * sc; i++) St.rubble(F, U(tEnd + g2 + 2 + R() * 3), R.r(-w1, w1), R.r(0.9, 2), 0.7 * tone);
  for (const f of [0.35, 0.7]) K.stain(t.P(lerp(tf, tEnd, f), w1 + 0.3, yLow - 1), 1.4, 10, f === 0.35, 0.8);
  K.stain(t.P(tf, 3, yS), 1.6, 12, 1, 0.9);
  t.skew = { lo, hi, tiers };
}

/*                                                                                                            
                                                                                                            
                                                    */
function coreAbutment(K, t) {
  const { S: St } = K,
    { F, dir, top, top0, ground, ub, tx, nb, sc, S, core } = t;
  const U = (x) => -dir * x;
  const R4 = (t0, t1, w, ch) => St.rect(U(t0), U(t1), -w, w, ch);
  St.seed('ab' + t.idx);
  const lo = [-S.bear.lo[0], S.bear.lo[1]],
    hi = [-S.bear.hi[0], S.bear.hi[1]];
  const tone = St.toneAt(t.P(4, ub(top) + 3, top - 3), K.D.pierTone ?? 0.8);
  const front = (e) => -dir * e[0] < -0.5,
    back = (e) => -dir * e[0] > 0.5;
  const lod = (e) => (e[1] < -0.5 ? 0 : e[1] > 0.9 || front(e) ? 2 : back(e) ? 0 : 1);
  const course = 0.85;
  const tf = lo[0] - 0.5,
    tc = hi[0] + 2.2;
  const yS = lo[1] - 1.4;
  //
  const prof = [
    [tf, yS - 0.5],
    [tf, lo[1] - 0.6],
    [lo[0], lo[1] - 0.05],
    [hi[0], hi[1]],
    [hi[0] + 0.4, top0],
    [tc, top0],
    [tc, yS - 0.5],
  ];
  St.wedge(
    F,
    prof.map((p) => [U(p[0]), p[1]]),
    -core,
    core,
    { tone: tone * 1.05, course, lod: 1, sides: 2, skip: (e) => e[1] > 0.95 || (e[1] > 0.2 && -dir * e[0] < 0) },
  );
  const fa = [hi[0] - lo[0], hi[1] - lo[1]],
    fl = Math.hypot(...fa),
    fd = [fa[0] / fl, fa[1] / fl];
  const A3 = nrm(add(mul(F.H, U(fd[0])), [0, fd[1], 0])),
    N3 = nrm(add(mul(F.H, U(-fd[1])), [0, fd[0], 0]));
  const nc = Math.max(2, Math.round((2 * core) / 2.4)),
    cw = (2 * core) / nc;
  for (let i = 0; i < nc; i++) {
    const c = F.P(U((lo[0] + hi[0]) / 2), -core + (i + 0.5) * cw, (lo[1] + hi[1]) / 2 + 0.05);
    St.block(c, A3, F.R, N3, fl + 0.2, cw, 0.7, { cap: 1, tone: tone * 1.05, s: t.X(3), head: c[1] + 3 });
  }
  //
  for (let i = 0; i < 4; i++) {
    const f = (i + 0.5) / 4,
      c = F.P(U(lerp(lo[0], hi[0], f)), core + 0.06, lerp(lo[1], hi[1], f) - 0.45);
    St.block(c, A3, N3, F.R, fl / 4, 0.9, 0.6, { cap: 1, tone: tone * 1.1, s: t.X(3), head: c[1] + 3 });
  }
  St.solid(F, U(tf), U(tc), core, top0, yS, 'skewback');
  const tEnd = tx(nb, top) + 1.5,
    wEnd = ub(top) + 1.5;
  const gr = St.ground(F, U(tf), U(tEnd), -wEnd, wEnd);
  const bot = Math.max(top - 30, Math.min(gr.q(0.2), ground) - 6);
  const down = top - sinkOf(K, t, gr, 2.4) - 0.2;
  //
  const Hc = yS - top;
  if (Hc > 0.8) {
    const ym = Hc > 7 ? yS - Hc * 0.45 : top;
    St.body(F, R4(tf - 0.25, tc + 0.3, core + 0.25, 0.8), yS, ym - 0.3, {
      batter: (e) => (front(e) ? 0.04 : 0.06),
      cap: 0.75,
      lip: 0.25,
      course,
      tone,
      lod,
      kind: 'tower-base',
      head: top0,
      long: 2.2,
      ...(ym > top ? {} : { draw: { bot: down } }),
    });
    if (ym > top)
      St.body(F, R4(tf - 0.6, tc + 0.8, core + 0.75, 1.0), ym, top - 0.3, {
        batter: (e) => (front(e) ? 0.05 : 0.06),
        cap: 0.6,
        lip: 0.2,
        course: course * 1.15,
        tone: tone * 0.95,
        lod,
        kind: 'tower-base',
        head: top0,
        long: 2.2,
        draw: { bot: down },
      });
  }
  //
  const run = tEnd - 0.8 - tc,
    drop = top0 - top,
    ns = clamp(Math.round(drop / 4), 1, 4);
  const steps = [];
  for (let i = 0; i < ns; i++) {
    const a = tc + (run * i) / ns,
      b = tc + (run * (i + 1)) / ns,
      y = top0 - (drop * (i + 1)) / (ns + 1);
    if (b - a < 0.8) break;
    steps.push([b, y]);
    St.body(F, R4(a - 1, b, core - 0.5 - i * 0.3, 0.4), y, top - 0.3, {
      batter: (e) => (front(e) ? 0 : 0.05),
      cap: 0.6,
      lip: 0.2,
      course,
      tone: tone * (1 - 0.03 * i),
      lod: (e) => (front(e) ? 0 : lod(e)),
      kind: 'tower-step',
      head: top0,
      draw: { bot: down },
    });
  }
  t.seatY = (x) =>
    x <= lo[0]
      ? lo[1]
      : x < hi[0]
        ? lerp(lo[1], hi[1], (x - lo[0]) / (hi[0] - lo[0]))
        : x <= tc
          ? top0
          : (steps.find((q) => x <= q[0]) || [0, top])[1];
  //
  const f1 = Math.min(tf - 0.8, tx(0, top) - 1.6),
    Hm = Math.max(3, top - ground),
    yMid = top - clamp(Hm * 0.5, 2.4, 5);
  const sink = (t.sink = sinkOf(K, t, gr, 2.4)),
    y = top - sink,
    ym2 = Math.min(yMid, y - 1.8),
    i = 0.5;
  St.body(F, R4(f1, tEnd, wEnd, 1.2), top, yMid - 0.3, {
    batter: (e) => (front(e) ? 0.05 : 0.1),
    cap: 0.8,
    lip: 0.3,
    course: 0.8,
    tone: tone * 0.97,
    lod,
    kind: 'tower-base',
    head: top,
    long: 2.2,
    draw: {
      poly: St.round(U(f1 + i), U(tEnd - i), -wEnd + i, wEnd - i, 2.0),
      top: y,
      bot: ym2 - 0.3,
      head: y,
      batter: (e) => (front(e) ? 0.08 : 0.16),
      long: 1.9,
    },
  });
  const g2 = 0.1 * (top - yMid) + 0.9;
  St.body(F, R4(f1 - 0.4, tEnd + g2, wEnd + g2, 2.4), yMid, bot, {
    batter: (e) => (front(e) ? 0.08 : 0.25),
    cap: 0.6,
    lip: 0.2,
    course: 1.5,
    tone: tone * 0.86,
    lod,
    kind: 'tower-plinth',
    head: top,
    maxLay: 12,
    long: 1.8,
    draw: {
      poly: St.round(U(f1 + 0.1), U(tEnd + g2 - 0.6), -wEnd - g2 + 0.6, wEnd + g2 - 0.6, 3.2),
      top: ym2,
      bot: Math.min(bot, ym2 - 4),
      head: y,
      cap: 0.35,
      batter: (e) => (front(e) ? 0.12 : 0.3),
    },
  });
  //
  for (const sd of [-1, 1])
    for (const tc2 of [tx(0, top) + 0.6, tx(nb, top) - 0.4]) {
      St.body(F, St.rect(U(tc2 - 1.2), U(tc2 + 1.2), sd * (wEnd - 0.6), sd * (wEnd + 1.1), 0.4), top - 0.9, bot, {
        batter: (n) => (Math.abs(n[1]) > 0.9 ? 0.2 : 0.06),
        cap: 0.6,
        course: 0.8,
        tone: tone * 1.06,
        lod: sd > 0 ? (n) => (n[1] < -0.9 ? 0 : 2) : null,
        kind: 'buttress',
        head: top,
        maxLay: 12,
        draw: {
          poly: St.round(U(tc2 - 1.0), U(tc2 + 1.0), sd * (wEnd - 1.2), sd * (wEnd + 0.3), 0.6),
          top: y - 1.0,
          head: y - 1.0,
          tone: tone * 0.95,
          batter: (n) => (Math.abs(n[1]) > 0.9 ? 0.25 : 0.1),
        },
      });
    }
  St.body(
    F,
    [
      [U(f1 + 1), -wEnd - g2 * 0.5],
      [U(tEnd), -wEnd - g2 * 0.5],
      [U((f1 + tEnd) / 2), -wEnd - g2 - 5 * sc],
    ],
    yMid + 1,
    bot,
    { batter: 0.08, cap: 0.5, course: 1.2, tone: tone * 0.9, kind: 'cutwater', draw: { top: ym2 + 0.6 } },
  );
  const R = St.R();
  for (let i = 0; i < 36 * sc; i++)
    St.rubble(F, U(R.r(f1, tEnd + g2 + 4)), wEnd + g2 + 2 + R() * 6, R.r(1.0, 2.8), 0.7 * tone);
  for (let i = 0; i < 10 * sc; i++) St.rubble(F, U(tEnd + g2 + 2 + R() * 3), R.r(-wEnd, wEnd), R.r(0.9, 2), 0.7 * tone);
  //
  for (let i = 0; i < 18; i++)
    St.rubble(F, U(lerp(f1, tEnd + 1, (i + R()) / 18)), wEnd + g2 + 0.4 + R() * 2, R.r(1.0, 2.2), 0.62 * tone);
  for (const f of [0.3, 0.7]) K.stain(t.P(lerp(tf, tc, f), core + 0.5, yS - 1), 1.4, 10, 0, 0.8);
  K.stain(t.P(lerp(f1, tEnd, 0.5), wEnd + 0.3, y - 1), 1.6, 8, 0, 0.8);
  K.stain(t.P(tf, 3, yS), 1.6, 12, 0, 0.9);
  t.skew = { lo, hi, tiers: [{ k: t.kf[0], y: top, t1: tEnd, w: wEnd }], tc };
}

//
const TOWERS = [
  [
    [3, 'X', 'k'],
    [4, 'C', 'Z'],
    [3, 'A', 'k'],
    [4, 'D', 'k'],
  ],
];
//
//
const TIERS = [
  null,
  [
    [3, 'zig', '-', { bw: 0.9, mid: 1, g: 1.06 }],
    [4, 'one', 'A', { pw: 1.15, both: 1, g: 1.08, sv: 0.1 }],
    [4, 'grid', '/', { dir: -1, pw: 1.2, g: 0.9 }],
    [3, 'dense', 'X'],
  ],
  [
    [3, 'x', '-'],
    [4, 'one', '/', { pw: 1.1, g: 1.06 }],
    [2, 'rake', '-', { g: 0.9 }],
    [3, 'dense', 'X', { half: 1 }],
  ],
  [
    [4, 'zig', 'X'],
    [3, 'chev', '-', { alt: 1, g: 1.08 }],
    [4, 'dense', '/'],
  ],
];

export function buildGreatTower(K, t) {
  const { W, M, J, CAP_TOP, CAP_BOT, CAP_D, SC } = K;
  const { F, dir, P, tx, ub, L, nb, X, kf, sc } = t,
    H = F.H,
    Rt = F.R;
  if (t.straddle) coreAbutment(K, t);
  else if (t.S.bear) abutment(K, t);
  else footing(K, t);
  const sm = X(t.len / 2);
  const env = { hw: ub, top: CAP_BOT, tower: 1 };
  const envF = { hw: () => 0.3, top: CAP_BOT, tower: 1, face: 1 };
  const n = L.length - 1;
  const flex = [F.o[1] - 24, 1 / 25];
  K.env = env;
  K.at('gt' + t.idx, sm);
  const legA = (k) => (1.05 + 0.4 * Math.min(1, k / 11)) * sc,
    legC = (k) => (0.85 + 0.3 * Math.min(1, k / 11)) * sc; //
  W.flex = flex;
  for (let e = 0; e <= nb; e++) {
    const tt = tx(e, CAP_BOT),
      w = ub(CAP_BOT) + 1.0,
      w1 = K.clearEdge(X(tt)) ? ub(CAP_BOT) + 0.55 : w;
    for (const d of [-0.4, 0.4])
      M('cap', P(tt + d, -w, CAP_TOP - CAP_D / 2), P(tt + d, w1, CAP_TOP - CAP_D / 2), CAP_D, 0.5, UP, {
        open: 3,
        s: X(tt),
        skip: d > 0 ? 1 : 0,
      });
    K.corbels(K, X(tt), 1.2, 1.2);
    K.solid(P(tt, -w, CAP_TOP - 0.2), P(tt, w, CAP_TOP - 0.2), 0.25);
  }
  for (let k = 0; k < n; k++) {
    const yT = L[k] - (k ? TS : 0),
      yB = L[k + 1],
      fine = t.fine && k < 9;
    W.flex = k < 5 ? flex : null;
    const la = legA(k),
      lc = legC(k);
    for (let e = 0; e <= nb; e++) {
      if (k >= kf[e]) continue;
      const bottom = k === kf[e] - 1,
        w = ub(yB - TS) + lc / 2 + 0.5;
      const corner = e === 0 || e === nb,
        t0 = tx(e, yB),
        t1 = tx(e, yT),
        s = X(t0);
      K.at('gt' + t.idx + '.' + k + '.' + e, s);
      const fr = e === 0;
      const cy = t.clear(t0 - la / 2),
        cut = yB - TS < cy,
        rw = t.straddle && k >= t.k0 ? t.core + 0.6 : t.rw;
      for (const [l0, l1] of cut
        ? [
            [-w, -rw],
            [rw, w],
          ]
        : [[-w, w]]) {
        if (fine && l1 > 0) {
          //
          const nS = corner ? 3 : 2,
            wS = corner ? la : 0.5 * sc,
            st = wS / nS,
            cutL = Math.max(l0, l1 - 5);
          if (cutL > l0 + 0.5)
            M('sill', P(t0, l0, yB - TS / 2), P(t0, cutL, yB - TS / 2), TS, wS, UP, {
              open: 1,
              foot: bottom ? 1 : 0,
              skip: 1,
              ply: [1, nS],
              gap: 0.08,
              ...(fr ? { env: envF } : CHEAP),
            });
          for (let i = 0; i < nS; i++)
            M(
              'sill',
              P(t0 + (i - (nS - 1) / 2) * st, cutL, yB - TS / 2),
              P(t0 + (i - (nS - 1) / 2) * st, l1 - 0.15 + K.R.s(0.18), yB - TS / 2),
              TS * 0.94,
              st - 0.06,
              UP,
              { open: 2, foot: bottom ? 1 : 0, skip: 1, gain: TONES[i], ...(fr ? { env: envF } : {}) },
            );
          continue;
        }
        M('sill', P(t0, l0, yB - TS / 2), P(t0, l1, yB - TS / 2), TS, corner ? la : 0.5 * sc, UP, {
          open: 3,
          foot: bottom ? 1 : 0,
          skip: 1,
          ply: [1, corner ? 3 : 2],
          gap: 0.08,
          ...(fr ? { env: envF } : CHEAP),
        });
      }
      for (const sd of [-1, 1]) {
        const seen = sd > 0,
          N = nrm([Rt[0] * sd, t.bat, Rt[2] * sd]);
        const a = P(t0, sd * ub(yB), yB),
          b = P(t1, sd * ub(yT), yT);
        const A_ = corner ? la : la * 0.48,
          C_ = corner ? lc : lc * 0.62;
        J.pack('batter', a, b, N, C_, A_, {
          cut0: UP,
          cut1: UP,
          foot: bottom ? 1 : 0.5,
          real: seen && fine && (t.idx === 0 || k < 3),
          nd: corner ? 3 : 2,
          na: corner ? 3 : 2,
          gap: 0.07,
          ...(corner ? { pri: 1, gain: seen ? 1.06 : 0.8 } : { gain: seen ? 0.98 : 0.8 }),
          ...(seen ? {} : CHEAP),
        });
        if (seen && k < 3 && corner) K.solid(a, b, 0.6);
        const us = [SC];
        for (let u = SC + 3.2; ub(yT) - u > 1.8; u += 3.2) us.push(u);
        us.forEach((u, i) => {
          if (cut && u < rw + 0.4) return;
          if (!fr && e !== nb) return;
          if (e === nb && i > 1) return;
          M(
            'post',
            P(t0 - (fr ? 0.4 : 0), sd * u, yB),
            P(t1 - (fr ? 0.4 : 0), sd * u, yT),
            fr ? 0.36 * sc : 0.32,
            fr ? 0.42 * sc : 0.32,
            H,
            { cut0: UP, cut1: UP, skip: 1, ...(fr ? { env: envF, ...(fine ? {} : CHEAP) } : { ...CHEAP, inner: 1 }) },
          );
        });
      }
      //
      if (corner || k >= kf[e - 1]) {
        const sg = fr || !corner ? -1 : 1,
          Nf = mul(H, -dir * sg),
          open = sg < 0;
        const Pf = (d) => (u, v) => P(tx(e, v) + sg * (la / 2 + 0.1 + d), u, v);
        const lo = yB + 0.35,
          hi = yT - 0.35,
          wd = 2 * ub((lo + hi) / 2),
          nx = wd > 12 ? 3 : wd > 7 ? 2 : 1;
        const cuts = nx === 1 ? [-1, 1] : nx === 2 ? [-1, 0, 1] : [-1, -(SC + 3.2), SC + 3.2, 1];
        const at = (c, y, o) => (Math.abs(c) === 1 ? c * ub(y) : c === 0 ? (o < 0 ? -SC : SC) : c);
        const so = open ? { env: envF, ...(fine ? {} : CHEAP) } : { ...CHEAP, gain: 0.8 };
        const sw = 0.28 * Math.max(sc, 0.9);
        K.detail = 0;
        if (cut) {
          for (const sd of [-1, 1]) {
            K.lap('sway', Pf(0.14), Nf, sd * (rw + 0.3), lo, sd * ub(hi), hi, 0.13, sw, null, { e0: 0.3, opt: so });
            if (open)
              K.lap('sway', Pf(0), Nf, sd * ub(lo), lo, sd * (rw + 0.3), hi, 0.13, sw * 0.9, null, {
                e0: 0.3,
                opt: so,
              });
          }
          continue;
        }
        for (let i = 0; i + 1 < cuts.length; i++) {
          const c0 = cuts[i],
            c1 = cuts[i + 1],
            outer = i === 0 || i === cuts.length - 2;
          //
          const [p0, p1] = nx > 1 && i === cuts.length - 2 ? [c1, c0] : [c0, c1];
          K.lap('sway', Pf(0.14), Nf, at(p0, lo, p1), lo, at(p1, hi, p0), hi, 0.13, sw, null, { e0: 0.3, opt: so });
          if (open && outer && (k % 2 === 0 || nx < 3))
            K.lap('sway', Pf(0), Nf, at(p1, lo, p0), lo, at(p0, hi, p1), hi, 0.13, sw * 0.9, null, {
              e0: 0.3,
              opt: { ...so, gain: 0.9 },
            });
        }
        if (open && k % 2)
          K.lap('sash', Pf(0), Nf, -w + 0.3, yB - TS / 2, w - 0.3, yB - TS / 2, 0.13, 0.32, null, { e0: 0, opt: so });
      }
    }
  }
  //
  //
  for (const sd of [-1, 1]) {
    const seen = sd > 0,
      N = nrm([Rt[0] * sd, t.bat, Rt[2] * sd]);
    K.at('gf' + t.idx + sd, sm);
    K.detail = 0;
    W.flex = null;
    const Fl = (d) => (tt, y) => P(tt, sd * (ub(y) + d), y);
    const lc = legC(5),
      la = legA(5),
      k1 = Math.max(sc, 0.9);
    if (TIERS[t.idx]) {
      Tiers.tiers(
        Tiers.faceOf(K, {
          n: nb,
          m: n,
          seen,
          dir: -1,
          fine: false,
          X: (i, y) => tx(i, y),
          Y: (k) => L[k],
          ok: (i, k) => k < n && k < kf[i] && k < kf[i + 1],
          P: Fl,
          N,
          sOf: X,
          hw: (i, k) => (i === 0 || i === nb ? legA(k) : legA(k) * 0.48) / 2,
          w: 0.32 * k1,
          out: lc / 2 + 0.2,
          big: 0.68 * Math.max(sc, 0.85),
          belt: 0.72 * Math.max(sc, 0.85),
          top: 0.7,
          low: 0.55,
          o: { gain: seen ? 1.02 : 0.66 },
          bigO: { era: 'brown', gain: 1.0 },
          beltO: { gain: seen ? 1.0 : 0.7, sv: 0.05 },
        }),
        TIERS[t.idx],
      );
      continue;
    }
    const G = {
      n: nb,
      m: n,
      seen,
      fine: !!(t.fine && seen && t.idx === 0),
      fineTo: L[Math.min(n, 7)],
      role: 'diagonal',
      framed: 1,
      X: (i, y) => tx(i, y),
      Y: (k) => L[k],
      ok: (i, k) => k < n && k < kf[i] && k < kf[i + 1],
      hw: (i, k) => (i === 0 || i === nb ? legA(k) : legA(k) * 0.48) / 2,
      P: Fl,
      N,
      sOf: X,
      w: 0.3 * k1,
      t: 0.15,
      st: 0.19,
      gd: lc / 2 - 0.12,
      ge: la / 2 + 0.35,
      gy: 0.1,
      top: 0.55,
      low: 0.45,
      belt: 1.7,
      o: { gain: seen ? 1.06 : 0.74 },
    };
    const F = faceOf(K, G);
    //
    //
    const plan = TOWERS[t.idx % TOWERS.length];
    let k = 0;
    for (let z = 0; k < n; z++) {
      const [len, outer, inner] = plan[Math.min(z, plan.length - 1)];
      let k2 = Math.min(n, k + len);
      if (n - k2 === 1) k2 = n;
      const tone = [1.12, 0.86, 1.06, 0.85][(z + t.idx) % 4];
      for (; k < k2; k++) {
        const end = k === k2 - 1 && k < n - 1;
        if (seen || k % 2 || end) runs(G, 0, nb, k, (a, b) => F.girt(k + 1, a, b, 1.05, {}, seen && end ? 1 : 0));
        for (let i = 0; i < nb; i++) {
          if (!G.ok(i, k)) continue;
          const edge = nb > 2 ? i !== 1 : i === 0;
          const kind = seen ? pick(edge ? outer : inner, i, k) : edge || k % 2 || t.idx === 0 ? '/' : '';
          cell(F, kind, i, k, kind === 'Z' ? ((i + k) % 2 ? 1 : -1) : 1, edge ? 1.05 : 0.95, {
            gain: tone * (edge ? 1.04 : 0.98),
            ...(edge && seen ? { main1: 1 } : {}),
          });
        }
      }
    }
  }
  //
  if (t.sink > 0.3) {
    const yT = L[n] - TS,
      yB = t.top - t.sink + TS,
      la = legA(n),
      lc = legC(n),
      k1 = Math.max(sc, 0.9);
    const tall = yT - yB > 1.0;
    W.flex = null;
    K.detail = 0;
    for (let e = 0; e <= nb; e++) {
      const corner = e === 0 || e === nb,
        t0 = tx(e, yB),
        t1 = tx(e, yT),
        w = ub(yB - TS) + lc / 2 + 0.4;
      K.at('gl' + t.idx + '.' + e, X(t0));
      const cut = yB - TS < t.clear(t0 - la / 2),
        rw = t.straddle ? t.core + 0.6 : t.rw;
      for (const [l0, l1] of cut
        ? [
            [-w, -rw],
            [rw, w],
          ]
        : [[-w, w]])
        M('sill', P(t0, l0, yB - TS / 2), P(t0, l1, yB - TS / 2), TS, corner ? la : 0.5 * sc, UP, {
          ...CHEAP,
          open: 3,
          foot: 1,
          skip: 1,
          ply: [1, corner ? 3 : 2],
          gap: 0.08,
        });
      for (const sd of [-1, 1]) {
        const seen = sd > 0,
          N = nrm([Rt[0] * sd, t.bat, Rt[2] * sd]);
        J.pack(
          'batter',
          P(t0, sd * ub(yB), yB),
          P(t1, sd * ub(yT), yT + 0.02),
          N,
          corner ? lc : lc * 0.62,
          corner ? la : la * 0.48,
          {
            cut0: UP,
            cut1: UP,
            foot: 1,
            nd: corner ? 3 : 2,
            na: corner ? 3 : 2,
            gap: 0.07,
            gain: seen ? 0.95 : 0.8,
            skip: 1,
            ...CHEAP,
          },
        );
        if (!cut)
          for (let u = SC; u < ub(yT) - 1.8; u += 3.2)
            if (corner || u === SC)
              M('post', P(t0 - (e ? 0 : 0.4), sd * u, yB), P(t1 - (e ? 0 : 0.4), sd * u, yT), 0.34, 0.36, H, {
                ...CHEAP,
                skip: 1,
                foot: 1,
                ...(e ? { inner: 1 } : { env: envF }),
              });
        if (tall && e < nb) {
          const t2 = tx(e + 1, yT),
            d = sd * 0.1;
          M(
            'diagonal',
            P(t0 + 0.5, sd * ub(yB + 0.2) + d, yB + 0.2),
            P(t2 - 0.4, sd * ub(yT - 0.15) + d, yT - 0.15),
            0.18,
            0.32 * k1,
            N,
            { ...CHEAP, skip: 1, cut0: UP, cut1: UP, gain: seen ? 0.95 : 0.74 },
          );
          if (seen)
            M(
              'diagonal',
              P(tx(e + 1, yB) - 0.4, sd * ub(yB + 0.2) - d, yB + 0.2),
              P(t1 + 0.5, sd * ub(yT - 0.15) - d, yT - 0.15),
              0.18,
              0.3 * k1,
              N,
              { ...CHEAP, skip: 1, cut0: UP, cut1: UP, gain: 0.88 },
            );
        }
        if (tall && e === 0) {
          const Pf = (u, y) => P(tx(0, y) - la / 2 - 0.2, u, y),
            Nf = mul(H, dir),
            a0 = cut ? rw + 0.3 : SC + 3.2;
          K.lap('sway', Pf, Nf, sd * ub(yB + 0.2), yB + 0.2, sd * a0, yT - 0.2, 0.13, 0.28, null, {
            e0: 0.2,
            opt: { ...CHEAP, env: envF },
          });
        }
      }
    }
  }
  //
  if (t.straddle)
    for (let e = 1; e <= nb; e++) {
      const yT = L[t.k0] - TS,
        t0 = tx(e, yT),
        yS0 = t.seatY(t0),
        yB = (yS0 <= t.top + 0.01 ? t.top - (t.sink || 0) : yS0) - 0.2;
      if (yT - yB < 0.6) continue;
      K.at('gs' + t.idx + e, X(t0));
      for (const sd of [-1, 1])
        for (let u = SC; u < t.core - 1.5; u += 3.2)
          M('post', P(t0, sd * u, yB), P(t0, sd * u, yT), 0.32, 0.32, H, { ...CHEAP, inner: 1, skip: 1, foot: 1 });
    }
  //
  if (t.seatY && !t.straddle)
    for (let e = 0; e <= nb; e++) {
      if (kf[e] !== t.k0) continue;
      const yT = L[kf[e]] - TS,
        t0 = tx(e, yT),
        yB = t.seatY(t0) - 0.3;
      if (yT - yB < 0.6) continue;
      K.at('gs' + t.idx + e, X(t0));
      const la = legA(kf[e]),
        lc = legC(kf[e]),
        corner = e === 0;
      for (const sd of [-1, 1]) {
        const N = nrm([Rt[0] * sd, t.bat, Rt[2] * sd]);
        J.pack(
          'batter',
          P(t0, sd * ub(yB), yB),
          P(t0, sd * ub(yT), yT),
          N,
          corner ? lc : lc * 0.7,
          corner ? la : la * 0.6,
          { cut0: UP, cut1: UP, foot: 1, nd: corner ? 3 : 2, na: 2, ...CHEAP },
        );
        if (yT - yB > 1.8 && e < nb) {
          const t1 = tx(e + 1, yT),
            y1 = Math.max(yB, t.seatY(t1));
          M(
            'diagonal',
            P(t0 + 0.6, sd * (ub(yB) + 0.1), yB + 0.6),
            P(t1 - 0.4, sd * (ub(yT) + 0.1), yT - 0.1),
            0.2,
            0.34,
            N,
            { ...CHEAP, skip: 1 },
          );
          if (yT - y1 > 1.5)
            M(
              'diagonal',
              P(t1 - 0.4, sd * (ub(y1) - 0.1), y1 + 0.5),
              P(t0 + 0.6, sd * (ub(yT) - 0.1), yT - 0.1),
              0.2,
              0.34,
              N,
              { ...CHEAP, skip: 1 },
            );
        }
      }
    }
  W.flex = null;
  K.env = null;
  K.detail = 1;
}

//
function spanFrame(K, s0, s1) {
  const F = K.frameAt(s0),
    E1 = K.C(s1, 0, 0),
    d = sub(E1, F.o),
    Ln = s1 - s0;
  const hl = Math.hypot(d[0], d[2]),
    H = [d[0] / hl, 0, d[2] / hl],
    R = [-H[2], 0, H[0]],
    k = hl / Ln;
  const P = (x, l, y) => [
    F.o[0] + H[0] * x * k + R[0] * l,
    F.o[1] + (d[1] * x) / Ln + y,
    F.o[2] + H[2] * x * k + R[2] * l,
  ];
  const dirv = (v, up = 0) => nrm([H[0] * v[0], v[1], H[2] * v[0]]);
  return { F, H, R, P, dirv, Ln, s0 };
}

/*                                     */
function howe(K, Fr, S, o = {}) {
  const { W, M, J, E } = K,
    { P, H, R } = Fr;
  const { TOP, BOT, NP, pw, TG } = S,
    cd = o.cd ?? 1.1,
    cw = o.cw ?? 1.2,
    sc = o.sc ?? 1,
    fine = o.fine ?? 1;
  const g = S.gAt || (() => TG);
  const yT = TOP - cd / 2,
    yB = BOT + cd / 2,
    in0 = BOT + cd,
    in1 = TOP - cd,
    half = NP / 2;
  const tiers = o.tiers || 1;
  for (const sd of [-1, 1]) {
    const seen = sd > 0,
      N = mul(R, sd),
      Q = (x, y, d = 0) => P(x, sd * (g(y) + d), y);
    const q = seen ? { gain: 1.08, ...(fine ? {} : CHEAP) } : { ...CHEAP, gain: 0.72 };
    K.at((o.tag || 'h') + sd, Fr.s0 + Fr.Ln / 2);
    K.detail = seen && fine ? 1 : 0;
    const seg = Math.max(1, Math.round(NP / 2));
    for (const [y, role] of [
      [yT, 'chord'],
      [yB, 'tie'],
    ]) {
      if (o.main && seen && fine) {
        //
        const ov = 0.8 + (o.back || 0),
          x0 = -ov,
          x1 = Fr.Ln + ov,
          nd = 3,
          gap = 0.035,
          wd = (cd - gap * (nd - 1)) / nd,
          wa = 0.36;
        const Rc = K.at('mc' + role, Fr.s0 + Fr.Ln / 2);
        for (let l = 0; l < nd; l++) {
          const yy = y + (l - 1) * (wd + gap);
          //
          let a = x0,
            n = ov + pw * ([1.5, 2.5, 0.5][l] + (role === 'tie' ? 1 : 0));
          while (a < x1 - 0.1) {
            let b = Math.min(x1, a + n);
            if (x1 - b < pw) b = x1;
            const s = Fr.s0 + (a + b) / 2,
              r = Rc();
            const m = M(role, Q(a + 0.008, yy, cw / 2 - wa / 2), Q(b - 0.008, yy, cw / 2 - wa / 2), wa, wd, N, {
              ...q,
              s,
              skip: 1,
              gain: q.gain * Rc.r(0.84, 1.14),
              ply3: 1,
              ...(r < 0.04 ? { era: 'mend' } : r < 0.24 ? { era: 'worn' } : r < 0.32 ? { era: 'dark' } : {}),
            });
            if (b < x1 && l === 1) J.strap(Q(b, yy, cw / 2), H, N, 1.1, 0.115, m);
            a = b;
            n = pw * 2;
          }
        }
        for (let i = 0; i < seg; i++) {
          const a = lerp(x0, x1, i / seg),
            b = lerp(x0, x1, (i + 1) / seg);
          M(role, Q(a, y, -wa / 2), Q(b, y, -wa / 2), cw - wa - 0.02, cd - 0.04, N, {
            ...q,
            ...CHEAP,
            skip: 1,
            inner: 1,
            ply: [2, 3],
            gap: 0.05,
            gain: 0.85,
            s: Fr.s0 + (a + b) / 2,
          });
        }
        K.at((o.tag || 'h') + sd + role, Fr.s0 + Fr.Ln / 2);
      } else
        for (let i = 0; i < seg; i++) {
          const ov = 0.8 + (o.back || 0),
            a = lerp(-ov, Fr.Ln + ov, i / seg),
            b = lerp(-ov, Fr.Ln + ov, (i + 1) / seg);
          const m = J.pack(role, Q(a + 0.005, y), Q(b - 0.005, y), N, cw, cd, {
            ...q,
            real: seen && fine,
            nd: Math.max(2, Math.round(cd / 0.4)),
            na: 3,
            s: Fr.s0 + (a + b) / 2,
            skip: 1,
          });
          if (i && seen && fine) J.strap(Q(a, y, cw / 2), H, N, 1.4, cd * 0.45, m);
        }
      K.member(Q(0, y), Q(Fr.Ln, y), cd, role === 'chord' ? 'chord-top' : 'chord-bottom');
      K.solid(Q(0, y), Q(Fr.Ln, y), 0.45);
    }
    for (let tr = 1; tr < tiers; tr++) {
      const y = lerp(in0, in1, tr / tiers);
      for (let i = 0; i < seg; i++) {
        const a = lerp(0, Fr.Ln, i / seg),
          b = lerp(0, Fr.Ln, (i + 1) / seg);
        J.pack('chord', Q(a, y), Q(b, y), N, cw * 0.8, cd * 0.7, { ...q, s: Fr.s0 + a, skip: 1 });
      }
    }
    for (let j = 0; j <= NP; j++) {
      const x = j * pw,
        kk = Math.min(j, NP - j),
        gr = 1 - kk / half,
        s = Fr.s0 + x;
      if (j === 0 || j === NP) {
        J.pack('endpost', Q(x, in0), Q(x, in1), N, cw * 0.9, 0.9 * sc, { ...q, s, real: seen && fine });
        if (o.back) {
          const e = j ? x + o.back : x - o.back;
          J.pack(
            'diagonal',
            Q(e, in0 + 0.15, seen ? cw / 2 - 0.2 : 0),
            Q(x, in1 - 0.15, seen ? cw / 2 - 0.2 : 0),
            N,
            0.34,
            0.8 * sc,
            { ...q, cut0: UP, cut1: UP, s, real: seen && fine, nd: 2, na: 1 },
          );
          if (!o.open)
            M('counter', Q(x, in0 + 0.15), Q(e, in1 - 0.15), 0.26, 0.5, N, { cut0: UP, cut1: UP, skip: 1, s });
        }
        continue;
      }
      if (o.posts && seen && fine && o.open && j % 2) {
        //
        const m = M('endpost', Q(x - 0.1, BOT - 0.12, cw / 2 + 0.02), Q(x - 0.1, TOP, cw / 2 + 0.02), 0.2, 0.3, N, {
          ...q,
          s,
          skip: 1,
          open: 1,
          gain: q.gain * 0.95,
        });
        J.rod(Q(x + 0.16, BOT - 0.22, cw / 2 + 0.06), Q(x + 0.16, TOP + 0.08, cw / 2 + 0.06), 0.04, { s });
        for (const y of [yT, yB])
          J.strap(Q(x - 0.1, y + (y === yT ? -0.12 : 0.12), cw / 2 + 0.13), H, N, 0.36, 0.12, m, { shadow: false });
        J.box(Q(x + 0.16, BOT - 0.06, cw / 2 - 0.1), H, UP, 0.2, 0.12, 0.4, { s });
        M('endpost', Q(x, in0, -0.25), Q(x, in1, -0.25), 0.24, 0.24, N, { ...CHEAP, s, skip: 1, inner: 1 });
      } else if (o.posts && seen && fine && o.open) {
        //
        let m;
        for (const d of [-1, 1])
          m =
            M('endpost', Q(x + d * 0.17, BOT - 0.2, cw / 2 + 0.06), Q(x + d * 0.17, TOP, cw / 2 + 0.06), 0.24, 0.3, N, {
              ...q,
              s,
              skip: 1,
              pri: 1,
              open: 1,
              gain: q.gain * (d > 0 ? 1.06 : 0.94),
            }) || m;
        M('endpost', Q(x, in0, -0.25), Q(x, in1, -0.25), 0.3, 0.3, N, { ...CHEAP, s, skip: 1, inner: 1 });
        for (const y of [yT, yB])
          J.strap(Q(x, y + (y === yT ? -0.12 : 0.12), cw / 2 + 0.19), H, N, 0.68, 0.13, m, { shadow: false });
        for (const f of [0.25, 0.75])
          M(
            'block',
            Q(x - 0.3, lerp(in0, in1, f), cw / 2 - 0.1),
            Q(x + 0.3, lerp(in0, in1, f), cw / 2 - 0.1),
            0.08,
            0.3,
            N,
            { ...q, s, skip: 1, cl: CL.MID, keep: K.KEEP2, gain: 0.9 },
          );
      } else if (o.posts && o.open) {
        if (j % 2) M('endpost', Q(x, in0), Q(x, in1), 0.3, 0.24, N, { ...q, s, skip: 1 });
        else J.pack('endpost', Q(x, BOT - 0.15), Q(x, TOP), N, cw + 0.1, 0.5, { ...q, s, na: 2, nd: 2, skip: 1 });
      } else if (o.posts)
        M('endpost', Q(x, in0 - 0.05), Q(x, in1 + 0.05), cw * 0.7, 0.45 * sc, N, { ...q, s, skip: 1 });
      else {
        const r = lerp(0.07, 0.11, gr) * sc;
        if (seen)
          for (const d of [-0.18, 0.18])
            J.rod(Q(x + d, BOT - 0.3, cw / 2 - 0.3), Q(x + d, TOP + 0.2, cw / 2 - 0.3), r, { s });
        else J.iron(Q(x, BOT - 0.2), Q(x, TOP + 0.1), 0.3, 0.4, H, { s });
        if (seen && fine) {
          J.casting(Q(x, in0), UP, H, cw - 0.1, 0.3, 1.3 * sc, { s });
          J.casting(Q(x, in1), DOWN, H, cw - 0.1, 0.3, 1.3 * sc, { s });
        }
        if (seen) J.box(Q(x, BOT - 0.08), H, UP, 0.7, 0.16, cw + 0.15, { s });
      }
      if (seen && o.main) E.ledges.push({ s, lat: g(BOT) + cw / 2 + 0.05, drop: -BOT, where: 'chord' });
    }
    for (let j = 0; j < NP; j++)
      for (let tr = 0; tr < tiers; tr++) {
        const left = j < half,
          kk = Math.min(j, NP - 1 - j),
          gr = 1 - kk / Math.max(1, half - 1);
        const ta = j * pw + 0.3,
          tb = (j + 1) * pw - 0.3,
          [x0, x1] = left ? [ta, tb] : [tb, ta];
        const ya = lerp(in0, in1, tr / tiers) + 0.1,
          yb = lerp(in0, in1, (tr + 1) / tiers) - 0.1,
          s = Fr.s0 + (ta + tb) / 2;
        const sz = (o.open ? lerp(0.6, 0.98, gr) : lerp(0.6, 0.9, gr)) * sc;
        const a = Q(x0, ya, seen ? cw / 2 - 0.2 : 0),
          b = Q(x1, yb, seen ? cw / 2 - 0.2 : 0);
        if (o.main && seen && fine) {
          //
          const m = J.pack('diagonal', a, b, N, 0.26, sz * 1.06, {
            ...q,
            cut0: UP,
            cut1: UP,
            s,
            real: 1,
            nd: 2,
            na: 1,
            gap: 0.045,
          });
          const ax = nrm(sub(b, a));
          if (o.open)
            J.strap(mad(mix(a, b, j % 2 ? 0.3 : 0.5), N, 0.13), nrm(cross(N, ax)), N, sz * 1.06 + 0.02, 0.08, m);
        } else
          J.pack('diagonal', a, b, N, 0.26, sz, {
            ...q,
            cut0: UP,
            cut1: UP,
            s,
            real: seen && fine && sz > 0.5,
            nd: 2,
            na: 1,
            gap: 0.04,
          });
        //
        if (kk >= half - (seen ? (o.counters ?? 2) : Math.min(o.counters ?? 2, 5)))
          M('counter', Q(x1, ya, -0.05), Q(x0, yb, -0.05), 0.2, sz * 0.65, N, {
            cut0: UP,
            cut1: UP,
            skip: 1,
            s,
            ...(seen && fine ? {} : CHEAP),
          });
        if (seen && o.main) K.solid(a, b, 0.35);
      }
  }
  //
  K.at((o.tag || 'h') + 'f', Fr.s0 + Fr.Ln / 2);
  K.detail = 0;
  const bk = o.back || 0,
    nf = Math.round(NP * 3 * (1 + (2 * bk) / Fr.Ln)),
    FB = K.STR_BOT - TOP;
  const Rf = rng(3311);
  for (let i = 0; i <= nf; i++) {
    const x = lerp(0.3 - bk, Fr.Ln - 0.3 + bk, i / nf),
      ext = g(TOP) + cw / 2 + 0.35;
    if (o.main && fine) {
      //
      const e1 = ext - 0.3 + Rf.s(0.08) + (i % 3 === 0 ? 0.12 : 0),
        r = Rf(),
        s = Fr.s0 + x;
      const m = M(
        'strain',
        P(x, -Math.max(ext, 2.7), TOP + FB / 2),
        P(x, e1, TOP + FB / 2),
        FB,
        0.24 + Rf.s(0.02),
        UP,
        {
          s,
          open: 3,
          skip: 1,
          gain: Rf.r(0.8, 1.08),
          floor3: 1,
          ...(r < 0.04 ? { era: 'mend' } : r < 0.22 ? { era: 'worn' } : {}),
        },
      );
      const dp = Math.abs(x - Math.round(x / pw) * pw);
      if (i % 6 === 0 && m && dp > 0.7) {
        const lf = g(TOP) + cw / 2 + 0.01;
        if (e1 > lf) J.strap(P(x, lf, TOP - 0.22), UP, R, 0.5, 0.09, null, { ...J.near, s });
      }
      continue;
    }
    M(
      'strain',
      P(x, -Math.max(ext, 2.7), TOP + FB / 2),
      P(x, o.main ? ext - 0.4 : ext, TOP + FB / 2),
      FB,
      fine ? 0.26 : 0.32,
      UP,
      { s: Fr.s0 + x, open: 3, skip: 1, gain: 0.9, ...(fine ? {} : CHEAP) },
    );
  }
  const w = { inner: 1, ...CHEAP, skip: 1 };
  for (let j = 0; j <= NP; j++) {
    const x = clamp(j * pw, 0.2, Fr.Ln - 0.2),
      li = g(yB) - cw / 2,
      s = Fr.s0 + x;
    M('lateral', P(x, -li, yB), P(x, li, yB), 0.36, 0.34, UP, { ...w, s });
    if (j < NP)
      for (const e of o.main ? [-1, 1] : [j % 2 ? 1 : -1])
        M('lateral', P(x + 0.3, e * li, yB + e * 0.06), P((j + 1) * pw - 0.3, -e * li, yB + e * 0.06), 0.2, 0.28, UP, {
          ...w,
          s,
        });
    if (j % 4 === 0 && j && j < NP)
      for (const e of o.main ? [-1, 1] : [1])
        M('swayframe', P(x + e * 0.08, e * li, in0), P(x + e * 0.08, -e * li, in1), 0.16, 0.32, H, { ...w, s });
  }
}

/*                                                       */
function arch(K, Fr, S, A, o = {}) {
  const { W, M, J } = K,
    { P, H, R, dirv } = Fr;
  const fine = o.fine ?? 1,
    sc = o.sc ?? 1,
    cw = o.cw ?? 1.4,
    tag = o.tag || 'a';
  const ribs = o.ribs || [-1, 0, 1];
  const lat = (r, y) => r * A.g(y);
  const env = { hw: (y) => A.g(y) - 0.2, top: S.TOP, truss: 1, arch: 1 };
  K.env = env;
  const sOf = (x) => Fr.s0 + x;
  const panel = A.arc / A.np;
  for (const r of ribs) {
    const outer = Math.abs(r) === 1,
      seen = r === 1,
      N = mul(R, r < 0 ? -1 : 1);
    const Q = (p, d = 0) => P(p[0], lat(r, p[1]) + (r < 0 ? -d : d), p[1]);
    const q = seen
      ? { gain: 1.1, ...(fine ? {} : CHEAP), rib: 1, face1: 1 }
      : { ...CHEAP, gain: outer ? 0.8 : 0.75, rib: 1, ...(outer ? {} : { inner: 1 }) };
    const rw = outer ? cw : cw * 0.8;
    //
    for (const sg of [1, -1]) {
      const role = sg > 0 ? 'chord' : 'tie';
      const sub_ = seen && fine ? 3 : 2,
        ns = A.np * sub_;
      const nl = seen && fine ? 4 : 1;
      const Rn = K.at(tag + r + 'c' + sg, sOf(A.mid));
      const rc = (u, f) => sg * (A.depth(u) / 2 - A.cd(u) * f);
      const seg = (i, f, d, th, dp, opt) => {
        const a = A.uAt((A.arc * i) / ns),
          b = A.uAt((A.arc * (i + 1)) / ns),
          c = A.cd((a + b) / 2);
        const pa = A.at(a, rc(a, f)),
          pb = A.at(b, rc(b, f));
        return M(role, Q(pa, d), Q(pb, d), th, c * dp, N, {
          ...q,
          cut0: dirv(A.tan(a)),
          cut1: dirv(A.tan(b)),
          skip: 1,
          still: 1,
          s: sOf((pa[0] + pb[0]) / 2),
          ...opt,
        });
      };
      if (nl > 1) {
        const wa = 0.45;
        for (let l = 0; l < nl; l++) {
          const stock = 12 + (l % 3) * 3;
          let left = 4 + ((l * 5) % 9),
            seed = Rn(),
            g = Rn.r(0.86, 1.12),
            run = 0;
          //
          const lay = sg > 0 ? l / (nl - 1) : 1 - l / (nl - 1);
          for (let i = 0; i < ns; i++) {
            const first = run === 0;
            seg(i, (l + 0.5) / nl, rw / 2 - wa / 2 + (l % 2) * 0.03, wa, 1 / nl - 0.008, {
              seed,
              gain: q.gain * g * (sg > 0 ? 1.04 : 0.96),
              lam: (run * panel) / sub_ + 0.01,
              butt: first ? 1 : 0,
              arc: [(i * panel) / sub_, panel, lay, sg],
            });
            run++;
            if (--left <= 0) {
              left = stock + Rn.i(4);
              seed = Rn();
              g = Rn.r(0.86, 1.12);
              run = 0;
            }
          }
        }
        for (let i = 0; i < ns; i++)
          seg(i, 0.5, -wa / 2, rw - wa - 0.02, 0.985, {
            ...CHEAP,
            inner: 1,
            ply: [3, nl],
            gap: 0.04,
            gain: q.gain * 0.85,
            lam: (i * panel) / sub_ + 0.01,
            seed: 0.37 + sg * 0.1,
          });
      } else {
        const seed = Rn();
        for (let i = 0; i < ns; i++)
          seg(i, 0.5, 0, rw, 1, {
            ply: [3, 4],
            gap: 0.05,
            seed,
            lam: (i * panel) / sub_ + 0.01,
            gain: q.gain * (sg > 0 ? 1.04 : 0.97),
          });
      }
      //
      if (seen)
        for (let j = 0; j < A.np; j += 2) {
          const u = (A.U[j] + A.U[j + 1]) / 2,
            c = A.cd(u),
            p = A.at(u, rc(u, 0.5));
          J.yoke(Q(p), dirv(A.tan(u)), N, rw + 0.04, c + 0.02, null, 0.18 * sc, { shadow: false, s: sOf(p[0]) });
        }
    }
    for (let j = 0; j < A.np; j++) {
      const u0 = A.U[j],
        u1 = A.U[j + 1],
        um = (A.U[j] + A.U[j + 1]) / 2,
        s = sOf(A.at(um)[0]);
      K.at(tag + r + '.' + j, s);
      K.detail = seen && fine ? 1 : 0;
      //
      const ia = (u) => A.at(u, -(A.depth(u) / 2 - A.cd(u) * 0.85)),
        ea = (u) => A.at(u, A.depth(u) / 2 - A.cd(u) * 0.85);
      const ins = 0.08 * (u1 - u0);
      const haunch = Math.abs(um),
        ww = lerp(0.4, 0.82, haunch * haunch) * sc;
      const left = um < 0;
      const ua = u0 + ins,
        ub_ = u1 - ins;
      const [p0, p1] = left ? [ia(ua), ea(ub_)] : [ia(ub_), ea(ua)],
        [p2, p3] = left ? [ea(ua), ia(ub_)] : [ea(ub_), ia(ua)];
      const n0 = dirv(A.nrm(u0)),
        n1 = dirv(A.nrm(u1)),
        c0n = left ? n0 : n1,
        c1n = left ? n1 : n0;
      const a = Q(p0, seen ? rw / 2 - 0.25 : 0),
        b = Q(p1, seen ? rw / 2 - 0.25 : 0);
      const m = J.pack('diagonal', a, b, N, 0.36 * Math.max(sc, 0.8), ww, {
        ...q,
        real: seen && fine && ww > 0.55,
        nd: 2,
        na: 1,
        gap: 0.04,
        skip: 1,
        cut0: c0n,
        cut1: c1n,
      });
      if (seen && fine && j % 2)
        M('diagonal', Q(p0, -rw / 2 + 0.25), Q(p1, -rw / 2 + 0.25), 0.3, ww * 0.85, N, {
          ...CHEAP,
          inner: 1,
          skip: 1,
          cut0: c0n,
          cut1: c1n,
        });
      //
      if (outer && haunch < 0.45)
        M('counter', Q(p2, -0.1), Q(p3, -0.1), 0.26, ww * 0.7, N, {
          ...q,
          gain: q.gain * 0.88,
          skip: 1,
          cut0: c0n,
          cut1: c1n,
        });
      else if (outer && haunch > 0.7)
        M('counter', Q(A.at(um), -0.1), Q(p3, -0.1), 0.26, ww * 0.6, N, {
          ...q,
          gain: q.gain * 0.88,
          skip: 1,
          cut1: c1n,
        });
      //
      if (j > 0) {
        const c0 = A.at(u0, -A.depth(u0) / 2 + 0.06),
          c1 = A.at(u0, A.depth(u0) / 2 - 0.06);
        if (seen) {
          const big = j % 3 === 0,
            pw_ = (big ? 0.8 : 0.46) * sc;
          const pm = J.pack('endpost', Q(c0, rw / 2 + 0.12), Q(c1, rw / 2 + 0.12), N, big ? 0.28 : 0.2, pw_, {
            ...q,
            nd: big ? 3 : 2,
            na: 1,
            real: fine,
            gap: big ? 0.06 : 0.08,
            skip: 1,
            gain: big ? 1.02 : 0.92,
            open: 3,
            ...(big ? { pri: 1 } : {}),
          });
          for (const sg of [1, -1]) {
            //
            for (const f of big ? [0.3, 0.7] : [0.5])
              J.strap(
                Q(A.at(u0, sg * (A.depth(u0) / 2 - A.cd(u0) * f)), rw / 2 + (big ? 0.27 : 0.23)),
                dirv(A.tan(u0)),
                N,
                pw_ + 0.12,
                0.14 * sc,
                pm,
                { shadow: false },
              );
            if (fine)
              J.box(
                Q(A.at(u0, sg * (A.depth(u0) / 2 - A.cd(u0) - 0.08)), 0.1),
                dirv(A.tan(u0)),
                dirv(A.nrm(u0)),
                1.0,
                0.2,
                rw - 0.15,
                { s, shadow: false },
              );
          }
        } else M('endpost', Q(ia(u0)), Q(ea(u0)), rw * 0.7, 0.45 * sc, N, { ...q, skip: 1 });
      }
      //
      if (outer && A.depth(um) - 2 * A.cd(um) > 3.0 * sc)
        J.pack('chord', Q(A.at(u0), 0.1), Q(A.at(u1), 0.1), N, rw * 0.5, 0.5 * sc, {
          ...q,
          nd: 2,
          na: 2,
          skip: 1,
          gain: q.gain * 0.9,
        });
    }
    //
    for (const u of [-1, 1]) {
      const t = A.tan(u),
        tv = dirv(u < 0 ? t : [-t[0], -t[1]]),
        nv = dirv(A.nrm(u)),
        c = Q(A.at(u));
      const s = sOf(A.at(u)[0]);
      J.box(mad(c, tv, 0.15), nv, tv, A.depth(u) + 0.7, 0.6 * sc, rw + 0.7, { s });
      for (const sg of [1, -1]) {
        const cc = Q(A.at(u, sg * (A.depth(u) / 2 - A.cd(u) / 2)));
        J.box(mad(cc, tv, 0.9 * sc), tv, N, 1.3 * sc, rw + 0.16, A.cd(u) + 0.14, { s });
      }
    }
  }
  //
  K.at(tag + 'x', sOf(A.mid));
  K.detail = 0;
  const w = { ...CHEAP, skip: 1, rib: 1 };
  for (let j = 0; j <= A.np; j++) {
    const u = A.U[j],
      s = sOf(A.at(u)[0]);
    const lo = A.at(u, -(A.depth(u) / 2 - A.cd(u) / 2)),
      hi = A.at(u, A.depth(u) / 2 - A.cd(u) / 2),
      nv = dirv(A.nrm(u)),
      tv = dirv(A.tan(u));
    const gl = A.g(lo[1]),
      gh = A.g(hi[1]);
    M('strut', P(lo[0], -gl, lo[1]), P(lo[0], gl, lo[1]), 0.5 * sc, 0.5 * sc, nv, { ...w, s, gain: 0.95 });
    M('strut', P(hi[0], -gh, hi[1]), P(hi[0], gh, hi[1]), 0.45 * sc, 0.45 * sc, nv, { ...w, s });
    for (let i = 0; i + 1 < ribs.length; i++) {
      const r0 = ribs[i],
        r1 = ribs[i + 1];
      if (j < A.np) {
        const u1 = A.U[j + 1],
          l1 = A.at(u1, -(A.depth(u1) / 2 - A.cd(u1) / 2)),
          g1 = A.g(l1[1]);
        for (const e of [0, 1]) {
          const [ra, rb] = e ? [r1, r0] : [r0, r1];
          M('lateral', P(lo[0], ra * gl, lo[1]), P(l1[0], rb * g1, l1[1]), 0.24, 0.34 * sc, nv, {
            ...w,
            s,
            gain: 0.85,
          });
        }
      }
      if (fine && j < A.np && o.soffit !== 0) {
        //
        //
        const u1 = A.U[j + 1],
          um = (u + u1) / 2,
          rm = (r0 + r1) / 2,
          ri = (v) => -(A.depth(v) / 2 - A.cd(v) / 2);
        const pm = A.at(um, ri(um)),
          gm = A.g(pm[1]),
          l1 = A.at(u1, ri(u1)),
          g1 = A.g(l1[1]);
        M('strut', P(pm[0], r0 * gm, pm[1] - 0.1), P(pm[0], r1 * gm, pm[1] - 0.1), 0.3, 0.3, dirv(A.nrm(um)), {
          ...w,
          s,
          gain: 0.9,
        });
        M('strut', P(lo[0], rm * gl, lo[1]), P(l1[0], rm * g1, l1[1]), 0.34, 0.3, nv, { ...w, s, gain: 0.92 });
      }
      if (j % 2 === 1)
        for (const e of [0, 1]) {
          const [ra, rb] = e ? [r1, r0] : [r0, r1];
          M('swayframe', P(lo[0], ra * gl, lo[1]), P(hi[0], rb * gh, hi[1]), 0.18, 0.3 * sc, tv, { ...w, s, inner: 1 });
        }
    }
  }
  //
  const yTop = o.yTop ?? S.BOT,
    NB = S.NP,
    pw = S.pw,
    pitch = o.pitch ?? K.PITCH;
  const gT = S.TG;
  const cols = [];
  const bk = o.back ?? -0.5;
  for (let j = 0; j <= NB; j++) {
    const x = j * pw;
    if ((j === 0 || j === NB) && bk > -3) continue;
    const onStone = x < A.hi[0] || x > Fr.Ln - A.hi[0];
    const yb = onStone ? (o.stone ?? A.hi[1]) : A.extY(x) - 0.4;
    cols.push({ j, x, yb, h: yTop - yb });
  }
  const gAt = (c, y) => lerp(gT, A.g(c.yb), clamp((yTop - y) / Math.max(1, c.h)));
  const lines = [];
  for (let y = yTop - pitch; y > A.ys; y -= pitch) lines.push(y);
  const envS = { hw: (y) => gT, top: S.TOP, truss: 1 };
  K.env = envS;
  //
  const colW = (c, y) => (c.j % 2 === 0 ? lerp(0.74, 1.0, clamp((yTop - y) / 14)) : 0.38) * sc;
  for (const c of cols) {
    if (c.h < 1.0) continue;
    const s = sOf(c.x);
    K.at(tag + 'c' + c.j, s);
    const major = c.j % 2 === 0;
    const lv = [yTop, ...lines.filter((y) => y > c.yb + 1.6), c.yb];
    c.lv = lv;
    for (const r of ribs) {
      const seen = r === 1,
        N = mul(R, r < 0 ? -1 : 1);
      const q = seen
        ? { gain: major ? 1.04 : 0.97, span1: 1, ...(major ? { pri: 1 } : {}), ...(fine ? {} : CHEAP) }
        : { ...CHEAP, gain: 0.74, ...(r ? {} : { inner: 1 }) };
      if (!r && !major) continue;
      for (let i = 0; i + 1 < lv.length; i++) {
        const a = P(c.x, r * gAt(c, lv[i + 1]), lv[i + 1]),
          b = P(c.x, r * gAt(c, lv[i]), lv[i]);
        const sz = colW(c, (lv[i] + lv[i + 1]) / 2);
        const m = J.pack('post', a, b, N, major ? sz * 0.85 : sz, sz, {
          ...q,
          s,
          real: seen && fine,
          nd: major ? (sz > 0.85 ? 3 : 2) : 1,
          na: major ? 2 : 1,
          gap: 0.05,
          cut0: UP,
          cut1: UP,
          skip: i ? 1 : 0,
        });
        if (seen && fine && major && lv[i] - lv[i + 1] > 2.5 && i % 2 === 0)
          J.yoke(mix(a, b, 0.5), nrm(sub(b, a)), N, sz * 0.85, sz, m, 0.14);
      }
      if (seen && fine) {
        const sz = colW(c, c.yb);
        J.box(P(c.x, r * gAt(c, c.yb), c.yb + 0.5), H, UP, sz + 0.3, 0.28, sz + 0.2, { s, shadow: false });
      }
    }
    for (let i = 1; i < lv.length - 1; i++) {
      const y = lv[i],
        g = gAt(c, y) + 0.85 * sc;
      M('sill', P(c.x, -g, y), P(c.x, g, y), (major ? 0.42 : 0.3) * sc, (major ? 0.66 : 0.34) * sc, UP, {
        s,
        open: 3,
        skip: 1,
        ...(major ? { ply: [1, 2], gap: 0.06 } : {}),
        ...(fine ? {} : CHEAP),
      });
    }
    for (let i = 1; i < lv.length; i++) {
      const ya = lv[i - 1] - 0.4,
        yz = lv[i] + (i === lv.length - 1 ? 1.0 : 0.4);
      if (ya - yz > 1.5 && major)
        for (const e of i === 1 ? [1] : [-1, 1])
          M(
            'sway',
            P(c.x + e * 0.5 * sc, e * gAt(c, yz), yz),
            P(c.x + e * 0.5 * sc, -e * gAt(c, ya), ya),
            0.14,
            0.32 * sc,
            H,
            { ...CHEAP, s, skip: 1, gain: 0.8 },
          );
    }
  }
  //
  const all = [
    { j: 0, x: bk, yb: o.stone ?? A.hi[1], h: yTop - (o.stone ?? A.hi[1]), end: 1 },
    ...cols,
    { j: NB, x: Fr.Ln - bk, yb: o.stone ?? A.hi[1], h: yTop - (o.stone ?? A.hi[1]), end: 1 },
  ];
  const Ys = [yTop, ...lines];
  for (const side of [0, 1]) {
    const half = side ? all.filter((c) => c.x >= A.mid - 0.01).reverse() : all.filter((c) => c.x <= A.mid + 0.01);
    if (half.length < 2) continue;
    const sg = side ? -1 : 1; //
    const U = (x) => sg * x;
    const colAt = (u) => {
      let i = 0;
      while (i < half.length - 2 && U(half[i + 1].x) < u) i++;
      return i;
    };
    const gU = (u, y) => {
      const i = colAt(u),
        c0 = half[i],
        c1 = half[i + 1];
      return lerp(gAt(c0, y), gAt(c1, y), clamp((u - U(c0.x)) / (U(c1.x) - U(c0.x))));
    };
    const lowOf = (i) => Math.max(half[i].yb, half[i + 1].yb);
    let m = 0;
    while (m + 1 < Ys.length && Ys[m + 1] > lowOf(0) + 1.2) m++;
    for (const sd of [-1, 1]) {
      const seen = sd > 0,
        N = mul(R, sd);
      K.at(tag + 'sp' + side + sd, sOf(half[Math.min(2, half.length - 1)].x));
      K.detail = 0;
      const G = {
        n: half.length - 1,
        m,
        seen,
        fine: !!(fine && seen),
        framed: 1,
        X: (i) => U(half[i].x),
        Y: (k) => Ys[k],
        ok: (i, k) => i >= 0 && i < half.length - 1 && k >= 0 && k < m && Ys[k + 1] > lowOf(i) + 1.2,
        P: (d) => (u, y) => P(sg * u, sd * (gU(u, y) + d), y),
        N,
        sOf: (u) => sOf(sg * u),
        hw: (i, k) => (half[i].end ? 0.45 : colW(half[i], Ys[k]) / 2),
        w: 0.31 * sc,
        st: 0.17,
        gd: 0.42 * sc,
        ge: 0.35,
        gy: 0.12,
        top: 0.38,
        low: 0.42,
        o: seen ? { gain: 0.98, span1: 1, skip: 1 } : { gain: 0.72, skip: 1 },
      };
      const F = faceOf(K, G);
      for (let k = 0; k < m; k++) {
        runs(G, 0, G.n, k, (a, b) => F.girt(k + 1, a, b, 1, {}, seen && k % 2 === 1 ? 1 : 0));
        for (let i = 0; i < G.n; i++) {
          if (!G.ok(i, k)) continue;
          //
          //
          const x = (i >> 1) % 2 === 0 || !G.ok(i, k + 1);
          const kind = !seen
            ? x && !side
              ? 'X'
              : '/'
            : k === 0
              ? 'C'
              : x
                ? side && k < 4
                  ? 'A'
                  : 'X'
                : side && (k + i) % 2
                  ? '/'
                  : 'C';
          cell(F, kind, i, k, 1, x ? 1.1 : 1.0);
        }
      }
      //
      for (let i = 0; i < G.n; i++) {
        let k = 0;
        while (G.ok(i, k)) k++;
        const c0 = half[i],
          c1 = half[i + 1],
          hi = Ys[k] - 0.3,
          lo = Math.max(c0.yb, c1.yb) + 0.9;
        if (hi - lo > 1.3 && k > 0) F.st(U(c0.x) + 0.45, Math.max(c0.yb + 1.2, lo - 2.5), U(c1.x) - 0.45, hi, 1.1);
      }
    }
  }
  return cols;
}

export function buildMain(K) {
  const { W, E, T0, T1 } = K,
    S = K.span,
    Fr = spanFrame(K, T0, T1);
  S.Fr = Fr;
  W.flex = [-1e3, 1];
  K.env = { hw: () => S.TG, top: S.TOP, truss: 1 };
  const t = K.great[0],
    back = t.tF0;
  howe(K, Fr, S, {
    main: 1,
    cd: 0.75,
    cw: 1.0,
    sc: 0.62,
    counters: 7,
    posts: 1,
    open: K.D.openGirder ?? 1,
    tag: 'm',
    back: back > 2 ? back : 0,
  });
  W.flex = null;
  S.cols = arch(K, Fr, S, S.arch, { tag: 'ma', back: -back, pitch: 3.6, stone: t.top0 });
  W.flex = null;
  K.env = null;
  K.detail = 1;
  E.truss = {
    s0: T0,
    s1: T1,
    top: S.TOP,
    bot: S.TOP - Math.min(8, Math.max(S.depth, K.CH.span[2] || 8)),
    seat: S.seat,
    gauge: S.TG * 2,
    halfGauge: S.TG,
    panels: S.NP,
    chordWidth: S.CW,
    kind: 'arch',
  };
}

export function planSecondTowers(K, S) {
  const len = 7.6;
  const o = { S, sc: 0.8, nb: 2, u0: 2.7, bat: 0.17, fine: 0, rake: 0.04, tF: 0.5 };
  S.towers = [
    planGreatTower(K, [S.s0 - len, S.s0, K.G(S.s0 - 4, 0), 11], S.s0, 1, 2, o),
    planGreatTower(K, [S.s1, S.s1 + len, K.G(S.s1 + 4, 0), 11], S.s1, -1, 3, o),
  ];
  return S.towers;
}

export function buildSecond(K, S) {
  const { W, M, J } = K,
    Fr = spanFrame(K, S.s0, S.s1),
    { P, R, dirv } = Fr;
  K.open.push({ s0: S.s0, s1: S.s1 });
  W.flex = [-1e3, 1];
  K.env = { hw: () => S.TG, top: S.TOP, truss: 1 };
  //
  const cd = 0.9,
    cw = 0.9;
  howe(K, Fr, S, { cd, cw, sc: 0.75, counters: 2, tiers: 1, fine: 0, tag: 's', posts: 1 });
  for (const q of S.towers) buildGreatTower(K, q);
  W.flex = null;
  K.detail = 0;
  //
  //
  const [ta, tb] = S.towers,
    bk = ta.tF0 + 0.3;
  const kMax = Math.min(ta.kf[0], tb.kf[0]);
  let k1 = 2;
  while (k1 < kMax - 2 && K.line(k1) > S.BOT - S.Ln * (K.D.rise2 ?? 0.62)) k1++;
  const dc = 2.5,
    ds = 4.2;
  const y0 = K.line(k1) + 1.0,
    y1 = S.BOT - dc / 2 + 0.1,
    mid = S.Ln / 2;
  const A = archOf({
    s0: S.s0,
    s1: S.s1,
    inset: -bk,
    ys: y0,
    yc: y1,
    dc,
    ds,
    cc: 0.85,
    cs: 1.2,
    g0: S.TG + 0.25,
    g1: S.TG + 1.5,
    np: 16,
    pw: 2.1,
    steep: 0.3,
  });
  const Y = (x) => A.extY(x);
  S.arch2 = { y0, y1, Y };
  const env = { hw: (y) => A.g(y) - 0.2, top: S.TOP, truss: 1, arch: 1 };
  const era = K.D.arch2 ?? 'main',
    rw = 1.0;
  if (y1 - y0 > 6) {
    K.env = env;
    for (const sd of [-1, 1]) {
      const N = mul(R, sd),
        seen = sd > 0,
        q = { ...CHEAP, gain: seen ? 1.2 : 0.8, skip: 1, rib: 1, ...(seen ? { face1: 1 } : {}) };
      const Rn = K.at('sf' + sd, S.s0 + mid);
      K.detail = 0;
      const Q = (p, d = 0) => P(p[0], sd * (A.g(p[1]) + d), p[1]);
      const nseg = seen ? 32 : 20,
        panel = A.arc / nseg;
      for (const sg of [1, -1]) {
        const rc = (u) => sg * (A.depth(u) / 2 - A.cd(u) / 2),
          seed = Rn();
        for (let i = 0; i < nseg; i++) {
          const a = A.uAt((A.arc * i) / nseg),
            b = A.uAt((A.arc * (i + 1)) / nseg),
            c = (a + b) / 2,
            pa = A.at(a, rc(a)),
            pb = A.at(b, rc(b));
          M(sg > 0 ? 'chord' : 'tie', Q(pa), Q(pb), rw, A.cd(c), N, {
            ...q,
            s: S.s0 + pa[0],
            cut0: dirv(A.tan(a)),
            cut1: dirv(A.tan(b)),
            still: 1,
            seed,
            lam: i * panel + 0.01,
            ply: [2, 3],
            gap: 0.05,
            era,
            gain: q.gain * (sg > 0 ? 1.05 : 0.97),
          });
        }
      }
      for (let j = 0; j < A.np; j++) {
        const u0 = A.U[j],
          u1 = A.U[j + 1],
          um = (u0 + u1) / 2,
          s = S.s0 + A.at(um)[0];
        const ia = (u) => A.at(u, -(A.depth(u) / 2 - A.cd(u) * 0.8)),
          ea = (u) => A.at(u, A.depth(u) / 2 - A.cd(u) * 0.8);
        const [p0, p1] = um < 0 ? [ia(u0), ea(u1)] : [ia(u1), ea(u0)];
        M('diagonal', Q(p0, 0.2), Q(p1, 0.2), 0.3, 0.42, N, { ...q, s, era });
        if (seen)
          M('counter', Q(ea(um < 0 ? u0 : u1), -0.1), Q(ia(um < 0 ? u1 : u0), -0.1), 0.24, 0.32, N, {
            ...q,
            s,
            era,
            gain: q.gain * 0.88,
          });
        if (j > 0 && seen) {
          M(
            'endpost',
            Q(A.at(u0, -A.depth(u0) / 2 + 0.05), rw / 2 + 0.08),
            Q(A.at(u0, A.depth(u0) / 2 - 0.05), rw / 2 + 0.08),
            0.18,
            0.45,
            N,
            { ...q, s, era, gain: 0.95 },
          );
          if (j % 2)
            for (const sg of [1, -1]) {
              const c = A.cd(u0);
              J.strap(Q(A.at(u0, sg * (A.depth(u0) / 2 - c / 2)), rw / 2 + 0.18), dirv(A.tan(u0)), N, 0.6, 0.16, null, {
                shadow: false,
                s,
              });
            }
        }
      }
      //
      const top = S.BOT;
      for (let j = 1; j < S.NP; j++) {
        const x = j * S.pw,
          y = Y(x) - 0.3,
          s = S.s0 + x;
        if (top - y > 1.0)
          J.pack('post', P(x, sd * A.g(y), y), P(x, sd * S.TG, top + 0.2), N, 0.5, 0.5, {
            ...q,
            s,
            nd: 2,
            na: 2,
            cut0: UP,
            cut1: UP,
          });
      }
      for (let j = 0; j < S.NP; j++) {
        const left = j < S.NP / 2,
          a = j * S.pw,
          b = a + S.pw,
          [xo, xi] = left ? [a, b] : [b, a];
        const yo = Y(xo),
          yi = Y(xi),
          s = S.s0 + (a + b) / 2;
        if (top - yi < 2.0) continue;
        const n = Math.max(1, Math.round((top - yi) / 3.8));
        const G2 = (x, y, d) => {
          const yb = Y(x) - 0.3;
          return P(x, sd * (lerp(S.TG, A.g(yb), clamp((top - y) / Math.max(1, top - yb))) + d), y);
        };
        for (let i = 0; i < n; i++) {
          const hi = lerp(top, yi, i / n) - 0.3,
            lo = lerp(top, yi, (i + 1) / n) + 0.3;
          M('strut', G2(xo, lo, 0.35), G2(xi, hi, 0.35), 0.22, 0.36, N, { ...q, s, cut0: UP, cut1: UP });
          M('counter', G2(xi, lo, 0.15), G2(xo, hi, 0.15), 0.2, 0.3, N, {
            ...q,
            s,
            cut0: UP,
            cut1: UP,
            gain: q.gain * 0.9,
          });
          if (i) M('girt', G2(a, hi + 0.3, 0.5), G2(b, hi + 0.3, 0.5), 0.18, 0.34, N, { ...q, s });
        }
        if (yi - yo > 2.5) M('strut', G2(xo, yo + 0.6, 0.35), G2(xi, yi, 0.35), 0.22, 0.36, N, { ...q, s });
      }
      //
      //
      for (const e of [0, 1]) {
        const u = e ? 1 : -1,
          t = e ? tb : ta,
          sg = e ? 1 : -1,
          c = A.at(u),
          s = S.s0 + c[0],
          l = sd * A.g(c[1]);
        const tn = A.tan(u),
          tv = dirv(e ? [-tn[0], -tn[1]] : tn),
          nv = dirv(A.nrm(u));
        J.box(mad(P(c[0], l, c[1]), tv, 0.1), nv, tv, ds + 0.5, 0.5, rw + 0.5, { s });
        const xb = c[0] + sg * 0.5,
          o2 = { ...q, s, era: 'dark', rib: 0, face1: 0, env: { hw: () => 0.3, top: K.CAP_BOT, tower: 1, face: 1 } };
        for (let k = k1; k < t.kf[0]; k++)
          J.pack('post', P(xb, l, K.line(k + 1)), P(xb, l, K.line(k) - TS), N, 1.0, 1.0, { ...o2, nd: 2, na: 2 });
        if (t.sink > 0.3)
          J.pack('post', P(xb, l, t.top - t.sink + TS), P(xb, l, K.line(t.kf[0]) - TS), N, 1.0, 1.0, {
            ...o2,
            nd: 2,
            na: 2,
          });
        J.pack('post', P(xb, l, K.line(k1)), P(xb, l, y0 + 0.8), N, 1.0, 1.0, { ...o2, nd: 2, na: 2 });
        const kb = Math.min(t.kf[0], k1 + 3),
          xr = c[0] + sg * (t.tx(t.nb, K.line(kb)) - t.tF0 + 0.6);
        J.pack('raker', P(xr, l, K.line(kb) + 0.3), P(xb, l, y0), N, 0.8, 0.9, {
          ...o2,
          nd: 2,
          na: 2,
          cut0: UP,
          cut1: UP,
        });
      }
    }
    K.env = env;
    for (const e of [0, 1]) {
      const c = A.at(e ? 1 : -1),
        x = c[0] + (e ? 0.5 : -0.5),
        g = A.g(c[1]) + 1.2;
      M('sill', P(x, -g, y0 - 0.6), P(x, g, y0 - 0.6), 0.8, 1.1, UP, {
        ...CHEAP,
        skip: 1,
        open: 3,
        s: S.s0 + x,
        era: 'dark',
        ply: [2, 2],
        gap: 0.06,
      });
    }
    for (let j = 1; j < A.np; j++) {
      const u = A.U[j],
        lo = A.at(u, -(A.depth(u) / 2 - A.cd(u) / 2)),
        hi = A.at(u, A.depth(u) / 2 - A.cd(u) / 2),
        g = A.g(lo[1]),
        gh = A.g(hi[1]),
        s = S.s0 + lo[0];
      const nv = dirv(A.nrm(u));
      M('strut', P(lo[0], -g, lo[1]), P(lo[0], g, lo[1]), 0.4, 0.4, nv, { ...CHEAP, skip: 1, s, rib: 1 });
      M('strut', P(hi[0], -gh, hi[1]), P(hi[0], gh, hi[1]), 0.36, 0.36, nv, { ...CHEAP, skip: 1, s, rib: 1 });
      if (j < A.np - 1) {
        const u1 = A.U[j + 1],
          um = (u + u1) / 2,
          ri = (v) => -(A.depth(v) / 2 - A.cd(v) / 2),
          pm = A.at(um, ri(um)),
          gm = A.g(pm[1]),
          l1 = A.at(u1, ri(u1));
        M('strut', P(pm[0], -gm, pm[1]), P(pm[0], gm, pm[1]), 0.28, 0.28, dirv(A.nrm(um)), {
          ...CHEAP,
          skip: 1,
          s,
          rib: 1,
          gain: 0.9,
        });
        for (const e of [-0.4, 0.4])
          M('strut', P(lo[0], e * g, lo[1]), P(l1[0], e * A.g(l1[1]), l1[1]), 0.3, 0.3, nv, {
            ...CHEAP,
            skip: 1,
            s,
            rib: 1,
            gain: 0.9,
          });
      }
      if (j < A.np - 1) {
        const u1 = A.U[j + 1],
          l1 = A.at(u1, -(A.depth(u1) / 2 - A.cd(u1) / 2)),
          g1 = A.g(l1[1]);
        for (const e of [-1, 1])
          M('lateral', P(lo[0], e * g, lo[1]), P(l1[0], -e * g1, l1[1]), 0.2, 0.3, nv, {
            ...CHEAP,
            skip: 1,
            s,
            rib: 1,
            gain: 0.85,
          });
      }
    }
  }
  W.flex = null;
  K.env = null;
  K.detail = 1;
}
