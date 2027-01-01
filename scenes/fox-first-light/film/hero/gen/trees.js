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
  Mesh,
} from './core.js';
import {
  tree,
  axis,
  step,
  stepTo,
  fork,
  scar,
  at,
  sAtY,
  guide,
  occupancy,
  spray,
  limb,
  stem,
  limbR,
  tip,
  twig,
  pipeRest,
} from './grow.js';
import { centerline, meshAxis, radial, thetaOf, fields } from './mesh.js';
import { samp } from './tex.js';
import { breakEnd, cap, curl, fungus, splinter, woodTint } from './parts.js';
import { limbSnow, limbRuns, limbLoad, drift, lump } from './snow.js';
import { furrows, rootFlare, peel, hang, stray, chips } from './detail.js';

const LODK = [1, 2.6, 6];

export function livingStyle(T, A, lod, o = {}) {
  const F = fields(),
    TS = F.S,
    K = LODK[lod] / (o.detail ?? 1),
    px = o.px || 0;
  const r0 = A.ri[0],
    sd = A.seed * 37 + 3;
  const isStem = A.kind === 'stem',
    rooted = isStem && !A.parent;
  const R = rng((A.seed * 1e6) | 0);
  const flare = (o.flare ?? 1) * (rooted ? 1 : 0);
  const hero = o.hero && isStem && lod === 0;
  const roots = flare > 0 ? rootFlare((A.seed * 1e5) | 0, r0, flare * (hero ? 1.15 : 0.8), o.lobes) : null;
  const fur = rooted && lod === 0 && r0 > 0.06 ? furrows(A.seed, r0, { w: clamp(r0 * 0.4, 0.05, 0.08) }) : null;
  const crustH = o.crustH ?? 1.5,
    crustSide = R() * TAU,
    crustAsym = o.crustAsym ?? 0.25;
  const fine = hero ? Math.max(0.008, r0 * 0.07) : (o.fine ?? 0.011),
    near = hero ? Math.max(o.top || 2, 1.5) : (o.near ?? 3.2);
  const dead = A.dead || 0;
  const burls = (o.burls || []).slice();
  if (isStem && r0 > 0.08)
    for (let s = R.range(0.8, 1.5); s < Math.min(A.L * 0.6, 9); s += R.range(0.6, 1.6))
      burls.push({
        s,
        th: R() * TAU,
        l: r0 * R.range(0.8, 1.8),
        w: r0 * R.range(0.5, 1.0),
        h: r0 * R.range(0.06, 0.16),
        dark: R() < 0.3 && !o.clean ? 0.7 : 0,
      });
  const big = [];
  if (hero && rooted && r0 > 0.09 && !A.stool) {
    const Q = rng((A.seed * 1e5) | 0),
      f0 = A.C.at(1),
      th0 = o.face ? thetaOf(f0, [o.face[0], 0, o.face[1]]) : Q() * TAU;
    for (let i = 0; i < (o.bigBurls ?? 0); i++) {
      const b = {
        s: sAtY(A, Math.min(near * 0.8, Q.range(0.7, 1.3) + i * 0.9)),
        th: th0 + (i ? -1 : 1) * Q.range(0.7, 1.2),
        l: r0 * 0.9,
        w: r0 * 0.75,
        h: r0 * Q.range(0.35, 0.5),
        dark: 1,
      };
      burls.push(b);
      big.push(b);
    }
  }
  A.burls = big;
  const damp = o.damp ?? R() * TAU,
    ageW = o.wear ?? lerp(0.45, 0.8, sstep(0.06, 0.25, T.r0 || r0)),
    ageL = o.lich ?? lerp(0.3, 0.75, sstep(0.06, 0.25, T.r0 || r0));
  const S = {
    maxSides: [o.maxSides ?? 320, 96, 28][lod],
    minSides: [r0 > 0.05 ? 8 : 5, r0 > 0.05 ? 6 : 4, 4][lod],
    aspect: isStem ? (hero ? 1.7 : 1.5) : px > 0.005 && lod === 0 ? 4 : 2.6,
    spacing: (s, r, y) => {
      const h = y - (o.ground ?? 0);
      if (hero)
        return h < -0.15
          ? 0.1
          : Math.max(
              lerp(lerp(fine, fine * 1.6, sstep(crustH, crustH + 0.6, h)), 0.07, sstep(near, near + 1.2, h)),
              px * 2.5,
              h > near + 1.2 ? Math.min(r * 0.6, 0.07) : 0,
            );
      let d = lerp(fine, fine * 2.4, sstep(crustH * 0.7, crustH * 1.5 + 0.4, h));
      d = lerp(d, 0.06, sstep(near, near + 3, h));
      d = lerp(d, 0.12, sstep(8, 14, h));
      if (h < -0.12) d = 0.1;
      if (!isStem) d = Math.max(d * (o.limbK ?? 1.6), r * 0.42, 0.012);
      d = Math.min(d, Math.max(r * (isStem ? 0.6 : 0.9), 0.012));
      return Math.max(d * K, Math.max(px, o.lpx || 0) * (isStem ? 2 : 5) * LODK[lod]);
    },
    oval: isStem ? 0.045 : 0.06,
    lump: o.lump ?? (isStem ? 0.05 : 0.06),
    collar: A.parent ? (A.noCollar ? 0.12 : 0.45) : 0,
    shape: (c) => {
      let d = 0;
      const y = c.f.p[1],
        r = c.f.r;
      c.crest = 0;
      if (roots && y < 2.5) {
        const yy = Math.max(y, -0.3);
        d += roots(c.th, y);
        c.crest = roots.crest;
        d += r * flare * 0.05 * Math.exp(-Math.max(0, yy) / 1.2) * Math.sin(c.th * 5 + sd + yy * 0.8);
      }
      for (const b of burls) {
        const e = (c.s - b.s) / b.l,
          x = (angd(c.th, b.th) * r) / b.w;
        const q = e * e + x * x;
        if (q < 6) d += b.h * Math.exp(-q) * (b.dark ? 1 + 0.25 * noise3(c.x * 9, c.y * 9, c.z * 9) : 1);
      }
      if (o.shape) d += o.shape(c);
      return d;
    },
    skin: (c) => {
      const y = c.y,
        r = c.f.r,
        u = c.u,
        v = c.v;
      const n1 = noise3(c.cs * 1.2 + sd, c.sn * 1.2, c.s * 0.7),
        n2 = noise3(c.cs * 3 + sd, c.sn * 3, c.s * 2.5);
      const wr = o.whiteR ?? (isStem ? 0.022 : 0.02);
      c.young = sstep(wr * 1.5, wr * 0.6, r + n2 * wr * 0.35);
      if (o.young) c.young = Math.max(c.young, o.young);
      const tone = 0.93 + 0.1 * n1 + 0.05 * n2;
      const low = rooted ? sstep(0.2, crustH + 1.5, y) : 1;
      c.tr = tone * lerp(0.9, 1, low);
      c.tg = tone * lerp(0.89, 1, low);
      c.tb = tone * lerp(0.87, 1, low);
      if (o.tint) {
        c.tr *= o.tint[0];
        c.tg *= o.tint[1];
        c.tb *= o.tint[2];
      }
      let cr = 0;
      if (crustH > 0 && (rooted || o.crustAll)) {
        const side = Math.cos(c.th - crustSide) * crustAsym;
        const vt = samp(F.vert, TS, u, v * 0.5) - 0.5;
        const hh = crustH * (1 + side + 0.45 * n1);
        cr = sat(1.25 - ((y + 0.1) / Math.max(0.1, hh)) * 0.95 + vt * 1.0 + n2 * 0.25);
        cr *= o.clean ? sstep(crustH * 2.2, crustH * 1.3, y) : sstep(crustH * 2.6 + 0.5, crustH * 1.6, y);
      }
      if (o.crust0)
        cr = Math.max(
          cr,
          o.crust0 * (1 - sstep(0, o.crust0L ?? 1.5, c.s - (A.pr || 0))) + n2 * 0.2 * (o.crust0 > 0 ? 1 : 0),
        );
      const ageK = (o.marks ?? 1) * sstep(0.03, 0.12, r);
      if (ageK > 0) {
        const st = samp(F.streak, TS, u, v),
          bl = samp(F.blot, TS, u, v);
        const zone = sstep(-0.3, 0.5, noise3(sd, c.s * 0.45, 1.7));
        cr = Math.max(cr, sat((st - 0.56 + 0.22 * zone * ageK + (bl - 0.5) * 0.4) * 2.2) * 0.85 * Math.min(1, ageK));
      }
      cr = Math.max(cr, c.mark * (0.9 + 0.3 * n2));
      if (A.parent && !A.noCollar)
        cr = Math.max(cr, 0.75 * (1 - sstep(A.pr || 0, (A.pr || 0) + r0 * 2.5 + 0.05, c.s)) * sstep(0.015, 0.04, r0));
      if (!isStem) {
        cr = Math.max(cr, ((o.under ?? 0.5) * sstep(0.1, -0.9, c.dy) + n2 * 0.25 + n1 * 0.2) * sstep(0.02, 0.06, r));
        const g = lerp(0.8, 0.9, sstep(0.02, 0.1, r));
        c.tr *= g;
        c.tg *= g * 0.98;
        c.tb *= g * 0.97;
        if (o.limbSnow && c.load > 0) c.snow = o.limbSnow * c.load * sstep(0.35, 0.75, c.dy + n2 * 0.15);
      }
      for (const b of burls) {
        if (!b.dark) continue;
        const e = (c.s - b.s) / b.l;
        if (e > 2 || e < -2) continue;
        const x = (angd(c.th, b.th) * r) / b.w;
        cr = Math.max(cr, b.dark * Math.exp(-(e * e + x * x) * 1.2));
      }
      c.crust = sat(cr) * (1 - c.young * 0.7);
      c.depth = (o.depth ?? 1) * lerp(0.45, 1, sstep(0.5, 0.95, cr));
      if (fur && c.crust > 0.3) {
        const q = fur(c.th, c.s),
          m = sstep(0.3, 0.9, c.crust) * sstep(0.04, 0.015, c.sp);
        c.disp += (q.h - 0.6) * Math.min(0.035, r * 0.18) * m;
        c.ao *= lerp(1, 0.7 + 0.3 * q.h, m);
      }
      if (dead) {
        c.loss = sat(dead * 0.6 + n2 * 0.5 + n1 * 0.3);
        c.tr *= 0.8;
        c.tg *= 0.78;
        c.tb *= 0.75;
      }
      const wz = noise3(c.cs * 0.9 + sd + 11, c.sn * 0.9, c.s * 1.1);
      const above = rooted ? sstep(crustH + 3.5, crustH + 0.3, y) : 0.3 * sstep(3, 0, c.s);
      c.wear =
        ageW * (0.55 + 0.6 * above + 0.55 * wz) * sstep(0.015, 0.07, r) +
        0.45 * c.knot +
        (dead ? 0.5 : 0) +
        0.3 * sat(c.crust * 2);
      const lz = noise3(c.cs * 1.1 + sd + 23, c.sn * 1.1, c.s * 0.8);
      const side = 0.5 + 0.5 * Math.cos(c.th - damp);
      c.lich =
        ageL *
          (0.25 + 0.75 * side + 0.6 * lz + 0.5 * Math.max(0, c.dy) * (1 - Math.abs(c.f.d[1]))) *
          lerp(1.15, 0.6, sstep(1, 8, y)) *
          sstep(0.012, 0.05, r) +
        (dead ? 0.3 : 0);
      c.ao *= lerp(0.85, 1, sstep(-0.05, 0.4, y));
      if (o.skin) o.skin(c);
    },
  };
  if (o.load)
    S.ring = (f, c) => {
      c.load = sat(o.load.depth(f.s) * 1.6);
    };
  else
    S.ring = (f, c) => {
      c.load = 0;
    };
  if (o.s0 != null) S.s0 = o.s0;
  return S;
}

