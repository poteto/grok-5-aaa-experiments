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
  noise,
  fbm,
  hash,
  TAU,
  GOLD,
} from '../../../gen/plants-flora.js';
import { SHOTS } from '../../../shots.js';
import * as LIVE from '../../../layout.js';

export const ON = true;
const UP = [0, 1, 0];
const dir = (a, e = 0) => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
const gv = (r, k) => clamp(r.gauss(), -2, 2) * k;
const jit = (r, k) => [(r() - 0.5) * k, (r() - 0.5) * k, (r() - 0.5) * k];
function side(T, up) {
  let S = cross(up, T);
  const l = len(S);
  S = l < 1e-3 ? anyPerp(T) : scale(S, 1 / l);
  return [S, cross(T, S)];
}
function arc(p, az, L, e0, e1, n, pw = 1.3, turn = 0) {
  const o = [p];
  let q = p;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    q = madd(q, dir(az + turn * t, mix(e0, e1, t ** pw)), L / n);
    o.push(q);
  }
  return o;
}
const rest = (P, f = 0.015) =>
  P.map((q, i) => (i < 2 || q[1] > f + 0.02 ? q : [q[0], f + 0.02 * Math.exp((q[1] - f - 0.02) * 25), q[2]]));
const along = (P, t) => {
  const n = P.length - 1,
    f = clamp(t) * n,
    i = Math.min(n - 1, f | 0);
  return [mix3(P[i], P[i + 1], f - i), norm(sub(P[i + 1], P[i]))];
};

const TONES = [
  [0.82, 0.88, 0.98],
  [1, 1, 1],
  [1.2, 1.1, 0.92],
];
const tone = (c, t) => [c[0] * t[0], c[1] * t[1], c[2] * t[2]];
const toneAt = (u) => (u < 0 ? mix3(TONES[1], TONES[0], -u) : mix3(TONES[1], TONES[2], u));
const vary = (r, c, a = 0.14) => {
  const v = 1 + (r() - 0.5) * 2 * a,
    h = (r() - 0.5) * a;
  return [c[0] * v * (1 + h), c[1] * v, c[2] * v * (1 - h)];
};
const fresh = (c, t) => [c[0] * (1 + 0.45 * t), c[1] * (1 + 0.25 * t), c[2] * (1 + 0.05 * t)];

let ST = { base: 0, fl: 0.3, sway: 0, ph: 0, stiff: 0.7, e0: 1, e1: 0.4, e2: 0.5, e3: 0.6, ao: 0.95 };
function mat(mode, age, rnd, tr, ao = 0.96, dmg = 0) {
  ST.e0 = mode + dmg * 0.99;
  ST.e1 = clamp(age);
  ST.e2 = ST.base + Math.min(0.998, rnd);
  ST.e3 = tr;
  ST.ao = ao;
}
function V(m, x, y, z, nx, ny, nz, u, v, c, k, sw = ST.sway) {
  if (m.n >= m.cap) m.grow();
  const d = m.d,
    o = m.n * 20,
    l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
  d[o] = x;
  d[o + 1] = y;
  d[o + 2] = z;
  d[o + 3] = nx * l;
  d[o + 4] = ny * l;
  d[o + 5] = nz * l;
  d[o + 6] = u;
  d[o + 7] = v;
  d[o + 8] = c[0] * k;
  d[o + 9] = c[1] * k;
  d[o + 10] = c[2] * k;
  d[o + 11] = ST.ao;
  d[o + 12] = sw;
  d[o + 13] = ST.ph;
  d[o + 14] = ST.e3 > 0.35 ? ST.fl * v * v : 0;
  d[o + 15] = ST.stiff;
  d[o + 16] = ST.e0;
  d[o + 17] = ST.e1;
  d[o + 18] = ST.e2;
  d[o + 19] = ST.e3;
  return m.n++;
}
const VP = (m, p, n, u, v, c, k, sw) => V(m, p[0], p[1], p[2], n[0], n[1], n[2], u, v, c, k, sw);

function tri(m, a, b, c) {
  const d = m.d,
    A = a * 20,
    B = b * 20,
    C = c * 20;
  const ux = d[B] - d[A],
    uy = d[B + 1] - d[A + 1],
    uz = d[B + 2] - d[A + 2],
    vx = d[C] - d[A],
    vy = d[C + 1] - d[A + 1],
    vz = d[C + 2] - d[A + 2];
  if ((uy * vz - uz * vy) * d[A + 3] + (uz * vx - ux * vz) * d[A + 4] + (ux * vy - uy * vx) * d[A + 5] < 0)
    m.tri(a, c, b);
  else m.tri(a, b, c);
}
const quad = (m, a, b, c, d) => {
  tri(m, a, b, c);
  tri(m, a, c, d);
};

