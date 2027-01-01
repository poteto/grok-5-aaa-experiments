//
import { M, K, add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, sstep, rng, n2, f2, h2, UP } from './geo.js';
import { face, lay, stone, ring } from './wall.js';
import { sweep } from './ctx.js';
import { rigid, chamfer, rect, body, band, offset } from './body.js';

export function planViaduct(C) {
  const V = C.PLAN.viaduct,
    { T } = C,
    dh = V.deckHalf ?? 2.7;
  const depth = (s) => -C.gR(s, 0);
  //
  const inset = (s, d) => {
    let k = 1.5;
    while (k < 6 && depth(s + d * k) < 4.5) k += 0.5;
    return k;
  };
  const a0 = V.s0 + inset(V.s0, 1),
    a1 = V.s1 - inset(V.s1, -1);
  let n = V.spans || 6;
  const cross = C.PLAN.crossing?.s;
  //
  if (Number.isFinite(cross) && n > 3) {
    const P = (a1 - a0) / n,
      k = Math.round((cross - a0) / P);
    if (k > 0 && k < n && Math.abs(a0 + k * P - cross) < 4) n = V.spansFixed ? n : n - 1;
  }
  const P = (a1 - a0) / n,
    th = clamp(P * 0.155, 2.2, 3.2),
    r = (P - th) / 2;
  const rt = clamp(0.4 + r * 0.07, 0.7, 1.1);
  const hw = dh - 0.3;
  const crownDrop = 1.05 + rt + 0.3;
  const arches = [],
    piers = [];
  for (let i = 0; i < n; i++) {
    const c = a0 + (i + 0.5) * P,
      cy = T.rail(c) - crownDrop - r;
    arches.push({ i, c, cy, r, rt });
  }
  for (let i = 0; i <= n; i++) {
    const s = a0 + i * P,
      L = arches[i - 1],
      R = arches[i];
    piers.push({ i, s, top: Math.min(L ? L.cy : 1e9, R ? R.cy : 1e9), end: i === 0 ? -1 : i === n ? 1 : 0 });
  }
  return { s0: V.s0, s1: V.s1, a0, a1, n, P, th, r, rt, dh, hw, arches, piers, bed: -0.62, kerb: 2.22, top: -0.08 };
}

