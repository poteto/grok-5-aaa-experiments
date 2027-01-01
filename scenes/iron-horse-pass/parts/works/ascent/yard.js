//
import { MAT, SHAPE, CL } from '../kit.js';
import { RAIL_HALF_MID, RAIL_H, RAIL_C } from '../dims.js';
import { M, K, add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, sstep, rng, n2, f2, h2, UP } from './geo.js';
import { face, lay, stone } from './wall.js';

const rot = (v, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];
};
const up = (p, y) => [p[0], p[1] + y, p[2]];

/*                                       */
export function props(C) {
  C.barrel = (p, r = 0.3, h = 0.85, ax = UP) =>
    C.stock(SHAPE.BARREL, MAT.WOOD, p, ax, rot([1, 0, 0], C.R() * 6), h, r, r, {
      age: C.R.r(0.6, 1),
      wear: 0.8,
      gnd: p[1],
    });
  C.bucket = (p, r = 0.15) => C.stock(SHAPE.BUCKET, MAT.IRON, p, UP, [1, 0, 0], r * 2, r, r, { cl: CL.MID });
  /*                          */
  C.crate = (p, ax, hu, hv, h, o = {}) => {
    const A = nrm([ax[0], 0, ax[2]]),
      B = cross(UP, A),
      R = C.R,
      q = { gnd: p[1], warp: 0.15, ...o };
    const P = (u, v, y) => up(mad(mad(p, A, u), B, v), y);
    C.wood(P(-hu + 0.03, 0, h / 2), P(hu - 0.03, 0, h / 2), h - 0.04, 2 * hv - 0.06, UP, { ...q, k: 0.6 });
    const n = Math.max(2, Math.round(h / 0.17)),
      bh = h / n;
    for (let i = 0; i < n; i++)
      for (const k of [-1, 1]) {
        const y = bh * (i + 0.5);
        C.wood(P(-hu, k * (hv - 0.015), y), P(hu, k * (hv - 0.015), y), bh - 0.012, 0.03, UP, q);
        C.wood(P(k * (hu - 0.015), -hv + 0.03, y), P(k * (hu - 0.015), hv - 0.03, y), bh - 0.012, 0.03, UP, q);
      }
    const m = Math.max(2, Math.round((2 * hv) / 0.18));
    for (let i = 0; i < m; i++) {
      const v = -hv + ((i + 0.5) * 2 * hv) / m;
      C.wood(P(-hu - 0.02, v, h + 0.015), P(hu + 0.02, v, h + 0.015), 0.03, (2 * hv) / m - 0.01, UP, q);
    }
    for (const k of [-1, 1]) {
      C.wood(P(k * hu * 0.7, -hv, h + 0.045), P(k * hu * 0.7, hv, h + 0.045), 0.03, 0.08, UP, q);
      for (const j of [-1, 1])
        C.wood(P(k * (hu - 0.06), j * (hv + 0.012), 0), P(k * (hu - 0.06), j * (hv + 0.012), h), 0.08, 0.025, A, q);
    }
  };
}

/*                                                                                    */
function spot(C, s, l, yaw = 0) {
  const o = C.at(s, l),
    sd = Math.sign(l) || -1;
  const U = rot(C.T.H(s), yaw),
    V0 = mul(C.T.R(s), -sd),
    V = rot(V0, yaw);
  const P = (u, v, y) => [o[0] + U[0] * u + V[0] * v, y, o[2] + U[2] * u + V[2] * v];
  const G = (u, v) => {
    const p = P(u, v, 0);
    return C.floor ? C.floor(p[0], p[2]) : C.gh(p[0], p[2]);
  };
  const range = (a, b) => {
    let lo = 1e9,
      hi = -1e9;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const g = G(i * a, j * b);
        lo = Math.min(lo, g);
        hi = Math.max(hi, g);
      }
    return { lo, hi, d: hi - lo };
  };
  return { s, l, o, U, V, P, G, range, at: (u, v, dy = 0) => P(u, v, G(u, v) + dy) };
}

