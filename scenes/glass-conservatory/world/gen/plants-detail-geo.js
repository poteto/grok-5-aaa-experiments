import {
  Mesh,
  add,
  sub,
  scale,
  madd,
  cross,
  dot,
  len,
  norm,
  mix3,
  anyPerp,
  makeRng,
  clamp,
  mix,
  ss,
  TAU,
  GOLD,
  leafMat,
} from './plants-flora.js';
const UP = [0, 1, 0];
export const jit = (r, k) => [(r() - 0.5) * k, (r() - 0.5) * k, (r() - 0.5) * k];
export const vary = (r, c, a = 0.15) => {
  const v = 1 + (r() - 0.5) * 2 * a,
    h = (r() - 0.5) * a;
  return [c[0] * v * (1 + h), c[1] * v, c[2] * v * (1 - h)];
};
export const ylw = (c, t) => [c[0] * (1 + 0.6 * t), c[1] * (1 + 0.3 * t), c[2] * (1 + 0.1 * t)];
export const DRY = [
  [0.085, 0.055, 0.03],
  [0.07, 0.042, 0.022],
  [0.06, 0.045, 0.026],
];
function side(T, up) {
  let S = cross(up, T);
  const l = len(S);
  S = l < 1e-3 ? anyPerp(T) : scale(S, 1 / l);
  return [S, cross(T, S)];
}
const horiz = (a, el = 0) => [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];

export function arc(p, az, L, e0, e1, n = 8, pw = 1.3, turn = 0) {
  const o = [p];
  let q = p;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    q = madd(q, horiz(az + turn * t, mix(e0, e1, t ** pw)), L / n);
    o.push(q);
  }
  return o;
}
const rest = (pts, f = 0.02) =>
  pts.map((q, i) => (q[1] > f + 0.02 || i < 2 ? q : [q[0], f + 0.02 * Math.exp((q[1] - f - 0.02) * 25), q[2]]));
const along = (P, t) => {
  const n = P.length - 1,
    f = clamp(t) * n,
    i = Math.min(n - 1, f | 0);
  return [mix3(P[i], P[i + 1], f - i), norm(sub(P[i + 1], P[i]))];
};
const setW = (m, s) => {
  m.wind = [s, m.wind[1], 0, m.wind[3]];
};

export function dia(m, p, T, up, L, w, pk = 0.42, dr = 0.12, far = 0, lit = 1.15) {
  const [S, N] = side(T, up),
    c = m.col;
  if (far) {
    m.col = scale(c, 0.7);
    const e = madd(p, T, L * 0.1),
      a = m.vp(madd(e, S, -w * 1.05), N, 0.1, 0.1),
      b = m.vp(madd(e, S, w * 1.05), N, 0.9, 0.1);
    m.col = scale(c, lit);
    m.tri(a, b, m.vp(madd(p, T, L * 1.1), N, 0.5, 1));
    m.col = c;
    return;
  }
  const e = madd(madd(p, T, L * pk), N, L * 0.08);
  m.col = scale(c, 0.65);
  const a = m.vp(p, N, 0.5, 0);
  m.col = c;
  const l = m.vp(madd(e, S, -w), norm(madd(N, S, -0.3)), 0.05, pk),
    r = m.vp(madd(e, S, w), norm(madd(N, S, 0.3)), 0.95, pk);
  m.col = scale(c, lit);
  const t = m.vp(madd(madd(p, T, L), N, -L * dr), N, 0.5, 1);
  m.col = c;
  m.tri(a, l, r);
  m.tri(l, t, r);
}

export function fan(m, p, T, up, L, w, n = 2, lit = 1.2) {
  const [S, N] = side(T, up),
    c = m.col;
  m.col = scale(c, 0.6);
  const a = m.vp(p, N, 0.5, 0);
  let q = -1;
  m.col = scale(c, lit);
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * 2 - 1,
      an = u * (n > 2 ? 1.2 : 0.85),
      e = madd(madd(madd(p, T, L * Math.cos(an)), S, w * (n > 2 ? 1.08 : 1.25) * Math.sin(an)), N, L * 0.15 * u * u);
    const v = m.vp(e, norm(madd(N, S, -u * 0.35)), 0.5 + u * 0.45, 1 - 0.2 * Math.abs(u));
    if (i) m.tri(a, q, v);
    q = v;
  }
  m.col = c;
}

