import * as C from './plants-underA-core.js';
const { add, scale, UP, TAU, GOLD, clamp, mix, dirAE, noise, prof, mixc, NRM } = C;
const { sin, cos, PI, abs, min, max, sqrt, hypot, round, floor } = Math;
const roundF = C.shapeSet((t) => Math.pow(sin(PI * (0.5 * t + 0.5 * Math.pow(t, 0.8))), 0.6), 1),
  lanceF = C.shapeSet(prof(0.7, 0.95), 0.5),
  heartF = C.shapeSet(prof(0.5, 0.95), 1),
  ellF = C.shapeSet(C.softProf(0.75, 0.9), 1);
const CV = [
  {
    id: 'pilea',
    col: [0.046, 0.086, 0.02],
    col2: [0.04, 0.076, 0.026],
    stem: [0.07, 0.06, 0.035],
    L: 0.06,
    asp: 0.36,
    moist: 0.7,
    tr: 0.75,
    set: roundF,
    cup: -0.28,
    up: 0.6,
    el: 0.2,
    wt: 0.14,
    tall: 0.3,
  },
  {
    id: 'fitt',
    col: [0.028, 0.06, 0.02],
    col2: [0.032, 0.064, 0.03],
    mid: [0.075, 0.12, 0.065],
    stem: [0.06, 0.065, 0.04],
    L: 0.075,
    asp: 0.32,
    moist: 0.75,
    tr: 0.75,
    set: ellF,
    cup: -0.3,
    up: 0.7,
    el: 0.22,
    wt: 0.26,
    tall: 0.25,
  },
  {
    id: 'seed',
    col: [0.042, 0.082, 0.02],
    col2: [0.035, 0.07, 0.025],
    stem: [0.06, 0.07, 0.03],
    L: 0.1,
    asp: 0.21,
    moist: 0.45,
    tr: 0.8,
    set: lanceF,
    cup: -0.2,
    up: 0.85,
    el: 0.35,
    wt: 0.28,
    tall: 0.45,
  },
  {
    id: 'heart',
    col: [0.03, 0.062, 0.025],
    col2: [0.037, 0.07, 0.02],
    stem: [0.055, 0.06, 0.03],
    L: 0.075,
    asp: 0.36,
    moist: 0.6,
    tr: 0.7,
    set: heartF,
    cup: 0.18,
    up: 0.6,
    el: 0.15,
    wt: 0.28,
    tall: 0.3,
  },
];
function pickCover(c) {
  if (c.S.form !== undefined) return c.form;
  const R = c.rs;
  let tot = 0;
  const ws = CV.map((v, i) => {
    const w = v.wt * max(0.2, 1.6 - abs(c.moist - v.moist) * 2.5) * (i === 2 ? 0.6 + c.I : 1);
    tot += w;
    return w;
  });
  let u = R() * tot;
  for (let i = 0; i < ws.length; i++) if ((u -= ws[i]) < 0) return i;
  return 1;
}
const vary = (R, col, a = 0.18) => {
  const k = 1 + (R() - 0.5) * 2 * a,
    hh = (R() - 0.5) * a * 0.7;
  return [col[0] * k * (1 + hh), col[1] * k, col[2] * k];
};
const fill = (T) => {
  if (T.fill) return T.fill;
  let a = 0;
  const v = T.v,
    t = T.t;
  for (let i = 0; i < t.length; i += 3) {
    const A = t[i] * 4,
      B = t[i + 1] * 4,
      D = t[i + 2] * 4,
      y = (k) => max(0, v[k]);
    a += abs((y(B) - y(A)) * (v[D + 1] - v[A + 1]) - (y(D) - y(A)) * (v[B + 1] - v[A + 1])) / 2;
  }
  return (T.fill = a);
};
const covLeaf = (w, T, V, R, p, d, U, L, asp, col, age, sw, o) => {
  o.roll = R.gauss() * 0.3;
  o.age = 0.15 + age * 0.45;
  o.bend = (d[1] + 0.25) * R.range(1.3, 2.1);
  o.twist = R.gauss() * 0.3;
  o.ao = 0.86 + 0.14 * (1 - age);
  o.fold = V.cup * R.range(0.7, 1.3);
  o.tr = V.tr;
  o.col1 = col === C.DEAD ? col : [col[0] * (1.1 + 0.2 * (1 - age)), col[1] * (1.08 + 0.14 * (1 - age)), col[2]];
  C.leaf(w, T, p, d, U, L, L * asp, col, R(), sw, o);
};
function coverProto(vi, v) {
  const V = CV[vi];
  return C.proto(`cover-${vi}-${v}`, (w) => {
    const R = C.rng(900 + vi * 31 + v),
      H = 0.6;
    const o = { st: 0, dsw: 0.03, fl: 0.4 };
    for (let s = 0; s < 4; s++) {
      const a = s * 2.1 + v * 1.3 + R() * 0.5,
        d0 = s ? 1.5 : 0.2,
        hh = H * (s ? 0.65 + 0.12 * s : 1.1),
        b = [cos(a) * d0, -0.08, sin(a) * d0],
        top = [cos(a) * (d0 + 0.3), hh, sin(a) * (d0 + 0.3)];
      C.stem(w, [b, top], 0.025, 0.018, 1, V.stem, 0, 0.05);
      for (let i = 0; i < 5; i++) {
        const u = i / 4.3,
          az = V.id === 'fitt' ? a + (i >> 1) * 1.7 + (i & 1) * PI : i * GOLD + a;
        covLeaf(
          w,
          V.set.lv[2],
          V,
          R,
          mixc(b, top, 0.35 + 0.65 * u),
          dirAE(az + R.gauss() * 0.2, V.el * 0.8 + 0.2 * u + v * 0.1),
          UP,
          mix(1.2, 0.9, u) * R.range(0.85, 1.15),
          V.asp * 1.05,
          vary(R, scale(mixc(V.col, V.col2, (s + v) / 4), 0.88 + 0.18 * u)),
          1 - u,
          0.05,
          o,
        );
      }
    }
    return { n: 20 };
  });
}
export function cover(B, S) {
  const c = C.ctx(B, S, 'cover', CV.length),
    R = c.rs,
    vi = pickCover(c),
    V = CV[vi],
    r = c.r,
    h = c.h,
    env = c.env;
  const w = C.writer(B.leaf);
  C.windOn(w, c);
  const root = c.node(
    -1,
    'stem',
    [
      [c.x, c.y - 0.01, c.z],
      [c.x + 0.001, c.y + h, c.z],
    ],
    { r: [0.005, 0.003] },
  );
  const g = c.exact,
    cx = c.x + c.ox * 0.5,
    cz = c.z + c.oz * 0.5;
  const g0 = g(c.x, c.z),
    path0 = env.path ? env.path(c.x, c.z) : 9,
    pool0 = env.pool ? env.pool(c.x, c.z) : 9;
  const okAt = (x, z, y) =>
    (c.open || c.free(x, y + h * 0.5, z) > 0.01) &&
    (path0 < 0.05 || env.path(x, z) > 0.02) &&
    (pool0 < 0.1 || env.pool(x, z) > 0.08) &&
    (!env.water || y > env.water || g0 <= env.water);
  const dens =
    mix(0.85, 1.1, c.I) * mix(0.8, 1.05, c.age) * mix(0.6, 1, (c.vig - 0.45) / 0.55) * mix(1.05, 0.92, c.care);
  const IP = !S.hero && (c.q < 0.2 || (c.q >= 0.4 && c.q <= 0.85)) && c.cap > 450 ? coverProto(vi, 0) : null,
    nI = IP ? floor(c.cap / IP.tris + 0.2) : 0;
  let lv = c.q < 0.3 || c.cap < 120 ? 0 : c.q < 0.6 ? 1 : c.q < 0.9 && !S.hero ? 2 : 4;
  const area = PI * r * r * 0.85,
    lai = 2.0 * dens,
    ak = mix(0.88, 1.12, R()),
    uA = V.asp * 1.08 * ak * fill(V.set.lv[lv]) * 0.92,
    L0 = V.L * mix(1.1, 0.95, c.I);
  if (lv >= 4) while (lv < 7 && (c.cap / V.set.lv[lv + 1].n) * L0 * L0 * uA > lai * area) lv++;
  const pc = V.set.lv[lv].n + 0.35,
    NL = c.cap / pc;
  const Lmax = min(sqrt((mix(0.014, 0.011, C.ss(0.2, 0.6, c.q)) * (V.L / 0.15 + 0.5)) / uA), sqrt((0.2 * area) / uA)),
    L = max(0.02, clamp(sqrt((lai * area) / NL / uA), min(Lmax, L0 * 0.85), Lmax));
  const rf = clamp(sqrt((NL * L * L * uA) / (lai * 0.8) / PI), r * 0.65, r * 0.95),
    U1 = IP ? L * 2.4 : L;
  const xl = IP ? (c.cap - nI * IP.tris) / pc : NL,
    nR = nI + (xl > 3 || !nI ? max(1, round(xl / 6)) : 0);
  const rs_ = max(rf * 0.3, rf - U1 * 0.4),
    sp = sqrt((PI * rs_ * rs_) / nR),
    sites = [],
    sd = (S.seed * 13) | 0,
    fs = 1 / max(r, 0.2);
  const outside = (x, z) => hypot(x - cx, z - cz) / rs_ + 0.3 * (noise(x * 2.5 * fs, z * 2.5 * fs, sd) - 0.5) * c.shag;
  const start = { x: c.x, z: c.z, y: g0, gen: 0, a: R() * TAU };
  sites.push(start);
  const gap = (x, z) => {
    let d = 9;
    for (const o of sites) d = min(d, hypot(o.x - x, o.z - z));
    return d / sp;
  };
  let tries = 0;
  while (sites.length < nR) {
    let best = null,
      bs = -1e9;
    for (let k = 0; k < 12; k++) {
      const P = sites[floor(R() * sites.length)],
        a = P.a + R.gauss() * (P.gen ? 1.3 : 3),
        st = min(sp, rs_ * 0.6) * R.range(1.0, 1.7),
        x = P.x + cos(a) * st,
        z = P.z + sin(a) * st,
        o = outside(x, z);
      if (o > 1.1) continue;
      const y = g(x, z);
      if (abs(y - P.y) > st * 1.2 + 0.03 || !okAt(x, z, y)) continue;
      const s =
        min(2, gap(x, z)) +
        R() * 0.3 +
        0.4 * (noise(x * fs * 1.8, z * fs * 1.8, sd + 5) - 0.5) +
        (env.moist ? (env.moist(x, z) - 0.5) * 0.4 : 0) +
        0.15 * (cos(a) * c.L[0] + sin(a) * c.L[2]);
      if (s > bs) {
        bs = s;
        best = { x, z, y, a, gen: P.gen + 1 };
      }
    }
    if (!best) {
      if (tries++ < 3) continue;
      break;
    }
    sites.push(best);
  }
  if (IP && sites.length <= nI && c.cap - sites.length * IP.tris > pc * 4) {
    const last = sites[sites.length - 1];
    sites.push({ ...last, extra: 1 });
  }
  const RR = C.rng(((S.seed * 31) ^ 99) >>> 0),
    steep = mix(-0.1, 0.18, c.I) - c.stress * 0.1,
    mid = V.mid ? mixc(V.col, V.mid, 0.6) : null;
  const V2 = R() < 0.6 ? CV[(vi + 1 + floor(R() * 3)) % 4] : V,
    edge = R() * TAU;
  const GN = 20,
    GE = rf * 1.3,
    gs = (2 * GE) / GN,
    occ = new Float32Array(GN * GN);
  const cell = (x, z) => {
    const i = floor((x - cx + GE) / gs),
      j = floor((z - cz + GE) / gs);
    return i < 0 || j < 0 || i >= GN || j >= GN ? -1 : j * GN + i;
  };
  const seen = (x, z) => {
    const k = cell(x, z);
    return k < 0 ? 3 : occ[k] + 4 * max(0, (outside(x, z) * rs_) / rf - 0.95);
  };
  const mark = (x, z, d, l, wd) => {
    const rr = min(gs * 3, max(wd, gs * 0.75)),
      m = Math.ceil(rr / gs);
    for (let s = 0; s < 2; s++) {
      const t = (0.35 + 0.35 * s) * l,
        px = x + d[0] * t,
        pz = z + d[2] * t;
      for (let i = -m; i <= m; i++)
        for (let j = -m; j <= m; j++) {
          if ((i * i + j * j) * gs * gs > rr * rr + gs * gs * 0.5) continue;
          const k = cell(px + i * gs, pz + j * gs);
          if (k >= 0) occ[k] += 0.9;
        }
    }
  };
  const o = { st: 0, dsw: 0.03, fl: 0.4 };
  let gi = 0;
  const sw = clamp(h * 0.4),
    Up = NRM(add(UP, scale(c.L, 0.3)));
  for (const s of sites) {
    const dx = s.x - cx,
      dz = s.z - cz,
      e = clamp(hypot(dx, dz) / rf),
      vig = mix(1.1, 0.6, e * e) * RR.range(0.6, 1.45),
      H = max(0.02, h * vig * V.up);
    let N = UP;
    if (!c.flat) {
      const d = 0.05;
      N = NRM([
        clamp((g(s.x - d, s.z) - g(s.x + d, s.z)) / (2 * d), -0.8, 0.8),
        1,
        clamp((g(s.x, s.z - d) - g(s.x, s.z + d)) / (2 * d), -0.8, 0.8),
      ]);
    }
    B.bind(
      gi % 3 === 0 && sites.length > 3 && B.nodes.length < 10
        ? c.node(
            root,
            'stem',
            [
              [s.x, s.y, s.z],
              [s.x + 0.002, s.y + H, s.z],
            ],
            { r: [0.003, 0.002] },
          )
        : root,
    );
    gi++;
    if (gi <= nI && !s.extra && c.free(s.x, s.y + H, s.z) > U1 * 0.7) {
      const P = coverProto(vi, (gi + floor(c.roll2 * 2)) & 1),
        k = L;
      C.putInst(
        c,
        P,
        C.xform([s.x, s.y, s.z], dirAE(s.a, 0), NRM(add(N, [0, 0.5, 0])), [
          k,
          clamp(H / 0.65, k * 0.7, k * 1.8) * (1 + steep),
          k,
        ]),
      );
      continue;
    }
    const nleft = sites.length - gi + 1,
      left = c.left();
    if (left < pc * 1.5) break;
    C.windOn(w, c);
    const near = !c.open && c.free(s.x, s.y + H, s.z) < U1 * 3 + 0.05;
    const gxn = (N[0] / N[1]) * 0.8,
      gzn = (N[2] / N[1]) * 0.8,
      lx = c.lean[0] * 0.3,
      lz = c.lean[1] * 0.3;
    const F = (x, y, z) => [s.x + x + lx * y, s.y + y - (gxn * x + gzn * z), s.z + z + lz * y];
    const D = (a, el) => {
      const x = cos(el) * cos(a),
        z = cos(el) * sin(a),
        y = sin(el) - (gxn * x + gzn * z);
      return NRM([x, y, z]);
    };
    const alt = V2 !== V && (dx * cos(edge) + dz * sin(edge)) / rf > 0.35,
      W = alt ? V2 : V,
      TT = W.set.lv[lv];
    const n2 = clamp(round(left / nleft / pc), 2, min(40, max(2, floor((left + 3) / TT.n)))),
      tone = RR(),
      base = mixc(W.col, W.col2, tone * tone);
    const Lw = L * sqrt(V.asp / W.asp) * mix(0.95, 1.05, clamp(vig)) * (alt ? 0.95 : 1);
    const nSh = clamp(round(n2 / 6), 1, 8),
      ph = RR() * 6;
    const shoots = [];
    for (let j = 0; j < nSh; j++) {
      const a = ph + j * GOLD,
        off = nSh > 1 ? sp * 0.55 : 0.0,
        b = [cos(a) * off, -0.01, sin(a) * off],
        hj = H * RR.range(0.8, 1.1);
      shoots.push([b, [b[0] + cos(a) * hj * 0.4, hj, b[2] + sin(a) * hj * 0.4]]);
    }
    for (const [b, t] of shoots) C.stem(w, [F(...b), F(...t)], Lw * 0.025, Lw * 0.018, 1, W.stem, 0, sw);
    for (let i = 0; i < n2; i++) {
      const u = 1 - i / max(1, n2 - 1),
        [b, t] = shoots[i % nSh],
        low = u < 0.4;
      let p = F(...mixc(b, t, mix(0.25, 1, u)));
      const tall = !low && RR() < W.tall * 0.6;
      const szv = low ? RR.range(1.0, 1.2) : tall ? RR.range(1.05, 1.25) : RR.range(0.65, 1.1),
        Ll = Lw * szv * 0.97,
        el = max(0.02, W.el * (low ? 0.3 : 1 + 0.4 * u) + (tall ? 0.35 : 0) + steep + RR.gauss() * 0.1);
      const a0 = W.id === 'fitt' ? ph + (i >> 1) * 1.7 + (i & 1) * PI : ph + i * GOLD;
      let az = a0,
        bs = 1e9,
        ok = !near;
      for (let k = 0; k < 5; k++) {
        const a = a0 + (k ? (k & 1 ? 1 : -1) * ((k + 1) >> 1) * 1.1 : 0),
          ca = cos(a) * Ll,
          sa = sin(a) * Ll;
        if (near && (c.free(p[0] + ca, p[1], p[2] + sa) < 0 || c.free(p[0] + ca * 0.5, p[1], p[2] + sa * 0.5) < 0))
          continue;
        ok = true;
        const sc =
          seen(p[0] + ca * 0.5, p[2] + sa * 0.5) +
          seen(p[0] + ca * 0.85, p[2] + sa * 0.85) +
          0.25 * ((k + 1) >> 1) * (low ? 0.3 : 1);
        if (sc < bs) {
          bs = sc;
          az = a;
        }
        if (sc < 0.3) break;
      }
      if (!ok) continue;
      const age = 1 - u,
        col = C.withHealth(c.col(base, 0.15 + age * 0.55, 0.16), C.health(c, RR, age * 0.5));
      const d = D(az, el),
        as = W.asp * (low ? 1.15 : tall ? 0.95 : 1.05) * ak * RR.range(0.93, 1.07);
      mark(p[0], p[2], d, Ll, Ll * as);
      o.midc = mid && !alt && TT.mid && col !== C.DEAD ? mid : null;
      covLeaf(w, TT, W, RR, p, d, Up, Ll, as, low ? scale(col, 0.85) : col, age, sw, o);
    }
  }
}
const LIT = [
  [0.13, 0.07, 0.03],
  [0.1, 0.055, 0.027],
  [0.16, 0.095, 0.035],
  [0.07, 0.043, 0.025],
  [0.14, 0.06, 0.025],
  [0.11, 0.075, 0.03],
];
const fresh = [0.11, 0.095, 0.025];
function flatLeaf(w, g, cx, cz, az, L, W, curl, lift, arch, rows, k, col, rnd, dmg, twist, bendL) {
  const m = w.m,
    dx = cos(az),
    dz = sin(az),
    R1 = k ? 2 * k + 1 : 2;
  C.reserve(m, rows * R1 + 2, (rows * 4 * max(k, 0.5) + 8) * 3);
  const b0 = m.n,
    i0 = m.ni,
    I = m.idx,
    ac = abs(curl);
  const V = (u, s) => {
    const t = u - 0.5,
      a = t * L * (1 - ac * 0.12),
      wid = W * Math.pow(max(0, sin(PI * Math.pow(u, 0.8))), 0.8),
      lat = s * wid + bendL * L * (t * t - 0.08);
    const y =
      (curl > 0 ? ac * W * s * s * 1.1 : ac * W * 0.45 * (1 - s * s)) +
      arch * L * 4 * t * t +
      twist * W * (0.25 + s * t);
    const x = cx + dx * a - dz * lat,
      z = cz + dz * a + dx * lat,
      v = 0.88 + 0.24 * abs(s) * (curl > 0 ? 1 : 0.5);
    C.vert(
      m,
      x,
      g(x, z) + max(0.002, y + 0.004) + lift,
      z,
      0,
      0,
      0,
      0.5 + 0.5 * s,
      u,
      col[0] * v,
      col[1] * v,
      col[2] * v,
      0.95,
      0,
      w.phase,
      0,
      w.stiff,
      1 + dmg * 0.99,
      1,
      rnd,
      0.35,
    );
  };
  V(0, 0);
  for (let j = 1; j <= rows; j++) {
    const u = (j - 0.25) / (rows + 0.6);
    if (k) for (let i = -k; i <= k; i++) V(u, i / k);
    else {
      V(u, -1);
      V(u, 1);
    }
  }
  V(1, 0);
  const last = m.n - 1;
  let t = m.ni;
  const T = (a, b, c) => {
    I[t++] = b;
    I[t++] = a;
    I[t++] = c;
  };
  for (let i = 0; i < R1 - 1; i++) T(b0, b0 + 1 + i, b0 + 2 + i);
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < R1 - 1; i++) {
      const a = b0 + 1 + j * R1 + i;
      T(a, a + R1, a + 1);
      T(a + 1, a + R1, a + R1 + 1);
    }
  for (let i = 0; i < R1 - 1; i++) T(last - R1 + i, last, last - R1 + 1 + i);
  m.ni = t;
  C.smoothN(m, b0, i0);
}
export function litter(B, S) {
  const c = C.ctx(B, S, 'litter', 3),
    R = c.rs,
    w = C.writer(B.leaf),
    g0 = c.exact,
    env = c.env,
    r = c.r,
    y00 = g0(c.x, c.z),
    g = c.flat ? () => y00 : g0;
  C.windOn(w, c);
  c.node(
    -1,
    'stem',
    [
      [c.x, c.y, c.z],
      [c.x + r * 0.5, c.y + 0.005, c.z],
    ],
    { r: [0.005, 0.004] },
  );
  const dens = min(1, mix(1.25, 0.75, c.care) * mix(0.8, 1.1, c.age) * (0.95 + 0.3 * c.stress) * mix(1.05, 0.9, c.I));
  const damp = clamp(c.moist * 0.8 + (1 - c.I) * 0.3);
  const k = c.q < 0.7 ? 0 : 1,
    rows = k === 0 ? 3 : 3,
    L0 = clamp(0.05 + r * 0.13, 0.05, 0.12);
  const inPool = env.pool ? env.pool(c.x, c.z) < 0.05 : true;
  const ok = (x, z) => {
    const y = g(x, z);
    if (env.water !== undefined && y < env.water + 0.01 && c.y > env.water) return false;
    if (!c.open && c.free(x, y + 0.03, z) < 0) return false;
    return inPool || env.pool(x, z) > 0.02;
  };
  const drift = [[c.x + c.ox * 0.5, c.z + c.oz * 0.5]];
  for (let i = 0; i < 2; i++) {
    const a = R() * TAU;
    drift.push([c.x + cos(a) * r * 0.5, c.z + sin(a) * r * 0.5]);
  }
  const pick = () => {
    for (let i = 0; i < 5; i++) {
      const D = drift[R() < 0.5 ? 0 : 1 + ((R() * 2) | 0)],
        sg = r * 0.32;
      let x = D[0] + R.gauss() * sg,
        z = D[1] + R.gauss() * sg;
      if (ok(x, z)) return [x, z];
    }
    return null;
  };
  let twigB = c.cap > 100 ? c.cap * 0.2 * dens : 0,
    guard = 0;
  while (twigB >= 12 && guard++ < 6) {
    const q = pick();
    if (!q) break;
    let a = R() * TAU;
    const L = min(r * 1.3, R.range(0.12, 0.35)),
      rad = R.range(0.0025, 0.006),
      nS = c.q > 0.6 ? 4 : 2;
    const P = [];
    let x = q[0] - (cos(a) * L) / 2,
      z = q[1] - (sin(a) * L) / 2;
    for (let i = 0; i <= nS; i++) {
      if (!ok(x, z)) break;
      P.push([x, g(x, z) + rad, z]);
      a += R.gauss() * 0.18;
      x += (cos(a) * L) / nS;
      z += (sin(a) * L) / nS;
    }
    if (P.length < 3) continue;
    for (let i = 1; i < P.length - 1; i++) {
      const mid = (P[i - 1][1] + P[i + 1][1]) / 2;
      if (mid > P[i][1]) P[i][1] = mix(P[i][1], mid, 0.7);
    }
    const col = mixc([0.1, 0.078, 0.058], [0.065, 0.05, 0.038], damp * R());
    C.stem(w, P, rad, rad * 0.45, 3, col, 0, 0, { rnd: R() });
    twigB -= (P.length - 1) * 6;
    if (twigB >= 6) {
      const f = P[floor(P.length / 2)],
        b = a + R.sign() * 0.7,
        E = [f[0] + cos(b) * L * 0.35, 0, f[2] + sin(b) * L * 0.35];
      E[1] = g(E[0], E[2]) + rad * 0.5;
      if (ok(E[0], E[2])) {
        C.stem(w, [f, E], rad * 0.55, rad * 0.3, 3, col, 0, 0);
        twigB -= 6;
      }
    }
  }
  const budget = c.cap * dens,
    pile = [],
    RR = C.rng(((S.seed * 17) ^ 1234) >>> 0),
    capY = max(0.02, c.h);
  for (let i = 0; i < 400; i++) {
    const strapL = RR() < (c.form === 2 ? 0.35 : 0.1),
      rw = rows + (strapL && k ? 1 : 0),
      cost = k ? rw * 4 : rw * 2;
    if (B.tris + cost > budget) break;
    const q = pick();
    if (!q) {
      if (i > 10) break;
      continue;
    }
    const [x, z] = q;
    const L = min(r * 1.2, L0 * Math.exp(RR.gauss() * 0.3) * (strapL ? 1.6 : 1)),
      W = L * (strapL ? 0.08 : RR.range(0.2, 0.32)) * (c.form === 1 ? 1.2 : 1);
    let lift = 0;
    for (const p of pile) if (hypot(p[0] - x, p[1] - z) < (p[2] + L) * 0.4) lift = max(lift, p[3] + 0.004);
    lift = min(lift, capY * 0.4);
    pile.push([x, z, L, lift]);
    let col,
      dmg = 0.98;
    if (RR() < 0.05) {
      col = vary(RR, fresh);
      dmg = 0.4;
    } else col = scale(vary(RR, LIT[floor(RR() * LIT.length)]), mix(1.1, 0.75, damp));
    const curl = (RR() < 0.7 || !k ? 1 : -1) * RR.range(0.15, 0.8) * mix(1.2, 0.6, damp);
    flatLeaf(
      w,
      g,
      x,
      z,
      RR() * TAU,
      L,
      W,
      curl,
      lift + 0.002,
      RR.range(0, min(0.1, (capY / L) * 0.5)),
      rw,
      k,
      col,
      RR(),
      dmg,
      RR.range(0, 0.6),
      RR.gauss() * (strapL ? 0.3 : 0.12),
    );
  }
  if (!B.tris)
    flatLeaf(w, g, c.x, c.z, 0.3, min(0.1, r), min(0.1, r) * 0.25, 0.4, 0.003, 0.05, 2, 0, LIT[0], 0.5, 0.98, 0, 0);
}
