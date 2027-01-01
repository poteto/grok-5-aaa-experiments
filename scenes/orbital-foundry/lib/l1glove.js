//
import {
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  sstep,
  perp,
  rotv,
  ID3,
  ap,
  apT,
  mm,
  rx,
  ry,
  rz,
  raxis,
  tr,
  toQ,
  partR,
} from '../outside/hands/math.js';
const DIGITS = ['thumb', 'index', 'middle', 'ring', 'little'];

//
//
const FINGERS = [
  { name: 'index', base: [0.0455, -0.001, 0.097], L: [0.046, 0.031, 0.031], w: 0.0158, h: 0.0153, fan: 3, cant: -5 },
  { name: 'middle', base: [0.0152, 0.004, 0.102], L: [0.049, 0.034, 0.032], w: 0.016, h: 0.0155, fan: 1, cant: -1 },
  { name: 'ring', base: [-0.0152, 0.002, 0.097], L: [0.047, 0.032, 0.031], w: 0.0156, h: 0.0151, fan: -1.5, cant: 4 },
  { name: 'little', base: [-0.0445, -0.004, 0.088], L: [0.04, 0.027, 0.028], w: 0.0147, h: 0.0143, fan: -4, cant: 9 },
];
const THUMB = { name: 'thumb', base: [0.027, -0.008, 0.034], L: [0.046, 0.038, 0.034], w: 0.0172, h: 0.0159 };
//
const THUMB_N = [30, 34, 38];
const ALL = [THUMB, ...FINGERS];
for (const d of ALL) {
  d.J = [0, d.L[0], d.L[0] + d.L[1], d.L[0] + d.L[1] + d.L[2]];
  d.len = d.J[3];
}

//
//
const NC = 6 + 16 + 4 + 1 + 4;
const fi = (i) => 6 + i * 5; //
const CUP = 26;
//
const TUCK = 27,
  TUCK2 = 28,
  DRAW = 29,
  SLIM = 30;
//
const GATHER = 0.4;
const TIP = 1.0; //

function controls(o) {
  const c = new Float64Array(NC);
  const t = o.thumb;
  c.set([t[0], t[1], t[2], t[3], t[4], t[5] || 0], 0);
  o.f.forEach((f, i) => c.set([f[0], f[1], f[2], f[3], f[4] || 0], fi(i)));
  c[CUP] = o.cup || 0;
  if (o.tuck) {
    c[TUCK] = o.tuck[0] * GATHER;
    c[TUCK2] = (o.tuck[1] ?? o.tuck[0]) * GATHER;
    c[DRAW] = (o.tuck[2] || 0) * GATHER;
    c[SLIM] = (o.tuck[3] || 0) * GATHER;
  }
  return c;
}

//
function digitRadius(k, s) {
  const d = ALL[k],
    u = clamp(s / d.len, -0.5, 1);
  if (k === 0) {
    //
    const th = 1 - sstep(0.0, d.J[1] + 0.01, s);
    const taper = 1 - 0.13 * sstep(d.J[1], d.len, s);
    const j = 1;
    return [d.w * taper * j + 0.006 * th, d.h * taper * j + 0.004 * th];
  }
  //
  const taper = 1 - 0.12 * clamp((s - 0.005) / (d.len - 0.005)) - 0.01 * u;
  return [d.w * taper, d.h * taper * (1 - 0.07 * sstep(d.J[2] - 0.005, d.len, s))];
}

//
function cupOf(i, cup) {
  const k = [0, 0.15, 0.55, 1][i] * cup;
  const piv = [-0.004 - 0.006 * i, -0.004, 0.022];
  const R = mm(rz(k * 16 * D2R), rx(k * 9 * D2R));
  return { R, piv };
}
const cupPoint = (C, p) => add(C.piv, ap(C.R, sub(p, C.piv)));

const tdir = (sw, li) => {
  const a = sw * D2R,
    b = li * D2R;
  return [Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b)];
};
const TN = (() => {
  const dir = tdir(THUMB_N[0], THUMB_N[1]);
  const up = rotv(perp(dir, [0.75, 0.65, -0.1]), dir, -THUMB_N[2] * D2R);
  return {
    dir,
    up,
    axisTo: (v) => {
      const c = cross(dir, v);
      return len(c) < 1e-9 ? [1, 0, 0] : norm(c);
    },
    angTo: (v) => Math.acos(clamp(dot(dir, v), -1, 1)),
  };
})();
const thumbDir = tdir;

