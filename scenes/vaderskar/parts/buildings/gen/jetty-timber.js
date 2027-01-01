import {
  MAT,
  VF,
  T,
  RY,
  RX,
  RZ,
  S,
  frame,
  frameY,
  chain,
  mul,
  xf,
  xfd,
  add,
  sub,
  mad,
  dot,
  cross,
  len,
  norm,
  scale,
  clamp,
  lerp,
  smooth,
  makeRng,
  hash1,
  noise2,
  noise3,
  fbm2,
  scale3,
  mix3,
  spline,
} from '../core/geo.js';
import { PANEL, MODE } from '../core/kit.js';

export const TAU = Math.PI * 2;
export const rngFor = (seed, k) => makeRng(((Math.floor(seed) * 7919 + k * 104729 + 12345) % 2147483647) + 1);
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const tint = (c, k, warm = 0) => [c[0] * k * (1 + warm), c[1] * k, c[2] * k * (1 - warm)];
export const vlerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export const WOOD = {
  silver: [0.255, 0.245, 0.228],
  pale: [0.3, 0.29, 0.27],
  grey: [0.2, 0.188, 0.172],
  dark: [0.125, 0.112, 0.098],
  brown: [0.17, 0.115, 0.075],
  fresh: [0.4, 0.27, 0.14],
  treated: [0.27, 0.235, 0.14],
  oiled: [0.22, 0.13, 0.07],
  birch: [0.5, 0.4, 0.27],
};
export const ROPE = {
  hemp: [0.3, 0.24, 0.16],
  grey: [0.26, 0.25, 0.22],
  white: [0.5, 0.49, 0.45],
  blue: [0.07, 0.12, 0.22],
  green: [0.08, 0.14, 0.1],
  orange: [0.45, 0.16, 0.05],
  black: [0.04, 0.04, 0.04],
};

export function mat(g, m, col, o = {}) {
  g.use(m, col, o.rough ?? 0.85, o.param ?? 0);
  if (o.age !== undefined) g.age = clamp(o.age);
  g.wear = o.wear ?? 0;
  g.ao = o.ao ?? 1;
  if (o.seed !== undefined) g.seed = o.seed;
  g.ext = 0;
  g.uo = 0;
  g.vo = 0;
  g.panel = 0;
  g.mode = 0;
  g.aux = 0;
  return g;
}

export const WX = {
  jetty: 0.1,
  strip: 0.125,
  dry: 0.15,
  afloat: 0.22,
  ashore: 0.28,
  inner: 0.34,
  tarp: 0.372,
  fit: 0.4,
};
export function wxSet(g, k, mode, val = 0) {
  const o = k * VF,
    V = g.v,
    m = V[o + 11];
  V[o + 21] = mode;
  if (m === MAT.enamel) V[o + 19] = clamp(val) * 0.51;
  else if (m === MAT.wood || m === MAT.deck || m === MAT.trim) V[o + 12] = clamp(val);
}
export const wxHull = (h) => clamp((h + 0.5) / 1.5);

const ADDED = new WeakMap();
export function noteJetty(layout, j) {
  if (!layout || typeof layout !== 'object' || !isFinite(j.x0) || !isFinite(j.z1)) return;
  const same = (q) =>
    (q.id !== undefined && q.id === j.id) || (q.x0 === j.x0 && q.z0 === j.z0 && q.x1 === j.x1 && q.z1 === j.z1);
  if (Array.isArray(layout.jetties) && layout.jetties.some(same)) return;
  let l = ADDED.get(layout);
  if (!l) ADDED.set(layout, (l = []));
  if (!l.some(same)) l.push({ id: j.id, x0: j.x0, z0: j.z0, x1: j.x1, z1: j.z1, w: j.w, y: j.y, added: true });
}

const TIES = new WeakMap();
export function noteTies(layout, id, t) {
  if (!layout || typeof layout !== 'object' || id === undefined) return;
  let m = TIES.get(layout);
  if (!m) TIES.set(layout, (m = new Map()));
  m.set(id, t);
}
export const tiesOf = (layout, id) =>
  layout && typeof layout === 'object' && TIES.has(layout) ? TIES.get(layout).get(id) : undefined;
export function jettiesOf(layout) {
  if (!layout || typeof layout !== 'object') return null;
  const l = Array.isArray(layout.jetties) ? layout.jetties : null,
    a = ADDED.get(layout);
  return a ? [...(l || []), ...a] : l;
}

export function face(g, P, n, uv) {
  const e = cross(sub(P[1], P[0]), sub(P[2], P[0]));
  const b = g.nv;
  for (let i = 0; i < P.length; i++)
    g.vert(
      P[i][0],
      P[i][1],
      P[i][2],
      n[0],
      n[1],
      n[2],
      uv ? uv[i][0] : P[i][0] + P[i][2] * 0.7,
      uv ? uv[i][1] : P[i][1] + P[i][2] * 0.7,
    );
  const fw = dot(e, n) >= 0;
  for (let i = 1; i < P.length - 1; i++) fw ? g.tri(b, b + i, b + i + 1) : g.tri(b, b + i + 1, b + i);
}
export function faceAuto(g, P, out, uv) {
  let n = norm(cross(sub(P[2], P[0]), sub(P[3] || P[2], P[1])));
  if (P.length === 3) n = norm(cross(sub(P[1], P[0]), sub(P[2], P[0])));
  if (out && dot(n, out) < 0) n = scale(n, -1);
  face(g, P, n, uv);
}