export function pinna(m, p, T, up, L, w, dr, sw, q = 1, lit = 1.15) {
  const [S, N] = side(T, up),
    c = m.col;
  const at = (t, s) =>
    madd(
      madd(madd(p, T, L * t * (1 - 0.25 * dr * t)), N, L * (0.06 * Math.sin(t * 3.1) - dr * t * t)),
      S,
      L * sw * t * t + s * w,
    );
  m.col = scale(c, 0.68);
  const n1 = N,
    n2 = norm(madd(N, T, dr * 1.6));
  if (!q) {
    const a = m.vp(at(0.05, -1.1), n1, 0.1, 0.05),
      b = m.vp(at(0.05, 1.1), n1, 0.9, 0.05);
    m.col = scale(c, lit);
    m.tri(a, b, m.vp(at(1.08, 0), n2, 0.5, 1));
    m.col = c;
    return;
  }
  let a = m.vp(at(0, -0.55), n1, 0.25, 0),
    b = m.vp(at(0, 0.85), n1, 0.85, 0);
  m.col = c;
  for (const t of q > 1 ? [0.18, 0.62] : [0.5]) {
    const k = q > 1 ? 1.22 - t * 0.55 : 0.95,
      nn = norm(madd(N, T, dr * t * 2));
    const a2 = m.vp(at(t, -k), nn, 0.1, t),
      b2 = m.vp(at(t, k), nn, 0.9, t);
    m.quad(a, b, b2, a2);
    a = a2;
    b = b2;
  }
  m.col = scale(c, lit);
  m.tri(a, b, m.vp(at(1, 0), n2, 0.5, 1));
  m.col = c;
}

export function hexa(m, p, T, up, L, w, dr = 0.1, cup = 0.15, lit = 1.12) {
  const [S, N] = side(T, up),
    c = m.col;
  const at = (t, s, k = 1) =>
    madd(madd(madd(p, T, L * t), S, s * w * k), N, L * (0.07 * Math.sin(t * 3.1) - dr * t * t) + Math.abs(s) * w * cup);
  const nl = norm(madd(N, S, -cup)),
    nr = norm(madd(N, S, cup));
  m.col = scale(c, 0.68);
  const a = m.vp(p, N, 0.5, 0.02);
  m.col = c;
  const l1 = m.vp(at(0.25, -1, 0.85), nl, 0.1, 0.25),
    r1 = m.vp(at(0.25, 1, 0.85), nr, 0.9, 0.25);
  m.col = scale(c, lit);
  const l2 = m.vp(at(0.68, -1, 0.9), nl, 0.08, 0.68),
    r2 = m.vp(at(0.68, 1, 0.9), nr, 0.92, 0.68),
    e = m.vp(at(1, 0), N, 0.5, 1);
  m.col = c;
  m.tri(a, l1, r1);
  m.quad(l1, r1, r2, l2);
  m.tri(l2, r2, e);
}

export function blade(m, p, T, up, L, w, rows = 2, o = {}) {
  const [S, N] = side(T, up),
    c = m.col,
    dr = o.dr ?? 0.12,
    fold = o.fold ?? 0.2,
    pk = o.pk ?? 0.4;
  const at = (t, s) =>
    madd(madd(madd(p, T, L * t), S, s * w), N, L * (0.1 * Math.sin(t * 3.1) - dr * t * t) + Math.abs(s) * w * fold);
  const nl = norm(madd(N, S, fold * 1.4)),
    nr = norm(madd(N, S, -fold * 1.4)),
    pr = (t) =>
      t < pk ? Math.sqrt(t / pk) * (o.round ? 1.05 : 1) : Math.pow(1 - (t - pk) / (1 - pk), o.round ? 0.5 : 0.8);
  m.col = scale(c, 0.68);
  let P = [m.vp(p, N, 0.5, 0.02)];
  for (let i = 1; i <= rows; i++) {
    const t = rows === 1 ? pk : mix(0.22, 0.8, (i - 1) / (rows - 1)),
      k = pr(t);
    m.col = scale(c, 0.9 + 0.25 * t);
    const Q = [m.vp(at(t, -k), nl, 0.5 - 0.5 * k, t), m.vp(at(t, 0), N, 0.5, t), m.vp(at(t, k), nr, 0.5 + 0.5 * k, t)];
    if (P.length === 1) {
      m.tri(P[0], Q[0], Q[1]);
      m.tri(P[0], Q[1], Q[2]);
    } else {
      m.quad(P[0], Q[0], Q[1], P[1]);
      m.quad(P[1], Q[1], Q[2], P[2]);
    }
    P = Q;
  }
  m.col = o.tip || scale(c, 1.15);
  const e = m.vp(at(1, 0), N, 0.5, 1);
  m.tri(P[0], e, P[1]);
  m.tri(P[1], e, P[2]);
  m.col = c;
}

