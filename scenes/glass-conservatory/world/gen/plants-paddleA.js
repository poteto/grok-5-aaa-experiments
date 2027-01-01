import {
  add,
  sub,
  madd,
  dot,
  cross,
  norm,
  mix3,
  clamp,
  mix,
  ss,
  noise,
  UP,
  TAU,
  GOLD,
  resample,
  dist,
  makeRng,
} from './plants-flora.js';
import { costOf } from './plants-cat.js';
import {
  context,
  Em,
  patch,
  elastica,
  lift,
  Spine,
  occupy,
  merit,
  stalk,
  pipe,
  clasp,
  chroma,
  paddle,
  cigar,
  g1,
  hz,
  angDiff,
  leafCol,
} from './plants-paddleA-core.js';
import { lyrata } from './plants-paddleA-lyrata.js';

function organRod(o) {
  const n = 20,
    k0 = new Float64Array(n),
    K = new Float64Array(n),
    W = new Float64Array(n);
  let ws = 0,
    ks = 0;
  const reach = o.t0 + (o.reach ?? 0.3) * (1 - o.t0);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    k0[i] = Math.sin(Math.PI * clamp(t / reach) * 0.85 + 0.3) * (1 - ss(reach * 0.6, reach, t));
    ks += k0[i];
  }
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n,
      v = clamp((t - o.t0) / (1 - o.t0)),
      bl = ss(o.t0 - 0.08, o.t0 + 0.12, t),
      u = clamp(t / o.t0);
    k0[i] = (o.open * k0[i]) / ks + ((o.arch * bl) / ((1 - o.t0) * n)) * (0.7 + 0.6 * v);
    K[i] = mix(o.kP * mix(1.5, 1, u), o.kB * mix(1, o.tipK, v ** 0.8), bl);
    W[i] = mix(0.5, 0.3 + 1.2 * o.shape(v), bl);
    if (o.knee) {
      const kn = Math.exp(-(((t - o.knee) / 0.07) ** 2));
      k0[i] -= o.kneeA * kn * 0.42;
      K[i] *= 1 - 0.55 * kn;
    }
    ws += W[i];
  }
  for (let i = 0; i < n; i++) W[i] *= o.g / ws;
  return elastica(o.el0, k0, K, W);
}

function settle(C, spec, cands, skip = 0) {
  let best = null,
    bs = 1e9,
    th = organRod(spec),
    lastE = 0;
  const cx = C.p[0] + C.off[0],
    cz = C.p[2] + C.off[1],
    RK = C.r * spec.rk,
    topY = C.p[1] + C.H * 1.04;
  for (let c = 0; c < cands.length; c++) {
    const q = cands[c];
    const de = q.de || 0;
    if (Math.abs(de - lastE) > 0.12) {
      th = organRod({ ...spec, el0: clamp(spec.el0 + de, 0.2, 1.52) });
      lastE = de;
    }
    let X = 0,
      Y = 0,
      mx = 0,
      my = 0;
    for (let i = 0; i < th.length; i++) {
      X += Math.cos(th[i]);
      Y += Math.sin(th[i]);
      if (X > mx) mx = X;
      if (Y > my) my = Y;
    }
    const ca = Math.cos(q.az),
      sa = Math.sin(q.az),
      ox = spec.p[0] - cx,
      oz = spec.p[2] - cz,
      bq = ox * ca + oz * sa,
      room = -bq + Math.sqrt(Math.max(0, bq * bq - (ox * ox + oz * oz) + RK * RK));
    let s = q.s || 1;
    const reachX = (mx / th.length) * spec.L,
      reachY = (my / th.length) * spec.L;
    s = Math.max(
      Math.min(s, spec.smin ?? 0.72),
      Math.min(s, room / Math.max(1e-3, reachX), (topY - spec.p[1]) / Math.max(1e-3, reachY)),
    );
    const L = spec.L * s;
    const pts = lift(spec.p, q.az, th, L, spec.yaw);
    const W = spec.W * s * (1 + (1 - s) * 0.4);
    const wf = (v) => W * spec.shape(v);
    const r = merit(C, pts, spec.t0, wf, skip, spec.pad ?? 0.6, -sa, ca);
    let out = 0,
      top = 0;
    for (let i = 2; i < pts.length; i += 2) {
      const p = pts[i],
        d = Math.sqrt((p[0] - cx) ** 2 + (p[2] - cz) ** 2);
      out = Math.max(out, d - RK);
      top = Math.max(top, p[1] - topY - 0.02 * C.H);
    }
    const val = (1 - s) * 0.8 + (r.env * 10) / L + r.hit * spec.hitK + (out / L) * 6 + (top / L) * 4 + (q.cost || 0);
    if (val < bs) {
      bs = val;
      best = { pts, az: q.az, L, W, val, env: r.env, hit: r.hit, wf, out };
    }
    if (c >= (spec.few ?? 4) && best.env <= 1e-6 && best.out < 0.06 * L && best.val < (spec.few ? 2 : 1.3)) break;
    if (r.env <= 1e-6 && r.hit < (spec.tol ?? 0.35) && out < 0.03 * L && top < 0.04 * L) break;
  }
  return best;
}

function makeCands(C, az, rng) {
  const c = [{ az, cost: 0 }];
  const sg = rng.sign();
  const toFree = C.awayK > 0.15;
  for (let i = 1; i < 9; i++) {
    const k = Math.ceil(i / 2),
      dir = i & 1 ? sg : -sg;
    let a = az + dir * k * 0.28;
    if (toFree && i % 3 === 0) a = az + angDiff(C.away, az) * Math.min(1, 0.3 + i * 0.1) + g1(rng) * 0.4;
    c.push({ az: a, de: (i % 4 < 2 ? 0.05 : -0.05) * Math.min(2, k), s: 1 - 0.015 * i, cost: 0.08 * i });
  }
  if (toFree || C.f0 < C.r * 1.3)
    for (let i = 0; i < 8; i++)
      c.push({
        az: (toFree ? C.away : az) + (i - 3.5) * 0.35 + g1(rng) * 0.1,
        de: 0.15 + 0.05 * i * (i < 6 ? 1 : 0),
        s: 0.85 - 0.04 * (i % 5),
        cost: 0.5,
      });
  return c;
}

function budgeter(C, items) {
  let W = items.reduce((a, b) => a + b.wt, 0);
  const cap = C.cap;
  return (it) => {
    const left = cap - C.B.tris,
      t = (left * it.wt) / W;
    W -= it.wt;
    return Math.max(0, t) * 0.98;
  };
}

function limit(C, stems, per, low = per) {
  while (stems.length > 2 && C.cap < 6.3 * low * stems.length) stems.pop();
  const tot = stems.reduce((a, s) => a + s.n, 0),
    mx = C.cap / per;
  if (tot <= mx) return 1;
  const want = Math.max(mx, Math.min(tot, 8));
  stems.forEach(
    (s, i) => (s.n = Math.max(i ? 3 : Math.min(s.n, 7), Math.round(s.n * (want / tot) ** (i ? 1.3 : 0.7)))),
  );
  return Math.min(1, stems.reduce((a, s) => a + s.n, 0) / tot);
}

const tab = (f) => {
  const T = Float64Array.from({ length: 129 }, (_, i) => f(i / 128));
  return (v) => {
    const x = (v < 0 ? 0 : v > 1 ? 1 : v) * 128,
      i = x >= 128 ? 127 : x | 0;
    return T[i] + (T[i + 1] - T[i]) * (x - i);
  };
};
const oblong = (b0, be, te, tp, w0, tp2 = 0.5) =>
  tab((v) => {
    const b = 1 - (1 - clamp(v / be)) ** b0,
      t = clamp((v - te) / (1 - te));
    return Math.max(
      0.03,
      (w0 + (1 - w0) * b) * Math.max(0, 1 - t ** tp) ** tp2 * (0.95 + 0.05 * Math.sin(Math.PI * v)),
    );
  });
