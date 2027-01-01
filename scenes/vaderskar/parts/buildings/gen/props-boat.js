import {
  MAT,
  VF,
  T,
  RY,
  RX,
  RZ,
  S,
  frame,
  chain,
  mul,
  xf,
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
  scale3,
  mix3,
  spline,
} from '../core/geo.js';
import {
  TAU,
  rngFor,
  tint,
  vlerp,
  WOOD,
  ROPE,
  mat,
  face,
  faceAuto,
  beam,
  box,
  log,
  rope,
  sagLine,
  coil,
  torus,
  lathe,
  stone,
  stoneCol,
  cleat,
  ring,
  WX,
  wxSet,
  wxHull,
  lum,
} from './jetty-timber.js';

const WHITE = [0.7, 0.695, 0.65];

function dull(c, k = 1) {
  if (!c) return c;
  const l = lum(c),
    w = smooth(0.2, 0.5, l);
  const col = mix3(
    scale3(mix3([l, l, l], c, 0.75), 1.05).map((v) => v + 0.006),
    [c[0] * 0.93, c[1] * 0.92, c[2] * 0.89],
    w,
  );
  return mix3(c, col, k);
}
const HULLS = [
  { w: 5, out: WHITE, stripe: [0.05, 0.1, 0.22], inn: [0.5, 0.5, 0.46], bot: [0.22, 0.07, 0.05] },
  { w: 4, out: WHITE, stripe: null, inn: [0.46, 0.47, 0.44], bot: [0.1, 0.12, 0.16] },
  { w: 2, out: [0.57, 0.555, 0.49], stripe: [0.3, 0.06, 0.04], inn: [0.4, 0.37, 0.3], bot: [0.2, 0.07, 0.05] },
  { w: 1, out: [0.1, 0.2, 0.36], stripe: WHITE, inn: [0.5, 0.5, 0.48], bot: [0.1, 0.12, 0.16] },
  { w: 1.2, out: [0.4, 0.41, 0.4], stripe: null, inn: [0.3, 0.31, 0.3], bot: [0.15, 0.15, 0.15] },
  { w: 0.7, out: [0.12, 0.2, 0.14], stripe: WHITE, inn: [0.45, 0.43, 0.38], bot: [0.2, 0.07, 0.05] },
  { w: 1, out: WHITE, stripe: [0.45, 0.16, 0.04], inn: [0.5, 0.2, 0.07], bot: [0.2, 0.07, 0.05] },
  { w: 1.2, out: [0.6, 0.585, 0.52], stripe: [0.08, 0.22, 0.4], inn: [0.16, 0.28, 0.42], bot: [0.1, 0.12, 0.16] },
  { w: 0.6, out: [0.62, 0.26, 0.1], stripe: null, inn: [0.55, 0.53, 0.48], bot: [0.5, 0.22, 0.1] },
  { w: 0.8, out: [0.4, 0.07, 0.05], stripe: WHITE, inn: [0.55, 0.53, 0.48], bot: [0.3, 0.07, 0.05] },
  { w: 0.8, out: [0.04, 0.13, 0.07], stripe: WHITE, inn: [0.52, 0.5, 0.44], bot: [0.05, 0.1, 0.06] },
];
const WOODHULLS = [
  { w: 3, out: WHITE, stripe: [0.06, 0.14, 0.09], inn: [0.38, 0.38, 0.35], m: 'trim' },
  { w: 2, out: [0.6, 0.585, 0.53], stripe: [0.32, 0.07, 0.04], inn: [0.3, 0.2, 0.12], m: 'trim', inWood: true },
  { w: 2, out: [0.34, 0.2, 0.1], stripe: null, inn: [0.34, 0.22, 0.12], m: 'wood', inWood: true, tar: 0.1 },
  { w: 1, out: [0.12, 0.08, 0.05], stripe: null, inn: [0.17, 0.11, 0.07], m: 'wood', inWood: true, tar: 0.7 },
  { w: 1.2, out: [0.1, 0.2, 0.34], stripe: WHITE, inn: [0.4, 0.4, 0.37], m: 'trim' },
  { w: 0.8, out: [0.17, 0.07, 0.05], stripe: null, inn: [0.17, 0.12, 0.09], m: 'trim', inWood: true },
  { w: 0.8, out: [0.5, 0.36, 0.25], stripe: [0.36, 0.1, 0.06], inn: [0.5, 0.4, 0.3], m: 'trim' },
];
function pickW(R, list) {
  let t = R() * list.reduce((a, b) => a + b.w, 0);
  for (const e of list) {
    t -= e.w;
    if (t <= 0) return e;
  }
  return list[0];
}

export function boatDesign(R, L, B, D, o = {}) {
  const r0 = R(),
    wood = o.wood ?? r0 < (o.woodP ?? 0.45);
  const list = wood ? WOODHULLS : HULLS,
    p0 = pickW(R, list),
    pal = list[o.pal] || p0;
  const r1 = R(),
    dbl = wood && (o.dbl ?? r1 < 0.3);
  const a0 = R.range(0.3, 0.75);
  const age = clamp(o.age !== undefined ? 0.35 + 0.65 * o.age : 0.4 + 0.6 * a0);
  const kk = 0.3 + 0.7 * age,
    tarred = pal.tar > 0.5;
  const pal2 = {
    ...pal,
    out: o.out || (tarred ? pal.out : dull(pal.out, kk)),
    stripe: o.stripe !== undefined ? o.stripe : dull(pal.stripe, kk),
    inn:
      o.inn || (pal.inWood ? scale3(mix3(pal.inn, [0.12, 0.105, 0.088], 0.45), 0.85) : scale3(dull(pal.inn, kk), 0.92)),
    bot: pal.bot && dull(pal.bot, 0.8),
  };
  if (o.tar !== undefined) pal2.tar = o.tar;
  const d = {
    L,
    B,
    D,
    wood,
    pal: pal2,
    dbl,
    age,
    seed: R(),
    transom: dbl ? 0.02 : wood ? R.range(0.5, 0.62) : R.range(0.66, 0.78),
    maxAt: wood ? 0.5 : 0.45,
    sheer: wood ? R.range(0.28, 0.4) : R.range(0.16, 0.24),
    full: wood ? R.range(1.9, 2.3) : R.range(2.3, 2.8),
    rake: wood ? 0.11 : 0.13,
    strakes: wood ? R.int(6, 8) : 4,
  };
  const rm = R(),
    rc = R();
  d.motor = !wood && (o.motor ?? rm < 0.6);
  d.console = d.motor && (o.console ?? (L > 4.2 && rc < 0.5));
  d.clutter = R();
  d.anti = o.anti ?? d.seed > 0.6;
  d.fore = o.fore;
  d.aft = o.aft;
  d.deckC = o.deckC;
  d.seatC = o.seatC;
  d.floorC = o.floorC;
  d.tarp = o.tarp;
  d.dirt = o.dirt ?? 1;
  d.seats = o.seats;
  d.rail = o.rail;
  d.hero = !!o.hero;
  d.cowl = o.cowl;
  d.tholes = o.tholes ?? (wood && d.age > 0.7);
  d.loose = !!o.loose;
  if (o.clutter !== undefined) d.clutter = o.clutter;
  d.grime = o.grime;
  d.scuff = o.scuff ?? 1;
  d.inTar = o.inTar;
  return d;
}

export function hullFn(d) {
  const { L, B, D } = d;
  const half = (t) => {
    if (t < d.maxAt) {
      const f = (d.maxAt - t) / d.maxAt;
      return d.dbl
        ? (B / 2) * Math.max(0, 1 - Math.pow(f, 2.1)) ** 0.8
        : (B / 2) * (1 - (1 - d.transom) * Math.pow(f, 2.2));
    }
    const f = (t - d.maxAt) / (1 - d.maxAt);
    return (B / 2) * Math.max(0, 1 - Math.pow(f, d.wood ? 1.9 : 2.3)) ** (d.wood ? 0.85 : 0.75);
  };
  const top = (t) =>
    D *
    (1 + d.sheer * Math.pow(Math.max(0, t - 0.4) / 0.6, 2) + d.sheer * 0.35 * Math.pow(Math.max(0, 0.4 - t) / 0.4, 2));
  const keel = (t) => {
    const f = clamp((t - 0.55) / 0.45);
    return (
      D * 0.32 * f * f * f * 1.0 +
      D * 0.1 * f * f * (d.wood ? 1 : 0.8) +
      (d.dbl ? D * 0.2 * smooth(0.25, 0, t) ** 2 : D * 0.05 * smooth(0.3, 0, t))
    );
  };
  const fn = (t, s, side, inset = 0) => {
    const hw = half(t),
      y0 = keel(t),
      y1 = top(t);
    const e = lerp(d.full, 1.5, smooth(0.55, 1, t)) * (d.dbl ? lerp(0.75, 1, smooth(0, 0.4, t)) : 1);
    const a = (s * Math.PI) / 2;
    let zz = Math.pow(Math.sin(a), 2 / e),
      yy = 1 - Math.pow(Math.cos(a), 2 / e);
    if (!d.wood) {
      const c = 0.45,
        fwd = smooth(0.4, 0.95, t),
        zc = lerp(0.8, 0.55, fwd),
        yc = lerp(0.34, 0.44, fwd);
      const q = (s - c) / (1 - c);
      const z2 = s < c ? (zc * s) / c : lerp(zc, 1, Math.pow(q, lerp(0.7, 1.4, fwd))),
        y2 = s < c ? yc * Math.pow(s / c, 1.1) : lerp(yc, 1, q);
      zz = lerp(zz, z2, 0.6);
      yy = lerp(yy, y2, 0.6);
    }
    let x = (t - 0.5) * L;
    x -= d.rake * L * Math.pow(1 - s, 1.3) * smooth(0.55, 1, t);
    if (d.dbl) x += 0.08 * L * (1 - s) * smooth(0.3, 0, t);
    else x -= 0.06 * s * smooth(0.2, 0, t) * (d.wood ? -0.5 : 1);
    let z = hw * zz,
      y = lerp(y0, y1, yy);
    if (inset) {
      z = Math.max(0, z - inset * (0.3 + 0.7 * zz));
      y += inset * (1 - yy * 0.8);
      x = x * (1 - (inset * 1.5) / L);
    }
    return [x, y, side * z];
  };
  fn.half = half;
  fn.top = top;
  fn.keel = keel;
  fn.zAt = (t, y) => {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 14; i++) {
      const m = (lo + hi) / 2;
      if (fn(t, m, 1)[1] < y) lo = m;
      else hi = m;
    }
    return fn(t, hi, 1)[2];
  };
  fn.zXY = (x, y, inset = 0) => {
    const at = (t) => {
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2;
        if (fn(t, m, 1, inset)[1] < y) lo = m;
        else hi = m;
      }
      return fn(t, hi, 1, inset);
    };
    let t = clamp(x / L + 0.5),
      p = at(t);
    for (let i = 0; i < 4; i++) {
      t = clamp(t + (x - p[0]) / L);
      p = at(t);
    }
    return p[1] > y + 0.02 ? 0 : p[2];
  };
  return fn;
}