export function buildYard(C) {
  const { PLAN, T } = C,
    R = C.seed('yard');
  C.yard = [];
  const mark = (name, F, hu, hv, h) => {
    C.X.foot(F.o, F.U, F.V, hu, hv, 1);
    C.yard.push({ name, s: +F.s.toFixed(1), lat: +F.l.toFixed(1), h });
    C.anchor('ascent_' + name, up(F.at(0, 0), h));
  };
  const Y = PLAN.yard;
  if (Y)
    C.part(() => {
      const sd = Math.sign(Y.lat0) || -1,
        d0 = Math.max(Math.abs(Y.lat0), (PLAN.clear?.halfWidth ?? 3) + 0.6),
        d1 = Math.abs(Y.lat1);
      const S = (t) => lerp(Y.s0, Y.s1, t),
        L = (d) => sd * d;
      //
      const cap = Y.maxH ?? 2.4;
      C.cap = (p, h) => Math.min(h, T.rail(S(0.5)) + (PLAN.bed ?? -0.6) + cap - p[1]);
      pad(C, Y.s0 - 0.5, Y.s1 + 0.5, sd, 2.8, d1 + 0.5);
      const put = (name, t, d, yaw, hu, hv, fn) => {
        const F = spot(C, (C.s = S(t)), L(d), yaw);
        const h = fn(C, F);
        mark(name, F, hu, hv, h);
      };
      //
      put('rack', 0.2, d0 + 0.6, 0.02, 3.2, 0.7, (C, F) => rack(C, F, 6));
      put('crib', 0.56, d0 + 1.3, 0.12, 1.5, 1.5, (C, F) => crib(C, F, 6, false));
      put('handcar', 0.84, d0 + 1.2, -0.18, 1.6, 1.4, handcar);
      //
      put('heap', 0.16, Math.min(d1 - 1.6, d0 + 3.9), 0.1, 2.2, 1.6, (C, F) => heap(C, F, 2.3, 1.6, 1.15));
      put('store', 0.5, Math.min(d1 - 1.2, d0 + 4.6), 0.08, 1.6, 1.3, (C, F) => store(C, F, 1.25, 1.0, 1.55, 0.55));
      put('oldties', 0.8, Math.min(d1 - 1.2, d0 + 4.4), -0.3, 1.6, 1.4, (C, F) => crib(C, F, 4, true));
      //
      const F = spot(C, (C.s = S(0.5)), L(d0 + 2.8));
      const len = (Y.s1 - Y.s0) / 2;
      for (const [u, v] of [
        [-len * 0.25, 0.9],
        [-len * 0.22, 0.2],
        [len * 0.36, -0.3],
      ])
        C.barrel(F.at(u, v, -0.03), R.r(0.27, 0.32), R.r(0.75, 0.9));
      C.barrel(F.at(-len * 0.3, -0.6, 0.26), 0.28, 0.8, rot(F.U, 0.7));
      C.crate(F.at(len * 0.4, 0.6, -0.02), rot(F.U, 0.4), 0.4, 0.28, 0.45);
      C.crate(F.at(len * 0.42, 0.6, 0.47), rot(F.U, 0.1), 0.28, 0.22, 0.32);
      C.bucket(F.at(-len * 0.15, 1.3));
      C.bucket(F.at(len * 0.3, 1.6));
      barrow(C, spot(C, S(0.36), L(d0 + 2.6), 0.6));
      planks(C, spot(C, S(0.66), L(d0 + 3.3), 0.25));
      scrap(C, spot(C, S(0.05), L(d0 + 1.9), 0.3));
      for (let k = 0; k < 3; k++) {
        const p = F.at(R.r(-len, len), R.r(-1.5, 2.6), 0.08),
          a = rot(F.U, R() * 3);
        C.tie(mad(p, a, -1.2), mad(p, a, 1.2), { age: 1, creo: 0.4, rot: 0.6 });
      }
      litter(C, Y.s0 - 1, Y.s1 + 1, sd, 3.2, d1 + 1, 160);
      C.floor = null;
      C.cap = null;
    });
  const Wy = PLAN.westYard;
  if (Wy)
    C.part(() => {
      const sd = Math.sign(Wy.lat0) || -1,
        d0 = Math.max(Math.abs(Wy.lat0), 3.6);
      //
      const depthAt = (s) => {
        let d = d0;
        while (d < Math.abs(Wy.lat1) + 2 && Math.abs(C.gR(s, sd * d) - (PLAN.bed ?? -0.6)) < 0.5) d += 0.25;
        return d;
      };
      let best = null;
      for (let s = Wy.s0 + 1.5; s <= Wy.s1 - 1.2; s += 0.25) {
        const d = Math.min(depthAt(s - 1.4), depthAt(s), depthAt(s + 1.4));
        if (!best || d > best.d + 0.01) best = { s, d };
      }
      if (!best || best.d - d0 < 1.6) return;
      const hv = clamp((best.d - d0) / 2 - 0.3, 0.8, 1.3),
        F = spot(C, (C.s = best.s), sd * (best.d - hv - 0.4));
      mark('hut', F, 1.8, hv + 0.3, store(C, F, 1.4, hv, 2.0, 0.8, true));
      const G2 = spot(C, (C.s = best.s + (best.s - Wy.s0 > Wy.s1 - best.s ? -2.6 : 2.6)), sd * (d0 + 0.7), 0.2);
      if (depthAt(G2.s) > d0 + 1.2) {
        C.barrel(G2.at(0, 0, -0.03));
        C.barrel(G2.at(0.65, -0.2, -0.03), 0.27, 0.75);
        C.crate(G2.at(0.2, -0.9, -0.02), G2.U, 0.4, 0.3, 0.5);
        C.X.foot(G2.o, G2.U, G2.V, 1, 1, 1);
      }
      litter(C, Wy.s0, Wy.s1, sd, 3.2, best.d, 50);
    });
  C.part(() => posts(C));
  C.info.yard = C.yard;
}

/*                                                                           */
function pad(C, s0, s1, sd, d0, d1) {
  const { g, T } = C,
    bed = C.PLAN.bed ?? -0.6;
  const lvl = (gr, d) => {
    return Math.max(gr, Math.min(bed - 0.25 - 0.06 * Math.max(0, d - d0), gr + 0.9));
  };
  const edge = (s, d) => Math.min(s - s0, s1 - s, d1 - d) + 0.8 * f2(s * 0.4, d * 0.4, 91);
  const yAt = (s, d) => {
    const gr = C.gR(s, sd * d),
      e = sstep(-0.5, 2.5, edge(s, d));
    return lerp(gr - 0.08, lvl(gr, d) + 0.05, e) + 0.03 * f2(s, d, 92);
  };
  const ns = Math.ceil((s1 - s0) / 0.7),
    nd = Math.ceil((d1 - d0) / 0.7);
  C.reset({ mat: M.EARTH });
  g.grid(ns, nd, (i, j) => {
    const s = lerp(s0 - 0.5, s1 + 0.5, i / ns),
      d = lerp(d0, d1 + 0.5, j / nd),
      e = edge(s, d);
    return [
      T.P(s, sd * d, yAt(s, d)),
      s,
      d,
      { s, l: sd * d, soot: 0.75 * (1 - sstep(0.5, 3, e)), lime: 0.75, damp: 0.25, grow: 0 },
    ];
  });
  //
  const c = (s0 + s1) / 2,
    o = T.P(c, 0, 0),
    H = T.H(c),
    Rr = T.R(c);
  C.floor = (x, z) => {
    const dx = x - o[0],
      dz = z - o[2],
      s = c + dx * H[0] + dz * H[2],
      d = sd * (dx * Rr[0] + dz * Rr[2]);
    const gr = C.gh(x, z);
    return s > s0 - 0.5 && s < s1 + 0.5 && d > d0 && d < d1 + 0.5 ? Math.max(gr, T.rail(s) + yAt(s, d)) : gr;
  };
  for (let s = s0 + 2; s < s1; s += 4) C.foot(s, (sd * (d0 + d1)) / 2, 2.2, (d1 - d0) / 2 - 0.8, 0.8);
}

function litter(C, s0, s1, sd, d0, d1, n) {
  const R = C.R,
    fl = C.floor || C.gh;
  for (let k = 0; k < n; k++) {
    const s = R.r(s0, s1),
      d = R.r(d0, d1),
      p = C.T.P(s, sd * d, 0);
    p[1] = fl(p[0], p[2]);
    if (p[1] - C.T.rail(s) > 0.5 || p[1] - C.T.rail(s) < -3) continue;
    if (R() < 0.5) C.rock(p, R.r(0.05, 0.16), { s, grow: 0 });
    else if (n2(s * 0.5, d * 0.5, 93) > 0.5) C.plant('grass', up(p, -0.03), R.r(0.25, 0.55), { s, dry: R.r(0.4, 1) });
  }
}

