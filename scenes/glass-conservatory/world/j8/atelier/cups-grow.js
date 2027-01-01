import {
  TAU,
  GOLD,
  D2R,
  UP,
  clamp,
  mix,
  ss,
  add,
  sub,
  mul,
  mul3,
  mad,
  cross,
  len,
  dist,
  norm,
  mix3,
  rot,
  dirAE,
  flat,
  rng,
  along,
  tanAt,
  bez,
  Buf,
  tube,
  spindle,
} from '../../focus/foliage/j7/atelier-flowers/lib.js';

export const PCLS = 30,
  TAG = 3900;
const petalY = (kind, age) => clamp(age) + 128 + 2 * (TAG + 20 + kind);
const q20 = (v) => Math.round(v * 20) / 20;

function glaze(K, S = 0.9) {
  const q = Math.max(K, 1e-4) / S,
    b = Math.sqrt(q * (q + 2)),
    a = 1 + q,
    e = Math.exp(-Math.min(b * S, 20)),
    e2 = e * e;
  return (1 - e2) / (a + b - (a - b) * e2);
}

const G0 = 1 / glaze(0.13);
export const pigment = (shape, dose, white) => shape.map((s) => white * G0 * glaze(dose * s + 0.01));

export const SHAPE = (warm) => [0.04, mix(1.7, 0.9, warm), mix(0.58, 0.95, warm)];

export function palette({ warm = 0.3, dose = 3, white = 0.26, eye = 1.8, tip = 0.75, eyeWarm, grade } = {}) {
  const S = SHAPE(warm),
    E = SHAPE(eyeWarm ?? warm);
  return {
    c: pigment(S, dose, white),
    eye: pigment(E, dose * eye, white),
    tip: pigment(S, dose * tip, white),
    tube: pigment(S, dose * 1.25, white * 0.85),
    bud: grade ? pigment(S, dose * 1.2, white) : pigment(S, dose * 1.5, white * 0.9),
    S,
    dose,
    white,
    grade,
  };
}

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const CREAM = (() => {
  const c = [1, 0.6, 0.48];
  return mul(c, 1 / lum(c));
})();
function aged(o, G, youth) {
  if (!G || !G.lift) return o;
  const r = 2 * ss(0.05, 0.95, youth) - 1,
    u = Math.max(r, 0),
    w = Math.max(-r, 0);
  const k = 2 ** (G.lift * (u - w / 3) - (G.mid || 0)),
    cr = (G.cream ?? 0.3) * u,
    sat = 1 + 0.1 * w,
    red = (G.red ?? 0.1) * w;
  for (const key in o) {
    const c = o[key],
      y = lum(c);
    const g = [0, 1, 2].map((i) => Math.max(0.002, mix(y + (c[i] - y) * sat, CREAM[i] * y, cr)));
    g[1] *= 1 - red;
    g[2] *= 1 + red * 0.3;
    o[key] = mul(g, (k * y) / lum(g));
  }
  return o;
}
function vary(P, r, k = 1, age = 0, gain = 1) {
  const d = P.dose * (1 + r.g(0.12)) * k,
    w = P.white * gain * (1 + r.g(0.05)),
    n = pigment(P.S, d, w),
    f = (c, ref) => [(c[0] * n[0]) / ref[0], (c[1] * n[1]) / ref[1], (c[2] * n[2]) / ref[2]];
  const o = { c: f(P.c, P.c), eye: f(P.eye, P.c), tip: f(P.tip, P.c), tube: f(P.tube, P.c), bud: f(P.bud, P.c) };
  if (age > 0) for (const key of ['c', 'tip']) o[key] = mix3(o[key], mul3(o[key], [0.78, 0.95, 0.9]), age);
  return o;
}

const PIDS = [18, 7, 28, 25, 14, 3, 24, 13, 2, 21, 10];

