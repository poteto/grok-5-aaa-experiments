import { Mesh } from '../../../gen/kit.js';

const TAU = Math.PI * 2,
  GOLD = 2.39996323,
  UP = [0, 1, 0];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 1, 0];
};
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const perp = (n) => norm(cross(n, Math.abs(n[1]) < 0.9 ? UP : [1, 0, 0]));

export function rng(seed) {
  let s = seed >>> 0 || 1;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.r = (a, b) => a + (b - a) * r();
  r.g = (k) => (r() + r() + r() - 1.5) * 2 * k;
  r.v = (k) => [r.g(k), r.g(k), r.g(k)];
  return r;
}
const hue = (c, h, k = 1) => [c[0] * k, c[1] * k * (1 + h), c[2] * k * (1 - h * 0.8)];

export const K_PETAL = 2,
  K_SOLID = 3,
  K_TEPAL = 4,
  K_BROAD = 5;

export class Out extends Mesh {
  constructor() {
    super(4096);
    this.tag = 0;
    this.occ = 1;
    this.src = 0;
    this.from = [];
    this.w0 = [0, 0, 0, 0];
    this.dw = [0, 0];
  }
  begin(src, w0, dw, tag, occ) {
    this.from.push([this.n, src]);
    this.w0 = w0;
    this.dw = dw;
    this.wind = w0.slice();
    this.tag = tag;
    this.occ = occ;
  }
  organ(kind, r, tr, y = 0.4) {
    this.ex = [4, kind + y, this.tag + Math.min(0.99, r()), tr];
  }
  put(p, u, v, c, ao = 1, f = v) {
    this.col = c;
    this.ao = clamp(this.occ * ao, 0.05, 1);
    this.wind[0] = clamp(this.w0[0] + this.dw[0] * f);
    this.wind[2] = this.w0[2] + this.dw[1] * f;
    return this.v(p[0], p[1], p[2], 0, 1, 0, u, v);
  }
  grid(b, nu, nv, i0) {
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = b + j * (nu + 1) + i;
        this.quad(a, a + 1, a + nu + 2, a + nu + 1);
      }
    this.smooth(b, i0);
  }
}

function frame(o, z, roll = 0, hint) {
  let x = hint ? mad(hint, z, -dot(hint, z)) : perp(z);
  x = len(x) < 1e-4 ? perp(z) : norm(x);
  let y = cross(z, x);
  const c = Math.cos(roll),
    s = Math.sin(roll);
  [x, y] = [add(mul(x, c), mul(y, s)), add(mul(y, c), mul(x, -s))];
  return {
    o,
    x,
    y,
    z,
    at: (a, b, h) => [
      o[0] + x[0] * a + y[0] * b + z[0] * h,
      o[1] + x[1] * a + y[1] * b + z[1] * h,
      o[2] + x[2] * a + y[2] * b + z[2] * h,
    ],
    dir: (a, b, h) =>
      norm([x[0] * a + y[0] * b + z[0] * h, x[1] * a + y[1] * b + z[1] * h, x[2] * a + y[2] * b + z[2] * h]),
  };
}

