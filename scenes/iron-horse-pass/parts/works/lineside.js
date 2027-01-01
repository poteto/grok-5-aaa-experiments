//
import * as L from '../../layout.js';
import { IN } from './eng.js';
import { TIE_TOP, RAIL_C, RAIL_H, PLATE, RAIL_HALF, RAIL_HALF_MID, DROP, BALLAST_HALF } from './dims.js';
import { CROSS, POLES, SLIP, STANDS, HERO_TREES, PORTALS, clear, sight, camDist, seenPx } from './site.js';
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
  sstep,
  rng,
  noise1,
  UP,
} from './kit.js';
import { railRun, PITCH, ballastY, chunkKey } from './track.js';
import { prism, emitGrid } from './masonry.js';
import { earthworks } from './earth.js';
import { shelfReserve, shelfWorks } from './ascent/index.js';

const opt = (s, o) => ({ s, lineside: true, flex: null, ...o });

export function buildLineside(W, E, line, opts) {
  const site = W.site,
    R = rng(2718);
  const X = { W, site, R, E, line, used: [], poles: [], info: {}, ref: !!opts.ref };
  X.g = (s, l) => site.g(s, l) - site.rail(s) + DROP;
  X.at = (s, l, dy = 0) => {
    const p = site.P(s, l, 0);
    p[1] = site.gh(p[0], p[2]) + dy;
    return p;
  };
  X.open = (s) => s > line[0] + 5 && s < line[1] - 5 && (s < CROSS.s0 - 9 || s > CROSS.s1 + 9);
  X.free = (s, l, r) => X.used.every((u) => Math.hypot(u[0] - s, u[1] - l) > r + u[2]);
  X.take = (s, l, r) => X.used.push([s, l, r]);
  X.foot = (c, U, V, hu, hv, k = 1) => W.foot.push({ c, U, V, hu, hv, k });
  for (const t of HERO_TREES) X.take(t.s, t.lat, 2.5);
  if (E.hutSpot) X.take(E.hutSpot.s, E.hutSpot.l, E.hutSpot.r);
  for (const t of STANDS) X.take(t.s, t.lat, (t.radius || 4) + 3);
  W.flex = null;
  X.timber = (s, a, b, w, d, hint = UP, o) =>
    W.beam(
      a,
      b,
      w,
      d,
      hint,
      opt(s, { cl: CL.MAIN, age: R.r(0.7, 1), wear: R.r(0.4, 0.9), warp: 0.4, gnd: site.gh(a[0], a[2]), ...o }),
    );
  X.rock = (s, p, r, o) => {
    const ax = nrm([R.s(0.6), 1, R.s(0.6)]);
    W.part(
      r > 0.2 ? SHAPE.CHUNK : SHAPE.LUMP,
      MAT.ROCK,
      mad(p, ax, -r * 0.4),
      ax,
      [R.s(0.8), 0.2, 1.1],
      r * R.r(0.9, 1.3),
      r,
      r * R.r(0.9, 1.4),
      opt(s, { cl: r > 0.4 ? CL.MAIN : CL.MID, gnd: p[1] - 0.4, tone: R.r(0.8, 1.1), ...o }),
    );
  };
  X.range = (s, l, a, b = a) => {
    let lo = 1e9,
      hi = -1e9;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const g = site.g(s + i * a, l + j * b);
        lo = Math.min(lo, g);
        hi = Math.max(hi, g);
      }
    return { lo, hi, d: hi - lo };
  };
  shelfReserve(X);
  siding(X);
  hut(X);
  for (const [a, b] of opts.taken || []) for (let s = a; s <= b; s += 4) X.take(s, 0, 9);
  earthworks(X);
  telegraph(X);
  spares(X);
  shelfWorks(X);
  return { skipTie: X.skipTie, info: X.info };
}

