import {
  add,
  sub,
  madd,
  dot,
  cross,
  norm,
  mix3,
  anyPerp,
  makeRng,
  UP,
  TAU,
  clamp,
  mix,
  ss,
  noise,
  fbm,
  veinPhase,
} from './plants-flora.js';
const len = (v) => Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
const dist = (a, b) => {
  const x = a[0] - b[0],
    y = a[1] - b[1],
    z = a[2] - b[2];
  return Math.sqrt(x * x + y * y + z * z);
};
export const normOr = (v, f = UP) => {
  const l = len(v);
  return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : f;
};
export const rej = (v, n) => madd(v, n, -dot(v, n));
export const jit3 = (R, v, k) => normOr([v[0] + (R() - 0.5) * k, v[1] + (R() - 0.5) * k, v[2] + (R() - 0.5) * k], v);
const SHAPES = {
  pothos: {
    o: [
      [-0.08, 0.03],
      [-0.18, 0.09],
      [-0.22, 0.2],
      [-0.18, 0.31],
      [-0.07, 0.4],
      [0.1, 0.44],
      [0.3, 0.43],
      [0.5, 0.375],
      [0.68, 0.29],
      [0.83, 0.185],
      [0.94, 0.08],
      [1, 0],
    ],
    cup: 0.115,
    arch: 0.2,
    lobe: 0.03,
    wave: 0.014,
    twist: 0.2,
    quilt: 0.005,
    asym: 0.09,
    bend: 0.05,
  },
  philo: {
    o: [
      [-0.08, 0.045],
      [-0.19, 0.11],
      [-0.25, 0.2],
      [-0.23, 0.3],
      [-0.14, 0.375],
      [0.03, 0.41],
      [0.24, 0.4],
      [0.45, 0.35],
      [0.65, 0.27],
      [0.82, 0.17],
      [0.94, 0.07],
      [1, 0],
    ],
    cup: 0.115,
    arch: 0.22,
    lobe: 0.04,
    wave: 0.016,
    twist: 0.22,
    quilt: 0.006,
    asym: 0.07,
    bend: 0.06,
  },
  fig: {
    o: [
      [0.03, 0.12],
      [0.14, 0.27],
      [0.32, 0.36],
      [0.52, 0.35],
      [0.72, 0.27],
      [0.89, 0.14],
      [1, 0],
    ],
    cup: 0.09,
    arch: 0.16,
    lobe: 0,
    wave: 0.01,
    twist: 0.3,
    quilt: 0.005,
    asym: 0.12,
    bend: 0.05,
  },
  trained: {
    o: [
      [-0.07, 0.035],
      [-0.16, 0.1],
      [-0.19, 0.2],
      [-0.14, 0.3],
      [-0.02, 0.38],
      [0.16, 0.41],
      [0.36, 0.395],
      [0.56, 0.335],
      [0.74, 0.245],
      [0.88, 0.14],
      [0.96, 0.06],
      [1, 0],
    ],
    cup: 0.115,
    arch: 0.2,
    lobe: 0.03,
    wave: 0.014,
    twist: 0.2,
    quilt: 0.006,
    asym: 0.07,
    bend: 0.06,
  },
  trail: {
    o: [
      [-0.07, 0.035],
      [-0.15, 0.1],
      [-0.17, 0.21],
      [-0.1, 0.31],
      [0.06, 0.38],
      [0.27, 0.385],
      [0.5, 0.33],
      [0.7, 0.245],
      [0.87, 0.135],
      [1, 0],
    ],
    cup: 0.11,
    arch: 0.2,
    lobe: 0.03,
    wave: 0.014,
    twist: 0.25,
    quilt: 0.005,
    asym: 0.1,
    bend: 0.06,
  },
  strap: {
    o: [
      [0.06, 0.08],
      [0.2, 0.16],
      [0.45, 0.2],
      [0.7, 0.16],
      [0.88, 0.09],
      [1, 0],
    ],
    cup: 0.07,
    arch: 0.28,
    lobe: 0,
    wave: 0.015,
    twist: 0.4,
    quilt: 0.005,
    asym: 0.08,
    bend: 0.1,
  },
};
const LODS = [
  [2, 1, 0],
  [3, 1, 0],
  [4, 1, 0],
  [3, 1, 2],
  [4, 1, 2],
  [6, 1, 2],
  [6, 2, 2],
  [8, 2, 2],
  [10, 3, 2],
  [12, 4, 2],
];
function topo(nr, nc, rk) {
  const P = [],
    T = [],
    rin = rk ? (nc > 1 ? 0.7 : 0.55) : 1,
    V = (t, r) => (P.push([t, r]), P.length - 1);
  const G = [];
  for (let j = 0; j < nr; j++) {
    const row = [];
    for (let i = 0; i <= nc; i++) row.push(V(j / nr, (rin * i) / nc));
    G.push(row);
  }
  const tip = V(1, 0);
  for (let j = 0; j < nr; j++)
    for (let i = 0; i < nc; i++) {
      const a = G[j][i],
        d = G[j][i + 1];
      if (j === nr - 1) {
        T.push(a, tip, d);
        continue;
      }
      const b = G[j + 1][i],
        c = G[j + 1][i + 1];
      T.push(a, b, c, a, c, d);
    }
  if (rk) {
    let prev = V(0, 1);
    for (let j = 0; j < nr; j++) {
      const a = G[j][nc],
        b = j === nr - 1 ? tip : G[j + 1][nc];
      for (let k = 1; k <= rk; k++) {
        const cur = j === nr - 1 && k === rk ? tip : V((j + k / rk) / nr, 1);
        const early = k <= rk / 2 || b === tip;
        if (cur === tip) {
          T.push(a, tip, prev);
          break;
        }
        if (early) T.push(a, cur, prev);
        else T.push(b, cur, prev);
        if (early && b !== tip && k + 1 > rk / 2) T.push(a, b, cur);
        prev = cur;
      }
    }
  }
  return { P, T };
}
const TOPO = LODS.map((l) => topo(...l));
const LT = TOPO.map((t) => (t.T.length / 3) * 2);
export const lodTris = (k) => LT[k];
function cr(P, n) {
  const out = [],
    m = P.length;
  for (let i = 0; i < m - 1; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(m - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const u = k / n;
      out.push(
        [0, 1].map(
          (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * u +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u),
        ),
      );
    }
  }
  out.push(P[m - 1].slice());
  return out;
}
function curve(P) {
  const D = cr(P, 10),
    acc = [0];
  for (let i = 1; i < D.length; i++) {
    const bx = D[i][0] - D[i - 1][0],
      by = D[i][1] - D[i - 1][1],
      l = Math.hypot(bx, by);
    let turn = 0;
    if (i > 1) {
      const ax = D[i - 1][0] - D[i - 2][0],
        ay = D[i - 1][1] - D[i - 2][1];
      turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
    }
    acc.push(acc[i - 1] + l + turn * 0.16);
  }
  const L = acc[acc.length - 1],
    T = new Float64Array(518);
  let k = 1,
    iw = 0,
    ib = 0;
  for (let i = 0; i <= 256; i++) {
    const s = (L * i) / 256;
    while (k < D.length - 1 && acc[k] < s) k++;
    const f = clamp((s - acc[k - 1]) / (acc[k] - acc[k - 1] || 1));
    T[i * 2] = mix(D[k - 1][0], D[k][0], f);
    T[i * 2 + 1] = Math.max(0, mix(D[k - 1][1], D[k][1], f));
    if (T[i * 2 + 1] > T[iw * 2 + 1]) iw = i;
    if (T[i * 2] < T[ib * 2]) ib = i;
  }
  return { T, tw: iw / 256, tb: ib / 256, fmin: Math.min(0, T[ib * 2]), hw: T[iw * 2 + 1] };
}
const CURVES = {},
  VARS = {},
  CACHE = {};