function crown(T, A, o) {}

function scaffoldEvents(T, Gd, o) {
  const R = T.R,
    ev = [];
  let s = o.from,
    az = o.az ?? R() * TAU;
  const span = o.to - o.from;
  while (s < o.to) {
    const t = (s - o.from) / span;
    s += (o.gap ?? 0.7) * R.range(0.25, 1.9) * lerp(1.2, 0.7, t);
    if (s > o.to) break;
    az += 2.4 + R.gauss() * 0.5;
    let a = az;
    if (o.bias)
      for (let k = 0; k < 4; k++) {
        const c = az + k * 1.7 + R();
        if (R() < o.bias(c)) {
          a = c;
          break;
        }
      }
    const env = (o.env || ((t) => Math.sin(PI * (0.2 + 0.78 * t)) ** 0.6))(t);
    const L = Math.max(0.7, o.len * 0.74 * env * R.range(0.6, 1.3) * (o.lenK ? o.lenK(a, t) : 1));
    const el = lerp((o.el0 ?? 0.55) + 0.12, (o.el1 ?? 1.05) + 0.05, t) + R.gauss() * 0.15;
    const d = dirAE(a, el);
    const deadP = (o.deadP ?? 0.1) * (1 - t);
    const isDead = R() < deadP;
    ev.push({
      s,
      d,
      r: limbR(L, o.thick ?? 1.1),
      k: { maxShare: 0.55, push: 0.5, take: 0.6 },
      carry: 0.6,
      grow: (k, A) => {
        const G = isDead ? { ...o.G, dead: 1, depth: 3, dens: 0.5 } : { ...o.G, col: R() };
        const B = limb(T, k.p, k.d, isDead ? L * 0.6 : L, k.r, 1, {
          parent: A,
          ps: k.s,
          G,
          depth: 2,
          lift: (o.lift ?? 0.1) * 1.3 * R.range(0.6, 1.6),
          sag: (o.sag ?? 0.16) * 0.75 * R.range(0.5, 1.5),
          env: o.space,
          thick: o.thick ?? 1.1,
          sway0: 0.1 + 0.2 * t,
          dead: isDead ? 0.6 : 0,
          brk: isDead && R() < 0.5 ? 1 : 0,
          kidP: 0.9,
          seg: o.seg ?? 0.6,
          minR: 0.011,
          shoots: 2.6,
          shootLen: 0.8,
          ...(o.limb || {}),
        });
        if (B) B.pr = k.rp;
        return B;
      },
    });
  }
  return ev;
}

export function leader(T, k, A, ctrl, o) {
  const span = o.span ?? k.rp * 4.5;
  k.span = span;
  const g = guide([k.p, ...ctrl.map((c) => add(k.p, c))]);
  const ev = o.events ? o.events(g) : [];
  const B = stem(T, g, k.r, {
    parent: A,
    ps: k.s,
    r1: 0.012,
    seg: (t) => (t < 0.12 ? 0.45 : lerp(0.6, 0.9, t)),
    events: ev,
    prof: o.prof || ((t) => k.r * Math.pow(1 - t, 1.0) + 0.01),
    wander: o.wander ?? 0.05,
    sway1: 0.3,
    follow: 0.7,
    brk: o.brk,
    minGap: 0.06,
  });
  B.pr = k.rp;
  B.noCollar = 1;
  B.leader = 2;
  B.rmod = (s) => lerp(0.8, 1.04, sstep(0, span * 0.7, s)) - 0.04 * sstep(span * 0.7, span * 1.5, s);
  if (!o.brk) spray(T, tip(B), B.d, 1.4, 0.012, 2, o.G, 0.4);
  return B;
}
export function bough(T, s, d, r, L, o = {}) {
  return {
    s,
    must: 1,
    d: norm(d),
    r,
    k: { push: o.push ?? 0.6, maxShare: 0.7 },
    carry: o.carry ?? 1,
    grow: (k, A) => {
      const C = limb(T, k.p, k.d, o.brk ? L : L * 0.88, k.r, 1, {
        parent: A,
        ps: k.s,
        depth: 2,
        lift: 0.1,
        sag: 0.16,
        thick: 1.4,
        seg: 0.7,
        sway0: 0.1,
        minR: 0.012,
        ...o,
      });
      if (C) {
        C.pr = k.rp;
        C.heavy = 1;
      }
      return C;
    },
  };
}

