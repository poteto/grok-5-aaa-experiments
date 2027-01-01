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
  noise3,
  MAT,
  Mesh,
} from '../gen/core.js';
import { centerline, meshAxis, radial, thetaOf, WOOD_AVG } from '../gen/mesh.js';
import { UV_M } from '../gen/shade.js';
import { TILE } from '../gen/grown.js';
import { capSlabs } from '../gen/snow.js';
import { woodField, denseBreak, solidBreak, blade, sheet, stubAxis } from './dead-wood.js';
import { frameAt, support, planCap, buildSection, chunk, limbBeads } from './dead-snow.js';
import { woodTint } from '../gen/parts.js';
import { seenBy } from './dead-seen.js';

export function makeBuild(info, cfg) {
  const K = cfg.k ?? 1,
    stats = {},
    seen = seenBy(info);
  const fp = clamp(seen.foot(0, 0.3, 0), 0.002, 0.012);
  cfg = { edge: clamp(fp * 2.2, 0.006, 0.013), snowEdge: clamp(fp * 3.0, 0.008, 0.016), ...cfg };
  stats.foot = +(fp * 1000).toFixed(2);
  const X = { cfg, stats, K, fields: new Map(), extra: [] };
  const face = info.face || [0, 1],
    side = face[1] >= 0 ? 1 : -1;
  const sun = norm(info.sun || [0.8, 0.12, -0.5]);
  const solid = cfg.solid || 0,
    snag = info.kind === 'snag',
    bold = cfg.bold ?? 1;
  X.snag = snag;
  X.begin = (T, M, opt) => {
    X.T = T;
    X.M = M;
    X.opt = opt;
    const A = T.A;
    for (const B of T.axes) if (!B.C) centerline(B, B.ri[0] > 0.1 ? 0.02 : 0.03);
    X.R = rng(T.seed * 977 + 11);
    X.hidden = [];
    X.limbs = [];
    X.ends = [];
    if (snag) {
      X.H0 = 0;
      X.plan = { secs: [], gaps: [] };
      X.gy = () => 0.05;
      return;
    }
    const F = frameAt(A.C, A.L * 0.4);
    X.cam = F.side[2] * side > 0 ? 1 : -1;
    X.H0 = (T.prop ? 0.09 : 0.165 * Math.max(0.75, T.K ?? 0.6)) * (opt.snow ?? 1);
    const slabs = T.slabs || (T.slabs = capSlabs(A.L, T.seed, { s0: 0.15, s1: A.L * 0.9, k: 0.8 }));
    X.plan = planCap(slabs, X.H0, T.seed + (T.prop ? 50 : T.size > 5 ? 20 : 0), X.cam, { k: K, ...(cfg.plan || {}) });
    X.gy = (x, z) => (T.driftAt ? T.driftAt(x, z, opt.wind) : 0);
  };
  const cover = (s, th) => {
    let c = 0;
    for (const q of X.plan.secs) {
      if (s < q.s0 - 0.05 || s > q.s1 + 0.05) continue;
      const F = X.Fm,
        an = angd(th, F.th0) * F.sg - q.slide,
        w = q.w[an > 0 ? 1 : 0];
      c = Math.max(
        c,
        sstep(w + 0.1, w - 0.25, Math.abs(an)) *
          sstep(q.s0 - 0.05, q.s0 + 0.12, s) *
          sstep(q.s1 + 0.05, q.s1 - 0.12, s),
      );
    }
    return c;
  };
  X.cover = cover;
  const camAt = (an) => (snag ? X.camTh + an : X.Fm.th0 + X.Fm.sg * X.cam * an);
  X.style = (A, S) => {
    const T = X.T,
      main = A === T.A,
      stem = A.kind === 'stem',
      R = rng(((A.seed * 1e6) | 0) + 5);
    const edge = cfg.edge;
    if (!stem) {
      if (A.ri[0] < 0.022) {
        const sp = S.spacing;
        S.spacing = (s, r, y) => Math.max(sp(s, r, y) * 0.6, r * 0.3);
        return S;
      }
      const e = Math.max(edge * 1.1, 0.006);
      S.spacing = (s, r) => Math.max(e, r * 0.16);
      S.aspect = 1.8;
      S.maxSides = 40;
      S.minSides = 10;
      const sk = S.skin,
        sd = A.seed * 30;
      S.skin = (c) => {
        sk(c);
        const g = noise3(c.cs * 2.5 + sd, c.sn * 2.5, c.s * 5);
        const cut = sstep(0.35, 0.6, g) * sstep(0.3, 0.6, c.loss + 0.3);
        c.disp -= 0.004 * cut * K;
        c.ao *= 1 - 0.35 * cut;
      };
      return S;
    }
    const alongK = (s) => {
      const p = A.C.at(s).p;
      return clamp(Math.sqrt(seen.foot(p[0], p[1], p[2]) / fp), 1, 1.6);
    };
    X.alongK = main ? alongK : X.alongK;
    S.spacing = (s, r, y) => ((!main || snag) && y < -0.1 ? 0.08 : edge * alongK(s));
    S.aspect = cfg.aspect ?? 1.7;
    S.maxSides = 320;
    const f = A.C.at(A.L * 0.4),
      camTh = thetaOf(f, main && !snag ? [0, 0.25, side] : [face[0], 0, face[1]]);
    const wins = (A.wins || []).map((w) =>
      solid
        ? { ...w, l: w.l * (bold > 1 ? 1.25 : 1.0), w: w.w * (bold > 1 ? 1.3 : 1.05), d: w.d * 0.3 }
        : { ...w, l: w.l * 1.15, w: w.w * 1.2, d: w.d * 0.5 },
    );
    if (main) {
      if (!snag) X.Fm = frameAt(A.C, A.L * 0.4);
      X.camTh = camTh;
      const r = f.r,
        zs = clamp(T.r0 / 0.18, 0.8, 1.3),
        nstrip = cfg.strips ?? 2;
      if (snag) {
        for (let i = 0; i < nstrip; i++)
          wins.push({
            s: A.L * (0.4 + (0.45 * (i + R.range(0.2, 0.8))) / nstrip),
            th: camAt(R.range(-0.8, 0.8)),
            l: R.range(0.18, 0.28),
            w: R.range(0.045, 0.06),
            d: 0.012,
          });
        for (let i = 0, tries = 0; i < (cfg.stubs ?? 2) && tries < 40; tries++) {
          const s = A.L * R.range(0.45, 0.85);
          if (A.kids.some((k) => Math.abs(k.s - s) < 0.3) || X.extra.some((e) => Math.abs(e.s - s) < 0.4)) continue;
          X.extra.push({
            s,
            th: camAt(R.sign() * R.range(0.8, 1.4)),
            r: A.C.at(s).r * R.range(0.18, 0.24),
            L: R.range(0.1, 0.18),
          });
          i++;
        }
      } else {
        for (const g of X.plan.gaps.slice(0, 1))
          wins.push({
            s: (g.s0 + g.s1) / 2,
            th: camAt(R.range(0.2, 0.8)),
            l: (g.s1 - g.s0) * 0.5 + 0.12,
            w: r * 0.45,
            d: 0.012,
          });
        for (let i = 0; i < nstrip; i++) {
          const s = A.L * ((solid ? 0.25 : 0.1) + ((solid ? 0.6 : 0.7) * (i + R.range(0.1, 0.7))) / nstrip);
          wins.push({
            s,
            th: camAt(R.range(1.35, 1.7)),
            l: R.range(0.2, 0.32) * zs * (solid ? 0.8 : 1),
            w: R.range(0.045, 0.065) * zs,
            d: 0.012 * zs,
          });
        }
        for (const [t, an, l, w] of cfg.wins || []) wins.push({ s: A.L * t, th: camAt(an), l, w, d: 0.014 });
        if (!solid && !cfg.rag) wins.push({ s: 0.02, th: camAt(0.9), l: 0.25, w: r * 0.5, d: 0.01 });
        for (let i = 0, tries = 0; i < (cfg.stubs ?? 3) && tries < 40; tries++) {
          const s = A.L * R.range(solid ? 0.2 : 0.08, 0.8);
          if (A.kids.some((k) => Math.abs(k.s - s) < 0.3) || X.extra.some((e) => Math.abs(e.s - s) < 0.4)) continue;
          const an = (i % 3 === 2 ? -X.cam * 0.6 : X.cam) * R.range(0.75, 1.5),
            ff = A.C.at(s),
            th = X.Fm.th0 + X.Fm.sg * an;
          X.extra.push({ s, th, r: ff.r * R.range(0.16, 0.24), L: R.range(0.1, 0.22) });
          i++;
        }
      }
    } else {
      wins.push({ s: A.L * 0.85, th: camTh + 0.3, l: 0.2, w: 0.07, d: 0.01 });
    }
    const W = woodField(A, wins, camTh, (A.seed * 1e4) | 0, K, {
      pitch: Math.max(0.032, edge * 4),
      rot: main ? (solid ? 0.6 : 1) : 0,
      solid,
      bold: main ? bold : 1,
      rag: cfg.rag,
    });
    X.fields.set(A, W);
    const sk = S.skin;
    S.skin = (c) => {
      sk(c);
      const hid = main ? cover(c.s, c.th) : 0;
      const vis =
        sstep(-0.45, -0.15, seen.facing(c.dx, c.dy, c.dz)) *
        (main && !T.prop && !snag ? sstep(-0.75, -0.45, c.dy) : 1) *
        (1 - sstep(0.8, 1, hid));
      if (vis < 0.05) X.hidden[X.M.n] = 1;
      const q = vis > 0 ? W.at(c.s, c.th, c.loss) : NONE;
      let d = q.d * (1 - 0.7 * hid) * vis;
      if (main) {
        for (const e of X.extra) {
          const ds = c.s - e.s;
          if (ds > 0.3 || ds < -0.3) continue;
          const x = angd(c.th, e.th) * c.f.r,
            g = Math.exp(-((ds / (e.r * 2.2)) ** 2 + (x / (e.r * 1.6)) ** 2));
          d += e.r * 0.6 * g;
          c.crust = Math.max(c.crust, g * (solid ? 0.4 : 0.6));
          c.ao *= 1 - 0.25 * g;
        }
      }
      c.disp += d;
      c.loss = Math.max(c.loss, q.bare * vis);
      c.wear = Math.max(c.wear, q.rim);
      const k = 1 - 0.12 * q.rim;
      c.tr *= k;
      c.tg *= k;
      c.tb *= k;
      c.ao *= 1 - (solid ? 0.25 : 0.35) * q.cav * (1 - hid) * vis;
      if (cfg.rag && main) {
        const e2 = sstep(1.0, 0.3, c.s),
          dk = 1 - 0.25 * e2 * vis;
        c.tr *= dk;
        c.tg *= dk;
        c.tb *= dk;
        c.ao *= 1 - 0.2 * e2 * vis;
      }
    };
    return S;
  };
  if (!cfg.oldLimb)
    X.limb = (M, B, plan) => {
      X.limbs.push([B, plan]);
    };
  X.finish = (M, A) => {
    const last = A.surf.last,
      stem = A.kind === 'stem',
      e = stem ? cfg.edge * 1.1 : Math.max(cfg.edge, 0.007),
      seed = (A.seed * 1e5) | 0;
    if (A.end !== 'break') return false;
    const o1 = { rise: last.f.r * 1.6, fibres: 10, age: 0.55, ...(A.brk || {}) },
      o0 = { rise: A.ri[0] * 1.6, fibres: 10, age: 0.55, ...(A.brk0 || {}) };
    if (solid) {
      const v0 = M.n,
        so = { tone: cfg.tone ?? 1.1, blades: stem ? 5 : 2, keep: snag ? 0.8 : 0 };
      const b1 = solidBreak(M, last, 1, seed, { ...o1, ...so }, stem ? e * 1.3 : e, K);
      if (A === X.T.A) X.top = b1;
      if (A.start === 'break') solidBreak(M, A.surf.rings[0], -1, seed + 7, { ...o0, ...so }, e, K);
      if (stem) X.ends.push([v0, M.n, A]);
      return true;
    }
    const fe = cfg.fine ?? 1;
    denseBreak(M, last, 1, seed, { ...o1, more: stem ? 0.6 : 0.5, rag: cfg.rag }, (stem ? e * 1.3 : e) * fe, K);
    if (A.start === 'break') denseBreak(M, A.surf.rings[0], -1, seed + 7, { ...o0, rag: cfg.rag }, e * fe, K);
    return true;
  };
  X.dress = (M, style, surfR) => {
    const T = X.T,
      A = T.A,
      R = X.R,
      C = A.C,
      rad = surfR(M, A),
      W = X.fields.get(A);
    stats.wood = M.ni / 3;
    for (const e of X.extra) {
      const f = C.at(e.s),
        n = radial(f, e.th),
        d = norm(add(n, f.d, R.range(0.4, 0.9)));
      const B = stubAxis(add(f.p, n, f.r * 0.6), d, e.r, e.L + f.r * 0.45, R, 100 + X.extra.indexOf(e));
      meshAxis(M, B, style(B));
      X.finish(M, B);
    }
    let n = 0;
    const maxS = cfg.sheets ?? 8,
      sMin = snag ? 0.8 : solid ? 0.6 : 0.15;
    const aim = camAt(snag ? 0 : 1.5);
    const cand = W.wins
      .filter((w) => w.s > sMin && w.s < A.L - 0.15)
      .map((w) => ({ w, k: -Math.abs(angd(w.th, aim)) + R() * 0.8 - (snag ? 0 : w.s / A.L) }))
      .sort((a, b) => b.k - a.k);
    for (const { w } of cand) {
      if (n >= maxS) break;
      const f = C.at(w.s),
        an = snag ? angd(w.th, aim) : angd(w.th, X.Fm.th0) * X.Fm.sg;
      for (let q = 0; q < (w.l > 0.2 && !solid ? 2 : 1) && n < maxS; q++) {
        const s = clamp(w.s + R.range(-0.6, 0.6) * w.l, sMin, A.L - 0.15);
        const down = Math.sign(an) || 1,
          lower = q === 0 ? R() < 0.6 : R() < 0.3;
        const off = (lower ? 1 : -1) * down * (snag ? 1 : X.Fm.sg),
          th = w.th + (off * (w.w * 1.15)) / f.r;
        if (cover(s, th) > 0.3) continue;
        const p = add(f.p, radial(f, th), f.r);
        if (p[1] - X.gy(p[0], p[2]) < 0.1) continue;
        const big = (w.l > 0.2 ? 1.25 : 0.9) * clamp(T.r0 / 0.18, 0.8, 1.3) * (solid ? 0.85 : 1) * (bold > 1 ? 1.3 : 1);
        sheet(
          M,
          C,
          rad,
          s,
          th,
          R.range(0.08, 0.13) * big * lerp(0.7, 1, sat(K)),
          R.range(0.1, 0.2) * big,
          rng((R() * 1e9) | 0),
          { sg: -off, lift: R.range(0.15, 0.35), roll: R.range(1.2, 2.6) },
        );
        n++;
      }
    }
    for (let i = 0, tries = 0; i < (cfg.bands ?? 3) && tries < 40; tries++) {
      const s = Math.max(sMin, A.L * R.range(snag ? 0.3 : 0.05, 0.85)),
        th = camAt(snag ? R.range(-1.1, 1.1) : R.range(1.3, 1.7));
      if (cover(s, th) > 0.2 || W.at(s, th).bare > 0.1) continue;
      sheet(M, C, rad, s, th, R.range(0.08, 0.12), R.range(0.08, 0.14), rng((R() * 1e9) | 0), {
        lift: 0.25,
        roll: R.range(2, 3.2),
      });
      i++;
      n++;
    }
    stats.sheets = n;
    if (bold > 1 && solid)
      for (const w of W.wins) {
        if (w.l < 0.15 || w.s < 0.5 || cover(w.s, w.th) > 0.5 || Math.abs(angd(w.th, aim)) > 1.2) continue;
        for (let i = 0; i < 3; i++) {
          const s = clamp(w.s + R.range(-0.5, 0.5) * w.l, 0.3, A.L - 0.4),
            f = C.at(s),
            th = w.th + (R.range(-0.55, 0.55) * w.w) / f.r,
            nn = radial(f, th),
            dir = R() < 0.6 ? -1 : 1;
          const a = add(f.p, nn, rad(s, th) - 0.01),
            L = R.range(0.12, 0.24) * clamp(T.r0 / 0.18, 0.8, 1.3);
          blade(
            M,
            a,
            add(add(a, f.d, dir * L), nn, R.range(0.02, 0.04)),
            R.range(0.014, 0.026),
            0.008,
            radial(f, th + PI / 2),
            woodTint(R.range(0.35, 0.6), 1.1),
            R,
            { segs: 4, tip: R.range(0.35, 0.6), even: 1, ao0: 0.7 },
          );
        }
      }
    if (!solid)
      for (const w of W.wins) {
        if (w.l < 0.18 || cover(w.s, w.th) > 0.5) continue;
        for (let i = 0; i < 3; i++) {
          const s = clamp(w.s + R.range(-0.5, 0.5) * w.l, 0.05, A.L - 0.3),
            f = C.at(s),
            th = w.th + (R.range(-0.6, 0.6) * w.w) / f.r,
            nn = radial(f, th),
            dir = R() < 0.7 ? -1 : 1;
          const a = add(f.p, nn, rad(s, th) - 0.006),
            L = R.range(0.08, 0.2);
          if (cfg.rag) {
            if (i > 1) continue;
            blade(
              M,
              a,
              add(add(add(a, f.d, dir * L), nn, R.range(0.015, 0.04)), radial(f, th + PI / 2), R.gauss() * 0.03),
              R.range(0.008, 0.02),
              0.006,
              radial(f, th + PI / 2 + R.gauss() * 0.5),
              woodTint(R.range(0.6, 0.9), 0.8),
              R,
              { segs: 5, rag: 1, bend: mul(nn, 0.01) },
            );
            continue;
          }
          blade(
            M,
            a,
            add(add(a, f.d, dir * L), nn, R.range(0.015, 0.04)),
            R.range(0.008, 0.018),
            0.005,
            radial(f, th + PI / 2),
            woodTint(R.range(0.4, 0.8)),
            R,
            { segs: 4 },
          );
        }
      }
    X.rad = rad;
    for (const a of M.axes) for (const g of a.rings) if (X.hidden[g.v]) X.hidden[g.v + g.sides] = 1;
  };
  X.settle = (T, M, opts) => {
    const A = T.A,
      C = A.C,
      R = rng(T.seed * 31 + 7),
      n0 = M.n;
    const rec = { base: [], th: [], lip: [], core: [], form: [], brk: [] };
    const grids = [];
    if (X.H0 > 0 && X.plan.secs.length) {
      const rad = support(C, X.rad, 0, A.L);
      for (const sec of X.plan.secs) {
        const e = cfg.snowEdge * X.alongK((sec.s0 + sec.s1) / 2);
        grids.push(buildSection(M, rec, n0, C, rad, sec, X.H0 * (cfg.depth ?? 1.12), e, K));
      }
      const nc = clamp(Math.round(0.5 / cfg.snowEdge), 14, 32);
      // what slid off lies beside the gap; crumbs stay on the bare crown
      const drops = X.plan.gaps.map((g) => ({ s: (g.s0 + g.s1) / 2, l: g.s1 - g.s0, dir: g.dir, big: 1 }));
      for (const g of drops) {
        const F = frameAt(C, g.s),
          sz = X.H0 * 0.8;
        if (!T.prop)
          for (let i = 0; i < (cfg.drops ?? 0); i++) {
            // settled into the drift against the foot of the trunk
            const z = sz * (i === 0 ? R.range(1.0, 1.2) : R.range(0.55, 0.7)),
              off = F.f.r + z * (i ? 1.3 : 0.55);
            const p = add(add(F.f.p, F.side, g.dir * off), F.f.d, i ? R.sign() * sz * 1.5 : R.gauss() * 0.04);
            p[1] = X.gy(p[0], p[2]) + z * 0.02 + (cfg.sink ?? 0);
            chunk(M, rec, n0, p, z, R, i === 0 ? nc : (nc * 0.7) | 0);
          }
        for (let i = cfg.crumbs ?? 0; i > 0; i--) {
          const s = g.s + R.range(-0.4, 0.4) * g.l,
            G = frameAt(C, s),
            an = R.gauss() * 0.5,
            r = rad(s, an),
            z = X.H0 * R.range(0.18, 0.38);
          chunk(M, rec, n0, add(add(G.f.p, G.side, Math.sin(an) * r), G.up, Math.cos(an) * r + z * 0.2), z, R, 14);
        }
      }
      stats.drops = drops.length;
      for (const [B, plan] of X.limbs)
        limbBeads(M, rec, n0, B, plan, (opts.snow ?? 1) * (cfg.limb ?? 1), cfg.snowEdge * 1.3, K);
    }
    if (snag) {
      // snow caught in the broken top and along the flatter limbs, where the old snow lay
      const strips = [];
      for (const [B] of X.limbs) {
        const sd = B.seed * 50,
          s0 = (B.pr || 0) + 0.05,
          s1 = B.L * 0.8,
          runs = [];
        const amt = (s) => {
          const f = B.C.at(s);
          return (
            sstep(0.18, 0.5, 1 - Math.abs(f.d[1])) *
            sstep(-0.1, 0.35, noise3(s * 2.2, sd, 0.5) + 0.4 * noise3(s * 6, sd, 7.5) + 0.03) *
            sstep(s0, s0 + 0.2, s) *
            sstep(s1, s1 - 0.3, s)
          );
        };
        let a = -1;
        for (let s = s0; s <= s1 + 0.03; s += 0.03) {
          const on = s < s1 && amt(s) > 0.1;
          if (on && a < 0) a = s;
          if (!on && a >= 0) {
            const q = runs[runs.length - 1];
            if (q && a - q.s1 < 0.3) q.s1 = s;
            else runs.push({ s0: a, s1: s, sd: R() * 60 });
            a = -1;
          }
        }
        for (const q of runs)
          if (q.s1 - q.s0 > 0.12)
            strips.push([B, { ...q, s0: Math.max(s0, q.s0 - 0.1), s1: Math.min(s1, q.s1 + 0.1) }]);
      }
      strips.sort((p, q) => q[1].s1 - q[1].s0 - (p[1].s1 - p[1].s0));
      for (const [B, q] of strips.slice(0, 3))
        limbBeads(M, rec, n0, B, { runs: [q], depth: () => 0.9 }, 0.9, cfg.snowEdge, K);
      if (X.top) {
        const r = C.at(A.L).r;
        for (let i = 0; i < 2; i++) {
          const x = X.top.T.ux * (0.35 + 0.2 * i) - X.top.T.uy * (i ? 0.3 : -0.2),
            y = X.top.T.uy * (0.35 + 0.2 * i) + X.top.T.ux * (i ? 0.3 : -0.2);
          chunk(M, rec, n0, X.top.map(x, y, X.top.H(x, y) + 0.01), r * (i ? 0.35 : 0.5), R, 20);
        }
      }
    }
    stats.secs = X.plan.secs.map((q) => `${q.role[0]}${q.s0.toFixed(2)}-${q.s1.toFixed(2)}`).join(' ');
    return bake(X, T, M, n0, rec, grids, sun);
  };
  return X;
}

