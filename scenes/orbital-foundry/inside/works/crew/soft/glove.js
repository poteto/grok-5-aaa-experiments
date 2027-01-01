import * as __fm from '../../../join-fast/motion/setup.js';

import { BIND, MARKS, RADII, solve } from '../skel.js';
import { L } from '../layout.js';
import {
  TAU,
  D2R,
  clamp,
  mix,
  smooth,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  mix3,
  perp,
  rot,
  gauss,
  sexp,
  noise,
  hash,
  Mesh,
  softMesh,
  normals,
  I4,
} from './core.js';
import { ALL } from './mats.js';
import { barGlove } from './x13clip-in-body-glove.js';
export const RAIL_R = L.rail?.r ?? 0.018;
/*                                                                                       */
export const HANDLE = { w: 0.018, t: 0.006 };
export const SAT_R = L.sat?.handleR ?? 0.016;
const S2 = Math.SQRT1_2;

const AX = norm(sub(MARKS.gripL[1], BIND.handL)),
  AZ = [0, 0, 1],
  AY = norm(cross(AZ, AX));
const G = [dist(MARKS.gripL[1], BIND.handL), 0, 0];
const WR = RADII.wrist;
const FLAT_PITCH = 18 * D2R,
  FLAT_N = [-Math.sin(FLAT_PITCH), Math.cos(FLAT_PITCH), 0];

const FLAT_C = [
  0.08 * Math.cos(FLAT_PITCH) + 0.0195 * Math.sin(FLAT_PITCH),
  0.08 * Math.sin(FLAT_PITCH) - 0.0195 * Math.cos(FLAT_PITCH) - 0.004,
  0,
];

const FING = [
  { base: [0.099, 0.001, 0.0365], L: [0.045, 0.027, 0.025], w: 0.0122, splay: 5 },
  { base: [0.104, 0.003, 0.0122], L: [0.049, 0.031, 0.026], w: 0.0124, splay: 0.5 },
  { base: [0.099, 0.001, -0.0122], L: [0.046, 0.03, 0.025], w: 0.0119, splay: -4 },
  { base: [0.093, -0.003, -0.035], L: [0.037, 0.023, 0.023], w: 0.0108, splay: -10 },
];
const THUMB = { base: [0.032, -0.012, 0.024], L: [0.044, 0.031, 0.026], w: 0.0138 };
const DIG = [...FING, THUMB];
for (const d of DIG) {
  d.J = [0, d.L[0], d.L[0] + d.L[1], d.L[0] + d.L[1] + d.L[2]];
  d.len = d.J[3];
}
const SEAT = 0.0205;

function digitR(d, s, thumb) {
  const u = clamp(s / d.len, -0.3, 1);
  let w = d.w * (1.06 - 0.2 * u);
  for (let j = 1; j < 3; j++) w *= 1 + 0.035 * gauss(s - d.J[j], 0.009);
  let h = w * (0.93 - 0.1 * u);
  if (thumb) {
    const k = smooth(d.J[1], 0.0, s);
    w *= 1 + 0.3 * k;
    h *= 1 + 0.25 * k;
  }
  return [w, h];
}

function palmX(pitch, yaw, t) {
  const c = Math.cos(pitch),
    s = Math.sin(pitch),
    cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  const X = [c * cy, s, -c * sy],
    Y = [-s * cy, c, s * sy],
    Z = [sy, 0, cy];
  return { X, Y, Z, t, pitch, yaw };
}
const tp = (T, p) => [
  T.X[0] * p[0] + T.Y[0] * p[1] + T.Z[0] * p[2] + T.t[0],
  T.X[1] * p[0] + T.Y[1] * p[1] + T.Z[1] * p[2] + T.t[1],
  T.X[2] * p[0] + T.Y[2] * p[1] + T.Z[2] * p[2] + T.t[2],
];
const td = (T, p) => [
  T.X[0] * p[0] + T.Y[0] * p[1] + T.Z[0] * p[2],
  T.X[1] * p[0] + T.Y[1] * p[1] + T.Z[1] * p[2],
  T.X[2] * p[0] + T.Y[2] * p[1] + T.Z[2] * p[2],
];
const ti = (T, p) => {
  const q = sub(p, T.t);
  return [dot(q, T.X), dot(q, T.Y), dot(q, T.Z)];
};

function shape(kind, c, axis, r) {
  axis = norm(axis);
  if (kind === 'flat') {
    const n = axis;
    return { kind, c, n, sdf: (p) => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2] };
  }
  if (kind === 'handle') {
    const u = perp([1, 0, 0], axis),
      v = cross(axis, u),
      hw = HANDLE.w,
      ht = r || HANDLE.t,
      rr = ht * 0.9;
    return {
      kind,
      c,
      axis,
      u,
      v,
      hw,
      ht,
      sdf: (p) => {
        const x = p[0] - c[0],
          y = p[1] - c[1],
          z = p[2] - c[2];
        const a = Math.abs(x * u[0] + y * u[1] + z * u[2]) - (hw - rr),
          b = Math.abs(x * v[0] + y * v[1] + z * v[2]) - (ht - rr);
        return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - rr;
      },
    };
  }
  return {
    kind: 'rail',
    c,
    axis,
    r,
    sdf: (p) => {
      const x = p[0] - c[0],
        y = p[1] - c[1],
        z = p[2] - c[2],
        a = x * axis[0] + y * axis[1] + z * axis[2];
      return Math.sqrt(Math.max(0, x * x + y * y + z * z - a * a)) - r;
    },
  };
}
function grad(S, p) {
  if (S.kind === 'rail') {
    const q = sub(p, S.c);
    return norm(madd(q, S.axis, -dot(q, S.axis)));
  }
  const e = 2e-4,
    f = S.sdf;
  return norm([
    f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]),
    f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]),
    f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e]),
  ]);
}

function chain(base, F0, D0, ang, Ls, T) {
  const P = [tp(T, base)],
    F = [],
    D = [],
    S = [];
  let f = td(T, F0),
    d = td(T, D0);
  const k = norm(cross(d, f));
  for (let i = 0; i < 3; i++) {
    f = rot(f, k, ang[i]);
    d = rot(d, k, ang[i]);
    F.push(f);
    D.push(d);
    S.push(k);
    P.push(madd(P[i], f, Ls[i]));
  }
  return { P, F, D, S, A: ang, k, F0: td(T, F0), D0: td(T, D0) };
}
function fingerBase(i, cup) {
  const b = FING[i].base,
    drop = [0.0, 0.0, 0.004, 0.009][i] * cup,
    fwd = [0, 0, 0.002, 0.004][i] * cup;
  return [b[0] + fwd, b[1] - drop, b[2] + [0, 0, 0.001, 0.003][i] * cup];
}
function fingerChain(i, q, cup, T) {
  const sp = q[3] * D2R,
    F0 = [Math.cos(sp), 0, Math.sin(sp)];
  const D0 = rot([0, 1, 0], F0, [-0.06, 0, 0.08, 0.18][i] * (0.5 + cup));
  return chain(fingerBase(i, cup), F0, D0, [q[0] * D2R, q[1] * D2R, q[2] * D2R], FING[i].L, T);
}

