import {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  clamp,
  mix,
  ss,
  noise,
  hash,
  UP,
  TAU,
  GOLD,
  makeRng,
} from './plants-flora.js';
import { costOf } from './plants-cat.js';
import { context, Em, g1, hz, angDiff, orth, hitDiscs, press, chroma, smoothN } from './plants-paddleA-core.js';

const KEY = [
  [0, 0.28],
  [0.06, 0.46],
  [0.14, 0.52],
  [0.28, 0.42],
  [0.4, 0.52],
  [0.54, 0.78],
  [0.68, 0.98],
  [0.78, 1.0],
  [0.87, 0.92],
  [0.93, 0.77],
  [0.97, 0.56],
  [0.99, 0.36],
  [1, 0.1],
];
function fiddle(v) {
  v = clamp(v);
  let i = 0;
  while (i < KEY.length - 2 && v > KEY[i + 1][0]) i++;
  const p0 = KEY[Math.max(0, i - 1)],
    p1 = KEY[i],
    p2 = KEY[i + 1],
    p3 = KEY[Math.min(KEY.length - 1, i + 2)],
    h = p2[0] - p1[0],
    u = (v - p1[0]) / h;
  const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0])) * h,
    m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0])) * h,
    u2 = u * u,
    u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p1[1] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[1] + (u3 - u2) * m2;
}

const CACHE = new Map();
function shell(variant, cls, nu, nv) {
  const key = `${variant}|${cls}|${nu}|${nv}`;
  let T = CACHE.get(key);
  if (T) return T;
  const r = makeRng(911 + variant * 131 + cls * 17),
    age = [0.1, 0.45, 0.8][cls],
    rnd = r();
  const W = r.range(0.29, 0.37),
    waist = r.range(-0.06, 0.12),
    asym = r.range(0.9, 1.1),
    arch = [0.06, 0.14, 0.22][cls] * r.range(0.3, 1.5),
    cup = [0.3, 0.18, 0.1][cls] * r.range(0.3, 1.4);
  const k1 = r.range(1.2, 2.4),
    amp = r.range(0.03, 0.055) * (cls ? 1 : 0.7),
    ph = [r() * TAU, r() * TAU, r() * TAU, r() * TAU],
    tw = r.range(-0.45, 0.45) * (cls ? 1 : 0.6),
    lobe = r.range(0.02, 0.05),
    notch = r.range(-0.015, 0.025);
  const lag = r.range(0.05, 0.3),
    saddle = r.range(-0.04, 0.04),
    tipK = r.range(0.9, 1.12),
    swayX = r.range(-0.05, 0.05);
  const vspan = r.range(0.7, 0.75),
    slant = r.range(0.45, 0.62),
    asymV = r.range(-0.035, 0.035),
    voff = r() * 0.015 + Math.abs(asymV);
  const n = (nu + 1) * (nv + 1),
    P = new Float32Array(n * 3),
    UV = new Float32Array(n * 2),
    Q = new Float32Array(n * 2);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const a = (i / nu) * 2 - 1,
        u = Math.abs(a),
        sd = a < 0 ? -1 : 1,
        q = sd < 0 ? 0 : 2;
      const s0 = j / nv,
        s = mix(s0, 0.5 - 0.5 * Math.cos(Math.PI * s0), 0.35);
      const w = Math.max(0.05, fiddle(s ** tipK) + waist * Math.exp(-(((s - 0.3) / 0.12) ** 2)));
      const x = a * w * W * (sd > 0 ? asym : 2 - asym);
      let y = s - lobe * Math.sin(Math.PI * u * 0.8) * (1 - s) ** 8 - notch * (1 - u * u) * s ** 10;
      const bend = -arch * Math.max(0, s - 0.2) ** 2 + saddle * Math.sin(s * Math.PI);
      let h = ((cup * x * x) / W) * (1 - 0.7 * s);
      const vv = s - lag * u,
        ww = Math.sin(vv * k1 * TAU + ph[q]) + 0.3 * Math.sin(vv * k1 * 1.9 * TAU + ph[q + 1]);
      h += amp * (x / W) ** 2 * ww * (0.4 + 0.6 * s);
      const t = tw * s * 1.3,
        X = x * Math.cos(t) + swayX * s * s,
        Hh = bend + h * Math.cos(t) + x * Math.sin(t);
      const u1 = mix(u * Math.min(1, w), u, 0.7),
        ua = u1 * (1.75 - 0.75 * u1),
        comp = ((2.2 * ua + 0.8 * ua * ua) * (1 - slant)) / 9,
        side = sd * asymV * u;
      const k = j * (nu + 1) + i;
      P[k * 3] = X;
      P[k * 3 + 1] = y;
      P[k * 3 + 2] = Hh;
      UV[k * 2] = 0.5 + 0.5 * sd * ua;
      UV[k * 2 + 1] = clamp(voff + s * vspan + comp + side);
      Q[k * 2] = u;
      Q[k * 2 + 1] = s;
    }
  T = { P, UV, Q, n, nu, nv };
  CACHE.set(key, T);
  return T;
}