function petal(M, F, o) {
  const { nu, nv } = o,
    ca = Math.cos(o.az),
    sa = Math.sin(o.az),
    R = F.dir(ca, sa, 0),
    Z = F.z;
  let S0 = cross(Z, R);
  const N = 12,
    sp = [[o.r0 || 0, o.z0 || 0]];
  for (let i = 0; i < N; i++) {
    const e = o.el((i + 0.5) / N),
      q = sp[i];
    sp.push([q[0] + (Math.sin(e) * o.L) / N, q[1] + (Math.cos(e) * o.L) / N]);
  }
  const b = M.n,
    i0 = M.ni,
    rl = o.roll || 0,
    cr = Math.cos(rl),
    sr = Math.sin(rl);
  for (let j = 0; j <= nv; j++) {
    const t0 = o.ts ? o.ts[j] : j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1,
        a = Math.abs(u);
      const t = t0 * (1 - (o.round || 0) * a * a * ss(0.3, 1, t0));
      const f = t * N,
        k = Math.min(N - 1, f | 0),
        g = f - k,
        rr = mix(sp[k][0], sp[k + 1][0], g),
        zz = mix(sp[k][1], sp[k + 1][1], g);
      const e = o.el(t),
        nr = -Math.cos(e),
        nz = Math.sin(e);
      const w = o.W * o.prof(Math.min(t0, nu > 2 ? 0.995 : 0.97)),
        hw = w * (1 + (o.asym || 0) * (u < 0 ? -1 : 1));
      const cup = o.cup(t0);
      let x = u * hw * (1 - 0.18 * Math.abs(cup) * a * a) + (o.skew || 0) * o.L * t * t;
      let y = cup * u * u * (t0 > 0.6 ? (hw * hw) / o.W : hw) + (o.fold || 0) * a * hw;
      if (o.wave) y += o.wave * hw * a * a * ss(0.2, 0.8, t) * Math.sin(t * (o.wf || 9) + o.ph + (u > 0 ? 1.7 : 0));
      const X = x * cr - y * sr,
        Y = x * sr + y * cr;
      const p = mad(mad(mad(F.o, R, rr + nr * Y), Z, zz + nz * Y), S0, X);
      const [c, ao] = o.paint(t, u);
      M.put(p, 0.5 + 0.5 * u, t, c, ao);
    }
  }
  M.grid(b, nu, nv, i0);
}

function tube(M, P, rad, seg, col, lobe = 0, nl = 4, twist = 0) {
  const b = M.n,
    i0 = M.ni,
    n = P.length - 1;
  let X = perp(norm(sub(P[1], P[0])));
  for (let j = 0; j <= n; j++) {
    const T = norm(sub(P[Math.min(n, j + 1)], P[Math.max(0, j - 1)]));
    X = norm(mad(X, T, -dot(X, T)));
    const Y = cross(T, X),
      t = j / n,
      r = rad(t, j);
    const [c, ao] = col(t, j);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU,
        q = r * (1 + lobe * Math.cos(nl * a + twist * t));
      M.put(mad(mad(P[j], X, Math.cos(a) * q), Y, Math.sin(a) * q), i / seg, t, c, ao, 0.3 * t);
    }
  }
  M.grid(b, seg, n, i0);
  const d = M.d;
  for (let j = 0; j <= n; j++) {
    const p = (b + j * (seg + 1)) * 20 + 3,
      q = p + seg * 20,
      m = norm([d[p] + d[q], d[p + 1] + d[q + 1], d[p + 2] + d[q + 2]]);
    d.set(m, p);
    d.set(m, q);
  }
}
const curve = (a, c, e, n) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return mix3(mix3(a, c, t), mix3(c, e, t), t);
  });

function throat(M, F, r, depth, seg, top, deep) {
  const b = M.n,
    i0 = M.ni;
  for (let j = 0; j < 2; j++)
    for (let i = 0; i <= seg; i++) {
      const a = (-i / seg) * TAU,
        q = j ? r : r * 0.02;
      M.put(F.at(Math.cos(a) * q, Math.sin(a) * q, j ? 0 : -depth), i / seg, j, j ? top : deep, j ? 0.6 : 0.3, 0);
    }
  M.grid(b, seg, 1, i0);
}

const oval =
  (pk, base, e = 2.4) =>
  (t) =>
    t < pk
      ? mix(base, 1, Math.sin((t / pk) * 1.5708) ** 1.2)
      : Math.max(0.1, Math.max(0, 1 - ((t - pk) / (1 - pk)) ** e) ** (1 / e));
const P_ROUND = oval(0.6, 0.22),
  P_TEP = oval(0.62, 0.4, 2.0),
  P_BROAD = oval(0.6, 0.2, 2.6);

const ROWS = [
  [0, 0.35, 0.68, 0.9, 1],
  [0, 0.22, 0.45, 0.66, 0.82, 0.93, 1],
  [0, 0.14, 0.3, 0.46, 0.6, 0.72, 0.82, 0.9, 0.96, 1],
];
const TROWS = [
  [0, 0.3, 0.55, 0.8, 1],
  [0, 0.2, 0.38, 0.55, 0.72, 0.88, 1],
  [0, 0.14, 0.28, 0.4, 0.52, 0.65, 0.78, 0.9, 1],
];

