import { CAST, P, STANCE, V } from '../core.js';
import { solveWing, NLAT, LATI, crown } from './wingrig.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix } = V;
const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lp = (a, b, t) => a + (b - a) * t;

const LOOK = {
  morpho: {
    perch: [0.36, 0, 0],
    tuck: -0.07,
    flex: 1,
    girth: 1.12,
    ant: 0.333,
    club: 0.25,
    hook: 0,
    sweep: 0.42,
    fur: 1.25,
    abd: 1.05,
    leg: 0.85,
    spread: 0.56,
    fit: { g: 0.64, head: 0.8, el: 0.62 },
  },
  swallowtail: {
    hero: true,
    perch: [0, 0, 1],
    tuck: -0.03,
    flex: 1,
    girth: 1,
    ant: 0.37,
    club: 1.1,
    hook: 1,
    sweep: 0.36,
    fur: 1,
    abd: 1,
    leg: 1,
    spread: 0.66,
  },
  julia: {
    perch: [0.34, 0.0015, 1],
    flex: 1,
    girth: 0.95,
    ant: 0.62,
    club: 0.95,
    hook: 0,
    sweep: 0.5,
    fur: 0.9,
    abd: 0.85,
    leg: 0.95,
    spread: 0.34,
  },
};

export const NABD = 9,
  NLEG = 12,
  NANT = 14,
  NPROB = 56;
export const NODE = { thorax: 0, head: 1, abd: 2, leg: 11, ant: 11 + 6 * NLEG, prob: 11 + 6 * NLEG + 2 * NANT };
export const NNODES = NODE.prob + NPROB;
export const HDR = 3,
  EXT = HDR + NNODES,
  LAT = EXT + 2,
  REC = LAT + 2 * LATI;

const ch = (p, i, m = 1) => {
  const v = p[i];
  return v ? cl(v, -m, m) : 0;
};

const rotZ = (p, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
};
const rotY = (p, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [p[0] * c - p[2] * s, p[1], p[0] * s + p[2] * c];
};

function heroAnatomy(id, C, L, wing) {
  const BL = C.body / C.R,
    g = 0.05,
    hg = 0.05,
    front = BL * 0.36,
    neck = front - BL * 0.12,
    waist = neck - BL * 0.32,
    tail = front - BL;
  const reach = C.reach / C.R,
    stand = C.stand / C.R;
  const legs = STANCE.map(([f, r], i) => {
    const pair = i >> 1,
      side = i & 1 ? 1 : -1,
      hip = [lp(neck, waist, [0.22, 0.52, 0.8][pair]), -0.05, side * 0.018],
      nom = [f, -stand, r];
    const nd = len(sub(nom, hip)),
      k = ([0.95, 1.02, 1.06][pair] * Math.max(BL * 0.56, nd * 1.4)) / 2.75;
    return {
      i,
      pair,
      side,
      brush: false,
      hip,
      nom,
      k: reach,
      lim: reach * 1.35,
      fem: k,
      tib: k * 0.95,
      tar: k * 0.8,
      r: 0.0033,
    };
  });
  const headC = [front - BL * 0.062, -0.004, 0],
    fp = wing?.fore?.pivot || [0.035, 0.04],
    hp = wing?.hind?.pivot || [0.035, -0.01];
  return {
    id,
    C,
    L,
    BL,
    g,
    g0: g,
    hg,
    front,
    neck,
    waist,
    tail,
    reach,
    stand,
    legs,
    headC,
    hinge: [0.03, 0.024],
    fp,
    hp,
    antBase: [headC[0] + 0.008, headC[1] + 0.024, 0.011],
    mouth: [headC[0] + 0.012, headC[1] - 0.018, 0],
    prob: C.prob / C.R,
  };
}
export function anatomy(id, wing) {
  const C = CAST[id],
    L = LOOK[id] || LOOK.morpho;
  if (L.hero) return heroAnatomy(id, C, L, wing);
  const BL = C.body / C.R,
    g0 = 0.058 * L.girth * Math.pow(BL / 0.5, 0.6),
    fit = L.fit;
  const g = fit ? g0 * fit.g : g0,
    hg = fit ? g0 * fit.head : g0;
  const front = BL * 0.34,
    neck = front - BL * (fit ? 0.13 : 0.11),
    waist = neck - BL * (fit ? 0.34 : 0.33),
    tail = front - BL;
  const reach = C.reach / C.R,
    stand = C.stand / C.R;
  const legs = STANCE.map(([f, r], i) => {
    const pair = i >> 1,
      side = i & 1 ? 1 : -1,
      brush = C.legs === 4 && pair === 0;
    const n0 = front - BL * 0.11,
      hx = lp(n0, n0 - BL * 0.33, [0.22, 0.5, 0.78][pair]);
    const hip = [hx, -g0 * 0.72, side * g0 * 0.38];
    const nom = [f, -stand, r];
    const k = [0.92, 1.0, 1.06][pair] * reach;
    const nd = Math.hypot(nom[0] - hip[0], nom[1] - hip[1], nom[2] - hip[2]) * 1.09;
    const sl = fit ? 0.8 : 0.95;
    return {
      i,
      pair,
      side,
      brush,
      hip,
      nom,
      k,
      lim: nd * 1.21,
      fem: nd * 0.42 * sl,
      tib: nd * 0.47 * sl,
      tar: nd * 0.32 * sl,
      r: 0.0036 * L.leg * Math.pow(0.06 / C.R, 0.3),
    };
  });
  const headC = [front - BL * (fit ? 0.065 : 0.055), -hg * 0.05, 0];
  const fp = wing?.fore?.pivot || [0.035, 0.02],
    hp = wing?.hind?.pivot || [0.035, -0.03];
  return {
    id,
    C,
    L,
    BL,
    g,
    g0,
    hg,
    front,
    neck,
    waist,
    tail,
    reach,
    stand,
    legs,
    headC,
    hinge: [Math.max(fp[0], g0 * 0.6), g0 * 0.62],
    fp,
    hp,
    antBase: [headC[0] + hg * 0.16, headC[1] + hg * 0.46, hg * 0.19],
    mouth: [headC[0] + hg * 0.22, headC[1] - hg * 0.3, 0],
    prob: C.prob / C.R,
  };
}

