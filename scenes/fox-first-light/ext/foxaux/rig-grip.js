const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a, f = [1, 0, 0]) => {
  const l = len3(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [f[0], f[1], f[2]];
};
const perp = (a, d) => mad(a, d, -dot(a, d));
const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const rot = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
};
const anyPerp = (d) => norm(perp(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d));
const lim = (v, m) => {
  const e = len3(v);
  return e > 1e-9 ? mul(v, (m * Math.tanh(e / m)) / e) : v;
};
const DOWN = [0, -1, 0],
  TAU = Math.PI * 2,
  DG = Math.PI / 180;

export const NT = 8,
  NF = 5,
  NR = 7,
  NS = NT + NR + 1 + NF,
  JG = NT + NR,
  NJ = NS + 16,
  GRIP0 = 0.54;
const PROF = [
  [0, 0, 0],
  [0.015, 0.36, 0.36],
  [0.05, 0.64, 0.64],
  [0.12, 0.84, 0.86],
  [0.22, 0.95, 0.97],
  [0.33, 0.95, 0.96],
  [0.45, 0.9, 0.9],
  [0.56, 0.85, 0.84],
  [0.64, 0.8, 0.79],
  [0.69, 0.77, 0.77],
  [0.75, 0.77, 0.8],
  [0.81, 0.76, 0.81],
  [0.87, 0.66, 0.69],
  [0.925, 0.51, 0.53],
  [0.965, 0.35, 0.37],
  [1, 0, 0],
];
export function prof(s, k = 1) {
  let i = 0;
  while (i < PROF.length - 2 && s > PROF[i + 1][0]) i++;
  const a = PROF[i],
    b = PROF[i + 1];
  return a[k] + (b[k] - a[k]) * cl((s - a[0]) / (b[0] - a[0]));
}

export function layout(size = { len: 0.1428, r: 0.0253, tail: 0.0596 }) {
  const { len, r, tail } = size,
    xOf = (s) => (s - GRIP0) * len,
    jx = new Float64Array(NS),
    rootX = xOf(0.06),
    tipX = xOf(0) - tail;
  for (let i = 0; i < NT; i++) jx[i] = tipX + ((rootX - tipX) * i) / NT;
  for (let i = 0; i <= NR; i++) jx[NT + i] = rootX * (1 - i / NR);
  for (let i = 1; i <= NF; i++) jx[JG + i] = (xOf(1) * i) / NF;
  const spineW = (x) => {
    let i = 0;
    while (i < NS - 2 && x > jx[i + 1]) i++;
    return [i, cl((x - jx[i]) / (jx[i + 1] - jx[i]))];
  };
  return { size, jx, spineW, legs: [] };
}
export const fits = (V, mesh) =>
  V.NT === NT &&
  V.NF === NF &&
  V.NR === NR &&
  V.NJ === NJ &&
  Math.abs(V.GRIP - GRIP0) < 1e-6 &&
  mesh?.legs?.length === 4 &&
  mesh.legs[0].L.length === 3;

export const HOLDS = {
  a: {
    side: 1,
    inside: 1,
    grip: 0.63,
    back: 7,
    yaw: 118,
    pitch: 22,
    roll: 0,
    dorsal: [-0.8, 0.4, -0.45],
    fore: [
      [165, 5],
      [178, 5],
    ],
    hind: [
      [-60, -58],
      [-85, -84],
    ],
    rollF: 0,
    rollH: 0,
    keep: 0.62,
    taper: 0.05,
    stow: 0.45,
    gap: 13,
    nudge: [0, -3, -9],
    weight: 0.9,
    fold: 0.032,
    tail: 1,
    girth: 0.92,
  },
  b: {
    side: 1,
    grip: 0.56,
    back: 0,
    yaw: 45,
    pitch: 40,
    roll: 0,
    dorsal: [-0.4, 1, 0],
    fore: [
      [25, -12],
      [12, -35],
    ],
    hind: [
      [-135, -58],
      [-124, -76],
    ],
    rollF: 0,
    rollH: 0,
    keep: 0.75,
    taper: 0.04,
    gap: 15,
    nudge: [0, -6, -2],
    weight: 0.9,
    fold: 0.045,
    tail: 1,
    girth: 0.96,
  },
  c: {
    side: -1,
    grip: 0.6,
    back: 4,
    yaw: 62,
    pitch: 25,
    roll: 0,
    dorsal: [-0.3, 1, 0.2],
    fore: [
      [40, -15],
      [25, -40],
    ],
    hind: [
      [-140, -55],
      [-160, -78],
    ],
    rollF: 0,
    rollH: 0,
    keep: 0.78,
    taper: 0.04,
    gap: 15,
    nudge: [0, -7, 2],
    weight: 0.9,
    fold: 0.045,
    tail: 1,
    girth: 0.96,
  },
};
const dirOf = (yaw, el) => {
  const c = Math.cos(el * DG);
  return [c * Math.cos(yaw * DG), Math.sin(el * DG), c * Math.sin(yaw * DG)];
};