export function ribbon(m, P, up, wid, sway = 0, tip, lift = 0, lo = 0.55) {
  const n = P.length - 1,
    c = m.col,
    w0 = m.wind;
  let A, B;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      [S, N0] = side(norm(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)])), up),
      N = lift ? norm(madd(N0, up, lift)) : N0;
    m.wind = [w0[0] + sway * t * t, w0[1], 0, w0[3]];
    m.col = tip ? mix3(scale(c, lo), tip, Math.sqrt(t)) : scale(c, lo + (1.05 - lo) * t);
    if (i === n) {
      m.tri(A, B, m.vp(P[i], N, 0.5, 1));
      break;
    }
    const w = wid(t),
      a = m.vp(madd(P[i], S, -w), N, 0.1, t),
      b = m.vp(madd(P[i], S, w), N, 0.9, t);
    if (i) m.quad(A, B, b, a);
    A = a;
    B = b;
  }
  m.col = c;
  m.wind = w0;
}
const stem = (m, P, up, w, col, sway, k = 2) => {
  leafMat(m, col, 0, 0, 0.5, 0.37, 0.2, 0.88);
  ribbon(
    m,
    P.filter((_, i) => i % k === 0 || i === P.length - 1),
    up,
    (t) => w * (1 - 0.7 * t),
    sway,
    null,
    0,
    0.8,
  );
};

export function frond(m, r, P, up, L, col, o) {
  const pr = o.pairs,
    q = o.q ?? 1,
    sway = o.sway ?? 0.1,
    s0 = m.wind[0],
    age = o.age ?? 0.5,
    dead = o.dead,
    roll = (r() - 0.5) * 1.6,
    dr = r.range(0.2, 0.55) + (dead ? 0.3 : 0),
    gap = r();
  const pl = o.pl ?? 0.24;
  stem(m, P, up, 0.0035 * (0.5 + L * 2), dead ? DRY[2] : scale(ylw(col, 0.5), 0.9), sway, q ? 1 + (P.length > 8) : 2);
  for (let i = 0; i < pr; i++)
    for (const sd of [-1, 1]) {
      if (r() < (dead ? 0.55 : 0.03) || (gap < 0.2 && i > pr * 0.5 && i < pr * 0.6 && sd > 0)) continue;
      const u = (i + (sd > 0 ? 0.4 : 0)) / pr,
        t = mix(o.st ?? 0.12, 0.96, u),
        [b, T] = along(P, t);
      let [S, N] = side(T, up);
      N = norm(madd(N, S, roll * t));
      S = norm(cross(N, T));
      const ln = L * pl * Math.sin(Math.PI * (0.16 + 0.84 * u)) ** 0.7 * (dead ? 0.7 : 1) * r.range(0.85, 1.1),
        pitch = (L * 0.84) / pr,
        w = Math.min(pitch * (q ? 0.37 : 0.48), ln * 0.16) * (1 - 0.25 * u);
      const D = norm(
        add(madd(madd(scale(S, sd), T, 0.15 + 0.7 * u + (r() - 0.3) * 0.3), N, r.range(-0.2, 0.3)), jit(r, 0.12)),
      );
      setW(m, s0 + sway * t * t);
      leafMat(
        m,
        dead ? vary(r, col, 0.3) : vary(r, ylw(scale(col, 0.6 + 0.6 * u), u * 0.4), 0.24),
        1,
        dead ? 0.98 : r() < 0.04 ? 0.5 : 0,
        age * (1 - 0.5 * u),
        r(),
        o.tr ?? 0.6,
        u < 0.25 ? 0.87 : 1,
      );
      pinna(m, b, D, N, ln, w, dr * r.range(0.6, 1.4), dot(cross(N, D), T) * 0.15, q && ln > 0.025 ? q : 0);
    }
  setW(m, s0);
}