function put(o, n, c, A, B, Cc, s = 1) {
  const q = (HDR + n) * 16;
  o[q] = A[0];
  o[q + 1] = B[0];
  o[q + 2] = Cc[0];
  o[q + 3] = c[0];
  o[q + 4] = A[1];
  o[q + 5] = B[1];
  o[q + 6] = Cc[1];
  o[q + 7] = c[1];
  o[q + 8] = A[2];
  o[q + 9] = B[2];
  o[q + 10] = Cc[2];
  o[q + 11] = c[2];
  o[q + 12] = s;
}

function quat(A, B, C) {
  const t = A[0] + B[1] + C[2];
  let x, y, z, w, s;
  if (t > 0) {
    s = 0.5 / Math.sqrt(t + 1);
    w = 0.25 / s;
    x = (B[2] - C[1]) * s;
    y = (C[0] - A[2]) * s;
    z = (A[1] - B[0]) * s;
  } else if (A[0] > B[1] && A[0] > C[2]) {
    s = 2 * Math.sqrt(1 + A[0] - B[1] - C[2]);
    w = (B[2] - C[1]) / s;
    x = 0.25 * s;
    y = (B[0] + A[1]) / s;
    z = (C[0] + A[2]) / s;
  } else if (B[1] > C[2]) {
    s = 2 * Math.sqrt(1 + B[1] - A[0] - C[2]);
    w = (C[0] - A[2]) / s;
    x = (B[0] + A[1]) / s;
    y = 0.25 * s;
    z = (C[1] + B[2]) / s;
  } else {
    s = 2 * Math.sqrt(1 + C[2] - A[0] - B[1]);
    w = (A[1] - B[0]) / s;
    x = (C[0] + A[2]) / s;
    y = (C[1] + B[2]) / s;
    z = 0.25 * s;
  }
  return [x, y, z, w];
}

function bone(o, n, piv, c, [A, B, Cc]) {
  put(o, n, sub(c, add(add(mul(A, piv[0]), mul(B, piv[1])), mul(Cc, piv[2]))), A, B, Cc);
  o.set(quat(A, B, Cc), (HDR + n) * 16 + 12);
}

function chain(o, n0, pts, ref, s = 1, dq = false) {
  let A = ref;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)];
    let d = sub(b, a);
    const l = len(d);
    d = l > 1e-9 ? mul(d, 1 / l) : [1, 0, 0];
    let t = mad(A, d, -dot(A, d));
    if (len(t) < 1e-4) t = cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    A = norm(t);
    const B = cross(d, A);
    put(o, n0 + i, pts[i], A, B, d, s);
    if (dq) o.set(quat(A, B, d), (HDR + n0 + i) * 16 + 12);
  }
}

function ik(h, t, a, b, pole) {
  const d = sub(t, h);
  let l = len(d);
  const u = l > 1e-9 ? mul(d, 1 / l) : [0, -1, 0];
  l = Math.max(l, 1e-5);
  const x = (a * a - b * b + l * l) / (2 * l),
    y = Math.sqrt(Math.max(0, a * a - x * x));
  let p = mad(pole, u, -dot(pole, u));
  if (len(p) < 1e-5) p = cross(u, [1, 0, 0]);
  return mad(mad(h, u, x), norm(p), y);
}

