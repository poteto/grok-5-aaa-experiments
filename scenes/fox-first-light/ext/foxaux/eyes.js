import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  mix3,
  clamp,
  ss,
  gs,
  mir,
  perp,
  rot,
  rng,
  noise,
  g3,
  lum,
} from './v3.js';
import { makeFrame } from './frame.js';
import { makeOutline, rimWidth, makeMarks, NP } from './eyes-shape.js';
import { field, splat, plane, diffuse, blur, soften } from './eyes-field.js';
import { EYE as LOOK_EYE } from '../../modules/decorate/look/params.js';
import { dress, respread, settlePacked } from './eyes-fur.js';

const D = Math.PI / 180;

export const DEF = {
  open: 0.45,
  slant: 25,
  turn: 44,
  size: 0.25,
  liner: 1,
  iris: 1,
  gaze: 28,
  gazeUp: 0,
  cover: 0.64,
  globe: 0.58,
  irisR: 0.8,
  shift: 0.9,
  pupil: 0.16,
  pupilH: 0.36,
  sat: 1.0,
  hue: 0,
  glint: 1.0,
  shade: 1,
  sun: 0.4,
  amb: 1.0,
  cal: 0.6,
  probe: 1,
  wide: 1.08,
  limbus: 1,
  mirror: 0.6,
  sclera: 1,
  tilt: 2,
  lean: 0.5,
  share: 0.45,
  peakU: 0.44,
  peakL: 0.52,
  fullU: 0.95,
  taperU: 1.05,
  fullL: 1.15,
  taperL: 0.95,
  notch: 0.06,
  sag: 0.04,
  lid: 0.08,
  lidLow: 0.55,
  fold: 0.6,
  brow: 0.6,
  rimU: 0.075,
  rimL: 0.042,
  wing: 0.85,
  tear: 0.6,
  warm: 1,
  seat: 0.1,
  seatMax: 0.006,
  corners: 0.6,
  reach: 0.45,
  blend: 0.8,
  follow: 1,
  fur: 1,
  lash: 1,
  cross: 1,
  spread: 0.9,
  paint: 1,
  trim: 1,
  ring: 0.15,
  sock: 0.5,
  asym: 1,
  shader: 1,
};
export const VARIANTS = {
  a: {},
  b: { open: 0.43, slant: 27, size: 0.255, liner: 1.15, wing: 1.0, cover: 0.7, hue: 0.4, share: 0.4, cal: 0.5 },
};

const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};
const yawOf = (d) => Math.atan2(d[2], d[0]) / D,
  pitchOf = (d) => Math.asin(clamp(norm(d)[1], -1, 1)) / D;
const dirOf = (yaw, pitch) => [
  Math.cos(yaw * D) * Math.cos(pitch * D),
  Math.sin(pitch * D),
  Math.sin(yaw * D) * Math.cos(pitch * D),
];

export function settings(ctx) {
  const user = ctx.P.eyes || {},
    V = VARIANTS[user.look || ctx.P.variant] || {};
  return { ...DEF, ...V, ...user, _user: { ...V, ...user } };
}

function march(F, sdf, o, dir, a0 = 0.01, lim = 0.05) {
  let a = a0;
  for (let i = 0; i < 40; i++) {
    const q = F.toSkull([o[0] + dir[0] * a, o[1] + dir[1] * a, o[2] + dir[2] * a]);
    const s = sdf(q[0], q[1], q[2]) * F.mm;
    if (Math.abs(s) < 2e-5) return a;
    a -= clamp(s * 0.8, -0.01, 0.01);
    if (a > lim || a < -lim) return NaN;
  }
  return a;
}

function place(ctx, Q) {
  const A = ctx.A,
    E = A?.eye,
    F = A?.F || makeFrame(ctx.P.frame);
  const st = ctx.base.eyes.find((e) => e.center[2] > 0) || ctx.base.eyes[0];
  const R = (v) => (v ? [v[0], v[1], Math.abs(v[2])] : null);
  const c = E?.c ? R(E.c) : R(st.center);
  const tip = A?.nose?.tip || A?.nose?.c || ctx.spec.marks.nose;
  const U = Q._user,
    pick = (k, v, lo, hi, own = false) =>
      U[k] !== undefined || v == null || !isFinite(v) || !Q.follow
        ? Q[k]
        : mix(Q[k], clamp(v, lo, hi), own ? 0 : Q.follow);
  const view = F.dirRest([-Math.sin(25 * D), Math.cos(25 * D), 0]);
  let aTurn = null,
    aSlant = null,
    aSize = null,
    aGaze = null,
    aTilt = null;
  if (E?.axis) {
    const ax = norm(R(E.axis));
    aTurn = yawOf(ax);
    aTilt = pitchOf(ax);
  }
  const mid = E?.inner && E?.outer ? mix3(R(E.inner), R(E.outer), 0.5) : mad(c, dirOf(aTurn ?? Q.turn, 0), 0.006);
  const muzzle = Math.hypot(tip[0] - mid[0], tip[1] - mid[1]);
  if (E?.inner && E?.outer) {
    const t = sub(R(E.outer), R(E.inner));
    aSlant = Math.atan2(dot(t, view), Math.abs(t[2])) / D;
    aSize = len(t) / muzzle;
    if (aTurn == null) aTurn = Math.atan2(-t[0], t[2]) / D;
  }
  if (E?.gaze) aGaze = yawOf(R(E.gaze));
  const P = {
    F,
    c,
    muzzle,
    view,
    mid: E?.inner && E?.outer ? mid : null,
    from: E?.c ? 'anatomy' : 'stock',
    sdf: A?.skin && A?.F ? A.skin : null,
    turn: pick('turn', aTurn, 41, 47),
    slant: pick('slant', aSlant, 22, 27),
    size: pick('size', aSize, 0.25, 0.26),
    gaze: pick('gaze', aGaze, 26, 30),
    tilt: pick('tilt', aTilt, -4, 12),
    given: E ? { turn: aTurn, slant: aSlant, size: aSize, gaze: aGaze, tilt: aTilt, r: E.r } : null,
  };
  P.L = P.size * muzzle;
  P.r = P.L * Q.globe;
  if (E?.r && U.globe === undefined && Q.follow) P.r = mix(P.r, clamp(E.r, P.L * 0.57, P.L * 0.62), Q.follow);
  if (P.sdf && Q.lean > 0) {
    const { X, Y, Z } = frameOf(P.turn, P.tilt, 0),
      S = [];
    for (let i = -3; i <= 3; i++)
      for (let j = -2; j <= 2; j++) {
        const x = (i / 3) * 0.7 * P.L,
          y = (j / 2) * 0.45 * P.L,
          h = march(F, P.sdf, mad(mad(c, X, x), Y, y), Z);
        if (h === h) S.push([x, y, h, 1]);
      }
    if (S.length > 12) {
      const [, sx, sy] = plane(S),
        n = norm(mad(mad(Z, X, -sx), Y, -sy));
      P.skinTurn = yawOf(n);
      P.skinTilt = pitchOf(n);
      if (U.turn === undefined) P.turn = clamp(mix(P.turn, P.skinTurn, Q.lean), 40, 47);
      if (U.tilt === undefined) P.tilt = clamp(mix(P.tilt, P.skinTilt, Q.lean), -6, 12);
    }
  }
  return P;
}

