//
//
//
//
//
//
//
import * as L from '../../layout.js';
import * as V from '../../world/geo/vast.js';
import { IN, FT } from './eng.js';
import { TIE_TOP } from './dims.js';
import { MAT, SHAPE, CL, add, sub, mul, mad, cross, nrm, clamp, lerp, rng, keyOf, noise1, UP } from './kit.js';
import { prism, emitGrid } from './masonry.js';
import { buildDeck, buildCues } from './greatcues.js';
import { strap, scab, yoke } from './greatframe.js';
import { corbels } from './great.js';
import { buildSpan, planSpan } from './spantruss.js';
import { footBent, footEnds, dressSpan, FOOT, footAnchor } from './spanfoot.js';
import { weatherSpan, prepareSpan, WXD } from './spanwx.js';
import { closeView, dressClose, loosenClose } from './spanclose.js';
import { TOWER, planTowers, braceTowers } from './spantower.js';
import { bridgeOn, bridgeCrossing, bridgeWeather } from './chasm-bridge.js';

export const SPAND = {
  bay: 13.5 * FT,
  storey: 4.7,
  batter: 1 / 5,
  u0: 1.5,
  plumb: 2.8,
  post: 0.31,
  maxHalf: 11.5,
  bw: 0.25,
  bt: 0.1,
  gw: 0.27,
  gt: 0.15,
  towerLen: 6.2,
  clear: 1.0,
  strD: 0.6,
  walk: -1,
  lift: 1.1,
  physCap: 18,
  stair: 0,
  booth: 0,
  closeTo: 60,
  traceTo: 0,
  traceDown: 14,
  near0: -50,
  near1: 95, //
  footLadders: [84],
  footBarrels: [96, 130],
  refuges: [78, 124, 170],
  anchorPier: 1.4,
  tieOpen: 4,
  twinFrom: 6,
  longW: 0.03,
  trussTone: 1.0,
  wxTruss: 1.12,
  trussFace: 1.5,
  trussLeg: 1.0,
  broad: 0.5,
  ...FOOT,
  ...WXD,
  ...TOWER,
  trussPanels: 12,
  trussDepth: 7.5,
};
export const spanOn = () => !!(V.VAST?.on && V.CROSSING?.works);
const BTIE_H = 8 * IN;
const FADES = [
  [0.1, 0.9],
  [0.14, 0.9],
  [0.4, 0.95],
];