function thumbChain(q, T) {
  const P = q.P.map((p) => tp(T, p)),
    F = [0, 1, 2].map((i) => norm(sub(P[i + 1], P[i])));
  let k = cross(F[0], F[2]);
  const D0 = td(T, q.D);
  const kd = norm(cross(D0, F[1]));
  k = len(k) < 0.15 ? kd : norm(add(norm(k), mul(kd, 0.3)));
  if (dot(k, kd) < 0) k = kd;
  const D = F.map((f) => norm(cross(f, k))),
    S = F.map((f, i) => cross(D[i], f));
  const A = [0, Math.acos(clamp(dot(F[0], F[1]), -1, 1)), Math.acos(clamp(dot(F[1], F[2]), -1, 1))];
  return { P, F, D, S, A, k, F0: F[0], D0: D[0] };
}

function thumbDirs(d0, d1, d2, D) {
  const P = [THUMB.base];
  [d0, d1, d2].forEach((d, i) => P.push(madd(P[i], norm(d), THUMB.L[i])));
  return { P, D: norm(D) };
}
const fixLen = (P) => {
  for (let i = 0; i < 3; i++) P[i + 1] = madd(P[i], norm(sub(P[i + 1], P[i])), THUMB.L[i]);
  return P;
};
const xformOf = (p) => palmX(p.pitch, p.yaw, p.t);
function chains(p) {
  const T = xformOf(p);
  return { T, C: [...FING.map((_, i) => fingerChain(i, p.f[i], p.cup, T)), thumbChain(p.th, T)] };
}

const RELAX = {
  pitch: 4 * D2R,
  yaw: 0,
  t: [0, 0.002, 0],
  cup: 0.5,
  f: [
    [16, 26, 14, 5],
    [20, 32, 17, 0.5],
    [25, 38, 20, -4],
    [30, 44, 24, -9],
  ],
  th: thumbDirs([0.74, -0.42, 0.52], [0.88, -0.4, 0.22], [0.93, -0.34, -0.12], [0.1, 0.6, 0.8]),
};
const READY = {
  pitch: 10 * D2R,
  yaw: 0,
  t: [0, 0.004, 0],
  cup: 0.3,
  f: [
    [10, 18, 10, 7],
    [12, 20, 11, 1],
    [15, 24, 13, -5],
    [20, 28, 15, -11],
  ],
  th: thumbDirs([0.7, -0.5, 0.5], [0.85, -0.45, 0.25], [0.92, -0.38, 0.05], [0, 0.45, 0.9]),
};
const LOOSE = {
  pitch: 6 * D2R,
  yaw: 0,
  t: [0, 0.002, 0],
  cup: 0.8,
  f: [
    [38, 55, 32, 2],
    [44, 62, 36, 0],
    [50, 68, 40, -2],
    [55, 72, 42, -4],
  ],
  th: thumbDirs([0.7, -0.6, 0.38], [0.85, -0.5, -0.1], [0.85, -0.25, -0.45], [0.1, 0.1, 1]),
};

function segGaps(d, C, S, thumb, from = 0) {
  const out = [];
  for (let i = from; i < 3; i++) {
    let g = 1e9;
    for (let k = 0; k <= 5; k++) {
      const u = i === 0 && !thumb ? 0.3 + (0.7 * k) / 5 : k / 5,
        s = d.J[i] + d.L[i] * u;
      let p = madd(C.P[i], C.F[i], d.L[i] * u),
        [w, h] = digitR(d, s, thumb);
      let r = h * 0.97;
      if (i === 2) {
        const back = Math.max(0, s - (d.len - h));
        if (back > 0) {
          p = madd(C.P[i], C.F[i], d.L[i] - h);
        }
      }
      g = Math.min(g, S.sdf(p) - r);
    }
    out.push(g);
  }
  return out;
}
function descend(x, cost, steps, lim) {
  let c = cost(x);
  for (let it = 0; it < 7; it++) {
    for (let rep = 0; rep < 3; rep++)
      for (let i = 0; i < x.length; i++)
        for (const sg of [1, -1]) {
          const y = x.slice();
          y[i] = clamp(x[i] + sg * steps[i], lim[i][0], lim[i][1]);
          const cy = cost(y);
          if (cy < c) {
            x = y;
            c = cy;
            break;
          }
        }
    steps = steps.map((s) => s * 0.55);
  }
  return { x, c };
}
const mm = (v) => v * 1000;
function gapCost(g, w = 1) {
  const e = mm(g + 0.002);
  return e < 0 ? 6 * e * e : w * Math.min(e * e, 400) + w * 0.5 * e;
}
function solveFinger(i, S, cup, T, prior, splay, lim) {
  const d = FING[i];
  const cost = (x) => {
    const C = fingerChain(i, [x[0], x[1], x[2], splay], cup, T),
      g = segGaps(d, C, S, false);
    let c = gapCost(g[0], 0.6) + gapCost(g[1], 1) + gapCost(g[2], 1.2);
    c += 0.01 * ((x[0] - prior[0]) ** 2 + (x[1] - prior[1]) ** 2) + 0.02 * (x[2] - prior[2]) ** 2;
    if (S.kind !== 'flat') c += 0.03 * (x[2] - 0.7 * x[1]) ** 2;
    const tip = ti(T, C.P[3]);
    if (tip[0] < 0.1 && tip[1] > -0.03) c += 4 * mm(tip[1] + 0.03) ** 2;
    return c;
  };
  let best = null;
  for (let a = lim[0][0]; a <= lim[0][1]; a += 10)
    for (let b = lim[1][0]; b <= lim[1][1]; b += 10) {
      const x = [a, b, clamp(S.kind === 'flat' ? prior[2] : 0.7 * b, lim[2][0], lim[2][1])],
        c = cost(x);
      if (!best || c < best.c) best = { x, c };
    }
  const r = descend(best.x, cost, [8, 8, 8], lim);
  return [...r.x, splay];
}
function segDist(p, a, b) {
  const ab = sub(b, a),
    t = clamp(dot(sub(p, a), ab) / dot(ab, ab));
  return dist(p, madd(a, ab, t));
}

