//
//
//
import { IN, FT, ALLOW, pierReaction, sizeStringer, sizeHowe, sizeLeg, rodDia } from './eng.js';
import { TIE_TOP, RAIL_C, RAIL_H, PLATE, DROP } from './dims.js';
import { CROSS, TRUSS, ledge } from './site.js';
import {
  MAT,
  SHAPE,
  CL,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  nrm,
  mix,
  clamp,
  lerp,
  rng,
  keyOf,
  noise1,
  UP,
} from './kit.js';
import { prism } from './masonry.js';
import { MARKS, STONES, END } from './ledger.js';

export const BTIE_W = 8 * IN,
  BTIE_H = 8 * IN,
  BTIE_HALF = 1.55,
  BTIE_PITCH = 14 * IN;
const STR_TOP = TIE_TOP - BTIE_H + 0.5 * IN;
const BAY = 14 * FT,
  STOREY = 20 * FT,
  BATTER = 0.25,
  U0 = 54 * IN,
  UPLUMB = 30 * IN;

//
//
const SEATS = {
    '-44': -3.1996301763127115,
    '-40': -5.789947635098246,
    '-36': -7.7921799280576005,
    '-31': -12.985428815478018,
    '-27': -13.983664500377161,
    '-23': -15.371976577120373,
    '-19': -19.35979344644508,
  },
  TOWER_SEAT = -19.499850450786507;
const seat = (design, live, rise = 0.6, drop = 1.5) =>
  design !== undefined && live - design < rise && design - live < drop ? design : live;

