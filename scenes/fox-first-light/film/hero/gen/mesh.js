import {
  TAU,
  PI,
  clamp,
  sat,
  lerp,
  sstep,
  angd,
  rng,
  add,
  sub,
  mul,
  dot,
  cross,
  len,
  norm,
  mix3,
  UP,
  perp,
  noise3,
  fbm3,
  MAT,
  grid,
} from './core.js';
import { textures, samp } from './tex.js';
import { UV_M, LSC, CRUST_DEPTH, WOOD_DEPTH, crustMask, lossMask } from './shade.js';

export function centerline(A, ds = 0.02) {
  const n = Math.max(2, Math.ceil(A.L / ds)),
    st = A.L / n;
  const P = new Float32Array((n + 1) * 3),
    Rr = new Float32Array(n + 1);
  let k = 0;
  const raw = (s, o) => {
    while (k < A.S.length - 2 && A.S[k + 1] < s) k++;
    while (k > 0 && A.S[k] > s) k--;
    const t = clamp((s - A.S[k]) / (A.S[k + 1] - A.S[k] || 1), 0, 1),
      a = A.P[k],
      b = A.P[k + 1];
    o[0] = a[0] + (b[0] - a[0]) * t;
    o[1] = a[1] + (b[1] - a[1]) * t;
    o[2] = a[2] + (b[2] - a[2]) * t;
    const r0 = A.ri[k],
      r1 = A.ro[k],
      seg = A.S[k + 1] - A.S[k],
      run = Math.min(seg * 0.8, Math.max(0.03, r0 * 1.6));
    if (A.slow && A.slow[k]) return lerp(r0, A.ri[k + 1], t);
    const e = sstep(0, run, s - A.S[k]);
    return lerp(r0, r1, e) + (A.ri[k + 1] - r1) * t;
  };
  const o = [0, 0, 0];
  for (let i = 0; i <= n; i++) {
    Rr[i] = raw(i * st, o);
    P[i * 3] = o[0];
    P[i * 3 + 1] = o[1];
    P[i * 3 + 2] = o[2];
  }
  for (const kd of A.kids)
    if (kd.major) {
      const drop = A.ri[kd.i] - A.ro[kd.i],
        span = kd.span ?? kd.rp * 4;
      for (let i = 0; i <= n; i++) {
        const e = i * st - kd.s;
        if (e > 0 && e < span)
          Rr[i] = Math.max(Rr[i], A.ri[kd.i] - drop * sstep(0, span, e) - (A.ro[kd.i] - Rr[i]) * sstep(0, span, e) * 1);
      }
    }
  if (A.rmod) for (let i = 0; i <= n; i++) Rr[i] *= A.rmod(i * st);
  const Q = new Float64Array((n + 2) * 3);
  for (let i = 0; i <= n; i++) for (let c = 0; c < 3; c++) Q[(i + 1) * 3 + c] = Q[i * 3 + c] + P[i * 3 + c];
  const E = new Float32Array((n + 1) * 3),
    ease = A.ease ?? 1.0;
  for (let i = 0; i <= n; i++) {
    let w = Math.round(Math.max(0.02, Rr[i] * ease) / st);
    w = Math.min(w, i, n - i);
    for (let c = 0; c < 3; c++) E[i * 3 + c] = (Q[(i + w + 1) * 3 + c] - Q[(i - w) * 3 + c]) / (2 * w + 1);
  }
  const D = new Float32Array((n + 1) * 3),
    U = new Float32Array((n + 1) * 3),
    V = new Float32Array((n + 1) * 3);
  let u = null;
  for (let i = 0; i <= n; i++) {
    const a = Math.max(0, i - 1) * 3,
      b = Math.min(n, i + 1) * 3;
    const d = norm([E[b] - E[a], E[b + 1] - E[a + 1], E[b + 2] - E[a + 2]]);
    if (!u) u = A.u0 ? A.u0 : perp(d)[0];
    u = norm(add(u, d, -dot(u, d)));
    const v = cross(d, u);
    D.set(d, i * 3);
    U.set(u, i * 3);
    V.set(v, i * 3);
  }
  const C = { n, st, P: E, R: Rr, D, U, V, L: A.L };
  C.at = (s, f = {}) => {
    const x = clamp(s / st, 0, n),
      i = Math.min(n - 1, x | 0),
      t = x - i,
      a = i * 3,
      b = a + 3;
    f.p = [E[a] + (E[b] - E[a]) * t, E[a + 1] + (E[b + 1] - E[a + 1]) * t, E[a + 2] + (E[b + 2] - E[a + 2]) * t];
    f.d = norm([D[a] + (D[b] - D[a]) * t, D[a + 1] + (D[b + 1] - D[a + 1]) * t, D[a + 2] + (D[b + 2] - D[a + 2]) * t]);
    f.u = norm([U[a] + (U[b] - U[a]) * t, U[a + 1] + (U[b + 1] - U[a + 1]) * t, U[a + 2] + (U[b + 2] - U[a + 2]) * t]);
    f.v = cross(f.d, f.u);
    f.r = Rr[i] + (Rr[i + 1] - Rr[i]) * t;
    f.s = s;
    return f;
  };
  A.C = C;
  return C;
}
export const radial = (f, th) => {
  const c = Math.cos(th),
    s = Math.sin(th);
  return [f.u[0] * c + f.v[0] * s, f.u[1] * c + f.v[1] * s, f.u[2] * c + f.v[2] * s];
};
export const thetaOf = (f, d) => Math.atan2(dot(d, f.v), dot(d, f.u));

