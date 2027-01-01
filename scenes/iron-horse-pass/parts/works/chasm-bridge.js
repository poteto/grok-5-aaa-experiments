//
//
//
import * as L from '../../layout.js';
import * as V from '../../world/geo/vast.js';
import { CHASM } from '../../world/geo/chasm.js';
import { IN, FT } from './eng.js';
import { TIE_TOP } from './dims.js';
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
  nrm,
  mix,
  clamp,
  lerp,
  sstep,
  rng,
  keyOf,
  noise1,
  UP,
} from './kit.js';
import { prism } from './masonry.js';
import { buildDeck, buildCues } from './greatcues.js';
import { strap, scab, yoke, mark } from './greatframe.js';
import { corbels } from './great.js';
import { footBent, footEnds, dressSpan, FOOT } from './spanfoot.js';
import { prepareSpan, WXD } from './spanwx.js';
import { loosenClose } from './spanclose.js';
import { masonry, coolSeed } from './chasm-bridge-stone.js';
import {
  planMain,
  buildMain,
  planSecond,
  planSecondTowers,
  buildSecond,
  buildGreatTower,
  planGreatTower,
  kitOf,
} from './chasm-bridge-span.js';
import { planFittings } from './chasm-bridge-fit.js';
import { rebuild } from './span-arch.js';
import { archOf } from './chasm-bridge-span.js';
import { erasOf, eraWeather, lightWeather } from './chasm-bridge-wx.js';
import { wearClose } from './chasm-bridge-wear.js';
import { woodBuild, SHAPE_OPTS } from './span-wood-look.js';
import { shapeBuild } from './span-wood-shape.js';
import { woodSite } from './span-wood-api.js';
import { planStretches, braceStretches } from './chasm-bridge-frame.js';

export const BRIDGE = {
  bay: 3.8,
  storey: 3.8,
  batter: 0.18,
  u0: 1.6,
  plumb: 3.4,
  post: 0.32,
  maxHalf: 12,
  bw: 0.25,
  bt: 0.11,
  gw: 0.28,
  gt: 0.15,
  towerLen: 12,
  strD: 0.6,
  walk: -1,
  lift: 1.1,
  physCap: 18,
  stair: 0,
  booth: 0,
  closeTo: 72,
  traceTo: 0,
  traceDown: 14,
  near0: -50,
  near1: 80,
  footLadders: [150],
  footBarrels: [96, 160],
  footDress: 0,
  ...FOOT,
  ...WXD,
  cool: -0.6,
  skinGain: 1.15,
  footTone: 0.82,
  footLift: 1.5,
  footDry: -0.3,
  footWash: 1.4,
  wxRepair: 0.02,
  wxOdd: 0.02,
  wxTone: 1.05,
};
export const bridgeOn = () => !!(CHASM.on && V.CROSSING?.works?.chasm);
const BTIE_H = 8 * IN;
const FADES = [
  [0.1, 0.9],
  [0.14, 0.9],
  [0.4, 0.95],
];
const CHEAP = { shape: SHAPE.TIE };