export function growBirch(seed, form) {
  if (form === 'elder') return growElder(seed);
  const T = tree(seed),
    R = T.R;
  const H = R.range(17.5, 19),
    r0 = R.range(0.23, 0.26);
  const G = { droop: 0.8, dens: 1.0, budget: 60000, hang: 1.0, upright: [8, 17] };
  T.H = H;
  T.r0 = r0;
  T.kind = 'birch';
  occupancy(T, [0.5, 11, 0], [8, 10, 8], 16);
  const fy = R.range(2.4, 3.2);
  const fa = R.range(-0.25, 0.25),
    fx = Math.cos(fa),
    fz = Math.sin(fa);
  const P = (a, y, b = 0) => [fx * a - fz * b, y, fz * a + fx * b];
  const j = () => R.gauss() * 0.15;
  const g1 = guide([
    P(0, -0.6),
    P(0.03, 0.8),
    P(0.08, 1.7, 0.03),
    P(0.06, fy, 0),
    P(-0.25, fy + 1.0, 0.05),
    P(-0.8 + j(), fy + 2.8, 0.2),
    P(-1.5 + j(), fy + 5.5, 0.3),
    P(-1.7 + j(), fy + 8.5, 0.0),
    P(-1.4, fy + 11.5, -0.3),
    P(-1.8, H - 1, -0.3),
  ]);
  const sF = fy + 0.6 - 0.3;
  const space = (p) => {
    const q = Math.hypot((p[0] - 0.5) / 6.5, (p[1] - 10.5) / 9.5, p[2] / 6);
    return sat(1.6 - q * 1.2);
  };
  const ev = [];
  const r2 = r0 * R.range(0.62, 0.76);
  const open = (sg) => ({
    bias: (a) => 0.35 + 0.65 * sat(0.5 + sg * Math.cos(a - fa)),
    lenK: (a) => 0.85 + 0.25 * sg * Math.cos(a - fa),
  });
  const sp = R.range(0.8, 1.15);
  ev.push({
    s: sF,
    d: norm(P(0.3, 1, -0.05)),
    r: r2,
    k: { maxShare: 0.8, push: 0.3, take: 0.85, major: 1, span: r0 * 4.5 },
    carry: 0.2,
    grow: (k, A) =>
      leader(
        T,
        k,
        A,
        [
          P(0.22, 0.8, -0.03),
          P(0.7 * sp, 2.2, -0.15),
          P(1.4 * sp + j(), 4.0, -0.4),
          P(2.2 * sp + j(), 6.5, -0.6),
          P(2.5 * sp, 9.3, -0.3),
          P(2.9 * sp, H - fy - 3.2, 0.2),
        ],
        {
          G,
          span: r0 * 4.5,
          events: (g) => [
            { s: 1.9, d: norm(P(0.3, 0.3, 1)), scar: 1, r: 0.05 },
            bough(T, 2.0, P(1, 0.5, 0.4), 0.07, 4.6, { G, lift: 0.1, sag: 0.12 }),
            bough(T, 4.6, P(0.3, 1, -0.7), 0.08, 6, { G, lift: 0.08, sag: 0.06 }),
            ...scaffoldEvents(T, g, {
              from: 2.0,
              to: g.L - 0.5,
              len: 4.2,
              gap: 0.42,
              G,
              space,
              el0: 0.5,
              el1: 1.1,
              ...open(1),
            }),
          ],
        },
      ),
  });
  ev.push({ s: 0.6 + 1.55, d: norm(P(-1, 0.6, 0.5)), r: 0.04, k: { keep: 1 }, grow: (k, A) => stub(T, k, A, 0.4) });
  ev.push({ s: 0.6 + 1.95, d: norm(P(0.6, 0.4, 0.8)), scar: 1, r: 0.05 });
  ev.push({ s: 0.6 + 1.2, d: norm(P(0.2, 0.3, -1)), scar: 1, r: 0.05 });
  ev.push(
    bough(T, sF + 1.9, P(-1, 0.4, -0.3), 0.055, 2.4, {
      G: { ...G, dead: 1, depth: 3, dens: 0.6 },
      depth: 1,
      dead: 0.7,
      brk: 1,
      brkR: 0.55,
      lift: 0.05,
      sag: 0.1,
      kidBrk: 0.7,
      seg: 0.6,
    }),
  );
  ev.push(bough(T, sF + 2.6, P(-0.9, 0.6, 0.6), 0.075, 4.8, { G }));
  ev.push(bough(T, sF + 4.6, P(0.45, 1, 0.6), 0.085, 7, { G, lift: 0.08, sag: 0.05, seg: 0.8 }));
  for (let i = 0; i < 6; i++)
    ev.push({ s: sF + R.range(0.8, 4), d: dirAE(R() * TAU, 0.4), scar: 1, r: R.range(0.025, 0.05) });
  ev.push(
    ...scaffoldEvents(T, g1, {
      from: sF + 2.2,
      to: g1.L - 0.5,
      len: 4.6,
      gap: 0.4,
      G,
      space,
      el0: 0.5,
      el1: 1.1,
      ...open(-1),
    }),
  );
  const rAbove = pipeRest(r0 * 0.93, r2 * 0.85);
  const A = stem(T, g1, r0, {
    minGap: 0.06,
    r1: 0.012,
    seg: (t) => (t < 0.25 ? 0.5 : 0.85),
    events: ev,
    wander: 0.04,
    follow: 0.7,
    prof: (t) => {
      const s = t * g1.L;
      return s <= sF + 0.01
        ? r0 * lerp(1, 0.93, s / sF)
        : rAbove * Math.pow(sat(1 - (s - sF) / (g1.L - sF)), 1.0) + 0.01;
    },
  });
  A.leader = 1;
  spray(T, tip(A), A.d, 1.4, 0.012, 2, G, 0.4);
  T.stems = [A];
  T.G = G;
  T.maxTwigs = 9000;
  T.style = { crustH: 1.4, crustAsym: 0.35, fine: 0.009, near: 3.6, flare: 1.0 };
  T.foot = [{ x: 0, z: 0, r: r0 * 1.05 }];
  return T;
}

function crook(T, s, pts, r, o = {}) {
  return {
    s,
    must: 1,
    d: norm(pts[0]),
    r,
    k: { push: o.push ?? 0.5, maxShare: 0.72, take: 0.75 },
    carry: o.carry ?? 0.3,
    grow: (k, A) => {
      const R = T.R,
        G = o.G,
        n = pts.length;
      const B = axis(T, k.p, k.d, k.r, 1, { parent: A, ps: k.s, sway0: 0.08, props: { dead: 0, kind: 'limb' } });
      B.pr = k.rp;
      B.heavy = 1;
      B.crook = 1;
      B.ease = 1.6;
      const P = [k.p, ...pts.map((p) => add(k.p, p))];
      let L = 0;
      const acc = [0];
      for (let i = 1; i <= n; i++) {
        L += len(sub(P[i], P[i - 1]));
        acc.push(L);
      }
      const rEnd = o.rEnd ?? 0.014,
        rad = (t) => lerp(k.r, rEnd, Math.pow(t, o.taper ?? 1.15));
      const kids = [];
      for (let i = 1; i <= n; i++) {
        const a = P[i - 1],
          b = P[i],
          l = acc[i] - acc[i - 1],
          m = Math.max(1, Math.round(l / 0.55));
        for (let q = 1; q <= m; q++) {
          const p = mix3(a, b, q / m);
          if (q < m) {
            p[0] += R.gauss() * 0.03;
            p[1] += R.gauss() * 0.04;
            p[2] += R.gauss() * 0.04;
          }
          const t = (acc[i - 1] + (l * q) / m) / L;
          stepTo(B, p, Math.min(B.r, Math.max(rad(t), B.r * 0.9)));
          if (T.occ) T.occ.add(p, (l / m) * 2);
        }
        if (i === n) break;
        const nx = norm(sub(P[i + 1], b));
        for (const kd of o.kids || [])
          if (kd[0] === i) {
            const c = fork(B, norm(kd[1]), Math.min(B.r * (kd[3] ?? 0.6), limbR(kd[2], 1.9)), {
              take: 0.6,
              len: kd[2],
              ko: kd[4] || {},
            });
            kids.push(c);
          }
        if (!(o.kids || []).some((kd) => kd[0] === i)) scar(B, norm(add(B.d, [0, -0.3, R.gauss() * 0.5])), B.r * 0.35);
        B.d = nx;
      }
      B.sway1 = 0.35;
      for (const c of kids) {
        c.axis = limb(T, c.p, c.d, c.len, c.r, 2, {
          parent: B,
          ps: c.s,
          G,
          depth: 1,
          lift: 0.08,
          sag: 0.12,
          kink: 0.22,
          seg: 0.5,
          thick: 1.5,
          minR: 0.011,
          kidP: 0.6,
          shoot0: 0.4,
          shoots: 1.3,
          steer: floorSteer,
          kidSteer: floorSteer,
          sway0: lerp(B.sway0, B.sway1, c.s / B.L),
          env: o.space,
          ...c.ko,
        });
        if (c.axis) c.axis.pr = c.rp;
      }
      const from = o.bare ?? 0.5;
      let az = R() * TAU;
      for (let t = from; t < 0.97; t += R.range(0.09, 0.16)) {
        const q = at(B, t * B.L);
        az += 2.4 + R.gauss() * 0.5;
        let cd = spin(q.d, R.range(0.6, 1.0), az);
        cd = norm([cd[0], cd[1] * 0.6 + (o.kidUp ?? 0.15), cd[2]]);
        const cl = R.range(1.0, 2.0) * (o.fine ?? 1);
        const c = limb(T, q.p, cd, cl, Math.max(0.008, Math.min(q.r * 0.6, limbR(cl, 1.4))), 2, {
          parent: B,
          ps: t * B.L,
          G,
          depth: 1,
          lift: 0.08,
          sag: 0.16,
          kink: 0.18,
          seg: 0.45,
          minR: 0.011,
          sway0: lerp(B.sway0, B.sway1, t),
          env: o.space,
          shoots: 1.2,
          kidP: 0.5,
          steer: floorSteer,
        });
        if (c) c.pr = q.r;
      }
      spray(T, tip(B), B.d, 1.4, 0.012, 2, G, 0.4);
      return B;
    },
  };
}

const floorSteer = (d, p) => (p[1] < 2.6 && d[1] < 0.1 ? norm([d[0], 0.1 + (2.6 - p[1]) * 0.5, d[2]]) : d);