/*                                                                                                       */
function chain(k, c) {
  const d = ALL[k];
  let R0,
    root,
    segs = [],
    P = [];
  if (k === 0) {
    const [sw, li, ro, f1, f2, tw] = c;
    root = d.base;
    //
    const a = sw * D2R,
      b = li * D2R;
    const dir = [Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b)];
    //
    //
    let up = perp(dir, rotv(TN.up, TN.axisTo(dir), TN.angTo(dir)));
    up = rotv(up, dir, -(ro - THUMB_N[2]) * D2R);
    const R = [cross(up, dir), up, dir];
    R0 = R;
    P.push(root);
    segs.push(R);
    P.push(madd(root, R[2], d.L[0]));
    const R1 = mm(R, mm(ry(tw * D2R), rx(f1 * D2R)));
    segs.push(R1);
    P.push(madd(P[1], R1[2], d.L[1]));
    const R2 = mm(R1, rx(f2 * D2R));
    segs.push(R2);
    P.push(madd(P[2], R2[2], d.L[2]));
    return { P, R: segs, R0, bend: [0, f1 * D2R, f2 * D2R] };
  }
  const i = k - 1,
    o = fi(i),
    sp = c[o],
    f0 = c[o + 1],
    f1 = c[o + 2],
    f2 = c[o + 3],
    tw = c[o + 4];
  const C = cupOf(i, c[CUP]);
  root = cupPoint(C, d.base);
  R0 = mm(C.R, rz(-d.cant * 0.5 * D2R));
  const k0 = 1 - (c[TUCK] || 0),
    k1 = 1 - (c[TUCK2] || 0);
  if (c[DRAW]) root = madd(root, R0[2], -c[DRAW]);
  const A = mm(R0, mm(ry((sp + d.fan) * D2R), mm(rz((tw + d.cant * 0.5) * D2R), rx(f0 * D2R))));
  P.push(root);
  segs.push(A);
  P.push(madd(root, A[2], d.L[0] * k0));
  const B = mm(A, rx(f1 * D2R));
  segs.push(B);
  P.push(madd(P[1], B[2], d.L[1] * k1));
  const E = mm(B, rx(f2 * D2R));
  segs.push(E);
  P.push(madd(P[2], E[2], d.L[2] * k1));
  return { P, R: segs, R0, bend: [f0 * D2R, f1 * D2R, f2 * D2R], K: [k0, k1, k1], slim: c[SLIM] || 0 };
}

//
const S0 = -0.04,
  DS = 0.002,
  NS = 96;
const ONE = [1, 1, 1];
function blendR(A, B, t) {
  const z = norm(mix(A[2], B[2], t)),
    y = perp(z, mix(A[1], B[1], t));
  return [cross(y, z), y, z];
}
function spine(k, ch, out = new Float32Array(NS * 12), only = null) {
  const d = ALL[k];
  //
  const cr = ch.slim ? clamp(ch.slim / (0.15 * GATHER)) : 0;
  const win = k === 0 ? [0, 0.016, 0.014] : [lerp(0.022, 0.017, cr), lerp(0.016, 0.013, cr), lerp(0.012, 0.01, cr)];
  const Rs = [ch.R0, ...ch.R],
    K = ch.K || ONE;
  const cnt = only ? only.length : NS;
  for (let c = 0; c < cnt; c++) {
    const n = only ? only[c] : c,
      s = S0 + n * DS;
    let seg = s < 0 ? 0 : s < d.J[1] ? 1 : s < d.J[2] ? 2 : 3;
    let p, R;
    let j = -1;
    for (let q = k === 0 ? 1 : 0; q < 3; q++)
      if (Math.abs(s - d.J[q]) < win[q]) {
        j = q;
        break;
      }
    if (j >= 0) {
      const w = win[j],
        u = (s - d.J[j] + w) / (2 * w),
        A = Rs[j],
        B = Rs[j + 1],
        J = ch.P[j];
      const a = madd(J, A[2], -w * (j ? K[j - 1] : 1)),
        b = madd(J, B[2], w * K[j]);
      //
      const ang = Math.acos(clamp(dot(A[2], B[2]), -1, 1));
      const hl = w * (ang < 1e-3 ? 2 / 3 : ((4 / 3) * Math.tan(ang / 4)) / Math.tan(ang / 2));
      const c1 = madd(a, A[2], hl),
        c2 = madd(b, B[2], -hl),
        v = 1 - u;
      p = [0, 1, 2].map((q) => v * v * v * a[q] + 3 * v * v * u * c1[q] + 3 * v * u * u * c2[q] + u * u * u * b[q]);
      R = blendR(A, B, u);
    } else {
      R = Rs[seg];
      const q = Math.max(0, seg - 1);
      p = madd(ch.P[q], R[2], (s - d.J[q]) * (seg ? K[q] : 1));
    }
    const o = n * 12;
    out[o] = p[0];
    out[o + 1] = p[1];
    out[o + 2] = p[2];
    out[o + 3] = R[0][0];
    out[o + 4] = R[0][1];
    out[o + 5] = R[0][2];
    const ky = ch.slim ? 1 - ch.slim * sstep(0.0, 0.03, s) : 1;
    out[o + 6] = R[1][0] * ky;
    out[o + 7] = R[1][1] * ky;
    out[o + 8] = R[1][2] * ky;
    out[o + 9] = R[2][0];
    out[o + 10] = R[2][1];
    out[o + 11] = R[2][2];
  }
  return out;
}

