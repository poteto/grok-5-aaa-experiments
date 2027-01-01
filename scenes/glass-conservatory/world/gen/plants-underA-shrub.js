import * as C from './plants-underA-core.js';
const { add, sub, scale, madd, dot, cross, len, UP, TAU, GOLD, clamp, mix, ss, dist, dirAE, prof, mixc, NRM } = C;
const { sin, cos, PI, abs, min, max, sqrt, hypot, round, atan2, floor } = Math;
const TW = [0.052, 0.065, 0.03],
  BK = [0.095, 0.084, 0.068];
const F_ = (id, kind, col, ll, asp, a, b, o) => {
  const f = o.strap ? (t) => min(1, 0.5 + t * 4) * Math.pow(1 - t * t, 0.7) : C.softProf(a, b);
  return {
    id,
    kind,
    col,
    ll,
    asp,
    twig: TW,
    bark: BK,
    fold: -0.3,
    cost: 1,
    tr: 0.7,
    set: C.shapeSet(f, kind === 'hand' || kind === 'fine' ? 1 : 0.5, kind === 'hand' ? 1 : 0),
    F: { prof: C.shape(o.strap ? f : prof(a, b)), fold: 0.25, cup: -0.45, wave: 0.12, wn: 3, quilt: 0.04, shear: 0.06 },
    ...o,
  };
};
const FORMS = [
  F_('coffee', 'flat', [0.027, 0.057, 0.019], 0.19, 0.26, 0.7, 1.05, {
    per: 11,
    tl: 2.6,
    bend: 0.85,
    tr: 0.62,
    lai: 3.0,
    capL: 600,
  }),
  F_('psych', 'tuft', [0.04, 0.075, 0.02], 0.19, 0.27, 1.3, 0.7, {
    per: 12,
    tl: 1.3,
    bend: 1.0,
    cost: 1.1,
    lai: 2.4,
    capL: 400,
  }),
  F_('scheff', 'hand', [0.028, 0.06, 0.028], 0.2, 0.21, 1.0, 0.7, {
    per: 8,
    tl: 1.5,
    bend: 0.9,
    tr: 0.62,
    lai: 2.6,
    capL: 300,
  }),
  F_('pitto', 'fine', [0.045, 0.082, 0.022], 0.105, 0.3, 1.0, 0.8, { per: 36, tl: 3.6, bend: 0.5, lai: 4, cheap: 1 }),
  F_('cane', 'tuft', [0.03, 0.06, 0.027], 0.34, 0.11, 0, 0, {
    strap: 1,
    per: 16,
    tl: 1.2,
    bend: 1.4,
    lai: 2.0,
    capL: 260,
  }),
  F_('tier', 'flat', [0.032, 0.065, 0.03], 0.23, 0.17, 0.85, 1.0, { per: 11, tl: 2.0, bend: 0.7, lai: 2.8 }),
];
const WEIGHTS = [
  [1, 0.25],
  [5, 0.16],
  [3, 0.22],
  [0, 0.16],
  [2, 0.14],
  [4, 0.07],
];
const pickForm = (u) => {
  for (const [f, w] of WEIGHTS) if ((u -= w) < 0) return f;
  return 1;
};
const jit = (R, v, a) => NRM([v[0] + R.gauss() * a, v[1] + R.gauss() * a, v[2] + R.gauss() * a]);
const horiz = (v, R) => {
  const l = hypot(v[0], v[2]);
  return l < 1e-4 ? dirAE(R() * 6.3, 0) : [v[0] / l, 0, v[2] / l];
};
export function shrub(B, S) {
  const c = C.ctx(B, S, 'shrub', FORMS.length);
  if (S.form === undefined) c.form = pickForm(c.roll);
  return woody(c, FORMS[c.form]);
}
const arc = (p, d, L, g, n = 2) => {
  const P = [p];
  let q = p,
    D = d;
  for (let i = 1; i <= n; i++) {
    q = madd(q, D, L / n);
    P.push(q);
    D = NRM([D[0], D[1] - (g / n) * 1.6, D[2]]);
  }
  return P;
};
function spray(K, Fm, p, d, up, n, sw) {
  const { R, LL } = K,
    TL = LL * Fm.tl * K.leg;
  let sd = cross(up, d);
  sd = len(sd) < 0.05 ? C.anyPerp(d) : NRM(sd);
  const nn = cross(d, sd);
  if (Fm.kind === 'flat') {
    const P = arc(p, NRM(madd(d, nn, 0.25)), TL * R.range(0.85, 1.15), Fm.id === 'coffee' ? 0.9 : 0.45);
    K.twig(P, sw, sw + 0.05);
    const pairs = max(2, floor((n - 1) / 2));
    for (let i = 0; i < pairs; i++) {
      const u = i / pairs,
        t = mix(K.from, 0.93, u + (R() * 0.3) / pairs),
        q = C.along(P, t),
        T = C.tanAt(P, t),
        size = mix(0.85, 1.05, sin(PI * (0.25 + u * 0.7)));
      for (const s of [-1, 1]) {
        if (i < pairs - 1 && R() < 0.08) continue;
        const f = 0.55 + u * 0.5 + R.gauss() * 0.18,
          e = NRM([sd[0] * s + T[0] * f, sd[1] * s + T[1] * f, sd[2] * s + T[2] * f]);
        K.emit(
          q,
          NRM(madd(e, nn, 0.15 + K.steep + R.gauss() * 0.18)),
          nn,
          LL * size * R.range(0.85, 1.12),
          1 - u,
          sw + 0.05 * t,
        );
      }
    }
    K.emit(P[P.length - 1], C.tanAt(P, 1), nn, LL * 0.85, 0.05, sw + 0.05);
    return P;
  }
  if (Fm.kind === 'tuft') {
    const P = arc(p, d, TL * R.range(0.8, 1.3), 0.3);
    K.twig(P, sw, sw + 0.04);
    const ph = R() * 6,
      steps = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) {
      const j = i >> 1,
        u = j / max(1, steps - 1),
        t = mix(Fm.strap ? 0.15 : 0.45, 1, u),
        a = ph + j * 1.7 + (i & 1) * PI + R.gauss() * 0.3,
        ca = cos(a),
        sa = sin(a),
        f = (Fm.strap ? mix(0.6, 1.8, u) : mix(0.45, 1.3, u)) + K.steep;
      const e = NRM([
        sd[0] * ca + nn[0] * sa + d[0] * f,
        sd[1] * ca + nn[1] * sa + d[1] * f,
        sd[2] * ca + nn[2] * sa + d[2] * f,
      ]);
      K.emit(C.along(P, t), e, d, LL * mix(1.05, 0.75, u * u) * R.range(0.88, 1.12), 1 - u, sw + 0.04 * t);
    }
    return P;
  }
  if (Fm.kind === 'hand') {
    const L = TL * R.range(0.7, 1.4),
      H = madd(p, d, L),
      P = [p, madd(madd(p, d, L * 0.35), UP, L * 0.1), madd(madd(p, d, L * 0.7), UP, L * 0.1), H];
    K.twig(P, sw, sw + 0.05);
    const ax = NRM(add(add(scale(d, 0.7), up), [0, 0.3, 0])),
      a0 = C.anyPerp(ax),
      b0 = cross(ax, a0),
      age = R();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + age * 6.28 + R() * 0.2,
        ca = cos(a),
        sa = sin(a),
        el = 0.2 + K.steep * 0.5 + R.gauss() * 0.1;
      const e = NRM([
        a0[0] * ca + b0[0] * sa + ax[0] * el,
        a0[1] * ca + b0[1] * sa + ax[1] * el,
        a0[2] * ca + b0[2] * sa + ax[2] * el,
      ]);
      const sz = 0.75 + 0.3 * max(-0.5, dot(e, d));
      K.emit(H, e, ax, LL * sz * R.range(0.92, 1.08), age * 0.8, sw + 0.05, 0.18);
    }
    return P;
  }
  const forks = n > 22 ? 5 : n > 14 ? 4 : n > 9 ? 3 : 2,
    M = arc(p, d, TL, 0.25);
  K.twig(M, sw, sw + 0.05);
  for (let f = 0; f < forks; f++) {
    let E = M[2],
      D = C.tanAt(M, 1),
      S0 = M[1];
    if (f) {
      const at = 0.35 + 0.4 * (f / forks) + R() * 0.1,
        q = C.along(M, at),
        a = f * 2.2 + R();
      D = NRM(madd(madd(scale(d, 0.9), sd, cos(a) * 0.9), nn, sin(a) * 0.6 + 0.2));
      S0 = q;
      E = madd(q, D, TL * R.range(0.4, 0.6));
      if (K.ok && !K.ok(E)) continue;
      K.twig([q, E], sw + 0.02, sw + 0.04);
    }
    let s2 = cross(up, D);
    s2 = len(s2) < 0.05 ? C.anyPerp(D) : NRM(s2);
    const n2 = cross(D, s2),
      cnt = Math.ceil(n / forks),
      O = C.along([S0, E], 0.25);
    for (let i = 0; i < cnt; i++) {
      const u = i / cnt,
        a = (i & 1) * PI + sin(i * 2.1 + f) * 0.8 + R.gauss() * 0.3,
        ca = cos(a),
        sa = sin(a) * 0.8 + K.steep,
        fw = mix(0.5, 1.3, u);
      K.emit(
        mixc(O, E, u),
        NRM([
          s2[0] * ca + n2[0] * sa + D[0] * fw,
          s2[1] * ca + n2[1] * sa + D[1] * fw,
          s2[2] * ca + n2[2] * sa + D[2] * fw,
        ]),
        up,
        LL * mix(1.1, 0.8, u) * R.range(0.85, 1.15),
        1 - u,
        sw + 0.04,
      );
    }
  }
  return M;
}
const loTpl = (Fm, b) => {
  const L = Fm.set.lv;
  return Fm.cheap
    ? L[b < 8.5 ? 0 : b < 13 ? 1 : b < 18 ? 4 : 5]
    : b < 9.5
      ? L[1]
      : b < 13
        ? L[2]
        : C.pickShape(Fm.set, max(15, b));
};
const loEmit = (w, R, Fm, T, colF) => (p, d, up, L, age, sw, st) => {
  const col = colF(age, p);
  C.leaf(w, T, p, d, up, L, L * Fm.asp, col, R(), sw, {
    st: st || 0.08,
    bend: Fm.bend * R.range(0.7, 1.3) + 0.2,
    fold: Fm.fold,
    roll: R.gauss() * 0.18,
    twist: R.gauss() * 0.3,
    age: 0.15 + age * 0.45,
    tr: Fm.tr,
  });
};
const PROTO2 = { 1: 1, 3: 1, 0: 1 };
function sprayProto(fi, v) {
  let Fm = FORMS[fi];
  if (!PROTO2[fi]) v = 0;
  if (v)
    Fm = {
      ...Fm,
      asp: Fm.asp * 0.78,
      bend: Fm.bend * 1.3,
      col: [Fm.col[0] * 1.08, Fm.col[1] * 1.05, Fm.col[2] * 1.15],
    };
  return C.proto(`shrub-${fi}-${v}`, (w) => {
    const R = C.rng(177 + fi * 13 + v * 7),
      T = Fm.set.lv[Fm.cheap ? 1 : 2];
    const colF = (a) => {
      const k = R.range(0.84, 1.12) * (a < 0.2 ? 1.12 : 1),
        hh = R.range(-0.05, 0.05) + (a < 0.2 ? 0.06 : 0);
      return [Fm.col[0] * k * (1 + hh), Fm.col[1] * k, Fm.col[2] * k];
    };
    let cnt = 0,
      far = 0;
    const em = loEmit(w, R, Fm, T, colF);
    const K = {
      R,
      LL: 1,
      leg: 1,
      steep: v ? 0.25 : 0.05,
      from: v ? 0.4 : 0.25,
      emit: (...a) => {
        cnt++;
        far = max(far, len(madd(a[0], a[1], a[3] * 0.8)));
        em(...a);
      },
      twig: (P, a, b) => C.stem(w, P, 0.02, 0.01, Fm.kind === 'hand' ? 3 : 2, Fm.twig, a, b),
    };
    if (Fm.kind === 'flat') {
      const M = spray(K, Fm, [0, 0, 0], [0, 0, 1], UP, 9, 0.2);
      for (let i = 0; i < 2; i++) {
        const s = (i + v) & 1 ? 1 : -1;
        spray(K, Fm, C.along(M, 0.2 + 0.2 * i), NRM([s, 0.05, v ? 0.4 : 0.7]), jit(R, UP, 0.12), 7, 0.22);
      }
      return { n: cnt, ax: 0, far };
    }
    if (Fm.kind === 'hand')
      for (let i = 0; i < 3; i++) spray(K, Fm, [0, 0, 0], dirAE(i * 2.3, i ? 0.5 + 0.2 * i : 1.3), UP, 7, 0.2);
    else if (Fm.strap) {
      spray(K, Fm, [0, 0, 0], [0.01, 1, 0], [1, 0, 0], 22, 0.2);
    } else if (Fm.kind === 'tuft') {
      spray(K, Fm, [0, 0, 0], [0.01, 1, 0], [1, 0, 0], 10, 0.2);
      for (let i = 0; i < 2; i++) spray(K, Fm, [0, 0.25, 0], dirAE(i * 2.6, (v ? 0.25 : 0.55) + 0.2 * i), UP, 7, 0.21);
    } else for (let i = 0; i < 2; i++) spray(K, Fm, [0, 0, 0], dirAE(i * 2.8 + v, 0.8), UP, 16, 0.2);
    return { n: cnt, ax: 1, far };
  });
}
function woody(c, Fm) {
  const B = c.B,
    R = c.rs,
    h = c.h,
    r = c.r,
    id = Fm.id;
  const bark = C.writer(B.bark),
    lw = C.writer(B.leaf),
    G = new C.LightGrid(c, r * 1.7 + 0.3, h * 1.2, 16);
  const sz = sqrt(h / 1.8),
    useInst = !c.S.hero && (c.q < 0.2 || (c.q >= 0.4 && c.q <= 0.86)) && h > 0.6 && c.cap > 1500;
  const dens = mix(0.72, 1.15, c.I) * mix(0.72, 1.08, c.age) * mix(0.5, 1, (c.vig - 0.45) / 0.55);
  const perCost = Fm.cheap
    ? mix(6.4, 9, c.q) + max(0, c.q - 0.75) * 30
    : useInst
      ? 11.5
      : (Fm.cost || 1) * mix(10, 16, ss(0.2, 0.7, c.q)) + max(0, c.q - 0.8) * 70;
  const va = R(),
    vb = R(),
    vc = R(),
    vk = mix(0.85, 1.15, vc);
  let LL = min(Fm.ll * vk * mix(0.8, 1.3, clamp((h - 0.7) / 2.1)) * mix(1.1, 0.95, c.I) * mix(0.88, 1, c.vig), r * 0.7);
  let NL = (Fm.lai * 1.3 * dens * PI * r * r * clamp(h / (r * 2.5), 0.8, 1.3)) / (LL * LL * Fm.asp * 1.4);
  const maxNL = ((c.cap * 0.85) / perCost) * mix(0.8, 1, c.I) * mix(0.75, 1, clamp((c.vig - 0.45) / 0.4));
  NL *= 1.25;
  if (NL > maxNL) {
    LL = min(LL * min(1.15, Math.pow(NL / maxNL, 0.25)), r * 0.8);
    NL = maxNL;
  }
  NL = max(min(24, c.cap / 16), NL);
  if (Fm.capL) {
    const lim = Fm.capL * sqrt(clamp((r * h) / 1.6, 0.3, 3)) * dens;
    if (NL > lim) {
      const k = min(1.15, sqrt(sqrt(NL / lim)));
      LL /= sqrt(k);
      NL = lim * k * 1.1;
    }
  }
  const reach = LL * (Fm.tl + 0.8) * (Fm.kind === 'tuft' ? (Fm.strap ? 0.5 : 0.8) : 0.9);
  const lean = [
    (c.lean[0] + c.esc[0] * 1.5) * 0.3 + R.gauss() * 0.06,
    (c.lean[1] + c.esc[1] * 1.5) * 0.3 + R.gauss() * 0.06,
  ];
  const axis = (y) => [c.x + ((c.ox + lean[0] * h) * y) / h, c.z + ((c.oz + lean[1] * h) * y) / h];
  const at = (y, az, e) => {
    const A = axis(y);
    return [A[0] + cos(az) * e, c.y + y, A[1] + sin(az) * e];
  };
  const fitT = (q, E) => {
    if (c.open) return E;
    const pad = min(LL * 1.2, 0.05 + max(0, c.free(q[0], q[1] + 0.1, q[2])) * 0.6);
    for (let i = 0; i < 6; i++) {
      if (c.free(E[0], E[1], E[2]) > pad * 0.9) return E;
      const g = c.grad(E[0], E[1], E[2]);
      E = mixc(madd(E, g, 0.1 + LL * 0.3), [q[0], max(q[1] + 0.05, E[1]), q[2]], 0.2 + i * 0.1);
    }
    return null;
  };
  const br = [],
    swK = 0.4 / max(1, h),
    hiQ = c.q > 0.7;
  const limb = (a, e, par, t, rad, bow = 0.2, lift = 0.3) => {
    const L = dist(a, e),
      n = par ? (hiQ ? 4 : 3) : hiQ ? 8 : 5;
    const w1 = [R.gauss() * 0.08 * L * c.shag, 0, R.gauss() * 0.08 * L * c.shag];
    const sw0 = par ? mix(par.sw0, par.sw1, t) : 0;
    const P = par
      ? C.bez(a, add(madd(mixc(a, e, 0.4), UP, bow * L), w1), madd(mixc(a, e, 0.8), UP, lift * L * 0.5), e, n)
      : C.bez(
          a,
          add(mixc(a, e, 0.33), [-(e[0] - a[0]) * 0.22, 0, -(e[2] - a[2]) * 0.22]),
          add(mixc(a, e, 0.7), add(w1, [(e[0] - a[0]) * 0.1, bow * L * 0.3, (e[2] - a[2]) * 0.1])),
          e,
          n,
        );
    const b = { P, par, t, L, E: e, sw0, sw1: sw0 + L * swK, rad, load: 0 };
    br.push(b);
    return b;
  };
  const cl = [];
  const cluster = (b, t, d, k = 1) => {
    cl.push({ b, t, q: C.along(b.P, t), d: NRM(d), k });
    b.load++;
  };
  const out = (q) => {
    const A = axis(q[1] - c.y);
    return horiz([q[0] - A[0], 0, q[2] - A[1]], R);
  };
  const used = [];
  const sep = (E, g) => {
    let s = 0;
    for (const u of used) s -= max(0, 1 - dist(u, E) / g);
    return s;
  };
  const choose = (q, gen, gap, k = 7) => {
    let best = null,
      bs = -1e9;
    for (let i = 0; i < k; i++) {
      const E = fitT(q, gen(i));
      if (!E) continue;
      const dv = sub(E, q);
      const s =
        G.merit(E[0], E[1], E[2]) +
        1.2 * sep(E, gap) +
        (0.3 * (dv[0] * c.L[0] + dv[2] * c.L[2])) / (len(dv) || 1) +
        R() * 0.3;
      if (s > bs) {
        bs = s;
        best = E;
      }
    }
    if (best) {
      used.push(best);
      G.disc(best[0], best[1], best[2], gap * 0.5, 0.6);
    }
    return best;
  };
  const a0 = R() * TAU,
    rad0 = (0.009 + 0.011 * h) * mix(0.75, 1.2, c.age),
    topY = h - reach * 0.7,
    base = (a, d = 0.05) => c.rootAt(c.x + cos(a) * d * sz, c.z + sin(a) * d * sz, 0.05);
  const nCl = clamp(round(NL / Fm.per / 2.6), 3, 16);
  const inR = max(r * 0.3, r - reach * 0.6) * mix(0.85, 1.12, va),
    low = mix(-0.08, 0.1, vb);
  if (id === 'coffee') {
    const b0 = base(0, 0),
      E = fitT(b0, at(h - reach * 0.35, a0, 0.04 * h)) || at(h * 0.8, a0, 0);
    const M = limb(b0, E, null, 0, rad0 * 1.2, 0.05);
    cluster(M, 0.98, dirAE(a0 + 1, 0.7), 0.4);
    const tiers = clamp(round(nCl * 0.75), 5, 10),
      t0 = mix(0.3, 0.16, c.I) + c.stress * 0.1 + low;
    for (let i = 0; i < tiers; i++) {
      const u = i / (tiers - 1),
        t = mix(0.9, t0, u),
        q = C.along(M.P, t),
        nb = u > 0.2 + va * 0.5 ? 3 : 2;
      for (let s = 0; s < nb; s++) {
        if (R() < 0.1 * c.shag) continue;
        const az = a0 + i * 1.3 + (s * TAU) / nb + R.gauss() * 0.3,
          L = max(0.08, inR * 1.2 * mix(0.1, 1.0, Math.pow(u, 0.6 + vb * 0.6)) * R.range(0.7, 1.15));
        const T = fitT(q, madd(q, dirAE(az, mix(0.5, 0.0, u) + (c.I - 0.5) * 0.3), L));
        if (!T) continue;
        const b = limb(q, T, M, t, rad0 * mix(0.25, 0.42, u), 0.25, -0.15);
        cluster(b, 1, madd(dirAE(az, mix(0.35, -0.05, u)), UP, (c.I - 0.5) * 0.4), mix(0.4, 1.5, u));
      }
    }
  } else if (id === 'cane') {
    const n = clamp(round(2 + c.age * 3), 2, 5);
    for (let i = 0; i < n; i++) {
      const az = a0 + i * GOLD,
        b0 = base(az, 0.06),
        E =
          fitT(b0, at(topY * (i ? R.range(0.35, 0.9) : 1.05), az, inR * (i ? R.range(0.5, 1) : 0.2))) ||
          (i ? null : at(topY, az, 0));
      if (E) {
        const M = limb(b0, E, null, 0, rad0 * 1.1, 0.3),
          q = C.along(M.P, 0.6),
          T = fitT(q, madd(q, dirAE(az + 1.5, 0.7), r * 0.6));
        cluster(M, 1, madd(out(E), UP, 3), 1);
        if (T && T[1] < c.y + topY) cluster(limb(q, T, M, 0.6, rad0 * 0.6, 0.1), 1, UP, 0.7);
      }
    }
  } else if (id === 'psych') {
    const n = clamp(round(3 + va * 1.5 + c.age * 2), 3, 6),
      crowns = clamp(round(NL / 55), 5, 9);
    for (let i = 0; i < n; i++) {
      const az = a0 + (i * TAU) / n,
        b0 = base(az),
        ring = i / n;
      const E =
        i === 0
          ? fitT(b0, at(topY, az, inR * 0.4)) || at(topY, az, 0)
          : choose(
              b0,
              () =>
                at(
                  mix(topY, max(0.4, h * (mix(0.42, 0.25, c.I) + low)), clamp(ring * 0.9 + R.range(-0.15, 0.15))),
                  az + R.gauss() * 0.45,
                  inR * mix(0.8, 1.25, ring) * R.range(0.9, 1.1),
                ),
              r * 0.7,
            );
      if (!E) continue;
      if (!i) used.push(E);
      const M = limb(b0, E, null, 0, rad0 * 0.8, 0.6);
      cluster(M, 1, madd(out(E), UP, 1.8), 1.1);
      M.az = az;
    }
    const mains = br.slice();
    for (let k = mains.length, g = 0; k < crowns && g < 12; g++) {
      const M = mains[g % mains.length],
        t = R.range(0.3, 0.6),
        q = C.along(M.P, t),
        y = q[1] - c.y;
      const T = choose(
        q,
        () =>
          at(
            clamp(y + R.range(0.05, 0.25) * h, 0.4 * min(1, h), topY),
            M.az + R.gauss() * 1.1,
            inR * R.range(0.85, 1.25),
          ),
        max(reach * 2, r * 0.65),
      );
      if (!T || dist(T, q) < 0.15) continue;
      const b = limb(q, T, M, t, rad0 * 0.45, -0.05, -0.3);
      cluster(b, 1, madd(out(T), UP, 1.4), 0.9);
      k++;
    }
    if (c.vig > 0.7)
      for (let i = 0; i < 2 + (c.wild > 0.6); i++) {
        const az = a0 + 1 + i * GOLD + R(),
          b0 = base(az, 0.08),
          E = fitT(b0, at(h * R.range(0.2, 0.35), az, inR * 0.9));
        if (E) cluster(limb(b0, E, null, 0, rad0 * 0.45, 0.4), 1, madd(out(E), UP, 1.1), 0.6);
      }
  } else if (id === 'scheff') {
    const n = 3,
      heads = clamp(round(NL / 65), 5, 7);
    for (let i = 0; i < n; i++) {
      const az = a0 + i * GOLD,
        b0 = base(az),
        E =
          (i
            ? choose(
                b0,
                () => at(topY * (i === 1 ? R.range(0.65, 0.8) : R.range(0.38, 0.5)), az + R.gauss() * 0.6, inR * 0.9),
                r * 0.7,
              )
            : fitT(b0, at(topY, az, inR * 0.25))) || (i ? null : at(topY * 0.8, az, 0));
      if (!E) continue;
      if (!i) used.push(E);
      const M = limb(b0, E, null, 0, rad0, 0.15);
      cluster(M, 1, UP, i ? 1 : 1.3);
    }
    const mains = br.slice();
    for (let k = mains.length, g = 0; k < heads && g < 8; g++) {
      const M = mains[g % mains.length],
        t = R.range(mix(0.4, 0.22, c.I), 0.7),
        q = C.along(M.P, t),
        y = q[1] - c.y;
      const T = choose(
        q,
        () => at(min(topY, y + h * R.range(0.08, 0.28)), R() * TAU, inR * R.range(0.7, 1.05)),
        max(reach * 1.3, 0.35),
      );
      if (!T || dist(T, q) < 0.1) continue;
      cluster(limb(q, T, M, t, rad0 * 0.55, 0.05, -0.25), 1, madd(out(T), UP, 2), 0.9);
      k++;
    }
  } else if (id === 'pitto') {
    const n = 5,
      top = h * mix(0.75, 0.92, 1 - va),
      cy = top * 0.3,
      ry = top * 0.62,
      rr = max(r * 0.4, r - reach * 0.6) * mix(0.85, 1.15, va);
    const shell = (az, v) => {
      const e = cos(v * 1.4);
      return at(clamp(cy + sin(v * 1.4) * ry, min(0.25, h * 0.2), top), az, rr * e * R.range(0.9, 1.08) + 0.03);
    };
    const want = clamp(round(NL / 110), 8, 11);
    for (let i = 0; i < n; i++) {
      const az = a0 + (i * TAU) / n + R() * 0.6,
        b0 = base(az, 0.04),
        E = choose(b0, () => shell(az + R.gauss() * 0.4, i ? R.range(0.0, 0.45) : 0.95), r * 0.5) || at(h * 0.5, az, 0);
      const M = limb(b0, E, null, 0, rad0 * 0.8, 0.4);
      cluster(M, 1, madd(out(E), UP, i ? 0.6 : 4), 1.1);
      for (let k = 0; k < Math.ceil(want / n) - 1; k++) {
        const t = R.range(0.25, 0.6),
          q = C.along(M.P, t);
        const T = choose(
          q,
          () => shell(az + 0.8 + R.gauss() * 0.8, R.range(mix(-0.3, -0.45, c.I), 0.85)),
          max(0.3, r * 0.5),
        );
        if (!T || T[1] < q[1] - 0.2 || dist(T, q) < 0.1) continue;
        cluster(limb(q, T, M, t, rad0 * 0.45, 0.0, -0.2), 1, madd(out(T), UP, 0.6), 1);
      }
    }
  } else {
    const layers = h > 1.3 + va * 0.7 ? 3 : 2,
      b0 = base(0, 0),
      ys = [];
    for (let i = 0; i < layers; i++)
      ys.push(mix(max(0.3, h * (mix(0.36, 0.25, c.I) + low)), h * 0.88, i / (layers - 1)) + R.gauss() * 0.04 * h);
    const E0 = fitT(b0, at(ys[layers - 1] - h * 0.06, a0, r * mix(0.1, 0.45, vc))) || at(topY * 0.8, a0, 0),
      M = limb(b0, E0, null, 0, rad0 * 1.35, 0.3 + va * 0.4);
    const b1 = base(a0 + 2, 0.06),
      E1 = fitT(b1, at(ys[0] + (ys[1] - ys[0]) * 0.5 * 0.4, a0 + 2.5, inR * 0.7));
    const M1 = E1 && c.age > 0.3 ? limb(b1, E1, null, 0, rad0 * 0.9, 0.5) : null;
    if (M1) cluster(M1, 1, madd(out(E1), UP, 0.1), 1);
    const plate = max(4, round(clamp(NL / 30, 8, 16) / layers));
    for (let L = layers - 1; L >= 0; L--) {
      const u = L / (layers - 1),
        y = ys[L],
        t = clamp((y - h * 0.1) / (M.E[1] - c.y), 0.15, 0.97),
        q = C.along(M.P, t),
        pa = R() * TAU,
        off = R() * r * 0.45,
        oa = R() * TAU;
      used.length = 0;
      const pr = (r - reach * 0.5) * mix(1.1, 0.75, u) * mix(0.85, 1.1, va);
      for (let k = 0; k < plate; k++) {
        const T = choose(
          q,
          (j) => {
            const az = pa + (k * TAU) / plate + R.gauss() * 0.35,
              e = pr * R.range(0.65, 1.1);
            return [
              q[0] + cos(oa) * off + cos(az) * e,
              c.y + y + R.gauss() * 0.05 * h,
              q[2] + sin(oa) * off + sin(az) * e,
            ];
          },
          max(reach * 0.9, pr * 0.5),
        );
        if (!T || dist(T, q) < 0.08) continue;
        cluster(limb(q, T, M, t, rad0 * mix(0.5, 0.38, u), 0.18, 0.15), 1, NRM(madd(horiz(sub(T, q), R), UP, 0.12)), 1);
      }
    }
    cluster(M, 1, dirAE(a0, 0.3), 0.8);
  }
  if (!cl.length) {
    const b = br[0] || limb(base(0, 0), at(h * 0.7, 0, 0), null, 0, rad0);
    cluster(b, 1, UP);
  }
  for (let i = br.length - 1; i >= 0; i--) if (br[i].par && br[i].load) br[i].par.load++;
  const lightUp = NRM([c.L[0] * 0.5, 1, c.L[2] * 0.5]);
  for (const b of br) {
    if (!b.load) continue;
    const r1 = b.par ? 0.0025 : 0.0035;
    b.id = b.par
      ? B.nodes.length < c.maxNodes
        ? c.node(b.par.id, 'stem', C.thin(b.P, 4), { r: [b.rad, r1] })
        : b.par.id
      : c.node(-1, 'stem', C.thin(b.P, 6), { r: [b.rad, r1] });
    B.bind(b.id);
    C.windOn(bark, c, false);
    const side = b.par ? (hiQ ? 4 : 3) : hiQ ? 6 : c.q > 0.4 ? 5 : 4;
    C.stem(bark, b.P, b.rad, r1, side, scale(Fm.bark, R.range(0.85, 1.1)), b.sw0, b.sw1, {
      bark: 3,
      rnd: R(),
      radii: b.P.map((_, i) => {
        const t = i / (b.P.length - 1);
        return mix(b.rad, r1, Math.pow(t, 0.9)) * (!b.par && !i ? 1.5 : 1);
      }),
      col1: mixc(Fm.bark, Fm.twig, 0.4),
    });
    if (h > 1.8 && b === br[0])
      B.host(
        C.thin(b.P, 4),
        [0, 1, 2, 3, 4].map((i) => mix(b.rad, r1, i / 4)),
        'trunk',
      );
  }
  G.occ.fill(0);
  G.sh.fill(0);
  cl.sort((a, b) => b.q[1] - a.q[1]);
  const ksum = cl.reduce((s, k) => s + k.k, 0),
    RL = C.rng(S_seed(c));
  const ok = (q) =>
    (c.open || c.free(q[0], q[1], q[2]) > LL * 0.5) && q[1] > c.ground(q[0], q[2]) + LL * 0.6 && q[1] < c.y + h * 1.12;
  const steep = mix(-0.15, 0.35, c.I) - c.stress * 0.2 + (vb - 0.5) * 0.15,
    leg = mix(1.25, 0.95, c.I);
  if (useInst) {
    const fit = mix(0.85, 1, clamp((c.vig - 0.45) / 0.4)) * mix(0.88, 1, c.I) * mix(0.85, 1, clamp(c.age * 1.4)),
      P0 = sprayProto(c.form, 0),
      P1 = sprayProto(c.form, 1);
    const total = max(
      1,
      min(round((NL * (id === 'pitto' ? 1.1 : Fm.capL ? 1.0 : 1.3)) / P0.n) + 2, round((c.left() * fit) / P0.tris)),
    );
    let left = total,
      kw = 0;
    const sy = mix(0.88, 1.15, c.I) * (1 - c.stress * 0.15),
      sc = 1.05;
    const place = (k, i, loose) => {
      const back = (Fm.kind === 'flat' ? 0.6 : id === 'pitto' ? 0.35 : 0.2) * (loose ? 1.3 : 1);
      let bs = -1e9,
        BQ = null,
        BD = null;
      const P = RL() < 0.3 !== c.roll2 < 0.45 ? P1 : P0,
        kk = LL * sc * RL.range(0.8, 1.18);
      for (let j = 0; j < 6; j++) {
        const t = i === 0 && j < 2 ? k.t : clamp(k.t - RL() * min(0.8, back), 0.15, 1),
          q = C.along(k.b.P, t),
          o_ = out(q);
        let d;
        if (i === 0 && j === 0) d = k.d;
        else if (!P.ax) {
          d = C.rotateAxis(k.d, UP, (RL() < 0.5 ? 1 : -1) * RL.range(0.6, id === 'tier' ? 1.9 : 1.4));
        } else d = NRM(madd(add(k.d, scale(o_, 0.5)), dirAE(RL() * TAU, 0), 0.5 + j * 0.15));
        if (!P.ax) d = NRM([d[0] + 1e-3, clamp(d[1] + steep * 0.4, -0.3, id === 'tier' ? 0.25 : 0.6), d[2]]);
        else d = NRM([d[0] * 0.8, max(id === 'cane' ? 0.7 : 0.45, d[1]), d[2] * 0.8]);
        const E = madd(q, d, kk * P.far * (P.ax ? 0.45 : 0.6));
        if (!ok(E) || !ok(madd(q, d, kk * P.far * 0.8))) continue;
        if (!c.open && c.free(E[0], E[1], E[2]) < kk * P.far * (P.ax ? 0.55 : 0.4) * (loose === 2 ? 0.3 : 1)) continue;
        const s = -G.crowd(E[0], E[1], E[2]) + 0.5 * G.light(E[0], E[1], E[2]) + (j ? 0 : 0.2);
        if (s > bs) {
          bs = s;
          BQ = q;
          BD = d;
        }
      }
      if (!BQ) return false;
      const E = madd(BQ, BD, kk * P.far * (P.ax ? 0.45 : 0.6));
      G.disc(E[0], E[1], E[2], kk * 1.6, 1.2);
      B.bind(k.b.id);
      left--;
      C.putInst(
        c,
        P,
        P.ax
          ? C.xform(BQ, dirAE(RL() * TAU, 0), BD, [kk * mix(0.92, 1.1, va), kk * sy * RL.range(0.9, 1.1), kk])
          : C.xform(BQ, BD, jit(RL, lightUp, 0.2), [kk * mix(0.9, 1.12, vb), kk * sy * 1.1, kk * leg]),
      );
      return true;
    };
    for (const k of cl) {
      kw += k.k;
      const m = min(left, max(0, round((total * kw) / ksum) - (total - left)));
      for (let i = 0; i < m; i++) place(k, i, false);
    }
    for (let i = 0; left > 0 && i < total * 2; i++) place(cl[i % cl.length], i + 1, c.open || i < total ? true : 2);
    return;
  }
  const leaves = [],
    twigs = [];
  let cur = null,
    made = 0,
    kw = 0;
  const twSeg = hiQ || Fm.kind === 'hand' ? 3 : 2;
  const K = {
    R: RL,
    LL,
    leg,
    steep,
    from: mix(0.4, 0.25, c.I),
    ok,
    twig: (P, a, b) => twigs.push({ P, a, b, br: cur.b }),
    emit: (p, d, up, L, age, sw, st) => {
      if (!c.open && c.free(p[0] + d[0] * L, p[1] + d[1] * L, p[2] + d[2] * L) < 0) return;
      if (p[1] + d[1] * L - L * 0.3 < c.gmax && p[1] + d[1] * L - L * 0.3 < c.ground(p[0] + d[0] * L, p[2] + d[2] * L))
        return;
      leaves.push({ p, d, up, L, age, sw, st, ex: cur.ex, b: cur.b });
      made++;
    },
  };
  for (const k of cl) {
    cur = k;
    kw += k.k;
    const want = (NL * kw) / ksum - made;
    const per = Fm.per;
    const m = max(1, round(want / per)),
      cnt = clamp(round(want / m), Fm.kind === 'hand' ? 7 : 5, round(per * 1.3));
    const ph = RL() * TAU;
    for (let i = 0; i < m; i++) {
      const back = id === 'coffee' || id === 'tier' ? 0.55 : id === 'pitto' ? 0.55 : id === 'scheff' ? 0.25 : 0.18;
      const t = i === 0 ? k.t : clamp(k.t - (i / m) * back - R() * 0.03, 0.2, 1),
        q = C.along(k.b.P, t),
        o_ = out(q),
        sw = mix(k.b.sw0, k.b.sw1, t);
      let d0;
      const side = i & 1 ? 1 : -1,
        az = ph + i * GOLD;
      if (Fm.kind === 'flat')
        d0 =
          i === 0
            ? k.d
            : id === 'tier'
              ? i < 3
                ? C.rotateAxis(k.d, UP, side * RL.range(0.8, 1.4))
                : dirAE(atan2(k.d[2], k.d[0]) + side * RL.range(0.9, 2.0), 0)
              : C.rotateAxis(k.d, UP, side * mix(0.7, 1.3, RL()));
      else if (Fm.kind === 'hand') d0 = dirAE(az, i === 0 ? 1.2 : mix(0.3, 0.95, 1 - i / m) + steep * 0.5);
      else if (Fm.kind === 'tuft') d0 = i === 0 ? k.d : NRM(madd(k.d, dirAE(az, 0), 0.9 + steep * 0.5));
      else d0 = i === 0 ? k.d : NRM(madd(add(k.d, o_), dirAE(az, RL.range(-0.5, 0.5)), 1.0));
      if (Fm.kind === 'flat')
        d0 = NRM([d0[0] + 1e-3, clamp(d0[1], -0.3, id === 'tier' ? 0.2 : 0.6) + steep * 0.4, d0[2]]);
      let d = d0,
        bs = -1e9;
      for (let j = 0; j < 5; j++) {
        let e = j ? jit(RL, d0, 0.2 * c.shag + 0.1 + (j > 2 ? 0.4 : 0)) : d0;
        if (j && Fm.kind === 'flat') e = NRM([e[0], clamp(e[1], -0.35, id === 'tier' ? 0.25 : 0.7), e[2]]);
        const E = madd(q, e, reach * 0.7);
        if (!ok(E)) continue;
        const s = G.merit(E[0], E[1], E[2]) + dot(e, d0) * 0.6;
        if (s > bs) {
          bs = s;
          d = e;
        }
      }
      if (bs === -1e9) {
        d = c.open ? null : NRM(madd(c.grad(...q), UP, 0.3));
        if (!d || !ok(madd(q, d, reach * 0.6))) continue;
      }
      const E = madd(q, d, reach * 0.6);
      k.ex = G.light(E[0], E[1], E[2]);
      G.disc(E[0], E[1], E[2], LL * 1.2, 0.6);
      const up = Fm.kind === 'flat' ? NRM(add(lightUp, scale(o_, mix(0.05, 0.45, c.I)))) : lightUp;
      spray(K, Fm, q, d, up, cnt, sw);
    }
  }
  for (const t of twigs) {
    B.bind(t.br.id);
    C.windOn(lw, c, false);
    const rr = Fm.cheap ? 0.002 : 0.0026 * max(0.8, sz);
    C.stem(lw, t.P, rr, rr * 0.45, twSeg, Fm.twig, t.a, t.b, {});
  }
  if (!leaves.length) {
    C.windOn(lw, c);
    for (let i = 0; i < 8; i++)
      C.leaf(lw, Fm.set.lv[2], cl[0].q, dirAE(i * GOLD, 0.5), UP, LL * 0.6, LL * 0.15, Fm.col, i / 8, 0.2, {});
    return;
  }
  let left = c.left(),
    tot = 0;
  for (const l of leaves) {
    l.wt = 0.7 + 0.6 * l.ex;
    tot += l.wt;
  }
  leaves.sort((a, b) => a.b.id - b.b.id);
  const o = { tr: clamp(Fm.tr + (1 - c.I) * 0.08, 0.4, 0.85), fold: Fm.fold, dsw: 0.03 };
  for (const l of leaves) {
    const share = (left * l.wt) / tot;
    tot -= l.wt;
    const t0 = lw.m.ni;
    if (B.cur !== l.b.id) B.bind(l.b.id);
    lw.phase = B.phase;
    lw.stiff = clamp(B.stiff + (RL() - 0.5) * 0.16);
    const a = clamp(l.age * 0.75 + (1 - l.ex) * 0.2),
      hs = C.health(c, RL, a * 0.85),
      col = C.withHealth(c.col(Fm.col, a, 0.15), hs),
      rnd = RL(),
      ao = mix(0.87, 1, l.ex),
      bend = Fm.bend * RL.range(0.7, 1.3) * (0.8 + a * 0.4) * (1 + c.stress * 0.5);
    const d = hs.kind === 2 ? NRM(madd(l.d, UP, -0.8)) : l.d,
      dmg = hs.kind === 2 ? 0.98 : hs.dmg;
    if (share > 56) {
      const st = madd(l.p, d, l.L * (l.st || 0.08));
      C.stem(lw, [l.p, madd(st, d, l.L * 0.03)], 0.0018, 0.0012, 3, Fm.twig, l.sw, l.sw + 0.01);
      const [rows, kk] = C.ladder(min(share - 6, 120), Fm.asp, 3);
      C.blade(lw, Fm.F, {
        sp: C.spine(st, d, l.up, l.L, bend, RL.gauss() * 0.12, RL.gauss() * 0.18, RL.gauss() * 0.35, 5),
        W: l.L * Fm.asp,
        L: l.L,
        rows,
        k: kk,
        col,
        mode: 1,
        dmg,
        age: a * 0.65,
        rnd,
        tr: o.tr,
        ao,
        sw0: l.sw + 0.01,
        sw1: l.sw + 0.04,
        fl: 0.6,
      });
    } else {
      o.st = l.st || 0.07;
      o.bend = bend;
      o.roll = RL.gauss() * 0.18 * c.shag;
      o.twist = RL.gauss() * 0.3;
      o.ao = ao;
      o.age = 0.1 + a * 0.6;
      o.dmg = dmg;
      o.col1 = [col[0] * 1.12, col[1] * 1.1, col[2] * 1.05];
      C.leaf(lw, loTpl(Fm, share + 0.8), l.p, d, l.up, l.L, l.L * Fm.asp, col, rnd, l.sw, o);
    }
    left -= (lw.m.ni - t0) / 3;
  }
}
const S_seed = (c) => ((c.S.seed * 40503) ^ 0x1234567) >>> 0;