function growElder(seed) {
  const T = tree(seed),
    R = T.R,
    j = (a) => R.gauss() * a;
  const H = 17.5,
    r0 = R.range(0.27, 0.29);
  const G = { droop: 0.85, dens: 0.9, budget: 60000, hang: 1.05, upright: [7, 16], kink: 1.2 };
  T.H = H;
  T.r0 = r0;
  T.kind = 'birch';
  T.elder = 1;
  T.tau = 0.24;
  occupancy(T, [3, 9.5, 0], [10, 10, 8], 16);
  const sp = R.range(0.94, 1.06);
  const P = (x, y, z = 0) => [x * sp + (y > 1 ? j(0.06) : 0), y, z];
  const C = [
    [-0.35, -0.7, 0],
    [0, 0, 0],
    P(0.42, 0.9, 0.02),
    P(0.9, 1.8, 0.05),
    P(1.5, 2.6, 0.1),
    P(2.25, 3.5, 0.2),
    P(2.75, 4.5, 0.3),
    P(3.5, 5.6, 0.25),
    P(3.85, 6.9, 0.05),
    P(4.5, 8.4, -0.15),
    P(4.7, 10.5, -0.3),
    P(5.3, 12.8, -0.2),
    P(5.4, H - 1.5, 0),
  ];
  const g1 = guide(C);
  const sAt = (g, y) => {
    for (let s = 0; s < g.L; s += 0.04) if (g.at(s)[1] >= y) return s;
    return g.L;
  };
  const sF = sAt(g1, 2.05);
  const space = (p) => sat(1.6 - Math.hypot((p[0] - 3) / 8.5, (p[1] - 10) / 9, p[2] / 6.5) * 1.15);
  const cr = { G, space };
  const rough = { kink: 0.2, seg: 0.6, shoot0: 0.35, shoots: 1.8 };
  const ev = [];
  const r2 = r0 * 0.74;
  ev.push({
    s: sF,
    d: norm([0.12, 1, -0.08]),
    r: r2,
    k: { maxShare: 0.8, push: 0.3, take: 0.85, major: 1, span: r0 * 4.5 },
    carry: 0.1,
    grow: (k, A) =>
      leader(
        T,
        k,
        A,
        [
          [0.06, 0.7, -0.05],
          [-0.1, 1.6, -0.15],
          [-0.65 + j(0.1), 2.6, -0.3],
          [-0.8, 3.7, -0.45],
          [-1.5 + j(0.1), 4.8, -0.4],
          [-1.6, 6.2, -0.3],
          [-1.2, 8, -0.2],
          [-1.6, 10.5, 0],
          [-1.3, 13, 0.2],
        ],
        {
          G,
          span: r0 * 4.5,
          wander: 0.03,
          prof: (t) => k.r * Math.pow(1 - t, 0.85) + 0.01,
          events: (g) => [
            { s: 1.5, d: norm([0.3, 0.3, 1]), scar: 1, r: 0.05 },
            crook(
              T,
              2.3,
              [
                [-0.8, 0.35, 0.3],
                [-1.6, 0.5, 0.5],
                [-2.2, 1.1, 0.5],
                [-3.2, 1.4, 0.7],
                [-3.9, 2.3, 0.8],
              ],
              0.085,
              {
                ...cr,
                kids: [
                  [2, [-1, -0.1, -0.4], 2.6, 0.6],
                  [3, [0.1, 1, 0.3], 2.4, 0.55],
                ],
              },
            ),
            crook(
              T,
              4.9,
              [
                [0.8, 0.8, 0.4],
                [1.7, 1.5, 0.7],
                [2.8, 1.7, 0.9],
                [3.5, 2.5, 1.0],
                [4.5, 2.8, 1.2],
              ],
              0.08,
              {
                ...cr,
                kids: [
                  [2, [0.2, 1, -0.2], 2.6, 0.6],
                  [3, [1, -0.2, 0.5], 2.4, 0.6],
                ],
              },
            ),
            crook(
              T,
              4.4,
              [
                [-0.5, 0.6, -0.8],
                [-1.2, 1.1, -1.5],
                [-1.6, 2.0, -2.0],
                [-2.4, 2.6, -2.6],
              ],
              0.07,
              { ...cr, kids: [[2, [-1, 0.1, -0.3], 2.4, 0.6]] },
            ),
            ...scaffoldEvents(T, g, {
              from: 5.8,
              to: g.L - 0.5,
              len: 4.4,
              gap: 0.6,
              G,
              space,
              el0: 0.35,
              el1: 1.0,
              thick: 1.3,
              limb: rough,
              bias: (a) => 0.35 + 0.65 * sat(0.5 - Math.cos(a)),
              lenK: (a) => 0.85 - 0.25 * Math.cos(a),
            }),
          ],
        },
      ),
  });
  ev.push({ s: sAt(g1, 1.0), d: norm([0.2, 0.3, 1]), scar: 1, r: 0.05 });
  ev.push({
    s: sAt(g1, 1.45),
    d: norm([-0.8, 0.6, 0.5]),
    r: 0.045,
    k: { keep: 1 },
    grow: (k, A) => stub(T, k, A, 0.45),
  });
  ev.push(
    crook(
      T,
      sAt(g1, 2.75),
      [
        [0.9, -0.05, 0.25],
        [1.9, -0.3, 0.45],
        [2.9, -0.25, 0.5],
        [3.7, 0.25, 0.4],
        [4.7, 0.5, 0.5],
        [5.3, 1.25, 0.7],
        [6.3, 1.6, 0.8],
        [6.9, 2.5, 0.8],
      ],
      0.135,
      {
        ...cr,
        bare: 0.55,
        taper: 1.3,
        kids: [
          [4, [0.15, 1, 0.2], 2.6, 0.6, { sag: 0.05, lift: 0.1 }],
          [5, [1, 0.05, 0.5], 2.6, 0.65, { sag: 0.1 }],
          [6, [0.2, 1, -0.4], 2.2, 0.6],
        ],
        kidUp: 0.3,
      },
    ),
  );
  ev.push(
    crook(
      T,
      sAt(g1, 4.1),
      [
        [0.7, 0.55, -0.3],
        [1.5, 1.0, -0.5],
        [2.6, 1.15, -0.6],
        [3.6, 0.95, -0.5],
        [4.4, 1.05, -0.3],
        [5.4, 0.6, -0.2],
        [6.2, 0.45, 0.0],
      ],
      0.115,
      {
        ...cr,
        bare: 0.5,
        taper: 1.25,
        kids: [
          [2, [0.3, 1, -0.3], 3.0, 0.6, { sag: 0.06 }],
          [3, [0.8, 0.1, 0.8], 2.6, 0.55],
          [4, [0.6, 0.8, -0.2], 2.6, 0.6],
          [5, [0.8, -0.4, 0.4], 2.0, 0.6],
        ],
      },
    ),
  );
  ev.push(
    crook(
      T,
      sAt(g1, 5.4),
      [
        [0.3, 0.5, 0.9],
        [0.7, 0.9, 1.8],
        [0.9, 1.7, 2.5],
        [1.5, 2.1, 3.3],
        [1.8, 3.0, 3.8],
      ],
      0.08,
      {
        ...cr,
        kids: [
          [2, [0.6, 0, 0.8], 2.4, 0.6],
          [3, [-0.2, 1, 0.3], 2.4, 0.55],
        ],
      },
    ),
  );
  ev.push(
    crook(
      T,
      sAt(g1, 6.5),
      [
        [0.9, 0.6, -0.1],
        [1.8, 0.9, 0.1],
        [2.5, 1.7, 0.2],
        [3.6, 2.0, 0.1],
        [4.4, 2.8, 0.3],
      ],
      0.09,
      {
        ...cr,
        kids: [
          [2, [1, -0.1, -0.4], 3.0, 0.6],
          [3, [0, 1, 0.3], 2.6, 0.6],
        ],
      },
    ),
  );
  ev.push(
    crook(
      T,
      sAt(g1, 7.2),
      [
        [-0.3, 0.7, -0.8],
        [-0.6, 1.3, -1.7],
        [-0.5, 2.2, -2.4],
        [-0.9, 2.9, -3.2],
      ],
      0.075,
      { ...cr, kids: [[2, [0.8, 0.2, -0.6], 2.6, 0.6]] },
    ),
  );
  ev.push({ s: sAt(g1, 3.4), d: norm([0.2, -0.2, 1]), scar: 1, r: 0.05 });
  ev.push({ s: sAt(g1, 4.8), d: norm([-0.6, 0.6, 0.6]), r: 0.04, k: { keep: 1 }, grow: (k, A) => stub(T, k, A, 0.5) });
  for (let i = 0; i < 4; i++)
    ev.push({ s: sAt(g1, R.range(3, 7)), d: dirAE(R() * TAU, 0.4), scar: 1, r: R.range(0.03, 0.05) });
  ev.push(
    ...scaffoldEvents(T, g1, {
      from: sAt(g1, 7.8),
      to: g1.L - 0.5,
      len: 4.6,
      gap: 0.55,
      G,
      space,
      el0: 0.35,
      el1: 1.0,
      thick: 1.3,
      limb: rough,
      bias: (a) => 0.35 + 0.65 * sat(0.5 + Math.cos(a)),
      lenK: (a) => 0.85 + 0.25 * Math.cos(a),
    }),
  );
  const rAbove = pipeRest(r0 * 0.93, r2 * 0.85);
  const A = stem(T, g1, r0, {
    minGap: 0.06,
    r1: 0.012,
    seg: (t) => (t < 0.5 ? 0.4 : 0.8),
    events: ev,
    wander: 0.03,
    follow: 0.85,
    prof: (t) => {
      const s = t * g1.L;
      return s <= sF + 0.01
        ? r0 * lerp(1, 0.93, s / sF)
        : rAbove * 1.08 * Math.pow(sat(1 - (s - sF) / (g1.L - sF)), 0.8) + 0.01;
    },
  });
  A.leader = 1;
  spray(T, tip(A), A.d, 1.4, 0.012, 2, G, 0.4);
  T.stems = [A];
  T.G = G;
  T.maxTwigs = 8000;
  T.style = { crustH: 1.3, crustAsym: 0.35, fine: 0.012, near: 4.5, flare: 1.1, whiteR: 0.016, under: 0.4 };
  T.foot = [
    { x: 0, z: 0, r: r0 * 1.1 },
    { x: 0.15, z: 0, r: r0 },
  ];
  T.colliders = [
    { a: [0, 0, 0], b: g1.at(sF), r: r0 },
    { a: g1.at(sF), b: g1.at(sAt(g1, 5)), r: r0 * 0.7 },
  ];
  return T;
}

export function stub(T, k, A, L, o = {}) {
  const R = T.R,
    B = axis(T, k.p, k.d, k.r, A.lvl + 1, {
      parent: A,
      ps: k.s,
      props: { kind: 'limb', dead: o.dead ?? 0.8, stub: 1 },
    });
  step(B, k.rp * 0.9);
  B.d = norm(add(B.d, [R.gauss() * 0.1, R.gauss() * 0.1, R.gauss() * 0.1]));
  step(B, L * 0.5, 0.25 / Math.max(L, 0.2));
  B.d = norm(add(B.d, [R.gauss() * 0.15, R.gauss() * 0.15, R.gauss() * 0.15]));
  step(B, L * 0.5, 0.25 / Math.max(L, 0.2));
  B.end = 'break';
  B.brk = { rise: k.r * 1.6, fibres: 8, age: 0.6, bark: 0.5, flen: 1.0 };
  B.pr = k.rp;
  B.sway1 = B.sway0;
  return B;
}