export function lyrata(B, S) {
  const C = context(B, S, (h, q) => costOf('lyrata', h, q)),
    R = C.rng,
    H = C.H;
  C.maxNodes = 100;
  const base = [0.0225, 0.056, 0.0215];
  const L0 =
    clamp(0.17 + 0.1 * Math.min(C.h, 3) + 0.02 * C.h, 0.1, 0.5) *
    Math.min(1, C.h / 0.9 + 0.2) *
    mix(1.1, 0.96, C.I) *
    mix(1, 0.9, C.stress);
  const r0 = (0.006 + 0.0085 * H) * mix(0.85, 1.2, C.age) * Math.min(1, 0.6 + C.h * 0.4);
  const limbs = [],
    leaves = [];
  const off = [C.off[0], 0, C.off[1]];
  const nSt = R() < 0.1 + 0.25 * (1 - C.care) * C.age ? 2 : 1;
  function grow(p, d, len_, target, r, parent, depth, sway0, lr, stiff) {
    const n = 16,
      ds = len_ / n,
      pts = [p.slice()];
    let D = norm(d),
      cur = p.slice();
    const hist = [D];
    const ph = lr() * 50,
      bendA = lr() * TAU,
      bendK = lr.range(0.5, 0.8) * (depth ? 0.7 : 1),
      bendF = lr.range(0.8, 1.3);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const lagged = hist[Math.max(0, hist.length - 3)];
      const o1 = hz(bendA + t * 1.5),
        want = norm(madd(target(t, cur), o1, bendK * Math.sin(t * TAU * bendF + (depth ? 1.5 : 0)) * (1 - 0.6 * t)));
      const err = sub(want, lagged);
      const nz = [noise(ph + t * 2.5, 1, 5) - 0.5, 0, noise(ph + t * 2.5, 7, 5) - 0.5];
      D = norm(add(add(D, scale(err, (depth ? 5 : 4) / n)), scale(nz, 2.5 / n)));
      D = norm(add(D, [0, ((-stiff * (1 - Math.abs(D[1]))) / n) * (0.5 + t), 0]));
      let q = madd(cur, D, ds),
        f = C.free(q[0], q[1], q[2]);
      if (f < L0 * 0.5 && t > 0.1) {
        const g = C.env.grad(q[0], q[1], q[2], C.free, 0.15);
        g[1] = Math.max(g[1], -0.3);
        D = norm(madd(D, g, 0.35));
        q = madd(cur, D, ds);
        if (C.free(q[0], q[1], q[2]) < 0.02 && i > 3) break;
      }
      cur = q;
      pts.push(q);
      hist.push(D);
    }
    const lenA = ds * (pts.length - 1);
    if (pts.length < 4 && depth > 0) return null;
    while (pts.length < 2) pts.push(add(p, [0, len_, 0]));
    const limb = {
      pts,
      len: lenA,
      r,
      depth,
      sway0,
      sway1: Math.min(0.6, sway0 + (0.3 * lenA) / Math.max(0.5, H) + 0.05),
      ph,
      lr,
      kids: 0,
      bias: g1(lr) * 0.15,
      lk: depth ? lr.range(0.85, 1.0) : 1,
      out: 0,
    };
    limb.P = poly(pts);
    limb.near = nearFn(limb);
    limb.rad = (t) =>
      Math.max(r0 * 0.38 + 0.002 * Math.min(1, H), r * (1 - 0.55 * t)) *
      (depth === 0 ? 1 + 0.5 * Math.exp(-t * 18) : 1 + 0.3 * Math.exp(-t * 12));
    limb.sw = (t) => mix(limb.sway0, limb.sway1, t ** 1.3);
    limb.node = C.node(parent, 'stem', pts, { r: [limb.rad(0), limb.rad(1)] });
    limbs.push(limb);
    return limb;
  }
  const topH = H - L0 * 0.65;
  let sa = R() * TAU;
  const leanL = scale([C.L[0], 0, C.L[2]], 0.35 + 0.4 * (1 - C.I));
  const reach = Math.max(L0 * 0.95, C.r - L0 * 0.45);
  for (let i = 0; i < nSt; i++) {
    const lr = R.fork(i);
    sa += 2.8;
    const o = hz(sa),
      k = i ? R.range(0.65, 0.85) : 1;
    const p = i ? [C.p[0] + o[0] * r0 * 0.9, C.p[1] - 0.05, C.p[2] + o[2] * r0 * 0.9] : [C.p[0], C.p[1] - 0.05, C.p[2]];
    const outK = i ? 0.8 : 0.55;
    const d = norm(add(UP, scale(o, i ? 0.45 : lr.range(0.12, 0.25))));
    const goal = [
      C.p[0] + off[0] + o[0] * outK * reach + leanL[0] * 0.2 * H,
      C.p[1] + topH * k,
      C.p[2] + off[2] + o[2] * outK * reach + leanL[2] * 0.2 * H,
    ];
    const l = grow(
      p,
      d,
      Math.max(0.05, len(sub(goal, p))) * 1.06,
      (t, c) => norm(add(norm(sub(goal, c)), [0, mix(1.0, 0.25, ss(0.1, 0.5, t)), 0])),
      r0 * (i ? 0.75 : 1),
      limbs[0] ? limbs[0].node : -1,
      0,
      0,
      lr,
      0.2,
    );
    l.out = sa;
  }
  const main = limbs[0],
    nb = clamp(Math.round(mix(1.6, 2.3, C.age) + g1(R) * 0.4 - (C.h < 1.3 ? 0.6 : 0)) - (nSt - 1), 1, 3);
  let ba = sa + 2.6;
  const forkT = R.range(0.24, 0.36);
  const leaders = limbs.slice();
  for (let i = 0; i < nb; i++) {
    const lr = R.fork(20 + i),
      host = i === 2 && leaders.length > 1 ? leaders[1] : main;
    ba += i ? 1.8 + R() * 0.4 : (nb > 1 ? -0.5 : 0.4) + g1(R) * 0.3;
    const t = clamp(forkT + i * R.range(0.04, 0.1) + R() * 0.05, 0.22, 0.7),
      p = host.P(t);
    let a = C.toward(ba, 0.3);
    const rr = reach * R.range(0.85, 1.15);
    const top = C.p[1] + topH * [R.range(0.84, 0.95), R.range(0.66, 0.8), R.range(0.58, 0.72)][i];
    let goal;
    for (let k = 0; k < 6; k++) {
      const o = hz(a);
      goal = [C.p[0] + off[0] + o[0] * rr, top, C.p[2] + off[2] + o[2] * rr];
      if (C.free(goal[0], goal[1], goal[2]) > L0 * 0.5) break;
      a += 0.6;
    }
    goal[1] = Math.max(goal[1], p[1] + L0 * 0.6);
    const o = norm([goal[0] - p[0], 0, goal[2] - p[2]]);
    const l = grow(
      p,
      norm(add(o, [0, 0.45, 0])),
      Math.max(L0, len(sub(goal, p)) * 1.12),
      (t, c) => norm(add(norm(sub(goal, c)), [0, 1.3 * t, 0])),
      host.rad(t) * 0.78,
      host.node,
      1,
      host.sw(t),
      lr,
      0.5,
    );
    if (l) {
      host.kids++;
      l.out = a;
      host.fork = Math.min(host.fork ?? 1, t);
    }
  }
  const nl = limbs.length,
    health = mix(0.85, 1.1, (C.I + 1 - C.stress) / 2);
  const spacing = L0 * mix(0.1, 0.08, C.I) * mix(1, 1.4, C.stress);
  const full =
    mix(16, 19, C.age) * health * clamp(0.75 + 0.15 * C.h, 0.8, 1.3) * (nl >= 4 ? 0.8 : nl === 3 ? 0.9 : 1.25);
  const est = limbs.map((l) =>
    Math.max(
      4,
      Math.min(Math.round(full * l.lr.range(0.8, 1.15) * (l.kids ? 0.95 : 1)), Math.floor((l.len * 0.85) / spacing)),
    ),
  );
  const sum = est.reduce((a, b) => a + b, 0),
    thin = Math.min(1, clamp(C.cap / 28, 12, 150) / sum);
  limbs.forEach((l, li) => {
    const n = Math.max(4, Math.round(est[li] * thin)),
      lr = makeRng(((S.seed | 0) * 1009 + li * 7 + 1) >>> 0);
    let az = lr() * TAU;
    const fz = Math.min(
      l.len * (l.depth ? 0.86 - 0.16 * lr() : (l.kids ? 0.76 : 0.8) - 0.12 * lr() - 0.12 * ss(2.5, 5, C.h)),
      spacing * est[li] * 4.5,
    );
    l.internode = spacing;
    const flush = lr() * 10;
    for (let i = 0; i < n; i++) {
      const rank = i / (n - 1);
      const along = fz * clamp(rank ** 1.3 + lr.range(-0.03, 0.03));
      const t = clamp(1 - Math.max(0.004, along + (i ? spacing * 0.25 : 0)) / l.len, 0.08, 1);
      const drop = lr() < rank ** 2 * (0.15 + 0.4 * C.stress);
      az += GOLD + g1(lr) * 0.35;
      const sd = lr();
      const jit = lr.fork(i);
      if (drop && i > 3) continue;
      const age = clamp(0.1 + rank * mix(0.55, 0.8, C.age) + g1(jit) * 0.08 + C.stress * 0.1);
      const L =
        L0 *
        l.lk *
        jit.range(0.72, 1.18) *
        mix(0.7, 1.05, ss(0, 0.35, rank)) *
        (0.92 + 0.16 * noise(flush + i * 0.4, 2, 7));
      leaves.push({ l, t, az, age, rank, L, r: jit, sd });
    }
  });
  const placed = [];
  leaves.sort((a, b) => a.rank - b.rank);
  for (const f of leaves) {
    const { l, r } = f;
    const c = l.P(f.t),
      T = norm(sub(l.P(Math.min(1, f.t + 0.04)), l.P(Math.max(0, f.t - 0.04))));
    const rad = l.rad(f.t);
    const el = mix(1.2, 0.3, f.rank ** 0.8) + l.bias + 0.35 * (C.I - 0.6) - 0.35 * C.stress * f.rank + g1(r) * 0.25;
    let az = f.az;
    if (nl > 1) az += angDiff(l.out, az) * (l.fork && f.t < l.fork ? 0 : 0.3);
    az += g1(r) * 0.15;
    const pet = f.L * r.range(0.08, 0.16);
    let best = null,
      bs = 1e9;
    const rollJ = g1(r) * (0.25 + 0.2 * f.rank),
      faceOut = r.range(0.1, 1.1);
    for (let k = 0; k < 6 + (C.f0 < C.r + C.H * 0.3 ? 3 : 0); k++) {
      let a = k === 0 ? C.toward(az, 0.15) : az + (k % 2 ? 1 : -1) * 0.4 * Math.ceil(k / 2);
      if (k > 5) a = C.away + (k - 7) * 0.6;
      const e = clamp(el + (k > 2 ? (k % 2 ? 0.25 : -0.2) : 0), -0.6, 1.45),
        sc = k > 2 ? 0.85 : 1,
        L = f.L * sc,
        o = hz(a);
      let D = norm([o[0] * Math.cos(e) + T[0] * 0.6, Math.sin(e) + (T[1] - 1) * 0.5, o[2] * Math.cos(e) + T[2] * 0.6]);
      const out = orth(o, T),
        root = madd(c, out, rad * 0.4);
      const pd = norm(add(out, scale(T, mix(1.4, 0.6, f.rank)))),
        J = madd(root, pd, pet + rad * 0.6);
      const lim = mix(0.15, 0.4, f.rank);
      if (dot(D, out) < lim) D = norm(madd(D, out, lim - dot(D, out)));
      const N = rotateAxis(orth(add(UP, add(scale(C.L, 0.6), scale(out, faceOut))), D), D, rollJ),
        Sx = cross(N, D);
      const m1 = madd(J, D, L * 0.65),
        tip = madd(J, D, L);
      let pen = 0;
      const fr = C.free(tip[0], tip[1], tip[2]);
      if (fr < 0.03) pen += 4 + (0.03 - fr) * 20;
      const f1 = C.free(m1[0], m1[1], m1[2]);
      if (f1 < L * 0.25) pen += 1 + (L * 0.25 - f1) * 10;
      if (tip[1] < C.p[1] + 0.05 * H) pen += 5;
      const w1 = madd(m1, Sx, L * 0.2),
        w2 = madd(m1, Sx, -L * 0.2);
      pen +=
        (hitDiscs(C, m1[0], m1[1], m1[2], L * 0.25) * 1.5 +
          hitDiscs(C, w1[0], w1[1], w1[2], L * 0.12) +
          hitDiscs(C, w2[0], w2[1], w2[2], L * 0.12) +
          hitDiscs(C, tip[0], tip[1], tip[2], L * 0.1)) *
        1.2;
      for (const o2 of limbs) if (o2 !== l && o2.near(m1) < L * 0.25) pen += 1.5;
      pen += k * 0.06 + Math.max(0, Math.hypot(tip[0] - C.p[0] - off[0], tip[2] - C.p[2] - off[2]) - C.r * 1.3) * 2;
      if (pen < bs) {
        bs = pen;
        best = { root, J, D, N, Sx, L, m1 };
      }
      if (pen < 0.4) break;
    }
    if ((bs > 6 || (bs > 4.5 && f.rank > 0.7)) && placed.length > 12) continue;
    Object.assign(f, best);
    C.discs.push({
      x: f.m1[0],
      y: f.m1[1],
      z: f.m1[2],
      nx: f.N[0],
      ny: f.N[1],
      nz: f.N[2],
      r: f.L * 0.3,
      t: f.L * 0.13,
      g: 0,
    });
    placed.push(f);
  }
  const BM = new Em(B, B.bark),
    E = new Em(B, B.leaf);
  const sb = C.cap * 0.2,
    tl = limbs.reduce((a, l) => a + l.len * l.r, 0);
  for (const l of limbs) {
    B.bind(l.node);
    BM.st = clamp(B.stiff);
    stemGeo(C, BM, l, (sb * l.len * l.r) / tl);
  }
  const groups = [];
  for (const l of limbs) {
    const mine = placed.filter((f) => f.l === l);
    const per = Math.ceil(placed.length / 90);
    for (let i = 0; i < mine.length; i += per) groups.push(mine.slice(i, i + per));
  }
  const left0 = C.cap - B.tris;
  const hurtN = clamp(0.02 + 0.15 * C.stress + 0.03 * (1 - C.care));
  placed
    .slice()
    .sort((a, b) => b.age + b.sd * 0.5 - (a.age + a.sd * 0.5))
    .forEach((f, i) => (f.hurt = i < Math.round(placed.length * hurtN)));
  const useExt = typeof B.extBlade === 'function';
  let remaining = placed.length,
    spent = 0;
  for (const g of groups) {
    const l = g[0].l;
    const ctr = g.reduce((a, f) => add(a, f.m1), [0, 0, 0]).map((v) => v / g.length);
    const up = norm(g.reduce((a, f) => add(a, f.N), [0, 0.01, 0]));
    const bp = g[0].root,
      tp = g[0].m1;
    let endp = g.length > 1 && len(sub(ctr, bp)) > 0.05 * L0 ? ctr : madd(g[0].J, g[0].D, g[0].L);
    if (len(sub(endp, tp)) < 0.01) endp = madd(tp, g[0].D, 0.1 * L0);
    const parent = C.node(l.node, 'leaf', [bp, g[0].J, tp, endp], { up, w: [0.01, 0.12 * L0, 0.33 * L0, 0.05 * L0] });
    for (const f of g) {
      B.bind(parent);
      B.organ();
      E.sync();
      const share = (left0 - spent) / Math.max(1, remaining);
      remaining--;
      const tris = clamp(share, 18, 2400);
      const sw = l.sw(f.t);
      const t0 = B.tris;
      const { J: p, D: dir, N: up, L, age } = f,
        sway = sw,
        q = C.q;
      const ext = useExt && B.extBlade('lyrata', { p, dir, up, L, age, sway, parent, q });
      const c1 = B.tris - t0;
      if (ext) B.bind(parent);
      petiole(E, f, sw, tris, ext ? 0.015 : 0.06);
      const cost0 = B.tris - t0 - c1;
      if (!ext) blade(C, E, f, sw, tris - cost0, base);
      spent += ext && c1 <= 0 ? tris : B.tris - t0;
      if (
        C.perch < 3 &&
        f.rank > 0.4 &&
        f.rank < 0.9 &&
        f.N[1] > 0.8 &&
        f.sd < 0.5 &&
        (!C.lastP || len(sub(C.lastP, f.m1)) > 0.2 * H)
      ) {
        C.perch1(madd(f.J, f.D, f.L * 0.5), f.N, 0.04, sw + 0.1);
        C.lastP = f.m1;
      }
    }
  }
  if (!C.perch && placed[0]) {
    const f = placed[placed.length >> 1];
    C.perch1(f.m1, f.N, 0.04, 0.3);
  }
}