export const NVAR = 10;
const LOW = { 2: [-0.45, 0.42], 3: [-0.3, 0.06, 0.55], 4: [-0.08, -0.7, 0.28, 0.68] };
function variant(shape, vi) {
  const slot = (VARS[shape] ||= []);
  if (slot[vi]) return slot[vi];
  const S = SHAPES[shape],
    R = makeRng(1000 + vi * 77 + shape.length * 13 + shape.charCodeAt(1)),
    cv = (CURVES[shape] ||= curve(S.o));
  const wk = R.range(1.0, 1.16),
    lk = R.range(0.9, 1.15),
    asym = (R() - 0.5) * 2 * S.asym,
    bend = (R() - 0.5) * 2 * S.bend;
  const dome = vi % 6 === 5,
    cup = S.cup * R.range(0.7, 1.2) * (dome ? -0.55 : 1),
    arch = S.arch * R.range(0.6, 1.4),
    twist = (R() - 0.5) * 2 * S.twist;
  const wph = R() * 6,
    wph2 = R() * 6,
    wf = R.range(8, 12),
    wa = S.wave * R.range(0.5, 1.5),
    rnd = R(),
    side = R() < 0.5 ? 1 : -1,
    curl = R() < 0.35 ? R.range(0.02, 0.045) : 0,
    vseed = Math.floor(R() * 9999);
  const hw = cv.hw * wk,
    fmin = cv.fmin * lk;
  const g = arch * 2.2,
    g0 = g * 0.62;
  return (slot[vi] = {
    S,
    cv,
    wk,
    lk,
    asym,
    bend,
    cup,
    twist,
    wph,
    wph2,
    wf,
    wa,
    rnd,
    side,
    curl,
    vseed,
    hw,
    fmin,
    g,
    g0,
    sq: 4 * (cup / hw) ** 2,
  });
}
const O3 = new Float64Array(3),
  SCR = new Float64Array(15);
function surf(K, f, x, wave, out, o) {
  const sp = K.g0 * f - 0.5 * K.g * f * f * (f > 0 ? 0.84 + 0.4 * f : 0.84);
  const slope = K.g0 - K.g * f * (f > 0 ? 0.84 + 0.6 * f : 0.84),
    il = 1 / Math.sqrt(1 + slope * slope),
    ct = il,
    st = slope * il;
  const ax = x / K.hw,
    aa = ax < 0 ? -ax : ax,
    a2 = ax * ax,
    fade = 1 - 0.4 * ss(0.6, 1, f);
  let h = K.cup * a2 * fade + K.S.lobe * ss(0.2, K.fmin - 0.01, f) * a2;
  if (wave) h += K.wa * Math.sin(f * K.wf + (x > 0 ? K.wph : K.wph2)) * Math.min(1.2, a2);
  if (K.curl && x * K.side > 0) h += K.curl * a2 * aa * (1 - ss(0.1, 0.7, Math.abs(f - 0.4)));
  h -= K.cup * 0.3 * fade;
  const xs = x * (1 - Math.min(0.16, K.sq * a2));
  const tw = K.twist * clamp((f + 0.1) / 1.1),
    c = 1 - tw * tw * 0.5,
    s = tw - (tw * tw * tw) / 6;
  const X = xs * c - h * s,
    H = xs * s + h * c,
    q = f > 0 ? f : 0;
  out[o] = f - st * H;
  out[o + 1] = X + K.bend * q * q;
  out[o + 2] = sp + ct * H;
}
const PXF0 = -0.3,
  PXF1 = 1.0,
  PXN = 16;