export function buildViaduct(C, V) {
  const { g, T } = C,
    R = C.seed('viaduct');
  const { arches, piers, hw, th, r, rt, dh } = V;
  const CORN = -0.95; //
  const cornY = (s) => T.rail(s) + CORN;
  const sun = [-0.65, 0.24, 0.72];
  //
  const fixes = [];
  for (let k = 0; k < 4; k++) {
    const a = arches[1 + (((k * 2 + 1) % Math.max(1, arches.length - 1)) % arches.length)];
    const s = a.c + (k % 2 ? 1 : -1) * r * R.r(0.5, 1.0);
    fixes.push({ s, y: k < 2 ? a.cy + r * R.r(0.5, 0.9) : a.cy - R.r(4, 12), rx: R.r(1.6, 2.8), ry: R.r(1.0, 1.8), k });
  }
  for (const f of fixes.slice(2)) {
    const p = piers.reduce((b, p) => (Math.abs(p.s - f.s) < Math.abs(b.s - f.s) ? p : b));
    f.s = p.s + R.s(0.5);
  }
  const fix = (s, y) =>
    fixes.some((f) => ((s - f.s) / f.rx) ** 2 + ((y - f.y) / f.ry) ** 2 + (n2(s * 1.3, y * 1.3, 9) - 0.5) * 0.9 < 1);
  const gnd = (s, l) => C.gA(s, l);
  //
  const archAt = (s) => arches[clamp(Math.floor((s - V.a0) / V.P), 0, arches.length - 1)];
  const intr = (s) => {
    const a = archAt(s),
      d = s - a.c;
    return Math.abs(d) < a.r ? a.cy + Math.sqrt(a.r * a.r - d * d) : -1e9;
  };
  const extr = (s) => {
    let y = -1e9;
    for (const a of arches) {
      const d = s - a.c,
        e = a.r + a.rt * 0.8;
      if (Math.abs(d) < e) y = Math.max(y, a.cy + Math.sqrt(e * e - d * d));
    }
    return y;
  };
  const springAt = (s) => {
    const a = archAt(s);
    return Math.abs(s - a.c) < a.r ? a.cy : piers[clamp(Math.round((s - V.a0) / V.P), 0, V.n)].top;
  };
  //
  const drains = [],
    WR = rng(2024);
  for (const sd of [1, -1]) {
    //
    C.curtain(sd, 0, V.s0 - 4, V.s1 + 4, cornY, 3.4, 0.6, 3);
    C.fringe(sd, 0, V.s0, V.s1, cornY, 9, 0.7, 0.9);
    C.fringe(sd, 2, V.s0, V.s1, cornY, 7, 0.7, 0.6);
    C.climb(sd, 3, V.a0 + 6, V.a1 - 6, (s) => gnd(s, sd * 3.5), 3.5, 0.4, 8);
  }
  for (const p of piers)
    if (!p.end) {
      const H = p.top - gnd(p.s, 0),
        str = [1, 0.7, 1.0, 0.8, 0.9][p.i % 5];
      p.side = [C.annex(12, p.s), C.annex(12, p.s)];
      for (const sd of [1, -1]) {
        //
        const s = p.s + WR.s(0.4),
          y = p.top + r * WR.r(0.42, 0.58);
        drains.push({ s, y, sd });
        C.run(
          sd,
          0,
          p.s + WR.s(1.0),
          cornY(p.s),
          cornY(p.s) - p.top + H * WR.r(0.3, 0.7),
          WR.r(1.6, 2.6),
          0.7 * str,
          0.55,
        );
        C.run(sd, 2, s, y + 0.3, H * WR.r(0.7, 1.1) + 4, WR.r(1.3, 1.9), 1.05 * str, 0.7);
        C.run(sd, 0, s + WR.s(0.6), y, H * WR.r(0.5, 0.9), 1.1, 0.65 * str, 0.55);
        C.run(sd, 2, p.s + WR.s(1.6), cornY(p.s), WR.r(8, 16), 0.8, 0.7, 0.4);
        //
        const ls = s + (WR() < 0.5 ? -1 : 1) * WR.r(0.9, 1.4);
        C.run(sd, 1, ls, y + WR.r(-1.5, 2.5), WR.r(7, 14), 0.8, WR.r(0.8, 1.1), 0.35);
        if (WR() < 0.6) C.run(sd, 1, p.s + WR.s(1), p.top - WR.r(2, 8), WR.r(5, 9), 0.9, 0.8, 0.35);
        C.run(sd, 3, s, p.top - H * 0.55, H * 0.5, 1.2, 0.35);
        //
        if (WR() < 0.7) C.seep(s + WR.s(0.6), y, sd, WR.r(9, 15), WR.r(5, 7), 0, WR.r(0.6, 0.9));
        C.run(sd, 3, s, y - 1, 10, 0.9, 0.45);
        //
        C.blot(sd, 0, p.s + WR.s(1.5), p.top - H * WR.r(0.3, 0.7), 2.5, 6, WR.r(0.15, 0.35));
        //
        const gy = gnd(p.s, sd * 3);
        C.climb(sd, 2, p.s - 5, p.s + 5, () => gy, H * 0.3, 0.75, p.i * 3);
        C.climb(sd, 3, p.s - 5, p.s + 5, () => gy, H * 0.22, 0.7, p.i * 5);
      }
      //
      for (const c of p.side) {
        C.curtain(1, 0, c - 5, c + 5, () => p.top + 3, 7, 0.4, c);
        C.run(1, 2, c + WR.s(1.2), p.top + 3, H * WR.r(0.7, 1.1), 1.8, 0.85 * str, 0.55);
        C.run(1, 0, c + WR.s(1.5), p.top + 3, H * WR.r(0.4, 0.7), 1.4, 0.6 * str, 0.5);
        C.run(1, 1, c + WR.s(1.8), p.top - WR.r(0, 3), WR.r(6, 12), 1.0, 0.95, 0.35);
        C.fringe(1, 2, c - 4, c + 4, () => p.top + 2, 10, 0.7, 1.2);
        C.climb(1, 3, c - 5, c + 5, () => gnd(p.s, 0), H * 0.25, 0.7, c);
        C.climb(1, 2, c - 5, c + 5, () => gnd(p.s, 0), H * 0.3, 0.7, c + 2);
      }
    }
  for (const a of arches)
    for (const sd of [1, -1]) {
      //
      for (const k of [-0.62, 0.66])
        if (WR() < 0.8) {
          const s = a.c + k * r + WR.s(0.8),
            y = cornY(s) - 0.35,
            lime = WR() < 0.4;
          C.run(sd, lime ? 1 : 2, s, y, WR.r(5, 9), WR.r(0.8, 1.3), WR.r(0.8, 1.1), lime ? 0.35 : 0.6);
          if (!lime) C.run(sd, 0, s, y, WR.r(4, 8), 0.7, 0.6);
          drains.push({ s, y, sd, small: 1 });
        }
      //
      if (WR() < 0.7) {
        const k = (WR() < 0.5 ? -1 : 1) * WR.r(0.55, 0.85),
          s = a.c + k * (r + rt);
        C.run(sd, 1, s, a.cy + Math.sqrt(1 - k * k) * (r + rt) + 0.8, WR.r(4, 7), 1.3, 0.9, 0.35);
      }
      C.blot(sd, 0, a.c + WR.s(4), cornY(a.c) - 1, 6, 2.2, WR.r(0.2, 0.45));
      C.blot(sd, 3, a.c + WR.s(r), gnd(a.c, 3) + 1, 6, 3, 0.3);
    }
  const wxAt = (s, l, Y, extra) => ({
    s,
    l,
    depth: cornY(s) - Y,
    hag: Y - gnd(s, l),
    soot: 0.75,
    lime: 0.12,
    damp: 0,
    grow: 0.05,
    ao: 1,
    ...extra,
  });
  //
  const pil = th * 0.32; //
  for (const a of arches)
    C.part(() => {
      const sA = a.c - V.P / 2,
        sB = a.c + V.P / 2;
      //
      const cols = [];
      const NA = 28;
      cols.push(sA, a.c - a.r - 0.001);
      for (let k = 0; k <= NA; k++) cols.push(a.c - a.r * Math.cos((Math.PI * k) / NA));
      cols.push(a.c + a.r + 0.001, sB);
      const low = (s) =>
        Math.abs(s - a.c) <= a.r + 1e-6
          ? a.cy + Math.sqrt(Math.max(0, a.r * a.r - (s - a.c) ** 2))
          : Math.min(a.cy, springAt(s));
      for (const sd of [1, -1]) {
        const real = sd > 0;
        C.reset({ mat: real ? M.MORT : M.ASH });
        g.grid(cols.length - 1, 4, (i, j) => {
          const s = cols[i],
            Y = lerp(low(s), cornY(s) + 0.05, j / 4);
          return [T.A(s, sd * hw, Y), s, Y, wxAt(s, sd * hw, Y), mul(T.R(s), sd)];
        });
        const f = face({
          u0: sA,
          u1: sB,
          v0: a.cy - 1,
          v1: cornY(sB),
          out: (u) => mul(T.R(u), sd),
          P: (u, v) => T.A(u, sd * hw, v),
          wx: (u, v) => wxAt(u, sd * hw, v, { ao: 0.75 + 0.25 * sstep(0, 1.2, cornY(u) - v) }),
        });
        const keep = (u, v) => v > gnd(u, sd * hw) - 0.8;
        ring(g, f, a.c, a.cy, a.r, a.rt, { R, w: 0.52, d: 0.16, alt: 1.0, keep, tone: 0.66, rough: 0.7 });
        //
        hood(C, a, sd, hw, wxAt);
        if (real) {
          const e = a.r + a.rt + 0.12;
          f.spans = (Y) => {
            const lo = sA + (a.i > 0 ? pil : 0),
              hi = sB - (a.i < V.n - 1 ? pil : 0),
              dy = Y - a.cy;
            if (dy >= e) return [[lo, hi]];
            const x = Math.sqrt(e * e - Math.max(dy, 0) ** 2);
            return [
              [lo, a.c - x],
              [a.c + x, hi],
            ].filter((q) => q[1] - q[0] > 0.1);
          };
          //
          const rows = courseRows(Math.min(a.cy, low(sA), low(sB)), cornY(sB) + 0.3);
          lay(g, f, {
            R,
            rows,
            aspect: [1.4, 2.7],
            depth: [0.05, 0.1],
            fix,
            each: (u, v, hu, hv) => v - hv < cornY(u) - 0.05 && v + hv > gnd(u, hw) - 0.3,
          });
        }
      }
      //
      C.reset({ mat: M.SOFF, tone: 0.45 });
      const NB = 6;
      g.grid(NA, NB, (i, j) => {
        const t = (Math.PI * i) / NA,
          s = a.c - a.r * Math.cos(t),
          Y = a.cy + a.r * Math.sin(t),
          l = lerp(-hw, hw, j / NB);
        const mid = 1 - Math.abs(l) / hw;
        return [
          T.A(s, l, Y),
          l + a.i * 7,
          t * a.r,
          wxAt(s, l, Y, {
            depth: 30,
            soot: 0.2,
            lime: 0.35 + 0.4 * Math.sin(t) * n2(a.i * 3.1, l * 0.5, 4),
            damp: 0.15,
            grow: 0,
            ao: 0.95 - 0.3 * Math.sqrt(mid),
          }),
          T.D(s, Math.cos(t), 0, -Math.sin(t)),
        ];
      });
      //
      const nv = Math.round((Math.PI * (a.r + a.rt / 2)) / 0.52) | 1;
      for (const sd of [1, -1])
        for (let k = 0; k < nv; k++) {
          const t = (Math.PI * (k + 0.5)) / nv,
            cs = -Math.cos(t),
            sn = Math.sin(t),
            s = a.c + a.r * cs,
            Y = a.cy + a.r * sn;
          if (Y < gnd(s, sd * hw) - 0.5) continue;
          const d = k % 2 ? 0.75 : 0.5,
            l = sd * (hw - d / 2);
          const N = T.D(s, -cs, 0, -sn),
            X = T.D(s, sn, 0, -cs),
            Yx = T.R(s);
          g.put('stone', T.A(s, l, Y), mul(X, (Math.PI * a.r) / nv / 2 - 0.012), mul(Yx, d / 2), mul(N, 0.05), {
            ...wxAt(s, l, Y, { depth: 30, soot: 0.1, lime: 0.2 }),
            u: t * a.r,
            v: l,
            tone: 0.6 + R.s(0.1),
            hue: R(),
            kind: K.VOUS,
            rough: 0.5,
            seed: R(),
          });
        }
    });
  //
  const bU = 1 / 36,
    bW = 1 / 30;
  for (const p of piers) {
    if (p.end) {
      abutment(C, V, p, wxAt, fix);
      continue;
    }
    C.part(() => {
      const F = rigid(C, p.s),
        a = th / 2;
      let lo = 1e9,
        hi = -1e9;
      for (const u of [-3, 0, 3])
        for (const w of [-4.5, 0, 4.5]) {
          const y = F.g(u, w);
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
      const H = p.top - lo;
      p.foot = lo;
      p.H = H;
      const grow = (d) => [d * bU, d * bW];
      const plan = chamfer(a, hw, 0.45);
      //
      const imp = p.top;
      //
      const at = (u, w, nn) => (Math.abs(nn[0]) > 0.9 ? C.across(p.side[nn[0] > 0 ? 1 : 0] + w) : { s: p.s + u, l: w });
      const wx = (u, w, Y, nn, hag) => ({
        ...at(u, w, nn),
        soot: 0.55,
        lime: 0.1,
        grow: 0.05 + (nn[1] < -0.5 ? 0.2 : 0),
        depth: imp - Y + 6,
      });
      //
      let g0 = F.g(0, 0),
        gmax = -1e9,
        gmin = 1e9;
      for (const u of [-2.5, 0, 2.5])
        for (const w of [-3.5, 0, 3.5]) {
          const y = F.g(u, w);
          gmax = Math.max(gmax, y);
          gmin = Math.min(gmin, y);
        }
      const footTop = Math.min(imp - 4, clamp(gmax + 1.2, g0 + 2.2, g0 + 4.5));
      const shaftBot = Math.max(lo - 2, footTop - 0.5);
      body(C, F, plan, imp, Math.min(shaftBot, lo - 2.5), {
        grow,
        cap: false,
        wx,
        seed: p.i,
        real: (nn) => nn[1] > -0.5,
        lay: {
          courseAt: (Y) => lerp(0.62, 0.42, sstep(lo, imp, Y)),
          vary: 0.15,
          aspect: [1.3, 2.5],
          depth: [0.06, 0.12],
          quoin: [0.95, 0.6],
          quoinKind: K.ASH,
          fix: (u, Y) => fix(p.s + u, Y),
          rows: undefined,
        },
      });
      //
      const sq = rect(-a, a, -hw, hw);
      band(
        C,
        F,
        sq,
        imp,
        [
          [-0.05, -0.75],
          [0.12, -0.7],
          [0.14, -0.5],
          [0.26, -0.42],
          [0.28, -0.12],
          [0.0, 0.02],
        ],
        { a: { soot: 0.3 } },
      );
      //
      const L = arches[p.i - 1],
        Rr = arches[p.i];
      for (const [A, sg] of [
        [L, -1],
        [Rr, 1],
      ])
        if (A.cy > imp + 0.01) {
          C.reset({ mat: M.ASH });
          const u = sg * a;
          g.poly(
            [F.P(u, -hw, imp), F.P(u, hw, imp), F.P(u, hw, A.cy + 0.02), F.P(u, -hw, A.cy + 0.02)],
            F.D(sg, 0),
            [
              [-hw, imp],
              [hw, imp],
              [hw, A.cy],
              [-hw, A.cy],
            ],
            wxAt(p.s + u, 0, imp, { depth: 30, soot: 0.2 }),
          );
        }
      //
      body(C, F, sq, imp + 0.01, imp - 0.7, { cap: false, mat: M.DRESS });
      //
      for (let y = imp - 9; y > footTop + 3; y -= 9) {
        const pl = offset(plan, ...grow(imp - y));
        band(
          C,
          F,
          pl,
          y,
          [
            [-0.05, -0.6],
            [0.2, -0.55],
            [0.24, -0.25],
            [0.0, 0.15],
          ],
          { a: { soot: 0.25, grow: 0.15 } },
        );
      }
      footing(C, V, p, F, { a, hw, imp, grow, footTop, lo: Math.min(lo, gmin), at, R });
      //
      for (const sd of [1, -1]) {
        const y1 = cornY(p.s) + 0.02,
          pr = 0.32;
        const pl =
          sd > 0
            ? [
                [pil, hw - 0.1],
                [pil, hw + pr - 0.12],
                [pil - 0.12, hw + pr],
                [-pil + 0.12, hw + pr],
                [-pil, hw + pr - 0.12],
                [-pil, hw - 0.1],
              ]
            : [
                [-pil, -hw + 0.1],
                [-pil, -hw - pr],
                [pil, -hw - pr],
                [pil, -hw + 0.1],
              ];
        body(C, F, pl, y1, imp - 0.05, {
          cap: false,
          skip: (i, nn) => nn[1] * sd < -0.5,
          seed: 90 + p.i,
          real: (nn, L) => sd > 0 && L > 0.5,
          wx: (u, w, Y) => ({ soot: 0.8, lime: 0.05, depth: y1 - Y, hag: 30, ao: 0.8 + 0.2 * sstep(0, 1, y1 - Y) }),
          lay: {
            course: 0.46,
            vary: 0.1,
            aspect: [1.2, 2.2],
            depth: [0.05, 0.09],
            quoin: [0.8, 0.5],
            quoinKind: K.ASH,
            tone: () => 0.05,
            fit: true,
          },
          clipGround: false,
        });
        band(
          C,
          F,
          pl,
          imp,
          [
            [0, -0.75],
            [0.12, -0.7],
            [0.14, -0.5],
            [0.26, -0.42],
            [0.28, -0.12],
            [0, 0.02],
          ],
          { skip: (i, nn) => nn[1] * sd < -0.5 },
        );
      }
    });
  }
  //
  const e0 = V.s0 - 3,
    e1 = V.s1 + 3;
  V.deck = [e0, e1];
  const refuges = piers.filter((p) => !p.end).map((p, k) => ({ s: p.s, sd: k % 2 ? -1 : 1, p }));
  //
  const close = C.views
    .filter((v) => v.shot === 1 || (C.T && Math.abs(v.p[1] - T.rail(v.front)) < 2))
    .map((v) => v.front);
  V.close = close.length ? [Math.min(...close) - 22, Math.max(...close) + 8] : [0, 0];
  for (const f of refuges) if (f.sd > 0 && f.s > V.close[0] && f.s < V.close[1]) f.sd = -1;
  V.refuges = refuges;
  const RW = 1.5,
    RD = 1.0; //
  for (let s = e0; s < e1; s += 20)
    C.part(() => {
      const t = Math.min(e1, s + 20);
      //
      C.reset({ mat: M.EARTH });
      g.grid(10, 2, (i, j) => {
        const q = lerp(s, t, i / 10),
          l = lerp(-V.kerb - 0.05, V.kerb + 0.05, j / 2);
        return [T.P(q, l, V.bed - 0.02), q, l, { s: q, l, soot: 0, lime: 0.9, damp: 0.5, grow: 0 }, UP];
      });
      for (const sd of [1, -1]) {
        const wx = (q, l, p, k) => ({ depth: 0.3 + k * 0.1, hag: 30, soot: 0.45, grow: 0.08, ao: k < 2 ? 0.7 : 1 });
        //
        C.reset({ mat: M.DRESS, aux: 1.25, tone: 0.6 });
        const o = dh + 0.2;
        sweep(
          C,
          s,
          t,
          sd,
          [
            [hw - 0.05, CORN - 0.12],
            [hw + 0.1, CORN - 0.08],
            [hw + 0.12, CORN + 0.1],
            [hw + 0.22, CORN + 0.16],
            [hw + 0.24, CORN + 0.3],
            [o - 0.04, CORN + 0.34],
            [o, CORN + 0.38],
            [o, -0.36],
            [o - 0.05, -0.32],
            [V.kerb, -0.32],
          ],
          { wx, step: 2 },
        );
        //
        for (let q = Math.ceil(s / 1.25) * 1.25; q < t; q += 1.25) {
          if (refuges.some((f) => f.sd === sd && Math.abs(f.s - q) < RW + 0.3)) continue;
          if (gnd(q, sd * hw) > cornY(q) - 0.3) continue;
          const c = T.P(q, sd * (hw + 0.2), CORN + 0.12),
            Hh = T.H(q),
            Rr = mul(T.R(q), sd);
          g.box(c, mul(Hh, 0.16), [0, 0.2, 0], mul(Rr, 0.24), {
            s: q,
            l: sd * hw,
            tone: 0.5 + h2(q * 4, sd) * 0.2,
            aux: 50,
            ao: 0.85,
            soot: 0.4,
          });
          g.box(T.P(q, sd * (hw + 0.1), CORN - 0.2), mul(Hh, 0.13), [0, 0.13, 0], mul(Rr, 0.14), { ao: 0.75 });
        }
        //
        C.reset({ mat: M.MORT });
        sweep(
          C,
          s,
          t,
          sd,
          [
            [dh - 0.02, -0.34],
            [dh - 0.02, V.top - 0.05],
            [V.kerb + 0.04, V.top - 0.05],
            [V.kerb + 0.04, V.bed - 0.05],
          ],
          { wx },
        );
      }
    });
  for (const sd of [1, -1]) {
    const open = (q) => refuges.some((f) => f.sd === sd && Math.abs(f.s - q) < RW - 0.1);
    for (let q = e0; q < e1 - 0.2;) {
      let l = R.r(0.9, 1.5);
      if (e1 - q - l < 0.5) l = e1 - q;
      const c = q + l / 2;
      q += l;
      if (open(c)) continue;
      const Hh = nrm(sub(T.P(c + 0.5, sd * dh, 0), T.P(c - 0.5, sd * dh, 0))),
        Rr = mul(T.R(c), sd);
      const at = {
        s: c,
        l: sd * dh,
        depth: 0.2,
        hag: 30,
        soot: 0.35,
        grow: 0.1,
        tone: 0.55 + R.s(0.15),
        hue: R(),
        kind: K.DRESS,
        rough: 0.6,
        seed: R(),
        u: c,
        v: 0,
      };
      const hgt = V.top + 0.33,
        mid = (V.top - 0.33) / 2,
        wd = dh - V.kerb;
      //
      g.put('stone', T.P(c, sd * (dh - 0.03), mid), mul(Hh, l / 2 - 0.01), [0, hgt / 2, 0], mul(Rr, 0.07), at);
      g.put(
        'stone',
        T.P(c, sd * (V.kerb + wd / 2 + 0.02), V.top - 0.06),
        mul(Hh, l / 2 - 0.01),
        mul(Rr, wd / 2 + 0.01),
        [0, 0.07, 0],
        { ...at, soot: 0.2, grow: 0.15 },
      );
      g.put(
        'stone',
        T.P(c, sd * (V.kerb + 0.05), (V.top + V.bed) / 2 - 0.03),
        mul(Hh, l / 2 - 0.01),
        [0, (V.top - V.bed) / 2, 0],
        mul(Rr, -0.07),
        { ...at, soot: 0.6, ao: 0.8 },
      );
    }
  }
  //
  for (const f of refuges) C.part(() => refuge(C, V, f, RW, RD, CORN, wxAt));
  //
  C.part(() => railing(C, V, -1, e0 + 1, e1 - 1, RW, RD), false);
  //
  C.part(() => {
    for (const d of drains) {
      const Rr = mul(T.R(d.s), d.sd),
        p = T.A(d.s, d.sd * (hw + (d.small ? 0 : 0.0)), d.y);
      if (!d.small) continue;
      C.reset({ mat: M.IRON, s: d.s, l: d.sd * hw, tone: 0.8 });
      g.tube(mad(p, Rr, -0.1), mad(mad(p, Rr, 0.4), UP, -0.06), 0.07, 0.07, 8);
    }
    for (const d of drains)
      if (!d.small) {
        //
        const s = d.s + Math.sign(d.s - piers[Math.round((d.s - V.a0) / V.P)].s) * 0.0;
        const Rr = mul(T.R(s), d.sd),
          Hh = T.H(s);
        C.reset({ mat: M.DRESS, s, l: d.sd * hw, aux: 50, tone: 0.55, damp: 0.5, lime: 0.6 });
        g.box(T.A(s, d.sd * (hw + 0.5), d.y + 0.05), mul(Hh, 0.18), [0, 0.13, 0], mul(Rr, 0.3));
        C.reset({ mat: M.HOLE, s, l: d.sd * hw });
        g.box(T.A(s, d.sd * (hw + 0.805), d.y + 0.07), mul(Hh, 0.1), [0, 0.07, 0], mul(Rr, 0.01));
      }
  }, false);
  //
  growth(C, V, cornY, intr, extr);
  C.info.viaduct = {
    spans: V.n,
    pitch: +V.P.toFixed(2),
    clear: +(2 * r).toFixed(2),
    piers: piers.filter((p) => !p.end).map((p) => [+p.s.toFixed(1), +(p.H || 0).toFixed(1)]),
    footings: piers
      .filter((p) => p.footing)
      .map((p) => ({
        s: +p.s.toFixed(1),
        half: [+p.footing[0].toFixed(2), +p.footing[1].toFixed(2)],
        top: +p.footing[2].toFixed(2),
      })),
  };
}

/*                       */
function courseRows(y0, y1) {
  const rows = [];
  let y = 20,
    k = 0;
  while (y > y0) {
    const h = 0.44 * (0.82 + 0.36 * h2(k, 7, 1));
    if (y - h < y1) rows.push([y - h, y]);
    y -= h;
    k++;
  }
  return rows;
}

function hood(C, a, sd, hw, wxAt) {
  const { g, T } = C,
    e = a.r + a.rt + 0.02,
    N = 32;
  const prof = [
    [-0.02, 0.0],
    [0.0, 0.2],
    [0.1, 0.24],
    [0.2, 0.2],
    [0.26, 0.0],
  ];
  C.reset({ mat: M.DRESS, aux: 0.8, tone: 0.62 });
  for (let k = 0; k + 1 < prof.length; k++)
    g.grid(N, 1, (i, j) => {
      const t = (Math.PI * i) / N,
        [dr, dl] = prof[k + j],
        rr = e + dr,
        s = a.c + rr * Math.cos(t),
        Y = a.cy + rr * Math.sin(t);
      const [r0, l0] = prof[k],
        [r1, l1] = prof[k + 1],
        nr = l1 - l0,
        nl = -(r1 - r0);
      return [
        T.A(s, sd * (hw + dl), Y),
        t * e,
        k * 0.15,
        wxAt(s, sd * hw, Y, { soot: 0.4, grow: 0.12 }),
        nrm(T.D(s, Math.cos(t) * -nr, sd * -nl, Math.sin(t) * -nr)),
      ];
    });
}

/* 
                                                                                                              
                                                                                                     
 */
function footing(C, V, p, F, { a, hw, imp, grow, footTop, lo, at, R }) {
  const { g } = C;
  const [gu, gw] = grow(imp - footTop),
    A1 = a + gu,
    B1 = hw + gw;
  const wet = Number.isFinite(C.PLAN.crossing?.s) ? 1 - sstep(8, 26, Math.abs(p.s - C.PLAN.crossing.s)) : 0.3;
  const wx = (u, w, Y, nn, hag) => ({ ...at(u, w, nn), soot: 0.1, damp: 0.15 + 0.25 * wet, grow: 0.15, depth: 30 });
  const bot = lo - 4;
  //
  const A2 = A1 + 0.4,
    B2 = B1 + 0.45,
    pl = chamfer(A2, B2, 0.3);
  body(C, F, pl, footTop, bot, {
    batter: 1 / 16,
    cap: false,
    wx,
    row: 1.5,
    tone: 0.45,
    seed: 50 + p.i,
    real: (nn, L) => nn[1] > -0.3 && L > 0.4,
    layTop: 0.3,
    lay: {
      course: 0.66,
      vary: 0.12,
      aspect: [1.3, 2.3],
      depth: [0.08, 0.14],
      quoin: [1.1, 0.7],
      quoinKind: K.ASH,
      tone: () => -0.08,
    },
  });
  band(
    C,
    F,
    pl,
    footTop,
    [
      [0.0, -0.36],
      [0.14, -0.3],
      [0.16, -0.04],
      [0.1, 0.04],
      [-0.6, 0.55],
    ],
    { tone: 0.5, a: { damp: 0.15, grow: 0.2, depth: 2, soot: 0.3 }, wx: (u, w, Y, nn) => at(u, w, nn) },
  );
  //
  const y2 = footTop - 3.2,
    e2 = 3.2 / 16,
    A3 = A2 + e2 + 0.45,
    B3 = B2 + e2 + 0.5;
  if (y2 > lo + 0.5) {
    const p3 = chamfer(A3, B3, 0.3);
    body(C, F, p3, y2, bot, {
      batter: 1 / 12,
      cap: false,
      wx,
      row: 1.5,
      tone: 0.4,
      seed: 60 + p.i,
      real: (nn, L) => nn[1] > -0.3 && L > 0.4,
      layTop: 0.3,
      lay: {
        course: 0.66,
        vary: 0.12,
        aspect: [1.3, 2.3],
        depth: [0.08, 0.14],
        quoin: [1.1, 0.7],
        quoinKind: K.ASH,
        tone: () => -0.08,
      },
    });
    band(
      C,
      F,
      p3,
      y2,
      [
        [0.0, -0.34],
        [0.14, -0.28],
        [0.15, -0.04],
        [0.08, 0.04],
        [-0.65, 0.5],
      ],
      { tone: 0.45, a: { damp: 0.4, grow: 0.35, depth: 4 }, wx: (u, w, Y, nn) => at(u, w, nn) },
    );
  }
  //
  const NA = 40,
    NR = 7,
    reach = 4.5 - 1.5 * wet;
  const ring = (t, d) => {
    const c = Math.cos(t),
      s = Math.sin(t),
      k = 1 / Math.max(Math.abs(c) / A2, Math.abs(s) / B2);
    const sq = [c * k, s * k],
      rd = [c * (A2 + 0.6), s * (B2 + 0.6)],
      m = clamp(d / reach);
    return [lerp(sq[0], rd[0], m) + c * d, lerp(sq[1], rd[1], m) + s * d];
  };
  const bank = (t, d) => {
    const [u, w] = ring(t, d),
      q = clamp(d / reach),
      nz = f2(u * 0.35 + p.i * 9, w * 0.35, 401);
    const hgt = (1.0 + 0.9 * n2(t * 1.3, p.i, 402)) * (1 - 0.4 * wet) * (1 - q) ** 1.6;
    return [u, w, F.g(u, w) + hgt + nz * 0.5 * (1 - q) - 0.5 * sstep(0.6, 1, q)];
  };
  //
  let onR = 0;
  for (let k = 0; k < 12; k++) if (C.onRock(p.s + 5 * Math.cos(k * 0.524), 6 * Math.sin(k * 0.524))) onR++;
  const bare = onR >= 4;
  C.reset({ mat: M.EARTH });
  if (!bare)
    g.grid(NA, NR, (i, j) => {
      const t = ((i % NA) / NA) * 6.2832,
        d = lerp(-0.3, reach, (j / NR) ** 1.2),
        [u, w, y] = bank(t, d),
        q = clamp(d / reach);
      const patch = n2(u * 0.3 + p.i * 5, w * 0.3, 403);
      return [
        F.P(u, w, y),
        u + p.s,
        w,
        {
          s: p.s + u,
          l: w,
          soot: clamp(0.75 - wet * 0.6 + (patch - 0.5)),
          lime: clamp(0.35 + wet * 0.6 + (0.5 - patch)),
          damp: 0.2 + 0.3 * wet,
          grow: 0,
          ao: 0.75 + 0.25 * q,
        },
      ];
    });
  //
  const nR = Math.round(40 + 30 * wet);
  for (let k = 0; k < nR; k++) {
    const t = R() * 6.283,
      d = R() ** 1.4 * (reach + 1.5),
      rr = (0.25 + 0.9 * R() ** 2) * (1.15 - 0.5 * clamp(d / reach));
    if (n2(t * 1.5, p.i * 3, 404) < 0.35 - wet * 0.3) continue;
    const [u, w, y] = bank(t, d + 0.3);
    C.rock(F.P(u, w, Math.max(y, F.g(u, w)) - rr * 0.15), rr, {
      s: p.s,
      grow: 0.35 * (1 - wet * 0.6),
      damp: 0.2 + 0.5 * wet,
      tilt: 0.5,
      skip: bare,
    });
  }
  for (let k = 0; k < 26; k++) {
    const t = R() * 6.283,
      d = R.r(0.2, reach),
      [u, w, y] = bank(t, d);
    if (n2(u * 0.3 + p.i * 5, w * 0.3, 403) < 0.4 + wet * 0.25) continue;
    const big = R() < 0.35;
    C.plant(big ? 'shrub' : R() < 0.5 ? 'fern' : 'grass', F.P(u, w, y - 0.15), big ? R.r(1.0, 2.0) : R.r(0.6, 1.1), {
      s: p.s,
      dry: R.r(0.1, 0.7),
      skip: bare,
    });
  }
  //
  for (let k = 0; k < 8; k++) {
    const t = R() * 6.283,
      [u, w] = ring(t, -0.15);
    if (F.g(u, w) < footTop)
      C.plant(R() < 0.4 ? 'fern' : 'grass', F.P(u, w, footTop + 0.15), R.r(0.4, 0.8), { s: p.s, dry: R.r(0.2, 0.8) });
  }
  C.foot(p.s, 0, A2 + 1.5, B2 + 1.5);
  p.footing = [A2, B2, footTop];
}

function refuge(C, V, f, RW, RD, CORN, wxAt) {
  const { g, T } = C,
    R = C.R,
    { s, sd } = f,
    F = rigid(C, s),
    y = T.rail(s),
    hw = V.hw,
    o = V.dh + 0.2 + RD;
  const W = (w) => sd * w;
  const plan = (d, e = 0) => {
    const p = [
      [RW + e, W(hw - 0.2)],
      [RW + e, W(d - 0.5)],
      [RW + e - 0.5, W(d)],
      [-RW - e + 0.5, W(d)],
      [-RW - e, W(d - 0.5)],
      [-RW - e, W(hw - 0.2)],
    ];
    return p;
  };
  const skip = (i, nn) => nn[1] * sd < -0.5;
  //
  const steps = 5;
  for (let k = 0; k < steps; k++) {
    const d = lerp(hw + 0.55, o - 0.1, k / (steps - 1)),
      y1 = y + CORN + 0.3 - (steps - 1 - k) * 0.42;
    const pl = plan(d, -0.12 * (steps - 1 - k));
    body(C, F, pl, y1, y1 - 0.44, {
      skip,
      cap: false,
      mat: M.ASH,
      tone: 0.55,
      wx: () => ({ soot: 0.5, depth: 1 + (steps - k) * 0.4, hag: 30, ao: 0.8 }),
      real: (nn) => sd > 0,
      seed: 300 + k + s,
      lay: { rows: [[y1 - 0.43, y1 - 0.01]], depth: [0.04, 0.07], aspect: [1.5, 2.5] },
      clipGround: false,
    });
    C.reset({ mat: M.DRESS, aux: 1, s, l: W(d), ao: 0.5 });
    g.poly(
      pl.map((q) => F.P(q[0], q[1], y1 - 0.44)),
      [0, -1, 0],
    );
  }
  //
  const top = y + V.top - 0.12;
  body(C, F, plan(o, 0.08), top, y + CORN + 0.28, {
    skip,
    mat: M.DRESS,
    tone: 0.6,
    wx: () => ({ soot: 0.4, depth: 0.3, hag: 30 }),
    capA: { grow: 0.2, soot: 0.3 },
  });
  //
  const ph = sd > 0 ? 0.75 : 0.95,
    pl = plan(o - 0.02, 0.0);
  for (let i = 0; i + 1 < pl.length; i++) {
    const A = pl[i],
      B = pl[i + 1];
    let a = [A[0], A[1]],
      b = [B[0], B[1]];
    if (i === 0) a = [A[0], W(V.dh - 0.1)];
    if (i === pl.length - 2) b = [B[0], W(V.dh - 0.1)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.1) continue;
    const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    let nn = [d[1], -d[0]];
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (nn[0] * m[0] + nn[1] * (m[1] - W(hw)) < 0) nn = [-nn[0], -nn[1]];
    const c = [m[0] - nn[0] * 0.16, m[1] - nn[1] * 0.16];
    C.reset({ mat: M.ASH, s: s + c[0], l: c[1], soot: 0.4, depth: 0.5, hag: 30, tone: 0.55 });
    g.box(
      F.P(c[0], c[1], top + ph / 2 - 0.08),
      mul(F.D(d[0], d[1]), L / 2 + 0.02),
      [0, ph / 2 - 0.08, 0],
      mul(F.D(nn[0], nn[1]), 0.15),
    );
    //
    const n = Math.max(1, Math.round(L / 0.9));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n,
        q = [lerp(a[0], b[0], t) - nn[0] * 0.16, lerp(a[1], b[1], t) - nn[1] * 0.16];
      const at = {
        s: s + q[0],
        l: q[1],
        depth: 0.1,
        hag: 30,
        soot: 0.3,
        grow: 0.15,
        tone: 0.6 + R.s(0.12),
        hue: R(),
        kind: K.DRESS,
        rough: 0.6,
        seed: R(),
      };
      g.put(
        'stone',
        F.P(q[0], q[1], top + ph - 0.16),
        mul(F.D(d[0], d[1]), L / n / 2 + 0.03),
        mul(F.D(nn[0], nn[1]), 0.21),
        [0, 0.16, 0],
        at,
      );
      for (let r2 = 0; r2 < 2; r2++) {
        const hh = (ph - 0.16) / 4;
        g.put(
          'stone',
          F.P(q[0] + nn[0] * 0.14, q[1] + nn[1] * 0.14, top + hh * (1 + 2 * r2)),
          mul(F.D(d[0], d[1]), L / n / 2 - 0.01),
          [0, hh - 0.01, 0],
          mul(F.D(nn[0], nn[1]), 0.06),
          { ...at, kind: K.ASH, tone: 0.5 + R.s(0.15), seed: R(), rough: 1 },
        );
      }
    }
  }
  //
  C.s = s;
  const k = Math.round(s) & 1;
  C.barrel?.(F.P(-0.6, W(o - 0.75), top), 0.3, 0.85);
  if (k) C.barrel?.(F.P(0.15, W(o - 0.7), top), 0.26, 0.7);
  else C.crate?.(F.P(0.5, W(o - 0.7), top), F.H, 0.45, 0.3, 0.5);
  C.anchor('ascentRefuge' + f.p.i, F.P(0, W(o - 0.6), top));
}