//
function siding(X) {
  const { W, site, R } = X,
    rows = L.SIDING;
  if (!Array.isArray(rows) || rows.length < 2) return;
  //
  let K = rows
    .map((r) => L.trackProject(r[1], r[3]))
    .sort((a, b) => a[0] - b[0])
    .filter((k) => k[0] > X.line[0] - 30 && k[0] < X.line[1] + 30);
  if (K.length < 2) return;
  const sd = Math.sign(K.reduce((a, k) => a + k[1], 0)) || -1;
  const fwd = Math.abs(K[K.length - 1][1]) < Math.abs(K[0][1]); //
  if (!fwd)
    K = K.slice()
      .reverse()
      .map((k) => [-k[0], k[1]]);
  const sg = fwd ? 1 : -1,
    u2s = (u) => u * sg;
  const sMin = sg > 0 ? X.line[0] : -X.line[1];
  const raw = (u) => {
    let i = 0;
    while (i < K.length - 2 && K[i + 1][0] < u) i++;
    const a = K[i],
      b = K[i + 1];
    return lerp(a[1], b[1], clamp((u - a[0]) / (b[0] - a[0]))) * sd;
  };
  let uEnd = K[K.length - 1][0];
  while (uEnd > K[0][0] && raw(uEnd - 0.5) < 0.25) uEnd -= 0.5;
  const full = Math.max(...K.map((k) => k[1] * sd)),
    lead = 34;
  //
  const uP = uEnd - 1,
    uJ = uP - lead,
    offJ = Math.max(raw(uJ), 3.6);
  const off = (u) => {
    if (u >= uP) return 0;
    if (u <= uJ) return lerp(raw(u), offJ, sstep(uJ - 25, uJ, u));
    const t = (uP - u) / lead,
      m0 = (0.16 * lead) / offJ; //
    const h = m0 * t * (1 - t) ** 2 + (3 - 2 * t) * t * t;
    return offJ * h;
  };
  const offS = (s) => sd * off(u2s(s));
  const u0 = Math.max(K[0][0], sMin);
  if (uJ - u0 < 5) return;
  const S = u2s;
  //
  let uF = uP;
  while (off(uF) < 2 * RAIL_C && uF > u0) uF -= 0.05;
  X.sidingOff = (s) => (s * sg >= u0 && s * sg <= uP ? offS(s) : 0);
  X.siding = { s0: Math.min(S(u0), S(uP)), s1: Math.max(S(u0), S(uP)), off: X.sidingOff, sw: S(uP), sd };
  const turbo = (s) => {
    const o = Math.abs(X.sidingOff(s));
    return o > 0 && o < 2.7;
  };
  X.skipTie = turbo;
  const frame = (s) => site.F(s);
  const rng2 = (a, b) => [Math.min(a, b), Math.max(a, b)];
  //
  for (let c = Math.floor(X.siding.s0 / 40) * 40; c < X.siding.s1; c += 40) {
    const a = Math.max(c, X.siding.s0),
      b = Math.min(c + 40, X.siding.s1);
    if (b - a < 0.2) continue;
    for (const lod of [0, 1, 2]) {
      const M = W.mesh(chunkKey(c + 1), lod, lod < 2),
        half = lod === 0 ? RAIL_HALF : lod === 1 ? RAIL_HALF_MID : null;
      for (const side of [-1, 1]) {
        //
        const end = S(uP - (side === -sd ? 0 : 1.5));
        const [p, q] = rng2(S(u0), end);
        const aa = Math.max(a, p),
          bb = Math.min(b, q);
        if (bb - aa > 0.2)
          railRun(
            M,
            site,
            aa,
            bb,
            (s) => offS(s) + side * RAIL_C,
            side,
            lod === 0 ? 1.5 : lod === 1 ? 4 : 10,
            half,
            false,
            0.5,
          );
      }
      //
      const B = BALLAST_HALF,
        n = Math.ceil((b - a) / [1.2, 4, 10][lod]),
        cols = [-1.2, -0.4, 0.6, 1.3, 1.5, 1.8, 2.05, 2.25].map((v) => (v * B) / 2.1),
        grid = [];
      for (let i = 0; i <= n; i++) {
        const s = lerp(a, b, i / n),
          o = Math.abs(offS(s)),
          f = frame(s);
        for (const l0 of cols) {
          const l = sd * Math.max(0.2, o + l0),
            q = mad(f.p, f.R, l),
            g = site.gh(q[0], q[2]) - f.p[1];
          const base = clamp(g, -DROP - 0.6, -DROP + 0.1);
          let y = l0 < 0 ? TIE_TOP - 0.06 : ballastY(l0, s + 300);
          if (l0 >= 2.2) y = base - 0.25;
          else y = Math.max(y, base);
          //
          if (o + l0 < 1.4) y -= 0.04;
          const fill = o > 2.7 ? 1 : 0;
          const sh = l0 > 1.5 && l0 < 2.1 ? sd * 0.68 : 0;
          grid.push(
            M.vert(
              [q[0], f.p[1] + y, q[2]],
              nrm([f.R[0] * sh, 1, f.R[2] * sh]),
              s,
              l0,
              [MAT.BALLAST, clamp((l0 - 1.48) / 0.6), 0.5, l0 > 2 ? 0.5 : 0],
              [1, lod === 2 ? fill : 0, 0],
            ),
          );
        }
      }
      emitGrid(M, grid, n, cols.length - 1, UP);
    }
  }
  //
  for (let i = Math.ceil(X.siding.s0 / PITCH); i * PITCH < X.siding.s1; i++) {
    const s = i * PITCH,
      o = Math.abs(offS(s)),
      f = frame(s),
      h = 7 * IN;
    if (o <= 0) continue;
    const long = o < 2.7,
      a = long ? -1.3 : o - 1.3,
      b = o + 1.3 + (uP - u2s(s) < 1.2 ? 1.1 : 0);
    const c = add(mad(f.p, f.R, (sd * (a + b)) / 2), [0, TIE_TOP - h / 2, 0]);
    W.part(SHAPE.TIE, MAT.WOOD, mad(c, f.R, -(b - a) / 2), f.R, UP, b - a, h / 2, 4.5 * IN, {
      cl: CL.MID,
      s,
      track: true,
      creo: 1,
      age: R.r(0.5, 1),
      soot: 0.4,
      wear: 0.8,
      gnd: c[1] - 0.1,
      off: (sd * (a + b)) / 2,
    });
    if (o > 1.5) X.foot(mad(f.p, f.R, sd * o), f.H, f.R, 0.4, BALLAST_HALF - 0.1);
  }
  //
  const ss = S(uP - 0.6),
    f = frame(ss),
    base = mad(f.p, f.R, sd * 2.25);
  base[1] += TIE_TOP;
  const o2 = (o) => opt(ss, { mat: MAT.IRON, ...o });
  W.beam(add(mad(base, f.R, -0.2), [0, 0.05, 0]), add(mad(base, f.R, 0.2), [0, 0.05, 0]), 0.1, 0.25, UP, o2());
  W.beam(
    mad(base, f.R, -sd * 0.1),
    add(mad(f.p, f.R, -sd * 0.7), [0, TIE_TOP + 0.015, 0]),
    0.03,
    0.05,
    UP,
    o2({ cl: CL.MID }),
  );
  W.rod(base, add(base, [0, 2.1, 0]), 0.03, opt(ss, {}));
  W.part(SHAPE.ROD, MAT.IRON, base, UP, f.H, 0.9, 0.16, 0.16, o2({ taper: 0.8 }));
  W.beam(
    mad(add(base, [0, 1.5, 0]), f.R, -0.2),
    mad(add(base, [0, 1.5, 0]), f.R, 0.2),
    0.4,
    0.02,
    UP,
    opt(ss, { mat: MAT.PAINT, paint: 0 }),
  );
  W.beam(
    mad(add(base, [0, 1.5, 0]), f.H, -0.15),
    mad(add(base, [0, 1.5, 0]), f.H, 0.15),
    0.3,
    0.02,
    UP,
    opt(ss, { mat: MAT.PAINT, paint: 1 }),
  );
  W.beam(mad(add(base, [0, 2.2, 0]), f.H, -0.1), mad(add(base, [0, 2.2, 0]), f.H, 0.1), 0.22, 0.2, UP, o2());
  //
  for (const lod of [0, 1])
    for (const side of [-1, 1]) {
      const [a, b] = rng2(S(uF - 1.8), S(uF + 1.8)),
        M = W.mesh(chunkKey((a + b) / 2), lod, false);
      railRun(
        M,
        site,
        a,
        b,
        (s) => (side === sd ? offS(s) : 0) + side * (RAIL_C - 0.12),
        side,
        1.8,
        RAIL_HALF_MID,
        false,
        0,
      );
    }
  W.anchors.switchStand = add(base, [0, 2.3, 0]);
  W.anchors.frog = site.P(S(uF), sd * RAIL_C, 0);
  X.info.siding = { s0: X.siding.s0, s1: X.siding.s1, latAt: X.sidingOff };
}