export const WHITE = [0.66, 0.655, 0.645];
export const YOUNG = [0.16, 0.12, 0.105];
export const CRUST_AVG = [0.11, 0.102, 0.095];
export const WOOD_AVG = [0.28, 0.235, 0.19];
export const SNOW_C = [0.9, 0.92, 0.95];

let TX = null;

export function fields() {
  if (TX) return TX;
  const T = textures(1024),
    F = T.size,
    S = 512,
    st = F / S;
  const get = (B, l, c) => {
    const o = new Float32Array(S * S),
      base = l * F * F * 4 + c;
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const q = base + (j * st * F + i * st) * 4;
        o[j * S + i] = (B[q] + B[q + 4] + B[q + F * 4] + B[q + F * 4 + 4]) / 1020;
      }
    return o;
  };
  const blur = (A, r) => {
    const t = new Float32Array(S * S),
      b = new Float32Array(S * S),
      m = S - 1,
      w = 1 / (2 * r + 1);
    for (let j = 0; j < S; j++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += A[j * S + (k & m)];
      for (let i = 0; i < S; i++) {
        t[j * S + i] = s * w;
        s += A[j * S + ((i + r + 1) & m)] - A[j * S + ((i - r) & m)];
      }
    }
    for (let i = 0; i < S; i++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += t[(k & m) * S + i];
      for (let j = 0; j < S; j++) {
        b[j * S + i] = s * w;
        s += t[((j + r + 1) & m) * S + i] - t[((j - r) & m) * S + i];
      }
    }
    return b;
  };
  const ch = get(T.albedo, 1, 3),
    wh = get(T.albedo, 2, 3);
  TX = {
    S,
    crustH: blur(ch, 1),
    crustH2: blur(ch, 4),
    crustM: blur(get(T.normal, 1, 3), 1),
    woodH: blur(wh, 1),
    woodH2: blur(wh, 5),
    woodM: blur(get(T.normal, 2, 3), 2),
    paperH: blur(get(T.albedo, 0, 3), 1),
    streak: blur(get(T.albedo, 3, 0), 1),
    blot: get(T.albedo, 3, 1),
    vert: blur(get(T.albedo, 3, 2), 1),
    grain: get(T.albedo, 3, 3),
  };
  return TX;
}
export function setFields(f) {
  TX = f;
}