function solveThumb(S, T, FC, want, D) {
  const base = tp(T, THUMB.base),
    P = [base, ...want.map((p) => p.slice())];
  const rad = [0, 0.015, 0.013, 0.011];
  for (let it = 0; it < 40; it++) {
    for (let i = 1; i < 4; i++) P[i] = mix3(P[i], want[i - 1], 0.15);
    for (let i = 2; i >= 0; i--) P[i] = madd(P[i + 1], norm(sub(P[i], P[i + 1])), THUMB.L[i]);
    P[0] = base;
    fixLen(P);
    for (let i = 1; i < 4; i++) {
      const g = S.sdf(P[i]) - rad[i] + 0.001;
      if (g < 0) P[i] = madd(P[i], grad(S, P[i]), -g);
      for (let f = 0; f < 2; f++)
        for (let s = 0; s < 3; s++) {
          const a = FC[f].P[s],
            ab = sub(FC[f].P[s + 1], a),
            q = madd(a, ab, clamp(dot(sub(P[i], a), ab) / dot(ab, ab))),
            d = dist(P[i], q);
          if (d < 0.023) P[i] = madd(q, norm(sub(P[i], q)), 0.023);
        }
    }
    fixLen(P);
  }
  return { P: P.map((p) => ti(T, p)), D: norm([dot(D, T.X), dot(D, T.Y), dot(D, T.Z)]) };
}
function seatPalm(c, seat, pitch, yaw = 0) {
  const T0 = palmX(pitch, yaw, [0, 0, 0]);
  return sub(c, td(T0, seat));
}
const SOLVED = new Map();
function solveGrip(kind, c = G, axis = null, r = null) {
  const key = kind + c.map((v) => v.toFixed(3)) + (axis || []).map((v) => v.toFixed(2)) + (r || 0).toFixed(4);
  let g = SOLVED.get(key);
  if (g) return g;
  let S, pose;
  if (kind === 'flat') {
    const n = axis || FLAT_N;
    if (c === G) c = FLAT_C;
    S = shape('flat', c, n, 0);
    const pitch = clamp(Math.atan2(-n[0], n[1]), -0.5, 0.75);
    const seat = [0.08, -SEAT - 0.001, 0];
    let t = seatPalm(c, seat, pitch);
    const fw = td(palmX(pitch, 0, t), [1, 0, 0]);
    t = madd(t, fw, -dot(t, fw));
    if (len(t) > 0.045) {
      const sh = mul(t, 1 - 0.045 / len(t));
      t = sub(t, sh);
      S = shape('flat', sub(c, sh), n, 0);
    }
    const T = palmX(pitch, 0, t),
      cup = 0.1;
    const f = FING.map((d, i) =>
      solveFinger(i, S, cup, T, [6, 8, 4], d.splay * 0.9, [
        [-10, 40],
        [3, 40],
        [0, 30],
      ]),
    );
    const onP = (p, h = 0.012) => {
      const q = tp(T, p);
      return madd(q, n, h - S.sdf(q));
    };
    const th = solveThumb(
      S,
      T,
      f.map((q, i) => fingerChain(i, q, cup, T)),
      [onP([0.066, 0, 0.05], 0.02), onP([0.094, 0, 0.064]), onP([0.121, 0, 0.07])],
      td(T, norm([0, 0.8, 0.6])),
    );
    pose = { pitch, yaw: 0, t, cup, f, th };
  } else {
    const handle = kind === 'handle';
    r = r || (handle ? HANDLE.t : RAIL_R);
    const ax = axis || [0, 0, 1];
    S = shape(handle ? 'handle' : 'rail', c, ax, r);
    const depth = r + SEAT - 0.0015;
    const seat = [handle ? 0.09 : 0.088 - (r - 0.018) * 0.5, -depth, 0];
    let pitch = Math.atan2(c[1] - seat[1], seat[0]) * 0.85;
    pitch = clamp(pitch, -0.3, 0.5);
    const yaw = clamp(Math.atan2(ax[0], ax[2]) * 0.5, -0.25, 0.25);
    const t = seatPalm(c, seat, pitch, yaw);
    const T = palmX(pitch, yaw, t),
      cup = handle ? 0.7 : 0.5;
    const prior = handle ? [70, 90, 55] : [62, 72, 48];
    const f = FING.map((d, i) =>
      solveFinger(i, S, cup, T, prior, d.splay * 0.25 - (i === 0 ? 3 : 0), [
        [10, 95],
        [20, 110],
        [5, 85],
      ]),
    );
    const FC = f.map((q, i) => fingerChain(i, q, cup, T));
    const dn = perp(td(T, [0, -1, 0]), ax),
      fw = perp(td(T, [1, 0, 0]), ax),
      R2 = (handle ? 0.012 : r) + 0.013;
    const around = (ang, along, rr = R2) =>
      madd(madd(madd(c, ax, along), dn, Math.cos(ang * D2R) * rr), fw, Math.sin(ang * D2R) * rr);
    const base = tp(T, THUMB.base),
      P = [base];
    const step = (i, goal, rr) => {
      let q = madd(P[i], norm(sub(goal, P[i])), THUMB.L[i]);
      for (let it = 0; it < 8; it++) {
        const e = S.sdf(q) - rr;
        if (e < 0) q = madd(q, grad(S, q), -e);
        q = madd(P[i], norm(sub(q, P[i])), THUMB.L[i]);
      }
      P.push(q);
    };
    step(0, around(-70, 0.04, R2 + 0.004), 0.015);
    step(1, around(-10, 0.05, R2), 0.0125);
    step(2, around(40, 0.056, R2 + 0.003), 0.0115);
    const Dw = norm(add(add(dn, mul(ax, 0.8)), mul(fw, -0.6)));
    const th = { P: P.map((p) => ti(T, p)), D: norm([dot(Dw, T.X), dot(Dw, T.Y), dot(Dw, T.Z)]) };
    pose = { pitch, yaw: 0 + yaw, t, cup, f, th };
  }
  g = { S, pose };
  if (SOLVED.size > 200) SOLVED.clear();
  SOLVED.set(key, g);
  return g;
}
function blend(a, b, t, tf) {
  const L = (x, y, k) => x.map((v, i) => mix(v, y[i], k));
  return {
    pitch: mix(a.pitch, b.pitch, t),
    yaw: mix(a.yaw, b.yaw, t),
    t: L(a.t, b.t, t),
    cup: mix(a.cup, b.cup, t),
    f: a.f.map((q, i) => L(q, b.f[i], tf ? tf(i) : t)),
    th: ((k) => ({ P: fixLen(a.th.P.map((p, i) => L(p, b.th.P[i], k))), D: norm(L(a.th.D, b.th.D, k)) }))(
      tf ? tf(4) : t,
    ),
  };
}

