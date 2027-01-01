import {
  TAU,
  PI,
  clamp,
  sat,
  lerp,
  sstep,
  angd,
  rng,
  add,
  sub,
  mul,
  dot,
  cross,
  len,
  norm,
  mix3,
  UP,
  DOWN,
  perp,
  spin,
  turn,
  dirAE,
  noise3,
  fbm3,
  MAT,
  grid,
} from './core.js';
import { tree, axis, step, stepTo, fork, scar, at, sAtY, guide, spray, limb, stem, limbR, tip, twig } from './grow.js';
import { centerline, meshAxis, radial, thetaOf, fields } from './mesh.js';
import { samp } from './tex.js';
import { breakEnd, cap, curl, fungus, splinter, woodTint, fracture } from './parts.js';
import { limbSnow, limbRuns, limbLoad, drift, logCap, capSlabs, lump } from './snow.js';
import { furrows, rootFlare, peel, hang, stray, chips } from './detail.js';
import { stub, finishAxis, addCurls, surfR, surfV, axisToTwig } from './trees.js';

const LODK = [1, 2.5, 5.5];

function deadStyle(T, A, lod, o = {}) {
  const F = fields(),
    TS = F.S,
    K = LODK[lod] / (o.detail ?? 1),
    sd = A.seed * 41 + 7,
    px = (o.px || 0) * LODK[lod];
  const r0 = A.ri[0],
    main = A.kind === 'stem',
    fine = o.fine ?? 0.012;
  const wins = A.wins || [],
    R = rng((A.seed * 1e6) | 0);
  const flare = o.flare && main ? rootFlare((A.seed * 1e5) | 0, r0, o.flare) : null;
  const hero = o.hero && main,
    fur = main && lod === 0 && o.crustH ? furrows(A.seed, r0, { w: 0.07 }) : null;
  const lying = !!o.lying,
    knots = [];
  if (o.rough && main)
    for (let s = R.range(0.4, 1); s < A.L; s += R.range(0.5, 1.3))
      knots.push({
        s,
        th: R() * TAU,
        l: r0 * R.range(0.8, 1.8),
        w: r0 * R.range(0.5, 0.9),
        h: r0 * R.range(0.06, 0.14),
      });
  return {
    maxSides: [o.maxSides ?? 220, 72, 20][lod],
    minSides: [r0 > 0.05 ? 8 : 5, 5, 4][lod],
    aspect: main ? (hero ? (lying ? 2.4 : 1.8) : px > 0.005 ? 1.8 : 1.4) : 2.2,
    s0: o.s0 ?? 0,
    spacing: (s, r, y) => {
      let d = fine * (o.spK ? o.spK(s, y) : 1);
      if (!main) d = Math.max(d * 1.3, r * 0.38, 0.008);
      if (!lying && y < -0.12) d = 0.1;
      if (hero) return Math.max(d, px * (lying ? 3.5 : 2.5));
      return Math.max(Math.min(d, Math.max(r * 0.8, 0.01)) * K, px * (main ? 4 : 5));
    },
    oval: o.rough && main ? 0.06 : 0.06,
    lump: main ? (o.rough ? 0.06 : 0.08) : 0.08,
    collar: A.parent ? 0.4 : 0,
    react: lying ? 0.3 : 1,
    shape: (c) => {
      let d = 0;
      const r = c.f.r;
      c.crest = 0;
      if (flare) {
        d += flare(c.th, c.f.p[1]);
        c.crest = flare.crest;
      }
      c.kn = 0;
      for (const b of knots) {
        const e = (c.s - b.s) / b.l;
        if (e > 2.5 || e < -2.5) continue;
        const x = (angd(c.th, b.th) * r) / b.w,
          g = Math.exp(-(e * e + x * x));
        d += b.h * g;
        c.kn = Math.max(c.kn, g);
      }
      if (lying && main) {
        const col = sstep(-0.3, 0.6, noise3(c.s * 0.9, sd, 3.3)) * (o.slump ?? 1);
        d -= r * 0.18 * col * Math.max(0, c.dy) ** 1.5;
        d += r * 0.08 * col * (1 - Math.abs(c.dy));
      }
      c.win = 0;
      c.rim = 0;
      for (const w of wins) {
        const e = (c.s - w.s) / w.l;
        if (e < -1.6 || e > 1.6) continue;
        const x = (angd(c.th, w.th) * r) / w.w;
        if (x < -1.8 || x > 1.8) continue;
        const nf = w.small ? 2.5 : 1,
          n = noise3(c.s * 9 * nf, c.th * 3 + w.s, sd) * 0.4 + noise3(c.s * 25 * nf, x * 4, sd + 1) * 0.12;
        const q = Math.pow(Math.abs(e) ** 2.6 + Math.abs(x) ** 2.2, 0.42) + n;
        const m = sstep(1.0, 0.86, q);
        if (m > c.win) c.win = m;
        c.rim = Math.max(c.rim, sstep(1.35, 1.0, q) * (1 - m));
        const inner = sstep(1.0, 0.45, q);
        const rough = noise3(c.s * 5, x * 9 + c.th, sd + 4) * 0.8 + noise3(c.s * 30, c.th * 30, sd) * 0.4;
        d -= w.d * (0.35 * m + 0.65 * inner) * (1 + rough * 0.6);
        d += (0.006 / nf) * c.rim * (w.lip ?? 1);
      }
      if (o.shape) d += o.shape(c);
      return d;
    },
    skin: (c) => {
      const r = c.f.r,
        u = c.u,
        v = c.v;
      const n1 = noise3(c.cs * 1.2 + sd, c.sn * 1.2, c.s * 0.8),
        n2 = noise3(c.cs * 3 + sd, c.sn * 3, c.s * 3);
      const bl = samp(F.blot, TS, u, v),
        st = samp(F.streak, TS, u, v),
        vt = samp(F.vert, TS, u, v);
      const wr = o.whiteR ?? 0.03;
      c.young = sstep(wr * 1.6, wr * 0.6, r + n2 * 0.012) * (main ? 0.85 : 0.6);
      const g = (o.tone ?? 0.86) * (0.92 + 0.14 * n1 + 0.08 * n2) * (1 - (o.markK ? 0.12 : 0.25) * c.rim);
      const stain =
        sstep(0.45, 0.75, bl) * 0.4 +
        (lying ? sstep(0.2 * (o.endL ?? 1) * (o.endL ? 0.8 : 1), 0.0, c.y) * 0.4 : sstep(0.8, 0, c.y) * 0.3);
      c.tr = g * (1 - 0.22 * stain);
      c.tg = g * (0.99 - 0.23 * stain);
      c.tb = g * (0.97 - 0.27 * stain);
      let loss = (o.loss ?? 0.2) + n1 * 0.35 + n2 * 0.15 + (vt - 0.5) * 0.4;
      if (o.lossAt) loss += o.lossAt(c);
      loss = sat((loss - 0.5) * 2.2 + 0.5);
      if (!main) loss = Math.max(loss * 0.9, 0);
      c.loss = Math.max(loss, c.win > 0.02 ? sat(c.win * 1.0 + 0.1 + n2 * 0.3) : 0);
      let cr = o.rough
        ? c.mark * (o.markK ?? 0.55)
        : Math.max(c.mark * 0.9, sat((st - 0.66 + (bl - 0.5) * 0.3) * 2.2) * 0.65 * sstep(0.03, 0.1, r));
      if (o.crustH) {
        const hh = o.crustH * (1 + 0.4 * n1);
        cr = Math.max(cr, sat(1.45 - ((lying ? c.s : c.y) + 0.1) / hh + (vt - 0.5) * 0.8 + n2 * 0.2));
      }
      if (A.parent)
        cr = Math.max(cr, 0.6 * (o.markK ? 0.7 : 1) * (1 - sstep(A.pr || 0, (A.pr || 0) + r0 * 2 + 0.03, c.s)));
      cr = Math.max(cr, c.kn * (o.markK ? 0.25 : 0.45));
      c.crust = sat(cr) * (1 - c.young * 0.6);
      c.depth = lerp(0.5, 1, sstep(0.5, 0.95, cr));
      if (fur && c.crust > 0.3 && c.loss < 0.6) {
        const q = fur(c.th, c.s),
          m = sstep(0.3, 0.9, c.crust) * sstep(0.04, 0.015, c.sp);
        c.disp += (q.h - 0.6) * Math.min(0.03, r * 0.16) * m;
        c.ao *= lerp(1, 0.7 + 0.3 * q.h, m);
        c.fur = q.h * m;
      } else c.fur = 0;
      c.ao *= (1 - 0.25 * c.win) * lerp(0.85, 1, sstep(-0.03, lying ? 0.18 : 0.35, c.y));
      if (lying) c.ao *= lerp(0.85, 1, sstep(-0.8, 0.2, c.dy));
      const up = c.dy + n2 * 0.25;
      c.snow = (o.dust ?? 0.5) * sstep(0.55, 0.95, up) * sstep(-0.3, 0.4, n1 + (o.dustB ?? 0));
      const wz = noise3(c.cs * 0.9 + sd + 11, c.sn * 0.9, c.s * 1.2),
        eL = o.endL ?? 1,
        ends = Math.max(
          A.start === 'break' ? sstep(eL, 0.1 * eL, c.s) : 0,
          A.end === 'break' ? sstep(A.L - eL, A.L - 0.1 * eL, c.s) : 0,
        );
      c.wear =
        (o.wear ?? 0.6) * (0.8 + 0.6 * wz) +
        0.4 * ends +
        0.6 * c.rim +
        0.4 * Math.max(c.knot, c.kn) +
        0.4 * sat(c.loss * 2);
      const lz = noise3(c.cs * 1.1 + sd + 23, c.sn * 1.1, c.s * 0.9);
      const where = lying ? sstep(-0.5, 0.5, c.dy) : 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(c.th - sd));
      c.lich = (o.lich ?? 0.75) * (0.2 + 0.8 * where + 0.6 * lz) * sstep(0.012, 0.04, r);
      if (o.skin) o.skin(c);
    },
  };
}