const musaShape = oblong(2.6, 0.18, 0.66, 2.2, 0.1, 0.5),
  MUSA = [musaShape, oblong(2.2, 0.24, 0.62, 2, 0.08, 0.55), oblong(3, 0.15, 0.7, 2.2, 0.12, 0.45)];

function banana(B, S) {
  const C = context(B, S, (h, q) => costOf('banana', h, q)),
    R = C.rng,
    H = C.H;
  C.lim = C.cap;
  C.cap *= C.boost;
  const LM = new Em(B, B.leaf),
    BM = new Em(B, B.bark);
  const variety = R(),
    stout = mix(0.92, 1.1, variety);
  const base = mix3([0.042, 0.086, 0.022], [0.046, 0.088, 0.021], R());
  const stemG = [0.052, 0.078, 0.032],
    dry = [0.085, 0.066, 0.047];
  const srf = clamp(C.r / H / 0.5, 0.5, 1.5);
  const stems = [];
  const nSuck = clamp(
    Math.round(mix(1.8, 3.6, C.age) + g1(R) * 0.5 - (C.care > 0.8 ? 0.7 : 0) + (H > 3 ? 0.3 : 0)),
    2,
    4,
  );
  const mainR = 0.034 * stout * H * mix(1.05, 0.9, C.stress);
  const lean = [
    C.off[0] + C.L[0] * 0.12 * H * (1.3 - C.I) + g1(R) * 0.07 * H + Math.cos(C.away) * C.awayK * 0.12 * H,
    C.off[1] + C.L[2] * 0.12 * H * (1.3 - C.I) + g1(R) * 0.07 * H + Math.sin(C.away) * C.awayK * 0.12 * H,
  ];
  const stemF = mix(0.47, 0.53, C.age) + (1 - C.I) * 0.06;
  stems.push({
    p: C.p.slice(),
    H: H,
    k: 1,
    r: mainR,
    lean,
    n: clamp(
      Math.round(
        mix(12, 15, C.age) * mix(0.92, 1.06, C.I) * clamp(0.7 + 0.12 * C.h, 0.8, 1.05) -
          C.stress * 2 +
          g1(R) * 0.7 +
          (S.hero ? 1 : 0),
      ),
      10,
      16,
    ),
    main: true,
    id: 1,
  });
  let sa = R() * TAU;
  const clumpA = sa,
    expo = R() * TAU;
  const shift = R() < 0.5 ? 1 : -1;
  for (let i = 0; i < nSuck; i++) {
    for (let tr = 0; tr < 10; tr++) {
      sa += tr ? 2.0 + R() : [0, 1.3 + R() * 0.8, 3.6 + R() * 1.0, 1.4 + R()][i];
      let a = sa;
      if (C.awayK > 0.2) a += angDiff(C.away, a) * 0.4;
      const k = [mix(0.62, 0.8, R()), mix(0.4, 0.58, R()), mix(0.26, 0.46, R()), mix(0.22, 0.34, R())][i],
        hs = H * k,
        d = mainR * 1.4 + hs * 0.12 + R() * 0.06 * H;
      const x = C.p[0] + Math.cos(a) * d,
        z = C.p[2] + Math.sin(a) * d,
        y = C.ground(x, z);
      if (Math.abs(y - C.p[1]) > 0.12 * H || C.free(x, y + hs * 0.5, z) < hs * 0.08) continue;
      if (stems.some((s) => Math.hypot(s.p[0] - x, s.p[2] - z) < mainR + hs * 0.06)) continue;
      const out = hs * mix(0.1, 0.24, R());
      stems.push({
        p: [x, y, z],
        H: hs,
        k,
        r: hs * 0.037,
        lean: [Math.cos(a) * out + C.off[0] * 0.2 * k, Math.sin(a) * out + C.off[1] * 0.2 * k],
        n: clamp(Math.round(mix(4.5, 10, k) + g1(R) * 0.5 - C.stress), 4, 10),
        main: false,
        id: i + 2,
      });
      break;
    }
  }
  const organs = [];
  const kept = limit(C, stems, 260, 170),
    plump = mix(1.15, 1, kept);
  for (const s of stems) {
    const hs = s.H * (s.main ? stemF : 0.4);
    let lx = s.lean[0],
      lz = s.lean[1];
    const rs = R.fork(s.id);
    for (let t = 0; t < 8; t++) {
      const x = s.p[0] + lx,
        z = s.p[2] + lz;
      if (C.free(x, s.p[1] + hs, z) > s.r * 1.5 && C.free(s.p[0] + lx / 2, s.p[1] + hs / 2, s.p[2] + lz / 2) > s.r)
        break;
      const g = C.env.grad(x, s.p[1] + hs, z, C.free, 0.15);
      lx = lx * 0.6 + g[0] * 0.05 * s.H;
      lz = lz * 0.6 + g[2] * 0.05 * s.H;
    }
    {
      const ll = Math.hypot(lx, lz),
        mx = hs * (s.main ? 0.3 : 0.25) + 0.001;
      if (ll > mx) {
        lx *= mx / ll;
        lz *= mx / ll;
      }
    }
    const pts = [];
    const wx = g1(rs) * 0.025 * hs,
      wz = g1(rs) * 0.025 * hs;
    for (let i = 0; i <= 12; i++) {
      const t = i / 12,
        b = t * (1.25 - 0.25 * t),
        w = Math.sin(t * Math.PI);
      pts.push([
        s.p[0] + lx * b + wx * w,
        s.p[1] - Math.min(0.06, 0.04 * s.H) * (1 - t) + hs * t,
        s.p[2] + lz * b + wz * w,
      ]);
    }
    s.pts = pts;
    s.hs = hs;
    s.sp = new Spine(pts, 0.3);
    s.rad = (t) => s.r * (1.0 - 0.36 * t + 0.25 * Math.exp(-t * 9) - 0.3 * ss(0.8, 1, t));
    s.sw = (t) => (s.main ? 0.14 : 0.25) * Math.max(0, t) ** 1.5;
    s.node = C.node(s.main ? -1 : stems[0].node, 'stem', pts, { r: [s.rad(0), s.rad(1)] });
    C.cols.push({ a: pts[0], b: pts[12], r: s.r * 1.1, g: s.id });
  }
  for (const s of stems) {
    const rs = makeSub(R, s.id * 7);
    let az0 = rs() * TAU;
    const leafL =
      s.H *
      0.5 *
      clamp(0.6 + 0.4 * srf, 0.75, 1.15) *
      mix(1.06, 0.96, C.I) *
      (s.main ? 1 : 1.22) *
      Math.min(1, 0.75 + 1 / H);
    const unroll = rs() < 0.6,
      spin = g1(rs) * 0.1;
    for (let i = 0; i < s.n; i++) {
      const rank = i / Math.max(1, s.n - 1);
      const lr = rs.fork(i + 1);
      const age = clamp(0.04 + rank * mix(0.72, 0.95, C.age) + g1(lr) * 0.1);
      const att = mix(1.0, s.main ? 0.78 : 0.8, rank ** 1.1);
      let az = C.toward(
        az0 + shift * i * GOLD + 0.35 * Math.sin(2 * (az0 + shift * i * GOLD - clumpA)) + g1(lr) * 0.25,
        0.4 + 0.3 * (1 - C.I),
      );
      const flank = Math.cos(az - expo),
        pose = clamp(rank + (g1(lr) * 0.08 + 0.06 * flank) * ss(0, 0.3, rank)),
        limp = mix(0.85, 1.1, ss(1.5, 3.5, H) * 0.7 + 0.3 * C.age);
      const rad = s.rad(att),
        f = s.sp.at(att);
      const out = hz(az),
        flop = s.main && rank > 0.65 && lr() < 0.3 + C.stress * 0.4;
      const L =
        leafL *
        lr.range(0.85, 1.1) *
        (1 + 0.06 * Math.sin(az - clumpA + 1.3)) *
        mix(0.88, 1, ss(0, 0.25, rank)) *
        mix(1, 0.9, ss(0.7, 1, rank)) *
        mix(1, 0.9, C.stress);
      const pet = leafL * (0.3 + 0.06 * (1 - rank)) * lr.range(0.85, 1.15) * mix(1.15, 0.95, C.I);
      const W = plump * L * 0.188 * lr.range(0.92, 1.1) * mix(1.08, 0.96, C.I) * (s.main || s.k > 0.45 ? 1 : 1.08);
      const el0 = mix(1.45, 0.92, pose ** 0.8) + spin + g1(lr) * 0.06 - (flop ? 0.1 : 0);
      const ins = 0.3 + 0.3 * rank;
      const spec = {
        p: [f[0] + out[0] * rad * ins, f[1], f[2] + out[2] * rad * ins],
        t0: pet / (pet + L),
        L: pet + L,
        W,
        shape: musaShape,
        el0,
        reach: 0.18,
        open: -(mix(0.2, 0.6, pose ** 0.8) + 0.1 * (1 - C.I)) + g1(lr) * 0.08,
        arch: -mix(0.12, 0.4, pose) * lr.range(0.6, 1.4),
        kP: 3,
        kB: 1.7,
        tipK: 0.3,
        g:
          limp *
          mix(1.0, 3.0, pose ** 1.6) *
          (0.8 + 0.5 * lr()) *
          (1 + 0.3 * C.stress) *
          (s.main ? 1 : 0.8) *
          (flop ? 1.3 : 1),
        yaw: g1(lr) * 0.2 + 0.06 * shift,
        rk: s.main ? 1.05 : 1.02,
        hitK: 0.5,
        tol: 0.6,
      };
      if (flop) {
        spec.knee = spec.t0 + (1 - spec.t0) * lr.range(0.2, 0.55);
        spec.kneeA = lr.range(0.25, 0.45) * limp;
      }
      const pl = settle(C, spec, makeCands(C, az, lr), s.id);
      if (pl.env > 0.4 * pl.L && i > 5) continue;
      if (Math.abs(angDiff(pl.az, az)) > 0.01) {
        const o2 = hz(pl.az);
        const sh = [(o2[0] - out[0]) * rad * ins, 0, (o2[2] - out[2]) * rad * ins];
        pl.pts = pl.pts.map((p) => add(p, sh));
      }
      const sp = placeSpine(C, pl, spec.t0, lr, mix(0.2, 0.4, rank));
      occupy(C, sp, spec.t0, pl.wf, 6, 0, 0.4);
      const dmerit =
        age * (0.9 + 0.6 * rank + 0.2 * flank) + 0.3 * (1 - C.I) + 0.5 * C.stress + (pl.env > 0 ? 0.4 : 0) + lr() * 0.3;
      organs.push({
        flank,
        s,
        sp,
        pl,
        att,
        claspL: s.H * 0.06,
        claspW: 1.0,
        lay: 0.98 + 0.1 * rank,
        t0: spec.t0,
        age,
        rank,
        sw: s.sw(att),
        lr,
        wt: ((pl.L * pl.W) / (leafL * leafL * 0.18)) ** 0.7 * (s.main ? 1.5 : 0.3 + 1.1 * s.k),
        ds: dmerit,
        roll: unroll && i === 0 && s.main,
      });
    }
  }
  const sorted = [...organs].sort((a, b) => b.ds - a.ds),
    nd = Math.round(organs.length * clamp(0.05 + 0.25 * C.stress + 0.06 * (1 - C.care), 0, 0.35));
  sorted.forEach((o, i) => (o.hurt = i < nd ? 1 : 0));
  for (const s of stems) {
    B.bind(s.node);
    B.organ();
    LM.sync();
    BM.st = 0.5;
    musaStem(C, LM, BM, s, makeSub(null, (S.seed * 977 + s.id) | 0), {
      stemG,
      dry,
      budget: C.lim * (s.main ? 0.09 : 0.022),
    });
  }
  const cig = stems
    .filter((s) => s.main || (s.k > 0.5 && C.cap > 16000))
    .map((s) => ({ s, wt: 0.35 * s.k + 0.08, cig: true }));
  const deadRoll = R();
  const dead = C.care <= 0.3 && deadRoll < 0.3 + 0.3 * C.age + 0.3 * C.stress ? [{ wt: 0.4, dead: 0 }] : [];
  const frayed =
    C.cap > 7000 &&
    C.age + C.stress + 0.3 * (1 - C.care) > 0.75 &&
    sorted.find((o) => o.s.main && o.rank > 0.45 && o.rank < 0.9 && !o.roll);
  for (const o of organs) {
    o.wt *= 0.8 + 0.45 * o.rank;
    if (o === frayed) {
      o.fray = 1;
      o.wt *= 1.4;
    }
  }
  const alloc = budgeter(C, [...dead, ...cig, ...organs]);
  for (const d of dead) {
    const t = alloc(d);
    deadLeaf(C, LM, stems[0], makeSub(null, S.seed * 31 + d.dead + 5), t, musaShape, 0.22 * H);
  }
  for (const c of cig)
    emitCigar(
      C,
      LM,
      c.s,
      alloc(c),
      makeSub(null, S.seed * 57 + c.s.id),
      chroma(B, base, 0.1),
      c.s.H * (c.s.main ? 0.36 : 0.4),
    );
  for (const o of organs) {
    const tris = alloc(o),
      lr = o.lr;
    B.organ();
    LM.sync();
    const col =
      o.hurt && lr() < 0.4 ? mix3(chroma(B, base, o.age), [0.06, 0.08, 0.025], 0.2) : chroma(B, base, o.age, 0.1);
    const rnd = lr(),
      uneven = lr() < 0.5 ? 1 : -1,
      asym = 1 - uneven * lr.range(0.03, 0.12),
      phase = lr() * 40,
      lag = lr.range(0.02, 0.06);
    const grows = o.s.main ? 1 : o.s.k > 0.5 ? 0.7 : 0.3,
      wild = mix(1.3, 0.95, C.care) * mix(0.75, 1.2, C.age) * (1 + 0.3 * C.stress);
    const torn = lr() < 0.4 + 0.8 * o.rank,
      shred = torn && o.rank > 0.3 && lr() < 0.35 * wild ? lr.range(0.4, 0.8) : 0.15;
    const tears =
      o.rank < 0.12 || !torn
        ? 0
        : (2.2 + 6 * o.rank + 10 * shred) * wild * grows * (1 + 0.3 * o.flank) * lr.range(0.6, 1.4);
    const fold0 = mix(0.6, 0.34, o.rank) * (o.fray ? 0.4 : 1) + 0.1 * C.I + 0.1 * C.stress + g1(lr) * 0.07,
      curl0 = -mix(0.45, 0.75, o.rank) * lr.range(0.7, 1.3) - 0.15 * C.stress;
    const fA = [g1(lr) * 0.08, g1(lr) * 0.08],
      cA = [lr.range(0.7, 1.3), lr.range(0.7, 1.3)],
      peak = [g1(lr), g1(lr)],
      oph = lr() * TAU,
      lenK = o.pl.L * (1 - o.t0),
      shp = MUSA[(rnd * 3) | 0];
    const ribC = mix3(col, [0.08, 0.11, 0.05], 0.5),
      weak = lr() < 0.5 ? 1 : -1;
    emitPaddle(C, LM, o, tris, {
      wid: (v, sd) => {
        const vv = sd === uneven ? v - lag * (1 - v) ** 3 : v;
        if (vv < 0) return o.pl.W * shp(0);
        return (
          o.pl.W *
          (sd > 0 ? asym : 2 - asym) *
          shp(vv) *
          (1 + 0.03 * Math.sin(phase + v * 7 + sd * 2) + 0.04 * peak[sd > 0 ? 0 : 1] * (v - 0.5))
        );
      },
      wx: 1.16,
      gJ: 0.25,
      pleat: 0.1,
      fold: (v, sd) => fold0 * (1.3 - 0.6 * v) + fA[sd > 0 ? 0 : 1] + 0.08 * Math.sin(oph + v * 3.5 + sd * 1.7),
      curl: (v, sd) => curl0 * cA[sd > 0 ? 0 : 1] * (0.6 + 0.6 * v),
      G: mix(0.9, 2.2, o.rank) * (1 + 0.5 * C.stress),
      wave: 0.24,
      waves: 2.5,
      tears,
      weak,
      shred,
      fray: o.fray,
      d0: 0.62,
      tearK: 1.0 + 0.3 * C.stress,
      gap: clamp(0.014 / Math.max(0.7, lenK), 0.009, 0.015) * (tris < 900 ? 1.5 : 1),
      rolled: o.roll ? (v, sd) => (sd === uneven ? 0.25 + 0.6 * ss(0.1, 0.8, v) : 0.3 * ss(0.5, 1, v)) : null,
      col,
      rcol: ribC,
      stalkC: mix3(col, stemG, 0.6),
      ecol: [col[0] * 1.08, col[1] * 1.05, col[2]],
      age: o.age * 0.55,
      dmg: o.hurt ? lr.range(0.16, 0.24) : 0,
      tr: mix(0.85, 0.78, o.age),
      rnd,
      fl: 0.8,
      ribK: 0.085,
      deep: 1.15,
      sk: 0.11,
      flare: 1.2,
    });
  }
  perches(C);
}