function solveLegHero(S, G, target, grip, up) {
  const { hip, side, pair } = G,
    w = ss(0, 1, grip),
    odd = [0.1, -0.08, -0.12, 0.1, 0.07, -0.1][G.i];
  let { fem, tib, tar } = G;
  const tot = fem + tib + tar;
  const tuck = [hip[0] - tot * (0.55 + 0.04 * pair), hip[1] - tot * (0.08 + 0.03 * pair), side * (0.025 + 0.01 * pair)];
  const hang = [hip[0] + tot * [0.45, 0.15, -0.2][pair], hip[1] - tot * 0.72, side * tot * (0.25 + 0.08 * pair)];
  let foot = w >= 1 ? target : mix(mix(tuck, hang, ss(0, 0.45, w)), target, ss(0.2, 1, w));
  let d = sub(foot, hip),
    dist = len(d);
  if (dist > G.lim) {
    foot = mad(hip, d, G.lim / dist);
    d = sub(foot, hip);
    dist = G.lim;
  }
  const plant = ss(0.7, 1, w);
  let out = mad(d, up, -dot(d, up));
  const nomOut = norm([G.nom[0] - hip[0], 0, G.nom[2] * 1.3]);
  out = norm(mad(out, nomOut, 0.12));
  out = norm(mad(out, up, -dot(out, up)));
  const st = cl(dist / (tot * 0.82), lp(0.7, 1, ss(0, 0.5, w)), 1.5);
  fem *= st;
  tib *= st;
  tar *= st;
  let run = norm(add(out, [[0.45, 0.15, -0.45][pair] + odd, 0, 0]));
  run = norm(mad(run, up, -dot(run, up)));
  const lie = norm(mad(run, up, -0.5 - odd * 0.6));
  const td = norm(mix(norm(add(norm(d), [-0.5 + 0.5 * ss(0, 0.5, w), -0.25, 0])), lie, plant));
  const ankle = mad(foot, td, -tar * 0.95);
  const ax = sub(ankle, hip),
    da = len(ax),
    u = norm(ax),
    k = Math.max(1, da / ((fem + tib) * 0.9));
  fem *= k;
  tib *= k;
  const sq = (v) => mad(v, u, -dot(v, u));
  const fore = [[0.8, 0.45, -0.6][pair] + odd, 0.1, side * 0.7];
  const want = mix(
    add(fore, [0, -0.5, 0]),
    add(add(mul(up, 0.5 + odd), mul(out, 0.8)), [[0.7, 0.25, -0.7][pair] + odd, 0, 0]),
    ss(0.1, 0.8, w),
  );
  const pole = norm(add(add(sq(want), mul(sq(fore), 0.6)), mul(sq([0, 0.3, side]), 0.25)));
  const knee = ik(hip, ankle, fem, tib, pole);
  const bend = norm(sub(knee, mix(hip, ankle, 0.5)));
  const pts = [
    hip,
    mad(mix(hip, knee, 0.5), bend, fem * 0.03),
    knee,
    mad(mix(knee, ankle, 0.5), bend, tib * 0.012),
    ankle,
  ];
  const F = [0.36, 0.54, 0.7, 0.86, 1],
    seat = mad(mad(foot, run, -tar * 0.5), up, G.r * 2.5);
  const P2 = (f) => {
    if (f <= 0.36) return mix(ankle, seat, f / 0.36);
    const u = (f - 0.36) / 0.64;
    return mad(mix(seat, foot, u), up, tar * 0.05 * Math.sin(u * 3.14) * (1 - u * 0.5));
  };
  for (const f of F)
    pts.push(f === 1 ? foot : mix(mad(mix(ankle, foot, f), bend, -tar * 0.1 * Math.sin(f * 3.14)), P2(f), plant));
  const c1 = norm(mix(td, norm(mad(run, up, -0.35)), plant)),
    c2 = norm(mix(norm(mad(td, bend, -1)), norm(mad(mul(run, 0.1), up, -1)), plant));
  pts.push(mad(foot, c1, tar * 0.13));
  pts.push(mad(pts[10], c2, tar * 0.1));
  return { pts, ref: norm(cross(u, pole)), foot };
}