function proxy(shape, vi) {
  const K = variant(shape, vi);
  if (K.px) return K.px;
  const T = K.cv.T,
    wd = new Float32Array(PXN),
    ht = new Float32Array(PXN * 2),
    pts = [];
  const at = (f) => clamp(((f - PXF0) / (PXF1 - PXF0)) * (PXN - 1), 0, PXN - 1);
  for (let i = 0; i <= 256; i++) {
    let f = T[i * 2];
    if (f < 0) f *= K.lk;
    const k = Math.round(at(f)),
      w = T[i * 2 + 1] * K.wk;
    if (w > wd[k]) wd[k] = w;
  }
  for (let k = 0; k < PXN; k++) {
    const f = mix(PXF0, PXF1, k / (PXN - 1)),
      w = Math.max(wd[k], 0.08);
    surf(K, f, 0, 0, O3, 0);
    const h0 = O3[2];
    surf(K, f, w, 0, O3, 0);
    ht[k * 2] = h0;
    ht[k * 2 + 1] = (O3[2] - h0) / (w * w);
  }
  const S7 = [
    [K.fmin * 0.8, 0.6],
    [0.0, 0.85],
    [0.0, 0],
    [0.22, 0.95],
    [0.22, 0.45],
    [0.45, 0.95],
    [0.45, 0.4],
    [0.68, 0.85],
    [0.68, 0],
    [0.86, 0.5],
    [0.96, 0],
  ];
  for (const [f, r] of S7) {
    const w = wd[Math.round(at(f))];
    for (let sg = 1; sg >= -1; sg -= 2) {
      if (!r && sg < 0) break;
      surf(K, f, w * r * sg, 0, O3, 0);
      pts.push(O3[0], O3[1], O3[2]);
    }
  }
  return (K.px = { wd, ht, pts: new Float32Array(pts) });
}
export function leafForm(shape, lod, vi) {
  const slot = ((CACHE[shape] ||= [])[lod] ||= []);
  let F = slot[vi];
  if (F) return F;
  const K = variant(shape, vi),
    { S, cv, asym, wk, lk } = K,
    [nr, nc, rk] = LODS[lod],
    { P: TP, T: TT } = TOPO[lod];
  const cor = S.o[0][0] < 0,
    nOut = nr * (rk || 1),
    wave = nOut >= 10 ? 1 : 0;
  const t0 = 0.03;
  const station = (t) => {
    if (t >= 1) return 1;
    if (!rk) {
      const L = cor ? LOW[nr] : null;
      if (L) {
        const v = L[Math.round(t * nr)];
        return v < 0 ? mix(cv.tb, cv.tw, -v) : mix(cv.tw, 1, v);
      }
    }
    return mix(cor ? cv.tb * (nOut <= 6 ? 1.1 : nOut <= 8 ? 0.8 : 0.5) : t0, 1, t);
  };
  const infl = nOut <= 3 ? 1.08 : nOut <= 6 ? 1.04 : 1;
  const m0 = new Int32Array(TP.length),
    m1 = new Int32Array(TP.length),
    FX = new Float64Array(TP.length * 8);
  let nv = 0;
  for (let i = 0; i < TP.length; i++) {
    const [t, r] = TP[i],
      ci = Math.round(station(t) * 256) * 2;
    let of = cv.T[ci];
    if (of < 0) of *= lk;
    const ox = cv.T[ci + 1] * wk * infl;
    const m = t >= 1 ? 1 : t === 0 ? 0 : 0.5 * Math.max(of, 0) + 0.5 * t ** 1.3;
    for (let s = 0; s < 2; s++) {
      if (s && r === 0) {
        m1[i] = m0[i];
        continue;
      }
      const sg = s ? -1 : 1;
      let f = mix(m, of, r);
      if (f < 0) f *= 1 + asym * sg;
      (s ? m1 : m0)[i] = nv;
      FX[nv * 3] = f;
      FX[nv * 3 + 1] = sg * ox * r * (1 + asym * sg);
      FX[nv * 3 + 2] = sg * r;
      nv++;
    }
  }
  const P = new Float32Array(nv * 3),
    N = new Float32Array(nv * 3),
    UV = new Float32Array(nv * 2),
    V = new Float32Array(nv * 2),
    I = new Int32Array(TT.length * 2);
  const fspan = 1 - K.fmin,
    e = 0.012,
    quilt = nr >= 10,
    vari = nr >= 8 && (shape === 'pothos' || shape === 'trail'),
    A = SCR;
  for (let i = 0; i < nv; i++) {
    const f = FX[i * 3],
      x = FX[i * 3 + 1],
      rr = FX[i * 3 + 2],
      r = Math.abs(rr),
      uv = clamp((f - K.fmin) / fspan);
    surf(K, f, x, wave, A, 0);
    surf(K, f + e, x, wave, A, 3);
    surf(K, f, x + e, wave, A, 9);
    if (r === 0) surf(K, f, x - e, wave, A, 12);
    const j = r === 0 ? 12 : 0;
    const ax = A[3] - A[0],
      ay = A[4] - A[1],
      az = A[5] - A[2],
      bx = A[9] - A[j],
      by = A[10] - A[j + 1],
      bz = A[11] - A[j + 2];
    let nx = ay * bz - az * by,
      ny = az * bx - ax * bz,
      nz = ax * by - ay * bx;
    const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    nx *= l;
    ny *= l;
    nz *= l;
    const ph = nr >= 8 ? veinPhase(uv, r, K.rnd) : 0,
      qd = quilt ? -S.quilt * Math.cos(ph * TAU) * Math.sin(Math.PI * r) : 0;
    P[i * 3] = A[0] + nx * qd;
    P[i * 3 + 1] = A[1] + ny * qd;
    P[i * 3 + 2] = A[2] + nz * qd;
    N[i * 3] = nx;
    N[i * 3 + 1] = ny;
    N[i * 3 + 2] = nz;
    UV[i * 2] = 0.5 + 0.5 * rr;
    UV[i * 2 + 1] = uv;
    if (vari) V[i * 2] = noise(ph * 0.8, r * 1.6 + (x > 0 ? 3 : 0), K.vseed) * 0.95 + 0.12 * (1 - r);
    V[i * 2 + 1] = r * 0.5 + uv * 0.5;
  }
  const nt = TT.length;
  for (let i = 0; i < nt; i += 3) {
    I[i] = m0[TT[i]];
    I[i + 1] = m0[TT[i + 1]];
    I[i + 2] = m0[TT[i + 2]];
    I[nt + i] = m1[TT[i]];
    I[nt + i + 1] = m1[TT[i + 2]];
    I[nt + i + 2] = m1[TT[i + 1]];
  }
  const ti = m0[nr * (nc + 1)] * 3;
  return (slot[vi] = { P, N, UV, V, I, nv, rnd: K.rnd, tip: [P[ti], P[ti + 1], P[ti + 2]], hw: K.hw });
}
export function packer(L1, d0, d1, margin = 0.055) {
  const cw = L1 * 1.5,
    cells = new Map(),
    key = (i, j, k) => ((i + 512) * 1024 + j + 512) * 1024 + k + 512,
    fk = (PXN - 1) / (PXF1 - PXF0),
    near = [];
  function gather(cx, cy, cz, rad) {
    near.length = 0;
    const i0 = Math.floor(cx / cw),
      j0 = Math.floor(cy / cw),
      k0 = Math.floor(cz / cw);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const l = cells.get(key(i0 + i, j0 + j, k0 + k));
          if (!l) continue;
          for (let n = 0; n < l.length; n++) {
            const q = l[n],
              dx = q.cx - cx,
              dy = q.cy - cy,
              dz = q.cz - cz,
              r = q.r + rad;
            if (dx * dx + dy * dy + dz * dz < r * r) near.push(q);
          }
        }
  }
  function hits(S, dx, dy, dz, Bq, bx, by, bz, th) {
    const m = Bq.m,
      il = Bq.il,
      wd = Bq.wd,
      ht = Bq.ht,
      t = th * il,
      grow = 1.1;
    const ox = dx - bx - m[0],
      oy = dy - by - m[1],
      oz = dz - bz - m[2],
      f0 = m[3] * il,
      f1 = m[4] * il,
      f2 = m[5] * il,
      x0 = m[6] * il,
      x1 = m[7] * il,
      x2 = m[8] * il,
      n0 = m[9] * il,
      n1 = m[10] * il,
      n2 = m[11] * il;
    for (let i = 0; i < S.length; i += 3) {
      const x = S[i] + ox,
        y = S[i + 1] + oy,
        z = S[i + 2] + oz;
      const h = x * n0 + y * n1 + z * n2;
      if (h > 0.45 || h < -0.3) continue;
      const k = (((x * f0 + y * f1 + z * f2 - PXF0) * fk + 100.5) | 0) - 100;
      if (k < 0 || k >= PXN) continue;
      const xx = x * x0 + y * x1 + z * x2,
        w = wd[k] * grow;
      if (xx > w || xx < -w) continue;
      const e = h - ht[k * 2] - ht[k * 2 + 1] * xx * xx;
      if (e < t && e > -t) return true;
    }
    return false;
  }
  function blade(p, F, N, L, shape, vi) {
    let X = cross(N, F);
    X = len(X) < 1e-4 ? anyPerp(F) : norm(X);
    const Nn = cross(F, X),
      px = proxy(shape, vi),
      src = px.pts,
      W = new Float64Array(src.length);
    for (let i = 0; i < src.length; i += 3) {
      const a = src[i] * L,
        b = src[i + 1] * L,
        h = src[i + 2] * L;
      W[i] = p[0] + F[0] * a + X[0] * b + Nn[0] * h;
      W[i + 1] = p[1] + F[1] * a + X[1] * b + Nn[1] * h;
      W[i + 2] = p[2] + F[2] * a + X[2] * b + Nn[2] * h;
    }
    const m = new Float64Array(12);
    m.set(p, 0);
    m.set(F, 3);
    m.set(X, 6);
    m.set(Nn, 9);
    return {
      m,
      W,
      L,
      il: 1 / L,
      wd: px.wd,
      ht: px.ht,
      cx: p[0] + F[0] * L * 0.4,
      cy: p[1] + F[1] * L * 0.4,
      cz: p[2] + F[2] * L * 0.4,
      r: L * 0.7,
    };
  }
  function put(b) {
    const k = key(Math.floor(b.cx / cw), Math.floor(b.cy / cw), Math.floor(b.cz / cw));
    let l = cells.get(k);
    if (!l) cells.set(k, (l = []));
    l.push(b);
  }
  function clear(b, dx, dy, dz, slack) {
    const cx = b.cx + dx,
      cy = b.cy + dy,
      cz = b.cz + dz;
    for (let i = 0; i < near.length; i++) {
      const q = near[i],
        ex = q.cx - cx,
        ey = q.cy - cy,
        ez = q.cz - cz,
        r = q.r + b.r;
      if (ex * ex + ey * ey + ez * ez > r * r) continue;
      const th = (q.L + b.L) * 0.5 * margin * slack;
      if (hits(b.W, dx, dy, dz, q, 0, 0, 0, th) || hits(q.W, 0, 0, 0, b, dx, dy, dz, th)) {
        if (i) {
          near[i] = near[0];
          near[0] = q;
        }
        return false;
      }
    }
    return true;
  }
  return {
    place(o, n, F, N, L, shape, vi, pref, slack = 1, sep = 0.2) {
      pref = clamp(pref, d0, d1);
      const b = blade(madd(o, n, pref), F, N, L, shape, vi),
        mid = (d0 + d1) / 2 - pref;
      gather(b.cx + n[0] * mid, b.cy + n[1] * mid, b.cz + n[2] * mid, b.r + (d1 - d0) / 2);
      for (let i = 0; i < near.length; i++) {
        const q = near[i],
          dx = q.cx - b.cx,
          dy = q.cy - b.cy,
          dz = q.cz - b.cz,
          dn = dx * n[0] + dy * n[1] + dz * n[2],
          r = (q.L + b.L) * sep * slack;
        if (dx * dx + dy * dy + dz * dz - dn * dn < r * r) return -1;
      }
      const st = (d1 - d0) / 5;
      let d = NaN;
      for (let k = 0; k < 11; k++) {
        const e = (k & 1 ? 1 : -1) * ((k + 1) >> 1) * st;
        if (pref + e < d0 - 1e-6 || pref + e > d1 + 1e-6) continue;
        if (clear(b, n[0] * e, n[1] * e, n[2] * e, slack)) {
          d = e;
          break;
        }
      }
      if (d !== d) return -1;
      if (d) {
        const sx = n[0] * d,
          sy = n[1] * d,
          sz = n[2] * d;
        b.m[0] += sx;
        b.m[1] += sy;
        b.m[2] += sz;
        b.cx += sx;
        b.cy += sy;
        b.cz += sz;
        for (let i = 0; i < b.W.length; i += 3) {
          b.W[i] += sx;
          b.W[i + 1] += sy;
          b.W[i + 2] += sz;
        }
      }
      put(b);
      return pref + d;
    },
    cuts(pts) {
      let n = 0;
      const S1 = new Float64Array(3);
      for (let i = 1; i < pts.length - 1; i++) {
        S1.set(pts[i]);
        gather(S1[0], S1[1], S1[2], 0);
        for (const q of near)
          if (hits(S1, 0, 0, 0, q, 0, 0, 0, q.L * 0.22)) {
            n++;
            break;
          }
      }
      return n;
    },
    add(p, F, N, L, shape, vi, slack = 1) {
      const b = blade(p, F, N, L, shape, vi);
      gather(b.cx, b.cy, b.cz, b.r);
      if (!clear(b, 0, 0, 0, slack)) return false;
      put(b);
      return true;
    },
  };
}
export function ctx(B, S, fallbackCap) {
  const env = B.env,
    R = B.rng;
  const fin = (v, d) => (Number.isFinite(v) ? v : d);
  const C = {
    B,
    S,
    env,
    R,
    leaf: B.leaf,
    bark: B.bark,
    q: clamp(fin(S.q, 0.5)),
    h: clamp(fin(S.h, 2), 0.15, 16),
    r: clamp(fin(S.r, 0.5), 0.05, 12),
    I: clamp(fin(S.I, 0.6)),
    age: clamp(fin(S.age, 0.6)),
    stress: clamp(fin(S.stress, 0.15)),
    care: clamp(fin(S.care, 0.3)),
    moist: clamp(fin(S.moist, 0.6)),
    L: normOr(S.L || UP),
    off: [fin(S.off?.[0], 0), 0, fin(S.off?.[1], 0)],
    cap: Math.max(300, Number.isFinite(S.cap) ? S.cap : fallbackCap),
    p: [S.x, S.y, S.z],
    ns: (S.seed | 0) * 7 + 3,
  };
  C.solid = typeof env.solid === 'function' ? env.solid : () => 99;
  C.senv = C.solid;
  C.keep = typeof env.keepout === 'function' ? env.keepout : null;
  const gmemo = new Map();
  C.ground = (x, z) => {
    const i = Math.round(x * 10),
      j = Math.round(z * 10),
      k = (i + 4096) * 8192 + j + 4096;
    let g = gmemo.get(k);
    if (g === undefined) {
      g = env.ground(i / 10, j / 10);
      if (!Number.isFinite(g)) g = S.y;
      gmemo.set(k, g);
    }
    return g;
  };
  C.water = Number.isFinite(env.water) ? env.water : -100;
  C.maxNodes = 58;
  C.dead = clamp((0.005 + 0.12 * C.stress + 0.02 * C.age) * (1.15 - C.care), 0, 0.25);
  C.d0 = 0;
  C.stiff = B.stiff;
  C.phase = B.phase;
  C.shag = 1 - C.care;
  return C;
}
export const used = (C) => C.leaf.ni / 3 + C.bark.ni / 3 - C.d0;
export function startCount(C) {
  C.d0 = C.leaf.ni / 3 + C.bark.ni / 3;
}
export function node(C, parent, kind, pts, o) {
  if (C.B.nodes.length >= C.maxNodes || pts.length < 2) {
    if (parent >= 0) C.B.bind(parent);
    return parent;
  }
  return C.B.node(parent, kind, pts, o);
}
export function setupKeep(C, supp) {
  if (!C.keep) {
    C.ko = () => 9;
    return;
  }
  const K = C.keep;
  let collar = 0,
    hits = 0,
    tot = 0;
  const base = C.rootProbe || C.p,
    k0 = K(base[0], base[1], base[2]);
  if (supp) {
    for (let i = 0; i < 12; i++) {
      const s = supp.at(
        supp.u0 + (supp.u1 - supp.u0) * ((i * 0.37) % 1),
        supp.v0 + (supp.v1 - supp.v0) * (0.1 + (0.8 * i) / 12),
      );
      const a = madd(s.p, s.n, 0.02),
        b = madd(s.p, s.n, 0.22),
        ka = K(...a),
        kb = K(...b);
      tot++;
      if (ka < 0.05 && Math.abs(kb - ka - 0.2) < 0.03) {
        hits++;
        collar = Math.max(collar, 0.02 - ka);
      }
    }
  }
  const forgive = hits >= 6 && collar < 0.3;
  const slack = !forgive && k0 < 0 ? Math.min(0.6, -k0 + 0.12) : 0;
  if (forgive)
    C.ko = (x, y, z) => {
      const k = K(x, y, z),
        e = supp.hd(x, y, z) - collar;
      return k > e - 0.025 && e < 0.4 ? 9 : k;
    };
  else {
    const o = slack || 0,
      memo = new Map();
    C.ko = (x, y, z) => {
      const i = Math.round(x * 4),
        j = Math.round(y * 4),
        k = Math.round(z * 4),
        key = ((i + 1024) * 2048 + j + 1024) * 2048 + k + 1024;
      let v = memo.get(key);
      if (v === undefined) memo.set(key, (v = K(i / 4, j / 4, k / 4) + o));
      return v > 0.3 || v < -0.3 ? v : K(x, y, z) + o;
    };
  }
}
export function clearOut(C, p, pad) {
  let d = C.solid(p[0], p[1], p[2]);
  if (d >= pad) return p;
  for (let i = 0; i < 4 && d < pad; i++) {
    const g = grad(C.solid, p);
    p = madd(p, g, pad - d);
    d = C.solid(p[0], p[1], p[2]);
  }
  return p;
}
export function grad(f, p, e = 0.02) {
  const [x, y, z] = p;
  return normOr([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]);
}
export function room(m, nv, ni) {
  if (m.n + nv > m.cap) {
    const c = Math.max((m.cap * 1.5) | 0, m.n + nv);
    const d = new Float32Array(c * 20);
    d.set(m.d.subarray(0, m.n * 20));
    m.d = d;
    m.cap = c;
  }
  if (m.ni + ni + 6 > m.idx.length) {
    let c = m.idx.length * 2;
    while (c < m.ni + ni + 6) c *= 2;
    const a = new Uint32Array(c);
    a.set(m.idx);
    m.idx = a;
  }
}
export function emitLeaf(C, o) {
  const m = C.leaf,
    T = o.form,
    nv = T.nv,
    TI = T.I;
  if (m.n + nv > m.cap || m.ni + TI.length + 6 > m.idx.length) room(m, nv, TI.length);
  const F = o.F,
    fx = F[0],
    fy = F[1],
    fz = F[2],
    U = o.N;
  let xx = U[1] * fz - U[2] * fy,
    xy = U[2] * fx - U[0] * fz,
    xz = U[0] * fy - U[1] * fx,
    xl = Math.sqrt(xx * xx + xy * xy + xz * xz);
  if (xl < 1e-5) {
    [xx, xy, xz] = anyPerp(F);
    xl = 1;
  }
  xx /= xl;
  xy /= xl;
  xz /= xl;
  const nx = fy * xz - fz * xy,
    ny = fz * xx - fx * xz,
    nz = fx * xy - fy * xx;
  const d = m.d,
    base = m.n,
    L = o.L * (o.wid ?? 1),
    A = o.L;
  const px = o.p[0],
    py = o.p[1],
    pz = o.p[2];
  const c0 = o.col[0],
    c1 = o.col[1],
    c2 = o.col[2],
    mode = 1 + clamp(o.dmg || 0, 0, 0.98) * 0.99,
    age = clamp(o.age),
    tr = o.tr;
  const w0 = clamp(o.w),
    wk = o.wk ?? 0.03,
    fl = (o.fl ?? 0.5) * 0.5,
    st = clamp(C.stiff + (C.R() - 0.5) * 0.16);
  const rnd = T.rnd,
    va = o.vary || 0,
    vc = o.vcol,
    ao = (o.ao ?? 1) - 0.04,
    phase = C.phase;
  const lim = o.lim,
    gfl = o.floor ?? -1e9,
    soft = 0.08 * A;
  let lx = 0,
    ly = 0,
    lz = 0,
    ld = 0;
  if (lim) {
    lx = lim[0];
    ly = lim[1];
    lz = lim[2];
    ld = -o.gap + soft;
  }
  const P = T.P,
    TN = T.N,
    UV = T.UV,
    V = T.V;
  let q = base * 20;
  for (let i = 0, k = 0, e2 = 0; i < nv; i++, k += 3, e2 += 2, q += 20) {
    const a = P[k] * A,
      b = P[k + 1] * L,
      h = P[k + 2] * A;
    let x = fx * a + xx * b + nx * h,
      y = fy * a + xy * b + ny * h,
      z = fz * a + xz * b + nz * h;
    if (lim !== null && lim !== undefined) {
      const s = x * lx + y * ly + z * lz;
      if (s < ld) {
        const e = ld - s,
          push = e - (soft * e) / (soft + e);
        x += lx * push;
        y += ly * push;
        z += lz * push;
      }
    }
    y += py;
    if (y < gfl) y = gfl;
    const na = TN[k],
      nb = TN[k + 1],
      nh = TN[k + 2];
    d[q] = x + px;
    d[q + 1] = y;
    d[q + 2] = z + pz;
    d[q + 3] = fx * na + xx * nb + nx * nh;
    d[q + 4] = fy * na + xy * nb + ny * nh;
    d[q + 5] = fz * na + xz * nb + nz * nh;
    const al = UV[e2 + 1];
    d[q + 6] = UV[e2];
    d[q + 7] = al;
    if (va > 0) {
      const t = va * ss(0.7, 0.82, V[e2]);
      d[q + 8] = c0 + (vc[0] - c0) * t;
      d[q + 9] = c1 + (vc[1] - c1) * t;
      d[q + 10] = c2 + (vc[2] - c2) * t;
    } else {
      d[q + 8] = c0;
      d[q + 9] = c1;
      d[q + 10] = c2;
    }
    d[q + 11] = Math.min(1, ao + 0.06 * V[e2 + 1]);
    d[q + 12] = Math.min(1, w0 + wk * al);
    d[q + 13] = phase;
    d[q + 14] = fl * (0.2 + 0.8 * al);
    d[q + 15] = st;
    d[q + 16] = mode;
    d[q + 17] = age;
    d[q + 18] = rnd;
    d[q + 19] = tr;
  }
  m.n += nv;
  const I = m.idx,
    ni = m.ni;
  for (let i = 0; i < TI.length; i++) I[ni + i] = base + TI[i];
  m.ni = ni + TI.length;
}
export const leafTip = (o) => {
  const F = o.F,
    X = normOr(cross(o.N, F), anyPerp(F)),
    N = cross(F, X),
    t = o.form.tip;
  return madd(madd(madd(o.p, F, t[0] * o.L), X, t[1] * o.L), N, t[2] * o.L);
};
export const tubeTris = (n, seg) => (n - 1) * seg * 2;
const RINGS = {};
const ring = (seg) => {
  const r = new Float64Array(seg * 2 + 2);
  for (let k = 0; k <= seg; k++) {
    const a = ((k % seg) / seg) * TAU + 0.3;
    r[k * 2] = Math.cos(a);
    r[k * 2 + 1] = Math.sin(a);
  }
  return r;
};
const fnOf = (v) => (typeof v === 'function' ? v : Array.isArray(v) ? (t) => v[0] + (v[1] - v[0]) * t : () => v);
export function stem(C, m, pts, r, seg, w, o = {}) {
  const n = pts.length;
  if (n < 2) return;
  const rf = fnOf(r),
    wf = fnOf(w);
  room(m, n * (seg + 1), (n - 1) * seg * 6);
  const d = m.d,
    base = m.n,
    col = o.col,
    c2 = o.col2 || col,
    ex = o.ex || [3, 0, 0.15, 0.5];
  const st = clamp(C.stiff + (C.R() - 0.5) * 0.1);
  const acc = [0];
  for (let i = 1; i < n; i++) acc.push(acc[i - 1] + dist(pts[i], pts[i - 1]));
  const TL = acc[n - 1] || 1;
  let T = normOr(sub(pts[1], pts[0])),
    N = anyPerp(T);
  const r0 = Math.max(rf(0), 0.004),
    RG = (RINGS[seg] ||= ring(seg)),
    ch = (TAU * r0) / seg,
    ph = C.phase;
  for (let i = 0; i < n; i++) {
    T = normOr(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]), T);
    N = normOr(rej(N, T), anyPerp(T));
    const Bn = cross(T, N);
    const t = acc[i] / TL,
      rr = Math.max(0.0006, rf(t)),
      ww = clamp(wf(t)),
      p = pts[i],
      ct = o.cmix ? o.cmix(t) : t;
    const cr_ = mix(col[0], c2[0], ct),
      cg = mix(col[1], c2[1], ct),
      cb = mix(col[2], c2[2], ct);
    for (let k = 0; k <= seg; k++) {
      const ca = RG[k * 2],
        sa = RG[k * 2 + 1];
      let q = rr;
      if (o.bump) q *= o.bump(acc[i], ((k % seg) / seg) * TAU + 0.3);
      const dx = N[0] * ca + Bn[0] * sa,
        dy = N[1] * ca + Bn[1] * sa,
        dz = N[2] * ca + Bn[2] * sa,
        v = (base + i * (seg + 1) + k) * 20;
      d[v] = p[0] + dx * q;
      d[v + 1] = p[1] + dy * q;
      d[v + 2] = p[2] + dz * q;
      d[v + 3] = dx;
      d[v + 4] = dy;
      d[v + 5] = dz;
      d[v + 6] = k * ch;
      d[v + 7] = acc[i];
      d[v + 8] = cr_;
      d[v + 9] = cg;
      d[v + 10] = cb;
      d[v + 11] = 0.95;
      d[v + 12] = ww;
      d[v + 13] = ph;
      d[v + 14] = 0;
      d[v + 15] = st;
      d[v + 16] = ex[0];
      d[v + 17] = ex[1];
      d[v + 18] = ex[2];
      d[v + 19] = ex[3];
    }
  }
  m.n += n * (seg + 1);
  const I = m.idx;
  let ni = m.ni;
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = base + i * (seg + 1) + k,
        b = a + seg + 1;
      I[ni++] = a;
      I[ni++] = a + 1;
      I[ni++] = b + 1;
      I[ni++] = a;
      I[ni++] = b + 1;
      I[ni++] = b;
    }
  m.ni = ni;
}
export function stalk(C, a, b, r, col, w0, w1) {
  const m = C.bark;
  room(m, 4, 9);
  const T = normOr(sub(b, a)),
    N = anyPerp(T),
    Bn = cross(T, N);
  m.col = col;
  m.ao = 0.92;
  m.ex = [3, 0, 0.2, 0.3];
  m.wind = [clamp(w0), C.phase, 0, C.stiff];
  const i = m.n;
  for (let k = 0; k < 3; k++) {
    const c = Math.cos(k * 2.094),
      s = Math.sin(k * 2.094),
      x = N[0] * c + Bn[0] * s,
      y = N[1] * c + Bn[1] * s,
      z = N[2] * c + Bn[2] * s;
    m.v(a[0] + x * r, a[1] + y * r, a[2] + z * r, x, y, z, k * 0.01, 0);
  }
  m.wind[0] = clamp(w1);
  const e = madd(b, T, r * 3);
  m.v(e[0], e[1], e[2], T[0], T[1], T[2], 0, 0.05);
  m.tri(i, i + 1, i + 3);
  m.tri(i + 1, i + 2, i + 3);
  m.tri(i + 2, i, i + 3);
}
export function path3(pts) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + dist(pts[i], pts[i - 1]));
  const L = acc[acc.length - 1];
  const at = (s) => {
    s = clamp(s, 0, L);
    let lo = 1,
      hi = pts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (acc[mid] < s) lo = mid + 1;
      else hi = mid;
    }
    const a = pts[lo - 1],
      b = pts[lo],
      t = (s - acc[lo - 1]) / (acc[lo] - acc[lo - 1] || 1);
    return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  };
  const tan = (s) => normOr(sub(at(s + 0.03), at(s - 0.03)));
  const sub_ = (a, b, step) => {
    const n = Math.max(1, Math.ceil((b - a) / step)),
      o = [];
    for (let i = 0; i <= n; i++) o.push(at(mix(a, b, i / n)));
    return o;
  };
  return { pts, L, at, tan, sub: sub_ };
}
export function smoothPath(P, it = 2) {
  for (let k = 0; k < it; k++) {
    const Q = [P[0]];
    for (let i = 1; i < P.length - 1; i++) Q.push([0, 1, 2].map((j) => (P[i - 1][j] + 2 * P[i][j] + P[i + 1][j]) / 4));
    Q.push(P[P.length - 1]);
    P = Q;
  }
  return P;
}
export function swag(a, b, sag, n, out = [0, 0, 0]) {
  const o = [],
    k = 1.4,
    ck = Math.cosh(k);
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      s = (ck - Math.cosh((2 * t - 1) * k)) / (ck - 1);
    const p = madd(mix3(a, b, t), out, 4 * t * (1 - t));
    p[1] -= sag * s;
    o.push(p);
  }
  return o;
}
export function thin(P, k = 8) {
  if (P.length <= k) return P;
  const o = [];
  for (let i = 0; i < k; i++) o.push(P[Math.round((i / (k - 1)) * (P.length - 1))]);
  return o;
}
export function rope(C, p, dir, L, o = {}) {
  const R = C.R,
    lam = o.lam,
    n = Math.max(5, Math.min(60, Math.ceil(L / 0.07))),
    ds = L / n;
  const hz = normOr([dir[0], 0, dir[2]], [1, 0, 0]),
    th0 = Math.asin(clamp(dir[1] / (len(dir) || 1), -1, 1));
  const tn = Math.tan((th0 + Math.PI / 2) / 2),
    ph1 = R() * 9,
    ph2 = R() * 9,
    wa = o.wa ?? 0.05,
    pad = o.pad;
  const pts = [p.slice()];
  let cur = p.slice();
  const drift = o.drift || [0, 0, 0];
  for (let i = 1; i <= n; i++) {
    const s = (i - 0.5) * ds,
      th = -Math.PI / 2 + 2 * Math.atan(Math.exp(-s / lam) * tn),
      g = ss(0, 0.6, s) * wa * 6;
    let v = [
      hz[0] * Math.cos(th) + (noise(s * 1.3 + ph1, 0.5, 11) - 0.5) * g + drift[0] * g * 2,
      Math.sin(th),
      hz[2] * Math.cos(th) + (noise(s * 1.3 + ph2, 7.5, 12) - 0.5) * g + drift[2] * g * 2,
    ];
    v = normOr(v, [0, -1, 0]);
    let q = madd(cur, v, ds);
    if (i > 1) {
      const sd = C.solid(q[0], q[1], q[2]),
        pd = Math.min(pad, 0.03 + s * 0.5);
      if (sd < pd) {
        if (sd < -0.05 && i > 4) break;
        q = clearOut(C, q, pd);
      }
    }
    if (q[1] < Math.max(C.ground(q[0], q[2]), C.water) + o.gap) break;
    if (i > 3 && C.ko(q[0], q[1], q[2]) < 0) break;
    cur = q;
    pts.push(q);
  }
  return pts;
}
export function hostInfo(C) {
  const H = C.S.host;
  if (!H || !Array.isArray(H.pts) || H.pts.length < 2) return null;
  let pts = H.pts
    .filter((p) => Array.isArray(p) || ArrayBuffer.isView(p))
    .map((p) => [p[0], p[1], p[2]])
    .filter((p) => p.every(Number.isFinite));
  if (pts.length < 2) return null;
  let rs = pts.map((_, i) => {
    const r = typeof H.r === 'number' ? H.r : H.r?.[Math.min(i, (H.r?.length ?? 1) - 1)];
    return Number.isFinite(r) ? r : 0;
  });
  const P = [pts[0]],
    Q = [rs[0]];
  for (let i = 1; i < pts.length; i++)
    if (dist(pts[i], P[P.length - 1]) > 1e-4) {
      P.push(pts[i]);
      Q.push(rs[i]);
    }
  if (P.length < 2) return null;
  let best = 1e9,
    bs = 0,
    acc = 0;
  const cum = [0];
  for (let i = 1; i < P.length; i++) {
    const e = sub(P[i], P[i - 1]),
      l2 = dot(e, e),
      t = clamp(dot(sub(C.p, P[i - 1]), e) / l2),
      c = madd(P[i - 1], e, t),
      dd = dist(c, C.p),
      l = Math.sqrt(l2);
    if (dd < best) {
      best = dd;
      bs = acc + l * t;
    }
    acc += l;
    cum.push(acc);
  }
  return { kind: H.kind, pts: P, r: Q, cum, L: acc, near: best, s0: bs };
}
export function hostSdf(H) {
  const segs = [];
  for (let i = 1; i < H.pts.length; i++) {
    const a = H.pts[i - 1],
      e = sub(H.pts[i], a);
    segs.push([a[0], a[1], a[2], e[0], e[1], e[2], dot(e, e), H.r[i - 1], H.r[i]]);
  }
  return (x, y, z) => {
    let d = 99;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i],
        px = x - s[0],
        py = y - s[1],
        pz = z - s[2];
      let t = (px * s[3] + py * s[4] + pz * s[5]) / s[6];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = px - s[3] * t,
        qy = py - s[4] * t,
        qz = pz - s[5] * t,
        q = Math.sqrt(qx * qx + qy * qy + qz * qz) - (s[7] + (s[8] - s[7]) * t);
      if (q < d) d = q;
    }
    return d;
  };
}
export function unionHost(C, H) {
  const hd = hostSdf(H),
    e = C.senv;
  C.hd = hd;
  C.solid = (x, y, z) => {
    const a = hd(x, y, z),
      b = e(x, y, z);
    return a < b ? a : b;
  };
  return hd;
}
export function cylSupport(C, H, want) {
  let pts = H.pts.slice(),
    rs = H.r.slice(),
    s0 = H.s0;
  const dirAll = normOr(sub(pts[pts.length - 1], pts[0]));
  let flip = false;
  if (Math.abs(dirAll[1]) > 0.35) flip = dirAll[1] < 0;
  else flip = s0 > H.L / 2;
  if (flip) {
    pts.reverse();
    rs.reverse();
    s0 = H.L - s0;
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i], pts[i - 1]));
  const tot = cum[cum.length - 1],
    avail = Math.max(0.2, Math.min(want, tot - s0));
  const step = clamp(avail / 80, 0.05, 0.1),
    nv = Math.max(3, Math.ceil(avail / step)),
    dv = avail / nv;
  let A = [],
    Rr = [];
  for (let j = 0; j <= nv; j++) {
    const s = Math.min(tot, s0 + j * dv);
    let i = 1;
    while (i < pts.length - 1 && cum[i] < s) i++;
    const t = clamp((s - cum[i - 1]) / (cum[i] - cum[i - 1]));
    A.push(mix3(pts[i - 1], pts[i], t));
    Rr.push(Math.max(0.02, mix(rs[i - 1], rs[i], t)));
  }
  A = smoothPath(A, 3);
  const Rref = Math.max(0.04, Rr.reduce((a, b) => a + b, 0) / Rr.length),
    circ = TAU * Rref;
  const T = A.map((_, j) => normOr(sub(A[Math.min(nv, j + 2)], A[Math.max(0, j - 2)])));
  let e0 = rej(sub(C.p, A[0]), T[0]);
  if (len(e0) < 0.02) e0 = rej(C.S.n || [1, 0, 0], T[0]);
  if (len(e0) < 0.05) e0 = anyPerp(T[0]);
  const E1 = [norm(e0)];
  for (let j = 1; j <= nv; j++) E1.push(normOr(rej(E1[j - 1], T[j]), anyPerp(T[j])));
  const E2 = T.map((t, j) => cross(t, E1[j]));
  const hd = unionHost(C, { pts, r: rs.map((r) => Math.max(0.02, r)) });
  const nu = clamp(Math.ceil(circ / 0.06), 10, 48),
    O = new Float32Array(nu * (nv + 1)),
    OK = new Uint8Array(nu * (nv + 1)).fill(1);
  const radial = (j, a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [E1[j][0] * c + E2[j][0] * s, E1[j][1] * c + E2[j][1] * s, E1[j][2] * c + E2[j][2] * s];
  };
  let need = false;
  for (let j = 0; j <= nv; j += Math.max(1, nv >> 3))
    for (let i = 0; i < 6; i++) {
      const q = madd(A[j], radial(j, i), Rr[j] + 0.005);
      if (C.senv(...q) < -0.004) need = true;
    }
  if (need)
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i < nu; i++) {
        const n = radial(j, (i / nu) * TAU);
        let o = 0;
        const lim = Math.min(0.15, 0.6 * Rr[j] + 0.03);
        for (let k = 0; k < 5; k++) {
          const q = madd(A[j], n, Rr[j] + o),
            d = C.solid(...q);
          if (d > -0.002) break;
          o += Math.min(0.06, -d);
          if (o > lim) break;
        }
        if (o > lim) {
          OK[j * nu + i] = 0;
          o = lim * 0.5;
        }
        O[j * nu + i] = o;
      }
  const at = (u, v) => {
    const fv = clamp(v / dv, 0, nv - 1e-6),
      j = fv | 0,
      t = fv - j;
    let a = u / circ;
    a -= Math.floor(a);
    const fi = a * nu,
      i = Math.min(nu - 1, fi | 0),
      i2 = (i + 1) % nu,
      s = fi - i;
    const c = mix3(A[j], A[j + 1], t),
      tt = mix3(T[j], T[j + 1], t),
      e1 = mix3(E1[j], E1[j + 1], t),
      e2 = mix3(E2[j], E2[j + 1], t);
    const ca = Math.cos(a * TAU),
      sa = Math.sin(a * TAU),
      n = norm([e1[0] * ca + e2[0] * sa, e1[1] * ca + e2[1] * sa, e1[2] * ca + e2[2] * sa]);
    const r =
      mix(Rr[j], Rr[j + 1], t) +
      (need ? mix(mix(O[j * nu + i], O[j * nu + i2], s), mix(O[(j + 1) * nu + i], O[(j + 1) * nu + i2], s), t) : 0);
    return { p: madd(c, n, r), n, r, t: tt, s: cross(tt, n), c, ok: !need || OK[j * nu + i] === 1 };
  };
  return {
    cyl: true,
    at,
    u0: 0,
    u1: circ,
    v0: 0,
    v1: avail,
    circ,
    Rref,
    hd,
    wrap: (u) => {
      u = (u + circ / 2) % circ;
      if (u < 0) u += circ;
      return u - circ / 2;
    },
    uOf: (dir, v) => {
      const j = clamp(Math.round(v / dv), 0, nv);
      return Math.atan2(dot(dir, E2[j]), dot(dir, E1[j])) * Rref;
    },
    lightAmt: len(rej(C.L, T[nv >> 1])),
  };
}
export function seekPost(C) {
  const f = C.senv,
    q = add(C.p, [0, 1, 0]),
    d = f(...q);
  if (d > 0.8 || d < -0.3) return null;
  let g = rej(grad(f, q, 0.03), UP);
  if (len(g) < 0.5) return null;
  g = norm(g);
  const s0 = madd(q, g, -d),
    sd = cross(UP, g),
    w = 0.12;
  const A = madd(madd(s0, sd, w), g, 0.05),
    Bq = madd(madd(s0, sd, -w), g, 0.05),
    ga = rej(grad(f, A, 0.03), UP),
    gb = rej(grad(f, Bq, 0.03), UP);
  const bendA = (dot(ga, sd) - dot(gb, sd)) / 2;
  if (bendA < 0.12) return null;
  const r = clamp(w / bendA - 0.08, 0.05, 0.8),
    c = madd(s0, g, -r);
  if (f(...madd(c, g, -r - 0.15)) < 0.05) return null;
  const base = [c[0], C.p[1], c[2]];
  return { kind: 'column', pts: [base, add(base, [0, C.h, 0])], r: [r, r], L: C.h, s0: 0 };
}
export function seekWall(C, reach) {
  const f = C.senv,
    p = add(C.p, [0, 0.6, 0]);
  let n = normOr(C.S.n || UP);
  if (len(rej(n, UP)) > 0.3) {
    n = norm(rej(n, UP));
    const d = f(...madd(p, n, 0.3));
    if (d < reach) {
      const g = grad(f, madd(p, n, 0.3), 0.1);
      const gh = rej(g, UP);
      if (len(gh) > 0.5 && dot(norm(gh), n) < -0.3) n = norm(gh);
    }
    return n;
  }
  const d = f(...p);
  if (d < reach) {
    let g = rej(grad(f, p, 0.1), UP);
    if (len(g) < 0.3) g = rej(grad(f, add(p, [0, 0.5, 0]), 0.3), UP);
    if (len(g) > 0.3) return norm(g);
  }
  return [1, 0, 0];
}
export function wallSupport(C, N, R2, H2) {
  const Vv = normOr(rej(UP, N), [1, 0, 0]),
    Uu = norm(cross(Vv, N));
  const f = C.senv;
  let O0 = C.p.slice();
  const probe = madd(madd(C.p, Vv, Math.min(0.6, H2 * 0.5)), N, 0.4);
  let virt = f(...probe) > 1.6;
  const march = (q, from, to) => {
    let o = from,
      d = f(q[0] + N[0] * o, q[1] + N[1] * o, q[2] + N[2] * o);
    if (d < 0) return NaN;
    for (let k = 0; k < 30; k++) {
      if (d < 0.012) return o - d;
      o -= Math.max(d, 0.01);
      if (o < to) return NaN;
      d = f(q[0] + N[0] * o, q[1] + N[1] * o, q[2] + N[2] * o);
    }
    return o;
  };
  if (!virt) {
    const q = madd(C.p, Vv, Math.min(0.6, H2 * 0.5));
    const o = march(q, 1.2, -1.6);
    if (Number.isNaN(o)) virt = true;
    else O0 = madd(C.p, N, o);
  }
  const cs = clamp(Math.max(2 * R2, H2) / 36, 0.08, 0.2),
    nu = Math.ceil((2 * R2) / cs),
    nv = Math.ceil(H2 / cs),
    u0 = -R2;
  const W = nu + 1,
    G = new Float32Array(W * (nv + 1)),
    OK = new Uint8Array(W * (nv + 1)).fill(1);
  const base = (u, v) => [O0[0] + Uu[0] * u + Vv[0] * v, O0[1] + Uu[1] * u + Vv[1] * v, O0[2] + Uu[2] * u + Vv[2] * v];
  if (!virt) {
    let prev = 0;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const o = march(base(u0 + i * cs, Math.max(j * cs, 0.03)), 0.7, -0.7);
        if (Number.isNaN(o)) {
          OK[j * W + i] = 0;
          G[j * W + i] = prev;
        } else {
          G[j * W + i] = o;
          prev = o;
        }
      }
  }
  const Hd = new Float32Array(G.length);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      let m = G[j * W + i];
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const k = clamp(j + b, 0, nv) * W + clamp(i + a, 0, nu);
          if (OK[k] && G[k] - 0.01 * (a * a + b * b) > m) m = G[k] - 0.01 * (a * a + b * b);
        }
      Hd[j * W + i] = m;
    }
  const off = (u, v) => {
    const fu = clamp((u - u0) / cs, 0, nu - 1e-6),
      fv = clamp(v / cs, 0, nv - 1e-6),
      i = fu | 0,
      j = fv | 0,
      s = fu - i,
      t = fv - j,
      k = j * W + i;
    return (Hd[k] * (1 - s) + Hd[k + 1] * s) * (1 - t) + (Hd[k + W] * (1 - s) + Hd[k + W + 1] * s) * t;
  };
  const hd = virt ? (x, y, z) => (x - O0[0]) * N[0] + (y - O0[1]) * N[1] + (z - O0[2]) * N[2] : f;
  if (virt) {
    const e = C.senv;
    C.solid = (x, y, z) => Math.min(hd(x, y, z), e(x, y, z));
  }
  const NR = new Array(G.length);
  const at = (u, v) => {
    const o = off(u, v),
      gi = Math.round(clamp((u - u0) / cs, 0, nu)),
      gj = Math.round(clamp(v / cs, 0, nv)),
      k = gj * W + gi;
    let n = NR[k];
    if (!n) {
      const gu = (0.3 / cs) * (Hd[gj * W + Math.min(nu, gi + 1)] - Hd[gj * W + Math.max(0, gi - 1)]),
        gv = (0.3 / cs) * (Hd[Math.min(nv, gj + 1) * W + gi] - Hd[Math.max(0, gj - 1) * W + gi]);
      n = NR[k] = norm([
        N[0] - Uu[0] * gu - Vv[0] * gv,
        N[1] - Uu[1] * gu - Vv[1] * gv,
        N[2] - Uu[2] * gu - Vv[2] * gv,
      ]);
    }
    return {
      p: [
        O0[0] + Uu[0] * u + Vv[0] * v + N[0] * o,
        O0[1] + Uu[1] * u + Vv[1] * v + N[1] * o,
        O0[2] + Uu[2] * u + Vv[2] * v + N[2] * o,
      ],
      n,
      r: 1e3,
      t: Vv,
      s: Uu,
      ok: OK[k] === 1,
    };
  };
  return { cyl: false, at, u0, u1: R2, v0: 0, v1: H2, circ: 1e6, Rref: 1e3, hd, N, Uu, wrap: (u) => u, lightAmt: 0 };
}
export function field(C, supp) {
  const blobs = [],
    holes = [],
    tongues = [],
    wr = supp.wrap;
  const nz = (u, v) => {
    if (supp.cyl) {
      const a = (u / supp.circ) * TAU,
        k = Math.max(0.6, supp.Rref * 3);
      return fbm(Math.cos(a) * k + v * 1.7, Math.sin(a) * k + v * 2.3, C.ns, 3);
    }
    return fbm(u * 1.6 + 3, v * 1.6, C.ns, 3);
  };
  const mask = (u, v, rag = 0.6) => {
    let m = -9;
    const n = rag ? (nz(u, v) - 0.5) * rag * 2 : 0;
    for (const b of blobs) {
      if (Math.abs(v - b.v) > b.rv * 2) continue;
      const du = wr(u - b.u) / b.ru,
        dv = (v - b.v) / b.rv,
        e = 1 - Math.sqrt(du * du + dv * dv) + n;
      if (e > m) m = e;
    }
    if (m < -0.3) return m;
    for (const h of holes) {
      if (Math.abs(v - h.v) > h.rv * 2) continue;
      const du = wr(u - h.u) / h.ru,
        dv = (v - h.v) / h.rv;
      m = Math.min(m, Math.sqrt(du * du + dv * dv) - 1 + n * 0.8);
    }
    return m;
  };
  const bake = (gu0, cs, nu, nv, rag) => {
    const GW = nu + 1,
      M = new Float32Array(GW * (nv + 1)).fill(-9),
      Z = new Float32Array(M.length),
      who = new Array(M.length).fill(null);
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) Z[j * GW + i] = (nz(gu0 + i * cs, j * cs) - 0.5) * rag * 2;
    const each = (uc, vc, eu, ev, fn) => {
      const j0 = Math.max(0, Math.ceil((vc - ev) / cs)),
        j1 = Math.min(nv, Math.floor((vc + ev) / cs));
      let i0 = 0,
        i1 = nu;
      if (!supp.cyl) {
        i0 = Math.max(0, Math.ceil((uc - eu - gu0) / cs));
        i1 = Math.min(nu, Math.floor((uc + eu - gu0) / cs));
      }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * GW + i, wr(gu0 + i * cs - uc), j * cs - vc);
    };
    for (const b of blobs)
      each(b.u, b.v, b.ru * 1.9, b.rv * 1.9, (k, du, dv) => {
        du /= b.ru;
        dv /= b.rv;
        const e = 1 - Math.sqrt(du * du + dv * dv) + Z[k];
        if (e > M[k]) {
          M[k] = e;
          who[k] = b;
        }
      });
    for (const h of holes)
      each(h.u, h.v, h.ru * 2.4, h.rv * 2.4, (k, du, dv) => {
        du /= h.ru;
        dv /= h.rv;
        const e = Math.sqrt(du * du + dv * dv) - 1 + Z[k] * 0.7;
        if (e < M[k]) M[k] = e;
      });
    for (const g of tongues) {
      const ex = g.u1 - g.u0,
        ey = g.v1 - g.v0,
        l2 = ex * ex + ey * ey,
        ext = g.w * 1.6 + Math.abs(g.bend) + 0.05;
      const i0 = supp.cyl ? 0 : Math.max(0, ((Math.min(g.u0, g.u1) - ext - gu0) / cs) | 0),
        i1 = supp.cyl ? nu : Math.min(nu, ((Math.max(g.u0, g.u1) + ext - gu0) / cs + 1) | 0);
      for (let j = Math.max(0, Math.ceil((g.v0 - ext) / cs)); j <= Math.min(nv, (g.v1 + ext) / cs); j++)
        for (let i = i0; i <= i1; i++) {
          const k = j * GW + i;
          if (M[k] > 0.6) continue;
          const ru = wr(gu0 + i * cs - g.u0),
            rv = j * cs - g.v0;
          const t = clamp((ru * ex + rv * ey) / l2),
            w = g.w * (1 - t * 0.7),
            a = ru - ex * t - 4 * t * (1 - t) * g.bend,
            b = rv - ey * t,
            dd = Math.sqrt(a * a + b * b);
          if (dd > w * 1.6) continue;
          const e = (1 - dd / w) * 0.35 + Z[k] * 0.3;
          if (e > M[k]) {
            M[k] = e;
            who[k] = g;
          }
        }
    }
    return { M, who };
  };
  return { blobs, holes, tongues, mask, bake, nz };
}
const TOP = LODS.length - 1;
export function fit(cands, budget, want, lo, hi, extra = null, nosort = false) {
  if (!nosort) cands.sort((a, b) => a.prio - b.prio);
  let ex = 0;
  const hist = new Map();
  for (const c of cands) {
    if (extra) ex += extra(c);
    const d = c.dk || 0;
    hist.set(d, (hist.get(d) || 0) + 1);
  }
  const ld = (k, c) => clamp(k + (c.dk || 0), 0, TOP);
  let k = lo;
  for (let t = hi; t >= lo; t--) {
    k = t;
    let sum = ex;
    for (const [d, n] of hist) sum += n * LT[clamp(t + d, 0, TOP)];
    if (sum * want <= budget) break;
  }
  let sum = 0,
    n = 0;
  for (const c of cands) {
    c.lod = ld(k, c);
    const cc = LT[c.lod] + (extra ? extra(c) : 0);
    if (sum + cc > budget) break;
    sum += cc;
    n++;
  }
  if (!nosort && k < hi && k < TOP)
    for (let i = 0; i < n; i++) {
      const c = cands[i];
      if (c.lod >= TOP) continue;
      const dc = LT[c.lod + 1] - LT[c.lod];
      if (sum + dc <= budget) {
        c.lod++;
        sum += dc;
      }
    }
  return { list: cands.slice(0, n), frac: cands.length ? n / cands.length : 1, k, sum };
}
export function leafLook(C, base, age, o = {}) {
  const R = C.R;
  let dmg = 0,
    col;
  const roll = R();
  age = clamp(age + (R() - 0.5) * 0.2);
  if (roll < C.dead * (age > 0.35 ? 1.3 : 0.2)) {
    dmg = R() < (o.dead ?? 0.25) ? 0.98 : R.range(0.3, 0.6);
    age = Math.max(age, 0.7);
  }
  col = C.B.c(base, 0.2 + age * 0.6, o.amt ?? 0.13);
  const s = C.stress,
    g = clamp(col[1] * (1 - 0.08 * C.I + 0.05 * s), 0.046, 0.1),
    rg = clamp((col[0] / col[1]) * 0.8 * (1 + 0.2 * s), 0.45, 0.65);
  col = dmg > 0.95 ? [0.1 * R.range(0.8, 1.2), 0.06, 0.032] : [g * rg, g, (col[2] / col[1]) * g * (1 - 0.15 * s)];
  return {
    col,
    age: dmg ? age : age * 0.8,
    dmg,
    tr: clamp((o.tr ?? 0.6) + (0.4 - age) * 0.3 + (R() - 0.5) * 0.1, 0.4, 0.9),
  };
}