export function surfR(M, A) {
  const rings = A.surf.rings;
  return (s, th) => {
    let lo = 0,
      hi = rings.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (rings[m].s <= s) lo = m;
      else hi = m;
    }
    const g = rings[lo];
    let x = (th / TAU) % 1;
    if (x < 0) x += 1;
    const k = Math.round(x * g.sides),
      i = (g.v + k) * 3;
    return Math.hypot(M.P[i] - g.f.p[0], M.P[i + 1] - g.f.p[1], M.P[i + 2] - g.f.p[2]);
  };
}
export function surfV(A, s, th) {
  const rings = A.surf.rings;
  let lo = 0,
    hi = rings.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (rings[m].s <= s) lo = m;
    else hi = m;
  }
  const g = rings[lo];
  let x = (th / TAU) % 1;
  if (x < 0) x += 1;
  return g.v + Math.round(x * g.sides);
}

export function finishAxis(M, A, lod, o = {}) {
  const last = A.surf.last;
  if (A.end === 'break') {
    if (last.f.r < 0.012 && lod > 0) cap(M, last, 1, 1.5);
    else
      breakEnd(M, last, 1, (A.seed * 1e5) | 0, last.f.r < 0.03 ? Math.max(lod, 1) : lod, {
        rise: last.f.r * 1.6,
        fibres: 10,
        age: 0.55,
        ...(A.brk || {}),
      });
  } else cap(M, last, 1, 2);
  if (A.start === 'break')
    breakEnd(M, A.surf.rings[0], -1, ((A.seed * 1e5) | 0) + 7, lod, {
      rise: A.ri[0] * 1.6,
      fibres: 10,
      age: 0.55,
      ...(A.brk0 || {}),
    });
}

export function addCurls(M, A, n, s0, s1, R, lod, o = {}) {
  if (lod > 1) return;
  const rad = surfR(M, A);
  let cs = R.range(s0, s1),
    cth = R() * TAU;
  for (let i = 0; i < n; i++) {
    if (R() < 0.3) {
      cs = R.range(s0, s1);
      cth = R() * TAU;
    }
    const s = clamp(cs + R.gauss() * 0.35, s0, s1),
      th = cth + R.gauss() * 0.8;
    const sz = R() ** 2,
      skip = R();
    const w = lerp(0.03, 0.11, sz) * (o.k ?? 1),
      h = lerp(0.015, 0.06, R() * 0.6 + sz * 0.4) * (o.k ?? 1);
    const sub = rng((R() * 1e9) | 0);
    if (lod === 1 && (skip < 0.6 || sz < 0.3)) continue;
    const v = surfV(A, s, th);
    if (M.X[v * 4] > 0.45 || M.X[v * 4 + 1] > 0.4 || M.X[v * 4 + 3] > 0.5) continue;
    curl(M, A, s, th, w, h, sub, lod, { rad, ...(o.c || {}) });
  }
}

const o2 = (A, st) => (A.style && A.style.curls) ?? st.curls ?? 90;
export function meshLiving(T, lod, out, opt = {}) {
  const M = out.M,
    st = { ...T.style, detail: opt.detail ?? 1 };
  for (const A of T.axes) if (!A.C) centerline(A, A.ri[0] > 0.1 ? 0.02 : 0.04);
  const amt = opt.snow ?? st.snow ?? 1;
  for (const A of T.axes) if (A.load === undefined) A.load = loadOf(T, A);
  for (const A of T.axes) {
    const r0 = A.ri[0];
    const px = opt.hero ? Math.max(opt.px || 0, 0.008) : opt.px || 0,
      far = px > 0.005;
    const thin = Math.max(
      [0, 0.014, 0.02][lod] * (T.kind === 'young' ? 0.7 : 1),
      Math.min(0.03, px * 1.7 * [1, 1.3, 1.6][lod]),
    );
    if (opt.cutAxis) {
      A.gone = A.kind !== 'stem' && ((A.parent && A.parent.gone) || opt.cutAxis(A));
      if (A.gone) continue;
    }
    if (r0 < thin && A.kind !== 'stem' && !(far && A.end === 'break' && r0 > 0.02)) {
      axisToTwig(T, A, out, amt);
      continue;
    }
    const o = {
      ...st,
      ...(A.style || {}),
      px,
      lpx: opt.hero ? 0.008 : 0,
      hero: opt.hero,
      top: opt.top,
      face: opt.face,
      limbSnow: 1.1 * Math.min(1.2, amt),
      load: amt > 0 ? A.load : null,
    };
    if (opt.hero && lod === 0 && A.kind === 'stem') {
      o.crustH = (o.crustH ?? 1.5) * (st.heroCrust ?? 1);
    }
    if (A.leader === 2) {
      o.crust0 = st.crust0 ?? 0.5;
      o.crust0L = 1.2;
    }
    if (A.heavy) o.limbK = 1.2;
    if (A.kind !== 'stem') o.s0 = Math.min(A.L * 0.3, (A.pr || 0) * 0.5);
    const S = livingStyle(T, A, lod, o);
    if (A.crook && lod === 0) {
      S.aspect = Math.min(S.aspect, 2.5);
      const sp = S.spacing;
      S.spacing = (s, r, y) => Math.min(sp(s, r, y), Math.max(0.035, px * 3.5, r * 0.55));
      S.minSides = 7;
    }
    meshAxis(M, A, S);
    finishAxis(M, A, lod);
  }
  const pl = (opt.px || 0) > 0.005 || opt.hero ? Math.max(lod, 1) : lod,
    hero = opt.hero && lod === 0,
    snowK = opt.snow ?? st.snow ?? 1;
  for (const A of T.axes) {
    if (!A.surf) continue;
    const sub = rng((A.seed * 1e7) | 0);
    if (hero && A.kind === 'stem' && !A.dead && !A.stool && o2(A, st) > 0) {
      const rad = surfR(M, A),
        ch = (A.style?.crustH ?? st.crustH ?? 1.5) * (st.heroCrust ?? 1),
        top = Math.max(opt.top || 2.5, ch + 0.8);
      const s0 = A.parent ? 0.6 : sAtY(A, ch * 0.6 + 0.1),
        s1 = Math.min(A.L * 0.6, Math.max(s0 + 0.8, sAtY(A, top + 0.6)));
      const f0 = A.C.at(s0),
        th0 = opt.face ? thetaOf(f0, [opt.face[0], 0, opt.face[1]]) : sub() * TAU,
        k = clamp(A.ri[0] / 0.15, 0.7, 1.4);
      let cs = sub.range(s0, s1),
        off = sub.gauss() * 0.8;
      for (let i = 0, n = 0; i < 120 && n < 12; i++) {
        if (sub() < 0.3) {
          cs = sub.range(s0, s1);
          off = sub.gauss() * 0.9;
        }
        const s = clamp(cs + sub.gauss() * 0.2, s0, s1),
          th = th0 + off + sub.gauss() * 0.4,
          v = surfV(A, s, th);
        if (M.X[v * 4] > 0.7 || M.X[v * 4 + 3] > 0.5) continue;
        const sz = sub() ** 1.5;
        n++;
        peel(
          M,
          A,
          rad,
          s,
          th,
          lerp(0.08, 0.18, sz) * k,
          lerp(0.05, 0.14, sub() * 0.5 + sz * 0.5) * k,
          rng((sub() * 1e9) | 0),
        );
      }
      for (const b of A.burls || []) {
        const f = A.C.at(b.s + b.l * 0.55),
          n = radial(f, b.th),
          r = rad(b.s + b.l * 0.3, b.th);
        lump(M, add(f.p, n, r - b.h * 0.45), b.h * 0.75, b.h * 0.6, b.w * 0.95, Math.atan2(n[2], n[0]), sub() * 40, 16);
      }
    } else if (A.kind === 'stem' && !A.dead) {
      const s0 = A.parent ? 0.8 : (st.crustH ?? 1.5) * 0.8 + 0.6;
      addCurls(M, A, o2(A, st), s0, Math.min(A.L * 0.6, s0 + 6), sub, pl, { k: st.curlK ?? 1.3 });
      if (lod === 0 && o2(A, st) > 0 && A.ri[0] > 0.05) {
        const Q = rng(((A.seed * 1e7) | 0) + 5),
          rad = surfR(M, A),
          k = clamp(A.ri[0] / 0.15, 0.7, 1.5) * 1.3,
          s1 = Math.min(A.L * 0.6, s0 + 5);
        const th0 = opt.face ? thetaOf(A.C.at(s0), [opt.face[0], 0, opt.face[1]]) : Q() * TAU;
        let cs = Q.range(s0, s1),
          off = Q.gauss() * 1.1;
        for (let i = 0, n = 0, want = Math.min(10, Math.ceil(o2(A, st) / 6)); i < 80 && n < want; i++) {
          if (Q() < 0.35) {
            cs = Q.range(s0, s1);
            off = Q.gauss() * 1.1;
          }
          const s = clamp(cs + Q.gauss() * 0.3, s0, s1),
            th = th0 + off + Q.gauss() * 0.4,
            v = surfV(A, s, th);
          if (M.X[v * 4] > 0.6 || M.X[v * 4 + 3] > 0.5) continue;
          const sz = Q() ** 1.5;
          n++;
          peel(
            M,
            A,
            rad,
            s,
            th,
            lerp(0.08, 0.18, sz) * k,
            lerp(0.05, 0.13, Q() * 0.5 + sz * 0.5) * k,
            rng((Q() * 1e9) | 0),
            { nu: 7, nv: 3 },
          );
        }
      }
    } else if (A.ri[0] > 0.07) addCurls(M, A, 6, 0.4, A.L * 0.5, sub, pl);
    if (lod === 0 && A.ri[0] > 0.08 && !A.stool && (A.snowy || A.dead || (A.crook && A.seed < 0.5))) {
      const Q = rng(((A.seed * 1e7) | 0) + 9),
        rad = surfR(M, A);
      for (let g = 0; g < 1; g++) {
        const s0 = Q.range(0.15, 0.55) * A.L;
        for (let i = Q.int(2, 3); i > 0; i--) {
          const s = clamp(s0 + Q.gauss() * 0.15, 0.3, A.L * 0.8),
            f = A.C.at(s);
          if (Math.abs(f.d[1]) > 0.8 || f.r < 0.04) continue;
          const th = thetaOf(f, [Q.gauss() * 0.5, -1, Q.gauss() * 0.5]),
            n = radial(f, th);
          hang(
            M,
            add(f.p, n, rad(s, th) - 0.004),
            f.d,
            n,
            Q.range(0.07, 0.13),
            Q.range(0.1, 0.22),
            rng((Q() * 1e9) | 0),
            { nu: 5, nv: 3, one: 1, lift: 0.5 },
          );
        }
      }
    }
    if (lod < 2 && A.load && A.load.runs.length && A.ri[0] > (lod ? 0.035 : 0.016) && snowK > 0) {
      const big = A.ri[0] > 0.05,
        px = opt.px || 0.005;
      limbLoad(M, A, A.load, {
        amt: Math.min(1.5, snowK),
        step: lod ? 0.3 : clamp(px * (big ? 10 : 16), 0.06, 0.25),
        nc: lod ? 2 : big ? 6 : 4,
      });
    }
    if (lod < 2 && A.kind === 'stem' && A.snowy)
      limbSnow(M, A, 0.8, A.L * 0.7, { amt: 1, step: pl ? 0.15 : 0.05, nc: pl ? 4 : 7, max: 0.05, k: 0.35, bias: 0.1 });
  }
  if (lod === 0 && T.foot && T.r0 > 0.05) {
    const Q = rng(T.seed * 13 + 1),
      f0 = T.foot[T.foot.length - 1],
      fa = opt.face ? Math.atan2(opt.face[1], opt.face[0]) : Q() * TAU,
      dh = T.driftH ?? 0.12;
    const gy = (x, z) => {
      let d = 1e9;
      for (const f of T.foot) d = Math.min(d, Math.hypot(x - f.x, z - f.z) - f.r);
      return dh * 0.8 * Math.pow(sat(1 - Math.max(0, d) / (T.reach ?? 0.9)), 2) + 0.012;
    };
    const big = clamp(T.r0 / 0.2, 0.5, 1.4);
    chips(
      M,
      Q,
      Math.round(22 * big),
      (Q) => {
        const a = fa + Q.gauss() * 1.3,
          d = f0.r + 0.08 + Q() ** 1.6 * 1.1 * big,
          x = f0.x + Math.cos(a) * d,
          z = f0.z + Math.sin(a) * d;
        return [x, gy(x, z), z];
      },
      { size: (opt.px || 0) > 0.008 ? 0.035 : 0.025 },
    );
    for (let i = 0; i < 4; i++) {
      const a = fa + Q.gauss() * 1.3,
        d = f0.r + Q.range(0.3, 1.3);
      stray(
        out.extra,
        f0.x + Math.cos(a) * d,
        f0.z + Math.sin(a) * d,
        gy,
        Q.range(0.3, 0.8),
        Q.range(0.005, 0.009),
        Q,
        { arch: 0.03 },
      );
    }
  }
  if (lod < 2 && (T.kind === 'birch' || T.kind === 'veteran') && T.stems[0]?.surf) {
    const A = T.stems[0],
      Q = rng(T.seed + 404),
      rad = surfR(M, A),
      fa = opt.face ? Math.atan2(opt.face[1], opt.face[0]) : 1.4;
    const y0 = Q.range(1.5, 1.9);
    [
      [0, 0.5, 0.1],
      [0.28, 0.85, 0.065],
      [-0.2, 0.2, 0.05],
    ].forEach(([dy, o, sz], i) => {
      const s = sAtY(A, y0 + dy),
        f = A.C.at(s),
        d = [Math.cos(fa + o), 0, Math.sin(fa + o)],
        th = thetaOf(f, d),
        n = radial(f, th);
      fungus(M, add(f.p, n, rad(s, th) - 0.012), d, sz, rng(T.seed * 5 + i), Math.max(lod, hero ? 0 : 1), {
        snow: 0.8,
        kind: 0,
      });
    });
  }
  for (const f of T.props) f(M, lod, T);
}