const OUT = {
  round: (t) => Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2)) ** 0.9,
  oval: (t) => Math.sin(Math.PI * t ** 0.85) ** 0.75,
  heart: (t) => (t < 0.3 ? Math.sqrt(t / 0.3) * 1.05 : (1 - ((t - 0.3) / 0.7) ** 1.6) ** 0.9),
  lance: (t) => Math.sin(Math.PI * t ** 0.75) ** 0.9,
};

const SMALL = [0.35, 0.75],
  ROWS = [
    [0.3, 0.62, 0.86],
    [0.25, 0.55, 0.82],
    [0.16, 0.36, 0.56, 0.75, 0.9],
    [0.1, 0.24, 0.4, 0.56, 0.72, 0.87],
  ];
function leaf(m, p, T, up, L, W, c, o = {}) {
  const [S, N] = side(T, up),
    lod = o.lod ?? 1,
    rows = lod < 0 ? SMALL : ROWS[lod],
    f = OUT[o.shape || 'oval'],
    cup = o.cup ?? 0.3,
    bend = o.bend ?? 0.5,
    tw = o.twist || 0,
    asym = o.asym || 0;
  const comp = lod < 2 ? 1.08 : 1.02,
    c1 = o.tip || c,
    lo = o.lo ?? 0.72;
  const cols = lod <= 0 ? [-1, 1] : lod === 3 ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1];
  const put = (t, s) => {
    const a = bend * t,
      ca = Math.cos(a),
      sa = Math.sin(a),
      A = bend ? (sa / bend) * L : t * L,
      H = bend ? (-(1 - ca) / bend) * L : 0;
    const w = f(t) * W * comp * (s > 0 ? 1 + asym : 1 - asym),
      lat = s * w,
      h = cup * W * s * s * (0.4 + 0.6 * f(t)) + tw * t * lat;
    const bx = N[0] * ca + T[0] * sa,
      by = N[1] * ca + T[1] * sa,
      bz = N[2] * ca + T[2] * sa,
      g = -cup * 1.8 * s;
    const k = lo + (1.08 - lo) * Math.sqrt(t);
    return V(
      m,
      p[0] + T[0] * A + N[0] * H + S[0] * lat + bx * h,
      p[1] + T[1] * A + N[1] * H + S[1] * lat + by * h,
      p[2] + T[2] * A + N[2] * H + S[2] * lat + bz * h,
      bx + S[0] * g,
      by + S[1] * g,
      bz + S[2] * g,
      0.5 + 0.5 * s,
      t,
      c1 === c ? c : mix3(c, c1, t),
      k,
    );
  };
  let prev = [put(0, 0)];
  for (const t of rows) {
    const cur = cols.map((s) => put(t, s));
    for (let i = 0; i < cur.length - 1; i++)
      prev.length === 1 ? tri(m, prev[0], cur[i], cur[i + 1]) : quad(m, prev[i], cur[i], cur[i + 1], prev[i + 1]);
    prev = cur;
  }
  const e = put(1, 0);
  for (let i = 0; i < prev.length - 1; i++) tri(m, prev[i], e, prev[i + 1]);
}
function strip(m, P, up, wid, c, sway = 0, tip = c, lo = 0.6, lift = 0, twist = 0) {
  const n = P.length - 1;
  let A, B;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      T = norm(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]));
    let [S, N] = side(T, up);
    if (twist) {
      const a = twist * t,
        ca = Math.cos(a),
        sa = Math.sin(a);
      [S, N] = [add(scale(S, ca), scale(N, sa)), add(scale(N, ca), scale(S, -sa))];
    }
    if (lift) N = norm(madd(N, up, lift));
    const col = mix3(scale(c, lo), tip, Math.sqrt(t)),
      sw = ST.sway + sway * t * t;
    if (i === n) {
      tri(m, A, B, VP(m, P[i], N, 0.5, 1, col, 1, sw));
      break;
    }
    const w = wid(t),
      a = VP(m, madd(P[i], S, -w), madd(N, S, -0.25), 0.1, t, col, 1, sw),
      b = VP(m, madd(P[i], S, w), madd(N, S, 0.25), 0.9, t, col, 1, sw);
    if (i) quad(m, A, B, b, a);
    A = a;
    B = b;
  }
}
const stem = (m, P, up, w, c, sway = 0) => {
  mat(0, 0.5, 0.37, 0.2, 0.88);
  strip(m, P, up, (t) => w * (1 - 0.6 * t), c, sway, c, 0.8);
};