//
//
//
function makeShape(spec) {
  if (spec.kind === 'plane') return { kind: 'plane', sdf: (x, y, z) => y, grad: () => [0, 1, 0] };
  if (spec.kind === 'solid') {
    //
    const L = spec.parts.map((q) =>
      q.h
        ? (x, y, z) => {
            const a = Math.abs(x - q.c[0]) - q.h[0] + q.r,
              b = Math.abs(y - q.c[1]) - q.h[1] + q.r,
              c = Math.abs(z - q.c[2]) - q.h[2] + q.r;
            return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - q.r;
          }
        : (x, y, z) => {
            const a = Math.hypot(x - q.c[0], y - q.c[1]) - q.r,
              c = Math.abs(z - q.c[2]) - q.l;
            return Math.hypot(Math.max(a, 0), Math.max(c, 0)) + Math.min(Math.max(a, c), 0);
          },
    );
    return {
      kind: 'solid',
      a: 1,
      b: 1,
      bound: spec.bound,
      sdf: (x, y, z) => {
        let d = 1e9;
        for (const f of L) {
          const v = f(x, y, z);
          if (v < d) d = v;
        }
        return d;
      },
    };
  }
  const a = spec.size[0] / 2,
    b = spec.size[1] / 2,
    r = Math.min(spec.round ?? Math.min(a, b), a, b);
  const half = (spec.length ?? 1) / 2,
    off = spec.offset || 0;
  const ia = a - r,
    ib = b - r,
    oval = spec.kind === 'oval';
  //
  const bend = spec.bend,
    by = bend ? bend[0] : 0,
    bz = bend ? bend[1] : 0,
    flat = spec.flat ?? 0.015;
  const sag = (x) => {
    const e = Math.max(0, Math.abs(x - off) - flat);
    return e * e;
  };
  const shift = spec.shift || 0;
  const sdf = (x, y, z) => {
    let d;
    if (shift) z -= shift;
    if (bend) {
      const k = sag(x);
      y -= by * k;
      z -= bz * k;
    }
    if (oval) {
      const k0 = Math.sqrt((z * z) / (a * a) + (y * y) / (b * b)),
        k1 = Math.sqrt((z * z) / (a * a * a * a) + (y * y) / (b * b * b * b));
      d = k1 < 1e-9 ? -Math.min(a, b) : (k0 * (k0 - 1)) / k1;
    } else {
      const qz = Math.abs(z) - ia,
        qy = Math.abs(y) - ib;
      const oz = Math.max(qz, 0),
        oy = Math.max(qy, 0);
      d = Math.sqrt(oz * oz + oy * oy) + Math.min(Math.max(qz, qy), 0) - r;
    }
    const dx = Math.abs(x - off) - half;
    if (dx > 0 || d < dx) d = dx > 0 && d > 0 ? Math.hypot(dx, d) : Math.max(d, dx);
    return d;
  };
  return {
    kind: oval ? 'oval' : 'bar',
    a,
    b,
    r,
    half,
    off,
    sdf,
    ...(bend ? { bend, sag, reach: (Math.abs(by) + Math.abs(bz)) * sag(off + 0.07) } : {}),
  };
}
const B_HAND = 0,
  B_ARM = 1,
  B_MID = 2,
  B_CUP = 3,
  B_DIG = 7,
  B_WR = B_DIG + 5 * NS,
  NWR = 9,
  NB = B_WR + NWR,
  ND = 40;
