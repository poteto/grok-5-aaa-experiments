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
  tube as tube7,
  spindle as spindle7,
} from '../../focus/foliage/j7/atelier-flowers/lib.js';

export const FORM = {
  cup: 0.65,
  keel: 0.7,
  roll: 0.3,
  curl: 0.65,
  curl0: 0.5,
  curlIn: 0.45,
  back: 0.22,
  len: 1.04,
  twist: 0.12,
  mid: 0.1,
  unpaint: 0.35,
  hold: 0.7,
  gap: 0.0018,
  wrap: 0.55,
  wide: 1.0,
  wideIn: 1.14,
  point: 0.6,
  wave: 0.06,
  form: 0.6,
  deep: 0.34,
  cav: 0.5,
  reach: 0.013,
  fold: 0.1,
  inAo: 0.5,
  gain: 1.06,
  lift: 1.0,
  nv: 28,
  nu: 16,
  lfold: 0.36,
  lrib: 0.09,
  lnv: 20,
  lnu: 10,
};
let DENSE = false,
  ORG = null,
  SHADE = null;
const mark = (B, kind, nv = 0, nu = 0, extra = {}) => {
  ORG.push({ kind, v0: B.n, i0: B.ni, nv, nu, ...extra });
};
const tube = (B, P, rad, seg, o) => {
  mark(B, 'tube', P.length - 1, seg);
  tube7(B, P, rad, seg, o);
};
const spindle = (B, p, dir, L, R, o) => {
  mark(B, 'tube', o.n || 5, o.seg || 5);
  spindle7(B, p, dir, L, R, o);
};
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
    const c = o.c0 || this.leaf.stem;
    if (DENSE) {
      const Q = [],
        m = 2;
      for (let i = 0; i <= (P.length - 1) * m; i++) Q.push(along(P, i / ((P.length - 1) * m)));
      tube(this.B, Q, (t) => mix(r0, r1, t), 8, {
        c0: c,
        c1: o.c1 || mul(c, 1.15),
        w0: o.w0 ?? this.sw,
        w1: o.w1 ?? o.w0 ?? this.sw,
        a0: o.a0 ?? 0.75,
        a1: o.a1 ?? 0.92,
        cf: o.cf,
      });
      return;
    }
    tube(this.B, P, (t) => mix(r0, r1, t), o.seg || this.n(r0 > 0.006 ? 7 : 5, 3), {
      c0: c,
      c1: o.c1 || mul(c, 1.15),
      w0: o.w0 ?? this.sw,
      w1: o.w1 ?? o.w0 ?? this.sw,
      a0: o.a0 ?? 0.75,
      a1: o.a1 ?? 0.92,
      cf: o.cf,
    });
  }
}