function meshDead(T, lod, out, opt, base) {
  const M = out.M;
  for (const A of T.axes) if (!A.C) centerline(A, A.ri[0] > 0.1 ? 0.02 : 0.03);
  for (const A of T.axes) {
    if (A.skip) continue;
    if (opt.cutAxis) {
      A.gone = A.kind !== 'stem' && ((A.parent && A.parent.gone) || opt.cutAxis(A));
      if (A.gone) continue;
    }
    if (A.ri[0] < Math.max([0, 0.011, 0.018][lod], Math.min(0.025, (opt.px || 0) * 1.5))) {
      if (A.kind !== 'stem') {
        axisToTwig(T, A, out);
        continue;
      }
    }
    const o = { ...base, ...(A.style || {}), detail: opt.detail ?? 1, px: opt.px || 0, hero: opt.hero && lod === 0 };
    if (A.parent) o.s0 = Math.min(A.L * 0.3, (A.pr || 0) * 0.5);
    if (A.prep) A.prep(A);
    if (opt.deadx) {
      meshAxis(M, A, opt.deadx.style(A, deadStyle(T, A, lod, o)));
      if (!opt.deadx.finish(M, A)) finishAxis(M, A, lod);
      continue;
    }
    meshAxis(M, A, deadStyle(T, A, lod, o));
    finishAxis(M, A, (opt.px || 0) > 0.005 && A.kind !== 'stem' ? Math.max(lod, 1) : lod);
  }
}
const partLod = (lod, opt) => ((opt.px || 0) > 0.005 ? Math.max(lod, 1) : lod);

const thOf = (A, s, d) => thetaOf(A.C.at(s), d);
function onSurf(M, A, s, d, inset = 0) {
  const f = A.C.at(s),
    th = thetaOf(f, d),
    r = surfR(M, A)(s, th),
    n = radial(f, th);
  return { p: add(f.p, n, r - inset), n, f, th };
}

function flaps(M, A, lod, R) {
  if (lod > 1) return;
  const rad = surfR(M, A);
  for (const w of A.wins || []) {
    const n = Math.min(1, w.flaps ?? 1);
    for (let i = 0; i < n; i++) {
      const sg = R.sign(),
        s = w.s + R.range(-0.6, 0.6) * w.l,
        r = A.C.at(s).r;
      const th = w.th + (sg * (w.w * 1.15)) / r;
      curl(M, A, s, th, R.range(0.05, 0.1), Math.min(w.l, R.range(0.05, 0.11)), rng((R() * 1e9) | 0), lod, {
        rad: (ss, t) => Math.max(rad(ss, t), r * 0.97),
        sg: -sg,
        roll: R.range(1.5, 3),
        tight: 0.7,
        outer: [0.46, 0.43, 0.39],
        inner: [0.4, 0.3, 0.22],
      });
    }
  }
}
function deadLimb(T, s, d, r, L, o = {}) {
  const G = { dead: 1, depth: 3, dens: 0.7, droop: 0.5, kink: 1.3, budget: 3000, ...(o.G || {}) };
  return {
    s,
    must: 1,
    d: norm(d),
    r,
    k: { push: o.push ?? 0.5, take: o.take ?? 0.8, maxShare: 0.75 },
    carry: o.carry ?? 0.6,
    grow: (k, A) => {
      const C = limb(T, k.p, k.d, L, k.r, 1, {
        parent: A,
        ps: k.s,
        depth: 1,
        lift: 0,
        sag: 0,
        kink: 0.12,
        thick: 1.5,
        seg: 0.45,
        dead: 1,
        brk: 1,
        brkR: 0.55,
        kidBrk: 0.6,
        kidLen: 0.8,
        kidUp: 0,
        flat: 1,
        minR: 0.009,
        shoots: 0,
        brkO: { rise: k.r * 2, fibres: 8, age: 0.6 },
        ...o,
        G,
      });
      if (C) {
        C.pr = k.rp;
        for (const q of C.kids) if (q.axis) q.axis.pr = q.rp;
      }
      return C;
    },
  };
}
const stubEv = (T, s, d, r, L) => ({ s, d: norm(d), r, k: { keep: 1 }, grow: (k, A) => stub(T, k, A, L, { dead: 1 }) });

function debris(M, R, n, pick, lod, o = {}) {
  for (let i = 0; i < n; i++) {
    const p = pick(R),
      sz = (o.size ?? 0.06) * (0.3 + 1.4 * R() ** 2.5),
      a = R() * TAU,
      sub = rng((R() * 1e9) | 0),
      kind = R();
    if (lod === 2 || (lod === 1 && sz < 0.05)) continue;
    const d = norm([Math.cos(a), R.range(-0.3, 0.4), Math.sin(a)]);
    if (kind < 0.75)
      splinter(
        M,
        add(p, d, -sz * 1.5),
        add(p, d, sz * 2),
        sz * 0.35,
        sz * 0.22,
        [-d[2], 0.3, d[0]],
        woodTint(R.range(0.5, 1)),
        sub,
        { tip: R.range(0.4, 0.8), segs: 2, n: 5, jag: 0.3 },
      );
    else {
      const c = [0.5, 0.48, 0.45],
        sd = [-d[2], 0, d[0]],
        cu = R.range(1, 3);
      grid(
        M,
        6,
        2,
        (u, v) => {
          const an = (u - 0.5) * cu,
            rr = (sz / cu) * 1.5;
          const q = add(add(p, d, Math.sin(an) * rr), sd, (v - 0.5) * sz * (1 + 0.3 * Math.sin(u * 9)));
          q[1] += (1 - Math.cos(an)) * rr * 0.8;
          const k = kind < 0.8 ? c : [0.36, 0.26, 0.18];
          return M.v(
            q[0],
            q[1],
            q[2],
            k[0],
            k[1],
            k[2],
            0.7,
            0.9,
            MAT.PEEL,
            u * sz * 1.5 + a,
            v * sz + a,
            kind < 0.8 ? 0 : 1,
            u,
            v,
          );
        },
        { out: UP },
      );
    }
  }
}

