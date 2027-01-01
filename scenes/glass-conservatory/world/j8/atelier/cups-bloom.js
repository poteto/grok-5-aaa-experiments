import {
  TAU,
  GOLD,
  UP,
  clamp,
  mix,
  ss,
  add,
  sub,
  mul,
  mad,
  cross,
  dot,
  len,
  norm,
  mix3,
  rot,
  flat,
  perp,
  rng,
  bez,
} from '../../focus/foliage/j7/atelier-flowers/lib.js';
import { sheet, tube } from './cups-mesh.js';
import { noiseField, bumpOf, calm } from './cups-bump.js';

export const FORM = {
  bowl: 0.22,
  curl: 0.4,
  open: 0.08,
  cup: 0.12,
  crease: 0.022,
  gap: 0.04,
  wide: 1.04,
  round: 0.6,
  flat: 1.0,
  wave: 0.04,
  lip: 0.025,
  fold: 0.15,
  calm: 0.75,
  calmAll: 0.3,
  size: 1.0,
  keep: 0.85,
  gain: 1.04,
  lift: 1.0,
  occ: 0.25,
  leafFold: 0.16,
  leafRib: 0.014,
  leafGain: 1.0,
};

function seen(get, nT, o, view, R, N = 56) {
  const Xa = norm(cross(UP, view)),
    Ya = cross(view, Xa),
    Z = new Float32Array(N * N).fill(-1e9),
    Y = new Float32Array(N * N),
    q = new Float64Array(12);
  for (let t = 0; t < nT; t++) {
    get(t, q);
    for (let c = 0; c < 3; c++) {
      const x = q[c * 4] - o[0],
        y = q[c * 4 + 1] - o[1],
        z = q[c * 4 + 2] - o[2];
      q[c * 4] = (((x * Xa[0] + y * Xa[1] + z * Xa[2]) / R) * 0.5 + 0.5) * N;
      q[c * 4 + 1] = (((x * Ya[0] + y * Ya[1] + z * Ya[2]) / R) * 0.5 + 0.5) * N;
      q[c * 4 + 2] = x * view[0] + y * view[1] + z * view[2];
    }
    const ax = q[0],
      ay = q[1],
      bx = q[4],
      by = q[5],
      cx = q[8],
      cy = q[9],
      ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(ar) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
      x1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx))),
      y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
      y1 = Math.min(N - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5,
          py = y + 0.5,
          w1 = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / ar,
          w2 = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / ar,
          w0 = 1 - w1 - w2;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * q[2] + w1 * q[6] + w2 * q[10],
          i = y * N + x;
        if (z > Z[i]) {
          Z[i] = z;
          Y[i] = w0 * q[3] + w1 * q[7] + w2 * q[11];
        }
      }
  }
  let n = 0,
    s = 0;
  for (let i = 0; i < N * N; i++)
    if (Z[i] > -1e9) {
      n++;
      s += Y[i];
    }
  return [n, s / Math.max(1, n)];
}