function palmSection(x) {
  const K = [
    [-0.045, WR + 0.002, WR + 0.002, WR + 0.002, 0, 0, 2],
    [-0.028, WR + 0.001, WR, WR, 0, 0, 2],
    [-0.005, WR - 0.003, WR - 0.009, WR - 0.009, 0, 0, 2.05],
    [0.015, 0.042, 0.03, 0.03, 0, 0.001, 2.2],
    [0.035, 0.045, 0.0245, 0.025, 0, 0.002, 2.4],
    [0.06, 0.0485, 0.0195, 0.0205, 0, 0.001, 2.6],
    [0.085, 0.0505, 0.0165, 0.0185, 0, 0.0005, 2.7],
    [0.1, 0.0495, 0.0145, 0.016, 0, 0.001, 2.6],
    [0.11, 0.0465, 0.011, 0.012, -0.001, 0.002, 2.4],
    [0.117, 0.041, 0.006, 0.007, -0.002, 0.003, 2.2],
    [0.121, 0.03, 0.002, 0.002, -0.002, 0.004, 2.2],
  ];
  let i = 0;
  while (i < K.length - 2 && x > K[i + 1][0]) i++;
  const a = K[i],
    b = K[i + 1],
    p = K[Math.max(0, i - 1)],
    q = K[Math.min(K.length - 1, i + 2)];
  const h = b[0] - a[0],
    u = clamp((x - a[0]) / h),
    u2 = u * u,
    u3 = u2 * u;
  return a.map((v, k) => {
    const m0 = ((b[k] - p[k]) / (b[0] - p[0])) * h,
      m1 = ((q[k] - a[k]) / (q[0] - a[0])) * h;
    return (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * m1;
  });
}
function palmPt(x, a, off = 0) {
  const [, hw, hd, hp, cy, cz, sq] = palmSection(x);
  const ca = Math.cos(a),
    sa = Math.sin(a);
  const y = sexp(ca, sq),
    z = sexp(sa, sq);
  const body = smooth(0.01, 0.04, x);
  let Y = cy + y * (y > 0 ? hd : hp),
    Z = cz + z * hw,
    X = x;
  const arch = smooth(0.06, 0.11, x);
  X -= arch * (0.016 * smooth(0.0, -0.05, Z) + 0.005 * smooth(0.01, 0.05, Z));
  Y -= body * 0.007 * (Z / 0.05) ** 2 * smooth(0.03, 0.09, x);
  let disp = off,
    ao = 1;
  const up = smooth(-0.2, 0.4, ca),
    dn = 1 - up;
  disp += up * 0.0025 * gauss(x - 0.096, 0.016) * Math.max(0, y);
  disp +=
    dn *
    -Math.min(0, y) *
    (0.007 * gauss(x - 0.04, 0.024) * gauss(Z - 0.022, 0.02) +
      0.005 * gauss(x - 0.05, 0.028) * gauss(Z + 0.03, 0.015) +
      0.0035 * gauss(x - 0.092, 0.013) * smooth(0.05, 0.03, Math.abs(Z)) -
      0.003 * gauss(x - 0.066, 0.015) * gauss(Z, 0.016));
  const ny = ca / Math.max(ca > 0 ? hd : hp, 0.008),
    nz = sa / hw,
    l2 = Math.hypot(ny, nz) || 1;
  Y += (ny / l2) * disp;
  Z += (nz / l2) * disp;
  return [X, Y, Z, ao];
}
const palmW = (x) => smooth(-0.012, 0.05, x);
function buildGlove(lod) {
  const M = new Mesh({ fr: 1, o: 3, w: 1, bend: 3, an: 3, aw: 1 });
  const rings = [];
  const hi = !lod;
  const pv = (x, a, off, u, v, ao = 1, mask = 0) => {
    const p = palmPt(x, a, off);
    return [p[0], p[1], p[2], u, v, ao, { fr: 0, o: [p[0], p[1], p[2]], w: palmW(x) }, mask];
  };
  const nx = hi ? 18 : 7,
    na = hi ? 28 : 12;
  const xs = [];
  for (let i = 0; i <= nx; i++) {
    const u = i / nx;
    xs.push(mix(0.0, 0.121, u < 0.75 ? u * 1.07 : 0.8025 + (u - 0.75) * 0.79));
  }
  M.grid(
    nx,
    na,
    (i, j) => {
      const x = xs[i],
        a = (j / na) * TAU,
        ca = Math.cos(a);
      const crease =
        ca < 0 ? Math.max(gauss(x - 0.074, 0.008) * 0.8, gauss(x - 0.012, 0.01)) : gauss(x - 0.01, 0.01) * 0.6;
      return pv(x, a, 0, a * 0.036, x, 1 - 0.1 * crease, crease);
    },
    'gloveGrip',
  );
  const capEnd = (i, dir) => {
    const x = xs[i],
      c = [x + dir * 0.002 - 0.006 * (dir > 0), -0.002 * (dir > 0), 0.004 * (dir > 0)];
    const ci = M.v(c[0], c[1], c[2], 0.1, x, 0.6, { fr: 0, o: c, w: palmW(x) });
    for (let j = 0; j < na; j++) {
      const a = i * (na + 1) + j,
        b = a + 1;
      if (dir > 0) M.tri('gloveGrip', a, b, ci);
      else M.tri('gloveGrip', b, a, ci);
    }
  };
  capEnd(nx, 1);
  {
    const su = hi ? 16 : 5,
      sv = hi ? 22 : 6,
      rim = 1;
    const x0 = 0.008,
      x1 = 0.1;
    const span = (u) => [mix(-1.9, -1.75, u), mix(0.95, 1.25, smooth(0.1, 1.0, u))];
    const at = (u, v) => {
      const [a0, a1] = span(u),
        a = mix(a0, a1, v),
        e = Math.abs(v * 2 - 1);
      const z = Math.sin(a) * 0.05;
      let kn = 0;
      for (const f of FING) kn = Math.max(kn, gauss(z - f.base[2], 0.011));
      return [mix(x0, x1 - 0.022 * e ** 3 - 0.004 * (1 - kn) * (1 - e), u), a];
    };
    const N1 = su + 2 * rim,
      N2 = sv + 2 * rim;
    M.grid(
      N1,
      N2,
      (i, j) => {
        const ii = clamp(i - rim, 0, su),
          jj = clamp(j - rim, 0, sv),
          e = Math.max(Math.abs(i - rim - ii), Math.abs(j - rim - jj));
        const ease = (t) => t - (0.35 * Math.sin(TAU * t)) / TAU;
        const u = ease(ii / su),
          v = ease(jj / sv);
        const [x, a] = at(u, v);
        const d = Math.min((1 - u) * (x1 - x0), Math.min(v, 1 - v) * 0.11);
        const puff = (0.0018 + 0.0016 * smooth(0, 0.03, d)) * mix(0.5, 1, smooth(0.008, 0.02, x));
        const off = e ? -0.0012 : puff,
          grow = e ? 0.0016 : 0;
        const xx = x + (i < rim ? -grow : i > su + rim ? grow : 0),
          aa = a + (j < rim ? -grow : j > sv + rim ? grow : 0) * 25;
        return pv(xx, aa, off, a * 0.04, x, e ? 0.8 : 1, e ? 0 : d + 0.0005);
      },
      'gloveBack',
    );
  }
  {
    const prof = hi
      ? [
          [-0.045, -0.004],
          [-0.045, 0.001],
          [-0.042, 0.002],
          [-0.034, 0.002],
          [-0.026, 0.002],
          [-0.018, 0.0022],
          [-0.01, 0.0026],
          [-0.003, 0.0032],
          [0.004, 0.0038],
          [0.009, 0.004],
          [0.012, 0.0034],
          [0.014, 0.0018],
          [0.015, -0.001],
        ]
      : [
          [-0.045, 0.002],
          [-0.01, 0.003],
          [0.014, 0.005],
          [0.016, 0],
        ];
    M.grid(
      prof.length - 1,
      na,
      (i, j) => {
        const [x, off] = prof[i],
          a = (j / na) * TAU;
        return pv(x, a, off, a * 0.045, x, i === 0 || i === prof.length - 1 ? 0.75 : 1, 0.016 - x);
      },
      'gloveCuff',
    );
  }
  const nd = hi ? 12 : 6;
  const REF = thumbChain(RELAX.th, palmX(0, 0, [0, 0, 0]));
  DIG.forEach((d, di) => {
    const thumb = di === 4;
    const s0 = thumb ? -0.02 : -0.018,
      [wt] = digitR(d, d.len, thumb),
      capL = wt * 1.1,
      sEnd = d.len - capL;
    const nc = hi ? 3 : 2,
      st = [];
    const marks = [s0, 0, d.J[1], d.J[2], sEnd];
    const cuts = hi
      ? thumb
        ? [
            [0, 0.5],
            [0, 0.2, 0.4, 0.58, 0.72, 0.86],
            [0, 0.16, 0.36, 0.6, 0.82],
            [0, 0.25, 0.6, 1],
          ]
        : [
            [0, 0.55],
            [0, 0.14, 0.32, 0.52, 0.7, 0.86],
            [0, 0.18, 0.4, 0.62, 0.82],
            [0, 0.3, 0.65, 1],
          ]
      : [[0], [0, 0.5, 0.85], [0.1, 0.5, 0.85], [0.15, 1]];
    cuts.forEach((cs, k) => cs.forEach((u) => st.push([mix(marks[k], marks[k + 1], u), 0])));
    for (let i = 1; i <= nc; i++) st.push([sEnd, i / nc]);
    const r0 = rings.length + 1;
    for (const [s] of st) rings.push({ d: di, s });
    const circ = d.w * 0.95;
    M.grid(
      st.length - 1,
      nd,
      (i, j) => {
        const [s, cap] = st[i],
          a = (j / nd) * TAU - Math.PI / 2,
          ca = Math.cos(a),
          sa = Math.sin(a);
        let [w, h] = digitR(d, s, thumb);
        let A = sexp(ca, 2.05) * h,
          B = sexp(sa, 2.05) * w,
          C = 0,
          ao = 1;
        let m = 0;
        for (let q = 1; q < 3; q++) m = Math.max(m, (q === 1 ? 1 : 0.8) * gauss(s - d.J[q], q === 1 ? 0.008 : 0.006));
        if (!thumb) m = Math.max(m, 0.6 * gauss(s - 0.008, 0.008));
        const cm = m * (0.35 + 0.65 * Math.abs(ca));
        if (ca < 0)
          for (let q = thumb ? 1 : 0; q < 3; q++) A -= 0.0008 * gauss(s - (d.J[q] + d.L[q] * 0.5), d.L[q] * 0.3) * -ca;
        let an = [0, 0, 0],
          aw = 0,
          web = 0;
        if (!thumb) {
          const k = smooth(-0.018, 0.008, s);
          A *= mix(0.8, 1, k);
          B *= mix(0.9, 1, k);
          ao -= 0.35 * smooth(0.025, 0.004, s) * Math.abs(sa);
          ao -= 0.2 * smooth(0.02, 0.0, s);
        } else {
          const k = smooth(d.J[1] + 0.014, 0.005, s);
          A *= 1 + 0.45 * k;
          B *= 1 + 0.55 * k;
          const sink = smooth(-0.02, 0.004, s);
          A *= mix(0.7, 1, sink);
          B *= mix(0.7, 1, sink);
          const p = madd(madd(madd(REF.P[0], REF.F[0], s), REF.D[0], A), REF.k, B);
          an = [p[0] + 0.004, p[1] * 0.8, Math.min(p[2], 0.04) - 0.012];
          aw = 0.85 * smooth(d.J[1] * 0.7, -0.008, s);
          web = smooth(d.J[1] + 0.016, d.J[1] * 0.4, s) * smooth(-0.01, 0.015, s);
          ao -= 0.15 * web;
        }
        if (cap > 0) {
          const th = (cap * Math.PI) / 2,
            k = Math.cos(th) ** 0.9;
          A *= k;
          B *= k;
          C = Math.sin(th) * capL;
          A -= 0.001 * Math.sin(th);
        }
        return [
          0,
          0,
          0,
          a * circ,
          s + C + di * 0.37,
          ao,
          { fr: r0 + i, o: [A, B, C], w: 1, bend: [m, ca, web], an, aw },
          cm,
        ];
      },
      'gloveFinger',
      { flip: true },
    );
  });
  return { mesh: M.build(), rings };
}

function ringFrame(d, C, s, out) {
  const w = 0.016;
  let i = s < d.J[1] ? 0 : s < d.J[2] ? 1 : 2;
  let o = madd(C.P[i], C.F[i], s - d.J[i]),
    F = C.F[i],
    D = C.D[i];
  const blendJ = (J, Fa, Da, Fb, Db, e, ww) => {
    const t = clamp((e + ww) / (2 * ww)),
      a = madd(J, Fa, -ww),
      b = madd(J, Fb, ww);
    o = mix3(mix3(a, J, t), mix3(J, b, t), t);
    o = mix3(o, J, 0.25 * Math.sin(Math.PI * t));
    F = norm(mix3(Fa, Fb, t));
    D = perp(mix3(Da, Db, t), F);
  };
  const w2 = w * 0.8;
  if (Math.abs(s - d.J[1]) < w) blendJ(C.P[1], C.F[0], C.D[0], C.F[1], C.D[1], s - d.J[1], w);
  else if (Math.abs(s - d.J[2]) < w2) blendJ(C.P[2], C.F[1], C.D[1], C.F[2], C.D[2], s - d.J[2], w2);
  else if (d !== THUMB && s < w) blendJ(C.P[0], C.F0, C.D0, C.F[0], C.D[0], s, w);
  out.o = o;
  out.F = F;
  out.D = D;
  out.S = d === THUMB ? norm(cross(D, F)) : C.k;
}
const GEO = {};
function evaluate(geo, pose, S, push, P) {
  const { mesh, rings } = geo,
    { T, C } = chains(pose);
  const FR = new Float32Array((rings.length + 1) * 13);
  const tmp = {};
  rings.forEach((r, i) => {
    const d = DIG[r.d],
      c = C[r.d];
    ringFrame(d, c, r.s, tmp);
    const o = (i + 1) * 13;
    FR.set(tmp.o, o);
    FR.set(tmp.D, o + 3);
    FR.set(tmp.S, o + 6);
    FR.set(tmp.F, o + 9);
    FR[o + 12] = r.s < d.J[1] * 0.5 ? c.A[0] : Math.abs(r.s - d.J[1]) < Math.abs(r.s - d.J[2]) ? c.A[1] : c.A[2];
  });
  const WB = tp(T, [0.08, -0.006, 0.03]);
  const { fr, o: O, w: W, bend, an, aw } = mesh.at,
    X = T.X,
    Y = T.Y,
    Z = T.Z,
    t = T.t;
  for (let v = 0; v < mesh.n; v++) {
    const f = fr[v],
      a = O[v * 3],
      b = O[v * 3 + 1],
      c = O[v * 3 + 2];
    let x, y, z;
    if (f <= 0) {
      const px = X[0] * a + Y[0] * b + Z[0] * c + t[0],
        py = X[1] * a + Y[1] * b + Z[1] * c + t[1],
        pz = X[2] * a + Y[2] * b + Z[2] * c + t[2];
      const w = W[v];
      const cup = pose.cup * smooth(0.04, 0.1, a) * smooth(0, -0.045, c) * 0.009;
      x = a + (px - a) * w - Y[0] * cup;
      y = b + (py - b) * w - Y[1] * cup;
      z = c + (pz - c) * w - Y[2] * cup;
    } else {
      const q = f * 13,
        m = bend[v * 3],
        ca = bend[v * 3 + 1];
      let ka = 1,
        kb = 1;
      if (m > 0.02) {
        const k = m * clamp(FR[q + 12] / 1.5);
        if (ca < 0) ka = 1 - 0.12 * k * -ca;
        else ka = 1 + 0.04 * k * ca;
        kb = 1 + 0.03 * k;
      }
      const A = a * ka,
        B = b * kb;
      x = FR[q] + FR[q + 3] * A + FR[q + 6] * B + FR[q + 9] * c;
      y = FR[q + 1] + FR[q + 4] * A + FR[q + 7] * B + FR[q + 10] * c;
      z = FR[q + 2] + FR[q + 5] * A + FR[q + 8] * B + FR[q + 11] * c;
      const w = aw[v];
      if (w > 0) {
        const e = an[v * 3],
          g = an[v * 3 + 1],
          h = an[v * 3 + 2];
        x += (X[0] * e + Y[0] * g + Z[0] * h + t[0] - x) * w;
        y += (X[1] * e + Y[1] * g + Z[1] * h + t[1] - y) * w;
        z += (X[2] * e + Y[2] * g + Z[2] * h + t[2] - z) * w;
      }
      const wb = bend[v * 3 + 2];
      if (wb > 0) {
        let dx = WB[0] - FR[q],
          dy = WB[1] - FR[q + 1],
          dz = WB[2] - FR[q + 2];
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
        const rx = x - FR[q],
          ry = y - FR[q + 1],
          rz = z - FR[q + 2],
          rl = Math.hypot(rx, ry, rz) || 1;
        const f2 = smooth(-0.2, 1, (rx * dx + ry * dy + rz * dz) / rl),
          k = wb * f2 * Math.min(0.55, 0.028 / dl);
        x += (WB[0] - x) * k;
        y += (WB[1] - y) * k;
        z += (WB[2] - z) * k;
      }
    }
    if (S && push > 0 && !(S.kind === 'flat' && f === 0 && a < 0.03)) {
      const p = [x, y, z],
        dd = S.sdf(p),
        soft = 0.004;
      if (dd < soft) {
        const target = dd < -soft ? 0.0002 : 0.0002 + (dd + soft) ** 2 / (4 * soft);
        const n = S.kind === 'flat' ? S.n : grad(S, p),
          k = (target - dd) * push;
        x += n[0] * k;
        y += n[1] * k;
        z += n[2] * k;
      }
    }
    P[v * 3] = x;
    P[v * 3 + 1] = y;
    P[v * 3 + 2] = z;
  }
  return C;
}
function toBind(P, side, w = 1) {
  const o = BIND['hand' + side],
    m = side === 'L' ? 1 : -1;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    P[i] = m * (AX[0] * x + AY[0] * y) + o[0] * w;
    P[i + 1] = AX[1] * x + AY[1] * y + o[1] * w;
    P[i + 2] = z + o[2] * w;
  }
  return P;
}
const b2h = (p, side, w = 1) => {
  const o = BIND['hand' + side],
    m = side === 'L' ? 1 : -1,
    x = m * (p[0] - o[0] * w),
    y = p[1] - o[1] * w,
    z = p[2] - o[2] * w;
  return [AX[0] * x + AX[1] * y, AY[0] * x + AY[1] * y, z];
};
const h2b = (p, side, w = 1) => Array.from(toBind(Float64Array.from(p), side, w));
const invP = (m, p, w = 1) => {
  const x = p[0] - m[12] * w,
    y = p[1] - m[13] * w,
    z = p[2] - m[14] * w;
  return [m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z];
};
const KIND = {
  rail: 'rail',
  bar: 'rail',
  hold: 'rail',
  lever: 'rail',
  grip: 'rail',
  handle: 'bar',
  sat: 'bar',
  strap: 'handle',
  webbing: 'handle',
  flat: 'flat',
  press: 'flat',
  push: 'flat',
  open: 'open',
  relax: 'open',
  relaxed: 'open',
  fist: 'fist',
};
export const kindOf = (k) => KIND[k] || 'rail';
/*                                                                                                                                      */
export function gripFrame(side, kind = 'rail') {
  kind = kindOf(kind);
  const at = MARKS['grip' + side][1].slice(),
    palm = h2b([0, -1, 0], side, 0),
    fwd = h2b([1, 0, 0], side, 0),
    axis = [0, 0, 1];
  if (kind === 'flat')
    return {
      at: h2b(FLAT_C, side),
      normal: h2b(mul(FLAT_N, -1), side, 0),
      forward: h2b([FLAT_N[1], -FLAT_N[0], 0], side, 0),
      axis,
    };
  if (kind === 'handle')
    return { at, axis, width: fwd, normal: palm, halfWidth: HANDLE.w, halfThick: HANDLE.t, r: HANDLE.t };
  return { at, axis, normal: palm, forward: fwd, r: kind === 'bar' ? SAT_R : RAIL_R };
}
const qz = (v, s) => Math.round(v / s) * s;
function resolve(state, side, o) {
  let grip = clamp(+state.grip || 0);
  let kind = kindOf(state.kind ?? state.gripKind ?? 'rail');
  let c = G,
    axis = null,
    r = null,
    fit = null;
  const ct = state.contact;
  if (kind === 'bar') {
    kind = 'rail';
    r = SAT_R;
  }
  if (ct && kind === 'rail' && /sat|handle/i.test(String(ct.on || ''))) r = SAT_R;
  if (o.tilt && kind !== 'flat') axis = [Math.sin(o.tilt * D2R), 0, Math.cos(o.tilt * D2R)];
  if (ct && state.skin && o.fit !== false && (kind === 'rail' || kind === 'handle' || kind === 'flat')) {
    if (ct.r > 0.006 && ct.r < 0.035 && kind === 'rail') r = Math.round(ct.r * 1000) / 1000;
    if (ct.dir && ct.dir.length === 3) {
      let d = norm(b2h(invP(state.skin, ct.dir, 0), side, 0));
      const at = ct.at && ct.at.length === 3 ? b2h(invP(state.skin, ct.at, 1), side, 1) : G;
      if (kind === 'flat') {
        const face = -d[1];
        if (face > 0.55 && dist(at, G) < 0.08) {
          const n = mul(d, -1),
            pitch = clamp(Math.atan2(-n[0], n[1]), -0.2, 0.7),
            pa = qz(pitch, 0.05);
          axis = [-Math.sin(pa), Math.cos(pa), 0];
          const off = qz(clamp(dot(sub(at, G), d), -0.03, 0.04), 0.004);
          c = madd(G, axis, -off);
          grip = Math.max(grip, smooth(0.55, 0.8, face) * clamp(grip * 4));
        } else kind = 'open';
      } else {
        if (d[2] < 0) d = mul(d, -1);
        if (d[2] > 0.6) {
          const yaw = qz(clamp(Math.atan2(d[0], Math.hypot(d[1], d[2])), -0.5, 0.5), 0.05),
            roll = qz(clamp(Math.atan2(d[1], d[2]), -0.7, 0.7), 0.05);
          if (yaw) axis = [Math.sin(yaw), 0, Math.cos(yaw)];
          if (roll) fit = roll;
        }
      }
    }
  }
  return { grip, kind, c, axis, r, fit };
}