function loadOf(T, A) {
  if (!T.G || A.kind === 'stem' || A.stub || A.ri[0] < 0.01 || A.L < 0.7) return null;
  const s0 = Math.min(A.L * 0.3, (A.pr || 0) + 0.04),
    s1 = A.L * 0.95;
  const forks = A.kids.filter((k) => !k.scar && k.r > 0.008).map((k) => k.s);
  if (A.parent && A.parent.kind !== 'stem') forks.push(s0 + 0.1);
  const f = {};
  return limbRuns((s) => A.C.at(s, f), s0, s1, A.seed, {
    forks,
    minR: 0.007,
    minRun: A.ri[0] < 0.025 ? 0.7 : 0.5,
    keep: A.heavy ? 1 : lerp(0.5, 1, sstep(0.012, 0.04, A.ri[0])),
  });
}
export function axisToTwig(T, A, out, amt = 1) {
  const p = new Float32Array(A.P.length * 3);
  A.P.forEach((q, i) => p.set(q, i * 3));
  const t = {
    p,
    n: A.P.length,
    r0: A.ri[0],
    r1: A.r,
    col: 0.8,
    keep: 0,
    sway: A.sway0,
    dead: A.dead,
    lvl: 1,
    snow: 0,
    axis: 1,
  };
  if (T.G && A.load && A.load.runs.length && amt > 0) {
    t.load = new Float32Array(t.n);
    for (let i = 0; i < t.n; i++) t.load[i] = sat(A.load.depth(A.S[i]) * amt);
  }
  out.extra.push(t);
}

export function growVeteran(seed, form) {
  if (form === 'lean') return growLean(seed);
  const T = tree(seed),
    R = T.R,
    j = (a) => R.gauss() * a;
  const r0 = R.range(0.23, 0.26),
    H = R.range(12.5, 14);
  const G = { droop: 0.85, dens: 1.1, budget: 60000, hang: 1.1, upright: [6, 13] };
  T.H = H;
  T.r0 = r0;
  T.kind = 'veteran';
  T.size = 13;
  T.maxTwigs = 6500;
  occupancy(T, [3.5, 7, 0], [7, 8, 6], 14);
  const g = guide([
    [-0.25, -0.6, 0],
    [0.05, 0.3, 0],
    [0.55, 1.05, 0.05],
    [1.5, 1.75, 0.15 + j(0.05)],
    [2.7, 2.45, 0.3],
    [3.5, 3.2, 0.2],
    [3.9, 4.6, -0.1],
    [3.8 + j(0.2), 6.6, -0.35],
    [4.5, 8.6, -0.3],
    [4.4, 10.5, 0.0],
    [4.9, H - 1, 0.1],
  ]);
  const sAt = (y) => {
    for (let s = 0; s < g.L; s += 0.05) if (g.at(s)[1] >= y) return s;
    return g.L;
  };
  const sX = (x) => {
    for (let s = 0; s < g.L; s += 0.05) if (g.at(s)[0] >= x) return s;
    return g.L;
  };
  const space = (p) => sat(1.5 - Math.hypot((p[0] - 3.5) / 6, (p[1] - 8) / 7, p[2] / 5) * 1.1);
  const ev = [];
  const s1 = sX(1.7),
    r1 = r0 * 0.62;
  ev.push({
    s: s1,
    d: [-0.1, 1, 0.1],
    r: r1,
    k: { maxShare: 0.7, push: 0.25, take: 0.8, major: 1, span: 0.7 },
    carry: 0.1,
    grow: (k, A) =>
      leader(
        T,
        k,
        A,
        [
          [-0.05, 0.6, 0.05],
          [-0.3, 2.0, 0.2],
          [-0.9 + j(0.2), 4.2, 0.4],
          [-1.0, 6.5, 0.3],
          [-1.6, 8.8, 0.5],
        ],
        {
          G,
          span: 0.6,
          events: (q) => [
            bough(T, 2.4, [-1, 0.5, 0.3], 0.06, 3.8, { G }),
            ...scaffoldEvents(T, q, {
              from: 2.2,
              to: q.L - 0.5,
              len: 3.8,
              gap: 0.45,
              G,
              space,
              bias: (a) => 0.3 + 0.7 * sat(0.5 - Math.cos(a)),
              lenK: (a) => 0.85 - 0.25 * Math.cos(a),
            }),
          ],
        },
      ),
  });
  ev.push(bough(T, sX(2.9), [0.1, 1, -0.35], 0.085, 6, { G, lift: 0.06, sag: 0.04, seg: 0.7, push: 0.3 }));
  ev.push(
    bough(T, sX(1.0), [-0.5, 0.8, -0.6], 0.05, 1.3, {
      G: { ...G, dead: 1, depth: 3 },
      depth: 1,
      dead: 0.8,
      brk: 1,
      brkR: 0.6,
      kidBrk: 1,
      push: 0.2,
    }),
  );
  ev.push({ s: sX(2.2), d: norm([0.2, -0.3, 1]), scar: 1, r: 0.05 });
  ev.push({ s: sX(0.7), d: norm([0.3, 0.2, 1]), r: 0.035, k: { keep: 1 }, grow: (k, A) => stub(T, k, A, 0.3) });
  ev.push({
    s: sAt(3.25),
    must: 1,
    d: norm([1, 0.55, 0.1]),
    r: 0.09,
    k: { push: 0.5, take: 0.7 },
    grow: (k, A) => stub(T, k, A, 0.7),
  });
  ev.push(bough(T, sAt(4.4), [1, 0.3, 0.5], 0.07, 4.5, { G, lift: 0.08, sag: 0.2 }));
  ev.push(bough(T, sAt(5.6), [0.5, 0.5, -1], 0.07, 4.2, { G }));
  for (let i = 0; i < 4; i++)
    ev.push({ s: sAt(R.range(2.6, 5)), d: dirAE(R() * TAU, 0.3), scar: 1, r: R.range(0.025, 0.045) });
  ev.push(
    ...scaffoldEvents(T, g, {
      from: sAt(4.6),
      to: g.L - 0.5,
      len: 4.3,
      gap: 0.45,
      G,
      space,
      el0: 0.4,
      bias: (a) => 0.35 + 0.65 * sat(0.5 + Math.cos(a)),
      lenK: (a) => 0.85 + 0.25 * Math.cos(a),
    }),
  );
  const A = stem(T, g, r0, {
    r1: 0.012,
    seg: (t) => (t < 0.4 ? 0.85 : 0.8),
    events: ev,
    wander: 0.05,
    follow: 0.8,
    prof: (t) => r0 * Math.pow(1 - t, 0.75) * (t * g.L > s1 ? 0.85 : 1) + 0.01,
  });
  A.leader = 1;
  A.snowy = 1;
  A.ease = 0.8;
  A.style = {
    shape: (c) => {
      const e = (c.s - 2.2) / 1.3;
      return Math.abs(e) < 2 ? 0.03 * Math.exp(-e * e) * Math.max(0, -c.dy) : 0;
    },
  };
  spray(T, tip(A), A.d, 1.3, 0.012, 2, G, 0.4);
  for (let i = 0; i < 3; i++) {
    const q = at(A, sX(R.range(2.0, 3.2)));
    spray(
      T,
      add(q.p, UP, q.r * 0.8),
      norm([R.gauss() * 0.4, 1, R.gauss() * 0.4]),
      R.range(0.6, 1.3),
      0.007,
      2,
      { ...G, droop: 0.4, depth: 3 },
      0.3,
    );
  }
  T.stems = [A];
  T.G = G;
  T.style = { crustH: 1.1, fine: 0.012, near: 3.0, flare: 1.1, crust0: 0.55 };
  T.foot = [
    { x: 0, z: 0, r: r0 * 1.1 },
    { x: 0.25, z: 0, r: r0 },
  ];
  T.colliders = [
    { a: [0, 0, 0], b: [2.6, 2.35, 0.25], r: r0 },
    { a: [2.6, 2.35, 0.25], b: [4, 5, -0.1], r: r0 * 0.7 },
  ];
  return T;
}