export function growLog(seed, form) {
  if (form === 'prop') return growProp(seed);
  if (form === 'low' || form === 'lowr') return growLow(seed, form === 'low' ? 1 : -1);
  const T = tree(seed),
    R = T.R,
    short = form === 'short';
  const L = (short ? 4 : 7) * R.range(0.96, 1.04),
    r0 = short ? R.range(0.17, 0.19) : R.range(0.22, 0.25),
    K = r0 / 0.24,
    KL = L / 7;
  T.kind = 'log';
  T.L = L;
  T.r0 = r0;
  T.H = 1.0;
  T.size = short ? 4 : 7;
  T.lying = 1;
  T.K = K;
  const x0 = -L / 2,
    j = (a) => R.gauss() * a,
    sg = R.sign();
  const prof = [
    [0, 1.2, 0],
    [0.14, 1.17, 0.03],
    [0.3, 1.1, 0.08],
    [0.42, 1.06, 0.1],
    [0.55, 1.08, 0.06],
    [0.68, 1.12, -0.02],
    [0.82, 1.02, -0.08],
    [1, 0.7, -0.07],
  ];
  const g = guide(
    prof.map(([t, y, z]) => [
      x0 + L * t,
      (y + 0.1) * r0 + (t ? j(0.005) : 0),
      (z * sg + (t ? j(0.015) : 0)) * Math.max(0.8, KL),
    ]),
  );
  const D = (fw, side, up) => [fw, up * 1, side * sg];
  const low = { G: { floor: 0.0, sink: 0.05 } };
  const ev = [
    stubEv(T, L * 0.13, D(0.7, 0.8, 0.5), 0.04 * K, 0.16),
    { s: L * 0.24, d: norm(D(0.3, 1, 0.4)), scar: 1, r: 0.04 * K, swell: 1.2 },
    stubEv(T, L * 0.33, D(0.8, -0.6, 0.8), 0.045 * K, 0.28),
    { s: L * 0.4, d: norm(D(0.3, -1, 0.5)), scar: 1, r: 0.04 * K, swell: 1.2 },
    deadLimb(T, L * 0.46, D(1, 0.4, 0.7), 0.06 * K, 0.9 * Math.max(0.7, KL), {
      kidP: 0.6,
      depth: 1,
      seg: 0.3,
      kink: 0.2,
      carry: 0.2,
      push: 0.2,
    }),
    { s: L * 0.52, d: norm(D(0.3, 1, 0.2)), scar: 1, r: 0.035 * K, swell: 1.0 },
    deadLimb(T, L * 0.62, D(1, -0.9, 0.1), 0.065 * K, 1.4 * Math.max(0.7, KL), {
      kidP: 0.8,
      depth: 1,
      brk: 1,
      brkR: 0.4,
      kink: 0.18,
      carry: 0.2,
      push: 0.2,
      ...low,
    }),
    stubEv(T, L * 0.7, D(0.8, 0.7, 0.5), 0.04 * K, 0.2),
    deadLimb(T, L * 0.84, D(1, 0.6, 0.45), 0.05 * K, 0.9 * Math.max(0.7, KL), {
      kidP: 0.7,
      depth: 1,
      kink: 0.18,
      carry: 0.2,
      push: 0.2,
      ...low,
    }),
  ];
  const A = stem(T, g, r0, {
    r1: r0 * 0.5,
    seg: 0.5,
    events: ev,
    wander: 0.015,
    follow: 0.85,
    relax: 0.5,
    prof: (t) => r0 * lerp(1, short ? 0.75 : 0.65, t),
    brk: { rise: 0.3 * K, fibres: 12, age: 0.65, dir: [0, 1, 0.3], hollow: 0.5 },
  });
  A.start = 'break';
  A.brk0 = {
    rise: 0.25 * K,
    fibres: 10,
    flen: 0.8,
    age: 0.6,
    dir: [0, 0.6, 0.8],
    hollow: 0.7,
    pow: 1.0,
    rough: 1.1,
    block: 1.6,
    shards: 2,
    bark: 1,
  };
  A.u0 = [0, -1, 0];
  const ph = R() * 20,
    waist = L * 0.38;
  A.rmod = (s) =>
    1 +
    0.15 * Math.exp(-s / 0.35) +
    0.04 * noise3(s * 1.3, ph, 1) +
    0.015 * noise3(s * 4, ph, 5) -
    0.04 * Math.exp(-(((s - waist) / 0.5) ** 2));
  A.prep = (A) => {
    const Q = rng(seed + 5),
      W = (t, d, l, w, dep, fl = 2) => ({
        s: t * A.L + Q.gauss() * 0.08,
        th: thOf(A, t * A.L, d),
        l: l * 0.8 * K,
        w: w * 0.8 * K,
        d: dep * 0.8 * K,
        flaps: fl,
      });
    A.wins = [
      W(0.6, [0, 0.25, 1], 0.3, 0.09, 0.05),
      W(0.32, [0, 0.3, -1], 0.3, 0.09, 0.05),
      W(0.17, [0, 0.35, 1], 0.2, 0.06, 0.035, 1),
      W(0.74, [0, 0.3, -1], 0.2, 0.06, 0.035, 1),
    ];
    for (const sd of [1, -1])
      for (let s = Q.range(0.3, 0.8); s < A.L * 0.9; s += Q.range(0.25, 0.45)) {
        if (
          noise3(s * 0.8, sd * 5, ph) < -0.05 ||
          A.wins.some((w) => Math.abs(w.s - s) < w.l + 0.1 && Math.abs(angd(w.th, thOf(A, s, [0, 0.2, sd]))) < 1)
        )
          continue;
        A.wins.push({
          s,
          th: thOf(A, s, [0, Q.range(-0.1, 0.5), sd]),
          l: Q.range(0.06, 0.14),
          w: Q.range(0.025, 0.05),
          d: Q.range(0.015, 0.03),
          flaps: Q() < 0.3 ? 1 : 0,
          small: 1,
        });
      }
  };
  T.A = A;
  T.stems = [A];
  T.slabs = capSlabs(A.L, seed, { s0: 0.12, s1: A.L * 0.97, k: short ? 0.95 : 1.15 });
  T.colliders = [0, 1, 2, 3].map((i) => ({
    a: g.at((g.L * i) / 4),
    b: g.at((g.L * (i + 1)) / 4),
    r: r0 * lerp(1, 0.65, i / 4),
  }));
  const NP = 28,
    pts = [];
  for (let i = 0; i <= NP; i++) {
    const q = at(A, (A.L * i) / NP);
    pts.push([q.p[0], q.p[2], q.r, q.p[1]]);
  }
  const bury = (t) =>
    r0 *
    (0.35 +
      0.6 * sstep(0.2, 0.4, t) * (1 - sstep(0.46, 0.64, t)) +
      0.8 * sstep(0.8, 1.0, t) +
      0.3 * noise3(t * L * 0.9, ph, 3));
  let lx = NaN,
    lz = NaN,
    lr = null;
  const near = (x, z) => {
    if (x === lx && z === lz) return lr;
    let d = 1e9,
      bi = 0,
      bt = 0;
    for (let i = 0; i < NP; i++) {
      const a = pts[i],
        b = pts[i + 1],
        vx = b[0] - a[0],
        vz = b[1] - a[1];
      if (Math.abs(x - a[0]) > d + 0.5) continue;
      const t = sat(((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz));
      const ex = x - a[0] - vx * t,
        ez = z - a[1] - vz * t,
        e = Math.sqrt(ex * ex + ez * ez);
      if (e < d) {
        d = e;
        bi = i;
        bt = t;
      }
    }
    lx = x;
    lz = z;
    return (lr = [d, (bi + bt) / NP, lerp(pts[bi][2], pts[bi + 1][2], bt), z - lerp(pts[bi][1], pts[bi + 1][1], bt)]);
  };
  T.driftAt = (x, z, wind) => {
    const [d, t, r, side] = near(x, z);
    if (d > r + 1.6) return 0;
    const wz = wind ? wind[1] / (Math.hypot(wind[0], wind[1]) || 1) : -1;
    const lee = clamp(side / (r + 0.1), -1, 1) * wz;
    const e = Math.max(0, d - r * 0.6),
      reach = (0.6 + 0.35 * Math.max(0, lee) + 0.2 * noise3(x * 0.8, ph, z * 0.8)) * Math.max(0.8, K);
    const h = Math.max(0.02, bury(t) * (1 + 0.35 * lee + 0.3 * noise3(x * 1.6, ph + 4, z * 1.6)));
    return (
      h * Math.pow(sat(1 - e / (reach + r * 0.4)), 1.6) * (0.4 + 0.6 * sstep(-0.05, 0.12, t)) +
      0.015 * noise3(x * 4, ph, z * 4) * sat(1 - e / reach)
    );
  };
  T.ground = (G, lod) =>
    drift(G, {
      cx: 0,
      cz: 0,
      ex: L / 2 + 1.8,
      ez: 2.1,
      cs: G.cs || [0.07, 0.14, 0.28][lod],
      reach: 1.3,
      height: 0,
      well: 0,
      seed,
      wind: [0.3, -1],
      tail: 0.5,
      solid: 1,
      dist: (x, z) => {
        const [d, , r] = near(x, z);
        return d - r;
      },
      extra: (x, z) => T.driftAt(x, z, G.wind),
    });
  return T;
}

function peels(M, A, n, s0, s1, R, o = {}) {
  const rad = surfR(M, A);
  let cs = R.range(s0, s1),
    off = R.gauss() * 0.8;
  for (let i = 0, tries = 0; i < n && tries < n * 5; tries++) {
    if (R() < 0.35) {
      cs = R.range(s0, s1);
      off = R.gauss() * 0.8;
    }
    const s = clamp(cs + R.gauss() * 0.25, s0, s1),
      f = A.C.at(s);
    const dir = o.dir ? o.dir(f, off + R.gauss() * 0.4) : o.face ? [o.face[0], 0, o.face[1]] : dirAE(R() * TAU, 0);
    const th = thetaOf(f, dir) + (o.dir ? 0 : off + R.gauss() * 0.4),
      v = surfV(A, s, th);
    if (M.X[v * 4] > (o.crust ?? 0.6) || M.X[v * 4 + 1] > 0.45 || M.X[v * 4 + 3] > 0.6) continue;
    const sz = R() ** 1.5,
      k = (o.k ?? 1) * clamp(f.r / 0.15, 0.6, 1.4);
    peel(
      M,
      A,
      rad,
      s,
      th,
      lerp(0.06, 0.14, sz) * k,
      lerp(0.04, 0.12, R() * 0.5 + sz * 0.5) * k,
      rng((R() * 1e9) | 0),
      o.c,
    );
    i++;
  }
}
export { peels };

export function meshLog(T, lod, out, opt = {}) {
  if (T.low) return meshLow(T, lod, out, opt);
  const M = out.M,
    A = T.A,
    R = rng(T.seed + 99),
    sd = T.seed % 17,
    hero = opt.hero && lod === 0,
    pl = hero ? 0 : partLod(lod, opt),
    K = T.K ?? 0.6;
  const side = opt.face ? (opt.face[1] >= 0 ? 1 : -1) : 1;
  const snowK = opt.snow ?? 1;
  const base = {
    lying: 1,
    fine: 0.016,
    loss: 0.02,
    crustH: 0.18,
    dust: 0.35,
    tone: 0.82,
    wear: 0.7,
    slump: T.prop ? 0.3 : 0.5,
    rough: 1,
    markK: 0.4,
    lossAt: (c) =>
      c.A === A ? 0.3 * sstep(0.3, 0, c.s) + 0.3 * sstep(A.L - 0.4, A.L, c.s) + 0.1 * sstep(0, -0.8, c.dy) : 0.15,
  };
  const DX = opt.deadx;
  if (DX) DX.begin(T, M, opt);
  meshDead(T, lod, out, opt, base);
  const slabs = T.slabs || (T.slabs = capSlabs(A.L, T.seed, { s0: 0.15, s1: A.L * 0.9, k: 0.8 }));
  const amount = (s) => {
    let a = 0;
    for (const S of slabs)
      if (s > S.s0 - 0.1 && s < S.s1 + 0.1)
        a = Math.max(a, sstep(S.s0 - 0.1, S.s0 + 0.1, s) * sstep(S.s1 + 0.1, S.s1 - 0.1, s));
    return a;
  };
  const gy = (x, z) => (T.driftAt ? T.driftAt(x, z, opt.wind) : 0);
  const cap0 = M.n;
  let cap1 = M.n;
  if (snowK > 0) {
    const cl = hero ? 0 : pl;
    logCap(M, A, surfR(M, A), slabs, {
      depth: (T.prop ? 0.09 : 0.165 * Math.max(0.75, K)) * snowK,
      step: [hero ? 0.035 : 0.045, 0.08, 0.18][cl],
      nc: [hero ? 14 : 12, 8, 6][cl],
    });
    cap1 = M.n;
    for (const g of A.surf.rings) {
      const a = amount(g.s),
        h = gy(g.f.p[0], g.f.p[2]);
      for (let k = 0; k <= g.sides; k++) {
        const v = g.v + k,
          y = M.P[v * 3 + 1];
        M.X[v * 4 + 2] = Math.max(M.X[v * 4 + 2] * 0.6, a * sstep(0.4, 0.85, M.N[v * 3 + 1]) * 0.75);
      }
    }
    if (lod < 2 && !T.prop)
      for (let i = 0; i < slabs.length - 1; i++) {
        const gap = slabs[i + 1].s0 - slabs[i].s1,
          n = gap > 0.1 ? R.int(1, 4) : 0,
          sdz = R() < 0.7 ? side : -side;
        for (let q = 0; q < n; q++) {
          const f = A.C.at(slabs[i].s1 + gap * R()),
            sz = R.range(0.04, 0.13) * Math.max(0.8, K),
            x = f.p[0] + R.gauss() * 0.1,
            z = f.p[2] + sdz * (f.r + R.range(0.02, 0.45));
          lump(
            M,
            [x, gy(x, z) + sz * 0.1, z],
            sz * R.range(1, 1.8),
            sz * R.range(0.5, 0.8),
            sz,
            R() * TAU,
            R() * 50,
            cl ? 8 : 12,
          );
        }
      }
  }
  for (const B of T.axes)
    if (B !== A && B.kind !== 'stem' && B.surf && B.ri[0] > 0.025 && lod < 2 && snowK > 0)
      (DX && DX.limb ? DX.limb : limbLoad)(
        M,
        B,
        (B.load ||= limbRuns((s) => B.C.at(s), (B.pr || 0) + 0.03, B.L * 0.92, B.seed, {
          minRun: 0.25,
          k: 0.6,
          tilt: 0.7,
          forks: [(B.pr || 0) + 0.1],
        })),
        { amt: snowK, step: pl ? 0.1 : 0.05, nc: pl ? 4 : 6, max: 0.045 },
      );
  const colony = (t, sd2, n, kind) => {
    for (let i = 0; i < n; i++) {
      const s = clamp(t * A.L + [0, 0.36, -0.3, 0.75, -0.68][i] * R.range(0.9, 1.2), 0.2, A.L - 0.2),
        q = onSurf(M, A, s, [0, [0.2, -0.1, 0.35, 0.1, -0.15][i] + R.gauss() * 0.08, sd2], 0.015);
      const sz = [0.085, 0.07, 0.065, 0.075, 0.058][i] * R.range(0.85, 1.15) * (T.prop ? 0.9 : Math.max(0.85, K));
      fungus(M, q.p, [R.gauss() * 0.3, 0, sd2], sz, rng(i * 31 + ((t * 100) | 0)), i < 2 ? pl : Math.max(pl, 1), {
        snow: 0.8,
        kind,
        up: [R.gauss() * 0.1, 1, -sd2 * R.range(0.05, 0.25)],
      });
    }
  };
  if (T.prop) {
    colony(0.4, 1, 3, 1);
    colony(0.5, -1, 3, 1);
  } else {
    colony(0.27, side, 3, 1);
    colony(0.72, side, 2, 1);
    colony(0.45, -side, 2, 1);
  }
  if (lod < 2 && !T.prop) {
    const Q = rng(T.seed + 61);
    for (let i = 0; i < (pl ? 1 : 2); i++) {
      const s = A.L * 0.27 + Q.range(0.45, 0.9) * Math.max(0.7, K) * (i % 2 ? 1 : -0.8),
        q = onSurf(M, A, s, [0, Q.range(0.1, 0.5), side], 0.008);
      fungus(M, q.p, [Q.gauss() * 0.3, 0, side], Q.range(0.025, 0.04), rng(i * 17 + 5), 1, {
        snow: 0.5,
        kind: 1,
        up: [0, 1, -side * 0.3],
      });
    }
  }
  if (DX)
    DX.dress(M, (B) => DX.style(B, deadStyle(T, B, lod, { ...base, detail: 1, px: opt.px || 0, hero: false })), surfR);
  else flaps(M, A, pl, rng(T.seed + 3));
  const dc = { outer: [0.5, 0.47, 0.42], inner: [0.42, 0.33, 0.25] };
  if (DX) {
  } else if (hero)
    peels(M, A, 9, 0.5, A.L - 0.4, rng(T.seed + 4), { k: 1.2, c: dc, dir: (f, o) => [0, 0.35 + o * 0.4, side] });
  else if (lod === 0)
    peels(M, A, 8, 0.5, A.L - 0.4, rng(T.seed + 4), {
      k: 1.5,
      c: { ...dc, nu: 7, nv: 3 },
      dir: (f, o) => [0, 0.35 + o * 0.4, side],
    });
  else addCurls(M, A, 40, 0.8, A.L - 0.5, rng(T.seed + 4), pl, { k: 1.4, c: dc });
  if (lod < 2) {
    const Q = rng(T.seed + 77),
      rad = surfR(M, A);
    for (let g = 0; g < (T.prop ? 4 : 3); g++) {
      const s0 = T.prop ? A.L * Q.range(0.12, 0.6) : g === 0 ? A.wins[side > 0 ? 0 : 1].s : A.L * Q.range(0.03, 0.7),
        sdz = g === 2 ? -side : side;
      for (let i = Q.int(2, 4); i > 0; i--) {
        const s = clamp(s0 + Q.gauss() * 0.12, 0.05, A.L - 0.1),
          q = onSurf(M, A, s, [0, T.prop ? Q.range(-0.9, -0.3) : Q.range(-0.3, 0.1), sdz], 0.004);
        const room = q.p[1] - gy(q.p[0], q.p[2]);
        if (room < 0.08) continue;
        hang(
          M,
          q.p,
          q.f.d,
          q.n,
          Q.range(0.05, 0.12),
          Math.min(room + 0.02, Q.range(0.1, T.prop ? 0.4 : 0.25)),
          rng((Q() * 1e9) | 0),
          { ...dc, one: pl > 0, nu: pl ? 4 : 6, nv: pl ? 2 : 3, lift: T.prop ? 0.6 : 0.8 },
        );
      }
    }
    if (cap1 > cap0) {
      const top = (x, z) => {
        let y = -1,
          bd = 1e9,
          by = 0;
        for (let v = cap0; v < cap1; v += 2) {
          const dx = M.P[v * 3] - x,
            dz = M.P[v * 3 + 2] - z,
            d = dx * dx + dz * dz;
          if (d < 0.004 && M.P[v * 3 + 1] > y) y = M.P[v * 3 + 1];
          if (d < bd) {
            bd = d;
            by = M.P[v * 3 + 1];
          }
        }
        return y > 0 ? y : bd < 0.02 ? by : gy(x, z);
      };
      for (let i = 0; i < 2; i++) {
        const S = slabs[(Q() * slabs.length) | 0];
        if (!S || S.s1 - S.s0 < 0.7) continue;
        const f = A.C.at(lerp(S.s0, S.s1, 0.25));
        stray(out.extra, f.p[0], f.p[2] + Q.gauss() * 0.03, top, Q.range(0.25, 0.4), Q.range(0.004, 0.006), Q, {
          a: Q.gauss() * 0.15,
          arch: 0.015,
        });
      }
    }
    for (let i = 0; i < 5; i++) {
      const f = A.C.at(A.L * Q.range(0, 0.9));
      stray(
        out.extra,
        f.p[0],
        f.p[2] + (Q() < 0.75 ? side : -side) * (f.r + Q.range(0.1, 0.6)),
        gy,
        Q.range(0.15, 0.45),
        Q.range(0.004, 0.007),
        Q,
        { arch: 0.03 },
      );
    }
    chips(
      M,
      Q,
      pl ? 14 : 30,
      (Q) => {
        const nearButt = Q() < 0.55,
          f = A.C.at(nearButt ? 0 : A.wins[(Q() * A.wins.length) | 0].s);
        const x = f.p[0] + (nearButt ? -0.2 : 0) + Q.gauss() * 0.15,
          z = f.p[2] + (nearButt ? Q.gauss() * 0.2 : side * (f.r + 0.05 + Q() ** 2 * 0.3));
        return [x, gy(x, z) + 0.005, z];
      },
      { size: pl ? 0.025 : 0.014 },
    );
  }
  debris(
    M,
    rng(T.seed + 8),
    T.prop || T.size < 5 ? 4 : 8,
    (Q) => {
      const nearButt = Q() < 0.6;
      const x = nearButt ? -T.L / 2 + Q.gauss() * 0.5 - 0.3 : Q.range(-T.L / 2, T.L / 2);
      const z = nearButt ? Q.gauss() * 0.4 : Q.sign() * Q.range(0.35, 0.8);
      return [x, gy(x, z) + Q() * 0.02, z];
    },
    pl,
    { size: 0.07 },
  );
}

function growStump(seed) {
  const T = tree(seed),
    R = T.R,
    H = R.range(0.7, 0.8),
    r0 = R.range(0.17, 0.2);
  T.kind = 'snag';
  T.r0 = r0;
  T.H = H + 0.2;
  T.size = 1.1;
  T.stump = 1;
  T.k = 0.3;
  const g = guide([
    [0, -0.5, 0],
    [0.01, 0.3, 0],
    [0.05, H, 0.02],
  ]);
  const A = stem(T, g, r0, {
    r1: r0 * 0.85,
    seg: 0.3,
    events: [{ s: 1.0, d: norm([0.3, 0.3, 1]), scar: 1, r: r0 * 0.2, swell: 1.3 }],
    wander: 0.02,
    relax: 0.5,
    prof: (t) => r0 * lerp(1, 0.88, t),
    brk: {
      rise: 0.14,
      fibres: 14,
      flen: 0.6,
      age: 0.7,
      dir: [0.3, 0, 1],
      hollow: 1.0,
      pow: 1.0,
      rough: 1.3,
      block: 2.2,
      shards: 3,
      bark: 0.95,
    },
  });
  T.A = A;
  T.stems = [A];
  T.foot = [{ x: 0, z: 0, r: r0 * 1.2 }];
  T.reach = 0.7;
  T.driftH = 0.08;
  return T;
}
function meshStump(T, lod, out, opt) {
  const M = out.M,
    A = T.A,
    hero = opt.hero && lod === 0,
    pl = hero ? 0 : partLod(lod, opt);
  if (!A.C) centerline(A, 0.02);
  const fa = opt.face ? Math.atan2(opt.face[1], opt.face[0]) : 1.2,
    fd = (o) => [Math.cos(fa + o), 0, Math.sin(fa + o)];
  const W = (y, o, l, w, d) => ({ s: sAtY(A, y), th: thOf(A, sAtY(A, y), fd(o)), l, w, d, flaps: 1 });
  A.wins = [W(0.45, -0.6, 0.16, 0.08, 0.05), W(0.5, 2.4, 0.15, 0.07, 0.04)];
  meshDead(T, lod, out, opt, {
    fine: hero ? 0.009 : 0.012,
    flare: 1.0,
    loss: 0.25,
    crustH: 0.45,
    dust: 0.6,
    tone: 0.85,
    lossAt: (c) => 0.3 * sstep(A.L - 0.4, A.L, c.s),
  });
  [
    [0.42, 0.5, 0.08],
    [0.56, 0.95, 0.06],
    [0.36, -1.3, 0.06],
  ].forEach(([y, o, sz], i) => {
    const d = fd(o),
      q = onSurf(M, A, sAtY(A, y), d, 0.01);
    fungus(M, q.p, d, sz, rng(T.seed * 3 + i), pl, { snow: 1, kind: i === 1 ? 1 : 0 });
  });
  flaps(M, A, pl, rng(T.seed + 3));
  if (lod < 2 && (opt.snow ?? 1) > 0) {
    const f = A.C.at(A.L - 0.05);
    lump(M, [f.p[0], f.p[1] + 0.03, f.p[2]], f.r * 0.95, 0.09, f.r * 0.9, 0.4, T.seed % 50, pl ? 10 : 14, {
      flat: 0.5,
    });
  }
  debris(
    M,
    rng(T.seed + 8),
    5,
    (Q) => {
      const a = fa + Q.gauss() * 0.9,
        d = 0.4 + Q() ** 1.5 * 0.8;
      return [Math.cos(a) * d, 0.05 * sat(1.2 - d) + 0.01, Math.sin(a) * d];
    },
    pl,
    { size: 0.06 },
  );
}
export function growSnag(seed, form) {
  if (form === 'stump') return growStump(seed);
  const T = tree(seed),
    R = T.R,
    short = form === 'short';
  const H = short ? R.range(2.5, 2.8) : R.range(4.2, 5.0),
    r0 = short ? R.range(0.12, 0.135) : R.range(0.18, 0.21),
    k = H / 4.6;
  T.kind = 'snag';
  T.r0 = r0;
  T.H = H + 0.4;
  T.size = short ? 3 : 5.5;
  T.short = short;
  const g = guide([
    [0, -0.5, 0],
    [0.02, 1 * k, 0],
    [0.14 * k, 2.2 * k, 0.05],
    [0.36 * k, 3.4 * k, 0.02],
    [0.5 * k, H, -0.05],
  ]);
  const G = { dead: 1, depth: 3, dens: 0.8, droop: 0.6, kink: 1.4 };
  const ev = [
    stubEv(T, 0.5 + 1.3 * k, [-1, 0.5, 0.4], r0 * 0.17, 0.2),
    { s: 0.5 + 1.9 * k, d: norm([0.3, 0.3, 1]), scar: 1, r: r0 * 0.24, swell: 1.5 },
    { s: 0.5 + 0.8 * k, d: norm([0.5, 0.3, -1]), scar: 1, r: r0 * 0.2, swell: 1.5 },
    stubEv(T, 0.5 + 2.3 * k, [0.6, 0.6, -0.8], r0 * 0.17, 0.3),
    deadLimb(T, 0.5 + H * 0.62, [-1, 0.55, 0.3], r0 * 0.28, 2.6 * Math.max(0.55, k), {
      brk: 0,
      depth: 2,
      G,
      lift: 0.06,
      sag: 0.12,
      kidBrk: 0.3,
      shoots: 1.5,
      seg: 0.5,
    }),
    deadLimb(T, 0.5 + H * 0.76, [0.8, 0.9, -0.5], r0 * 0.32, 1.3 * Math.max(0.6, k), { depth: 1, G, kidBrk: 0.8 }),
    deadLimb(T, 0.5 + H * 0.86, [0.5, 0.8, 0.8], r0 * 0.24, 0.8 * Math.max(0.7, k), { depth: 1, G }),
    stubEv(T, 0.5 + H * 0.93, [-0.6, 1, -0.6], 0.04, 0.4),
  ];
  const A = stem(T, g, r0, {
    r1: r0 * 0.6,
    seg: 0.5,
    events: ev,
    wander: 0.04,
    relax: 0.5,
    prof: (t) => r0 * lerp(1, 0.72, t),
    brk: {
      rise: 0.3 * Math.max(0.7, k),
      fibres: 16,
      flen: 0.8,
      age: 0.55,
      dir: [0.3, 0, 1],
      hollow: 1.0,
      pow: 1.0,
      rough: 1.3,
      block: 2.2,
      shards: 4,
      bark: 0.95,
    },
  });
  const ph = R() * 20;
  A.rmod = (s) => 1 + 0.06 * noise3(s * 1.5, ph, 2);
  T.A = A;
  T.stems = [A];
  T.foot = [{ x: 0, z: 0, r: r0 * 1.2 }];
  T.reach = 0.8;
  T.driftH = short ? 0.08 : 0.11;
  T.k = k;
  return T;
}
export function meshSnag(T, lod, out, opt = {}) {
  if (T.stump) return meshStump(T, lod, out, opt);
  const M = out.M,
    A = T.A,
    hero = opt.hero && lod === 0,
    pl = hero ? 0 : partLod(lod, opt),
    k = T.k;
  if (!A.C) centerline(A, 0.02);
  const fa = opt.face ? Math.atan2(opt.face[1], opt.face[0]) : 1.2,
    fd = (o) => [Math.cos(fa + o), 0, Math.sin(fa + o)];
  const kr = T.r0 / 0.21,
    W = (y, o, l, w, d) => ({
      s: sAtY(A, y),
      th: thOf(A, sAtY(A, y), fd(o)),
      l: l * kr,
      w: w * kr,
      d: d * kr,
      flaps: 1,
    });
  A.wins = [
    W(Math.max(0.95, 1.5 * k), -0.7, 0.24, 0.09, 0.07),
    W(2.7 * k, 0.6, 0.3 * Math.max(0.7, k), 0.09, 0.06),
    W(3.4 * k, 2.8, 0.3, 0.1, 0.05),
  ];
  const crustH = T.short ? 0.4 : 1.0;
  const DX = opt.deadx;
  if (DX) DX.begin(T, M, opt);
  const sbase = {
    fine: hero ? 0.009 : 0.011,
    flare: 1.0,
    loss: 0.15,
    crustH,
    dust: 0.5,
    tone: 0.88,
    spK: (s, y) => (y > (opt.top || 2.6) ? 1.8 : 1),
    lossAt: (c) => (c.A === A ? 0.3 * sstep(A.L - 0.6, A.L, c.s) : 0.25),
  };
  meshDead(T, lod, out, opt, sbase);
  const col = [
    [1.25, 0.5, 0.11],
    [1.5, 0.95, 0.075],
    [1.7, 0.3, 0.06],
    [2.6, -1.0, 0.09],
    [1.1, 3.0, 0.08],
    [3.3, 0.1, 0.05],
    [1.38, 0.15, 0.045],
    [2.75, -0.7, 0.05],
    [2.1, 0.9, 0.06],
  ];
  col.forEach(([y, o, sz], i) => {
    const yy = T.short ? Math.max(0.75 + i * 0.08, y * k * 1.1) : y * 1.2,
      d = fd(o),
      q = onSurf(M, A, sAtY(A, yy), d, 0.01);
    fungus(M, q.p, d, sz * Math.max(0.75, kr), rng(T.seed * 3 + i), pl, { snow: 1, kind: i === 3 || i === 1 ? 1 : 0 });
  });
  if (DX)
    DX.dress(M, (B) => DX.style(B, deadStyle(T, B, lod, { ...sbase, detail: 1, px: opt.px || 0, hero: false })), surfR);
  else flaps(M, A, pl, rng(T.seed + 3));
  const dc = { outer: [0.5, 0.47, 0.42], inner: [0.42, 0.33, 0.25] };
  if (DX) {
  } else if (hero)
    peels(M, A, 9, 0.5 + crustH * 0.7, Math.min(A.L - 0.3, 0.5 + (opt.top || 3) + 0.5), rng(T.seed + 4), {
      k: 1.2,
      c: dc,
      face: opt.face,
      crust: 0.75,
    });
  else if (lod === 0)
    peels(M, A, 8, 0.5 + crustH * 0.7, A.L - 0.3, rng(T.seed + 4), {
      k: 1.6,
      c: { ...dc, nu: 7, nv: 3 },
      face: opt.face,
      crust: 0.75,
    });
  else addCurls(M, A, 36, 0.5 + crustH, A.L - 0.3, rng(T.seed + 4), pl, { k: 1.5, c: dc });
  if (lod < 2) {
    const Q = rng(T.seed + 77),
      gy = (x, z) => 0.07 * sat(1.2 - Math.hypot(x, z)) + 0.01;
    chips(
      M,
      Q,
      pl ? 12 : 26,
      (Q) => {
        const a = fa + Q.gauss() * 1.2,
          d = T.r0 + 0.1 + Q() ** 1.5 * 1.0,
          x = Math.cos(a) * d,
          z = Math.sin(a) * d;
        return [x, gy(x, z), z];
      },
      { size: 0.03 },
    );
    for (let i = 0; i < 4; i++) {
      const a = fa + Q.gauss() * 1.2,
        d = Q.range(0.5, 1.2);
      stray(out.extra, Math.cos(a) * d, Math.sin(a) * d, gy, Q.range(0.3, 0.7), 0.006, Q);
    }
  }
  for (const B of T.axes)
    if (B !== A && B.surf && B.ri[0] > 0.03 && lod < 2)
      DX
        ? DX.limb(M, B, null)
        : limbSnow(M, B, (B.pr || 0) + 0.05, B.L * 0.8, {
            amt: 1,
            step: pl ? 0.12 : 0.05,
            max: 0.04,
            k: 1,
            bias: 0.15,
          });
  debris(
    M,
    rng(T.seed + 8),
    T.short ? 5 : 10,
    (Q) => {
      const a = Q() < 0.7 ? fa + Q.gauss() * 0.9 : Q() * TAU,
        d = 0.5 + Q() ** 1.5 * 1.2;
      return [Math.cos(a) * d, 0.06 * sat(1.2 - d) + 0.01, Math.sin(a) * d];
    },
    pl,
    { size: 0.07 },
  );
}

export function growTangle(seed, form) {
  if (form === 'few') return growBranches(seed);
  const T = tree(seed),
    R = T.R;
  T.kind = 'tangle';
  T.r0 = 0.07;
  T.H = 0.9;
  T.size = 3.5;
  T.L = 3.5;
  T.lying = 1;
  const N = 48,
    E = 2.6,
    cs = (2 * E) / N,
    HF = new Float32Array(N * N).fill(-0.04);
  const hAt = (x, z) => {
    const i = clamp(((x + E) / cs) | 0, 0, N - 1),
      j = clamp(((z + E) / cs) | 0, 0, N - 1);
    return HF[j * N + i];
  };
  const stamp = (A) => {
    for (let s = 0; s <= A.L; s += cs * 0.5) {
      const q = at(A, s),
        rr = q.r + cs * 0.7;
      for (let x = q.p[0] - rr; x <= q.p[0] + rr; x += cs * 0.5)
        for (let z = q.p[2] - rr; z <= q.p[2] + rr; z += cs * 0.5) {
          const i = ((x + E) / cs) | 0,
            j = ((z + E) / cs) | 0;
          if (i >= 0 && j >= 0 && i < N && j < N) HF[j * N + i] = Math.max(HF[j * N + i], q.p[1] + q.r);
        }
    }
  };
  const G = {
    dead: 1,
    depth: 4,
    dens: 1.3,
    droop: 0.15,
    kink: 0.8,
    maxUp: 0.7,
    floor: 0.0,
    sink: 0.05,
    budget: 3000,
    up: 0,
  };
  const spec = [
    [-1.8, 0.3, -0.15, 3.6, 0.075, 0.0, 0.04],
    [-1.5, 0.9, -0.55, 3.0, 0.055, 0.0, 0.05],
    [-1.2, -0.9, 0.45, 2.8, 0.05, 0.0, 0.04],
    [0.4, 1.3, -1.9, 2.3, 0.04, 0.02, 0.06],
    [-1.4, -0.3, 0.2, 2.2, 0.035, 0, 0.03],
    [1.6, -0.5, 2.9, 2.0, 0.03, 0, 0.04],
    [-0.8, 0.6, -0.9, 1.9, 0.03, 0.0, 0.05],
    [1.0, 0.3, 2.4, 1.6, 0.028, 0, 0.03],
    [-0.3, -1.0, 1.0, 1.8, 0.026, 0, 0.04],
    [0.2, -0.2, 0.1, 1.7, 0.025, 0, 0.03],
  ];
  spec.forEach(([x, z, hd, L, r, lift, arch], n) => {
    x += R.gauss() * 0.1;
    z += R.gauss() * 0.1;
    hd += R.gauss() * 0.12;
    const nseg = Math.max(4, Math.round(L / 0.4)),
      P = [];
    let px = x,
      pz = z,
      h = hd;
    for (let i = 0; i <= nseg; i++) {
      P.push([px, 0, pz]);
      h += R.gauss() * 0.07;
      px += (Math.cos(h) * L) / nseg;
      pz += (Math.sin(h) * L) / nseg;
    }
    const sup = P.map((p, i) => hAt(p[0], p[2]) + r * lerp(1, 0.4, i / nseg) * 0.8);
    sup[0] += lift - 0.03;
    const Y = sup.slice();
    for (let it = 0; it < 60; it++) for (let i = 1; i < nseg; i++) Y[i] = Math.max(sup[i], (Y[i - 1] + Y[i + 1]) / 2);
    const ph = R.range(0.3, 0.7);
    for (let i = 0; i <= nseg; i++) {
      const t = i / nseg;
      P[i][1] = Math.min(Y[i], 0.4) + arch * (t < ph ? t / ph : (1 - t) / (1 - ph)) + R.gauss() * 0.008 - 0.02;
    }
    const k0 = T.axes.length;
    const A = axis(T, P[0], norm(sub(P[1], P[0])), r, 1, { props: { kind: 'limb', dead: 1, main: 1 } });
    A.start = 'break';
    A.brk0 = { rise: r * 2.5, fibres: 8, age: 0.6 };
    const broken = n % 2 === 1;
    for (let i = 1; i <= nseg; i++) {
      const t = i / nseg;
      stepTo(A, P[i], Math.min(A.r, r * lerp(1, broken ? 0.5 : 0.15, t)));
      for (let rep = 0; rep < 2; rep++)
        if (i < nseg && i > 0 && R() < (rep ? 0.45 : 0.9)) {
          const sideA = (R() < 0.5 ? 1 : -1) * R.range(0.5, 1.0),
            cd = norm([
              A.d[0] * Math.cos(sideA) - A.d[2] * Math.sin(sideA),
              R.range(-0.1, 0.25),
              A.d[0] * Math.sin(sideA) + A.d[2] * Math.cos(sideA),
            ]);
          const cl = L * R.range(0.3, 0.55) * (1.1 - 0.5 * t);
          const k = fork(A, cd, Math.min(A.r * 0.65, limbR(cl, 1.6)), { take: 0.5, push: 0 });
          k.axis = limb(T, k.p, k.d, cl, k.r, 2, {
            parent: A,
            ps: k.s,
            G,
            depth: 1,
            lift: 0,
            sag: 0.03,
            kink: 0.08,
            dead: 1,
            minR: 0.009,
            thick: 1.3,
            seg: 0.4,
            kidUp: -0.05,
            flat: 0.4,
            brk: R() < 0.25 ? 1 : 0,
            shoots: 3.5,
            shootLen: 0.6,
            shoot0: 0.2,
            steer: (d, p) =>
              p[1] < 0.05
                ? norm([d[0], Math.max(d[1], 0) * 0.5 + 0.03, d[2]])
                : p[1] > 0.55
                  ? norm([d[0], Math.min(d[1], 0.1) - 0.1, d[2]])
                  : d,
            kidSteer: (d, p) => (p[1] < 0.05 ? norm([d[0], Math.max(d[1], 0) * 0.5 + 0.03, d[2]]) : d),
          });
          if (k.axis) k.axis.pr = k.rp;
        }
    }
    if (broken) {
      A.end = 'break';
      A.brk = { rise: A.r * 2, fibres: 5 };
    } else spray(T, tip(A), A.d, 1.1, Math.max(A.r, 0.006), 2, G, 0);
    for (let i = k0; i < T.axes.length; i++) {
      const B = T.axes[i];
      for (const p of B.P) if (p[1] < -0.03) p[1] = -0.03;
      stamp(B);
      B.age = n;
    }
  });
  for (const t of T.twigs) t.sway = 0;
  T.colliders = [{ a: [-1.5, 0.1, 0.3], b: [1.5, 0.1, -0.2], r: 0.15 }];
  T.ground = (Gm, lod) => {
    const sm = (x, z) => {
      let s = 0;
      for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++) s += Math.min(0.3, Math.max(0, hAt(x + a * 0.12, z + b * 0.12)));
      return s / 25;
    };
    drift(Gm, {
      ex: 2.8,
      ez: 2.4,
      cs: Gm.cs || [0.08, 0.16, 0.3][lod],
      reach: 0.5,
      height: 0.02,
      well: 0,
      seed,
      rough: 1.0,
      solid: 1,
      dist: (x, z) => 0.25 - sm(x, z) * 6 + 0.0,
      extra: (x, z) => Math.min(0.09, sm(x, z) * 0.8) * (0.7 + 0.6 * noise3(x * 1.5, seed, z * 1.5)),
    });
  };
  return T;
}
export function meshTangle(T, lod, out, opt = {}) {
  const M = out.M;
  for (const A of T.axes) {
    A.style = {
      loss: [0.15, 0.45, 0.25, 0.6][(A.age || 0) % 4],
      whiteR: A.age % 3 === 2 ? 0.06 : T.size === 3 ? 0.022 : 0.03,
      tone: 0.78,
    };
    if (A.main) A.kind = 'limb';
  }
  meshDead(T, lod, out, opt, { lying: 1, fine: 0.016, dust: 0.6, slump: 0 });
  for (const A of T.axes)
    if (A.surf && A.ri[0] > 0.03 && lod < 2)
      limbSnow(M, A, 0.1, A.L * 0.8, { amt: 0.9, step: lod ? 0.12 : 0.04, max: 0.025, bias: 0.0 });
  for (const A of T.axes)
    if (A.surf && A.main && A.ri[0] > 0.045) addCurls(M, A, 14, 0.2, A.L * 0.6, rng(A.id + 5), lod, { k: 1.0 });
}