class Ctx {
  constructor(seed, lod, P, leaf) {
    this.r = rng(seed);
    this.lod = lod;
    this.P = P;
    this.B = new Buf(lod ? 4096 : 16384);
    this.B.w = [0, 0, 0, 0];
    this.pid = this.r.pick(PIDS);
    this.leaf = leaf;
    this.sw = 0;
    this.rec = [];
    this.lv = 1 + this.r.g(0.05);
    this.lh = this.r.g(0.05);
  }
  n(a, b) {
    return this.lod ? b : a;
  }
  pet(kind, age = 0.3, tr = 0.7) {
    this.B.e = [4, petalY(kind, q20(age)), 32 * PCLS + this.pid + (this.r.i(0, 31) + 0.5) / 32, q20(tr)];
  }
  lf(age = 0.4, tr = 1, dmg = 0) {
    const L = this.leaf;
    this.B.e = [
      L.mode + dmg,
      q20(clamp(age)) + 128 + 2 * (TAG + (L.tag || 0)),
      32 * L.cls + this.pid + (this.r.i(0, 63) + 0.5) / 64,
      q20((L.tr || 0.5) * tr),
    ];
  }
  st(tr = 0.25) {
    this.B.e = [3, 0.4, 32 * this.leaf.cls + this.pid + 0.375, tr];
  }
  green(age = 0.4) {
    const c = this.leaf.c,
      v = this.lv * this.r.r(0.88, 1.1),
      h = this.lh + this.r.g(0.07),
      y = 1 - ss(0, 0.4, age),
      o = ss(0.6, 0.9, age);
    return [c[0] * v * (1 + h + 0.2 * y + 0.3 * o), c[1] * v * (1 + 0.1 * y + 0.06 * o), c[2] * v * (1 - h - 0.12 * o)];
  }
  stem(P, r0, r1, o = {}) {
    this.st();
    const i0 = this.B.ni,
      v0 = this.B.n;
    const c = o.c0 || this.leaf.stem;
    tube(this.B, P, (t) => mix(r0, r1, t), o.seg || this.n(r0 > 0.006 ? 7 : 5, 3), {
      c0: c,
      c1: o.c1 || mul(c, 1.15),
      w0: o.w0 ?? this.sw,
      w1: o.w1 ?? o.w0 ?? this.sw,
      a0: o.a0 ?? 0.75,
      a1: o.a1 ?? 0.92,
      cf: o.cf,
    });
    this.rec.push({ type: 'stem', i0, i1: this.B.ni, v0, v1: this.B.n, P, r0, r1 });
  }
}

const TMP = new Float64Array(10);
function grid(B, nv, nu, at, sw, fl = 0, rows) {
  B.room((nv + 1) * (nu + 1), nv * nu * 6);
  const v0 = B.n,
    i0 = B.ni;
  for (let j = 0; j <= nv; j++) {
    const t = rows ? rows(j / nv) : j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1;
      at(t, u, TMP);
      B.v(
        TMP[0],
        TMP[1],
        TMP[2],
        TMP[3],
        TMP[4],
        TMP[5],
        0.5 + 0.5 * u,
        t,
        TMP[6],
        TMP[7],
        TMP[8],
        TMP[9],
        sw,
        fl * t * t,
      );
    }
  }
  const n = nu + 1;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = v0 + j * n + i,
        b = a + 1,
        c = a + n,
        d = c + 1;
      if (i < nu / 2) {
        B.t(a, b, d);
        B.t(a, d, c);
      } else {
        B.t(a, b, c);
        B.t(b, d, c);
      }
    }
  B.smooth(v0, i0);
  return v0;
}

const outline =
  (pk = 0.45, base = 0.1, tipK = 1, rise = 1) =>
  (t) =>
    t < pk
      ? base + (1 - base) * Math.sin((t / pk) * 1.5708) ** rise
      : Math.max(0, 1 - ((t - pk) / (1 - pk)) ** (2 / tipK)) ** (0.6 * tipK);