export function buildSpanCrossing(W, over = {}) {
  const X = V.CROSSING,
    Q0 = X.works || {};
  const D = { ...SPAND, ...(Q0.maxHalf ? { maxHalf: Q0.maxHalf } : {}), ...over };
  const site = W.site,
    X0 = Q0.s0 ?? X.s0,
    X1 = Q0.s1 ?? X.s1;
  const [T0, T1] = Q0.span || X.span;
  const TD = 8;
  //
  const ta = X0 - 30,
    tb = X1 + 30,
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
  //
  K.stone = (F, u0, u1, v0, v1, up, o = {}) => {
    const keepR = W.R;
    W.R = rng(keyOf('stone' + (o.kind || 'f') + Math.round(F.s * 10 + u0 + v0)));
    const top = F.o[1] + up;
    const poly = o.poly || [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
    const mesh = W.mesh('bridge', 0, true),
      v0i = mesh.n,
      i0 = mesh.i.length,
      p0 = W.parts.length;
    const far = !o.fine && F.s + u0 > D.near1 + 10;
    const r = prism(W, {
      o: F.o,
      U: F.H,
      V: F.R,
      poly,
      top,
      s: F.s + (u0 + u1) / 2,
      embed: 1.6,
      keep: [0.12, 0.8],
      water: V.CROSSING.waterY ?? -1e4,
      ...o,
    });
    W.R = keepR;
    if (far) {
      thin(mesh, v0i, i0, 3);
      W.parts.length = p0;
    }
    //
    const st = (D.stoneTone ?? 0.9) * (o.tone ?? 1),
      Q = rng(keyOf('tone' + (p0 + (K.shift || 0))));
    const code = 10 + 4 * Math.round(clamp(st, 0.3, 1.6) * 20);
    for (let i = v0i; i < mesh.n; i++) mesh.v[i * 16 + 14] = (far ? 0 : mesh.v[i * 16 + 14]) + code;
    for (let i = p0; i < W.parts.length; i++) {
      const b = W.parts[i];
      if (b.mat !== MAT.STONE) continue;
      b.gstone = 1;
      b.tone = (b.tone ?? 1) * st * Q.r(0.88, 1.15);
      if (!b.coping && !o.rough) {
        b.rough = 1;
        b.wear = 1;
        b.below = top + 1.5;
        b.o = mad(b.o, b.out || [0, 0, 0], Q.r(0, 0.06));
        b.c = mad(b.o, b.ax, b.L / 2);
      }
    }
    E.footings.push({
      kind: o.kind || 'footing',
      s0: F.s + u0,
      s1: F.s + u1,
      l0: v0,
      l1: v1,
      top: r.top,
      bottom: r.bottom,
    });
    W.foot.push({
      c: F.P((u0 + u1) / 2, (v0 + v1) / 2, 0),
      U: F.H,
      V: F.R,
      hu: (u1 - u0) / 2 + 0.3,
      hv: (v1 - v0) / 2 + 0.3,
    });
    return r;
  };
  //
  const STR_TOP = TIE_TOP - BTIE_H + 0.5 * IN;
  const SD = D.strD ?? 0.5,
    SN = 4,
    SW = 0.18,
    GAP = 0.04,
    SCW = SN * SW + (SN - 1) * GAP,
    SC = 0.78;
  const CORB = 0.28,
    CAP_D = 0.36,
    A = D.post,
    SILL = 0.32;
  const STR_BOT = STR_TOP - SD,
    CAP_TOP = STR_BOT - CORB,
    CAP_BOT = CAP_TOP - CAP_D;
  const tallest = Math.max(10, -Math.min(G(T0 - 3, 2), G(T1 + 3, 2)) - 2);
  D.batter = Math.min(D.batter, Math.max(0.1, (D.maxHalf - D.u0) / tallest));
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
  //
  const PATCH = D.patches || [
    [-27, 1, 6, 1.4, 2],
    [50, 2, 7, 1.5, 1],
    [84, 1, 6, 1.3, 2],
    [126, 2, 8, 1.5, 1],
    [168, 1, 6, 1.2, 2],
  ];
  const campAt = (s, k) => {
    for (const [c, kc, r, rk, v] of PATCH) {
      const d = Math.hypot((s - c) / r, (k - kc) / rk) + (noise1(s * 0.7 + k * 3.1) - 0.5) * 0.7;
      if (d < 1) return v;
    }
    return 0;
  };
  K.campAt = campAt;
  const plumbs = (yT, w = ub) => {
    const out = [SC];
    for (let u = SC + D.plumb; w(yT) - u > 1.3 + 0.04 * (CAP_BOT - yT) * (out.length > 1 ? 1 : 0); u += D.plumb)
      out.push(u);
    return out;
  };
  K.plumbs = plumbs;
  K.envBent = { hw: ub, top: CAP_BOT };
  K.close = (s) => s > D.near0 - 5 && s < D.near1;
  //
  K.KEEP = FADES[0];
  K.KEEP2 = FADES[1];
  K.KEEP3 = FADES[2];
  //
  const heft = (s) => 1 + (D.heft ?? 0.2) * clamp((s - D.near1) / 30, 0, 1);
  K.heft = heft;
  //
  K.cv = closeView(K);
  K.span = planSpan(K);
  const wUp = (s) => (X.waterY ?? -1e4) - Y(s);
  K.wUp = wUp;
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
    return clamp((lim - D.u0) / h, Math.min(D.batter, 0.12), D.batter);
  };
  //
  //
  const linesTo = (low) => {
    const Ls = [CAP_BOT];
    let k = 1;
    while (line(k) >= low - 0.01) Ls.push(line(k++));
    const n = Ls.length - 1,
      rem = Ls[n] - low;
    if (n === 0 || rem > (D.remMin ?? 1.8)) Ls.push(low);
    else if (n === 1 && rem > 0.3) Ls[n] = low;
    return Ls;
  };
  const setFoot = (b, foot, exact) => {
    foot = Math.min(foot, CAP_BOT - 0.3);
    b.L = linesTo(foot);
    if (exact && b.L[b.L.length - 1] > foot + 0.01) b.L[b.L.length - 1] = foot;
    b.foot = b.L[b.L.length - 1];
    b.base = b.foot - SILL;
    b.H = CAP_BOT - b.foot;
  };
  const plan = (s, kind, bat) => {
    const F = frameAt(s),
      w = (y) => D.u0 + bat * Math.max(0, CAP_BOT - y);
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
      //
      h = Math.max(0.3, CAP_BOT - (Math.min(hi, F.g(0, 0) + 2.5) + D.clear) - SILL);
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
      S: () => s,
      low: CAP_BOT - h,
    };
    setFoot(b, b.low);
    return b;
  };
  const TL = D.towerLen;
  //
  //
  const TONES = [
    [1.0, 0.0],
    [0.86, -0.1],
    [1.14, 0.14],
    [0.92, 0.08],
    [1.1, -0.08],
    [0.9, 0.0],
  ];
  const runOf = (end, edge) => {
    const dir = Math.sign(edge - end),
      back = edge - dir * TL,
      len = Math.abs(back - end);
    const R = rng(keyOf('run' + dir)),
      pats = [],
      wts = [],
      zone = [];
    const long = len / D.bay > 16 && D.anchors !== 0;
    const GAPS = D.gaps || [2, 3, 3, 3];
    const wf = D.wf ?? 0.98,
      wo = D.wo ?? 1.06,
      wa = 0.9;
    const z0 = dir > 0 ? 0 : 1;
    const tall = len;
    const lay = (f, tail) => {
      const seq = [];
      let g = 0,
        gi = 0,
        zz = z0;
      for (let i = 0; i < f; i++) {
        if (i) {
          seq.push([0, wo, zz]);
          if (long && g >= GAPS[gi % GAPS.length] && f - i >= 2 && CAP_BOT - G(back - dir * sum(seq) * D.bay, 0) > 20) {
            seq.push([6, wa, zz]);
            zz++;
            gi++;
            g = 0;
            seq.push([0, wo, zz]);
          }
        }
        seq.push([3, wf, zz], [4, wf, zz]);
        g++;
      }
      if (tail) seq.push([0, wo, zz]);
      return seq;
    };
    const sum = (q) => q.reduce((t, e) => t + e[1], 0);
    //
    const depthAt = (d) => CAP_BOT - G(back - dir * d, 0) - D.clear - 0.8;
    const wholeIn = (q) => {
      const u = tall / sum(q);
      let d = 0,
        sc = 0;
      for (let i = 0; i < q.length; i++) {
        if (q[i][0] === 3) {
          const h0 = depthAt(d),
            h1 = depthAt(d + q[i][1] * u),
            h2 = depthAt(d + (q[i][1] + q[i + 1][1]) * u);
          const nb = (h) => Math.floor((h + PITCH * 0.4) / PITCH);
          const a = nb(Math.min(h0, h1)),
            b = nb(Math.min(h1, h2)),
            full = Math.floor(Math.min(a, b) / 2);
          sc += full - 0.35 * (Math.max(a, b) - 2 * full) - (full ? 0 : 0.6);
        }
        d += q[i][1] * u;
      }
      return sc;
    };
    let best = null;
    for (let f = 1; f < 40; f++)
      for (const tail of [0, 1]) {
        const q = lay(f, tail),
          r = Math.log(tall / sum(q) / D.bay);
        let err = Math.abs(r) + (tail ? 0.04 : 0);
        if (!long && D.fitRun !== 0 && Math.abs(r) < 0.16) err -= 0.05 * wholeIn(q);
        if (!best || err < best.err) best = { q, err };
      }
    const gms = [0, 1, 2, 3, 4, 5].map(() => R.r(0.98, 1.02));
    let seq = best.q.map(([p, w, z]) => [p, w * gms[z % 6], z]);
    const n = seq.length;
    for (const [p, w, q] of seq) {
      pats.push(p);
      wts.push(w);
      zone.push(q);
    }
    const tot = wts.reduce((a, b) => a + b, 0),
      st = [back];
    for (let i = 0; i < n; i++) st.push(i === n - 1 ? end : st[i] - (dir * len * wts[i]) / tot);
    if (dir > 0) {
      st.reverse();
      pats.reverse();
      zone.reverse();
    }
    const gT = G(edge - (dir * TL) / 2, 1.5);
    const raw = st.map(fitBat),
      ie = dir > 0 ? 0 : n,
      it = n - ie;
    raw[it] = fitBat(back);
    const tb = raw[it];
    const list = st.map((s, i) =>
      plan(
        s,
        i === ie ? 'end' : i === it ? 'pier' : 'bent',
        Math.min(...raw.map((r, j) => r + Math.abs(i - j) * 0.012)),
      ),
    );
    //
    for (let i = 1; i < n; i++) {
      const a = list[i - 1],
        b = list[i];
      if (a.kind !== 'bent' || b.kind !== 'bent') continue;
      const d = b.foot - a.foot;
      if (Math.abs(d) > 0.01 && Math.abs(d) < (D.share ?? 0.8)) {
        const lo = d > 0 ? a : b,
          hiB = d > 0 ? b : a;
        lo.L = hiB.L.slice();
        lo.foot = hiB.foot;
        lo.base = hiB.base;
        lo.H = hiB.H;
      }
    }
    const anchors = [];
    pats.forEach((p, i) => {
      const [tn, sv] = TONES[zone[i] % TONES.length],
        k = D.broad ?? 1;
      for (const b of [list[i], list[i + 1]])
        if (b.env.tone === undefined) {
          b.env.tone = lerp(1, tn, k);
          b.env.silver = sv * k;
        }
      if (p !== 6) return;
      const a = list[i],
        b = list[i + 1];
      //
      const f = Math.max(a.low, b.low) + (D.anchorPier ?? 2.6);
      for (const q of [a, b]) {
        setFoot(q, f);
        q.anchor = 1;
        q.env = { ...q.env, tone: 1.0, silver: -0.05, anchor: 1 };
      }
      anchors.push({ A: a, B: b, i });
    });
    const tower = [list[it], plan(edge - (dir * TL) / 2, 'pier', tb), plan(edge, 'pier', tb)];
    const gs = [];
    for (const b of tower) for (let q = 0; q <= 4; q++) gs.push(b.F.g(0, (b.ub(gT) * q) / 4));
    gs.sort((p, q) => p - q);
    const f = Math.max(gs[Math.floor(gs.length * 0.8)], gs[gs.length - 1] - 1.0) + (K.span.pier ?? 3.5) + SILL;
    for (const b of tower) {
      setFoot(b, f, true);
      b.tower = tower;
      b.edge = edge;
      b.dir = dir;
      b.env.tower = 1;
      b.gT = gT;
    }
    tower[2].front = 1;
    tower[1].mid = 1;
    list.pats = pats;
    list.zone = zone;
    return { list, tower, dir, anchors };
  };
  const RN = runOf(X0, T0),
    RF = runOf(X1, T1);
  const near = [...RN.list, RN.tower[1], RN.tower[2]],
    far = [RF.tower[2], RF.tower[1], ...RF.list];
  K.near = near;
  K.far = far;
  K.bearings = [RN.tower[2], RF.tower[2]];
  K.anchors = [...RN.anchors, ...RF.anchors];
  K.toneAt = (s) => {
    const r = s < T0 ? RN.list : RF.list;
    let i = 0;
    while (i < r.pats.length - 1 && r[i + 1].s < s) i++;
    const [tn, sv] = TONES[r.zone[i] % TONES.length],
      k = D.broad ?? 1;
    return [lerp(1, tn, k), sv * k];
  };
  //
  const cand = [...near, ...far].filter((b) => b.H > 6 && b.kind === 'bent');
  const pick = (s, c = cand) => c.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a));
  const anc = K.anchors.map((a) => a.A);
  for (const s of D.refuges) {
    if (s > X1 - 12) continue;
    let b = pick(s);
    if (anc.length) {
      const a = pick(s, anc);
      if (Math.abs(a.s - s) < 14 && (a.s < T0 || a.s > (D.refugeClear ?? 70))) b = a;
    }
    if (b.refuge) continue;
    b.refuge = true;
    E.refuges.push({ s: b.s, sd: -D.walk, b: { via: { fw: b.ub } } });
  }
  K.towers = [0, 1].map(() => ({ sEnd: -1e4, dir: 1, lenT: 9, fw: ub }));
  const BT = D.bt,
    BW = D.bw,
    GT = D.gt,
    GW = D.gw;
  const capHalf = (sd) => (sd === D.walk ? 2.55 : Math.max(2.1, D.u0 + A / 2 + 0.4));
  const CHEAP = { shape: SHAPE.TIE };
  const PAIR = A + 0.08,
    hd2 = PAIR + A; //
  const LOW = D.lowFrom ?? 4; //
  //
  const lowView = (s, k) => !!K.cv && k < 4 && s > K.cv.s0 && s < K.cv.s1;
  K.lowView = lowView;
  //
  const half0 = (b, k) =>
    b.anchor
      ? PAIR / 2 + A / 2
      : k >= (D.dblFrom ?? LOW + 2) && b.H > 30
        ? PAIR / 2 + A / 2
        : (A + (k > 2 ? 0.02 : 0)) / 2;
  const halfAt = (b, k) => (b.mast && !K.ghost ? PAIR / 2 + A / 2 : b.airy && !K.ghost ? D.twPost / 2 : half0(b, k));
  K.halfAt = halfAt;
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
    if (b.kind === 'pier') {
      b.flex = [F.o[1] + Math.max(b.base, -22), 1 / (Math.min(b.H, 22) + 1.5)];
      for (let k = 0; k < n; k++)
        b.st.push({ k, yT: b.L[k] - (k ? SILL : 0), yB: b.L[k + 1], bottom: k === n - 1, posts: [] });
      return;
    }
    if (b.H < 0.6) {
      K.stone(F, -0.45, 0.45, -2.2, 2.2, STR_BOT - 0.15, { course: 0.35, coping: 0.25 });
      K.M('sill', P(0, -2, STR_BOT - 0.075), P(0, 2, STR_BOT - 0.075), 0.15, 0.36);
      b.masonry = true;
      b.L = [CAP_BOT];
      b.feet = [];
      return;
    }
    b.flex = W.flex = [F.o[1] + Math.max(b.base, -22), 1 / (Math.min(b.H, 22) + 1.5)];
    const cl = capHalf(-1),
      cr = b.refuge ? 2.6 : capHalf(1),
      hf = heft(s);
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
      const R = K.at('b' + Math.round(s * 10) + '.' + k, s, campAt(s, k));
      const fine = close && k < 6;
      K.detail = fine && k < 4 ? 1 : 0;
      const yT = b.L[k] - (k ? SILL : 0),
        yB = b.L[k + 1],
        hh = yT - yB,
        bottom = k === n - 1;
      const cheap = fine ? {} : CHEAP;
      const hd = halfAt(b, k),
        dbl = hd > A,
        neo = K.neo && !K.ghost,
        airy = neo && b.airy && !b.mast,
        mast = neo && b.mast,
        lg = mast ? D.twLegG : airy ? D.twPG : (D.postG ?? 1);
      const out = ub(yB - SILL) + A / 2,
        ext = out + (bottom ? 0.25 : 0.4 + R.s(0.08));
      K.run(
        'sill',
        (u) => P(0, u, yB - SILL / 2),
        -ext,
        ext,
        12,
        SILL,
        hd * 2,
        UP,
        {
          open: 3,
          creo: bottom ? 0.35 : 0,
          foot: bottom ? 1 : 0,
          ...(dbl ? { ply: [1, 2], gap: 0.08 } : {}),
          ...cheap,
        },
        R(),
      );
      const posts = [],
        pl = plumbs(yT, ub),
        yS = pl.map((u, j) => CAP_BOT - Math.max(0, u + 1.3 - D.u0) / b.bat),
        hv = A + (k > 2 ? 0.02 : 0) + (k >= LOW ? 0.02 : 0),
        heavy = airy ? (D.twPost + (k >= LOW ? 0.02 : 0)) * hf : hv * (dbl ? 1 : hf);
      for (const sd of [-1, 1]) {
        pl.forEach((u, j) => {
          const sp = j ? (D.splay ?? 0.3) * b.bat * Math.min(1, j * 0.7) : 0,
            ua = u + sp * Math.max(0, yS[j] - yB),
            uc = u + sp * Math.max(0, yS[j] - yT);
          if (bottom) b.feet.push({ l: sd * ua, outer: 0, w: A });
          if (j && !fine && (j + k) % 2 && k > 1) return;
          if (j && airy && k > 1 && !bottom && !lowView(s, k)) return;
          const m = K.M('post', P(0, sd * ua, yB), P(0, sd * uc, yT), dbl ? hd * 2 : A, j ? 0.29 : 0.34, F.H, {
            inner: 1,
            foot: bottom ? 1 : 0.5,
            ...(lowView(s, k) ? {} : CHEAP),
          });
          posts.push([sd * ua, yB, sd * uc, yT, m]);
        });
        const u0 = sd * ub(yB),
          u1 = sd * ub(yT);
        let m;
        if (dbl && sd > 0 && close)
          for (const q of [1, -1]) {
            const r = K.M('batter', P((q * PAIR) / 2, u0, yB), P((q * PAIR) / 2, u1, yT), A, A + 0.02, F.H, {
              cut0: UP,
              cut1: UP,
              foot: bottom ? 1 : 0.5,
              skip: q < 0 ? 1 : 0,
              gain: (q < 0 ? 0.93 : 1.04) * lg,
              ...cheap,
            });
            m ||= r;
          }
        else
          m = K.M('batter', P(0, u0, yB), P(0, u1, yT), dbl ? hd * 2 : heavy, heavy, F.H, {
            cut0: UP,
            cut1: UP,
            foot: bottom ? 1 : 0.5,
            ...(dbl ? { ply: [2, 1], gap: 0.08 } : {}),
            gain: lg,
            ...(sd > 0 || lowView(s, k) ? cheap : CHEAP),
          });
        if (dbl && sd > 0 && fine && (b.anchor || mast))
          yoke(
            K,
            P(0, sd * ub((yB + yT) / 2), (yB + yT) / 2),
            nrm(sub(P(0, u1, yT), P(0, u0, yB))),
            F.H,
            hd * 2,
            A + 0.02,
            m,
            0.14,
          );
        if (bottom) b.feet.push({ l: u0, outer: 1, w: hv * (half0(b, k) > A ? 1 : hf) });
        posts.push([u0, yB, u1, yT, m]);
        if (k < 3) K.solid(P(0, u0, yB), P(0, u1, yT), 0.18);
      }
      b.st.push({ k, yT, yB, bottom, posts });
      if (hh < 1.2 || b.kind === 'end') continue;
      const P2 = (sg, t) => (u, v) => P(sg * (hd + t / 2), u, v);
      const eT = yT - 0.3,
        eB = yB + 0.3,
        flip = (idx + k) % 2 ? 1 : -1;
      const wd = 2 * ub((yB + yT) / 2),
        nx = Math.max(1, Math.round(wd / (hh * (D.swayR ?? 1.1) * (airy && !lowView(s, k) ? 1.8 : 1))));
      const cuts = [-1];
      if (nx === 2) cuts.push(0);
      else if (nx >= 3) {
        const c = pl[Math.min(pl.length - 1, nx > 3 ? 2 : 1)];
        cuts.push(-c, c);
      }
      cuts.push(1);
      const fan = (c, y) => {
        const j = pl.indexOf(Math.abs(c));
        return j > 0
          ? Math.sign(c) * (Math.abs(c) + (D.splay ?? 0.3) * b.bat * Math.min(1, j * 0.7) * Math.max(0, yS[j] - y))
          : c;
      };
      const at = (c, y, other) => (Math.abs(c) === 1 ? c * ub(y) : c === 0 ? (other < 0 ? -SC : SC) : fan(c, y));
      for (let q = 0; q + 1 < cuts.length; q++) {
        const c0 = cuts[q],
          c1 = cuts[q + 1],
          ua = (y) => at(c0, y, c1),
          uz = (y) => at(c1, y, c0);
        const e0 = Math.abs(c0) === 1 ? 0.3 : 0.15,
          e1 = Math.abs(c1) === 1 ? 0.3 : 0.15,
          f2 = q % 2 ? -flip : flip;
        const so = { ...cheap, gain: D.swayG ?? 0.85 };
        K.lap('sway', P2(f2, BT), mul(F.H, f2), ua(eB), eB, uz(eT), eT, BT, BW * 0.92, fine ? posts : null, {
          e0,
          e1,
          opt: so,
        });
        if (hh > 2 && (mast || (!airy && (s > T1 ? fine || idx % 2 === 0 || k < 2 : idx % 2 === 0 && k > 0))))
          K.lap('sway', P2(-f2, BT), mul(F.H, -f2), uz(eB), eB, ua(eT), eT, BT, BW * 0.92, null, {
            e0: e1,
            e1: e0,
            opt: { ...(lowView(s, k) ? {} : CHEAP), gain: D.swayG ?? 0.85 },
          });
      }
      //
      if (k >= 2 && !airy && (bottom || k % 2 === 0)) {
        const y = b.L[k] - SILL / 2,
          w = ub(y) + 0.1;
        K.lap('sash', P2(1, BT), F.H, -w, y, w, y, BT, 0.25, null, { e0: 0.2, opt: lowView(s, k) ? {} : CHEAP });
      }
    }
    //
    if (b.anchor && D.outrig !== 0 && n >= 5) {
      const k0 = Math.max(2, n - 4),
        y0 = b.L[k0] - SILL,
        y1 = b.foot,
        u0 = ub(y0) + 0.5,
        u1 = Math.min(u0 + (y0 - y1) * 0.36, ub(y1) + 3.2, Math.max(ub(y1) + 1.4, D.rigMax ?? 10.5));
      b.rig = { y0, y1, u0, u1 };
      for (const sd of [-1, 1]) {
        const U = (y) => sd * lerp(u0, u1, (y0 - y) / (y0 - y1));
        K.at('rig' + Math.round(s) + sd, s);
        for (let k = k0; k < n; k++) {
          const a = b.L[k] - SILL,
            c = b.L[k + 1];
          for (const q of sd > 0 && close ? [-1, 1] : [0])
            K.M('batter', P((q * PAIR) / 2, U(c), c), P((q * PAIR) / 2, U(a), a), q ? A : hd2, A, F.H, {
              cut0: UP,
              cut1: UP,
              skip: 1,
              foot: k === n - 1 ? 1 : 0.5,
              ...(k < 6 && close && sd > 0 ? {} : CHEAP),
            });
          K.M('sill', P(0, sd * (ub(c) - 0.2), c - SILL / 2), P(0, U(c) + sd * 0.5, c - SILL / 2), SILL, PAIR + A, UP, {
            open: 3,
            skip: 1,
            ...CHEAP,
          });
          if (a - c > 1.5)
            K.lap(
              'sway',
              (u, v) => P(PAIR / 2 + A / 2 + BT / 2, u, v),
              F.H,
              U(c + 0.3),
              c + 0.3,
              sd * ub(a - 0.3),
              a - 0.3,
              BT,
              BW,
              null,
              { e0: 0.25, opt: CHEAP },
            );
        }
        b.feet.push({ l: sd * u1, outer: 1, w: A, rig: 1 });
      }
    }
    W.flex = null;
    K.detail = 1;
    b.feet.sort((p, q) => p.l - q.l);
    if (!b.anchor && !K.defer) footBent(K, b);
  }
  //
  const allB = [...near, ...far];
  const ubAt = (s, y) => {
    let i = 0;
    while (i < allB.length - 2 && allB[i + 1].s < s) i++;
    const a = allB[i],
      b = allB[i + 1],
      t = clamp((s - a.s) / (b.s - a.s), 0, 1);
    return D.u0 + lerp(a.bat, b.bat, t) * Math.max(0, CAP_BOT - y);
  };
  K.ubAt = ubAt;
  const flank = (sd, out) => (s, y) => C(s, sd * (ubAt(s, y) + out), y);
  K.flank = flank;
  const nrmF = (sd, s) => nrm(add(mul(R_(s), sd), [0, D.batter, 0]));
  K.nrmF = nrmF;
  const girtY = (yB) => yB + GW / 2 + 0.01;
  const FACE = A / 2 + 0.03;
  const envAt = (s) => {
    const [tone, silver] = K.toneAt(s);
    return { hw: ub, top: CAP_BOT, tone, silver };
  };
  const isBelt = (k) => (k + 1) % 2 === 0;
  function braceRun({ list, dir }, tag) {
    const nb = list.length,
      Q = [];
    for (let i = 0; i + 1 < nb; i++) {
      const A_ = list[i],
        B_ = list[i + 1],
        j = dir > 0 ? nb - 2 - i : i;
      const role = list.pats[i],
        R = rng(keyOf(tag + 'bay' + i));
      const q = {
        i,
        j,
        A: A_,
        B: B_,
        role,
        pat: role === 0 ? 0 : 2,
        P: [],
        dl: R() * 0.1,
        dh: R() * 0.1,
        gain: (1 + R.s(0.06)) * (D.braceG ?? 1),
      };
      for (let k = 0; k < Math.min(A_.st.length, B_.st.length); k++) {
        const sa = A_.st[k],
          sb = B_.st[k];
        if (Math.abs(sa.yT - sb.yT) > 0.05) break;
        q.P.push({ k, yT: sa.yT, yB: Math.max(sa.yB, sb.yB), shared: Math.abs(sa.yB - sb.yB) < 0.05 });
      }
      Q.push(q);
    }
    for (const q of Q)
      if (q.role === 3) {
        const o = Q[dir > 0 ? q.i - 1 : q.i + 1];
        if (!o || o.role !== 4) continue;
        const ok2 = (p) => p && p.yT - p.yB > PITCH * 0.55;
        if (
          D.endBays !== 0 &&
          !(ok2(q.P[1]) && ok2(o.P[1])) &&
          (q.A.kind === 'end' ||
            o.A.kind === 'end' ||
            q.B.kind === 'end' ||
            o.B.kind === 'end' ||
            Math.min(q.P.length, o.P.length) < 2) &&
          Math.max(q.P.length, o.P.length) <= 2
        ) {
          q.role = o.role = 2;
          continue;
        }
        q.mate = o;
        o.mate = q;
      }
    if (list.tw && !K.ghost) braceTowers(K, Q, list, tag);
    const maxK = Math.max(0, ...Q.map((q) => q.P.length));
    const okH = (p) => p && p.yT - p.yB > 1.5;
    //
    for (const sd of [-1, 1]) {
      const P = flank(sd, FACE + GT / 2);
      for (let k = 0; k < maxK; k++) {
        const ok = (j) => j < Q.length && !Q[j].open && okH(Q[j].P[k]) && Q[j].P[k].shared;
        for (let i = 0; i < Q.length;) {
          if (!ok(i)) {
            i++;
            continue;
          }
          let j = i;
          while (ok(j) && Math.abs(Q[j].P[k].yB - Q[i].P[k].yB) < 0.05) j++;
          const y = girtY(Q[i].P[k].yB);
          for (let a = i; a < j;) {
            let b = Math.min(j, a + (a === i && (k + (sd > 0 ? 1 : 0)) % 2 ? 1 : 2));
            if (b - a === 2 && Math.abs(Q[a].A.bat + Q[a + 1].B.bat - 2 * Q[a].B.bat) * -y > 0.06) b = a + 1;
            const sm = (Q[a].A.s + Q[b - 1].B.s) / 2;
            K.env = envAt(sm);
            W.flex = k < 4 ? Q[a].B.flex : null;
            const R = K.at(tag + 'g' + k + '.' + sd + '.' + a, sm, campAt(sm, k));
            const fine = k < 6 && K.close(sm) && sd > 0;
            K.detail = fine ? 1 : 0;
            const N = nrmF(sd, sm),
              gw = GW * heft(sm);
            const x0 = Q[a].A.s + (a === i ? -0.3 - R() * 0.1 : 0.005),
              x1 = Q[b - 1].B.s + (b === j ? 0.3 + R() * 0.1 : -0.005);
            const g = K.M('girt', P(x0, y), P(x1, y), GT, gw, N, {
              flat: 1,
              gain: 1.06 * (D.girtG ?? 1),
              ...(fine || lowView(sm, k) ? {} : CHEAP),
            });
            if (isBelt(k) && list[a].st[k + 1] && list[b].st[k + 1])
              K.M('girt', P(x0 + 0.1, y - GW - SILL - 0.04), P(x1 - 0.1, y - GW - SILL - 0.04), GT, gw * 0.9, N, {
                flat: 1,
                skip: 1,
                gain: 0.98 * (D.girtG ?? 1),
                ...(fine || lowView(sm, k) ? {} : CHEAP),
              });
            if (fine) {
              for (let e = a; e <= b; e++)
                for (const d of [-0.07, 0.07]) K.pin(mad(P(list[e].s + d * 0.6, y + d), N, GT / 2), N, g);
              if (b < j && R() < (D.girtScab ?? 0.25))
                scab(K, mad(P(x1, y), N, GT / 2), H_(sm), N, 1.4, GW * 0.8, { host: g });
            }
            a = b;
          }
          i = j;
        }
      }
    }
    //
    //
    //
    const cell = (q, k) => {
      const p = q.P[k];
      return p && p.yT - p.yB > PITCH * 0.55 ? p : null;
    };
    const topOf = (q, k) => q.P[k].yT - (k && isBelt(k - 1) ? 0.55 : 0.28) - q.dh;
    const botOf = (q, k) => girtY(q.P[k].yB) + GW / 2 + 0.22 + q.dl;
    {
      //
      //
      //
      const TWIN = D.twinFrom ?? 99;
      for (const q of Q) {
        if (q.role !== 3 || !q.mate) continue;
        const [L_, R2] = q.i < q.mate.i ? [q, q.mate] : [q.mate, q];
        const xs = [L_.A.s, L_.B.s, R2.B.s],
          sm = xs[1],
          close = K.close(sm),
          hf = heft(sm),
          cols = [L_, R2];
        K.env = envAt(sm);
        for (let k0 = 0; k0 < maxK; k0 += 2) {
          const low1 = (q, k) => {
            const p = cell(q, k);
            return p && (D.keepPitch === 0 || p.yB < line(k + 1) + 0.6) ? p : null;
          };
          const c = [
            [cell(L_, k0), cell(R2, k0)],
            [low1(L_, k0 + 1), low1(R2, k0 + 1)],
          ];
          if (!c[0][0] && !c[0][1]) continue;
          W.flex = k0 < 4 ? L_.B.flex || L_.A.flex : null;
          const R = K.at(tag + 'L' + q.i + '.' + k0, sm, campAt(sm, k0));
          const whole = c[0][0] && c[0][1] && c[1][0] && c[1][1];
          const twin = k0 >= TWIN && !!whole;
          const w = (BW + (D.longW ?? 0.05) + (k0 >= LOW ? 0.03 : 0)) * hf * (twin ? 0.9 : 1),
            e = 0.3 + R() * 0.12;
          const yM = girtY(line(k0 + 1));
          const aq = c[0][0] ? L_ : R2;
          const inset = (k0 ? (D.inset ?? 0.5) : lowView(sm, 0) ? 0.62 : 0.3) + aq.dh + (twin ? 0.22 : 0);
          let yH = aq.P[k0].yT - inset,
            yL = 2 * yM - yH;
          const lowC = [c[1][0], c[1][1]].filter(Boolean);
          if (lowC.length) {
            const lim = Math.max(...lowC.map((p) => girtY(p.yB) + GW / 2 + 0.2 + (twin ? 0.22 : 0)));
            if (yL < lim) {
              yL = lim;
              yH = Math.min(yH, 2 * yM - yL);
            }
          }
          //
          if (
            k0 >= 2 &&
            !c[1][0] &&
            !c[1][1] &&
            !(c[0][0] && c[0][1]) &&
            (L_.A.kind === 'pier' || R2.B.kind === 'pier')
          )
            continue;
          for (const sd of [-1, 1]) {
            const N = nrmF(sd, sm),
              fine = k0 < 6 && close && sd > 0,
              lv = lowView(sm, k0);
            K.detail = fine ? 1 : 0;
            const ps = xs.map((x) => [x, -80, x, 0]);
            //
            const seat = lv && K.cv && D.lowSeat !== 0,
              LT = seat ? (D.lowT ?? 0.13) : BT;
            for (const li of [0, 1]) {
              //
              const off = FACE + GT * 0.7 + (li ? 0 : LT);
              const P = flank(sd, off + LT / 2);
              const seed = R();
              const opt = {
                gain: q.gain * (li ? 0.95 : 1.04),
                seed,
                ...((fine && !li) || lv ? {} : CHEAP),
                skip: li ? 1 : 0,
              };
              const segs = li
                ? [
                    [0, 1],
                    [1, 0],
                  ]
                : [
                    [1, 1],
                    [0, 0],
                  ]; //
              const has = segs.map(([r, cc]) => !!c[r][cc]);
              if (!has[0] && !has[1]) continue;
              const up = [xs[li ? 0 : 2], yH],
                dn = [xs[li ? 2 : 0], yL],
                md = [xs[1], yM];
              if (has[0] && !has[1]) {
                const yb = girtY(c[0][segs[0][1]].yB) + 0.3;
                if (yb > yM + 0.4) {
                  const f = Math.min(0.7, (yb - yM) / (yH - yM));
                  md[0] = lerp(xs[1], up[0], f);
                  md[1] = lerp(yM, yH, f);
                }
              }
              let tail = null;
              if (has[0] && !has[1]) {
                //
                const pc = cols[segs[1][1]].P[k0 + 1];
                if (pc) {
                  const yb = girtY(pc.yB) + GW / 2 + 0.2,
                    f = (yM - yb) / (yM - yL);
                  if (yM - yb > 1.2) tail = [lerp(md[0], dn[0], Math.min(1, f)), Math.max(yb, yL)];
                }
              }
              if (twin) {
                const dy = ((w + 0.07) * Math.hypot(up[0] - dn[0], yH - yL)) / Math.abs(up[0] - dn[0]);
                K.lap('brace', P, N, dn[0], dn[1] + dy / 2, up[0], up[1] + dy / 2, BT * 0.95, w, null, {
                  e0: e,
                  opt: { ...CHEAP, seed, gain: opt.gain * 0.94, skip: 1 },
                });
                for (const v of [up, dn, md]) v[1] -= dy / 2;
              }
              const a = has[1] ? dn : md,
                b = has[0] ? up : md;
              //
              const e0 = seat ? e + R.s(0.1) : e,
                e1 = seat ? e + R.s(0.1) : e;
              if (seat && R() < 0.5) opt.cut0 = H_(sm);
              if (seat && R() < 0.4 && k0) opt.cut1 = H_(sm);
              if (whole && !(fine && !li)) {
                K.lap('brace', P, N, a[0], a[1], b[0], b[1], LT, w, null, { e0, e1, opt });
                continue;
              }
              let m = null;
              const o0 = seat ? { ...opt, cut1: null, spliced: 1 } : opt,
                o1 = seat ? { ...opt, cut0: null, spliced: 1 } : opt;
              if (tail)
                m = K.lap('brace', P, N, tail[0], tail[1], md[0], md[1], LT, w, ps, {
                  e0: 0.15,
                  e1: 0,
                  pair: 1,
                  opt: o0,
                });
              if (has[1])
                m = K.lap('brace', P, N, dn[0], dn[1], md[0], md[1], LT, w, ps, {
                  e0,
                  e1: has[0] ? 0 : e1,
                  pair: 1,
                  opt: has[0] ? o0 : opt,
                });
              if (has[0])
                m =
                  K.lap('brace', P, N, md[0], md[1], up[0], up[1], LT, w, ps, {
                    e0: has[1] || tail ? 0 : e0,
                    e1,
                    pair: 1,
                    opt: { ...(has[1] || tail ? o1 : opt), gain: opt.gain * (0.95 + (0.05 * ((q.i + k0) % 3)) / 2) },
                  }) || m;
              if (lv && sd > 0) {
                //
                const gap = GT * 0.7 + (li ? 0 : LT) + 0.03;
                for (const [v, on] of [
                  [dn, has[1]],
                  [up, has[0]],
                ])
                  if (on) {
                    const cc = mad(P(v[0], v[1]), N, -LT / 2 - gap / 2);
                    K.M('block', mad(cc, UP, -0.2), mad(cc, UP, 0.2), gap, A * 0.8, N, {
                      ...CHEAP,
                      skip: 1,
                      cl: CL.MID,
                      keep: K.KEEP,
                      gain: 0.8,
                    });
                  }
              }
              if (fine && !li && m && has[0] && (has[1] || tail)) {
                const cc = mad(P(md[0], md[1]), N, LT / 2);
                scab(K, cc, m.ax, N, 1.8, w * 0.86, { host: m, t: 0.08, q: { gain: 0.95 } });
                strap(K, mad(cc, N, 0.075), m.ax, N, 0.7, w * 0.62, m, { bolts: 2 });
              }
            }
          }
        }
      }
    }
    for (const q of Q) {
      if (q.open) continue;
      const sm = (q.A.s + q.B.s) / 2,
        xa = q.A.s,
        xb = q.B.s,
        close = K.close(sm),
        hf = heft(sm);
      const nP = q.P.filter((p) => p.yT - p.yB >= 2.4).length;
      K.env = q.role === 6 ? { hw: ub, top: CAP_BOT, tone: 1.0, silver: -0.05, anchor: 1 } : envAt(sm);
      for (const p of q.P) {
        const { k, yT, yB } = p,
          hh = yT - yB;
        if (hh < 2.0) continue;
        W.flex = k < 4 ? q.B.flex || q.A.flex : null;
        const R = K.at(tag + 'y' + q.i + '.' + k, sm, campAt(sm, k));
        const inLong = q.mate && cell(q, k);
        for (const sd of [-1, 1]) {
          const N = nrmF(sd, sm),
            ps = [
              [xa, yB, xa, yT],
              [xb, yB, xb, yT],
            ];
          const fine = k < 6 && close && sd > 0,
            cheap = { gain: q.gain, ...(fine || lowView(sm, k) ? {} : CHEAP) };
          K.detail = fine ? 1 : 0;
          const gy = girtY(yB),
            lo = botOf(q, k),
            hi = topOf(q, k);
          const w = (BW + (k >= LOW ? 0.03 : 0)) * hf;
          const O = flank(sd, FACE + BT / 2),
            I = flank(sd, -(FACE + BT / 2));
          const e = 0.3 + R() * 0.12;
          if (!p.shared && hh > 2.6)
            K.lap('girt', flank(sd, FACE + GT / 2), N, xa, gy, xb, gy, GT, GW * hf, ps, { e0: 0.3, opt: cheap });
          if (inLong || hh < 2.2) continue;
          const X = (ww = w, opt = cheap) =>
            K.cross2('brace', O, N, [xa, lo], [xb, hi], [xb, lo], [xa, hi], BT, ww, ps, e, {
              cheap: !fine,
              pair: 1,
              opt,
            });
          if (q.role === 6) {
            //
            const m = X(w * (D.ancW ?? 1.25), { ...cheap, gain: D.ancG ?? 1.1 });
            if (sd > 0 && close) {
              K.lap('brace', I, N, xa, lo, xb, hi, BT, w * 1.2, null, {
                e0: 0.5,
                opt: { ...CHEAP, skip: 1, gain: 0.85 },
              });
              K.lap('brace', I, N, xb, lo, xa, hi, BT * 0.95, w * 1.2, null, {
                e0: 0.5,
                opt: { ...CHEAP, skip: 1, gain: 0.85 },
              });
            }
            if (fine && m)
              for (const [x, y] of [
                [xa, lo],
                [xb, hi],
                [xb, lo],
                [xa, hi],
              ])
                strap(K, mad(O(x, y), N, BT / 2), UP, N, 0.7, 0.16, m, { bolts: 2 });
            continue;
          }
          const [a0, a1] = dir > 0 ? [xa, xb] : [xb, xa];
          const squat = hi - lo < (xb - xa) * 0.62;
          if (squat) {
            //
            const [u0, u1] = q.A.H > q.B.H ? [xa, xb] : [xb, xa];
            if (hi - lo > 1.4 && (q.role !== 0 || nP <= 2))
              K.lap('brace', O, N, u0, lo, u1, hi, BT, w, ps, { e0: e, pair: 1, opt: cheap });
          } else if (q.role !== 0) {
            X();
          } else if (k === 0 && nP > 2) {
            //
            const l = sd * SC,
              y1 = STR_BOT - 0.12,
              r = 1.3,
              y0 = STR_BOT - 1.9;
            K.M('strain', C(xa + 0.95 + r * 0.5, l, y1), C(xb - 0.95 - r * 0.5, l, y1), 0.24, 0.3, UP, cheap);
            for (const [x, d] of [
              [xa + A / 2, 1],
              [xb - A / 2, -1],
            ])
              K.M('knee', C(x, l, y0), C(x + d * (r + 0.3), l, y1 - 0.1), 0.24, 0.24, N, {
                cut0: H_(sm),
                cut1: UP,
                ...cheap,
              });
          } else if (k === nP - 1 && nP >= 5 && p.shared) {
            K.cross2('brace', I, N, [xa, lo], [xb, hi], [xb, lo], [xa, hi], 0.1, w * 0.9, null, 0.28, {
              cheap: 1,
              opt: { ...CHEAP, gain: q.gain * 0.9, skip: 1 },
            });
          } else if (k >= (D.tieOpen ?? 0) || nP <= 3) {
            //
            K.lap('brace', I, N, a0, lo, a1, hi, 0.1, 0.25 * hf, null, {
              e0: 0.28,
              opt: { ...CHEAP, gain: q.gain * 0.92 },
            });
          }
        }
        //
        if (q.pat === 2 && p.shared && (k < 6 || k % 2))
          for (const sd of [-1, 1]) {
            if (close || sd > 0)
              K.M('girt', C(xa + A / 2, sd * SC, yB + 0.13), C(xb - A / 2, sd * SC, yB + 0.13), 0.26, 0.18, UP, {
                inner: 1,
                ...(lowView(sm, k) ? {} : CHEAP),
              });
          }
      }
    }
    //
    for (const q of Q)
      if (q.role === 6 && q.A.rig && q.B.rig) {
        const r = q.A.rig,
          sm = (q.A.s + q.B.s) / 2;
        for (const sd of [-1, 1]) {
          const P = (s, y) => C(s, sd * (lerp(r.u0, r.u1, (r.y0 - y) / (r.y0 - r.y1)) + A / 2 + BT / 2), y),
            N = nrm(add(mul(R_(sm), sd), [0, 0.36, 0]));
          K.detail = 0;
          for (const p of q.P)
            if (p.yT <= r.y0 + 0.01 && p.yT - p.yB > 2) {
              K.lap('girt', P, N, q.A.s, p.yB + 0.15, q.B.s, p.yB + 0.15, BT, GW, null, {
                e0: 0.6,
                opt: { ...CHEAP, skip: 1 },
              });
              K.cross2(
                'brace',
                P,
                N,
                [q.A.s, p.yB + 0.55],
                [q.B.s, p.yT - 0.35],
                [q.B.s, p.yB + 0.55],
                [q.A.s, p.yT - 0.35],
                BT,
                BW,
                null,
                0.5,
                { cheap: 1, opt: { ...CHEAP, skip: 1 } },
              );
            }
        }
      }
    W.flex = null;
    K.detail = 1;
    return Q;
  }
  //
  //
  K.neo = !!D.twOn;
  const swapped = (fn) => {
    if (!K.neo) return fn();
    const real = W.parts;
    W.parts = [];
    K.ghost = 1;
    const old = fn();
    K.ghost = 0;
    const no = W.parts.length;
    W.parts = real;
    const i0 = real.length;
    const at = W.R.at(),
      kr = [K.R, K.lot, K.s, K.camp],
      m2 = E.members.length,
      s2 = E.solids.length,
      l2 = E.ledges.length;
    const out = fn();
    W.R.at(at);
    K.shift = (K.shift || 0) + no - (real.length - i0);
    [K.R, K.lot, K.s, K.camp] = kr;
    E.members.length = m2;
    E.solids.length = s2;
    E.ledges.length = l2;
    K.old = old;
    return out;
  };
  if (K.neo) {
    planTowers(K, RN.list, RN.dir);
    planTowers(K, RF.list, RF.dir);
  }
  const frame1 = (b, i) => {
    if (!K.neo || b.kind === 'pier' || b.H < 0.6) return frameBent(b, i);
    const env = b.env;
    K.defer = 1;
    swapped(() => {
      b.st = [];
      b.env = K.ghost ? env : b.env1 || env;
      frameBent(b, i);
    });
    K.defer = 0;
    if (!b.anchor) footBent(K, b);
  };
  near.forEach((b, i) => frame1(b, i));
  far.forEach((b, i) => frame1(b, i + 40));
  //
  for (const { A: a, B: b } of K.anchors) footAnchor(K, a, b);
  buildSpan(K);
  W.flex = null;
  K.env = null;
  K.detail = 1;
  K.bays = swapped(() => [...braceRun(RN, 'n'), ...braceRun(RF, 'f')]);
  K.old = null;
  W.flex = null;
  K.env = null;
  K.detail = 1;
  const rec = (b) => ({
    s: b.s,
    height: b.kind === 'end' || b.masonry ? 0 : b.H + 1.5,
    stiffness: b.kind === 'pier' ? 2 : 1,
    kind: b.kind === 'pier' ? 'tower' : b.kind,
  });
  E.bents = allB.map(rec);
  const tw = (list, kind) => {
    const a = list[0],
      b = list[list.length - 1],
      base = Math.min(...list.map((q) => q.base));
    return {
      s0: a.s,
      s1: b.s,
      top: CAP_BOT,
      base,
      H: CAP_BOT - base,
      stories: Math.max(...list.map((q) => q.st.length)),
      feet: [
        [a.s, -a.ub(base)],
        [b.s, b.ub(base)],
      ],
      kind,
    };
  };
  E.towers = [tw(near.slice(-3), 'tower'), tw(far.slice(0, 3), 'tower2')];
  E.tower = E.towers[0];
  E.towerHead = T0;
  const seen = [],
    tallB = K.bays.filter((q) => Math.min(q.A.H, q.B.H) > 10);
  for (const s of D.seen || [-33, -10, 40, 64, 84, 112, 140, 170]) {
    const q = tallB.reduce((a, b) => (Math.abs(b.A.s - s) < Math.abs(a.A.s - s) ? b : a), tallB[0]);
    if (q && !seen.some((v) => v.s0 === q.A.s))
      seen.push({ s0: q.A.s, s1: q.B.s, base: Math.min(q.A.base, q.B.base), stories: q.A.st.length });
  }
  E.via = { towers: seen, spans: [] };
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
  //
  const ties = K.bays.filter(
    (q) =>
      q.role === 0 &&
      q.A.kind === 'bent' &&
      q.B.kind === 'bent' &&
      !q.A.anchor &&
      !q.B.anchor &&
      q.P.length > 3 &&
      K.close(q.A.s),
  );
  if (ties.length && D.footLadders)
    D.footLadders = D.footLadders.map((s) => {
      const q = ties.reduce((a, b) => (Math.abs(b.A.s - s) < Math.abs(a.A.s - s) ? b : a));
      return (q.A.s + q.B.s) / 2;
    });
  dressSpan(K);
  W.flex = null;
  K.env = null;
  K.detail = 1;
  dressClose(K);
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
  loosenClose(K);
  E.anchors.trussMid = C((T0 + T1) / 2, 0, E.truss.bot);
  E.anchors.towerFoot = C(T0 - TL / 2, 0, E.towers[0].base);
  E.anchors.tower2Foot = C(T1 + TL / 2, 0, E.towers[1].base);
  E.anchors.abutmentSeat = C(T1, 0, E.truss.seat);
  E.anchors.nearEnd = C(X0, 0, 0);
  E.anchors.farEnd = C(X1, 0, 0);
  E.frames = allB.map((b) => ({ s: b.s, kind: b.kind, H: b.H, base: b.base, lines: b.L }));
  for (let s = X0; s < X1; s += 6) {
    const f = frameAt(s + 3),
      w = s > T0 && s < T1 - 3 ? 4 : ub(Math.max(G(s + 3, 0), -70)) + 1;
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
    K.cv ? (D.wxClose ?? 1) : 0,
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
  return E;
}