const NONE = { d: 0, bare: 0, cav: 0, rim: 0, hi: 0 };

function bake(X, T, M, n0, rec, grids, sun) {
  const n = M.n,
    P = M.P,
    N = M.N,
    axes = M.axes || [],
    K = X.K;
  const D = new Float32Array(n * 3),
    N2 = new Float32Array(n * 3),
    mode = new Int8Array(n),
    B = new Float32Array(n * 8),
    G = new Float32Array(n * 2);
  N2.set(N.subarray(0, n * 3));
  for (let i = 0; i < n; i++) {
    G[i * 2] = (M.UV[i * 2] * UV_M) / TILE;
    G[i * 2 + 1] = (M.UV[i * 2 + 1] * UV_M) / TILE;
  }
  const form = new Float32Array(n);
  for (const a of axes) {
    const circ = TAU * a.r0,
      ku = Math.max(1, Math.round(circ / TILE)) / a.reps,
      kv = (UV_M / TILE) * clamp(circ / TILE / (ku * a.reps), 0.6, 1.3);
    for (let i = a.v0; i < a.v1; i++) {
      G[i * 2] = M.UV[i * 2] * ku;
      G[i * 2 + 1] = M.UV[i * 2 + 1] * kv;
    }
    const R = a.rings;
    const broad = new Float32Array((a.v1 - a.v0) * 3),
      rr = new Float32Array(a.v1 - a.v0);
    for (const g of R)
      for (let k = 0; k <= g.sides; k++) {
        const v = g.v + k,
          o = (v - a.v0) * 3;
        const x = P[v * 3] - g.f.p[0],
          y = P[v * 3 + 1] - g.f.p[1],
          z = P[v * 3 + 2] - g.f.p[2],
          l = Math.hypot(x, y, z) || 1;
        broad[o] = x / l;
        broad[o + 1] = y / l;
        broad[o + 2] = z / l;
        rr[v - a.v0] = l;
      }
    const keep = (a.r0 > 0.05 ? 0.45 : 0.3) * (X.cfg.bold > 1 ? 0.5 : 1);
    for (let j = 0; j < R.length; j++) {
      const g = R[j],
        sp = Math.max(1, Math.round(g.sides / 40)),
        sj = Math.max(
          1,
          Math.round(0.05 / Math.max(0.005, (R[Math.min(j + 1, R.length - 1)].s - R[Math.max(j - 1, 0)].s) / 2)),
        );
      for (let k = 0; k <= g.sides; k++) {
        const v = g.v + k;
        let x = 0,
          y = 0,
          z = 0,
          m = 0,
          c = 0;
        for (let dj = -2; dj <= 2; dj++) {
          const h = R[j + dj * sj];
          if (!h || h.sides !== g.sides) continue;
          for (let dk = -2; dk <= 2; dk++) {
            const q = h.v + ((((k + dk * sp) % g.sides) + g.sides) % g.sides);
            x += N[q * 3];
            y += N[q * 3 + 1];
            z += N[q * 3 + 2];
            m += rr[q - a.v0];
            c++;
          }
        }
        const o = (v - a.v0) * 3,
          l = Math.hypot(x, y, z) || 1;
        const bx = x / l + broad[o] * 0.6,
          by = y / l + broad[o + 1] * 0.6,
          bz = z / l + broad[o + 2] * 0.6,
          l2 = Math.hypot(bx, by, bz) || 1;
        broad[o] = bx / l2;
        broad[o + 1] = by / l2;
        broad[o + 2] = bz / l2;
        form[v] = clamp((rr[v - a.v0] - m / c) / 0.012, -1, 1);
      }
    }
    for (let v = a.v0; v < a.v1; v++) {
      const o = (v - a.v0) * 3;
      const q = norm([
        lerp(N[v * 3], broad[o], keep),
        lerp(N[v * 3 + 1], broad[o + 1], keep),
        lerp(N[v * 3 + 2], broad[o + 2], keep),
      ]);
      N2.set(q, v * 3);
      form[v] = clamp(
        form[v] * 0.7 +
          ((N[v * 3] - broad[o]) * sun[0] * 0.6 +
            (N[v * 3 + 1] - broad[o + 1]) * 0.7 +
            (N[v * 3 + 2] - broad[o + 2]) * sun[2] * 0.6) *
            2.2,
        -1,
        1,
      );
    }
  }
  for (const c of M.caps || []) for (let i = c.v0; i < c.v1; i++) mode[i] = 1;
  const key = norm([sun[0] * 0.8, 0.9, sun[2] * 0.8]);
  for (const { v0, W, nr } of grids) {
    const H = new Float32Array(W * nr * 3);
    H.set(P.subarray(v0 * 3, (v0 + W * nr) * 3));
    const S = blurGrid(H, W, nr, 3, 10),
      S2 = blurGrid(H, W, nr, 3, 3),
      NB = blurGrid(N.subarray(v0 * 3, (v0 + W * nr) * 3), W, nr, 3, 12);
    for (let i = 0; i < W * nr; i++) {
      const v = v0 + i,
        o = i * 3;
      const d1 = (H[o] - S[o]) * N[v * 3] + (H[o + 1] - S[o + 1]) * N[v * 3 + 1] + (H[o + 2] - S[o + 2]) * N[v * 3 + 2];
      const d2 =
        (H[o] - S2[o]) * N[v * 3] + (H[o + 1] - S2[o + 1]) * N[v * 3 + 1] + (H[o + 2] - S2[o + 2]) * N[v * 3 + 2];
      const nl = Math.hypot(NB[o], NB[o + 1], NB[o + 2]) || 1;
      const tilt =
        (N[v * 3] - NB[o] / nl) * key[0] +
        (N[v * 3 + 1] - NB[o + 1] / nl) * key[1] +
        (N[v * 3 + 2] - NB[o + 2] / nl) * key[2];
      form[v] = clamp(d1 / 0.04 + d2 / 0.018 + tilt * 2.2 - rec.brk[v - n0] * 0.25, -1, 1);
      M.AO[v] = clamp(1 + Math.min(0, d1) * 10 + Math.min(0, d2) * 20, 0.55, 1);
    }
  }
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++)
    if (mode[i] <= 0)
      for (let c = 0; c < 3; c++) {
        const v = P[i * 3 + c];
        if (v < lo[c]) lo[c] = v;
        if (v > hi[c]) hi[c] = v;
      }
  lo = lo.map((v) => v - 0.3);
  hi = hi.map((v) => v + 0.3);
  const ext = hi.map((v, c) => v - lo[c]),
    cs = Math.max(0.015, Math.cbrt((ext[0] * ext[1] * ext[2]) / 2.5e6)),
    ic = 1 / cs;
  const nx = Math.ceil(ext[0] * ic) + 1,
    ny = Math.ceil(ext[1] * ic) + 1,
    nz = Math.ceil(ext[2] * ic) + 1,
    V = new Uint8Array(nx * ny * nz),
    sy = nx * nz;
  const [lx, ly, lz] = lo;
  const id = (x, y, z) => {
    const i = Math.floor((x - lx) * ic),
      j = Math.floor((y - ly) * ic),
      k = Math.floor((z - lz) * ic);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : j * sy + k * nx + i;
  };
  for (const a of axes) {
    const C = a.C;
    if (a.r0 < 0.02) continue;
    for (let s = 0; s <= C.L; s += Math.max(cs * 1.5, C.R[0] * 0.3)) {
      const q = Math.min(C.n, (s / C.st) | 0),
        x = C.P[q * 3],
        y = C.P[q * 3 + 1],
        z = C.P[q * 3 + 2],
        r = C.R[q] * 0.88,
        m = Math.ceil(r * ic),
        o = id(x, y, z);
      if (o < 0) continue;
      for (let b = -m; b <= m; b++)
        for (let c = -m; c <= m; c++)
          for (let d = -m; d <= m; d++) if ((b * b + c * c + d * d) * cs * cs <= r * r) V[o + b * sy + c * nx + d] = 2;
    }
  }
  for (let i = 0; i < n0; i++)
    if (mode[i] === 0 && M.M[i] <= 1) {
      const o = id(P[i * 3] - N[i * 3] * cs, P[i * 3 + 1] - N[i * 3 + 1] * cs, P[i * 3 + 2] - N[i * 3 + 2] * cs);
      if (o >= 0) V[o] = 2;
    }
  for (let i = n0; i < n; i++) {
    const q = (i - n0) * 3,
      x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      bx = rec.base[q] - x,
      by = rec.base[q + 1] - y,
      bz = rec.base[q + 2] - z;
    const m = Math.ceil(Math.hypot(bx, by, bz) / (cs * 0.7)) + 1;
    for (let t = 0; t <= m; t++) {
      const u = t / m,
        o = id(x + bx * u, y + by * u, z + bz * u);
      if (o >= 0) V[o] = 1;
    }
  }
  const t1 = norm(cross(sun, [0, 1, 0])),
    t2 = cross(t1, sun);
  const rays = [sun];
  for (let k = 0; k < 6; k++) {
    const an = (k / 6) * TAU,
      sp = 0.4;
    rays.push(norm(add(add(sun, t1, Math.cos(an) * sp), t2, Math.sin(an) * sp + 0.25)));
  }
  const st = cs * 0.8,
    maxS = Math.ceil(0.6 / st);
  const march = (x, y, z, d) => {
    let l = 0,
      out = 0;
    for (let s = 0; s < maxS; s++) {
      const o = id(x, y, z);
      if (o < 0) break;
      const v = V[o];
      if (v === 2) return -1;
      if (v === 1) {
        l += st;
        out = 0;
      } else if (++out > 6) break;
      x += d[0] * st;
      y += d[1] * st;
      z += d[2] * st;
    }
    return l;
  };
  const sky = [[0, 1, 0]];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU + 0.3,
      e = k % 2 ? 0.75 : 0.4;
    sky.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]);
  }
  const skyAt = (x, y, z, ax, ay, az, reach) => {
    let v = 0,
      w = 0;
    for (const d of sky) {
      const c = d[0] * ax + d[1] * ay + d[2] * az;
      if (c < -0.1) continue;
      const wt = 0.3 + Math.max(0, c);
      w += wt;
      let hit = 0;
      for (let s = 1.5; s < reach; s += 1 + s * 0.15) {
        const o = id(x + (ax * 1.2 + d[0] * s) * cs, y + (ay * 1.2 + d[1] * s) * cs, z + (az * 1.2 + d[2] * s) * cs);
        if (o < 0) break;
        if (V[o]) {
          hit = 1 - (0.5 * s) / reach;
          break;
        }
      }
      v += wt * (1 - hit);
    }
    return w ? v / w : 0.3;
  };
  const cache = new Map();
  for (let i = n0; i < n; i++) {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      ax = N[i * 3],
      ay = N[i * 3 + 1],
      az = N[i * 3 + 2],
      o = i * 8,
      q = i - n0;
    const key = id(x, y, z) * 8 + (ax > 0 ? 1 : 0) + (ay > 0 ? 2 : 0) + (az > 0 ? 4 : 0);
    let c = cache.get(key);
    if (!c) {
      let tr = 0,
        l = 0,
        cnt = 0;
      for (const d of rays) {
        const m = march(x - ax * cs, y - ay * cs, z - az * cs, d);
        if (m < 0) continue;
        tr += Math.exp(-m / 0.12);
        l += m;
        cnt++;
      }
      c = [cnt ? sat(l / cnt / 0.5) : 1, tr / rays.length, skyAt(x, y, z, ax, ay, az, 16), cnt / rays.length];
      cache.set(key, c);
    }
    B[o] = c[0];
    B[o + 1] = c[1];
    if (X.cfg.glow) {
      const up = sstep(0.1, 0.8, ay) * X.cfg.glow;
      B[o + 1] = Math.max(c[1], up);
      B[o] = lerp(c[0], Math.min(c[0], 0.25), sat(up * 2));
    }
    B[o + 2] = sat(rec.th[q] / 0.25);
    B[o + 3] = rec.lip[q];
    B[o + 4] = c[2];
    B[o + 5] = c[3];
    B[o + 6] = 1;
  }
  for (const { v0, W, nr } of grids) {
    const tmp = blurGrid(B.subarray(v0 * 8, (v0 + W * nr) * 8), W, nr, 8, 2);
    B.set(tmp, v0 * 8);
  }
  {
    let m = 0,
      c = 0;
    for (const { v0, W, nr } of grids)
      for (let i = 0; i < W * nr; i++)
        if (N[(v0 + i) * 3 + 1] > -0.2) {
          m += form[v0 + i];
          c++;
        }
    if (c) {
      m /= c;
      for (const { v0, W, nr } of grids)
        for (let i = 0; i < W * nr; i++) form[v0 + i] = clamp(form[v0 + i] - m + (X.cfg.snowGain ?? 0), -1, 1);
    }
    m = 0;
    c = 0;
    for (let i = 0; i < n0; i++)
      if (M.M[i] <= 1 && !X.hidden[i]) {
        m += form[i];
        c++;
      }
    if (c) {
      m /= c;
      for (let i = 0; i < n0; i++)
        if (M.M[i] <= 1)
          form[i] = clamp(form[i] - m + (X.cfg.woodGain ?? 0) - (X.cfg.rag && M.M[i] === 1 ? 0.3 : 0), -1, 1);
    }
  }
  for (let i = n0; i < n; i++) {
    const o = i * 8,
      q = i - n0;
    M.AO[i] *= lerp(0.75, 1, B[o + 4]);
    G[i * 2] = form[i];
    G[i * 2 + 1] = rec.brk[q];
    B[o + 6] = 1;
  }
  const k2 = 0.04,
    mx = Math.ceil(ext[0] / k2) + 1,
    my = Math.ceil(ext[1] / k2) + 1,
    mz = Math.ceil(ext[2] / k2) + 1,
    Dd = new Float32Array(mx * my * mz).fill(9),
    s2 = mx * mz;
  const id2 = (x, y, z) => {
    const i = Math.floor((x - lx) / k2),
      j = Math.floor((y - ly) / k2),
      k = Math.floor((z - lz) / k2);
    return i < 0 || j < 0 || k < 0 || i >= mx || j >= my || k >= mz ? -1 : (j * mz + k) * mx + i;
  };
  for (let i = n0; i < n; i++) {
    const o = id2(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    if (o >= 0) Dd[o] = 0;
  }
  for (let j = 0; j < my; j++)
    for (let k = 0; k < mz; k++)
      for (let i = 0; i < mx; i++) {
        const o = (j * mz + k) * mx + i;
        let v = Dd[o];
        if (i) v = Math.min(v, Dd[o - 1] + k2);
        if (k) v = Math.min(v, Dd[o - mx] + k2);
        if (j) v = Math.min(v, Dd[o - s2] + k2);
        Dd[o] = v;
      }
  for (let j = my - 1; j >= 0; j--)
    for (let k = mz - 1; k >= 0; k--)
      for (let i = mx - 1; i >= 0; i--) {
        const o = (j * mz + k) * mx + i;
        let v = Dd[o];
        if (i < mx - 1) v = Math.min(v, Dd[o + 1] + k2);
        if (k < mz - 1) v = Math.min(v, Dd[o + mx] + k2);
        if (j < my - 1) v = Math.min(v, Dd[o + s2] + k2);
        Dd[o] = v;
      }
  const sh = norm([sun[0], 0, sun[2]]),
    sd = (T.seed || 1) % 31,
    wc = new Map();
  // compact ends keep the open tone of the old break
  X.calm = new Float32Array(n);
  for (const [a, b, A] of X.ends) {
    for (let i = a; i < b; i++) X.calm[i] = 1;
    const g = A.surf;
    for (const r of g.rings) {
      const k = Math.max(A.start === 'break' ? sstep(0.7, 0.2, r.s) : 0, sstep(A.L - 0.5, A.L - 0.1, r.s));
      if (k > 0) for (let q = 0; q <= r.sides; q++) X.calm[r.v + q] = k;
    }
  }
  for (let i = 0; i < n0; i++) {
    if (mode[i] > 0) continue;
    const m = M.M[i],
      x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      o = i * 8,
      ax = N2[i * 3],
      ay = N2[i * 3 + 1],
      az = N2[i * 3 + 2];
    if (m === 2 || m === 6) {
      const th = Math.max(0.005, M.X[i * 4]),
        l = th * (1.2 + 1.5 * sat(-(ax * sun[0] + ay * sun[1] + az * sun[2])));
      B[o] = sat(l / 0.5);
      B[o + 1] = m === 6 ? 0 : Math.exp(-l / 0.12) * 0.7;
      B[o + 2] = sat(th / 0.25);
      B[o + 3] = 0.6;
      B[o + 4] = 1;
      B[o + 5] = 1;
      G[i * 2] = 0;
      G[i * 2 + 1] = 0;
      continue;
    }
    const key = id(x, y, z) * 8 + (ax > 0 ? 1 : 0) + (ay > 0 ? 2 : 0) + (az > 0 ? 4 : 0);
    let c = wc.get(key);
    if (!c) {
      const q = id2(x, y, z);
      let over = 0;
      for (let s = 1; s < 16; s++) {
        const w = id(x + ax * 0.03, y + s * cs, z + az * 0.03);
        if (w < 0) break;
        if (V[w] === 1) {
          over = 1 - s / 16;
          break;
        }
      }
      c = [
        1 - sstep(0.02, 0.3, q < 0 ? 9 : Dd[q]),
        over,
        skyAt(x, y, z, ax, ay, az, 14),
        0.5 * noise3(x * 1.3 + sd, y * 0.8, z * 1.3),
        sat(0.5 + 0.9 * noise3(x * 0.9 + sd + 7, y * 0.6, z * 0.9)),
        sat(0.5 + 0.9 * noise3(x * 2.3 + sd + 3, y * 1.7, z * 2.3)),
      ];
      wc.set(key, c);
    }
    const cm = X.calm[i];
    B[o] = X.snag ? 0 : c[0] * (1 - 0.4 * cm);
    B[o + 1] = sat(y / 2);
    B[o + 2] = sat((0.5 - 0.5 * (ax * sh[0] + az * sh[2])) * 0.7 + 0.15 + c[3]);
    B[o + 3] = X.snag ? 0 : c[1];
    B[o + 4] = 0.5 + 0.5 * clamp(form[i] + (X.cfg.lift ?? 0) * cm, -1, 1);
    B[o + 5] = c[4];
    B[o + 6] = c[5];
    M.AO[i] *= lerp(lerp(0.85, 1.12, c[2]), 1.0, cm * 0.5);
    if (m === 5 || m === 3) {
      G[i * 2] = form[i];
      G[i * 2 + 1] = 0;
    }
  }
  void K;
  return { D, N2, mode, B, G };
}

function blurGrid(A, W, H, n, r) {
  const T = new Float32Array(A.length),
    O = new Float32Array(A.length);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const a = Math.max(0, i - r),
        b = Math.min(W - 1, i + r),
        w = 1 / (b - a + 1);
      for (let c = 0; c < n; c++) {
        let s = 0;
        for (let k = a; k <= b; k++) s += A[(j * W + k) * n + c];
        T[(j * W + i) * n + c] = s * w;
      }
    }
  for (let j = 0; j < H; j++) {
    const a = Math.max(0, j - r),
      b = Math.min(H - 1, j + r),
      w = 1 / (b - a + 1);
    for (let i = 0; i < W * n; i++) {
      let s = 0;
      for (let k = a; k <= b; k++) s += T[k * W * n + i];
      O[j * W * n + i] = s * w;
    }
  }
  return O;
}