function leaf(C, o, dir, L, o2 = {}) {
  const r = C.r,
    S = { ...C.leaf, ...o2 },
    age = S.age ?? 0.4;
  const Y = norm(dir);
  let Z = flat(S.face || UP, Y);
  Z = rot(Z, Y, (S.roll || 0) + r.g(S.rollJ ?? 0.22));
  const X = cross(Y, Z);
  const W = L * S.w * r.r(0.88, 1.12),
    bend = (S.bend ?? 0.8) + r.g(0.18),
    asym = r.g(0.06),
    bk = S.bk ?? 1.3,
    tw = (S.twist || 0) + r.g(S.twJ ?? 0.25),
    side = r.g(0.04) + (S.side || 0);
  const N = 16,
    sp = new Float64Array((N + 1) * 3);
  let fy = 0,
    fz = 0;
  for (let i = 0; i <= N; i++) {
    const a = -bend * (i / N) ** bk;
    sp[i * 3] = fy;
    sp[i * 3 + 1] = fz;
    sp[i * 3 + 2] = a;
    const a2 = -bend * ((i + 0.5) / N) ** bk;
    fy += Math.cos(a2) / N;
    fz += Math.sin(a2) / N;
  }
  const c = C.green(age),
    prof = S.prof,
    cup = (S.cup ?? 0.25) * r.r(0.7, 1.3),
    fold = S.fold ?? 0.15,
    wave = S.wave || 0,
    ph = r() * 6,
    wn = S.wn || 2.5;
  const nv = C.n(S.nv || 10, 5),
    nu = C.n(S.nu || 4, 2),
    ao = S.ao ?? 1,
    sw = S.sw ?? C.sw;
  C.lf(age, S.trk || 1, S.dmg || 0);
  const i0 = C.B.ni,
    rows = (t) => mix(t, 0.5 - 0.5 * Math.cos(Math.PI * t), 0.4);
  const at = (t, u, O) => {
    const f = t * N,
      k = Math.min(N - 1, f | 0),
      g = f - k,
      a = mix(sp[k * 3 + 2], sp[k * 3 + 5], g),
      ca = Math.cos(a),
      sa = Math.sin(a);
    const hw = Math.max(0.004, prof(t)) * W * (1 + (u < 0 ? asym : -asym)),
      au = Math.abs(u);
    let x = u * hw,
      h = hw * (fold * au + cup * u * u) * (1.2 - 0.6 * t);
    if (wave) h += wave * W * Math.sin(t * wn * TAU + ph + (u < 0 ? 1.7 : 0)) * u * u * ss(0.05, 0.4, t);
    if (tw) {
      const q = tw * t,
        cq = Math.cos(q),
        sq = Math.sin(q),
        x2 = x * cq - h * sq;
      h = x * sq + h * cq;
      x = x2;
    }
    x += side * t * t * L;
    const ly = mix(sp[k * 3], sp[k * 3 + 3], g) * L - h * sa,
      lz = mix(sp[k * 3 + 1], sp[k * 3 + 4], g) * L + h * ca;
    O[0] = o[0] + X[0] * x + Y[0] * ly + Z[0] * lz;
    O[1] = o[1] + X[1] * x + Y[1] * ly + Z[1] * lz;
    O[2] = o[2] + X[2] * x + Y[2] * ly + Z[2] * lz;
    if (O[1] < 0.015) O[1] = 0.015;
    O[3] = Z[0] * ca - Y[0] * sa;
    O[4] = Z[1] * ca - Y[1] * sa;
    O[5] = Z[2] * ca - Y[2] * sa;
    const rib = nu >= 4 && au < 0.01 ? (S.rib ?? 0.25) * (1 - t) : 0,
      sh = 0.82 + 0.28 * t;
    O[6] = c[0] * sh * (1 + rib * 1.6);
    O[7] = c[1] * sh * (1 + rib);
    O[8] = c[2] * sh * (1 + rib * 0.6);
    O[9] = ao * mix(0.82, 1, ss(0, 0.6, t));
  };
  const v0 = grid(C.B, nv, nu, at, sw, 1, rows);
  C.rec.push({
    type: 'leaf',
    i0,
    i1: C.B.ni,
    v0,
    v1: C.B.n,
    nv,
    nu,
    rows,
    at,
    o,
    X,
    Y,
    Z,
    L,
    W,
    asym,
    tw,
    side,
    N,
    sp,
    c,
    prof,
    cup,
    fold,
    wave,
    ph,
    wn,
    age,
    rnd: C.B.e[2] % 1,
  });
}