export function beam(g, a, b, w, t, up = [0, 1, 0], o = {}) {
  const d = sub(b, a),
    L = len(d);
  if (L < 1e-4) return;
  const X = scale(d, 1 / L);
  let h = up;
  if (Math.abs(dot(X, h)) > 0.97) h = Math.abs(X[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
  const U = norm(mad(h, X, -dot(h, X))),
    W = cross(X, U);
  const lod = g.lod;
  if (lod && !o.thin) {
    const mn = lod === 1 ? 0.05 : 0.1;
    if (w < mn) w = Math.min(mn, w * 1.8);
    if (t < mn) t = Math.min(mn, t * 1.8);
  }
  const n = lod ? (o.nLod ?? 1) : (o.n ?? 1);
  const hw = w / 2,
    ht = t / 2;
  let bev = lod || o.bev === 0 ? 0 : Math.min(o.bev ?? 0.005, hw * 0.4, ht * 0.6);
  const bottom = o.bottom ?? true,
    caps = o.caps ?? 2;
  const u0 = o.u0 ?? 0;
  const c0 = g.col,
    w0 = g.wear,
    a0 = g.age,
    ao0 = g.ao,
    e0 = g.ext;
  const bow = o.bow || 0,
    crook = o.crook || 0,
    twist = o.twist || 0,
    cup = lod ? 0 : o.cup || 0,
    taper = o.taper || 0;
  const strips = [];
  const top = [];
  const cs = cup ? (cup / hw) * 1.6 : 0;
  if (bev > 0) {
    if (o.all)
      strips.push({
        p: [
          [-hw + bev, -ht, -0.5, -0.87, -ht],
          [-hw, -ht + bev, -0.87, -0.5, -ht + bev],
        ],
        e: ht,
      });
    strips.push({
      p: [
        [-hw, o.all ? -ht + bev : -ht, -1, 0, -ht],
        [-hw, ht - bev, -1, 0, ht - bev],
      ],
      e: ht,
      side: 1,
    });
    top.push([-hw, ht - bev, -0.92, 0.38, -hw], [-hw + bev, ht, -0.3, 0.95 + 0, -hw + bev]);
    const tn = o.flat ? 0.03 : 0.3,
      ty = o.flat ? 1 : 0.95;
    top[1][2] = -tn - cs;
    top[1][3] = ty;
    if (cup) top.push([0, ht - cup, 0, 1, 0]);
    top.push([hw - bev, ht, tn + cs, ty, hw - bev], [hw, ht - bev, 0.92, 0.38, hw]);
    strips.push({ p: top, e: hw, top: 1 });
    strips.push({
      p: [
        [hw, ht - bev, 1, 0, ht - bev],
        [hw, o.all ? -ht + bev : -ht, 1, 0, -ht],
      ],
      e: ht,
      side: 1,
    });
    if (o.all)
      strips.push({
        p: [
          [hw, -ht + bev, 0.87, -0.5, -ht + bev],
          [hw - bev, -ht, 0.5, -0.87, -ht],
        ],
        e: ht,
      });
    if (bottom) {
      const k = o.all ? hw - bev : hw;
      strips.push({
        p: [
          [k, -ht, 0, -1, k],
          [-k, -ht, 0, -1, -k],
        ],
        e: hw,
        bot: 1,
      });
    }
  } else {
    strips.push({
      p: [
        [-hw, -ht, -1, 0, -ht],
        [-hw, ht, -1, 0, ht],
      ],
      e: ht,
      side: 1,
    });
    strips.push({
      p: cup
        ? [
            [-hw, ht, -cs, 1, -hw],
            [0, ht - cup, 0, 1, 0],
            [hw, ht, cs, 1, hw],
          ]
        : [
            [-hw, ht, 0, 1, -hw],
            [hw, ht, 0, 1, hw],
          ],
      e: hw,
      top: 1,
    });
    strips.push({
      p: [
        [hw, ht, 1, 0, ht],
        [hw, -ht, 1, 0, -ht],
      ],
      e: ht,
      side: 1,
    });
    if (bottom)
      strips.push({
        p: [
          [hw, -ht, 0, -1, hw],
          [-hw, -ht, 0, -1, -hw],
        ],
        e: hw,
        bot: 1,
      });
  }
  const st = [];
  const fs = o.fs && !lod ? o.fs : null;
  const N = fs ? fs.length - 1 : n;
  for (let i = 0; i <= N; i++) {
    const f = fs ? fs[i] : i / N,
      s = Math.sin(Math.PI * f);
    let c = o.path ? o.path(f) : mad(a, d, f);
    if (bow) c = mad(c, U, bow * s);
    if (crook) c = mad(c, W, crook * s);
    let Ui = U,
      Wi = W;
    if (twist) {
      const an = twist * (f - 0.5),
        co = Math.cos(an),
        si = Math.sin(an);
      Ui = add(scale(U, co), scale(W, si));
      Wi = add(scale(W, co), scale(U, -si));
    }
    if (o.path) {
      const e = 0.02,
        Xi = norm(sub(o.path(Math.min(1, f + e)), o.path(Math.max(0, f - e))));
      Wi = norm(cross(Xi, Ui));
      Ui = cross(Wi, Xi);
    }
    let col = c0,
      wear = w0,
      age = a0,
      ao = ao0;
    if (o.fn) {
      g.col = c0;
      g.wear = w0;
      g.age = a0;
      g.ao = ao0;
      o.fn(f, c);
      col = g.col;
      wear = g.wear;
      age = g.age;
      ao = g.ao;
    }
    st.push({ f, c, U: Ui, W: Wi, k: 1 - taper * f, col, wear, age, ao });
  }
  const P = (s, x, y) => [
    s.c[0] + (s.W[0] * x + s.U[0] * y) * s.k,
    s.c[1] + (s.W[1] * x + s.U[1] * y) * s.k,
    s.c[2] + (s.W[2] * x + s.U[2] * y) * s.k,
  ];
  const sideK = o.sideK ?? 1,
    sideAO = o.sideAO ?? 1;
  for (const S_ of strips) {
    if (
      o.skip &&
      ((o.skip.includes('l') && S_.side && S_.p[0][0] < 0) ||
        (o.skip.includes('r') && S_.side && S_.p[0][0] > 0) ||
        (o.skip.includes('t') && S_.top))
    )
      continue;
    g.ext = S_.e;
    const base = g.nv,
      m = S_.p.length;
    for (const s of st) {
      g.col = S_.top ? s.col : sideK !== 1 ? scale3(s.col, sideK) : s.col;
      g.wear = s.wear;
      g.age = s.age;
      for (const q of S_.p) {
        g.ao = S_.top ? s.ao : s.ao * (q[1] < 0 ? sideAO : lerp(sideAO, 1, 0.6));
        const p = P(s, q[0], q[1]);
        g.vert(
          p[0],
          p[1],
          p[2],
          s.W[0] * q[2] + s.U[0] * q[3],
          s.W[1] * q[2] + s.U[1] * q[3],
          s.W[2] * q[2] + s.U[2] * q[3],
          u0 + s.f * L,
          q[4],
        );
      }
    }
    for (let i = 0; i < N; i++)
      for (let j = 0; j < m - 1; j++) {
        const q = base + i * m + j;
        g.quadI(q, q + 1, q + m + 1, q + m);
      }
  }
  if (caps) {
    const ring =
      bev > 0
        ? o.all
          ? [
              [-hw + bev, -ht],
              [hw - bev, -ht],
              [hw, -ht + bev],
              [hw, ht - bev],
              [hw - bev, ht],
              [-hw + bev, ht],
              [-hw, ht - bev],
              [-hw, -ht + bev],
            ]
          : [
              [-hw, -ht],
              [hw, -ht],
              [hw, ht - bev],
              [hw - bev, ht],
              [-hw + bev, ht],
              [-hw, ht - bev],
            ]
        : [
            [-hw, -ht],
            [hw, -ht],
            [hw, ht],
            [-hw, ht],
          ];
    for (const e of [0, 1]) {
      if ((e === 0 && !(caps & 2)) || (e === 1 && caps === 3)) continue;
      const s = st[e ? N : 0];
      g.col = scale3(s.col, o.endK ?? 0.8);
      g.wear = s.wear;
      g.age = s.age;
      g.ao = s.ao * 0.9;
      g.ext = 0;
      const m0 = g.mat;
      if (o.endgrain) g.mat = MAT.endgrain;
      face(
        g,
        ring.map((q) => P(s, q[0], q[1])),
        e ? X : scale(X, -1),
        ring.map((q) => (o.endgrain ? [q[0] + 0.03, q[1] + 0.12] : [q[0] + u0, q[1]])),
      );
      g.mat = m0;
    }
  }
  g.col = c0;
  g.wear = w0;
  g.age = a0;
  g.ao = ao0;
  g.ext = e0;
}

export function box(g, c, s, o = {}) {
  const ax = o.ax ?? (s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2);
  const a = c.slice(),
    b = c.slice();
  a[ax] -= s[ax] / 2;
  b[ax] += s[ax] / 2;
  if (ax === 0) beam(g, a, b, s[2], s[1], [0, 1, 0], o);
  else if (ax === 2) beam(g, a, b, s[0], s[1], [0, 1, 0], o);
  else beam(g, a, b, s[0], s[2], [0, 0, 1], o);
}

export function log(g, a, b, r0, r1 = r0, o = {}) {
  const lod = g.lod,
    d = sub(b, a),
    L = len(d);
  if (L < 1e-4) return;
  const X = scale(d, 1 / L);
  let seg = o.seg ?? 8;
  if (lod === 1) seg = Math.min(seg, o.seg1 ?? 5);
  if (lod === 2) seg = Math.min(seg, 3);
  const n = lod ? 1 : (o.n ?? Math.max(1, Math.min(6, Math.round(L / 0.8))));
  if (lod && !o.thin) {
    const mn = lod === 1 ? 0.03 : 0.06;
    if (r0 < mn) r0 = Math.min(mn, r0 * 1.8);
    if (r1 < mn) r1 = Math.min(mn, r1 * 1.8);
  }
  const h = Math.abs(X[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const A = norm(cross(X, h)),
    B = cross(X, A);
  const sd = (o.sd ?? g.seed) * 37.1,
    bend = o.bend ?? 0,
    wob = lod ? 0 : (o.wob ?? 0.06);
  const ba = sd * 3.3,
    bd = add(scale(A, Math.cos(ba)), scale(B, Math.sin(ba)));
  const c0 = g.col,
    w0 = g.wear,
    a0 = g.age,
    ao0 = g.ao,
    e0 = g.ext;
  g.ext = 0;
  const base = g.nv,
    rot = sd;
  const sq = o.sq || 1;
  const cen = (f) => (o.path ? o.path(f) : mad(mad(a, d, f), bd, bend * Math.sin(Math.PI * f)));
  const fs = o.fs && !lod ? o.fs : null,
    N = fs ? fs.length - 1 : n;
  for (let i = 0; i <= N; i++) {
    const f = fs ? fs[i] : i / N,
      c = cen(f),
      r = lerp(r0, r1, f) * (o.rf ? o.rf(f) : 1);
    if (o.fn) {
      g.col = c0;
      g.wear = w0;
      g.age = a0;
      g.ao = ao0;
      o.fn(f, c);
    }
    for (let j = 0; j <= seg; j++) {
      const an = ((j % seg) / seg) * TAU + rot,
        co = Math.cos(an),
        si = Math.sin(an);
      const k = wob
        ? 1 + wob * (Math.sin(an * 2 + sd + f * L * 1.3) * 0.6 + Math.sin(an * 3 - sd * 2 + f * L * 2.1) * 0.4)
        : 1;
      const nx = A[0] * co + B[0] * si,
        ny = A[1] * co + B[1] * si,
        nz = A[2] * co + B[2] * si;
      const rr = r * k;
      g.vert(
        c[0] + (A[0] * co + B[0] * si * sq) * rr,
        c[1] + (A[1] * co + B[1] * si * sq) * rr,
        c[2] + (A[2] * co + B[2] * si * sq) * rr,
        nx,
        ny,
        nz,
        f * L + sd,
        (j / seg) * TAU * r0,
      );
    }
  }
  for (let i = 0; i < N; i++)
    for (let j = 0; j < seg; j++) {
      const q = base + i * (seg + 1) + j;
      g.quadI(q, q + 1, q + seg + 2, q + seg + 1);
    }
  g.col = c0;
  g.wear = w0;
  g.age = a0;
  g.ao = ao0;
  const caps = o.caps ?? 2;
  if (caps && !(lod === 2 && r0 < 0.06)) {
    const m0 = g.mat;
    for (const e of [0, 1]) {
      if ((e === 0 && !(caps & 2)) || (e === 1 && caps === 3)) continue;
      const c = cen(e),
        r = e ? r1 : r0,
        nn = e ? X : scale(X, -1);
      if (o.endCol !== null) {
        g.mat = MAT.endgrain;
        g.col = o.endCol || scale3(c0, 0.85);
      }
      const cb = g.vert(c[0], c[1], c[2], nn[0], nn[1], nn[2], 0, 0);
      for (let j = 0; j < seg; j++) {
        const an = (j / seg) * TAU + rot,
          co = Math.cos(an),
          si = Math.sin(an);
        const k = wob
            ? 1 + wob * (Math.sin(an * 2 + sd + e * L * 1.3) * 0.6 + Math.sin(an * 3 - sd * 2 + e * L * 2.1) * 0.4)
            : 1,
          rr = r * k * (o.rf ? o.rf(e) : 1);
        g.vert(
          c[0] + (A[0] * co + B[0] * si * sq) * rr,
          c[1] + (A[1] * co + B[1] * si * sq) * rr,
          c[2] + (A[2] * co + B[2] * si * sq) * rr,
          nn[0],
          nn[1],
          nn[2],
          co * rr,
          si * rr,
        );
      }
      for (let j = 0; j < seg; j++) {
        const p = cb + 1 + j,
          q = cb + 1 + ((j + 1) % seg);
        e ? g.tri(cb, p, q) : g.tri(cb, q, p);
      }
      g.mat = m0;
      g.col = c0;
    }
  }
  g.ext = e0;
}

export function rope(g, pts, r = 0.008, col = ROPE.hemp, o = {}) {
  if (g.lod >= 1 || pts.length < 2) return;
  const st = g.state();
  mat(g, 'rope', col, { rough: 0.95, seed: 0.3 });
  let P = pts;
  if (g.lod === 1 && P.length > 6) {
    const k = Math.ceil(P.length / (o.lodN || 6));
    P = P.filter((_, i) => i % k === 0 || i === P.length - 1);
  }
  g.tube(P, r, { seg: g.lod ? 3 : o.seg || 5, caps: false, up: o.up });
  g.restore(st);
}

export function sagLine(a, b, sag, n = 8, floor = null) {
  const P = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n,
      p = vlerp(a, b, f);
    p[1] -= sag * 4 * f * (1 - f);
    if (floor) p[1] = Math.max(p[1], floor(p[0], p[2]));
    P.push(p);
  }
  return P;
}

export function coil(g, c, rad, R, col = ROPE.hemp, o = {}) {
  if (g.lod === 2) return;
  const r = o.r || 0.009,
    turns = o.turns || 5,
    fl = o.floor || (() => c[1]);
  if (g.lod === 1) {
    const st = g.state();
    mat(g, 'rope', col);
    g.tr(c[0], c[1], c[2]);
    g.lathe(
      [
        [rad * 1.1, 0],
        [rad * 1.05, r * 4],
        [rad * 0.7, r * 4],
        [rad * 0.65, 0],
      ],
      8,
    );
    g.pop();
    g.restore(st);
    return;
  }
  const per = o.per || 12,
    P = [],
    ph = R() * TAU,
    loose = o.loose ?? 0.12;
  const ox = R() * 9,
    oy = R() * 9;
  for (let i = 0; i <= turns * per; i++) {
    const t = i / per,
      an = ph + t * TAU;
    const lay = Math.floor(t / 3),
      q = (t % 3) / 3,
      sp = lay % 2 ? 1 - q : q;
    const rr = rad * (0.7 + 0.32 * sp) * (1 + loose * (noise2(t * 1.3 + ox, oy) - 0.5) * 2);
    const x = c[0] + Math.cos(an) * rr + (noise2(t * 0.7 + oy, 3) - 0.5) * rad * 0.25,
      z = c[2] + Math.sin(an) * rr * 0.93 + (noise2(t * 0.7 + ox, 7) - 0.5) * rad * 0.25;
    P.push([x, fl(x, z) + r + (lay + 0.5 * noise2(t * 2, ox)) * r * 1.7 * (o.stack ?? 1), z]);
  }
  if (o.tail) {
    const e = P[P.length - 1],
      q = P[P.length - 2],
      tg = norm([e[0] - q[0], 0, e[2] - q[2]]);
    let end = o.tail;
    if (!o.tailFree) {
      const L = Math.hypot(end[0] - c[0], end[2] - c[2]);
      end = [e[0] + tg[0] * L, 0, e[2] + tg[2] * L];
    }
    const L = Math.hypot(end[0] - e[0], end[2] - e[2]);
    for (let i = 1; i <= 8; i++) {
      const f = i / 8,
        p = vlerp(e, end, f),
        k = Math.sin(Math.PI * f) * L;
      p[0] += tg[0] * k * 0.25 * (1 - f) - tg[2] * Math.sin(f * 7 + ox) * k * 0.12;
      p[2] += tg[2] * k * 0.25 * (1 - f) + tg[0] * Math.sin(f * 7 + ox) * k * 0.12;
      const fy = fl(p[0], p[2]) + r;
      p[1] = o.tailFree
        ? Math.max(fy, lerp(fy, p[1], smooth(0.5, 1, f)))
        : Math.max(fy, lerp(e[1], fy, smooth(0, 0.3, f)));
      P.push(p);
    }
  }
  rope(g, P, r, col, { seg: o.seg || 4 });
}

export function torus(g, R, r, ns = 12, nt = 5, a0 = 0, a1 = TAU, sq = 1) {
  if (g.lod === 1) {
    ns = Math.max(5, ns >> 1);
    nt = 3;
  } else if (g.lod === 2) {
    ns = Math.max(4, ns >> 2);
    nt = 3;
  }
  const base = g.nv;
  for (let i = 0; i <= ns; i++) {
    const a = a0 + ((a1 - a0) * i) / ns,
      ca = Math.cos(a),
      sa = Math.sin(a);
    for (let j = 0; j <= nt; j++) {
      const b = (j / nt) * TAU,
        cb = Math.cos(b),
        sb = Math.sin(b);
      g.vert(ca * (R + cb * r), sb * r * sq, sa * (R + cb * r), ca * cb, sb, sa * cb, a * R, b * r);
    }
  }
  for (let i = 0; i < ns; i++)
    for (let j = 0; j < nt; j++) {
      const q = base + i * (nt + 1) + j;
      g.quadI(q, q + 1, q + nt + 2, q + nt + 1);
    }
}

export function lathe(g, prof, seg = 12, fn = null) {
  const s = g.lod === 0 ? seg : g.lod === 1 ? Math.max(5, Math.round(seg * 0.5)) : Math.max(4, Math.round(seg * 0.3));
  g.lathe(prof, s, fn);
}

export function swapUV(g, v0) {
  for (let k = v0; k < g.nv; k++) {
    const o = k * VF + 9,
      t = g.v[o];
    g.v[o] = g.v[o + 1];
    g.v[o + 1] = t;
  }
}

export function stone(g, c, s, R, o = {}) {
  const lod = g.lod,
    sd = R() * 50,
    yaw = o.yaw ?? R() * TAU,
    boxy = o.boxy ?? 0.75,
    amp = o.amp ?? 0.22;
  const big = Math.max(s[0], s[1], s[2]);
  const ns = lod === 0 ? o.ns || 8 : lod === 1 ? 5 : 4,
    nt = lod === 0 ? o.nt || 5 : lod === 1 ? 3 : 2;
  const ao0 = g.ao,
    tilt = R.jit(o.tilt ?? 0.2);
  const cuts = [];
  const nc = o.cuts ?? 4;
  for (let i = 0; i < nc; i++) {
    const a = R() * TAU,
      y = R.range(-0.3, 0.9),
      r = Math.sqrt(1 - y * y);
    cuts.push([Math.cos(a) * r, y, Math.sin(a) * r, R.range(0.62, 0.85)]);
  }
  g.push(chain(T(c[0], c[1], c[2]), RY(yaw), RX(tilt)));
  const ex = (v) => Math.sign(v) * Math.pow(Math.abs(v), boxy);
  const P = [];
  for (let j = 0; j <= nt; j++)
    for (let i = 0; i < ns; i++) {
      const a = ((i + (j & 1) * 0.5) / ns) * TAU,
        p = (j / nt - 0.5) * Math.PI,
        cp = Math.cos(p);
      let d = [cp * Math.cos(a), Math.sin(p), -cp * Math.sin(a)];
      const k = 1.08 + (noise3(d[0] * 1.3 + sd, d[1] * 1.3 + sd, d[2] * 1.3) - 0.5) * 2 * amp;
      let q = [ex(d[0]) * k, ex(d[1]) * k, ex(d[2]) * k];
      for (const ct of cuts) {
        const t = q[0] * ct[0] + q[1] * ct[1] + q[2] * ct[2] - ct[3] * 1.15;
        if (t > 0) q = [q[0] - ct[0] * t, q[1] - ct[1] * t, q[2] - ct[2] * t];
      }
      P.push([q[0] * s[0], q[1] * s[1], q[2] * s[2], d[1]]);
    }
  const tris = [];
  const id = (i, j) => j * ns + (((i % ns) + ns) % ns);
  for (let j = 0; j < nt; j++)
    for (let i = 0; i < ns; i++) {
      const a = id(i, j),
        b = id(i + 1, j),
        cc = id(i + 1, j + 1),
        d = id(i, j + 1);
      if (j > 0) tris.push([a, b, j & 1 ? cc : d]);
      if (j < nt - 1) tris.push(j & 1 ? [a, cc, d] : [b, cc, d]);
    }
  const N = P.map(() => [0, 0, 0]),
    FN = tris.map((t) => {
      const n = cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]]));
      for (const v of t) {
        N[v][0] += n[0];
        N[v][1] += n[1];
        N[v][2] += n[2];
      }
      return n;
    });
  for (const j of [0, nt]) {
    const m = [0, 0, 0];
    for (let i = 0; i < ns; i++) for (let k = 0; k < 3; k++) m[k] += N[id(i, j)][k];
    for (let i = 0; i < ns; i++) N[id(i, j)] = m;
  }
  const facet = o.facet ?? (big > 0.12 && lod === 0 ? 0.55 : 0);
  const aoAt = (v) => ao0 * (0.5 + 0.5 * smooth(-0.7, 0.4, P[v][3]));
  if (facet > 0) {
    tris.forEach((t, ti) => {
      const fn = norm(FN[ti]),
        b0 = g.nv;
      for (const v of t) {
        const n = vlerp(norm(N[v]), fn, facet);
        g.ao = aoAt(v);
        g.vert(P[v][0], P[v][1], P[v][2], n[0], n[1], n[2], P[v][0] + sd, P[v][1] + P[v][2]);
      }
      g.tri(b0, b0 + 1, b0 + 2);
    });
  } else {
    const b0 = g.nv;
    P.forEach((p, v) => {
      g.ao = aoAt(v);
      g.vert(p[0], p[1], p[2], N[v][0], N[v][1] + 1e-9, N[v][2], p[0] + sd, p[1] + p[2]);
    });
    for (const t of tris) g.tri(b0 + t[0], b0 + t[1], b0 + t[2]);
  }
  g.ao = ao0;
  g.pop();
}
export function stoneCol(R, k = 1) {
  const t = R();
  const c =
    t < 0.4 ? [0.21, 0.2, 0.19] : t < 0.7 ? [0.25, 0.2, 0.18] : t < 0.88 ? [0.16, 0.155, 0.15] : [0.28, 0.26, 0.24];
  return scale3(c, k * (0.8 + 0.4 * R()));
}