const makeSub = (R, k) => (R ? R.fork(k) : makeRng((Math.imul(k | 0, 2654435761) ^ 0x2c1b3c6d) >>> 0));

function placeSpine(C, pl, t0, lr, amp) {
  const side = cross(UP, hz(pl.az));
  const toL = -dot(side, C.L);
  const roll = g1(lr) * amp + clamp(toL * 1.5, -1, 1) * 0.6,
    tw = g1(lr) * amp * 1.3;
  return new Spine(pl.pts, pl.az, roll, tw, t0);
}

function emitPaddle(C, E, o, tris, p) {
  const B = C.B,
    sp = o.sp,
    L = o.pl.L * (1 - o.t0),
    W = o.pl.W;
  const sw1 = Math.min(1, o.sw + 0.3 + 0.25 * clamp(o.pl.L / 1.8)),
    swr = (t) => mix(o.sw, sw1, Math.max(0, t) ** 1.2);
  const np = [],
    nw = [];
  const fr = new Float64Array(12);
  const own = o.own !== false;
  for (let i = 0; own && i <= 7; i++) {
    const t = i / 7;
    sp.at(t, fr);
    np.push([fr[0], fr[1], fr[2]]);
    nw.push(t < o.t0 ? W * 0.1 : p.wid((t - o.t0) / (1 - o.t0), 1));
  }
  const mid = Math.floor(sp.n * mix(o.t0, 1, 0.45));
  const id = o.own === false ? B.bind(o.s.node) : C.node(o.s.node, 'leaf', np, { up: sp.N[mid].slice(), w: nw });
  const tot = Math.max(36, tris);
  const rr = W * p.ribK;
  const det = tot > 2200 ? 1 : tot > 900 ? 0.5 : tot > 380 || (p.deep > 1.2 && tot > 220) ? 0.3 : 0.1,
    per = det > 0.6 ? 20 : det > 0.4 ? 12 : det > 0.2 ? 8 : 6,
    nv = clamp(Math.round((tot * p.sk) / per), tot < 100 ? 3 : 5, 20),
    kend = mix(o.t0, 1, det < 0.2 ? 0.45 : det < 0.4 ? 0.6 : 0.9),
    flare = p.flare || 1.1;
  E.mat(0, 0, 0.4, p.rnd, 0.2);
  const sc = p.stalkC,
    fc = p.footC || sc;
  let cl = 0;
  if (det > 0.4) {
    E.c = fc;
    E.ao = 0.9;
    E.fl = 0;
    const cd = Math.min(o.att * 0.95, o.claspL / o.s.hs);
    if (cd * o.s.hs > rr * 2)
      cl = clasp(
        E,
        o.s.sp,
        sp,
        o.att,
        hz(o.pl.az),
        cd,
        Math.min(o.t0 * 0.5, (rr * 5) / o.pl.L),
        o.s.rad,
        o.claspW,
        rr,
        det > 0.6 ? 6 : 3,
        det > 0.6 ? 4 : 2,
        o.lay,
        o.s.sw,
      );
  }
  const used =
    cl +
    stalk(
      E,
      sp,
      -0.02,
      kend,
      nv,
      det,
      (t) =>
        rr *
        mix(
          mix(flare, 1, clamp(t / o.t0 / 0.6)),
          mix(p.deep > 1.2 ? 0.6 : 0.7, 0.12, clamp((t - o.t0) / (kend - o.t0)) ** 0.8),
          ss(o.t0, o.t0 + 0.05, t),
        ),
      (t) => {
        E.c = mix3(p.footC ? mix3(fc, sc, ss(0, o.t0 * 0.6, t)) : sc, p.rcol, ss(o.t0 * 0.6, o.t0 * 1.3, t));
        E.sw = swr(t);
        E.fl = 0.4 * clamp((t - o.t0) / (1 - o.t0));
        E.ao = mix(0.88, 0.98, clamp(t * 4));
      },
      -0.45,
      p.deep || 1,
      o.t0,
      p.deep > 1.2 ? 0.6 : 0.45,
      p.lip && det > 0.4 ? (t) => p.lip * (1 - ss(o.t0 * 0.2, o.t0 * 0.8, t)) : null,
    );
  p.sp = sp;
  p.t0 = o.t0;
  p.L = L;
  p.W = W;
  p.rng = o.lr;
  p.tris = Math.max(40, tot - used);
  p.sw0 = swr(o.t0);
  p.sw1 = sw1;
  paddle(C, E, p);
  {
    let bi = mid,
      bf = 9;
    for (let i = Math.ceil(sp.n * o.t0); i < sp.n - 3; i++) {
      const f = Math.abs(sp.T[i][1]) + (1 - sp.N[i][1]) * 0.3;
      if (f < bf) {
        bf = f;
        bi = i;
      }
    }
    (C.pc || (C.pc = [])).push({
      sc: bf + (o.s.main ? 0 : 1) + Math.abs(o.rank - 0.55) * 0.5,
      id,
      p: madd(sp.P[bi], sp.N[bi], 0.004),
      up: sp.N[bi],
      r: Math.min(0.08, W * 0.3),
      sw: swr(bi / sp.n),
    });
  }
}
function perches(C) {
  const used = [];
  for (const c of (C.pc || []).sort((a, b) => a.sc - b.sc)) {
    if (used.some((u) => dist(u, c.p) < 0.2 * C.h)) continue;
    used.push(c.p);
    C.B.bind(c.id);
    C.perch1(c.p, c.up, c.r, c.sw);
    if (used.length >= 2 + (C.hero ? 1 : 0)) break;
  }
}