export const LIMB = [
  [0.45, 0.22, 0.24],
  [0.44, 0.16, 0.23],
  [0.41, 0.12, 0.22],
  [0.36, 0.1, 0.2],
];
export const EYE = [
  [0.5, 0.28, 0.03],
  [0.46, 0.14, 0.04],
  [0.34, 0.035, 0.08],
  [0.26, 0.03, 0.1],
];
const BUD = [0.36, 0.09, 0.15],
  STALK = [0.1, 0.075, 0.04];

function floret(M, F, R, open, age, tint, r, q, shade = 1) {
  const n = 5,
    ai = clamp(Math.floor(age * 4), 0, 3),
    limb = hue(LIMB[ai], tint[0], tint[1]),
    eye = EYE[ai];
  const rt = R * 0.13,
    reach = r.r(0.34, 0.46);
  const nu = q > 1 ? 6 : q ? 4 : 2,
    ts = ROWS[q],
    nv = ts.length - 1;
  const e0 = mix(0.3, 0.8, open),
    e1 = mix(0.75, 1.45, open) + 0.25 * ss(0.75, 1.1, age),
    ph = r() * 6;
  for (let i = 0; i < n; i++) {
    M.organ(K_PETAL + 10 * (ai + 1), r, 0.55, reach);
    const k = (i === 0 ? 1.1 : i === 2 || i === 3 ? 0.93 : 1) * r.r(0.92, 1.08),
      de = r.g(0.12),
      cp = mix(0.7, 0.4, open) * r.r(0.75, 1.25),
      br = r.r(0.92, 1.06);
    const curl = r.r(-0.2, 0.3);
    petal(M, F, {
      az: (i / n) * TAU + r.g(0.08),
      r0: rt * 0.7,
      z0: -rt * 0.6,
      L: R * 1.05 * k,
      W: R * 0.5 * r.r(0.92, 1.08),
      nu,
      nv,
      ts,
      prof: P_ROUND,
      el: (t) => mix(e0, e1 + de, ss(0, 0.45, t)) + curl * t * t,
      cup: (t) => cp * mix(1.3, 0.8, t),
      roll: 0.26 * r.r(0.8, 1.2),
      asym: 0.1,
      skew: 0.05,
      wave: q > 1 ? 0.1 : 0,
      wf: r.r(7, 12),
      ph: ph + i * 2.1,
      paint: (t, u) => {
        const over = ss(0.0, 1, -u) * (1 - ss(0.45, 0.95, t));
        const sh = shade * br * mix(0.62, 1.08, ss(0.05, 0.7, t)) * (1 - 0.35 * over);
        return [mul(limb, sh), mix(0.5, 1, ss(0, 0.7, t)) * (1 - 0.25 * over)];
      },
    });
  }
  M.organ(K_SOLID, r, 0.05, 0.1);
  throat(M, F, rt * 1.3, rt * 1.3, q ? 8 : 5, [0.07 * shade, 0.025 * shade, 0.012 * shade], [0.015, 0.006, 0.004]);
}

function bud(M, foot, tip, d, w, c, r, q, shade = 1) {
  M.organ(K_SOLID, r, 0.25);
  w *= 0.8;
  const L = len(sub(tip, foot)),
    c1 = mad(tip, d, -L * 0.45),
    T = q ? [0, 0.4, 0.55, 0.66, 0.77, 0.87, 0.95, 1] : [0, 0.5, 0.7, 0.88, 1];
  const P = T.map((t) => mix3(mix3(foot, c1, t), mix3(c1, tip, t), t));
  tube(
    M,
    P,
    (_, j) => {
      const t = T[j],
        h = clamp((t - 0.35) / 0.65);
      return (
        w *
        (t < 0.35
          ? 0.32
          : Math.max(0.08, mix(0.32, 1, ss(0, 0.55, h)) * Math.sqrt(Math.max(0, 1 - clamp((h - 0.55) / 0.45) ** 1.8))))
      );
    },
    q ? 10 : 5,
    (_, j) => {
      const t = T[j];
      return [
        mul(mix3(mix3(STALK, c, 0.4), c, ss(0.2, 0.65, t)), shade * mix(0.6, 1.05, ss(0.3, 0.9, t))),
        mix(0.45, 1, t),
      ];
    },
    q ? 0.07 : 0,
    5,
    1.5,
  );
}