export function deckPanel(g, o, U, V, w, h, pitch, seed) {
  const N = cross(U, V);
  g.push(frame(o, U, V, N));
  const id = g.addPanel({
    kind: PANEL.DECK,
    w,
    h,
    prof: [pitch, 0.008, 0.03, 0],
    seed,
    col: g.col,
    age: g.age,
    marks: [],
  });
  g.pop();
  return id;
}

export function cleat(g, p, yaw, s = 1, o = {}) {
  if (g.lod >= 1) return;
  const st = g.state();
  g.at(p[0], p[1], p[2], yaw, s);
  if (o.wood) {
    mat(g, 'wood', o.col || WOOD.grey, { age: 0.7, seed: 0.4 });
    box(g, [0, 0.035, 0], [0.12, 0.07, 0.06], { bottom: false, bev: 0.006 });
    beam(g, [-0.17, 0.085, 0], [0.17, 0.085, 0], 0.06, 0.04, [0, 1, 0], { all: true, bev: 0.01 });
  } else {
    if (o.zinc) mat(g, 'metal', [0.32, 0.32, 0.32], { rough: 0.6, param: 1, age: 0.7, seed: 0.2 });
    else mat(g, 'iron', [0.05, 0.048, 0.046], { rough: 0.6, age: o.age ?? 0.55, seed: 0.6 });
    if (g.lod === 1) {
      g.bx(-0.13, 0.03, -0.015, 0.13, 0.06, 0.015, { skip: 'y' });
      g.bx(-0.05, 0, -0.02, 0.05, 0.03, 0.02, { skip: 'yY' });
    } else {
      box(g, [0, 0.006, 0], [0.16, 0.012, 0.06], { bottom: false, bev: 0.004 });
      for (const k of [-1, 1])
        beam(g, [k * 0.05, 0.01, 0], [k * 0.035, 0.05, 0], 0.03, 0.025, [0, 0, 1], { caps: 0, bev: 0.006, all: true });
      g.tube(
        [
          [-0.15, 0.062, 0],
          [-0.1, 0.056, 0],
          [0, 0.055, 0],
          [0.1, 0.056, 0],
          [0.15, 0.062, 0],
        ],
        (f) => 0.008 + 0.01 * Math.sin(Math.PI * f),
        { seg: 6 },
      );
    }
  }
  g.pop();
  g.restore(st);
}