function poly(pts) {
  const n = pts.length - 1;
  const f = (t) => {
    const x = clamp(t) * n,
      i = Math.min(n - 1, x | 0);
    return mix3(pts[i], pts[i + 1], x - i);
  };
  return f;
}
function nearFn(l) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const p of l.pts)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
  return (q) => {
    if (
      q[0] < lo[0] - 0.2 ||
      q[0] > hi[0] + 0.2 ||
      q[1] < lo[1] - 0.2 ||
      q[1] > hi[1] + 0.2 ||
      q[2] < lo[2] - 0.2 ||
      q[2] > hi[2] + 0.2
    )
      return 1;
    let d = 9;
    for (let i = 0; i < l.pts.length; i++) {
      const p = l.pts[i];
      d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    }
    return d;
  };
}

function stemGeo(C, E, l, bud) {
  const m = E.m,
    seg = bud > 1500 ? 10 : bud > 600 ? 8 : bud > 200 ? 6 : 5,
    rings = clamp(Math.floor(bud / (2 * seg)), 4, 120);
  const nodesN = Math.max(2, Math.round(l.len / Math.max(l.internode, 0.02)));
  E.ex = [3, l.depth ? 0 : 0.05 * C.moist, 0.08, (l.ph * 0.37) % 1];
  E.ao = 0.95;
  const RL = [];
  const detailed = Math.min(nodesN, Math.floor(((rings - 4) / 3) * 0.8));
  const plain = Math.max(3, Math.min(12, rings - detailed * 3));
  const tz = 1 - Math.min(0.95, detailed / nodesN);
  for (let i = 0; i <= plain; i++) RL.push([(tz * i) / plain, 1]);
  const dtn = (1 - tz) / Math.max(1, detailed);
  for (let i = 0; i < detailed; i++) {
    const t = tz + i * dtn,
      j = 0.45 * hash(i, 3, l.ph | 0);
    if (hash(i, 9, l.ph | 0) < 0.25) {
      RL.push([t + dtn * 0.5, 1]);
      continue;
    }
    RL.push([t + dtn * (0.1 + j), 1], [t + dtn * (0.2 + j), 1.1], [t + dtn * (0.4 + j), 1.06]);
  }
  RL.push([1, 0.8]);
  let N = anyPerp(norm(sub(l.P(0.1), l.P(0)))),
    b = m.n,
    prev = null,
    L = 0,
    ref = null;
  for (let i = 0; i < RL.length; i++) {
    const [t, sw] = RL[i],
      c = l.P(t),
      T = norm(sub(l.P(t + 0.03), l.P(t - 0.03)));
    N = orth(N, T);
    const Bv = cross(T, N);
    if (prev) L += len(sub(c, prev));
    prev = c;
    ref = ref || l.rad(0);
    E.sw = l.sw(t);
    const r = l.rad(t);
    for (let k = 0; k <= seg; k++) {
      const a = ((k % seg) / seg) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a);
      const lobe = Math.max(0, Math.cos(a - Math.floor((t * l.len) / Math.max(0.02, l.internode)) * GOLD));
      const rr = r * (1 + (sw - 1) * (0.4 + lobe * 1.3)) * (1 + 0.04 * Math.sin(a * 3 + t * 9 + l.ph));
      const d = [N[0] * ca + Bv[0] * sa, N[1] * ca + Bv[1] * sa, N[2] * ca + Bv[2] * sa];
      const id = E.v(c[0] + d[0] * rr, c[1] + d[1] * rr, c[2] + d[2] * rr, (k / seg) * TAU * ref, L) * 20;
      m.d[id + 3] = d[0];
      m.d[id + 4] = d[1];
      m.d[id + 5] = d[2];
    }
  }
  E.mesh(b, seg, RL.length - 1);
  const tip = l.P(1),
    T = norm(sub(tip, l.P(0.93))),
    id = E.put(...madd(tip, T, l.rad(1) * 6), 0.02, L + 0.04, 0.09, 0.07, 0.045),
    e0 = b + (RL.length - 1) * (seg + 1);
  for (let k = 0; k < seg; k++) m.tri(e0 + k, e0 + k + 1, id);
}