const SUNL = [0.727, 0.669, -0.155],
  VIEW = [0, 0.13, 0.99];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function corolla(C, o, A, U, F, P, open = 1, old = 0, opt = {}) {
  const r = C.r,
    B = C.B,
    n = F.n,
    L0 = F.L * (opt.k || 1),
    sw = C.sw;
  A = norm(A);
  const V = flat(U || UP, A),
    Wd = cross(A, V);
  const nv = C.n(F.nv || 8, 4),
    nu = C.n(F.nu || 4, 2),
    rot0 = r() * TAU,
    N = 12,
    sp = new Float64Array((N + 1) * 3);
  const kind = F.kind ?? 0,
    form = F.form || 0;
  const inside = ss(-0.35, 0.35, dot3(A, VIEW)) * 2 - 1,
    side = flat(SUNL, A),
    across = Math.min(1, len(sub(SUNL, mul(A, dot3(SUNL, A)))) * 1.4);
  const rec = {
    type: 'corolla',
    i0: B.ni,
    v0: B.n,
    o,
    A,
    V,
    Wd,
    F,
    P,
    open,
    old,
    k: opt.k || 1,
    L0,
    nv,
    nu,
    rows: F.rows,
    rot0,
    side,
    inside,
    across,
    petals: [],
  };
  C.rec.push(rec);
  for (let i = 0; i < n; i++) {
    const inner = F.whorl ? i & 1 : 0;
    const az = (i / n) * TAU + rot0 + r.g(F.jit ?? 0.06),
      ca = Math.cos(az),
      sa = Math.sin(az);
    const R = add(mul(V, ca), mul(Wd, sa)),
      T = cross(A, R);
    const L = L0 * (1 + r.g(0.04)) * (inner ? 0.97 : 1) * mix(0.8, 1, open);
    const a0 = F.a0 ?? 0.3,
      a1o = (F.a1 ?? 1.2) + r.g(F.ajit || 0.08) + old * (F.droop ?? 0.3) - inner * 0.06;
    const a1 = mix(a0 * 0.4 - 0.25, a1o, open),
      kk = F.k ?? 1.5,
      a2 = (F.a2 || 0) * open;
    let s = 0,
      rr = (F.r0 ?? 0.05) * L0 * (inner ? 0.8 : 1);
    const ang = (t) => a0 + (a1 - a0) * t ** kk + a2 * ss(0.6, 1, t);
    for (let j = 0; j <= N; j++) {
      sp[j * 3] = s;
      sp[j * 3 + 1] = rr;
      sp[j * 3 + 2] = ang(j / N);
      const m = ang((j + 0.5) / N);
      s += (Math.cos(m) * L) / N;
      rr = Math.max(0.0005, rr + (Math.sin(m) * L) / N);
    }
    const Wm = L * F.W * (inner ? F.wk || 1.12 : 1) * mix(0.75, 1, open) * (1 - 0.15 * old);
    const fuse = F.fuse ?? 0.3,
      ov = F.ov ?? 1.25,
      cup = (F.cup ?? 0.2) + (1 - open) * 0.3,
      keel = F.keel || 0,
      wave = (F.wave || 0) * (0.4 + 0.6 * open) + old * 0.08,
      wn = F.wn || 2,
      ph = r() * 6;
    const tw = r.g(F.tw ?? 0.08) + (F.skew || 0),
      tint = r.r(0.88, 1.08) * (inner ? 0.94 : 1),
      eyeL = F.eyeL ?? 0.3,
      prof = F.prof,
      stripe = F.stripe || 0;
    C.pet(kind, 0.3 + old * 0.6, F.tr ?? 0.7);
    const sag = (F.sag || 0) * L + old * 0.1 * L,
      lit = -dot3(R, side) * inside * across;
    const i0 = B.ni,
      at = (t, u, O) => {
        const f = t * N,
          k = Math.min(N - 1, f | 0),
          g = f - k,
          s_ = mix(sp[k * 3], sp[k * 3 + 3], g),
          r_ = mix(sp[k * 3 + 1], sp[k * 3 + 4], g),
          a = mix(sp[k * 3 + 2], sp[k * 3 + 5], g);
        const c = Math.cos(a),
          sn = Math.sin(a),
          au = Math.abs(u);
        const room = (Math.PI / n) * Math.max(r_, 0.002) * ov;
        const hw = Math.max(0.0004, mix(room, Wm * prof(t), ss(fuse, fuse + (F.free ?? 0.3), t)));
        const x = u * hw;
        const wrap = (1 - ss(0.7, 1.3, a)) * (F.wrap ?? 1);
        let h = hw * (cup * u * u + keel * au) * ss(0, 0.3, t);
        if (wave) h += wave * Wm * Math.sin(t * wn * TAU + ph + (u < 0 ? 2 : 0)) * u * u * ss(0.3, 0.7, t);
        if (F.crinkle) h += F.crinkle * Wm * Math.sin(u * 9 + ph + t * 3) * ss(0.15, 0.6, t);
        h += tw * x * t;
        let rad = r_ - h * c,
          ax = s_ + h * sn,
          tx = x;
        if (wrap > 0) {
          const th = x / Math.max(r_, 1e-4),
            rw = r_ - h * c;
          const wr = rw * Math.cos(th),
            wt = rw * Math.sin(th);
          rad = mix(rad, wr, wrap);
          tx = mix(tx, wt, wrap);
        }
        O[0] = o[0] + A[0] * ax + R[0] * rad + T[0] * tx;
        O[1] = o[1] + A[1] * ax + R[1] * rad + T[1] * tx - sag * t * t;
        O[2] = o[2] + A[2] * ax + R[2] * rad + T[2] * tx;
        O[3] = -R[0] * c + A[0] * sn;
        O[4] = -R[1] * c + A[1] * sn;
        O[5] = -R[2] * c + A[2] * sn;
        const e = 1 - ss(eyeL * 0.5, eyeL * 1.3, t + au * au * 0.12 - stripe * (1 - au) * (1 - t)),
          m = ss(0.5, 1.05, t + au * 0.15);
        const sh =
          tint *
          mix(F.deep ?? 0.7, F.top || 1, ss(0.05, 0.75, t)) *
          (1 - (F.edge || 0) * ss(0.3, 1, u * (F.edgeS || 1))) *
          2 ** (form * lit * mix(1, 0.6, ss(0.6, 1, t)));
        for (let q = 0; q < 3; q++) {
          const b = mix(P.c[q], P.tip[q], m);
          O[6 + q] = mix(b, P.eye[q], e) * sh;
        }
        O[9] = mix(F.ao0 ?? 0.62, 1, ss(0, 0.55, t));
      };
    const v0 = grid(B, nv, nu, at, sw, 0.5, F.rows);
    rec.petals.push({
      i,
      i0,
      i1: B.ni,
      v0,
      v1: B.n,
      at,
      az,
      R,
      T,
      L,
      a0,
      a1,
      a2,
      kk,
      ang,
      sp: sp.slice(),
      N,
      Wm,
      fuse,
      ov,
      cup,
      keel,
      wave,
      wn,
      ph,
      tw,
      tint,
      eyeL,
      prof,
      stripe,
      lit,
    });
  }
  rec.i1 = B.ni;
  rec.v1 = B.n;
}