export function ring(g, p, yaw, o = {}) {
  if (g.lod >= 1) return;
  const st = g.state(),
    R = o.R || 0.06;
  mat(g, 'iron', [0.06, 0.05, 0.045], { rough: 0.6, age: o.age ?? 0.7, seed: 0.3 });
  g.at(p[0], p[1], p[2], yaw);
  if (o.hang) {
    g.bx(-0.03, -0.03, 0, 0.03, 0.03, 0.008, { skip: 'z' });
    g.push(chain(T(0, -R + 0.005, 0.02), RX(Math.PI / 2 - 0.12)));
    torus(g, R, 0.009, 12, 5);
    g.pop();
    if (!g.lod) {
      g.push(chain(T(0, 0, 0.012), RZ(Math.PI / 2)));
      torus(g, 0.016, 0.006, 6, 4);
      g.pop();
    }
  } else {
    g.bx(-0.035, 0, -0.035, 0.035, 0.008, 0.035, { skip: 'y' });
    if (!g.lod) {
      g.push(chain(T(0, 0.015, 0), RX(Math.PI / 2)));
      torus(g, 0.018, 0.007, 6, 4, Math.PI, TAU);
      g.pop();
    }
    g.push(chain(T(R - 0.005, 0.016, 0), RZ(-0.12)));
    torus(g, R, 0.009, 12, 5);
    g.pop();
  }
  g.pop();
  g.restore(st);
}

