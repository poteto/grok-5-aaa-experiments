import {
  TAU,
  rng,
  hash,
  clamp,
  mix,
  sstep,
  sub,
  mul,
  mad,
  dot,
  cross,
  dist,
  norm,
  lerp3,
  comb,
  frame,
  vn3,
} from './util.js';

export const WS = 24;

export const WLEV = [
  { e: 0.03, minR: 0.0, sides: 56, relief: 1, twigs: 1 },
  { e: 0.06, minR: 0.0, sides: 28, relief: 0.7, twigs: 0.5 },
  { e: 0.12, minR: 0.008, sides: 14, relief: 0, twigs: 0 },
  { e: 0.3, minR: 0.018, sides: 8, relief: 0, twigs: 0 },
  { e: 1.0, minR: 0.05, sides: 4, relief: 0, twigs: 0 },
];

export class WMesh {
  constructor(cap = 20000) {
    this.cap = cap;
    this.V = new Float32Array(cap * WS);
    this.I = new Uint32Array(cap * 6);
    this.nv = 0;
    this.ni = 0;
  }
  grow() {
    if (this.nv + 600 > this.cap) {
      this.cap *= 2;
      const V = new Float32Array(this.cap * WS);
      V.set(this.V);
      this.V = V;
    }
    if (this.ni + 4000 > this.I.length) {
      const I = new Uint32Array(this.I.length * 2);
      I.set(this.I);
      this.I = I;
    }
  }
  tri(a, b, c) {
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
}

export function barkSampler(tex) {
  if (!tex) return () => 0.5;
  return (layer, u, v, mip = 2) => {
    const D = tex[layer][mip],
      S = 512 >> mip,
      M = S - 1;
    const x = (u / 1.2) * S,
      y = (v / 2.4) * S,
      i = Math.floor(x),
      j = Math.floor(y),
      fx = x - i,
      fy = y - j;
    const g = (a, b) => D[((b & M) * S + (a & M)) * 4 + 2] / 255;
    return mix(mix(g(i, j), g(i + 1, j), fx), mix(g(i, j + 1), g(i + 1, j + 1), fx), fy);
  };
}

export function limbSurface(C, l) {
  const { T, X } = C,
    H = T.S.h,
    snag = T.kind === 'snag',
    sc = X.sy;
  const P = l.pts.map(X.p),
    n = P.length - 1;
  const minR0 =
    (l.splinterShard
      ? 0.0006
      : snag
        ? l.lvl === 1
          ? 0.0026
          : l.lvl === 2
            ? 0.0022
            : 0.0018
        : l.lvl === 3
          ? 0.0014
          : 0.002) * sc;
  const minR = l.twigNew ? 0.006 : minR0 * (C.thin ?? 0.85);
  const R = l.rad.map((q) => Math.max(q * sc, minR));
  const acc = [0];
  for (let i = 0; i < n; i++) acc.push(acc[i] + dist(P[i], P[i + 1]));
  const L = acc[n];
  const r0 = l.rad[l.root ? Math.min(4, n) : 0] * sc;
  const D = [],
    U = [];
  let u = null;
  for (let k = 0; k <= n; k++) {
    const d = norm(sub(P[Math.min(n, k + 1)], P[Math.max(0, k - 1)]));
    u = u ? norm(mad(u, d, -dot(u, d))) : frame(d)[0];
    D.push(d);
    U.push(u);
  }
  const rot = hash(l.id, T.seed) * TAU,
    r0m = l.rad[Math.min(4, n)] * H;
  const around = l.root ? Math.max(1, Math.round((TAU * r0m) / 1.2)) * 1.2 : TAU * Math.max(r0m, 0.03) * 1.3 * 1.6;
  const uo = hash(l.id, 3) * 5,
    vo = hash(l.id, 4) * 5,
    twist = l.root ? (snag ? 0.25 : T.old ? 0.15 : 0.04) : 0;
  const s0 = l.lvl === 0 ? 16 : l.stub ? (l.rad[0] > 0.008 ? 6 : 4) : l.lvl === 1 ? 6 : 0;
  const flute = s0 && !l.twigNew ? (l.flute || 0.08) * (l.root && !snag ? 0.7 : 1) : 0;
  const FL = [];
  for (let q = 0; q < s0; q++) FL.push((hash(q, l.id + T.seed * 31) - 0.5) * 2);
  const seg0 = Math.min(n, l.lvl === 0 ? 30 : l.stub ? 4 : 8);
  const fluteAt = (fa, tt) => {
    const x = fa * s0,
      q = Math.floor(x) % s0,
      q1 = (q + 1) % s0,
      f = x - Math.floor(x),
      w = f * f * (3 - 2 * f);
    const y = (tt * seg0) / 2,
      k = Math.floor(y),
      g = y - k,
      gw = g * g * (3 - 2 * g);
    const h = (qq, kk) => FL[qq] + (hash(qq * 7 + kk, l.id) - 0.5) * 0.7;
    return flute * mix(mix(h(q, k), h(q1, k), w), mix(h(q, k + 1), h(q1, k + 1), w), gw);
  };
  const seed = l.id * 13 + T.seed,
    kr = rng(seed),
    knots = [];
  if (r0 > 0.03 && !l.root && !l.rootlet)
    for (let s = kr.r(0.25, 0.6); s < L * 0.8; s += kr.r(0.3, 0.7)) knots.push([s, kr() * TAU, kr.r(0.15, 0.3)]);
  if (l.root) for (let s = 1.0; s < L * 0.5; s += kr.r(0.4, 1.1)) knots.push([s, kr() * TAU, kr.r(0.06, 0.14)]);
  const parentR = l.parentR || 0;
  const relief = C.relief * (l.root ? 1 : r0 > 0.05 ? 0.6 : 0);
  const exposed = l.root ? (snag ? 1e9 : (T.y0 ?? 0.2) * sc + 1.0) : 0;
  const at = (s, o) => {
    let i = o.i || 0;
    if (i >= n || acc[i] > s) i = 0;
    while (i < n - 1 && acc[i + 1] < s) i++;
    o.i = i;
    const f = clamp((s - acc[i]) / Math.max(acc[i + 1] - acc[i], 1e-6)),
      p0 = P[Math.max(0, i - 1)],
      p1 = P[i],
      p2 = P[i + 1],
      p3 = P[Math.min(n, i + 2)];
    const cr = (j) =>
      0.5 *
      (2 * p1[j] +
        (p2[j] - p0[j]) * f +
        (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * f * f +
        (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * f * f * f);
    o.p = [cr(0), cr(1), cr(2)];
    o.r = mix(R[i], R[i + 1], f);
    o.t = (i + f) / n;
    o.d = norm(lerp3(D[i], D[i + 1], f));
    const uu = lerp3(U[i], U[i + 1], f);
    o.u = norm(mad(uu, o.d, -dot(uu, o.d)));
    o.w = cross(o.d, o.u);
    return o;
  };
  const skinAt = (p, nn, tt) =>
    l.src ? C.skin(...X.inv(p), nn, l.src, 1) : l.twigNew ? [0, 0, 0] : C.skin(...X.inv(p), nn, l, tt);
  const nS = r0 > 0.04 ? 8 : 1,
    ds = l.root ? 0.1 : 0.2,
    cache = [];
  const station = (s) => {
    const k = Math.round(s / ds);
    if (cache[k]) return cache[k];
    const o = at(Math.min(L, k * ds), {}),
      row = [];
    for (let j = 0; j < nS; j++) {
      const a = rot + (j / nS) * TAU,
        nn = comb(o.u, Math.cos(a), o.w, Math.sin(a)),
        p = mad(o.p, nn, o.r);
      row.push([skinAt(p, nn, o.t), C.aoAt(p, l), C.sunAt(p, nn, o.r)]);
    }
    return (cache[k] = row);
  };
  const shape = (o, s, fa, sk, rel, mip) => {
    let rr = o.r;
    if (flute) rr *= 1 + fluteAt(fa, o.t);
    if (parentR) rr *= 1 + 0.25 * Math.exp(-Math.max(0, s - parentR * 0.8) / (r0 * 1.6));
    const a = fa * TAU;
    for (const kn of knots) {
      const d_ = (s - kn[0]) / (l.root ? 0.12 : r0 * 1.3);
      if (d_ > -2.5 && d_ < 2.5)
        rr *= 1 + kn[2] * Math.exp(-d_ * d_) * Math.pow(0.5 + 0.5 * Math.cos(a - kn[1]), l.root ? 4 : 1);
    }
    if (rel > 0 && relief > 0) {
      const vv = vo + s * (H / sc),
        uu = uo + fa * around + twist * vv,
        young = sstep(0.12, 0.05, o.r);
      let h = C.bark(0, uu, vv, mip);
      if (young > 0) h = mix(h, C.bark(1, uu, vv, mip), young);
      let dh = sstep(0.2, 0.6, h) * 0.8 + h * 0.2 - 0.55,
        amp = mix(0.045, 0.015, young);
      if (sk[0] > 0.3) {
        const bk = sstep(0.4, 0.6, sk[0]);
        const hb = Math.min(C.bark(2, uu, vv, mip), C.bark(2, uu * 0.5 + 0.252, vv * 0.6 + 0.504, mip) + 0.08);
        dh = mix(dh, sstep(0.3, 0.75, hb) - 0.75, bk);
        amp = mix(amp, 0.04, bk);
      }
      if (sk[1] > 0.3) {
        const ck = sstep(0.4, 0.6, sk[1]);
        dh = mix(dh, sstep(0.2, 0.7, C.bark(3, uu * 1.5, vv * 1.5, mip)) - 0.7, ck);
        amp = mix(amp, 0.03, ck);
      }
      const k = rel * relief * (l.root ? mix(1, 0.5, sstep(exposed, exposed + 2, o.p[1])) : 1);
      rr += dh * Math.min(amp, o.r * 0.25) * k;
    }
    return rr;
  };
  return {
    l,
    L,
    r0,
    n,
    P,
    R,
    acc,
    rot,
    around,
    uo,
    vo,
    twist,
    minR,
    at,
    station,
    nS,
    shape,
    relief,
    exposed,
    seed,
    parentR,
    knots,
  };
}

function plan(S, lev, C) {
  const W = WLEV[lev],
    l = S.l,
    snag = C.T.kind === 'snag';
  if (l.twigNew) {
    if (W.twigs <= 0 || (W.twigs < 1 && hash(l.id, 77) > W.twigs)) return null;
    return { sides: 3, N: Math.min(S.n, lev ? 1 : 3) };
  }
  if (!l.root && S.r0 < W.minR && !(l.lvl <= 1 && lev < 4)) return null;
  if (lev === 4 && !l.root && l.lvl > 1) return null;
  let sides = clamp(Math.round((TAU * S.r0) / (W.e * (l.root ? 0.9 : 1.6))), 3, W.sides);
  if (l.root) sides = Math.max(sides, lev < 4 ? 5 : 4);
  const step = l.root ? W.e * 2.2 : Math.max(W.e * (snag || l.dead ? 3.5 : 5), S.r0 * 2.2);
  let N = clamp(Math.ceil(S.L / step), 1, l.root ? 200 : 24);
  if (!l.root && lev >= 2) N = Math.min(N, S.n);
  return { sides, N };
}

export function tube(m, C, S, lev) {
  const pl = plan(S, lev, C);
  if (!pl) return;
  const W = WLEV[lev],
    { l, L } = S,
    { sides, N } = pl,
    t = C.t,
    H = C.T.S.h,
    sc = C.X.sy;
  const pointed = l.cap === 'point',
    comp = sides === 3 ? 1.3 : sides === 4 ? 1.12 : sides < 8 ? 1.05 : 1.01;
  const fresh = l.fresh ? 1 : (l.r ?? 0.5) * 0.9,
    mip = lev ? 3 : 2;
  const st = [];
  if (l.root && lev < 2 && S.exposed < 1e8) {
    let s = 0;
    while (s < L) {
      st.push(s);
      s += (L / N) * (s < S.exposed + 0.8 ? 0.6 : 1.8);
    }
    st.push(L);
    if (L - st[st.length - 2] < 0.02) st.splice(st.length - 2, 1);
  } else for (let k = 0; k <= N; k++) st.push((k / N) * L);
  const M = st.length,
    last = pointed ? M - 1 : M;
  const o = { i: 0 };
  const put = (p, n, uu, vv, rr, kind, sk, ao, sun) => {
    const b = m.nv * WS,
      V = m.V,
      q = C.grip(p),
      rl = C.rel(p);
    V[b] = q[0];
    V[b + 1] = q[1];
    V[b + 2] = q[2];
    V[b + 3] = t.slot;
    V[b + 4] = n[0];
    V[b + 5] = n[1];
    V[b + 6] = n[2];
    V[b + 7] = C.probe(p, n);
    V[b + 8] = clamp(ao * (kind ? 0.8 : 1));
    V[b + 9] = 0;
    V[b + 10] = clamp(fresh);
    V[b + 11] = sun;
    V[b + 12] = uu;
    V[b + 13] = vv;
    V[b + 14] = kind ? 1 : sk[0];
    V[b + 15] = sk[1];
    V[b + 16] = o.d[0];
    V[b + 17] = o.d[1];
    V[b + 18] = o.d[2];
    V[b + 19] = Math.min(sk[2], 0.99) + Math.round(rr * (H / sc) * 500);
    V[b + 20] = rl[0];
    V[b + 21] = rl[1];
    V[b + 22] = lev;
    V[b + 23] = 0;
    return m.nv++;
  };
  const base0 = m.nv;
  let prev = -1;
  for (let k = 0; k < last; k++) {
    m.grow();
    const s = st[k];
    S.at(s, o);
    const row = S.station(s),
      base = m.nv,
      vv = S.vo + s * (H / sc);
    for (let j = 0; j <= sides; j++) {
      const fa = j / sides,
        a = S.rot + fa * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a);
      const n = [o.u[0] * ca + o.w[0] * sa, o.u[1] * ca + o.w[1] * sa, o.u[2] * ca + o.w[2] * sa];
      let sk, ao, sun;
      if (S.nS > 1) {
        const fj = fa * S.nS,
          j0 = Math.floor(fj) % S.nS,
          fu = fj - Math.floor(fj),
          A = row[j0],
          B = row[(j0 + 1) % S.nS];
        sk = [mix(A[0][0], B[0][0], fu), mix(A[0][1], B[0][1], fu), mix(A[0][2], B[0][2], fu)];
        ao = mix(A[1], B[1], fu);
        sun = mix(A[2], B[2], fu);
      } else [sk, ao, sun] = row[0];
      const rr = (sides >= 5 ? S.shape(o, s, fa % 1, sk, W.relief, mip) : o.r) * comp;
      let p = [o.p[0] + n[0] * rr, o.p[1] + n[1] * rr, o.p[2] + n[2] * rr];
      if (k === M - 1 && !pointed) {
        const h =
          (0.5 + 0.5 * Math.sin(a * 2 + S.seed)) * 0.6 +
          0.4 * vn3(ca * 2 + 3, sa * 2 + 3, 1, S.seed) +
          (j % sides === 0 ? 0.3 : 0);
        p = mad(p, o.d, (h - 0.4) * (l.splinter ? l.splinter * sc : rr * 2.5));
      }
      put(p, n, S.uo + fa * S.around + S.twist * vv, vv, o.r * comp, 0, sk, ao, sun);
    }
    if (prev >= 0)
      for (let j = 0; j < sides; j++) {
        m.tri(prev + j, prev + j + 1, base + j + 1);
        m.tri(prev + j, base + j + 1, base + j);
      }
    prev = base;
  }
  if (sides >= 10 && last > 2 && S.relief > 0) {
    const V = m.V,
      w = sides + 1,
      g = (k, j) => (base0 + k * w + ((j + sides) % sides)) * WS,
      kk = C.nk ?? 0.5;
    for (let k = 0; k < last; k++)
      for (let j = 0; j <= sides; j++) {
        const a = g(k, j - 1),
          b = g(k, j + 1),
          c = g(Math.max(0, k - 1), j),
          e = g(Math.min(last - 1, k + 1), j),
          q = (base0 + k * w + j) * WS;
        const tx = V[b] - V[a],
          ty = V[b + 1] - V[a + 1],
          tz = V[b + 2] - V[a + 2],
          bx = V[e] - V[c],
          by = V[e + 1] - V[c + 1],
          bz = V[e + 2] - V[c + 2];
        let nx = ty * bz - tz * by,
          ny = tz * bx - tx * bz,
          nz = tx * by - ty * bx;
        let il = 1 / (Math.hypot(nx, ny, nz) || 1);
        if (nx * V[q + 4] + ny * V[q + 5] + nz * V[q + 6] < 0) il = -il;
        nx = mix(V[q + 4], nx * il, kk);
        ny = mix(V[q + 5], ny * il, kk);
        nz = mix(V[q + 6], nz * il, kk);
        il = 1 / (Math.hypot(nx, ny, nz) || 1);
        V[q + 4] = nx * il;
        V[q + 5] = ny * il;
        V[q + 6] = nz * il;
      }
  }
  m.grow();
  S.at(L, o);
  const A = S.station(L)[0],
    vv = S.vo + L * (H / sc);
  if (pointed) {
    const tip = put(o.p, o.d, S.uo + S.around / 2, vv, S.minR, 0, A[0], A[1], A[2]);
    for (let j = 0; j < sides; j++) m.tri(prev + j, prev + j + 1, tip);
  } else {
    const sp = (l.splinter || 0.02) * sc,
      tip = put(mad(o.p, o.d, -sp * 0.4), o.d, S.uo, vv, S.minR, 5, A[0], A[1], A[2]);
    for (let j = 0; j < sides; j++) m.tri(prev + j, prev + j + 1, tip);
  }
}

export function woodError(C, surfs, lev) {
  if (!lev) return 0;
  const W = WLEV[lev],
    E = [],
    o = {},
    o2 = {};
  const compOf = (n) => (n === 3 ? 1.3 : n === 4 ? 1.12 : n < 8 ? 1.05 : 1.01);
  surfs.forEach((S, si) => {
    const area = S.L * Math.max(S.r0, 0.012) * 2,
      pl = plan(S, lev, C);
    if (!pl) {
      E.push(S.l.twigNew ? [0.02, area * 0.5] : [Math.max(S.r0, 0.01) * 2 + S.L * 0.06, area]);
      return;
    }
    if (S.l.twigNew) {
      E.push([0.01, area]);
      return;
    }
    const ns = S.l.root ? 80 : 4,
      comp = compOf(pl.sides);
    for (let i = 0; i < ns; i++) {
      const s = ((i + 0.5) / ns) * S.L,
        fa = (i * 0.618 + si * 0.37) % 1;
      S.at(s, o);
      const sk = S.station(s)[0][0];
      const r1 = S.shape(o, s, fa, sk, 1, 2);
      const k = Math.min(pl.N - 1, Math.floor((s / S.L) * pl.N)),
        sa = (k / pl.N) * S.L,
        sb = ((k + 1) / pl.N) * S.L,
        f = (s - sa) / (sb - sa || 1);
      const j = Math.floor(fa * pl.sides),
        g = fa * pl.sides - j;
      const rc = (ss, ff) => {
        S.at(ss, o2);
        return (pl.sides >= 5 ? S.shape(o2, ss, ff % 1, sk, W.relief, 3) : o2.r) * comp;
      };
      const ra = mix(rc(sa, j / pl.sides), rc(sa, (j + 1) / pl.sides), g),
        rb = mix(rc(sb, j / pl.sides), rc(sb, (j + 1) / pl.sides), g);
      const sag = 1 - (1 - Math.cos(Math.PI / pl.sides)) * (1 - Math.abs(2 * g - 1));
      const pa = S.at(sa, o2).p,
        pb = S.at(sb, o2).p;
      E.push([Math.abs(r1 - mix(ra, rb, f) * sag) + dist(lerp3(pa, pb, f), o.p), area / ns]);
    }
  });
  E.sort((a, b) => a[0] - b[0]);
  const tot = E.reduce((s, e) => s + e[1], 0);
  let acc = 0;
  for (const e of E) {
    acc += e[1];
    if (acc >= tot * 0.9) return e[0];
  }
  return 0;
}

export function cone(m, C, p, d, L, age, ao, sun, lev) {
  const [u, w] = frame(d),
    R = L * 0.36,
    rl = C.rel(p),
    pr = C.probe(p, d);
  const V = (q, n, a, b, k = 1) => {
    const o = m.nv * WS;
    m.V.set(
      [
        q[0],
        q[1],
        q[2],
        C.t.slot,
        n[0],
        n[1],
        n[2],
        pr,
        ao * k,
        4,
        age,
        0.5,
        a,
        b,
        age,
        sun,
        d[0],
        d[1],
        d[2],
        0,
        rl[0],
        rl[1],
        lev,
        0,
      ],
      o,
    );
    return m.nv++;
  };
  const prof = (t) => Math.sin(Math.PI * Math.pow(clamp(t, 0.02, 0.98), 0.8));
  m.grow();
  const n = lev === 0 ? 34 : lev === 1 ? 14 : 0;
  const sides = lev < 2 ? 6 : 4,
    rings = lev < 2 ? 3 : 2,
    core = n ? 0.7 : 1;
  const top = V(p, mul(d, -1), 0.5, 0, 0.6);
  let prev = -1;
  for (let j = 0; j < rings; j++) {
    const t = (j + 0.6) / (rings + 0.4),
      c = mad(p, d, L * t),
      b = m.nv;
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * TAU,
        nn = comb(u, Math.cos(a), w, Math.sin(a));
      V(mad(c, nn, R * prof(t) * core), nn, s / sides, t, n ? 0.5 : 1);
    }
    for (let s = 0; s < sides; s++) {
      const s1 = (s + 1) % sides;
      if (prev < 0) m.tri(top, b + s, b + s1);
      else {
        m.tri(prev + s, prev + s1, b + s1);
        m.tri(prev + s, b + s1, b + s);
      }
    }
    prev = b;
  }
  const tip = V(mad(p, d, L), d, 0.5, 1);
  for (let s = 0; s < sides; s++) m.tri(prev + s, prev + ((s + 1) % sides), tip);
  for (let i = 0; i < n; i++) {
    const t = 0.08 + 0.86 * (i / n),
      a = i * 2.39996,
      nn = comb(u, Math.cos(a), w, Math.sin(a)),
      sd = cross(d, nn),
      c = mad(p, d, L * t),
      rr = R * (0.35 + 0.75 * prof(t));
    const wd = rr * (lev ? 0.6 : 0.42),
      b0 = mad(c, nn, rr * 0.5),
      e = mad(mad(c, nn, rr * 1.15), d, L * 0.1),
      sn = norm(mad(nn, d, -0.5));
    const i0 = V(mad(b0, sd, -wd), sn, 0.06, 0.06, 0.6),
      i1 = V(mad(b0, sd, wd), sn, 0.06, 0.06, 0.6),
      i2 = V(mad(e, d, -L * 0.06), norm(mad(nn, d, -1.2)), 0.06, 0.06, 1.1),
      i3 = V(mad(e, d, L * 0.05), norm(mad(nn, d, 0.8)), 0.06, 0.06, 0.9);
    m.tri(i0, i1, i2);
    m.tri(i0, i2, i3);
    m.tri(i1, i3, i2);
  }
}
