import { add, sub, mul, mad, dot, cross, norm, mix3, clamp, mix, ss, D2R, UP, perp, tab } from './vec.js';
import { SPECIES, BANK, M_DEAD, M_STEM } from './species.js';

export class Buf {
  constructor(n = 8192) {
    this.n = 0;
    this.ni = 0;
    this.cap = 0;
    this.alloc(n);
  }
  alloc(n) {
    const g = (o, k) => {
      const a = new Float32Array(n * k);
      if (o) a.set(o);
      return a;
    };
    this.P = g(this.P, 3);
    this.N = g(this.N, 3);
    this.U = g(this.U, 2);
    this.C = g(this.C, 4);
    this.W = g(this.W, 4);
    this.E = g(this.E, 4);
    const I = new Uint32Array(n * 6);
    if (this.I) I.set(this.I);
    this.I = I;
    this.cap = n;
  }
  need(k) {
    if (this.n + k > this.cap) this.alloc(Math.max(this.cap * 2, this.n + k));
  }
  v(p, n, u, v, c, ao, w, e) {
    const i = this.n++,
      a = i * 3,
      b = i * 4;
    this.P[a] = p[0];
    this.P[a + 1] = p[1];
    this.P[a + 2] = p[2];
    this.N[a] = n[0];
    this.N[a + 1] = n[1];
    this.N[a + 2] = n[2];
    this.U[i * 2] = u;
    this.U[i * 2 + 1] = v;
    this.C[b] = c[0];
    this.C[b + 1] = c[1];
    this.C[b + 2] = c[2];
    this.C[b + 3] = ao;
    this.W[b] = w[0];
    this.W[b + 1] = w[1];
    this.W[b + 2] = w[2];
    this.W[b + 3] = w[3];
    this.E[b] = e[0];
    this.E[b + 1] = e[1];
    this.E[b + 2] = e[2];
    this.E[b + 3] = e[3];
    return i;
  }
  t(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const I = new Uint32Array(this.I.length * 2);
      I.set(this.I);
      this.I = I;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  done() {
    const n = this.n;
    return {
      position: this.P.slice(0, n * 3),
      normal: this.N.slice(0, n * 3),
      uv: this.U.slice(0, n * 2),
      color: this.C.slice(0, n * 4),
      wind: this.W.slice(0, n * 4),
      extra: this.E.slice(0, n * 4),
      index: this.I.slice(0, this.ni),
    };
  }
}

export const withStrip = (mode, strip) => mode + strip / 512;

const T = (s, c, r, rc) => ({ s, c, r, rc, tris: (s.length - 1) * (c - 1) * 2 + (c - 1), rtris: r * rc * 2 });
export const TESS = [
  T([0, 0.07, 0.16, 0.26, 0.37, 0.48, 0.6, 0.72, 0.85], 3, 20, 5),
  T([0, 0.1, 0.22, 0.35, 0.5, 0.66, 0.82], 3, 16, 4),
  T([0, 0.14, 0.3, 0.48, 0.7], 3, 12, 4),
  T([0, 0.16, 0.33, 0.5, 0.68, 0.84], 2, 12, 3),
  T([0, 0.22, 0.42, 0.62, 0.82], 2, 10, 3),
  T([0, 0.28, 0.52, 0.76], 2, 8, 3),
  T([0, 0.36, 0.68], 2, 6, 3),
  T([0, 0.5], 2, 5, 3),
];

export function winder(phase, base = 0) {
  const C = new Array(33 * 9);
  return (along, blade = 0) => {
    const a = Math.round(clamp(base + (1 - base) * along) * 32),
      b = Math.round(clamp(blade) * 8),
      k = a * 9 + b;
    return C[k] || (C[k] = [(0.7 * a) / 32, phase, 0.35 * (b / 8) * (b / 8), 0.6]);
  };
}

export function xform(at, yaw, sc, mirror, tilt = 0) {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    mz = mirror ? -1 : 1,
    ct = Math.cos(tilt),
    st = Math.sin(tilt);
  const m = [ct * cy, -st * cy, -mz * sy, st, ct, 0, ct * sy, -st * sy, mz * cy];
  return {
    m,
    at,
    sc,
    p: (x, y, z) => [
      at[0] + (m[0] * x + m[1] * y + m[2] * z) * sc,
      at[1] + (m[3] * x + m[4] * y + m[5] * z) * sc,
      at[2] + (m[6] * x + m[7] * y + m[8] * z) * sc,
    ],
    d: (x, y, z) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z],
  };
}