export function cluster(M, O, up, R, { r, q = 1, stage, seat = false, look = null }) {
  stage ??= r.r(0.5, 1.15);
  const F = frame(O, up, r() * TAU),
    tint = [r.r(-0.12, 0.12), r.r(0.92, 1.06)];
  const n = seat ? 12 : 9 + ((r() * 4) | 0),
    sc = seat ? 1 : r.r(1.0, 1.2);
  const dome = seat ? 1.3 : r.r(1.05, 1.35),
    fr = R * (seat ? 0.35 : r.r(0.42, 0.47)) * (seat ? 1 : Math.sqrt(10.5 / n)),
    gapA = r() * TAU,
    wob = r() * 6;
  for (let i = 0; i < n; i++) {
    const top = seat && !i,
      u = seat ? i / (n - 1) : (i + 0.3) / n,
      az = i * GOLD + (seat ? r.g(0.1) : r.g(0.2));
    if (!seat && i > 2 && Math.cos(az - gapA) > 0.95) continue;
    const th = Math.acos(1 - u * (1 - Math.cos(dome))) + (top ? 0 : r.g(seat ? 0.04 : 0.07));
    const rad = R * sc * (seat ? 0.84 : 0.76) * (top ? 1 : 1 + 0.07 * Math.sin(2 * az + wob) * u + r.r(-0.06, 0.06));
    const fd = F.dir(Math.sin(th) * Math.cos(az), Math.sin(th) * Math.sin(az), Math.cos(th)),
      p = mad(O, fd, rad);
    const age = seat ? 0.42 + 0.45 * u + r.g(0.05) : stage - (1 - u) * 0.7 + r.g(0.1);
    const foot = mad(mad(O, up, R * (0.3 - 0.2 * u)), fd, R * 0.08);
    const low = mix(1.05, 0.75, ss(0.3, 1, u));
    let d = top ? up : norm(add(mad(mad(fd, up, 0.3), UP, 0.1), r.v(seat ? 0.05 : 0.16)));
    if (look && !top) d = norm(mad(d, look, seat ? -0.08 : -0.2));
    const S = fr * mix(0.88, 1.08, u) * (top ? 1.05 : r.r(0.9, 1.1));
    if (age < 0.05) {
      const side = norm(cross(fd, [0.3, 0.9, 0.2]));
      for (let k = 0; k < (q ? 3 : 2); k++) {
        const bd = norm(add(mad(fd, side, (k - 1) * 0.22), r.v(0.08)));
        bud(
          M,
          foot,
          mad(O, bd, rad * r.r(0.82, 0.98)),
          bd,
          S * 0.3,
          hue(BUD, tint[0], tint[1] * r.r(0.85, 1.1)),
          r,
          q,
          low,
        );
      }
      continue;
    }
    const open = top ? 1 : clamp(0.4 + age * 2.4, 0.4, 1),
      neck = mad(p, d, -S * (seat ? 0.38 : 0.15)),
      ca = age - 0.25 + r.g(0.06);
    const limb = hue(LIMB[clamp(Math.floor(ca * 4), 0, 3)], tint[0], tint[1]);
    M.organ(K_SOLID, r, 0.2);
    const end = mad(neck, d, -S * 0.12);
    tube(
      M,
      curve(foot, mad(neck, d, -R * 0.35), end, q ? 3 : 1),
      (t) => S * mix(0.07, 0.11, t * t),
      q ? 5 : 3,
      (t) => [mul(mix3(STALK, mul(limb, 0.65), ss(0.1, 1, t)), low), mix(0.4, 0.75, t)],
    );
    floret(M, frame(neck, d, r() * TAU), S, open, ca, [tint[0] + r.g(0.04), tint[1] * r.r(0.94, 1.05)], r, q, low);
  }
  M.organ(K_SOLID, r, 0.1);
  tube(
    M,
    [-0.35, -0.1, 0.1, 0.25, 0.35].map((h) => mad(O, up, R * h)),
    (t) => R * [0.06, 0.16, 0.18, 0.13, 0.03][Math.round(t * 4)],
    q ? 8 : 5,
    (t) => [mix3([0.05, 0.06, 0.025], [0.08, 0.06, 0.035], t), 0.45],
  );
  const nb = seat ? 3 : 1 + ((r() * 3) | 0);
  for (let i = 0; i < nb; i++) {
    const az = r() * TAU,
      th = dome * r.r(0.6, 1.05),
      d = F.dir(Math.sin(th) * Math.cos(az), Math.sin(th) * Math.sin(az), Math.cos(th));
    bud(
      M,
      mad(O, d, R * 0.1),
      mad(O, d, R * (seat ? 0.74 : r.r(0.85, 1.05))),
      d,
      fr * 0.26,
      hue(BUD, tint[0], 0.9),
      r,
      q,
      0.85,
    );
  }
}