export function growClump(seed, form) {
  const T = tree(seed),
    R = T.R,
    twin = form === 'twin';
  const G = { droop: 0.8, dens: 1.1, budget: 60000, hang: 1.0, upright: [7, 14] };
  T.kind = 'clump';
  T.H = 15;
  T.size = 15;
  T.r0 = 0.17;
  T.maxTwigs = 8000;
  T.stems = [];
  T.foot = [];
  T.G = G;
  occupancy(T, [0, 9, 0], [8, 8, 8], 14);
  const a0 = R() * TAU;
  const spec = twin
    ? [
        [0.1, 0.2, 15, 0.13],
        [3.1, 0.17, 13.8, 0.24],
      ]
    : [
        [0.2, 0.18, 15, 0.16],
        [2.9, 0.155, 13.5, 0.34],
        [1.6, 0.12, 10.5, 0.42],
        [4.3, 0.14, 12.5, 0.26],
        [5.4, 0.075, 6.5, 0.6],
      ];
  const space = (p) => sat(1.5 - Math.hypot(p[0] / 7, (p[1] - 9) / 8, p[2] / 7) * 1.1);
  spec.forEach(([az, r, H, sp], i) => {
    az += a0 * 0.2 + R.gauss() * 0.15;
    H *= R.range(0.93, 1.05);
    sp *= R.range(0.85, 1.15);
    const cx = Math.cos(az),
      cz = Math.sin(az),
      off = 0.08 + r * 0.5,
      tw = R.gauss() * 0.7;
    const C = [];
    let d = off,
      y = -0.5;
    const n = 6,
      kinkAt = R.int(2, 4),
      kk = R.gauss() * 0.04 * H;
    C.push([cx * off * 0.3, -0.5, cz * off * 0.3]);
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      y = t * (H - 0.8);
      d =
        off +
        sp * H * (0.5 * (1 - Math.exp(-t * 3.5)) + 0.4 * t) * 0.9 +
        (k ? R.gauss() * 0.008 * H : 0) +
        (k >= kinkAt ? kk : 0);
      const w = tw * t * 0.13 * H + (k ? R.gauss() * 0.008 * H : 0);
      C.push([cx * d - cz * w, y, cz * d + cx * w]);
    }
    const g = guide(C);
    const out = twin
      ? { bias: (a) => 0.4 + 0.6 * sat(0.5 + Math.cos(a - az)), lenK: (a) => 0.85 + 0.25 * Math.cos(a - az) }
      : { bias: (a) => 0.2 + 0.8 * sat(0.4 + Math.cos(a - az)), lenK: (a) => 0.75 + 0.35 * Math.cos(a - az) };
    const ev = scaffoldEvents(T, g, {
      from: g.L * (i === 4 ? 0.35 : 0.28),
      to: g.L - 0.5,
      len: H * 0.28,
      gap: twin ? 0.4 : i === 4 ? 0.6 : 0.6,
      G,
      space,
      thick: 1.1,
      ...out,
    });
    for (let k = 0; k < 4; k++)
      ev.push({ s: R.range(1.2, g.L * 0.35), d: dirAE(R() * TAU, 0.4), scar: 1, r: r * R.range(0.15, 0.28) });
    if (i === 1)
      ev.push(
        bough(T, 3.2, [cx, 0.5, cz], 0.045, 2.2, {
          G: { ...G, dead: 1, depth: 3, dens: 0.6 },
          depth: 1,
          dead: 0.7,
          brk: 1,
          kidBrk: 0.6,
        }),
      );
    if (i === 0) ev.push(bough(T, 4.0, [cx - cz * 0.5, 0.6, cz + cx * 0.5], 0.055, 3.6, { G }));
    if (i === 3)
      ev.push({ s: 2.4, d: norm([cx, 0.6, cz]), r: 0.03, k: { keep: 1 }, grow: (k, A) => stub(T, k, A, 0.3) });
    const A = stem(T, g, r, {
      minGap: 0.06,
      r1: 0.01,
      seg: 0.8,
      events: ev,
      wander: 0.05,
      follow: 0.75,
      prof: (t) => r * Math.pow(1 - t, 0.95) + 0.008,
    });
    A.style = {
      crustH: 0.4 + r * 5,
      fine: 0.016,
      near: 2.4,
      flare: 0.9,
      curls: i === 4 ? 0 : 18,
      lobes: 4,
      limbK: 2.2,
    };
    spray(T, tip(A), A.d, 1.2, 0.01, 2, G, 0.4);
    T.stems.push(A);
    T.foot.push({ x: cx * off, z: cz * off, r: r * 1.05 });
  });
  const sa = 3.6,
    S = axis(
      T,
      [Math.cos(sa) * 0.4, -0.4, Math.sin(sa) * 0.4],
      norm([Math.cos(sa) * 0.4, 1, Math.sin(sa) * 0.4]),
      0.1,
      0,
      { props: { kind: 'stem', dead: 0.8 } },
    );
  step(S, 0.6, 0.1);
  step(S, 0.35, 0.2);
  S.end = 'break';
  S.brk = { rise: 0.25, fibres: 12, age: 0.8, hollow: 0.5 };
  S.style = { crustH: 0.6, fine: 0.012, curls: 0 };
  S.sway1 = 0;
  T.foot.push({ x: Math.cos(sa) * 0.5, z: Math.sin(sa) * 0.5, r: 0.1 });
  for (let i = 0; i < 6; i++) {
    const a = 0.9 + R.gauss() * 0.5;
    spray(
      T,
      [Math.cos(a) * 0.45, -0.05, Math.sin(a) * 0.45],
      norm([Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6]),
      R.range(0.8, 1.8),
      0.008,
      2,
      { droop: 0.2, depth: 3, dens: 0.8, up: 2 },
      0.3,
    );
  }
  const B = axis(T, [0, -0.5, 0], [0, 1, 0], 0.36, 0, { props: { kind: 'stem' } });
  stepTo(B, [0.02, 0.0, 0], 0.36);
  stepTo(B, [0.03, 0.18, 0.01], 0.27);
  stepTo(B, [0.03, 0.3, 0.01], 0.12);
  stepTo(B, [0.03, 0.34, 0.01], 0.02);
  B.sway1 = 0;
  B.stool = 1;
  B.style = { crustH: 3, fine: 0.014, flare: 0.8, lobes: 6, curls: 0, lump: 0.12 };
  T.foot.push({ x: 0, z: 0, r: 0.36 });
  T.style = { crustH: 1.2, fine: 0.014, near: 2.6 };
  T.reach = 0.8;
  return T;
}