function growProp(seed) {
  const T = tree(seed),
    R = T.R,
    j = (a) => R.gauss() * a;
  const L = R.range(4.6, 5.2),
    r0 = R.range(0.13, 0.15),
    top = R.range(0.95, 1.15);
  T.kind = 'log';
  T.L = L;
  T.r0 = r0;
  T.H = top + 0.4;
  T.size = 5;
  T.lying = 1;
  T.prop = 1;
  const x0 = -L / 2;
  const g = guide([
    [x0 - 0.1, top + r0 * 0.8, 0],
    [x0 + L * 0.3, top * 0.72 + r0 * 0.6, 0.05 + j(0.03)],
    [x0 + L * 0.65, top * 0.36 + 0.06, 0.1 + j(0.04)],
    [x0 + L, -0.02, 0.04],
  ]);
  const D = (fw, side, up) => [fw, up, side];
  const bushy = {
    kidP: 1,
    depth: 2,
    seg: 0.22,
    kink: 0.18,
    brk: 0,
    kidBrk: 0,
    shoots: 6,
    shootLen: 0.6,
    shoot0: 0.15,
    sag: 0.1,
    thick: 2.6,
    kidLen: 1.3,
    minR: 0.007,
    G: { dens: 1.8, depth: 4, floor: 0.0, sink: 0.05, budget: 500 },
  };
  const ev = [
    stubEv(T, L * 0.2, D(0.8, 0.7, 0.7), 0.03, 0.25),
    { s: L * 0.3, d: norm(D(0.3, 1, 0.3)), scar: 1, r: 0.035 },
    stubEv(T, L * 0.38, D(0.8, -0.6, 0.9), 0.03, 0.3),
    stubEv(T, L * 0.47, D(0.9, 0.8, 0.5), 0.03, 0.35),
    deadLimb(T, L * 0.56, D(1, 0.5, 0.6), 0.03, 1.3, { ...bushy }),
    deadLimb(T, L * 0.64, D(0.8, -1, 0.45), 0.035, 1.3, { ...bushy }),
    deadLimb(T, L * 0.72, D(1, 0.9, 0.3), 0.03, 1.2, { ...bushy }),
    deadLimb(T, L * 0.8, D(0.9, -0.3, 0.7), 0.028, 1.3, { ...bushy }),
    deadLimb(T, L * 0.88, D(1, 0.4, 0.6), 0.025, 1.0, { ...bushy }),
    deadLimb(T, L * 0.7, D(0.5, 0.3, -1), 0.045, 0.6, { depth: 0 }),
  ];
  const A = stem(T, g, r0, {
    r1: r0 * 0.5,
    seg: 0.5,
    events: ev,
    wander: 0.03,
    follow: 0.8,
    relax: 0.5,
    prof: (t) => r0 * lerp(1, 0.6, t),
    brk: { rise: 0.2, fibres: 10, age: 0.6 },
  });
  A.start = 'break';
  A.brk0 = {
    rise: 0.3,
    fibres: 14,
    flen: 1.0,
    age: 0.55,
    dir: [0, 0.6, 0.8],
    hollow: 0.5,
    pow: 1.0,
    rough: 1.2,
    block: 2.0,
    shards: 3,
    bark: 0.9,
  };
  A.u0 = [0, -1, 0];
  A.prep = (A) => {
    const W = (t, d, l, w, dep) => ({ s: t * A.L, th: thOf(A, t * A.L, d), l, w, d: dep, flaps: 1 });
    A.wins = [
      W(0.28, [0, 0.1, 1], 0.25, 0.07, 0.04),
      W(0.45, [0, 0.2, -1], 0.25, 0.07, 0.04),
      W(0.58, [0, 0.3, 1], 0.18, 0.06, 0.03),
    ];
  };
  const sx = x0 + 0.35;
  const S = stem(
    T,
    guide([
      [sx, -0.5, 0.02],
      [sx + 0.02, 0.3, 0.02],
      [sx + 0.06, top - 0.08, 0.01],
    ]),
    r0 * 1.08,
    {
      r1: r0,
      seg: 0.4,
      events: [],
      wander: 0.02,
      relax: 0.5,
      prof: (t) => r0 * lerp(1.1, 1.0, t),
      brk: {
        rise: 0.16,
        fibres: 10,
        flen: 0.5,
        age: 0.55,
        dir: [1, 0, 0.3],
        hollow: 0.6,
        pow: 1.0,
        rough: 1.2,
        block: 2.0,
        shards: 0,
        bark: 0.95,
      },
    },
  );
  S.style = { lying: 0, flare: 0.8, crustH: 0.7, slump: 0 };
  T.A = A;
  T.S = S;
  T.stems = [A, S];
  T.colliders = [
    { a: [sx, 0, 0], b: [sx, top, 0], r: r0 },
    ...[0, 1, 2].map((i) => ({ a: g.at((g.L * i) / 3), b: g.at((g.L * (i + 1)) / 3), r: r0 * lerp(1, 0.6, i / 3) })),
  ];
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const q = at(A, (A.L * i) / 16);
    pts.push([q.p[0], q.p[2], q.r, Math.max(0, q.p[1] - q.r)]);
  }
  T.ground = (G, lod) =>
    drift(G, {
      cx: 0,
      cz: 0,
      ex: L / 2 + 1.3,
      ez: 1.6,
      cs: G.cs || [0.07, 0.14, 0.28][lod],
      reach: 0.6,
      height: 0.07,
      well: 0.4,
      wellW: 0.1,
      seed,
      wind: [0.3, -1],
      tail: 1.0,
      dist: (x, z) => {
        let d = Math.hypot(x - sx, z) - r0;
        for (let i = 0; i < 16; i++) {
          const a = pts[i],
            b = pts[i + 1],
            vx = b[0] - a[0],
            vz = b[1] - a[1];
          const t = sat(((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz));
          d = Math.min(
            d,
            Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t) - lerp(a[2], b[2], t) + lerp(a[3], b[3], t) * 1.5,
          );
        }
        return d;
      },
    });
  return T;
}

