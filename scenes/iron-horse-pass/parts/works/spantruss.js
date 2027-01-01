import { MAT, SHAPE, CL, add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, UP } from './kit.js';
import { sizeHowe } from './eng.js';
import { mark } from './greatframe.js';
const CHEAP = { shape: SHAPE.TIE };
const DOWN = [0, -1, 0];
const TONES = [1.08, 0.9, 1.0, 0.95];
const TD = {
  trussDepth: 6.0,
  trussPanels: 6,
  trussGauge: 2.45,
  trussTone: 1.15,
  trussPier: 5.2,
  trussWiden: 0.9,
  trussRake: 0.03,
  trussStruts: 2,
  trussFace: 2.0,
  trussStone: 0.8,
  trussLeg: 1.15,
  trussBold: 1,
};
const opt = (K, k) => K.D[k] ?? TD[k];
let BOLD = 0;
const bd = (a, b) => (BOLD ? b : a);
const bl = (a, b) => (BOLD ? a + (b - a) * 0.4 : a);
export function planSpan(K) {
  const { T0, T1 } = K,
    L = T1 - T0;
  const depth = opt(K, 'trussDepth'),
    FB = 0.38,
    TOP = K.STR_BOT - FB,
    BOT = TOP - depth;
  const NP = Math.max(4, 2 * Math.round(opt(K, 'trussPanels') / 2));
  const BOL = 0.4,
    SHOE = 0.16;
  const ply = { n: 4, w: 0.23, g: 0.08, rows: 2, d: 0.44, gd: 0.1 };
  const CD = ply.rows * ply.d + (ply.rows - 1) * ply.gd,
    CW = ply.n * ply.w + (ply.n - 1) * ply.g;
  return {
    kind: 'truss',
    TG: opt(K, 'trussGauge'),
    NP,
    pw: L / NP,
    TOP,
    BOT,
    BOL,
    SHOE,
    FB,
    depth,
    CD,
    CW,
    ply,
    seat: BOT - SHOE - BOL,
    pier: opt(K, 'trussPier'),
  };
}
function tools(K) {
  const { W, M } = K;
  const IR = { mat: MAT.IRON, shape: SHAPE.TIE, cast: 1 };
  const near = { cl: CL.MID, keep: K.KEEP2, shadow: false };
  const close = { cl: CL.MID, keep: K.KEEP, shadow: false, small: 1 };
  const iron = (a, b, w, d, hint = UP, o = {}) =>
    W.beam(a, b, w, d, hint, { ...IR, cl: CL.MAIN, s: K.s, seed: K.R(), ...o });
  const rod = (a, b, r, o = {}) => W.rod(a, b, r, { cl: CL.MAIN, s: K.s, seed: K.R(), ...o });
  const nut = (c, n, r, o = {}) =>
    W.part(SHAPE.NUT, MAT.IRON, c, n, Math.abs(n[1]) < 0.9 ? UP : [1, 0, 0], r * 1.3, r, r, {
      cl: CL.DETAIL,
      keep: K.KEEP,
      s: K.s,
      seed: K.R(),
      cast: 1,
      ...o,
    });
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
  const box = (c, A, N, l, h, w, o = {}) => iron(mad(c, A, -l / 2), mad(c, A, l / 2), h, w, N, o);
  const strap = (c, A, N, l, w, host, nb = 2, o = near) => {
    const t = 0.04,
      p = box(mad(c, N, t / 2 - 0.004), A, N, l, t, w, { host: host || null, vis1: 1, still: 1, quiet: 1, ...o });
    mark(host, c, N);
    const side = cross(A, N);
    if (host)
      for (let i = 0; i < nb; i++)
        K.pin(
          mad(
            mad(mad(c, N, t - 0.004), A, nb === 1 ? 0 : (i / (nb - 1) - 0.5) * (l - 0.24)),
            side,
            nb > 2 ? (i % 2 ? 1 : -1) * w * 0.2 : 0,
          ),
          N,
          host,
          0.055,
        );
    return p;
  };
  const yoke = (c, ax, N, ta, td, host, w = 0.14, o = near) => {
    const N2 = nrm(mad(N, ax, -dot(N, ax)));
    mark(host, mad(c, N2, ta / 2), N2);
    return W.part(SHAPE.TIE, MAT.IRON, mad(c, ax, -w / 2), ax, N2, w, ta / 2 + 0.025, td / 2 + 0.025, {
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
  const bundle = (role, a, b, N0, na, nd, wa, wd, o = {}) => {
    const { ga = 0.07, gd = 0.07, lite = false, blocks = 0, ...q } = o;
    const ax = nrm(sub(b, a)),
      N = nrm(mad(N0, ax, -dot(N0, ax))),
      Dn = cross(ax, N);
    const TA = na * wa + (na - 1) * ga,
      TDp = nd * wd + (nd - 1) * gd,
      g0 = q.gain ?? 1;
    const slide = (off, n) => (n && Math.abs(dot(ax, n)) > 0.3 ? -dot(off, n) / dot(ax, n) : 0);
    let face = null;
    for (let i = na - 1; i >= 0; i--) {
      const outer = i === na - 1;
      if (!outer && i > 0) continue;
      const rows = !outer && lite ? 1 : nd;
      for (let j = 0; j < rows; j++) {
        const dj = rows === 1 ? 0 : (j - (nd - 1) / 2) * (wd + gd);
        const off = add(mul(N, (i - (na - 1) / 2) * (wa + ga)), mul(Dn, dj));
        const m = M(
          role,
          mad(add(a, off), ax, slide(off, q.cut0)),
          mad(add(b, off), ax, slide(off, q.cut1)),
          wa,
          rows === 1 && nd > 1 ? Math.min(TDp, 0.6) : wd,
          N,
          {
            ...(outer ? {} : CHEAP),
            ...q,
            ...(outer ? {} : { ...CHEAP, inner: 1 }),
            skip: face ? 1 : q.skip,
            gain: g0 * (outer ? TONES[j % 4] : 0.85),
          },
        );
        face ||= m;
      }
    }
    if (blocks && nd > 1 && gd > 0.03)
      for (let k = 0; k < blocks; k++) {
        const c = mad(mix(a, b, (k + 0.5) / blocks), N, (TA - wa) / 2);
        M('block', mad(c, ax, -0.2), mad(c, ax, 0.2), wa * 0.8, TDp - wd, N, {
          ...CHEAP,
          ...near,
          skip: 1,
          gain: 0.6,
          s: q.s ?? K.s,
        });
      }
    return { m: face, TA, TD: TDp, ax, N, D: Dn };
  };
  return { iron, rod, nut, casting, box, strap, yoke, bundle, near, close };
}
export function buildSpan(K) {
  const { W, E, T0, T1 } = K,
    S = K.span,
    T = tools(K);
  BOLD = opt(K, 'trussBold') > 0 ? 1 : 0;
  const envT = { hw: () => S.TG, top: S.TOP, truss: 1, tone: K.D.spanTone ?? opt(K, 'trussTone') };
  const towers = K.bearings.map((b) => planTower(K, b));
  const fan = planFan(K, towers);
  truss(K, T, envT, fan);
  if (fan) for (const tw of towers) rakers(K, T, tw, fan, envT);
  W.flex = null;
  for (const tw of towers) {
    tower(K, T, tw, fan);
    pier(K, T, tw);
  }
  W.flex = null;
  K.detail = 1;
  K.env = null;
  E.truss = {
    s0: T0,
    s1: T1,
    top: S.TOP,
    bot: S.BOT,
    seat: S.seat,
    gauge: S.TG * 2,
    halfGauge: S.TG,
    panels: S.NP,
    chordWidth: S.CW,
    kind: 'howe',
  };
}
function truss(K, T, envT, fan) {
  const { W, E, C, M, H_, R_, T0, T1, STR_BOT } = K;
  const { TG, NP, pw, TOP, BOT, CD, CW, ply, depth } = K.span,
    Ln = T1 - T0,
    sm = (T0 + T1) / 2;
  const H = H_(sm),
    Rt = R_(sm);
  const { iron, rod, nut, casting, box, strap, yoke, bundle, near, close } = T;
  const howe = sizeHowe(Ln, 60, depth - CD, NP);
  const xd = bd(0, 0.36),
    in0 = BOT + CD + xd,
    in1 = TOP - CD - xd,
    yT = TOP - CD / 2,
    yB = BOT + CD / 2,
    blk = 0.3;
  const half = NP / 2;
  const cMax = howe.panels[0].C,
    cMin = howe.panels[half - 1].C;
  const grade = (k) => clamp((howe.panels[k].C - cMin) / Math.max(1, cMax - cMin));
  K.env = envT;
  W.flex = [-1e3, 1];
  const st = (j) => T0 + j * pw;
  for (const sd of [-1, 1]) {
    const l = sd * TG,
      N = mul(Rt, sd),
      seen = sd > 0,
      o = seen ? { gain: bl(1.04, 2.2), ...(BOLD ? { silver: 0.25 } : {}) } : { ...CHEAP, gain: bd(0.85, 0.6) };
    const face = l + (sd * CW) / 2;
    K.at('truss' + sd, sm);
    K.detail = seen ? 1 : 0;
    for (const [yc, isTop] of [
      [yT, 1],
      [yB, 0],
    ]) {
      const role = isTop ? 'chord' : 'tie',
        ext = isTop ? 0.55 : 0.85,
        a0 = T0 - ext,
        a1 = T1 + ext;
      for (let r = 0; r < ply.rows; r++) {
        const gr = r ^ isTop ? xd : 0,
          y = yc + (r - (ply.rows - 1) / 2) * (ply.d + ply.gd);
        for (let i = 0; i < ply.n; i++) {
          const outer = i === ply.n - 1,
            inner = i === 0;
          if (!outer && !inner && !(seen && r === ply.rows - 1)) continue;
          const li = l + sd * ((i - (ply.n - 1) / 2) * (ply.w + ply.g) - (r ? 0 : 0.05));
          const q = outer
            ? { ...o, gain: o.gain * (r ? 1.12 : bd(0.92, 1.0)), soot: isTop ? bd(0.3, 0.1) : bd(0.12, 0.03) }
            : { ...CHEAP, skip: 1, inner: inner ? 1 : 0, gain: 0.9, soot: isTop ? 0.3 : 0.12 };
          const cuts = [a0];
          if ((outer && seen) || (seen && r === ply.rows - 1 && i === ply.n - 2)) {
            let x = T0 + pw * (0.55 + ((i * 0.37 + r * 0.83 + isTop * 0.5) % 1.3));
            while (x < T1 - pw * 0.8) {
              const f = ((x - T0) / pw) % 1;
              if (f < 0.3) x += (0.3 - f) * pw;
              else if (f > 0.7) x -= (f - 0.7) * pw;
              cuts.push(x);
              x += pw * 2;
            }
          } else cuts.push(sm + (i - 1.5) * 1.3 + r);
          cuts.push(a1);
          for (let c = 0; c + 1 < cuts.length; c++) {
            const a = cuts[c],
              b = cuts[c + 1];
            const m = M(role, C(a + 0.006, li, y), C(b - 0.006, li, y), ply.w, ply.d, N, {
              ...q,
              s: (a + b) / 2,
              skip: q.skip || (r ? 1 : 0),
            });
            if (gr) {
              const y3 = y + (r ? 1 : -1) * (ply.d / 2 + gr / 2 + 0.02),
                e3 = 0.3;
              M(
                role,
                C(Math.max(a, T0 - e3) + 0.006, li - sd * 0.03, y3),
                C(Math.min(b, T1 + e3) - 0.006, li - sd * 0.03, y3),
                ply.w,
                gr - 0.04,
                N,
                { ...q, gain: q.gain * 0.95, s: (a + b) / 2, skip: 1 },
              );
            }
            if (!outer || !seen) continue;
            if (c) {
              if (!isTop) {
                const fc = li + ply.w / 2;
                strap(C(a, fc, y), H, N, 1.6, 0.26, m, 5, BOLD ? near : { cl: CL.MAIN, shadow: false });
                for (const d of [-0.83, 0.83]) box(C(a + d, fc + 0.03, y), H, N, 0.1, 0.08, 0.3, close);
              } else {
                const f = M('block', C(a - 0.65, face + 0.04, y), C(a + 0.65, face + 0.04, y), 0.08, 0.3, N, {
                  flat: 1,
                  skip: 1,
                  onto: 1,
                  s: a,
                  gain: 0.95,
                  ...near,
                });
                for (const d of [-0.48, -0.2, 0.2, 0.48])
                  K.pin(C(a + d, face + 0.08, y + (Math.abs(d) > 0.3 ? 0.06 : -0.06)), N, f, 0.05);
              }
            }
            for (let x = a + 1.1; x < b - 0.9; x += 1.55)
              K.pin(C(x, li + ply.w / 2, y + (((x * 3) | 0) % 2 ? 0.08 : -0.08)), N, m, 0.055);
          }
        }
      }
      if (seen) {
        for (let x = T0 + 1.2; x < T1 - 1; x += pw / 2) {
          M('block', C(x - 0.18, face - 0.14, yc), C(x + 0.18, face - 0.14, yc), 0.2, ply.gd + 0.04, N, {
            ...CHEAP,
            ...near,
            skip: 1,
            gain: 0.55,
            s: x,
          });
          if (isTop || (x | 0) % 2)
            M(
              'block',
              C(x + 0.5, l - CW / 2 + 0.1, yc + CD / 2 - 0.12),
              C(x + 0.5, l + CW / 2 - 0.1, yc + CD / 2 - 0.12),
              0.16,
              0.3,
              UP,
              { ...CHEAP, ...near, skip: 1, gain: 0.7, s: x },
            );
        }
      }
      K.member(C(T0, l, yc), C(T1, l, yc), CD, isTop ? 'chord-top' : 'chord-bottom');
      K.solid(C(T0, l, yc), C(T1, l, yc), 0.45);
    }
    for (const [s, d] of [
      [T0, 1],
      [T1, -1],
    ]) {
      K.at('tend' + s + sd, s);
      const a = C(s, l, in0),
        b = C(s, l, in1);
      const e = bundle('endpost', a, b, N, 3, 2, 0.3, bd(0.36, 0.42), {
        ...o,
        ...(BOLD && seen && d > 0 ? { gain: 1.1, silver: 0 } : {}),
        ga: 0.08,
        gd: 0.08,
        lite: !seen,
        blocks: seen ? 3 : 0,
      });
      if (seen) for (const f of [0.22, 0.78]) yoke(mix(a, b, f), UP, N, e.TA, e.TD, e.m);
      casting(C(s + d * 0.9, l, in0), UP, H, CW - 0.1, blk, 1.0);
      if (seen) K.solid(C(s, l, BOT + CD), C(s, l, TOP - CD), 0.35);
    }
    for (let j = 1; j < NP; j++) {
      const s = st(j),
        k = Math.min(j, NP - j),
        g = 1 - (k - 1) / Math.max(1, half - 1);
      K.at('tj' + j + sd, s);
      const bw = lerp(1.15, 1.45, g) + bd(0, 0.15);
      casting(C(s, l, in0), UP, H, CW - 0.08, blk, bw);
      casting(C(s, l, in1), DOWN, H, CW - 0.08, blk, bw);
      const r0 = Math.max(howe.rods[j] / 2, lerp(0.05, 0.07, g)),
        r = r0 * bd(1, 1.7);
      const nr = g > 0.6 ? 3 : 2,
        sp = bd(0.22, 0.32);
      const gw = (nr - 1) * sp + 0.26,
        yA = BOT - 0.06,
        yZ = TOP + 0.06;
      for (const y of [yA, yZ])
        iron(C(s, l - CW / 2 - 0.08, y), C(s, l + CW / 2 + 0.08, y), 0.14, gw, UP, y === yZ && !seen ? near : {});
      const lo = l + sd * (CW / 2 - ply.w - ply.g / 2 + 0.02);
      const under = fan && Math.min(s - T0, T1 - s) > fan.sx - 0.3;
      const yEnd = under ? BOT - 0.1 : yA - 0.28;
      if (seen) {
        for (let i = 0; i < nr; i++) {
          const x = s + (i - (nr - 1) / 2) * sp;
          rod(C(x, lo, yEnd), C(x, lo, yZ + 0.2), r);
          if (!under) nut(C(x, lo, yA - 0.06), DOWN, Math.min(0.095, r * 1.6), { keep: K.KEEP2 });
          nut(C(x, lo, yZ + 0.06), UP, Math.min(0.095, r * 1.6));
          const yt = lerp(in0, in1, 0.36) + (i % 2) * 0.12;
          rod(C(x, lo, yt - 0.26), C(x, lo, yt + 0.26), r * 1.75, { ...near, cast: 1 });
        }
        rod(C(s, l - sd * 0.15, yEnd), C(s, l - sd * 0.15, yZ + 0.15), r, { ...near });
        for (const y of [yB, yT]) strap(C(s, face, y), UP, N, CD * 0.86, 0.2, null, 0);
        for (const y of [yB - 0.23, yB + 0.23]) nut(C(s, face + 0.035, y), N, 0.06);
        E.ledges.push({ s, lat: face + 0.05, drop: -BOT, where: 'chord' });
      } else {
        iron(C(s, l + 0.3, yEnd), C(s, l + 0.3, yZ + 0.1), r * 3, bd(0.5, 0.4), H);
      }
      K.member(C(s, l, BOT), C(s, l, TOP), r0 * 2 * nr, 'rod');
    }
    for (let j = 0; j < NP; j++) {
      const left = j < half,
        k = Math.min(j, NP - 1 - j),
        g = grade(k);
      const gp = bd(0.36, 0.5),
        ge = bd(0.92, 1.0),
        ta = st(j) + (j ? gp : ge),
        tb = st(j + 1) - (j < NP - 1 ? gp : ge);
      const [x0, x1] = left ? [ta, tb] : [tb, ta],
        m = (ta + tb) / 2;
      const ya = in0 + blk * 0.6,
        yb = in1 - blk * 0.6;
      K.at('tp' + j + sd, m);
      const sz = lerp(bd(0.58, 0.74), bd(0.86, 1.0), g),
        th = 0.3,
        off = CW / 2 - th / 2 - 0.04;
      const cut = { cut0: UP, cut1: UP },
        counter = k >= Math.max(1, half - 1 - (half > 3 ? 1 : 0));
      if (seen) {
        const a = C(x0, l + off, ya),
          b = C(x1, l + off, yb);
        const d = bundle('diagonal', a, b, N, 1, 2, th, (sz - 0.05) / 2, {
          ...cut,
          gd: bd(0.05, 0.03),
          gain: bl(1.3, 2.3),
          ...(BOLD ? { silver: 0.25 } : {}),
        });
        for (const u of counter ? [0.25, 0.75] : [0.5]) yoke(mix(a, b, u), d.ax, N, th, sz, d.m, 0.14);
        M('diagonal', C(x0, l - off, ya), C(x1, l - off, yb), th, Math.min(sz, bd(0.6, 0.8)), N, {
          ...cut,
          ...CHEAP,
          inner: 1,
          skip: 1,
          gain: 0.9,
        });
        {
          const sa = st(j) + (j ? 0.36 : 0.92),
            sb = st(j + 1) - (j < NP - 1 ? 0.36 : 0.92);
          K.solid(C(left ? sa : sb, l, BOT + CD + blk * 0.6), C(left ? sb : sa, l, TOP - CD - blk * 0.6), 0.35);
        }
        if (counter) K.pin(C(m, l + off + th / 2, (ya + yb) / 2), N, d.m, 0.08);
        else
          for (const u of [0.35, 0.65]) {
            const c = mix(C(x0, l, ya), C(x1, l, yb), u);
            M('block', mad(c, Rt, -off), mad(c, Rt, off), 0.3, 0.36, UP, { ...CHEAP, ...near, skip: 1, inner: 1 });
          }
      } else M('diagonal', C(x0, l, ya), C(x1, l, yb), 0.36, Math.min(sz, bd(0.62, 0.55)), N, { ...cut, ...o });
      if (counter)
        M('counter', C(x1, l, ya), C(x0, l, yb), 0.24, bd(0.34, 0.4), N, {
          ...cut,
          skip: 1,
          gain: bl(1.0, 1.8),
          ...(seen ? {} : CHEAP),
          ...(seen && left ? { camp: 1 } : {}),
        });
    }
  }
  K.at('tfloor', sm);
  K.detail = 1;
  const ext = TG + CW / 2 + 0.3,
    li = TG - CW / 2,
    fy = (STR_BOT + TOP) / 2,
    FB = STR_BOT - TOP;
  const nf = NP * 3;
  for (let i = 0; i <= nf; i++) {
    const s = clamp(
      T0 + (i * Ln) / nf + (i % 3 === 0 ? (i === nf ? -0.1 : i === 0 ? 0.1 : 0.62) : 0.2),
      T0 + 0.1,
      T1 - 0.1,
    );
    const m = M('strain', C(s, -ext, fy), C(s, ext, fy), FB, 0.3, UP, { s, open: 3, creo: 0.25, gain: 0.95, skip: 1 });
    if (i % 3 === 1) K.pin(C(s, ext, fy), Rt, m, 0.05);
  }
  K.at('tweb', sm);
  const w = { inner: 1, ...CHEAP, skip: 1 };
  for (let j = 0; j <= NP; j++) {
    const s = clamp(st(j), T0 + 0.05, T1 - 0.05),
      sx = s;
    M('lateral', C(sx, -li, yB), C(sx, li, yB), 0.3, 0.28, UP, { ...w, s });
    if (j < NP) {
      const a = sx + 0.35,
        b = st(j + 1) - 0.35,
        q = j % 2 ? 1 : -1,
        ww = li - 0.08;
      const p0 = C(a, -ww * q, yB),
        p1 = C(b, ww * q, yB),
        r0 = C(a, ww * q, yB),
        r1 = C(b, -ww * q, yB);
      M('lateral', p0, p1, 0.2, 0.24, UP, { ...w, s, cut0: Rt, cut1: Rt });
      const c = mix(r0, r1, 0.5),
        d = nrm(sub(r1, r0)),
        n0 = nrm(cross(sub(p1, p0), UP));
      M('lateral', r0, mad(c, d, -0.16), 0.196, 0.24, UP, { ...w, s, cut0: Rt, cut1: n0 });
      M('lateral', mad(c, d, 0.16), r1, 0.196, 0.24, UP, { ...w, s, cut0: n0, cut1: Rt });
      for (const [p, e] of [
        [p0, -q],
        [r1, -q],
      ]) {
        const o = mad(p, Rt, e * 0.04);
        iron(mad(o, H, -0.22), mad(o, H, 0.22), 0.26, 0.12, UP, { ...close, s });
      }
      for (const e of [-1, 1])
        rod(C(a + 0.3, -li * e, in1 + 0.12 + e * 0.04), C(b - 0.3, li * e, in1 + 0.12 + e * 0.04), 0.03, {
          ...near,
          s,
        });
    }
    if (j % 2 === 0 || j === half) {
      const lo = yB + 0.15,
        hi = in1 - 0.14;
      M('lateral', C(sx, -li, hi + 0.12), C(sx, li, hi + 0.12), 0.24, 0.26, UP, { ...w, s });
      for (const q of [-1, 1])
        M('swayframe', C(sx + q * 0.07, q * (li - 0.15), lo), C(sx + q * 0.07, -q * (li - 0.15), hi), 0.13, 0.26, H, {
          ...w,
          s,
          cut0: UP,
          cut1: UP,
        });
    }
  }
  W.flex = null;
}
const LEG = { a: 0.36, c: 0.32, g: 0.07, n: 3 };
LEG.p = LEG.a + LEG.g;
LEG.q = LEG.c + LEG.g;
LEG.ht = (LEG.n * LEG.a + (LEG.n - 1) * LEG.g) / 2;
LEG.hl = LEG.c + LEG.g / 2;
function planTower(K, b) {
  const { D, C, CAP_BOT, SILL, line, PITCH } = K,
    { seat, pier } = K.span,
    TL = D.towerLen;
  const s = b.s,
    dir = b.dir,
    capD = 0.4,
    head = seat - capD,
    F = b.F;
  const g = (t, l) => F.g(-dir * t, l);
  const ref = b.gT ?? g(TL / 2, 1.5);
  let foot = b.foot;
  const g0 = b.foot - SILL - pier;
  let best = null;
  for (let k = 2; k < 40; k++) {
    const h = line(k) - SILL - g0;
    if (h < 3.0) break;
    if (h <= 6.6 && line(k) < head - 8 && (!best || Math.abs(h - pier) < Math.abs(best.h - pier))) best = { k, h };
  }
  if (best && Math.abs(foot - line(best.k)) > 0.01) {
    foot = line(best.k);
    for (const q of b.tower || [b]) {
      q.L = [CAP_BOT];
      for (let k = 1; k <= best.k; k++) q.L.push(line(k));
      q.foot = foot;
      q.base = foot - SILL;
      q.H = CAP_BOT - foot;
      const n = q.L.length - 1;
      q.st = [];
      for (let k = 0; k < n; k++)
        q.st.push({ k, yT: q.L[k] - (k ? SILL : 0), yB: q.L[k + 1], bottom: k === n - 1, posts: [] });
    }
  }
  const widen = opt(K, 'trussWiden');
  const room = Math.max(0.3, (D.maxHalf ?? 11.5) + 0.3 - b.ub(foot) - LEG.hl);
  const wd = Math.min(widen, room);
  const ub = (y) => b.ub(y) + wd * lerp(0.35, 1, clamp((head - y) / 16));
  const lim = Math.min(ref, g0) - 4.5;
  const edge = (l) => {
    let t = TL;
    if (g(t, l) < lim) return 99;
    while (t > -3 && g(t - 0.25, l) > lim) t -= 0.25;
    return t;
  };
  const es = [];
  for (let l = 0; l <= ub(foot); l += 1.5) es.push(edge(l));
  es.sort((p, q) => p - q);
  const lip = es[Math.floor(es.length * 0.7)];
  const dep = (y) => Math.max(0, head - y),
    H0 = Math.max(1, dep(foot));
  const t0 = 0.7,
    tEnd = clamp(Math.max(t0 - opt(K, 'trussRake') * H0, (lip > 50 ? 0 : lip) + LEG.ht + 0.35), -0.6, t0);
  const rake = (t0 - tEnd) / H0;
  const tF = (y) => t0 - rake * dep(y);
  const rear = TL - LEG.ht + 0.12;
  const X = (t) => s - dir * t;
  const P = (t, l, y) => C(X(t), l, y);
  const L = [head];
  for (const y of b.L.slice(1, -1)) if (y < head - 1.6 && y > foot + 1.5) L.push(y);
  L.push(foot);
  return {
    b,
    s,
    dir,
    TL,
    capD,
    head,
    foot,
    ub,
    wd,
    tF,
    rear,
    X,
    P,
    L,
    TS: 0.38,
    H: F.H,
    R: F.R,
    F,
    out: mul(F.H, dir),
    g,
    ref,
    lim,
    lip,
    g0,
  };
}
function planFan(K, towers) {
  const n = opt(K, 'trussStruts');
  if (!n) return null;
  const { BOT, pw, NP, TG } = K.span,
    { line } = K;
  const tw = towers[0],
    head = tw.head,
    room = Math.max(...towers.map((t) => t.foot));
  let k1 = 1;
  while (line(k1) > head - 1.6) k1++;
  const y1 = line(k1),
    y2 = line(k1 + 1);
  if (room > y2 - 3) return null;
  const reach = Math.min(2, NP / 2 - 1);
  const SB = 0.36,
    lift = 0.45;
  const shoeX = (y) => -Math.min(...towers.map((t) => t.tF(y))) + LEG.ht + 0.32;
  const yS1 = y1 + lift,
    yS2 = y2 + lift,
    yH = BOT - SB - 0.14;
  const list = [];
  const mk = (lvl, j, f, h, heavy) => {
    const y0 = lvl === 2 ? yS2 : yS1,
      x0 = shoeX(y0) + f;
    let x1 = j * pw + h;
    const rise = yH - y0,
      maxRun = Math.sqrt(Math.max(0, 11.8 * 11.8 - rise * rise));
    if (x1 - x0 > maxRun) x1 = x0 + maxRun;
    list.push({ lvl, j, x0, y0, x1, y1: yH, heavy, L: Math.hypot(x1 - x0, rise), line: lvl === 2 ? y2 : y1 });
  };
  if (reach >= 2) {
    mk(2, 2, 0, -0.3, 1);
    if (n >= 3) mk(2, 1, 0, -0.5, 0);
    mk(1, 1, 0, n >= 3 ? -1.3 : -0.3, 0);
  } else mk(1, 1, 0, -0.3, 1);
  const low = Math.min(...list.map((q) => q.y0));
  const legAt = (y) => Math.max(TG, Math.min(...towers.map((t) => t.ub(y))) - 0.05),
    lF = legAt(low);
  const l0 = TG + 0.12,
    lat = (y) => lerp(l0, lF, clamp((yH - y) / (yH - low)));
  for (const q of list) {
    const lf = legAt(q.y0);
    q.lat = (y) => lerp(l0, lf, clamp((yH - y) / (yH - q.y0)));
  }
  return {
    list,
    y1,
    y2,
    yS1,
    yS2,
    yH,
    SB,
    lift,
    lat,
    lF,
    sx: Math.min(...list.map((q) => q.x1)) - 0.8,
    reach: Math.max(...list.map((q) => q.j)),
  };
}
function rakers(K, T, tw, fan, envT) {
  const { W, C, M, T0, T1 } = K,
    { TG, BOT, pw, CW } = K.span,
    { s, dir, H, R } = tw;
  const { bundle, box, casting, yoke, strap, near } = T;
  const Q = (sd, x, y, o = 0, q = fan.list[0]) => C(s + dir * x, sd * (q.lat(y) + o), y);
  const xAt = (q, y) => lerp(q.x0, q.x1, (y - q.y0) / (q.y1 - q.y0));
  const main = fan.list[0],
    ys = BOT - fan.SB / 2 - 0.01;
  W.flex = [-1e3, 1];
  for (const sd of [-1, 1]) {
    const seen = sd > 0,
      N = mul(R, sd),
      l = sd * TG;
    K.env = { hw: (y) => fan.lat(y), top: BOT, truss: 1, tone: envT.tone };
    K.at('fan' + s + sd, s + dir * 4);
    K.detail = seen ? 1 : 0;
    const o = seen ? { gain: (dir > 0 ? 1.5 : 1.3) + bl(0, 0.9) } : { ...CHEAP, gain: bd(0.85, 0.75) };
    if (dir > 0) {
      const a = T0 + fan.sx,
        b = T1 - fan.sx,
        mid = (a + b) / 2;
      for (const e of seen ? [-0.29, 0.29] : [0])
        for (const [u, v] of [
          [a, mid + e * 4],
          [mid + e * 4, b],
        ])
          M('strain', C(u + 0.005, l + e, ys), C(v - 0.005, l + e, ys), 0.34, 0.5, UP, {
            ...o,
            s: (u + v) / 2,
            creo: 0.1,
            skip: e < 0 ? 1 : 0,
            gain: o.gain * bd(0.82, 1.0),
          });
      if (seen) for (let x = a + 0.4; x < b; x += pw / 2) strap(C(x, l + 0.53, ys + 0.22), UP, N, 0.8, 0.16, null, 0);
    }
    for (const q of fan.list) {
      const wd = (q.heavy ? 0.4 : 0.3) + bd(0, 0.12),
        wa = 0.3,
        gd = bd(0.06, 0.04);
      let B;
      const f = Q(sd, q.x0, q.y0, 0, q),
        h = Q(sd, q.x1, q.y1, 0, q),
        sm = s + (dir * (q.x0 + q.x1)) / 2;
      if (seen) {
        B = bundle('thrust', f, h, N, 2, 2, wa, wd, { ...o, gd, ga: 0.08, cut0: H, cut1: UP, lite: !q.heavy, s: sm });
        for (const u of q.L > 8 ? [0.25, 0.62, 0.82] : q.L > 5 ? [0.33, 0.68] : [0.55])
          yoke(mix(f, h, u), B.ax, N, B.TA, B.TD, B.m, 0.16);
        K.solid(f, h, 0.35);
      } else {
        const d = Math.min(0.62, 2 * wd + gd),
          m = M('thrust', f, h, 0.36, d, N, { ...o, cut0: H, cut1: UP, s: sm });
        B = { m, TA: 0.36, TD: d, ax: nrm(sub(h, f)) };
      }
      if (q.heavy || !fan.list.some((z) => z !== q && z.lvl === q.lvl && z.heavy)) {
        const sh = q.heavy ? 1.5 : 1.15,
          back = mad(f, tw.out, -0.3);
        box(mad(back, tw.out, 0.06), UP, tw.out, sh + 0.4, 0.14, Math.max(B.TA, 0.6) + 0.3);
        casting(mad(back, tw.out, 0.12), tw.out, UP, Math.max(B.TA, 0.6) + 0.1, 0.5, sh);
        yoke(mad(f, B.ax, 0.5), B.ax, N, B.TA + 0.05, B.TD + 0.05, B.m, 0.45, {});
      }
      casting(
        C(s + dir * q.x1, l + sd * 0.1, BOT - fan.SB),
        DOWN,
        H,
        Math.max(B.TA, 0.6) + 0.16,
        0.34,
        q.heavy ? 1.5 : 1.15,
      );
      if (seen) yoke(mad(h, B.ax, -0.5), B.ax, N, B.TA + 0.05, B.TD + 0.05, B.m, 0.36, { shadow: false });
    }
    if (main.lvl === 2) {
      const y = fan.yS1,
        xe = xAt(main, y),
        xs = -tw.tF(y) - 0.75,
        sl = (main.x1 - main.x0) / (main.y1 - main.y0);
      const Wq = (x, yy, o) => C(s + dir * x, sd * (main.lat(y) + o), yy);
      const cut1 = nrm(add(mul(H, dir / Math.hypot(1, sl)), [0, -sl / Math.hypot(1, sl), 0]));
      const tip = bd(0.43, 0.54) * Math.hypot(1, sl) + 0.22;
      for (const e of seen ? [1, -1] : [1]) {
        const off = e * (seen ? 0.42 : 0.26);
        if (e < 0) {
          M('girt', Wq(xs + 0.4, y, off), Wq(xe + tip, y, off), 0.16, 0.45, N, {
            flat: 1,
            ...CHEAP,
            inner: 1,
            skip: 1,
            gain: 0.9,
            cut1,
          });
          continue;
        }
        for (const d of seen ? [-0.17, 0.17] : [0]) {
          const m = M('girt', Wq(xs, y + d, off), Wq(xe + d * sl + tip, y + d, off), 0.16, seen ? 0.3 : 0.45, N, {
            flat: 1,
            ...o,
            cut1,
            gain: o.gain * (d < 0 ? 0.85 : 0.95),
            ...(d < 0 ? { skip: 1 } : {}),
          });
          if (seen)
            for (const q of fan.list)
              if (q.lvl === 2)
                for (const u of [-0.2, 0.2]) K.pin(Wq(xAt(q, y + d) + u, y + d, off + 0.08), N, m, 0.065);
        }
      }
    }
  }
  K.env = envT;
  K.at('fanx' + s, s + dir * 4);
  K.detail = 0;
  const at = (sd, u, o = 0) => {
    const y = lerp(main.y0, main.y1, u);
    return Q(sd, xAt(main, y), y, o);
  };
  const w = { inner: 1, ...CHEAP, skip: 1 };
  const u1 = main.lvl === 2 ? (fan.yS1 - main.y0) / (main.y1 - main.y0) : 0.5;
  for (const u of [u1, 0.92])
    M('strut', at(-1, u, 0.4), at(1, u, 0.4), 0.32, 0.32, UP, { ...CHEAP, skip: 1, gain: 0.95 });
  for (const [a, b] of [
    [0.15, u1 - 0.05],
    [u1 + 0.05, 0.88],
  ]) {
    M('lateral', at(-1, a), at(1, b), 0.16, 0.26, UP, w);
    M('lateral', at(1, a), at(-1, b), 0.16, 0.26, UP, w);
  }
  W.flex = null;
  K.detail = 1;
}
function tower(K, T, tw, fan) {
  const { W, M, CAP_TOP, CAP_BOT, CAP_D, SILL, SC, A } = K;
  const { TG, BOT, BOL, SHOE, CW, seat } = K.span;
  const { b, s, dir, TL, capD, head, ub, tF, rear, X, P, L, TS, H, R } = tw;
  const { bundle, box, yoke, strap, iron, near, close } = T;
  const { a: la, c: lc, p: pt, q: pq, ht, hl } = LEG;
  const env = { hw: ub, top: head, tower: 1, tone: 1.05 };
  const lift = (dir > 0 ? opt(K, 'trussFace') : 1.2) + bl(0, 0.3),
    legG = opt(K, 'trussLeg') + bl(0, 0.8),
    x4 = bd(0, pt);
  const envF = { hw: () => 0.3, top: head, tower: 1, tone: 1.1 };
  K.env = env;
  W.flex = b.flex;
  K.at('tower' + s, X(TL / 2));
  K.detail = 1;
  const pony = 1.85,
    yBol = seat + BOL / 2,
    rp = TL - 0.02;
  for (const sd of [-1, 1]) {
    const l = sd * TG,
      seen = sd > 0,
      N = mul(R, sd),
      o = seen ? {} : CHEAP;
    K.detail = seen ? 1 : 0;
    for (const e of seen ? [-0.4, 0, 0.4] : [-0.3, 0.3])
      M('bolster', P(TL + 0.4, l + e, yBol), P(-1.05, l + e, yBol), BOL, seen ? 0.34 : 0.36, UP, {
        creo: 0.2,
        ...o,
        skip: seen && e < 0.3 ? 1 : 0,
        gain: e > 0 ? 1.1 : 0.92,
      });
    M('bolster', P(TL + 0.2, sd * SC, yBol), P(pony - 0.5, sd * SC, yBol), BOL, 0.36, UP, { inner: 1, ...CHEAP });
    box(P(0.1, l, BOT - SHOE / 2), H, UP, 2.0, SHOE, CW + 0.2);
    if (seen) {
      for (const t of [-0.6, 0.8])
        box(P(t, l + CW / 2 + 0.04, BOT + 0.15), UP, N, 0.6, 0.07, 0.24, { cl: CL.MAIN, shadow: false });
      for (let i = 0; i < 5; i++)
        T.rod(
          P(-0.6 + i * 0.35, l + CW / 2, BOT - SHOE / 2),
          P(-0.6 + i * 0.35, l + CW / 2 + 0.16, BOT - SHOE / 2),
          0.065,
          close,
        );
    }
    for (const e of seen ? [-0.26, 0.26] : [0])
      M('sill', P(TL + 0.3, l + e, seat + BOL + 0.18), P(pony - 0.6, l + e, seat + BOL + 0.18), 0.36, 0.36, UP, {
        ...o,
        skip: 1,
        creo: 0.15,
      });
  }
  const y0 = seat + BOL + 0.36;
  for (const t of [pony, rear]) {
    const isR = t === rear,
      cw = 3.0;
    M('cap', P(t, -cw, CAP_TOP - CAP_D / 2), P(t, cw, CAP_TOP - CAP_D / 2), CAP_D, 0.4, UP, { open: 3, s: X(t) });
    K.solid(P(t, -cw, CAP_TOP - 0.18), P(t, cw, CAP_TOP - 0.18), 0.2);
    K.corbels(K, X(t), 0.9, 0.9);
    for (const sd of [-1, 1]) {
      const N = mul(R, sd),
        seen = sd > 0;
      M('post', P(t, sd * SC, seat), P(t, sd * SC, CAP_BOT), 0.34, 0.34, H, { inner: 1, ...CHEAP });
      const a = P(t, sd * TG, y0),
        c = P(t, sd * TG, CAP_BOT);
      const e = bundle('post', a, c, N, 2, 2, 0.32, 0.36, {
        ...(seen ? { gain: legG } : CHEAP),
        lite: true,
        blocks: seen ? 3 : 0,
      });
      if (seen) yoke(mix(a, c, 0.5), UP, N, e.TA, e.TD, e.m);
      if (isR)
        M('batter', P(rp, sd * b.ub(seat), seat), P(rp, sd * b.ub(CAP_BOT), CAP_BOT), A, A, H, {
          cut0: UP,
          cut1: UP,
          ...(seen ? {} : CHEAP),
        });
    }
    for (const q of [-1, 1])
      K.lap(
        'sway',
        (u, v) => P(t + q * 0.47, u, v),
        mul(H, -dir * q),
        -q * TG,
        y0 + 0.5,
        q * TG,
        CAP_BOT - 0.5,
        0.12,
        0.3,
        null,
        { e0: 0.3, opt: { ...CHEAP, env: envF, gain: isR ? 1 : lift * 0.8 } },
      );
  }
  M('cap', P(rp, -2.6, CAP_TOP - CAP_D / 2), P(rp, 2.6, CAP_TOP - CAP_D / 2), CAP_D * 0.97, A, UP, {
    open: 3,
    s: X(rp),
    ...CHEAP,
  });
  for (const sd of [-1, 1]) {
    const N = mul(R, sd),
      seen = sd > 0;
    K.detail = seen ? 1 : 0;
    const lo = y0 + 0.3,
      hi = CAP_BOT - 0.3,
      i0 = pony + 0.4,
      i1 = rear - 0.4;
    cross4(K, (t, y, d) => P(t, sd * (TG + 0.12 + d), y), N, H, [i0, lo], [i1, hi], [i1, lo], [i0, hi], seen, {
      ...(seen ? { gain: 1.1 } : CHEAP),
    });
  }
  const hw0 = ub(head) + hl + 0.5;
  for (const t of [tF(head), (tF(head) + rear) / 2, rear])
    for (const e of t === tF(head) || t === rear ? [-pt, 0, pt] : [0]) {
      const fr = t === tF(head) && e < 0;
      M('cap', P(t + e, -hw0, seat - capD / 2), P(t + e, hw0, seat - capD / 2), capD, la, UP, {
        open: 3,
        ...(fr ? { env: envF, gain: lift * 0.85 } : CHEAP),
        skip: 1,
      });
    }
  const legs = [
    { f: tF, front: 1 },
    { f: () => rear, front: 0 },
  ];
  const isThrust = (y) => fan && fan.list.some((q) => Math.abs(q.line - y) < 0.05);
  for (let k = 0; k + 1 < L.length; k++) {
    if (BOLD && k + 2 === L.length && k > 2 && L[k] - 0.4 - (b.base - 0.04) > 1) break;
    const yT = L[k] - (k ? TS : 0),
      yB = L[k + 1],
      bottom = k + 2 === L.length,
      hh = yT - yB;
    W.flex = k < 3 ? b.flex : null;
    K.at('tower' + s + '.' + k, X(TL / 2));
    const fine = k < 6,
      o = fine ? {} : CHEAP,
      capital = k === 0 && hh < 3.3;
    const sd_ = bottom ? SILL : TS,
      w = ub(yB - sd_) + hl + (bottom ? 0.3 : 0.5);
    const thr = isThrust(yB);
    const foot_ = bottom ? 1 : 0.5;
    for (const g of legs) {
      const t0 = g.f(yB),
        t1 = g.f(yT);
      for (const e of fine || g.front ? [-pt, pt] : [0]) {
        const fr = g.front && e < 0;
        M('sill', P(t0 + e, -w, yB - sd_ / 2), P(t0 + e, w, yB - sd_ / 2), sd_, la, UP, {
          open: 3,
          foot: bottom ? 1 : 0,
          creo: bottom ? 0.35 : 0,
          skip: 1,
          ...CHEAP,
          ...(fr ? { env: envF, gain: lift } : {}),
        });
      }
      if (fine)
        M('sill', P(t0, -w + 0.1, yB - sd_ / 2), P(t0, w - 0.1, yB - sd_ / 2), sd_ * 0.97, la, UP, {
          skip: 1,
          ...CHEAP,
          inner: 1,
        });
      for (const sd of [-1, 1]) {
        const seen = sd > 0,
          N = nrm([R[0] * sd, b.bat, R[2] * sd]);
        const stick = (e, d, q) =>
          M('batter', P(t0 + e, sd * (ub(yB) + d), yB), P(t1 + e, sd * (ub(yT) + d), yT), la + bd(0, 0.03), lc, H, {
            cut0: UP,
            cut1: UP,
            foot: foot_,
            ...q,
          });
        const inw = g.front ? 1 : -1;
        for (let i = 0; i < (BOLD ? 4 : 3); i++) {
          const e = i < 3 ? (i - 1) * pt : inw * 2 * pt,
            faceOut = g.front ? i === 0 : i === 2;
          if (seen || i !== 1)
            stick(e, pq / 2, {
              skip: i ? 1 : 0,
              gain: legG * TONES[(i + k) % 4],
              ...(seen ? o : CHEAP),
              ...(BOLD && seen ? { silver: 0.25 } : {}),
            });
          if (faceOut || (!seen && i === 1) || (BOLD && seen && g.front))
            stick(e, -pq / 2, {
              skip: 1,
              ...CHEAP,
              ...(g.front && faceOut
                ? { env: envF, gain: lift * 0.95 }
                : BOLD && seen
                  ? { gain: legG * 0.9 }
                  : { inner: 1 }),
            });
        }
        if (seen) {
          if (fine)
            for (const u of hh > 3 ? [0.28, 0.72] : [0.5]) {
              const y = lerp(yB, yT, u),
                t = g.f(y) + (inw * x4) / 2;
              M('block', P(t - 0.5, ub(y) + pq / 2 - 0.03, y), P(t + 0.5, ub(y) + pq / 2 - 0.03, y), 0.22, 0.4, N, {
                ...CHEAP,
                ...near,
                skip: 1,
                gain: 0.5,
              });
              box(P(t, ub(y) + hl + 0.015, y), H, N, 2 * ht + x4 + 0.05, 0.04, 0.15, { ...near, vis1: 1, quiet: 1 });
            }
          if (k < 2) K.solid(P(t0, ub(yB), yB), P(t1, ub(yT), yT), 0.5);
        }
        if (!g.front) {
          M('batter', P(rp, sd * b.ub(yB), yB), P(rp, sd * b.ub(yT), yT), A, A, H, {
            cut0: UP,
            cut1: UP,
            skip: 1,
            ...(seen ? o : CHEAP),
          });
          if (seen)
            for (const y of [yB + 0.16, yT - 0.3])
              M('sill', P(rp - 0.05, b.ub(y) - 0.3, y), P(rp - 0.05, ub(y) + 0.2, y), 0.3, 0.3, UP, {
                ...CHEAP,
                skip: 1,
              });
        }
        const po = g.front ? { ...CHEAP, env: envF, gain: lift * (sd > 0 ? 0.95 : 0.8) } : { ...CHEAP, inner: 1 };
        const e = g.front ? -pt : pt;
        const us = [SC];
        for (let u = SC + 3.1; ub(yT) - u > 1.7; u += 3.1) us.push(u);
        us.forEach((u, i) => {
          if (!g.front && i > 0 && (i + k) % 2) return;
          M('post', P(t0 + e, sd * u, yB), P(t1 + e, sd * u, yT), 0.34, 0.34, H, { cut0: UP, cut1: UP, ...po });
          if (g.front && i < bd(2, 9))
            M('post', P(t0 + e, sd * (u + 0.41), yB), P(t1 + e, sd * (u + 0.41), yT), 0.34, 0.32, H, {
              cut0: UP,
              cut1: UP,
              ...po,
              skip: 1,
              gain: po.gain * 0.9,
            });
        });
      }
    }
    if (k >= 3)
      for (const sd of [-1, 1])
        M(
          'post',
          P((tF(yB) + rear) / 2, sd * (ub(yB) - 0.75), yB),
          P((tF(yT) + rear) / 2, sd * (ub(yT) - 0.75), yT),
          0.32,
          0.32,
          H,
          { cut0: UP, cut1: UP, inner: 1, ...CHEAP },
        );
    if (hh > 1.6) {
      const lo = yB + 0.4,
        hi = yT - 0.4;
      for (const g of legs) {
        const sg = g.front ? -1 : 1;
        const Pf = (d) => (u, v) => P(g.f(v) + sg * (ht + 0.07 + d), u, v);
        const Nf = mul(H, -dir * sg);
        const so = g.front ? { ...CHEAP, env: envF, gain: lift } : { ...CHEAP, gain: 0.9 };
        const wd = 2 * ub((lo + hi) / 2),
          nx = wd > 14 ? 3 : wd > 8 ? 2 : 1;
        const cuts = nx === 1 ? [-1, 1] : nx === 2 ? [-1, 0, 1] : [-1, -(SC + 3.1), SC + 3.1, 1];
        const at = (c, y, oth) => (Math.abs(c) === 1 ? c * ub(y) : c === 0 ? (oth < 0 ? -SC : SC) : c);
        for (let i = 0; i + 1 < cuts.length; i++) {
          const c0 = cuts[i],
            c1 = cuts[i + 1],
            ua = (y) => at(c0, y, c1),
            uz = (y) => at(c1, y, c0);
          K.lap('sway', Pf(0.13), Nf, ua(lo), lo, uz(hi), hi, 0.13, bd(0.34, 0.44), null, { e0: 0.35, opt: so });
          if (g.front || k < 3)
            K.lap('sway', Pf(0), Nf, uz(lo), lo, ua(hi), hi, 0.13, bd(0.34, 0.44), null, {
              e0: 0.35,
              opt: { ...so, gain: so.gain * 0.88 },
            });
        }
      }
    }
    for (const sd of [-1, 1]) {
      const seen = sd > 0,
        N = nrm([R[0] * sd, b.bat, R[2] * sd]);
      const F = (off) => (t, y) => P(t, sd * (ub(y) + hl + off), y);
      const oo = seen ? { ...o, gain: bl(1.12, 1.7), ...(BOLD ? { silver: 0.2 } : {}) } : { ...CHEAP, gain: 0.95 };
      K.detail = seen && k < 5 ? 1 : 0;
      const ta = tF(yB),
        ps = legs.map((g) => [g.f(yB), yB, g.f(yT), yT]);
      if (thr) {
        const y = yB + fan.lift;
        let m;
        for (const d of [-0.2, 0.2])
          m =
            K.lap(
              'thrust',
              F(0.15),
              N,
              ta - ht - (Math.abs(yB - fan.y1) < 0.05 && fan.list[0].lvl === 2 ? -0.9 : 0.3),
              y + d,
              TL + 0.5,
              y + d,
              0.3,
              0.35,
              null,
              { e0: 0, opt: { ...oo, gain: oo.gain * (d > 0 ? 1.15 : 1.0), flat: 0, skip: d > 0 ? 0 : 1 } },
            ) || m;
        if (seen) {
          for (const t of [ta, (ta + rear) / 2, rear])
            strap(F(0.3)(t, y), UP, N, 0.86, 0.22, m, 2, { cl: CL.MAIN, shadow: false });
          box(F(0.15)(TL + 0.56, y), UP, mul(H, -dir), 1.0, 0.12, 0.5);
        }
        const lt = sd * (ub(yB) - hl - 0.2);
        M('thrust', P(ta - ht - 0.2, lt, yB + 0.2), P(TL + 0.3, lt, yB + 0.2), 0.4, 0.3, UP, {
          ...CHEAP,
          skip: 1,
          gain: 0.95,
        });
      } else {
        K.lap('girt', F(0.1), N, ta, yB + 0.2 + bd(0, 0.05), rear, yB + 0.2 + bd(0, 0.05), 0.2, bd(0.38, 0.48), ps, {
          e0: ht + 0.35,
          e1: ht + 0.3,
          pair: 1,
          opt: oo,
        });
        if (seen && !bottom) for (const t of [ta, rear]) if (k < 6) strap(F(0.2)(t, yB + 0.2), H, N, 1.0, 0.2, null, 0);
      }
      if (!bottom)
        K.lap('girt', F(0.09), N, ta, yB - sd_ - 0.18, rear, yB - sd_ - 0.18, 0.18, bd(0.34, 0.42), null, {
          e0: ht + 0.25,
          e1: ht + 0.2,
          opt: { ...oo, skip: 1, gain: oo.gain * 0.92 },
        });
      if (k < 6 || k % 2)
        M('girt', P(ta, sd * SC, yB + 0.15), P(rear, sd * SC, yB + 0.15), 0.3, 0.22, UP, { inner: 1, ...CHEAP });
      const I = (t, y, d) => P(t, sd * (ub(y) + 0.1 + d), y);
      const i0 = (y) => tF(y) + ht + x4,
        i1 = rear - ht - x4;
      if (capital) {
        const lo = yB + (thr ? 0.55 : 0.3),
          hi = yT - 0.15,
          mid = (i0(lo) + i1) / 2;
        if (hi - lo > 0.6) {
          const q = { ...(seen ? o : CHEAP), gain: 1.12, skip: 1 };
          for (const e of seen && !BOLD ? [0, 0.75] : [0.3]) {
            M('strut', I(i0(lo) + e, lo, 0), I(mid - 0.95 + e, hi, 0), 0.3, 0.36, N, { ...q, cut0: UP, cut1: UP });
            M('strut', I(i1 - e, lo, 0), I(mid + 0.95 - e, hi, 0), 0.3, 0.36, N, { ...q, cut0: UP, cut1: UP });
          }
        }
        continue;
      }
      const lo = yB + (thr ? 0.95 : 0.5),
        hi = yT - (k ? 0.5 : 0.2);
      if (hi - lo < 1.2) continue;
      if (BOLD) {
        const J = (t, y, d) => P(t, sd * (ub(y) + hl + 0.14 + d), y),
          a = i0(lo) - 0.3,
          c = i1 + 0.3,
          a1 = i0(hi) - 0.3,
          w = 0.62 + (k > 4 ? 0.06 : 0);
        K.lap('diagonal', (t, y) => J(t, y, 0.06), N, a, lo + 0.1, c, hi - 0.1, 0.24, w, null, {
          e0: 0.3,
          opt: { ...oo, flat: 0, skip: 1 },
        });
        K.lap('diagonal', (t, y) => J(t, y, -0.1), N, c, lo + 0.1, a1, hi - 0.1, 0.22, w, null, {
          e0: 0.3,
          opt: { ...oo, flat: 0, skip: 1, gain: oo.gain * 0.9 },
        });
        continue;
      }
      cross4(
        K,
        I,
        N,
        H,
        [i0(lo), lo],
        [i1, hi],
        [i1, lo],
        [i0(hi), hi],
        seen,
        { ...oo, gain: oo.gain * 1.05 },
        k > 4 ? 0.04 : 0,
      );
    }
    if (thr) {
      const y = yB + fan.lift,
        t = tF(y) - ht - 0.16,
        ww = ub(y) + hl + 0.3;
      M('thrust', P(t, -ww, y - 0.05), P(t, ww, y - 0.05), 0.5, 0.3, UP, {
        open: 3,
        env: envF,
        gain: lift,
        skip: 1,
        ...CHEAP,
      });
    }
  }
  W.flex = null;
  K.detail = 1;
  K.env = null;
}
function cross4(K, I, N, H, a, b, c, d, seen, o, grow = 0) {
  const w = 0.26 + grow,
    cut = { cut0: H, cut1: H };
  const arm = (p, q, dep, first) => {
    const du = Math.abs(q[0] - p[0]),
      dv = Math.abs(q[1] - p[1]),
      k = Math.hypot(du, dv) / Math.max(0.5, du);
    const ins = Math.min(dv * 0.3, (w + 0.02) * k * 0.8),
      ya = p[1] + ins,
      yb = q[1] - ins;
    if (!seen) {
      K.M('brace', I(p[0], ya, dep), I(q[0], yb, dep), 0.24, Math.min(0.6, 2 * w), N, { ...cut, ...o, ...CHEAP });
      return;
    }
    for (const e of [-1, 1]) {
      const dy = e * (w / 2 + 0.025) * Math.min(k, 1.8);
      K.M('brace', I(p[0], ya + dy, dep), I(q[0], yb + dy, dep), 0.24, w, N, {
        ...cut,
        ...o,
        skip: e > 0 && first ? 0 : 1,
        gain: (o.gain ?? 1) * (e > 0 ? 1.06 : 0.92) * (first ? 1 : 0.92),
        ...(first ? {} : CHEAP),
      });
    }
  };
  arm(a, b, 0.1, true);
  arm(c, d, -0.16, false);
}
function pier(K, T, tw) {
  const { W } = K,
    { b, s, dir, TL, ub, F, tF, g, lim, lip } = tw;
  const base = b.base - 0.04,
    hw = ub(base) + LEG.hl + 0.6;
  const box = (ta, tz, a, c, top, o) =>
    K.stone(F, Math.min(-dir * ta, -dir * tz), Math.max(-dir * ta, -dir * tz), a, c, top, o);
  const hidden = (i) => i === 0 || i === (dir > 0 ? 3 : 1);
  const tone = opt(K, 'trussStone') * bd(1, 1.12);
  const so = {
    batter: bd(1 / 12, 1 / 9),
    course: bd(0.62, 0.85),
    coping: bd(0.5, 0.75),
    relief: true,
    calm: 1,
    kind: 'tower-base',
    tone,
    fine: 1,
    keep: K.KEEP2,
    skip: hidden,
    rough: F.o[1] + base + 1,
  };
  const need = tF(base) - LEG.ht - 0.3;
  const ta = Math.min(need, Math.max(need - 0.5, lip > 50 ? need : lip + 0.3)),
    tz = TL + 0.8;
  const sample = (t0, t1, a, c) => {
    const v = [];
    for (let i = 0; i <= 5; i++) for (let j = 0; j <= 8; j++) v.push(g(lerp(t0, t1, i / 5), lerp(a, c, j / 8)));
    return v.sort((p, q) => p - q);
  };
  const ns = 10,
    sw = (2 * hw) / ns,
    deep = lim - 6,
    runs = [];
  for (let i = 0; i < ns; i++) {
    const a = -hw + i * sw,
      c = a + sw,
      m = (a + c) / 2;
    let t = tz - 0.6;
    while (t > ta && Math.min(g(t - 0.5, m - sw * 0.3), g(t - 0.5, m + sw * 0.3)) > deep) t -= 0.5;
    const full = t <= ta + 1.6;
    if (full) t = ta;
    const r = runs[runs.length - 1];
    if (r && r.full === full) {
      r.c = c;
      r.t = Math.max(r.t, t);
    } else runs.push({ a, c, t, full });
  }
  let spread = 1.4;
  const body = (t0, t1, a, c, eA, eC) => {
    const v = sample(t0, t1, a, c),
      gm = v[v.length >> 1],
      gl = Math.max(v[2], lim - 3);
    const h = clamp(base - gm, 2.5, 8),
      dep = clamp(base - gl + 3, h + 2.5, 14);
    const d1 = clamp(h * 0.4, 1.3, 2.6),
      d2 = clamp(h * 0.72, d1 + 1.1, 4.6);
    const seen = c > 1;
    const st = [
      { at: [-dir * t0, lerp(a, c, 0.7)], w: 0.9, len: 5, rust: 1 },
      { at: [-dir * lerp(t0, t1, 0.4), c], w: 1.2, len: 5, rust: 0 },
    ];
    box(t0, t1, a, c, base, { ...so, relief: seen ? true : 2, depth: d1 + 0.5, stains: st });
    const e1 = 0.5 + d1 / 12,
      e2 = e1 + 0.55 + (d2 - d1) / 10;
    const fwd = (e) => {
      let f = t0 - e;
      while (f < t0 - 0.05 && sample(f, f + 0.1, a, c)[20] < lim) f += 0.2;
      return Math.min(f, t0);
    };
    const A = (e) => (eA ? a - e : a + 0.05),
      C = (e) => (eC ? c + e : c - 0.05);
    box(fwd(e1 * 0.6), t1 + e1, A(e1), C(e1), base - d1, {
      ...so,
      batter: bd(1 / 10, 1 / 8),
      kind: 'tower-step',
      relief: seen ? true : 2,
      coping: bd(0.4, 0.6),
      course: bd(0.7, 0.95),
      depth: d2 - d1 + 0.5,
      ...(BOLD ? { tone: tone * 0.92 } : {}),
    });
    box(fwd(e2 * 0.5), t1 + e2, A(e2), C(e2), base - d2, {
      ...so,
      batter: 1 / 8,
      kind: 'tower-plinth',
      relief: seen ? true : 2,
      coping: bd(0.42, 0.6),
      course: bd(0.8, 1.05),
      depth: Math.max(3, dep - d2),
      tone: tone * bd(0.94, 0.85),
    });
    if (eC) spread = e2;
  };
  runs.forEach((r, i) => {
    const eA = i === 0,
      eC = i === runs.length - 1;
    if (r.full) return body(ta, tz, r.a, r.c, eA, eC);
    const back = Math.min(r.t + 0.4, tz);
    if (back < tz - 1.5) body(back, tz, r.a, r.c, eA, eC);
    const top = base - 0.03,
      n = Math.max(1, Math.round((r.c - r.a) / 4.5));
    box(ta + 0.1, back + 0.3, r.a, r.c, top, { ...so, kind: 'tower-bridge', batter: 0.02, relief: 2, depth: 1.6 });
    for (let j = 0; j < n; j++) {
      const m = lerp(r.a, r.c, (j + 0.5) / n),
        hwS = Math.min(1.6, (r.c - r.a) / n / 2 - 0.2);
      const v = sample(ta, back, m - hwS, m + hwS),
        gl = v[v.length >> 2];
      box(ta + 0.3, back + 0.6, m - hwS, m + hwS, top - 1.5, {
        ...so,
        kind: 'tower-shaft',
        batter: 1 / 30,
        relief: 2,
        noCoping: true,
        course: 0.9,
        depth: clamp(top - gl + 2, 5, 44),
        tone: tone * 0.9,
      });
    }
  });
  if (BOLD) {
    const { E } = K,
      nf = E.footings.length,
      nw = W.foot.length,
      L = tw.L,
      hc = L.length > 4 ? L[L.length - 2] - 0.38 - 0.02 - base : 0;
    if (hc > 1) {
      const r = { a: -hw, c: hw };
      box(ta + 0.25, tz - 0.25, r.a + 0.25, r.c - 0.25, base + hc, {
        ...so,
        kind: 'tower-collar',
        batter: 0.06,
        coping: 0.7,
        depth: hc + 0.3,
        stains: [{ at: [-dir * ta, lerp(r.a, r.c, 0.6)], w: 1.0, len: 4, rust: 1 }],
      });
    }
    E.footings.length = nf;
    W.foot.length = nw;
  }
  const R = K.at('toe' + s, tw.X(TL / 2));
  for (let i = 0; i < 18; i++) {
    const t = lerp(ta - 0.5, tz + 2, (i + R()) / 18),
      l = hw + spread + 0.2 + R() * 1.8;
    const u = -dir * t,
      gg = F.g(u, l),
      r = R.r(0.5, 1.25);
    if (gg > base - 1 || gg < base - 12 || Math.abs(F.g(u + 1.5, l) - gg) > 2 || Math.abs(F.g(u, l + 1.5) - gg) > 2)
      continue;
    const p = F.P(u, l, gg - r * 0.15),
      an = R() * 6.283,
      ax = nrm([Math.cos(an), R.s(0.3), Math.sin(an)]),
      ln = r * R.r(1.5, 2.3);
    W.part(SHAPE.CHUNK, MAT.ROCK, mad(p, ax, -ln / 2), ax, [R.s(0.3), 1, R.s(0.3)], ln, r * R.r(0.55, 0.8), r, {
      cl: r > 0.7 ? CL.MAIN : CL.MID,
      keep: r > 0.7 ? undefined : K.KEEP2,
      flex: null,
      s: s + u,
      seed: R(),
      gnd: p[1] - 0.5 - r * 0.5,
      tone: 0.6 * R.r(0.8, 1.2),
      wear: 0.9,
      rubble: 1,
    });
  }
}