export function corolla(B, C, X, seed, fine, F = FORM) {
  const { o, A, L0, P, open } = C,
    G = C.F,
    q = rng(seed * 7919 + 13),
    k = L0,
    n = C.petals.length;
  const relief = mix(0.7, 1, ss(0.7, 1, open));
  const a1m = C.petals.reduce((s, p) => s + p.a1, 0) / n,
    Lm = C.petals.reduce((s, p) => s + p.L, 0) / n;
  const VIEW = norm([0, 0.28, 0.96]);
  const shade7 = (p, t, u) =>
    p.tint *
    mix(G.deep, G.top, ss(0.05, 0.75, t)) *
    (1 - G.edge * ss(0.3, 1, -u)) *
    2 ** (G.form * p.lit * mix(1, 0.6, ss(0.6, 1, t)));
  const shade8 = (p, t, u) => {
    const kp = F.keep;
    return (
      mix(0.98, p.tint, kp) *
      mix(mix(0.62, G.deep, kp), G.top, ss(0.05, 0.75, t)) *
      (1 - G.edge * kp * ss(0.3, 1, -u)) *
      2 ** (G.form * kp * p.lit * mix(1, 0.6, ss(0.6, 1, t)))
    );
  };
  let s7 = 0,
    s8 = 0;
  for (const p of C.petals)
    for (let j = 1; j < 10; j++)
      for (let i = -3; i <= 3; i++) {
        const t = j / 10,
          w = p.prof(t);
        s7 += shade7(p, t, i / 3.5) * w;
        s8 += shade8(p, t, i / 3.5) * w;
      }
  const hold = s7 / s8;
  const nv = fine ? 44 : 18,
    nu = fine ? 40 : 16,
    T = Array.from({ length: nv + 1 }, (_, j) => 1 - (1 - j / nv) ** 1.25);
  const U = Array.from({ length: nu + 1 }, (_, i) => (i / nu) * 2 - 1);
  const Wm = C.petals.reduce((s, p) => s + p.Wm, 0) / n,
    free0 = (t) => ss(0.4, 0.8, t);
  const field = fine ? noiseField() : null;
  const c8 = new Float64Array(8),
    bv = B.n,
    bi = B.ni,
    N = 48;
  for (const p of C.petals) {
    const r = rng(seed * 131 + p.i * 17 + 5),
      ph = r() * TAU,
      ck = r.r(0.8, 1.25),
      wk = r.r(0.8, 1.2);
    const near = ss(-0.1, 0.7, dot(p.R, VIEW));
    const low = ss(0.2, 0.55, -p.R[1]) * ss(0.8, 1, open);
    const L = Lm,
      own = (p.L - Lm) * 0.8;
    const ang = (t) => {
      const a1 = mix(a1m, p.a1, ss(0.5, 1, t) * 0.7);
      return (
        p.a0 +
        (a1 - p.a0) * t ** p.kk +
        p.a2 * ss(0.6, 1, t) +
        F.bowl * relief * Math.cos(Math.PI * clamp(t / 0.9)) * (1 - ss(0.8, 1, t)) +
        F.curl * ck * relief * (1 - 0.8 * low) * ss(0.68, 1, t) +
        F.open * near * ss(0.45, 1, t)
      );
    };
    const SP = new Float64Array((N + 1) * 3);
    let s = 0,
      rr = G.r0 * L0;
    for (let j = 0; j <= N; j++) {
      SP[j * 3] = s;
      SP[j * 3 + 1] = rr;
      SP[j * 3 + 2] = ang(j / N);
      const tm = (j + 0.5) / N,
        m = ang(tm),
        dl = (L + own * 2.5 * ss(0.4, 0.8, tm)) / N;
      s += Math.cos(m) * dl;
      rr += Math.sin(m) * dl;
    }
    const smp = X.grid(p.v0, C.nv, C.nu, C.rows),
      ratio = X.ratio(p.v0, p.v1);
    X.use(p.v0);
    B.piece++;
    const R = p.R,
      Tg = p.T;
    let rt = -1,
      s_,
      r_,
      c,
      sn,
      hw,
      wrap,
      on,
      free;
    const g0 = sheet(B, T, U, (t, u, O) => {
      if (t !== rt) {
        rt = t;
        const f = t * N,
          j = Math.min(N - 1, f | 0),
          g = f - j;
        s_ = mix(SP[j * 3], SP[j * 3 + 3], g);
        r_ = mix(SP[j * 3 + 1], SP[j * 3 + 4], g);
        const a = mix(SP[j * 3 + 2], SP[j * 3 + 5], g);
        c = Math.cos(a);
        sn = Math.sin(a);
        const room = (Math.PI / n) * Math.max(r_, 0.002) * p.ov,
          a7 = p.ang(t);
        const pf = t > 0.62 ? Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2.2)) : p.prof(t);
        hw = Math.max(
          0.0004,
          mix(room, mix(Wm, p.Wm, free0(t)) * mix(p.prof(t), pf, F.round) * F.wide, ss(p.fuse, p.fuse + G.free, t)),
        );
        wrap = mix(1, (1 - ss(0.7, 1.3, a7)) * G.wrap, F.flat * ss(0.25, 0.7, t));
        on = ss(0, 0.3, t);
        free = ss(0.35, 0.75, t);
      }
      const au = Math.abs(u),
        x = u * hw;
      const cupK = p.cup * mix(0.3, 1, free) + F.cup * relief * free;
      const hc = t > 0.62 ? Math.max(hw, p.Wm * F.wide) : hw,
        uc = (u * hw) / hc,
        ac = Math.abs(uc),
        vc = (Math.sqrt(uc * uc + 0.04) - 0.2) / 0.82;
      let h = hc * (cupK * mix(uc * uc, vc, 0.35 + 0.5 * low) + F.fold * low * free * vc) * on;
      const groove = Math.exp((-ac * ac) / 0.05) * ss(0.08, 0.3, t) * (1 - ss(0.55, 0.95, t));
      h -= F.crease * k * groove * (1 - 0.6 * low);
      const side = Math.tanh(uc * 2.5);
      h += side * Math.min(F.gap * k * (0.4 + 0.6 * ss(0.05, 0.5, t)), 0.12 * r_) * on;
      const rim = Math.max(ss(0.7, 1, t), ss(0.55, 1, au) * ss(0.4, 0.7, t));
      const g = u * 0.8 + u * (1 - t) * 2.5;
      const w = Math.sin(g * 3.4 + ph) * (1 - low);
      h += relief * rim * k * (F.wave * wk * w - F.lip * ss(0.6, 1, au) * (u > 0 ? 0.5 : 1) * (1 - low));
      let rad = r_ - h * c,
        ax = s_ + h * sn,
        tx = x;
      if (wrap > 0) {
        const th = x / Math.max(r_, 1e-4),
          rw = r_ - h * c;
        rad = mix(rad, rw * Math.cos(th), wrap);
        tx = mix(tx, rw * Math.sin(th), wrap);
      }
      for (let e = 0; e < 3; e++) {
        O[e] = o[e] + A[e] * ax + R[e] * rad + Tg[e] * tx;
        O[3 + e] = -R[e] * c + A[e] * sn;
      }
      O[6] = 0.5 + 0.5 * u;
      O[7] = t;
      const ey = 1 - ss(p.eyeL * 0.5, p.eyeL * 1.3, t + au * au * 0.12 - p.stripe * (1 - au) * (1 - t)),
        m = ss(0.5, 1.05, t + au * 0.15),
        sh = shade8(p, t, u) * hold;
      for (let e = 0; e < 3; e++) O[8 + e] = Math.min(1, mix(mix(P.c[e], P.tip[e], m), P.eye[e], ey) * sh * ratio[e]);
      smp(t, u, c8);
      const under = Math.max(0, -side) * ss(0.2, 0.8, au) * (1 - ss(0.55, 0.85, t));
      B.cv = F.occ * (-1.3 * under - 0.6 * groove - 0.8 * (1 - ss(0.1, 0.6, t)) + 0.4 * rim);
      O[11] = c8[3];
      B.w[0] = c8[4];
      B.w[1] = c8[5];
      B.w[2] = c8[6];
      B.w[3] = c8[7];
    });
    if (fine) calm(B, g0, nv, nu, bumpOf(field, B.e[2] - Math.floor(B.e[2])), mix(F.calmAll, F.calm, low), 0.6);
  }
  const m = X.src,
    last = C.petals[n - 1],
    view = norm([0, 0.28, 0.96]),
    ctr = mad(o, A, L0 * 0.4),
    R = L0 * 1.3;
  const Y = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const was = seen(
    (t, q) => {
      for (let c = 0; c < 3; c++) {
        const v = m.index[C.i0 + t * 3 + c];
        q[c * 4] = m.position[v * 3];
        q[c * 4 + 1] = m.position[v * 3 + 1];
        q[c * 4 + 2] = m.position[v * 3 + 2];
        q[c * 4 + 3] = Y(m.color[v * 4], m.color[v * 4 + 1], m.color[v * 4 + 2]);
      }
    },
    (last.i1 - C.i0) / 3,
    ctr,
    view,
    R,
  );
  const d = B.d,
    now = seen(
      (t, q) => {
        for (let c = 0; c < 3; c++) {
          const v = B.I[bi + t * 3 + c] * 20;
          q[c * 4] = d[v];
          q[c * 4 + 1] = d[v + 1];
          q[c * 4 + 2] = d[v + 2];
          q[c * 4 + 3] = Y(d[v + 8], d[v + 9], d[v + 10]);
        }
      },
      (B.ni - bi) / 3,
      ctr,
      view,
      R,
    );
  const rr = X.ratio(C.v0, last.v1),
    sc = clamp(Math.sqrt(was[0] / Math.max(1, now[0])), 0.9, 1.1) * F.size,
    gk = clamp((was[1] * rr[1]) / Math.max(1e-6, now[1]), 0.8, 1.2) * F.gain;
  let cm = 0,
    cw = 0;
  for (let v = bv; v < B.n; v++) {
    const w = 0.2 + d[v * 20 + 7];
    cm += B.cav[v] * w;
    cw += w;
  }
  cm /= cw;
  for (let v = bv; v < B.n; v++) {
    d[v * 20 + 11] = X.occ(d[v * 20 + 11], B.cav[v] - cm + Math.log(F.lift));
    for (let e = 0; e < 3; e++) {
      const i = v * 20 + e;
      d[i] = o[e] + (d[i] - o[e]) * sc;
      d[i + 8] = Math.min(1, d[i + 8] * gk);
    }
  }
  stamens(B, C, X, q, fine);
}