const C_OUT = [0.38, 0.09, 0.035],
  C_MID = [0.4, 0.14, 0.04],
  C_TH = [0.48, 0.36, 0.08],
  C_BASE = [0.14, 0.12, 0.04];
export function clivia(M, O, z, L, { r, q = 1, open = 1, tint = [0, 1] }) {
  const F = frame(O, z, r() * TAU),
    out = hue(C_OUT, tint[0], tint[1]),
    mid = hue(C_MID, tint[0], tint[1]),
    th = hue(C_TH, tint[0] * 0.4, tint[1]);
  const nu = q ? 4 : 2,
    ts = TROWS[q],
    nv = ts.length - 1,
    flare = mix(0.35, 1.2, open),
    reach = r.r(0.48, 0.58);
  for (let i = 0; i < 6; i++) {
    const inn = i & 1;
    M.organ(K_TEPAL, r, 0.55, reach);
    const de = r.g(0.1) + (inn ? -0.08 : 0.06),
      br = r.r(0.92, 1.06) * (inn ? 1.04 : 0.94);
    petal(M, F, {
      az: (i / 6) * TAU + r.g(0.07),
      r0: L * (inn ? 0.04 : 0.06),
      z0: 0,
      L: L * r.r(0.93, 1.06),
      W: L * (inn ? 0.22 : 0.19),
      nu,
      nv,
      ts,
      prof: P_TEP,
      el: (t) => 0.12 + (flare + de) * (0.55 * ss(0.05, 0.5, t) + 0.6 * ss(0.5, 1, t)),
      cup: (t) => mix(0.9, 0.25, ss(0.2, 1, t)),
      fold: 0.08,
      roll: inn ? 0.12 : -0.1,
      wave: q > 1 ? 0.08 : 0,
      wf: 8,
      ph: r() * 6,
      paint: (t, u) => {
        const a = Math.abs(u),
          s = t + 0.16 * a - 0.06;
        let c = mix3(th, mid, ss(reach - 0.14, reach + 0.08, s));
        c = mix3(c, out, ss(reach + 0.05, 0.85, s));
        c = mix3(C_BASE, c, ss(0, 0.15, t));
        const over = inn ? 0 : ss(0.3, 1, a) * (1 - ss(0.4, 0.8, t));
        return [mul(c, br * mix(0.6, 1.08, ss(0.05, 0.5, t)) * (1 - 0.35 * over)), mix(0.4, 1, ss(0.1, 0.75, t))];
      },
    });
  }
  if (open > 0.5)
    for (let i = 0; i < (q ? 5 : 3); i++) {
      const sty = i === 0,
        a = i * 1.4 + r(),
        ln = L * (sty ? 0.72 : r.r(0.55, 0.64)),
        o = L * (sty ? 0.03 : 0.12) * open;
      const e = F.at(Math.cos(a) * o, Math.sin(a) * o, ln);
      M.organ(K_SOLID, r, 0.2);
      tube(
        M,
        curve(F.at(0, 0, L * 0.15), F.at(Math.cos(a) * o * 0.3, Math.sin(a) * o * 0.3, ln * 0.6), e, 2),
        () => L * 0.009,
        3,
        (t) => [mix3(th, mid, t * 0.6), 0.9],
      );
      if (!sty)
        tube(
          M,
          [mad(e, z, -L * 0.03), e, mad(e, z, L * 0.03)],
          (t) => L * (t === 0.5 ? 0.028 : 0.01),
          3,
          () => [[0.45, 0.32, 0.06], 1],
        );
    }
}
export function cliviaBud(M, O, z, L, { r, q = 1, tint = [0, 1] }) {
  M.organ(K_SOLID, r, 0.3);
  const out = hue(C_OUT, tint[0], tint[1]),
    bend = r.v(L * 0.06);
  tube(
    M,
    curve(O, add(mad(O, z, L * 0.5), bend), mad(O, z, L), q ? 7 : 4),
    (t) =>
      L *
      0.14 *
      Math.max(
        0.08,
        (0.3 + 0.7 * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.02) ** 1.3)) * (t > 0.9 ? (1 - t) * 10 : 1),
      ),
    q ? 9 : 5,
    (t) => [mul(mix3(C_BASE, out, ss(0.05, 0.55, t)), mix(0.6, 1.05, t)), mix(0.5, 1, t)],
    0.1,
    3,
    0.8,
  );
}