function branch(m, r, p, D, up, L, W, c, lod, cup, droop) {
  const [S, N] = side(D, up),
    c1 = fresh(c, 0.5);
  const at = (t, s, h = 0) => {
    const y = L * (0.08 * Math.sin(t * 3.1) - droop * t * t) + h;
    return [0, 1, 2].map((k) => p[k] + D[k] * L * t + S[k] * s + N[k] * y);
  };
  const prof = (t) =>
    W *
    (t < 0.2
      ? 0.55 + 2.25 * t
      : t < 0.75
        ? 1 - 0.25 * (t - 0.2)
        : 0.86 * Math.sqrt(Math.max(0, 1 - ((t - 0.75) / 0.25) ** 2)));
  if (lod === 0) {
    const a = VP(m, at(0, -W * 0.8), N, 0.1, 0, c, 0.75),
      b = VP(m, at(0, W * 0.8), N, 0.9, 0, c, 0.75),
      d = VP(m, at(0.7, W * 0.95), madd(N, S, -cup), 0.9, 0.7, c1, 1),
      e = VP(m, at(0.7, -W * 0.95), madd(N, S, cup), 0.1, 0.7, c1, 1),
      f = VP(m, at(1.05, 0), N, 0.5, 1, c1, 1.05);
    quad(m, a, b, d, e);
    tri(m, e, d, f);
    return;
  }
  if (lod === 1) {
    const a0 = VP(m, at(0, -W * 0.45), N, 0.3, 0, c, 0.7),
      b0 = VP(m, at(0, W * 0.45), N, 0.7, 0, c, 0.7),
      e0 = VP(m, at(1, 0), N, 0.5, 1, c1, 1);
    tri(m, a0, b0, e0);
    const n = 5;
    for (let i = 0; i < n; i++)
      for (const sd of [-1, 1]) {
        const t = 0.05 + (0.8 * (i + (sd > 0 ? 0.5 : 0))) / n,
          w = prof(t) * 1.15,
          col = mix3(c, c1, t),
          k = 0.75 + 0.35 * t,
          nn = madd(madd(N, D, droop * t * 1.5), S, -sd * cup * 1.2),
          h = cup * W;
        const q0 = VP(m, at(t, 0), nn, 0.5, t, col, k * 0.8),
          q1 = VP(m, at(t + 0.04, sd * w * 0.75, h), nn, 0.5 + sd * 0.45, t + 0.06, col, k),
          q2 = VP(m, at(t + 0.15, sd * w, h), nn, 0.5 + sd * 0.45, Math.min(1, t + 0.2), col, k * 1.08),
          q3 = VP(m, at(t + 0.2, sd * w * 0.35), nn, 0.5 + sd * 0.1, Math.min(1, t + 0.24), col, k);
        quad(m, q0, q1, q2, q3);
      }
    return;
  }
  {
    const a = VP(m, at(0, -W * 0.45, -0.001), N, 0.3, 0, c, 0.7),
      b = VP(m, at(0, W * 0.45, -0.001), N, 0.7, 0, c, 0.7),
      d = VP(m, at(0.95, 0, -0.001), N, 0.5, 1, c, 1);
    tri(m, a, b, d);
  }
  const n = clamp(Math.round(L / (W * 1.2)), 3, 4);
  for (let i = 0; i < n; i++)
    for (const sd of [-1, 1]) {
      const t = 0.06 + (0.86 * (i + (sd > 0 ? 0.5 : 0))) / n,
        b = at(t, 0, 0.0002 * i);
      const E = norm(add(add(scale(D, 0.8), scale(S, sd)), scale(N, cup * 0.5 + (r() - 0.5) * 0.2)));
      const l = prof(t) * 1.5 * r.range(0.9, 1.1);
      leaf(m, b, E, N, l, l * 0.4, vary(r, mix3(c, c1, t), 0.08), {
        lod: -1,
        shape: 'oval',
        cup: 0.2,
        bend: 0.35,
        lo: 0.8,
      });
    }
  leaf(m, at(0.86, 0), D, N, W * 1.4, W * 0.5, c1, { lod: -1, shape: 'oval', cup: 0.2, bend: 0.3, lo: 0.9 });
}
function spray(m, r, P, up, L, c, lod, cup, n) {
  const s0 = ST.sway;
  if (lod === 2) {
    mat(1, 0.4, r(), 0.5);
    branch(
      m,
      r,
      P[1],
      norm(sub(P[P.length - 2], P[1])),
      up,
      len(sub(P[P.length - 2], P[1])),
      L * 0.05,
      scale(c, 0.9),
      1,
      cup,
      0.12,
    );
  } else stem(m, [P[0], P[2], P[4], P[6]], up, L * 0.02, c, 0.03);
  for (let i = 0; i < n; i++)
    for (const sd of [-1, 1]) {
      const u = (i + (sd > 0 ? 0.5 : 0)) / n,
        t = mix(0.18, 0.9, u),
        [b, T] = along(P, t),
        [S, N] = side(T, up);
      const ln = L * 0.4 * Math.sin(Math.PI * (0.3 + 0.68 * u)) * r.range(0.8, 1.15),
        D = norm(madd(madd(scale(S, sd), T, 0.7 + 0.5 * u + gv(r, 0.1)), N, r.range(-0.08, 0.18)));
      ST.sway = s0 + 0.03 * t * t;
      mat(1, 0.45 - 0.3 * u, r(), 0.6, u < 0.3 ? 0.9 : 0.97);
      const col = vary(r, scale(c, 0.8 + 0.35 * u), 0.12);
      branch(m, r, b, D, N, ln, L * [0.065, 0.05, 0.05][lod], col, lod, cup, r.range(0.08, 0.22));
      if (lod === 2 && u < 0.3 && r() < 0.25) {
        const [S2, N2] = side(D, N);
        branch(
          m,
          r,
          madd(madd(b, D, ln * 0.45), N, L * 0.01),
          norm(madd(D, S2, -sd * 0.8)),
          N2,
          ln * 0.45,
          L * 0.05,
          col,
          2,
          cup,
          0.1,
        );
      }
    }
  const [b, T] = along(P, 0.85);
  mat(1, 0.15, r(), 0.65);
  branch(m, r, b, T, up, L * 0.2, L * 0.055, fresh(c, 0.4), lod, cup, 0.1);
  ST.sway = s0;
}
const aim = (r, i, lean, k = 0.4) =>
  lean ? Math.PI / 2 + gv(r, 0.95) : r() < k ? Math.PI / 2 + gv(r, 0.9) : i * GOLD + r() * 0.8;