function stamens(B, C, X, q, fine) {
  const { o, A, k, P, open } = C,
    col = C.col;
  const L = col ? col.L : C.F.L * k * 0.8 * mix(0.7, 1, ss(0.5, 1, open)),
    tip = col ? col.tip : mad(mad(o, A, L), UP, L * 0.15),
    mid = mad(o, A, L * 0.6);
  const at = (t) => mix3(mix3(o, mid, t), mix3(mid, tip, t), t);
  const src = col ? col.v0 : C.petals[0].v0 + (C.nu + 1) * Math.round(C.nv * 0.6) + (C.nu >> 1);
  X.use(src);
  B.piece++;
  B.cv = 0;
  const ratio = col ? X.ratio(col.v0, col.anth[0].v) : X.ratio(C.petals[0].v0, C.petals[0].v1);
  const a0 = X.alpha(src),
    a1 = col ? X.alpha(col.anth[0].v - 1) : a0;
  if (!col) B.e = [4, 0.3 + 128 + 2 * 3929, Math.floor(B.e[2]) + 0.515625, 0.4];
  const sc = (c) => [c[0] * ratio[0], c[1] * ratio[1], c[2] * ratio[2]];
  const c0 = sc(P.eye),
    c1 = sc(P.c);
  const cc = (t) => {
    const c = mix3(c0, c1, t);
    return [c[0], c[1], c[2], mix(a0, a1, t)];
  };
  const n = fine ? 12 : 5,
    path = [];
  for (let i = 0; i <= n; i++) path.push(at(i / n));
  tube(
    B,
    path,
    (t) => (mix(0.0026, 0.0013, t) + 0.0012 * (1 - ss(0, 0.2, t))) * k * (1 - 0.6 * ss(0.93, 1, t)),
    fine ? 10 : 6,
    cc,
    fine ? (t, a) => 1 + 0.08 * Math.cos(a * 5) : null,
  );
  const T0 = norm(sub(tip, o)),
    X0 = perp(T0),
    Z0 = cross(T0, X0);
  const anth = col ? X.color(col.anth[0].v) : [0.24, 0.15, 0.07, a1];
  const NF = fine ? 13 : 8,
    fil = [],
    a00 = q() * TAU,
    spread = mix(0.85, 1, ss(0.7, 1, open));
  for (let i = 0; i < NF; i++) {
    const f = i / (NF - 1),
      t = 0.5 + 0.44 * f + q.g(0.012),
      a = a00 + i * GOLD + q.g(0.15),
      p = at(t),
      T = norm(sub(at(t + 0.02), p));
    const R = add(mul(X0, Math.cos(a)), mul(Z0, Math.sin(a))),
      l = q.r(0.0075, 0.0105) * k * mix(1.1, 0.8, f) * spread,
      d = norm(add(R, mul(T, q.r(0.25, 0.7))));
    fil.push({ p, m: mad(p, R, l * 0.65), e: mad(mad(p, d, l), T, l * 0.2), sz: q.r(0.85, 1.1) });
  }
  const fc = [...c1, a1];
  for (const f of fil) tube(B, bez(f.p, f.m, f.e, fine ? 3 : 1), (fine ? 0.00032 : 0.0006) * k, 3, () => fc);
  for (const f of fil) {
    const d = norm(sub(f.e, f.m)),
      Xa = rot(perp(d), d, q() * TAU),
      R = 0.001 * k * f.sz * (fine ? 1 : 1.3),
      g = q.r(0.9, 1.05),
      c = [anth[0] * g, anth[1] * g, anth[2] * g, anth[3]];
    const pts = [],
      m = fine ? 4 : 2;
    for (let j = 0; j <= m; j++) {
      const a = -1.8 + (3.6 * j) / m;
      pts.push(mad(mad(f.e, Xa, Math.sin(a) * R * 1.1), d, Math.cos(a) * R * 0.8));
    }
    tube(
      B,
      pts,
      (t) => R * (0.35 + 0.65 * Math.sin(Math.PI * t) ** 0.6),
      fine ? 5 : 4,
      () => c,
    );
  }
  const T = norm(sub(tip, at(0.95))),
    sc2 = [...sc(mix3(P.eye, P.c, 0.5)), a1],
    pc = [...sc(mix3(P.eye, P.c, 0.2)), a1];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + q.g(0.2),
      R = add(mul(X0, Math.cos(a)), mul(Z0, Math.sin(a))),
      l = q.r(0.0045, 0.0055) * k;
    const e = mad(mad(tip, T, l * 0.8), R, l * 0.75),
      m = mad(mad(tip, T, l * 0.6), R, l * 0.2);
    tube(B, bez(mad(tip, T, -0.001), m, e, fine ? 3 : 1), 0.0004 * k, fine ? 4 : 3, () => sc2);
    const d = norm(sub(e, m)),
      pts = [],
      mm = fine ? 4 : 2;
    for (let j = 0; j <= mm; j++) pts.push(mad(e, d, (-0.0004 + (0.0018 * j) / mm) * k));
    tube(
      B,
      pts,
      (t) => 0.0011 * k * Math.max(0.15, Math.sin(Math.PI * t) ** 0.6),
      fine ? 7 : 4,
      () => pc,
    );
  }
}