export function spray(m, r, P, up, L, col, n, q = 1, sway = 0.03) {
  const s0 = m.wind[0],
    lob = (c) => vary(r, c, 0.16);
  stem(m, P, up, L * 0.018 + 0.001, scale(col, 1.1), sway, 2);
  for (let i = 0; i < n; i++)
    for (const sd of [-1, 1]) {
      const u = (i + (sd > 0 ? 0.5 : 0)) / n,
        t = mix(0.15, 0.95, u),
        [b, T] = along(P, t),
        [S, N] = side(T, up);
      const ln = L * 0.42 * Math.sin(Math.PI * (0.3 + 0.68 * u)) * r.range(0.85, 1.1),
        D = norm(madd(madd(scale(S, sd), T, 0.75 + 0.4 * u), N, r.range(-0.1, 0.15)));
      setW(m, s0 + sway * t * t);
      const c = scale(col, 0.8 + 0.4 * u),
        k = q > 1 ? 3 : q ? 2 : 0;
      leafMat(m, lob(c), 1, 0, 0.3, r(), 0.6, 0.96);
      if (!k) {
        pinna(m, b, D, N, ln, L * 0.07, 0.1, 0, 0, 1.4);
        continue;
      }
      const [S2, N2] = side(D, N);
      if (q > 1) hexa(m, b, D, N, ln, L * 0.045, 0.12, 0.1);
      else pinna(m, b, D, N, ln, L * 0.04, 0.12, 0, 0);
      for (let j = 0; j < k * 2; j++) {
        const s2 = j & 1 ? 1 : -1,
          v = 0.15 + (0.7 * j) / (k * 2),
          e = madd(madd(b, D, ln * v), N2, -ln * 0.12 * v * v + 0.001);
        leafMat(m, lob(mix3(c, [c[0] * 0.95, c[1] * 1.05, c[2] * 1.2], r() * 0.6)), 1, 0, 0.3, r(), 0.65, 0.97);
        const E = norm(madd(madd(scale(D, 1), S2, s2 * 0.75), N2, r.range(-0.1, 0.25)));
        if (q > 1) dia(m, e, E, N2, ln * (0.55 - 0.25 * v), L * 0.032, 0.6, 0.15, 0, 1.3);
        else dia(m, e, E, N2, ln * (0.6 - 0.28 * v), L * 0.045, 0.6, 0.15, 1, 1.35);
      }
    }
  setW(m, s0);
}

export function maiden(m, r, P, up, L, col, q = 1, sway = 0.12, age = 0.4) {
  const s0 = m.wind[0],
    n = q ? 8 : 6,
    lf = (q > 1 ? 0.075 : q ? 0.09 : 0.12) * L,
    wire = [0.06, 0.028, 0.016];
  stem(m, P, up, 0.002, wire, sway, 2);
  for (let i = 0; i < n; i++) {
    const u = i / n,
      sd = i & 1 ? 1 : -1,
      t = mix(0.18, 0.93, u),
      [b, T] = along(P, t),
      [S, N] = side(T, up);
    const ln = L * 0.36 * (1 - 0.7 * u) * r.range(0.8, 1.2),
      D0 = norm(madd(scale(S, sd), T, 0.9)),
      B = [0, 0.33, 0.67, 1].map((v) => madd(madd(b, D0, ln * v), [0, 1, 0], -ln * 0.35 * v * v));
    setW(m, s0 + sway * t * t);
    if (q) stem(m, B, up, 0.0012, wire, 0.02, 1);
    const k = Math.max(2, Math.round([3.5, 6.5, 8][q] - 4 * u * (q ? 1 : 0.3)));
    for (let j = 0; j <= k; j++) {
      const v = 0.12 + (0.88 * j) / k,
        [e, T2] = along(B, v),
        [S2, N2] = side(T2, N),
        l = lf * r.range(0.8, 1.2) * (1.1 - 0.3 * v),
        dead = r() < 0.015;
      const U = norm(add(N2, jit(r, 0.9)));
      leafMat(
        m,
        dead ? DRY[2] : vary(r, ylw(scale(col, 0.6 + 0.6 * (0.5 * u + 0.5 * v)), u * 0.35), 0.38),
        0,
        dead ? 0.98 : 0,
        age,
        r(),
        0.85,
        v < 0.3 ? 0.88 : 1,
      );
      fan(
        m,
        e,
        norm(add(madd(scale(S2, j === k ? 0 : j & 1 ? 0.8 : -0.8), T2, j === k ? 1 : 0.8), jit(r, 0.4))),
        U,
        l,
        l * 0.62,
        [2, 3, 4][q],
        1.3,
      );
    }
  }
  setW(m, s0);
}