//
function thin(M, v0, i0, k) {
  const V0 = M.v.splice(v0 * 16),
    I0 = M.i.splice(i0);
  M.n = v0;
  const put = (i) => {
    for (let j = 0; j < 16; j++) M.v.push(V0[i * 16 + j]);
    return M.n++;
  };
  let t = 0,
    v = 0;
  while (t < I0.length) {
    const q = I0.slice(t, t + 6).map((i) => i - v0);
    //
    const step = Math.max(...q) - q[0] - 1;
    const isGrid = q[0] === v && step > 1 && Math.abs(V0[v * 16 + 5]) < 0.5;
    if (!isGrid) {
      const b = M.n;
      for (let j = 0; j < 4; j++) put(v + j);
      for (const i of q) M.i.push(b + i - v);
      v += 4;
      t += 6;
      continue;
    }
    const cols = step - 1;
    let rows = 0;
    while (t + (rows + 1) * cols * 6 <= I0.length && I0[t + rows * cols * 6] - v0 === v + rows * step) rows++;
    const pick = (m) => {
      const c = Math.max(1, Math.ceil(m / k));
      return Array.from({ length: c + 1 }, (_, j) => Math.round((j * m) / c));
    };
    const R = pick(rows),
      C = pick(cols),
      grid = [];
    for (const r of R) for (const c of C) grid.push(put(v + r * step + c));
    emitGrid(M, grid, R.length - 1, C.length - 1, [V0[v * 16 + 4], V0[v * 16 + 5], V0[v * 16 + 6]]);
    v += (rows + 1) * step;
    t += rows * cols * 6;
  }
}

export function spanCrossing(W, opts = {}) {
  if (bridgeOn() && opts.chasm !== 0) return bridgeCrossing(W, opts);
  const over = { ...(globalThis.SPAN_OVER || {}), ...(typeof opts.great === 'object' ? opts.great : {}) };
  const t0 = performance.now();
  const E = buildSpanCrossing(W, over);
  W.frame.tone = opts.tone ?? 1;
  W.frame.stone = opts.stone ?? 1;
  W.frame.track = opts.track ?? 1;
  W.flex = null;
  E.buildMs = Math.round(performance.now() - t0);
  return E;
}
export const spanWeather = (W, E, wx) => (E.chasm ? bridgeWeather : weatherSpan)(W, E, wx);