export function bolt(g, p, n, r = 0.014) {
  if (g.lod) return;
  const st = g.state();
  mat(g, 'iron', [0.06, 0.05, 0.045], { rough: 0.6, age: 0.7 });
  g.push(frameY(p, n));
  g.bx(-r * 1.7, -0.002, -r * 1.7, r * 1.7, 0.004, r * 1.7, { skip: 'y' });
  g.lathe(
    [
      [r, 0.004],
      [r, 0.016],
      [0, 0.018],
    ],
    6,
  );
  g.pop();
  g.restore(st);
}

export function lifebuoy(g, R = 0.3, o = {}) {
  if (g.lod === 2) return;
  const st = g.state(),
    r = R * 0.22,
    white = o.white;
  const A = white ? [0.62, 0.61, 0.57] : [0.56, 0.14, 0.04],
    B = white ? [0.45, 0.1, 0.05] : [0.6, 0.59, 0.56];
  g.push(RX(Math.PI / 2));
  mat(g, 'enamel', A, { rough: 0.9, age: 0.65, seed: 0.4 });
  if (g.lod) torus(g, R, r, 16, 6);
  else {
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4 + 0.6;
      g.col = A;
      torus(g, R, r, 8, 10, a, a + TAU / 4 - 0.3, 0.8);
      g.col = B;
      torus(g, R, r * 1.03, 2, 10, a - 0.3, a, 0.8);
    }
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * TAU + 0.45,
        f = (i % 10) / 10,
        rr = R + r + 0.005 + Math.sin(Math.PI * f) * 0.05;
      pts.push([Math.cos(a) * rr, 0, Math.sin(a) * rr]);
    }
    rope(g, pts, 0.007, ROPE.white, { seg: 4 });
  }
  g.pop();
  g.restore(st);
}

