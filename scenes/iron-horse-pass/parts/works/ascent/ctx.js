//
import * as L from '../../../layout.js';
import * as G from '../../../world/geo/ascent.js';
import * as VW from '../../../world/geo/ascent-views.js';
import { MAT, SHAPE, CL, keyOf } from '../kit.js';
import { makeField } from './weather.js';
import {
  Geo,
  trackFrame,
  templates,
  VW as STRIDE,
  M,
  K,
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
  n2,
  f2,
  UP,
} from './geo.js';

export function makeCtx(X) {
  const { W, site } = X,
    PLAN = G.PLAN;
  const S0 = Math.floor(Math.min(PLAN.gallery.s0, PLAN.viaduct.s0) - 60),
    S1 = Math.ceil(PLAN.s1 + 10);
  const T = trackFrame(S0, S1),
    g = new Geo();
  templates(g);
  const C = {
    X,
    W,
    site,
    PLAN,
    G,
    T,
    g,
    S0,
    S1,
    R: rng(1902),
    ranges: [],
    seeps: [],
    info: {},
    anchors: {},
    views: VW.VIEWS || [],
    V: VW,
  };
  C.seed = (name) => (C.R = rng(keyOf(name)));
  //
  const TT = site.T,
    tops = [TT?.ascentRock?.topAt, TT?.shelfRock?.topAt].filter((f) => typeof f === 'function');
  C.gh = (x, z) => {
    let h = site.gh(x, z);
    for (const f of tops) {
      const t = f(x, z);
      if (Number.isFinite(t)) h = clamp(t, h - 3, h + 5);
    }
    return h;
  };
  C.onRock = (s, l) => {
    const p = T.P(s, l, 0);
    return tops.some((f) => Number.isFinite(f(p[0], p[2])));
  };
  C.gA = (s, l) => {
    const p = T.P(s, l, 0);
    return C.gh(p[0], p[2]);
  }; //
  C.gR = (s, l) => C.gA(s, l) - T.rail(s); //
  C.at = (s, l, dy = 0) => {
    const p = T.P(s, l, 0);
    p[1] = C.gh(p[0], p[2]) + dy;
    return p;
  };
  C.foot = (s, l, hu, hv, k = 1) => X.foot(T.P(s, l, 0), T.H(s), T.R(s), hu, hv, k);
  C.anchor = (k, p) => {
    W.anchors[k] = C.anchors[k] = p;
  };
  C.seen = (p, size = 1) => (VW.seenPx ? VW.seenPx(p[0], p[1], p[2], size) : 20);
  /*                                                        */
  C.part = (fn, cast = true) => {
    const v0 = g.nv,
      [i, n] = g.range(fn);
    g.attr = null;
    if (!n) return;
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9],
      a = g.V.a;
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9;
    for (let k = v0 * STRIDE, e = g.nv * STRIDE; k < e; k += STRIDE) {
      const x = a[k],
        y = a[k + 1],
        z = a[k + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    lo[0] = x0;
    lo[1] = y0;
    lo[2] = z0;
    hi[0] = x1;
    hi[1] = y1;
    hi[2] = z1;
    C.ranges.push({
      i,
      n,
      c: lo.map((v, c) => (v + hi[c]) / 2),
      r: Math.hypot(...lo.map((v, c) => hi[c] - v)) / 2 + 0.5,
      cast,
    });
  };
  C.reset = (o = {}) => {
    g.attr = null;
    g.set({
      mat: M.ASH,
      ao: 1,
      depth: 20,
      hag: 20,
      soot: 0,
      lime: 0,
      damp: 0,
      grow: 0,
      s: 0,
      l: 0,
      tone: 0.5,
      aux: 0,
      ...o,
    });
  };
  //
  const F = (C.field = makeField(S0, S1 + 220, Math.min(T.rail(S0), T.rail(S1)) - 70, 100));
  /*                                                                                           */
  let annex = S1 + 2;
  const home = [];
  C.annex = (w, s) => {
    if (annex + w > S1 + 218) annex = S1 + 2;
    annex += w;
    home.push([annex - w, annex, s]);
    return annex - w / 2;
  };
  /*                                                                                              */
  C.across = (x) => {
    let s = S1;
    for (const h of home) if (x >= h[0] - 2 && x <= h[1] + 2) s = h[2];
    return { s: x, l: 1, aux: s };
  };
  C.blot = F.blot;
  C.run = F.run;
  C.fringe = F.fringe;
  C.curtain = F.curtain;
  C.climb = F.climb;
  /*                                    */
  C.seep = (s, y, side, len, width, kind = 0, k = 1) =>
    C.seeps.push({ s, y, side, len, width, kind, k, slot: C.seeps.length % 4 });
  //
  C.plant = (kind, p, size, o = {}) => {
    const R = C.R,
      a = R() * 6.283;
    let Y = nrm(o.up || UP),
      X,
      Z;
    if (kind === 'creep') {
      Z = nrm(o.out);
      Y = UP;
      X = nrm(cross(Y, Z));
    } else {
      X = nrm(cross(Y, [Math.cos(a), 0.1, Math.sin(a)]));
      Z = cross(X, Y);
    }
    const w = size * (o.w || 1);
    (o.skip ? () => {} : (...a) => g.put(...a))(kind, p, mul(X, w), mul(Y, size * (o.h || 1)), mul(Z, w), {
      seed: R(),
      tone: R(),
      hue: o.dry ?? R.r(0.3, 0.9),
      s: o.s ?? 0,
      l: o.l ?? 0,
      ao: o.ao ?? 1,
    });
  };
  C.rock = (p, r, o = {}) => {
    const R = C.R,
      a = R() * 6.283,
      tl = o.tilt ?? 0.4;
    const Y = nrm([R.s(tl), 1, R.s(tl)]),
      X = nrm(cross(Y, [Math.cos(a), 0, Math.sin(a)])),
      Z = cross(X, Y);
    const put = o.skip ? () => {} : (...a) => g.put(...a); //
    put(
      'rock' + R.i(3),
      p,
      mul(X, r * R.r(1.0, 1.5)),
      mul(Y, r * (o.flat || R.r(0.6, 0.9))),
      mul(Z, r * R.r(0.8, 1.1)),
      {
        seed: R(),
        tone: o.tone ?? R.r(0.2, 0.8),
        hue: R(),
        s: o.s ?? 0,
        grow: o.grow ?? 0.2,
        damp: o.damp ?? 0,
        ao: o.ao ?? 1,
      },
    );
  };
  //
  const o0 = (o) => ({ s: C.s ?? 0, lineside: true, flex: null, seed: C.R(), ...o });
  C.wood = (a, b, w, d = w, hint = UP, o = {}) => {
    const R = C.R,
      z = R() + R() - 1;
    return W.beam(
      a,
      b,
      w,
      d,
      hint,
      o0({
        age: clamp(0.85 + R.s(0.12)),
        wear: R.r(0.6, 0.95),
        warp: R.r(0.2, 0.5),
        cheap: 1,
        patina: clamp(0.55 + z * 0.25, 0.05, 1),
        shade: clamp((1.15 + z * 0.2) * (o.k || 1), 0.3, 3.5),
        rot: R.r(0, 0.3),
        young: 0.05,
        wet: 0.25,
        gnd: C.gh(a[0], a[2]),
        ...o,
      }),
    );
  };
  C.tie = (a, b, o = {}) =>
    C.wood(a, b, 0.178, 0.23, o.hint || UP, { shape: SHAPE.TIE, creo: 0.9, age: C.R.r(0.4, 0.9), soot: 0.3, ...o });
  C.iron = (a, b, w, d = w, hint = UP, o = {}) => W.beam(a, b, w, d, hint, o0({ mat: MAT.IRON, ...o }));
  C.rod = (a, b, r, o = {}) => W.rod(a, b, r, o0(o));
  C.stock = (sh, mat, p, ax, ay, l, hy, hz, o) => W.part(sh, mat, p, ax, ay, l, hy, hz, o0(o));
  C.log = (a, b, r, o) =>
    W.beam(
      a,
      b,
      r * 2,
      r * 2,
      [C.R.s(0.5), 1, C.R.s(0.5)],
      o0({
        shape: SHAPE.ROD,
        age: 1,
        wear: 0.95,
        warp: 0.6,
        taper: 0.45,
        wet: 0.3,
        rot: 0.3,
        patina: 0.9,
        young: 0.1,
        ...o,
      }),
    );
  C.finish = () => {
    F.finish();
    const step = 2,
      n = Math.ceil((S1 - S0) / step) + 2,
      nb = Math.ceil((S1 - S0) / 4);
    const data = new Float32Array((n + nb + C.seeps.length * 2 + 2) * 4);
    for (let i = 0; i < n; i++) {
      const s = S0 + i * step,
        H = T.H(s);
      data.set([H[0], H[2], T.rail(s), 0], i * 4);
    } //
    const B = Array.from({ length: nb }, () => []);
    C.seeps.forEach((q, i) => {
      const at = n + nb + i * 2;
      data.set([q.s, q.y, q.len, q.width, q.side, q.kind, q.k, q.slot], at * 4);
      const hw = q.width * 0.3;
      for (let b = Math.floor((q.s - hw - S0) / 4); b <= Math.floor((q.s + hw - S0) / 4); b++)
        if (B[b]) B[b].push([at, q]);
    });
    B.forEach((l, b) => {
      const c = S0 + b * 4 + 2;
      l.sort((x, y) => Math.abs(x[1].s - c) - x[1].k * 3 - (Math.abs(y[1].s - c) - y[1].k * 3));
      for (let k = 0; k < 4; k++) data[(n + b) * 4 + k] = l[k] ? l[k][0] : -1;
    });
    return { g, annex, ranges: C.ranges, field: F, table: { s0: S0, step, n, nb, data } };
  };
  return C;
}

/*                                                                                                   */
export function sweep(C, s0, s1, sd, prof, o = {}) {
  const { g, T } = C,
    n = Math.max(1, Math.ceil((s1 - s0) / (o.step || 2)));
  const Y = o.Y || ((s, y) => T.rail(s) + y),
    Lf = o.L || ((s, l) => l);
  let acc = 0;
  for (let k = 0; k + 1 < prof.length; k++) {
    const [a, b] = [prof[k], prof[k + 1]],
      dl = b[0] - a[0],
      dy = b[1] - a[1],
      L = Math.hypot(dl, dy);
    if (L < 1e-4) continue;
    //
    const nl = (dy / L) * (o.flip ? -1 : 1),
      ny = (-dl / L) * (o.flip ? -1 : 1);
    g.grid(n, 1, (i, j) => {
      const s = lerp(s0, s1, i / n),
        q = j ? b : a,
        l = sd * Lf(s, q[0]),
        p = T.A(s, l, Y(s, q[1]));
      const w = o.wx ? o.wx(s, l, p, k) : {};
      return [p, s + (o.uo || 0), acc + j * L + (o.vo || 0), { s, l, ...w, ...(o.a || {}) }, T.D(s, 0, sd * nl, ny)];
    });
    acc += L;
  }
  if (o.caps)
    for (const [s, sg] of [
      [s0, -1],
      [s1, 1],
    ]) {
      const P = prof.map((q) => T.A(s, sd * Lf(s, q[0]), Y(s, q[1])));
      g.poly(
        P,
        mul(T.H(s), sg),
        prof.map((q) => [q[0], q[1]]),
        { s, l: sd * prof[0][0], ...(o.wx ? o.wx(s, sd * prof[0][0], P[0], 0) : {}), ...(o.a || {}) },
      );
    }
}