export function meshAxis(M, A, S) {
  const C = A.C || centerline(A);
  const F = fields(),
    TS = F.S;
  const s0 = S.s0 ?? 0,
    s1 = S.s1 ?? A.L;
  const r0 = C.R[Math.min(C.n, Math.round(s0 / C.st))];
  const reps = Math.max(1, Math.round((TAU * (S.uvR ?? r0)) / UV_M));
  const uo = Math.floor(A.seed * 7) + (S.uo || 0),
    vo = A.seed * 13.7;
  A.reps = reps;
  A.uo = uo;
  A.vo = vo;
  const dk = reps > 1 ? 1 : clamp(Math.sqrt((TAU * r0) / UV_M) * 1.1, 0.4, 1);
  const feats = [];
  for (const k of A.kids) {
    const f = C.at(k.s);
    const th = thetaOf(f, k.d);
    const big = !k.scar && k.axis && !!k.major;
    const ft = {
      k,
      s: k.s,
      th,
      r: k.r,
      rp: k.rp,
      share: k.share,
      scar: !!k.scar,
      big,
      mark: k.mark ?? 1,
      swell: k.swell ?? 1,
      chev: k.chev ?? 1,
    };
    const along = Math.max(0.35, Math.abs(dot(k.d, f.d)));
    ft.ext = k.r / Math.max(0.3, Math.sqrt(1 - Math.min(0.97, along) ** 2));
    ft.lo = k.s - Math.max(ft.ext * 2.5, k.r * 6) - 0.15;
    ft.hi = k.s + Math.max(ft.ext * 1.5, k.r * 3) + 0.1;
    if (big) {
      const K = k.axis.C || centerline(k.axis);
      ft.K = K;
      ft.reach = Math.min(K.L, (k.span ?? k.rp * 4) * 1.3);
      ft.lo = k.s - k.rp * 4;
      ft.hi = k.s + ft.reach;
    }
    if (k.noFeat) continue;
    feats.push(ft);
  }
  for (const m of A.marks || [])
    feats.push({ ...m, custom: true, lo: m.s - m.hl * 1.5 - 0.05, hi: m.s + m.hl * 1.5 + 0.05 });
  const rings = [];
  {
    let s = s0;
    const f = {};
    while (s < s1) {
      rings.push(s);
      C.at(s, f);
      let d = S.spacing(s, f.r, f.p[1], A);
      d = Math.max(d, 0.002);
      s += d * (S.aspect ?? 1.3);
    }
    if (s1 - rings[rings.length - 1] < 0.3 * S.spacing(s1, r0, 0, A) && rings.length > 1) rings.pop();
    rings.push(s1);
  }
  const sidesAt = (s, r, y) => clamp(Math.round((TAU * r) / S.spacing(s, r, y, A)), S.minSides ?? 5, S.maxSides ?? 400);
  const ctx = {
    A,
    f: null,
    s: 0,
    th: 0,
    r: 0,
    x: 0,
    y: 0,
    z: 0,
    dx: 0,
    dy: 0,
    dz: 0,
    u: 0,
    v: 0,
    crust: 0,
    loss: 0,
    snow: 0,
    young: 0,
    ao: 1,
    disp: 0,
    tr: 1,
    tg: 1,
    tb: 1,
    mark: 0,
    knot: 0,
    sp: 0.01,
    cs: 0,
    sn: 0,
    rough: 0.6,
    moss: 0,
    depth: 1,
  };
  const ph = A.seed * 100,
    oval = S.oval ?? 0.05,
    lump = S.lump ?? 0.04;
  const collar = S.collar ?? (A.parent ? 0.5 : 0),
    pr = A.parent ? (A.pr ?? A.parent.C?.at(A.ps).r ?? r0 * 2) : 0;
  const collarL = S.collarL ?? pr * 0.9 + r0 * 2.5;
  const relief = S.relief ?? 1;
  let i = 0,
    prev = null;
  const out = { rings: [], v0: M.n };
  const near = [];
  while (i < rings.length - 1) {
    const f0 = C.at(rings[i]);
    let sides = sidesAt(rings[i], f0.r, f0.p[1]);
    let j = i + 1;
    while (j < rings.length - 1) {
      const f = C.at(rings[j]);
      const sd = sidesAt(rings[j], f.r, f.p[1]);
      if (sd < sides * 0.6 && j - i > 4) break;
      j++;
    }
    const nr = j - i + 1,
      W = sides + 1,
      v0 = M.n;
    M.grow(nr * W);
    const cs = new Float32Array(W),
      sn = new Float32Array(W);
    for (let k = 0; k <= sides; k++) {
      cs[k] = Math.cos((k / sides) * TAU);
      sn[k] = Math.sin((k / sides) * TAU);
    }
    const H = new Float32Array(nr * W);
    for (let a = 0; a < nr; a++) {
      const s = rings[i + a],
        f = C.at(s);
      const sp = S.spacing(s, f.r, f.p[1], A);
      const edge = Math.max(sp, (TAU * f.r) / sides);
      near.length = 0;
      for (const ft of feats) if (s > ft.lo && s < ft.hi) near.push(ft);
      let U = null;
      for (const ft of near)
        if (ft.big) {
          const q = webAt(f, ft);
          if (q) (U ||= []).push(q);
        }
      const geoK = sstep(0.06, 0.015, edge) * relief;
      const chH = edge < 0.014 ? F.crustH : F.crustH2,
        wdH = edge < 0.02 ? F.woodH : F.woodH2;
      const tilt = 1 - Math.abs(f.d[1]);
      const sway = lerp(A.sway0 || 0, A.sway1 || 0, s / A.L);
      const vv = s / UV_M + vo;
      let colK = 0;
      if (collar > 0 && s < collarL * 2.5) colK = collar * Math.exp(-Math.max(0, s - pr * 0.5) / (collarL * 0.45));
      if (S.ring) S.ring(f, ctx);
      for (let k = 0; k < sides; k++) {
        const c = cs[k],
          q = sn[k],
          th = (k / sides) * TAU;
        const dx = f.u[0] * c + f.v[0] * q,
          dy = f.u[1] * c + f.v[1] * q,
          dz = f.u[2] * c + f.v[2] * q;
        let r = f.r;
        let kk = 1 + oval * Math.cos(2 * th + ph + s * 0.6) + oval * 0.6 * Math.cos(3 * th + ph * 1.7 - s * 0.4);
        kk += 0.1 * tilt * (dy * dy - 0.45) * (S.react ?? 1);
        if (lump > 0) {
          const fq = 1.3 / Math.max(0.05, f.r * 2.2);
          kk += lump * noise3(c * 1.1 + ph, q * 1.1, s * fq * 0.8);
        }
        kk += colK;
        r *= kk;
        let mark = 0,
          knot = 0,
          aoK = 1;
        for (let m = 0; m < near.length; m++) {
          const ft = near[m],
            e = s - ft.s;
          if (ft.custom) {
            const res = ft.fn(ctx, e, angd(th, ft.th) * f.r, ft);
            continue;
          }
          const x = angd(th, ft.th) * f.r,
            ax = Math.abs(x);
          const w = ft.r * 1.3 + 0.01,
            el = Math.max(ft.ext, ft.r);
          if (!ft.big) {
            const ea = e < 0 ? e / (el * 1.8 + ft.r) : e / (el * 0.9 + ft.r * 0.5);
            const g = Math.exp(-ea * ea - (x / (w * 1.3)) ** 2);
            r += f.r * (ft.scar ? 0.1 : 0.1 + 0.35 * ft.share) * g * ft.swell * Math.min(1, ft.r / 0.02 + 0.3);
            knot = Math.max(knot, g);
          }
          if (ft.mark > 0) {
            const core = 1 - Math.sqrt((x / (w * 1.5)) ** 2 + ((e + ft.r * 0.3) / (el * 1.3 + w * 0.6)) ** 2);
            const cw = Math.min(w * (3.2 + ft.chev), f.r * 1.6),
              yy = e + ax * 0.8 - w * 0.3;
            const thick = (w * 0.9 + 0.01) * (1 - (0.8 * ax) / cw);
            const chev = ax < cw ? 1 - Math.abs(yy) / thick : -1;
            const mm = Math.max(core * 1.2 + 0.45, chev * 0.7 + 0.4 * (chev > -0.6 ? 1 : 0)) * ft.mark;
            if (mm > mark) mark = mm;
          }
          if (!ft.scar) aoK = Math.min(aoK, 1 - 0.3 * Math.exp(-((x / (w * 1.5)) ** 2) - (e / (el * 1.5 + 0.02)) ** 2));
        }
        if (U)
          for (const un of U) {
            const w = Math.max(0, c * un.x + q * un.y);
            r += un.a * w * w;
          }
        ctx.f = f;
        ctx.s = s;
        ctx.th = th;
        ctx.r = r;
        ctx.dx = dx;
        ctx.dy = dy;
        ctx.dz = dz;
        ctx.cs = c;
        ctx.sn = q;
        ctx.x = f.p[0] + dx * r;
        ctx.y = f.p[1] + dy * r;
        ctx.z = f.p[2] + dz * r;
        const uu = (k / sides) * reps + uo;
        ctx.u = uu;
        ctx.v = vv;
        ctx.crust = 0;
        ctx.loss = 0;
        ctx.snow = 0;
        ctx.young = 0;
        ctx.ao = aoK;
        ctx.disp = 0;
        ctx.tr = ctx.tg = ctx.tb = 1;
        ctx.mark = sat(mark);
        ctx.knot = knot;
        ctx.sp = edge;
        ctx.depth = 1;
        ctx.moss = 0;
        ctx.rough = 0.6;
        ctx.wear = 0.4;
        ctx.lich = 0.3;
        if (S.shape) {
          const d = S.shape(ctx);
          r += d;
          ctx.r = r;
          ctx.x = f.p[0] + dx * r;
          ctx.y = f.p[1] + dy * r;
          ctx.z = f.p[2] + dz * r;
        }
        S.skin(ctx);
        r += ctx.disp;
        let cr = sat(ctx.crust),
          ls = sat(ctx.loss),
          cm = cr,
          lm = ls,
          hgt = 0,
          cav = 1;
        const depth = Math.min(CRUST_DEPTH, f.r * 0.16) * ctx.depth;
        if (cr > 0.001) {
          const ord = samp(F.crustM, TS, uu * LSC[1][0], vv * LSC[1][1]);
          cm = crustMask(cr, ord, 0.08);
          if (cm > 0) {
            const hh = samp(chH, TS, uu * LSC[1][0], vv * LSC[1][1]);
            hgt += cm * ((hh - 0.55) * depth) * geoK + cm * depth * 0.25;
            cav *= lerp(1, 0.65 + 0.35 * sstep(0.05, 0.7, hh), cm * (0.4 + 0.6 * geoK));
          }
        }
        if (ls > 0.001) {
          const ord = samp(F.woodM, TS, uu * LSC[2][0], vv * LSC[2][1]);
          lm = lossMask(ls, ord, 0.08);
          if (lm > 0) {
            const hh = samp(wdH, TS, uu * LSC[2][0], vv * LSC[2][1]);
            hgt = lerp(hgt, (hh - 0.5) * WOOD_DEPTH * 1.5 * geoK - Math.min(0.012, f.r * 0.08), lm);
            cav = lerp(cav, 0.7 + 0.3 * hh, lm);
          }
        }
        if (geoK > 0 && cm < 1 && edge < 0.02) hgt += (samp(F.paperH, TS, uu * 2, vv * 2) - 0.4) * 0.004 * (1 - cm);
        r = Math.max(r + hgt, f.r * 0.3);
        H[a * W + k] = hgt;
        const yg = sat(ctx.young);
        const br = lerp(WHITE[0], YOUNG[0], yg) * ctx.tr,
          bg = lerp(WHITE[1], YOUNG[1], yg) * ctx.tg,
          bb = lerp(WHITE[2], YOUNG[2], yg) * ctx.tb;
        let R_ = lerp(br * 0.93, CRUST_AVG[0], cm),
          G_ = lerp(bg * 0.93, CRUST_AVG[1], cm),
          B_ = lerp(bb * 0.93, CRUST_AVG[2], cm);
        R_ = lerp(R_, WOOD_AVG[0], lm);
        G_ = lerp(G_, WOOD_AVG[1], lm);
        B_ = lerp(B_, WOOD_AVG[2], lm);
        const sw = sat(ctx.snow);
        R_ = lerp(R_, SNOW_C[0], sw * 0.8);
        G_ = lerp(G_, SNOW_C[1], sw * 0.8);
        B_ = lerp(B_, SNOW_C[2], sw * 0.8);
        const vi = M.v(
          f.p[0] + dx * r,
          f.p[1] + dy * r,
          f.p[2] + dz * r,
          R_,
          G_,
          B_,
          sat(ctx.wear),
          ctx.ao * cav,
          MAT.BARK,
          uu,
          vv,
          cr,
          ls,
          sw,
          yg,
        );
        M.B[vi * 3] = br;
        M.B[vi * 3 + 1] = bg;
        M.B[vi * 3 + 2] = bb;
        M.W[vi] = sat(ctx.lich);
        M.K[vi] = dk;
      }
      const a0 = v0 + a * W,
        a1 = a0 + sides;
      copyV(M, a0, a1);
      M.n++;
      M.UV[a1 * 2] = reps + uo;
      H[a * W + sides] = H[a * W];
      out.rings.push({ s, v: a0, sides, f });
    }
    const i0 = M.ni,
      P = M.P;
    for (let a = 0; a < nr - 1; a++)
      for (let k = 0; k < sides; k++) {
        const p = v0 + a * W + k,
          h0 = a * W + k;
        if (Math.abs(H[h0] - H[h0 + W + 1]) < Math.abs(H[h0 + 1] - H[h0 + W])) {
          M.tri(p, p + 1, p + W + 1);
          M.tri(p, p + W + 1, p + W);
        } else {
          M.tri(p, p + 1, p + W);
          M.tri(p + 1, p + W + 1, p + W);
        }
      }
    gridNormals(M, v0, nr, sides);
    if (prev) stitch(M, prev.v, prev.sides, v0, sides);
    prev = out.rings[out.rings.length - 1];
    if (j >= rings.length - 1) break;
    i = j + 1;
    if (i === rings.length - 1) rings.splice(i, 0, (rings[j] + s1) / 2);
  }
  out.last = prev;
  out.v1 = M.n;
  if (M.axes) M.axes.push({ v0: out.v0, v1: M.n, r0: S.uvR ?? r0, reps, rings: out.rings, C });
  A.surf = out;
  return out;
}