function petiole(E, f, sw, tris, into) {
  const seg = tris > 300 ? 5 : 3,
    m = E.m,
    b = m.n,
    end = madd(f.J, f.D, f.L * into),
    T = norm(sub(f.J, f.root)),
    N = anyPerp(T),
    Bv = cross(T, N),
    r = f.L * 0.018 + 0.0008;
  E.mat(0, 0, 0.4, 0.37, 0.25);
  E.c = [0.045, 0.065, 0.034];
  E.ao = 0.9;
  E.sw = sw;
  E.fl = 0;
  const P = tris > 120 ? [f.root, f.J, end] : [f.root, madd(f.J, f.D, f.L * Math.min(0.04, into))];
  P.forEach((c, i) => {
    for (let k = 0; k <= seg; k++) {
      const a = ((k % seg) / seg) * TAU,
        d = add(scale(N, Math.cos(a)), scale(Bv, Math.sin(a))),
        rr = r * (i === 2 ? 0.4 : 1);
      const id = E.v(c[0] + d[0] * rr, c[1] + d[1] * rr, c[2] + d[2] * rr, 0.65 + (0.1 * k) / seg, 0.3 + 0.1 * i) * 20;
      m.d[id + 3] = d[0];
      m.d[id + 4] = d[1];
      m.d[id + 5] = d[2];
    }
  });
  E.mesh(b, seg, P.length - 1);
}