function musaStem(C, E, BM, s, r, o) {
  const sp = s.sp,
    bud = o.budget,
    seg = clamp(Math.round(Math.sqrt(bud / 12)), 5, 14),
    nr = clamp(Math.round((bud * 0.3) / (2 * seg)), 3, 14);
  const fr = new Float64Array(12);
  const ph = r() * 60,
    wild = clamp(C.wild * 0.5 + C.age * 0.4);
  const P = resample(s.pts, nr);
  P.push(s.sp.at(1.06).slice(0, 3));
  const last = Array.from(P[nr + 1]);
  P[nr + 1] = last;
  BM.ex = [3, 0, 0.15, r()];
  BM.ao = 0.9;
  pipe(
    BM,
    P,
    seg,
    (t, i) => (i > nr ? s.rad(1) * 0.3 : s.rad((t * (nr + 1)) / nr) * 0.86),
    (t) => {
      BM.c = mix3([0.07, 0.062, 0.045], o.stemG, ss(0.2, 0.9, t));
      BM.sw = s.sw(t);
    },
  );
  const nS = clamp(Math.round(bud / 320), s.main ? 3 : 2, s.main ? 7 : 3);
  const per = (bud * 0.5) / nS,
    nu = clamp(Math.round(Math.sqrt(per / 2) * 0.9), 3, 10),
    nv = clamp(Math.round(per / (2 * nu)), 3, 16);
  const az0 = r() * TAU;
  const pos = (t, a, k, add_ = 0) => {
    sp.at(t, fr);
    const rr = s.rad(clamp(t)) * k + add_,
      c = Math.cos(a) * rr,
      d = Math.sin(a) * rr;
    return [fr[0] + fr[6] * c + fr[9] * d, fr[1] + fr[7] * c + fr[10] * d, fr[2] + fr[8] * c + fr[11] * d];
  };
  for (let i = 0; i < nS; i++) {
    const lay = nS > 1 ? i / (nS - 1) : 0.5;
    const a0 = az0 + i * GOLD,
      top = mix(0.97, 0.5, lay) * r.range(0.93, 1.05),
      wrap = mix(4.6, 3.4, lay),
      k = 0.9 + 0.12 * lay + 0.004 * i,
      dryK = clamp((lay - 0.3) * wild * 0.9),
      rnd = r();
    E.mat(3, 0, 0.5 + 0.3 * lay, rnd, 0.1);
    patch(E, nu, nv, (a, b) => {
      const u = (a / nu) * 2 - 1,
        v = b / nv,
        au = Math.abs(u);
      const t = v * (top - 0.16 * au ** 1.5);
      const wid = wrap / 2,
        kk = k + 0.04 * au * au * v + 0.03 * ss(0.8, 1, v) - 0.05 * (1 - ss(0, 0.1, v));
      const ang = a0 + u * wid + 0.15 * Math.sin(v * 3 + ph);
      const bl = noise(ph + ang * 2.2, (t * s.hs * 5) / Math.max(0.6, s.H / 2.5), 21),
        edge = Math.max(ss(0.7, 1, au), ss(0.85, 1, v));
      let c = mix3(stemC(o.stemG, lay), [0.055, 0.042, 0.03], ss(0.5, 0.8, bl) * 0.7);
      c = mix3(
        c,
        o.dry,
        clamp(
          dryK * (0.4 + 0.6 * ss(0.5, 1, v)) +
            edge * 0.4 * (0.2 + wild) +
            (1 - ss(0, 0.25, t)) * 0.4 * wild +
            (bl - 0.5) * 0.6 * dryK,
        ),
      );
      E.c = leafCol(c, 0.92 + 0.14 * r01(ang, t, ph));
      E.sw = s.sw(t);
      E.fl = 0;
      E.ao = mix(0.88, 1, au * 0.5 + v * 0.5);
      return [...pos(t, ang, kk), 0.62 + (0.3 * a) / nu, 0.2 + 0.6 * v];
    });
  }
  const nP = Math.round((s.main ? 6 : 1) * wild * clamp(bud / 2000, 0.4, 1.3)),
    pseg = clamp(Math.round((bud * 0.15) / Math.max(1, nP) / 4), 4, 10);
  for (let i = 0; i < nP; i++) {
    const a0 = r() * TAU,
      t0 = r.range(0.2, 0.8),
      L = Math.min(t0, r.range(0.12, 0.28)),
      w = r.range(0.12, 0.3),
      out = r.range(0.15, 0.6),
      twist = g1(r) * 0.4,
      cc = leafCol(o.dry, r.range(0.75, 1.1));
    E.mat(0, 0.98, 1, r(), 0.2);
    E.ao = 0.95;
    E.fl = 0;
    patch(
      E,
      2,
      pseg,
      (a, b) => {
        const u = a - 1,
          v = b / pseg,
          t = t0 - v * L,
          ww = w * (1 - 0.85 * v) * (0.8 + 0.3 * Math.sin(v * 9 + a0));
        E.sw = s.sw(t);
        E.c = leafCol(cc, (a === 1 ? 0.8 : 1.1) * (1.1 - 0.3 * v));
        return [
          ...pos(
            t,
            a0 + u * ww + twist * v * v,
            1.03,
            s.r * (out * v * v * 0.8 + (a === 1 ? 0.08 : 0) * v - (b ? 0 : 0.1)),
          ),
          0.62 + 0.1 * a,
          0.3 + 0.4 * v,
        ];
      },
      true,
    );
  }
}
const stemC = (c, l) => leafCol(c, 1.1 - 0.2 * l);
const r01 = (a, t, ph) => noise(a * 9 + ph, t * 3, 4);