//
function findSpot(X, cands, a, b, test) {
  let best = null;
  for (const [s, l, pen = 0] of cands) {
    if (!X.open(s) || !X.free(s, l, Math.min(a, b)) || (test && !test(s, l))) continue;
    const p = X.at(s, l, 2);
    if (!clear(p, 3) || sight(p) < 0 || Number.isFinite(X.site.water(p[0], p[2]))) continue;
    const so = X.sidingOff ? X.sidingOff(s) : 0;
    if (so && Math.sign(so) === Math.sign(l) && Math.abs(l) < Math.abs(so) + b + 3) continue;
    const r = X.range(s, l, a, b),
      g = X.g(s, l);
    const sc = r.d * 2 + Math.abs(g) * 0.5 + pen;
    if (!best || sc < best.sc) best = { s, l, sc, ...r, g };
  }
  return best;
}
function hut(X) {
  const { W, site, R } = X,
    B = (L.BUILDINGS || [])[0];
  let s0,
    l0,
    len_ = 6,
    wid = 4.2,
    hgt = 4.6;
  if (B?.base) {
    [s0, l0] = L.trackProject(B.base[0], B.base[2]);
    const z = B.size_xz || [6, 4.5];
    len_ = clamp(Math.max(...z), 4, 10);
    wid = clamp(Math.min(...z), 3.2, 7);
    hgt = clamp(B.height || 4.6, 3.6, 7);
  } else {
    s0 = X.siding ? X.siding.sw - 20 : CROSS.s0 - 120;
    l0 = -12;
  }
  const c = [];
  for (let ds = -24; ds <= 24; ds += 3)
    for (const dl of [-6, -4, -2, 0, 2, 4, 6]) {
      const l = Math.sign(l0) * Math.max(wid / 2 + 5, Math.abs(l0) + dl);
      c.push([s0 + ds, l, Math.abs(ds) * 0.04 + Math.abs(dl) * 0.1]);
    }
  const home = { s: s0, l: l0, ...X.range(s0, l0, len_ / 2, wid / 2) };
  //
  const q =
    (B?.base && home.d < 1.2 && Math.abs(home.hi - B.base[1]) < 1.5 ? home : findSpot(X, c, len_ / 2, wid / 2)) || home;
  const { s, l } = q,
    f = site.F(s),
    sd = Math.sign(l),
    o = site.P(s, l, 0);
  const U = f.H,
    V = mul(f.R, -sd); //
  const y0 = Math.max(q.hi, (q.hi + q.lo) / 2 + 0.6) + 0.25;
  const P = (u, v, y) => {
    const p = mad(mad(o, U, u), V, v);
    p[1] = y0 + y;
    return p;
  };
  const hu = len_ / 2,
    hv = wid / 2,
    wall = clamp(hgt * 0.56, 2.4, 3),
    rise = hgt - wall;
  prism(W, {
    key: 'hut',
    o,
    U,
    V,
    poly: [
      [-hu, -hv],
      [hu, -hv],
      [hu, hv],
      [-hu, hv],
    ],
    top: y0,
    s,
    batter: 0.03,
    course: 0.3,
    noCoping: true,
    embed: 1,
    relief: 2,
  });
  const clad = (a, b, w, d, hint, o3) => W.beam(a, b, w, d, hint, opt(s, { mat: MAT.CLAD, gnd: y0 - 0.4, ...o3 }));
  const tr = (a, b, w = 0.14, d = 0.04, o3) =>
    W.beam(a, b, w, d, o3?.hint || UP, opt(s, { mat: MAT.PAINT, paint: 2, cl: CL.MID, ...o3 }));
  //
  clad(P(-hu + 0.05, 0, wall / 2), P(hu - 0.05, 0, wall / 2), wall, wid - 0.1, UP);
  const M = W.mesh('hut', 0, true);
  const shell = (pts, N, col) =>
    M.face(
      pts.map((p) => P(...p)),
      N,
      pts.map((p) => [p[0] + p[1], -p[2]]),
      [MAT.CLAD, ...col],
      [1, R(), 0],
    );
  for (const e of [-1, 1])
    shell(
      [
        [e * (hu - 0.05), -hv + 0.05, wall],
        [e * (hu - 0.05), hv - 0.05, wall],
        [e * (hu - 0.05), 0, wall + rise * 0.97],
      ],
      mul(U, e),
      [1, 0, 0],
    );
  //
  for (const e of [-1, 1]) {
    const ov = 0.5,
      sl = rise / hv,
      a = [0, 0, wall + rise],
      b = [0, e * (hv + ov), wall - ov * sl];
    const n = nrm(add(mul(V, e * sl), UP)),
      ru = hu + 0.45;
    W.beam(
      mad(P(-ru, b[1] / 2, (a[2] + b[2]) / 2), n, 0.08),
      mad(P(ru, b[1] / 2, (a[2] + b[2]) / 2), n, 0.08),
      0.1,
      Math.hypot(b[1], b[1] * sl) + 0.08,
      n,
      opt(s, { mat: MAT.CLAD, roof: 1, gnd: y0 }),
    );
    tr(P(-ru, b[1], b[2] - 0.02), P(ru, b[1], b[2] - 0.02), 0.16, 0.05);
  }
  W.beam(
    P(-hu - 0.47, 0, wall + rise + 0.1),
    P(hu + 0.47, 0, wall + rise + 0.1),
    0.08,
    0.3,
    UP,
    opt(s, { mat: MAT.IRON }),
  );
  for (const e of [-1, 1])
    for (const k of [-1, 1])
      tr(P(e * (hu - 0.07), k * (hv - 0.07), 0), P(e * (hu - 0.07), k * (hv - 0.07), wall), 0.14, 0.14, { hint: U });
  const win = (u, v, face, y = 1.5, w = 0.8, h = 1.1) => {
    const A = face ? V : U,
      N = face ? mul(U, Math.sign(u)) : mul(V, Math.sign(v)),
      c0 = mad(P(u, v, y), N, 0.01);
    W.beam(mad(c0, A, -w / 2), mad(c0, A, w / 2), h, 0.03, UP, opt(s, { mat: MAT.PANE }));
    const c1 = mad(c0, N, 0.03);
    for (const k of [-1, 1]) {
      tr(
        add(mad(c1, A, k * (w / 2 + 0.05)), [0, -h / 2, 0]),
        add(mad(c1, A, k * (w / 2 + 0.05)), [0, h / 2, 0]),
        0.1,
        0.05,
        { hint: mad(A, N, 0) },
      );
      tr(
        add(mad(c1, A, -w / 2 - 0.12), [0, k * (h / 2 + 0.05), 0]),
        add(mad(c1, A, w / 2 + 0.12), [0, k * (h / 2 + 0.05), 0]),
        0.1,
        0.06,
      );
    }
    W.beam(mad(c1, A, -w / 2), mad(c1, A, w / 2), 0.04, 0.03, UP, opt(s, { mat: MAT.PAINT, paint: 2, cl: CL.DETAIL }));
    W.beam(
      add(c1, [0, -h / 2, 0]),
      add(c1, [0, h / 2, 0]),
      0.04,
      0.03,
      A,
      opt(s, { mat: MAT.PAINT, paint: 2, cl: CL.DETAIL }),
    );
  };
  const fv = hv - 0.05,
    fe = hu - 0.05;
  win(-hu * 0.5, fv, 0);
  win(hu * 0.55, fv, 0);
  win(0.3, -fv, 0);
  win(fe, 0, 1);
  const du = hu * 0.05;
  W.beam(
    P(du - 0.45, fv + 0.01, 1.05),
    P(du + 0.45, fv + 0.01, 1.05),
    2.05,
    0.05,
    UP,
    opt(s, { mat: MAT.PAINT, paint: 1 }),
  );
  for (const k of [-1, 1]) tr(P(du + k * 0.5, fv + 0.03, 0), P(du + k * 0.5, fv + 0.03, 2.1), 0.1, 0.06, { hint: U });
  tr(P(du - 0.58, fv + 0.03, 2.13), P(du + 0.58, fv + 0.03, 2.13), 0.12, 0.06);
  //
  const pd = 1.5;
  for (let k = 0; k < 6; k++)
    X.timber(s, P(-hu, hv + 0.12 + k * 0.25, -0.03), P(hu, hv + 0.12 + k * 0.25, -0.03), 0.05, 0.23, UP, {
      walk: 0.5,
      warp: 0,
    });
  for (let k = 0; k <= 4; k++) {
    const u = lerp(-hu + 0.1, hu - 0.1, k / 4),
      p = P(u, hv + pd - 0.2, -0.2);
    X.timber(s, [p[0], site.gh(p[0], p[2]) - 0.6, p[2]], p, 0.18, 0.18, U);
  }
  X.timber(s, P(-hu, hv + pd - 0.2, -0.14), P(hu, hv + pd - 0.2, -0.14), 0.16, 0.15);
  {
    const p = P(du, hv + pd + 0.3, 0),
      g = site.gh(p[0], p[2]),
      n = Math.min(6, Math.floor((y0 - g) / 0.2));
    for (let k = 1; k <= n; k++) {
      const c0 = P(du, hv + pd + 0.3 * k - 0.15, -0.19 * k),
        gg = site.gh(c0[0], c0[2]) - 0.3,
        h = Math.max(0.2, c0[1] - gg);
      X.timber(s, add(mad(c0, U, -0.7), [0, -h / 2, 0]), add(mad(c0, U, 0.7), [0, -h / 2, 0]), h, 0.3);
    }
  }
  //
  const su = -hu * 0.55,
    sv = -hv * 0.4,
    ry = wall + rise * 0.6,
    top = Math.max(wall + rise + 0.9, ry + 1.6);
  W.rod(P(su, sv, ry - 0.3), P(su, sv, top), 0.1, opt(s, { cast: 1 }));
  W.part(SHAPE.ROD, MAT.IRON, P(su, sv, ry - 0.1), UP, U, 0.35, 0.2, 0.2, opt(s, { taper: 0.5 }));
  W.part(SHAPE.ROD, MAT.IRON, P(su, sv, top + 0.08), UP, U, 0.12, 0.18, 0.18, opt(s, { taper: 0.9 }));
  for (const k of [-1, 1])
    W.beam(
      mad(P(su, sv, top - 0.05), U, k * 0.1),
      mad(P(su, sv, top + 0.1), U, k * 0.1),
      0.03,
      0.03,
      U,
      opt(s, { mat: MAT.IRON, cl: CL.DETAIL }),
    );
  for (const [a, b] of [
    [-1.2, -1.2],
    [1.3, -1.0],
    [0.2, 1.4],
  ]) {
    const v = clamp(sv + b, -hv, hv);
    W.wires.push({
      a: P(su, sv, top - 0.3),
      b: P(clamp(su + a, -hu, hu), v, wall + rise * (1 - Math.abs(v) / hv) + 0.1),
      r: 0.005,
      sag: 0,
    });
  }
  W.anchors.stove = P(su, sv, top + 0.2);
  W.anchors.stoveRadius = 0.1;
  W.anchors.hut = P(0, 0, 0);
  W.anchors.hutDoor = P(du, hv, 1);
  //
  const wu = -hu - 0.35,
    gg = (u, v) => {
      const p = P(u, v, 0);
      return site.gh(p[0], p[2]);
    };
  const gb = Math.min(...[-1, 0, 1].map((v) => gg(wu, v * 1.3)));
  for (let row = 0; row < 9; row++)
    for (let k = 0; k < 13; k++) {
      if (row > 6 && (k + row) % 5 < 2) continue;
      const v = lerp(-1.3, 1.3, (k + (row % 2) * 0.5) / 13),
        y = gb + 0.09 + row * 0.17,
        c0 = P(wu, v + R.s(0.02), 0);
      c0[1] = y;
      const d = nrm(mad(mad(U, UP, R.s(0.06)), V, R.s(0.06))),
        r = R.r(0.085, 0.11);
      W.part(
        SHAPE.ROD,
        MAT.WOOD,
        mad(c0, d, -0.25 - R.r(0, 0.05)),
        d,
        [R.s(), 1, 0.3],
        0.5,
        r,
        r * 0.8,
        opt(s, { cl: CL.MID, age: R.r(0.15, 0.6), wear: 0.9 }),
      );
    }
  {
    const a = P(wu, -1.35, 0),
      b = P(wu, 1.35, 0);
    a[1] = b[1] = gb + 0.65;
    W.beam(a, b, 1.3, 0.4, UP, opt(s, { age: 0.35 }));
  }
  for (const k of [-1, 1]) {
    const p = P(-hu - 0.8, k * 1.6, 0);
    X.timber(s, [p[0], site.gh(p[0], p[2]) - 0.4, p[2]], [p[0], gb + 1.9, p[2]], 0.1, 0.1, U);
  }
  {
    const A = P(-hu, 0, 0),
      Bq = P(-hu - 1, 0, 0);
    A[1] = gb + 2.25;
    Bq[1] = gb + 1.9;
    const c0 = mix(A, Bq, 0.5);
    W.beam(
      mad(c0, V, -1.8),
      mad(c0, V, 1.8),
      0.06,
      1.15,
      nrm(add(UP, mul(U, -0.35))),
      opt(s, { mat: MAT.CLAD, roof: 1 }),
    );
  }
  W.part(SHAPE.BARREL, MAT.WOOD, P(hu - 0.5, hv + 0.45, 0), UP, U, 0.9, 0.31, 0.31, opt(s, {}));
  X.take(s, l, hu + 3);
  X.foot(P(0, 0.6, 0), U, V, hu + 1, hv + 1);
  X.info.hut = { s, lat: l, center: P(0, 0, wall / 2), half: [hu, wid / 2], height: hgt };
  X.hutDrop = P(hu, hv * 0.3, wall - 0.2);
  X.hutS = s;
}