export function buildCrossing(W) {
  const site = W.site,
    R = rng(1921);
  let scope = 'start';
  //
  const masonry = (k, fn) => {
    const Q = [R, TR, W.R];
    const held = Q.map((q) => q.at()),
      m = STONES[k] || Q.map((q, i) => keyOf('stone/' + k + '/' + i));
    Q.forEach((q, i) => q.at(m[i]));
    const r = fn();
    Q.forEach((q, i) => q.at(held[i]));
    return r;
  };
  const A0 = site.P(CROSS.s0, 0, 0),
    A1 = site.P(CROSS.s1, 0, 0),
    Lx = sub(A1, A0),
    Lh = Math.hypot(Lx[0], Lx[2]);
  const HD = [Lx[0] / Lh, 0, Lx[2] / Lh],
    RD = [-HD[2], 0, HD[0]],
    sc = Lh / (CROSS.s1 - CROSS.s0);
  const Y = (s, up = 0) => A0[1] + (Lx[1] * (s - CROSS.s0)) / (CROSS.s1 - CROSS.s0) + up;
  const C = (s, l, up) => {
    const t = (s - CROSS.s0) * sc;
    return [A0[0] + HD[0] * t + RD[0] * l, Y(s, up), A0[2] + HD[2] * t + RD[2] * l];
  };
  const G = (s, l) => {
    const p = C(s, l, 0);
    return site.gh(p[0], p[2]) - p[1];
  }; //
  const ALONG = nrm(Lx);
  const E = {
    W,
    site,
    R,
    C,
    Y,
    G,
    HD,
    RD,
    group: 0,
    bents: [],
    members: [],
    ledges: [],
    solids: [],
    footings: [],
    anchors: {},
  };
  const now = 1908;
  const M = (role, a, b, w, d, hint = UP, o = {}) => {
    const p = W.beam(a, b, w, d, hint, { role, group: E.group, scope, ...o });
    if (
      p &&
      !o.skip &&
      role !== 'decktie' &&
      role !== 'plank' &&
      role !== 'handrail' &&
      role !== 'railpost' &&
      p.L > 0.8
    )
      E.members.push({ a, b, size: Math.max(w, d), kind: role, up: p.ay, seed: p.seed });
    return p;
  };
  E.plates = [];
  const plate = (c, n, ax, l, w, bolts, host, q = {}) => {
    if (host) E.plates.push({ c, n, ax, l, w, bolts, host, ...q });
  };
  const proxy = (a, b, w, d, hint, of) => W.beam(a, b, w, d, hint, { role: 'proxy', cl: CL.FARONLY, of, mat: of.mat });
  const iron = (a, b, w, d, hint = UP, o = {}) =>
    W.beam(a, b, w, d, hint, { mat: MAT.IRON, cl: CL.MID, small: 1, ...o });
  const solid = (a, b, radius) => E.solids.push({ a, b, radius });
  E.M = M;
  const stone = (s0, s1, l0, l1, up, o = {}) =>
    masonry((o.kind || 'footing') + Math.round(s0 + s1), () => lay(s0, s1, l0, l1, up, o));
  const lay = (s0, s1, l0, l1, up, o) => {
    const sm = (s0 + s1) / 2,
      r = prism(W, {
        o: C(0, 0, 0),
        U: mul(HD, sc),
        V: RD,
        poly: [
          [s0, l0],
          [s1, l0],
          [s1, l1],
          [s0, l1],
        ],
        top: Y(sm, up),
        s: sm,
        embed: 1.4,
        keep: [0.12, 0.8],
        rough: o.kind?.startsWith('abutment') ? Y(sm, HEAD) : 0,
        ...o,
      });
    E.footings.push({ kind: o.kind || 'footing', s0, s1, l0, l1, top: r.top, bottom: r.bottom });
    W.foot.push({ c: C(sm, (l0 + l1) / 2, 0), U: HD, V: RD, hu: (s1 - s0) / 2 + 0.2, hv: (l1 - l0) / 2 + 0.2 });
    if (!o.depth && o.kind !== 'backwall') toes(s0, s1, l0, l1, r.top, o.batter ?? 0.1, sm, o.talus ?? 1);
    return r;
  };
  //
  const TR = rng(77 + 5);
  function toes(s0, s1, l0, l1, top, bat, sm, amt) {
    const sides = [
        [s0, l0, s1, l0, 0, -1],
        [s1, l0, s1, l1, 1, 0],
        [s1, l1, s0, l1, 0, 1],
        [s0, l1, s0, l0, -1, 0],
      ],
      ph = TR() * 50;
    for (const [a, b, c, d, ns, nl] of sides) {
      const L = Math.hypot(c - a, d - b),
        n = Math.ceil(L / 0.3);
      for (let i = 0; i < n; i++) {
        const t = (i + TR()) / n,
          drift = noise1(ph + t * L * 0.7 + ns * 7 + nl * 3);
        if (TR() > amt * (0.15 + drift * 1.1)) continue;
        const ms = lerp(a, c, t),
          ml = lerp(b, d, t);
        let off = bat * Math.max(0, top - 0.3 - Y(ms, G(ms + ns * 0.5, ml + nl * 0.5)));
        const g0 = G(ms + ns * (off + 0.3), ml + nl * (off + 0.3));
        off = bat * Math.max(0, top - Y(ms, g0));
        const r = (0.1 + 0.32 * TR() ** 2.4) * (0.6 + 0.7 * drift),
          o = off + r * 0.6 + TR() ** 2 * (0.4 + 1.3 * drift);
        const gs = ms + ns * o,
          gl = ml + nl * o,
          g = G(gs, gl);
        if (Y(gs, g) > top - 0.5 || Math.abs(G(gs + ns, gl + nl) - g) > 0.8 || Math.abs(g - g0) > 1.5) continue;
        if (
          E.footings.some(
            (f, j) =>
              j < E.footings.length - 1 &&
              gs > f.s0 - 0.4 &&
              gs < f.s1 + 0.4 &&
              gl > f.l0 - 0.4 &&
              gl < f.l1 + 0.4 &&
              f.top > Y(gs, g),
          )
        )
          continue;
        const p = C(gs, gl, g - r * 0.15),
          an = TR() * 6.283,
          ax = nrm([Math.cos(an), TR.s(0.35), Math.sin(an)]),
          ln = r * TR.r(1.7, 2.6);
        W.part(
          TR() < 0.7 ? SHAPE.CHUNK : SHAPE.LUMP,
          MAT.ROCK,
          mad(p, ax, -ln / 2),
          ax,
          [TR.s(0.4), 1, TR.s(0.4)],
          ln,
          r * TR.r(0.5, 0.8),
          r,
          {
            cl: CL.MID,
            keep: [0.3, 0.8],
            flex: null,
            s: sm,
            seed: TR(),
            gnd: p[1] - 0.5 - r * 0.5,
            tone: TR.r(0.5, 0.75),
            wear: 0.8,
            rubble: 1,
          },
        );
      }
    }
  }
  E.stone = stone;
  const stain = (p, w, len_, rust, k = 0.85) => (W.stains ||= []).push({ p, w, len: len_, rust, k });
  const underDeck = (s, top) =>
    masonry('stain' + Math.round(s * 2), () => {
      for (const l of [-SC, SC]) stain(C(s, l + R.s(0.2), top), 0.7, 4, 1, 0.7);
      stain(C(s, 0, top), 0.8, 5, 0);
    });
  //
  const str = sizeStringer(BAY) || { n: 4, w: 8 * IN, d: 18 * IN };
  //
  const AV = STR_TOP - TRUSS.topUp,
    UNI = AV - str.d < 0.25;
  const SD = UNI ? AV : str.d,
    SW = str.w,
    SN = UNI ? 3 : str.n,
    GAP = 1.5 * IN;
  const SCW = SN * SW + (SN - 1) * GAP,
    SC = 0.78;
  const STR_BOT = STR_TOP - SD,
    CAP_D = 14 * IN,
    POST = 12 * IN,
    CAP_BOT = STR_BOT - CAP_D;
  Object.assign(E, { strD: SD, strBot: STR_BOT, capBot: CAP_BOT, strTop: STR_TOP });
  const tL = TRUSS.s1 - TRUSS.s0,
    NP = TRUSS.panels,
    PNL = tL / NP;
  const T = sizeHowe(tL, 50, TRUSS.depth - 0.4, NP);
  const CD = T.chord.d,
    CW = T.chord.w,
    CG = 3.25 * IN,
    CP = CW + CG,
    CTW = T.chord.n * CW + (T.chord.n - 1) * CG;
  const TG = TRUSS.halfGauge,
    TOP = TRUSS.topUp,
    BOT = TOP - TRUSS.depth; //
  const BOLSTER = 12 * IN,
    SEAT = BOT - BOLSTER,
    HEAD = SEAT + 1.2; //
  E.truss = { ...T, s0: TRUSS.s0, s1: TRUSS.s1, top: TOP, bot: BOT, seat: SEAT, gauge: TG * 2, chordWidth: CTW };
  //
  const tl = ledge('tower'),
    al = ledge('abutment');
  const tw1 = TRUSS.s0,
    tw0 = TRUSS.s0 - BAY;
  //
  //
  const ub = (up, top = CAP_BOT) => U0 + BATTER * Math.max(0, top - up);
  function planBent(s, kind = 'bent') {
    let h = 3,
      hi = 0,
      lo = 0;
    for (let it = 0; it < 4; it++) {
      const w = ub(CAP_BOT - h) + 0.4;
      const gs = [];
      for (let k = -5; k <= 5; k++) gs.push(G(s, (w * k) / 5));
      hi = Math.max(...gs);
      lo = Math.min(...gs);
      h = Math.max(0.3, CAP_BOT - (hi + 0.5) - POST);
    }
    hi = seat(SEATS[Math.round(s)], hi);
    h = Math.max(0.3, CAP_BOT - (hi + 0.5) - POST);
    //
    let k = Math.floor(h / STOREY),
      rem = h - k * STOREY,
      lines = [CAP_BOT];
    let H0 = h;
    if (k >= 1 && rem < 1.3) {
      H0 = k * STOREY;
      rem = 0;
    } else if (k >= 1 && rem < 2.6) {
      //
      for (let i = 1; i < k; i++) lines.push(CAP_BOT - i * STOREY);
      const half = (STOREY + rem) / 2;
      lines.push(lines[lines.length - 1] - half, CAP_BOT - h);
      lines.done = 1;
    }
    if (!lines.done) {
      for (let i = 1; i <= k; i++) lines.push(CAP_BOT - i * STOREY);
      if (rem > 0.01 || k === 0) lines.push(CAP_BOT - H0);
    }
    return { s, kind, H: H0, lines: [...lines], base: lines[lines.length - 1] - POST, gHi: hi, gLo: lo };
  }
  const LR = rng(4410); //
  //
  const pin = (c, n, m, r = 0.055) => W.bolt(c, n, m, r, { keep: [0.075, 0.8], seed: LR() });
  //
  function brace(role, P2, N, u0, v0, u1, v1, t, w, posts, back, o = {}) {
    const du = u1 - u0,
      dv = v1 - v0,
      L = Math.hypot(du, dv);
    if (L < 0.8) return null;
    //
    const e0 = o.ext ?? LR.r(0.2, 0.36),
      e1 = o.ext1 ?? o.ext ?? LR.r(0.2, 0.36);
    if (o.vary) {
      const v = LR.pick([0.8, 1, 1, 1.2]);
      w *= o.stock || v;
    }
    const m = M(
      role,
      P2(u0 - (du / L) * e0, v0 - (dv / L) * e0),
      P2(u1 + (du / L) * e1, v1 + (dv / L) * e1),
      t,
      w,
      N,
      o.opt || {},
    );
    for (const [a0, b0, a1, b1, pm] of posts) {
      const pu = a1 - a0,
        pv = b1 - b0,
        den = du * pv - dv * pu;
      if (Math.abs(den) < 1e-6) continue;
      const q = ((a0 - u0) * pv - (b0 - v0) * pu) / den,
        r = ((a0 - u0) * dv - (b0 - v0) * du) / den;
      if (q < -0.06 || q > 1.06 || r < -0.15 || r > 1.15) continue;
      const c = P2(u0 + du * q, v0 + dv * q);
      //
      const two = o.pair && (q < 0.05 || q > 0.95),
        sp = 0.075;
      for (const k of two ? [-1, 1] : [0]) {
        const cc = P2(
          u0 + du * q + k * ((du / L) * sp - (dv / L) * sp * 0.45),
          v0 + dv * q + k * ((dv / L) * sp + (du / L) * sp * 0.45),
        );
        pin(mad(cc, N, t / 2), N, m);
      }
      if (pm && back) pin(mad(c, N, -(t / 2 + back)), mul(N, -1), pm);
    }
    return m;
  }
  const IR = rng(7331); //
  //
  const later = [],
    heads = new Map(),
    XR = rng(2718);
  const after = (fn) => {
    const g = E.group,
      fl = W.flex,
      k = scope + '+' + (nth[scope] = (nth[scope] || 0) + 1);
    later.push(() => {
      E.group = g;
      W.flex = fl;
      at_(k);
      fn();
    });
  };
  const pin2 = (c, n, m, r = 0.055) => W.bolt(c, n, m, r, { keep: [0.075, 0.8], seed: XR() });
  const mend = (y) => ({ added: y });
  //
  function scab(host, N, full, year) {
    if (!host) return;
    const n0 = host.first || 0;
    heads.set(
      host,
      W.parts.slice(n0).filter((q) => q.host === host && q.shape === SHAPE.BOLT),
    );
    after(() => fit(host, N, full, mend(year)));
  }
  function fit(host, N, full, o) {
    const L = full ? host.L - IR.r(0.05, 0.3) : Math.min(host.L * 0.65, IR.r(1.8, 2.8)),
      mid = full ? host.L / 2 : clamp(host.L * IR.r(0.35, 0.65), L / 2 + 0.3, host.L - L / 2 - 0.3);
    //
    const t = full ? 4 * IN : 3.5 * IN,
      c = mad(
        mad(mad(host.o, host.ax, mid), N, host.hy + t / 2 - 0.003),
        host.az,
        (IR() < 0.5 ? -1 : 1) * (full ? 0.035 : IR.r(0, 0.02)),
      );
    const ax = nrm(mad(host.ax, host.az, full ? 0 : IR.s(0.018)));
    const m = M(host.role, mad(c, ax, -L / 2), mad(c, ax, L / 2), t, host.hz * 2 * (full ? 1 : 0.9), N, {
      skip: 1,
      onto: host,
      ...o,
    });
    if (!m) return;
    host.flat = m.flat = 1;
    //
    const under = (x) => Math.abs(x - mid) < L / 2;
    for (const q of heads.get(host))
      if (under(dot(sub(q.o, host.o), host.ax))) {
        q.o = mad(q.o, N, t);
        q.c = mad(q.o, q.ax, q.L / 2);
        q.host = m;
        (m.bolts ||= []).push([dot(sub(q.o, m.o), m.ax), m.hy, dot(sub(q.o, m.o), m.az), 1, 0]);
      }
    host.bolts = (host.bolts || []).filter((b) => !under(b[0]) || b[3] < 0);
    const at = full ? [0.35, 0.65] : [0.12, 0.32, 0.68, 0.88];
    at.forEach((u, i) =>
      pin2(mad(mad(mad(c, ax, (u - 0.5) * L), host.az, (i % 2 ? 1 : -1) * host.hz * 0.35), N, t / 2), N, m),
    );
  }
  const since = { [-1]: 1, 1: 2 },
    twins = { [-1]: 2, 1: 3 };
  //
  const mark = (role, ...r) => {
    const i = W.parts.length,
      m = brace(role, ...r);
    if (m) m.first = i;
    return m;
  };
  const when = () => IR.pick([1902, 1905, 1905, 1907]);
  let nRep = 0;
  //
  const repair = (chance) => (R() < chance * 0.6 && nRep < 5 ? (nRep++, { renew: now - R.i(2) }) : {});
  //
  const nth = {};
  const at_ = (k) => {
    scope = k;
    const Q = [R, LR, IR, XR, W.R];
    const m = MARKS[k];
    if (!m) {
      Q.forEach((q, i) => q.at(keyOf(k + '/' + i)));
      return;
    }
    Q.forEach((q, i) => q.at(m[i]));
    [nRep, since[-1], since[1], twins[-1], twins[1]] = m.slice(5);
  };
  let bid = 0;
  function frameBent(b, o = {}) {
    const s = b.s,
      a = o.post || POST,
      twin = o.twin ? 1 : 0;
    if (b.H < 0.55) {
      //
      const w = 2.1;
      stone(s - 0.4, s + 0.4, -w, w, STR_BOT - 6 * IN, { course: 0.35, coping: 0.25 });
      M('sill', C(s, -1.9, STR_BOT - 3 * IN), C(s, 1.9, STR_BOT - 3 * IN), 6 * IN, 14 * IN, UP);
      b.masonry = true;
      b.posts = [];
      return b;
    }
    E.group = 10 + bid++;
    at_('bent' + bid);
    W.flex = [Y(s, b.base), 1 / (b.H + 1)];
    b.flex = W.flex;
    const ext = o.capHalf || [2.0, 2.0];
    M('cap', C(s, -ext[0], STR_BOT - CAP_D / 2), C(s, ext[1], STR_BOT - CAP_D / 2), CAP_D, a, UP);
    solid(C(s, -ext[0], STR_BOT - 0.18), C(s, ext[1], STR_BOT - 0.18), 0.22);
    if (s < TRUSS.s0 && b.H > 2) {
      E.ledges.push(
        { s, lat: bid % 3 ? 1.75 : -1.6, drop: -STR_BOT, where: 'bent' },
        { s: s + 2, lat: SC + SCW / 2, drop: -STR_TOP, where: 'bent' },
      );
    }
    const nI = Math.floor((ub(b.lines[b.lines.length - 1]) - UPLUMB) / 2.44);
    const lineU = (f, sd, up) => sd * (f === 0 ? UPLUMB : lerp(UPLUMB, ub(up), f));
    const fr = [0, ...Array.from({ length: nI }, (_, i) => (i + 1) / (nI + 1)), 1];
    b.stories = [];
    for (let k = 0; k + 1 < b.lines.length; k++) {
      at_('bent' + bid + '.' + k);
      const yT = b.lines[k] - (k ? POST : 0),
        yB = b.lines[k + 1];
      if (yT - yB < 0.3) continue;
      const bottom = k + 2 === b.lines.length,
        posts = [],
        sillU = ub(yB - POST) + 0.35,
        tail = () => sillU + (bottom ? 0 : LR.r(0, 0.3));
      M('sill', C(s, -tail(), yB - POST / 2), C(s, tail(), yB - POST / 2), POST, a, UP, bottom ? { creo: 0.4 } : {});
      for (const sd of [-1, 1])
        for (const f of fr) {
          const u0 = lineU(f, sd, yB),
            u1 = lineU(f, sd, yT);
          //
          const wide = bottom && k && f < 1 ? 14 * IN : a,
            lean = f === 0 ? IR.s(0.025) : 0;
          const m = M(f ? 'batter' : 'post', C(s, u0 + lean, yB), C(s, u1, yT), a, wide, HD, { cut0: UP, cut1: UP });
          posts.push([u0, yB, u1, yT, m, f, sd]);
          if (f === 1) solid(C(s, u0, yB), C(s, u1, yT), 0.2);
          //
          if (f === 1 && !k)
            for (const sg of [-1, 1])
              plate(
                C(s + (sg * a) / 2, u1, yT),
                mul(HD, sg),
                nrm(mad(UP, RD, (u1 - u0) / (yT - yB))),
                0.5,
                0.1,
                [-0.32, 0.32],
                m,
              );
        }
      b.stories.push({ yT, yB, posts });
      const off = a / 2,
        P2 = (sg, t) => (u, v) => C(s + sg * (off + t / 2), u, v);
      const hh = yT - yB,
        wd = 2 * ub(yB),
        bt = 4 * IN,
        bw = 10 * IN;
      const eT = yT - 0.25,
        eB = yB + 0.25;
      if (hh > 1.6 && b.kind !== 'end') {
        const flip = (bid + k) % 2 ? 1 : -1;
        const nx = wd > 1.9 * hh ? 2 : 1;
        //
        const midS = hh > 4.4 && ((bottom && k > 0) || IR() < 0.3) ? (IR() < 0.5 ? 1 : -1) : 0,
          behind = { [-1]: [], 1: [] };
        for (let q = 0; q < nx; q++) {
          const A = nx === 1 ? -1 : q ? 0.0 : -1,
            Bq = nx === 1 ? 1 : q ? 1 : -0.0;
          const U = (c, y, e) => (c === 0 ? e * UPLUMB : c * (ub(y) - 0.02));
          const ro = repair(0.13),
            lap = { pair: 1, vary: 1 };
          const j0 = IR.r(0, 0.18),
            j1 = IR.r(0, 0.18),
            j2 = IR.r(0, 0.18),
            j3 = IR.r(0, 0.18),
            hv = bottom && k > 0 ? 1.2 : 1;
          const f0 = mark(
            'sway',
            P2(flip, bt),
            mul(HD, flip),
            U(A, eB + j0, Bq),
            eB + j0,
            U(Bq, eT - j1, A),
            eT - j1,
            bt,
            bw * hv,
            posts,
            a,
            {
              ...lap,
              stock: hv > 1 ? 1 : 0,
              ext: A ? LR.r(0.2, 0.38) : 0.1,
              ext1: Bq ? LR.r(0.2, 0.38) : 0.1,
              opt: ro,
            },
          );
          const f1 =
            hh > 2.4
              ? mark(
                  'sway',
                  P2(-flip, bt),
                  mul(HD, -flip),
                  U(Bq, eB + j2, A),
                  eB + j2,
                  U(A, eT - j3, Bq),
                  eT - j3,
                  bt,
                  bw * hv,
                  posts,
                  0,
                  { ...lap, stock: hv > 1 ? 1 : 0, ext: Bq ? LR.r(0.2, 0.38) : 0.1, ext1: A ? LR.r(0.2, 0.38) : 0.1 },
                )
              : null;
          const pick = IR();
          behind[flip].push(f0);
          behind[-flip].push(f1);
          if (midS !== flip && pick < 0.35) scab(f0, mul(HD, flip), pick < 0.12 && k > 0, when());
          else if (midS !== -flip && pick > 0.75) scab(f1, mul(HD, -flip), false, when());
        }
        if (midS)
          after(() => {
            const sg = midS,
              y = (yT + yB) / 2 + IR.s(0.3),
              st = 4 * IN,
              sl = ub(y) + 0.2,
              P = (u, v) => C(s + sg * (off + bt + st / 2), u, v),
              yr = mend(IR.pick([1895, 1899, 1902]));
            const m = M('sash', P(-sl - IR.r(0, 0.2), y), P(sl + IR.r(0, 0.2), y), st, 10 * IN, mul(HD, sg), yr);
            for (const p of posts) {
              const u = lerp(p[0], p[2], (y - yB) / hh),
                at = C(s + sg * (off + bt / 2), u, y);
              //
              const clearOf = (f) => {
                if (!f) return true;
                const r = sub(at, f.c);
                return Math.abs(dot(r, f.az)) > f.hz + 0.3;
              };
              if (behind[sg].every(clearOf))
                M('block', [at[0], at[1] - 0.16, at[2]], [at[0], at[1] + 0.16, at[2]], bt, 0.26, HD, {
                  skip: 1,
                  ...yr,
                });
              pin2(mad(P(u, y), HD, (sg * st) / 2), mul(HD, sg), m);
            }
          });
        if (k) {
          const sl = ub(b.lines[k]) + 0.2;
          for (const sg of [-1, 1])
            if (sg > 0 || o.twinSash !== false) {
              const y = b.lines[k] - POST / 2,
                st = 4 * IN;
              const m = M(
                'sash',
                P2(sg, st)(-sl - LR.r(0, 0.25), y),
                P2(sg, st)(sl + LR.r(0, 0.25), y),
                st,
                10 * IN,
                mul(HD, sg),
              );
              for (const p of posts) pin(mad(P2(sg, st)(p[2], y + LR.s(0.03)), HD, (sg * st) / 2), mul(HD, sg), m);
            }
        }
        //
        if (o.sister && o.sister.k === k) {
          const p = posts.find((p) => p[6] === o.sister.sd && p[5] === (o.sister.f ?? 0));
          if (p) {
            const wS = 8 * IN,
              d = -p[6] * (a / 2 + wS / 2);
            const m = M('helper', C(s, p[0] + d, yB), C(s, p[2] + d, yT), a * 0.96, wS, HD, {
              cut0: UP,
              cut1: UP,
              built: now,
              renew: now,
            });
            E.group++;
            for (let y = yB + 0.9; y < yT - 0.5; y += 1.5)
              for (const sg of [-1, 1]) {
                const u = lerp(p[0], p[2], (y - yB) / (yT - yB)),
                  so = s + sg * (off + 0.01);
                iron(C(so, u - Math.sign(d) * 0.1, y), C(so, u + d + Math.sign(d) * 0.07, y), 0.1, 0.02, UP, {
                  host: m,
                });
                for (const q of [u, u + d])
                  W.part(SHAPE.NUT, MAT.IRON, C(so + sg * 0.01, q, y), mul(HD, sg), UP, 0.03, 0.028, 0.028, {
                    cl: CL.TINY,
                  });
              }
          }
        }
      }
    }
    W.flex = null;
    //
    const w = ub(b.base) + 0.5;
    if (b.base - b.gLo > 2.5) {
      stain(C(s, w, b.base), 0.6, 4, b.s > -25);
      underDeck(s, b.base);
    }
    stone(s - 0.36 - (twin ? 0.2 : 0), s + 0.36, -w, w, b.base, { batter: 1 / 10, course: 0.4, coping: 0.28 });
    return b;
  }
  function bay(A, B, braced, idx) {
    E.group = 100 + idx;
    if (!A.stories || !B.stories) return;
    const n = Math.min(A.stories.length, B.stories.length);
    const flip = idx % 2;
    for (let k = 0; k < n; k++) {
      const sa = A.stories[k],
        sb = B.stories[k],
        shared = Math.abs(sa.yB - sb.yB) < 0.01 && Math.abs(sa.yT - sb.yT) < 0.01;
      const yB = Math.max(sa.yB, sb.yB),
        yT = Math.min(sa.yT, sb.yT);
      W.flex = [(A.flex[0] + B.flex[0]) / 2, 1 / ((A.H + B.H) / 2 + 1)];
      for (const sd of [-1, 1]) {
        at_('bay' + idx + '.' + k + '.' + sd);
        const N = nrm(add(mul(RD, sd), [0, BATTER, 0])),
          t = 4 * IN;
        const pl = (out) => (s, y) => C(s, sd * (ub(y) + out), y);
        //
        const girt = (y0, wid) => {
          const sg = flip ? 1 : -1,
            y = y0 + sg * 0.13,
            gt = k && IR() < 0.35 ? 6 * IN : t,
            P = pl(POST / 2 + gt / 2),
            stag = LR.r(0.035, 0.06);
          const ya = y + sg * IR.r(0, 0.05),
            yb = y + sg * IR.r(0, 0.05),
            Y2 = (x) => lerp(ya, yb, (x - A.s) / (B.s - A.s));
          const x0 = A.s - LR.r(0.3, 0.6),
            x1 = B.s + LR.r(0.3, 0.6);
          const m = M('girt', P(x0, Y2(x0)), P(x1, Y2(x1)), gt, wid, N);
          m.first = W.parts.length;
          for (const S of [A, B]) pin(mad(P(S.s + LR.s(0.03), Y2(S.s) + sg * stag * 0.6), N, gt / 2), N, m);
          const pick = IR();
          if (pick < 0.2 && gt === t) scab(m, N, false, when());
        };
        const tied = shared && !(k === A.stories.length - 1 && k === B.stories.length - 1);
        if (tied) girt(sa.yB + 0.27, 10 * IN);
        if (!braced || yT - yB < 2.5) continue;
        const o1 = POST / 2 + t / 2;
        const posts = [A, B].map((S) => [
          S.s,
          yB - 1,
          S.s,
          yT + 1,
          S.stories[k].posts.find((p) => p[5] === 1 && p[6] === sd)[4],
        ]);
        //
        const halves = yT - yB > 4.4 ? 2 : 1,
          ph = (yT - yB) / halves;
        if (halves > 1) girt(yB + ph, 10 * IN);
        for (let h = 0; h < halves; h++) {
          const lo = yB + h * ph + (h ? 0.62 : tied ? 0.9 : 0.4) + IR.r(-0.04, 0.16),
            hi = yB + (h + 1) * ph - (h < halves - 1 ? 0.62 : 0.5) - IR.r(-0.04, 0.16);
          //
          const [sa0, sb0] = sd > 0 ? [A.s, B.s] : [B.s, A.s];
          const lap = { pair: 1, vary: 1, ext: LR.r(0.16, 0.3), ext1: LR.r(0.16, 0.28) };
          if (!h) lap.ext = LR.r(0.14, 0.24);
          const low = k === n - 1 && !h,
            pick = IR(),
            hot = k > 0 || (n === 1 && idx > 1),
            dbl = hot && idx === twins[sd] && !h;
          const heavy = low && !dbl && IR() < 0.5,
            ot = heavy ? 6 * IN : t;
          const ob = mark('brace', pl(POST / 2 + ot / 2), N, sa0, lo, sb0, hi, ot, 10 * IN, posts, 0, {
            ...lap,
            stock: heavy ? 1.2 : 0,
            opt: sd > 0 ? repair(0.3) : {},
          });
          //
          if (dbl) {
            twins[sd] = idx + 2 + IR.i(2);
            scab(ob, N, true, when());
            since[sd] = 0;
          } else if (!heavy && since[sd] > 0 && (pick < (k ? 0.6 : 0.3) || since[sd] > 4)) {
            scab(ob, N, false, when());
            since[sd] = 0;
          } else since[sd]++;
          //
          const inset = (sa0 < sb0 ? 1 : -1) * IR.r(0.08, 0.14);
          brace(
            'brace',
            pl(-o1),
            mul(N, -1),
            sb0 - inset,
            lo + IR.s(0.12),
            sa0 + inset,
            hi + IR.s(0.12),
            t,
            10 * IN,
            [],
            0,
            { ext: 0.16, vary: 1 },
          );
        }
      }
    }
    W.flex = null;
  }
  //
  const runN = Math.max(1, Math.round((tw0 - CROSS.s0) / BAY)),
    runStep = (tw0 - CROSS.s0) / runN;
  const walk = -1;
  E.walk = walk;
  const near = [];
  for (let i = 0; i < runN; i++) near.push(planBent(CROSS.s0 + i * runStep, i === 0 ? 'end' : 'bent'));
  //
  //
  const designed = (b) =>
    SEATS[Math.round(b.s)] !== undefined ? CAP_BOT - (SEATS[Math.round(b.s)] + 0.5) - POST : b.H;
  const tall = near.filter((b) => designed(b) > 4);
  const ref = tall[Math.floor(tall.length * 0.45)];
  E.refuges = ref && ref.H > 1 ? [{ s: ref.s, sd: 1, b: ref }] : [];
  const sis = near.filter((b) => designed(b) > 7);
  near.forEach((b, i) => {
    let sister = null;
    if (sis.length && b === sis[sis.length - 1]) sister = { k: 0, sd: 1, f: 1 };
    else if (sis.length > 2 && b === sis[1]) sister = { k: Math.max(0, b.lines.length - 2), sd: -1, f: 0 };
    else if (sis.length > 3 && b === sis[sis.length - 2]) sister = { k: 1, sd: 1, f: 1 };
    frameBent(b, { capHalf: [walk < 0 ? 2.35 : 2.0, walk > 0 ? 2.35 : 2.0], sister });
  });
  //
  const tower = { s0: tw0, s1: tw1 };
  {
    E.group = 60;
    const ledgeU = tl?.up;
    const TWU = TG + 0.1,
      TW_B = 1 / 6,
      RAKE0 = 1 / 12,
      RAKE1 = 1 / 40;
    const capD = 16 * IN,
      head = SEAT - capD; //
    let gTop = -1e9;
    for (let s = tw0 - 1; s <= tw1 + 0.4; s += 0.7) for (let l = -4; l <= 4; l += 1) gTop = Math.max(gTop, G(s, l));
    gTop = seat(TOWER_SEAT, gTop, 1.5, 3);
    //
    let baseTop = clamp(
      Math.max(gTop, ledgeU !== undefined && Math.abs(ledgeU - gTop) < 1 ? ledgeU : gTop) + 2.5,
      head - 30,
      Math.max(gTop + 0.5, head - 4),
    );
    const sillD = 14 * IN,
      foot = baseTop + sillD,
      Ht = head - foot;
    const nS = Math.max(1, Math.round(Ht / STOREY)),
      sh = Ht / nS;
    const load = pierReaction(BAY, tL) + ((12 + 3) * tL) / 2 + (12 * BAY) / 2;
    const leg = sizeLeg(load * 0.36, sh - 0.4),
      la = Math.max(leg.a, 14 * IN);
    const dep = (y) => head - y;
    const fS = (e, y) => (e ? tw1 - 0.15 + RAKE1 * dep(y) : tw0 - RAKE0 * dep(y));
    const fL = (sd, y) => sd * (TWU + TW_B * dep(y));
    const at = (e, sd, y, ds = 0, dl = 0) => C(fS(e, y) + ds, fL(sd, y) + dl, y);
    Object.assign(tower, {
      top: SEAT,
      base: baseTop,
      H: Ht,
      stories: nS,
      feet: [
        [fS(0, foot), fL(-1, foot)],
        [fS(1, foot), fL(1, foot)],
      ],
    });
    const o0 = fS(0, foot) - 0.85,
      o1 = fS(1, foot) + 0.6,
      ow = fL(1, foot) + 0.75;
    //
    const baseAbs = stone(o0, o1, -ow, ow, baseTop, {
      batter: 1 / 14,
      course: 0.5,
      coping: 0.38,
      kind: 'tower-base',
      keep: [0.16, 0.85],
    }).top;
    at_('tower');
    W.flex = [Y(tw0, baseTop), 1 / (Ht + 4)];
    for (const sd of [-1, 1])
      for (const e of [0, 1]) {
        stain(C(e ? o1 : o0, sd * fL(1, foot), baseTop), 0.7, 3.5, 1);
        stain(C(fS(e, foot), sd * ow, baseTop), 0.8, 3.5, 0);
      }
    const lines = Array.from({ length: nS + 1 }, (_, i) => head - i * sh);
    const pair = (la + 0.06) / 2; //
    const front2 = leg.n >= 2;
    for (const e of [0, 1]) {
      //
      const lc = fL(1, head) + 0.7;
      M('cap', C(fS(e, head), -lc, SEAT - capD / 2), C(fS(e, head), lc, SEAT - capD / 2), capD, la + 0.04, UP);
      for (let k = 0; k < nS; k++)
        for (const sd of [-1, 1]) {
          const yT = lines[k],
            yB = lines[k + 1];
          for (const q of front2 ? [-1, 1] : [0])
            M('batter', at(e, sd, yB, 0, q * pair), at(e, sd, yT, 0, q * pair), la, la, HD, { cut0: UP, cut1: UP });
          solid(at(e, sd, yB), at(e, sd, yT), 0.35);
          if (k)
            iron(
              at(e, sd, yT + 0.45, (e ? 1 : -1) * (la / 2 + 0.01)),
              at(e, sd, yT - 0.45, (e ? 1 : -1) * (la / 2 + 0.01)),
              0.02,
              la * 1.6,
              HD,
            );
        }
    }
    for (const sd of [-1, 1])
      for (const q of [-1, 1]) {
        const p0 = at(0, sd, foot, -0.55, q * pair),
          p1 = at(1, sd, foot, 0.4, q * pair);
        p0[1] = p1[1] = baseAbs + sillD / 2;
        M('sill', p0, p1, sillD, la, UP, { creo: 0.4 });
      }
    const oT = la / 2,
      oL = pair + la / 2;
    for (let k = 0; k < nS; k++) {
      const yT = lines[k],
        yB = lines[k + 1];
      at_('tower.' + k);
      //
      const gt = 6 * IN,
        bt = 6 * IN;
      const ys = [yT - 0.35];
      if (k === nS - 1) ys.push(yB + 0.35);
      for (const y of ys) {
        for (const sd of [-1, 1])
          for (const io of [1, -1]) {
            const N = mul(RD, sd * io),
              dl = sd * io * (oL + gt / 2);
            const m = M('girt', at(0, sd, y, -LR.r(0.4, 0.65), dl), at(1, sd, y, LR.r(0.4, 0.5), dl), 12 * IN, gt, UP);
            for (const e of [0, 1])
              for (const q of io > 0 ? [-1, 1] : [0])
                pin(at(e, sd, y + q * 0.06, q * 0.08, dl + (sd * io * gt) / 2), N, m);
          }
        for (const e of [0, 1])
          for (const io of [1, -1]) {
            const sg = (e ? 1 : -1) * io,
              ds = sg * (oT + gt / 2),
              yy = y - 0.3 * (y > (yT + yB) / 2 ? 1 : -1);
            const m = M(
              'sash',
              at(e, -1, yy, ds, -(oL + 0.1 + (io > 0 ? LR.r(0.15, 0.4) : 0))),
              at(e, 1, yy, ds, oL + 0.1 + (io > 0 ? LR.r(0.15, 0.4) : 0)),
              12 * IN,
              gt,
              UP,
            );
            for (const sd of [-1, 1])
              for (const q of [-1, 1]) pin(at(e, sd, yy, ds + (sg * gt) / 2, q * pair), mul(HD, sg), m);
          }
      }
      const a = yT - 0.8,
        b = yB + (k === nS - 1 ? 0.9 : 0.1);
      //
      for (const sd of [-1, 1]) {
        const l = (y) => fL(sd, y),
          s0 = (y) => fS(0, y) + oT,
          s1 = (y) => fS(1, y) - oT;
        M('strut', C(s0(b), l(b), b), C(s1(a), l(a), a), 10 * IN, 12 * IN, RD, {
          cut0: HD,
          cut1: HD,
          ...(sd > 0 && k === 0 ? { renew: now - 1 } : {}),
        });
        //
        const cm = C((s0(b) + s1(a)) / 2, (l(a) + l(b)) / 2, (a + b) / 2),
          d1 = nrm(sub(C(s1(b), l(b), b), cm));
        M('strut', C(s0(a), l(a), a), mad(cm, d1, -0.2), 10 * IN, 12 * IN, RD, { cut0: HD });
        M('strut', mad(cm, d1, 0.2), C(s1(b), l(b), b), 10 * IN, 12 * IN, RD, { cut1: HD });
        const o = mad(cm, RD, sd * 5.5 * IN);
        iron(mad(o, d1, -0.8), mad(o, d1, 0.8), 0.025, 0.14, RD, { cl: CL.MAIN });
        for (const q of [-0.65, 0, 0.65]) pin(mad(mad(o, d1, q), RD, sd * 0.012), mul(RD, sd), null);
      }
      //
      for (const e of [0, 1]) {
        const sg = e ? 1 : -1,
          N = mul(HD, sg);
        const posts = [-1, 1].map((sd) => [fL(sd, yB), yB, fL(sd, yT), yT, null]);
        const P = (io) => (u, v) => C(fS(e, v) + io * (oT + bt / 2), u, v);
        brace('sway', P(sg), N, fL(-1, b + 0.3), b + 0.3, fL(1, a - 0.3), a - 0.3, bt, 12 * IN, posts, 0, { ext: 0.3 });
        brace('sway', P(-sg), mul(N, -1), fL(1, b + 0.3), b + 0.3, fL(-1, a - 0.3), a - 0.3, bt, 12 * IN, posts, 0, {
          ext: 0.3,
        });
      }
    }
    //
    E.group = 70;
    at_('pony');
    const py0 = SEAT,
      py1 = CAP_BOT,
      ph = py1 - py0;
    if (ph > 0.8) {
      const rear = fS(0, head),
        fore = tw1 - 1.05;
      for (const sd of [-1, 1]) {
        M(
          'bolster',
          C(rear - 0.35, sd * TG, BOT - BOLSTER / 2),
          C(tw1 + 0.45, sd * TG, BOT - BOLSTER / 2),
          BOLSTER,
          18 * IN,
          UP,
          { creo: 0.3 },
        );
        M(
          'bolster',
          C(rear - 0.3, sd * UPLUMB, BOT - BOLSTER / 2),
          C(fore + 0.35, sd * UPLUMB, BOT - BOLSTER / 2),
          BOLSTER,
          14 * IN,
          UP,
          { creo: 0.3 },
        );
      }
      for (const s of [rear, fore]) {
        M('cap', C(s, -2.4, STR_BOT - CAP_D / 2), C(s, 2.2, STR_BOT - CAP_D / 2), CAP_D, POST, UP);
        const posts = [];
        for (const sd of [-1, 1])
          for (const [u0, u1] of [
            [UPLUMB, UPLUMB],
            [TG, TG],
          ]) {
            const m = M('post', C(s, sd * u0, BOT), C(s, sd * u1, py1), POST, POST, HD, { cut0: UP, cut1: UP });
            posts.push([sd * u0, BOT, sd * u1, py1, m]);
          }
        if (ph > 2) {
          const t = 4 * IN,
            off = POST / 2 + t / 2;
          brace('sway', (u, v) => C(s - off, u, v), mul(HD, -1), -TG, BOT + 0.3, TG, py1 - 0.25, t, 10 * IN, posts, 0);
          brace('sway', (u, v) => C(s + off, u, v), HD, TG, BOT + 0.3, -TG, py1 - 0.25, t, 10 * IN, posts, 0);
        }
      }
      if (ph > 2)
        for (const sd of [-1, 1]) {
          const N = mul(RD, sd),
            l = () => sd * (TG + 0.2);
          const posts = [
            [rear, py0, rear, py1],
            [fore, py0, fore, py1],
          ];
          brace('brace', (x, y) => C(x, l(y), y), N, rear, BOT + 0.35, fore, py1 - 0.3, 4 * IN, 10 * IN, posts, 0);
          brace(
            'brace',
            (x, y) => C(x, l(y) - sd * 0.4, y),
            mul(N, -1),
            fore,
            BOT + 0.35,
            rear,
            py1 - 0.3,
            4 * IN,
            10 * IN,
            posts,
            0,
          );
        }
    } else
      for (const sd of [-1, 1])
        M(
          'bolster',
          C(tw1 - 0.6, sd * TG, BOT - BOLSTER / 2),
          C(tw1 + 0.45, sd * TG, BOT - BOLSTER / 2),
          BOLSTER,
          16 * IN,
          UP,
        );
    //
    E.towerHead = tw1 - 1.05;
    W.flex = null;
    const last = near[near.length - 1];
    if (last?.stories?.length) {
      E.group = 130;
      //
      const ub0 = (y) => ub(y) + POST / 2;
      for (const sd of [-1, 1])
        for (let k = 0; k < last.stories.length; k++) {
          at_('tie' + sd + '.' + k);
          const st = last.stories[k],
            y = Math.min(st.yB, SEAT - 0.3),
            yA = y + 0.45,
            y2 = Math.min(st.yT - 0.45, head - 0.6);
          if (y2 - yA < 1.5) continue;
          const A = (yy, t) => C(last.s, sd * (ub0(yy) + t), yy),
            Bp = (yy, t) => at(0, sd, yy, 0, sd * (oL + t));
          const N = nrm(add(mul(RD, sd), [0, BATTER, 0])),
            t = (5 * IN) / 2;
          const span = (p, q, w, d, role) => {
            const ax = nrm(sub(q, p));
            const m = M(role, mad(p, ax, -0.18), mad(q, ax, 0.18), w, d, N);
            pin(mad(p, N, w / 2), N, m);
            pin(mad(q, N, w / 2), N, m);
            return m;
          };
          const leaves = (lo, hi) => {
            span(A(lo, t), Bp(hi, t), 2 * t, 10 * IN, 'brace');
            span(A(hi, 3 * t), Bp(lo, 3 * t), 2 * t, 10 * IN, 'brace');
            //
            for (const p of [A(hi, t), Bp(lo, t)])
              M('block', [p[0], p[1] - 0.2, p[2]], [p[0], p[1] + 0.2, p[2]], 2 * t, 0.28, N);
          };
          if (y2 - yA > 3.2) {
            const ym = (yA + y2) / 2;
            leaves(yA, ym - 0.5);
            span(A(ym, t), Bp(ym, t), 2 * t, 10 * IN, 'girt');
            leaves(ym + 0.5, y2);
          } else leaves(yA, y2);
        }
    }
  }
  //
  for (let i = 0; i + 1 < near.length; i++) bay(near[i], near[i + 1], true, i);
  for (const b of near)
    E.bents.push({ s: b.s, height: b.kind === 'end' || b.masonry ? 0 : b.H + 1, stiffness: 1, kind: b.kind });
  E.bents.push({ s: tw0, height: -BOT + tower.H + 1, stiffness: 2, kind: 'tower' });
  E.bents.push({ s: TRUSS.s0, height: -BOT + tower.H + 1, stiffness: 2, kind: 'tower' });
  E.tower = tower;
  //
  E.group = 200;
  W.flex = [-1e3, 1];
  {
    const S = (t) => TRUSS.s0 + t,
      yIn0 = BOT + CD,
      yIn1 = TOP - CD,
      blk = 0.2,
      ext = 0.4;
    for (const sd of [-1, 1]) {
      const lc = sd * TG;
      E.group = 200 + sd;
      at_('truss' + sd);
      for (const [yc, isTop] of [
        [TOP - CD / 2, 1],
        [BOT + CD / 2, 0],
      ]) {
        let face = null;
        for (let i = 0; i < T.chord.n; i++) {
          const l = lc + (i - (T.chord.n - 1) / 2) * CP,
            outer = i === (sd > 0 ? T.chord.n - 1 : 0);
          let t = -ext,
            k = 0;
          while (t < tL + ext - 1e-6) {
            let n = t + (k === 0 ? 2.2 + ((i * 2.3 + sd * 1.1 + isTop * 3 + 10) % 5) : 8.6);
            if (n > tL - 1.5) n = tL + ext;
            const m = M(isTop ? 'chord' : 'tie', C(S(t + 0.005), l, yc), C(S(n - 0.005), l, yc), CD, CW, UP, {
              cl: CL.NEAR,
              soot: isTop ? 0.35 : 0.15,
              skip: i !== 1,
            });
            if (outer) {
              if ((!isTop && k === 0) || (isTop && n < tL))
                for (const tt of [0.25, 0.75])
                  pin(C(S(lerp(t, n, tt)), l + (sd * CW) / 2, yc + (tt < 0.5 ? 0.07 : -0.07)), mul(RD, sd), m);
              if (!isTop && n < tL) {
                //
                iron(
                  C(S(n - 0.6), l + sd * (CW / 2 + 0.013), yc),
                  C(S(n + 0.6), l + sd * (CW / 2 + 0.013), yc),
                  0.22,
                  0.026,
                  UP,
                  { cl: CL.MAIN, host: m },
                );
                for (const d of [-0.48, -0.3, -0.12, 0.12, 0.3, 0.48])
                  W.part(
                    SHAPE.NUT,
                    MAT.IRON,
                    C(S(n + d), l + sd * (CW / 2 + 0.026), yc),
                    mul(RD, sd),
                    UP,
                    0.03,
                    0.03,
                    0.03,
                    { cl: CL.TINY },
                  );
              }
              if (isTop) pin(C(S((t + n) / 2), l + (sd * CW) / 2, yc), mul(RD, sd), m);
            }
            if (outer && k === 1) face = m;
            if (outer)
              for (let j = 1; j < NP; j++) {
                const w = j * PNL + 0.62;
                if (w > t + 0.3 && w < n - 0.3)
                  plate(C(S(w), l + (sd * CW) / 2, yc), mul(RD, sd), HD, 0.3, Math.min(0.16, CD * 0.5), [0], m, {
                    cast: 1,
                  });
              } //
            t = n;
            k++;
          }
        }
        E.members.push({
          a: C(S(0), lc, yc),
          b: C(S(tL), lc, yc),
          size: CTW * 0.7,
          kind: isTop ? 'chord-top' : 'chord-bottom',
          up: UP,
          seed: face?.seed ?? 0.5,
        });
        proxy(C(S(-ext), lc, yc), C(S(tL + ext), lc, yc), CD, CTW, UP, face);
        solid(C(S(0), lc, yc), C(S(tL), lc, yc), 0.4);
      }
      //
      for (const t of [0, tL])
        for (const o of [-0.26, 0.26]) M('endpost', C(S(t), lc + o, yIn0), C(S(t), lc + o, yIn1), 14 * IN, 10 * IN, HD);
      const block = (t, y, sg, w = 0.86) =>
        W.part(
          SHAPE.CASTING,
          MAT.IRON,
          C(S(t), lc - (CTW / 2 - 0.04) * sg, y + (sg * blk) / 2),
          mul(RD, sg),
          mul(UP, sg),
          CTW - 0.08,
          blk / 2,
          w / 2,
          { cl: CL.MAIN, cast: 1 },
        );
      for (let j = 1; j < NP; j++) {
        block(j * PNL, yIn0, 1);
        block(j * PNL, yIn1, -1);
      }
      block(0.62, yIn0, 1, 0.8);
      block(tL - 0.62, yIn0, 1, 0.8);
      for (let j = 1; j < NP; j++) {
        const t = j * PNL,
          r = Math.max(T.rods[j] / 2, 0.022);
        const yA = BOT - 0.045,
          yZ = TOP + 0.045;
        for (const y of [yA, yZ])
          W.beam(C(S(t), lc - CTW / 2 - 0.04, y), C(S(t), lc + CTW / 2 + 0.04, y), 0.09, 0.24, UP, {
            mat: MAT.IRON,
            cast: 1,
            cl: CL.MAIN,
          });
        let first;
        for (let g = 1; g < T.chord.n; g++) {
          const l = lc + (g - T.chord.n / 2) * CP;
          const m = W.rod(C(S(t), l, yA - 0.16), C(S(t), l, yZ + 0.14), r, { cl: CL.NEAR });
          first ||= m;
          W.part(SHAPE.NUT, MAT.IRON, C(S(t), l, yA - 0.045), [0, -1, 0], HD, r * 2.2, r * 2, r * 2, { cl: CL.DETAIL });
          W.rod(C(S(t), l, (yA + yZ) / 2 - 0.2), C(S(t), l, (yA + yZ) / 2 + 0.2), r * 2, { cl: CL.DETAIL });
        }
        proxy(C(S(t), lc, yA), C(S(t), lc, yZ), r * 3, CTW * 0.6, HD, first);
        if (sd > 0) E.ledges.push({ s: S(t), lat: lc + CTW / 2 + 0.05, drop: -BOT, where: 'chord' });
        E.members.push({ a: C(S(t), lc, yA), b: C(S(t), lc, yZ), size: r * 2, kind: 'rod' });
      }
      for (let j = 0; j < NP; j++) {
        const pn = T.panels[j],
          up = j < NP / 2,
          k = Math.min(j, NP - 1 - j);
        const ta = j === 0 ? 0.52 : j * PNL + 0.12,
          tb = j === NP - 1 ? tL - 0.52 : (j + 1) * PNL - 0.12;
        const [tlo, thi] = up ? [ta, tb] : [tb, ta];
        const ya = yIn0 + blk * 0.55,
          yb = yIn1 - blk * 0.55;
        const sw = pn.strut.w,
          st = Math.min(pn.strut.t, 0.26);
        let face;
        for (const o of [-1, 1]) {
          const l = lc + o * (CTW / 2 - st / 2 - 0.07);
          const m = M('diagonal', C(S(tlo), l, ya), C(S(thi), l, yb), st, sw, RD, {
            cut0: UP,
            cut1: UP,
            cl: CL.NEAR,
            skip: 1,
          });
          if (o === sd) face = m;
        }
        E.members.push({ a: C(S(tlo), lc, ya), b: C(S(thi), lc, yb), size: sw, kind: 'diagonal' });
        proxy(C(S(tlo), lc, ya), C(S(thi), lc, yb), CTW - 0.14, sw, RD, face).cut = face.cut.slice();
        if (j % 2 === 0 || sd > 0) solid(C(S(tlo), lc, ya), C(S(thi), lc, yb), 0.25);
        if (k >= 1) {
          const ct = Math.min(pn.counter.t, CTW - 2 * st - 0.2),
            cwid = Math.min(pn.counter.w, 0.25);
          M('counter', C(S(thi), lc, ya), C(S(tlo), lc, yb), ct, cwid, RD, {
            cut0: UP,
            cut1: UP,
            ...(sd > 0 && j === 2 ? { renew: now } : sd > 0 && j === NP - 2 ? { renew: now - 2 } : {}),
          });
          pin(C(S((ta + tb) / 2), lc + sd * (CTW / 2 - 0.07), (ya + yb) / 2), mul(RD, sd), face);
        }
      }
    }
    //
    E.group = 210;
    at_('truss-web');
    const li = TG - CTW / 2,
      yl = BOT + CD / 2,
      yu = TOP - CD / 2;
    //
    //
    const FBD = Math.max(CD, 16 * IN);
    const st0 = (j) => clamp(j * PNL, 0.05, tL - 0.05) + (j % NP ? 0.22 : 0),
      LH = 7 * IN,
      LW = 8 * IN;
    for (let j = 0; j <= NP; j++) {
      M('lateral', C(S(st0(j)), -li, yl), C(S(st0(j)), li, yl), 10 * IN, 10 * IN, UP);
      if (j < NP) {
        const a = st0(j) + 0.3,
          b = st0(j + 1) - 0.3,
          q = j % 2 ? 1 : -1,
          y = yl - 0.02,
          w = li - 0.1;
        const p0 = C(S(a), -w * q, y),
          p1 = C(S(b), w * q, y),
          r0 = C(S(a), w * q, y),
          r1 = C(S(b), -w * q, y);
        M('lateral', p0, p1, LH, LW, UP, { cut0: RD, cut1: RD });
        const c = mix(r0, r1, 0.5),
          d = nrm(sub(r1, r0)),
          n0 = nrm(cross(sub(p1, p0), UP));
        M('lateral', r0, mad(c, d, -LW * 0.6), LH - 0.004, LW, UP, { cut0: RD, cut1: n0 });
        M('lateral', mad(c, d, LW * 0.6), r1, LH - 0.004, LW, UP, { cut0: n0, cut1: RD });
        W.part(SHAPE.BOX, MAT.IRON, add(mad(c, HD, -0.16), [0, -LH / 2 - 0.012, 0]), HD, UP, 0.32, 0.012, 0.16, {
          cl: CL.MID,
          small: 1,
          cast: 1,
        });
        for (const [p, sd] of [
          [p0, -q],
          [r1, -q],
          [p1, q],
          [r0, q],
        ]) {
          const o = mad(p, RD, sd * 0.06);
          iron(mad(o, HD, -0.2), mad(o, HD, 0.2), LH + 0.04, 0.1, UP, { cast: 1 });
        }
        //
        const u = TOP - FBD - 0.08,
          hS = FBD - CD + 0.16,
          a2 = j * PNL + 0.75,
          b2 = (j + 1) * PNL - 0.5;
        for (const k of [-1, 1]) {
          W.rod(C(S(a2), -(li - 0.05) * k, u + k * 0.03), C(S(b2), (li - 0.05) * k, u + k * 0.03), 0.024, {
            cl: CL.MID,
          });
          for (const [t, sd] of [
            [a2, -k],
            [b2, k],
          ])
            iron(
              C(S(t - 0.14), sd * (li - 0.06), TOP - CD - hS / 2),
              C(S(t + 0.14), sd * (li - 0.06), TOP - CD - hS / 2),
              hS,
              0.16,
              UP,
              { cast: 1 },
            );
        }
      }
      //
      if (j % 2 === 0 || j === NP) {
        const t = st0(j),
          lo = yl + 5 * IN - 0.01,
          hi = TOP - FBD - 0.16;
        M('lateral', C(S(t), -li, hi + 0.08), C(S(t), li, hi + 0.08), 0.16, 0.24, UP);
        for (const q of [-1, 1])
          M(
            'swayframe',
            C(S(t + q * 0.065), q * (li - 0.2), lo),
            C(S(t + q * 0.065), -q * (li - 0.2), hi + 0.01),
            5 * IN,
            9 * IN,
            HD,
            { cut0: UP, cut1: UP },
          );
      }
    }
    //
    E.group = 220;
    at_('truss-floor');
    const fbD = 16 * IN,
      pack = STR_BOT - TOP,
      nb = NP * 2,
      fp = tL / nb;
    for (let i = 0; i <= nb; i++) {
      const t = clamp(i * fp + 0.15 * (i % 2 ? 0 : i && i < nb ? 2.2 : 0), 0.25, tL - 0.25),
        y = TOP - fbD / 2 - 0.004;
      M('floor', C(S(t), -li, y), C(S(t), li, y), fbD, 12 * IN, UP);
      if (pack > 0.02)
        for (const sd of [-1, 1])
          M(
            'block',
            C(S(t), sd * SC - SCW / 2, TOP + pack / 2),
            C(S(t), sd * SC + SCW / 2, TOP + pack / 2),
            pack,
            12 * IN,
            UP,
          );
      if (i % 2)
        for (const sd of [-1, 1])
          M(
            'knee',
            C(S(t), sd * (TG - 0.1), TOP + 0.06),
            C(S(t), sd * (SC + SCW / 2 + 0.05), TOP + 0.06),
            0.12,
            0.2,
            UP,
          );
    }
  }
  W.flex = null;
  //
  E.bents.push({ s: TRUSS.s1, height: 0, stiffness: 1, kind: 'abutment' });
  E.group = 240;
  const farLen = CROSS.s1 - TRUSS.s1;
  const abBack = TRUSS.s1 + Math.min(Math.max(2.2, farLen - BAY), al ? al.s1 - TRUSS.s1 - 0.6 : 4);
  const abFace = TRUSS.s1 - 0.55,
    abW = TG + CTW / 2 + 0.45;
  const bodyBack = abBack + 0.5;
  const BW0 = TRUSS.s1 + 0.75;
  for (const sd of [-1, 1]) {
    stain(C(abFace, sd * TG, SEAT), 0.75, 6, 1);
    stain(C(abFace + 0.4, sd * abW, SEAT), 0.9, 7, 0);
    stain(C(abFace, sd * (TG - 1.1), SEAT), 0.6, 4, 0);
  }
  stain(C(BW0, 0, STR_BOT - 0.3), 1.1, 5, 0);
  stain(C(BW0, SC, STR_BOT - 0.3), 0.6, 4, 1);
  stain(C(BW0 + 1.5, 2.6, STR_BOT - 0.2), 0.7, 5, 0);
  let gF = 0;
  for (let l = -2; l <= 2; l++) gF += G(abFace + 1, l) / 5;
  stone(abFace, bodyBack, -abW, abW, SEAT, {
    talus: SEAT - gF - 1.4 > 4 ? 0 : 1,
    batter: 1 / 16,
    course: 0.52,
    coping: 0.4,
    kind: 'abutment',
    keep: [0.16, 0.85],
    weeps: 0.35,
    calm: 1,
  });
  //
  {
    const band = gF + 1.4;
    //
    let front = abFace - (SEAT - band) / 16 - 0.25;
    while (front < abFace && G(front - 0.3, 0) < gF - 0.6) front += 0.1;
    if (SEAT - band > 4)
      stone(front, bodyBack + 0.2, -abW - (SEAT - band) / 16 - 0.25, abW + (SEAT - band) / 16 + 0.25, band, {
        batter: 1 / 10,
        course: 0.6,
        noCoping: true,
        kind: 'abutment-plinth',
        keep: [0.16, 0.85],
      });
  }
  at_('abutment');
  for (const sd of [-1, 1])
    M(
      'bolster',
      C(TRUSS.s1 - 0.42, sd * TG, BOT - BOLSTER / 2),
      C(TRUSS.s1 + 0.55, sd * TG, BOT - BOLSTER / 2),
      BOLSTER,
      20 * IN,
      UP,
      { creo: 0.3 },
    );
  //
  const bw0 = TRUSS.s1 + 0.75;
  const farN = Math.max(1, Math.round((CROSS.s1 - abBack) / BAY)),
    farStep = (CROSS.s1 - abBack) / farN;
  const stem = farN === 1,
    bed = 6 * IN,
    bedTop = STR_BOT - bed;
  //
  const plates = (end) => {
    at_('plates');
    for (const [l, w] of [
      [-SC, SCW * 0.9],
      [SC, SCW * 0.9],
      [walk * 2.1, 8 * IN],
    ])
      for (let x = bw0 + 0.1, k = 0; x < end - 0.2; k++) {
        const n = Math.min(end, x + (k ? 3.4 : l > 0 ? 2.3 : 3.1));
        const e = end - n < 1 ? end : n;
        M('sill', C(x, l, bedTop + bed / 2), C(e - 0.06, l, bedTop + bed / 2), bed, w, UP, { skip: 1 });
        x = e;
      }
  };
  E.bents.push({ s: abBack, height: 0, stiffness: 1, kind: 'abutment' });
  const far = [];
  if (stem) {
    //
    //
    stone(bw0, CROSS.s1 + 0.4, -2.4, 2.4, bedTop, {
      batter: 1 / 20,
      course: 0.45,
      coping: 0.3,
      kind: 'abutment-stem',
      keep: [0.16, 0.85],
      calm: 1,
    });
    for (const sd of [-1, 1]) stain(C((bodyBack + CROSS.s1) / 2, sd * 2.45, bedTop), 0.9, 4, 0, 0.7);
    plates(CROSS.s1 + 0.2);
  } else {
    stone(bw0, bodyBack - 0.08, -2.4, 2.4, bedTop, {
      batter: 1 / 24,
      depth: STR_BOT - SEAT,
      course: 0.45,
      coping: 0.3,
      kind: 'abutment-back',
      keep: [0.16, 0.85],
    });
    plates(bodyBack - 0.2);
  }
  for (let i = 1; i <= farN; i++) {
    if (stem) {
      far.push({ s: CROSS.s1, kind: 'end', masonry: true, posts: [] });
      E.bents.push({ s: CROSS.s1, height: 0, stiffness: 1, kind: 'end' });
      break;
    }
    const b = planBent(i === farN ? CROSS.s1 : abBack + i * farStep, i === farN ? 'end' : 'bent');
    frameBent(b, { capHalf: [2.35, 2.0] });
    far.push(b);
    E.bents.push({ s: b.s, height: b.kind === 'end' || b.masonry ? 0 : b.H + 1, stiffness: 1, kind: b.kind });
  }
  for (let i = 0; i + 1 < far.length; i++) bay(far[i], far[i + 1], true, 20 + i);
  //
  const ends = [];
  for (const [b, dir] of [
    [near[0], -1],
    [far[far.length - 1], 1],
  ]) {
    const s = b.s + dir * 0.28,
      w = 2.75,
      wtop_ = -DROP + 0.02;
    //
    let back = 1.1;
    while (back < 8 && G(s + dir * back, 0) < -DROP - 0.35) back += 0.25;
    back = Math.max(1.1, back + (back > 1.1 ? 1.0 : 0));
    const a = Math.min(s, s + dir * back),
      c = Math.max(s, s + dir * back);
    stone(a, c, -w, w, wtop_, {
      batter: 0.02,
      course: 0.4,
      noCoping: true,
      kind: 'backwall',
      minDepth: 2,
      stains: [-1, 0.1, 1].map((l) => ({ at: [s, l], rust: l !== 0.1, w: 0.7, len: 3, k: 0.7 })),
    });
    ends.push({ s, back: s + dir * 0.25, fill: s + dir * back, dir, wings: {} });
    for (const sd of [-1, 1]) {
      //
      const ang = 0.6,
        ca = Math.cos(ang),
        sa = Math.sin(ang);
      const U = add(mul(HD, dir * ca * sc), mul(RD, sd * sa)),
        V = add(mul(HD, -dir * sa), mul(RD, sd * ca));
      const o = C(s + dir * (back - 1.1 + 0.15), sd * (w - 0.35), 0);
      let t = 0,
        y = Y(b.s, wtop_ + 0.25);
      for (let k = 0; k < 6; k++) {
        const p = mad(mad(o, U, t + 0.7), V, 0.8),
          g = site.gh(p[0], p[2]);
        if (k > 1 && y - g < 0.15) break;
        masonry('wing' + dir + '.' + sd + '.' + k, () =>
          prism(W, {
            o,
            U,
            V,
            poly: [
              [t - 0.05, -0.35],
              [t + 1.3, -0.35],
              [t + 1.3, 0.4],
              [t - 0.05, 0.4],
            ],
            top: y,
            s: b.s,
            embed: 1.4,
            batter: 1 / 12,
            course: 0.4,
            coping: 0.28,
            keep: [0.12, 0.8],
          }),
        );
        W.foot.push({ c: mad(o, U, t + 0.65), U: nrm(U), V: V, hu: 0.8, hv: 0.6 });
        t += 1.25;
        y -= 0.45;
      }
      ends[ends.length - 1].wings[sd] = t;
    }
  }
  E.ballastGap = [ends[0].back, ends[1].back];
  E.ends = ends;
  E.walled = (s) => ends.some((e) => (s - e.s) * e.dir > -8 && (s - e.fill) * e.dir < 3);
  //
  W.flex = [-1e3, 1];
  const d0 = CROSS.s0 - 0.4,
    d1 = CROSS.s1 + 0.4;
  let nodes = [
    d0,
    ...E.bents
      .slice(1, -1)
      .map((b) => b.s)
      .filter((s) => s !== TRUSS.s0),
    E.towerHead,
    d1,
  ].sort((a, b) => a - b);
  nodes = nodes.flatMap((x, i) => {
    if (i === nodes.length - 1) return [x];
    const L = nodes[i + 1] - x,
      n = Math.ceil(L / 5);
    return Array.from({ length: n }, (_, k) => x + (L * k) / n);
  });
  const ys = STR_TOP - SD / 2;
  for (const sd of [-1, 1]) {
    at_('stringer' + sd);
    const ref1 = [];
    for (let i = 0; i < SN; i++) {
      const l = sd * SC + (i - (SN - 1) / 2) * (SW + GAP);
      for (let k = 0; k < nodes.length - 1;) {
        const n = Math.min(nodes.length - 1, k + (k === 0 && (i + (sd > 0 ? 1 : 0)) % 2 ? 1 : 2));
        E.group = 300 + (k >> 1);
        const m = M('stringer', C(nodes[k] + 0.004, l, ys), C(nodes[n] - 0.004, l, ys), SD, SW, UP, {
          cl: CL.NEAR,
          skip: i > 0,
        });
        if (i === (sd > 0 ? SN - 1 : 0)) {
          ref1.push(m);
          for (const q of [0.2, 0.5, 0.8])
            pin(C(lerp(nodes[k], nodes[n], q), l + (sd * SW) / 2, ys + (q === 0.5 ? 0.08 : -0.08)), mul(RD, sd), m);
        }
        k = n;
      }
    }
    for (const m of ref1) {
      const c = mad(m.c, RD, -sd * (SCW / 2 - SW / 2));
      proxy(mad(c, m.ax, -m.L / 2), mad(c, m.ax, m.L / 2), SD, SCW, UP, m);
    }
    for (let k = 0; k < nodes.length - 1; k += 3) {
      const e = nodes[Math.min(nodes.length - 1, k + 3)];
      solid(C(nodes[k], sd * SC, ys), C(e, sd * SC, ys), 0.3);
    }
  }
  //
  E.group = 390;
  at_('underdeck');
  for (let k = 0; k + 1 < nodes.length; k++) {
    const a = nodes[k],
      b = nodes[k + 1],
      w = SC;
    if ((a > TRUSS.s0 - 1.5 && b < TRUSS.s1 + 1) || b - a < 2 || (stem && a > bodyBack - 1)) continue;
    const q = k % 2 ? 1 : -1;
    M('lateral', C(a + 0.35, -q * w, STR_BOT - 0.05), C(b - 0.35, q * w, STR_BOT - 0.05), 4 * IN, 8 * IN, UP);
    const iw = SC - SCW / 2,
      m = (a + b) / 2;
    if (iw > 0.15)
      for (const g of [-1, 1])
        if (g > 0 || iw > 0.6)
          M(
            'chock',
            C(m + g * 0.05, -g * iw, STR_BOT + 0.08),
            C(m + g * 0.05, g * iw, STR_TOP - 0.08),
            3 * IN,
            6 * IN,
            HD,
          );
  }
  //
  for (let k = 0; k < nodes.length - 1; k += 2) {
    const e = nodes[Math.min(nodes.length - 1, k + 2)];
    M('jack', C(nodes[k], walk * 2.1, ys), C(e, walk * 2.1, ys), SD, 6 * IN, UP);
  }
  //
  const yc = TIE_TOP - BTIE_H / 2;
  at_('deck');
  const refAt = (s) => E.refuges.find((r) => Math.abs(s - r.s) < 1.3);
  let i = 0,
    some;
  const nP = Math.max(1, Math.round((d1 - d0) / (BTIE_PITCH * 9))),
    tieN = Math.floor((d1 - 0.25 - d0) / BTIE_PITCH),
    postTie = Array.from({ length: nP + 1 }, (_, k) => Math.round(lerp(1, tieN - 1, k / nP)));
  for (let s = d0 + 0.15; s < d1 - 0.05; s += BTIE_PITCH, i++) {
    E.group = 400 + Math.floor(i / 12);
    let l0 = -BTIE_HALF + R.s(0.025),
      l1 = BTIE_HALF + R.s(0.025);
    if (i % 3 === 0 || postTie.includes(i)) l0 = -2.6; //
    if (refAt(s) && i % 2 === 0) l1 = 3.45;
    const c = C(s + R.s(0.01), 0, yc),
      ax = nrm(mad(RD, HD, R.s(0.008)));
    some = W.beam(mad(c, ax, l0), mad(c, ax, l1), BTIE_H, BTIE_W, UP, {
      role: 'decktie',
      group: E.group,
      scope,
      cl: CL.NEAR,
      shape: SHAPE.TIE,
      creo: 1,
      soot: 0.6,
      s,
      off: (l0 + l1) / 2,
    });
    for (const sd of [-1, 1]) {
      const pc = add(mad(c, ax, sd * RAIL_C), [0, BTIE_H / 2 + PLATE * 0.4, 0]);
      W.part(SHAPE.TIE, MAT.IRON, mad(pc, RD, -0.14), RD, UP, 0.28, PLATE * 0.6, 0.095, {
        cl: CL.TINY,
        keep: [0.05, 0.8],
        s,
        shadow: false,
        small: 1,
      });
      for (const io of [-1, 1])
        if ((i + (io > 0 ? 1 : 0)) % 2 === 0)
          W.part(SHAPE.SPIKE, MAT.IRON, mad(mad(pc, RD, io * 0.072), HD, io * 0.05), UP, HD, 0.025, 0.018, 0.018, {
            cl: CL.TINY,
            s,
          });
    }
  }
  const runs = (a, b, ln, phase, fn) => {
    let x = a,
      k = 0;
    while (x < b - 0.05) {
      let n = x + (k++ === 0 ? ln * phase : ln);
      if (b - n < 1.2) n = b;
      fn(x, n);
      x = n;
    }
  };
  runs(d0, d1, 6, 1, (x, n) =>
    W.beam(C(x, 0, yc), C(n, 0, yc), BTIE_H, BTIE_HALF * 2, UP, {
      role: 'proxy',
      cl: CL.FARONLY,
      deckPitch: BTIE_PITCH,
      of: some,
    }),
  );
  E.group = 450;
  at_('guard');
  const gy = TIE_TOP + 2 * IN;
  for (const sd of [-1, 1])
    runs(d0, d1, 6.1, sd > 0 ? 0.6 : 1, (x, n) => {
      const m = M('guard', C(x + 0.005, sd * 1.34, gy), C(n - 0.005, sd * 1.34, gy), 6 * IN, 8 * IN, UP, { soot: 0.5 });
      for (let t = x + 0.4; t < n - 0.2; t += 1.07) W.bolt(C(t, sd * 1.34, gy + 3 * IN), UP, m, 0.04);
      if (n < d1 - 0.1) plate(C(n, sd * (1.34 + 4 * IN), gy - 0.02), mul(RD, sd), HD, 0.6, 0.09, [-0.33, 0.33], m); //
    });
  //
  const wtop = TIE_TOP + 3 * IN;
  for (let k = 0; k < 3; k++)
    runs(d0 - 0.3, d1 + 0.3, BAY, 0.5 + 0.25 * k, (x, n) => {
      E.group = 460 + Math.floor(x / 5);
      M(
        'plank',
        C(x + 0.006, walk * (1.75 + k * 0.265), TIE_TOP + 1.5 * IN),
        C(n - 0.006, walk * (1.75 + k * 0.265), TIE_TOP + 1.5 * IN + R.s(0.004)),
        3 * IN,
        9.8 * IN,
        UP,
        { walk: k === 1 ? 1 : 0.5, ...(R() < 0.08 ? { renew: now - 1 } : {}) },
      );
    });
  //
  E.group = 500;
  at_('rail');
  const rl = walk * 2.64,
    ps = (k) => d0 + 0.15 + postTie[k] * BTIE_PITCH;
  let prev = null;
  for (let k = 0; k <= nP; k++) {
    const s = ps(k);
    M('railpost', C(s, rl, wtop - 0.5), C(s, rl, wtop + 1.0), 4 * IN, 4 * IN, HD, { cl: CL.MID });
    const p = C(s, rl, wtop + 0.52);
    if (prev) W.wires.push({ a: prev, b: p, r: 0.006, sag: 0.04 });
    prev = p;
    if (k < nP)
      M('handrail', C(s, rl, wtop + 1.025), C(ps(k + 1), rl, wtop + 1.025), 2 * IN, 5 * IN, UP, { cl: CL.MID });
  }
  E.anchors.walkway = [C(d0, walk * 2, wtop), C(d1, walk * 2, wtop)];
  E.anchors.barrels = [];
  for (const r of E.refuges) {
    E.group = 520;
    at_('refuge');
    const sd = r.sd,
      b = r.b;
    for (let k = 0; k < 7; k++)
      M(
        'plank',
        C(r.s - 1.35, sd * (1.72 + k * 0.265), wtop - 1.5 * IN),
        C(r.s + 1.35, sd * (1.72 + k * 0.265), wtop - 1.5 * IN),
        3 * IN,
        10 * IN,
        UP,
        { walk: 0.6 },
      );
    M('jack', C(r.s - 1.3, sd * 3.2, STR_TOP - 0.15), C(r.s + 1.3, sd * 3.2, STR_TOP - 0.15), 0.3, 0.2, UP);
    //
    for (const d of [-1.28, 1.28])
      M('jack', C(r.s + d, sd * 1.7, yc), C(r.s + d, sd * 3.28, yc), BTIE_H - 0.015, 0.14, UP);
    for (const l of [1.75, 3.3])
      M('jack', C(r.s - 1.36, sd * l, yc), C(r.s + 1.36, sd * l, yc), BTIE_H - 0.01, 0.16, UP);
    const yf = CAP_BOT - Math.min(2.6, b.H - 0.3),
      po = b.stories[0].posts.find((p) => p[5] === 1 && p[6] === sd);
    for (const d of [-1, 1])
      M(
        'knee',
        C(r.s + d * 0.1, po ? lerp(po[0], po[2], clamp((yf - po[1]) / (po[3] - po[1]))) : sd * 2, yf),
        C(r.s + d * 0.9, sd * 3.2, STR_TOP - 0.28),
        6 * IN,
        8 * IN,
        HD,
        { cut1: UP },
      );
    const lo = sd * 3.38;
    for (const [ds, l] of [
      [-1.25, lo],
      [0, lo],
      [1.25, lo],
      [-1.38, sd * 2.6],
      [1.38, sd * 2.6],
    ])
      M('railpost', C(r.s + ds, l, wtop - 0.4), C(r.s + ds, l, wtop + 1), 4 * IN, 4 * IN, HD);
    M('handrail', C(r.s - 1.32, lo, wtop + 1.025), C(r.s + 1.32, lo, wtop + 1.025), 2 * IN, 6 * IN, UP);
    M('handrail', C(r.s - 1.25, lo, wtop + 0.5), C(r.s + 1.25, lo, wtop + 0.5), 4 * IN, 2 * IN, UP);
    for (const d of [-1, 1])
      M(
        'handrail',
        C(r.s + d * 1.25, sd * 2.55, wtop + 1.025),
        C(r.s + d * 1.25, lo, wtop + 1.025),
        2 * IN,
        6 * IN,
        UP,
      );
    const c = C(r.s + 0.55, sd * 2.95, wtop);
    W.part(SHAPE.BARREL, MAT.WOOD, c, UP, HD, 0.9, 0.31, 0.31, { role: 'barrel', age: 0.75, cl: CL.MAIN, s: r.s });
    E.anchors.barrels.push(add(c, [0, 0.9, 0]));
    const hook = C(r.s - 0.6, sd * 3.28, wtop + 0.95);
    W.part(SHAPE.BUCKET, MAT.IRON, [hook[0], hook[1] - 0.56, hook[2]], UP, HD, 0.32, 0.16, 0.16, {
      cl: CL.MAIN,
      hang: 1,
      s: r.s,
    });
  }
  W.flex = null;
  E.deck = {
    halfWidth: BTIE_HALF,
    top: TIE_TOP,
    thickness: BTIE_H,
    ties: { pitch: BTIE_PITCH, width: BTIE_W },
    s0: d0,
    s1: d1,
    stringerBottom: STR_BOT,
    stringers: [SC - SCW / 2, SC + SCW / 2],
    walkway: { lat: walk * 2.0, halfWidth: 0.4, top: wtop },
  };
  E.anchors.trussMid = C((TRUSS.s0 + TRUSS.s1) / 2, 0, BOT);
  E.anchors.towerFoot = C((tw0 + tw1) / 2, 0, tower.base);
  E.anchors.abutmentSeat = C(abFace, 0, SEAT);
  E.anchors.nearEnd = C(CROSS.s0, 0, 0);
  E.anchors.farEnd = C(CROSS.s1, 0, 0);
  //
  {
    const o = C(TRUSS.s0, 0, 0);
    W.cage = [
      ...o,
      tL,
      HD[0],
      HD[2],
      sc,
      CROSS.s0 - TRUSS.s0,
      CAP_BOT,
      U0,
      BATTER,
      TG + CTW / 2,
      BOT,
      SEAT - 16 * IN,
      tw0 - TRUSS.s0,
      Lx[1] / (CROSS.s1 - CROSS.s0),
    ];
  }
  {
    const keep = W.R;
    W.R = XR;
    for (const fn of later) fn();
    W.R = keep;
    W.flex = null;
  }
  W.R.at(END);
  E.frames = [...near, ...far];
  return E;
}