export function strand(m, r, P, up, col, k, q = 1, w = 0.011, sway = 0.06) {
  const s0 = m.wind[0];
  stem(m, P, up, 0.002, scale(col, 0.6), sway, 2);
  for (let i = 0; i < k; i++) {
    const t = (i + 0.5) / k,
      [b, T] = along(P, t),
      [S, N] = side(T, up),
      a = i * GOLD,
      sz = w * (1.25 - 0.6 * t) * (0.6 + 0.8 * ss(0, 0.15, t));
    setW(m, s0 + sway * t * t);
    leafMat(m, vary(r, ylw(scale(col, 0.6 + 0.7 * t), t * 0.5), 0.35), 1, 0, 0.4, r(), 0.7, 0.97);
    const D = norm(madd(madd(madd(scale(T, 1.1), S, Math.cos(a)), N, 0.5 + 0.4 * Math.sin(a)), jit(r, 0.4), 1));
    dia(
      m,
      b,
      D,
      norm(madd(add(N, [0, 0.5, 0]), S, Math.cos(a) * 0.6)),
      sz * 2.1,
      sz * 0.75,
      0.5,
      0.1,
      q > 1 ? 0 : 1,
      1.35,
    );
  }
  setW(m, s0);
}

export const PAL = {
  sela: [
    [0.032, 0.078, 0.022],
    [0.044, 0.09, 0.019],
    [0.03, 0.07, 0.025],
  ],
  sedge: [
    [0.03, 0.07, 0.016],
    [0.048, 0.088, 0.018],
    [0.024, 0.062, 0.024],
  ],
  clover: [
    [0.03, 0.068, 0.016],
    [0.042, 0.08, 0.016],
    [0.026, 0.06, 0.022],
  ],
  fern: [
    [0.05, 0.1, 0.02],
    [0.062, 0.11, 0.024],
    [0.038, 0.088, 0.024],
  ],
  lace: [
    [0.058, 0.11, 0.018],
    [0.046, 0.1, 0.02],
  ],
  trail: [
    [0.034, 0.075, 0.014],
    [0.05, 0.092, 0.016],
    [0.03, 0.066, 0.02],
  ],
};
const still = (m, r, st = 0.8) => {
  m.wind = [0, r(), 0, st];
};
const depth = (c, h) => scale(c, 0.4 + 0.95 * h);

function sela(m, r, col, q) {
  still(m, r);
  const n = [7, 7, 8][q];
  for (let i = 0; i < n; i++) {
    const a = i * GOLD + r() * 0.8,
      h = i / (n - 1),
      d = 0.1 * r(),
      L = r.range(0.17, 0.25),
      p = madd([0, 0.01 + h * 0.1, 0], horiz(a + 3), d);
    setW(m, 0.01);
    spray(
      m,
      r,
      arc(p, a, L, 0.25 + r() * 0.35, -0.35, 6, 1.2, (r() - 0.5) * 0.6),
      add(UP, jit(r, 0.5)),
      L,
      depth(col, 0.25 + 0.75 * h),
      q ? 5 : 6,
      q,
      0.03,
    );
  }
  for (let i = 0; i < [26, 30, 20][q]; i++) {
    const [x, z] = r.inDisc(),
      h = r();
    setW(m, 0.01);
    leafMat(m, vary(r, depth(col, h * 0.7), 0.3), 1, 0, 0.5, r(), 0.5, 0.9);
    dia(
      m,
      [x * 0.24, 0.01 + 0.05 * h, z * 0.24],
      horiz(r() * TAU, 0.3),
      add(UP, jit(r, 1)),
      q ? 0.045 : 0.065,
      q ? 0.012 : 0.018,
      0.5,
      0.1,
      q > 1 ? 0 : 1,
    );
  }
}