/*                                         */
function bearers(C, F, half, spread, n = 2) {
  const r = F.range(spread, half),
    top = r.hi + 0.22;
  for (let i = 0; i < n; i++) {
    const u = lerp(-spread, spread, i / (n - 1));
    C.wood(F.P(u, -half, top - 0.1), F.P(u, half, top - 0.1), 0.2, 0.2, UP, { warp: 0.1 });
    for (const v of [-half + 0.25, half - 0.25]) {
      const g = F.G(u, v) - 0.3,
        h = top - 0.2 - g;
      block(C, F.P(u, v, g), F.U, 0.25, 0.22, h);
    }
  }
  return top;
}

/*                            */
function block(C, p, ax, hu, hv, h, o = {}) {
  const B = cross(UP, ax);
  C.reset({ mat: M.DRESS, aux: 50, tone: o.tone ?? C.R.r(0.3, 0.6), s: C.s, l: 0, hag: 3, depth: 30, grow: 0.2 });
  C.g.box(up(p, h / 2), mul(ax, hu), [0, h / 2, 0], mul(B, hv), null, true);
}

function crib(C, F, layers, old) {
  const R = C.R,
    th = 0.178,
    y0 = bearers(C, F, 1.0, 0.85);
  for (let k = 0; k < layers; k++) {
    const ax = k % 2 ? F.V : F.U,
      sd = k % 2 ? F.U : F.V,
      n = old ? 5 : 6 + R.i(2);
    for (let i = 0; i < n; i++) {
      if (k >= layers - 1 - (old ? 1 : 0) && R() < 0.4) continue;
      const c = mad(
          mad(F.P(0, 0, y0 + th * (k + 0.5)), sd, lerp(-0.95, 0.95, i / (n - 1)) + R.s(0.04)),
          ax,
          R.s(old ? 0.3 : 0.08),
        ),
        d = nrm(mad(ax, sd, R.s(old ? 0.12 : 0.03)));
      C.tie(
        mad(c, d, -1.3),
        mad(c, d, 1.3),
        old
          ? { age: R.r(0.8, 1), creo: R.r(0.2, 0.6), soot: 0.5, rot: 0.6, warp: 0.8, gnd: y0 }
          : { age: R.r(0.25, 0.6), creo: 1, soot: 0.1, warp: 0.2, gnd: y0 },
      );
    }
  }
  const top = y0 + th * layers;
  if (old)
    for (let k = 0; k < 2; k++) {
      const u = R.s(0.8);
      C.tie(F.at(u, 2.4, 0.05), F.P(u + R.s(0.3), 1.25, top - 0.1), { age: 1, creo: 0.3, rot: 0.7 });
    }
  else tools(C, F.P(0.3, 1.35, top - 0.2), F.at(0.4, 1.9), F.U);
  return top - F.G(0, 0);
}

/*                                                        */
function tools(C, a, b, side) {
  const R = C.R;
  for (let k = 0; k < 3; k++) {
    const o = (k - 1) * 0.28 + R.s(0.06),
      A = mad(a, side, o),
      B = mad(b, side, o * 1.4),
      d = nrm(sub(A, B)),
      E = mad(B, d, 1.35);
    C.wood(mad(B, d, k === 1 ? 0.1 : 0.3), E, 0.04, 0.04, side, { shape: SHAPE.ROD, cheap: 0, age: 0.5, cl: CL.MID });
    if (k === 1) {
      const c = mad(B, d, 0.5);
      C.iron(mad(c, side, -0.3), mad(mad(c, side, 0.3), d, 0.05), 0.05, 0.04, d, { cl: CL.MID });
    } else C.iron(B, mad(B, d, 0.32), 0.24, 0.015, side, { cl: CL.MID });
  }
}

/*                                                                             */
function rail(C, a, b, roll = 0, s = 0) {
  const Mm = C.W.mesh('ascentYard', 0, true),
    X = nrm(sub(b, a)),
    L = len(sub(b, a));
  let Z = nrm(cross(X, UP)),
    Y = cross(Z, X);
  const c = Math.cos(roll),
    sn = Math.sin(roll);
  [Y, Z] = [add(mul(Y, c), mul(Z, sn)), add(mul(Z, c), mul(Y, -sn))];
  const prof = [...RAIL_HALF_MID.slice(0, -1).map(([x, y]) => [-x, y]), ...RAIL_HALF_MID.slice().reverse()];
  for (let i = 0; i + 1 < prof.length; i++) {
    const p = prof[i],
      q = prof[i + 1],
      dx = q[0] - p[0],
      dy = q[1] - p[1],
      l = Math.hypot(dx, dy);
    if (l < 1e-5) continue;
    const n = add(mul(Z, -dy / l), mul(Y, dx / l));
    const pts = [
      [a, p],
      [b, p],
      [b, q],
      [a, q],
    ];
    Mm.face(
      pts.map(([o, v]) => mad(mad(o, Z, v[0]), Y, v[1])),
      n,
      pts.map(([o, v], k) => [s + (k === 1 || k === 2 ? L : 0), v[0]]),
      pts.map(([, v]) => [MAT.RAIL, v[1] / RAIL_H, 0, 1]),
      [0.85, 0, 0],
    );
  }
  for (const [o, sg] of [
    [a, -1],
    [b, 1],
  ])
    for (const [y0, y1, w0, w1] of [
      [0, 0.02, 0.0635, 0.02],
      [0.02, 0.092, 0.008, 0.008],
      [0.092, 0.126, 0.0315, 0.026],
    ]) {
      const P = [
        [-w0, y0],
        [w0, y0],
        [w1, y1],
        [-w1, y1],
      ];
      Mm.face(
        P.map(([x, y]) => mad(mad(o, Z, x), Y, y)),
        mul(X, sg),
        P.map(([x, y]) => [s + y * 0.01, x]),
        P.map(([x, y]) => [MAT.RAIL, Math.min(0.9, y / RAIL_H), 0, 1]),
        [0.5, 0, 0],
      );
    }
}