const tmp = [0, 0, 0];
function lin(A, o, K, s) {
  const x = clamp(s) * K,
    i = Math.min(K - 1, x | 0),
    f = x - i,
    a = o + i * 3;
  tmp[0] = A[a] + (A[a + 3] - A[a]) * f;
  tmp[1] = A[a + 1] + (A[a + 4] - A[a + 1]) * f;
  tmp[2] = A[a + 2] + (A[a + 5] - A[a + 2]) * f;
  return tmp;
}
function cub(A, o, K, s) {
  const x = clamp(s) * K,
    i = Math.min(K - 1, x | 0),
    t = x - i,
    t2 = t * t,
    t3 = t2 * t;
  const a = o + Math.max(0, i - 1) * 3,
    b = o + i * 3,
    c = b + 3,
    d = o + Math.min(K, i + 2) * 3;
  for (let j = 0; j < 3; j++) {
    const p0 = A[a + j],
      p1 = A[b + j],
      p2 = A[c + j],
      p3 = A[d + j];
    tmp[j] = 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * (p1 - p2) + p3 - p0) * t3);
  }
  return tmp;
}

const OUT = {};
for (const k in SPECIES)
  OUT[k] = {
    out: Float32Array.from({ length: 65 }, (_, i) => tab(SPECIES[k].out, i / 64)),
    fold: Float32Array.from({ length: 65 }, (_, i) => tab(SPECIES[k].fold, i / 64) * D2R),
  };
const lut = (A, s) => A[Math.min(64, Math.round(s * 64))];