export function calyx(B, C, X, fine) {
  const { e, A, k } = C;
  X.use(C.v0);
  B.piece++;
  const c = X.color(C.v0 + 8),
    n = fine ? 6 : 3,
    pts = [];
  for (let i = 0; i <= n; i++) pts.push(mad(e, A, (-0.016 + (0.02 * i) / n) * k));
  tube(
    B,
    pts,
    (t) => Math.max(0.0003, 0.009 * k * Math.sin(Math.PI * (0.06 + 0.94 * t) ** 0.8) ** 0.75),
    fine ? 15 : 8,
    () => c,
    fine ? (t, a) => 1 + 0.08 * Math.cos(a * 5) : null,
  );
}

const mirror = (H) => [
  ...H.slice(1)
    .reverse()
    .map((v) => -v),
  ...H,
];
const LU = mirror([0, 0.07, 0.5, 1]),
  LU2 = mirror([0, 0.1, 1]);
const rowsOf = (n) =>
  Array.from({ length: n + 1 }, (_, j) => {
    const t = j / n;
    return mix(t, 0.5 - 0.5 * Math.cos(Math.PI * t), 0.3);
  });
const LT = rowsOf(9),
  LT2 = rowsOf(5);
const c8 = new Float64Array(8);
export function leaf(B, Lf, X, seed, fine, F = FORM) {
  const { o, X: Ax, Y, Z, L, W, sp, N, c } = Lf,
    q = rng(seed * 31 + 7);
  const smp = X.grid(Lf.v0, Lf.nv, Lf.nu, Lf.rows),
    ratio = X.ratio(Lf.v0, Lf.v1, true);
  X.use(Lf.v0);
  B.piece++;
  const fk = F.leafFold * q.r(0.7, 1.3),
    U = fine ? LU : LU2,
    T = fine ? LT : LT2,
    rw = U[(U.length >> 1) + 1];
  const rib0 = Lf.nu >= 4 ? 0.25 : 0,
    gain = F.leafGain;
  let rt = -1,
    ca,
    sa,
    sy,
    sz,
    hw0,
    cq,
    sq,
    sx;
  sheet(
    B,
    T,
    U,
    (t, u, O) => {
      if (t !== rt) {
        rt = t;
        const f = t * N,
          k = Math.min(N - 1, f | 0),
          g = f - k,
          a = mix(sp[k * 3 + 2], sp[k * 3 + 5], g);
        ca = Math.cos(a);
        sa = Math.sin(a);
        sy = mix(sp[k * 3], sp[k * 3 + 3], g) * L;
        sz = mix(sp[k * 3 + 1], sp[k * 3 + 4], g) * L;
        hw0 = Math.max(0.004, Lf.prof(t)) * W;
        cq = Math.cos(Lf.tw * t);
        sq = Math.sin(Lf.tw * t);
        sx = Lf.side * t * t * L;
      }
      const hw = hw0 * (1 + (u < 0 ? Lf.asym : -Lf.asym)),
        au = Math.abs(u),
        taper = 1.2 - 0.6 * t;
      let x = u * hw,
        h = hw * (Lf.fold * au + Lf.cup * u * u) * taper;
      h += Lf.wave * W * Math.sin(t * Lf.wn * TAU + Lf.ph + (u < 0 ? 1.7 : 0)) * u * u * ss(0.05, 0.4, t);
      const ribK = (1 - 0.65 * t) * Math.min(1, hw0 / (0.5 * W));
      h += hw * fk * (au - 0.45) * taper;
      const rib = au < rw * 0.5 ? 1 : 0;
      h += F.leafRib * L * ribK * rib;
      const x2 = x * cq - h * sq;
      h = x * sq + h * cq;
      x = x2 + sx;
      const ly = sy - h * sa,
        lz = sz + h * ca;
      O[0] = o[0] + Ax[0] * x + Y[0] * ly + Z[0] * lz;
      O[1] = Math.max(0.015, o[1] + Ax[1] * x + Y[1] * ly + Z[1] * lz);
      O[2] = o[2] + Ax[2] * x + Y[2] * ly + Z[2] * lz;
      O[3] = Z[0] * ca - Y[0] * sa;
      O[4] = Z[1] * ca - Y[1] * sa;
      O[5] = Z[2] * ca - Y[2] * sa;
      O[6] = 0.5 + 0.5 * u;
      O[7] = t;
      const pb =
          rib0 * (1 - t) * (0.5 * Math.max(0, 1 - au * 2) + 2.2 * rib * (1 - 0.5 * t)) +
          (rib0 ? 0 : 0.3 * rib * (1 - t)),
        sh = (0.82 + 0.28 * t) * gain * (rib0 ? 1.03 : 0.98);
      O[8] = c[0] * sh * (1 + pb * 1.6) * ratio[0];
      O[9] = c[1] * sh * (1 + pb) * ratio[1];
      O[10] = c[2] * sh * (1 + pb * 0.6) * ratio[2];
      smp(t, u, c8);
      O[11] = X.occ(c8[3], 0.12 * (au - 0.5));
      B.w[0] = c8[4];
      B.w[1] = c8[5];
      B.w[2] = c8[6];
      B.w[3] = c8[7];
    },
    U.length >> 1,
  );
}