//
const PINS = [-0.75, -0.35, 0.35, 0.75];
//
const intrudes = (p) => {
  const d = camDist(p);
  return d < 12 || (d < 30 && sight(p) < 4 && seenPx(p, 3.5) > 400);
};
function telegraph(X) {
  const { W, site, R } = X,
    L0 = POLES.lat ?? -7.5,
    SP = POLES.spacing ?? 45;
  const pick = (s) => {
    const so = X.sidingOff ? X.sidingOff(s) : 0;
    for (const d of [0, -1, 1, -2, 2, -3, 2.7]) {
      const l = L0 + d - Math.max(0, -so);
      const g = X.g(s, l);
      if (
        g > -4 &&
        g < 8 &&
        X.free(s, l, 1) &&
        X.range(s, l, 0.7).d < 2.6 &&
        clear(X.at(s, l, 6), 0) &&
        sight(X.at(s, l, 3)) > -2 &&
        !intrudes(X.at(s, l, 3))
      )
        return l;
    }
    return null;
  };
  const pole = (s, l, tall) => {
    const f = site.F(s),
      base = X.at(s, l),
      g = X.g(s, l);
    const h = clamp(6.6 + tall + R.s(0.3) - g * 0.4, 5.4, 10.5),
      r = 0.17 + tall * 0.015;
    const ax = nrm([R.s(0.02), 1, R.s(0.02)]),
      at = (y) => mad(base, ax, y);
    const across = nrm(mad(f.R, f.H, R.s(0.05))),
      fresh = R() < 0.1;
    W.part(
      SHAPE.ROD,
      MAT.WOOD,
      at(-1.2),
      ax,
      across,
      h + 1.2,
      r,
      r,
      opt(s, {
        taper: 0.35,
        age: fresh ? 0.25 : R.r(0.55, 0.95),
        wet: 0.3,
        gnd: base[1],
        wear: 0.8,
        warp: 0.5,
        pole: 1,
      }),
    );
    const yc = h - 0.4,
      c = mad(at(yc), f.H, r * 0.7 + 0.04);
    X.timber(s, mad(c, across, -0.9), mad(c, across, 0.9), 0.11, 0.1, UP, {
      gnd: base[1] - 5,
      age: R.r(0.5, 0.9),
      pole: 1,
    });
    for (const k of [-1, 1])
      W.beam(
        mad(at(yc - 0.5), f.H, r * 0.7 + 0.1),
        mad(mad(c, across, k * 0.5), f.H, 0.06),
        0.04,
        0.01,
        f.H,
        opt(s, { mat: MAT.IRON, cl: CL.DETAIL }),
      );
    const pins = PINS.map((o) => {
      const q = add(mad(c, across, o), [0, 0.12, 0]);
      W.part(SHAPE.INSUL, MAT.GLASS, q, UP, across, 0.11, 0.05, 0.05, opt(s, { cl: CL.DETAIL }));
      return add(q, [0, 0.07, 0]);
    });
    if (site.mask(base[0], base[2]).rock > 0.4)
      for (let i = 0; i < 5; i++) X.rock(s, X.at(s + R.s(0.6), l + R.s(0.6)), R.r(0.15, 0.3));
    X.take(s, l, 1);
    X.foot(base, f.H, f.R, 0.25, 0.25);
    const P = { s, l, base, head: at(h - 0.7), pins };
    X.poles.push(P);
    return P;
  };
  const string = (A, B, k = 0) =>
    A.forEach((a, i) =>
      W.wires.push({ a, b: B[i], r: 0.004, sag: len(sub(B[i], a)) * (0.014 + 0.005 * noise1(i * 1.3 + k)) }),
    );
  const guy = (P, ds) => {
    const g = X.at(P.s + ds, P.l - 0.8);
    if (Math.abs(g[1] - P.base[1]) > 4) return;
    const top = add(g, [0, 0.35, 0]);
    W.wires.push({ a: P.head, b: top, r: 0.006, sag: 0 });
    X.timber(P.s, add(g, [0, -0.6, 0]), add(top, [0, 0.1, 0]), 0.26, 0.26, [1, 0, 0], {
      shape: SHAPE.ROD,
      cl: CL.MID,
      pole: 1,
    });
  };
  const run = (a, b, rimAtEnd) => {
    const list = [];
    if (b - a < 8) return list;
    const n = Math.max(1, Math.round((b - a) / SP));
    for (let i = 0; i <= n; i++) {
      const rim = i === (rimAtEnd ? n : 0),
        s0 = lerp(a, b, i / n);
      for (const ds of [0, 3, -3, 6, -6, 10, -10, 14, -14]) {
        const s = rim ? s0 - (rimAtEnd ? 1 : -1) * Math.abs(ds) : s0 + ds,
          l = pick(s);
        if (l === null) continue;
        const P = pole(s, l, rim ? 2 : 0);
        if (rim) guy(P, rimAtEnd ? -7 : 7);
        if (list.length) string(list[list.length - 1].pins, P.pins, s);
        list.push(P);
        break;
      }
    }
    return list;
  };
  const west = run(X.line[0] + 16, CROSS.s0 - 8, true),
    east = run(CROSS.s1 + 8, X.line[1] - 16, false);
  if (X.E.stringAcross) X.E.stringAcross(west, east, string, X.poles);
  else if (west.length && east.length) string(west[west.length - 1].pins, east[0].pins, 3);
  if (X.hutDrop && X.poles.length) {
    const P = X.poles.reduce((a, b) => (Math.abs(a.s - X.hutS) < Math.abs(b.s - X.hutS) ? a : b));
    for (const k of [0, 1]) W.wires.push({ a: P.pins[k], b: add(X.hutDrop, [0, k * 0.15, 0]), r: 0.005, sag: 0.4 });
  }
  X.info.poles = X.poles.map((p) => ({ s: p.s, lat: p.l, base: p.base, head: p.head }));
}