/*                                                                   */
function rack(C, F, L) {
  const R = C.R,
    r = F.range(L * 0.35, 0.5),
    y0 = r.hi + 0.55;
  for (const u of [-L * 0.3, L * 0.3]) {
    for (const v of [-0.45, 0.45]) {
      C.wood(F.at(u, v, -0.4), F.P(u, v, y0 + 0.75), 0.16, 0.16, F.U, { warp: 0.1 });
      block(C, F.at(u, v, -0.3), F.U, 0.2, 0.2, 0.42);
    }
    for (const y of [0, 0.5]) {
      C.wood(F.P(u, -0.62, y0 + y - 0.07), F.P(u, 0.62, y0 + y - 0.07), 0.14, 0.2, UP, { warp: 0 });
      C.iron(F.P(u + 0.11, -0.5, y0 + y - 0.07), F.P(u + 0.11, 0.5, y0 + y - 0.07), 0.06, 0.012, UP, { cl: CL.MID });
    }
    C.wood(F.P(u, -0.45, y0 - 0.5), F.P(u, 0.45, y0 - 0.15), 0.1, 0.06, F.U);
  }
  for (let k = 0; k < 4; k++) {
    const v = -0.3 + k * 0.2,
      sh = R.s(0.2);
    rail(C, F.P(-L / 2 + sh, v, y0), F.P(L / 2 + sh, v + R.s(0.02), y0), 0, F.s + k);
  }
  for (let k = 0; k < 2; k++) {
    const v = -0.25 + k * 0.3,
      sh = R.s(0.3);
    rail(C, F.P(-L / 2 + sh, v, y0 + 0.5), F.P(L / 2 - 0.8 + sh, v, y0 + 0.5), 0, F.s + 9 + k);
  }
  return y0 + 0.75 - F.G(0, 0);
}

function scrap(C, F) {
  const R = C.R;
  for (let k = 0; k < 3; k++) {
    const l = R.r(0.8, 1.6),
      v = k * 0.3;
    rail(C, F.at(-l / 2, v, 0.05), F.at(l / 2, v + R.s(0.3), 0.05 + (k === 2 ? 0.1 : 0)), 1.4 + R.s(0.2), F.s);
  }
  for (let k = 0; k < 8; k++) {
    const p = F.at(R.s(0.4) + 1.2, R.s(0.3), 0.02 + k * 0.015),
      a = rot(F.U, R() * 3);
    C.iron(mad(p, a, -0.3), mad(p, a, 0.3), 0.02, 0.08, UP, { cl: CL.MID });
  }
}

function planks(C, F) {
  const R = C.R,
    y0 = bearers(C, F, 0.5, 1.0);
  for (let k = 0; k < 5; k++)
    for (let i = 0; i < 4 - (k > 3 ? 2 : 0); i++) {
      const v = -0.36 + i * 0.24,
        sh = R.s(0.15),
        l = R.r(1.3, 1.6);
      C.wood(F.P(sh - l, v, y0 + 0.03 + k * 0.06), F.P(sh + l, v + R.s(0.03), y0 + 0.03 + k * 0.06), 0.055, 0.22, UP, {
        age: R.r(0.5, 0.9),
      });
    }
}

/* 
                                                                                                         
                                                                                                              
 */
function heap(C, F, ra, rb, h) {
  const { g } = C,
    R = rng(6160),
    k = 0.72; //
  //
  {
    const O = C.R,
      seed = O() * 50;
    for (let n = 0; n < 700; n++) {
      const u = O.s(ra * 1.2),
        v = O.s(rb * 1.2),
        q = Math.hypot(u / ra, v / rb) + 0.12 * f2(u * 0.7 + seed, v * 0.7, 5);
      if (q > 1.2 || (q > 1 && O() < 0.6)) continue;
      for (let i = 0; i < 6; i++) O();
      C.W.R();
    }
  }
  const loads = [
    [-0.5, -0.1, 0.95],
    [-0.05, -0.3, 0.78],
    [0.45, -0.15, 0.88],
    [-0.3, 0.4, 0.5],
    [0.8, 0.4, 0.36],
    [-0.85, 0.35, 0.38],
  ].map(([u, v, q]) => [u * ra + R.s(0.12), v * rb + R.s(0.1), h * q * 1.25, R() * 9]);
  const bite = [0.3, rb * 0.6],
    bd = (u, v) => Math.hypot(u - bite[0], (v - bite[1]) / 0.8) + 0.15 * f2(u * 2, v * 2, 64);
  const H = (u, v) => {
    let y = -1;
    for (const [cu, cv, ch, ph] of loads) {
      const du = (u - cu) * 0.9,
        dv = v - cv,
        d = Math.sqrt(du * du + dv * dv);
      if (ch - k * (d - 0.3) < Math.max(y, -1) - 0.15) continue;
      const a = Math.atan2(dv, du);
      const rill =
        (0.07 * Math.sin(a * 11 + ph) + 0.05 * Math.sin(a * 17 + ph * 3)) * sstep(0.2, 1.0, d) +
        0.14 * Math.sin(a * 3 + ph * 2);
      const c = ch - k * (d + rill * Math.min(1, d)),
        top = ch - 0.24,
        m = c > top ? top + (c - top) * 0.22 : c,
        e = Math.max(0, 0.15 - Math.abs(y - m));
      y = Math.max(y, m) + e * e * 1.6;
    }
    y = Math.min(y, 0.06 + Math.max(0, bd(u, v) - 0.55) * 0.95);
    return y + 0.07 * f2(u * 1.4, v * 1.4, 61) + 0.03 * f2(u * 4, v * 4, 62);
  };
  const E = 1.5,
    nu = 36,
    nv = 26,
    W1 = nv + 1,
    U = (i) => ((i / nu) * 2 - 1) * ra * E,
    Vv = (j) => ((j / nv) * 2 - 1) * rb * E;
  const G0 = new Float32Array((nu + 1) * W1),
    Y0 = new Float32Array((nu + 1) * W1);
  //
  for (let i = 0; i <= nu; i += 2) for (let j = 0; j <= nv; j += 2) G0[i * W1 + j] = F.G(U(i), Vv(j));
  for (let i = 0; i <= nu; i += 2)
    for (let j = 1; j < nv; j += 2) {
      const q = i * W1 + j;
      G0[q] = (G0[q - 1] + G0[q + 1]) / 2;
    }
  for (let i = 1; i < nu; i += 2)
    for (let j = 0; j <= nv; j++) {
      const q = i * W1 + j;
      G0[q] = (G0[q - W1] + G0[q + W1]) / 2;
    }
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) Y0[i * W1 + j] = H(U(i), Vv(j));
  const look = (A, u, v) => {
    const x = clamp(((u / (ra * E) + 1) / 2) * nu, 0, nu - 1e-3),
      z = clamp(((v / (rb * E) + 1) / 2) * nv, 0, nv - 1e-3),
      i = x | 0,
      j = z | 0,
      q = i * W1 + j;
    return lerp(lerp(A[q], A[q + 1], z - j), lerp(A[q + W1], A[q + W1 + 1], z - j), x - i);
  };
  C.reset({ mat: M.EARTH, l: F.l });
  g.grid(
    nu,
    nv,
    (i, j) => {
      const q = i * W1 + j,
        y = Y0[q],
        u = U(i),
        v = Vv(j),
        dug = 1 - sstep(0.6, 1.6, bd(u, v));
      return [
        F.P(u, v, G0[q] + Math.max(y, -0.12) + 0.03),
        u * 3.6,
        v * 3.6,
        { s: F.s + u, soot: 0, lime: 1.6, damp: 1.5 - 0.4 * dug, grow: 0, ao: 0.45 + 0.3 * sstep(0, 0.7, y) },
      ];
    },
    UP,
    (i, j) => {
      const q = i * W1 + j;
      return Y0[q] < -0.1 && Y0[q + 1] < -0.1 && Y0[q + W1] < -0.1 && Y0[q + W1 + 1] < -0.1;
    },
  );
  const top = (u, v) => look(G0, u, v) + Math.max(0, look(Y0, u, v)) + 0.03,
    at = (u, v, dy = 0) => F.P(u, v, top(u, v) + dy);
  const nAt = (u, v) => {
    const a = (top(u - 0.12, v) - top(u + 0.12, v)) / 0.24,
      b = (top(u, v - 0.12) - top(u, v + 0.12)) / 0.24;
    return nrm([F.U[0] * a + F.V[0] * b, 1, F.U[2] * a + F.V[2] * b]);
  };
  //
  for (let n = 0, tries = 0; n < 2200 && tries < 9000; tries++) {
    const u = R.s(ra * E * 0.97),
      v = R.s(rb * E * 0.97),
      y = look(Y0, u, v);
    if (y < -0.3 || (y < 0 && R() < -y * 3.3) || (v < -0.9 && R() < 0.8)) continue;
    const r = lerp(0.08, 0.055, clamp(y / h)) * R.r(0.7, 1.4),
      dug = 1 - sstep(0.6, 1.6, bd(u, v)),
      N = nAt(u, v);
    const a = R() * 6.283,
      Y = nrm([N[0] + R.s(0.7), N[1] + 0.2, N[2] + R.s(0.7)]),
      X = nrm(cross(Y, [Math.cos(a), 0.2, Math.sin(a)]));
    g.put(
      'chip',
      at(u, v, -r * 0.1),
      mul(X, r * R.r(1, 1.5)),
      mul(Y, r * R.r(0.7, 1.1)),
      mul(cross(X, Y), r * R.r(0.7, 1)),
      {
        seed: R(),
        tone: clamp(0.5 * dug + (R() + R() - 1) * 1.2, -0.6, 1.3),
        hue: R(),
        s: F.s,
        grow: -1,
        damp: 0.5,
        ao: 0.85,
      },
    );
    n++;
  }
  //
  const b = at(bite[0] - 0.1, bite[1] - 0.45),
    d = nrm(add(UP, mul(F.V, 0.35)));
  C.iron(up(b, -0.1), mad(b, d, 0.25), 0.24, 0.015, F.U, { cl: CL.MID });
  C.wood(mad(b, d, 0.25), mad(b, d, 1.2), 0.04, 0.04, F.U, { shape: SHAPE.ROD, cheap: 0, age: 0.5, cl: CL.MID });
  return h;
}