function railing(C, V, sd, s0, s1, RW, RD) {
  const { g, T } = C,
    l = sd * (V.dh - 0.2),
    y0 = V.top,
    h = 1.0;
  C.reset({ mat: M.IRON, tone: 0.55 });
  const gaps = V.refuges
    .filter((f) => f.sd === sd)
    .map((f) => [f.s - RW, f.s + RW])
    .sort((a, b) => a[0] - b[0]);
  let a = s0;
  const runs = [];
  for (const [p, q] of gaps) {
    runs.push([a, p]);
    a = q;
  }
  runs.push([a, s1]);
  for (const [p, q] of runs) {
    const n = Math.max(1, Math.round((q - p) / 2.2));
    for (let i = 0; i <= n; i++) {
      const s = lerp(p, q, i / n);
      g.set({ s, l });
      g.bar(T.P(s, l, y0 - 0.05), T.P(s, l, y0 + h + 0.05), 0.035, 0.035, T.H(s));
      if (i < n) {
        const t = lerp(p, q, (i + 1) / n);
        for (const [y, w] of [
          [h, 0.035],
          [h * 0.55, 0.022],
        ])
          g.bar(T.P(s, l, y0 + y), T.P(t, l, y0 + y), w, w, UP, null, false);
        for (let k = 1; k < 4; k++) {
          const m = lerp(s, t, k / 4);
          g.bar(T.P(m, l, y0), T.P(m, l, y0 + h), 0.014, 0.014, T.H(m), null, false);
        }
      }
    }
  }
}