function grid(g, ns, nt, P, flip, uv) {
  const base = g.nv,
    i0 = g.ni;
  for (let j = 0; j <= nt; j++)
    for (let i = 0; i <= ns; i++) {
      const p = P(i / ns, j / nt);
      const q = uv(i / ns, j / nt, p);
      g.vert(p[0], p[1], p[2], 0, 1, 0, q[0], q[1]);
    }
  for (let j = 0; j < nt; j++)
    for (let i = 0; i < ns; i++) {
      const a = base + j * (ns + 1) + i;
      flip ? g.quadI(a, a + ns + 1, a + ns + 2, a + 1) : g.quadI(a, a + 1, a + ns + 2, a + ns + 1);
    }
  g.smoothNormals(base, g.nv, i0, g.ni);
  return base;
}

export function oar(g, a, b, col = [0.25, 0.19, 0.13], up = [0, 1, 0]) {
  const d = sub(b, a),
    L = len(d),
    X = scale(d, 1 / L);
  mat(g, 'wood', col, { age: 0.4, seed: Math.abs(a[0] * 7.3) % 1 });
  if (g.lod) {
    beam(g, a, b, 0.09, 0.05, up, { caps: 0, bottom: false });
    return;
  }
  const w = norm(cross(X, up)),
    n = cross(w, X);
  const S = [
    [0, 0.014, 0.014],
    [0.01, 0.017, 0.017],
    [0.06, 0.017, 0.017],
    [0.075, 0.024, 0.024],
    [0.3, 0.026, 0.026],
    [0.66, 0.022, 0.022],
    [0.72, 0.03, 0.018],
    [0.78, 0.058, 0.012],
    [0.84, 0.068, 0.009],
    [0.97, 0.07, 0.006],
    [1, 0.058, 0.004],
  ];
  const seg = 8,
    base = g.nv,
    i0 = g.ni;
  for (const [f, hw, ht] of S)
    for (let k = 0; k <= seg; k++) {
      const an = ((k % seg) / seg) * TAU,
        c = Math.cos(an),
        s = Math.sin(an);
      const p = mad(mad(mad(a, X, f * L), w, c * hw), n, s * ht);
      g.vert(p[0], p[1], p[2], n[0], n[1], n[2], f * L, c * hw + s * ht * 0.5);
    }
  (g.marineSound || (g.marineSound = [])).push({ a: base, b: g.nv });
  const fw = dot(cross(n, X), w) > 0;
  for (let i = 0; i < S.length - 1; i++)
    for (let k = 0; k < seg; k++) {
      const q = base + i * (seg + 1) + k;
      fw ? g.quadI(q, q + 1, q + seg + 2, q + seg + 1) : g.quadI(q, q + seg + 1, q + seg + 2, q + 1);
    }
  g.smoothNormals(base, g.nv, i0, g.ni);
  mat(g, 'plain', [0.09, 0.06, 0.04], { rough: 0.7 });
  log(g, mad(a, X, L * 0.24), mad(a, X, L * 0.32), 0.03, 0.03, { seg: 8, n: 1, wob: 0, endCol: null });
}

function sweep(g, P, N, w, t, o = {}) {
  const n = P.length;
  if (n < 2) return;
  const A = [],
    acc = [0];
  for (let i = 0; i < n; i++) {
    const X = norm(sub(P[Math.min(i + 1, n - 1)], P[Math.max(i - 1, 0)]));
    A.push(norm(cross(X, N[i])));
    if (i) acc.push(acc[i - 1] + len(sub(P[i], P[i - 1])));
  }
  const hw = w / 2,
    c = Math.min(hw, t) * 0.3;
  const sec = [
    [-hw, 0],
    [-hw, t - c],
    [-hw + c, t],
    [hw - c, t],
    [hw, t - c],
    [hw, 0],
  ];
  const faces = [
    [0, 1, 2],
    [2, 3],
    [3, 4, 5],
  ];
  const e0 = g.ext,
    ao0 = g.ao,
    c0 = g.col;
  for (const F of faces) {
    const base = g.nv,
      i0 = g.ni,
      m = F.length,
      top = m === 2;
    g.ext = top ? hw : t / 2;
    for (let i = 0; i < n; i++) {
      const k = o.k ? o.k(i / (n - 1)) : 1;
      for (const j of F) {
        const [a, b] = sec[j],
          p = mad(mad(P[i], A[i], a * k), N[i], b * k);
        g.ao = ao0 * (b === 0 ? 0.6 : 1);
        g.col = top ? c0 : scale3(c0, 0.85);
        g.vert(p[0], p[1], p[2], 0, 1, 0, acc[i], top ? a * (hw / (hw - c)) : b - t / 2);
      }
    }
    const p0 = mad(mad(P[0], A[0], sec[F[0]][0]), N[0], sec[F[0]][1]),
      p1 = mad(mad(P[0], A[0], sec[F[1]][0]), N[0], sec[F[1]][1]);
    const out = top ? N[0] : scale(A[0], Math.sign(sec[F[0]][0]));
    const fw = dot(cross(sub(p1, p0), sub(P[1], P[0])), out) > 0;
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < m - 1; j++) {
        const q = base + i * m + j;
        fw ? g.quadI(q, q + 1, q + m + 1, q + m) : g.quadI(q, q + m, q + m + 1, q + 1);
      }
    g.smoothNormals(base, g.nv, i0, g.ni);
  }
  if (o.cap) {
    const k = o.k ? o.k(0) : 1,
      Q = sec.map(([a, b]) => mad(mad(P[0], A[0], a * k), N[0], b * k));
    g.ext = 0;
    g.col = scale3(c0, 0.85);
    face(
      g,
      Q,
      norm(sub(P[0], P[1])),
      sec.map(([a, b]) => [a, b]),
    );
  }
  g.ext = e0;
  g.ao = ao0;
  g.col = c0;
}

function loft(g, S, seg = 16, fn = null) {
  const c0 = g.col;
  const pt = (s, a) => {
    const [y, x0, x1, hw, e = 3] = s,
      co = Math.cos(a),
      si = Math.sin(a),
      f = (v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / e);
    const cx = (x0 + x1) / 2,
      hx = (x1 - x0) / 2;
    return [cx + hx * f(co), y, -hw * f(si) * (s[5] ? 1 - s[5] * Math.max(0, -co) : 1)];
  };
  let i = 0;
  while (i < S.length - 1) {
    let j = i + 1;
    while (j < S.length - 1 && !S[j].cut) j++;
    const R = S.slice(i, j + 1),
      base = g.nv,
      i0 = g.ni;
    R.forEach((s, r) => {
      for (let k = 0; k <= seg; k++) {
        const a = ((k % seg) / seg) * TAU,
          p = pt(s, a);
        g.col = c0;
        if (fn) fn(s, a, p, i + r);
        g.vert(p[0], p[1], p[2], 0, 1, 0, a * 0.2, p[1]);
      }
    });
    for (let r = 0; r < R.length - 1; r++)
      for (let k = 0; k < seg; k++) {
        const q = base + r * (seg + 1) + k;
        g.quadI(q, q + 1, q + seg + 2, q + seg + 1);
      }
    g.smoothNormals(base, g.nv, i0, g.ni);
    for (let r = 0; r < R.length; r++) {
      const a = (base + r * (seg + 1)) * VF + 3,
        b = a + seg * VF,
        V = g.v,
        nn = norm([V[a] + V[b], V[a + 1] + V[b + 1], V[a + 2] + V[b + 2]]);
      for (let q = 0; q < 3; q++) V[a + q] = V[b + q] = nn[q];
    }
    i = j;
  }
  g.col = c0;
}
const cutAt = (s) => {
  s.cut = true;
  return s;
};