function wheel(C, c, ax, r, w = 0.05, spokes = 8) {
  const g = C.g,
    A = nrm(cross(ax, UP)),
    B = cross(ax, A),
    N = 16;
  C.reset({ mat: M.IRON, s: C.s, tone: 0.6 });
  const dir = (k) => {
    const t = (k / N) * 6.2832;
    return add(mul(A, Math.cos(t)), mul(B, Math.sin(t)));
  };
  for (const [r0, o0, r1, o1, nr, no] of [
    [r, -w, r, w, 1, 0],
    [r + 0.025, -w - 0.015, r + 0.025, -w, 1, 0],
    [r - 0.04, w, r, w, 0, 1],
    [r - 0.04, -w - 0.015, r + 0.025, -w - 0.015, 0, -1],
    [r - 0.04, -w, r - 0.04, w, -1, 0],
  ])
    g.grid(N, 1, (i, j) => {
      const d = dir(i);
      return [mad(mad(c, d, j ? r1 : r0), ax, j ? o1 : o0), i * 0.1, j * 0.1, null, add(mul(d, nr), mul(ax, no))];
    });
  g.tube(mad(c, ax, -w * 1.4), mad(c, ax, w * 1.4), r * 0.22, r * 0.22, 8);
  for (let k = 0; k < spokes; k++) {
    const d = dir((k * N) / spokes);
    g.bar(mad(c, d, r * 0.15), mad(c, d, r - 0.03), 0.018, 0.012, ax, null, false);
  }
}

/*                                                             */
function handcar(C, F) {
  const { g } = C,
    r = F.range(1.2, 1.0),
    y0 = r.hi + 0.18;
  for (const v of [-RAIL_C, RAIL_C]) {
    C.tie(F.P(-1.5, v, y0 - 0.09), F.P(1.5, v, y0 - 0.09));
    rail(C, F.P(-1.5, v, y0), F.P(1.5, v, y0), 0, F.s);
    for (const u of [-1, 1]) {
      const gg = F.G(u, v) - 0.3;
      block(C, F.P(u, v, gg), F.U, 0.2, 0.2, y0 - 0.18 - gg);
    }
  }
  const wr = 0.26,
    ya = y0 + RAIL_H + wr,
    yd = ya + 0.3;
  for (const u of [-0.62, 0.62]) {
    for (const k of [-1, 1]) wheel(C, F.P(u, k * RAIL_C, ya), mul(F.V, k), wr);
    C.rod(F.P(u, -RAIL_C, ya), F.P(u, RAIL_C, ya), 0.03);
  }
  const q = { gnd: y0 - 1, warp: 0.1 };
  for (const v of [-0.55, 0.55]) C.wood(F.P(-1.35, v, yd - 0.12), F.P(1.35, v, yd - 0.12), 0.16, 0.09, UP, q);
  for (const u of [-0.95, 0, 0.95]) C.wood(F.P(u, -0.85, yd - 0.1), F.P(u, 0.85, yd - 0.1), 0.12, 0.1, UP, q);
  for (let i = 0; i < 8; i++) {
    const v = -0.77 + i * 0.22;
    C.wood(F.P(-1.05, v, yd), F.P(1.05, v, yd), 0.045, 0.205, UP, { ...q, walk: 0.6 });
  }
  //
  const top = yd + 0.95;
  for (const v of [-0.22, 0.22]) {
    for (const k of [-1, 1]) C.wood(F.P(k * 0.5, v, yd), F.P(k * 0.06, v, top), 0.09, 0.07, F.V, q);
    C.wood(F.P(-0.32, v, yd + 0.4), F.P(0.32, v, yd + 0.4), 0.08, 0.05, UP, q);
  }
  C.rod(F.P(0, -0.3, top), F.P(0, 0.3, top), 0.03);
  const tilt = 0.22,
    bm = (t) => F.P(t, 0, top + 0.05 + t * tilt);
  C.wood(bm(-0.85), bm(0.85), 0.11, 0.09, UP, q);
  for (const k of [-1, 1]) {
    const e = bm(k * 0.85);
    C.wood(mad(e, F.V, -0.65), mad(e, F.V, 0.65), 0.05, 0.05, UP, { ...q, shape: SHAPE.ROD, cheap: 0 });
  }
  C.rod(bm(0.3), F.P(0.55, 0, ya), 0.018);
  C.reset({ mat: M.IRON, s: F.s, tone: 0.7 });
  g.tube(F.P(0.62, -0.05, ya), F.P(0.62, 0.05, ya), 0.2, 0.2, 12);
  C.crate(F.P(-0.75, 0.5, yd + 0.02), F.U, 0.22, 0.2, 0.3);
  return top + 0.3 - F.G(0, 0);
}