function emitCigar(C, E, s, tris, r, col, L) {
  const B = C.B;
  B.organ();
  E.sync();
  const n = s.pts.length - 1,
    top = s.pts[n],
    T = norm(sub(top, s.pts[n - 2]));
  let az = Math.atan2(T[2], T[0]) + g1(r) * 0.8,
    el = 1.52 - r() * 0.06;
  L *= r.range(0.75, 1.05);
  for (
    let k = 0;
    k < 6 &&
    C.free(
      top[0] + Math.cos(az) * L * Math.cos(el),
      top[1] + L * Math.sin(el),
      top[2] + Math.sin(az) * L * Math.cos(el),
    ) <
      0.02 * C.h;
    k++
  ) {
    L *= 0.85;
    az = C.away;
    el -= 0.12;
  }
  const p0 = madd(top, T, -s.r * 0.5),
    th = Float64Array.from({ length: 8 }, (_, i) => el - 0.012 * i),
    sp = new Spine(lift(p0, az, th, L), az);
  const sw0 = s.sw(1);
  C.node(s.node, 'leaf', [sp.P[0], sp.P[4], sp.P[8]], { up: sp.N[4], w: [0.01, L * 0.03, 0.005] });
  const nu = clamp(Math.round(Math.sqrt(tris / 2)), 6, 22),
    nv = clamp(Math.round(tris / (2 * nu)), 4, 16);
  cigar(C, E, {
    sp,
    L,
    R: L * 0.03 + s.r * 0.1,
    nu,
    nv,
    open: r.range(0.2, 0.9),
    col,
    ecol: [col[0] * 1.08, col[1] * 1.08, col[2] * 1.05],
    rnd: r(),
    sw0,
    sw1: sw0 + 0.2,
  });
}