const rootAt = (r, lean, s = 1) => {
  const [u, v] = r.inDisc();
  return lean ? [u * 0.18 * s, -0.01, v * 0.06 - 0.05] : [u * 0.13 * s, -0.01, v * 0.13 * s];
};

function sela(m, r, c, lod, o) {
  const n = [8, 7, 6][lod],
    cup = o.cup;
  for (let i = 0; i < n; i++) {
    const h = i / (n - 1),
      a = aim(r, i, o.lean, 0.3),
      L = o.L * r.range(0.75, 1.2),
      p = rootAt(r, o.lean);
    p[1] = 0.005 + h * o.H * 0.5;
    ST.sway = 0.01;
    const P = rest(
      arc(p, a, L, o.e * o.rise + r() * 0.35 - (o.lean ? 0.2 : 0), -0.3 + gv(r, 0.15), 6, 1.2, gv(r, 0.4)),
    );
    const l2 = lod === 1 && h < 0.3 ? 0 : lod;
    spray(m, r, P, norm(add(UP, jit(r, 0.6))), L, vary(r, scale(c, 0.62 + 0.62 * h), 0.12), l2, cup, [5, 4, 4][l2]);
  }
  const nf = [16, 16, 14][lod];
  for (let i = 0; i < nf; i++) {
    const [x, z] = r.inDisc(),
      h = r();
    ST.sway = 0.01;
    mat(1, 0.5, r(), 0.5, 0.9);
    leaf(
      m,
      [x * 0.24, 0.01 + o.H * 0.45 * h, z * (o.lean ? 0.13 : 0.24)],
      dir(r() * TAU, 0.3),
      norm(add(UP, jit(r, 0.9))),
      0.045,
      0.016,
      vary(r, scale(c, 0.5 + 0.5 * h), 0.25),
      { lod: lod ? 0 : -1, cup, bend: 0.6 },
    );
  }
}
function clover(m, r, c, lod, o) {
  const n = 16,
    k = 5;
  for (let i = 0; i < n; i++) {
    const [x, z] = r.inDisc(),
      a = Math.atan2(z, x) + gv(r, 0.9),
      h = r(),
      big = r.range(0.7, 1.3),
      P = arc([x * 0.17, 0, z * 0.17], a, 0.1 + 0.05 * big, 0.5 + 0.7 * h, 0.05, 4),
      c0 = vary(r, scale(c, 0.6 + 0.7 * h), 0.2);
    for (let j = 0; j < k; j++) {
      const t = 0.25 + (0.75 * j) / k,
        [b] = along(P, t),
        L = r.range(0.03, 0.045) * big * (1.1 - 0.3 * t) * (lod ? 1.1 : 1.35);
      ST.sway = 0.03 * t * h;
      mat(1, 0.6 - 0.4 * t, r(), 0.55, t < 0.4 ? 0.88 : 1);
      leaf(
        m,
        b,
        dir(a + (j & 1 ? 1 : -1) * r.range(0.6, 1.4), r.range(-0.1, 0.5)),
        norm(add(UP, jit(r, 1))),
        L,
        L * 0.45,
        vary(r, fresh(c0, t * 0.4), 0.2),
        { lod: lod === 2 ? 2 : lod, shape: 'round', cup: o.cup, bend: 0.5 },
      );
    }
  }
}
function creep(m, r, c, lod, o) {
  for (let k = 0; k < 6; k++) {
    const L = r.range(0.18, 0.3),
      P = arc(
        [(r() - 0.5) * 0.15, 0.02 + k * 0.004, -0.05],
        Math.PI / 2 + (k / 5 - 0.5) * 2 + gv(r, 0.2),
        L,
        0.25,
        -0.25,
        6,
        1,
        gv(r, 0.8),
      );
    const c0 = vary(r, scale(c, 0.8 + 0.08 * k), 0.15),
      n = lod ? 11 : 8;
    ST.sway = 0.01;
    stem(
      m,
      P.filter((_, i) => i % 2 === 0),
      UP,
      0.0018,
      [0.07, 0.04, 0.025],
      0.03,
    );
    for (let i = 0; i < n; i++) {
      const t = (i + 0.3) / n,
        [b, T] = along(P, t),
        [S, N] = side(T, UP),
        y = ss(0.75, 1, t),
        l = (lod ? 0.038 : 0.042) * (1.15 - 0.55 * y) * r.range(0.8, 1.2);
      ST.sway = 0.01 + 0.03 * t * t;
      mat(1, 0.8 - 0.7 * t, r(), 0.6, 0.97);
      leaf(
        m,
        b,
        norm(add(madd(scale(S, i & 1 ? 1 : -1), T, r.range(0.35, 0.8)), jit(r, 0.35))),
        norm(add(N, jit(r, 0.6))),
        l,
        l * 0.4,
        mix3(vary(r, fresh(scale(c0, 0.8 + 0.4 * t), t * 0.4), 0.22), [0.13, 0.07, 0.035], y * y * 0.6),
        { lod: lod === 2 ? (k > 2 ? 2 : 1) : lod, shape: 'heart', cup: o.cup, bend: r.range(0.3, 0.8), asym: 0.12 },
      );
    }
  }
}
function grass(m, r, c, lod, o) {
  const n = Math.round(o.n * (lod ? 0.9 : 0.55)),
    seg = [3, 4, 6][lod];
  for (let i = 0; i < n; i++) {
    const a = o.lean ? Math.PI / 2 + gv(r, 1) : r() * TAU,
      [u, v] = r.inDisc(),
      sp = o.spread,
      l = o.L * r.range(0.6, 1.25),
      e0 = r.range(0.9, 1.5),
      dead = i < n * 0.03;
    const P = rest(
      arc(
        [u * sp, -0.02, v * sp * (o.lean ? 0.5 : 1)],
        a,
        l,
        e0,
        e0 - r.range(1.2, 2.4),
        seg,
        r.range(1, 1.8),
        gv(r, 0.4),
      ),
    );
    const col = dead ? [0.07, 0.045, 0.024] : vary(r, scale(c, 0.9), 0.28),
      w = (o.L * 0.016 + 0.0015) * (lod ? 1 : 1.25);
    ST.sway = 0.01;
    mat(0, r.range(0.2, 0.7), r(), 0.65, 0.95, dead ? 0.98 : 0);
    strip(
      m,
      P,
      UP,
      (t) => w * (1 - 0.55 * t),
      col,
      0.08,
      dead ? scale(col, 1.4) : fresh(scale(col, 1.25), 0.4),
      0.4,
      0.5,
      gv(r, 0.8),
    );
  }
}