function barrow(C, F) {
  const y = F.G(0, 0),
    q = { warp: 0.1 };
  wheel(C, F.P(0.6, 0, y + 0.22), F.V, 0.22, 0.03, 6);
  for (const k of [-1, 1]) {
    C.wood(F.P(0.65, k * 0.08, y + 0.24), F.P(-0.9, k * 0.3, y + 0.5), 0.06, 0.05, UP, q);
    C.wood(F.P(-0.35, k * 0.22, y), F.P(-0.35, k * 0.22, y + 0.4), 0.05, 0.05, F.U, q);
  }
  C.reset({ mat: M.IRON, s: F.s, tone: 0.85 });
  const lo = [
      [-0.35, -0.2],
      [0.25, -0.2],
      [0.25, 0.2],
      [-0.35, 0.2],
    ].map(([u, v]) => F.P(u, v, y + 0.42)),
    hi = [
      [-0.5, -0.36],
      [0.5, -0.36],
      [0.5, 0.36],
      [-0.5, 0.36],
    ].map(([u, v]) => F.P(u, v, y + 0.7));
  C.g.poly(lo, UP);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    C.g.poly([lo[i], lo[j], hi[j], hi[i]], sub(lo[i], F.P(0, 0, y + 0.6)));
  }
}

/*                                         */
function store(C, F, hu, hv, wall, rise, hut = false) {
  const { g } = C,
    R = C.R,
    r = F.range(hu, hv),
    y0 = lerp(r.lo, r.hi, 0.6);
  if (C.cap) {
    const room = C.cap(F.P(0, 0, y0), wall + rise);
    if (room < wall + rise) {
      const k = Math.max(0.7, room / (wall + rise));
      wall *= k;
      rise *= k;
    }
  }
  const P = (u, v, y) => F.P(u, v, y0 + y),
    bot = r.lo - y0 - 0.6;
  const door = { u: hut ? -0.45 : 0, w: 0.42, h: Math.min(1.8, wall - 0.12) },
    win = hut ? { u: 0.7, w: 0.25, y: 1.0, h: 0.5 } : null;
  const roof = (v) => wall + rise * (1 - Math.abs(v) / hv);
  const sides = [
    [F.V, F.U, hv, hu, 0],
    [mul(F.V, -1), F.U, hv, hu, 1],
    [F.U, F.V, hu, hv, 2],
    [mul(F.U, -1), F.V, hu, hv, 3],
  ];
  for (const [N, A, off, half, id] of sides) {
    const gable = id > 1,
      topAt = (u) => (gable ? roof(u) : wall);
    const hole = (u, y) =>
      id === 0 &&
      ((Math.abs(u - door.u) < door.w && y < door.h) ||
        (win && Math.abs(u - win.u) < win.w && y > win.y && y < win.y + win.h));
    const at = (u, y, d = 0) => up(mad(mad(F.o, N, off + d), A, u), y0 - F.o[1] + y);
    const wx = (u, y) => ({
      s: F.s + u,
      l: 0.1,
      depth: wall - y + 1,
      hag: y + 2.5,
      soot: 0.3,
      grow: 0.15,
      ao: 0.75 + 0.25 * sstep(0, 0.6, y),
    });
    const f = face({
      u0: -half,
      u1: half,
      v0: bot,
      v1: wall + (gable ? rise : 0),
      out: N,
      P: (u, y) => at(u, y),
      wx,
      inside: (u, y) => y < topAt(u) && !hole(u, y),
    });
    C.reset({ mat: M.MORT });
    g.poly(
      [at(-half, bot), at(half, bot), at(half, wall), ...(gable ? [at(0, wall + rise)] : []), at(-half, wall)],
      N,
      null,
      wx(0, 1),
    );
    lay(g, f, {
      R,
      course: 0.3,
      vary: 0.25,
      aspect: [1.2, 2.3],
      depth: [0.03, 0.06],
      kind: K.ASH,
      rough: 0.8,
      tone: () => -0.15,
      quoin: [0.5, 0.32],
      quoinKind: K.ASH,
      step: 0.15,
      v0: bot + 0.3,
    });
    if (id === 0) {
      stone(g, f, door.u, door.h + 0.12, door.w + 0.2, 0.12, 0.12, { kind: K.DRESS, seed: R(), tone: 0.6 });
      C.reset({ mat: M.HOLE });
      g.poly(
        [
          at(door.u - door.w, 0, 0.01),
          at(door.u + door.w, 0, 0.01),
          at(door.u + door.w, door.h, 0.01),
          at(door.u - door.w, door.h, 0.01),
        ],
        N,
      );
      for (let i = 0; i < 5; i++) {
        const u = door.u - door.w + (i + 0.5) * door.w * 0.4;
        C.wood(at(u, 0, 0.04), at(u, door.h - 0.02, 0.04), door.w * 0.4 - 0.01, 0.04, A, { warp: 0.1, gnd: y0 });
      }
      for (const y of [0.3, door.h - 0.3])
        C.iron(at(door.u - door.w, y, 0.07), at(door.u + 0.1, y, 0.07), 0.05, 0.015, UP, { cl: CL.MID });
      stone(g, f, door.u, 0.02, door.w + 0.15, 0.08, 0.4, { kind: K.DRESS, seed: R() });
      if (win) {
        C.reset({ mat: M.HOLE });
        g.poly(
          [
            at(win.u - win.w, win.y, 0.01),
            at(win.u + win.w, win.y, 0.01),
            at(win.u + win.w, win.y + win.h, 0.01),
            at(win.u - win.w, win.y + win.h, 0.01),
          ],
          N,
        );
        C.wood(at(win.u, win.y, 0.05), at(win.u, win.y + win.h, 0.05), 0.04, 0.04, A);
        C.wood(at(win.u - win.w, win.y + win.h / 2, 0.05), at(win.u + win.w, win.y + win.h / 2, 0.05), 0.04, 0.04, UP);
        stone(g, f, win.u, win.y - 0.06, win.w + 0.1, 0.06, 0.16, { kind: K.DRESS, seed: R() });
        stone(g, f, win.u, win.y + win.h + 0.08, win.w + 0.12, 0.08, 0.12, { kind: K.DRESS, seed: R() });
      }
      tools(C, at(hut ? 0.25 : 0.85, 1.2, 0.12), at(hut ? 0.3 : 0.9, 0, 0.5), A);
    }
  }
  //
  const ov = 0.3,
    sl = rise / hv,
    R2 = hut ? null : rng(5150);
  //
  //
  let key = null;
  const slate = (o, X, Y, Z, q) =>
    g.put('stone', o, X, Y, Z, { s: F.s, l: 0.1, kind: K.SLATE, depth: 30, hag: 8, key, ...q });
  for (const k of [-1, 1]) {
    const D = nrm(add(mul(F.V, k), [0, -sl, 0])),
      N = nrm(add(mul(F.V, k * sl), UP)),
      run = (hv + ov) * Math.hypot(1, sl),
      ridge = P(0, 0, wall + rise + 0.06);
    const rp = (u, t, d = 0) => mad(mad(mad(ridge, F.U, u), D, t), N, d);
    C.reset({ mat: M.WOOD, tone: 0.3, s: F.s });
    g.bar(rp(-hu - ov, run / 2), rp(hu + ov, run / 2), 0.04, run / 2, N);
    const rows = Math.ceil(run / 0.32);
    for (let i = 0; i < rows; i++) {
      const t = run - ((i + 0.5) * run) / rows;
      for (let u = -hu - ov - (i % 2) * 0.2; u < hu + ov;) {
        const w = R.r(0.35, 0.6),
          a = Math.max(u, -hu - ov),
          b = Math.min(u + w, hu + ov);
        u += w;
        if (b - a < 0.1) continue;
        const held = g.put(
          'stone',
          rp((a + b) / 2, t, 0.04 + i * 0.004),
          mul(F.U, (b - a) / 2 - 0.008),
          mul(D, (run / rows) * 0.62),
          mul(N, 0.05),
          {
            s: F.s,
            l: 0.1,
            tone: R.r(0.02, 0.3),
            hue: R() * 0.4,
            kind: K.RUB,
            rough: 0.4,
            seed: R(),
            grow: 0.3,
            damp: 1,
            soot: 1,
            ao: 0.6,
            depth: 30,
            hag: 8,
            ghost: !hut,
          },
        );
        key ||= held;
      }
    }
    if (!hut) {
      const nr = Math.ceil(run / 0.26);
      for (let i = 0; i < nr; i++) {
        const t = run - ((i + 0.5) * run) / nr;
        for (let u = -hu - ov - (i % 2) * 0.2; u < hu + ov;) {
          const w = R2.r(0.25, 0.65),
            a = Math.max(u, -hu - ov),
            b = Math.min(u + w, hu + ov);
          u += w;
          if (b - a < 0.1) continue;
          //
          const lift = R2.r(0.06, 0.14),
            D2 = nrm(mad(mad(D, N, lift), F.U, R2.s(0.06))),
            N2 = nrm(mad(N, D, -lift));
          slate(
            rp((a + b) / 2, t, 0.06 + i * 0.006),
            mul(F.U, (b - a) / 2 - 0.006),
            mul(D2, (run / nr) * 0.7),
            mul(N2, 0.03),
            {
              tone: R2.r(0.06, 0.9),
              hue: R2() * 0.4,
              rough: 0.7,
              sl: R2.s(0.15),
              sr: R2.s(0.15),
              seed: R2(),
              grow: R2() < 0.15 ? 0.4 : 0,
              damp: 0.5,
              ao: 0.7,
            },
          );
        }
      }
    }
    for (let u = -hu; u <= hu + 0.01; u += hu / 2)
      C.wood(rp(u, 0.1, -0.08), rp(u, run - 0.05, -0.08), 0.09, 0.07, N, { gnd: y0 - 3 });
  }
  if (hut) {
    C.reset({ mat: M.DRESS, aux: 0.6, tone: 0.4, s: F.s, l: 0.1, grow: 0.3 });
    g.bar(P(-hu - ov, 0, wall + rise + 0.14), P(hu + ov, 0, wall + rise + 0.14), 0.05, 0.12);
  } else
    for (let u = -hu - ov; u < hu + ov - 0.05; u += 0.5)
      for (const k of [-1, 1]) {
        const D = nrm(add(mul(F.V, k), [0, -sl, 0])),
          N = nrm(add(mul(F.V, k * sl), UP));
        slate(mad(P(u + 0.25, 0, wall + rise + 0.13), D, 0.1), mul(F.U, 0.26), mul(D, 0.14), mul(N, 0.06), {
          tone: R2.r(0.3, 0.9),
          hue: 0.3,
          rough: 0.5,
          seed: R2(),
          damp: 0.4,
          ao: 0.75,
        });
      }
  if (hut) {
    const c = P(hu * 0.55, -hv * 0.4, wall + rise * 0.5);
    C.rod(c, up(c, rise * 0.5 + 0.7), 0.08, { cast: 1 });
    C.stock(SHAPE.ROD, MAT.IRON, up(c, rise * 0.5 + 0.75), UP, F.U, 0.1, 0.14, 0.14, { taper: 0.9 });
  }
  //
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 7 - (i > 3 ? 3 : 0); j++) {
      const v = -hv + 0.2 + j * 0.17 + (i % 2) * 0.08,
        c = P(hu + 0.35, v, 0.08 + i * 0.15 + (F.G(hu + 0.35, v) - y0));
      C.wood(mad(c, F.U, -0.22), mad(c, F.U, 0.22 + R.s(0.04)), 0.16, 0.14, [R.s(), 1, 0.3], {
        shape: SHAPE.ROD,
        cheap: 0,
        cl: CL.MID,
        age: R.r(0.4, 0.8),
      });
    }
  return wall + rise;
}