const RES = [
  [2, 5],
  [2, 7],
  [2, 9],
  [4, 6],
  [4, 8],
  [4, 10],
  [4, 13],
  [6, 11],
  [6, 14],
  [8, 16],
  [8, 20],
  [10, 24],
  [12, 30],
  [14, 40],
  [16, 48],
  [20, 56],
];
function blade(C, E, f, sw, tris, base) {
  const B = C.B,
    { J: p, D: dir, N: up, L, age } = f;
  const rim = tris > 520;
  const avail = rim ? tris - tris * 0.15 : tris;
  let [nu, nv] = RES[0];
  for (const rr of RES) if (rr[0] * rr[1] * 2 <= avail) [nu, nv] = rr;
  const cls = age < 0.22 ? 0 : age < 0.6 ? 1 : 2,
    T = shell(Math.floor(f.sd * 1000) % 14, cls, nu, nv),
    m = E.m,
    b = m.n,
    i0 = m.ni;
  let col = chroma(B, base, age, 0.11);
  if (f.hurt) col = mix3(col, [0.04, 0.06, 0.024], 0.25);
  E.mat(
    1,
    f.hurt ? 0.12 + 0.08 * f.r() + 0.06 * C.stress : 0,
    mix(0.12, 0.42, age),
    f.r(),
    mix(0.4, 0.34, age) + (f.sd - 0.5) * 0.06,
  );
  const X = f.Sx,
    wk = f.r.range(0.92, 1.08),
    hk = f.r.range(0.75, 1.3),
    wsc = L * wk,
    hsc = L * hk,
    drp = (f.r() - 0.3) * 0.16 * (0.5 + age + C.stress),
    tws = (f.r() - 0.5) * 0.5,
    mir = f.r() < 0.5;
  for (let jj = 0; jj <= nv; jj++)
    for (let ii = 0; ii <= nu; ii++) {
      const k = jj * (nu + 1) + (mir ? nu - ii : ii);
      const u = T.Q[k * 2],
        v = T.Q[k * 2 + 1],
        x0 = (mir ? -1 : 1) * T.P[k * 3] * wsc,
        y = T.P[k * 3 + 1] * L,
        ta = tws * v,
        x = x0 * (1 - ta * ta * 0.5),
        h = T.P[k * 3 + 2] * hsc - drp * v * v * L + x0 * ta;
      const sh = 0.96 + 0.08 * v;
      E.ao = mix(0.9, 1, Math.min(1, v * 2.5));
      E.sw = sw + 0.12 * v;
      E.fl = 0.7 * v ** 0.8 * (0.7 + 0.3 * u);
      const tu = T.UV[k * 2],
        tv = T.UV[k * 2 + 1];
      E.put(
        p[0] + X[0] * x + dir[0] * y + up[0] * h,
        p[1] + X[1] * x + dir[1] * y + up[1] * h,
        p[2] + X[2] * x + dir[2] * y + up[2] * h,
        mir ? 1 - tu : tu,
        tv,
        col[0] * sh * (1 + 0.04 * u * u * age),
        col[1] * sh,
        col[2] * sh,
      );
    }
  E.mesh(b, nu, nv, false, true);
  if (C.free(f.m1[0], f.m1[1], f.m1[2]) < L * 0.6) press(C, m, b);
  smoothN(m, b, i0);
  if (rim) {
    const w = nu + 1,
      edge = [];
    for (let j = 0; j <= nv; j++) edge.push(b + j * w + nu);
    for (let i = nu - 1; i >= 0; i--) edge.push(b + nv * w + i);
    for (let j = nv - 1; j >= 0; j--) edge.push(b + j * w);
    for (let i = 1; i <= nu; i++) edge.push(b + i);
    const th = L * 0.003;
    const e0 = m.n,
      r0i = m.ni;
    E.ao = 0.95;
    const d0 = () => m.d;
    for (const id of edge) {
      const o = id * 20,
        d = m.d,
        nx = d[o + 3],
        ny = d[o + 4],
        nz = d[o + 5],
        ox = d[o] - f.m1[0],
        oy = d[o + 1] - f.m1[1],
        oz = d[o + 2] - f.m1[2],
        ol = Math.hypot(ox, oy, oz) || 1;
      E.sw = d[o + 12];
      E.fl = d[o + 14] * 2;
      const A = E.put(d[o], d[o + 1], d[o + 2], d[o + 6], d[o + 7], d[o + 8], d[o + 9], d[o + 10]) * 20;
      let D2 = d0();
      const Bv =
        E.put(
          D2[o] - nx * th,
          D2[o + 1] - ny * th,
          D2[o + 2] - nz * th,
          D2[o + 6],
          D2[o + 7],
          D2[o + 8],
          D2[o + 9],
          D2[o + 10],
        ) * 20;
      D2 = d0();
      for (const z of [A, Bv]) {
        D2[z + 3] = ox / ol;
        D2[z + 4] = oy / ol;
        D2[z + 5] = oz / ol;
      }
    }
    E.mesh(e0, 1, edge.length - 1, true);
    smoothN(m, e0, r0i);
  }
}