export function hull(g, d, R, o = {}) {
  const lod = g.lod,
    H = hullFn(d),
    { L, B, D, pal } = d;
  const ns = lod === 0 ? (d.hero ? 28 : 18) : lod === 1 ? 8 : 4;
  const M0 = g.m.slice();
  const toH = (k) => {
    const o = k * VF,
      x = g.v[o] - M0[12],
      y = g.v[o + 1] - M0[13],
      z = g.v[o + 2] - M0[14];
    return [x * M0[0] + y * M0[1] + z * M0[2], x * M0[4] + y * M0[5] + z * M0[6], x * M0[8] + y * M0[9] + z * M0[10]];
  };
  const tag = (k0, mode, fn) => {
    for (let k = k0; k < g.nv; k++) {
      const q = k * VF,
        m = g.v[q + 11];
      if (m !== MAT.enamel && m !== MAT.trim && m !== MAT.wood) continue;
      const r = fn(toH(k), q);
      wxSet(g, k, mode, r[0]);
      g.v[q + 14] = r[1];
      if (r[2]) {
        g.v[q + 6] *= r[2][0];
        g.v[q + 7] *= r[2][1];
        g.v[q + 8] *= r[2][2];
      }
    }
  };
  const skin = (a, k) => {
    if (d.wood) (g.marineSkin || (g.marineSkin = [])).push({ a, b: g.nv, k });
  };
  const tAt = (f) => (f < 0.5 ? f : 0.5 + 0.5 * (1 - Math.pow(1 - (f - 0.5) * 2, 1.25)));
  const outM = d.wood ? pal.m : 'enamel';
  const setOut = (s, k = 0) => {
    let c = pal.out;
    if (pal.stripe && s > 0.9) c = pal.stripe;
    if (!d.wood && pal.bot && s < 0.3 && d.anti && o.bottom !== false) c = pal.bot;
    if (d.wood && k) c = tint(c, 0.86 + 0.26 * hash1(k, 7), (hash1(k, 9) - 0.5) * 0.08);
    g.col = c;
  };
  mat(g, outM, pal.out, { rough: d.wood ? 0.85 : 0.95, age: d.age, seed: d.seed, param: pal.tar || 0 });
  const girth = B / 2 + D * 0.6;
  const wl = o.wl ?? D * 0.3,
    grime = d.grime || [0.2, 0.17, 0.1],
    sdn = d.seed * 40;
  const afloat = o.wl !== undefined;
  const weather = (c, p, s, t) => {
    const n = noise2(p[0] * 1.3 + sdn, p[1] * 3 + p[2]);
    const band = (1 - smooth(0.0, 0.14 + 0.08 * n, p[1] - wl)) * (o.upturned ? 0.15 : 0.35) * d.age;
    let k = mix3(c, grime, clamp(band * 0.6 + (t < 0.25 ? (0.25 - t) * 0.9 * d.age : 0)));
    if (o.upturned)
      k = mix3(
        scale3(k, 0.94 + 0.1 * n),
        [0.3, 0.29, 0.26],
        clamp((noise2(p[0] * 0.9 + sdn, p[2] * 1.7) - 0.45) * 1.0 * d.age) * 0.4,
      );
    return scale3(k, lerp(0.88, 1, smooth(0.3, 0.7, s)));
  };
  const kOut = g.nv;
  const outWx = (p) => {
    const t = clamp(p[0] / L + 0.5),
      top = H.top(t),
      h = p[1] - wl;
    const sheer = smooth(top - 0.3, top - 0.05, p[1]) * (0.5 + 0.5 * smooth(0.05, 0.3, t));
    const bow = smooth(0.7, 0.98, t),
      keel = 1 - smooth(0.02, 0.2, Math.abs(p[2]));
    const sc = clamp(0.18 + 0.45 * sheer + 0.4 * bow + (afloat ? 0 : 0.55 * keel) + (d.wood ? 0.15 : 0));
    return [wxHull(h), sc * d.scuff];
  };
  for (const side of [1, -1]) {
    const flip = side < 0;
    if (d.wood && lod === 0) {
      const n = d.strakes;
      for (let k = 0; k < n; k++) {
        const s0 = k / n,
          s1 = (k + 1) / n;
        setOut(k === n - 1 ? 1 : 0.5, k + 1);
        g.seed = hash1(k, (d.seed * 100) | 0);
        g.ext = girth / n / 2;
        g.wear = k === 0 ? 0.4 : 0.1 * d.age;
        const lap = 0.015;
        const P = (f, q) => {
          const t = tAt(f),
            s = lerp(s0, s1, q),
            p = H(t, s, side);
          const e = lap * (1 - q) * (k ? 1 : 0) * smooth(1, 0.9, t);
          return [p[0], p[1] - e * (1 - s), p[2] + side * e * (0.4 + s)];
        };
        const c = g.col;
        grid(
          g,
          ns,
          1,
          (f, q) => {
            const p = P(f, q);
            g.col = weather(c, p, lerp(s0, s1, q), tAt(f));
            return p;
          },
          flip,
          (f, q) => [f * L, ((q - 0.5) * girth) / n],
        );
        g.col = c;
        if (k) {
          g.ao = 0.6;
          g.col = scale3(c, 0.7);
          grid(
            g,
            ns,
            1,
            (f, q) => (q ? P(f, 0) : H(tAt(f), s0, side)),
            flip,
            (f, q) => [f * L, q * 0.01],
          );
          g.ao = 1;
          g.col = c;
        }
      }
      g.ext = 0;
      g.wear = 0;
    } else {
      const rows =
        lod === 0
          ? [0, 0.15, 0.3, 0.3, 0.45, 0.45, 0.53, 0.62, 0.75, 0.88, 0.88, 1]
          : lod === 1
            ? [0, 0.3, 0.3, 0.45, 0.65, 0.88, 0.88, 1]
            : d.hero || d.wood
              ? [0, 0.45, 0.7, 1]
              : [0, 0.45, 1];
      let i = 0;
      while (i < rows.length - 1) {
        let j = i + 1;
        while (j < rows.length - 1 && rows[j + 1] !== rows[j]) j++;
        const band = rows.slice(i, j + 1);
        i = j + 1;
        if (lod < 2) setOut((band[0] + band[band.length - 1]) / 2 + (band[0] > 0.85 ? 0.1 : 0));
        const c0 = g.col;
        grid(
          g,
          ns,
          band.length - 1,
          (f, q) => {
            const s = band[Math.round(q * (band.length - 1))],
              t = tAt(f),
              p = H(t, s, side);
            g.col = weather(c0, p, s, t);
            return p;
          },
          flip,
          (f, q) => [f * L, lerp(band[0], band[band.length - 1], q) * girth],
        );
      }
    }
  }
  if (!(d.wood && lod === 0)) skin(kOut, 1);
  const notch =
    d.motor && d.hero && !lod && !d.dbl
      ? (() => {
          const A = H(0, 1, 1),
            wn = Math.min(0.32, A[2] * 0.6),
            y1 = A[1],
            yn = y1 - 0.13,
            r = 0.08,
            out = [];
          const half = [
            [wn + 0.05, y1],
            [wn + 0.015, y1 - 0.012],
            [wn, y1 - 0.04],
          ];
          for (let i = 0; i <= 4; i++) {
            const a = ((i / 4) * Math.PI) / 2;
            half.push([wn - r + r * Math.cos(a), yn + r - r * Math.sin(a)]);
          }
          for (const q of half) out.push(q);
          for (let i = half.length - 1; i >= 0; i--) out.push([-half[i][0], half[i][1]]);
          return out;
        })()
      : null;
  const cap = (inset, inward) => {
    if (d.dbl) return;
    const m = lod === 0 ? 6 : lod === 1 ? 3 : 2,
      pts = [];
    for (let i = m; i >= 0; i--) pts.push(H(0, i / m, 1, inset));
    for (let i = 1; i <= m; i++) pts.push(H(0, i / m, -1, inset));
    const k0 = H(0, 0, 1, inset),
      k1 = H(0, 1, 1, inset),
      sg = inward ? 1 : -1;
    const nrm = norm([sg * (k1[1] - k0[1]), -sg * (k1[0] - k0[0]), 0]);
    const strips = (rows) => {
      for (let i = 0; i < rows.length - 1; i++) {
        const p = rows[i],
          q = rows[i + 1];
        const Q = p[2] < 1e-3 ? [p, q, [q[0], q[1], -q[2]]] : [p, q, [q[0], q[1], -q[2]], [p[0], p[1], -p[2]]];
        face(
          g,
          Q,
          nrm,
          Q.map((v) => [v[2], v[1]]),
        );
      }
    };
    const rows = [];
    for (let i = 0; i <= m; i++) rows.push(H(0, i / m, 1, inset));
    if (d.motor && lod < 2) {
      const A = pts[0],
        B = pts[pts.length - 1],
        yn = A[1] - 0.13,
        wn = Math.min(0.32, A[2] * 0.6);
      const low = [];
      for (let i = 0; i <= m; i++) {
        if (rows[i][1] < yn) low.push(rows[i]);
        else {
          const p = rows[i - 1],
            q = rows[i];
          low.push(vlerp(p, q, (yn - p[1]) / (q[1] - p[1])));
          break;
        }
      }
      strips(low);
      if (notch) {
        for (const [P, s] of [
          [A, 1],
          [B, -1],
        ]) {
          const C = notch.filter((q) => q[0] * s > 0).sort((p, q) => Math.abs(q[0]) - Math.abs(p[0]));
          const at = (z, y) => [lerp(low[low.length - 1][0], P[0], clamp((y - yn) / (P[1] - yn))), y, z];
          const O = [P[0], yn, P[2]];
          const Q = [O, P, ...C.map((q) => at(q[0], q[1]))];
          face(
            g,
            Q,
            nrm,
            Q.map((p) => [p[2], p[1]]),
          );
        }
        return;
      }
      for (const [P, s] of [
        [A, 1],
        [B, -1],
      ]) {
        const q = [[P[0], yn, P[2]], P, [P[0], P[1], s * wn], [P[0], yn, s * (wn - 0.05)]];
        face(
          g,
          q,
          nrm,
          q.map((p) => [p[2], p[1]]),
        );
      }
      return;
    }
    strips(rows);
  };
  g.col = mix3(pal.out, grime, 0.15 * d.age);
  g.seed = d.seed;
  {
    const a = g.nv;
    cap(0, false);
    skin(a, 2);
  }
  if ((lod === 0 || (lod === 1 && d.wood && o.keel)) && !(d.tarp && o.upturned)) {
    const kc = d.wood
      ? pal.m === 'wood'
        ? scale3(pal.out, 0.8)
        : scale3(pal.out, 0.85)
      : scale3(pal.bot && d.anti ? pal.bot : pal.out, 0.9);
    g.col = kc;
    g.wear = 0.5;
    const kp = [];
    const n = lod ? 5 : 10;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = H(t, 0, 1);
      kp.push([p[0], p[1] - 0.015, 0]);
    }
    const st = H(1, 1, 1);
    kp.push([st[0] + 0.01, st[1] + 0.02, 0]);
    if (d.wood) {
      const mid = H(1, 0.5, 1);
      kp.splice(n + 1, 0, [mid[0] + 0.02, mid[1], 0]);
      g.tube(kp, lod ? 0.04 : 0.03, { seg: lod ? 3 : 4, sq: 1.3, caps: false });
      if (!d.dbl && lod === 0) {
        const a = H(0.02, 0, 1),
          b = H(0.3, 0, 1);
        g.prism(
          [
            [a[0], -0.05],
            [b[0], b[1]],
            [a[0], a[1]],
          ],
          -0.02,
          0.02,
        );
      }
    } else if (o.keel) g.tube(kp.slice(0, n + 1), 0.022, { seg: lod ? 3 : 4, caps: false });
    g.wear = 0;
  }
  tag(kOut, afloat ? WX.afloat : WX.ashore, outWx);
  const rail =
    d.rail ||
    (d.wood
      ? pal.m === 'wood' || d.seed > 0.5
        ? [0.17, 0.13, 0.095]
        : scale3(pal.out, 0.95)
      : d.seed > 0.6
        ? [0.06, 0.06, 0.058]
        : scale3(pal.out, 0.9));
  const railM = d.wood ? (d.rail || pal.m === 'wood' || d.seed > 0.5 ? 'wood' : 'trim') : 'enamel';
  const th = d.wood ? 0.025 : 0.05;
  const fy = Math.max(D * (d.wood ? 0.2 : 0.3), o.floor || 0);
  const inWx = (p, extra = 0) => {
    const t = clamp(p[0] / L + 0.5),
      h = p[1] - fy;
    const dirt =
      clamp((1 - smooth(-0.02, 0.32, h)) * 0.75 + 0.12 + extra + (0.3 - Math.min(0.3, t)) * 0.6) *
      (0.5 + 0.5 * d.age) *
      d.dirt;
    return [dirt, (d.wood ? 0.55 : 0.4) * d.scuff];
  };
  if (o.inside !== false) {
    const inM = d.wood ? (pal.inWood ? 'wood' : 'trim') : 'enamel';
    mat(g, inM, pal.inn, {
      rough: 0.95,
      age: d.age,
      seed: d.seed + 0.3,
      param: d.inTar ?? (pal.tar ? pal.tar * 0.6 : 0),
      wear: 0.2,
    });
    const ir =
        lod === 0
          ? [0, 0.15, 0.3, 0.45, 0.62, 0.8, 1]
          : lod === 1
            ? [0, 0.3, 0.45, 0.7, 1]
            : d.wood
              ? [0, 0.45, 1]
              : [0, 1],
      nt = ir.length - 1;
    const k0 = g.nv;
    for (const side of [1, -1])
      grid(
        g,
        ns,
        nt,
        (f, q) => {
          const s = ir[Math.round(q * nt)];
          g.ao = lerp(0.6, 1, s);
          g.col = mix3(scale3(pal.inn, lerp(0.8, 1, s)), d.grime || [0.16, 0.14, 0.1], 0.3 * (1 - s) * d.age);
          return H(tAt(f), s, side, th);
        },
        side > 0,
        (f, q) => [f * L, ir[Math.round(q * nt)] * girth],
      );
    skin(k0, 1);
    g.ao = 0.85;
    g.col = pal.inn;
    {
      const a = g.nv;
      cap(th, true);
      skin(a, 2);
    }
    g.ao = 1;
    g.wear = 0;
    tag(k0, WX.inner, (p) => inWx(p));
  }
  const kRail = g.nv;
  mat(g, railM, rail, { rough: 0.9, age: d.age, seed: d.seed, wear: 0.3 });
  if (lod < 2 || (d.wood && o.inside !== false && !o.upturned))
    for (const side of [1, -1]) {
      const pts = [];
      for (let i = 0; i <= ns; i++) {
        const p = H(tAt(i / ns), 1, side);
        pts.push([p[0], p[1] + 0.005, p[2] - side * th * 0.5]);
      }
      if (lod) {
        g.col = d.wood ? rail : d.rail ? scale3(pal.out, 0.95) : rail;
        const rw = d.wood ? 0.06 : 0.085,
          inn = (p, t) => [p[0], p[1] + 0.015, p[2] - side * Math.min(rw, Math.abs(p[2]))];
        for (let i = 0; i < ns; i++) {
          const a = H(tAt(i / ns), 1, side),
            b = H(tAt((i + 1) / ns), 1, side),
            c = inn(b),
            e = inn(a);
          a[1] += 0.015;
          b[1] += 0.015;
          const Q = [a, b, c, e];
          face(
            g,
            Q,
            [0, 1, 0],
            Q.map((p) => [p[0], p[2]]),
          );
          if (d.wood && lod === 1) {
            const S2 = [a, b, [b[0], b[1] - 0.035, b[2]], [a[0], a[1] - 0.035, a[2]]];
            face(
              g,
              S2,
              [0, 0, side],
              S2.map((p) => [p[0], p[1]]),
            );
          }
        }
      } else if (d.wood) {
        const Q = [],
          Nn = [];
        for (let i = 0; i <= ns; i++) {
          const t = tAt(i / ns),
            p = H(t, 1, side);
          Q.push([p[0], p[1] - 0.012, p[2] - side * 0.022 * smooth(1, 0.9, t)]);
          Nn.push([0, 1, 0]);
        }
        sweep(g, Q, Nn, 0.075, 0.028, { cap: !d.dbl, k: (f) => 1 - 0.6 * smooth(0.9, 1, f) });
      } else {
        const Q = [],
          Nn = [];
        for (let i = 0; i <= ns; i++) {
          const t = tAt(i / ns),
            p = H(t, 1, side);
          Q.push([p[0], p[1] - 0.015, p[2] - side * 0.035 * smooth(1, 0.9, t)]);
          Nn.push([0, 1, 0]);
        }
        const rc = g.col;
        if (d.rail) g.col = scale3(pal.out, 0.95);
        sweep(g, Q, Nn, 0.1, 0.035, { cap: true, k: (f) => 1 - 0.7 * smooth(0.92, 1, f) });
        g.col = d.rail || (lum(rc) < 0.2 ? rc : [0.07, 0.07, 0.068]);
        g.tube(
          pts.map((p, i) => {
            const t = tAt(i / ns);
            return [p[0], p[1] - 0.012, p[2] + side * (th * 0.5 + 0.018 * smooth(1, 0.92, t))];
          }),
          0.016,
          { seg: 5, sq: 1.4, caps: false, up: [0, 1, 0] },
        );
        g.col = rc;
      }
    }
  if (notch) {
    const a = H(0, 1, 1);
    if (d.rail) g.col = scale3(pal.out, 0.95);
    const O = [[a[2] - 0.01, a[1]], ...notch, [-a[2] + 0.01, a[1]]];
    const Q = O.map((q) => [a[0] + 0.03, q[1], q[0]]);
    const Nn = O.map((q, i) => {
      const p = O[Math.max(i - 1, 0)],
        r = O[Math.min(i + 1, O.length - 1)],
        dz = r[0] - p[0],
        dy = r[1] - p[1];
      return norm([0, -dz, dy]);
    });
    sweep(
      g,
      Q.map((p, i) => mad(p, Nn[i], -0.018)),
      Nn,
      0.075,
      0.035,
    );
  } else if (!d.dbl && lod === 0 && d.motor) {
    const a = H(0, 1, 1),
      wn = Math.min(0.32, a[2] * 0.6);
    if (d.rail) g.col = scale3(pal.out, 0.95);
    for (const s of [1, -1]) {
      beam(g, [a[0] + 0.025, a[1], s * a[2]], [a[0] + 0.025, a[1], s * wn], 0.07, 0.035, [0, 1, 0], { bev: 0.008 });
      face(
        g,
        [
          [a[0] - 0.005, a[1], s * wn],
          [a[0] + 0.05, a[1], s * wn],
          [a[0] + 0.06, a[1] - 0.13, s * (wn - 0.05)],
          [a[0] + 0.005, a[1] - 0.13, s * (wn - 0.05)],
        ],
        [0, 0.4, -s],
      );
    }
    beam(g, [a[0] + 0.03, a[1] - 0.13, -wn], [a[0] + 0.03, a[1] - 0.13, wn], 0.07, 0.035, [0, 1, 0], { bev: 0.008 });
  } else if (!d.dbl && lod === 0) {
    const a = H(0, 1, 1),
      b = H(0, 1, -1);
    beam(g, [a[0] + 0.02, a[1], a[2]], [b[0] + 0.02, b[1], b[2]], 0.05, 0.04, [0, 1, 0], { bev: 0.01 });
  }
  g.wear = 0;
  tag(kRail, WX.fit, () => [0, 0.6 * d.scuff]);
  if (d.tarp && o.upturned) tarp(g, d, H, lod);
  if (o.inside === false) return H;
  if (o.upturned) return H;
  const seatY = Math.max(D * 0.62, fy + 0.22);
  const seatM = d.wood || (!d.seatC && d.seed < 0.5) ? 'wood' : 'enamel',
    seatC =
      d.seatC || (seatM === 'wood' ? (pal.inWood ? scale3(pal.inn, 1.2) : [0.19, 0.155, 0.12]) : scale3(pal.inn, 1.05));
  const kFl = g.nv,
    floorC =
      d.floorC ||
      (d.wood
        ? pal.inWood
          ? scale3(pal.inn, 0.9)
          : [0.17, 0.15, 0.125]
        : mix3(scale3(pal.inn, 0.8), [0.16, 0.14, 0.1], 0.3));
  const f0 = d.dbl ? 0.18 : 0.06,
    f1 = 0.74;
  {
    if (d.wood && lod === 0) {
      const nb = d.hero ? 7 : 5,
        wmax = H.zAt(0.45, fy) - 0.03;
      if (o.wl !== undefined) {
        mat(g, 'wood', scale3(floorC, 0.55), { age: d.age, ao: 0.6, seed: 0.4 });
        const y = fy - 0.025,
          a0 = g.nv;
        for (let i = 0; i < 8; i++) {
          const xa = Math.max((lerp(0.01, 0.9, i / 8) - 0.5) * L, H(0, 0.5, 1, th)[0] + 0.01),
            xb = (lerp(0.01, 0.9, (i + 1) / 8) - 0.5) * L;
          const za = H.zXY(xa, y, th * 0.6),
            zb = H.zXY(xb, y, th * 0.6);
          face(
            g,
            [
              [xa, y, -za],
              [xa, y, za],
              [xb, y, zb],
              [xb, y, -zb],
            ],
            [0, 1, 0],
            [
              [xa, -za],
              [xa, za],
              [xb, zb],
              [xb, -zb],
            ],
          );
        }
        skin(a0, 3);
      }
      for (let k = 0; k < nb; k++) {
        const z = lerp(-wmax, wmax, (k + 0.5) / nb),
          w = (2 * wmax) / nb;
        const zi = (t) => H.zXY((t - 0.5) * L, fy, th + 0.02);
        let a = f0,
          b = f1;
        while (a < 0.45 && zi(a) < Math.abs(z) + w / 2) a += 0.03;
        while (b > 0.5 && zi(b) < Math.abs(z) + w / 2) b -= 0.03;
        if (b - a < 0.05) continue;
        mat(g, 'wood', tint(floorC, R.range(0.8, 1.2)), { age: d.age, seed: R(), ao: 0.8 });
        if (d.hero) {
          const j = (hash1(k, 77) - 0.5) * 0.06;
          a = Math.max(f0, a + j);
          b = Math.min(f1, b - j);
        }
        beam(g, [(a - 0.5) * L, fy, z], [(b - 0.5) * L, fy, z], w - 0.014, 0.022, [0, 1, 0], {
          bev: d.hero ? 0.004 : 0,
          flat: true,
          bottom: false,
          caps: d.hero ? 2 : 0,
        });
      }
    } else {
      mat(g, d.wood ? 'wood' : 'enamel', d.wood ? scale3(floorC, 0.9) : floorC, {
        rough: 1,
        age: d.age,
        ao: 0.78,
        seed: 0.4,
      });
      const n = lod ? 3 : 6;
      for (let i = 0; i < n; i++) {
        const a = lerp(d.dbl ? 0.12 : 0.01, 0.85, i / n),
          b = lerp(d.dbl ? 0.12 : 0.01, 0.85, (i + 1) / n);
        const xa = Math.max((a - 0.5) * L, H(0, 0.4, 1, th)[0] + 0.01),
          xb = (b - 0.5) * L,
          za = Math.max(0, H.zXY(xa, fy, th) - 0.01),
          zb = Math.max(0, H.zXY(xb, fy, th) - 0.01);
        face(
          g,
          [
            [xa, fy, -za],
            [xa, fy, za],
            [xb, fy, zb],
            [xb, fy, -zb],
          ],
          [0, 1, 0],
          [
            [xa, -za],
            [xa, za],
            [xb, zb],
            [xb, -zb],
          ],
        );
      }
      skin(kFl, 3);
    }
  }
  tag(kFl, WX.inner, (p) => (d.wood ? inWx(p, 0.1) : [inWx(p, 0.1)[0], 0.5]));
  const kRib = g.nv;
  if (d.wood && lod === 0) {
    mat(g, 'wood', scale3(pal.inWood ? pal.inn : pal.inn, 0.9), { age: d.age, ao: 0.85 });
    if (!pal.inWood) g.mat = MAT.trim;
    const step = d.hero ? 0.42 / L : 0.09,
      c0 = g.col;
    for (let t = 0.12; t < 0.88; t += step)
      for (const side of [1, -1]) {
        const pts = [],
          nn = [],
          m = d.hero ? 7 : 5;
        for (let i = 0; i <= m; i++) {
          const s = lerp(0.2, 0.985, i / m),
            p = H(t, s, side, th - 0.004),
            q = H(t, Math.min(1, s + 0.03), side, th),
            r = H(t, s - 0.03, side, th);
          const tg = norm(sub(q, r));
          pts.push(p);
          nn.push(norm([0, Math.abs(tg[2]), -side * tg[1]]));
        }
        g.col = scale3(c0, 0.9 + 0.2 * hash1(Math.round(t * 100), 5));
        g.seed = hash1(Math.round(t * 100), side + 3);
        sweep(g, pts, nn, d.hero ? 0.045 : 0.038, d.hero ? 0.04 : 0.03, { k: (f) => 1.1 - 0.35 * f });
      }
    g.col = c0;
    if (d.hero)
      for (const side of [1, -1]) {
        const pts = [],
          nn = [];
        for (let i = 0; i <= 10; i++) {
          const t = lerp(d.dbl ? 0.15 : 0.04, 0.8, i / 10),
            x = (t - 0.5) * L,
            y = seatY - 0.07;
          pts.push([x, y, side * Math.max(0.02, H.zXY(x, y, th + 0.03))]);
          nn.push([0, 0, -side]);
        }
        sweep(g, pts, nn, 0.06, 0.025);
      }
  }
  tag(kRib, WX.inner, (p) => inWx(p));
  const kSeat = g.nv;
  const seats =
    d.seats ||
    (d.console ? [0.14, 0.36, 0.7] : d.dbl ? [0.25, 0.5, 0.72] : d.motor ? [0.16, 0.45, 0.7] : [0.1, 0.42, 0.68]);
  seats.forEach((t, si) => {
    if (lod === 2 && !d.hero && !d.wood && t !== seats[Math.min(1, seats.length - 1)]) return;
    if (d.fore && t > d.fore - 0.03) return;
    const w = t < 0.2 ? 0.36 : 0.25,
      xa = (t - 0.5) * L - w / 2,
      xb = xa + w;
    const zi = (x, y) => Math.max(0.02, Math.min(H.zXY(x, y, th), H.zXY(x, y - 0.04, th)) - 0.012);
    const za = zi(xa, seatY),
      zb = zi(xb, seatY);
    mat(g, seatM, tint(seatC, 0.88 + 0.22 * hash1(si, (d.seed * 997) | 0)), {
      rough: 0.95,
      age: d.age,
      seed: hash1(si + 9, (d.seed * 997) | 0),
      wear: 0.3,
    });
    const aft = t < 0.2 && !d.motor,
      x0 = aft ? H(0, 0.7, 1, th)[0] + 0.01 : xa,
      z0 = aft ? zi(x0, seatY) : za;
    const top = [
      [x0, seatY, -z0],
      [x0, seatY, z0],
      [xb, seatY, zb],
      [xb, seatY, -zb],
    ];
    const pad = lod === 0 && d.hero && !d.wood && seatM === 'enamel' && lum(seatC) < 0.4;
    if (lod === 0 && d.wood && d.hero) {
      const xm = (x0 + xb) / 2,
        zm = (z0 + zb) / 2;
      face(
        g,
        [top[0], top[1], [xm - 0.003, seatY, zm], [xm - 0.003, seatY, -zm]],
        [0, 1, 0],
        [
          [-z0, x0],
          [z0, x0],
          [zm, xm],
          [-zm, xm],
        ],
      );
      g.seed = (g.seed + 0.37) % 1;
      face(
        g,
        [[xm + 0.003, seatY, -zm], [xm + 0.003, seatY, zm], top[2], top[3]],
        [0, 1, 0],
        [
          [-zm, xm],
          [zm, xm],
          [zb, xb],
          [-zb, xb],
        ],
      );
    } else if (pad) {
      const c0 = g.col,
        yb = seatY - 0.05,
        pz = Math.min(z0, zb) - 0.03,
        n = pz > 0.4 ? 2 : 1,
        pw = (2 * pz) / n;
      g.col = scale3(pal.inn, 1.05);
      face(
        g,
        top.map((p) => [p[0], yb, p[2]]),
        [0, 1, 0],
      );
      for (const [x, s, z] of [
        [xb, 1, zb],
        [x0, -1, z0],
      ]) {
        if (aft && s < 0) continue;
        const zf = Math.min(z, zi(x, fy));
        g.ao = 0.8;
        face(
          g,
          [
            [x, yb, z],
            [x, yb, -z],
            [x, fy, -zf],
            [x, fy, zf],
          ],
          [s, 0, 0],
        );
        g.ao = 1;
        g.tube(
          [
            [x - s * 0.01, yb - 0.012, -z],
            [x - s * 0.01, yb - 0.012, z],
          ],
          0.018,
          { seg: 6, caps: false },
        );
      }
      mat(g, 'plain', c0, { rough: 0.6 });
      for (let i = 0; i < n; i++)
        g.rboxAt((x0 + xb) / 2, yb + 0.03, -pz + (i + 0.5) * pw, xb - x0 - 0.02, 0.07, pw - 0.012, 0.03, Infinity, {
          bs: 2,
          skip: '-y',
        });
      return;
    } else
      face(
        g,
        top,
        [0, 1, 0],
        top.map((p) => [p[2], p[0]]),
      );
    if (lod === 0 && d.wood)
      for (const s of [1, -1]) {
        const z = (zb + za) / 2,
          x = (x0 + xb) / 2,
          up = H(x / L + 0.5, 0.97, 1, th + 0.005);
        const arm = 0.24,
          rise = Math.min(0.2, up[1] - seatY - 0.02);
        if (rise < 0.06) continue;
        const wall = (f) => lerp(z + 0.01, up[2], f),
          n = d.hero ? 6 : 4,
          O = [],
          I = [];
        for (let i = 0; i <= n; i++) {
          const f = i / n;
          O.push(f < 0.5 ? [lerp(z - arm, wall(0), f * 2), 0] : [wall(f * 2 - 1), (f * 2 - 1) * rise]);
          const A = [z - arm, 0.012],
            C = [wall(0) - 0.07, 0.06],
            Bq = [wall(1) - 0.015, rise];
          I.push([0, 1].map((q) => lerp(lerp(A[q], C[q], f), lerp(C[q], Bq[q], f), f)));
        }
        const P3 = (p, dx) => [x + dx, seatY + p[1], s * p[0]],
          hk = 0.02;
        for (let i = 0; i < n; i++) {
          for (const dx of [-hk, hk]) {
            const Q = [P3(O[i], dx), P3(O[i + 1], dx), P3(I[i + 1], dx), P3(I[i], dx)];
            face(
              g,
              Q,
              [Math.sign(dx), 0, 0],
              [O[i], O[i + 1], I[i + 1], I[i]].map((p, q) => [
                ((i + (q === 1 || q === 2 ? 1 : 0)) / n) * 0.4,
                p[1] * 0.3 + (q > 1 ? 0.06 : 0),
              ]),
            );
          }
          const Q = [P3(I[i], -hk), P3(I[i], hk), P3(I[i + 1], hk), P3(I[i + 1], -hk)];
          faceAuto(
            g,
            Q,
            [0, 1, -s],
            [
              [(i / n) * 0.4, 0],
              [(i / n) * 0.4, 0.04],
              [((i + 1) / n) * 0.4, 0.04],
              [((i + 1) / n) * 0.4, 0],
            ],
          );
        }
      }
    if (lod < 2) {
      const dn = (p) =>
        d.wood || lod
          ? [p[0], p[1] - 0.035, p[2] * 0.97]
          : [p[0], fy, Math.sign(p[2]) * Math.min(Math.abs(p[2]), zi(p[0], fy))];
      g.ao = 0.8;
      face(g, [top[2], top[3], dn(top[3]), dn(top[2])], [1, 0, 0]);
      if (!aft) face(g, [top[0], top[1], dn(top[1]), dn(top[0])], [-1, 0, 0]);
      g.ao = 1;
      if (!lod && d.hero && !d.wood && seatM === 'enamel') {
        g.tube(
          [
            [xb - 0.01, seatY - 0.012, -zb],
            [xb - 0.01, seatY - 0.012, zb],
          ],
          0.018,
          { seg: 6, caps: false },
        );
        if (!aft)
          g.tube(
            [
              [x0 + 0.01, seatY - 0.012, -z0],
              [x0 + 0.01, seatY - 0.012, z0],
            ],
            0.018,
            { seg: 6, caps: false },
          );
      }
    }
  });
  tag(kSeat, WX.inner, (p, q) => {
    const r = inWx(p, 0.12);
    return [p[1] > seatY - 0.01 ? (0.3 * d.age + 0.1) * d.dirt : r[0], 0.6 * d.scuff];
  });
  const kFd = g.nv;
  if ((lod < 2 || d.fore || d.wood) && (d.fore || !d.wood || d.seed > 0.4)) {
    mat(g, d.wood ? seatM : 'enamel', d.deckC || (d.wood ? seatC : pal.out), { rough: 0.95, age: d.age, seed: 0.2 });
    const t0 = d.fore || (d.wood ? 0.86 : 0.8),
      n = lod ? 2 : t0 < 0.75 ? 7 : 4,
      pts = [];
    const uvd = (P) => P.map((p) => [p[0], p[2]]);
    if (t0 < 0.75) {
      const cam = (t, s) => {
        const p = H(t, 1, 1),
          z = Math.max(0, p[2] - 0.03) * s;
        return [p[0], p[1] + 0.005 + 0.07 * (1 - s * s) * Math.min(1, p[2] / 0.5), z];
      };
      grid(
        g,
        lod ? 3 : 10,
        lod ? 2 : 8,
        (f, q) => cam(lerp(t0, 0.995, f), 1 - 2 * q),
        false,
        (f, q, p) => [p[0], p[2]],
      );
      pts.push(cam(t0, 1), cam(t0, -1));
      if (!lod && !d.wood) {
        const c0 = g.col;
        const lip = [];
        for (let i = 0; i <= 8; i++) lip.push(add(cam(t0, 1 - i / 4), [0, 0.0, 0]));
        g.tube(lip, 0.018, { seg: 5, caps: false });
        g.col = scale3(c0, 0.35);
        g.ao = 0.7;
        const ht0 = t0 + 0.07,
          ht1 = t0 + 0.2,
          hs = 0.5,
          ring2 = [];
        for (const [a, b] of [
          [ht0, -hs],
          [ht1, -hs],
          [ht1, hs],
          [ht0, hs],
          [ht0, -hs],
        ])
          ring2.push([a, b]);
        const hp = [];
        for (let i = 0; i < 4; i++)
          for (let k = 0; k < 4; k++) {
            const f = k / 4;
            hp.push(
              add(cam(lerp(ring2[i][0], ring2[i + 1][0], f), lerp(ring2[i][1], ring2[i + 1][1], f)), [0, 0.004, 0]),
            );
          }
        hp.push(hp[0]);
        g.tube(hp, 0.005, { seg: 3, caps: false });
        g.col = c0;
        g.ao = 1;
        cleat(g, cam(0.9, 0), 0, 0.6, { zinc: true });
      }
    } else {
      for (let i = 0; i <= n; i++) pts.push(add(H(lerp(t0, 1, i / n), 1, 1), [0, -0.01, 0]));
      for (let i = n - 1; i >= 0; i--) pts.push(add(H(lerp(t0, 1, i / n), 1, -1), [0, -0.01, 0]));
      face(g, pts, [0, 1, 0], uvd(pts));
    }
    if (d.wood) skin(kFd, 3);
    if (!lod || t0 < 0.75 || d.fore) {
      const a = pts[0],
        b = pts[pts.length - 1],
        yb = t0 < 0.75 ? fy : seatY,
        zz = Math.max(0.02, H.zXY(a[0], yb + 0.02, th) - 0.02);
      g.ao = 0.7;
      const c0 = g.col;
      if (t0 < 0.75 && !d.wood) g.col = pal.inn;
      const q =
        t0 < 0.75
          ? [[a[0], a[1] + 0.07, 0], a, [a[0], yb, zz], [b[0], yb, -zz], b]
          : [a, b, [b[0], yb, -zz], [a[0], yb, zz]];
      face(
        g,
        q,
        [-1, 0, 0],
        q.map((p) => [p[2], p[1]]),
      );
      g.ao = 1;
      g.col = c0;
    }
    if (d.aft) {
      const a0 = g.nv,
        A = H(0, 1, 1),
        Bq = H(d.aft, 1, 1),
        q = [
          [A[0], A[1] - 0.01, A[2]],
          [Bq[0], Bq[1] - 0.01, Bq[2]],
          [Bq[0], Bq[1] - 0.01, -Bq[2]],
          [A[0], A[1] - 0.01, -A[2]],
        ];
      face(g, q, [0, 1, 0], uvd(q));
      skin(a0, 3);
      {
        const zz = Math.max(0.02, H.zXY(Bq[0], seatY, th) - 0.02),
          w = [q[1], q[2], [Bq[0], seatY, -zz], [Bq[0], seatY, zz]];
        g.ao = 0.7;
        face(
          g,
          w,
          [1, 0, 0],
          w.map((p) => [p[2], p[1]]),
        );
        g.ao = 1;
      }
    }
  }
  tag(kFd, WX.inner, () => [0.25 * d.age * d.dirt, (d.wood ? 0.6 : 0.3) * d.scuff]);
  if (lod === 2) {
    if (d.hero && d.motor && o.motor !== false) {
      const k = g.nv,
        p = add(H(0, 1, 1), [0, -0.12, 0]),
        c0 = rngFor(Math.floor(d.seed * 1e5), 44).pick(COWLS);
      mat(g, 'enamel', d.cowl || c0, { rough: 0.9, age: 0.6 });
      g.bx(p[0] - 0.5, p[1] + 0.08, -0.16, p[0] - 0.02, p[1] + 0.42, 0.16);
      if (d.console) {
        const x = (d.fore && d.fore < 0.7 ? d.fore - 0.6 : 0.04) * L,
          z = 0.1 * B,
          h = Math.max(0.6, D - fy + 0.16);
        mat(g, 'enamel', d.deckC || pal.out, { rough: 0.95, age: d.age });
        g.bx(x - 0.18, fy, z - 0.2, x + 0.22, fy + h, z + 0.2, { skip: 'y' });
      }
      tag(k, WX.fit, () => [0, 0.35]);
    }
    return H;
  }
  const kFit = g.nv;
  const rowT = d.seats ? Math.max(0.15, (d.seats.find((t) => t > 0.25) ?? 0.45) - 0.32 / L) : 0.33;
  if (lod === 0 && !d.console && d.tholes)
    for (const side of [1, -1]) {
      const p = H(rowT, 1, side),
        z = p[2] - side * 0.022;
      mat(g, 'wood', scale3(rail, 0.9), { age: d.age, seed: 0.61 });
      beam(g, [p[0] - 0.16, p[1] + 0.03, z], [p[0] + 0.14, p[1] + 0.03, z], 0.05, 0.035, [0, 1, 0], { bev: 0.008 });
      log(g, [p[0] + 0.04, p[1] + 0.03, z], [p[0] + 0.05, p[1] + 0.18, z + side * 0.01], 0.02, 0.014, {
        seg: 6,
        n: 1,
        wob: 0,
        caps: 1,
        endCol: null,
      });
      beam(g, [p[0] - 0.12, p[1] + 0.065, z], [p[0] - 0.07, p[1] + 0.065, z], 0.045, 0.04, [0, 1, 0], { bev: 0.008 });
    }
  else if (lod === 0 && !d.console)
    for (const side of [1, -1]) {
      const p = H(rowT, 1, side);
      mat(g, 'metal', [0.35, 0.35, 0.35], { param: 1, age: 0.7 });
      g.tube(
        [
          [p[0] - 0.035, p[1] + 0.1, p[2]],
          [p[0] - 0.03, p[1] + 0.05, p[2]],
          [p[0], p[1] + 0.035, p[2]],
          [p[0] + 0.03, p[1] + 0.05, p[2]],
          [p[0] + 0.035, p[1] + 0.1, p[2]],
        ],
        0.008,
        { seg: 4 },
      );
    }
  if (d.console) {
    const x = (d.fore && d.fore < 0.7 ? d.fore - 0.6 : 0.04) * L,
      z = 0.1 * B,
      h = Math.max(0.6, D - fy + 0.16),
      cw = 0.22;
    mat(g, 'enamel', d.deckC || mix3(pal.inn, dull(WHITE), 0.5), { rough: 0.95, age: d.age });
    g.push(T(x, fy, z));
    if (lod)
      g.prism(
        [
          [-0.2, 0],
          [0.3, 0],
          [0.2, h],
          [0.0, h],
          [-0.2, h - 0.16],
        ],
        -cw,
        cw,
      );
    else {
      loft(
        g,
        [
          [0, -0.23, 0.33, cw + 0.03, 3.5],
          [0.04, -0.2, 0.3, cw, 3.5],
          [h - 0.3, -0.17, 0.27, cw - 0.01, 3.5],
          [h - 0.2, -0.2, 0.25, cw, 3.5],
          cutAt([h - 0.17, -0.2, 0.245, cw, 3.5]),
          [h, -0.02, 0.21, cw - 0.01, 3.5],
          cutAt([h + 0.005, -0.01, 0.2, cw - 0.02, 3.5]),
          [h + 0.01, 0.09, 0.1, 0.005, 2],
        ],
        d.hero ? 24 : 16,
        (s) => {
          g.ao = s[0] < 0.03 ? 0.6 : 1;
        },
      );
      g.ao = 1;
    }
    mat(g, 'glass', [0.1, 0.11, 0.11], { param: 0.25 });
    const sn = lod ? 4 : 10,
      scr = (f, up) => {
        const a = lerp(-1.9, 1.9, f),
          c = Math.cos(a),
          s = Math.sin(a),
          e = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.6);
        const hh = 0.2 * smooth(1.95, 1.2, Math.abs(a)) + 0.02;
        return [0.06 + 0.15 * e(c) - (up ? (0.12 * hh) / 0.22 : 0), h - 0.01 + (up ? hh : 0), (cw - 0.01) * e(s)];
      };
    grid(
      g,
      sn,
      1,
      (f, q) => scr(f, q > 0.5),
      true,
      (f, q) => [f, q],
    );
    if (!lod) {
      mat(g, 'plain', [0.03, 0.03, 0.03], { rough: 0.5 });
      const rim = [];
      for (let i = 0; i <= sn; i++) rim.push(scr(i / sn, true));
      g.tube(rim, 0.008, { seg: 4, caps: false });
      face(
        g,
        [
          [-0.185, h - 0.155, -0.15],
          [-0.185, h - 0.155, 0.15],
          [-0.05, h - 0.02, 0.15],
          [-0.05, h - 0.02, -0.15],
        ].map((p) => [p[0] - 0.012, p[1] + 0.012, p[2]]),
        [-0.7, 0.7, 0],
      );
      g.push(chain(T(-0.2, h - 0.07, 0), RZ(0.9)));
      torus(g, 0.15, 0.013, 16, 5);
      g.bx(-0.15, -0.005, -0.01, 0.15, 0.005, 0.01);
      g.bx(-0.01, -0.005, -0.15, 0.01, 0.005, 0);
      g.cyl(0.03, 0.025, -0.08, 0.01, 8);
      g.pop();
      g.rboxAt(-0.05, h - 0.3, cw + 0.02, 0.14, 0.1, 0.05, 0.015, Infinity, { bs: 1 });
      g.tube(
        [
          [-0.05, h - 0.3, cw + 0.05],
          [0.0, h - 0.14, cw + 0.07],
        ],
        0.012,
        { seg: 5 },
      );
      if (d.hero) {
        g.col = [0.12, 0.12, 0.12];
        g.tube(
          [
            [-0.08, 0.14, -cw - 0.002],
            [0.14, 0.14, -cw - 0.002],
            [0.14, h - 0.36, -cw + 0.006],
            [-0.08, h - 0.36, -cw + 0.006],
            [-0.08, 0.14, -cw - 0.002],
          ],
          0.005,
          { seg: 3, caps: false },
        );
        g.col = [0.03, 0.03, 0.03];
        g.rboxAt(0.0, h - 0.13, cw + 0.072, 0.05, 0.03, 0.03, 0.012, Infinity, { bs: 1 });
      }
      mat(g, 'metal', [0.4, 0.4, 0.4], { param: 1, age: 0.4 });
      g.tube(
        [
          [0.0, h - 0.05, -cw],
          [0.0, h + 0.06, -cw - 0.03],
          [0.15, h + 0.06, -cw - 0.03],
          [0.17, h - 0.05, -cw],
        ],
        0.01,
        { seg: 5, caps: false },
      );
    }
    g.pop();
    if (lod && d.hero) {
      const sx = x - 0.72,
        sc = d.seatC || [0.2, 0.2, 0.2];
      mat(g, 'enamel', scale3(pal.inn, 1.1), { rough: 0.95, age: d.age });
      g.bx(sx - 0.2, fy, z - 0.24, sx + 0.2, fy + 0.4, z + 0.24, { skip: 'yY' });
      mat(g, 'plain', sc, { rough: 0.6 });
      g.bx(sx - 0.22, fy + 0.4, z - 0.24, sx + 0.22, fy + 0.5, z + 0.24, { skip: 'y' });
      g.bx(sx - 0.26, fy + 0.5, z - 0.23, sx - 0.18, fy + 0.78, z + 0.23, { skip: 'y' });
    }
    if (!lod && d.hero) {
      const sx = x - 0.72;
      mat(g, 'enamel', scale3(pal.inn, 1.1), { rough: 0.95, age: d.age });
      g.push(T(sx, fy, z));
      loft(
        g,
        [
          [0, -0.22, 0.22, 0.26, 4],
          [0.04, -0.2, 0.2, 0.24, 4],
          [0.38, -0.2, 0.2, 0.24, 4],
          cutAt([0.4, -0.19, 0.19, 0.23, 4]),
          [0.4, -0.01, 0.01, 0.01, 2],
        ],
        16,
        (s) => {
          g.ao = s[0] < 0.03 ? 0.6 : 1;
        },
      );
      g.ao = 1;
      g.pop();
      mat(g, 'plain', d.seatC || [0.2, 0.2, 0.2], { rough: 0.6 });
      g.rboxAt(sx, fy + 0.445, z, 0.44, 0.09, 0.48, 0.04, Infinity, { bs: 2 });
      for (const s of [-1, 1])
        g.rboxAt(sx - 0.02, fy + 0.49, z + s * 0.21, 0.36, 0.06, 0.08, 0.028, Infinity, { bs: 1 });
      g.push(chain(T(sx - 0.21, fy + 0.62, z), RZ(0.2)));
      g.rbox(0.08, 0.34, 0.46, 0.038, Infinity, { bs: 2 });
      for (const s of [-1, 1]) g.rboxAt(0.04, -0.02, s * 0.2, 0.07, 0.26, 0.08, 0.03, Infinity, { bs: 1 });
      g.pop();
    }
  }
  if (o.oars !== false && !d.console) {
    const ol = Math.min(2.4, L * 0.58, d.fore ? L * (d.fore - 0.16) : 9);
    const R = rngFor(Math.floor(d.seed * 1e5), 41);
    for (const side of [1, -1]) {
      const z = side * B * R.range(0.14, 0.22),
        x = -L * 0.36 + R.jit(0.1),
        jz = R.jit(0.08);
      if (d.loose) {
        const xa = (Math.min(...seats.filter((t) => t > 0.2)) - 0.5) * L - (side > 0 ? 0.8 : 0.65),
          y = seatY + 0.025;
        oar(
          g,
          [Math.min(xa + ol, ((d.fore || 0.9) - 0.5) * L - 0.05), y, z * (side > 0 ? 0.3 : 0.7) + jz],
          [xa, y, z * (side > 0 ? 0.9 : 0.6) - jz],
          [0.2, 0.17, 0.135],
        );
      } else oar(g, [x + ol, seatY + 0.03, z * 0.8], [x, seatY + 0.03 + (side > 0 ? 0.01 : 0), z + jz]);
    }
    if (d.loose && !lod)
      for (let k = 0; k < 3; k++) {
        mat(g, 'wood', tint(scale3(floorC, 2.0), R.range(0.8, 1.2)), { age: 0.95, seed: R(), ao: 0.85 });
        const x = -L * 0.36 + R.jit(0.1),
          z = (k - 1) * 0.16 + R.jit(0.04) * 0.5,
          l = R.range(0.9, 1.3),
          y = fy + 0.021;
        beam(g, [x, y, z], [x + l, y, z + R.jit(0.15) * 0.4], 0.13, 0.02, [0, 1, 0], {
          bev: 0.003,
          flat: true,
          bottom: false,
        });
      }
  }
  if (lod === 0 && d.clutter < 0.6) {
    const R = rngFor(Math.floor(d.seed * 1e5), 42);
    const x = ((d.console ? 0.25 : 0.28) - 0.5) * L;
    if (d.clutter < 0.25) {
      mat(
        g,
        'enamel',
        R.pick([
          [0.4, 0.13, 0.05],
          [0.09, 0.14, 0.24],
          [0.45, 0.44, 0.41],
        ]),
        { rough: 0.95, age: 0.8 },
      );
      g.tr(x, fy + 0.01, -0.2);
      g.lathe(
        [
          [0.1, 0],
          [0.13, 0.24],
          [0.12, 0.24],
          [0.095, 0.02],
          [0, 0.02],
        ],
        10,
      );
      g.pop();
    } else if (d.clutter < 0.45) {
      mat(
        g,
        'cloth',
        R.pick([
          [0.45, 0.15, 0.05],
          [0.38, 0.08, 0.06],
          [0.09, 0.12, 0.2],
        ]),
        { age: 0.8 },
      );
      g.push(chain(T(x, fy + 0.07, 0.15), RY(R() * 3)));
      g.rbox(0.45, 0.12, 0.35, 0.05, Infinity, { bs: 1, disp: 0.02 });
      g.pop();
    } else if (d.motor) {
      const aft = seats.find((t) => t < 0.3),
        tx = d.hero && aft !== undefined ? (aft - 0.5) * L + 0.42 : x,
        tz = d.hero ? -0.3 : 0.1;
      mat(g, 'enamel', [0.24, 0.05, 0.035], { rough: 0.95, age: 0.8 });
      g.push(chain(T(tx, fy + 0.1, tz), RY(R.jit(0.4))));
      g.rbox(0.3, 0.2, 0.44, 0.05, Infinity, { bs: 2 });
      mat(g, 'plain', [0.03, 0.03, 0.03], { rough: 0.6 });
      g.tr(0.05, 0.1, 0.12);
      g.cyl(0.035, 0.035, 0, 0.03, 8);
      g.pop();
      g.rboxAt(0, 0.12, -0.05, 0.04, 0.03, 0.16, 0.01, Infinity, { bs: 1 });
      g.pop();
      if (d.hero) {
        const bx = aft !== undefined ? (aft - 0.5) * L + 0.18 : tx - 0.3,
          sx = H(0, 1, 1)[0],
          wy = H.top(0) - 0.13,
          rx = bx - 0.36;
        g.tube(
          spline(
            [
              [tx - 0.08, fy + 0.2, tz + 0.04],
              [tx - 0.17, fy + 0.17, tz + 0.06],
              [Math.max(bx + 0.04, tx - 0.21), fy + 0.04, tz + 0.12],
              [bx - 0.03, fy + 0.04, tz + 0.14],
            ],
            8,
          ),
          0.01,
          { seg: 5, caps: false },
        );
        if (rx - sx > 0.12)
          g.tube(
            spline(
              [
                [rx + 0.03, fy + 0.06, -0.2],
                [lerp(rx, sx, 0.5), fy + 0.12, -0.19],
                [sx + 0.12, wy - 0.04, -0.15],
                [sx + 0.05, wy + 0.04, -0.11],
              ],
              8,
            ),
            0.01,
            { seg: 5, caps: false },
          );
      }
    } else coil(g, [(0.56 - 0.5) * L, fy + 0.01, 0.1], 0.15, R, ROPE.white, { turns: 3, per: 9 });
  }
  if (o.fenders) {
    const R = rngFor(Math.floor(d.seed * 1e5), 43);
    const fc = R.pick([
      [0.44, 0.43, 0.39],
      [0.44, 0.43, 0.39],
      [0.1, 0.14, 0.24],
      [0.44, 0.17, 0.07],
    ]);
    for (const t of [0.3, 0.58]) {
      const p = H(t, 1, o.fenders),
        r = 0.075,
        c = [p[0] + R.jit(0.1), Math.max(wl + 0.22, p[1] - 0.3), p[2] + o.fenders * (r + 0.02)];
      mat(g, 'enamel', fc, { rough: 0.95, age: 0.9, seed: t });
      g.push(chain(T(c[0], c[1], c[2]), RZ(R.jit(0.12))));
      lathe(
        g,
        lod
          ? [
              [0, -0.24],
              [r, -0.15],
              [r, 0.15],
              [0, 0.24],
            ]
          : [
              [0, -0.25],
              [0.02, -0.24],
              [r * 0.8, -0.19],
              [r, -0.13],
              [r, 0.13],
              [r * 0.8, 0.19],
              [0.02, 0.24],
              [0, 0.26],
            ],
        8,
      );
      g.pop();
      if (!lod)
        rope(
          g,
          [
            [c[0], c[1] + 0.25, c[2]],
            [c[0], p[1] + 0.03, p[2] + o.fenders * 0.02],
            [c[0], p[1] - 0.08, p[2] - o.fenders * 0.08],
          ],
          0.007,
          ROPE.white,
          { seg: 3 },
        );
    }
  }
  if (!lod && d.hero && !d.wood && d.motor)
    for (const s of [1, -1]) {
      const p = H(0.05, 1, s);
      cleat(g, [p[0], p[1] + 0.02, p[2] - s * 0.035], 0, 0.5, { zinc: true });
    }
  if (d.motor && o.motor !== false)
    outboard(g, add(H(0, 1, 1), [0, -0.12, 0]), rngFor(Math.floor(d.seed * 1e5), 44), d);
  tag(kFit, WX.fit, () => [0, 0.35]);
  return H;
}