export function emit(B, F, o) {
  const P = SPECIES[F.sp],
    Q = o.tess || TESS[3],
    X = o.X,
    sc = X.sc,
    K = F.K,
    M = F.M,
    L = OUT[F.sp];
  const XP = (v) => X.p(v[0], v[1], v[2]),
    XD = (v) => X.d(v[0], v[1], v[2]);
  const ao = o.ao,
    wind = o.wind,
    blend = o.blend ?? 0.55,
    col = o.col,
    wsc = o.wsc || 1,
    ck = o.crownK ?? 0.12,
    floor = o.floor ?? -1e9;
  const dead = !!F.dead;
  const rc = Q.rc,
    nr = Q.r,
    e3 = [M_STEM, o.age, o.tag, dead ? 0.1 : 0.3];
  B.need((nr + 2) * (rc + 1));
  const r0 = B.n,
    rsc = (o.rsc || 1) * (rc <= 3 ? 1.25 : 1);
  for (let i = -1; i <= nr; i++) {
    const t = (Math.max(0, i) / nr) * 0.97,
      x = t * K,
      k = Math.min(K - 1, x | 0),
      f = x - k;
    let p = XP(cub(F.R, 0, K, t));
    const Td = norm(XD(lin(F.T, 0, K, t))),
      N = perp(XD(lin(F.N, 0, K, t)), Td),
      S = cross(Td, N);
    let r = mix(F.rad[k], F.rad[k + 1], f) * sc * rsc;
    if (i < 0) {
      p = mad(mad(p, Td, -(o.sink ?? 0.05) * sc * F.L), UP, -0.03 * sc * F.L);
      r *= 1.15;
    }
    const c = mix3(o.stem, o.stem2, ss(0.1, 0.8, t)),
      a = ao(p, 0, t),
      w = wind(t, 0);
    for (let j = 0; j <= rc; j++) {
      const an = (j / rc) * Math.PI * 2 + Math.PI / 2,
        ca = Math.cos(an),
        sa = Math.sin(an);
      const d = [S[0] * ca + N[0] * sa, S[1] * ca + N[1] * sa, S[2] * ca + N[2] * sa];
      const h = sa > 0 ? 0.6 : 0.95;
      B.v(
        [
          p[0] + (S[0] * ca + N[0] * sa * h) * r,
          p[1] + (S[1] * ca + N[1] * sa * h) * r,
          p[2] + (S[2] * ca + N[2] * sa * h) * r,
        ],
        d,
        j / rc,
        t,
        c,
        a,
        w,
        e3,
      );
    }
  }
  for (let i = 0; i <= nr; i++)
    for (let j = 0; j < rc; j++) {
      const a = r0 + i * (rc + 1) + j,
        b = a + 1,
        c = a + rc + 1,
        d = c + 1;
      B.t(a, c, b);
      B.t(b, c, d);
    }
  const nc = Q.c,
    ns = Q.s.length,
    keep = o.keep ?? 1,
    grp = 1 / keep;
  const gbank = BANK[F.sp === 'kentia' ? 'kgroup' : 'agroup'];
  const mode = dead ? M_DEAD : P.mode;
  const coarse = nc === 2 ? (ns <= 3 ? 1.12 : 1.05) : 1;
  const shade = (n, sn, p) => {
    let b = norm([n[0] + (sn[0] - n[0]) * blend, n[1] + (sn[1] - n[1]) * blend, n[2] + (sn[2] - n[2]) * blend]);
    if (o.crown && ck > 0) {
      const c = norm(sub(p, o.crown));
      const sg = dot(c, b) < -0.2 ? 0.3 : 1;
      b = norm(mix3(b, c, ck * sg));
    }
    return b;
  };
  for (const A of F.ranks) {
    const nA = A.length,
      cnt = Math.max(3, Math.round(nA * keep));
    for (let q = 0; q < cnt; q++) {
      const l = A[Math.min(nA - 1, Math.floor(((q + 0.5) * nA) / cnt))];
      let strip = l.strip;
      if (grp > 1.6 && !dead && !(l.burn > 0.3)) strip = gbank[0] + ((l.strip + q) % gbank[1]);
      const e = [
        withStrip(mode, strip),
        o.age,
        o.tag + ((l.i * 5 + q * 3 + (l.sd > 0 ? 0 : 3) + (o.salt || 0)) & 7) / 128 + 1 / 256,
        o.tr,
      ];
      const lc = o.lvar ? mul(col, 1 + o.lvar * (((l.i * 7 + q * 11 + (o.salt || 0) * 3) % 13) / 6 - 1)) : col;
      const hw = l.w * 0.5 * sc * wsc * coarse * (grp > 1 ? 1 + (grp - 1) * (o.grpK ?? 0.85) : 1);
      const end = l.end,
        along = l.t;
      let lift = 0;
      if (floor > -1e8) {
        const ty = XP(lin(F.P, l.o, M, end))[1];
        if (ty < floor) lift = floor - ty;
      }
      const at = (s) => {
        const p = XP(ns > 4 ? cub(F.P, l.o, M, s) : lin(F.P, l.o, M, s));
        if (lift) p[1] += lift * s * s;
        return p;
      };
      const tear = l.tear > 0 && nc === 3 && ns >= 5;
      const stop = tear ? 1 - l.tear : end;
      const S = tear ? Q.s.filter((s) => s < stop - 0.06).concat([stop]) : end < 1 ? Q.s.map((s) => s * end) : Q.s;
      const n = S.length;
      B.need(n * nc + 8);
      const b0 = B.n;
      let last = null;
      for (let i = 0; i < n; i++) {
        const s = S[i],
          p = at(s),
          d = norm(XD(lin(F.D, l.o, M, s)));
        const nn0 = perp(XD(lin(F.LN, l.o, M, s)), d),
          sn = norm(XD(lin(F.SN, l.o, M, s)));
        const side = cross(d, nn0);
        let w = hw * lut(L.out, s);
        if (nc === 2 && i === 0) w = hw * 0.8;
        const fold = lut(L.fold, s) * l.fold;
        const cf = Math.cos(fold),
          sf = Math.sin(fold);
        const base = shade(nn0, sn, p);
        const a = ao(p, s, l.u),
          wd = wind(along + 0.1 * s, s);
        for (let j = 0; j < nc; j++) {
          const x = nc === 2 ? j * 2 - 1 : j - 1;
          const ws = nc === 2 ? x * w : x * w * cf,
            drop = nc === 2 ? 0 : Math.abs(x) * sf * w;
          const v = [
            p[0] + side[0] * ws - nn0[0] * drop,
            p[1] + side[1] * ws - nn0[1] * drop,
            p[2] + side[2] * ws - nn0[2] * drop,
          ];
          const fk = nc === 3 ? 0.4 * sf * x : 0;
          B.v(v, fk ? norm(mad(base, side, fk)) : base, x * 0.5 + 0.5, s, lc, a, wd, e);
        }
        if (i === n - 1) last = { p, d, side, base, w, a };
      }
      for (let i = 0; i < n - 1; i++)
        for (let j = 0; j < nc - 1; j++) {
          const a = b0 + i * nc + j,
            b = a + 1,
            c = a + nc,
            d = c + 1;
          B.t(a, b, c);
          B.t(b, d, c);
        }
      const z = b0 + (n - 1) * nc;
      if (tear) {
        for (const sg of [-1, 1]) {
          const s1 = sg > 0 ? 1 : 1 - l.tear * 0.3,
            sm = (stop + s1) / 2;
          const pm = mad(mad(at(sm), last.side, sg * last.w * 0.75), UP, sg > 0 ? 0 : -0.02 * l.l * sc),
            pt = mad(mad(at(s1), last.side, sg * last.w * 1.5), UP, sg > 0 ? 0 : -0.06 * l.l * sc);
          const wm = last.w * 0.42,
            wd = wind(along + 0.1, sm),
            a = ao(pm, sm, l.u);
          const i0 = B.v(mad(pm, last.side, -wm), last.base, sg > 0 ? 0.5 : 0.1, sm, lc, a, wd, e),
            i1 = B.v(mad(pm, last.side, wm), last.base, sg > 0 ? 0.9 : 0.5, sm, lc, a, wd, e);
          const it = B.v(pt, last.base, 0.5 + sg * 0.2, s1, lc, a, wind(along + 0.1, 1), e);
          const r0_ = sg > 0 ? z + 1 : z,
            r1_ = r0_ + 1;
          B.t(r0_, r1_, i0);
          B.t(r1_, i1, i0);
          B.t(i0, i1, it);
        }
      } else if (end < 0.99 && nc === 3) {
        const it = B.v(
          mad(mad(last.p, last.d, last.w * 1.6), last.side, last.w * 0.5),
          last.base,
          0.75,
          Math.min(1, end + 0.05),
          lc,
          last.a,
          wind(along + 0.1, end),
          e,
        );
        B.t(z, z + 1, it);
        B.t(z + 1, z + 2, it);
      } else {
        const pt = at(end),
          nt = shade(norm(XD(lin(F.LN, l.o, M, end))), norm(XD(lin(F.SN, l.o, M, end))), pt);
        const tip = B.v(pt, nt, 0.5, end, lc, ao(pt, end, l.u), wind(along + 0.1, end), e);
        for (let j = 0; j < nc - 1; j++) B.t(z + j, z + j + 1, tip);
      }
    }
  }
}

