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
import { SHAPE_K, denseLeaf, denseBell, denseBud, denseCalyx, crowd } from './spikes-form.js';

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
    this.D = new Buf(lod ? 1024 : 40000);
    this.D.w = [0, 0, 0, 0];
    this.ref = [];
    this.organs = [];
    this.seed = seed;
    this.K = SHAPE_K;
  }
  open(kind) {
    const a = this.B.n,
      i = this.B.ni,
      b = this.D.n;
    this.D.e = this.B.e;
    return (same, more) => {
      if (same) {
        const n = this.B.n - a,
          m = this.B.ni - i;
        this.D.room(n, m);
        this.D.d.set(this.B.d.subarray(a * 20, this.B.n * 20), b * 20);
        this.D.n += n;
        for (let k = 0; k < m; k++) this.D.I[this.D.ni++] = this.B.I[i + k] - a + b;
        for (let k = 0; k < n; k++) this.ref.push(a + k, a + k, 0, 1);
      }
      this.organs.push({ kind, a, n: this.B.n - a, b, m: this.D.n - b, ...more });
    };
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
    const end = this.open('stem');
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
    end(true);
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
  const end = C.open('leaf'),
    r0 = C.B.n;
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
  if (C.lod || C.K.leaves === 0) return end(true);
  denseLeaf(C, { o, X, Y, Z, L, W, asym, tw, side, N, sp, c, prof, cup, fold, wave, ph, wn, nv, nu, ao, sw, S, r0 });
  end(false);
}

const SUNL = [0.727, 0.669, -0.155];

function bell(C, o, A, U, F, P, open = 1, old = 0, k = 1) {
  const r = C.r,
    B = C.B,
    L = F.L * k * mix(0.7, 1, open),
    R = F.R * k;
  A = norm(A);
  const V = flat(U || UP, A),
    Wd = cross(A, V);
  const nv = C.n(6, 3),
    nu = C.n(15, 6),
    tint = r.r(0.92, 1.06);
  C.pet(F.kind ?? 1, 0.3 + old * 0.6, F.tr ?? 0.65);
  const end = C.open('bell'),
    v0 = B.n,
    i0 = B.ni;
  B.room((nv + 1) * (nu + 1), nv * nu * 6);
  for (let j = 0; j <= nv; j++) {
    const t = 1 - (1 - j / nv) ** 1.3;
    for (let i = 0; i <= nu; i++) {
      const th = (i / nu) * TAU,
        c = Math.cos(th),
        s = Math.sin(th);
      const lip = (0.5 - 0.5 * c) ** 2,
        lobe = 0.5 + 0.5 * Math.cos(th * 5 + Math.PI);
      const tt = t * (1 + (F.lip ?? 0.22) * lip * open * ss(0.5, 1, t) + 0.07 * lobe * ss(0.7, 1, t));
      let rad =
        R *
        (0.3 + 0.7 * Math.sin(Math.min(1, t / 0.55) * 1.5708) ** 0.75) *
        (1 - 0.08 * ss(0.5, 0.75, t)) *
        (1 + (F.flare ?? 0.35) * open * ss(0.74, 1, t) ** 1.6 * (0.7 + 0.6 * lobe));
      rad *= mix(1, mix(1, 0.25, ss(0.55, 1, t)), 1 - open) * (1 - 0.2 * old);
      const ax = tt * L,
        dn = (F.bow ?? 0.12) * L * t * t;
      const rv = c * rad * 0.92 - dn,
        rw = s * rad * 1.06;
      const m = ss(0.6, 1, t),
        e = ss(0.8, 1, t) * lip;
      const nl = (V[0] * c + Wd[0] * s) * SUNL[0] + (V[1] * c + Wd[1] * s) * SUNL[1] + (V[2] * c + Wd[2] * s) * SUNL[2];
      const sh = tint * mix(0.68, 1.04, ss(0, 0.7, t)) * (0.93 + 0.08 * c) * 2 ** ((F.form || 0) * nl);
      const col = [0, 1, 2].map(
        (q) => mix(mix(mix(P.tube[q], P.c[q], ss(0, 0.35, t)), P.tip[q], m * 0.7), P.eye[q], e * 0.5) * sh,
      );
      B.v(
        o[0] + A[0] * ax + V[0] * rv + Wd[0] * rw,
        o[1] + A[1] * ax + V[1] * rv + Wd[1] * rw,
        o[2] + A[2] * ax + V[2] * rv + Wd[2] * rw,
        V[0] * c + Wd[0] * s,
        V[1] * c + Wd[1] * s,
        V[2] * c + Wd[2] * s,
        Math.abs((i / nu) * 2 - 1),
        t,
        col[0],
        col[1],
        col[2],
        mix(0.7, 1, ss(0, 0.6, t)),
        C.sw,
        0.3 * t,
      );
    }
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = v0 + j * (nu + 1) + i,
        b = a + 1,
        c = a + nu + 1,
        d = c + 1;
      B.t(a, b, d);
      B.t(a, d, c);
    }
  B.smooth(v0, i0);
  denseBell(C, { o, A, V, Wd, F, P, open, old, k, L, R, tint, nv, nu, r0: v0, SUNL });
  end(false, { o, A, L, R, open });
}

