//
//
//
import * as L from '../../layout.js';
import * as V from '../../world/geo/vast.js';
import { IN, FT } from './eng.js';
import { TIE_TOP, DROP } from './dims.js';
import { MAT, SHAPE, CL, add, sub, mul, mad, cross, nrm, clamp, lerp, rng, keyOf, noise1, UP } from './kit.js';
import { prism, emitGrid } from './masonry.js';
import { buildTower, planTower, buildSpan, planSpan } from './greatspan.js';
import { buildDeck, buildCues } from './greatcues.js';
import { weatherGreat } from './greatwx.js';
import { skinGreat } from './greatskin.js';
import { planViaduct, buildViaduct, makeSpan } from './greatvia.js';
import { storeys, strap } from './greatframe.js';
import { abutment, westOn, planWest } from './greatwest.js';
import { frozenFor, zoneAt } from './greatplan.js';
import { spanOn as bentOn, spanCrossing as bentCrossing, spanWeather as bentWeather } from './spanworks.js';

//
export const GREAT = {
  bay: 15 * FT, //
  storey: 5.0, //
  batter: 1 / 6.5, //
  u0: 1.7, //
  plumb: 2.8, //
  post: 0.38,
  pattern: 1, //
  span: 'creek', //
  second: 'haunch', //
  walk: -1, //
  lift: 0.95, //
  physCap: 18, //
  via: 1, //
  viaSpan: '', //
};

export const greatOn = () =>
  bentOn() ||
  !!(
    V.VAST?.on &&
    V.CROSSING &&
    Math.abs(L.TRESTLE.sEnd - V.CROSSING.s1) < 3 &&
    Math.abs(L.TRESTLE.sStart - V.CROSSING.s0) < 3
  );

const BTIE_H = 8 * IN;
const FADES = [
  [0.09, 0.85],
  [0.12, 0.8],
  [0.4, 0.95],
];