//
const DIG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
const SEG = {
  a: [0, 1, 1, 1],
  b: [1, 1, 1, 0.5],
  c: [1, 0.5, 1, 0],
  d: [0, 0, 1, 0],
  e: [0, 0.5, 0, 0],
  f: [0, 1, 0, 0.5],
  g: [0, 0.5, 1, 0.5],
};
const paint = (C, c, wear = 0.5) => C.reset({ mat: M.PAINT, soot: c[0], lime: c[1], damp: c[2], tone: wear, s: C.s });
const WHITE = [0.5, 0.48, 0.43],
  BLACK = [0.03, 0.03, 0.03],
  RED = [0.26, 0.07, 0.045];
/*                                       */
function digits(C, txt, c, A, B, h) {
  paint(C, BLACK, 0.4);
  const w = h * 0.5,
    adv = w * 1.6,
    N = cross(A, B);
  [...txt].forEach((ch, i) => {
    const o = mad(mad(c, A, (i - txt.length / 2) * adv + w * 0.3), B, -h / 2);
    for (const k of DIG[+ch] || '') {
      const [x0, y0, x1, y1] = SEG[k];
      C.g.bar(
        mad(mad(o, A, x0 * w), B, y0 * h),
        mad(mad(o, A, x1 * w), B, y1 * h),
        h * 0.07,
        0.004,
        k === 'a' || k === 'd' || k === 'g' ? B : A,
        null,
        false,
      );
    }
  });
}