export function frameOf(S, K, xf, xd, down = DOWN) {
  const c = xf(S.c),
    f = norm(xd(S.f)),
    u = norm(xd(S.u)),
    l = norm(xd(S.l));
  const inF = (a) => norm(add(add(mul(f, a[0]), mul(u, a[1])), mul(l, a[2])));
  const up = mul(down, -1),
    w = (K.weight ?? 0.8) * sm(-0.3, 0.4, dot(u, up));
  const u2 = norm(mix(u, up, w), u),
    fh = norm(perp(f, up), norm(perp(mul(u, -1), up), f)),
    f2 = norm(perp(mix(f, fh, w), u2), f);
  const sg = dot(cross(f, u), l) < 0 ? -1 : 1;
  const l2 = mul(cross(f2, u2), sg);
  const inG = (a, k = 1) => norm(mix(inF(a), norm(add(add(mul(f2, a[0]), mul(u2, a[1])), mul(l2, a[2]))), k));
  const d = inF(dirOf(K.yaw, K.pitch));
  let bk;
  if (K.dorsal) bk = norm(perp(inG(K.dorsal), d), anyPerp(d));
  else {
    bk = norm(perp(u, d), anyPerp(d));
    const fw = norm(perp(perp(f, d), bk), anyPerp(d));
    bk = norm(add(mul(bk, Math.cos(K.roll * DG)), mul(fw, Math.sin(K.roll * DG))));
  }
  const e = (q, k) => inG(dirOf(q[0], q[1]), k),
    kf = K.inside ? 0 : 1;
  return {
    c,
    f,
    u,
    l,
    d,
    bk,
    sg,
    down,
    f2,
    u2,
    l2,
    t: [e(K.fore[0], 0.6 * kf), e(K.fore[1], 0.9 * kf), e(K.hind[0], 0.7), e(K.hind[1], 1)],
  };
}