function setX(M, b, R, t) {
  const o = b * 12;
  M[o] = R[0][0];
  M[o + 1] = R[1][0];
  M[o + 2] = R[2][0];
  M[o + 3] = t[0];
  M[o + 4] = R[0][1];
  M[o + 5] = R[1][1];
  M[o + 6] = R[2][1];
  M[o + 7] = t[1];
  M[o + 8] = R[0][2];
  M[o + 9] = R[1][2];
  M[o + 10] = R[2][2];
  M[o + 11] = t[2];
}
const ROOT_FULL = 0.032;

//
//
//
function giveAt(G, w) {
  if (w >= 1) return G;
  const R = partR(G.q, w);
  return { R, t: sub(mix(G.from, G.to, w), ap(R, G.from)) };
}
const BEND_N = 24;
function bendChain(M, { zH, zA }, H, A, S) {
  const q = toQ(mm(tr(H), A));
  const p0 = add(S, ap(H, [0, 0, zH])),
    p3 = ap(A, [0, 0, zA]);
  const ang = Math.acos(clamp(dot(H[2], A[2]), -1, 1)),
    a2 = Math.min(ang, 2.4);
  const k = ang < 1e-3 ? 2 / 3 : ((4 / 3) * Math.tan(a2 / 4)) / Math.tan(a2 / 2);
  //
  const L = zH - zA,
    open = sstep(0.2, 1.4, ang);
  const h0 = lerp(zH, L * 0.62, open) * k,
    h1 = lerp(-zA, L * 0.62, open) * k;
  const p1 = madd(p0, H[2], -h0),
    p2 = madd(p3, A[2], h1);
  const pts = [],
    acc = [0];
  for (let i = 0; i <= BEND_N; i++) {
    const u = i / BEND_N,
      v = 1 - u,
      b0 = v * v * v,
      b1 = 3 * v * v * u,
      b2 = 3 * v * u * u,
      b3 = u * u * u;
    pts.push([0, 1, 2].map((j) => b0 * p0[j] + b1 * p1[j] + b2 * p2[j] + b3 * p3[j]));
    if (i) acc.push(acc[i - 1] + len(sub(pts[i], pts[i - 1])));
  }
  const tot = acc[BEND_N];
  let j = 0;
  for (let i = 0; i < NWR; i++) {
    const u = i / (NWR - 1),
      z = lerp(zH, zA, u);
    let R = H,
      at = p0;
    if (i === NWR - 1) {
      R = A;
      at = p3;
    } else if (i > 0) {
      const s = u * tot;
      while (j < BEND_N - 1 && acc[j + 1] < s) j++;
      const f = clamp((s - acc[j]) / (acc[j + 1] - acc[j] || 1));
      at = mix(pts[j], pts[j + 1], f);
      R = mm(H, partR(q, u));
      //
      const w = (j + f) / BEND_N,
        v = 1 - w;
      const tan = norm(
        [0, 1, 2].map((c) => -(v * v * (p1[c] - p0[c]) + 2 * v * w * (p2[c] - p1[c]) + w * w * (p3[c] - p2[c]))),
      );
      const ax = cross(R[2], tan),
        sn = len(ax);
      if (sn > 1e-6) R = mm(raxis(mul(ax, 1 / sn), Math.asin(Math.min(1, sn))), R);
    }
    setX(M, B_WR + i, R, sub(at, ap(R, [0, 0, z])));
  }
}