function deadLeaf(C, E, s, r, tris, shape, L) {
  const B = C.B,
    att = 0.7,
    span = Math.min(att * 0.8, L / s.hs);
  let az = r() * TAU;
  B.bind(s.node);
  B.organ();
  E.sync();
  let pts,
    A = az,
    best = 1e9;
  const n = 16;
  for (let k = 0; k < 6; k++) {
    const a = az + k * 1.1,
      o = hz(a),
      P = [];
    for (let i = 0; i <= n; i++) {
      const v = i / n,
        t = att - span * Math.max(0, v - 0.04) + (i === 1 ? span * 0.01 : 0),
        f = s.sp.at(t),
        d = s.rad(t) * (i === 0 ? 0.6 : 1.1 + 0.7 * Math.exp(-v * 5) + 0.35 + 0.15 * Math.sin(v * 9));
      P.push([f[0] + o[0] * d, f[1] + (i === 1 ? 0.004 : 0), f[2] + o[2] * d]);
    }
    const sc = merit(C, P, 0.3, () => span * s.hs * 0.1, s.id, 0.6),
      val = sc.env * 5 + sc.hit;
    if (val < best) {
      best = val;
      pts = P;
      A = a;
    }
    if (val < 0.2) break;
  }
  const sp = new Spine(pts, A, g1(r) * 0.25, g1(r) * 0.4, 0.15),
    len2 = span * s.hs,
    W = len2 * 0.15,
    ph = r() * 30,
    v0 = r.range(0.9, 1.15),
    col = [0.058 * v0, 0.045 * v0, 0.033 * v0],
    sw = s.sw(att);
  E.mat(0, 0.98, 1, r(), 0.2);
  E.c = col;
  E.fl = 0;
  E.ao = 0.95;
  const nv = clamp(Math.round(tris / 60), 5, 14);
  const used = stalk(
    E,
    sp,
    0,
    0.95,
    nv,
    0.4,
    (t) => W * 0.09 * (1 - 0.8 * t),
    (t) => {
      E.sw = sw;
    },
  );
  paddle(C, E, {
    sp,
    t0: 0.14,
    L: len2 * 0.86,
    W,
    rng: r,
    tris: Math.max(40, tris - used),
    wid: (v, sd) => W * shape(v) * (0.8 + 0.25 * noise(ph + v * 5, sd * 3, 2)),
    fold: (v) => -0.3 + 0.2 * v,
    curl: (v) => -0.8 - 0.5 * v,
    G: 2,
    wave: 0.4,
    waves: 4,
    tears: 8,
    shred: 0.6,
    d0: 0.65,
    tearK: 0.9,
    gap: 0.012,
    cut: 0.3,
    col,
    ecol: leafCol(col, 1.15),
    rcol: col,
    dmg: 0.98,
    age: 1,
    tr: 0.25,
    rnd: r(),
    sw0: sw,
    sw1: sw + 0.05,
    fl: 0.3,
    floor: s.p[1] + 0.01,
  });
}

const strelShape = oblong(2.4, 0.18, 0.68, 2.2, 0.12, 0.5),
  regShape = oblong(1.8, 0.3, 0.6, 2, 0.08);