export function spine(L, S, K, G, sw = null, floor = -1e9) {
  const { jx, size } = L,
    xg = (K.grip - GRIP0) * size.len,
    r = size.r,
    ins = !!K.inside,
    P = new Array(NS);
  const half = ins ? 0.006 : (S.half * 0.8) / Math.max(0.5, Math.abs(Math.sin(K.yaw * DG)));
  const T = G.t.map((d, i) =>
    sw && !(ins && i < 2) ? norm(add(d, perp(i < 2 ? sw.f : i === 2 ? sw.h : add(sw.h, sw.e), d)), d) : d,
  );
  const rest = G.c[1] > floor ? floor + 0.75 * r : -1e9;
  const fh = norm([G.f[0], 0, G.f[2]], [1, 0, 0]);
  const guard = (d, most, back) => {
    let q = dot(d, G.u);
    if (q > most - 0.2) {
      const to = most - 0.2 + 0.2 * Math.tanh((q - most + 0.2) / 0.2),
        h = norm(perp(d, G.u), G.l);
      d = mad(mul(h, Math.sqrt(Math.max(0, 1 - to * to))), G.u, to);
    }
    q = -dot(d, fh);
    if (q > back) d = norm(mad(d, fh, (q - back) * 0.8), d);
    return d;
  };
  const fold = K.fold ?? 0.035,
    skull = (0.74 - GRIP0) * size.len;
  const dirAt = (x, sg) => {
    const s = (x - xg) * sg - half * 0.7;
    if (sg > 0 && ins) return norm(mix(mix(G.d, T[0], sm(-0.002, 0.014, s)), T[1], sm(0.01, 0.035, s)), G.d);
    if (sg > 0) {
      const v = s / Math.max(0.02, skull - xg - half * 0.7);
      let d = norm(mix(mix(G.d, T[0], sm(-0.5, 0.6, v)), T[1], sm(0.1, 1.2, v)), G.d);
      return sw ? mix(d, guard(d, 0.1, 0.4), sm(0, 0.5, v)) : d;
    }
    const v = s / fold;
    let d = norm(mix(mix(mul(G.d, -1), T[2], sm(-0.3, 0.8, v)), T[3], sm(0.4, 1.8, v)), G.down);
    return sw ? norm(mix(d, guard(d, 0.15, 0.6), sm(0, 0.6, v)), d) : d;
  };
  const step = (p, d, dl) => {
    if (p[1] + d[1] * dl < rest) {
      const hz = norm([d[0] - 0.3 * fh[0], 0, d[2] - 0.3 * fh[2]], fh),
        dy = cl((rest - p[1]) / dl, -1, 0.3);
      d = [hz[0] * Math.sqrt(1 - dy * dy), dy, hz[2] * Math.sqrt(1 - dy * dy)];
    }
    return mad(p, d, dl);
  };
  const [i0] = L.spineW(xg);
  const walk = (sg, i) => {
    let x = xg,
      p = G.c;
    for (; i >= NT && i < NS; i += sg) {
      const n = 3,
        dl = Math.abs(jx[i] - x) / n;
      if (dl > 1e-7)
        for (let k = 0; k < n; k++) {
          p = step(p, dirAt(x + (sg * dl) / 2, sg), dl);
          x += sg * dl;
        }
      P[i] = p;
    }
  };
  walk(1, i0 + 1);
  walk(-1, i0);
  let hs = NT;
  while (hs < NS - 2 && jx[hs] < skull - 1e-4) hs++;
  const hd = norm(sub(P[NS - 1], P[hs]), G.d);
  if (!ins) for (let i = hs + 1; i < NS; i++) P[i] = mad(P[hs], hd, jx[i] - jx[hs]);
  else hs = NS;
  const o0 = norm(sub(P[NT], P[NT + 1]), T[3]);
  const bow = norm(perp(add(mul(fh, -0.6), mul(G.l2, -0.8)), o0), anyPerp(o0));
  let td = norm(mad(o0, bow, 0.7 * (K.tail ?? 1)));
  for (let k = 1; k <= NT; k++) {
    const i = NT - k,
      v = k / NT,
      dl = jx[i + 1] - jx[i];
    let goal = norm(mad(mix(G.down, o0, 0.2), bow, -0.9 * sm(0.4, 1, v) * (K.tail ?? 1)), G.down);
    if (sw) goal = norm(add(goal, perp(add(sw.t, sw.h), goal)), goal);
    td = norm(mix(td, goal, 0.18 + 0.2 * v), goal);
    let d = td;
    if (G.c[1] > floor && P[i + 1][1] + d[1] * dl < floor + 0.004) d = td = norm([d[0], 0.05, d[2]], bow);
    P[i] = mad(P[i + 1], d, dl);
  }
  return { P, hs, hd, i0, xg, half };
}

export function girth(L, K, x, xg, half) {
  const s = x / L.size.len + GRIP0,
    tp = K.taper ?? 0.035,
    keep = K.keep ?? 0.75;
  const full = (K.girth ?? 1) * (1 + 0.04 * Math.exp(-(((s - 0.25) / 0.12) ** 2)));
  if (K.inside) {
    const d = x - xg,
      k = sm(-tp, 0.004, d),
      q = (1 - keep) * k,
      st = 1 + ((K.stow ?? 0.5) - 1) * sm(0.0, 0.03, d);
    return [(1 - q) * full * st, (1 - 0.6 * q) * full * st];
  }
  const d = Math.abs(x - xg),
    k = 1 - sm(half * 0.5, half + tp, d);
  const q = (1 - keep) * k * (1 - 0.6 * sm(0.72, 0.85, s));
  return [(1 - q) * full, (1 + 0.2 * q) * full];
}

function put(M, o, j, r, P, T, U, Sd) {
  for (let k = 0; k < 3; k++) {
    const w = o + j * 12 + k * 4;
    M[w] = T[k];
    M[w + 1] = U[k];
    M[w + 2] = Sd[k];
    M[w + 3] = P[k] - (T[k] * r[0] + U[k] * r[1] + Sd[k] * r[2]);
  }
}
const basis = (T, U0) => {
  const U = norm(perp(U0, T), anyPerp(T));
  return { T, U, S: cross(T, U) };
};