function clover(m, r, col, q) {
  still(m, r);
  const n = [16, 18, 18][q],
    k = [5, 6, 6][q];
  for (let i = 0; i < n; i++) {
    const [x, z] = r.inDisc(),
      a = Math.atan2(z, x) + r.gauss() * 0.9,
      h = r(),
      big = r.range(0.7, 1.35),
      P = arc([x * 0.17, 0, z * 0.17], a, 0.1 + 0.05 * big, 0.5 + 0.7 * h, 0.05, 4),
      c0 = vary(r, depth(col, h), 0.25);
    for (let j = 0; j < k; j++) {
      const t = 0.25 + (0.75 * j) / k,
        [b] = along(P, t),
        sd = j & 1 ? 1 : -1,
        L = r.range(0.026, 0.04) * big * (1.1 - 0.35 * t) * [1.5, 1.25, 1.2][q];
      setW(m, 0.03 * t * h);
      leafMat(
        m,
        vary(r, ylw(c0, t * 0.4), 0.3),
        1,
        r() < 0.05 ? 0.5 : 0,
        r.range(0.1, 0.7),
        r(),
        0.55,
        t < 0.4 ? 0.87 : 1,
      );
      const T = horiz(a + sd * r.range(0.6, 1.4), r.range(-0.3, 0.45)),
        U = add(UP, jit(r, 1.1)),
        e = madd(b, T, 0.008);
      if (q === 2 && j > 3) blade(m, e, T, U, L, L * 0.5, 2, { round: 1, dr: 0.15 });
      else if (q && j > 0) hexa(m, e, T, U, L, L * 0.5, 0.18);
      else dia(m, e, T, U, L, L * 0.5, 0.45, 0.2, !q);
    }
  }
}

function grass(m, r, P, col, w, dead, sway = 0.1) {
  leafMat(
    m,
    dead ? r.pick(DRY) : scale(col, 0.9),
    0,
    dead ? 0.98 : r() < 0.12 ? 0.4 : 0,
    r.range(0.2, 0.7),
    r(),
    0.65,
    0.95,
  );
  const c = m.col;
  ribbon(m, P, UP, (t) => w * (1 - 0.55 * t), sway, dead ? scale(c, 1.4) : ylw(scale(c, 1.25), 0.4), 0.5, 0.4);
}

function tuft(m, r, col, n, H, lean = 0, seg = 4) {
  still(m, r, 0.6);
  for (let i = 0; i < n; i++) {
    const a = lean ? Math.PI / 2 + r.gauss() * 1.1 : i * GOLD + r(),
      d = r() * H * 0.35,
      dead = i < n * 0.07,
      L = H * r.range(0.55, 1.3),
      e0 = dead ? 0.6 : r.range(0.9, 1.5);
    const p = [Math.cos(a) * d * 0.5, -0.02, Math.sin(a) * d * 0.25],
      P = rest(arc(p, a, L, e0, e0 - r.range(1.2, 2.5), seg, r.range(1, 1.8), r.gauss() * 0.4), 0.015);
    grass(m, r, P, vary(r, col, 0.3), H * 0.016 + 0.0015, dead);
  }
}

function fern(m, r, col, n, L, q, hang = 0, pairs = 14, o2 = 0.24) {
  still(m, r, 0.6);
  for (let i = 0; i < n; i++) {
    const age = 1 - (i / n) * 0.9,
      dead = i < (r() < 0.6 ? 1 : 0),
      az = hang ? Math.PI / 2 + (r() - 0.5) * 2.6 : i * GOLD + r() * 0.5,
      l = L * r.range(0.6, 1.35) * (1.1 - 0.25 * (1 - age)) * (dead ? 0.7 : 1);
    const e0 = mix(1.45, hang ? 0.55 : 0.95, age) + r.gauss() * 0.12,
      e1 = mix(-0.1, hang ? -1.4 : -0.6, age) - (dead ? 0.4 : 0) + r.gauss() * 0.3;
    let P = arc(
      [Math.cos(az) * 0.02, -0.02, Math.sin(az) * 0.02],
      az,
      l * r.range(0.9, 1.1),
      e0 - (dead ? 0.4 : 0),
      e1,
      8,
      r.range(1.1, 1.7),
      r.gauss() * 0.4,
    );
    if (!hang) P = rest(P, 0.01);
    frond(m, r, P, add(UP, jit(r, 0.5)), l, dead ? r.pick(DRY) : vary(r, scale(col, 1.3 - 0.65 * age), 0.28), {
      pairs: Math.round(pairs * r.range(0.85, 1.15)),
      q: dead ? 0 : q,
      pl: o2,
      age,
      dead,
      sway: 0.12,
    });
  }
}