function frameOf(turn, tilt, slant, view = [0, 1, 0]) {
  const Z = dirOf(turn, tilt),
    X0 = norm([-Math.sin(turn * D), 0, Math.cos(turn * D)]);
  let Y0 = norm(cross(Z, X0));
  if (Y0[1] < 0) Y0 = mul(Y0, -1);
  const at = (a) => norm(add(mul(X0, Math.cos(a)), mul(Y0, Math.sin(a))));
  let lo = -0.8,
    hi = 1.2;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2,
      X = at(m);
    if (Math.atan2(dot(X, view), X[2]) / D < slant) lo = m;
    else hi = m;
  }
  const X = at((lo + hi) / 2);
  let Y = norm(cross(Z, X));
  if (Y[1] < 0) Y = mul(Y, -1);
  return { X, Y, Z, roll: (lo + hi) / 2 / D };
}

function solve(ctx, Q, P, side, body) {
  const { X, Y, Z, roll } = frameOf(P.turn, P.tilt, P.slant + (side < 0 ? 1.0 * Q.asym : 0), P.view);
  const L = P.L,
    r = P.r,
    H = L * Q.open * (side < 0 ? 1 - 0.02 * Q.asym : 1);
  let c = P.c.slice();
  const toL = (p, o = c) => {
    const q = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    return [dot(q, X), dot(q, Y), dot(q, Z)];
  };
  const toW = (x, y, a) => [
    c[0] + X[0] * x + Y[0] * y + Z[0] * a,
    c[1] + X[1] * x + Y[1] * y + Z[1] * a,
    c[2] + X[2] * x + Y[2] * y + Z[2] * a,
  ];
  const dirW = (x, y, a) => [
    X[0] * x + Y[0] * y + Z[0] * a,
    X[1] * x + Y[1] * y + Z[1] * a,
    X[2] * x + Y[2] * y + Z[2] * a,
  ];
  const g0 = dirOf(P.gaze, P.tilt),
    gx = Math.atan2(dot(g0, X), dot(g0, Z));
  const ir = r * Q.irisR;
  const lim = Math.max(0.0005, 0.97 * r - L / 2) + 0.03 * L;
  const xc = clamp(Math.sin(gx) * r * Q.shift, -lim, lim);
  if (P.mid && Q.hold !== 0) {
    const q = toL(P.mid),
      k = Q.hold ?? 1;
    c = mad(mad(c, X, clamp(q[0] - xc, -0.004, 0.004) * k), Y, clamp(q[1], -0.003, 0.003) * k);
  }
  const O = makeOutline({
    L,
    H,
    xc,
    share: Q.share,
    peakU: Q.peakU,
    peakL: Q.peakL,
    fullU: Q.fullU,
    taperU: Q.taperU,
    fullL: Q.fullL,
    taperL: Q.taperL,
    notch: Q.notch,
    sag: Q.sag,
    liner: Q.liner,
    rimU: Q.rimU,
    rimL: Q.rimL,
    seed: side > 0 ? 1.7 : 1.7 + 4.3 * Q.asym,
  });
  const zc = r * 0.95,
    ix = Math.sin(gx) * zc * 0.8,
    iu = clamp(O.uOf(ix), -0.6, 0.6);
  const hid = Math.max(0, 2 * ir - (O.top(iu) - O.bot(iu))),
    iy = O.top(iu) + Q.cover * hid - ir;
  const gy = Math.asin(clamp(iy / zc, -0.5, 0.5)) + Q.gazeUp * D;
  const G = norm(dirW(Math.sin(gx) * Math.cos(gy), Math.sin(gy), Math.cos(gx) * Math.cos(gy)));
  const headUp = P.F.U || [0, 1, 0];
  const GU = perp(mix3([0, 1, 0], headUp, 0.5), G);
  const ball = (x, y, R = r) => {
    const q = R * R - x * x - y * y;
    return q > 0 ? Math.sqrt(q) : -1;
  };
  const edge0 = (x, y) => {
    const rho = Math.hypot(x, y),
      k = 0.72 * r;
    if (rho <= k) return Math.sqrt(r * r - rho * rho);
    const a0 = Math.sqrt(r * r - k * k),
      s = k / a0,
      e = 0.3 * r;
    return a0 - s * e * (1 - Math.exp(-(rho - k) / e));
  };
  const thU = Q.lid * L;
  const thick = (u, up) =>
    thU *
    mix(Q.lidLow, 1, up) *
    mix(1, 0.6, ss(0.6, 1.05, Math.abs(u))) *
    (1 + 0.15 * noise(u * 1.7, up * 2 + O.seed, 4.4));
  const half = L * 1.7,
    N = 80,
    M = 40;
  const raster = (pos) => {
    const Fh = field(half, N),
      cache = new Map();
    const get = (v) => {
      let q = cache.get(v);
      if (!q) cache.set(v, (q = toL(pos(v))));
      return q;
    };
    for (const t of body.tris) {
      const a = get(body.I[t]),
        b = get(body.I[t + 1]),
        d = get(body.I[t + 2]);
      if (Math.max(a[2], b[2], d[2]) < -2 * r || Math.min(a[2], b[2], d[2]) > 3.5 * r) continue;
      splat(Fh, a, b, d);
    }
    return Fh;
  };
  const S0 = raster(body.pos);
  const ext = Q.reach * L;
  const coarse = field(half, M),
    cD = new Float32Array(M * M),
    cU = new Float32Array(M * M),
    cP = new Float32Array(M * M),
    cX = new Float32Array(M * M),
    cY = new Float32Array(M * M),
    tmp = {};
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const o = j * M + i,
        n = O.near(coarse.cx(i), coarse.cx(j), tmp);
      cD[o] = n.d;
      cU[o] = n.cu;
      cP[o] = n.up;
      cX[o] = n.cx;
      cY[o] = n.cy;
    }
  const DF = new Float32Array(N * N),
    UF = new Float32Array(N * N),
    PF = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const o = j * N + i,
        x = S0.cx(i),
        y = S0.cx(j);
      DF[o] = coarse.at(x, y, cD);
      UF[o] = coarse.at(x, y, cU);
      PF[o] = coarse.at(x, y, cP);
    }
  const dAt = (x, y) => {
    const e = half - coarse.c;
    const ox = Math.max(0, Math.abs(x) - e),
      oy = Math.max(0, Math.abs(y) - e);
    return coarse.at(x, y, cD) + Math.hypot(ox, oy);
  };
  const reference = (S) => {
    const R = new Float32Array(N * N);
    if (P.sdf) {
      const C0 = new Float32Array(M * M),
        fix = new Uint8Array(M * M);
      let prev = 0.6 * r;
      for (let j = 0; j < M; j++)
        for (let i = 0; i < M; i++) {
          const o = j * M + i,
            h = march(P.F, P.sdf, toW(coarse.cx(i), coarse.cx(j), 0), Z, prev, 0.06);
          if (h === h) {
            C0[o] = prev = h;
            fix[o] = 1;
          } else prev = 0.6 * r;
        }
      diffuse(C0, fix, M, 60);
      const res = new Float32Array(N * N),
        fx = new Uint8Array(N * N);
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const o = j * N + i,
            h = S.H[o],
            f = coarse.at(S.cx(i), S.cx(j), C0);
          R[o] = f;
          if (h === h && DF[o] > 0.7 * L && Math.abs(h - f) < 0.006) {
            res[o] = h - f;
            fx[o] = 1;
          }
        }
      diffuse(res, fx, N, 60);
      for (let o = 0; o < N * N; o++) R[o] += res[o];
      return { R };
    }
    const smp = [];
    for (let j = 0; j < N; j += 2)
      for (let i = 0; i < N; i += 2) {
        const o = j * N + i,
          d = DF[o],
          h = S.H[o];
        if (h === h && d > 0.3 * L && d < 1.0 * L) smp.push([S.cx(i), S.cx(j), h, 1]);
      }
    if (smp.length < 20) return { R: R.fill(r * 0.75) };
    const [p0, p1, p2] = plane(smp),
      fit = (x, y) => p0 + p1 * x + p2 * y;
    const res = new Float32Array(N * N),
      fix = new Uint8Array(N * N);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const o = j * N + i,
          h = S.H[o],
          f = fit(S.cx(i), S.cx(j));
        if (h === h && DF[o] > 0.45 * L && h > f - 0.5 * L) {
          res[o] = h - f;
          fix[o] = 1;
        }
      }
    diffuse(res, fix, N, 120);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const o = j * N + i;
        R[o] = fit(S.cx(i), S.cx(j)) + res[o];
      }
    return { R };
  };
  const ref = reference(S0);
  const Ref = (x, y) => S0.at(x, y, ref.R);
  let want = 0,
    ws = 0;
  for (let k = 1; k < 12; k++) {
    const u = -1 + k / 6,
      x = O.xOf(u),
      w = 1 - 0.6 * Math.abs(u);
    for (const [y, up] of [
      [O.top(u), 1],
      [O.bot(u), 0],
    ]) {
      want += w * (Ref(x, y) + Q.seat * r - (edge0(x, y) + thick(u, up)));
      ws += w;
    }
  }
  want /= ws;
  const moved = clamp(want, -Q.seatMax, Q.seatMax) * (Q.seatK ?? 1);
  if (Math.abs(moved) > 1e-6) {
    c = mad(c, Z, moved);
    for (let o = 0; o < N * N; o++) {
      ref.R[o] -= moved;
      S0.H[o] -= moved;
    }
  }
  const rise = (sg) => {
    const x = O.xOf(sg);
    return clamp((Ref(x, 0) - (edge0(x, 0) + thick(sg, 0.5))) * Q.corners, 0, 0.2 * r);
  };
  const riseI = rise(-1),
    riseO = rise(1);
  const edgeA = (x, y) => {
    const u = O.uOf(x);
    return edge0(x, y) + (u < 0 ? riseI : riseO) * ss(0.25, 1.1, Math.abs(u));
  };
  const corr = new Float32Array(M * M);
  for (let o = 0; o < M * M; o++) {
    const x = cX[o],
      y = cY[o];
    corr[o] = edgeA(x, y) + thick(cU[o], cP[o]) - Ref(x, y);
  }
  const corrN = soften(corr, M, 2),
    corrF = soften(corr, M, 5);
  const form = (d, u, up) => {
    const along = 1 - ss(0.5, 1.1, Math.abs(u));
    const fold = Q.fold * L * up * along * (-0.018 * gs(d, 0.22 * L, 0.07 * L) + 0.01 * gs(d, 0.12 * L, 0.05 * L));
    const brow = Q.brow * L * 0.04 * up * gs(d, 0.45 * L, 0.22 * L) * gs(u, -0.1, 0.8);
    const under = Q.fold * L * (1 - up) * along * (-0.01 * gs(d, 0.24 * L, 0.1 * L));
    return fold + brow + under;
  };
  const DL = new Float32Array(N * N),
    span0 = Q.blend * L,
    maxSpan = 1.15 * L;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const o = j * N + i,
        x = S0.cx(i),
        y = S0.cx(j),
        d = Math.max(0, DF[o]),
        u = UF[o],
        up = PF[o];
      const kf = coarse.at(x, y, corrF),
        k = mix(coarse.at(x, y, corrN), kf, ss(0, 0.4 * L, d));
      const span = clamp(span0 + Math.abs(kf) * 1.2, span0, maxSpan);
      const w = 1 - ss(0, span, d);
      let t = ref.R[o] + k * w + form(d, u, up) * (1 - ss(0.8 * L, maxSpan, d));
      const th = thick(u, up),
        b = ball(x, y, r + th * 0.75);
      if (b > 0) t = smax(t, b - 0.004 * ss(0.75 * r, r + th, Math.hypot(x, y)), 0.003);
      DL[o] = (t - ref.R[o]) * (1 - ss(half * 0.75, half * 0.95, Math.max(Math.abs(x), Math.abs(y))));
    }
  const DS = blur(DL, N, 3),
    TS = new Float32Array(N * N);
  for (let o = 0; o < N * N; o++) TS[o] = ref.R[o] + DS[o];
  const T = (x, y) => S0.at(x, y, TS);
  return {
    side,
    Q,
    P,
    X,
    Y,
    Z,
    roll,
    c,
    r,
    L,
    H,
    O,
    G,
    GU,
    ir,
    gx,
    gy,
    ix,
    iy,
    toL: (p) => toL(p),
    toW,
    dirW,
    ball,
    edgeA,
    thick,
    S0,
    ref,
    TS,
    DS,
    DF,
    T,
    dAt,
    ext,
    moved,
    want,
    raster,
    coarse,
    cD,
    cU,
    cP,
    maxSpan,
  };
}