export function matrices(L, S, K, G, sw, floor, M = new Float32Array(NJ * 12), o = 0) {
  const { jx } = L,
    { P, hs, hd, i0, xg, half } = spine(L, S, K, G, sw, floor);
  const F = P.map((_, i) => (i > hs ? hd : norm(sub(P[Math.min(NS - 1, i + 1)], P[Math.max(0, i - 1)]), G.d)));
  if (hs < NS) F[hs] = norm(mix(F[hs], hd, 0.6), hd);
  const B = new Array(NS);
  const set = (i, U0) => {
    const b = (B[i] = basis(F[i], U0));
    let U = b.U,
      Sd = b.S;
    if (i >= NT) {
      const [a, c] = girth(L, K, jx[i], xg, half),
        cu = dot(b.U, G.u) ** 2,
        cs = dot(b.S, G.u) ** 2,
        n = cu + cs || 1;
      U = mul(U, (a * cu + c * cs) / n);
      Sd = mul(Sd, (a * cs + c * cu) / n);
    }
    put(M, o, i, [jx[i], 0, 0], P[i], b.T, U, Sd);
  };
  set(i0, G.bk);
  const tw = sw ? sw.w : 0,
    nf = Math.max(1, Math.min(hs, NS - 1) - i0),
    nr = Math.max(1, i0 - NT);
  const rF = ((K.rollF || 0) * DG * G.sg + 0.4 * tw) / nf,
    rH = ((K.rollH || 0) * DG * G.sg - 0.7 * tw) / nr;
  for (let i = i0 + 1; i < NS; i++) set(i, rot(B[i - 1].U, F[i], i <= hs ? rF : 0));
  for (let i = i0 - 1; i >= 0; i--) set(i, rot(B[i + 1].U, F[i], i >= NT ? rH : 0));
  const lag = sw ? add(sw.e, mul(sw.h, 0.5)) : [0, 0, 0];
  L.legs.forEach((g, li) => {
    const [b0, w] = L.spineW(g.x),
      o0 = o + b0 * 12,
      j = o + g.j0 * 12;
    for (let k = 0; k < 12; k++) M[j + k] = M[o0 + k] + (M[o0 + 12 + k] - M[o0 + k]) * w;
    const at = [0, 1, 2].map(
      (k) => M[j + k * 4] * g.o[0] + M[j + k * 4 + 1] * g.o[1] + M[j + k * 4 + 2] * g.o[2] + M[j + k * 4 + 3],
    );
    const col = (c) => norm([M[j + c], M[j + 4 + c], M[j + 8 + c]]);
    const bT = col(0),
      bU = col(1),
      bS = col(2),
      asym = (g.sd > 0 ? 1 : -1) * 0.15;
    const near = K.inside ? (g.hind ? 0 : 1) : 1 - sm(half, half + 0.02, Math.abs(g.x - xg));
    const fw = (g.hind ? -0.6 : 0.3) + asym,
      out = 0.34;
    const anat = norm(add(add(mul(bU, -1), mul(bT, fw)), mul(bS, out * g.sd)));
    const hang = norm(add(add(G.down, mul(bT, fw * 0.7)), mul(bS, 0.25 * g.sd)));
    let a = norm(add(mix(anat, hang, 0.6), mul(lag, 0.6)), anat),
      b = norm(add(mix(anat, hang, 0.8), mul(lag, 0.9)), anat);
    const tuck = norm(add(mul(bT, K.inside || g.x > xg ? 0.8 : -0.8), mul(bU, -0.6)));
    a = norm(mix(a, tuck, near));
    b = norm(mix(b, tuck, near));
    const cone = (v, ax, c) => {
      const q = dot(v, ax);
      return q >= c ? v : add(mul(ax, c), mul(norm(perp(v, ax), anyPerp(ax)), Math.sqrt(1 - c * c)));
    };
    a = cone(a, anat, 0.2);
    b = cone(b, anat, 0.2);
    const cr = mul(bT, g.hind ? 0.2 : -0.15);
    const D = [norm(mad(a, cr, 1)), norm(mad(mix(a, b, 0.5), cr, -0.8)), norm(mad(b, bT, g.hind ? 0.15 : -0.08))];
    let cur = at,
      y = 0,
      U = bT;
    const ls = K.inside && !g.hind ? (K.paws ?? 0.3) : 1;
    for (let k = 0; k < 3; k++) {
      const T = cone(D[k], mul(bU, -1), -0.5),
        fr = basis(T, U);
      U = fr.U;
      put(M, o, g.j0 + 1 + k, [g.o[0], g.o[1] - y, g.o[2]], cur, mul(fr.U, ls), mul(fr.T, -ls), mul(fr.S, ls));
      cur = mad(cur, T, g.L[k] * ls);
      y += g.L[k];
    }
  });
  return M;
}