function lace(m, r, col, q, n = 9) {
  still(m, r, 0.5);
  for (let i = 0; i < n; i++) {
    const age = 1 - i / n,
      az = Math.PI / 2 + r.gauss() * 0.75,
      l = 0.36 * r.range(0.65, 1.25),
      e0 = mix(1.25, 0.35, age) + r.gauss() * 0.25;
    const P = arc(
      [(r() - 0.5) * 0.2, r() * 0.05 - 0.03, -r() * 0.06],
      az,
      l,
      e0,
      mix(-0.7, -1.45, age),
      8,
      0.9,
      r.gauss() * 0.5,
    );
    maiden(
      m,
      r,
      P,
      norm([Math.cos(az) * 0.8 + r() - 0.5, 1, Math.sin(az) * 0.8 + 0.3]),
      l,
      scale(vary(r, col, 0.2), 1.25 - 0.7 * age),
      q,
      0.12,
      age * 0.8,
    );
  }
}

function veil(m, r, col, q, n = 9) {
  still(m, r, 0.6);
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * 0.3,
      l = r.range(0.18, 0.46) * (1.1 - Math.abs(x) * 3),
      P = arc([x, 0.0, -0.06], Math.PI / 2 + r.gauss() * 0.4, l, r.range(0.2, 0.9), -1.5, 8, 0.6, r.gauss() * 0.4);
    strand(m, r, P, [0, 0.6, 1], vary(r, col, 0.25), Math.round(l * [60, 100, 100][q]), q, q ? 0.013 : 0.018);
  }
}

export function creeper(m, r, P, up, col, k, L, q = 1, sway = 0.02) {
  const s0 = m.wind[0];
  stem(m, P, up, 0.0018, [0.07, 0.04, 0.025], sway, 2);
  for (let i = 0; i < k; i++) {
    const t = (i + 0.3) / k,
      [b, T] = along(P, t),
      [S, N] = side(T, up),
      sd = i & 1 ? 1 : -1,
      young = ss(0.75, 1, t),
      l = L * (1.15 - 0.6 * young) * r.range(0.8, 1.2);
    setW(m, s0 + sway * t * t);
    const c = mix3(vary(r, ylw(scale(col, 0.75 + 0.5 * t), t * 0.4), 0.3), [0.16, 0.06, 0.035], young * young * 0.8);
    leafMat(m, c, 1, r() < 0.03 ? 0.5 : 0, 0.8 - 0.7 * t, r(), 0.6, 0.97);
    const D = norm(add(madd(scale(S, sd), T, r.range(0.35, 0.8)), jit(r, 0.35))),
      U = norm(add(N, jit(r, 0.6)));
    if (q > 1 && t > 0.5) blade(m, b, D, U, l, l * 0.42, 3, { round: 1, pk: 0.38, fold: 0.15 });
    else if (q) hexa(m, b, D, U, l, l * 0.4, 0.12, 0.18);
    else dia(m, b, D, U, l, l * 0.42, 0.4, 0.12, 0);
  }
  setW(m, s0);
}
function spill(m, r, col) {
  still(m, r);
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 2 + (k / 5 - 0.5) * 2.2 + r.gauss() * 0.2,
      L = r.range(0.18, 0.34),
      P = arc([0, 0.02 + k * 0.004, -0.05], a, L, 0.25, -0.25, 6, 1, r.gauss() * 0.8);
    creeper(m, r, P, UP, vary(r, depth(col, 0.4 + 0.1 * k), 0.15), 11, 0.04, 1, 0.03);
  }
}
function seedling(m, r, col) {
  still(m, r);
  setW(m, 0.03);
  for (let i = 0; i < 7; i++) {
    const a = i * GOLD,
      k = 1 - i / 12;
    leafMat(m, vary(r, depth(col, 0.4 + i / 9), 0.2), 1, 0, 0.7 - i / 10, r(), 0.65, 0.97);
    blade(m, [0, 0.01 + i * 0.007, 0], horiz(a, 0.15 + i * 0.1), UP, 0.08 * k, 0.024 * k, 2);
  }
}

