//
//
import { GEO } from './site.js';
import { MAT, SHAPE, CL, add, sub, mul, mad, nrm, mix, len as vlen, clamp, lerp, UP } from './kit.js';
import { pack, planFrame, buildFrame, bearing, schemeFor, strap, yoke } from './greatframe.js';

const BOL = 0.42; //

/*                                              */
export function sizeSpan(K, len, form, main = false, force = 0) {
  const { D, STR_BOT, CAP_BOT } = K;
  const TOP = STR_BOT - (D.floorGap ?? 0.3);
  const heavy = len > 28;
  const cd = heavy ? 1.15 : len > 18 ? 0.9 : form === 'strut' ? 0.6 : 0.78;
  const want =
    force ||
    (main && D.depth) ||
    (form === 'spreng' ? clamp(len / 8, 3.8, 5.6) : form === 'strut' ? 0 : clamp(len / (D.depthK ?? 7), 3.8, 6.4));
  const depth = want;
  const BOT = TOP - depth;
  const np = (main && D.panels) || Math.max(4, 2 * Math.round(len / (Math.max(depth, 3.8) * (D.panelK ?? 0.95) * 2)));
  const cw = heavy ? 1.0 : 0.9;
  //
  const seat = depth ? BOT - BOL : CAP_BOT - 4.8;
  return { len, form, TOP, BOT, depth, cd, cw, np, pn: len / np, seat, heavy };
}

export function planSpan(K) {
  const { T0, T1, D } = K;
  const tL = T1 - T0,
    form = D.span === 'arch' || !D.span ? 'creek' : D.span;
  const TG = D.gauge ?? Math.max(2.2, Math.min(GEO.TRUSS?.halfGauge ?? 2, 2.2));
  const z = sizeSpan(K, tL, form, true);
  return {
    ...z,
    kind: form === 'howe' ? 'howe' : 'strutted',
    tL,
    TG,
    CTW: z.cw,
    CD: z.cd,
    NP: z.np,
    PNL: z.pn,
    SEAT: z.seat,
    truss: true,
    spring: z.BOT - tL * 0.4,
  };
}

export function planTower(K, seat, sEnd, dir, idx) {
  const { CAP_BOT, frameAt, span, D, frozen: Z } = K;
  const F = frameAt(sEnd);
  const through = D.through !== 0;
  const TWU = D.towerU0 ?? (through ? span.TG + 1.15 : span.TG + 0.7);
  const Hn = Math.max(10, CAP_BOT - seat.up);
  let TWB = D.towerBatter ?? 1 / 6.5;
  TWB = Math.min(TWB, Math.max(0.06, ((seat.halfWidth || 13) + 3 - TWU) / (Hn * 0.85 * 1.25)));
  const room = dir < 0 ? sEnd - seat.s0 : seat.s1 - sEnd;
  let rakeR = D.towerRake ?? 1 / 13,
    rakeF = D.towerRakeF ?? 1 / 30;
  let lenT = D.towerLen ?? clamp(room - 1.5, 8, 10);
  const room2 = (dir < 0 ? sEnd - K.X0 : K.X1 - sEnd) - 34;
  if (!D.towerLen && !Z)
    for (const q of [18, 17, 16, 15, 14, 12]) {
      if (q > Math.max(14, room2)) continue;
      const g = F.g(dir * (q + rakeR * Hn), 0);
      if (Math.abs(g - seat.up) < (D.towerStep ?? 13)) {
        lenT = q;
        break;
      }
    }
  let flare = D.flare ?? 0.6,
    wflare = 0.4,
    bow = 0;
  if (Z) {
    lenT = Z.towers[idx].len;
    //
    const z = Z.towers[idx],
      d = CAP_BOT - z.foot - 8,
      grow = D.grow ?? 1;
    bow = D.bow ?? 0.15;
    flare = 0;
    wflare = 0;
    const pr = d + bow * d * (1 - Math.min(1, d / 90) ** 2 * (3 - 2 * Math.min(1, d / 90)));
    TWB = D.towerBatter ?? (Z.wFoot + 1.2 * grow - TWU) / pr;
    rakeR = D.towerRake ?? (z.rear + 1.5 * grow) / pr;
    rakeF = D.towerRakeF ?? (z.fore + 0.6 * grow) / pr;
  }
  const inset = 0.3;
  const nb = D.bays?.[idx] ?? (Z ? Z.towers[idx].nb : lenT > 11 ? 3 : 2);
  const x0 = dir > 0 ? inset : -lenT,
    x1 = dir > 0 ? lenT : -inset;
  const fr = planFrame(K, {
    F,
    x0,
    x1,
    nb,
    r0: dir > 0 ? rakeF : rakeR,
    r1: dir > 0 ? rakeR : rakeF,
    flare,
    wflare,
    bow,
    u0: TWU,
    bat: TWB,
    la: 0.44,
    gap: 0.08,
    TS: 0.44,
    tag: 'tower' + idx,
    clear: 0.9,
    scheme: schemeFor(K, idx),
    head: CAP_BOT - span.seat,
    level: true,
  });
  const rear = sEnd + dir * lenT;
  const fx = (e, y) => (dir > 0 ? fr.fx(e, y) : -fr.fx(nb - e, y));
  const P = (x, l, y) => F.P(dir * x, l, y);
  const stations = fr.stations.map((s, e) => sEnd + (dir * lenT * e) / nb).sort((a, b) => a - b);
  fr.stations = stations;
  const s0 = Math.min(sEnd, rear),
    s1 = Math.max(sEnd, rear);
  const { foot, base, H, n, fw } = fr;
  const t = {
    idx,
    seat,
    sEnd,
    dir,
    F,
    fr,
    lenT,
    nb,
    rear,
    n,
    foot,
    base,
    H,
    TS: fr.TS,
    TWU,
    TWB,
    fx,
    fw,
    P,
    stations,
    out: mul(F.H, dir),
    fore: dir > 0 ? 0 : nb,
    aft: dir > 0 ? nb : 0,
  };
  fr.seats[t.fore] = span.seat;
  fr.through = through;
  fr.gauge = span.TG;
  fr.great = t;
  t.rec = {
    s0,
    s1,
    top: span.SEAT,
    base,
    H,
    stories: n,
    feet: [
      [sEnd + fr.fx(0, fr.feet[0].foot), -fw(foot)],
      [sEnd + fr.fx(nb, fr.feet[nb].foot), fw(foot)],
    ],
    kind: seat.kind,
  };
  return t;
}