function makeSkinner(g, inv, cheap) {
  const n = g.n;
  const M = new Float32Array(NB * 12),
    D = new Float32Array(ND);
  const spines = [0, 1, 2, 3, 4].map(() => new Float32Array(NS * 12));
  const cP = new Float32Array(n * 3),
    cN = new Float32Array(n * 3);
  cP.set(g.P);
  cN.set(g.N);
  const used = [];
  for (let k = 0; k < 5; k++) used.push([]);
  {
    const seen = new Uint8Array(NB);
    for (let i = 0; i < g.bi.length; i++) if (g.bw[i] > 0) seen[g.bi[i]] = 1;
    for (let k = 0; k < 5; k++) for (let s = 0; s < NS; s++) if (seen[B_DIG + k * NS + s]) used[k].push(s);
  }
  //
  const cntI = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let c = 0;
    while (c < 4 && g.bw[i * 4 + c] > 0) c++;
    cntI[i] = c;
  }
  const folds = !cheap && g.fd.some((v, i) => i & 1 && v !== 0);
  const hasF = (g.hasF ||= Uint8Array.from({ length: n }, (_, i) =>
    g.fd[i * 4 + 1] !== 0 || g.fd[i * 4 + 3] !== 0 ? 1 : 0,
  ));
  let last = null,
    lastR = null;
  function skin(st, { H: H0, A, M: Mi }, all) {
    //
    const key = st.key;
    if (key && key === last) return lastR;
    last = key;
    let H = H0,
      S = [0, 0, 0];
    if (st.give) {
      const G = giveAt(st.give, st.gw);
      H = mm(H0, G.R);
      S = ap(H0, G.t);
    }
    if (st.shift) S = add(S, ap(H0, st.shift));
    if (st.fit) {
      if (st.fit.R) {
        H = mm(st.fit.R, H);
        S = ap(st.fit.R, S);
      }
      S = add(S, st.fit.t);
    }
    setX(M, B_HAND, H, S);
    setX(M, B_ARM, A, [0, 0, 0]);
    setX(M, B_MID, Mi, [0, 0, 0]);
    bendChain(M, g.bend, H, A, S);
    for (let i = 0; i < 4; i++) {
      const C = cupOf(i, st.c[CUP]),
        R = C.R;
      setX(M, B_CUP + i, mm(H, R), add(S, ap(H, sub(C.piv, ap(R, C.piv)))));
    }
    const chains = [];
    const h00 = H[0][0],
      h01 = H[1][0],
      h02 = H[2][0],
      h10 = H[0][1],
      h11 = H[1][1],
      h12 = H[2][1],
      h20 = H[0][2],
      h21 = H[1][2],
      h22 = H[2][2];
    for (let k = 0; k < 5; k++) {
      const ch = chain(k, st.c);
      chains.push(ch);
      const T = spine(k, ch, spines[k], used[k]);
      if (folds)
        for (let q = 0; q < 3; q++) {
          const b = ch.bend[q] / D2R;
          D[k * 3 + q] = clamp((b - 10) / 70, -0.3, 1.3);
          D[15 + k * 3 + q] = clamp(1 - b / 60, -0.3, 1.2);
        }
      const I = inv[k],
        [i0, i1, i2] = I.Rt;
      //
      const q = k === 0 ? toQ(mm(ch.R[0], I.Rt)) : null;
      for (const s of used[k]) {
        const bi = B_DIG + k * NS + s,
          along = S0 + s * DS;
        if (q && along < ROOT_FULL) {
          const R = mm(H, partR(q, lerp(0.25, 1, sstep(0, ROOT_FULL, along))));
          setX(M, bi, R, add(S, sub(ap(H, I.o), ap(R, I.o))));
          continue;
        }
        const o = s * 12,
          m = bi * 12;
        const ax = T[o + 3],
          ay = T[o + 4],
          az = T[o + 5],
          bx = T[o + 6],
          by = T[o + 7],
          bz = T[o + 8],
          cx = T[o + 9],
          cy = T[o + 10],
          cz = T[o + 11];
        //
        const r00 = ax * i0[0] + bx * i0[1] + cx * i0[2],
          r10 = ay * i0[0] + by * i0[1] + cy * i0[2],
          r20 = az * i0[0] + bz * i0[1] + cz * i0[2];
        const r01 = ax * i1[0] + bx * i1[1] + cx * i1[2],
          r11 = ay * i1[0] + by * i1[1] + cy * i1[2],
          r21 = az * i1[0] + bz * i1[1] + cz * i1[2];
        const r02 = ax * i2[0] + bx * i2[1] + cx * i2[2],
          r12 = ay * i2[0] + by * i2[1] + cy * i2[2],
          r22 = az * i2[0] + bz * i2[1] + cz * i2[2];
        const a0 = h00 * r00 + h01 * r10 + h02 * r20,
          a1 = h00 * r01 + h01 * r11 + h02 * r21,
          a2 = h00 * r02 + h01 * r12 + h02 * r22;
        const a4 = h10 * r00 + h11 * r10 + h12 * r20,
          a5 = h10 * r01 + h11 * r11 + h12 * r21,
          a6 = h10 * r02 + h11 * r12 + h12 * r22;
        const a8 = h20 * r00 + h21 * r10 + h22 * r20,
          a9 = h20 * r01 + h21 * r11 + h22 * r21,
          a10 = h20 * r02 + h21 * r12 + h22 * r22;
        const px = I.o[0] + I.ax[0] * along,
          py = I.o[1] + I.ax[1] * along,
          pz = I.o[2] + I.ax[2] * along;
        const fx = T[o],
          fy = T[o + 1],
          fz = T[o + 2];
        M[m] = a0;
        M[m + 1] = a1;
        M[m + 2] = a2;
        M[m + 3] = S[0] + h00 * fx + h01 * fy + h02 * fz - (a0 * px + a1 * py + a2 * pz);
        M[m + 4] = a4;
        M[m + 5] = a5;
        M[m + 6] = a6;
        M[m + 7] = S[1] + h10 * fx + h11 * fy + h12 * fz - (a4 * px + a5 * py + a6 * pz);
        M[m + 8] = a8;
        M[m + 9] = a9;
        M[m + 10] = a10;
        M[m + 11] = S[2] + h20 * fx + h21 * fy + h22 * fz - (a8 * px + a9 * py + a10 * pz);
      }
    }
    D[30] = clamp(st.w.flex / 35, -0.5, 1.4);
    D[31] = clamp(-st.w.flex / 35, -0.5, 1.4);
    D[32] = st.c[CUP];
    //
    D[34] = clamp(st.w.dev / 20, -0.5, 1.4);
    D[33] = clamp(-st.w.dev / 20, -0.5, 1.4);
    const { P, N, bi, bw, fd } = g,
      cnt = all ? n : g.nSoft;
    for (let i = 0; i < cnt; i++) {
      const p = i * 3,
        q = i * 4;
      let x = P[p],
        y = P[p + 1],
        z = P[p + 2];
      if (folds && hasF[i]) {
        const dsp = D[fd[q]] * fd[q + 1] + D[fd[q + 2]] * fd[q + 3];
        x += N[p] * dsp;
        y += N[p + 1] * dsp;
        z += N[p + 2] * dsp;
      }
      let m = bi[q] * 12,
        w = bw[q];
      let X = w * (M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3]),
        Y = w * (M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7]),
        Z = w * (M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11]);
      for (let j = 1, c = cntI[i]; j < c; j++) {
        w = bw[q + j];
        m = bi[q + j] * 12;
        X += w * (M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3]);
        Y += w * (M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7]);
        Z += w * (M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11]);
      }
      cP[p] = X;
      cP[p + 1] = Y;
      cP[p + 2] = Z;
    }
    if (st.fit?.raw && !st.fit.post) {
      st.fit.pre?.(cP);
    } else if (st.fit?.post) {
      if (!cheap) {
        if (st.contact && st.cw > 0.02 && !st.fit.raw) press(st.contact, H, sstep(0.3, 0.9, st.cw), st.turn || 0, S);
        computeNormals(g, cP, cN, true);
      }
      st.fit.post(cP, cN, { chains, H, S, H0 });
    } else if (!cheap) {
      if (st.contact && st.cw > 0.02) press(st.contact, H, sstep(0.3, 0.9, st.cw), st.turn || 0, S);
    }
    return (lastR = { chains, H, S, H0 });
  }
  //
  function press(G, H, amt, turn, Sh) {
    if (amt <= 0) return;
    const R = mm(H, turn ? mm(G.F.R, rx(turn * D2R)) : G.F.R),
      O = add(Sh, ap(H, G.F.o)),
      S = G.shape,
      skinGap = 0.0002;
    const [ax, ay, az] = R;
    if (S.kind === 'solid') {
      for (let i = 0; i < g.nHand; i++) {
        const p = i * 3,
          dx = cP[p] - O[0],
          dy = cP[p + 1] - O[1],
          dz = cP[p + 2] - O[2];
        const x = dx * ax[0] + dy * ax[1] + dz * ax[2],
          y = dx * ay[0] + dy * ay[1] + dz * ay[2],
          z = dx * az[0] + dy * az[1] + dz * az[2];
        if (S.bound && (Math.abs(x) > S.bound[0] || y < S.bound[1] || y > S.bound[2] || Math.abs(z) > S.bound[3]))
          continue;
        const d = S.sdf(x, y, z) - skinGap;
        if (d >= 0) continue;
        const e = 0.0005,
          gr = norm([
            S.sdf(x + e, y, z) - S.sdf(x - e, y, z),
            S.sdf(x, y + e, z) - S.sdf(x, y - e, z),
            S.sdf(x, y, z + e) - S.sdf(x, y, z - e),
          ]);
        const m = ap(R, mul(gr, Math.min(-d, 0.012) * amt));
        cP[p] += m[0];
        cP[p + 1] += m[1];
        cP[p + 2] += m[2];
      }
      return;
    }
    const reach = S.kind === 'plane' ? 1 : Math.max(S.a, S.b) + 0.004 + (S.reach || 0),
      sink = G.def?.sink || 0;
    for (let i = 0; i < g.nHand; i++) {
      const p = i * 3,
        dx = cP[p] - O[0],
        dy = cP[p + 1] - O[1],
        dz = cP[p + 2] - O[2];
      const y = dx * ay[0] + dy * ay[1] + dz * ay[2];
      if (y > reach) continue;
      if (S.kind === 'plane') {
        const k = 0.004;
        if (sink) {
          if (y < 0) {
            const d = -y * 0.35 * amt;
            cP[p] += ay[0] * d;
            cP[p + 1] += ay[1] * d;
            cP[p + 2] += ay[2] * d;
          }
          continue;
        }
        if (y < k) {
          const ny = skinGap + (k - skinGap) * Math.exp((y - k) / (k - skinGap));
          const d = (ny - y) * amt;
          cP[p] += ay[0] * d;
          cP[p + 1] += ay[1] * d;
          cP[p + 2] += ay[2] * d;
        }
        continue;
      }
      const z = dx * az[0] + dy * az[1] + dz * az[2];
      if (Math.abs(z) > reach || y < -reach) continue;
      const x = dx * ax[0] + dy * ax[1] + dz * ax[2];
      const d = S.sdf(x, y, z) - skinGap;
      if (d >= 0) continue;
      const e = 0.0005;
      let gy = S.sdf(x, y + e, z) - S.sdf(x, y - e, z),
        gz = S.sdf(x, y, z + e) - S.sdf(x, y, z - e);
      const l = Math.hypot(gy, gz) || 1;
      gy /= l;
      gz /= l;
      const m = Math.min(-d, 0.014) * amt;
      cP[p] += (ay[0] * gy + az[0] * gz) * m;
      cP[p + 1] += (ay[1] * gy + az[1] * gz) * m;
      cP[p + 2] += (ay[2] * gy + az[2] * gz) * m;
    }
  }
  return { skin, cP, cN, M, D, press };
}
const Q = 2e-5;
/*                                               */
export function gloveKernel(J) {
  const { g, inv, cheap, all, grips, fits, states } = J;
  const sk = makeSkinner(g, inv, cheap);
  const G = grips.map((q) => ({ F: q.F, shape: makeShape(q.spec), def: { sink: q.sink } }));
  const pres = fits.map((F) => (s) => (P) => {
    const { idx, D, dup } = F,
      weld = g.weld;
    for (let q = F.off[s]; q < F.off[s + 1]; q++) {
      const o = idx[q] * 3;
      P[o] += D[q * 3] * Q;
      P[o + 1] += D[q * 3 + 1] * Q;
      P[o + 2] += D[q * 3 + 2] * Q;
    }
    for (const v of dup) {
      const o = weld[v] * 3;
      P[v * 3] = P[o];
      P[v * 3 + 1] = P[o + 1];
      P[v * 3 + 2] = P[o + 2];
    }
  });
  return (i) => {
    const s = states[i],
      st = {
        c: s.c,
        w: s.w,
        contact: s.k >= 0 ? G[s.k] : null,
        cw: s.cw,
        turn: s.turn,
        give: s.give,
        gw: s.gw,
        shift: s.shift,
      };
    if (s.fit) st.fit = { t: s.fit.t, R: s.fit.R, raw: s.fit.raw, pre: s.fit.s < 0 ? null : pres[s.fit.f](s.fit.s) };
    sk.skin(st, s.r, all);
    return sk.cP;
  };
}