function litter(m, r) {
  m.wind = [0, r(), 0, 1];
  for (let i = 0; i < 6; i++) {
    const [x, z] = r.inDisc(),
      L = r.range(0.06, 0.14),
      green = r() < 0.15;
    leafMat(m, green ? [0.08, 0.075, 0.02] : vary(r, r.pick(DRY), 0.3), 1, green ? 0.7 : 0.98, 1, r(), 0.25, 0.95);
    const P = arc([x * 0.2, 0.008 + i * 0.004, z * 0.2], r() * TAU, L, 0.1, r.range(-0.2, 0.6), 4, 1, r.gauss() * 0.5);
    pinna(
      m,
      P[0],
      norm(sub(P[3], P[0])),
      add(UP, jit(r, 0.3)),
      L,
      L * 0.22,
      -r.range(0, 0.15),
      r.range(-0.2, 0.2),
      2,
      0.8,
    );
  }
}

export function tag(m, v0, cls, id, fl) {
  const d = m.d,
    base = 32 * cls + id;
  for (let i = v0; i < m.n; i++) {
    const o = i * 20,
      v = clamp(d[o + 7]);
    d[o + 18] = base + Math.min(0.998, Math.max(0, d[o + 18]));
    d[o + 14] = d[o + 16] < 4 && d[o + 19] > 0.35 ? fl * v * v : 0;
  }
}

export function bank(fl = 0.3) {
  const B = {};
  let s = 0;
  const def = (name, rad, h, nv, cls, f, lods = 'm') => {
    s += 977;
    for (const L of lods)
      for (let v = 0; v < nv; v++) {
        const q = 'fmn'.indexOf(L),
          sd = 7100 + s + v;
        B[(L === 'm' ? '' : L) + name + v] = {
          rad,
          h,
          cls,
          make: (m) => {
            const v0 = m.n;
            f(m, makeRng(sd), v, q);
            tag(m, v0, cls, sd % 32, fl);
          },
        };
      }
  };
  const P = PAL;
  def('sela', 0.28, 0.14, 3, 21, (m, r, v, q) => sela(m, r, P.sela[v], q), 'fmn');
  def('clover', 0.26, 0.12, 3, 21, (m, r, v, q) => clover(m, r, P.clover[v], q), 'fmn');
  def('tuft', 0.2, 0.2, 3, 16, (m, r, v, q) => tuft(m, r, P.sedge[v], q ? 64 : 34, 0.24, 0, q ? 4 : 3), 'fm');
  def('rim', 0.28, 0.24, 2, 16, (m, r, v, q) => tuft(m, r, P.sedge[v], q ? 110 : 50, 0.36, 1, q ? 4 : 3), 'fm');
  def('nib', 0.1, 0.1, 2, 16, (m, r, v) => tuft(m, r, P.sedge[v], 16, 0.11, 0, 3));
  def('sedge', 0.35, 0.35, 2, 16, (m, r, v, q) => tuft(m, r, P.sedge[v + 1], q ? 100 : 50, 0.42, 0, q ? 5 : 3), 'fm');
  def(
    'fern',
    0.35,
    0.3,
    3,
    8,
    (m, r, v, q) => fern(m, r, P.fern[v], [8, 10, 12][q], 0.36, q, 0, [11, 15, 20][q] - v * 2, 0.22 + v * 0.03),
    'fmn',
  );
  def(
    'hang',
    0.35,
    0.25,
    2,
    8,
    (m, r, v, q) => fern(m, r, P.fern[v], [7, 8, 9][q], 0.42, q, 1, [12, 17, 22][q] - v * 4, v ? 0.3 : 0.22),
    'fmn',
  );
  def('lace', 0.3, 0.2, 2, 10, (m, r, v, q) => lace(m, r, P.lace[v], q, [9, 11, 13][q]), 'fmn');
  def('veil', 0.2, 0.05, 2, 13, (m, r, v, q) => veil(m, r, P.trail[v], q, 12), 'fmn');
  def('creep', 0.32, 0.08, 2, 13, (m, r, v) => spill(m, r, P.trail[v]));
  def('seed', 0.1, 0.07, 2, 21, (m, r, v) => seedling(m, r, P.trail[v]));
  def('litter', 0.3, 0.03, 3, 21, (m, r) => litter(m, r));
  return B;
}
export { Mesh };
export { tuft, grass };