function fitRoll(geo, P, roll) {
  if (!roll) return;
  const cs = Math.cos(roll),
    sn = Math.sin(roll),
    { fr, w: W } = geo.mesh.at;
  for (let v = 0; v < geo.mesh.n; v++) {
    const w = fr[v] === 0 ? W[v] : 1;
    if (w <= 0) continue;
    const y = P[v * 3 + 1] - G[1],
      z = P[v * 3 + 2] - G[2];
    P[v * 3 + 1] += (y * cs + z * sn - y) * w;
    P[v * 3 + 2] += (z * cs - y * sn - z) * w;
  }
}
function poseFor(R) {
  const { grip, kind } = R;
  if (kind === 'open') return { pose: blend(RELAX, LOOSE, grip * 0.5), S: null, push: 0 };
  if (kind === 'fist') return { pose: blend(RELAX, LOOSE, grip), S: null, push: 0 };
  const g = solveGrip(kind, R.c, R.axis, R.r);
  if (grip >= 0.999) return { pose: g.pose, S: g.S, push: 1 };
  const pre = { ...READY, pitch: g.pose.pitch, yaw: g.pose.yaw, t: g.pose.t };
  if (kind === 'flat') pre.f = READY.f.map((q) => [q[0] * 0.5, q[1] * 0.6, q[2] * 0.5, q[3] * 1.3]);
  const a = smooth(0, 0.4, grip),
    base = blend(RELAX, pre, a);
  const k = (i) => {
    const lead = i === 4 ? -0.12 : (i - 1.5) * 0.05;
    return smooth(0.25 - lead, 0.95 - Math.max(0, lead) * 0.5 - (i === 4 ? -0.04 : 0), grip);
  };
  const pose = blend(base, g.pose, smooth(0.25, 0.9, grip), k);
  return { pose, S: g.S, push: smooth(0.3, 0.6, grip) };
}