const CAMS = (SHOTS || [])
  .filter((s) => s.p0 && s.q0)
  .map((s) => {
    const e = mix3(s.p0, s.p1 || s.p0, 0.5),
      f = norm(sub(s.q0, e)),
      tv = 10.125 / (s.mm || 30);
    const rt = norm([-f[2], 0, f[0]]);
    return { e, f, tv, k: (tv / 0.46) * (e[1] < 0.7 ? 0.5 : 1), rt, up: cross(rt, f) };
  });

function seen(x, y, z) {
  let best = 99;
  for (const c of CAMS) {
    const d = [x - c.e[0], y - c.e[1], z - c.e[2]],
      l = len(d) || 1e-3,
      cz = dot(d, c.f) / l;
    const zz = cz * l;
    if (zz < 0.3 || Math.abs(dot(d, c.rt)) > zz * c.tv * 1.85 + 0.25 || Math.abs(dot(d, c.up)) > zz * c.tv * 1.1 + 0.3)
      continue;
    best = Math.min(best, l * c.k);
  }
  return best;
}
const SITES = (LIVE.SITES || []).filter((s) => s.center && s.t0 != null);

function kindOf(key, cls) {
  let q = /^m([01])([abecs])(\d)_/.exec(key);
  if (q) {
    const [, , f, i] = q,
      lean = f === 'e' || f === 'c' || f === 's' ? 1 : 0,
      fam = f + i;
    if (cls === 21) {
      const tall = (i === '5' && (f === 'a' || f === 'e')) || (i === '1' && f === 'b');
      return { fam, make: sela, o: tall ? { L: 0.28, H: 0.26, e: 1.0, lean } : { L: 0.22, H: 0.15, e: 0.32, lean } };
    }
    if (cls === 16) return { fam, make: grass, o: { L: 0.36, n: lean ? 90 : 80, spread: lean ? 0.12 : 0.17, lean } };
    if (cls === 13) return { fam, make: creep, o: { lean: 1 } };
    return null;
  }
  q = /^[fn]?(sela|clover|creep|tuft|rim|nib|sedge)\d$/.exec(key);
  if (!q) return null;
  const g = { tuft: [0.24, 64, 0], rim: [0.36, 110, 1], nib: [0.11, 16, 0], sedge: [0.42, 100, 0] }[q[1]];
  if (g) return { fam: q[1], make: grass, o: { L: g[0], n: g[1], spread: g[0] * 0.17, lean: g[2] } };
  if (q[1] === 'sela') return { fam: 'sela', make: sela, o: { L: 0.22, H: 0.18, e: 0.3, lean: 0 } };
  return { fam: q[1], make: q[1] === 'clover' ? clover : creep, o: { lean: q[1] === 'creep' ? 1 : 0 } };
}
function measure(m) {
  const d = m.d,
    Y = [],
    X = [];
  let c = [0, 0, 0],
    n = 0,
    fz = 0;
  for (let i = 0; i < m.n; i++) {
    const o = i * 20;
    Y.push(d[o + 1]);
    X.push(Math.hypot(d[o], d[o + 2]));
    fz = Math.max(fz, d[o + 2]);
    if (d[o + 19] > 0.35 && d[o + 16] - Math.floor(d[o + 16]) < 0.9) {
      c[0] += d[o + 8];
      c[1] += d[o + 9];
      c[2] += d[o + 10];
      n++;
    }
  }
  Y.sort((a, b) => a - b);
  X.sort((a, b) => a - b);
  return {
    c: c.map((v) => v / Math.max(1, n)),
    h: Y[(Y.length * 0.93) | 0] || 0.1,
    r: X[(X.length * 0.95) | 0] || 0.25,
    cls: Math.floor(d[18] / 32),
  };
}