export function rubble(g, hx, hy, depth, R, o = {}) {
  const n = o.n || 9,
    round = o.round ?? 0.5,
    ao0 = g.ao;
  const ring = [];
  const ph = R() * 0.5,
    sk = R.jit(0.15);
  for (let i = 0; i < n; i++) {
    const a = ((i + R.jit(0.3)) / n) * TAU + ph,
      c = Math.cos(a),
      s = Math.sin(a);
    const e = lerp(0.35, 1, round),
      k = R.range(0.86, 1.08);
    const x = Math.sign(c) * Math.pow(Math.abs(c), e) * k,
      y = Math.sign(s) * Math.pow(Math.abs(s), e) * k;
    ring.push([(x + sk * y) * hx, y * hy]);
  }
  const bulge = (o.bulge ?? 0.25) * Math.min(hx, hy),
    tx = R.jit(0.2),
    ty = R.jit(0.2),
    sd = R() * 40;
  const V = [],
    add3 = (x, y, z, ao) => {
      V.push([x, y, z + x * tx + y * ty, ao]);
      return V.length - 1;
    };
  const r0 = ring.map((p) => add3(p[0] * 1.02, p[1] * 1.02, -depth, 0.45));
  const r1 = ring.map((p) => add3(p[0], p[1], -bulge * 0.6 + R() * bulge * 0.4, 0.8));
  const r2 = ring.map((p) => {
    const k = R.range(0.55, 0.8);
    return add3(p[0] * k, p[1] * k, bulge * R.range(0.3, 0.9), 1);
  });
  const cc = add3(R.jit(0.3) * hx, R.jit(0.3) * hy, bulge * R.range(0.8, 1.3), 1);
  const T3 = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    T3.push(
      [r0[i], r0[j], r1[j]],
      [r0[i], r1[j], r1[i]],
      [r1[i], r1[j], r2[j]],
      [r1[i], r2[j], r2[i]],
      [r2[i], r2[j], cc],
    );
  }
  const N = V.map(() => [0, 0, 0]),
    F = T3.map((t) => {
      const f = cross(sub(V[t[1]], V[t[0]]), sub(V[t[2]], V[t[0]]));
      for (const v of t) for (let k = 0; k < 3; k++) N[v][k] += f[k];
      return norm(f);
    });
  const facet = o.facet ?? 0.45;
  T3.forEach((t, i) => {
    const b = g.nv;
    for (const v of t) {
      const p = V[v],
        m = vlerp(norm(N[v]), F[i], facet);
      g.ao = ao0 * p[3];
      g.vert(p[0], p[1], p[2], m[0], m[1], m[2], p[0] + sd, p[1]);
    }
    g.tri(b, b + 1, b + 2);
  });
  g.ao = ao0;
}