const NS = 64,
  NR = 13;
function lidGrid(E) {
  const { O, L, r, Q } = E;
  const cols = [];
  for (let j = 0; j < NS; j++) {
    const upper = j < NS / 2,
      f = (j % (NS / 2)) / (NS / 2);
    const s = 0.5 - 0.5 * Math.cos(Math.PI * f),
      sm = mix(f, s, 0.5);
    const u = upper ? 1 - 2 * sm : -1 + 2 * sm;
    const x = O.xOf(u),
      y = upper ? O.top(u) : O.bot(u);
    const up = ss(-0.25, 0.25, Math.sin((2 * Math.PI * j) / NS));
    cols.push({ j, u, x, y, upper, up, a: E.edgeA(x, y), th: E.thick(u, up), w: rimWidth(O, u, up) });
  }
  for (let j = 0; j < NS; j++) {
    const p = cols[(j + NS - 2) % NS],
      q = cols[(j + 2) % NS],
      c = cols[j];
    let nx = q.y - p.y,
      ny = -(q.x - p.x);
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const ang = (2 * Math.PI * j) / NS,
      fx = Math.cos(ang),
      fy = Math.sin(ang);
    let mx = nx * 0.6 + fx * 0.4,
      my = ny * 0.6 + fy * 0.4;
    const ml = Math.hypot(mx, my);
    c.nx = mx / ml;
    c.ny = my / ml;
    c.fx = fx;
    c.fy = fy;
  }
  const close = (u) => mix(O.bot(u), O.top(u), 0.3);
  for (const c of cols) {
    const ext = E.ext * mix(1, 0.8, ss(0.6, 1, Math.abs(c.u)));
    const w = c.w,
      th = c.th;
    const ox = O.xc + c.fx * (O.hw + ext * 0.85),
      oy = c.fy * (O.H * 0.5 + ext);
    const wc = Math.max(w, th * 0.5),
      offs = [-0.0003, 0, 0.3 * wc, 0.65 * wc, wc, wc + 0.0006];
    const rows = [];
    const crest = c.a + th;
    for (let i = 0; i < NR; i++) {
      let x,
        y,
        a,
        g = 0;
      if (i < 6) {
        x = c.x + c.nx * offs[i];
        y = c.y + c.ny * offs[i];
      } else {
        g = (i - 5) / (NR - 6);
        const gg = Math.pow(g, 1.15),
          b = rows[5];
        const sx = c.x + c.nx * (offs[5] + gg * ext),
          sy = c.y + c.ny * (offs[5] + gg * ext);
        x = mix(sx, mix(b.x, ox, gg), ss(0, 0.8, g));
        y = mix(sy, mix(b.y, oy, gg), ss(0, 0.8, g));
      }
      rows.push({ x, y, a: 0, g, i });
    }
    const b0 = E.ball(c.x, c.y);
    rows[0].a = (b0 > 0 ? Math.min(b0, c.a) : c.a) - 0.0007;
    rows[1].a = c.a + 0.00005;
    rows[2].a = c.a + th * 0.6;
    rows[3].a = crest;
    const t5 = E.T(rows[5].x, rows[5].y);
    rows[4].a = mix(crest, t5, 0.4);
    rows[5].a = mix(crest, t5, 0.6);
    const lift = rows[5].a - t5;
    for (let i = 6; i < NR; i++) {
      const q = rows[i];
      q.a = E.T(q.x, q.y) + lift * (1 - ss(0, 0.6, q.g));
      const b = E.ball(q.x, q.y, r + 0.0006);
      if (b > 0) q.a = smax(q.a, b, 0.0008);
    }
    const yc = close(c.u),
      hgt = O.top(c.u) - O.bot(c.u);
    const over = (c.upper ? -1 : 1) * Math.min(0.0004, 0.08 * hgt);
    const dy = yc + over - c.y,
      da = E.edgeA(c.x, yc) - c.a;
    for (let i = 0; i < NR; i++) {
      const q = rows[i];
      const k = i <= 5 ? 1 : 1 - ss(0, c.upper ? 0.95 : 0.75, q.g);
      const kk = i === 5 ? 0.97 : k;
      let y2 = q.y + dy * kk,
        a2 = q.a + da * kk;
      if (i >= 1) {
        const b = E.ball(q.x, y2, r + (i === 1 ? 0.0002 : Math.min(th, 0.0004 + 0.0003 * i) + 0.0003));
        if (b > 0 && kk > 0) a2 = Math.max(a2, mix(a2, Math.max(a2, b), Math.min(1, kk * 3)));
      }
      if (c.upper && i <= 3) a2 += 0.0003 * kk;
      q.by = y2 - q.y;
      q.ba = a2 - q.a;
    }
    c.rows = rows;
  }
  for (let it = 0; it < 6; it++)
    for (let i = 2; i < NR; i++) {
      const o = cols.map((c) => c.rows[i].a);
      for (let j = 0; j < NS; j++)
        cols[j].rows[i].a = 0.25 * o[(j + NS - 1) % NS] + 0.5 * o[j] + 0.25 * o[(j + 1) % NS];
    }
  return cols;
}