export let STATS = null;

export function regrow(F, C = {}) {
  if (!ON) return;
  const t0 = Date.now(),
    fams = new Map(),
    items = [];
  let before = 0,
    after = 0;
  for (const [key, e] of [...F.protos]) {
    if (e.mat !== 'leaf' || !e.mesh.src.n) continue;
    const M = measure(e.mesh.src),
      K = kindOf(key, M.cls);
    if (!K) continue;
    let f = fams.get(K.fam);
    if (!f) fams.set(K.fam, (f = { ...K, cls: M.cls, c: [0, 0, 0], h: 0, r: 0, n: 0, vars: new Map() }));
    const w = e.list.length;
    for (let i = 0; i < 3; i++) f.c[i] += M.c[i] * w;
    f.h += M.h * w;
    f.r += M.r * w;
    f.n += w;
    for (const it of e.list) {
      const X = it.xf;
      items.push({ f, it, d: seen(X[3], X[7] + 0.1, X[11]) });
      before += e.mesh.src.tris;
    }
    F.protos.delete(key);
  }
  for (const f of fams.values()) {
    f.c = scale(f.c, 1 / f.n);
    f.h /= f.n;
    f.r /= f.n;
  }
  items.sort((a, b) => a.d - b.d);
  const variant = (f, lod, v) => {
    const id = `${f.fam}_${lod}_${v}`;
    let e = f.vars.get(id);
    if (e) return e;
    const seed = [...id].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619), 2166136261) >>> 0,
      r = makeRng(seed);
    ST = { base: 32 * f.cls + (seed % 32), fl: C.flutter ?? 0.3, sway: 0.01, ph: r(), stiff: 0.7 };
    const m = new Mesh(2048),
      tn = TONES[v % 3];
    f.make(m, r, [0.05, 0.1, 0.025], lod, {
      ...f.o,
      cup: [-0.3, 0.35, 0.15, 0.45][(v + lod) % 4],
      rise: [0.8, 1.15, 1][(v * 2) % 3],
    });
    const M = measure(m),
      g = [0, 1, 2].map((i) => (f.c[i] / Math.max(1e-4, M.c[i])) * tn[i]),
      ky = clamp(f.h / M.h, 0.6, 1.5),
      kr = clamp(f.r / M.r, 0.75, 1.25);
    for (let i = 0; i < m.n; i++) {
      const o = i * 20,
        d = m.d;
      d[o] *= kr;
      d[o + 1] *= ky;
      d[o + 2] *= kr;
      if (d[o + 19] > 0.35 && d[o + 16] - Math.floor(d[o + 16]) < 0.9) for (let k = 0; k < 3; k++) d[o + 8 + k] *= g[k];
    }
    e = { mesh: { m, src: m, g: m.build() }, mat: 'leaf', list: [], o: {} };
    f.vars.set(id, e);
    F.protos.set('pad_' + id, e);
    return e;
  };
  let hero = 0,
    mid = 0;
  for (const { f, it, d } of items) {
    const X = Array.from(it.xf),
      x = X[3],
      y = X[7],
      z = X[11],
      hx = Math.round(x * 97),
      hz = Math.round(z * 97),
      R = (k) => hash(hx, hz, k);
    let lod = 0;
    const cheap = f.make !== sela;
    if (d < 3.2 && hero < 40) {
      lod = 2;
      hero++;
    } else if (d < 6 && mid < 100) {
      lod = 1;
      mid++;
    }
    const u = (fbm(x * 0.55, z * 0.55, 811, 2) - 0.5) * 3.2 + (R(1) - 0.5) * 0.5,
      tn = u < -0.3 ? 0 : u > 0.3 ? 2 : 1;
    const v = tn + (lod === 2 && f.n > 6 && R(2) < 0.5 ? 3 : 0);
    const e = variant(f, lod, v);
    after += e.mesh.m.tris;
    const guarded =
      f.o.lean || SITES.some((s) => Math.hypot(s.center[0] - x, s.center[2] - z) < (s.radius || 0.8) + 0.8);
    const vig = (fbm(x * 1.3, z * 1.3, 977, 2) - 0.5) * 1.2;
    let s = clamp(1 + (R(3) - 0.5) * 0.4 + vig * 0.4, 0.75, 1.25),
      sy = clamp(1 + (R(4) - 0.5) * 0.5 + vig * 0.5, 0.7, 1.3);
    if (guarded) {
      s = Math.min(s, 1.0);
      sy = Math.min(sy, 1.0);
    }
    const yaw = f.o.lean ? (R(5) - 0.5) * 0.3 : (R(5) - 0.5) * 2.4,
      cy = Math.cos(yaw),
      sn = Math.sin(yaw);
    for (const r0 of [0, 4, 8]) {
      const a = X[r0],
        b = X[r0 + 2];
      X[r0] = (a * cy - b * sn) * s;
      X[r0 + 2] = (a * sn + b * cy) * s;
    }
    X[5] *= sy;
    const ta = R(6) * TAU,
      tl = (guarded ? 0.08 : 0.22) * R(7) * Math.abs(X[5]);
    X[1] += Math.cos(ta) * tl;
    X[9] += Math.sin(ta) * tl;
    e.list.push({ xf: X, p: it.p });
  }
  STATS = {
    clumps: items.length,
    hero,
    mid,
    before,
    after,
    protos: [...F.protos.keys()].filter((k) => k.startsWith('pad_')).length,
    ms: Date.now() - t0,
  };
}

