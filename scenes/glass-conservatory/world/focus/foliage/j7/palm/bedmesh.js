import { sub, mul, mad, dot, cross, norm, mix3, clamp, mix, ss, D2R, UP, perp, tab } from './vec.js';
import { SPECIES, BANK, M_DEAD, M_STEM } from './species.js';
import { TESS, withStrip } from './mesh.js';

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

export function emitBed(B, F, o) {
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
  for (let ri = 0; ri < 2; ri++) {
    const A = F.ranks[ri],
      RK = o.ranks[ri],
      rcol = RK.col,
      rtr = RK.tr,
      rg = RK.g;
    const nA = A.length,
      cnt = Math.max(3, Math.round(nA * keep));
    for (let q = 0; q < cnt; q++) {
      const l = A[Math.min(nA - 1, Math.floor(((q + 0.5) * nA) / cnt))];
      let strip = l.strip;
      if (o.stripOf) strip = o.stripOf(l, strip);
      else if (grp > 1.6 && !dead && !(l.burn > 0.3)) strip = gbank[0] + ((l.strip + q) % gbank[1]);
      const e = [
        withStrip(mode, strip),
        o.age,
        o.tag + ((l.i * 5 + q * 3 + (l.sd > 0 ? 0 : 3) + (o.salt || 0)) & 7) / 128 + 1 / 256,
        rtr,
      ];
      const lc = o.lvar ? mul(rcol, 1 + o.lvar * (((l.i * 7 + q * 11 + (o.salt || 0) * 3) % 13) / 6 - 1)) : rcol;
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
        const a = clamp(ao(p, s, l.u) + rg),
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
            a = clamp(ao(pm, sm, l.u) + rg);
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
        const tip = B.v(pt, nt, 0.5, end, lc, clamp(ao(pt, end, l.u) + rg), wind(along + 0.1, end), e);
        for (let j = 0; j < nc - 1; j++) B.t(z + j, z + j + 1, tip);
      }
    }
  }
}

export function shaper(F, M) {
  if (!F) return () => 0;
  const { e, f, r, u, tv } = F,
    th = (tv * 16) / 9,
    seams = F.seams || [],
    fall = F.fall;
  return (x, y, z) => {
    x -= e[0];
    y -= e[1];
    z -= e[2];
    const d = Math.max(0.2, x * f[0] + y * f[1] + z * f[2]);
    const sx = ((x * r[0] + y * r[1] + z * r[2]) / (d * th)) * 0.5 + 0.5,
      sy = 0.5 - ((x * u[0] + y * u[1] + z * u[2]) / (d * tv)) * 0.5;
    let g = 0;
    if (M) {
      const a = (sx - M[0]) / M[2] - M[4],
        b = (sy - M[1]) / M[3] - M[5],
        q = Math.sqrt(a * a + b * b);
      g += M[6] * (1 - 2 * ss(0.15, 1.35, q)) + M[7];
    }
    if (fall) g -= fall[2] * ss(fall[0], fall[1], sy) * (M ? (F.fallM ?? 0.5) : 1);
    for (let i = 0; i < seams.length; i++) {
      const S = seams[i],
        a = (sx - S[0]) / S[2],
        b = (sy - S[1]) / S[3],
        q = a * a + b * b;
      if (q < 2) g -= S[4] * ss(1.4, 0.45, Math.sqrt(q)) * (M ? (S[5] ?? 1) : 1);
    }
    return g;
  };
}