function abutment(C, V, p, wxAt, fix) {
  const { g, T } = C,
    R = C.R,
    d = p.end,
    { hw, th } = V;
  //
  C.part(() => {
    const F = rigid(C, p.s),
      front = (-d * th) / 2,
      rail = T.rail(p.s);
    const endS = d < 0 ? V.s0 : V.s1,
      back = Math.abs(endS - p.s) + 3.5;
    const y1 = rail - 0.95 + 0.1;
    let lo = 1e9;
    for (let u = 0; u <= back; u += 1) for (const w of [-3.5, 0, 3.5]) lo = Math.min(lo, F.g(front + d * u, w));
    lo = Math.max(lo, rail - 30) - 2.5;
    const u0 = Math.min(front, front + d * back),
      u1 = Math.max(front, front + d * back);
    const W2 = hw + 0.35;
    const plan = rect(u0, u1, -W2, W2);
    //
    const an = C.annex(16, p.s),
      H = y1 - lo;
    C.curtain(1, 0, an - 7, an + 7, () => y1, 3, 0.7, an);
    C.run(1, 2, an + R.s(1.5), Math.min(y1, p.top), H, 1.8, 0.9);
    C.run(1, 1, an + R.s(2), Math.min(y1, p.top) - 1, 7, 1.1, 0.9);
    for (const sd of [1, -1]) {
      C.run(sd, 2, p.s + front + d * 2, y1, H, 1.6, 0.8);
      C.run(sd, 1, p.s + front + d * 3.5, y1 - 1, 6, 1, 0.8);
      C.run(sd, 3, p.s + front + d * 1.5, y1, 5, 1.3, 0.6);
    }
    const wx = (u, w, Y, nn, hag) => ({
      ...(Math.abs(nn[0]) > 0.7 ? C.across(an + w) : {}),
      soot: 0.7,
      lime: 0.12,
      grow: 0.15,
      depth: y1 - Y,
    });
    body(C, F, plan, y1, lo, {
      grow: (q) => [q / 14, q / 10],
      cap: false,
      wx,
      seed: 70 + p.i,
      skip: (i, nn) => nn[0] * d > 0.5,
      real: (nn) => nn[1] > -0.5,
      lay: { course: 0.52, vary: 0.15, depth: [0.07, 0.13], quoin: [1.1, 0.7], quoinKind: K.ASH, aspect: [1.3, 2.4] },
    });
    //
    const gf = F.g(front, 0),
      ft = Math.min(p.top - 2, gf + 2.5);
    if (ft > lo + 3) {
      const fp = offset(plan, (y1 - ft) / 14 + 0.4, (y1 - ft) / 10 + 0.4),
        sk = (i, nn) => nn[0] * d > 0.5;
      body(C, F, fp, ft, lo - 1, {
        batter: 1 / 10,
        cap: false,
        wx: (u, w, Y, nn, hag) => ({ ...wx(u, w, Y, nn, hag), damp: 0.25, grow: 0.25 }),
        skip: sk,
        seed: 75 + p.i,
        real: (nn) => nn[1] > -0.5,
        layTop: 0.3,
        tone: 0.42,
        lay: {
          course: 0.66,
          vary: 0.12,
          depth: [0.08, 0.14],
          quoin: [1.2, 0.8],
          quoinKind: K.ASH,
          aspect: [1.3, 2.3],
          tone: () => -0.08,
        },
      });
      band(
        C,
        F,
        fp,
        ft,
        [
          [0.0, -0.34],
          [0.14, -0.28],
          [0.15, -0.03],
          [-0.55, 0.55],
        ],
        { skip: sk, tone: 0.5, a: { grow: 0.3, damp: 0.3 } },
      );
    }
    //
    band(
      C,
      F,
      plan,
      y1 - 0.05,
      [
        [0, -0.3],
        [0.12, -0.25],
        [0.14, -0.05],
        [-0.5, 0.1],
      ],
      { skip: (i, nn) => nn[0] * d > 0.5 },
    );
    //
    if (p.top > F.g(front, 0) - 0.5)
      band(
        C,
        F,
        offset(plan, (y1 - p.top) / 14, (y1 - p.top) / 10),
        p.top,
        [
          [-0.05, -0.6],
          [0.22, -0.5],
          [0.26, -0.15],
          [0, 0.05],
        ],
        { skip: (i, nn) => nn[0] * d > 0.5 },
      );
    //
    for (const sd of [1, -1]) {
      const bu = front + d * 1.2,
        gb = F.g(bu, sd * (W2 + 1.5));
      if (y1 - gb < 4) continue;
      const bt = Math.min(y1 - 2.5, Math.max(p.top + 1, gb + 3));
      const bp = rect(bu - 0.9, bu + 0.9, Math.min(sd * W2, sd * (W2 + 1.0)), Math.max(sd * W2, sd * (W2 + 1.0)));
      body(C, F, bp, bt, Math.min(gb, lo) - 1, {
        batter: 1 / 8,
        cap: false,
        wx,
        seed: 80 + p.i,
        real: (nn) => sd > 0 && nn[1] > -0.5,
        skip: (i, nn) => nn[1] * sd < -0.5,
        lay: { course: 0.55, depth: [0.08, 0.14] },
      });
      band(
        C,
        F,
        bp,
        bt,
        [
          [0.05, -0.1],
          [0.08, 0.1],
          [-0.9, 1.3],
        ],
        { skip: (i, nn) => nn[1] * sd < -0.5 },
      );
    }
    //
    //
    const skip = d > 0;
    for (let k = 0; k < 40; k++) {
      const sd = k % 3 ? 1 : -1,
        u = front + d * R.r(-2, back),
        dep = y1 - F.g(u, sd * 4),
        w = sd * (W2 + dep / 10 + R.r(0, 2.5)),
        rr = 0.3 + 1.0 * R() ** 2;
      const y = F.g(u, w);
      if (y > rail - 1.5) continue;
      C.rock(F.P(u, w, y), rr, { s: p.s + u, grow: 0.45, skip });
    }
    for (let k = 0; k < 14; k++) {
      const w = R.s(4),
        u = front - d * R.r(0.5, 3),
        y = F.g(u, w),
        rr = 0.3 + 0.8 * R() ** 2;
      C.rock(F.P(u, w, y), rr, { s: p.s + u, grow: 0.4, skip });
    }
    C.foot(p.s + (u0 + u1) / 2, 0, back / 2 + 0.5, W2 + 1);
    p.foot = lo;
  });
}