function trisOf(I, r) {
  const t = [];
  for (let i = 0; i < I.length; i += 3) if (I[i] >= r.i0 && I[i] < r.i1) t.push(i);
  return t;
}
function writeTris(I, slots, list) {
  if (list.length / 3 > slots.length) throw new Error(`eyes: ${list.length / 3} triangles for ${slots.length} slots`);
  slots.forEach((t, k) => {
    const s = 3 * k < list.length ? 3 * k : 0;
    I[t] = list[s];
    I[t + 1] = list[s + 1];
    I[t + 2] = list[s + 2];
  });
}

export const DARK = [0.022, 0.016, 0.014];

export function build(ctx) {
  const Q = settings(ctx),
    { m, spec } = ctx,
    I = m.index;
  const P = place(ctx, Q);
  const eyes = [];
  const nb = ctx.range(0)[0]?.i1 ?? ctx.n;
  for (const side of [1, -1]) {
    const rg = ctx.range(1, side)[0],
      rl = ctx.range(2, side)[0],
      rc = ctx.range(6, side)[0];
    if (!rg || !rl) throw new Error('eyes: stock eye parts missing');
    const pos = (v) => [m.pos[3 * v], m.pos[3 * v + 1], m.pos[3 * v + 2] * side];
    const put = (A, v, p) => {
      A[3 * v] = p[0];
      A[3 * v + 1] = p[1];
      A[3 * v + 2] = p[2] * side;
    };
    const near = [],
      inN = new Uint8Array(ctx.n),
      R0 = 0.06;
    for (let v = 0; v < ctx.n; v++) {
      if (ctx.part[v]) continue;
      const p = pos(v);
      if (p[2] < -0.004) continue;
      if (Math.abs(p[0] - P.c[0]) < R0 && dist(p, P.c) < R0) {
        near.push(v);
        inN[v] = 1;
      }
    }
    const tris = [];
    for (let t = 0; t < I.length; t += 3) if (inN[I[t]] || inN[I[t + 1]] || inN[I[t + 2]]) tris.push(t);
    const E = solve(ctx, Q, P, side, { pos, tris, I });
    Object.assign(E, { rg, rl, rc, pos, put, near, tris, inN });
    const flat = untangle(ctx, E);
    const N = E.S0.n,
      half = E.S0.half,
      touched = [];
    const before = new Map();
    for (const v of near) {
      const p = pos(v),
        fl = flat.get(v);
      let [x, y, a] = E.toL(p);
      if (fl) {
        x = fl[0];
        y = fl[1];
      }
      if (Math.abs(x) > half * 0.98 || Math.abs(y) > half * 0.98) continue;
      const R = E.S0.at(x, y, E.ref.R),
        d = E.dAt(x, y);
      if (d > E.maxSpan + 0.1 * E.L) continue;
      const fade = (1 - ss(half * 0.75, half * 0.95, Math.max(Math.abs(x), Math.abs(y)))) * ss(0.002, 0.008, p[2]);
      const deep =
        1 -
        ss(mix(2.2 * E.r, 0.006, ss(0.4 * E.L, 0.9 * E.L, d)), mix(3 * E.r, 0.012, ss(0.4 * E.L, 0.9 * E.L, d)), R - a);
      const k = deep * fade;
      if (k <= 0.001) continue;
      const abs = Math.max(fl ? fl[2] : 0, 1 - ss(E.ext * 0.9, Math.max(E.ext * 1.6, 0.9 * E.L), d));
      let t = mix(a + E.S0.at(x, y, E.DS), E.T(x, y), abs);
      const under = 1 - ss(E.ext * 0.4, E.ext * 0.75, d);
      const hole = 1 - ss(-0.05 * E.L, 0.15 * E.L, d);
      t -= 0.001 * under;
      if (hole > 0) t = mix(t, Math.min(t, E.edgeA(x, y) - 0.003), hole);
      const a2 = mix(a, t, k);
      if (Math.abs(a2 - a) < 2e-6 && !fl) continue;
      before.set(v, p);
      put(m.pos, v, E.toW(x, y, a2));
      touched.push([v, k * (1 - ss(0.7 * E.maxSpan, E.maxSpan, d)), d]);
    }
    E.touched = touched;
    E.before = before;
    relax(ctx, E);
    eyes.push(E);
  }
  bodyNormals(ctx, eyes);
  for (const E of eyes) {
    E.S1 = E.raster(E.pos);
    fillHoles(E.S1, E.TS);
    E.cols = lidGrid(E);
    for (const c of E.cols)
      for (let i = 8; i < NR; i++) {
        const q = c.rows[i],
          s = E.S1.at(q.x, q.y);
        const k = ss(0.45, 0.85, q.g);
        q.a = mix(q.a, s + 0.00012, k);
        if (i === NR - 1) q.a = s - 0.0006;
      }
    buildGlobe(ctx, E);
    buildLid(ctx, E);
    buildCorners(ctx, E);
  }
  const pig = pigment(Q);
  spec.eyes = spec.eyes.map((e) => {
    const E = eyes.find((q) => q.side === (e.center[2] >= 0 ? 1 : -1)),
      M = (v) => mir(v, E.side),
      O = E.O;
    const ax = norm(E.dirW(O.xc, 0, E.r * 0.9)),
      tg = perp(E.X, ax);
    const hw = Math.atan2(O.hw, Math.max(E.edgeA(O.xc + O.hw, 0), 0.5 * E.r));
    const lat = (y) => Math.asin(clamp(y / E.r, -0.95, 0.95));
    return {
      ...e,
      center: M(E.c),
      radius: E.r,
      gaze: M(E.G),
      up: M(E.GU),
      irisR: E.ir,
      depth: E.r * 0.27,
      bulge: E.r * 0.07,
      pupil: [E.ir * Q.pupil, E.ir * Q.pupilH],
      iris: pig.inner,
      irisOuter: pig.outer,
      tangent: M(tg),
      open: { axis: M(ax), halfW: hw, up: lat(O.tMax) * (Q.shadeOpen ?? 1), down: lat(O.bMax) * 1.15 },
    };
  });
  if (LOOK_EYE)
    Object.assign(LOOK_EYE, {
      size: 0,
      sink: 0,
      lidUp: 0,
      lidDown: 0,
      taper: 0,
      pupil: 0,
      iris: 0,
      gain: 1,
      hue: [1, 1, 1],
    });
  for (const E of eyes) {
    const down = [dot([0, -1, 0], E.X), dot([0, -1, 0], E.Y)],
      fwd = [dot([1, 0, 0], E.X), dot([1, 0, 0], E.Y)];
    const ang = (d) => {
      const w = P.F.dirRest(d);
      return Math.atan2(dot(w, E.Y), dot(w, E.X));
    };
    const sgn = down[1] < 0 ? -1 : 1;
    const tdir = ang([0.6, -0.8, 0.05]),
      wdir = Q.wingDir != null ? Q.wingDir * sgn : ang([-0.45, -0.12, 0.88]);
    const wend = ang([-0.5, -0.55, 0.65]),
      bend = Q.wingBend != null ? Q.wingBend * sgn : clamp(wend - wdir, -1.1, 1.1);
    E.marks = makeMarks(
      E.O,
      { dir: wdir, len: Q.wing, bend, k: 1, w: Q.wingW ?? 1 },
      { dir: tdir, len: Q.tear, bend: 0.25 * -sgn, k: 0.75, w: Q.tearW ?? 1 },
    );
    E.down = down;
    E.fwd = fwd;
  }
  const shape = makeShape(ctx, eyes, Q);
  ctx.eyeShape = shape;
  if (ctx.A) ctx.A.eyeShape = shape;
  ctx._eyes = { eyes, Q, shape };
  respread(ctx, eyes, Q);
  dress(ctx, eyes, Q, false);
  const E = eyes[0],
    r3 = (v) => +v.toFixed(3);
  const tv = sub(shape.outer, shape.inner);
  ctx.fx.info.eyes = {
    from: P.from,
    len: r3(E.L * 1000),
    h: r3(E.H * 1000),
    r: r3(E.r * 1000),
    muzzle: r3(P.muzzle * 1000),
    size: r3(P.size),
    open: r3(E.H / E.L),
    turn: r3(P.turn),
    tilt: r3(P.tilt),
    slant: r3(Math.atan2(dot(tv, P.view), tv[2]) / D),
    slantLevel: r3(Math.atan2(tv[1], tv[2]) / D),
    front: r3(Math.hypot(dot(tv, P.view), tv[2]) / (shape.inner[2] + shape.outer[2])),
    roll: r3(E.roll),
    gaze: r3(yawOf(E.G)),
    gazePitch: r3(pitchOf(E.G)),
    seat: r3(E.moved * 1000),
    want: r3(E.want * 1000),
    given: P.given && Object.fromEntries(Object.entries(P.given).map(([k, v]) => [k, v == null ? null : r3(v)])),
  };
  ctx.fx.eyesLive = {
    sat: Q.sat,
    glint: Q.glint,
    ring: Q.ring,
    sock: Q.sock,
    shade: Q.shade,
    shader: Q.shader,
    gain: Q.gain ?? 1,
    hostTear: Q.hostTear ?? 0.3,
    eyes: spec.eyes.map((e) => {
      const q = eyes.find((q) => q.side === (e.center[2] >= 0 ? 1 : -1));
      return { bone: e.bone, c: mir(q.c, q.side) };
    }),
    sh: Q.shader ? profile(E, Q) : null,
  };
  let piv = spec.eyes.map((e) => ({
    bone: e.bone,
    c: e.center,
    ...(Q.eyeGain != null ? { gain: Q.eyeGain } : {}),
    ...(Q.eyeMax ? { max: Q.eyeMax } : {}),
  }));
  const plainEyes = () =>
    Object.defineProperty(ctx.fx, 'eyes', { value: piv, writable: true, enumerable: true, configurable: true });
  Object.defineProperty(ctx.fx, 'eyes', {
    enumerable: true,
    configurable: true,
    get: () => piv,
    set: (v) => {
      piv = v;
      plainEyes();
      try {
        if (!shape.settled) shape.settle();
      } catch (e) {
        (ctx.fx.info.err ||= []).push('eyes.settle: ' + (e?.stack || e));
      }
    },
  });
  ctx._eyes.release = plainEyes;
}