const BLEND = 0.2,
  THZ = 60;
const TRACKS = new WeakMap();
function trackOf(o) {
  let T = TRACKS.get(o.perform);
  if (T) return T;
  let f = o.perform;
  if (f.length >= 2 && !o.ctx) {
    const g = f;
    f = (t) => g(o.shot || 'work', t, { energy: o.energy ?? 1 });
  }
  const dur = o.duration || L.shots?.[o.shot] || 5,
    n = Math.ceil(dur * THZ) + 1;
  T = { n, dur, r: [], s: {} };
  for (let i = 0; i < n; i++) {
    let r = null;
    try {
      r = f(Math.min(dur, i / THZ));
    } catch {}
    T.r.push(r || {});
  }
  T.solved = (w, i) => {
    const c = (T.s[w] ||= []);
    if (c[i] === undefined) {
      try {
        c[i] = T.r[i][w] ? solve(T.r[i][w]) : null;
      } catch {
        c[i] = null;
      }
    }
    return c[i];
  };
  TRACKS.set(o.perform, T);
  return T;
}
const fitKey = (R) =>
  `${R.kind}|${R.axis ? R.axis.map((v) => v.toFixed(2)) : ''}|${R.r || ''}|${R.fit || ''}|${R.c === G ? '' : R.c.map((v) => v.toFixed(3))}`;