function growLean(seed) {
  const T = tree(seed),
    R = T.R,
    j = (a) => R.gauss() * a;
  const r0 = R.range(0.19, 0.22),
    H = R.range(13, 14);
  const G = { droop: 0.8, dens: 1.0, budget: 60000, hang: 1.0, upright: [6, 13] };
  T.H = H;
  T.r0 = r0;
  T.kind = 'veteran';
  T.size = 13;
  T.maxTwigs = 7500;
  occupancy(T, [3, 8, 0], [7, 8, 6], 14);
  const reach = R.range(3.6, 4.4);
  const C = [[-0.3, -0.6, 0]];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    C.push([
      reach * (1 - Math.pow(1 - t, 2.1)) + (i ? j(0.08) : 0),
      t * (H - 1),
      0.4 * Math.sin(t * 3) + (i ? j(0.08) : 0),
    ]);
  }
  const g = guide(C);
  const sAt = (y) => {
    for (let s = 0; s < g.L; s += 0.05) if (g.at(s)[1] >= y) return s;
    return g.L;
  };
  const space = (p) => sat(1.6 - Math.hypot((p[0] - 3) / 6, (p[1] - 8.5) / 7, p[2] / 5) * 1.1);
  const ev = [];
  ev.push({
    s: sAt(3.6),
    d: [-0.15, 1, 0.15],
    r: r0 * 0.55,
    k: { maxShare: 0.65, push: 0.25, take: 0.8, major: 1, span: 0.8 },
    carry: 0.1,
    grow: (k, A) =>
      leader(
        T,
        k,
        A,
        [
          [-0.1, 0.7, 0.05],
          [-0.5, 2.2, 0.2],
          [-1.1 + j(0.2), 4.2, 0.4],
          [-1.3, 6.2, 0.3],
          [-1.7, 7.8, 0.5],
        ],
        {
          G,
          span: 0.8,
          events: (q) => [
            bough(T, 1.8, [-1, 0.6, 0.3], 0.05, 3.4, { G }),
            ...scaffoldEvents(T, q, {
              from: 1.6,
              to: q.L - 0.5,
              len: 3.4,
              gap: 0.42,
              G,
              space,
              bias: (a) => 0.35 + 0.65 * sat(0.5 - Math.cos(a)),
              lenK: (a) => 0.85 - 0.25 * Math.cos(a),
            }),
          ],
        },
      ),
  });
  ev.push(
    bough(T, sAt(2.6), [0.3, 0.5, -1], 0.04, 2.0, {
      G: { ...G, dead: 1, depth: 3 },
      depth: 1,
      dead: 0.8,
      brk: 1,
      brkR: 0.6,
      kidBrk: 1,
      push: 0.2,
    }),
  );
  ev.push({ s: sAt(1.6), d: norm([0.3, 0.2, 1]), scar: 1, r: 0.04 });
  ev.push({ s: sAt(2.2), d: norm([0.8, 0.5, 0.5]), r: 0.03, k: { keep: 1 }, grow: (k, A) => stub(T, k, A, 0.3) });
  ev.push(bough(T, sAt(4.4), [1, 0.45, 0.4], 0.065, 4.4, { G, lift: 0.08, sag: 0.16 }));
  ev.push(bough(T, sAt(5.4), [0.6, 0.6, -1], 0.06, 4.0, { G }));
  for (let i = 0; i < 5; i++)
    ev.push({ s: sAt(R.range(2.4, 5)), d: dirAE(R() * TAU, 0.3), scar: 1, r: R.range(0.02, 0.04) });
  ev.push(
    ...scaffoldEvents(T, g, {
      from: sAt(3.8),
      to: g.L - 0.5,
      len: 4.0,
      gap: 0.4,
      G,
      space,
      el0: 0.45,
      bias: (a) => 0.4 + 0.6 * sat(0.5 + Math.cos(a)),
      lenK: (a) => 0.9 + 0.25 * Math.cos(a),
    }),
  );
  const A = stem(T, g, r0, {
    minGap: 0.06,
    r1: 0.012,
    seg: 0.75,
    events: ev,
    wander: 0.04,
    follow: 0.8,
    prof: (t) => r0 * Math.pow(1 - t, 0.9) + 0.01,
  });
  A.leader = 1;
  A.snowy = 1;
  spray(T, tip(A), A.d, 1.3, 0.012, 2, G, 0.4);
  T.stems = [A];
  T.G = G;
  T.style = { crustH: 1.2, fine: 0.012, near: 3.0, flare: 1.1, crust0: 0.5 };
  T.foot = [
    { x: 0, z: 0, r: r0 * 1.1 },
    { x: 0.15, z: 0, r: r0 },
  ];
  T.colliders = [
    { a: [0, 0, 0], b: g.at(sAt(3)), r: r0 },
    { a: g.at(sAt(3)), b: g.at(sAt(6)), r: r0 * 0.7 },
  ];
  return T;
}

export function growYoung(seed, form) {
  const T = tree(seed),
    R = T.R,
    j = (a) => R.gauss() * a;
  const sap = form === 'sapling',
    tall = form === 'tall';
  const H = sap ? R.range(3.6, 4.4) : tall ? R.range(15.5, 16.5) : R.range(10.5, 11.5),
    r0 = sap ? R.range(0.022, 0.028) : tall ? R.range(0.095, 0.11) : R.range(0.06, 0.072);
  const G = sap
    ? { droop: 0.4, dens: 1.6, budget: 6000, hang: 0.6, upright: [0.5, 3.5] }
    : { droop: 0.7, dens: 1.0, budget: 20000, hang: 0.8, upright: [H * 0.3, H * 0.9] };
  T.H = H;
  T.r0 = r0;
  T.kind = 'young';
  T.size = sap ? 4 : tall ? 16 : 11;
  T.maxTwigs = sap ? 1500 : tall ? 6000 : 4500;
  if (sap) {
    T.hangP = 0.4;
    T.sprayL = 0.7;
  }
  const W = H * (sap ? 0.3 : tall ? 0.27 : 0.3);
  occupancy(T, [0, H * 0.6, 0], [W * 1.4, H * 0.5, W * 1.4], 12);
  const lean = H * R.range(0.02, 0.06),
    C = [[0, -0.5, 0]];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    C.push([lean * t * t + (i ? j(H * 0.007) : 0), t * (H - (sap ? 0.5 : 1)), i ? j(H * 0.007) : 0]);
  }
  const g = guide(C);
  const space = (p) => sat(1.6 - Math.hypot(p[0] / (W * 1.1), (p[1] - H * 0.65) / (H * 0.45), p[2] / (W * 1.1)) * 1.1);
  const from = 0.5 + H * (tall ? R.range(0.3, 0.36) : R.range(0.25, 0.33));
  const ev = scaffoldEvents(T, g, {
    from,
    to: g.L - 0.3,
    len: W * 1.1,
    gap: sap ? 0.15 : tall ? 0.4 : 0.34,
    G,
    space,
    el0: 0.55,
    el1: 1.05,
    thick: 1.05,
    deadP: sap ? 0 : 0.1,
    lift: 0.1,
    sag: sap ? 0.08 : 0.14,
    env: (t) => Math.sin(PI * (0.25 + 0.72 * t)) ** 0.7,
    seg: sap ? 0.3 : 0.55,
    limb: sap ? { minR: 0.007, depth: 1, shoots: 6, shootLen: 0.6 } : { minR: tall ? 0.011 : 0.009 },
  });
  if (!sap)
    for (let i = 0; i < (tall ? 9 : 5); i++)
      ev.push({ s: R.range(1.0, from + 1), d: dirAE(R() * TAU, 0.3), scar: 1, r: r0 * R.range(0.16, 0.26), mark: 0.9 });
  if (tall)
    ev.push({ s: 0.5 + 3.2, d: norm([0.8, 0.6, 0.6]), r: 0.022, k: { keep: 1 }, grow: (k, A) => stub(T, k, A, 0.25) });
  const A = stem(T, g, r0, {
    minGap: 0.05,
    r1: sap ? 0.005 : 0.008,
    seg: sap ? 0.4 : 0.7,
    events: ev,
    wander: 0.03,
    follow: 0.8,
    sway1: 0.4,
    prof: (t) => r0 * Math.pow(1 - t, 0.85) + 0.004,
  });
  A.leader = 1;
  spray(T, tip(A), A.d, sap ? 0.7 : 1.2, sap ? 0.006 : 0.009, 2, G, 0.5);
  T.stems = [A];
  T.G = G;
  T.style = sap
    ? {
        crustH: 0,
        fine: 0.008,
        near: 1.5,
        flare: 0.5,
        whiteR: 0.03,
        marks: 0.2,
        curls: 0,
        lobes: 3,
        limbK: 2,
        footSnow: 0,
      }
    : tall
      ? {
          crustH: 0.38,
          crustAsym: 0.35,
          fine: 0.011,
          near: 2.8,
          flare: 0.9,
          marks: 0.75,
          curls: 30,
          lobes: 5,
          limbK: 1.8,
          clean: 1,
        }
      : { crustH: 0.2, fine: 0.012, near: 2.6, flare: 0.7, marks: 0.4, curls: 20, lobes: 5, limbK: 2, clean: 1 };
  T.foot = [{ x: 0, z: 0, r: r0 * (sap ? 1.1 : 1.2) }];
  T.reach = sap ? 0.35 : tall ? 0.7 : 0.6;
  T.driftH = sap ? 0.04 : tall ? 0.08 : 0.07;
  return T;
}