function pigment(Q) {
  const k = typeof Q.iris === 'number' ? Q.iris : 1;
  const base = Array.isArray(Q.iris) ? Q.iris : [0.5, 0.23 * (1 - 0.25 * Q.hue), 0.012];
  const inner = base.map((v) => v * k);
  return { inner, outer: [inner[0] * 0.5, inner[1] * 0.36, inner[2] * 0.5] };
}

function profile(E, Q) {
  const O = E.O,
    top = [],
    bot = [];
  for (let i = 0; i <= 12; i++) {
    const u = -1 + i / 6;
    top.push(O.top(u) / E.r);
    bot.push(O.bot(u) / E.r);
  }
  return {
    probe: Q.probe,
    cal: Q.cal,
    lightHue: Q.lightHue ?? 0.3,
    far: Q.far ?? 1.25,
    spec: Q.spec ?? 1,
    wedge: Q.wedge ?? 1,
    X: E.X,
    Y: E.Y,
    xc: O.xc / E.r,
    hw: O.hw / E.r,
    H: E.H / E.r,
    top,
    bot,
    shade: clamp(Q.shade, 0, 1.4),
    sun: Q.sun,
    amb: Q.amb,
    wide: Q.wide,
    limbus: clamp(Q.limbus, 0, 2),
    mirror: Q.mirror,
    sclera: Q.sclera,
    glintUp: Q.glintUp ?? 0.7,
    glintSide: Q.glintSide ?? 0.16,
    glintSize: Q.glintSize ?? 1,
    glintNear: Q.glintNear ?? 0.5,
  };
}