export function solveLeg(S, G, target, grip, up, sink = 0) {
  if (S.L.hero) return solveLegHero(S, G, target, grip, up);
  const { hip, side, pair, g } = { ...G, g: S.g0 },
    J = 1;
  const odd = [0.12, -0.1, -0.14, 0.1, 0.08, -0.12][G.i];
  const tuck = [hip[0] - S.BL * (0.42 + 0.06 * pair), -g * (1.7 + 0.25 * pair), side * g * (0.5 + 0.15 * pair)];
  const w = ss(0, 1, grip);
  const wrap = S.L.perch[2] * w;
  let foot = mix(mix(tuck, G.nom, 0.6), mad(target, up, -sink), w);
  foot = add(foot, [0, 0, side * 0.03 * Math.sin(w * Math.PI)]);
  let { fem, tib, tar } = G;
  const total = fem + tib + tar;
  let d = sub(foot, hip),
    dist = len(d);
  const maxD = Math.max(G.lim, G.k) * 1.4;
  if (dist > maxD) {
    foot = mad(hip, d, maxD / dist);
    d = sub(foot, hip);
    dist = maxD;
  }
  let out = mad(d, up, -dot(d, up));
  const flat = len(out);
  const nomOut = norm([G.nom[0] - hip[0], 0, G.nom[2]]);
  out = norm(mad(out, nomOut, 0.08 + 0.1 * (1 - ss(0.0, 0.25, flat))));
  out = norm(mad(out, up, -dot(out, up)));
  tar *= cl(dist / (total * 0.85), 0.8, 1.25);
  let td = norm(mad(out, up, -0.42 - 0.2 * wrap - odd));
  td = norm(add(td, [[0.45, 0.35, -0.4][pair] + odd, 0, 0]));
  td = norm(mix(norm([-1, -0.2, side * 0.1]), td, w));
  const ankle = mad(foot, td, -tar * 0.96);
  const da = len(sub(ankle, hip)),
    k = Math.max(1, da / ((fem + tib) * 0.8));
  fem *= k;
  tib *= k;
  const pole = norm(
    mix(
      [0.6, -0.8, side * 0.3],
      add(mul(up, 0.55 + odd), add(mul(out, 0.75), [[0.45, 0.7, -0.6][pair] + odd * 1.5, 0, 0])),
      w,
    ),
  );
  const knee = ik(hip, ankle, fem, tib, pole);
  const bend = norm(sub(knee, mix(hip, ankle, 0.5)));
  const pts = [
    hip,
    mad(mix(hip, knee, 0.5), bend, fem * 0.03 * (1 - J)),
    knee,
    mad(mix(knee, ankle, 0.5), bend, tib * 0.025 * (1 - J)),
    ankle,
  ];
  const nrm = norm(cross(td, norm(mad(up, td, -dot(up, td)).map((v, i) => v + (i === 2 ? 1e-4 : 0)))));
  const bow = norm(cross(nrm, td));
  const F = [0.36, 0.54, 0.7, 0.85, 1];
  const ctl = mad(mad(foot, out, -tar * lp(0.7, 0.38, wrap)), up, G.r * 0.6 + tar * 0.36 * wrap);
  const C_ = mix(mix(ankle, foot, 0.5), ctl, w * (1 - 0.6 * (1 - wrap)));
  for (const f of F) {
    const m = 1 - f;
    pts.push(add(add(mul(ankle, m * m), mul(C_, 2 * m * f)), mul(foot, f * f)));
  }
  const claw = norm(mad(td, bow, -0.6 * w - 0.6 * wrap));
  pts.push(mad(foot, claw, tar * 0.07));
  pts.push(mad(pts[10], norm(mad(td, bow, -2 * w)), tar * 0.06));
  if (w < 1) {
    const tg = S.g,
      z = side * tg * (0.45 + 0.12 * pair),
      y = -tg * (1.25 + 0.12 * pair),
      L = S.BL;
    const kn = [hip[0] + L * (0.12 - 0.05 * pair), y, z * 1.3],
      an = [hip[0] - L * (0.12 + 0.06 * pair), y - tg * 0.25, z],
      ft = [an[0] - L * 0.16, y - tg * 0.1, z * 0.8];
    const T = [
      hip,
      mix(hip, kn, 0.5),
      kn,
      mix(kn, an, 0.5),
      an,
      ...F.map((f) => mix(an, ft, f)),
      add(ft, [-0.006, 0.002, 0]),
      add(ft, [-0.01, 0.005, 0]),
    ];
    for (let i = 1; i < pts.length; i++) pts[i] = mix(T[i], pts[i], w);
  }
  return { pts, ref: norm(cross(norm(d), pole)), foot };
}