export function tyre(g, R = 0.3, w = 0.19, fine = 0) {
  if (g.lod) {
    torus(g, R * 0.74, R * 0.28, 14, 6);
    return;
  }
  const ri = R * 0.6,
    h = w / 2;
  const prof = [
    [ri, -h * 0.7],
    [ri + 0.03, -h * 0.95],
    [R * 0.8, -h],
    [R - 0.03, -h * 0.95],
    [R - 0.008, -h * 0.78],
    [R, -h * 0.5],
    [R, h * 0.5],
    [R - 0.008, h * 0.78],
    [R - 0.03, h * 0.95],
    [R * 0.8, h],
    [ri + 0.03, h * 0.95],
    [ri, h * 0.7],
    [ri, -h * 0.7],
  ];
  const ao0 = g.ao;
  if (fine) {
    g.lathe(prof, 32, (r, y, a, o, k) => {
      g.ao = ao0 * (k === 0 || k >= 11 ? 0.4 : 1);
      const s = Math.sin(a);
      o[0] = r * (1 + 0.035 * fine * Math.cos(2 * a - Math.PI) + 0.012 * Math.sin(3 * a + fine * 5));
      if (s < 0) o[0] *= 1 - 0.02 * fine * -s;
    });
  } else
    g.lathe(prof, 20, (r, y, a, o, k) => {
      g.ao = ao0 * (k === 0 || k >= 11 ? 0.45 : 1);
    });
  g.ao = ao0;
}