function untangle(ctx, E) {
  const adj = ctx.getAdj(),
    out = new Map(),
    R = (E.Q.untangle ?? 1.0) * E.L;
  if (R <= 0) return out;
  const idx = new Map(),
    vs = [],
    X = [],
    Y = [],
    W = [];
  const addV = (v, w) => {
    const [x, y] = E.toL(E.pos(v));
    idx.set(v, vs.length);
    vs.push(v);
    X.push(x);
    Y.push(y);
    W.push(w);
    return vs.length - 1;
  };
  for (const v of E.near) {
    const p = E.pos(v),
      [x, y, a] = E.toL(p),
      d = E.dAt(x, y);
    if (d > R || p[2] < 0.008 || E.S0.at(x, y, E.ref.R) - a > 2.5 * E.r) continue;
    addV(v, (1 - ss(R * 0.55, R, d)) * ss(0.008, 0.014, p[2]));
  }
  const n = vs.length,
    nb = [];
  for (let i = 0; i < n; i++) {
    const v = vs[i],
      l = [];
    for (let e = adj.off[v]; e < adj.off[v + 1]; e++) {
      const w = adj.A[e];
      l.push(idx.has(w) ? idx.get(w) : addV(w, 0));
    }
    nb.push(l);
  }
  const X0 = X.slice(),
    Y0 = Y.slice();
  for (let it = 0; it < 150; it++)
    for (let i = 0; i < n; i++) {
      const l = nb[i];
      if (!l.length) continue;
      let sx = 0,
        sy = 0;
      for (const k of l) {
        sx += X[k];
        sy += Y[k];
      }
      const w = 0.9 * W[i];
      X[i] += (sx / l.length - X[i]) * w;
      Y[i] += (sy / l.length - Y[i]) * w;
    }
  for (let i = 0; i < n; i++) out.set(vs[i], [mix(X0[i], X[i], 1), mix(Y0[i], Y[i], 1), W[i]]);
  return out;
}

function relax(ctx, E) {
  const { m } = ctx,
    adj = ctx.getAdj(),
    set = new Map(E.touched.map((t) => [t[0], t]));
  for (let it = 0; it < 6; it++) {
    const nx = [];
    for (const [v, k, d] of E.touched) {
      if (d > E.ext * 0.7) continue;
      const s = [0, 0, 0];
      let n = 0;
      for (let e = adj.off[v]; e < adj.off[v + 1]; e++) {
        const w = adj.A[e];
        for (let c = 0; c < 3; c++) s[c] += m.pos[3 * w + c];
        n++;
      }
      if (n) nx.push([v, s.map((q, c) => mix(m.pos[3 * v + c], q / n, 0.5))]);
    }
    for (const [v, p] of nx) m.pos.set(p, 3 * v);
  }
}

function bodyNormals(ctx, eyes) {
  const { m } = ctx,
    I = m.index,
    acc = new Map();
  const all = new Map();
  for (const E of eyes) for (const [v, k] of E.touched) all.set(v, Math.max(k, all.get(v) || 0));
  const adj = ctx.getAdj(),
    zone = new Map(all);
  for (const v of all.keys())
    for (let e = adj.off[v]; e < adj.off[v + 1]; e++) if (!zone.has(adj.A[e])) zone.set(adj.A[e], 0.3);
  for (const v of zone.keys()) acc.set(v, [0, 0, 0]);
  const seen = new Set();
  for (const E of eyes)
    for (const t of E.tris) {
      if (seen.has(t)) continue;
      seen.add(t);
      const a = g3(m.pos, I[t]),
        b = g3(m.pos, I[t + 1]),
        c = g3(m.pos, I[t + 2]),
        n = cross(sub(b, a), sub(c, a));
      for (let k = 0; k < 3; k++) {
        const s = acc.get(I[t + k]);
        if (s) {
          s[0] += n[0];
          s[1] += n[1];
          s[2] += n[2];
        }
      }
    }
  let sg = 0;
  for (const [v, n] of acc) sg += dot(n, g3(m.nrm, v));
  sg = sg < 0 ? -1 : 1;
  for (const [v, n] of acc) {
    if (len(n) < 1e-14) continue;
    m.nrm.set(norm(mix3(g3(m.nrm, v), mul(norm(n), sg), clamp(zone.get(v) * 1.5))), 3 * v);
  }
}

function fillHoles(F, fb) {
  for (let o = 0; o < F.H.length; o++) if (!(F.H[o] === F.H[o])) F.H[o] = fb[o];
}

function bodyIndex(ctx, E) {
  const cell = 0.003,
    G = new Map(),
    key = (i, j) => i * 1000 + j;
  for (const v of E.near) {
    const [x, y, a] = E.toL(E.pos(v));
    if (a < E.S1.at(x, y) - 0.004) continue;
    const k = key(Math.floor(x / cell), Math.floor(y / cell));
    let l = G.get(k);
    if (!l) G.set(k, (l = []));
    l.push([v, x, y]);
  }
  return (x, y, rad = 0.004) => {
    const out = [],
      R = Math.ceil(rad / cell),
      ci = Math.floor(x / cell),
      cj = Math.floor(y / cell);
    for (let i = -R; i <= R; i++)
      for (let j = -R; j <= R; j++)
        for (const q of G.get(key(ci + i, cj + j)) || []) {
          const d = Math.hypot(q[1] - x, q[2] - y);
          if (d < rad) out.push([q[0], 1 - d / rad + 0.05]);
        }
    return out;
  };
}

function setVert(ctx, E, v, p, n, col, mat, comb, blink, bone) {
  const m = ctx.m;
  E.put(m.pos, v, p);
  E.put(m.nrm, v, n);
  m.color.set(col, 3 * v);
  m.mat.set(mat, 4 * v);
  E.put(m.comb, v, comb);
  E.put(m.blink, v, blink);
  if (bone != null) {
    m.boneIdx.set([bone, 0, 0, 0], 4 * v);
    m.boneW.set([1, 0, 0, 0], 4 * v);
  }
  if (m.breathe) m.breathe[v] = 0;
}

function orient(ctx, list, outward) {
  const P = ctx.m.pos;
  let s = 0;
  for (let t = 0; t < list.length; t += 3) {
    const a = g3(P, list[t]),
      b = g3(P, list[t + 1]),
      c = g3(P, list[t + 2]);
    s += dot(cross(sub(b, a), sub(c, a)), outward(a));
  }
  if (s < 0) for (let t = 0; t < list.length; t += 3) [list[t + 1], list[t + 2]] = [list[t + 2], list[t + 1]];
  return list;
}