const FORMS = [
  { shape: 'round', col: [0.044, 0.084, 0.021], L: 0.05, asp: 0.4, cup: -0.35 },
  { shape: 'oval', col: [0.03, 0.062, 0.022], L: 0.062, asp: 0.34, cup: -0.4 },
  { shape: 'oval', col: [0.038, 0.078, 0.022], L: 0.07, asp: 0.27, cup: 0.3 },
  { shape: 'heart', col: [0.032, 0.064, 0.025], L: 0.06, asp: 0.38, cup: 0.35 },
];
export function cover(build) {
  if (!ON) return build;
  return (B, S) => {
    const env = B.env,
      cap = Number.isFinite(B.cap) ? B.cap : 1500;
    if (cap < 400 || (S.q ?? 0.7) < 0.5) return build(B, S);
    const r = makeRng(((S.seed * 2654435761) ^ 0x51ed27) >>> 0),
      m = B.leaf;
    const R = clamp(S.r || 0.3, 0.1, 1.5),
      H = clamp(S.h || 0.08, 0.03, 0.4),
      world = !!env.heroes;
    const g = (x, z) => {
      const y = env.ground(x, z);
      return Number.isFinite(y) ? y : S.y;
    };
    const Fm = FORMS[S.form !== undefined ? (((S.form | 0) % 4) + 4) % 4 : Math.floor(r() * 4)];
    const drift = world ? clamp((fbm(S.x * 0.55, S.z * 0.55, 811, 2) - 0.5) * 3, -1, 1) : r.range(-1, 1);
    const base = tone(scale(Fm.col, 0.88), toneAt(drift * 0.6)),
      size = r.range(0.85, 1.15),
      cup0 = Fm.cup * r.range(0.6, 1.4);
    ST = { base: 0, fl: 0.2, sway: clamp(H * 0.4), ph: B.phase, stiff: B.stiff };
    const root = B.node(
      -1,
      'stem',
      [
        [S.x, S.y - 0.01, S.z],
        [S.x + 0.001, S.y + H, S.z],
      ],
      { r: [0.005, 0.003] },
    );
    const lod = cap >= 2000 ? 2 : 1,
      per = lod === 2 ? 20 : 12,
      total = Math.floor((cap * 2.2) / per);
    const nC = clamp(Math.round(total / 16), 3, 30),
      ok = (x, z, y) =>
        !world ||
        (env.free(x, y + 0.05, z) > -0.05 && (!env.pool || env.pool(x, z) > 0.05) && (!env.path || env.path(x, z) > 0));
    const ph = r() * TAU;
    for (let c = 0; c < nC; c++) {
      const a = ph + c * GOLD,
        d = R * 0.85 * Math.sqrt((c + 0.3) / nC) * (0.85 + 0.3 * noise(Math.cos(a) + ph, Math.sin(a), 3));
      const x = S.x + Math.cos(a) * d,
        z = S.z + Math.sin(a) * d,
        y = g(x, z);
      if (!ok(x, z, y)) continue;
      const edge = d / R,
        k = size * r.range(0.75, 1.25) * (1.1 - 0.35 * edge),
        h = H * r.range(0.5, 1.05) * (1.05 - 0.45 * edge);
      const la = r() * TAU,
        lean = r.range(0.05, 0.4),
        lx = Math.cos(la) * lean,
        lz = Math.sin(la) * lean;
      B.bind(
        B.node(
          root,
          'stem',
          [
            [x, y, z],
            [x + lx * h, y + h, z + lz * h],
          ],
          { r: [0.003, 0.002] },
        ),
      );
      const cc = vary(r, tone(base, toneAt(gv(r, 0.35))), 0.1),
        cup = cup0 * r.range(0.5, 1.5),
        n = Math.round(total / nC),
        up = norm([lx, 1, lz]);
      const top = [x + lx * h, y + h, z + lz * h];
      stem(m, [[x, y - 0.01, z], mix3([x, y, z], top, 0.5), top], [1, 0, 0], 0.0018, [0.06, 0.06, 0.03]);
      const p0 = r() * TAU;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1),
          az = p0 + i * GOLD + gv(r, 0.25),
          off = Fm.L * 0.9 * (1 - u) * r();
        const p = add(mix3([x, y, z], top, 0.25 + 0.75 * u), [Math.cos(az) * off, 0, Math.sin(az) * off]);
        const L = Fm.L * 1.15 * k * mix(1.15, 0.75, u) * r.range(0.85, 1.15),
          el = mix(0.2, 0.45, u) + gv(r, 0.15);
        const col = vary(r, scale(cc, 0.75 + 0.4 * u), 0.12);
        mat(1, 0.65 - 0.5 * u, r(), 0.72, 0.86 + 0.14 * u, u < 0.3 && r() < 0.05 ? 0.4 : 0);
        leaf(m, p, dir(az, el), norm(add(up, jit(r, 0.5))), L, L * Fm.asp * r.range(0.92, 1.08), col, {
          lod,
          shape: Fm.shape,
          cup: cup * r.range(0.7, 1.3),
          bend: r.range(0.6, 1.1),
          twist: gv(r, 0.25),
          tip: fresh(col, 0.1 + 0.15 * u),
          lo: 0.85,
        });
      }
    }
  };
}