function tarp(g, d, H, lod) {
  const { L, D, B } = d,
    sd = d.seed * 30;
  mat(g, 'cloth', d.tarp, { rough: 0.7, age: 0.7, seed: d.seed });
  const ns = lod === 0 ? 40 : lod === 1 ? 10 : 4,
    nt = lod === 0 ? 20 : lod === 1 ? 6 : 4;
  const ties = [0.2, 0.45, 0.7];
  const P = (f, q) => {
    const t = f < 0.7 ? f : 0.7 + 0.3 * (1 - Math.pow(Math.max(0, 1 - (f - 0.7) / 0.3), 1.3)),
      s = 1 - Math.abs(q * 2 - 1),
      side = q < 0.5 ? 1 : -1;
    const p = H(t, 1 - s, side);
    let pull = 0,
      near = 1,
      dir = 0;
    for (const k of ties) {
      pull = Math.max(pull, 1 - smooth(0, 0.08, Math.abs(t - k)));
      if (Math.abs(t - k) < near) {
        near = Math.abs(t - k);
        dir = t - k;
      }
    }
    const fan = Math.sin((dir * L * 2.2 - s * 1.6) * 9 + sd) * (1 - smooth(0.02, 0.14, near)) * smooth(0, 0.03, near);
    const w = lod
      ? 0
      : (0.012 * Math.sin(t * 17 + s * 3 + sd) + 0.016 * (noise2(t * 7 + sd, q * 4) - 0.5) + 0.008 * fan) *
        (1 - s * 0.85) *
        (1 - pull * 0.8);
    const out = 0.06 + w - pull * 0.012 + (d.wood ? 0.02 : 0);
    const zz = Math.max(Math.abs(p[2]), lerp(Math.abs(p[2]), H.half(t) * Math.pow(1 - s, 0.45), 0.6));
    const hem = (0.1 + 0.03 * Math.sin(t * 20 + sd) * (1 - pull)) * Math.pow(1 - smooth(0, 0.35, s), 1.5);
    const bow = smooth(0.8, 1, t);
    return [
      p[0] - 0.04 * smooth(0.1, 0, t) + out * 1.3 * bow,
      p[1] - out * (0.35 + s) + hem,
      side * (zz + out * (1 - s * 0.8) * (1 - 0.9 * bow * bow)),
    ];
  };
  grid(g, ns, nt, P, true, (f, q) => [f * L, q * (B + D)]);
  if (lod < 2) {
    const m = lod ? 4 : 8,
      pts = [];
    for (let i = 0; i <= m; i++) {
      const p = P(0, i / m);
      pts.push([p[0] - 0.01, p[1], p[2]]);
    }
    face(
      g,
      pts,
      [-1, 0, 0],
      pts.map((p) => [p[2], p[1]]),
    );
  }
  if (lod === 0)
    for (const t of ties) {
      const pts = [];
      for (let i = 0; i <= nt; i++) {
        const q = i / nt,
          p = P(t, q),
          s = 1 - Math.abs(q * 2 - 1);
        pts.push([p[0], p[1] - 0.006 * (0.3 + s), p[2] + Math.sign(p[2]) * 0.006 * (1 - s)]);
      }
      rope(g, pts, 0.008, ROPE.grey, { seg: 4 });
    }
}