function growth(C, V, cornY, intr, extr) {
  const { T } = C,
    R = C.seed('vgrow'),
    { hw } = V;
  const out = (s, sd, k = 0.8) => add(mul(T.R(s), sd * k), [0, 1, 0]);
  for (let i = 0; i < 900; i++) {
    const s = R.r(V.s0, V.s1),
      sd = R() < 0.8 ? 1 : -1,
      gy = C.gA(s, sd * (hw + 0.5)),
      top = cornY(s) - 0.4;
    const patch = n2(s * 0.15, sd * 3, 61);
    const y = R() < 0.6 ? gy + R() ** 2 * 6 : R.r(gy, top);
    if (y > top || R() > patch * 1.3 - 0.25) continue;
    const a = V.arches.find((a) => Math.abs(s - a.c) < a.r + a.rt + 0.3);
    if (a && y < extr(s) + 0.2 && y < a.cy + a.r + a.rt + 0.3) continue;
    let l = hw + 0.08;
    const p = V.piers.reduce((b, p) => (Math.abs(p.s - s) < Math.abs(b.s - s) ? p : b));
    if (p.end) l = hw + 0.35 + (top - y) / 10 + 0.1;
    else if (y < p.top) {
      if (p.footing && y < p.footing[2] + 0.6) continue;
      l = hw + (p.top - y) / 30 + 0.1;
    } else if (Math.abs(s - p.s) < V.th * 0.32) l = hw + 0.4;
    const big = R() < 0.12;
    C.plant(big ? 'shrub' : R() < 0.5 ? 'fern' : 'grass', T.A(s, sd * l, y), big ? R.r(0.6, 1.2) : R.r(0.3, 0.65), {
      up: out(s, sd),
      s,
      dry: R.r(0.2, 1),
    });
  }
  //
  for (let s = V.s0; s < V.s1; s += R.r(0.5, 3)) {
    if (n2(s * 0.2, 1, 62) < 0.5) continue;
    const sd = R() < 0.75 ? 1 : -1;
    C.plant('grass', T.P(s, sd * (V.dh + 0.12), -0.34), R.r(0.18, 0.35), { up: out(s, sd, 0.6), s, dry: R.r(0.5, 1) });
  }
  for (const p of V.piers)
    if (!p.end)
      for (let k = 0; k < 6; k++) {
        const u = R.s(V.th / 2);
        C.plant(R() < 0.3 ? 'fern' : 'grass', T.A(p.s + u, hw + 0.3, p.top - 0.05), R.r(0.3, 0.6), {
          up: out(p.s, 1, 0.7),
          s: p.s,
        });
      }
  //
  for (const [s0, d] of [
    [V.a0, 1],
    [V.a1, -1],
  ])
    for (let k = 0; k < 5; k++) {
      const s = s0 + d * R.r(-2, 5);
      C.plant('creep', T.A(s, hw + 0.2, cornY(s) - 0.2), R.r(1.5, 3), { out: T.R(s), s, dry: R.r(0.2, 0.8) });
    }
}