export function tube(B, pts, rad, o = {}) {
  const rc = o.rc || 6,
    n = pts.length;
  B.need(n * (rc + 1));
  const b0 = B.n;
  let N = null;
  const acc = [0];
  for (let i = 1; i < n; i++)
    acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  const tot = acc[n - 1] || 1,
    R0 = typeof rad === 'function' ? rad(0.5, tot / 2) : rad;
  for (let i = 0; i < n; i++) {
    const Td = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    N = N ? perp(N, Td) : perp(Math.abs(Td[1]) < 0.9 ? UP : [1, 0, 0], Td);
    const S = cross(Td, N),
      t = acc[i] / tot,
      m = acc[i];
    const r = typeof rad === 'function' ? rad(t, m) : rad,
      c = typeof o.col === 'function' ? o.col(t, m) : o.col,
      a = o.ao ? o.ao(pts[i], t) : 0.8;
    const w = o.wind ? o.wind(t) : [0, 0, 0, 0.6],
      e = typeof o.e === 'function' ? o.e(t, m) : o.e;
    let slope = 0;
    if (o.slope && typeof rad === 'function') {
      const dm = 0.02;
      slope = (rad(Math.min(1, t + dm / tot), m + dm) - rad(Math.max(0, t - dm / tot), Math.max(0, m - dm))) / (2 * dm);
    }
    for (let j = 0; j <= rc; j++) {
      const an = (j / rc) * Math.PI * 2,
        ca = Math.cos(an),
        sa = Math.sin(an),
        d = [S[0] * ca + N[0] * sa, S[1] * ca + N[1] * sa, S[2] * ca + N[2] * sa];
      const rr = o.lobe ? r * (1 + o.lobe(an, m)) : r;
      const nn = slope ? norm(mad(d, Td, -clamp(slope, -1.5, 1.5))) : d;
      B.v(
        mad(pts[i], d, rr),
        nn,
        o.metric ? (j / rc) * Math.PI * 2 * R0 : j / rc,
        o.metric ? m * (o.vk || 1) : o.vrep ? m / o.vrep : t,
        c,
        a,
        w,
        e,
      );
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < rc; j++) {
      const a = b0 + i * (rc + 1) + j,
        b = a + 1,
        c = a + rc + 1,
        d = c + 1;
      B.t(a, c, b);
      B.t(b, c, d);
    }
}