function buildGlobe(ctx, E) {
  const { rg } = E,
    nv = rg.i1 - rg.i0,
    slots = trisOf(ctx.m.index, rg);
  const bone = ctx.spec.eyes.find((e) => (e.center[2] >= 0 ? 1 : -1) === E.side).bone;
  const seg = 32,
    rings = Math.min(Math.floor((nv - 1) / seg), Math.floor((slots.length + seg) / (2 * seg)));
  const list = [];
  setVert(ctx, E, rg.i0, E.toW(0, 0, E.r), E.Z, [0.2, 0.1, 0.05], [3, 1, 0, 1], E.X, [0, 0, 0], bone);
  const id = (i, j) => rg.i0 + 1 + i * seg + (j % seg);
  for (let i = 0; i < rings; i++) {
    const th = Math.PI * 0.72 * Math.pow((i + 1) / rings, 1.25);
    for (let j = 0; j < seg; j++) {
      const ph = (2 * Math.PI * j) / seg,
        d = E.dirW(Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th));
      setVert(ctx, E, id(i, j), mad(E.c, d, E.r), d, [0.2, 0.1, 0.05], [3, 1, 0, 1], E.X, [0, 0, 0], bone);
    }
  }
  for (let v = rg.i0 + 1 + rings * seg; v < rg.i1; v++)
    setVert(ctx, E, v, E.toW(0, 0, E.r), E.Z, [0.2, 0.1, 0.05], [3, 1, 0, 1], E.X, [0, 0, 0], bone);
  for (let j = 0; j < seg; j++) list.push(rg.i0, id(0, j), id(0, j + 1));
  for (let i = 0; i < rings - 1; i++)
    for (let j = 0; j < seg; j++)
      list.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
  const cw = mir(E.c, E.side);
  writeTris(
    ctx.m.index,
    slots,
    orient(ctx, list, (p) => sub(p, cw)),
  );
}

function buildLid(ctx, E) {
  const { rl, cols, Q } = E,
    m = ctx.m,
    slots = trisOf(m.index, rl);
  if (rl.i1 - rl.i0 < NS * NR) throw new Error('eyes: lid patch too small');
  const id = (i, j) => rl.i0 + i * NS + ((j + NS) % NS);
  const W = (i, j) => {
    const q = cols[(j + NS) % NS].rows[clamp(i, 0, NR - 1)];
    return E.toW(q.x, q.y, q.a);
  };
  const look = (E.look = bodyIndex(ctx, E));
  const hb = ctx.BI?.head ?? 8;
  E.lidInfo = [];
  for (let j = 0; j < NS; j++)
    for (let i = 0; i < NR; i++) {
      const c = cols[j],
        q = c.rows[i],
        v = id(i, j),
        p = W(i, j);
      let n = norm(cross(sub(W(i, j + 1), W(i, j - 1)), sub(W(Math.min(i + 1, NR - 2), j), W(Math.max(i - 1, 0), j))));
      if (i >= NR - 2) n = norm(cross(sub(W(NR - 2, j + 1), W(NR - 2, j - 1)), sub(W(NR - 2, j), W(NR - 4, j))));
      const out = norm(add(sub(p, E.c), mul(E.Z, E.r)));
      if (dot(n, i === 0 ? E.dirW(-c.nx, -c.ny, 0.3) : out) < 0) n = mul(n, -1);
      let nb = look(q.x, q.y, 0.004);
      if (!nb.length) nb = look(q.x, q.y, 0.01);
      const bc = [0, 0, 0],
        bn = [0, 0, 0],
        bk = [0, 0, 0];
      let ws = 0,
        ao = 0,
        ch = 0,
        best = -1,
        bw = 0;
      for (const [b, w] of nb) {
        for (let k = 0; k < 3; k++) {
          bc[k] += m.color[3 * b + k] * w;
          bn[k] += m.nrm[3 * b + k] * w * (k === 2 ? E.side : 1);
          bk[k] += m.comb[3 * b + k] * w * (k === 2 ? E.side : 1);
        }
        ao += m.mat[4 * b + 1] * w;
        ch += m.mat[4 * b + 2] * w;
        ws += w;
        if (w > bw) {
          bw = w;
          best = b;
        }
      }
      if (ws > 0) {
        for (let k = 0; k < 3; k++) bc[k] /= ws;
        ao /= ws;
        ch /= ws;
      } else {
        bc.splice(0, 3, 0.25, 0.12, 0.05);
        ao = 0.55;
        ch = 0.002;
      }
      if (ws > 0 && i >= 6) n = norm(mix3(n, norm(bn), ss(0.4, 0.9, q.g)));
      const comb = ws > 0 ? norm(mix3(E.dirW(1, 0.3 * (c.up - 0.5), 0), norm(bk), ss(0, 0.6, q.g))) : E.X;
      const blink = E.dirW(0, q.by, q.ba);
      let mat, col;
      if (i <= 4) {
        mat = [2, [0.4, 0.5, 0.75, 0.9, 0.9][i], 0, [0.6, 0.7, 0.35, 0.12, 0.05][i]];
        col = i === 4 ? mul(DARK, 1.3) : DARK;
      } else {
        mat = [0, mix(ao * 0.85, ao, ss(0, 0.5, q.g)), Math.max(ch, 0.001), 0];
        col = bc;
      }
      setVert(ctx, E, v, p, n, col, mat, comb, blink, hb);
      if (best >= 0 && i >= 6) {
        for (let k = 0; k < 4; k++) {
          m.boneIdx[4 * v + k] = m.boneIdx[4 * best + k];
          m.boneW[4 * v + k] = m.boneW[4 * best + k];
        }
      }
      E.lidInfo.push({ v, i, j, x: q.x, y: q.y, g: q.g, nb });
    }
  for (let v = rl.i0 + NS * NR; v < rl.i1; v++) {
    const s = rl.i0;
    for (const [A, k] of [
      [m.pos, 3],
      [m.nrm, 3],
      [m.color, 3],
      [m.comb, 3],
      [m.blink, 3],
      [m.mat, 4],
      [m.boneIdx, 4],
      [m.boneW, 4],
    ])
      A.copyWithin(v * k, s * k, s * k + k);
  }
  const list = [];
  E.lidTris = [];
  for (let i = 0; i < NR - 1; i++)
    for (let j = 0; j < NS; j++) {
      const a = id(i, j),
        b = id(i, j + 1),
        c = id(i + 1, j + 1),
        d = id(i + 1, j);
      E.lidTris.push({ t: slots[list.length / 3] / 3, i, j }, { t: slots[list.length / 3 + 1] / 3, i, j });
      list.push(a, d, c, a, c, b);
    }
  writeTris(
    m.index,
    slots,
    orient(ctx, list, () => mir(E.Z, E.side)),
  );
}