export function buildTower(K, t) {
  const { W, M, CAP_BOT, CAP_TOP, CAP_D, span, D } = K;
  const { F, P, fx, fr } = t;
  const sm = t.sEnd + (t.dir * t.lenT) / 2;
  const stair =
    D.stair !== 0 && (D.stairClear ?? 1) && t.idx === (D.stairTower ?? 1)
      ? { sd: -D.walk, at: (i) => (t.dir > 0 ? i : fr.nb - 1 - i) < 1 }
      : null;
  buildFrame(K, fr, {
    stair,
    nearK: t.idx === 0 ? 7 : 0,
    detK: t.idx === 0 ? 5 : 0,
    kind: 'tower-base',
    camps:
      t.idx === 0
        ? [
            { k: 1, e: 1, c: 2, h: 1 },
            { k: 3, e: 0, c: 1, h: 2 },
            { k: 8, e: 0, c: 1, h: 2 },
          ]
        : undefined,
  });
  K.at('thead' + t.idx, sm);
  W.flex = [F.o[1] - 24, 1 / 25];
  K.env = fr.env;
  K.detail = 0;
  //
  const { TG, BOT, SEAT } = span;
  const xf = fx(0, SEAT),
    xm = fx(1, SEAT);
  for (const sd of [-1, 1]) {
    for (const q of [-1, 1])
      M(
        'bolster',
        P(xf - 0.7, sd * TG + q * 0.26, BOT - BOL / 2),
        P(xm + 0.3, sd * TG + q * 0.26, BOT - BOL / 2),
        BOL,
        0.48,
        UP,
        { creo: 0.3, open: 3 },
      );
    M('bolster', P(xf - 0.5, sd * K.SC, BOT - BOL / 2), P(xm, sd * K.SC, BOT - BOL / 2), BOL, 0.4, UP, { inner: 1 });
    K.iron(P(xf - 0.7, sd * TG, BOT + 0.03), P(xf + 0.6, sd * TG, BOT + 0.03), 0.08, 1.2, UP, {
      cl: CL.MAIN,
      cast: 1,
      small: 0,
      keep: null,
    });
  }
  if (fr.through) {
    //
    for (const sd of [-1, 1]) {
      const yb = fr.L[fr.k1 + 1] ?? SEAT - 5;
      for (const x of [xf, xm])
        pack(K, 'post', P(x, sd * TG, yb), P(x, sd * TG, SEAT - fr.TS), F.R, 2, 1, 0.4, 0.44, {
          ga: 0.08,
          inner: 1,
          lod: t.idx === 0,
        });
      M('strut', P(xm, sd * TG, SEAT - fr.TS - 0.3), P(xf + 0.3, sd * TG, lerp(SEAT, yb, 0.8)), 0.3, 0.4, F.R, {
        inner: 1,
      });
    }
    W.flex = null;
    return;
  }
  const xp = 1.6,
    y0 = BOT;
  M('cap', P(xp, -3.3, CAP_TOP - CAP_D / 2), P(xp, 3.3, CAP_TOP - CAP_D / 2), CAP_D, 0.42, UP, { open: 3 });
  for (const sd of [-1, 1]) {
    M(
      'corbel',
      P(xp - 0.9, sd * K.SC, K.STR_BOT - K.CORB / 2),
      P(xp + 0.9, sd * K.SC, K.STR_BOT - K.CORB / 2),
      K.CORB,
      K.SCW,
      UP,
    );
    for (const u of [K.SC, TG])
      M('post', P(xp, sd * u, y0), P(xp, sd * u, CAP_BOT), 0.4, 0.42, F.H, { inner: u === K.SC });
    const lo = y0 + 0.4,
      hi = CAP_BOT - 0.4;
    M('strut', P(xp + 0.2, sd * TG + sd * 0.1, lo), P(xm - 0.3, sd * TG + sd * 0.1, hi), 0.2, 0.34, F.R, {
      cut0: F.H,
      cut1: F.H,
    });
    M('strut', P(xm - 0.3, sd * TG - sd * 0.1, lo), P(xp + 0.2, sd * TG - sd * 0.1, hi), 0.2, 0.34, F.R, {
      cut0: F.H,
      cut1: F.H,
    });
  }
  for (const q of [-1, 1])
    M('sway', P(xp + q * 0.27, -q * TG, y0 + 0.4), P(xp + q * 0.27, q * TG, CAP_BOT - 0.4), 0.14, 0.32, F.H, {
      flat: 1,
    });
  W.flex = null;
}