const COWLS = [
  [0.05, 0.05, 0.055],
  [0.3, 0.3, 0.29],
  [0.12, 0.13, 0.14],
  [0.34, 0.335, 0.31],
];
function outboard(g, p, R, d) {
  const lod = g.lod,
    c0 = R.pick(COWLS),
    c = d.cowl || c0;
  const low = c[0] > 0.2 ? [0.06, 0.06, 0.062] : scale3(c, 0.9),
    band = c[0] > 0.2 ? [0.08, 0.1, 0.14] : [0.24, 0.24, 0.235];
  g.push(chain(T(p[0], p[1], 0), RY(R.jit(0.3))));
  mat(g, 'enamel', c, { rough: 0.9, age: 0.6 });
  if (lod) {
    loft(
      g,
      [
        [0.0, -0.32, -0.12, 0.07, 2.5],
        [0.13, -0.5, -0.03, 0.155, 3],
        [0.34, -0.53, -0.03, 0.16, 3],
        [0.44, -0.42, -0.14, 0.1, 2.5],
        [0.455, -0.285, -0.275, 0.004, 2],
      ],
      8,
      (s) => {
        g.col = s[0] < 0.05 ? low : c;
      },
    );
    g.col = low;
    g.bx(-0.31, -0.6, -0.045, -0.15, 0.02, 0.045, { skip: 'Y' });
    g.pop();
    return;
  }
  const seg = d.hero ? 20 : 12;
  loft(
    g,
    [
      [-0.02, -0.3, -0.12, 0.06, 2.5],
      [0.06, -0.42, -0.06, 0.12, 3],
      cutAt([0.13, -0.5, -0.03, 0.15, 3.6, 0.2]),
      [0.135, -0.5, -0.03, 0.15, 3.6, 0.2],
    ],
    seg,
    () => {
      g.col = low;
    },
  );
  loft(
    g,
    [
      [0.135, -0.505, -0.025, 0.155, 3.6, 0.2],
      [0.2, -0.53, -0.01, 0.165, 3.6, 0.2],
      [0.205, -0.53, -0.01, 0.165, 3.6, 0.2],
      [0.23, -0.535, -0.012, 0.165, 3.6, 0.2],
      [0.235, -0.535, -0.012, 0.165, 3.6, 0.2],
      [0.34, -0.53, -0.03, 0.16, 3.4, 0.2],
      [0.4, -0.5, -0.07, 0.145, 3.2, 0.2],
      [0.44, -0.45, -0.13, 0.11, 3, 0.2],
      [0.455, -0.38, -0.22, 0.04, 2.5],
      [0.457, -0.305, -0.295, 0.003, 2],
    ],
    seg,
    (s, a, q, i) => {
      g.col = i === 2 || i === 3 ? band : c;
    },
  );
  if (d.hero) {
    mat(g, 'plain', [0.012, 0.012, 0.013], { rough: 0.8 });
    for (let i = 0; i < 3; i++) {
      const y = 0.27 + i * 0.022,
        x = -0.536;
      face(
        g,
        [
          [x, y, -0.06],
          [x, y, 0.06],
          [x, y + 0.01, 0.06],
          [x, y + 0.01, -0.06],
        ],
        [-1, 0, 0],
      );
    }
  }
  mat(g, 'enamel', low, { rough: 0.9, age: 0.7 });
  loft(
    g,
    [
      [-0.62, -0.3, -0.16, 0.03, 2.5],
      [-0.46, -0.32, -0.15, 0.035, 2.5],
      [-0.15, -0.33, -0.14, 0.05, 2.5],
      [0.0, -0.31, -0.12, 0.065, 2.5],
    ],
    10,
  );
  loft(g, [[-0.475, -0.44, -0.1, 0.12, 3], cutAt([-0.46, -0.44, -0.1, 0.12, 3]), [-0.455, -0.3, -0.2, 0.02, 2]], 10);
  log(g, [-0.42, -0.66, 0], [-0.08, -0.66, 0], 0.045, 0.03, { seg: 8, n: 1, wob: 0, endCol: null });
  g.prism(
    [
      [-0.3, -0.82],
      [-0.24, -0.82],
      [-0.16, -0.68],
      [-0.32, -0.68],
    ],
    -0.008,
    0.008,
  );
  g.rboxAt(-0.06, -0.02, 0, 0.16, 0.16, 0.2, 0.02, Infinity, { bs: 1 });
  for (const s of [-1, 1]) g.rboxAt(0.03, 0.0, s * 0.09, 0.14, 0.05, 0.03, 0.01, Infinity, { bs: 1 });
  for (const s of [-1, 1]) g.rboxAt(0.09, -0.06, s * 0.09, 0.03, 0.14, 0.03, 0.01, Infinity, { bs: 1 });
  if (!d.console) {
    log(g, [-0.05, 0.1, 0.1], [0.5, 0.06, 0.14], 0.018, 0.016, { seg: 6, n: 1, wob: 0, endCol: null });
    mat(g, 'plain', [0.03, 0.03, 0.03], { rough: 0.8 });
    log(g, [0.4, 0.067, 0.133], [0.54, 0.057, 0.143], 0.022, 0.022, { seg: 6, n: 1, wob: 0, endCol: null });
  } else {
    mat(g, 'plain', [0.03, 0.03, 0.03], { rough: 0.7 });
    g.tube(
      [
        [-0.04, 0.08, 0.08],
        [0.08, 0.1, 0.14],
        [0.16, -0.05, 0.25],
        [0.2, -0.3, 0.3],
      ],
      0.018,
      { seg: 5, caps: false },
    );
  }
  g.pop();
}