export function buildGreat(W, over = {}) {
  const D = { ...GREAT, ...over };
  const site = W.site,
    X0 = V.CROSSING.s0,
    X1 = V.CROSSING.s1;
  const [T0, T1, TD] = V.CROSSING.span;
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
    if (p && !o.skip && EXPORT.has(role) && p.L > 1.2 && p.c[1] - Y(p.s) > -13 && Math.max(w, d) >= 0.24 && !o.inner)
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
  K.pin = (c, n, m, r = 0.05) => {
    if (!K.detail || !m) return null;
    return W.bolt(c, n, m, r, { keep: [0.09, 0.85], hero: 1, seed: K.R(), shape: SHAPE.BOLT, s: m.s });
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
  //
  K.fitZone = (F, u0, u1, v0, v1, up, bat) => {
    const z = zoneAt(K.frozen, F.s + (u0 + u1) / 2);
    if (!z) return [u0, u1, v0, v1, bat];
    const off = F.s;
    let lo = 1e9;
    for (const u of [u0, u1]) for (const v of [v0, (v0 + v1) / 2, v1]) lo = Math.min(lo, F.g(u, v));
    const h = clamp(up - lo + 3, 0, 24),
      grow = Math.min(bat * h, 0.4);
    bat = Math.min(bat, grow / h);
    const a = z[0] - off + grow,
      b = z[1] - off - grow,
      w = z[2] - grow;
    u0 = clamp(u0, a, b - 0.5);
    u1 = clamp(u1, u0 + 0.5, b);
    v0 = clamp(v0, -w, w - 0.5);
    v1 = clamp(v1, v0 + 0.5, w);
    return [u0, u1, v0, v1, bat];
  };
  K.stone = (F, u0, u1, v0, v1, up, o = {}) => {
    if (K.frozen && F.s + u0 < 10 && !o.free) {
      let bat;
      [u0, u1, v0, v1, bat] = K.fitZone(F, u0, u1, v0, v1, up, o.batter ?? 0.1);
      o = { ...o, batter: bat };
      if (o.poly) o.poly = o.poly.map(([a, b]) => [clamp(a, u0, u1), clamp(b, v0, v1)]);
    }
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
    const far = F.s + u0 > T1 - 10 || (up < -40 && !o.rough);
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
      Q = rng(keyOf('tone' + p0));
    const code = 10 + 4 * Math.round(clamp(st, 0.3, 1.6) * 20);
    for (let i = v0i; i < mesh.n; i++) mesh.v[i * 16 + 14] = (far && D.skin !== 0 ? 0 : mesh.v[i * 16 + 14]) + code;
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
  const SD = D.strD ?? 0.56,
    SN = 4,
    SW = 0.19,
    GAP = 0.04,
    SCW = SN * SW + (SN - 1) * GAP,
    SC = 0.8;
  const CORB = 0.3,
    CAP_D = 0.38,
    A = D.post,
    SILL = 0.34;
  const STR_BOT = STR_TOP - SD,
    CAP_TOP = STR_BOT - CORB,
    CAP_BOT = CAP_TOP - CAP_D;
  const ub = (y) => D.u0 + D.batter * Math.max(0, CAP_BOT - y);
  Object.assign(K, { JD: 0.4, STR_TOP, STR_BOT, SD, SN, SW, GAP, SCW, SC, CORB, CAP_D, CAP_TOP, CAP_BOT, A, SILL, ub });
  Object.assign(E, { strD: SD, strBot: STR_BOT, capBot: CAP_BOT, strTop: STR_TOP, walk: D.walk });
  //
  const seats = V.SEATS || [];
  const seatOf = (kind, s, dir) =>
    seats.find((q) => q.kind === kind) || {
      kind,
      s0: dir < 0 ? s - 11 : s - 1,
      s1: dir < 0 ? s + 1 : s + 11,
      halfWidth: 13,
      up: V.profileAt(s - dir * 5),
    };
  const seatA = seatOf('tower', T0, -1),
    seatB = seatOf('tower2', T1, 1);
  const Z = (K.frozen = D.frozen === 0 || D.towerLen || D.viaSeq || D.via === 0 ? null : frozenFor(X0, X1, T0, T1));
  const PITCH = D.storey;
  const line = (k) => CAP_BOT - k * PITCH;
  Object.assign(K, { PITCH, line, band: 0 });
  K.corbels = (s, a, b) => corbels(K, s, a, b);
  //
  K.abut = D.abut !== 0 && Z ? abutment(K, X0, -1) : null;
  K.span = planSpan(K);
  K.towers = [planTower(K, seatA, T0, -1, 0), planTower(K, seatB, T1, 1, 1)];
  //
  const [twA, twB] = K.towers;
  const plan = (s, kind, i) => {
    const F = frameAt(s);
    let h = 4,
      hi = 0,
      lo = 0;
    for (let it = 0; it < 4; it++) {
      const w = ub(CAP_BOT - h) + 0.4;
      hi = -1e9;
      lo = 1e9;
      for (let k = -4; k <= 4; k++) {
        const g = F.g(0, (w * k) / 4);
        hi = Math.max(hi, g);
        lo = Math.min(lo, g);
      }
      hi = Math.max(hi, F.g(-0.5, 0), F.g(0.5, 0));
      h = Math.max(0.3, CAP_BOT - (hi + 0.6) - SILL);
    }
    //
    const kMax = (s < T0 ? twA : twB).n + (D.via ? 4 : -1);
    const Ls = h < 1.2 ? [CAP_BOT, CAP_BOT - h] : storeys(K, Math.max(CAP_BOT - h, line(Math.max(1, kMax))));
    const foot = Ls[Ls.length - 1];
    return { s, kind, i, F, L: Ls, foot, base: foot - SILL, H: CAP_BOT - foot, gHi: hi, gLo: lo, st: [] };
  };
  const runOf = (a, b, endFirst) => {
    const n = Math.max(1, Math.round((b - a) / D.bay)),
      out = [];
    for (let i = 0; i < n; i++) {
      const j = endFirst ? i : i + 1;
      out.push(plan(a + ((b - a) * j) / n, (endFirst ? j === 0 : j === n) ? 'end' : 'bent', i));
    }
    return out;
  };
  K.via = D.via ? planViaduct(K, twB.rear, X1, 1) : null;
  //
  const wg = D.westGap ?? (Z ? Z.westGap : 16),
    wEnd = twA.rear - wg;
  K.west =
    K.via && wg > 0 && wEnd - X0 > 20 && -G(wEnd, 0) > 30
      ? makeSpan(K, wEnd, twA.rear, D.westSpan || 'howe', {
          force: D.westDepth === 1 ? K.span.depth : (D.westDepth ?? 4.2),
          rods: D.westRods ?? 0,
          even: 1,
          struts: [[1, 0.3]],
          reach: 1.25,
        })
      : null;
  if (K.west && twA.fr.through && K.west.z.depth && Math.abs(K.west.z.seat - K.span.seat) < 0.05)
    twA.fr.seats[twA.aft] = K.span.seat;
  K.westPier = null;
  const wBay = (wEnd - X0) / Math.max(1, Math.round((wEnd - X0) / D.bay));
  if (westOn(K) && wEnd - X0 > wBay * 4) K.westPier = planWest(K, K.west, wBay);
  K.open = [...(K.west ? [K.west] : []), ...(K.via ? K.via.spans : [])];
  K.piers = [...(K.westPier ? [K.westPier] : []), ...(K.via ? K.via.towers : [])];
  K.frames = [...K.towers.map((t) => t.fr), ...K.piers];
  const near = runOf(X0, K.westPier ? K.westPier.s0 : K.west ? wEnd : twA.rear, true),
    far = runOf(K.via ? K.via.end : twB.rear, X1, false);
  if (K.westPier)
    for (const b of near) {
      //
      if (b.H < 1.2) continue;
      const low = Math.min(CAP_BOT - 1.2, b.gHi + 0.5 + SILL),
        Ls = [CAP_BOT];
      for (let k = 1; K.westPier.line(k) > low - 0.6; k++) Ls.push(K.westPier.line(k));
      const rem = Ls[Ls.length - 1] - low;
      if (Ls.length === 1 || rem > 2.4) Ls.push(low);
      else if (rem > 0) Ls[Ls.length - 1] = low;
      b.L = Ls;
      b.foot = Ls[Ls.length - 1];
      b.base = b.foot - SILL;
      b.H = CAP_BOT - b.foot;
    }
  if (K.west && !K.westPier) near.push(plan(wEnd, 'bent', near.length));
  if (K.abut) near[0].abut = 1;
  if (K.via) far.unshift(plan(K.via.end, 'bent', -1));
  K.near = near;
  K.far = far;
  const pickRef = (list, f) => {
    const c = list.filter((b) => b.H > 6 && b.kind !== 'end');
    return c.length ? c[Math.min(c.length - 1, Math.floor(c.length * f))] : null;
  };
  //
  //
  const rt0 = K.westPier && D.refugeOn === 1 ? K.westPier : twA.fr;
  const r0 = {
    s: D.refuge0 ?? rt0.stations[Math.min(D.refugeAt ?? rt0.nb - 1, rt0.nb)],
    H: rt0.H,
    via: rt0,
    sd: D.refugeSide ?? -D.walk,
  };
  const refs = K.via
    ? [r0, ...K.via.towers.filter((t, i) => i === 1 || i === 3).map((t) => ({ s: t.stations[1], H: t.H, via: t }))]
    : [pickRef(near, 0.5), pickRef(far, 0.3), pickRef(far, 0.72)];
  for (const b of refs)
    if (b && !E.refuges.some((r) => r.b === b)) {
      E.refuges.push({ s: b.s, sd: b.sd ?? -D.walk, b });
      b.refuge = true;
    }
  //
  const campAt = (s, k) => {
    const v = noise1(s * 0.11 + k * 1.7 + 3.3) * 0.6 + noise1(s * 0.05 - k * 0.6 + 11) * 0.4;
    return k > 7 ? 0 : v > 0.8 ? 2 : v > 0.68 ? 1 : 0;
  };
  K.campAt = campAt;
  //
  const plumbs = (yT) => {
    const out = [SC];
    for (let u = SC + D.plumb; ub(yT) - u > 1.1; u += D.plumb) out.push(u);
    return out;
  };
  K.plumbs = plumbs;
  //
  K.envBent = { hw: ub, top: CAP_BOT };
  const BT = 0.14,
    BW = 0.34,
    GT = 0.18,
    GW = 0.36;
  const capHalf = (sd) => (sd === D.walk ? 2.55 : Math.max(2.1, D.u0 + A / 2 + 0.4));
  function frameBent(b, idx) {
    const { F, s } = b,
      n = b.L.length - 1,
      P = F.P;
    K.at('b' + Math.round(s * 10), s);
    K.env = K.envBent;
    K.detail = 1;
    if (b.abut) {
      b.masonry = true;
      b.L = [CAP_BOT];
      return;
    }
    if (b.H < 0.6) {
      K.stone(F, -0.45, 0.45, -2.2, 2.2, STR_BOT - 0.15, { course: 0.35, coping: 0.25 });
      K.M('sill', P(0, -2, STR_BOT - 0.075), P(0, 2, STR_BOT - 0.075), 0.15, 0.36);
      b.masonry = true;
      b.L = [CAP_BOT];
      return;
    }
    b.flex = W.flex = [F.o[1] + Math.max(b.base, -22), 1 / (Math.min(b.H, 22) + 1.5)];
    const cl = capHalf(-1),
      cr = b.refuge ? 2.6 : capHalf(1);
    K.M('cap', P(0, -cl, CAP_TOP - CAP_D / 2), P(0, cr, CAP_TOP - CAP_D / 2), CAP_D, A + 0.02, UP, { open: 3 });
    K.solid(P(0, -cl, CAP_TOP - 0.18), P(0, cr, CAP_TOP - 0.18), 0.22);
    corbels(K, s, b.kind === 'end' ? (s < T0 ? 0.3 : 1.0) : 1.0, b.kind === 'end' && s > T0 ? 0.3 : 1.0);
    if (s < T0 && b.H > 2)
      E.ledges.push(
        { s, lat: idx % 3 ? 1.75 : -1.6, drop: -STR_BOT, where: 'bent' },
        { s: s + 2, lat: SC + SCW / 2, drop: -STR_TOP, where: 'bent' },
      );
    for (let k = 0; k < n; k++) {
      const R = K.at('b' + Math.round(s * 10) + '.' + k, s, campAt(s, k));
      K.detail = k < 3 && s < T0 ? 1 : 0;
      const yT = b.L[k] - (k ? SILL : 0),
        yB = b.L[k + 1],
        hh = yT - yB,
        bottom = k === n - 1;
      const cheap = k > 4 || s > T1 ? { shape: SHAPE.TIE } : {};
      const out = ub(yB - SILL) + A / 2,
        ext = out + (bottom ? 0.25 : 0.4);
      K.run(
        'sill',
        (u) => P(0, u, yB - SILL / 2),
        -ext,
        ext,
        11,
        SILL,
        A,
        UP,
        { open: 3, creo: bottom ? 0.35 : 0, foot: bottom ? 1 : 0, ...cheap },
        R(),
      );
      const posts = [],
        pl = plumbs(yT);
      const wide = k > 3 ? 0.4 : 0.36;
      for (const sd of [-1, 1]) {
        pl.forEach((u, j) => {
          const m = K.M('post', P(0, sd * u, yB), P(0, sd * u, yT), A, j ? 0.34 : wide, F.H, {
            inner: 1,
            foot: bottom ? 1 : 0.5,
            shape: SHAPE.TIE,
          });
          posts.push([sd * u, yB, sd * u, yT, m]);
        });
        const u0 = sd * ub(yB),
          u1 = sd * ub(yT);
        const m = K.M('batter', P(0, u0, yB), P(0, u1, yT), A + 0.02, A, F.H, {
          cut0: UP,
          cut1: UP,
          foot: bottom ? 1 : 0.5,
          tone: 0.85,
          ...cheap,
        });
        if (s < T0 && sd > 0 && k < 3 && hh > 2) {
          const a = P(0, u0, yB),
            c = P(0, u1, yT),
            ax = nrm(sub(c, a));
          strap(K, add(mad(c, F.R, A / 2), [0, -0.5, 0]), ax, F.R, 1.0, 0.18, m);
          strap(K, add(mad(c, F.H, A / 2 + 0.01), [0, -0.5, 0]), ax, F.H, 1.0, 0.18, m);
        }
        posts.push([u0, yB, u1, yT, m]);
        if (k < 3) K.solid(P(0, u0, yB), P(0, u1, yT), 0.2);
      }
      b.st.push({ k, yT, yB, bottom, posts });
      if (hh < 1.3 || b.kind === 'end') continue;
      //
      const P2 = (sg, t) => (u, v) => P(sg * (A / 2 + t / 2), u, v);
      const eT = yT - 0.3,
        eB = yB + 0.3,
        flip = (idx + k) % 2 ? 1 : -1;
      const wd = 2 * ub((yB + yT) / 2),
        nx = Math.max(1, Math.round(wd / (hh * 1.5)));
      const cuts = [-1];
      if (nx === 2) cuts.push(0);
      else if (nx >= 3) {
        const c = pl[Math.min(pl.length - 1, nx === 3 ? 0 : 1)];
        cuts.push(-c, c);
        if (nx >= 4) cuts.splice(2, 0, 0);
      }
      cuts.push(1);
      const at = (c, y, other) => (Math.abs(c) === 1 ? c * ub(y) : c === 0 ? (other < 0 ? -SC : SC) : c);
      const bw = k > 3 ? 0.34 : BW;
      for (let q = 0; q + 1 < cuts.length; q++) {
        const c0 = cuts[q],
          c1 = cuts[q + 1];
        const ua = (y) => at(c0, y, c1),
          uz = (y) => at(c1, y, c0);
        const e0 = Math.abs(c0) === 1 ? 0.32 : 0.18,
          e1 = Math.abs(c1) === 1 ? 0.32 : 0.18;
        const f2 = q % 2 ? -flip : flip;
        K.lap('sway', P2(f2, BT), mul(F.H, f2), ua(eB), eB, uz(eT), eT, BT, bw, null, { e0, e1, opt: cheap });
        //
        if (hh > 2.4 && (k < 3 || bottom))
          K.lap('sway', P2(-f2, BT), mul(F.H, -f2), uz(eB), eB, ua(eT), eT, BT, bw, null, {
            e0: e1,
            e1: e0,
            opt: cheap,
          });
      }
      if (bottom && k >= 1) {
        const y = b.L[k] - SILL / 2,
          w = ub(y) + 0.1;
        K.lap('sash', P2(-1, BT), mul(F.H, -1), -w, y, w, y, BT, 0.26, null, { e0: 0.2, opt: cheap });
      }
    }
    W.flex = null;
    K.detail = 1;
    //
    const w = ub(b.base) + 0.6,
      relief = b.H < 30 ? true : 2,
      close = s < T0 ? { rough: F.o[1] + b.base + 1, keep: [0.28, 0.9] } : {};
    const drop = b.base - b.gLo;
    if (s < T0 && K.westPier) {
      //
      const wi = ub(b.base) + 0.4;
      K.stone(F, -0.7, 0.6, -wi, wi, b.base, {
        batter: 1 / 14,
        course: 0.5,
        coping: 0.36,
        relief: true,
        calm: 1,
        embed: 3,
        ...close,
      });
      for (const sd of [-1, 1])
        K.stone(F, -0.8, 0.8, sd * (wi - 0.6) - 0.85, sd * (wi - 0.6) + 0.85, b.base + 0.03, {
          batter: 1 / 14,
          course: 0.5,
          coping: 0.32,
          relief: true,
          calm: 1,
          embed: 3,
          kind: 'pedestal',
          ...close,
        });
      K.stain(P(0.5, wi * 0.5, b.base), 0.8, 5, 1, 0.8);
    } else if (drop > 4 && w > 4) {
      const segs = 3;
      for (let j = 0; j < segs; j++) {
        const v0 = lerp(-w, w, j / segs),
          v1 = lerp(-w, w, (j + 1) / segs);
        K.stone(F, -0.45, 0.45, v0, v1, b.base, { batter: 1 / 12, course: 0.45, coping: 0.3, relief, calm: 1 });
      }
    } else if (b.base - b.gHi > 4) {
      //
      K.stone(F, -0.8, 0.8, -w, w, b.base, {
        batter: 1 / 12,
        course: 0.55,
        coping: 0.45,
        relief: 2,
        calm: 1,
        rough: F.o[1] + b.base + 1,
      });
    } else {
      K.stone(F, s < T0 ? -1.6 : -0.5, 0.55, -w, w, b.base, {
        batter: 1 / 8,
        course: 0.5,
        coping: 0.36,
        relief,
        calm: 1,
        embed: 2.5,
        ...close,
      });
      if (s < T0) K.stain(P(0.55, w * 0.6, b.base), 0.8, 6, 1, 0.8);
      if (b.H > 12)
        for (const sd of [-1, 1])
          K.stone(F, -0.7, 0.7, sd * (w - 0.6) - 0.9, sd * (w - 0.6) + 0.9, b.base + 0.03, {
            batter: 1 / 7,
            course: 0.45,
            coping: 0.3,
            relief: 2,
            calm: 1,
            embed: 2.2,
          });
    }
    if (b.base - b.gHi > 2.5 && idx % 3 === 0) K.stain(P(0, w, b.base), 0.6, 4, 1, 0.7);
  }
  //
  const flank = (sd, out) => (s, y) => C(s, sd * (ub(y) + out), y);
  const nrmF = (sd, s) => nrm(add(mul(R_(s), sd), [0, D.batter, 0]));
  const girtY = (yB) => yB + GW / 2 + 0.01;
  function bays(list, towerFirst) {
    const nb = list.length,
      out = [];
    for (let i = 0; i + 1 < nb; i++) {
      const A_ = list[i],
        B_ = list[i + 1];
      //
      const j = towerFirst ? i : nb - 2 - i;
      const pat =
        D.pattern === 0
          ? 2
          : D.pattern === 1
            ? (
                K.via && towerFirst
                  ? j === 0 || j % 2 === 0
                  : K.west && !towerFirst
                    ? j < 2 || j % 2 === 1
                    : j % 2 === 1
              )
              ? 2
              : 0
            : j % 3 === 0
              ? 0
              : 2;
      const q = { i, j, A: A_, B: B_, pat, P: [] };
      for (let k = 0; k < Math.min(A_.st.length, B_.st.length); k++) {
        const sa = A_.st[k],
          sb = B_.st[k];
        if (Math.abs(sa.yT - sb.yT) > 0.05) break;
        q.P.push({ k, yT: sa.yT, yB: Math.max(sa.yB, sb.yB), shared: Math.abs(sa.yB - sb.yB) < 0.05 });
      }
      out.push(q);
    }
    return out;
  }
  function braceRun(list, towerFirst, tag) {
    const Q = bays(list, towerFirst),
      nb = list.length;
    K.env = K.envBent;
    const maxK = Math.max(0, ...Q.map((q) => q.P.length));
    //
    for (const sd of [-1, 1]) {
      const P = flank(sd, A / 2 + 0.01 + GT / 2);
      for (let k = 0; k < maxK; k++) {
        const ok = (j) => j < Q.length && Q[j].P[k] && Q[j].P[k].shared && Q[j].P[k].yT - Q[j].P[k].yB > 1.6;
        for (let i = 0; i < Q.length;) {
          if (!ok(i)) {
            i++;
            continue;
          }
          let j = i;
          while (ok(j) && Math.abs(Q[j].P[k].yB - Q[i].P[k].yB) < 0.05) j++;
          const yB = Q[i].P[k].yB,
            y = girtY(yB);
          for (let a = i; a < j;) {
            const b = Math.min(j, a + (a === i && (k + (sd > 0 ? 1 : 0)) % 2 ? 1 : 2));
            const sm = (Q[a].A.s + Q[b - 1].B.s) / 2;
            W.flex = k < 4 ? Q[a].B.flex : null;
            K.at(tag + 'g' + k + '.' + sd + '.' + a, sm);
            K.detail = k < 3 && sm < T0 && sd > 0 ? 1 : 0;
            const N = nrmF(sd, sm),
              cheap = k > 4 || sm > T1 || sd < 0 ? { shape: SHAPE.TIE } : {};
            const x0 = Q[a].A.s + (a === i ? -0.4 : 0.005),
              x1 = Q[b - 1].B.s + (b === j ? 0.4 : -0.005);
            const g = K.M('girt', P(x0, y), P(x1, y), GT, GW, N, { flat: 1, ...cheap });
            if (K.detail) for (let e = a; e <= b; e++) K.pin(mad(P(list[e].s, y), N, GT / 2), N, g);
            a = b;
          }
          i = j;
        }
      }
    }
    for (const q of Q) {
      const sm = (q.A.s + q.B.s) / 2,
        xa = q.A.s,
        xb = q.B.s;
      const nP = q.P.filter((p) => p.yT - p.yB >= 1.8).length;
      for (const p of q.P) {
        const { k, yT, yB } = p,
          hh = yT - yB;
        if (hh < 1.8) continue;
        W.flex = k < 4 ? q.B.flex || q.A.flex : null;
        const R = K.at(tag + 'y' + q.i + '.' + k, sm, campAt(sm, k));
        const cheap = k > 4 || sm > T1 ? { shape: SHAPE.TIE } : {};
        const full = q.pat === 2 || (K.westPier && !towerFirst) || (D.pattern && k >= 6 && q.pat === 0 && D.lowFull);
        for (const sd of [-1, 1]) {
          const N = nrmF(sd, sm),
            ps = [
              [xa, yB, xa, yT],
              [xb, yB, xb, yT],
            ];
          K.detail = k < 3 && sm < T0 && sd > 0 ? 1 : 0;
          const gy = girtY(yB),
            lo = gy + GW / 2 + 0.26,
            hi = yT - 0.3,
            w = k > 3 ? 0.38 : 0.36;
          const O = flank(sd, A / 2 + 0.01 + BT / 2);
          if (full) {
            if (!p.shared)
              K.lap('girt', flank(sd, A / 2 + 0.01 + GT / 2), N, xa, gy, xb, gy, GT, GW, ps, { e0: 0.4, opt: cheap });
            const o = { cheap: k > 2, opt: cheap };
            if (R() < 0.06 && k < 6) o.opt = { ...cheap, camp: 2 };
            K.cross2('brace', O, N, [xa, lo], [xb, hi], [xb, lo], [xa, hi], BT, w, ps, 0.3, o);
            //
            if (k < 4 && sd > 0 && R() < 0.12) {
              const S2 = flank(sd, A / 2 + 0.01 + BT + 0.04),
                f0 = R.r(0.1, 0.5);
              K.lap(
                'brace',
                S2,
                N,
                lerp(xa, xb, f0),
                lerp(lo, hi, f0),
                lerp(xa, xb, f0 + 0.4),
                lerp(lo, hi, f0 + 0.4),
                0.08,
                w * 0.9,
                null,
                { e0: 0, opt: { camp: 1, skip: 1, cl: CL.MID, keep: [0.25, 0.8] } },
              );
            }
          } else if (k === 0) {
            //
            const I = flank(sd, 0),
              y0 = yT - 1.5,
              y1 = yT - 0.12,
              r = 1.4;
            K.M('strain', I(xa + A / 2, y1), I(xb - A / 2, y1), 0.26, 0.28, N);
            for (const [x, d] of [
              [xa + A / 2, 1],
              [xb - A / 2, -1],
            ])
              K.M('knee', I(x, y0), I(x + d * r, y1 - 0.12), 0.24, 0.26, N, { cut0: H_(sm), cut1: UP });
          } else if (k === nP - 1 && nP >= 3 && p.shared && D.pattern !== 1) {
            K.cross2(
              'brace',
              flank(sd, -(A / 2 + 0.06)),
              mul(N, -1),
              [xa, lo],
              [xb, hi],
              [xb, lo],
              [xa, hi],
              0.1,
              0.22,
              ps,
              0.25,
              { cheap: 1, opt: cheap },
            );
          } else if (D.pattern && p.shared && ((k % 2 === 1 && D.pattern !== 1) || D.openDiag)) {
            const I = flank(sd, -(A / 2 + 0.06)),
              fl = (q.i + (k >> 1)) % 2;
            K.lap('brace', I, mul(N, -1), fl ? xb : xa, lo, fl ? xa : xb, hi, 0.1, 0.22, ps, { e0: 0.25, opt: cheap });
          }
        }
        //
        if (full && p.shared && k < 2)
          for (const u of plumbs(yT)) {
            if (u !== SC) continue;
            for (const sd of [-1, 1])
              K.M('girt', C(xa + A / 2, sd * u, yB + 0.13), C(xb - A / 2, sd * u, yB + 0.13), 0.26, 0.18, UP, {
                inner: 1,
                shape: SHAPE.TIE,
              });
          }
        if (full && k < 5 && D.pattern !== 1) {
          const d = k % 2;
          K.M(
            'strut',
            C(d ? xa + A / 2 : xb - A / 2, 0, yB + 0.3),
            C(d ? xb - A / 2 : xa + A / 2, 0, yT - 0.3),
            0.16,
            0.24,
            R_(sm),
            { cut0: H_(sm), cut1: H_(sm), inner: 1, shape: SHAPE.TIE },
          );
        }
      }
    }
    W.flex = null;
    K.detail = 1;
    return Q;
  }
  near.forEach((b, i) => frameBent(b, i));
  far.forEach((b, i) => frameBent(b, i + 40));
  K.bays = [...braceRun(near, false, 'n'), ...braceRun(far, true, 'f')];
  for (const t of K.towers) buildTower(K, t);
  if (K.via) buildViaduct(K, { towers: K.piers, spans: K.open });
  if (!K.west) link(K, near[near.length - 1], twA.fr, 0);
  if (K.westPier) link(K, near[near.length - 1], K.westPier, 0);
  if (!K.via) link(K, far[0], twB.fr, twB.nb);
  buildSpan(K);
  W.flex = null;
  K.env = null;
  K.detail = 1;
  //
  const rec = (b) => ({ s: b.s, height: b.kind === 'end' || b.masonry ? 0 : b.H + 1.5, stiffness: 1, kind: b.kind });
  for (const b of near) E.bents.push(rec(b));
  for (const s of twA.stations) E.bents.push({ s, height: -twA.base, stiffness: 2, kind: 'tower' });
  for (const s of twB.stations) E.bents.push({ s, height: -twB.base, stiffness: 2, kind: 'tower' });
  for (const t of K.piers)
    for (const s of t.stations) E.bents.push({ s, height: -t.base, stiffness: 1.5, kind: 'tower' });
  for (const b of far) E.bents.push(rec(b));
  E.bents.sort((a, b) => a.s - b.s);
  if (K.via)
    E.via = {
      towers: K.piers.map((t) => ({ s0: t.s0, s1: t.s1, base: t.base, stories: t.n })),
      spans: K.open.map((q) => ({ s0: q.s0, s1: q.s1, depth: q.depth, kind: q.kind })),
    };
  E.tower = twA.rec;
  E.towers = K.towers.map((t) => t.rec);
  E.towerHead = T0;
  buildEnds(K);
  buildDeck(K);
  buildCues(K);
  W.flex = null;
  K.env = null;
  //
  for (const p of W.parts) {
    if (p.cl === CL.MAIN || p.cl === CL.NEAR || p.cl === CL.FARONLY) continue;
    if (p.keep === null) {
      p.cl = CL.MAIN;
      continue;
    }
    const k = p.keep ? p.keep[0] : p.cl === CL.MID ? 0.16 : p.cl === CL.DETAIL ? 0.075 : 0.04;
    p.keep = k >= 0.4 && p.mat === MAT.WOOD && !p.onto ? FADES[2] : k >= 0.15 ? FADES[1] : FADES[0];
  }
  E.anchors.trussMid = C((T0 + T1) / 2, 0, E.truss.bot);
  E.anchors.towerFoot = C((twA.rec.s0 + twA.rec.s1) / 2, 0, twA.base);
  E.anchors.tower2Foot = C((twB.rec.s0 + twB.rec.s1) / 2, 0, twB.base);
  E.anchors.abutmentSeat = C(T1, 0, E.truss.seat);
  E.anchors.nearEnd = C(X0, 0, 0);
  E.anchors.farEnd = C(X1, 0, 0);
  E.frames = [...near, ...far].map((b) => ({ s: b.s, kind: b.kind, H: b.H, base: b.base, lines: b.L }));
  //
  for (let s = X0; s < X1; s += 6) {
    const f = frameAt(s + 3),
      w = s > T0 - 3 && s < T1 ? 3 : ub(Math.max(G(s + 3, 0), -100)) * 0.8;
    W.foot.push({ c: f.o, U: f.H, V: f.R, hu: 3.2, hv: w });
  }
  //
  const o = C(T0, 0, 0);
  //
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
    0,
    0,
    D.cool ?? 0.2,
    D.skin === 0 ? 0 : (D.skinGain ?? 1.25),
    0,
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

//
function link(K, b, t, e) {
  if (!b?.st.length) return;
  const { W, C, M } = K;
  K.at('link' + Math.round(b.s), b.s);
  K.env = K.envBent;
  for (const sd of [-1, 1]) {
    const N = mul(t.F.R, sd);
    const A_ = (y) => C(b.s, sd * (K.ub(y) + K.A / 2 + 0.1), y),
      B_ = (y) => t.P(t.fx(e, y), sd * (t.fw(y) + t.oL + 0.1), y);
    for (const st of b.st) {
      if (st.yT - st.yB < 1.8 || st.k >= t.feet[e].n) continue;
      const y = st.yB + 0.2,
        lo = y + 0.5,
        hi = st.yT - 0.5,
        o = st.k > 4 ? { shape: SHAPE.TIE } : {};
      W.flex = st.k < 4 ? b.flex : null;
      const bar = (role, a, c, w, d) => {
        const ax = nrm(sub(c, a));
        return M(role, mad(a, ax, -0.3), mad(c, ax, 0.3), w, d, N, { flat: 1, ...o });
      };
      bar('girt', A_(y), B_(y), 0.18, 0.38);
      if (st.k < 4 || st.k % 2 === 0) {
        const m = bar('brace', A_(lo), B_(hi), 0.15, 0.38);
        bar('brace', mad(A_(hi), N, -0.06), mad(B_(lo), N, -0.06), 0.14, 0.38);
        if (sd > 0 && st.k < 3 && m) strap(K, mad(m.c, N, 0.075), m.ax, N, 1.0, 0.2, m);
      }
    }
  }
  W.flex = null;
}

export function corbels(K, s, back, fore) {
  const { C, SC, SCW, STR_BOT, CORB } = K,
    y = STR_BOT - CORB / 2;
  for (const sd of [-1, 1]) {
    let m;
    for (let j = 0; j < 3; j++) {
      const cw = SCW / 3,
        isOut = j === (sd > 0 ? 2 : 0);
      if (!isOut && j === 1) continue;
      const c = K.M(
        'corbel',
        C(s - back, sd * SC + (j - 1) * cw, y),
        C(s + fore, sd * SC + (j - 1) * cw, y),
        CORB,
        cw - 0.012,
        UP,
        { form: 'corbel', cl: CL.NEAR, inner: !isOut, s },
      );
      if (isOut) m = c;
    }
    if (sd > 0 && s < K.T0 + 5)
      for (const d of [-0.55, 0.55])
        if (-d < back && d < fore) K.pin(C(s + d, SC + SCW / 2, y + 0.02), K.R_(s), m, 0.05);
    K.proxy(C(s - back, sd * SC, y), C(s + fore, sd * SC, y), CORB, SCW, UP, m);
  }
}

//
function buildEnds(K) {
  const { W, E, site, G, frameAt, X0, X1 } = K,
    ends = [];
  for (const [s0, dir] of [
    [X0, -1],
    [X1, 1],
  ]) {
    if (dir < 0 && K.abut) {
      ends.push(K.abut);
      continue;
    }
    const s = s0 + dir * 0.28,
      w = 2.75,
      wtop = -DROP + 0.02,
      F = frameAt(s);
    let back = 1.1;
    while (back < 8 && G(s + dir * back, 0) < -DROP - 0.35) back += 0.25;
    back = Math.max(1.1, back + (back > 1.1 ? 1.0 : 0));
    const a = Math.min(0, dir * back),
      c = Math.max(0, dir * back);
    K.stone(F, a, c, -w, w, wtop, {
      batter: 0.02,
      course: 0.4,
      noCoping: true,
      kind: 'backwall',
      minDepth: 2,
      stains: [-1, 0.1, 1].map((l) => ({ at: [0, l], rust: l !== 0.1, w: 0.7, len: 3, k: 0.7 })),
    });
    ends.push({ s, back: s + dir * 0.25, fill: s + dir * back, dir, wings: {} });
    for (const sd of [-1, 1]) {
      const ang = 0.6,
        ca = Math.cos(ang),
        sa = Math.sin(ang);
      const U = add(mul(F.H, dir * ca), mul(F.R, sd * sa)),
        Vv = add(mul(F.H, -dir * sa), mul(F.R, sd * ca));
      const o = F.P(dir * (back - 0.95), sd * (w - 0.35), 0);
      let t = 0,
        y = F.o[1] + wtop + 0.25;
      for (let k = 0; k < (dir < 0 ? 2 : 6); k++) {
        const p = mad(mad(o, U, t + 0.7), Vv, 0.8),
          g = site.gh(p[0], p[2]);
        if (k > 1 && y - g < 0.15) break;
        prism(W, {
          o,
          U,
          V: Vv,
          poly: [
            [t - 0.05, -0.35],
            [t + 1.3, -0.35],
            [t + 1.3, 0.4],
            [t - 0.05, 0.4],
          ],
          top: y,
          s: s0,
          embed: 1.4,
          batter: 1 / 12,
          course: 0.4,
          coping: 0.28,
          keep: [0.12, 0.8],
        });
        W.foot.push({ c: mad(o, U, t + 0.65), U: nrm(U), V: Vv, hu: 0.8, hv: 0.6 });
        t += 1.25;
        y -= 0.45;
      }
      ends[ends.length - 1].wings[sd] = t;
    }
  }
  E.ballastGap = [ends[0].back, ends[1].back];
  E.ends = ends;
  E.walled = (s) => ends.some((e) => (s - e.s) * e.dir > -8 && (s - e.fill) * e.dir < 3);
}

/*                                                           */
export function greatCrossing(W, opts = {}) {
  if (bentOn(opts)) return bentCrossing(W, opts);
  const over = { ...(globalThis.GREAT_OVER || {}), ...(typeof opts.great === 'object' ? opts.great : {}) };
  const t0 = performance.now();
  const E = buildGreat(W, over);
  W.frame.tone = opts.tone ?? 1;
  W.frame.stone = opts.stone ?? 1;
  W.frame.track = opts.track ?? 1;
  W.flex = null;
  E.buildMs = Math.round(performance.now() - t0);
  return E;
}
export function greatWeather(W, E) {
  const wx = E.weather ? E.weather(W, E, weatherGreat) : weatherGreat(W, E);
  if (E.bent) bentWeather(W, E, wx);
  if (E.K.D.skin !== 0) skinGreat(W, E.K);
  wx.stats.buildMs = E.buildMs;
  wx.stats.bridgeParts = W.parts.length;
  delete E.K;
  return wx;
}

/*                                                                                                         */
export function greatPhysics(E, fn) {
  const real = E.bents;
  return (desc) => {
    fn(desc);
    for (const b of desc.trestle?.bents || []) b.height = Math.min(b.height, GREAT.physCap);
    const sp = desc.trestle?.spans || [];
    sp.forEach((q, i) => {
      if (Math.abs(real[i].s - E.truss.s0) < 0.01)
        sp[i] = { ...q, kind: 'truss', depth: E.truss.top - E.truss.bot, deflection: 0.015 };
    });
    //
    const B = desc.trestle?.bents;
    if (!B || B.length !== real.length) return;
    const nb = [],
      ns = [];
    B.forEach((b, i) => {
      nb.push(b);
      if (i === B.length - 1) return;
      ns.push(sp[i] || {});
      const c = B[i + 1],
        L = c.s - b.s;
      if (sp[i]?.kind !== 'truss' && L > 7) {
        const n = Math.ceil(L / 5);
        for (let k = 1; k < n; k++) {
          nb.push({ s: b.s + (L * k) / n, height: Math.max(2, Math.max(b.height, c.height)), stiffness: 1 });
          ns.push({});
        }
      }
    });
    desc.trestle.bents = nb;
    desc.trestle.spans = ns;
  };
}
export function greatExport(E, out) {
  const t = E.truss;
  out.truss = {
    s0: t.s0,
    s1: t.s1,
    top: t.top,
    bottom: t.bot,
    halfGauge: t.halfGauge,
    panels: t.panels,
    chordWidth: t.chordWidth,
    kind: t.kind,
  };
  out.towers = E.towers;
  if (E.via) out.viaduct = E.via;
  return out;
}