function buildCorners(ctx, E) {
  const { rc, O } = E;
  if (!rc) return;
  const m = ctx.m,
    slots = trisOf(m.index, rc),
    nv = rc.i1 - rc.i0,
    hb = ctx.BI?.head ?? 8;
  const per = Math.floor(nv / 2),
    K = 3,
    S = Math.min(Math.floor(per / K), Math.floor(slots.length / 8) + 1);
  const list = [];
  let base = rc.i0;
  for (const sg of [-1, 1]) {
    const span = sg < 0 ? 0.7 : 0.6;
    for (let s = 0; s < S; s++) {
      const f = s / (S - 1),
        u = sg * (1.03 - span * f),
        uc = clamp(u, -1, 1),
        x = O.xOf(u);
      const t = O.top(uc) + 0.0008,
        b = O.bot(uc) - 0.0008;
      for (let k = 0; k < K; k++) {
        const y = mix(b, t, k / (K - 1)),
          bl = E.ball(x, y),
          e = E.edgeA(x, y);
        const top = Math.max(e - 0.0004, bl + 0.0001),
          under = bl > 0 ? bl - 0.0015 : top - 0.001,
          a = mix(top, Math.min(top, under), ss(0.15, 0.6, f) * ss(0.1 * E.r, 0.4 * E.r, bl)) + (k === 1 ? 0.0001 : 0);
        const n = norm(E.dirW(x * 0.5, y * 0.5, E.r));
        const yc = mix(O.bot(uc), O.top(uc), 0.3);
        setVert(
          ctx,
          E,
          base + s * K + k,
          E.toW(x, y, a),
          n,
          sg < 0 ? [0.06, 0.032, 0.028] : [0.045, 0.028, 0.024],
          [6, 0.5, 0, 1],
          E.X,
          E.dirW(0, (yc - y) * 0.8, -0.0015),
          hb,
        );
      }
    }
    for (let s = 0; s < S - 1; s++)
      for (let k = 0; k < K - 1; k++) {
        const a = base + s * K + k;
        list.push(a, a + K, a + K + 1, a, a + K + 1, a + 1);
      }
    base += S * K;
  }
  for (let v = base; v < rc.i1; v++)
    for (const [A, k] of [
      [m.pos, 3],
      [m.nrm, 3],
      [m.color, 3],
      [m.comb, 3],
      [m.blink, 3],
      [m.mat, 4],
      [m.boneIdx, 4],
      [m.boneW, 4],
    ])
      A.copyWithin(v * k, rc.i0 * k, rc.i0 * k + k);
  writeTris(
    m.index,
    slots,
    orient(ctx, list, () => mir(E.Z, E.side)),
  );
}

function makeShape(ctx, eyes, Q) {
  const of = (p) => eyes[p[2] >= 0 ? 0 : 1];
  const loc = (E, p) => E.toL([p[0], p[1], p[2] * E.side]);
  const FAR = 0.08,
    tmp = {};
  const far = (E, q) => Math.hypot(q[0], q[1]) > FAR || q[2] < -0.03;
  const S = {
    eyes: eyes.map((E) => ({
      side: E.side,
      c: mir(E.c, E.side),
      r: E.r,
      axis: mir(E.Z, E.side),
      tangent: mir(E.X, E.side),
      up: mir(E.Y, E.side),
      gaze: mir(E.G, E.side),
      length: E.L,
      height: E.H,
      inner: mir(E.toW(E.O.xOf(-1), 0, E.edgeA(E.O.xOf(-1), 0)), E.side),
      outer: mir(E.toW(E.O.xOf(1), 0, E.edgeA(E.O.xOf(1), 0)), E.side),
      outline: E.O.poly.filter((_, i) => i % 3 === 0).map(([x, y]) => mir(E.toW(x, y, E.edgeA(x, y)), E.side)),
      reach: E.ext,
    })),
    dist(p) {
      const E = of(p),
        q = loc(E, p);
      if (far(E, q)) return Math.max(0.03, Math.hypot(q[0], q[1], Math.min(0, q[2])) - E.O.hw);
      const d = E.dAt(q[0], q[1]);
      return d > 0.006 ? d : E.O.near(q[0], q[1], tmp).d;
    },
    liner(p) {
      const E = of(p),
        q = loc(E, p);
      if (far(E, q)) return 0;
      return clamp(E.marks.marks(q[0], q[1]).k * Math.min(1, Q.liner));
    },
    clear(p) {
      const E = of(p),
        q = loc(E, p);
      if (far(E, q)) return 0;
      const n = E.O.near(q[0], q[1], tmp),
        w = rimWidth(E.O, n.cu, n.up);
      return 1 - ss(w * 0.8, w + 0.004, n.d);
    },
    warm(p) {
      const E = of(p),
        q = loc(E, p);
      if (far(E, q)) return 0;
      return warmAt(E, q[0], q[1]);
    },
    furLen(p) {
      const E = of(p),
        q = loc(E, p);
      if (far(E, q)) return 1;
      const n = E.O.near(q[0], q[1], tmp);
      return furLenAt(E, n);
    },
    flow(p) {
      const E = of(p),
        q = loc(E, p),
        n = E.O.near(q[0], q[1], tmp),
        f = flowAt(E, n);
      return mir(norm(E.dirW(f[0], f[1], 0)), E.side);
    },
    at(p) {
      const E = of(p),
        q = loc(E, p),
        n = E.O.near(q[0], q[1], {});
      return { d: n.d, u: n.u, up: n.up, side: E.side, x: q[0], y: q[1] };
    },
    painted: false,
    settle() {
      if (S.settled) return;
      S.settled = true;
      dress(ctx, eyes, Q, true);
    },
    shared: false,
  };
  for (const k of ['dist', 'liner', 'clear', 'warm', 'furLen', 'flow', 'at']) {
    const f = S[k];
    S[k] = (p, y, z) => f(typeof p === 'number' ? [p, y, z] : p);
  }
  S.inner = S.eyes[0].inner;
  S.outer = S.eyes[0].outer;
  S.height = eyes[0].H;
  S.length = eyes[0].L;
  return S;
}
export function warmAt(E, x, y) {
  const d = Math.max(0, E.dAt(x, y)),
    up = E.coarse.at(x, y, E.cP),
    u = E.coarse.at(x, y, E.cU);
  const reach = E.L * mix(0.55, 0.3, up) * (1 + 0.3 * ss(0.3, 1, Math.abs(u)));
  return clamp(E.Q.warm * mix(1, 0.6, up) * (1 - ss(0, reach, d)));
}
export function furLenAt(E, n) {
  const d = Math.max(0, n.d) / E.L;
  return E.L * mix(0.16, 0.75, ss(0.03, 0.9, d)) * mix(1, 1.15, ss(0, 1, n.u)) * mix(1, 0.8, ss(-0.3, -1.2, n.u));
}

export function flowAt(E, n) {
  const back = [-E.fwd[0] - 0.25 * E.down[0], -E.fwd[1] - 0.25 * E.down[1]],
    bl = Math.hypot(...back) || 1;
  let tx = -n.ny,
    ty = n.nx;
  if (tx * back[0] + ty * back[1] < 0) {
    tx = -tx;
    ty = -ty;
  }
  const k = 1 - ss(0, 0.8 * E.L, Math.max(0, n.d));
  const fan = mix(0.35, 0.7, ss(-0.3, -1, n.u)) * mix(1, 0.8, 1 - n.up);
  let x = mix(back[0] / bl, tx + n.nx * fan, k),
    y = mix(back[1] / bl, ty + n.ny * fan, k);
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}
export function packed(ctx, Pk) {
  if (ctx._eyes) {
    ctx._eyes.release();
    settlePacked(ctx, Pk, ctx._eyes);
  }
}