function bud(C, o, d, L, R, P, green = 0.3, k = 0.8) {
  C.pet(9, 0.2, 0.4);
  const g = C.leaf.stem,
    c0 = mix3(P.tube, g, 0.5 + green * 0.5),
    c1 = mix3(P.bud, g, green * 0.6);
  const end = C.open('bud'),
    r0 = C.B.n,
    cf = (t) => mix3(c0, c1, ss(0.05, 0.6, t));
  spindle(C.B, o, norm(d), L, R, { n: C.n(5, 3), seg: C.n(L > 0.05 ? 7 : 5, 4), k, cf, w0: C.sw, a0: 0.8, a1: 1 });
  denseBud(C, { o, d: norm(d), L, R, k, cf, r0 });
  end(false, { o, A: norm(d), L, R });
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

const BELL = { L: 0.038, R: 0.0108, lip: 0.22, flare: 0.38, bow: 0.12, kind: 1, tr: 0.6, form: 0.45 };
export const SPECIES = {
  spike: {
    leaf: {
      mode: 1,
      cls: 21,
      tag: 0,
      tr: 0.5,
      c: [0.022, 0.052, 0.019],
      stem: [0.04, 0.058, 0.025],
      w: 0.21,
      prof: outline(0.4, 0.12, 1.4, 0.9),
      bend: 1.0,
      bk: 1.4,
      cup: 0.2,
      fold: 0.25,
      wave: 0.14,
      wn: 3,
      rib: 0.3,
      nv: 9,
      nu: 4,
      twJ: 0.35,
    },
    grow(C, S) {
      const r = C.r;
      for (const s of S.stems) {
        const k = s.k || 1,
          len_ = (s.len || 0.24) * k,
          d = norm(s.d || [s.at[0] * 0.5, 1, s.at[2] * 0.4]);
        const base = mad(s.at, d, -len_),
          f = foot(C, base, 0.3),
          P = reach(f, base, d, [r.g(0.02), 0, r.g(0.02)], C.n(8, 4));
        C.stem(P, 0.0055, 0.004, { w0: 0, w1: 0.7 });
        spikeLeaves(C, P, s.leaves ?? 13, s.lk || 1);
        const bendv = s.bend || [d[0] * 0.03 + r.g(0.006), 0, 0],
          Q = bez(base, mad(base, d, len_ * 0.55), add(mad(base, d, len_), add(bendv, s.lean || [0, 0, 0])), C.n(6, 3));
        C.stem(Q, 0.004, 0.0012, { w0: 0.7, w1: 1, a0: 0.9, a1: 0.95 });
        const face = facing(s.turn || 0, 90),
          n = Math.round((s.n || 28) * (C.lod ? 0.6 : 1)),
          stage = s.stage ?? 0.62,
          ph = r() * TAU;
        for (let i = 0; i < n; i++) {
          const t = (i / n) ** 0.9 * 0.98,
            p = along(Q, t),
            T = tanAt(Q, t);
          const age = stage + 0.42 - t * 1.05 + r.g(0.03);
          const sp = ((ph + i * 0.382) % 1) * 2 - 1,
            az = (sp * 1.7 + r.g(0.08)) * (s.spread || 1);
          const out = flat(rot(face, T, az), T),
            sz = k * mix(1.1, 0.5, t ** 1.2) * r.r(0.94, 1.06) * (C.lod ? 1.2 : 1);
          C.sw = mix(0.7, 1, t);
          const nod = ss(0.15, 0.75, age) + (age > 1.05 ? 0.2 : 0);
          const dir = norm(
            add(mul(out, 1), mul(T, mix(1.5, -0.55, clamp(nod)) - 0.3 * clamp(nod - 1, 0, 1) + r.g(0.06))),
          );
          const e = mad(mad(p, out, 0.007 * sz), T, 0.004);
          if (!C.lod) {
            C.stem([p, e], 0.0013, 0.0011, { seg: 3 });
            if (age >= 0.28) {
              const end = C.open('calyx'),
                r0 = C.B.n,
                co = mad(e, dir, -0.002);
              spindle(C.B, co, dir, BELL.L * sz * 0.3, BELL.R * sz * 0.62, {
                n: 2,
                seg: 5,
                c0: C.leaf.stem,
                w0: C.sw,
                a0: 0.8,
              });
              denseCalyx(C, { e, dir, T, sz, r0, F: BELL, open: ss(0.25, 0.55, age) });
              end(false);
            }
          }
          const Pv = aged(vary(C.P, r, s.dose || 1, ss(1.0, 1.3, age), s.gain || 1), C.P.grade, Math.min(1, t / 0.8));
          if (age < 0.28) bud(C, e, dir, BELL.L * sz * 0.8, BELL.R * sz * 0.8, Pv, clamp(0.45 - age * 2, 0.05, 0.75));
          else bell(C, e, dir, T, BELL, Pv, ss(0.25, 0.55, age), ss(1.0, 1.3, age), sz);
        }
      }
      rosette(C, S.rosette ?? 6, 0.26, { el: [0.6, 1.1], bend: 1.3 });
      for (const b of S.bare || []) {
        const f = foot(C, b, 0.3),
          P = reach(f, b, norm([b[0] * 0.6, 1, b[2] * 0.5]), [0, 0, 0], C.n(6, 3));
        C.stem(P, 0.005, 0.0025, { w0: 0, w1: 0.6 });
        spikeLeaves(C, P, S.bareN || 13, S.lk || 1, 1);
      }
    },
  },
};
function rosette(C, n, L, o = {}) {
  const r = C.r,
    a0 = r() * TAU;
  n = C.n(n, Math.ceil(n * 0.6));
  for (let i = 0; i < n; i++) {
    const t = i / n;
    C.sw = 0.15;
    leaf(
      C,
      [0, 0.03 + t * 0.12, 0],
      dirAE(a0 + i * GOLD, mix(o.el[0], o.el[1], t) + r.g(0.1)),
      L * r.r(0.85, 1.15) * mix(1.1, 0.85, t),
      { age: mix(0.65, 0.3, t), bend: o.bend },
    );
  }
}

function spikeLeaves(C, P, n, k, bare) {
  const r = C.r,
    a0 = r() * TAU;
  n = Math.round(n * (C.lod ? 0.6 : 1));
  for (let i = 0; i < n; i++) {
    const u = i / Math.max(1, n - 1),
      t = mix(0.55, bare ? 1 : 0.96, u ** 0.9),
      az = a0 + i * GOLD + r.g(0.25);
    C.sw = 0.7 * t;
    leaf(
      C,
      along(P, t),
      dirAE(az, mix(0.45, bare ? 0.95 : 0.8, u) + r.g(0.12)),
      mix(0.19, bare ? 0.1 : 0.075, u) * k * r.r(0.8, 1.15),
      { age: mix(0.6, bare ? 0.42 : 0.35, u) + r.g(0.05), bend: mix(1.3, 0.8, u) + r.g(0.12), face: [0, 1, 0.5] },
    );
  }
}

export function grow(S, K = {}) {
  const D = SPECIES.spike,
    C = new Ctx(S.seed || 1, S.lod || 0, palette(S.pal), { ...D.leaf, ...(S.leaf || {}) });
  C.K = { ...SHAPE_K, ...K };
  D.grow(C, S);
  crowd(C);
  const out = { ref: C.B.build(), g: C.D.build(), map: Float32Array.from(C.ref), organs: C.organs };
  C.B = C.D = C.ref = null;
  return out;
}