function strelitzia(B, S) {
  const C = context(B, S, (h, q) => costOf('strelitzia', h, q)),
    R = C.rng,
    H = C.H,
    LM = new Em(B, B.leaf),
    BM = new Em(B, B.bark);
  C.lim = C.cap;
  C.cap *= C.boost;
  const big = ss(1.3, 2.6, C.h),
    shape = tab((v) => mix(regShape(v), strelShape(v), big));
  const base = mix3([0.034, 0.07, 0.038], [0.041, 0.077, 0.03], big),
    stemG = mix3([0.05, 0.078, 0.045], [0.068, 0.092, 0.04], big),
    dry = [0.085, 0.066, 0.05];
  let yaw = C.side > 0.15 ? C.laz + Math.PI / 2 + g1(R) * 0.7 : R() * TAU;
  R();
  if (C.awayK > 0.25 && C.f0 < C.r * 1.2) {
    const wall = C.away + Math.PI / 2;
    let best = yaw,
      bf = -1e9;
    for (let k = 0; k < 8; k++) {
      const a = wall + (k * Math.PI) / 8;
      let f = 0;
      for (const d of [-0.8, -0.4, 0.4, 0.8])
        f += Math.min(
          0.5,
          C.free(
            C.p[0] + C.off[0] * 0.5 + Math.cos(a) * d * C.r,
            C.p[1] + 0.7 * H,
            C.p[2] + C.off[1] * 0.5 + Math.sin(a) * d * C.r,
          ),
        );
      f -= 0.05 * Math.min(k, 8 - k);
      if (f > bf) {
        bf = f;
        best = a;
      }
    }
    yaw = best;
  }
  const nSt = clamp(Math.round(mix(3.2, 4, C.age) - 1.0 * big + g1(R) * 0.3), 2, 4);
  const stems = [],
    TIER = [1, 0.8, 0.6, 0.45, 0.4],
    flankA = R.sign();
  const spreadK = clamp(C.r / H / 0.4, 0.6, 1.5);
  for (let i = 0, tr = 0; stems.length < nSt && tr < 16; tr++) {
    const main = i === 0,
      k = main ? 1 : TIER[i] + g1(R) * 0.03,
      hs = H * k,
      a = yaw + flankA * (Math.PI / 2 - 0.5 + (i - 1) * 2.4) + g1(R) * 0.3 + (tr - i) * 1.1;
    const d = main ? 0 : H * (0.09 + 0.05 * big + 0.02 * i + 0.03 * R()) * clamp(spreadK, 0.7, 1.2),
      x = C.p[0] + Math.cos(a) * d,
      z = C.p[2] + Math.sin(a) * d,
      y = main ? C.p[1] : C.ground(x, z);
    if (
      !main &&
      (Math.abs(y - C.p[1]) > 0.1 * H ||
        C.free(x, y + 0.4 * hs, z) < 0.12 * hs ||
        stems.some((o) => Math.hypot(o.p[0] - x, o.p[2] - z) < o.r * 1.5 + 0.02 * H))
    )
      continue;
    const trunk =
      hs *
      mix(0.07, 0.32, big) *
      (main ? 1 : mix(1, 0.9, big)) *
      mix(0.8, 1.1, C.age) *
      (main ? 1 : mix(0.45, 0.85, R())) *
      mix(1.12, 1, C.I);
    const rad = (0.013 + 0.01 * big * mix(0.8, 1.15, C.age)) * (main ? H : hs * 1.1);
    let lx = C.off[0] * k + C.L[0] * 0.1 * hs + (main ? g1(R) * 0.03 * hs : Math.cos(a) * 0.25 * hs),
      lz = C.off[1] * k + C.L[2] * 0.1 * hs + (main ? g1(R) * 0.03 * hs : Math.sin(a) * 0.25 * hs);
    const lf = clamp(trunk / (0.5 * hs), 0.3, 1);
    let tx = lx * lf,
      tz = lz * lf;
    for (let t = 0; t < 6 && C.free(x + tx, y + trunk, z + tz) < rad * 2; t++) {
      const g = C.env.grad(x + tx, y + trunk, z + tz, C.free, 0.15);
      tx = tx * 0.5 + g[0] * 0.04 * hs;
      tz = tz * 0.5 + g[2] * 0.04 * hs;
    }
    {
      const ll = Math.hypot(tx, tz),
        mx = trunk * 0.2 + 0.001;
      if (ll > mx) {
        tx *= mx / ll;
        tz *= mx / ll;
      }
    }
    const pts = [];
    const wb = g1(R) * 0.02 * hs;
    for (let j = 0; j <= 8; j++) {
      const t = j / 8,
        b = t * (1.4 - 0.4 * t);
      pts.push([x + tx * b + wb * Math.sin(t * 3.1), y - 0.04 * (1 - t) + trunk * t, z + tz * b]);
    }
    const fy = main ? yaw : a + Math.PI / 2 + (i % 2 ? 1 : -1) * R.range(0.1, 0.6);
    const s = {
      p: [x, y, z],
      H: hs,
      k,
      r: rad,
      hs: trunk,
      pts,
      sp: new Spine(pts, fy),
      yaw: fy,
      main,
      id: i + 1,
      rad: (t) =>
        rad * (1.15 - 0.15 * t + 0.2 * Math.exp(-t * 10) - 0.55 * ss(1 - Math.min(0.6, (hs * 0.15) / trunk), 1, t)),
      sw: (t) => 0.15 * clamp(t) ** 1.5 * (0.4 + big),
    };
    s.out = a;
    s.node = C.node(main ? -1 : stems[0].node, 'stem', pts, { r: [s.rad(0), s.rad(1)] });
    if (trunk > 0.3) C.cols.push({ a: pts[0], b: pts[8], r: rad, g: s.id });
    s.n = clamp(
      Math.round(
        (main ? mix(12, 16, C.age) * mix(0.9, 1.1, big) : mix(5, 11, k)) * mix(0.95, 1.05, C.I) -
          C.stress * 2 +
          g1(R) * 0.6,
      ),
      5,
      18,
    );
    stems.push(s);
    i++;
  }
  const organs = [];
  const plump = mix(1.15, 1, limit(C, stems, 180 * mix(0.8, 1.15, big), 115));
  for (const s of stems) {
    const rs = makeSub(R, 40 + s.id);
    const avail = s.H - s.hs + 0.02;
    const tot0 = avail * 1.07,
      hand = rs.sign();
    for (let i = 0; i < s.n; i++) {
      const rank = i / (s.n - 1),
        lr = rs.fork(i + 3),
        sg = (i % 2 ? 1 : -1) * hand;
      let az = s.yaw + (sg > 0 ? 0 : Math.PI) + g1(lr) * mix(0.1, 0.04, big);
      let inward = 0;
      if (!s.main) {
        az += angDiff(s.out, az) * 0.12 * rank;
        inward = Math.max(0, -Math.cos(az - s.out)) * rank;
      }
      const age = clamp(0.1 + rank * mix(0.6, 0.85, C.age));
      const crownL = Math.min(s.hs * 0.75, s.H * 0.2 + 0.03),
        att = clamp(1 - (rank * crownL) / s.hs, 0.05, 1);
      const f = s.sp.at(att),
        o = hz(az),
        rr = s.rad(att);
      const tot =
        (tot0 + rank * crownL * 0.6) *
        (1 - 0.25 * inward) *
        mix(lr.range(0.97, 1.04), lr.range(0.9, 1.06), ss(0.1, 0.7, rank)) *
        mix(1, 0.9, rank ** 1.5) *
        mix(1, 0.93, C.stress);
      const Lmax = (0.28 + 0.27 * Math.min(C.h, 3.6)) * mix(0.65, 1, s.k);
      const pf = clamp(
          Math.max(
            mix(0.52, 0.45, big) + 0.05 * (1 - C.I) + lr.range(-0.04, 0.04) - 0.03 * rank,
            1 - (Lmax * lr.range(0.92, 1.08)) / tot,
          ),
          0.35,
          0.62,
        ),
        L = tot * (1 - pf);
      const W = L * mix(0.175, 0.21, big) * mix(1.06, 0.98, C.I) * lr.range(0.94, 1.06) * plump;
      const fan =
        mix(0.05, mix(0.62, 0.95, big) * (s.main ? 1 : 0.85) * clamp(spreadK, 0.7, 1.2), rank ** 0.9) *
          (1 - 0.35 * inward) +
        g1(lr) * 0.03;
      const off = rr * (0.4 + 0.5 * rank),
        cross0 = ((i >> 1) % 2 ? 1 : -1) * rr * 0.25;
      const spec = {
        p: [f[0] + o[0] * off - o[2] * cross0, f[1], f[2] + o[2] * off + o[0] * cross0],
        t0: pf,
        L: tot,
        W,
        shape,
        el0: 1.55 - fan * 0.8,
        open: -fan * 0.22,
        reach: 0,
        arch: -0.04 - 0.1 * rank,
        kP: 3,
        kB: 1.6,
        tipK: 0.4,
        g: mix(0.6, 2.2, rank) * lr.range(0.8, 1.25) * (1 + 0.5 * C.stress),
        yaw: g1(lr) * 0.08,
        rk: 1.08,
        hitK: 0.2,
        pad: 0.45,
        few: 2,
        tol: 1.5,
        smin: s.main ? 0.75 : 0.6,
      };
      const c = [{ az }];
      for (let q = 1; q < (C.awayK > 0.15 ? 8 : 6); q++) {
        const sg2 = q % 2 ? 1 : -1;
        c.push({ az: az + sg2 * 0.05 * q, de: 0.03 * q, s: 1 - 0.03 * q, cost: 0.1 * q });
      }
      if (C.awayK > 0.15)
        for (let q = 0; q < 4; q++)
          c.push({ az: az + angDiff(C.away, az) * (0.3 + 0.2 * q), de: 0.3, s: 0.8, cost: 0.5 });
      const pl = settle(C, spec, c, s.id);
      if (pl.env > 0.4 * pl.L && i > 5) continue;
      const sideV = cross(UP, hz(pl.az)),
        toL = -dot(sideV, C.L);
      const rs1 = Math.abs(toL) > 0.12 ? Math.sign(toL) : hand;
      const rollA = rs1 * mix(1.0, 0.55, rank) * mix(0.7, 1, big) * (i % 4 < 2 ? 1 : 0.75) + g1(lr) * 0.2;
      const sp = new Spine(pl.pts, pl.az, rollA * 0.5, rollA * 0.5 + g1(lr) * 0.15, pf, 0.6);
      occupy(C, sp, pf, pl.wf, 4, 0, 0.3);
      organs.push({
        s,
        sp,
        pl,
        att,
        claspL: s.H * 0.08,
        claspW: 1.5,
        lay: 1.04 + 0.15 * rank,
        t0: pf,
        age,
        rank,
        sw: s.sw(att),
        lr,
        wt: s.k ** 1.2 * (0.8 + 0.5 * rank),
        ds: age + 0.4 * C.stress + 0.2 * (1 - C.I) + lr() * 0.4 + (s.main ? 0.1 : 0),
        roll: s.main && i === 0,
      });
    }
  }
  const sorted = [...organs].sort((a, b) => b.ds - a.ds),
    nd = Math.round(organs.length * clamp(0.07 + 0.3 * C.stress + 0.08 * (1 - C.care), 0, 0.4));
  sorted.forEach((o, i) => (o.hurt = i < nd));
  for (const s of stems) {
    B.bind(s.node);
    strelStem(C, LM, BM, s, makeSub(null, S.seed * 13 + s.id), stemG, dry, C.lim * (s.main ? 0.06 : 0.02), big);
  }
  const dr = R(),
    dead = C.care <= 0.3 && dr < 0.25 + 0.4 * C.age && stems[0].hs > 0.5 ? [{ wt: 0.4 }] : [];
  const room = C.maxNodes - stems.length - 1;
  if (organs.length > room)
    [...organs]
      .sort((a, b) => a.pl.L - b.pl.L)
      .slice(0, organs.length - room)
      .forEach((o) => (o.own = false));
  const cg = { wt: 0.25 };
  const alloc = budgeter(C, [...dead, cg, ...organs]);
  for (const d of dead) deadLeaf(C, LM, stems[0], makeSub(null, S.seed * 71), alloc(d), shape, 0.25 * H);
  emitCigar(C, LM, stems[0], alloc(cg), makeSub(null, S.seed * 91), chroma(B, base, 0.15), (H - stems[0].hs) * 0.55);
  for (const o of organs) {
    const tris = alloc(o),
      lr = o.lr;
    B.organ();
    LM.sync();
    const col = chroma(B, base, o.age * 0.8, 0.08),
      ph = lr() * 40,
      wide = lr() < 0.5 ? 1 : -1,
      asym = lr.range(1.02, 1.08),
      lag = lr.range(0.01, 0.04),
      fa = g1(lr) * 0.06;
    const wild = mix(0.5, 1.2, C.age) * mix(0.5, 1.3, big) * mix(1.3, 0.85, C.care) * (1 + 0.6 * C.stress),
      shred = lr() < (0.5 * o.rank - 0.05) * wild * 1.1 ? lr.range(0.4, 0.8) : 0.1;
    const tears = o.rank < 0.2 ? 0 : (1.2 + 5 * o.rank ** 1.3 + 8 * shred) * Math.min(1.4, wild) * lr.range(0.4, 1.3);
    const fold0 = mix(0.5, 0.26, o.rank) + 0.08 * C.I + g1(lr) * 0.06,
      curl0 = -mix(0.2, 0.4, o.rank) * lr.range(0.6, 1.3) - 0.12 * C.stress,
      stalkC = mix3(col, stemG, 0.9);
    emitPaddle(C, LM, o, tris, {
      wid: (v, sd) => {
        const vv = sd === wide ? v : Math.max(0, v - lag * (1 - v) ** 3);
        return o.pl.W * (sd === wide ? asym : 2 - asym) * shape(vv) * (1 + 0.015 * Math.sin(ph + v * 11 + sd * 2));
      },
      fold: (v, sd) => fold0 * (1.35 - 0.7 * v) + fa * sd,
      curl: (v, sd) => curl0 * (sd === wide ? 1.15 : 0.85) * (0.7 + 0.6 * v),
      G: mix(0.5, 1.1, o.rank),
      wave: 0.08,
      waves: 2.4,
      tears,
      weak: wide,
      shred,
      d0: 0.65,
      tearK: 0.7,
      gap: tris < 700 ? 0.018 : 0.012,
      pleat: 0.14,
      rolled: o.roll ? (v, sd) => (sd > 0 ? 0.3 + 0.6 * ss(0, 0.7, v) : 0.2) : null,
      col,
      rcol: mix3(col, [0.08, 0.105, 0.05], 0.5),
      stalkC,
      footC: mix3(leafCol(stalkC, 0.6), [0.06, 0.045, 0.03], 0.25 + 0.35 * o.rank),
      ecol: mix3(col, [0.07, 0.06, 0.04], 0.05 + 0.08 * o.rank),
      dmg: o.hurt ? lr.range(0.16, 0.24) : 0,
      age: o.age * 0.6,
      tr: mix(0.75, 0.66, o.age),
      rnd: lr(),
      fl: 0.7,
      ribK: mix(0.1, 0.115, big),
      deep: mix(1.2, 1.45, big),
      flare: 1.5,
      sk: 0.2,
      lip: 0.3 + 0.6 * o.rank,
    });
  }
  perches(C);
}