export function solveProb(S, base, fwd, upv, target, e) {
  const L = S.prob,
    n = NPROB,
    seg = L / (n - 1);
  let d = sub(target, base),
    dist = len(d);
  if (dist < 1e-4 || !isFinite(dist)) {
    d = norm(mad(fwd, upv, -1));
    dist = L * 0.8;
    d = mul(d, dist);
  }
  const maxD = L * 1.3;
  if (dist > maxD) {
    d = mul(d, maxD / dist);
    dist = maxD;
  }
  const T = add(base, d),
    u = mul(d, 1 / dist);
  const right = cross(fwd, upv);
  let b = mad(mad(upv, fwd, 0.7), cross(right, u), 0.5);
  b = mad(b, u, -dot(b, u));
  if (len(b) < 0.02) b = mad(fwd, u, -dot(fwd, u));
  b = norm(b);
  const side = cross(u, b);
  const K = 0.35,
    K2 = 0.65,
    down = Math.asin(cl(-dot(u, upv), -1, 1));
  const want = cl(down - 0.3, 0.2, 0.9),
    sn = K * Math.sin(want),
    dd = K * Math.cos(want) + Math.sqrt(K2 * K2 - sn * sn);
  const LL = dist / dd,
    l1 = K * LL,
    l2 = K2 * LL;
  const kx = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist),
    h = Math.sqrt(Math.max(0, l1 * l1 - kx * kx));
  const fil = 0.06;
  const at = (t) => (t < K ? [(kx * t) / K, (h * t) / K] : [lp(kx, dist, (t - K) / K2), (h * (1 - t)) / K2]);
  const A1 = at(K - fil),
    A2 = at(K + fil),
    E = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    let q = at(t);
    if (Math.abs(t - K) < fil) {
      const w = (t - K + fil) / (2 * fil),
        m = 1 - w;
      q = [m * m * A1[0] + 2 * m * w * kx + w * w * A2[0], m * m * A1[1] + 2 * m * w * h + w * w * A2[1]];
    }
    E.push(q);
  }
  const out = 1 - (1 - e) * (1 - e) * 0.6 - (1 - e) * 0.4,
    hook = 2.4 * (1 - ss(0.15, 0.7, e));
  const r0 = S.hg * 0.22,
    r1 = r0 * 0.3,
    coil = 1 - ss(0, 0.3, e);
  let ang = 0,
    x = 0,
    y = 0,
    ca = 0.5,
    cx = 0,
    cy = 0;
  const Q = [[0, 0]];
  for (let i = 1; i < n; i++) {
    const t = i / (n - 1),
      ex = E[i][0] - E[i - 1][0],
      ey = E[i][1] - E[i - 1][1],
      el = Math.hypot(ex, ey) * out;
    ang = Math.atan2(ey, ex) - hook * ss(0.6, 1, t);
    x += Math.cos(ang) * el;
    y += Math.sin(ang) * el;
    ca -= seg / lp(r0, r1, t);
    cx += Math.cos(ca) * seg;
    cy += Math.sin(ca) * seg;
    Q.push([lp(x, cx, coil), lp(y, cy, coil)]);
  }
  const pts = Q.map((q) => mad(mad(base, u, q[0]), b, q[1]));
  if (e >= 1) pts[n - 1] = T;
  return { pts, ref: side };
}

function bloomNear(S, pos, f, up, r, sc, feet, grips, nrm, mid, gw) {
  const loc = (v) => [dot(v, f), dot(v, up), dot(v, r)];
  if (S.bloom && !S.bloom.length) return null;
  let best = null,
    bd = 1e9,
    b2 = 1e9;
  for (const b of S.bloom || []) {
    const d = len(sub(b.pos, pos)) / sc;
    if (d < bd) {
      b2 = bd;
      bd = d;
      best = b;
    } else b2 = Math.min(b2, d);
  }
  const wt = grips.map((g) => ss(0.85, 1, g)),
    W = wt.reduce((a, b) => a + b, 0);
  if (best && bd < best.rad / sc + 1.6) {
    const rad = best.rad / sc,
      n = loc(best.n);
    let c = loc(mul(sub(best.pos, pos), 1 / sc));
    if (W > 0) {
      let off = 0,
        m = [0, 0, 0];
      feet.forEach((q, i) => {
        if (!wt[i]) return;
        const d = sub(q, c),
          h = dot(d, n),
          u = Math.sqrt(Math.max(0, dot(d, d) - h * h)) / rad;
        off += (wt[i] * (h - rad * (crown(Math.min(u, 1)) - 0.1))) / W;
        m = mad(m, q, wt[i] / W);
      });
      const e = ss(0.3, 2.5, W) * (1 - ss(0.14, 0.24, Math.abs(off))) * (1 - ss(rad * 0.8, rad * 1.3, len(sub(m, c))));
      c = mad(c, n, cl(off, -0.14, 0.08) * e);
    }
    const w = (1 - ss(0.1, 0.5, dot(c, n))) * (1 - ss(rad + 1.1, rad + 1.6, bd)) * ss(0, 0.3, b2 - bd);
    return w > 0 ? { c, n, rad, w, gap: 0.018 } : null;
  }
  const w = ss(0.6, 0.98, gw);
  return w > 0 ? { c: mid, n: norm(mix(nrm, [f[1], up[1], r[1]], 0.4)), rad: 0.039 / sc, w, gap: 0.01 } : null;
}