function copyV(M, a, b) {
  for (let c = 0; c < 3; c++) {
    M.P[b * 3 + c] = M.P[a * 3 + c];
    M.C[b * 3 + c] = M.C[a * 3 + c];
    M.B[b * 3 + c] = M.B[a * 3 + c];
    M.N[b * 3 + c] = M.N[a * 3 + c];
  }
  for (let c = 0; c < 4; c++) M.X[b * 4 + c] = M.X[a * 4 + c];
  M.UV[b * 2] = M.UV[a * 2];
  M.UV[b * 2 + 1] = M.UV[a * 2 + 1];
  M.R[b] = M.R[a];
  M.AO[b] = M.AO[a];
  M.M[b] = M.M[a];
  M.W[b] = M.W[a];
  M.K[b] = M.K[a];
}

export function gridNormals(M, v0, nr, sides) {
  const P = M.P,
    N = M.N,
    W = sides + 1;
  for (let a = 0; a < nr; a++) {
    const a0 = a > 0 ? a - 1 : 0,
      a1 = a < nr - 1 ? a + 1 : nr - 1;
    for (let k = 0; k < sides; k++) {
      const l = (v0 + a * W + ((k + sides - 1) % sides)) * 3,
        r = (v0 + a * W + ((k + 1) % sides)) * 3,
        d = (v0 + a0 * W + k) * 3,
        u = (v0 + a1 * W + k) * 3;
      const ux = P[r] - P[l],
        uy = P[r + 1] - P[l + 1],
        uz = P[r + 2] - P[l + 2],
        vx = P[u] - P[d],
        vy = P[u + 1] - P[d + 1],
        vz = P[u + 2] - P[d + 2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      const o = (v0 + a * W + k) * 3;
      N[o] = nx * il;
      N[o + 1] = ny * il;
      N[o + 2] = nz * il;
    }
    const o = (v0 + a * W) * 3,
      e = o + sides * 3;
    N[e] = N[o];
    N[e + 1] = N[o + 1];
    N[e + 2] = N[o + 2];
  }
}

export function stitch(M, a, na, b, nb) {
  let i = 0,
    j = 0;
  while (i < na || j < nb) {
    if (j >= nb || (i < na && (i + 1) / na <= (j + 1) / nb)) {
      M.tri(a + i, a + i + 1, b + j);
      i++;
    } else {
      M.tri(a + i, b + j + 1, b + j);
      j++;
    }
  }
}

function webAt(f, ft) {
  const e = f.s - ft.s;
  let x = Math.cos(ft.th),
    y = Math.sin(ft.th);
  const a0 = ft.rp * 0.16;
  if (e < 0) return { x, y, a: a0 * Math.exp(e / (ft.rp * 1.8)) };
  const K = ft.K;
  let best = 0,
    bd = 1e9;
  const n = Math.min(K.n, Math.ceil(ft.reach / K.st));
  for (let i = 0; i <= n; i += 2) {
    const d = Math.abs(
      (K.P[i * 3] - f.p[0]) * f.d[0] + (K.P[i * 3 + 1] - f.p[1]) * f.d[1] + (K.P[i * 3 + 2] - f.p[2]) * f.d[2],
    );
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  const q = [K.P[best * 3] - f.p[0], K.P[best * 3 + 1] - f.p[1], K.P[best * 3 + 2] - f.p[2]];
  const qx = dot(q, f.u),
    qy = dot(q, f.v),
    dist = Math.hypot(qx, qy);
  if (dist > 0.02) {
    x = qx / dist;
    y = qy / dist;
  }
  const gap = dist - K.R[best] - f.r;
  const w = 1 - sstep(-ft.r * 0.9, ft.r * 0.1, gap);
  return w > 0.01 ? { x, y, a: a0 * 1.3 * w * sstep(-1, 0, 0) + a0 * (1 - w) * Math.exp(-e / 0.3) } : null;
}