//
function spares(X) {
  const { site, R, W } = X,
    F0 = L.FRONT?.[0]?.[1] ?? -130;
  const seek = (s0, s1, rad, sides = [-1, 1]) => {
    const c = [];
    for (let s = s0; s < s1; s += 2)
      for (const k of sides) for (const d of [5.4, 6.4, 9.2]) c.push([s, k * d, (d - 5.4) * 0.1]);
    const q = findSpot(
      X,
      c,
      rad,
      1.3,
      (s, l) => !(s > SLIP.s0 - 6 && s < SLIP.s1 + 6) && !(l > 0 && s > F0 - 40 && s < CROSS.s0 - 45),
    );
    if (!q || q.d > 1.8 || Math.abs(q.g) > 3.5) return null;
    X.take(q.s, q.l, rad + 0.5);
    const f = site.F(q.s),
      o = X.at(q.s, q.l);
    Object.assign(q, {
      f,
      P: (t, v, y) => {
        const p = mad(mad(o, f.H, t), f.R, v);
        p[1] = y;
        return p;
      },
    });
    X.foot(o, f.H, f.R, rad * 0.9, 1.2);
    q.bed = (spread, half) => {
      const top = q.hi + 0.15;
      for (const t of [-spread, spread]) {
        X.timber(q.s, q.P(t, -half, top - 0.1), q.P(t, half, top - 0.1), 0.2, 0.2, UP, { cl: CL.MID, warp: 0 });
        for (const v of [-half + 0.3, half - 0.3]) {
          const p = q.P(t, v, 0),
            g = site.gh(p[0], p[2]) - 0.5,
            h = top - 0.2 - g;
          W.part(
            SHAPE.BLOCK,
            MAT.STONE,
            mad([p[0], g + h / 2, p[2]], f.H, -0.25),
            f.H,
            UP,
            0.5,
            h / 2,
            0.22,
            opt(q.s, { cl: CL.MID, wear: 0.9, gnd: g + 0.4 }),
          );
        }
      }
      return top;
    };
    return q;
  };
  const ties = (q, layers, old) => {
    if (!q) return;
    const { f, P, s } = q,
      th = 7 * IN,
      y0 = q.bed(0.85, 1.0);
    for (let k = 0; k < layers; k++) {
      const ax = k % 2 ? f.R : f.H,
        sd = k % 2 ? f.H : f.R,
        n = 5 + R.i(2);
      for (let i = 0; i < n; i++) {
        if (k === layers - 1 && R() < 0.35) continue;
        const c = mad(mad(P(0, 0, y0 + th * (k + 0.5)), sd, lerp(-0.85, 0.85, i / (n - 1))), ax, R.s(0.1)),
          d = nrm(mad(ax, sd, R.s(0.03)));
        X.timber(s, mad(c, d, -1.3), mad(c, d, 1.3), th, 9 * IN, UP, {
          shape: SHAPE.TIE,
          creo: 1,
          age: old ? R.r(0.7, 1) : R.r(0.05, 0.25),
          soot: old ? 0.5 : 0,
        });
      }
    }
    (W.anchors.piles ||= []).push(P(0, 0, y0 + th * layers));
  };
  const a = CROSS.s0,
    b = CROSS.s1;
  const q = seek(a - 40, a - 10, 3);
  if (q) {
    const y0 = q.bed(1.8, 0.8);
    for (let k = 0; k < 2; k++)
      for (let i = 0; i < 3 - k; i++) {
        const o = (i - (2 - k) / 2) * 0.36,
          y = y0 + 0.3 * (k + 0.5),
          sh = R.s(0.25);
        X.timber(q.s, q.P(sh - 2.6, o, y), q.P(sh + 2.6, o, y), 0.3, 0.3, UP, { age: R.r(0.12, 0.3), warp: 0.1 });
      }
  }
  ties(seek(a - 110, a - 45, 1.5), 6, false);
  ties(seek(b + 12, b + 60, 1.5), 5, true);
  ties(seek(a - 200, a - 120, 1.5), 5, true);
}