const TMP = new Float64Array(10);
function grid(B, nv, nu, at, sw, fl = 0, rows, cols, kind = 'grid') {
  mark(B, kind, nv, nu);
  B.room((nv + 1) * (nu + 1), nv * nu * 6);
  const v0 = B.n,
    i0 = B.ni;
  for (let j = 0; j <= nv; j++) {
    const t = rows ? rows(j / nv) : j / nv;
    for (let i = 0; i <= nu; i++) {
      let u = (i / nu) * 2 - 1;
      if (cols) u = cols(u);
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

const midCols = (u) => Math.sign(u) * Math.abs(u) ** 1.35;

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
  if (DENSE) {
    leafD(C, o, L, S, X, Y, Z, W, asym, tw, side, sp, N, c, prof, cup, fold, ao, sw, nv, nu);
    return;
  }
  grid(
    C.B,
    nv,
    nu,
    (t, u, O) => {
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
    },
    sw,
    1,
    (t) => mix(t, 0.5 - 0.5 * Math.cos(Math.PI * t), 0.4),
  );
}
function leafD(C, o, L, S, X, Y, Z, W, asym, tw, side, sp, N, c, prof, cup, fold, ao, sw, nv0, nu0) {
  const big = nv0 >= 12,
    nv = big ? FORM.lnv : nu0 < 4 ? 6 : 12,
    nu = big ? FORM.lnu : nu0 < 4 ? 4 : 6,
    k = nu0 < 4 ? 0 : 1;
  const fold2 = fold + FORM.lfold * k * (big ? 1 : 0.8);
  grid(
    C.B,
    nv,
    nu,
    (t, u, O) => {
      const f = t * N,
        j = Math.min(N - 1, f | 0),
        g = f - j,
        a = mix(sp[j * 3 + 2], sp[j * 3 + 5], g),
        ca = Math.cos(a),
        sa = Math.sin(a);
      const hw = Math.max(0.004, prof(t)) * W * (1 + (u < 0 ? asym : -asym)),
        au = Math.abs(u),
        fall = 1.2 - 0.6 * t;
      const h0 = hw * (fold * au + cup * u * u) * fall;
      const rib = Math.exp((-au * au) / 0.012) * (1 - 0.7 * t) * k;
      let x = u * hw,
        h = h0 + hw * (fold2 - fold) * (au - 0.45) * fall * ss(0, 0.15, t) + FORM.lrib * W * rib * ss(0, 0.1, t);
      if (tw) {
        const q = tw * t,
          cq = Math.cos(q),
          sq = Math.sin(q),
          x2 = x * cq - h * sq;
        h = x * sq + h * cq;
        x = x2;
      }
      x += side * t * t * L;
      const ly = mix(sp[j * 3], sp[j * 3 + 3], g) * L - h * sa,
        lz = mix(sp[j * 3 + 1], sp[j * 3 + 4], g) * L + h * ca;
      O[0] = o[0] + X[0] * x + Y[0] * ly + Z[0] * lz;
      O[1] = o[1] + X[1] * x + Y[1] * ly + Z[1] * lz;
      O[2] = o[2] + X[2] * x + Y[2] * ly + Z[2] * lz;
      if (O[1] < 0.015) O[1] = 0.015;
      O[3] = Z[0] * ca - Y[0] * sa;
      O[4] = Z[1] * ca - Y[1] * sa;
      O[5] = Z[2] * ca - Y[2] * sa;
      const rb = nu0 >= 4 ? (S.rib ?? 0.25) * (1 - t) * Math.max(0, 1 - au * 2) : 0,
        sh = 0.82 + 0.28 * t;
      O[6] = c[0] * sh * (1 + rb * 1.6);
      O[7] = c[1] * sh * (1 + rb);
      O[8] = c[2] * sh * (1 + rb * 0.6);
      O[9] = ao * mix(0.82, 1, ss(0, 0.6, t));
    },
    sw,
    1,
    (t) => mix(t, 0.5 - 0.5 * Math.cos(Math.PI * t), 0.4),
    midCols,
    'leaf',
  );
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
    if (DENSE) {
      tepalD(C, o, A, R, T, F, P, {
        open,
        inner,
        L,
        L0,
        n,
        a0,
        a1,
        kk,
        a2,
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
        sag,
        lit,
        form,
        sw,
        i,
      });
      continue;
    }
    grid(
      B,
      nv,
      nu,
      (t, u, O) => {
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
      },
      sw,
      0.5,
      F.rows,
    );
  }
}

const rows7 = Array.from({ length: 11 }, (_, j) => mix(j / 10, (j / 10) ** 0.8, 0.5));
function shape7(prof, t) {
  let j = 0;
  while (j < 9 && rows7[j + 1] < t) j++;
  const a = rows7[j],
    b = rows7[j + 1];
  return mix(prof(a), prof(b), (t - a) / (b - a));
}
function spine(N, L, r, ang) {
  const sp = new Float64Array((N + 1) * 3);
  let s = 0;
  for (let j = 0; j <= N; j++) {
    sp[j * 3] = s;
    sp[j * 3 + 1] = r;
    sp[j * 3 + 2] = ang(j / N);
    if (j < N) {
      const m = ang((j + 0.5) / N),
        l = L((j + 0.5) / N) / N;
      s += Math.cos(m) * l;
      r = Math.max(0.0005, r + Math.sin(m) * l);
    }
  }
  return sp;
}
function tepalD(C, o, A, R, T, F, P, q) {
  const { open, inner, L, L0, n, a0, a1, kk, a2, fuse, ov, wn, ph, tw, tint, eyeL, prof, stripe, sag, lit, form, sw } =
    q;
  const M = FORM,
    sz = L0 / 0.08,
    live = ss(0.5, 1, open),
    N = 48;
  const j1 = Math.sin(ph * 12.9898),
    j2 = Math.sin(ph * 78.233);
  const aM = mix(a0 * 0.4 - 0.25, F.a1 - 0.03, open),
    LM = L0 * 0.985 * mix(0.8, 1, open);
  const own = (t) => ss(0.62, 1, t);
  const curl = M.curl * live * (inner ? M.curlIn : 1.3) * (1 + 0.2 * j1);
  const ang = (t) =>
    a0 +
    (mix(aM, a1, own(t) * 1.4) - a0) * t ** kk +
    a2 * ss(0.6, 1, t) +
    M.curl * live * M.curlIn * clamp((t - M.curl0) / (1 - M.curl0)) ** 1.6 +
    (curl - M.curl * live * M.curlIn) * clamp((t - 0.64) / 0.36) ** 1.3 -
    M.curl * live * M.back * ss(0.2, 0.55, t) * (1 - 0.5 * ss(0.6, 1, t));
  const sp = spine(N, (t) => mix(LM, L, own(t)) * mix(1, M.len, ss(0.5, 0.8, t)), F.r0 * L0 * 0.9, ang);
  const Wm = q.Wm * M.wide * (inner ? M.wideIn : 1),
    W0 = L0 * F.W * mix(0.8, 1, open);
  const wave = (q.wave + (M.wave - 0.03) * (0.4 + 0.6 * open)) * Wm;
  const dk = inner ? 0.9 : 1.15,
    roll = M.roll * live * (0.85 + 0.3 * j2) * (inner ? 0.8 : 1.15);
  const gap = M.gap * sz,
    twist = (M.twist + tw * 1.5) * (0.4 + 0.6 * live);
  grid(
    C.B,
    M.nv,
    M.nu,
    (t, u, O) => {
      const f = t * N,
        k = Math.min(N - 1, f | 0),
        g = f - k,
        s_ = mix(sp[k * 3], sp[k * 3 + 3], g),
        r_ = mix(sp[k * 3 + 1], sp[k * 3 + 4], g),
        a = mix(sp[k * 3 + 2], sp[k * 3 + 5], g);
      const c = Math.cos(a),
        sn = Math.sin(a),
        au = Math.abs(u);
      const room = (Math.PI / n) * Math.max(r_, 0.002) * (ov + 0.15);
      const free = ss(fuse, fuse + (F.free ?? 0.3), t);
      const pr = mix(prof(t), shape7(prof, t), M.point);
      const pitch = (Math.PI / 3) * Math.max(r_, 0.002),
        hold = 1 - ss(M.hold, M.hold + 0.2, t);
      const cover = Math.min(pitch * (inner ? 1.0 : 1.25), Wm * 1.1) * hold;
      const hw = Math.max(0.0004, Math.max(mix(room, Wm * pr, free), cover));
      const vf = (Math.sqrt(u * u + 0.0016) - 0.04) / 0.9608,
        sec = mix(u * u, vf, M.keel);
      const blade = ss(0.22, 0.72, t);
      const D0 =
          M.cup *
          mix(0.6, 1, live) *
          W0 *
          blade *
          (1 - 0.5 * ss(0.75, 1, t)) *
          Math.min(1, 0.2 + (0.8 * r_) / (W0 * 1.3)),
        D = D0 * dk;
      const layer = ss(0.68, 1, t);
      const lift = inner ? mix(0.15, 0.35, layer) : mix(mix(0.6, 0.85, ss(0.3, 0.6, t)), 0.6, layer);
      let h = D0 * M.mid + D * (sec - lift) + gap * (inner ? 0.5 : -0.5) * mix(0.3, 1, ss(0.25, 0.6, t));
      const rl = clamp((au - 0.3) / 0.7) * ss(0.7, 0.93, t);
      h -= Math.min(hw, Wm) * roll * rl * rl;
      h += wave * Math.sin(t * wn * TAU + ph + (u < 0 ? 2 : 0)) * u * u * ss(0.72, 0.92, t);
      let x = u * hw * (1 - 0.06 * rl * rl * live - 0.5 * (D / Math.max(hw, W0 * 0.5)) ** 2 * 0.5 * layer);
      const ta = twist * ss(0.68, 1, t);
      h += x * Math.sin(ta);
      x *= Math.cos(ta);
      const wrap = mix(1, M.wrap, ss(0.7, 1, t));
      const th = x / Math.max(r_, 1e-4),
        rw = Math.max(0.0003, r_ - h * c);
      const rad = mix(r_ - h * c, rw * Math.cos(th), wrap),
        tx = mix(x, rw * Math.sin(th), wrap),
        ax = s_ + h * sn;
      O[0] = o[0] + A[0] * ax + R[0] * rad + T[0] * tx;
      O[1] = o[1] + A[1] * ax + R[1] * rad + T[1] * tx - sag * t * t;
      O[2] = o[2] + A[2] * ax + R[2] * rad + T[2] * tx;
      O[3] = -R[0] * c + A[0] * sn;
      O[4] = -R[1] * c + A[1] * sn;
      O[5] = -R[2] * c + A[2] * sn;
      const e = 1 - ss(eyeL * 0.5, eyeL * 1.3, t + au * au * 0.12 - stripe * (1 - au) * (1 - t)),
        m = ss(0.5, 1.05, t + au * 0.15);
      const sh =
        tint * mix(M.deep, F.top || 1, ss(0.05, 0.75, t)) * 2 ** (form * M.form * lit * mix(1, 0.6, ss(0.6, 1, t)));
      for (let z = 0; z < 3; z++) {
        const b = mix(P.c[z], P.tip[z], m);
        O[6 + z] = mix(b, P.eye[z], e) * sh;
      }
      O[9] = mix(F.ao0 ?? 0.62, 1, ss(0, 0.55, t));
    },
    sw,
    0.5,
    (t) => mix(t, 1 - (1 - t) ** 1.35, 0.7),
    midCols,
    'petal',
  );
  const Q = ORG[ORG.length - 1];
  Q.inner = inner;
  const d = C.B.d,
    w = M.nu + 1;
  if (M.unpaint)
    for (let j = 0; j <= M.nv; j++)
      for (let i = 0; i <= M.nu; i++) {
        const o = (Q.v0 + j * w + i) * 20,
          a = (Q.v0 + j * w + Math.max(0, i - 1)) * 20,
          b = (Q.v0 + j * w + Math.min(M.nu, i + 1)) * 20;
        const u = d[o + 6] * 2 - 1,
          t = d[o + 7];
        let tx = d[b] - d[a],
          ty = d[b + 1] - d[a + 1],
          tz = d[b + 2] - d[a + 2];
        const tl = Math.hypot(tx, ty, tz);
        if (tl < 1e-9) continue;
        tx /= tl;
        ty /= tl;
        tz /= tl;
        const nx = d[o + 3],
          ny = d[o + 4],
          nz = d[o + 5],
          dn = tx * nx + ty * ny + tz * nz;
        const k = 0.65 * u * M.unpaint * ss(0.3, 0.7, t),
          x = nx + (tx - nx * dn) * k,
          y = ny + (ty - ny * dn) * k,
          z = nz + (tz - nz * dn) * k,
          l = Math.hypot(x, y, z) || 1;
        d[o + 3] = x / l;
        d[o + 4] = y / l;
        d[o + 5] = z / l;
      }
}

function overlap(C, b0, sz) {
  const B = C.B,
    d = B.d,
    M = FORM,
    reach = M.reach * sz,
    v0 = ORG[b0].v0,
    v1 = B.n,
    S = new Float32Array(v1 - v0);
  const inn = [];
  for (let z = b0; z < ORG.length; z++) if (ORG[z].inner) inn.push(z);
  const end = (z) => ORG[z + 1]?.v0 ?? v1;
  let sum = 0,
    wsum = 0;
  for (let z = b0; z < ORG.length; z++) {
    const q = ORG[z];
    for (let v = q.v0; v < end(z); v++) {
      const o = v * 20,
        u = d[o + 6] * 2 - 1,
        t = d[o + 7];
      let s = M.fold * Math.exp(-u * u * 6) * ss(0.3, 0.55, t) * (1 - ss(0.75, 1, t));
      if (!q.inner && t > 0.3) {
        let best = reach * reach;
        for (const w of inn)
          for (let j = ORG[w].v0, e = end(w); j < e; j += 2) {
            const p = j * 20,
              dx = d[p] - d[o];
            if (dx > reach || dx < -reach) continue;
            const dy = d[p + 1] - d[o + 1],
              dz = d[p + 2] - d[o + 2],
              r2 = dx * dx + dy * dy + dz * dz;
            if (r2 < best) best = r2;
          }
        const near = 1 - Math.sqrt(best) / reach;
        s += M.cav * near * near * (3 - 2 * near) * ss(0.3, 0.5, t);
      }
      S[v - v0] = s;
      const w = ss(0.35, 0.6, t) + 0.05;
      sum += s * w;
      wsum += w;
    }
  }
  const mean = sum / wsum;
  for (let v = v0; v < v1; v++) {
    const o = v * 20,
      w = ss(0.35, 0.6, d[o + 7]),
      k = 1 + (mean * w - S[v - v0]);
    SHADE.push(v, k ** M.inAo);
    const c = k ** (1 - M.inAo);
    d[o + 8] *= c;
    d[o + 9] *= c;
    d[o + 10] *= c;
  }
}

function bud(C, o, d, L, R, P, green = 0.3, k = 0.8) {
  C.pet(9, 0.2, 0.4);
  const g = C.leaf.stem,
    c0 = mix3(P.tube, g, 0.5 + green * 0.5),
    c1 = mix3(P.bud, g, green * 0.6);
  if (!DENSE) {
    spindle(C.B, o, norm(d), L, R, {
      n: C.n(5, 3),
      seg: C.n(L > 0.05 ? 7 : 5, 4),
      k,
      cf: (t) => mix3(c0, c1, ss(0.05, 0.6, t)),
      w0: C.sw,
      a0: 0.8,
      a1: 1,
    });
    return;
  }
  lobed(C.B, o, norm(d), L, R, {
    n: 14,
    seg: 18,
    k,
    lobes: 3,
    depth: 0.1,
    twist: 0.5,
    cf: (t) => mix3(c0, c1, ss(0.05, 0.6, t)),
    w0: C.sw,
    a0: 0.8,
    a1: 1,
  });
}
function lobed(B, p, dir, L, R, o) {
  const { n, seg, k = 0.8, lobes = 3, depth = 0.1, twist = 0, flatK = 1, bend } = o;
  mark(B, 'tube', n, seg);
  B.room((n + 1) * seg, n * seg * 6);
  const v0 = B.n,
    i0 = B.ni,
    N = flat(o.side || UP, dir),
    Bn = cross(dir, N);
  const prof = o.prof || ((t) => Math.sin(Math.PI * (0.06 + 0.94 * t) ** k) ** 0.75);
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      c = o.cf ? o.cf(t) : o.c0,
      ao = mix(o.a0 ?? 0.9, o.a1 ?? o.a0 ?? 0.9, t),
      r = Math.max(R * 0.03, R * prof(t));
    const q = bend ? mad(mad(p, dir, L * t), bend, L * t * t) : mad(p, dir, L * t);
    for (let j = 0; j < seg; j++) {
      const an = (j / seg) * TAU,
        w = Math.cos(lobes * an + twist * t * lobes),
        m = 1 + depth * (o.seam ? -((0.5 + 0.5 * w) ** 6) * 1.5 + 0.3 : w);
      const ca = Math.cos(an),
        sa = Math.sin(an),
        dx = N[0] * ca + Bn[0] * sa,
        dy = N[1] * ca + Bn[1] * sa,
        dz = N[2] * ca + Bn[2] * sa;
      const ex = (N[0] * ca * flatK + Bn[0] * sa) * r * m,
        ey = (N[1] * ca * flatK + Bn[1] * sa) * r * m,
        ez = (N[2] * ca * flatK + Bn[2] * sa) * r * m;
      B.v(q[0] + ex, q[1] + ey, q[2] + ez, dx, dy, dz, 0.5 + 0.2 * ca, t, c[0], c[1], c[2], ao, o.w0, 0);
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < seg; j++) {
      const a = v0 + i * seg + j,
        b = v0 + i * seg + ((j + 1) % seg);
      B.t(a, b, b + seg);
      B.t(a, b + seg, a + seg);
    }
  B.smooth(v0, i0);
}
const bez3 = (a, b, c, d, n) => {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    o.push([0, 1, 2].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]));
  }
  return o;
};
function stamens(C, o, A, U, n, L, spread, curl, col, anth, ar) {
  if (C.lod) return;
  const r = C.r,
    V = flat(U, A),
    Wd = cross(A, V);
  for (let i = 0; i < n; i++) {
    const a = (i / n - 0.5) * spread * 2 + r.g(0.1),
      R = add(mul(V, -Math.cos(a)), mul(Wd, Math.sin(a)));
    const l = L * r.r(0.9, 1.08),
      e = mad(mad(o, A, l), R, l * 0.12),
      m = mad(mad(o, A, l * 0.6), R, l * curl);
    C.pet(9, 0.3, 0.3);
    if (!DENSE) {
      tube(C.B, bez(o, m, e, 3), ar * 0.35, 3, { c0: col, w0: C.sw, a0: 0.8, a1: 1 });
      spindle(C.B, mad(e, Wd, -ar * 1.5), Wd, ar * 3, ar, { n: 2, seg: 4, c0: anth, w0: C.sw, a0: 1 });
      continue;
    }
    const at = (x, y, z) => mad(mad(mad(o, A, x), V, y), Wd, z);
    const b2 = (i - (n - 1) / 2) / ((n - 1) / 2),
      jit = Math.sin(a * 91.7 + i);
    const tip = mix3(
      e,
      at(l * (i & 1 ? 1.0 : 0.95), l * (-0.07 + 0.04 * Math.abs(b2) + 0.02 * jit), l * 0.12 * b2),
      0.6,
    );
    const P = bez3(
      at(0, 0, l * 0.015 * b2),
      at(l * 0.4, -l * 0.1, l * 0.05 * b2),
      at(l * 0.78, -l * 0.14, l * 0.1 * b2),
      tip,
      8,
    );
    tube(C.B, P, (t) => ar * mix(0.45, 0.32, t), 5, { c0: col, w0: C.sw, a0: 0.8, a1: 1 });
    if (i === n >> 1) {
      const st = at(l * 1.06, l * -0.03, l * 0.02),
        S = bez3(o, at(l * 0.45, -l * 0.11, 0), at(l * 0.85, -l * 0.14, l * 0.01), st, 10);
      tube7(C.B, S, (t) => ar * mix(0.5, 0.36, t), 5, { c0: col, w0: C.sw, a0: 0.8, a1: 1 });
      const d = norm(sub(st, S[9])),
        e1 = flat(V, d),
        e2 = cross(d, e1);
      for (let z = 0; z < 3; z++)
        spindle7(
          C.B,
          st,
          norm(add(mul(d, 0.8), add(mul(e1, Math.cos(z * 2.094)), mul(e2, Math.sin(z * 2.094))))),
          ar * 1.3,
          ar * 0.4,
          { n: 3, seg: 5, c0: col, w0: C.sw, a0: 1 },
        );
    }
    const d = norm(add(add(mul(Wd, 1), mul(V, 0.6 * jit)), mul(A, 0.5 * Math.cos(i * 2.1))));
    lobed(C.B, mad(tip, d, -ar * 1.6), d, ar * 3.2, ar * 0.85, {
      n: 5,
      seg: 8,
      k: 1,
      lobes: 2,
      depth: 0.2,
      flatK: 0.85,
      side: A,
      bend: mul(A, 0.1),
      c0: anth,
      w0: C.sw,
      a0: 1,
      prof: (t) => Math.sin(Math.PI * (0.04 + 0.92 * t)) ** 0.5,
    });
  }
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
const TRUMPET = {
  n: 6,
  whorl: 1,
  wk: 0.95,
  L: 0.08,
  W: 0.27,
  r0: 0.05,
  a0: 0.16,
  a1: 1.1,
  k: 1.8,
  a2: 0.25,
  fuse: 0.32,
  free: 0.3,
  ov: 1.35,
  prof: outline(0.68, 0.3, 1.05, 0.8),
  cup: 0.3,
  keel: 0.12,
  wave: 0.03,
  wn: 1.4,
  tw: 0.05,
  eyeL: 0.4,
  stripe: 0.3,
  kind: 0,
  nv: 10,
  nu: 6,
  tr: 0.6,
  rows: (t) => mix(t, t ** 0.8, 0.5),
  ao0: 0.45,
  droop: 0.35,
  deep: 0.32,
  top: 1.05,
  form: 0.9,
};
const LANCE = outline(0.4, 0.3, 1.4, 0.8);

export const SPECIES = {
  trumpet: {
    leaf: {
      mode: 0,
      cls: 21,
      tag: 1,
      tr: 0.45,
      c: [0.02, 0.048, 0.02],
      stem: [0.04, 0.06, 0.027],
      w: 0.072,
      prof: (t) => (0.75 + 0.25 * ss(0, 0.3, t)) * (t < 0.72 ? 1 : Math.max(0, 1 - ((t - 0.72) / 0.28) ** 2) ** 0.65),
      bend: 1.5,
      bk: 1.6,
      cup: 0.35,
      fold: 0.1,
      twJ: 0.35,
      rollJ: 0.25,
      rib: 0.12,
      nv: 12,
      nu: 4,
    },
    grow(C, S) {
      const r = C.r;
      for (const s of S.stems) {
        const k = s.k || 1,
          d = norm(s.d || [s.at[0] * 0.4, 1, s.at[2] * 0.3]),
          f = foot(C, s.at, 0.3),
          P = reach(f, s.at, d, [r.g(0.015), 0, 0], C.n(8, 4));
        C.stem(P, 0.006, 0.0045, { w0: 0, w1: 0.8, c0: [0.045, 0.056, 0.027] });
        const nl = Math.round((s.leaves ?? 18) * (C.lod ? 0.6 : 1)),
          a00 = r() * TAU;
        for (let i = 0; i < nl; i++) {
          const u = i / Math.max(1, nl - 1),
            t = mix(0.6, s.top ?? 0.9, u);
          C.sw = 0.8 * t;
          leaf(
            C,
            along(P, t),
            dirAE(a00 + i * GOLD + r.g(0.2), mix(0.6, 0.95, u) + r.g(0.12)),
            mix(0.22, 0.1, u) * (s.lk || 1) * r.r(0.85, 1.15),
            { w: 0.12, prof: LANCE, age: mix(0.6, 0.35, u), bend: mix(1.6, 1.1, u), nv: 8, nu: 4, face: [0, 1, 0.4] },
          );
        }
        C.sw = 0.8;
        for (let i = 0; i < 2; i++)
          leaf(C, s.at, dirAE(i * 3.1 + 0.5, 0.9), 0.03 * k, {
            w: 0.16,
            prof: outline(0.35, 0.4, 1.3),
            bend: 0.8,
            nv: 4,
            nu: 2,
            age: 0.8,
          });
        for (const [turn, tilt, st = 1, kk = 1, pk = 1, youth = 0.5] of s.fl) {
          const A = facing(turn, tilt),
            ped = (s.ped || 0.06) * k * pk,
            e = mad(mad(s.at, A, ped), UP, 0.015 * k);
          C.stem(bez(s.at, mad(mad(s.at, A, ped * 0.45), UP, ped * 0.55), e, 4), 0.0028, 0.0024, { seg: C.n(4, 3) });
          const old = ss(1.1, 1.6, st),
            Pv = aged(vary(C.P, r, s.dose || 1, old, s.gain || 1), C.P.grade, youth),
            F = TRUMPET,
            sz = k * kk;
          C.st();
          if (DENSE)
            lobed(C.B, mad(e, A, -0.008), A, 0.011, 0.0038, {
              n: 5,
              seg: 9,
              lobes: 3,
              depth: 0.08,
              prof: (t) => 0.6 + 0.4 * Math.sin(Math.PI * t * 0.85),
              c0: C.leaf.stem,
              w0: C.sw,
            });
          else spindle(C.B, mad(e, A, -0.007), A, 0.012, 0.0045, { n: 2, seg: 5, c0: C.leaf.stem, w0: C.sw });
          if (st < 0.3) {
            bud(C, e, A, F.L * sz * 0.85, 0.011 * sz, Pv, 0.3, 1.1);
            continue;
          }
          const b0 = ORG.length;
          corolla(C, e, A, UP, F, Pv, ss(0.3, 0.95, st), old, { k: sz });
          for (let z = b0; z < ORG.length; z++) {
            ORG[z].bloom = b0;
            ORG[z].o = e;
            ORG[z].A = A;
          }
          if (DENSE) overlap(C, b0, sz);
          if (st > 0.7)
            stamens(
              C,
              mad(e, A, 0.01),
              A,
              UP,
              5,
              F.L * sz * 0.85,
              0.7,
              0.3,
              mix3(Pv.c, Pv.tip, 0.5),
              [0.26, 0.19, 0.08],
              0.0018 * sz,
            );
        }
      }
      const fans = S.fans ?? (S.bare ? S.bare.length : 3);
      for (let q = 0; q < fans; q++) {
        const fa = (S.fanAz ?? 0.3) + q * 1.1 + r.g(0.2),
          o = S.bare?.[q]
            ? [S.bare[q][0], 0, S.bare[q][2]]
            : q
              ? [Math.cos(fa + 1) * 0.12, 0, Math.sin(fa + 1) * 0.12]
              : [0, 0, 0],
          nl = C.n(S.leaves ?? 12, 6);
        for (let i = 0; i < nl; i++) {
          const age = 1 - i / nl,
            sd = i & 1 ? 0 : Math.PI;
          C.sw = 0.3;
          leaf(
            C,
            add(o, [0, 0.01 + i * 0.008, 0]),
            dirAE(fa + sd + r.g(0.3), mix(1.0, 1.45, 1 - age) + r.g(0.08)),
            (S.bare?.[q] ? S.bare[q][1] * 1.2 : S.leafLen || 0.55) * r.r(0.8, 1.1) * mix(1, 0.75, (1 - age) ** 2),
            { age: 0.3 + age * 0.4, bend: mix(1.7, 0.9, 1 - age), dmg: i === 0 && !q ? 0.12 : 0 },
          );
        }
      }
    },
  },
};

export function grow(S, dense = false) {
  DENSE = dense;
  ORG = [];
  SHADE = [];
  try {
    const D = SPECIES[S.sp],
      C = new Ctx(S.seed || 1, S.lod || 0, palette(S.pal), { ...D.leaf, ...(S.leaf || {}) });
    D.grow(C, S);
    const g = C.B.build(),
      org = ORG,
      n = g.position.length / 3;
    org.forEach((q, i) => {
      q.v1 = org[i + 1]?.v0 ?? n;
      q.i1 = org[i + 1]?.i0 ?? g.index.length;
    });
    const shade = new Float32Array(n).fill(1);
    for (let i = 0; i < SHADE.length; i += 2) shade[SHADE[i]] = SHADE[i + 1];
    return { g, org, shade };
  } finally {
    DENSE = false;
    ORG = null;
    SHADE = null;
  }
}