function growLow(seed, sg) {
  const T = tree(seed),
    R = T.R,
    j = (a) => R.gauss() * a;
  const L = 1.8,
    r0 = 0.055;
  T.kind = 'log';
  T.L = L;
  T.r0 = r0;
  T.H = 0.2;
  T.size = 1.8;
  T.lying = 1;
  T.low = sg;
  T.K = 0.4;
  const x0 = -L / 2;
  const prof = [
    [0, 0.078, 0],
    [0.15, 0.075, 0.01],
    [0.32, 0.068, 0.03],
    [0.5, 0.056, 0.025],
    [0.68, 0.046, -0.005],
    [0.85, 0.036, -0.03],
    [1, 0.005, -0.025],
  ];
  const g = guide(prof.map(([t, y, z]) => [x0 + L * t, y, (z + (t ? j(0.005) : 0)) * sg]));
  const D = (fw, side, up) => norm([fw, up, side * sg]);
  const branch = (s, pts, r, o = {}) => ({
    s,
    must: 1,
    d: D(...pts[0]),
    r,
    k: { keep: 1 },
    grow: (k, A) => {
      const B = axis(T, k.p, k.d, k.r, 1, {
        parent: A,
        ps: k.s,
        props: { kind: 'limb', dead: 1, stub: o.stub ? 1 : 0 },
      });
      B.pr = k.rp;
      B.ease = 2;
      pts.forEach((q, i) =>
        stepTo(
          B,
          [k.p[0] + q[0], q[3] ? q[1] : k.p[1] + q[1], k.p[2] + q[2] * sg],
          k.r * lerp(1, o.end ?? 0.6, (i + 1) / pts.length),
        ),
      );
      B.end = o.tip ? 'tip' : 'break';
      B.brk = { rise: B.r * 1.8, fibres: 6, age: 0.6, bark: 0.5 };
      for (const [t, off, rr] of o.kids || []) {
        const q = at(B, B.L * t),
          P = [q.p];
        let p = q.p;
        for (const w of off) {
          p = [p[0] + w[0], p[1] + w[1], p[2] + w[2] * sg];
          P.push(p);
        }
        twig(T, Float32Array.from(P.flat()), rr, rr * 0.3, { lvl: 1, sway: 0, dead: 1 });
        for (let i = 1; i < P.length - 1; i++) {
          const a = P[i],
            d = norm(sub(P[i + 1], a)),
            sd = i % 2 ? 1 : -1,
            l = R.range(0.06, 0.13),
            e = [
              a[0] + (d[0] - d[2] * sd * 0.8) * l,
              a[1] + R.range(-0.015, 0.02),
              a[2] + (d[2] + d[0] * sd * 0.8) * l,
            ];
          twig(
            T,
            Float32Array.from([...a, ...mix3(a, e, 0.5).map((v, c) => v + (c === 1 ? 0.008 : 0)), ...e]),
            0.002,
            0.001,
            { lvl: 2, sway: 0, dead: 1 },
          );
        }
      }
      return B;
    },
  });
  const ev = [
    branch(
      0.16,
      [
        [0.03, -0.05, -0.03],
        [0.06, -0.06, -0.07, 1],
      ],
      0.02,
      { stub: 1, end: 0.8 },
    ),
    { s: 0.36, must: 1, d: D(0.3, 1, 0.25), scar: 1, r: 0.016, swell: 1.3 },
    branch(
      0.56,
      [
        [0.05, 0.03, -0.05],
        [0.11, 0.06, -0.09],
        [0.16, 0.065, -0.12],
      ],
      0.015,
      { stub: 1, end: 0.7 },
    ),
    branch(
      0.95,
      [
        [0.08, 0.01, -0.08],
        [0.2, 0.02, -0.15],
        [0.3, 0.0, -0.24],
        [0.46, 0.0, -0.28],
        [0.58, 0.0, -0.36, 1],
      ],
      0.018,
      {
        end: 0.35,
        kids: [
          [
            0.45,
            [
              [0.1, 0.01, 0.0],
              [0.2, 0.01, 0.05],
              [0.3, -0.01, 0.06],
            ],
            0.004,
          ],
        ],
      },
    ),
    branch(
      1.3,
      [
        [0.07, 0.0, 0.08],
        [0.16, -0.015, 0.15],
        [0.24, 0.0, 0.24, 1],
      ],
      0.013,
      { end: 0.5 },
    ),
  ];
  const A = stem(T, g, r0, {
    r1: r0 * 0.6,
    seg: 0.3,
    events: ev,
    wander: 0.008,
    follow: 0.9,
    relax: 0.5,
    minGap: 0.08,
    prof: (t) => r0 * lerp(1, 0.8, t),
    brk: { rise: 0.06, fibres: 8, age: 0.6 },
  });
  A.start = 'break';
  A.brk0 = {
    rise: 0.07,
    fibres: 14,
    flen: 1.0,
    age: 0.6,
    dir: [0, -0.7, 0.6 * sg],
    hollow: 0.6,
    pow: 1.0,
    rough: 1.1,
    block: 1.5,
    shards: 3,
    bark: 0.9,
  };
  A.u0 = [0, -1, 0];
  const ph = R() * 20;
  A.rmod = (s) => 1 + 0.06 * Math.exp(-s / 0.2) + 0.04 * noise3(s * 2.5, ph, 1);
  A.prep = (A) => {
    const W = (s, up, l, w, dep, fl = 1, side = sg) => ({
      s,
      th: thOf(A, s, [0, up, side]),
      l,
      w,
      d: dep,
      flaps: fl,
      small: 1,
    });
    A.wins = [
      W(0.24, 0.2, 0.07, 0.026, 0.014),
      W(0.7, 0.3, 0.09, 0.03, 0.016),
      W(0.98, 0.0, 0.05, 0.02, 0.012, 0),
      W(1.5, 0.3, 0.08, 0.026, 0.014, 0),
      W(0.8, 0.2, 0.1, 0.03, 0.014, 0, -sg),
    ];
  };
  T.A = A;
  T.stems = [A];
  const slab = (s0, s1, d, e0, e1, slump = 0) => ({
    s0,
    s1,
    d,
    w: [R.range(0.95, 1.1), R.range(0.95, 1.1)],
    slump,
    e: [e0, e1],
    skew: [j(0.03), j(0.03)],
    sd: R() * 50,
    over: R.range(0.2, 0.5),
  });
  T.slabs = [slab(0.08, 1.02, 1.0, 0.12, 0.05), slab(1.12, 1.78, 0.9, 0.05, 0.15, 0.1)];
  T.colliders = [0, 1, 2].map((i) => ({
    a: g.at((g.L * i) / 3),
    b: g.at((g.L * (i + 1)) / 3),
    r: r0 * lerp(1, 0.8, i / 3),
  }));
  T.ground = () => {};
  return T;
}