export function buildBridge(W, over = {}) {
  const X = V.CROSSING,
    Q0 = X.works || {};
  const D = { ...BRIDGE, ...over };
  const site = W.site,
    X0 = Q0.s0 ?? X.s0,
    X1 = Q0.s1 ?? X.s1;
  const [T0, T1] = Q0.span || X.span;
  const TD = 8;
  //
  const ta = X0 - 30,
    tb = X1 + 80,
    tstep = 0.5,
    tn = Math.ceil((tb - ta) / tstep) + 1;
  const tab = new Float64Array(tn * 5);
  for (let i = 0; i < tn; i++) {
    const f = site.F(ta + i * tstep);
    tab.set([f.p[0], f.p[1], f.p[2], f.H[0], f.H[2]], i * 5);
  }
  const fr = [0, 0, 0, 0, 0];
  const look = (s) => {
    const x = clamp((s - ta) / tstep, 0, tn - 1.001),
      i = x | 0,
      u = x - i,
      o = i * 5;
    for (let k = 0; k < 5; k++) fr[k] = tab[o + k] + (tab[o + 5 + k] - tab[o + k]) * u;
    const l = Math.hypot(fr[3], fr[4]);
    fr[3] /= l;
    fr[4] /= l;
    return fr;
  };
  const C = (s, l, up) => {
    const f = look(s);
    return [f[0] - f[4] * l, f[1] + up, f[2] + f[3] * l];
  };
  const Y = (s, up = 0) => look(s)[1] + up;
  const G = (s, l) => {
    const p = C(s, l, 0);
    return site.gh(p[0], p[2]) - p[1];
  };
  const H_ = (s) => {
    const f = look(s);
    return [f[3], 0, f[4]];
  };
  const R_ = (s) => {
    const f = look(s);
    return [-f[4], 0, f[3]];
  };
  //
  const frameAt = (s) => {
    const f = look(s),
      o = [f[0], f[1], f[2]],
      H = [f[3], 0, f[4]],
      R = [-f[4], 0, f[3]];
    const P = (ds, l, up) => [o[0] + H[0] * ds + R[0] * l, o[1] + up, o[2] + H[2] * ds + R[2] * l];
    return { s, o, H, R, P, g: (ds, l) => site.gh(o[0] + H[0] * ds + R[0] * l, o[2] + H[2] * ds + R[2] * l) - o[1] };
  };
  //
  const proj = (p) => {
    let best = 1e18,
      bi = 0;
    for (let i = 0; i < tn; i += 8) {
      const dx = p[0] - tab[i * 5],
        dz = p[2] - tab[i * 5 + 2],
        d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        bi = i;
      }
    }
    let s = ta + bi * tstep;
    for (let k = 0; k < 3; k++) {
      const f = look(s);
      s += (p[0] - f[0]) * f[3] + (p[2] - f[2]) * f[4];
    }
    const f = look(s);
    return [s, -(p[0] - f[0]) * f[4] + (p[2] - f[2]) * f[3], p[1] - f[1]];
  };
  const HD = H_((T0 + T1) / 2),
    RD = R_((T0 + T1) / 2);
  const E = {
    W,
    site,
    R: rng(1921),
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
    plates: [],
    great: true,
    bent: true,
    refuges: [],
    frames: [],
  };
  //
  const K = {
    W,
    E,
    D,
    site,
    C,
    Y,
    G,
    H_,
    R_,
    frameAt,
    proj,
    X0,
    X1,
    T0,
    T1,
    TD,
    R: rng(7),
    camp: 0,
    lot: '',
    s: 0,
    detail: 1,
    env: null,
  };
  K.at = (lot, s, camp = 0) => {
    K.lot = lot;
    K.R = rng(keyOf(lot));
    K.s = s;
    K.camp = camp;
    return K.R;
  };
  const EXPORT = new Set([
    'cap',
    'batter',
    'post',
    'stringer',
    'chord',
    'tie',
    'diagonal',
    'endpost',
    'brace',
    'girt',
    'sill',
    'strut',
    'raker',
    'thrust',
    'bolster',
  ]);
  K.M = (role, a, b, w, d, hint = UP, o = {}) => {
    const p = W.beam(a, b, w, d, hint, {
      role,
      hero: 1,
      camp: K.camp,
      lot: K.lot,
      scope: 'new',
      seed: K.R(),
      s: K.s,
      env: K.env,
      ...o,
    });
    if (
      p &&
      !o.skip &&
      EXPORT.has(role) &&
      p.L > 1.2 &&
      p.c[1] - Y(p.s) > -13 &&
      Math.max(w, d) >= 0.24 &&
      !o.inner &&
      ((role !== 'girt' && role !== 'brace') || p.seed < 0.5)
    )
      E.members.push({ a, b, size: Math.max(w, d), kind: role, up: p.ay, seed: p.seed });
    return p;
  };
  K.member = (a, b, size, kind, up = UP, seed = 0.5) => E.members.push({ a, b, size, kind, up, seed });
  K.proxy = (a, b, w, d, hint, of, o = {}) =>
    of &&
    W.beam(a, b, w, d, hint, {
      role: 'proxy',
      cl: CL.FARONLY,
      of,
      mat: of.mat,
      hero: 1,
      s: of.s,
      ...(of.mat === MAT.WOOD ? { shape: SHAPE.TIE } : {}),
      ...o,
    });
  K.pin = (c, n, m, r = D.bolt ?? 0.065) => {
    if (!K.detail || !m) return null;
    return W.bolt(c, n, m, r, { keep: K.KEEP, hero: 1, seed: K.R(), shape: SHAPE.BOLT, s: m.s });
  };
  K.iron = (a, b, w, d, hint = UP, o = {}) =>
    W.beam(a, b, w, d, hint, { mat: MAT.IRON, cl: CL.MID, small: 1, keep: [0.2, 0.8], s: K.s, ...o });
  K.solid = (a, b, radius) => E.solids.push({ a, b, radius });
  K.stain = (p, w, ln, rust, k = 0.85) => (W.stains ||= []).push({ p, w, len: ln, rust, k });
  E.M = K.M;
  //
  K.lap = (role, P, N, u0, v0, u1, v1, t, w, posts, o = {}) => {
    const du = u1 - u0,
      dv = v1 - v0,
      Ln = Math.hypot(du, dv);
    if (Ln < 0.6) return null;
    const eu = du / Ln,
      ev = dv / Ln,
      e0 = o.e0 ?? 0.3,
      e1 = o.e1 ?? e0;
    const m = K.M(role, P(u0 - eu * e0, v0 - ev * e0), P(u1 + eu * e1, v1 + ev * e1), t, w, N, {
      flat: 1,
      ...(o.opt || {}),
    });
    if (!m) return null;
    if (K.detail && posts)
      for (const [a0, b0, a1, b1] of posts) {
        const pu = a1 - a0,
          pv = b1 - b0,
          den = du * pv - dv * pu;
        if (Math.abs(den) < 1e-6) continue;
        const q = ((a0 - u0) * pv - (b0 - v0) * pu) / den,
          r = ((a0 - u0) * dv - (b0 - v0) * du) / den;
        if (q < -0.08 || q > 1.08 || r < -0.2 || r > 1.2) continue;
        const end = q < 0.06 || q > 0.94;
        for (const k of end && o.pair ? [-1, 1] : [0])
          K.pin(
            mad(
              P(u0 + du * q + eu * k * 0.085 - ev * k * 0.06, v0 + dv * q + ev * k * 0.085 + eu * k * 0.06),
              N,
              t / 2,
            ),
            N,
            m,
          );
      }
    return m;
  };
  //
  K.cross2 = (role, P, N, a, b, c, d, t, w, ps, e = 0.3, o = {}) => {
    const m = K.lap(role, P, N, a[0], a[1], b[0], b[1], t, w, ps, { e0: e, opt: o.opt, pair: o.pair });
    const r = [b[0] - a[0], b[1] - a[1]],
      s2 = [d[0] - c[0], d[1] - c[1]],
      den = r[0] * s2[1] - r[1] * s2[0];
    if (Math.abs(den) < 1e-6) return m;
    if (o.cheap) {
      //
      const Q = (u, v) => mad(P(u, v), N, -0.03);
      K.lap(role, Q, N, c[0], c[1], d[0], d[1], t * 0.96, w, null, { e0: e, opt: o.opt });
      return m;
    }
    const u = ((c[0] - a[0]) * s2[1] - (c[1] - a[1]) * s2[0]) / den,
      mid = [a[0] + r[0] * u, a[1] + r[1] * u];
    const L2 = Math.hypot(...s2),
      g = (w * 0.5) / Math.max(0.5, Math.abs(den) / (Math.hypot(...r) * L2));
    const ex = s2[0] / L2,
      ey = s2[1] / L2;
    const cutN = nrm(cross(sub(P(b[0], b[1]), P(a[0], a[1])), N)),
      seed = K.R();
    for (const [p0, sg] of [
      [c, -1],
      [d, 1],
    ]) {
      const h = K.lap(role, P, N, p0[0], p0[1], mid[0] + ex * g * sg, mid[1] + ey * g * sg, t, w, ps, {
        e0: e,
        e1: 0,
        pair: o.pair,
        opt: { cut1: cutN, seed, ...(o.opt || {}) },
      });
      if (h) h.twin = seed;
    }
    if (m) K.pin(mad(P(mid[0], mid[1]), N, t / 2), N, m);
    return m;
  };
  //
  K.run = (role, P, a, b, maxL, w, d, hint, o = {}, phase = 0.5) => {
    const Ln = b - a,
      n = Math.max(1, Math.ceil(Ln / maxL));
    let out = null;
    if (n === 1) return K.M(role, P(a), P(b), w, d, hint, o);
    const st = Ln / n;
    let x = a,
      k = 0;
    while (x < b - 0.01) {
      let y = x + (k === 0 ? st * (0.6 + 0.4 * phase) : st);
      if (b - y < st * 0.45) y = b;
      out = K.M(role, P(x + (k ? 0.004 : 0)), P(y - (y < b ? 0.004 : 0)), w, d, hint, o) || out;
      x = y;
      k++;
    }
    return out;
  };
  K.CH = CHASM;
  K.portal = X.portal;
  K.stone = (F, u0, u1, v0, v1, up, o = {}) => {
    const keepR = W.R;
    W.R = rng(keyOf('stone' + Math.round(F.s * 10)));
    const r = prism(W, {
      o: F.o,
      U: F.H,
      V: F.R,
      poly: [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ],
      top: F.o[1] + up,
      s: F.s,
      embed: 1.6,
      keep: [0.12, 0.8],
      water: X.waterY ?? -1e4,
      ...o,
    });
    W.R = keepR;
    return r;
  };
  //
  const STR_TOP = TIE_TOP - BTIE_H + 0.5 * IN;
  const SD = D.strD,
    SN = 4,
    SW = 0.18,
    GAP = 0.04,
    SCW = SN * SW + (SN - 1) * GAP,
    SC = 0.78;
  const CORB = 0.28,
    CAP_D = 0.38,
    A = D.post,
    SILL = 0.34;
  const STR_BOT = STR_TOP - SD,
    CAP_TOP = STR_BOT - CORB,
    CAP_BOT = CAP_TOP - CAP_D;
  const ub = (y) => D.u0 + D.batter * Math.max(0, CAP_BOT - y);
  Object.assign(K, {
    JD: 0.4,
    STR_TOP,
    STR_BOT,
    SD,
    SN,
    SW,
    GAP,
    SCW,
    SC,
    CORB,
    CAP_D,
    CAP_BOT,
    CAP_TOP,
    A,
    SILL,
    ub,
    corbels,
  });
  Object.assign(E, { strD: SD, strBot: STR_BOT, capBot: CAP_BOT, strTop: STR_TOP, walk: D.walk });
  const PITCH = D.storey,
    line = (k) => CAP_BOT - k * PITCH;
  Object.assign(K, { PITCH, line, band: 0, frozen: null, abut: null, open: [], frames: [], via: null, piers: [] });
  K.campAt = () => 0;
  K.envBent = { hw: ub, top: CAP_BOT };
  K.close = (s) => s > D.near0 - 5 && s < D.near1;
  //
  K.clearEdge = (s) => s > (D.edge0 ?? T0 - 20) && s < (D.edge1 ?? T1 - 2);
  K.KEEP = FADES[0];
  K.KEEP2 = FADES[1];
  K.KEEP3 = FADES[2];
  K.heft = (s) => 1 + 0.12 * clamp((s - D.near1) / 30, 0, 1);
  K.cv = { s0: D.low0 ?? X0 - 5, s1: D.low1 ?? T1 + 16 };
  K.wUp = (s) => (X.waterY ?? -1e4) - Y(s);
  K.S = masonry(K);
  K.J = kitOf(K);
  //
  K.span = planMain(K);
  const TW = planGreatTower(K, CHASM.towerW, T0, 1, 0),
    TE = planGreatTower(K, CHASM.towerE, T1, -1, 1);
  K.great = [TW, TE];
  K.second =
    CHASM.span2 && CHASM.span2[0] > TE.rear + 24 && CHASM.span2[1] < X1 - 24 ? planSecond(K, CHASM.span2) : null;
  if (K.second) planSecondTowers(K, K.second);
  const linesTo = (low, deep) => {
    const Ls = [CAP_BOT];
    let k = 1;
    while (line(k) >= low - 0.01) Ls.push(line(k++));
    const n = Ls.length - 1,
      rem = Ls[n] - low;
    if (n === 0 || rem > (deep ? 1.0 : 1.7)) Ls.push(low);
    else if ((n === 1 || deep) && rem > 0.3) Ls[n] = low;
    return Ls;
  };
  const setFoot = (b, foot, exact) => {
    foot = Math.min(foot, CAP_BOT - 0.3);
    b.L = linesTo(foot, b.deep);
    if (exact && b.L[b.L.length - 1] > foot + 0.01) {
      if (b.L.length > 2 && b.L[b.L.length - 1] - foot < 1.6) b.L[b.L.length - 1] = foot;
      else b.L.push(foot);
    }
    b.foot = b.L[b.L.length - 1];
    b.base = b.foot - SILL;
    b.H = CAP_BOT - b.foot;
  };
  const fitBat = (s) => {
    const F = frameAt(s),
      g0 = Math.max(F.g(0, -1), F.g(0, 1)),
      h = CAP_BOT - g0 - 1;
    if (h < 8) return D.batter;
    let lim = 1e9;
    for (const sd of [-1, 1]) {
      let prev = g0;
      for (let l = 2; l <= D.u0 + D.batter * h + 1.5; l += 0.75) {
        const g = Math.min(F.g(-0.8, sd * l), F.g(0.8, sd * l));
        if ((g0 - g > 5 && prev - g > 0.9) || g0 - g > 8) {
          lim = Math.min(lim, l - 1.4);
          break;
        }
        prev = Math.max(g, prev - 0.5);
      }
    }
    return clamp((lim - D.u0) / h, Math.min(D.batter, 0.13), D.batter);
  };
  const plan = (s, kind, bat) => {
    const F = frameAt(s),
      w = (y) => D.u0 + bat * Math.max(0, CAP_BOT - y);
    const deep = s > T1 && kind === 'bent'; //
    let h = Math.max(1, CAP_BOT - F.g(0, 0)),
      hi = 0,
      lo = 0;
    for (let it = 0; it < 4; it++) {
      const hw = w(CAP_BOT - h) + 0.3;
      hi = -1e9;
      lo = 1e9;
      for (let k = -4; k <= 4; k++) {
        const g = Math.max(F.g(-0.4, (hw * k) / 4), F.g(0.4, (hw * k) / 4));
        hi = Math.max(hi, g);
        lo = Math.min(lo, g);
      }
      h = Math.max(0.3, CAP_BOT - (Math.min(hi, F.g(0, 0) + 2.5) + (deep ? (D.clearE ?? 0.7) : D.clear)) - SILL);
    }
    const b = {
      s,
      kind,
      F,
      bat,
      ub: w,
      gHi: hi,
      gLo: lo,
      st: [],
      env: { hw: w, top: CAP_BOT },
      low: CAP_BOT - h,
      deep,
    };
    setFoot(b, b.low);
    return b;
  };
  //
  //
  const WID = { T: [3.2, 3.2], L: [4.0, 4.0], B: [3.7], G: [3.3, 3.3, 3.3], N: [3.8, 5.4] };
  const runs = [];
  const layRun = (a, b, tA, tB, tag) => {
    const len = b - a,
      dir = !tA ? -1 : 1; //
    const depth = (d) => CAP_BOT - G(dir > 0 ? a + d : b - d, 0);
    const seq = [];
    let d = 0;
    const wOf = (u) => WID[u].reduce((x, y) => x + y, 0);
    const push = (u) => {
      seq.push(u);
      d += wOf(u);
    };
    if (tA && tB) {
      //
      const m = Math.max(1, Math.round(len / wOf('N')));
      for (let k = 0; k < m; k++) push('N');
    }
    while (!(tA && tB) && len - d > 2.2) {
      const h = depth(d + 4),
        left = len - d,
        prev = seq[seq.length - 1];
      let u;
      if (h < (dir > 0 ? 14 : 12)) u = 'B';
      else if (!prev || prev === 'T' || prev === 'G') u = 'L';
      else u = h > 44 && left > 24 ? 'G' : 'T';
      if (wOf(u) > left + 2.5) u = left > 5.5 && u !== 'T' && u !== 'G' ? 'T' : 'B';
      push(u);
    }
    if (dir < 0) seq.reverse();
    const endA = tA ? 'great' : 'end',
      endB = tB ? 'great' : 'end';
    const tot = seq.reduce((x, u) => x + wOf(u), 0),
      k = len / tot;
    const st = [a],
      units = [],
      pats = [];
    seq.forEach((u, ui) => {
      const i0 = st.length - 1;
      for (const w of WID[u]) {
        st.push(st[st.length - 1] + w * k);
        pats.push({ u, ui, j: st.length - 2 - i0 });
      }
      units.push({ u, i0, i1: st.length - 1, ui });
    });
    st[st.length - 1] = b;
    const raw = st.map(fitBat),
      n = st.length - 1;
    const kindAt = (i) =>
      i === 0
        ? endA === 'end'
          ? 'end'
          : endA === 'great'
            ? 'pier'
            : 'bent'
        : i === n
          ? endB === 'end'
            ? 'end'
            : endB === 'great'
              ? 'pier'
              : 'bent'
          : 'bent';
    const list = st.map((s, i) => plan(s, kindAt(i), Math.min(...raw.map((r, j) => r + Math.abs(i - j) * 0.012))));
    for (let i = 1; i < n; i++) {
      const p = list[i - 1],
        q = list[i],
        dd = q.foot - p.foot;
      if (p.kind === 'bent' && Math.abs(dd) > 0.01 && Math.abs(dd) < 0.8)
        setFoot(dd > 0 ? p : q, Math.max(p.foot, q.foot));
    }
    for (const un of units) {
      const bs = list.slice(un.i0, un.i1 + 1);
      un.bs = bs;
      if (un.u !== 'T' && un.u !== 'G') continue;
      const lows = bs.map((q) => q.low).sort((x, y) => x - y),
        f = lows[lows.length - 1];
      if (f - lows[0] > (dir > 0 ? 2.5 : 5)) {
        for (const q of bs) {
          q.anchor = 1;
          q.unit = un;
          q.loose = 1;
        }
        un.loose = 1;
        continue;
      }
      const lift = un.u === 'G' ? 3 : dir > 0 ? 0.3 : 1.8;
      let ff = f + lift;
      const kk = Math.floor((CAP_BOT - ff) / PITCH);
      if (ff - line(kk + 1) < 1.5 && line(kk + 1) > f + 1) ff = line(kk + 1);
      else if (line(kk) - ff < (dir > 0 ? 1.2 : 2.4)) ff = line(kk);
      for (const q of bs) {
        setFoot(q, ff, true);
        q.anchor = 1;
        q.unit = un;
      }
      un.foot = ff;
    }
    for (const [q, t] of [
      [list[0], tA],
      [list[n], tB],
    ])
      if (t) {
        setFoot(q, t.foot, true);
        q.gt = t;
        q.env.tower = 1;
      }
    const run = { list, units, pats, tag, endA, endB };
    list.forEach((q, i) => {
      q.run = run;
      q.i = i;
    });
    runs.push(run);
    return run;
  };
  const RW = layRun(X0, TW.rear, null, TW, 'w');
  const S2 = K.second;
  if (S2) {
    layRun(TE.rear, S2.towers[0].rear, TE, S2.towers[0], 'm');
    layRun(S2.towers[1].rear, X1, S2.towers[1], null, 'e');
  } else layRun(TE.rear, X1, TE, null, 'e');
  K.runs = runs;
  for (const r of runs) planStretches(K, r);
  K.era = erasOf(K);
  const towerBents = (t) =>
    t.stations.map((s) => ({
      s,
      kind: 'pier',
      H: CAP_BOT - t.foot,
      base: t.base,
      foot: t.foot,
      ub: t.ub,
      L: t.L,
      st: [],
      gt: t,
    }));
  const near = [...RW.list, ...towerBents(TW).filter((q) => q.s > TW.rear + 0.5)];
  const inner = (t) => towerBents(t).filter((q) => Math.abs(q.s - t.rear) > 0.5);
  const far = [
    ...inner(TE),
    ...runs[1].list,
    ...(S2 ? [...inner(S2.towers[0]), ...inner(S2.towers[1]), ...runs[2].list] : []),
  ];
  K.near = near;
  K.far = far;
  const allB = [...near, ...far];
  K.allB = allB;
  K.ubAt = (s, y) => {
    let i = 0;
    while (i < allB.length - 2 && allB[i + 1].s < s) i++;
    const a = allB[i],
      b = allB[i + 1];
    return lerp(a.ub(y), b.ub(y), clamp((s - a.s) / Math.max(0.1, b.s - a.s)));
  };
  K.toneAt = () => [1, 0];
  planFittings(K);
  //
  const BT = D.bt,
    BW = D.bw,
    GT = D.gt,
    GW = D.gw;
  const PAIR = A + 0.08;
  //
  //
  const lowAt = (b) => Math.max(3, Math.round((b.H / PITCH) * 0.55));
  const halfAt = (b, k) => {
    if (b.kind === 'pier') return 0.55;
    const g = clamp(k / 12);
    if (b.pri && b.H > 8) return b.run.tag === 'w' ? lerp(0.4, 0.52, g) : lerp(0.42, 0.54, g);
    return k >= lowAt(b) && b.H > 16 ? lerp(0.32, 0.4, g) : lerp(0.19, 0.22, g);
  };
  K.halfAt = halfAt;
  const plumbs = (yT, w) => {
    const out = [SC];
    for (let u = SC + D.plumb; w(yT) - u > 1.4; u += D.plumb) out.push(u);
    return out;
  };
  K.plumbs = plumbs;
  function frameBent(b, idx) {
    const { F, s, ub } = b,
      n = b.L.length - 1,
      P = F.P,
      close = K.close(s);
    K.at('b' + Math.round(s * 10), s);
    K.env = b.env;
    K.detail = 1;
    b.idx = idx;
    b.close = close;
    b.era = K.era.at(s, -10);
    b.fresh = b.run.tag === 'm'; //
    b.flex = [F.o[1] + Math.max(b.base, -22), 1 / (Math.min(b.H, 22) + 1.5)];
    if (b.kind === 'pier') {
      for (let k = 0; k < n; k++)
        b.st.push({ k, yT: b.L[k] - (k ? SILL : 0), yB: b.L[k + 1], bottom: k === n - 1, posts: [] });
      return;
    }
    if (b.H < 0.6) {
      K.S.body(F, K.S.rect(-0.45, 0.45, -2.2, 2.2), STR_BOT - 0.15, STR_BOT - 4, {
        course: 0.4,
        cap: 0.25,
        kind: 'footing',
        lod: close ? () => 2 : null,
        maxLay: 3,
      });
      K.M('sill', P(0, -2, STR_BOT - 0.075), P(0, 2, STR_BOT - 0.075), 0.15, 0.36);
      b.masonry = true;
      b.L = [CAP_BOT];
      b.feet = [];
      return;
    }
    W.flex = b.flex;
    const cl = 2.6,
      cr = K.walkE && s > K.walkE.s0 - 1 ? K.walkE.l + 0.1 : b.refuge ? 2.7 : 2.3,
      hf = K.heft(s);
    for (const q of b.anchor ? [-1, 1] : [0])
      K.M(
        'cap',
        P((q * PAIR) / 2, -cl, CAP_TOP - CAP_D / 2),
        P((q * PAIR) / 2, cr, CAP_TOP - CAP_D / 2),
        CAP_D,
        A + 0.02,
        UP,
        { open: 3, skip: q < 0 ? 1 : 0 },
      );
    K.solid(P(0, -cl, CAP_TOP - 0.18), P(0, cr, CAP_TOP - 0.18), 0.2);
    corbels(
      K,
      s,
      b.kind === 'end' && s < T0 ? 0.3 : b.anchor ? 1.3 : 0.95,
      b.kind === 'end' && s > T0 ? 0.3 : b.anchor ? 1.3 : 0.95,
    );
    if (s < T0 && b.H > 2)
      E.ledges.push(
        { s, lat: idx % 3 ? 1.75 : -1.6, drop: -STR_BOT, where: 'bent' },
        { s: s + 2, lat: SC + SCW / 2, drop: -STR_TOP, where: 'bent' },
      );
    b.feet = [];
    for (let k = 0; k < n; k++) {
      const yT = b.L[k] - (k ? SILL : 0),
        yB = b.L[k + 1];
      b.st.push({ k, yT, yB, bottom: k === n - 1, posts: [] });
      if (k < 3) for (const sd of [-1, 1]) K.solid(P(0, sd * ub(yB), yB), P(0, sd * ub(yT), yT), 0.18);
      //
      if (k === n - 1)
        for (const sd of [-1, 1]) {
          for (const u of plumbs(yT, ub)) b.feet.push({ l: sd * u, outer: 0, w: A });
          const wide = (b.anchor && (b.i === b.unit.i0 || b.i === b.unit.i1 || k >= 4)) || (b.fresh && k >= 1);
          b.feet.push({ l: sd * ub(yB), outer: 1, w: wide ? PAIR + A : A });
        }
    }
    //
    for (let k = 0; k < n; k++) {
      const R = K.at('b' + Math.round(s * 10) + '.' + k, s);
      const fine = close && k < 8;
      K.detail = 0;
      W.flex = k < 5 ? b.flex : null;
      const yT = b.L[k] - (k ? SILL : 0),
        yB = b.L[k + 1],
        hh = yT - yB,
        bottom = k === n - 1;
      const cheap = fine ? {} : CHEAP,
        hd = halfAt(b, k),
        dbl = hd > 0.28,
        pri = b.pri && b.H > 8;
      const ext = ub(yB - SILL) + A / 2 + (bottom ? 0.25 : 0.35 + R.s(0.08));
      K.run(
        'sill',
        (u) => P(0, u, yB - SILL / 2),
        -ext,
        ext,
        13,
        SILL,
        Math.min(hd * 2, bottom ? 0.7 : 0.6),
        UP,
        { open: 3, foot: bottom ? 1 : 0, ...(dbl ? { ply: [1, 2], gap: 0.08 } : {}), ...cheap },
        R(),
      );
      const posts = b.st[k].posts,
        pl = plumbs(yT, ub);
      for (const sd of [-1, 1]) {
        pl.forEach((u, j) => {
          //
          if (j && j !== (pl.length > 3 ? 2 : 1)) return;
          if (j && !pri && !b.anchor) return;
          if (sd < 0 && !j && k > 2) return;
          const m = K.M('post', P(0, sd * u, yB), P(0, sd * u, yT), A, 0.3, F.H, {
            inner: 1,
            foot: bottom ? 1 : 0.5,
            ...(fine && k < 3 ? {} : CHEAP),
          });
          posts.push([sd * u, yB, sd * u, yT, m]);
        });
        const u0 = sd * ub(yB),
          u1 = sd * ub(yT),
          w = pri
            ? s < T0
              ? lerp(0.5, 0.66, clamp(k / 12))
              : lerp(0.66, 0.88, clamp(k / 12))
            : Math.max(A, hd * 1.4) * hf;
        const o = {
          cut0: UP,
          cut1: UP,
          foot: bottom ? 1 : 0.5,
          gain: sd > 0 ? 1.06 : 0.72,
          ...(pri ? { pri: 1 } : {}),
          ...(sd > 0 || k < 4 ? cheap : CHEAP),
        };
        const Nf = nrm(add(mul(F.R, sd), [0, b.bat, 0])),
          pa = P(0, u0, yB),
          pb = P(0, u1, yT);
        const m = dbl
          ? K.J.pack('batter', pa, pb, Nf, w, hd * 2, {
              ...o,
              real: fine && sd > 0 && s < T0,
              nd: hd > 0.4 ? 3 : 2,
              na: pri ? 2 : 1,
              gap: 0.06,
            })
          : K.M('batter', pa, pb, hd * 2, w, F.H, o);
        posts.push([u0, yB, u1, yT, m]);
      }
      if (hh < 1.2 || b.kind === 'end') continue;
      //
      //
      const P2 = (sg) => (u, v) => P(sg * (hd + BT / 2), u, v);
      const eT = yT - 0.3,
        eB = yB + 0.3,
        flip = (idx + k) % 2 ? 1 : -1;
      const wd = 2 * ub((yB + yT) / 2),
        nx = Math.max(1, Math.round(wd / (hh * 1.6)));
      const cuts = [-1];
      if (nx === 2) cuts.push(0);
      else if (nx >= 3 && (pri || b.anchor)) {
        const c = pl[Math.min(pl.length - 1, pl.length > 3 ? 2 : 1)];
        cuts.push(-c, c);
      }
      cuts.push(1);
      const at = (c, y, o) => (Math.abs(c) === 1 ? c * ub(y) : c === 0 ? (o < 0 ? -SC : SC) : c);
      const edge = pri || (b.anchor && (b.i === b.unit.i0 || b.i === b.unit.i1));
      for (let q = 0; q + 1 < cuts.length; q++) {
        const c0 = cuts[q],
          c1 = cuts[q + 1],
          ua = (y) => at(c0, y, c1),
          uz = (y) => at(c1, y, c0),
          f2 = q % 2 ? -flip : flip;
        if (k > 1 && (!edge ? (k + q) % 2 : s < T0 && (k + q + idx) % 2 && cuts.length > 3)) continue;
        K.lap('sway', P2(f2), mul(F.H, f2), ua(eB), eB, uz(eT), eT, BT, BW, fine ? posts : null, {
          e0: 0.3,
          opt: { ...cheap, gain: s > T0 ? 0.6 : 0.8 },
        });
        if (hh > 2 && edge && (k < 2 || cuts.length <= 3 || s > T0))
          K.lap('sway', P2(-f2), mul(F.H, -f2), uz(eB), eB, ua(eT), eT, BT, BW, null, {
            e0: 0.3,
            opt: { ...(fine && k < 3 ? {} : CHEAP), gain: s > T0 ? 0.86 : 0.85 },
          });
      }
    }
    W.flex = null;
    K.detail = 1;
    b.feet.sort((p, q) => p.l - q.l);
    if (!b.anchor || b.loose) footBent(K, b);
  }
  //
  function towerPier(un) {
    const a = un.bs[0],
      b = un.bs[un.bs.length - 1],
      F = a.F,
      len = b.s - a.s,
      S = K.S;
    const w = Math.max(...un.bs.map((q) => q.ub(q.base))) + 0.8;
    const top = a.base,
      g = S.ground(F, -1, len + 1, -w, w),
      bot = Math.max(top - 24, Math.min(g.lo - 3, top - 4));
    S.seed('tp' + a.s);
    const tone = S.toneAt(F.P(len / 2, w + 1, top), 0.8),
      close = K.close(a.s);
    const lod = (e) => (close ? (e[1] < -0.5 ? 0 : 2) : e[1] > 0.5 || e[0] < -0.5 ? 1 : 0);
    const step = Math.min(2.2, Math.max(1.2, (top - g.med) * 0.45));
    S.body(F, S.rect(-1.0, len + 1.0, -w, w, 0.6), top, top - step - 0.2, {
      batter: 0.06,
      cap: 0.5,
      course: 0.6,
      tone,
      lod,
      kind: 'anchor-pier',
    });
    S.body(F, S.rect(-1.6, len + 1.6, -w - 0.6, w + 0.6, 0.8), top - step, bot, {
      batter: 0.1,
      cap: 0.4,
      course: 0.75,
      tone: tone * 0.92,
      lod,
      kind: 'anchor-step',
      head: top,
      maxLay: 8,
    });
    const R = S.R();
    for (let i = 0; i < 8; i++) S.rubble(F, R.r(-2.5, len + 2.5), w + 1.4 + R() * 2, R.r(0.5, 1.1), 0.62 * tone);
  }
  //
  const FACE = A / 2 + 0.04;
  const flank = (sd, out) => (s, y) => C(s, sd * (K.ubAt(s, y) + out), y);
  K.flank = flank;
  K.nrmF = (sd, s) => nrm(add(mul(R_(s), sd), [0, D.batter, 0]));
  function braceRun(run) {
    const { list, pats } = run,
      Q = [];
    for (let i = 0; i + 1 < list.length; i++) {
      const A_ = list[i],
        B_ = list[i + 1];
      const q = { i, A: A_, B: B_, ...pats[i], role: 2, pat: 2, P: [] };
      for (let k = 0; k < Math.min(A_.st.length, B_.st.length); k++) {
        const sa = A_.st[k],
          sb = B_.st[k];
        if (Math.abs(sa.yT - sb.yT) > 0.05) break;
        q.P.push({ k, yT: sa.yT, yB: Math.max(sa.yB, sb.yB), shared: Math.abs(sa.yB - sb.yB) < 0.05 });
      }
      Q.push(q);
    }
    braceStretches(K, run, Q);
    W.flex = null;
    K.detail = 1;
    return Q;
  }
  let idx = 0;
  for (const r of runs) for (const b of r.list) frameBent(b, idx++);
  for (const r of runs) for (const un of r.units) if (un.foot !== undefined) towerPier(un);
  K.marks = { main: W.parts.length };
  buildMain(K);
  K.marks.towers = W.parts.length;
  for (const t of K.great) buildGreatTower(K, t);
  K.marks.second = W.parts.length;
  if (K.second) buildSecond(K, K.second);
  K.marks.runs = W.parts.length;
  W.flex = null;
  K.env = null;
  K.detail = 1;
  K.bays = runs.flatMap(braceRun);
  rebuild(K, archOf);
  W.flex = null;
  K.env = null;
  K.detail = 1;
  const rec = (b) => ({
    s: b.s,
    height: b.kind === 'end' || b.masonry ? 0 : b.H + 1.5,
    stiffness: b.kind === 'pier' || b.anchor ? 2 : 1,
    kind: b.kind === 'pier' ? 'tower' : b.kind,
  });
  E.bents = allB.map(rec);
  E.towers = K.great.map((t) => t.rec);
  E.tower = E.towers[0];
  E.towerHead = T0;
  E.via = {
    towers: [
      ...runs.flatMap((r) =>
        r.units
          .filter((u) => u.foot !== undefined)
          .map((u) => ({ s0: u.bs[0].s, s1: u.bs[u.bs.length - 1].s, base: u.bs[0].base, stories: u.bs[0].st.length })),
      ),
      ...(S2 ? S2.towers.map((t) => ({ s0: t.rec.s0, s1: t.rec.s1, base: t.base, stories: t.rec.stories })) : []),
    ].sort((p, q) => p.s0 - q.s0),
    spans: [...(K.second ? [{ s0: K.second.s0, s1: K.second.s1, depth: K.second.depth, kind: K.second.kind }] : [])],
  };
  footEnds(K);
  E.refuges.push = function (...r) {
    return Array.prototype.push.apply(
      this,
      r.filter((q) => !q.stair),
    );
  };
  buildDeck(K);
  delete E.refuges.push;
  buildCues(K);
  W.flex = null;
  K.env = null;
  W.flex = null;
  K.env = null;
  K.detail = 1;
  dressSpan(K);
  W.flex = null;
  K.env = null;
  K.detail = 1;
  {
    const R = rng(7713);
    for (const p of W.parts)
      if (p.role === 'decktie' && p.s > K.cv.s0 && p.s < K.cv.s1) {
        const e = R.s(0.07) + (R() < 0.08 ? 0.1 : 0);
        p.L += K.clearEdge(p.s) ? Math.min(e, 0.02) - 0.08 : e;
        p.c = mad(p.o, p.ax, p.L / 2);
        p.hz *= R.r(0.93, 1.08);
        p.shape = SHAPE.BOX;
      }
    //
    const gone = new Set();
    for (const p of W.parts)
      if (p.role === 'guard' && (K.clearEdge(p.s) || K.clearEdge(p.s + p.L)) && proj(p.c)[1] > 0) gone.add(p);
    W.parts = W.parts.filter((p) => !gone.has(p) && !gone.has(p.of) && !gone.has(p.host));
  }
  //
  for (const p of W.parts) if (p.mat === MAT.STONE && p.gstone && p.seed !== undefined) p.seed = coolSeed(p.seed);
  wearClose(K);
  shapeBuild(K, woodSite(K), SHAPE_OPTS);
  woodBuild(K, woodSite(K));
  prepareSpan(K);
  W.flex = null;
  K.env = null;
  for (const p of W.parts) {
    if (p.env) p.zone = p.env.truss ? 'truss' : p.env.tower ? 'tower' : 'bent';
    if (p.cl === CL.MAIN || p.cl === CL.NEAR || p.cl === CL.FARONLY) continue;
    if (p.keep === null) {
      p.cl = CL.MAIN;
      continue;
    }
    const k = p.keep ? p.keep[0] : p.cl === CL.MID ? 0.16 : p.cl === CL.DETAIL ? 0.075 : 0.04;
    p.keep = k >= 0.4 && p.mat === MAT.WOOD && !p.onto ? FADES[2] : k >= 0.15 ? FADES[1] : FADES[0];
  }
  for (const p of W.parts) if (p.lam) p.onto = 1;
  loosenClose(K);
  for (const p of W.parts) if (p.lam) p.onto = 0;
  E.anchors.trussMid = C((T0 + T1) / 2, 0, E.truss.bot);
  E.anchors.towerFoot = C((TW.rear + T0) / 2, 0, TW.base);
  E.anchors.tower2Foot = C((TE.rear + T1) / 2, 0, TE.base);
  E.anchors.abutmentSeat = C(T1, 0, E.truss.seat);
  E.anchors.nearEnd = C(X0, 0, 0);
  E.anchors.farEnd = C(X1, 0, 0);
  E.frames = allB.map((b) => ({ s: b.s, kind: b.kind, H: b.H, base: b.base, lines: b.L }));
  for (let s = X0; s < X1; s += 6) {
    const f = frameAt(s + 3),
      w = s > T0 && s < T1 - 3 ? 5 : K.ubAt(s + 3, Math.max(G(s + 3, 0), -70)) + 1;
    W.foot.push({ c: f.o, U: f.H, V: f.R, hu: 3.2, hv: w });
  }
  const o = C(T0, 0, 0);
  W.cage = [
    ...o,
    0,
    HD[0],
    HD[2],
    1,
    1e6,
    CAP_BOT,
    D.u0,
    D.batter,
    D.wxGrain ?? 1,
    D.wxCheck ?? 1,
    D.cool ?? 0.2,
    D.skinGain ?? 1.25,
    D.wxClose ?? 1,
  ];
  const sOf = (p) => proj(p)[0],
    lOf = (p) => proj(p)[1],
    uOf = (p) => proj(p)[2];
  W.frame = {
    C,
    lift: D.lift,
    bents: [],
    bays: [],
    PITCH,
    CAP_BOT,
    STR_BOT,
    SC,
    SCW,
    ub,
    sOf,
    lOf,
    uOf,
    added: W.parts.length,
    great: 1,
  };
  {
    const sun = nrm(L.SUN_DIR || [-0.65, 0.24, 0.72]),
      ns = Math.ceil((X1 - X0) / 6) + 2,
      nd = 16,
      raw = new Float32Array(ns * nd);
    for (let i = 0; i < ns; i++) {
      const g = G(X0 + i * 6, 4);
      for (let j = 0; j < nd; j++) {
        if (j && -j * 4 < g - 4) {
          raw[i * nd + j] = raw[i * nd + j - 1];
          continue;
        }
        const p = C(X0 + i * 6, Math.min(ub(-j * 4), 10), -j * 4);
        for (let d = 6; d < 700; d *= 1.15) {
          const y = p[1] + sun[1] * d;
          if (y > 900) break;
          if (site.gh(p[0] + sun[0] * d, p[2] + sun[2] * d) > y + (d < 14 ? 1.5 : -d * 0.015)) {
            raw[i * nd + j] = 1;
            break;
          }
        }
      }
    }
    K.shadeAt = (s, up) => {
      const i = clamp(Math.round((s - X0) / 6), 0, ns - 1),
        j = clamp(Math.round(-up / 4), 0, nd - 1);
      let m = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) m += raw[clamp(i + a, 0, ns - 1) * nd + clamp(j + b, 0, nd - 1)];
      return m / 9;
    };
  }
  E.K = K;
  E.chasm = 1;
  E.weather = lightWeather;
  return E;
}

export function bridgeCrossing(W, opts = {}) {
  const over = { ...(globalThis.SPAN_OVER || {}), ...(typeof opts.great === 'object' ? opts.great : {}) };
  const t0 = performance.now();
  const E = buildBridge(W, over);
  W.frame.tone = opts.tone ?? 1;
  W.frame.stone = opts.stone ?? 1;
  W.frame.track = opts.track ?? 1;
  W.flex = null;
  E.buildMs = Math.round(performance.now() - t0);
  return E;
}
export const bridgeWeather = eraWeather;