/*                                                                                        */
export function supportOf(K, t, e, s0, P, at) {
  const dy = t.F.o[1] - P(at, 0, 0)[1];
  const f = t.feet[e];
  return {
    t,
    e,
    face: (y) => t.F.s + t.fx(e, y - dy) - s0 + (e === 0 ? -1 : 1) * (t.oT + 0.45),
    lines: f.L.slice(1).map((y) => y + dy),
    foot: f.foot + dy,
    lat: (tt, l) => {
      const p = P(tt, l, 0);
      return (p[0] - t.F.o[0]) * t.F.R[0] + (p[2] - t.F.o[2]) * t.F.R[2];
    },
    y: (y) => y - dy,
    bear(tt, l, y, o) {
      return bearing(K, t, e, this.lat(tt, l), y - dy, o);
    },
  };
}

export function buildSpan(K) {
  const S = K.span,
    { W, E, T0, T1 } = K;
  const F = K.frameAt(T0);
  const grade = (K.Y(T1) - K.Y(T0)) / S.tL;
  const P = (t, l, y) => F.P(t, l, y + grade * t);
  S.P = P;
  S.F = F;
  const [a, b] = K.towers;
  const sup = [supportOf(K, a.fr, a.fore, T0, P, 0), supportOf(K, b.fr, b.fore, T0, P, S.tL)];
  const r = trussSpan(K, {
    ...S,
    g: S.TG,
    P,
    H: F.H,
    Rt: F.R,
    s0: T0,
    sup,
    detail: K.D.mainDetail ?? 0,
    lod: 0,
    main: 1,
    tag: 'main',
    seated: [1, 1],
  });
  S.spring = r.low;
  E.truss = {
    s0: T0,
    s1: T1,
    top: S.TOP,
    bot: S.BOT,
    seat: S.SEAT,
    gauge: S.TG * 2,
    halfGauge: S.TG,
    panels: S.NP,
    chordWidth: S.CTW,
    kind: S.kind,
  };
  W.flex = null;
}