const I_A = [0.33, 0.08, 0.13],
  I_E = [0.16, 0.015, 0.06],
  I_L = [0.38, 0.15, 0.19];
export function impatiens(M, O, z, R, { r, q = 1, open = 1, tint = [0, 1] }) {
  const F = frame(O, z, r.r(-0.5, 0.5), UP),
    A = hue(I_A, tint[0], tint[1]),
    E = hue(I_E, tint[0], tint[1]),
    Lc = hue(I_L, tint[0], tint[1]);
  const spec = [
    [1.5708, 0.85, 0.14, 0.5],
    [0.15, 0.95, 0.04, 0.1],
    [3.0, 0.95, 0.06, 0.1],
    [-0.95, 1.12, 0.1, -0.1],
    [-2.19, 1.12, 0.12, -0.1],
  ];
  spec.forEach(([az, ls, h, cp], i) => {
    M.organ(K_BROAD, r, 0.55, i ? 0.4 : 0.25);
    const e1 = mix(0.6, 1.45, open) + r.g(0.12),
      bend = r.r(-0.2, 0.35),
      br = r.r(0.92, 1.06);
    petal(M, F, {
      az: az + r.g(0.08),
      r0: R * 0.06,
      z0: R * h * 0.5,
      L: R * 1.08 * ls * r.r(0.94, 1.06),
      W: R * 0.5,
      nu: q > 1 ? 6 : 4,
      nv: TROWS[q].length - 1,
      ts: TROWS[q],
      prof: P_BROAD,
      el: (t) => mix(0.7, e1, ss(0, 0.4, t)) + bend * t * t,
      cup: (t) => 0.3 + cp * (1 - t) + (1 - open) * 0.4,
      roll: 0.2 * (i % 2 ? 1 : -1),
      asym: 0.1,
      wave: q ? 0.1 : 0,
      wf: 10,
      ph: r() * 6,
      paint: (t, u) => {
        const a = Math.abs(u),
          eye = 1 - ss(0.12, i ? 0.5 : 0.3, t + 0.18 * a);
        let c = mix3(mix3(A, Lc, ss(0.6, 1, t) * 0.8), E, eye);
        const over = i === 1 || i === 2 ? 0.2 : 0;
        return [mul(c, br * mix(0.6, 1.08, ss(0, 0.7, t)) * (1 - over * (1 - t))), mix(0.45, 1, ss(0, 0.6, t))];
      },
    });
  });
  M.organ(K_SOLID, r, 0.2);
  tube(
    M,
    [F.at(0, 0, -R * 0.05), F.at(0, 0.02 * R, R * 0.1), F.at(0, 0.05 * R, R * 0.22)],
    (t) => R * (t === 0.5 ? 0.09 : 0.04),
    5,
    (t) => [mix3(E, [0.42, 0.3, 0.26], t), 0.8],
  );
}
export function impBud(M, O, z, L, { r, q = 1, tint = [0, 1] }) {
  M.organ(K_SOLID, r, 0.3);
  const A = hue(I_A, tint[0], tint[1]);
  tube(
    M,
    curve(O, mad(O, z, L * 0.5), mad(O, z, L), q ? 6 : 4),
    (t) => L * 0.33 * Math.max(0.08, Math.sin(Math.PI * (0.06 + 0.94 * t) ** 0.8)),
    q ? 8 : 5,
    (t) => [mul(mix3([0.12, 0.13, 0.05], A, ss(0.1, 0.6, t)), mix(0.7, 1.05, t)), mix(0.6, 1, t)],
    0.06,
    4,
    1,
  );
}