const HZ = 120,
  NCH = 13;
export function bakeSwing(L, S, K, path, t0, t1, wild = null) {
  const n = Math.max(2, Math.ceil((t1 - t0) * HZ) + 1),
    out = new Float32Array(n * NCH),
    G = [];
  for (let i = 0; i < n; i++) G.push(path(t0 + i / HZ));
  const A0 = G.map((g, i) =>
    i && i < n - 1 && g && G[i - 1] && G[i + 1] && len3(sub(G[i + 1].c, G[i - 1].c)) < 0.25
      ? mul(sub(add(G[i - 1].c, G[i + 1].c), mul(g.c, 2)), HZ * HZ)
      : [0, 0, 0],
  );
  const A = A0.map((_, i) => {
    let a = [0, 0, 0];
    for (let k = -4; k <= 4; k++) a = mad(a, A0[cl(i + k, 0, n - 1)], (5 - Math.abs(k)) / 25);
    return a;
  });
  const SP = [
    [4.2, 0.55, 0.2, 0.12, 0.35],
    [3.0, 0.45, 0.5, 0.25, 0.75],
    [2.6, 0.4, 0.4, 0.2, 0.55],
    [2.4, 0.32, 0.8, 0.5, 1.0],
  ].map(([f, z, g, m, M]) => ({ w: TAU * f, z, g, m, M, x: [0, 0, 0], v: [0, 0, 0] }));
  const gain = K.swing ?? 1,
    SUB = 3,
    dt = 1 / HZ / SUB;
  let tw = 0,
    twv = 0,
    prev = null,
    hot = 0;
  for (let i = 0; i < n; i++) {
    const g = G[i];
    if (!g) {
      for (const s of SP) {
        s.x = [0, 0, 0];
        s.v = [0, 0, 0];
      }
      prev = null;
      continue;
    }
    const want = wild ? cl(+wild(t0 + i / HZ) || 0) : sm(15, 40, len3(A[i]));
    hot += (want - hot) * (want > hot ? 0.15 : 0.04);
    const acc = mul(lim(A[i], 12 + 28 * hot), 1 / 9.81),
      push2 = 1 + 1.6 * hot;
    const turn = prev ? sub(g.t[3], prev.t[3]) : [0, 0, 0];
    prev = g;
    const dirs = [g.t[1], g.t[3], g.t[3], DOWN];
    SP.forEach((s, k) => {
      const d = dirs[k];
      let goal = mul(perp(acc, d), -s.g * 0.5 * push2);
      if (k >= 2) goal = mad(goal, perp(SP[1].x, d), 0.5);
      if (k) s.x = mad(s.x, perp(turn, d), -0.3 - 0.2 * hot);
      for (let q = 0; q < SUB; q++) {
        s.v = mad(s.v, mad(mul(sub(goal, s.x), s.w * s.w), s.v, -2 * s.z * s.w), dt);
        s.x = mad(s.x, s.v, dt);
      }
      s.x = perp(s.x, d);
      s.v = perp(s.v, d);
      const m = s.m + (s.M - s.m) * hot,
        e = len3(s.x);
      if (e > 1.6 * m) {
        s.x = mul(s.x, (1.6 * m) / e);
        s.v = mul(s.v, 0.5);
      }
      out.set(mul(lim(s.x, m), gain), i * NCH + 3 * k);
    });
    const push = cl(dot(acc, g.f) + 0.5 * dot(acc, g.l), -2, 2);
    for (let q = 0; q < SUB; q++) {
      twv += (-200 * tw - 14 * twv + 25 * push) * dt;
      tw = cl(tw + twv * dt, -0.3, 0.3);
    }
    out[i * NCH + 12] = tw * gain;
  }
  return (t) => {
    const f = cl((t - t0) * HZ, 0, n - 1.001),
      i = Math.floor(f),
      u = f - i,
      c = (k) => out[i * NCH + k] * (1 - u) + out[(i + 1) * NCH + k] * u,
      c3 = (k) => [c(k), c(k + 1), c(k + 2)];
    return { f: c3(0), h: c3(3), e: c3(6), t: c3(9), w: c(12) };
  };
}