function meshLow(T, lod, out, opt) {
  const M = out.M,
    A = T.A,
    sg = T.low,
    R = rng(T.seed + 99),
    gy = opt.gy || (() => 0),
    fine = lod === 0,
    pl = fine ? 0 : lod;
  const snowK = opt.snow ?? 1;
  meshDead(
    T,
    lod,
    out,
    { ...opt, hero: fine },
    {
      lying: 1,
      fine: 0.008,
      maxSides: 64,
      loss: -0.2,
      dust: 0.3,
      tone: 1.05,
      slump: 0.3,
      rough: 1,
      markK: 0.35,
      wear: 0.5,
      lich: 0.4,
      whiteR: 0.014,
      endL: 0.4,
      lossAt: (c) => (c.A === A ? 0.5 * sstep(0.15, 0, c.s) : 0.3),
      skin: (c) => {
        if (c.A === A) c.ao = lerp(0.7, 1, sstep(-0.9, 0.1, c.dy)) * (1 - 0.2 * c.win);
        else c.ao = Math.max(c.ao, 0.9);
      },
    },
  );
  const slabs = T.slabs,
    rad = surfR(M, A);
  if (snowK > 0) {
    logCap(M, A, rad, slabs, { depth: 0.038 * snowK, step: [0.02, 0.06, 0.15][lod], nc: [14, 8, 6][lod], swell: 1 });
    const amount = (s) => {
      let a = 0;
      for (const S of slabs) a = Math.max(a, sstep(S.s0 - 0.06, S.s0 + 0.08, s) * sstep(S.s1 + 0.06, S.s1 - 0.08, s));
      return a;
    };
    for (const g of A.surf.rings) {
      const a = amount(g.s);
      for (let k = 0; k <= g.sides; k++) {
        const v = g.v + k;
        M.X[v * 4 + 2] = Math.max(M.X[v * 4 + 2] * 0.6, a * sstep(0.45, 0.9, M.N[v * 3 + 1]) * 0.75);
      }
    }
    const bank = (s, side, len, h, w) => {
      const f = A.C.at(s),
        x = f.p[0],
        z = f.p[2] + side * f.r * 0.8;
      lump(M, [x, gy(x, z) - h * 0.3, z], len, h, w, R.gauss() * 0.1, R() * 50, fine ? 14 : 8, { flat: 0.3 });
    };
    bank(1.2, sg, 0.2, 0.04, 0.1);
    bank(1.65, sg, 0.28, 0.07, 0.13);
    bank(1.45, -sg, 0.3, 0.06, 0.14);
    bank(0.2, -sg, 0.1, 0.035, 0.08);
    if (lod < 2)
      for (let i = 0; i < 3; i++) {
        const f = A.C.at(1.07 + R.gauss() * 0.05),
          sz = R.range(0.015, 0.035),
          z = f.p[2] + sg * (f.r + R.range(0.03, 0.15));
        lump(M, [f.p[0], gy(f.p[0], z), z], sz * 1.4, sz * 0.8, sz, R() * TAU, R() * 50, 10);
      }
  }
  for (const B of T.axes)
    if (B !== A && B.surf && !B.stub && lod < 2 && snowK > 0)
      limbLoad(
        M,
        B,
        (B.load ||= limbRuns((s) => B.C.at(s), (B.pr || 0) + 0.02, B.L * 0.9, B.seed, {
          minRun: 0.15,
          k: 0.3,
          tilt: 0.7,
          minR: 0.005,
        })),
        { amt: snowK, step: 0.04, nc: 6, max: 0.018, k: 1.1 },
      );
  [
    [0.46, 0.1, 0.042],
    [0.86, -0.15, 0.034],
    [1.22, 0.35, 0.04],
  ].forEach(([s, up, sz], i) => {
    const q = onSurf(M, A, s, [0, up, sg], 0.01);
    fungus(M, q.p, [R.gauss() * 0.35, 0, sg], sz, rng(i * 31 + 7), pl, {
      snow: 0.6,
      kind: 1,
      up: [R.gauss() * 0.12, 1, sg * R.range(0.1, 0.3)],
    });
  });
  const dc = { outer: [0.6, 0.56, 0.5], inner: [0.5, 0.39, 0.3] };
  if (lod < 2) {
    for (const w of A.wins)
      if (w.flaps) {
        const s = w.s + w.l * 0.3,
          r = A.C.at(s).r,
          dir = R.sign();
        curl(M, A, s, w.th + (dir * w.w * 1.2) / r, 0.045, w.l * 1.1, rng((R() * 1e9) | 0), pl, {
          rad: (ss, t) => Math.max(rad(ss, t), r * 0.97),
          sg: -dir,
          roll: 2.2,
          tight: 0.7,
          ...dc,
        });
      }
    peels(M, A, fine ? 5 : 2, 0.15, 1.6, rng(T.seed + 4), {
      k: 1.1,
      c: { ...dc, nu: fine ? 10 : 6 },
      dir: (f, o) => [0, 0.2 + o * 0.5, sg],
    });
    for (const [s0, n] of [
      [0.1, 2],
      [0.34, 1],
    ])
      for (let i = 0; i < n; i++) {
        const s = s0 + i * R.range(0.05, 0.1),
          q = onSurf(M, A, s, [0, R.range(-0.6, -0.1), sg], 0.003),
          room = q.p[1] - gy(q.p[0], q.p[2]);
        if (room < 0.04) continue;
        hang(
          M,
          q.p,
          q.f.d,
          q.n,
          R.range(0.05, 0.09),
          Math.min(room + 0.015, R.range(0.05, 0.11)),
          rng((R() * 1e9) | 0),
          { ...dc, nu: fine ? 8 : 4, nv: fine ? 4 : 2, lift: 0.7 },
        );
      }
    for (const [s, off, n] of [
      [-0.03, 0.1, 16],
      [0.7, 0.13, 10],
    ]) {
      const f = A.C.at(Math.max(0, s)),
        cx = f.p[0] + Math.min(0, s),
        cz = f.p[2] + sg * off;
      chips(
        M,
        R,
        fine ? n : n >> 1,
        (Q) => {
          const x = cx + Q.gauss() * 0.09,
            z = cz + Q.gauss() * 0.07;
          return [x, gy(x, z) + 0.003, z];
        },
        { size: 0.008 },
      );
      stray(
        out.extra,
        cx + R.gauss() * 0.1 - 0.1,
        cz + sg * R.range(0, 0.1),
        gy,
        R.range(0.12, 0.3),
        R.range(0.0025, 0.0035),
        R,
        { a: R.gauss() * 0.5, arch: 0.01 },
      );
    }
    debris(
      M,
      rng(T.seed + 8),
      4,
      (Q) => {
        const x = -T.L / 2 + Q.range(-0.2, 0.3),
          z = sg * Q.range(0.02, 0.22);
        return [x, gy(x, z) + 0.004, z];
      },
      pl,
      { size: 0.03 },
    );
  }
}