function reach(from, to, d, bow = [0, 0, 0], n = 8) {
  const L = dist(from, to),
    h = [to[0] - from[0], 0, to[2] - from[2]];
  const p1 = add(mad(add(from, mul(h, 0.45)), UP, L * 0.4), bow),
    p2 = mad(to, norm(d), -L * 0.3);
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    o.push(
      [0, 1, 2].map((k) => u * u * u * from[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * to[k]),
    );
  }
  return o;
}

const facing = (turn = 0, tilt = 60) => {
  const a = turn * D2R,
    t = tilt * D2R;
  return [Math.sin(a) * Math.sin(t), Math.cos(t), Math.cos(a) * Math.sin(t)];
};
const foot = (C, to, k = 0.25) => [to[0] * k + C.r.g(0.015), -0.02, to[2] * k + C.r.g(0.015)];

const CUP = {
  n: 5,
  L: 0.062,
  W: 0.42,
  r0: 0.08,
  a0: 1.05,
  a1: 0.95,
  k: 1.0,
  a2: -0.45,
  fuse: 0.1,
  free: 0.25,
  ov: 1.5,
  prof: outline(0.62, 0.25, 0.75, 1.1),
  cup: 0.4,
  keel: 0.04,
  wave: 0.08,
  wn: 2.2,
  crinkle: 0.04,
  skew: 0.16,
  jit: 0.08,
  tw: 0.1,
  eyeL: 0.34,
  stripe: 0.2,
  kind: 2,
  nv: 12,
  nu: 10,
  tr: 0.5,
  ao0: 0.45,
  droop: 0.3,
  wrap: 0.85,
  deep: 0.46,
  top: 1.08,
  form: 0.8,
  edge: 0.3,
  edgeS: -1,
  ajit: 0.1,
  rows: (t) => 1 - (1 - t) ** 1.25,
};
const SPECIES = {
  cup: {
    leaf: {
      mode: 1,
      cls: 21,
      tag: 2,
      tr: 0.5,
      c: [0.021, 0.05, 0.019],
      stem: [0.048, 0.056, 0.027],
      w: 0.28,
      prof: outline(0.38, 0.2, 1.5, 0.6),
      bend: 0.8,
      bk: 1.3,
      cup: 0.16,
      fold: 0.25,
      wave: 0.1,
      wn: 2.5,
      rib: 0.25,
      nv: 7,
      nu: 4,
      twJ: 0.35,
    },
    grow(C, S) {
      const r = C.r,
        mains = [];
      for (const s of S.stems) {
        const k = s.k || 1,
          A = facing(s.turn || 0, s.tilt ?? 55),
          st = s.stage ?? 1;
        const e = mad(s.at, A, -0.02 * k),
          d = norm(add(A, [0, 0.9, 0]));
        let f = foot(C, e, 0.2),
          w0 = 0;
        if (s.from != null && mains[s.from]) {
          f = along(mains[s.from], s.u || 0.5);
          w0 = 0.4;
        }
        const P = reach(f, e, d, [r.g(0.03), 0, r.g(0.03)], C.n(8, 4));
        mains.push(P);
        C.stem(P, w0 ? 0.0035 : 0.006, 0.0028, { w0, w1: 0.8, c0: [0.055, 0.052, 0.03] });
        shootLeaves(C, P, s.leaves ?? (w0 ? 7 : 13), 0.105 * (s.lk || 1), w0, s.top ?? 0.88);
        C.sw = 0.8;
        const old = ss(1.1, 1.6, st),
          Pv = aged(vary(C.P, r, s.dose || 1, old, s.gain || 1), C.P.grade, s.youth ?? 0.5);
        if (st <= 0) continue;
        C.st();
        {
          const i0 = C.B.ni,
            v0 = C.B.n;
          spindle(C.B, mad(e, A, -0.016 * k), A, 0.02 * k, 0.009 * k, {
            n: 3,
            seg: C.n(6, 4),
            c0: C.leaf.stem,
            w0: C.sw,
          });
          C.rec.push({ type: 'calyx', i0, i1: C.B.ni, v0, v1: C.B.n, e, A, k });
        }
        const open = s.open ?? ss(0.3, 0.95, st);
        corolla(C, e, A, UP, CUP, Pv, open, old, { k });
        const cor = C.rec[C.rec.length - 1];
        cor.stem = s;
        cor.idx = mains.length - 1;
        if (st > 0.7 && !C.lod) {
          const L = CUP.L * k * 0.8 * mix(0.7, 1, ss(0.5, 1, open)),
            tip = mad(mad(e, A, L), UP, L * 0.15);
          const i0 = C.B.ni,
            v0 = C.B.n;
          cor.col = { L, tip, i0, v0, anth: [] };
          C.pet(9, 0.3, 0.4);
          tube(C.B, bez(e, mad(e, A, L * 0.6), tip, 3), (t) => mix(0.0026, 0.0014, t) * k, 5, {
            c0: Pv.eye,
            c1: Pv.c,
            w0: C.sw,
            a0: 0.8,
            a1: 1,
          });
          for (let i = 0; i < 12; i++) {
            const p = mix3(mix3(e, tip, 0.6), tip, i / 12),
              o = mad(p, dirAE(i * GOLD, r.g(0.5)), 0.0045 * k);
            cor.col.anth.push({ p, o, v: C.B.n });
            spindle(C.B, o, norm(sub(o, p)), 0.0034 * k, 0.0017 * k, {
              n: 2,
              seg: 4,
              c0: [0.24, 0.15, 0.07],
              w0: C.sw,
              a0: 1,
            });
          }
          cor.col.i1 = cor.i1 = C.B.ni;
          cor.col.v1 = cor.v1 = C.B.n;
        }
      }
      for (const s of S.bare || []) {
        const f = foot(C, s, 0.3),
          P = reach(f, s, norm([s[0] * 1.5, 0.6, s[2]]), [0, 0.04, 0], C.n(6, 3));
        C.stem(P, 0.0045, 0.002, { w0: 0, w1: 0.6 });
        shootLeaves(C, P, 12, 0.105 * (S.lk || 1), 0, 1);
        const b = along(P, 0.7),
          sd = r.sign(),
          e = add(s, [sd * r.r(0.07, 0.11), -r.r(0.02, 0.06), r.g(0.04)]),
          Q = reach(b, e, norm([sd, 0.5, 0]), [0, 0.02, 0], C.n(4, 2));
        C.stem(Q, 0.0028, 0.0016, { w0: 0.4, w1: 0.6 });
        shootLeaves(C, Q, 7, 0.09 * (S.lk || 1), 0.4, 1);
      }
    },
  },
};