export function solve(S, p, o, X) {
  const sc = S.C.R * (p[P.scale] > 0 ? p[P.scale] : 1);
  const f = norm([p[3], p[4], p[5]]);
  let r = norm(cross(f, [p[6], p[7], p[8]]));
  const up = cross(r, f);
  let pos = [p[0], p[1], p[2]];
  let held = 0,
    gw = 0,
    gn = 0,
    drop = 0;
  for (const G of S.legs) {
    if (G.brush) continue;
    const gr = cl(p[P.grip + G.i]);
    held = Math.max(held, gr);
    gn++;
    if (gr > 0) {
      const i = P.feet + G.i * 3;
      gw += gr;
      drop += (gr * -dot([p[i] - pos[0], p[i + 1] - pos[1], p[i + 2] - pos[2]], up)) / sc;
    }
  }
  if (gw > 0 && S.L.perch[0] > 0) pos = mad(pos, up, -S.L.perch[0] * cl(drop / gw, 0, S.stand * 1.3) * (gw / gn) * sc);
  for (let k = 0; k < 3; k++) {
    X[k * 4] = f[k] * sc;
    X[k * 4 + 1] = up[k] * sc;
    X[k * 4 + 2] = r[k] * sc;
    X[k * 4 + 3] = pos[k];
  }
  const loc = (i) => {
    const d = [(p[i] - pos[0]) / sc, (p[i + 1] - pos[1]) / sc, (p[i + 2] - pos[2]) / sc];
    return [dot(d, f), dot(d, up), dot(d, r)];
  };
  const sweep = cl(p[P.sweep]),
    hero = !!S.L.hero;
  const sv = ch(p, P.stretch),
    sl = 1 + (hero ? 0.1 : 0.15) * sv,
    sa = hero ? 1 + 0.21 * sv : sl,
    sw_ = 1 / Math.sqrt(sl),
    aw = 1 / Math.sqrt(sa);
  const SX = (v) =>
    !hero
      ? [v[0] * sl, v[1] * sw_, v[2] * sw_]
      : v[0] > S.neck
        ? [S.neck * sl + v[0] - S.neck, v[1], v[2]]
        : v[0] < S.waist
          ? [S.waist * sl + (v[0] - S.waist) * sa, v[1] * aw, v[2] * aw]
          : [v[0] * sl, v[1] * sw_, v[2] * sw_];
  const E = EXT * 16;
  o[E] = ch(p, P.drag);
  o[E + 1] = ch(p, P.drag + 1);
  o[E + 2] = ch(p, P.camber);
  o[E + 3] = ch(p, P.camber + 1);
  o[E + 4] = 1 + 0.08 * ch(p, P.wstretch);
  o[E + 5] = sl;
  o[E + 6] = sw_;
  o[E + 7] = sa;
  const fx = (v) => (S.L.flex > 1 ? (Math.tanh(v * S.L.flex) / Math.tanh(S.L.flex)) * 1.1 : v);
  for (let s = 0; s < 2; s++) {
    const a = cl(p[P.flap + s], -1.3, 1.56),
      shut = hero ? ss(1.36, 1.52, a) * ss(0.3, 1, held) : ss(lp(1.3, 1.24, held), lp(1.52, 1.43, held), a);
    if (hero) {
      o[s * 4] = a;
      o[s * 4 + 1] = cl(p[P.load + s], -1, 1);
      o[s * 4 + 2] = cl(p[P.twist + s], -1, 1);
      o[s * 4 + 3] = shut;
      continue;
    }
    o[s * 4] = a;
    const fl = (v, g) => lp((Math.tanh(v * g) / Math.tanh(g)) * 0.8, fx(v), held);
    o[s * 4 + 1] = fl(cl(p[P.load + s], -1, 1), 1.8) * (1 - shut);
    o[s * 4 + 2] = fl(cl(p[P.twist + s], -1, 1), 2.2) * (1 - shut);
    o[s * 4 + 3] = shut;
  }
  const sw = -S.L.sweep * sweep,
    sh = (hero ? 0 : S.L.sweep * 0.12 * sweep) + (S.L.tuck || 0);
  o[8] = Math.cos(sw);
  o[9] = Math.sin(sw);
  o[10] = Math.cos(sh);
  o[11] = Math.sin(sh);
  const pl = cl(p[P.plane], -0.8, 0.8);
  o[12] = Math.cos(pl);
  o[13] = Math.sin(pl);
  o[14] = sweep;
  o[15] = sc;
  o[16] = S.hinge[0];
  o[17] = S.hinge[1];
  o[18] = S.g0;
  o[19] = 1 - held;
  o[20] = S.fp[0];
  o[21] = S.fp[1];
  o[22] = S.hp[0];
  o[23] = S.hp[1];
  const I3 = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  bone(o, NODE.thorax, [0, 0, 0], [0, 0, 0], I3);
  const hy = cl(p[P.head], -1, 1),
    hpi = cl(p[P.head + 1], -1, 1);
  const H = (v) => rotY(rotZ(v, hpi), hy);
  const neckP = [S.neck * sl, 0, 0];
  bone(o, NODE.head, neckP, neckP, I3.map(H));
  const hp = (v) => add(neckP, H(sub(SX(v), neckP)));
  const feet = [],
    grips = [];
  for (const G of S.legs) {
    const gr = G.brush ? 0 : cl(p[P.grip + G.i]);
    grips.push(gr);
    feet.push(gr > 0 ? loc(P.feet + G.i * 3) : G.nom);
  }
  let nrm = [0, 1, 0],
    mid = [0, -S.stand, 0];
  const on = feet.filter((_, i) => grips[i] > 0.5);
  if (hero) {
    const wt = grips.map((g) => ss(0.3, 0.9, g)),
      W = wt.reduce((a, b) => a + b, 0);
    if (W > 1e-3) {
      let m = [0, 0, 0],
        acc = [0, 0, 0];
      feet.forEach((q, i) => (m = mad(m, q, wt[i] / W)));
      for (let i = 0; i < 6; i++)
        for (let j = i + 1; j < 6; j++)
          if (wt[i] * wt[j] > 0) {
            const cc = cross(sub(feet[i], m), sub(feet[j], m));
            acc = mad(acc, cc, (cc[1] < 0 ? -1 : 1) * wt[i] * wt[j]);
          }
      const e = ss(1, 3, W),
        l = len(acc);
      if (l > 1e-6) {
        const nn = mul(acc, 1 / l);
        nrm = norm(mix([0, 1, 0], nn, e * ss(0.3, 0.6, nn[1]) * ss(0, 0.004, l)));
      }
      mid = mix(mid, m, e);
    }
  } else if (on.length >= 3) {
    const m = mul(on.reduce(add), 1 / on.length);
    let acc = [0, 0, 0];
    mid = m;
    for (let i = 0; i < on.length; i++)
      for (let j = i + 1; j < on.length; j++) {
        let cc = cross(sub(on[i], m), sub(on[j], m));
        if (cc[1] < 0) cc = mul(cc, -1);
        acc = add(acc, cc);
      }
    if (len(acc) > 1e-4) {
      const nn = norm(acc);
      if (nn[1] > 0.4) nrm = nn;
    }
  }
  const shut = Math.max(o[3], o[7]);
  const ap = hero ? cl(p[P.abd], -1.1, 1.1) : cl(p[P.abd] * lp(1.4, 1, held), -0.9, 0.9);
  let ay = cl(p[P.abd + 1], -0.9, 0.9) * (1 - 0.8 * shut);
  let cpitch = ch(p, P.curl, 1.4),
    cyaw = ch(p, P.curl + 1, 1.4) * (1 - 0.8 * shut);
  const segL = ((S.waist - S.tail) / (NABD - 1)) * sa;
  const ground = hero ? ss(0.4, 1, gw / gn) : 0;
  if (hero) {
    const room = lp(1.2, 0.12, ss(0.5, 1.4, Math.min(o[0], o[4])));
    const tot = Math.abs(ay) + Math.abs(cyaw);
    if (tot > room) {
      const k = (room + 0.1 * Math.tanh((tot - room) / 0.3)) / tot;
      ay *= k;
      cyaw *= k;
    }
    const tp = ap * 1.15 + cpitch,
      lim = tp > 0 ? lp(1.5, 0.7, ss(0.6, 1.4, Math.min(o[0], o[4]))) : 1.6;
    if (Math.abs(tp) > lim * 0.7)
      cpitch =
        Math.sign(tp) * (lim * 0.7 + lim * 0.3 * Math.tanh((Math.abs(tp) - lim * 0.7) / (lim * 0.3))) - ap * 1.15;
  }
  let c = [S.waist * sl, 0, 0],
    fix = 0;
  for (let i = 0; i < NABD; i++) {
    const t = i / (NABD - 1),
      w = Math.min(1.15, t * 2 + 0.3),
      wc = hero ? t * (0.55 + 0.45 * t) : t * t * (1.6 - 0.6 * t);
    const curve = hero ? -0.08 * Math.cos(t * 3.2) * lp(0.5, 1, held) : -0.16 * Math.cos(t * 3.6) * lp(0.5, 1, held);
    let pit = ap * w + curve + cpitch * wc + fix;
    const yw = ay * w + cyaw * wc + (hero ? 0 : 0.07 * t * held * (1 - shut));
    if (ground > 0) {
      const gap = dot(sub(mad(c, rotY(rotZ([-1, 0, 0], -pit), -yw), segL), mid), nrm) - S.g * (0.8 - 0.4 * t);
      if (gap < 0) {
        const e = Math.min(0.3, -gap / segL) * ground;
        fix = Math.min(1, fix + e);
        pit += e;
      }
    }
    const R_ = (v) => rotY(rotZ(v, -pit), -yw);
    bone(o, NODE.abd + i, [S.waist * sl - segL * i, 0, 0], c, I3.map(R_));
    if (i < NABD - 1) c = mad(c, R_([-1, 0, 0]), segL);
  }
  o[E + 8] = nrm[0];
  o[E + 9] = nrm[1];
  o[E + 10] = nrm[2];
  o[E + 11] = dot(nrm, mid);
  o[E + 12] = ground;
  o[E + 13] = cpitch;
  o[E + 14] = (o[1] + o[5]) * 0.5;
  o[E + 15] = (o[E] + o[E + 1]) * 0.5;
  if (hero && S.rig) {
    o.set([c[0], c[1], c[2], S.g * aw], E + 16);
    const B = bloomNear(S, pos, f, up, r, sc, feet, grips, nrm, mid, gw / gn);
    for (let s = 0; s < 2; s++) {
      const O = solveWing(
        S.rig,
        {
          a: o[s * 4],
          load: o[s * 4 + 1],
          twist: o[s * 4 + 2],
          shut: o[s * 4 + 3],
          drag: o[E + s],
          camber: o[E + 2 + s],
          ws: ch(p, P.wstretch),
          plane: pl,
          side: s,
          air: 1 - ss(0, 0.8, held),
          bloom: B && (s ? B : { ...B, c: [B.c[0], B.c[1], -B.c[2]], n: [B.n[0], B.n[1], -B.n[2]] }),
        },
        S.rig.O,
      );
      const b = (LAT + s * LATI) * 16;
      for (let k = 0; k < NLAT; k++) {
        o[b + k * 4] = O[k * 3];
        o[b + k * 4 + 1] = O[k * 3 + 1];
        o[b + k * 4 + 2] = O[k * 3 + 2];
      }
    }
  }
  const lagP = ch(p, P.antLag, 1.5),
    lagY = ch(p, P.antLag + 1, 1.5);
  for (let s = 0; s < 2; s++) {
    const side = s ? 1 : -1,
      yaw = p[P.ant + s * 2],
      pit = p[P.ant + s * 2 + 1],
      L = S.L.ant;
    const base = hp([S.antBase[0], S.antBase[1], side * S.antBase[2]]);
    const pts = [base];
    let q = base;
    for (let i = 1; i < NANT; i++) {
      const t = i / (NANT - 1),
        w = 0.5 + 0.7 * t,
        lw = t * t * 1.3;
      if (hero) {
        const el = 0.7 - 0.25 * Math.sin(t * 2.8) + pit * w + lagP * lw + 0.7 * ss(0.74, 1, t);
        const az = S.L.spread - 0.12 + 0.22 * t + yaw * w + side * lagY * lw;
        q = mad(q, H([Math.cos(el) * Math.cos(az), Math.sin(el), side * Math.cos(el) * Math.sin(az)]), L / (NANT - 1));
        pts.push(q);
        continue;
      }
      const fit = S.L.fit,
        el =
          (fit
            ? fit.el - 0.08 * t + pit * w * 0.8
            : 0.58 - 0.1 * t + pit * w + (S.L.hook ? 0.2 * ss(0.85, 1, t) : -0.04 * t)) +
          lagP * lw;
      const az = S.L.spread + 0.08 * t + yaw * w * (fit ? 0.7 : 1) + side * lagY * lw;
      const d = H([Math.cos(el) * Math.cos(az), Math.sin(el), side * Math.cos(el) * Math.sin(az)]);
      q = mad(q, d, L / (NANT - 1));
      pts.push(q);
    }
    chain(o, NODE.ant + s * NANT, pts, H([0, 1, 0]), 1, hero);
  }
  for (const G of S.legs) {
    if (G.brush) continue;
    const R_ = solveLeg(S, sl === 1 ? G : { ...G, hip: SX(G.hip) }, feet[G.i], grips[G.i], nrm, S.L.perch[1] / sc);
    chain(o, NODE.leg + G.i * NLEG, R_.pts, R_.ref, 1, hero);
  }
  const e = cl(p[P.prob]);
  const base = hp(add(S.mouth, mul([S.hg * 0.25, -S.hg * 0.1, 0], ss(0, 0.4, e))));
  const tgt = e > 0 ? loc(P.probe) : mad(mad(base, H([1, 0, 0]), 0.5 * S.prob), H([0, 1, 0]), -0.6 * S.prob);
  const rest = mad(mad(base, H([1, 0, 0]), 0.5 * S.prob), H([0, 1, 0]), -0.6 * S.prob);
  const grav = [f[1], up[1], r[1]],
    hu = norm(add(H([0, 1, 0]), mul(grav, 1.5)));
  let hf = mad(H([1, 0, 0]), hu, -dot(H([1, 0, 0]), hu));
  hf = len(hf) > 0.05 ? norm(hf) : H([1, 0, 0]);
  const hu2 = norm(cross(cross(hf, hu), hf));
  let aim = sub(mix(rest, tgt, ss(0, 0.25, e)), base);
  const al = len(aim);
  if (e < 1 && al > 1e-4) {
    const dn = -dot(aim, hu2) / al,
      need = Math.max(0, 0.65 - dn) * (1 - ss(0.8, 1, e));
    if (need > 0) aim = mul(norm(mad(mul(aim, 1 / al), hu2, -need * 1.3)), al);
  }
  const pr = solveProb(S, base, hf, hu2, add(base, aim), e);
  chain(o, NODE.prob, pr.pts, pr.ref, 1, hero);
  return sc;
}