function growBranches(seed) {
  const T = tree(seed),
    R = T.R;
  T.kind = 'tangle';
  T.r0 = 0.05;
  T.H = 0.8;
  T.size = 3;
  T.L = 3;
  T.lying = 1;
  const G = {
    dead: 1,
    depth: 3,
    dens: 1.0,
    droop: 0.2,
    kink: 1.0,
    maxUp: 0.85,
    floor: 0.0,
    sink: 0.05,
    budget: 1500,
    up: 0.5,
  };
  const spec = [
    [-1.5, 0.1, 0.05, 3.0, 0.055, 0.16],
    [-0.9, 0.7, -0.6, 2.2, 0.038, 0.12],
    [1.1, -0.6, 2.7, 1.6, 0.03, 0.06],
  ];
  const n = R() < 0.5 ? 2 : 3;
  spec.slice(0, n).forEach(([x, z, hd, L, r, arch], k) => {
    x += R.gauss() * 0.1;
    z += R.gauss() * 0.1;
    hd += R.gauss() * 0.15;
    const nseg = 7,
      P = [],
      ph = R.range(0.35, 0.65),
      lift = k === 1 ? 0.1 : 0;
    let px = x,
      pz = z,
      h = hd;
    for (let i = 0; i <= nseg; i++) {
      const t = i / nseg;
      P.push([px, r * 0.6 + (arch + lift) * (t < ph ? t / ph : (1 - t) / (1 - ph)) + R.gauss() * 0.01, pz]);
      h += R.gauss() * 0.08;
      px += (Math.cos(h) * L) / nseg;
      pz += (Math.sin(h) * L) / nseg;
    }
    const k0 = T.axes.length;
    const A = axis(T, P[0], norm(sub(P[1], P[0])), r, 1, { props: { kind: 'limb', dead: 1, main: 1 } });
    A.start = 'break';
    A.brk0 = { rise: r * 2.5, fibres: 8, age: 0.6 };
    for (let i = 1; i <= nseg; i++) {
      const t = i / nseg;
      stepTo(A, P[i], Math.min(A.r, r * lerp(1, 0.2, t)));
      if (i === nseg) break;
      for (let rep = 0; rep < (i > 1 ? 2 : 1); rep++) {
        const sideA = (R() < 0.5 ? 1 : -1) * R.range(0.4, 1.0),
          up = rep ? R.range(0.5, 1.1) : R.range(0.0, 0.35);
        const cd = norm([
          A.d[0] * Math.cos(sideA) - A.d[2] * Math.sin(sideA),
          up,
          A.d[0] * Math.sin(sideA) + A.d[2] * Math.cos(sideA),
        ]);
        const cl = (rep ? R.range(0.6, 1.0) : L * R.range(0.3, 0.5)) * (1.1 - 0.4 * t);
        const f = fork(A, cd, Math.min(A.r * 0.65, limbR(cl, 1.8)), { take: 0.5, push: 0 });
        f.axis = limb(T, f.p, f.d, cl, f.r, 2, {
          parent: A,
          ps: f.s,
          G,
          depth: 1,
          lift: 0,
          sag: 0.05,
          kink: 0.1,
          dead: 1,
          minR: 0.009,
          thick: 1.4,
          seg: 0.3,
          kidUp: rep ? 0.1 : 0.05,
          flat: 0.6,
          brk: R() < 0.3 ? 1 : 0,
          shoots: 3,
          shootLen: 0.5,
          shoot0: 0.2,
          steer: (d, p) => (p[1] < 0.04 ? norm([d[0], Math.max(d[1], 0) * 0.5 + 0.03, d[2]]) : d),
          kidSteer: (d, p) => (p[1] < 0.04 ? norm([d[0], Math.max(d[1], 0) * 0.5 + 0.03, d[2]]) : d),
        });
        if (f.axis) f.axis.pr = f.rp;
      }
    }
    spray(T, tip(A), A.d, 0.8, Math.max(A.r, 0.006), 2, G, 0);
    for (let i = k0; i < T.axes.length; i++) T.axes[i].age = k;
  });
  for (const t of T.twigs) t.sway = 0;
  T.colliders = [{ a: [-1.4, 0.1, 0.1], b: [1.4, 0.1, 0.2], r: 0.15 }];
  T.ground = (Gm, lod) =>
    drift(Gm, {
      ex: 2.2,
      ez: 1.5,
      cs: Gm.cs || [0.08, 0.16, 0.3][lod],
      reach: 0.4,
      height: 0.04,
      well: 0.2,
      seed,
      rough: 0.8,
      solid: 1,
      dist: (x, z) => Math.hypot(Math.max(0, Math.abs(x) - 1.3), z - 0.15 - x * 0.05) - 0.05,
    });
  return T;
}