function shootLeaves(C, P, n, L, w0, top = 0.93) {
  const r = C.r,
    a0 = r() * TAU;
  n = C.n(n, Math.ceil(n * 0.6));
  for (let i = 0; i < n; i++) {
    const u = (i + r() * 0.6) / n,
      t = mix(w0 ? 0.25 : 0.62, top, u),
      p = along(P, t),
      d = dirAE(a0 + i * GOLD + r.g(0.3), r.r(0.0, 0.7) + (top >= 1 ? u * 0.35 : 0));
    C.sw = mix(w0, 0.75, t);
    const l = L * r.r(0.7, 1.2) * mix(1.1, 0.65, u),
      e = mad(p, d, l * 0.25);
    if (!C.lod) C.stem([p, e], 0.0015, 0.0012, { seg: 3 });
    leaf(C, e, add(d, [0, -0.3, 0]), l, { age: mix(0.62, 0.3, u) + r.g(0.06), bend: r.r(0.5, 1.2), face: [0, 1, 0.4] });
  }
}

export function grow(S) {
  const D = SPECIES[S.sp],
    C = new Ctx(S.seed || 1, S.lod || 0, palette(S.pal), { ...D.leaf, ...(S.leaf || {}) });
  D.grow(C, S);
  return { g: C.B.build(), rec: C.rec };
}