const held = (R) => R.kind !== 'open' && R.kind !== 'fist' && R.grip > 0.85;
function handTrack(side, o) {
  if (typeof o.perform !== 'function' || !o.who || o.blend === false) return null;
  const T = trackOf(o),
    w = o.who,
    n = T.n;
  const raw = [],
    con = [];
  for (let i = 0; i < n; i++) {
    const p = T.r[i][w];
    if (!p) {
      raw.push(null);
      con.push(null);
      continue;
    }
    const cs = T.r[i].contacts;
    const c =
      (Array.isArray(cs) ? cs : cs ? [cs] : []).find(
        (c) => c && String(c.who).toLowerCase() === w && String(c.hand).toUpperCase()[0] === side,
      ) || null;
    const S = c ? T.solved(w, i) : null;
    con.push(c);
    raw.push(
      resolve(
        {
          grip: +(p.grip?.[side] ?? 0.3) || 0,
          kind: p.gripKind?.[side] || 'open',
          skin: S?.skin?.['hand' + side],
          contact: c,
        },
        side,
        o,
      ),
    );
  }
  if (!raw.some(Boolean)) return null;
  const src = new Int32Array(n).fill(-1);
  for (let i = 0; i < n;) {
    if (!raw[i]) {
      i++;
      continue;
    }
    let j = i;
    while (
      j + 1 < n &&
      raw[j + 1] &&
      kindOf(T.r[j + 1][w].gripKind?.[side] || 'open') === kindOf(T.r[i][w].gripKind?.[side] || 'open')
    )
      j++;
    let last = -1;
    const before = [];
    for (let k = i; k <= j; k++) {
      if (con[k]) last = k;
      before.push(last);
    }
    let next = -1;
    for (let k = j; k >= i; k--) {
      if (con[k]) next = k;
      const b = before[k - i];
      src[k] = con[k] ? k : b < 0 ? next : next < 0 ? b : k - b <= next - k ? b : next;
    }
    i = j + 1;
  }
  const R = raw.map((r, i) => (r && src[i] >= 0 && src[i] !== i ? { ...raw[src[i]], grip: r.grip } : r));
  const ev = [];
  for (let i = 1; i < n; i++) {
    const A = R[i - 1],
      B = R[i];
    if (!A || !B) continue;
    const jump = Math.abs(A.grip - B.grip) > 0.12;
    const swap =
      A.kind !== B.kind ||
      (fitKey(A) !== fitKey(B) && !!con[i - 1] !== !!con[i]) ||
      (fitKey(A) !== fitKey(B) && !con[i]);
    if (!jump && !swap) continue;
    if (!jump && A.kind === B.kind && Math.max(A.grip, B.grip) < 0.05) continue;
    const t = (i - 0.5) / THZ;
    const lead = held(A) && !held(B) ? 0 : held(B) && !held(A) ? 1 : 0.5;
    ev.push({ i, t, t0: t - BLEND * lead, t1: t + BLEND * (1 - lead) });
  }
  for (let k = 1; k < ev.length; k++)
    if (ev[k].t0 < ev[k - 1].t1) {
      const m = clamp((ev[k].t0 + ev[k - 1].t1) / 2, ev[k - 1].t, ev[k].t);
      ev[k - 1].t1 = m;
      ev[k].t0 = m;
    }
  const at = (t) => clamp(Math.round(t * THZ), 0, n - 1);
  return (st, live) => {
    if (st.t == null) return live;
    const i = at(st.t),
      r = raw[i];
    if (!r) return live;
    const same = (j) => {
      const q = raw[clamp(j, 0, n - 1)],
        p = T.r[clamp(j, 0, n - 1)][w];
      return (
        q &&
        Math.abs(q.grip - live.grip) < 0.15 &&
        kindOf(p.gripKind?.[side] || 'open') === kindOf(st.kind ?? st.gripKind ?? 'rail')
      );
    };
    if (!same(i) && !same(i - 1) && !same(i + 1)) return live;
    const cur = !st.contact && src[i] >= 0 && src[i] !== i ? { ...raw[src[i]], grip: live.grip } : live;
    for (const e of ev)
      if (st.t > e.t0 && st.t < e.t1) {
        const u = smooth(e.t0, e.t1, st.t),
          A = R[e.i - 1],
          B = R[e.i];
        const past = st.t < e.t - 1 / THZ ? cur : A,
          fut = st.t > e.t + 1 / THZ ? cur : B;
        return { mix: [past, fut, u] };
      }
    return cur;
  };
}
function poseMixed(R) {
  if (!R.mix) return { ...poseFor(R), roll: R.fit ? R.fit * smooth(0.2, 0.7, R.grip) : 0 };
  const [A, B, u] = R.mix,
    a = poseMixed(A),
    b = poseMixed(B);
  const lead = u < 0.5 ? a : b,
    k = u < 0.5 ? 1 - 2 * u : 2 * u - 1;
  const same = a.S && a.S === b.S;
  return {
    pose: blend(a.pose, b.pose, u),
    S: lead.S,
    push: same ? mix(a.push, b.push, u) : lead.push * k,
    roll: mix(a.roll, b.roll, u),
  };
}
export function glove(side = 'L', o = {}) {
  side = /^r/i.test(String(side)) ? 'R' : 'L';
  const lod = o.lod ? 1 : 0;
  const geo = (GEO[lod] ||= buildGlove(lod));
  const rest = new Float32Array(geo.mesh.n * 3);
  evaluate(geo, blend(RELAX, solveGrip('rail').pose, 0.45), null, 0, rest);
  toBind(rest, side);
  let I = geo.mesh.I;
  if (side === 'R') {
    I = Uint32Array.from(I);
    for (let i = 0; i < I.length; i += 3) {
      const t = I[i + 1];
      I[i + 1] = I[i + 2];
      I[i + 2] = t;
    }
  }
  const mesh = { ...geo.mesh, P: rest, I };
  let track = null;
  if (__fm.lazy()) {
    let t;
    track = (st, R) => {
      if (t === undefined) {
        try {
          t = handTrack(side, o);
        } catch {
          t = null;
        }
      }
      return t ? t(st, R) : R;
    };
  } else
    try {
      track = handTrack(side, o);
    } catch {
      track = null;
    }
  const q = (R) => ({ ...R, grip: Math.round(R.grip * 240) / 240 });
  const get = (st) => {
    const R = resolve(st, side, o),
      X = track ? track(st, R) : R;
    return X.mix ? { mix: [q(X.mix[0]), q(X.mix[1]), Math.round(X.mix[2] * 200) / 200] } : q(X);
  };
  const k1 = (R) => `${fitKey(R)}|${R.grip}`;
  const bar = barGlove(side, o, { solveGrip, xformOf, tp, ti, fixLen, THUMB, b2h, invP, G, resolve, poseMixed });
  const key = (st) => {
    const R = get(st);
    return R.mix ? `${k1(R.mix[0])}>${k1(R.mix[1])}|${R.mix[2]}` : k1(R);
  };
  const out = softMesh({
    name: `glove${side}${o.who ? '-' + o.who : ''}`,
    mesh,
    mats: ALL,
    key: bar ? (st) => key(st) + bar.key(st) : key,
    evaluate: (st, P) => {
      const { pose, S, push, roll } = bar ? bar.apply(st, get(st), poseMixed(get(st))) : poseMixed(get(st));
      evaluate(geo, pose, S, push, P);
      fitRoll(geo, P, roll);
      toBind(P, side);
    },
  });
  out.side = side;
  out.joint = 'hand' + side;
  out.frame = (kind) => gripFrame(side, kind);
  /*                                                                                            */
  out.check = (st) => {
    const R = resolve(st, side, o),
      { pose, S, push } = poseFor(R);
    if (!S) return null;
    const P = new Float32Array(rest.length),
      C = evaluate(geo, pose, S, push, P),
      gap = [1, 1, 1, 1, 1, 1];
    let pen = 0;
    for (let v = 0; v < geo.mesh.n; v++) {
      if (S.kind === 'flat' && geo.mesh.at.fr[v] === 0 && geo.mesh.at.o[v * 3] < 0.03) continue;
      const d = S.sdf([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]),
        f = geo.mesh.at.fr[v],
        k = f > 0 ? geo.rings[f - 1].d : 5;
      gap[k] = Math.min(gap[k], d);
      pen = Math.max(pen, -d);
    }
    const Q = new Float32Array(rest.length);
    evaluate(geo, pose, null, 0, Q);
    let raw = 0;
    for (let v = 0; v < geo.mesh.n; v++)
      if (!(S.kind === 'flat' && geo.mesh.at.fr[v] === 0 && geo.mesh.at.o[v * 3] < 0.03))
        raw = Math.max(raw, -S.sdf([Q[v * 3], Q[v * 3 + 1], Q[v * 3 + 2]]));
    return { pen, raw, gap, pose };
  };
  out.toBind = (p, w = 1) => h2b(p, side, w);
  return out;
}