function strelStem(C, E, BM, s, r, stemG, dry, bud, big) {
  const seg = clamp(Math.round(Math.sqrt(bud / 8)), 5, 12),
    nr = clamp(Math.round((bud * 0.6) / (2 * seg)), 2, 30);
  const P = resample(s.pts, nr);
  P.push(Array.from(s.sp.at(1 + Math.min(0.5, (s.r * 1.5) / s.hs)).slice(0, 3)));
  const bark = [0.07, 0.064, 0.052],
    ph = r();
  BM.ex = [3, 0.08 * C.moist, 0.1, ph];
  BM.ao = 0.93;
  if (big < 0.2) {
    BM.ex[0] = 2;
  }
  pipe(
    BM,
    P,
    seg,
    (t, i) => (i > nr ? s.r * 0.2 : s.rad(i / nr) * (i % 2 === 0 ? 1.03 : 0.99)),
    (t, i) => {
      const u = i / nr;
      BM.c = mix3(i % 2 === 0 ? leafCol(bark, 1.12) : bark, stemG, 0.25 + 0.75 * ss(0.4, 1, u));
      BM.sw = s.sw(u);
    },
  );
  const wild = clamp(0.3 + C.age * 0.5 + 0.4 * (1 - C.care));
  const nB = Math.round((s.main ? 5 : 2) * wild * clamp(bud / 800, 0.3, 1.2)),
    nv = clamp(Math.round((bud * 0.4) / Math.max(1, nB) / 6), 2, 7);
  const fr = new Float64Array(12),
    a0 = r() < 0.5 ? 0 : 1;
  for (let i = 0; i < nB; i++) {
    const sgn = (i + a0) % 2 ? 1 : -1,
      o = hz(s.yaw + (sgn > 0 ? 0 : Math.PI)),
      t0 = clamp(mix(0.9, 0.35, i / Math.max(1, nB))),
      dt = Math.min(0.6, ((0.12 + 0.15 * r()) * s.H * 0.8) / s.hs),
      flare = r.range(0.1, 0.7);
    E.mat(0, 0.98, 1, r(), 0.3);
    const cc = leafCol(dry, r.range(0.8, 1.1));
    s.sp.at(t0, fr);
    const ang0 = Math.atan2(o[0] * fr[9] + o[2] * fr[11], o[0] * fr[6] + o[2] * fr[8]);
    patch(E, 3, nv, (a, b) => {
      const u = a / 1.5 - 1,
        v = b / nv,
        t = t0 - dt * 0.5 + v * dt * (1 - 0.4 * Math.abs(u));
      s.sp.at(t, fr);
      const ang = ang0 + u * 1.5 * (1 - 0.85 * v),
        rr = s.rad(clamp(t)) * (1.02 + 0.05 + flare * v * v * 1.2) - (b ? 0 : 0.1 * s.r),
        c = Math.cos(ang) * rr,
        d = Math.sin(ang) * rr;
      E.c = cc;
      E.sw = s.sw(t);
      E.fl = 0.1 * v;
      E.ao = 0.95;
      return [
        fr[0] + fr[6] * c + fr[9] * d,
        fr[1] + fr[7] * c + fr[10] * d,
        fr[2] + fr[8] * c + fr[11] * d,
        0.3 + a * 0.13,
        v,
      ];
    });
  }
}

export const CATALOG = {
  banana: { kind: 'broad', stiff: 0.5, build: banana },
  strelitzia: { kind: 'broad', stiff: 0.62, build: strelitzia },
  lyrata: { kind: 'tree', stiff: 0.75, build: lyrata },
};