function posts(C) {
  const { g, T, PLAN } = C,
    R = C.R,
    G = PLAN.gallery,
    V = PLAN.viaduct,
    cl = (PLAN.clear?.halfWidth ?? 3) + 0.15;
  const ok = (s, l) => {
    const y = C.gR(s, l);
    return (
      s < PLAN.s1 - 1 && y > -2.2 && y < 0.6 && !(s > G.s0 - 2 && s < G.s1 + 1.5) && !(s > V.s0 - 1 && s < V.s1 + 1)
    );
  };
  const find = (s, l) => {
    for (const d of [0, 1, -1, 2, -2, 3, -3, 4])
      for (const e of [0, 0.4, -0.3]) if (ok(s + d, l + Math.sign(l) * e)) return [s + d, l + Math.sign(l) * e];
    return null;
  };
  //
  const mile = (s, l, txt) => {
    const q = find(s, l);
    if (!q) return;
    [s, l] = q;
    C.s = s;
    const b = C.at(s, l, -0.3),
      N = nrm(add(mul(T.R(s), -Math.sign(l)), mul(T.H(s), 0.8))),
      A = nrm(cross(UP, N)),
      h = 1.25;
    paint(C, WHITE, 0.55);
    g.box(up(b, h / 2), mul(A, 0.2), [0, h / 2, 0], mul(N, 0.11), null, true);
    g.tube(mad(up(b, h), N, -0.11), mad(up(b, h), N, 0.11), 0.2, 0.2, 12);
    paint(C, BLACK, 0.6);
    g.box(up(b, 0.25), mul(A, 0.205), [0, 0.25, 0], mul(N, 0.115), null, true);
    for (const k of [1, -1]) digits(C, txt, mad(up(b, h - 0.12), N, k * 0.115), mul(A, k), UP, 0.17);
    C.foot(s, l, 0.4, 0.4);
    C.anchor('ascentMilepost' + txt, up(b, h));
  };
  //
  const grade = (s, l, h = 2.1) => {
    const q = find(s, l);
    if (!q) return;
    [s, l] = q;
    C.s = s;
    const b = C.at(s, l),
      H = T.H(s),
      Rr = T.R(s);
    C.wood(up(b, -0.4), up(b, h), 0.12, 0.12, H, { warp: 0.1 });
    for (const k of [-1, 1]) {
      const gr = (T.rail(s + k * 20) - T.rail(s)) / 20,
        d = nrm(add(mul(H, k), [0, clamp(gr * 12, -0.3, 0.3), 0])),
        B = nrm(cross(Rr, mul(d, k)));
      const c = mad(up(b, h - 0.25), d, 0.45);
      paint(C, WHITE, 0.55);
      g.box(c, mul(d, 0.4), mul(B, 0.11), mul(Rr, 0.02));
      paint(C, BLACK, 0.5);
      g.box(mad(c, B, -0.1), mul(d, 0.4), mul(B, 0.015), mul(Rr, 0.023));
      const txt = String(Math.round(Math.abs(gr) * 1000));
      for (const f of [1, -1]) {
        const A = nrm(cross(UP, mul(Rr, f))),
          A2 = mul(d, Math.sign(dot(A, d)));
        digits(C, txt, mad(c, Rr, f * 0.024), A2, nrm(cross(mul(Rr, f), A2)), 0.12);
      }
    }
    C.foot(s, l, 0.3, 0.3);
  };
  const snow = (s, l, h = 2.3) => {
    if (!ok(s, l)) return;
    C.s = s;
    const b = C.at(s, l, -0.3),
      d = nrm([R.s(0.06), 1, R.s(0.06)]);
    C.wood(b, mad(b, d, h - 0.6), 0.07, 0.07, T.H(s), { shape: SHAPE.ROD, cheap: 0 });
    for (let i = 0; i < 3; i++) {
      paint(C, i % 2 ? WHITE : RED, 0.6);
      g.tube(mad(b, d, h - 0.6 + i * 0.3), mad(b, d, h - 0.3 + i * 0.3), 0.036, 0.034, 6);
    }
  };
  const Y = PLAN.yard || { s0: V.s1 + 2, s1: V.s1 + 16 },
    Wy = PLAN.westYard || { s0: G.s1 + 1, s1: V.s0 - 1 };
  mile(Y.s0 + 0.5, -cl - 0.1, '47');
  grade(Y.s1 + 1.5, -cl - 0.1, 1.9);
  grade(Wy.s0 + 1, -cl - 0.1);
  mile(G.s0 - 12, -cl - 0.2, '46');
  for (let s = Y.s1 + 3.5; s < PLAN.s1 - 2; s += 5) snow(s, -cl - 0.25, 2.2);
  snow(Y.s0 + 6.3, -cl - 0.2, 2.2);
  for (let s = G.s1 + 3; s < V.s0 - 1; s += 5) snow(s, -cl - 0.2);
  for (let s = G.s0 - 5; s > Math.max(PLAN.s0 + 5, G.s0 - 70); s -= 12) {
    snow(s + R.s(1), cl + 0.8);
    snow(s + 6, -cl - 0.3);
  }
}