/*                                                       */
export function trussSpan(K, A) {
  const { W, M, D, E } = K,
    { len, g, TOP, BOT, cd, cw, np, pn, P, H, Rt, s0, sup, form, heavy } = A;
  const det = A.detail ?? 0,
    tone = { tone: D.spanTone ?? 0.95, silver: D.spanSilver ?? -0.04 };
  const env = { hw: () => g + cw / 2, top: TOP, truss: 1, tone: tone.tone, silver: tone.silver };
  K.env = env;
  W.flex = [-1e3, 1];
  const S = (t) => s0 + t;
  const lod = A.lod ?? 1;
  const truss = form !== 'strut';
  const nd = cd > 1.1 ? 3 : cd > 0.55 ? 2 : 1,
    cdp = (cd - (nd - 1) * 0.04) / nd;
  const chord = (role, y, l, N, a, b, q = {}) => {
    const n = Math.max(1, Math.round((b - a) / 9));
    for (let i = 0; i < n; i++) {
      const ta = lerp(a, b, i / n),
        tb = lerp(a, b, (i + 1) / n);
      const m = pack(
        K,
        role,
        P(ta + (i ? 0.005 : 0), l, y),
        P(tb - (i < n - 1 ? 0.005 : 0), l, y),
        N,
        3,
        nd,
        (cw - 0.16) / 3,
        cdp,
        { ga: 0.08, gd: 0.04, s: S((ta + tb) / 2), lod: !!lod && N[0] * Rt[0] + N[2] * Rt[2] > 0, ...q },
      );
      if (i && K.detail)
        strap(
          K,
          P(ta, l, y).map((v, k) => v + (N[k] * cw) / 2),
          H,
          N,
          1.8,
          Math.min(0.36, cd * 0.55),
          m,
          { bolts: 4 },
        );
      if (K.detail)
        for (const f of [0.2, 0.4, 0.6, 0.8])
          K.pin(mad(P(lerp(ta, tb, f), l, y + (f === 0.4 || f === 0.8 ? 0.2 : -0.2) * cd), N, cw / 2), N, m, 0.055);
    }
    K.member(P(a, l, y), P(b, l, y), Math.min(0.8, cw * 0.7), role === 'tie' ? 'chord-bottom' : 'chord-top');
    K.solid(P(a, l, y), P(b, l, y), 0.4);
  };
  //
  const strut = (role, a, b, N, w, d, q = {}) => {
    const L = vlen(sub(b, a)),
      ax = nrm(sub(b, a)),
      n = Math.max(1, Math.ceil(L / 11));
    const two = d > 1.0 ? 3 : d > 0.45 ? 2 : 1,
      dp = (d - (two - 1) * 0.05) / two;
    let m;
    for (let i = 0; i < n; i++) {
      const p0 = mix(a, b, i / n),
        p1 = mix(a, b, (i + 1) / n);
      m = pack(K, role, p0, p1, N, 2, two, w / 2 - 0.06, dp, {
        ga: 0.12,
        gd: 0.05,
        lod: !!lod && N[0] * Rt[0] + N[2] * Rt[2] > 0,
        s: K.s,
        tone: D.strutTone ?? 0.9,
        silver: -0.08,
        ...q,
        cut0: i ? null : q.cut0,
        cut1: i < n - 1 ? null : q.cut1,
      });
      if (K.detail && m)
        for (const u of L / n > 7 ? [0.2, 0.5, 0.8] : [0.3, 0.7]) yoke(K, mix(p0, p1, u), ax, N, w, d, m, 0.22);
    }
    if (Math.max(a[1], b[1]) - P(0, 0, 0)[1] > -14) K.member(a, b, Math.max(w * 0.7, d), role, N, m?.seed);
    return m;
  };
  //
  const under = truss ? BOT : TOP - cd;
  const ground = A.ground ?? -1e9;
  //
  const snap = (e, y) => {
    const q = sup[e];
    if (!q) return y;
    let best = null;
    for (const l of q.lines)
      if (l < under - 2 && l > q.foot + 1 && (best === null || Math.abs(l - y) < Math.abs(best - y))) best = l;
    return (best ?? y) + 0.5;
  };
  const face = (e, y) => (sup[e] ? sup[e].face(y) : e ? len - 0.3 : 0.3);
  const struts = [[], []]; //
  const ties = []; //
  const reachK = A.reach ?? D.reach ?? 1,
    dropK = D.drop ?? 1;
  const maxP = Math.max(1, Math.floor(np / 2) - 1);
  let plan = [];
  const m3 = Math.min(maxP, Math.max(2, Math.round(np * 0.34)));
  if (form === 'fan')
    plan =
      m3 >= 3
        ? [
            [1, 0.2],
            [2, 0.33],
            [m3, 0.46],
          ]
        : [
            [1, 0.24],
            [2, 0.42],
          ];
  else if (form === 'haunch') plan = [[m3, 0.4]];
  else if (form === 'creek')
    plan = [
      [Math.max(1, m3 - 1), 0.24],
      [m3, 0.44],
    ];
  else if (form === 'spreng')
    plan =
      m3 >= 3
        ? [
            [1, 0.22],
            [m3, 0.44],
          ]
        : [
            [1, 0.24],
            [2, 0.42],
          ];
  else if (form === 'strut') plan = [[Math.max(1, Math.round(np / 3)), 0.4]];
  else if (form === 'howe' && len > 11) plan = [[len > 20 ? 2 : 1, 0.3]];
  if (A.struts) plan = A.struts;
  if (D.struts && A.main) plan = D.struts;
  let low = under;
  plan.forEach(([k, dr], i) => {
    const r = Math.min(len * 0.45, k * pn * reachK),
      want = under - Math.max(3.5, len * dr * dropK);
    if (want < ground + 3) return;
    const big = i === plan.length - 1;
    const both = A.even ? snap(0, want) : null;
    for (const e of [0, 1]) {
      const y0 = both ?? snap(e, want);
      if (struts[e].some((q) => Math.abs(q.y0 - y0) < 1)) continue;
      const sc = heavy ? 1 : 0.8;
      struts[e].push({
        y0,
        t1: e ? len - r : r,
        w: (big ? 1.1 : 0.95) * sc,
        d: (big ? (form === 'haunch' ? 1.5 : form === 'howe' ? 1.0 : 1.3) : 0.95) * (heavy ? 1 : 0.85),
        i,
      });
      low = Math.min(low, y0);
    }
    if (
      (form === 'spreng' ||
        form === 'strut' ||
        form === 'howe' ||
        form === 'creek' ||
        ((form === 'fan' || form === 'haunch') && big)) &&
      struts[0].at(-1)?.i === i &&
      struts[1].at(-1)?.i === i
    )
      ties.push([r, len - r, i]);
  });
  const yIn0 = BOT + cd,
    yIn1 = TOP - cd,
    blk = 0.24;
  const rods = !heavy && (A.rods ?? D.rods ?? 0);
  //
  const sub_ =
    truss && !det && struts[0].length && struts[1].length && under - low > 4 ? (D.subTier ?? (heavy ? 2.6 : 1.8)) : 0;
  for (const sd of [-1, 1]) {
    const l = sd * g,
      N = mul(Rt, sd);
    K.at(A.tag + sd, S(len / 2));
    K.detail = det && sd > 0 ? 1 : 0;
    const near = !!lod && sd > 0;
    chord('chord', TOP - cd / 2, l, N, -0.4, len + 0.4, { soot: 0.3 });
    if (truss) {
      chord('tie', BOT + cd / 2, l, N, -0.6, len + 0.6, { soot: 0.1 });
      //
      for (const e of [0, 1])
        if (sup[e] && !A.seated?.[e]) {
          const env0 = K.env;
          K.env = sup[e].t.env || env0;
          const q = sup[e];
          q.bear(e ? len : 0, l, BOT - 0.2, { h: 0.4, w: cw, reach: 3 });
          //
          const below = q.lines.find((y) => y < BOT - 0.6);
          if (below !== undefined && BOT - below > 1) {
            const fr = q.t,
              x = fr.fx(q.e, q.y(below)),
              lat = q.lat(e ? len : 0, l);
            M('post', fr.P(x, lat, q.y(below)), fr.P(x, lat, q.y(BOT) - 0.4), 0.44, 0.5, fr.F.H, {
              s: S(e ? len : 0),
              inner: 1,
            });
          }
          K.env = env0;
        }
      for (const t of [0.1, len - 0.1])
        pack(K, 'endpost', P(t, l, yIn0), P(t, l, yIn1), N, 2, heavy ? 2 : 1, 0.36, 0.4, {
          ga: cw - 0.72,
          gd: 0.08,
          s: S(t),
          lod: near,
        });
      const block = (t, y, sg, w = 1.0) => {
        if (!det && A.main && sd > 0 && D.skin !== 0) {
          const r0 = W.R;
          W.R = () => 0.5;
          W.part(
            SHAPE.CASTING,
            MAT.IRON,
            P(t, l - (cw / 2 - 0.04) * sg, y + (sg * blk) / 2),
            mul(Rt, sg),
            mul(UP, sg),
            cw - 0.08,
            blk / 2,
            w / 2,
            { cl: CL.MID, keep: [0.12, 0.8], cast: 1, s: S(t), shadow: false },
          );
          W.R = r0;
        }
        if (det)
          W.part(
            SHAPE.CASTING,
            MAT.IRON,
            P(t, l - (cw / 2 - 0.04) * sg, y + (sg * blk) / 2),
            mul(Rt, sg),
            mul(UP, sg),
            cw - 0.08,
            blk / 2,
            w / 2,
            { cl: CL.MAIN, cast: 1, s: S(t) },
          );
      };
      for (let j = 1; j < np; j++) {
        const t = j * pn,
          k = Math.min(j, np - j),
          r = lerp(0.05, 0.032, k / (np / 2)),
          yA = BOT - 0.06,
          yZ = TOP + 0.06;
        block(t, yIn0, 1);
        block(t, yIn1, -1);
        if (rods) {
          for (const y of [yA, yZ])
            W.beam(P(t, l - cw / 2 - 0.05, y), P(t, l + cw / 2 + 0.05, y), 0.12, 0.3, UP, {
              mat: MAT.IRON,
              cast: 1,
              cl: CL.MAIN,
              s: S(t),
            });
          let first;
          for (const o of [-0.17, 0.17]) {
            const m = W.rod(P(t, l + o, yA - 0.18), P(t, l + o, yZ + 0.15), r, { cl: CL.NEAR, s: S(t) });
            first ||= m;
            W.rod(P(t, l + o, (yA + yZ) / 2 - 0.2), P(t, l + o, (yA + yZ) / 2 + 0.2), r * 1.8, {
              cl: CL.MID,
              keep: [0.3, 0.9],
              s: S(t),
            });
          }
          K.proxy(P(t, l, yA), P(t, l, yZ), 0.16, cw * 0.6, H, first);
          K.member(P(t, l, yA), P(t, l, yZ), 0.2, 'rod');
        } else {
          //
          const m = pack(
            K,
            'endpost',
            P(t, l, BOT - 0.25),
            P(t, l, TOP + 0.05),
            N,
            2,
            1,
            heavy ? 0.24 : 0.2,
            heavy ? lerp(0.66, 0.54, k / (np / 2)) : 0.46,
            { ga: cw, s: S(t), lod: near },
          );
          K.member(P(t, l, BOT), P(t, l, TOP), 0.4, 'endpost');
          if (K.detail)
            for (const y of [BOT + cd / 2, TOP - cd / 2])
              strap(K, P(t, l + sd * (cw / 2 + (heavy ? 0.24 : 0.2)), y), UP, N, cd * 0.8, 0.22, m, { bolts: 2 });
          if (det)
            W.beam(P(t, l - cw / 2, yA), P(t, l + cw / 2, yA), 0.12, 0.3, UP, {
              mat: MAT.IRON,
              cast: 1,
              cl: CL.MAIN,
              s: S(t),
            });
        }
        if (sd > 0 && A.main) E.ledges.push({ s: S(t), lat: l + cw / 2 + 0.05, drop: -BOT, where: 'chord' });
      }
      for (let j = 0; j < np; j++) {
        //
        const up = j < np / 2,
          k = Math.min(j, np - 1 - j);
        const ta = j === 0 ? 0.7 : j * pn + 0.2,
          tb = j === np - 1 ? len - 0.7 : (j + 1) * pn - 0.2;
        const [tlo, thi] = up ? [ta, tb] : [tb, ta],
          ya = yIn0 + blk * 0.5,
          yb = yIn1 - blk * 0.5;
        const sw = lerp(heavy ? 0.88 : det ? 0.54 : 0.62, heavy ? 0.66 : det ? 0.44 : 0.52, k / (np / 2)),
          st = heavy ? 0.32 : 0.28,
          sm = S((ta + tb) / 2);
        const a = P(tlo, l, ya),
          b = P(thi, l, yb);
        const face_ = pack(K, 'diagonal', a, b, N, 2, 1, st, sw, {
          ga: cw - 2 * st - 0.1,
          cut0: UP,
          cut1: UP,
          s: sm,
          lod: near,
        });
        K.member(a, b, sw, 'diagonal');
        if (A.main && (j % 2 === 0 || sd > 0)) K.solid(a, b, 0.28);
        if (k >= (heavy ? 1 : det ? 9 : 0))
          M('counter', P(thi, l, ya), P(tlo, l, yb), heavy ? 0.3 : 0.26, sw * 0.8, N, {
            cut0: UP,
            cut1: UP,
            s: sm,
            camp: sd > 0 && j === 2 && det ? 2 : 0,
          });
        K.pin(P((ta + tb) / 2, l + sd * (cw / 2 - 0.05), (ya + yb) / 2), N, face_, 0.07);
      }
    }
    //
    //
    const stack = {};
    let acc = sub_;
    for (const [ta, tb, i] of ties) {
      const q = struts[0].find((z) => z.i === i),
        d = Math.min(q.d, heavy ? 0.85 : 0.6),
        y = under - acc - d / 2 - 0.01;
      stack[i] = { y, d, acc };
      acc += form === 'spreng' || form === 'creek' ? d + 0.02 : 0;
      strut('strain', P(ta - 0.5, l, y), P(tb + 0.5, l, y), N, q.w, d, { s: S(len / 2) });
    }
    if (sub_) {
      const yb = under - sub_,
        sc = heavy ? 1 : 0.8,
        ta = face(0, yb),
        tb = face(1, yb);
      strut('strain', P(ta, l, yb + 0.35 * sc), P(tb, l, yb + 0.35 * sc), N, 0.95 * sc, 0.7 * sc, { s: S(len / 2) });
      for (let j = 0; j < np; j++) {
        const a = Math.max(ta, j * pn),
          b = Math.min(tb, (j + 1) * pn),
          up = j < np / 2,
          o = { s: S((a + b) / 2), shape: SHAPE.TIE, skip: 1 };
        if (j) M('endpost', P(a, l, yb), P(a, l, under + 0.3), 0.5, 0.5 * sc, N, o);
        M('diagonal', P(up ? a : b, l, yb + 0.5 * sc), P(up ? b : a, l, under), 0.5, 0.6 * sc, N, o);
      }
    }
    for (const e of [0, 1]) {
      const list = struts[e].slice().sort((p, q) => q.y0 - p.y0),
        sg = e ? -1 : 1;
      const yt = (q) => (stack[q.i] ? stack[q.i].y - stack[q.i].d * 0.2 : under - sub_ - 0.1);
      const pt = (q, f) => [lerp(face(e, q.y0), q.t1, f), lerp(q.y0, yt(q), f)];
      const atY = (q, y) => lerp(face(e, q.y0), q.t1, (y - q.y0) / (yt(q) - q.y0));
      const atT = (q, t) => lerp(q.y0, yt(q), (t - face(e, q.y0)) / (q.t1 - face(e, q.y0)));
      list.forEach((q, i) => {
        const t0 = face(e, q.y0),
          a = P(t0, l, q.y0),
          b = P(q.t1, l, yt(q)),
          sm = S((t0 + q.t1) / 2);
        strut('strut', a, b, N, q.w, q.d, { s: sm, cut0: H, cut1: UP });
        if (sup[e]) {
          const env0 = K.env;
          K.env = sup[e].t.env || env0;
          W.flex = null;
          sup[e].bear(t0, l, q.y0 - 0.1, {
            h: q.d > 0.7 ? 1.2 : 0.8,
            w: q.w,
            shoe: heavy || det,
            reach: q.d > 0.7 ? undefined : 3,
          });
          if (heavy && i === list.length - 1) thrust(K, sup[e], l, t0, q.y0, (yt(q) - q.y0) / Math.abs(q.t1 - t0));
          K.env = env0;
          W.flex = [-1e3, 1];
        }
        if (!stack[q.i])
          M(
            'bolster',
            P(q.t1 - sg * 0.9, l, under - sub_ - 0.22),
            P(q.t1 + sg * 1.6, l, under - sub_ - 0.22),
            0.44,
            q.w,
            UP,
            { s: S(q.t1), creo: 0.2 },
          );
        if (sd > 0) {
          const [tm, ym] = pt(q, 0.5);
          M('lateral', P(tm, -g, ym), P(tm, g, ym), 0.36, 0.36, UP, { s: sm, inner: 1 });
        }
      });
      if (!list.length) continue;
      const out = list[list.length - 1],
        cl = l + sd * (out.w / 2 + (form === 'haunch' || form === 'creek' ? 0.34 : 0.12));
      const wale = (role, p, q, w = 0.4, t = 0.2) => {
        const a = P(p[0], cl, p[1]),
          b = P(q[0], cl, q[1]),
          ax = nrm(sub(b, a));
        const m = M(role, mad(a, ax, -0.6), mad(b, ax, 0.6), t, w, N, { flat: 1, s: S((p[0] + q[0]) / 2) });
        K.pin(mad(a, N, t / 2), N, m, 0.065);
        K.pin(mad(b, N, t / 2), N, m, 0.065);
        return m;
      };
      const hanger = (t, y, w = 0.42) => {
        const m = pack(K, 'endpost', P(t, l, y - 1.0), P(t, l, under + (truss ? cd : 0.2)), N, 2, 1, 0.22, w, {
          ga: out.w,
          s: S(t),
          lod: near,
        });
        if (K.detail) strap(K, P(t, l + sd * (out.w / 2 + 0.22), y), UP, N, 1.2, 0.24, m, { bolts: 2 });
        if (sd > 0) M('lateral', P(t, -g, y + 0.6), P(t, g, y + 0.6), 0.34, 0.34, UP, { s: S(t), inner: 1 });
      };
      if (form === 'haunch' || form === 'creek') {
        //
        let prev = [face(e, out.y0), out.y0],
          n = 0;
        const sc = heavy ? 1 : 0.8;
        for (let j = 1; j < np / 2; j++) {
          const t = e ? len - j * pn : j * pn;
          if ((out.t1 - t) * sg < pn * 0.5) break;
          const y = atT(out, t);
          if (under - y < 2) break;
          hanger(t, y, 0.64 * sc);
          const top = [prev[0] + sg * 0.4, under - sub_ - 0.3 - (form === 'creek' && n ? acc - sub_ - 0.3 : 0)];
          //
          const ym = n === 0 && top[1] - y > 7 ? lerp(y, top[1], 0.5) : y;
          pack(K, 'diagonal', P(top[0], l, top[1]), P(t - sg * 0.3, l, ym + 0.6), N, 2, 1, 0.3, 0.74 * sc, {
            ga: 0.24,
            s: S(t),
            lod: near,
          });
          if (ym > y) {
            pack(
              K,
              'diagonal',
              P(face(e, ym) + sg * 0.4, l, ym - 0.3),
              P(t - sg * 0.3, l, y + 0.8),
              N,
              2,
              1,
              0.3,
              0.74 * sc,
              { ga: 0.24, s: S(t), lod: near },
            );
            wale('girt', [face(e, ym), ym], [atY(out, ym), ym], 0.6, 0.26);
          }
          prev = [t, y];
          n++;
        }
      } else if (form === 'howe' && !det && under - sub_ - out.y0 > 3) {
        //
        const [tm, ym] = pt(out, 0.5);
        hanger(tm, ym, 0.5);
        M('counter', P(face(e, under) + sg * 0.4, l, under - sub_ - 0.3), P(tm - sg * 0.3, l, ym + 0.6), 0.3, 0.52, N, {
          s: S(tm),
        });
      } else if (list.length > 1) {
        if (form === 'fan') {
          for (let i = 0; i < list.length - 1; i++) {
            const y = list[i].y0 + 0.2,
              t1 = atY(out, y);
            if (Math.abs(t1 - face(e, y)) > 2) wale('girt', [face(e, y), y], [t1, y], 0.44);
          }
          if (D.fanCounter ?? 1)
            wale('brace', pt(out, 0.45), [lerp(face(e, under), list[0].t1, 0.2), under - 0.4], 0.44, 0.22);
        } else if (form === 'spreng') {
          //
          for (let i = 0; i < list.length - 1; i++) {
            const t = list[i].t1,
              y = atT(out, t);
            if (under - y > 2.5) hanger(t, y);
          }
        }
      }
    }
  }
  //
  K.at(A.tag + 'web', S(len / 2));
  K.detail = 0;
  const li = g - cw / 2,
    yl = BOT + cd / 2;
  if (truss)
    for (let j = 0; j <= np; j++) {
      const t = clamp(j * pn, 0.3, len - 0.3),
        o = { s: S(t), inner: 1 };
      M('lateral', P(t, -li, yl), P(t, li, yl), 0.32, 0.32, UP, o);
      if (j < np) {
        const a = t + 0.3,
          b = Math.min(len - 0.3, (j + 1) * pn) - 0.3,
          q = j % 2 ? 1 : -1;
        M('lateral', P(a, -li * q, yl), P(b, li * q, yl), 0.22, 0.26, UP, { ...o, shape: SHAPE.TIE });
      }
      if (j % 2 === 0 && j > 0 && j < np)
        for (const q of [1])
          M(
            'swayframe',
            P(t + q * 0.08, q * (li - 0.2), yl + 0.15),
            P(t + q * 0.08, -q * (li - 0.2), TOP - 0.5),
            0.14,
            0.28,
            H,
            { cut0: UP, cut1: UP, ...o },
          );
    }
  //
  const gapF = K.STR_BOT - TOP,
    nf = Math.max(2, Math.round(len / (D.floorPitch ?? 2.2)));
  for (let i = 0; i <= nf; i++) {
    const t = clamp((i * len) / nf, 0.4, len - 0.4),
      ext = g + cw / 2 + ((t < 2.5 && sup[0]?.t.through) || (t > len - 2.5 && sup[1]?.t.through) ? -0.1 : 0.35);
    if (gapF > 0.1) {
      const ex2 = ext > g + cw / 2 ? Math.max(ext, 2.6) : ext;
      M(
        'floor',
        P(t, K.D.walk < 0 ? -ex2 : -ext, TOP + gapF / 2),
        P(t, K.D.walk > 0 ? ex2 : ext, TOP + gapF / 2),
        gapF,
        0.34,
        UP,
        { s: S(t) },
      );
    } else M('floor', P(t, -li, TOP - 0.22), P(t, li, TOP - 0.22), 0.44, 0.32, UP, { s: S(t) });
  }
  W.flex = null;
  K.detail = 1;
  return { low };
}

//
function thrust(K, q, l, t, y, slope) {
  const { t: fr, e } = q,
    { M } = K,
    { P, fx, fw, nb } = fr;
  const back = e === 0 ? 1 : -1,
    y0 = q.y(y),
    x0 = fx(e, y0),
    lat = q.lat(t, l);
  const eFar = clamp(e + back * Math.min(2, nb), 0, nb);
  const run = Math.abs(fx(eFar, y0) - x0),
    dropY = Math.min(run * slope, fr.pitch * 2);
  if (y0 - dropY < fr.feet[eFar].foot + 0.5) return;
  pack(K, 'thrust', P(x0, lat, y0), P(fx(eFar, y0 - dropY), lat, y0 - dropY), fr.F.R, 2, 1, 0.36, 0.5, {
    s: fr.stations[e],
    inner: 1,
    skip: 1,
    lod: false,
    shape: SHAPE.TIE,
  });
  if (lat > 0)
    M('cap', P(x0, -fw(y0) - 0.8, y0 - 0.9), P(x0, fw(y0) + 0.8, y0 - 0.9), 0.45, 0.6, UP, {
      s: fr.stations[e],
      open: 3,
    });
}
