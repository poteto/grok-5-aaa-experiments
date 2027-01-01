import { clamp, mix, ss, rng, quant, ease } from './read.js';
import { v3Items, samples, layAll, total } from './cover.js';

const G = 9.81,
  HS = 20,
  KS = 64,
  PER = 12,
  KIND = 7,
  OVER = 2;

export const AIR = {
  auto: 1,
  area: 0.65,
  target: 1.7,
  grainFit: [0.8, 1.1],
  dustK: 0.25,
  dustFit: [0.8, 1.0],
  foreDust: 0.3,
  per: 1,
  perMax: 160,
  cap: 1.6,
  maxGrains: 160000,
  even: 0.5,
  energy: 0.4,
  stalk: 1.3,
  drag: 1.0,
  speed: 1.0,
  shape: 0.9,
  tall: 1.0,
  far: 1.0,
  turn: 0.65,
  hind: 0.5,
  out: 0.05,
  hmax: 0.14,
  reach: 0.3,
  life: 1.0,
  lifeMin: 0.3,
  lifeMax: 0.42,
  spread: 1.0,
  grain: 1.1,
  coarse: 0.05,
  lift: 1,
  tight: 0.8,
  flakes: 1.0,
  flakeR: 0.004,
  split: 1,
  seed: 11,
};

export const dragOf = (r) => clamp(4.0 * Math.sqrt(0.0012 / clamp(r, 0.0003, 0.02)), 2.2, 6.5);
const apex = (v, k) => (v <= 0 ? 0 : v / k - (G / (k * k)) * Math.log(1 + (k * v) / G));
function upFor(h, k) {
  let v = Math.sqrt(2 * G * Math.max(h, 1e-4)) * (1 + 0.1 * k * Math.sqrt(h * 10));
  for (let i = 0; i < 6; i++) {
    const e = apex(v, k) - h,
      d = v / (G + k * v);
    v = Math.max(0.02, v - e / Math.max(d, 0.005));
  }
  return v;
}
const trav = (k, t) => (1 - Math.exp(-k * t)) / k;

function fall(v, k, drop) {
  const tv = -G / k;
  let t = Math.log(1 + (k * Math.max(v, 0)) / G) / k;
  for (; t < 0.8; t += 0.02) if (tv * t + (v - tv) * trav(k, t) < -drop) break;
  return t;
}

export function measureV3(B, own, C, launch, A, only, until = 1e9) {
  const mute = new Uint8Array(B.N),
    seen = new Uint8Array(B.N),
    loc = new Map();
  let grains = 0,
    area = 0,
    flakes = 0,
    n = 0,
    puffs = 0,
    gsum = 0,
    asum = 0;
  const steps = new Set(),
    ap = [],
    re = [],
    act = new Set(),
    pa = [];
  for (let i = 0; i < B.N; i++) {
    const o = HS * i;
    if (B.hd[o + 9] < 4) continue;
    const t = own ? own[i] : B.start[i] + B.t0;
    if (!C.inSpan(t) || (only && !only(t))) continue;
    mute[i] = 1;
    n++;
    if (B.start[i] + B.t0 > until) continue;
    seen[i] = 1;
    steps.add(t);
    const w = B.start[i] + B.t0 < launch ? A.stalk : 1,
      c = B.hd[o + 8];
    if (c === 3) {
      const g = Math.min(1, B.hd[o + 12]) * KS;
      grains += g * w;
      gsum += g;
      const b = Math.floor((B.start[i] + B.t0) / 0.1);
      loc.set(b, (loc.get(b) || 0) + g * w);
      for (let j = -1; j <= 2; j++) act.add(b + j);
      const k = B.hd[o + 7],
        L = ((B.hd[o + 2] - 1) / B.hd[o + 3]) * 0.8;
      ap.push(apex(B.hd[o + 5] * 0.9, k * 1.1));
      re.push(Math.hypot(B.hd[o + 4], B.hd[o + 6]) * 0.88 * trav(k * 1.1, L));
    } else if (c === 1) {
      area += B.hd[o + 4] * w;
      asum += B.hd[o + 4];
      puffs++;
      pa.push(B.hd[o + 4] * w);
    } else if (c === 0) flakes += w;
  }
  const ok = ap.length > 10,
    tab = (a, f) => Array.from({ length: 33 }, (_, i) => (ok ? quant(a, (i + 0.5) / 33) : f((i + 0.5) / 33)));
  ap.sort((a, b) => a - b);
  re.sort((a, b) => a - b);
  return {
    B,
    mute,
    seen,
    loc,
    grains,
    area,
    flakes,
    n,
    puffs,
    steps: steps.size,
    w: gsum > 0 ? grains / gsum : 1,
    H: tab(ap, (q) => 0.03 + 0.06 * q),
    D: tab(re, (q) => 0.07 + 0.12 * q),
    rise: ok ? quant(ap, 0.9) : 0.085,
    far: ok ? quant(re, 0.9) : 0.17,
    puffA: pa.length ? (asum * (gsum > 0 ? grains / gsum : 1)) / pa.length : 0.005,
    secs: Math.max(0.4, act.size * 0.1),
    raw: [Math.round(gsum), +asum.toFixed(3)],
  };
}

export function buildAll(list, C, env, B, own, launch, over = {}) {
  const A = { ...AIR, ...over },
    V3 = measureV3(B, own, C, launch, A),
    cut = (C.hold[0] + C.hold[1]) / 2;
  const parts = [(t) => t < cut, (t) => t >= cut].map((f) => ({ f, L: list.filter((g) => f(g[0])) }));
  let last = -1e9;
  for (const g of list) if (g[0] > last) last = g[0];
  const until = C.full ? Math.max(17.6, last + 0.2) : 1e9,
    V3s = until < 1e9 ? measureV3(B, own, C, launch, A, null, until) : V3;
  const has = parts.map((p) => p.L.some((g) => !C.held(g[0]) && C.near(g[0])));
  if (A.split && has[0] !== has[1]) {
    const p = parts[has[0] ? 0 : 1],
      V = measureV3(B, own, C, launch, A, p.f, until),
      M = build(list, C, env, V, A);
    if (V.n < V3.n) {
      M.info.keptSide = has[0] ? 'after' : 'before';
      M.side = p.f;
    }
    return { V3: V, M };
  }
  if (!A.split || !has[0]) return { V3, M: build(list, C, env, V3s, A) };
  const R = parts.map((p, i) =>
    build(p.L, C, env, measureV3(B, own, C, launch, A, p.f, until), {
      ...A,
      maxGrains: A.maxGrains / 2,
      seed: A.seed + i,
    }),
  );
  if (R.some((r) => !r.grains.length)) return { V3, M: build(list, C, env, V3s, A) };
  const info = { solved: list.length };
  for (const k of ['outside', 'held', 'under', 'still', 'used', 'flown', 'v3', 'v3steps', 'drawn', 'puffs', 'flakes'])
    info[k] = (R[0].info[k] || 0) + (R[1].info[k] || 0);
  info.gain = +(info.drawn / info.flown).toFixed(3);
  info.before = R[0].info;
  info.after = R[1].info;
  return {
    V3,
    M: {
      info,
      grains: [...R[0].grains, ...R[1].grains],
      puffs: [...R[0].puffs, ...R[1].puffs],
      flakes: [...R[0].flakes, ...R[1].flakes],
      grain: R[0].grain,
    },
  };
}

const at = (T, q) => {
  const x = clamp(q, 0, 1) * (T.length - 1),
    i = Math.min(T.length - 2, x | 0);
  return mix(T[i], T[i + 1], x - i);
};
const H0 = Array.from({ length: 33 }, (_, i) => 0.03 + (0.06 * (i + 0.5)) / 33),
  D0 = Array.from({ length: 33 }, (_, i) => 0.07 + (0.12 * (i + 0.5)) / 33);

function ranks(a) {
  const ix = a.map((_, i) => i).sort((i, j) => a[i] - a[j]),
    r = new Float32Array(a.length);
  ix.forEach((i, n) => (r[i] = (n + 0.5) / a.length));
  return r;
}

export function build(list, C, env, V3, over = {}) {
  const A = { ...AIR, ...over },
    R = rng(A.seed),
    info = { solved: list.length, outside: 0, held: 0, under: 0, still: 0 };
  const L = [];
  for (const g of list) {
    const t = g[0];
    if (C.held(t)) {
      info.held++;
      continue;
    }
    if (!C.near(t)) {
      info.outside++;
      continue;
    }
    L.push(g);
  }
  info.used = L.length;
  if (!L.length) return { info, grains: [], puffs: [], flakes: [] };
  L.sort((a, b) => a[0] - b[0]);
  const rs = L.map((g) => g[7]).filter((r) => r > 0);
  let rmed = quant(rs, 0.5) || 0.0012;
  const ru = rmed > 0.2 ? 0.001 : 1;
  rmed *= ru;
  const r10 = quant(rs, 0.1) * ru,
    r90 = quant(rs, 0.9) * ru;
  const varied = r90 > r10 * 1.25;
  info.r = [r10, rmed, r90].map((v) => +(v * 1000).toFixed(2));
  const sp0 = L.map((g) => Math.hypot(g[4], g[5], g[6]));
  info.speed = [0.1, 0.5, 0.9].map((q) => +quant(sp0, q).toFixed(2));
  info.life = +quant(
    L.map((g) => g[8]),
    0.5,
  ).toFixed(2);
  const gc = new Map();
  const surf = (x, z, t) => {
    const i = Math.round(x * 50),
      j = Math.round(z * 50),
      q = Math.round(t * 5),
      key = ((i + 2048) * 4096 + j + 2048) * 256 + (q & 255);
    let v = gc.get(key);
    if (v === undefined) {
      let o = 0;
      try {
        o = +env.off(i / 50, j / 50, q / 5) || 0;
      } catch {}
      v = env.top(i / 50, j / 50) + clamp(o, -0.15, 0.06);
      gc.set(key, v);
    }
    return v;
  };
  const gaps = [];
  let same = 0;
  for (let i = 1; i < L.length; i++) {
    const dt = L[i][0] - L[i - 1][0];
    if (dt < 1e-5) same++;
    else if (dt < 0.1) gaps.push(dt);
  }
  const jitT = same > L.length * 0.5 ? clamp(quant(gaps, 0.5) || 1 / 60, 0, 0.04) : 0;
  info.jitT = +jitT.toFixed(3);
  const S = [];
  for (const g of L) {
    const [tg, x, y0, z] = g,
      t = tg + (jitT ? R() * jitT : 0),
      r = g[7] > 0 ? g[7] * ru : rmed;
    const v = [g[4] * A.speed, g[5] * A.speed, g[6] * A.speed],
      k = clamp(dragOf(r) * A.drag, 0.8, 12),
      sp = Math.hypot(...v);
    const top = env.top(x, z),
      fl = Math.min(top, surf(x, z, t + 0.1));
    if (y0 < fl) info.under++;
    if (sp < 0.1 && y0 - fl < 0.03) {
      info.still++;
      continue;
    }
    const y = A.lift ? clamp(y0, top + 0.025, top + 0.06) : y0;
    const h0 = apex(v[1], k) + 0.5 * Math.max(0, y0 - top),
      vh = Math.hypot(v[0], v[2]),
      d0 = vh * trav(k, 0.28);
    S.push({ t, p: [x, y, z], v, k, r, sp, h0, d0, vh, top, life0: g[8] });
  }
  info.flown = S.length;
  if (!S.length) return { info, grains: [], puffs: [], flakes: [] };
  info.rise = +(
    quant(
      S.map((s) => s.h0),
      0.9,
    ) * 100
  ).toFixed(1);
  info.far = +(
    quant(
      S.map((s) => s.d0),
      0.9,
    ) * 100
  ).toFixed(1);
  const kicks = [];
  let open = [];
  for (const s of S) {
    open = open.filter((K) => s.t - K.t0 < 0.14);
    let K = open.find((K) => Math.hypot(K.x - s.p[0], K.z - s.p[2]) < 0.16);
    if (!K) {
      K = { t0: s.t, x: s.p[0], z: s.p[2], L: [], w: 0 };
      kicks.push(K);
      open.push(K);
    }
    K.L.push(s);
    s.K = K;
    const n = K.L.length;
    K.x += (s.p[0] - K.x) / n;
    K.z += (s.p[2] - K.z) / n;
  }
  info.kicks = kicks.length;
  const HT = V3.H || H0,
    DT = V3.D || D0,
    shape = clamp(A.shape, 0, 1),
    turn = clamp(A.turn, 0, 1);
  const rh = ranks(S.map((s) => s.h0 + 0.004 * s.sp + 1e-4 * R())),
    rd = ranks(S.map((s) => s.d0 + 1e-4 * R()));
  let nh = 0;
  for (const K of kicks) {
    const B = env.body?.(K.t0);
    K.B = B;
    let vx = 0,
      vz = 0;
    for (const s of K.L) {
      vx += s.v[0];
      vz += s.v[2];
    }
    K.vx = vx / K.L.length;
    K.vz = vz / K.L.length;
    if (!B) {
      K.hind = false;
      continue;
    }
    const mx = K.x - B.x,
      mz = K.z - B.z,
      al = mx * B.fx + mz * B.fz,
      ac = -mx * B.fz + mz * B.fx,
      vac = -K.vx * B.fz + K.vz * B.fx;
    K.al = al;
    K.ac = ac;
    K.hind = al < -0.04;
    if (K.hind) nh += K.L.length;
    const sg = Math.abs(ac) > 0.015 ? Math.sign(ac) : Math.abs(vac) > 0.1 ? Math.sign(vac) : R() < 0.5 ? -1 : 1;
    K.ox = -B.fz * sg;
    K.oz = B.fx * sg;
    const f = K.hind ? -R.r(0.5, 0.9) : R.r(-0.15, 0.35),
      o = K.hind ? R.r(0.6, 1.0) : 1.0;
    let dx = B.fx * f + K.ox * o,
      dz = B.fz * f + K.oz * o;
    const l = Math.hypot(dx, dz);
    K.dx = dx / l;
    K.dz = dz / l;
    const e = trav(4, 0.15),
      px = mx + K.vx * e,
      pz = mz + K.vz * e,
      al1 = px * B.fx + pz * B.fz - 0.2,
      ac1 = -px * B.fz + pz * B.fx;
    K.seen = Math.max(ss(0.1, 0.22, Math.abs(ac1)), ss(0.4, 0.6, -al1));
  }
  const hs = nh / S.length;
  info.hind = +hs.toFixed(2);
  const hw = A.hind > 0 && hs > 0 && hs < A.hind ? clamp(((A.hind / (1 - A.hind)) * (1 - hs)) / hs, 1, 5) : 1;
  S.forEach((s, i) => {
    const K = s.K;
    const lim = shape > 0 ? 2.5 : 1e3;
    s.h = mix(Math.min(s.h0, HT[32] * lim), at(HT, rh[i]) * A.tall, shape);
    s.d = mix(Math.min(s.d0, DT[32] * lim), at(DT, rd[i]) * A.far, shape);
    if (A.hmax > 0) s.h = ease(s.h, A.hmax);
    if (A.reach > 0) s.d = ease(s.d, Math.max(A.reach, DT[32]));
    let dx = s.vh > 0.05 ? s.v[0] / s.vh : 0,
      dz = s.vh > 0.05 ? s.v[2] / s.vh : 0;
    if (K.B) {
      const w = s.vh > 0.05 ? turn * (1 - 0.6 * K.seen) : 1;
      const a0 = Math.atan2(dz, dx),
        a1 = Math.atan2(K.dz, K.dx) + (s.vh > 0.05 ? 0.5 * Math.sin(a0 - Math.atan2(K.vz, K.vx)) : 0);
      let da = a1 - a0;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const a = s.vh > 0.05 ? a0 + da * w : a1;
      dx = Math.cos(a);
      dz = Math.sin(a);
      const o = A.out * turn * (1 - K.seen);
      s.p[0] += K.ox * o;
      s.p[2] += K.oz * o;
      if (K.hind) {
        s.p[0] -= K.B.fx * o * 0.6;
        s.p[2] -= K.B.fz * o * 0.6;
      }
    } else if (s.vh <= 0.05) {
      const a = R() * 6.283;
      dx = Math.cos(a);
      dz = Math.sin(a);
    }
    s.dx = dx;
    s.dz = dz;
    s.w = Math.pow(clamp(s.sp, 0.3, 3), A.energy) * (K.hind ? hw : 1);
    K.w += s.w;
  });
  const BIN = 0.1,
    bins = new Map();
  for (const K of kicks) {
    const b = Math.floor(K.t0 / BIN);
    let q = bins.get(b);
    if (!q) bins.set(b, (q = { b, w: 0, L: [] }));
    q.w += K.w;
    q.L.push(K);
  }
  const act = new Set();
  for (const b of bins.keys()) for (let j = -1; j <= 2; j++) act.add(b + j);
  const secs = Math.max(0.4, act.size * BIN);
  const fallback = !(V3.grains > 0);
  const g3 = fallback ? 2200 * secs : V3.grains,
    a3 = fallback ? 0.36 * secs : V3.area,
    f3 = fallback ? 5 * secs : V3.flakes;
  const fitOn = !!(A.auto && A.area > 0 && !fallback && V3.B && env.pose && env.toW);
  const head = fitOn ? Math.max(1, A.grainFit[1]) : 1;
  const W = S.reduce((a, s) => a + s.w, 0);
  let nom = A.auto ? Math.min(g3 * A.target, S.length * A.perMax) : S.length * A.per;
  const room = Math.min(OVER * head, A.maxGrains / Math.max(nom, 1));
  nom = Math.min(nom, A.maxGrains / 1.5);
  const store = Math.max(1.5, Math.min(room, A.maxGrains / Math.max(nom, 1)));
  const win = (b) => {
    let s = 0;
    for (let j = -2; j < 2; j++) s += bins.get(b + j)?.w || 0;
    return s;
  };
  const meanW = (W / secs) * 0.4,
    capN = ((A.cap * nom) / secs) * 0.4;
  let sum = 0;
  for (const q of bins.values()) {
    const m = Math.max(win(q.b), win(q.b + 1), 1e-9);
    q.f = A.auto ? Math.pow(meanW / m, A.even) : 1;
    sum += q.w * q.f;
  }
  let drawn = 0;
  const wide = (b, f) => {
    let s = 0;
    for (let j = -5; j <= 5; j++) s += f(b + j);
    return s;
  };
  const mineW = (b) => {
      const q = bins.get(b);
      return q ? q.w * q.f : 0;
    },
    v3W = (b) => V3.loc?.get(b) || 0;
  const rate3 = g3 / Math.max(0.4, V3.secs || secs);
  for (const q of bins.values()) {
    const m = Math.max(win(q.b), win(q.b + 1), 1e-9);
    q.g = (nom * q.f) / sum;
    const inWin = m * q.g;
    if (A.cap > 0 && inWin > capN) q.g *= ease(inWin, capN, 0.3) / inWin;
    if (A.auto && !fallback && V3.loc && A.cap > 0) {
      const have = (wide(q.b, mineW) * nom * q.f) / sum,
        may = Math.max(wide(q.b, v3W), 0.5 * rate3) * A.target * 1.25;
      if (have > may) q.g *= ease(have, may, 0.2) / have;
    }
    for (const K of q.L) {
      K.n = 0;
      for (const s of K.L) {
        s.n = Math.min(A.auto ? A.perMax : 1e3, s.w * q.g);
        K.n += s.n;
      }
      drawn += K.n;
    }
  }
  Object.assign(info, { secs: +secs.toFixed(2), v3: Math.round(V3.grains), v3steps: V3.steps, fallback });
  let out = [];
  const sizeOf = (r) => (varied ? clamp(0.5 + 0.45 * Math.log2(r / rmed), 0, 1) : -1);
  let acc = R();
  for (const K of kicks) {
    const H = Array.from({ length: 5 }, () => ({
      a: R.g(0.32) * A.spread,
      f: R.r(0.7, 1.2),
      g: R.r(0.75, 1.2),
      x: R.g(0.015),
      z: R.g(0.015),
      t: R() * 0.05,
    }));
    for (const s of K.L) {
      acc += s.n * store;
      const m = Math.floor(acc);
      acc -= m;
      if (!m) continue;
      const sz = sizeOf(s.r),
        many = ss(1, 10, s.n),
        az = Math.atan2(s.dz, s.dx);
      for (let i = 0; i < m; i++) {
        const rank = ((i + R()) / m) * store,
          h = H[(R() * 5) | 0];
        const first = i === 0 && s.n < 2;
        const u = sz < 0 ? R() : clamp(sz + R.g(0.2 * (0.4 + many)), 0, 1);
        const big = R() < A.coarse;
        const k = clamp(s.k * (first ? 1 : mix(1.25, 0.85, u)) * (big ? 0.8 : 1), 1.2, 10);
        const sp = first ? 0 : A.spread * (0.4 + 0.6 * many);
        const a = az + (h.a + R.g(0.16)) * sp;
        const hh = Math.max(0.008, s.h * mix(1, h.f * R.r(0.7, 1.15), Math.min(1, sp)));
        const dd = s.d * mix(1, h.g * R.r(0.65, 1.15), Math.min(1, sp));
        const vy = upFor(hh, k),
          jp = 0.018 * sp;
        const drop = 0.05,
          tf = fall(vy, k, drop);
        let life = Math.max(tf, Math.min(s.life0, A.lifeMax)) * (first ? 1 : R.r(0.85, 1.1));
        life = clamp(life * A.life, A.lifeMin * (first ? 1 : 0.85 + 0.25 * R()), A.lifeMax);
        const vh = dd / trav(k, life);
        const pw = [s.p[0] + h.x * sp + R.g(jp), s.p[1] + Math.abs(R.g(jp)) * 0.6, s.p[2] + h.z * sp + R.g(jp)];
        out.push({
          p: env.toL(pw),
          w: pw,
          vw: [Math.cos(a) * vh, vy, Math.sin(a) * vh],
          t: s.t + (h.t + R() * 0.03) * sp,
          k,
          life,
          gy: s.top - env.oy - drop,
          u: big ? 1 + u : u,
          rank,
        });
      }
    }
  }
  for (const g of out) g.v = env.dirL(g.vw);
  out.sort((a, b) => a.t - b.t);
  const share = fallback ? 1 : Math.min(1, Math.max(secs / V3.secs, kicks.length / Math.max(1, V3.steps)) * 1.5);
  const puffs = [],
    wantA = a3 * A.dustK * share,
    wind = env.wind || [0, 0, 0];
  if (wantA > 0 && drawn > 0) {
    const unit = Math.max(0.003, (V3.puffA || 0.005) * 0.7),
      least = unit * 3;
    for (const K of kicks) K.dn = K.B && !K.hind ? K.n * A.foreDust : K.n;
    const order = kicks.filter((K) => K.dn > 0).sort((a, b) => b.dn - a.dn);
    let keep = order,
      kept = order.reduce((a, K) => a + K.dn, 0);
    const most = Math.max(1, Math.floor(wantA / least));
    if (order.length > most) {
      const span = Math.max(0.05, (S.at(-1).t - S[0].t) / most),
        seen = new Set();
      keep = [];
      for (const K of order) {
        const b = Math.floor(K.t0 / span);
        if (!seen.has(b)) {
          seen.add(b);
          keep.push(K);
        }
      }
      for (const K of order) {
        if (keep.length >= most) break;
        if (!keep.includes(K)) keep.push(K);
      }
      kept = keep.reduce((a, K) => a + K.dn, 0);
    }
    for (const K of keep) {
      const area = Math.min((wantA * K.dn) / kept, unit * 8);
      if (area < 0.0005) continue;
      let far = 1;
      if (env.frameAt) far = clamp(Math.pow(env.frameAt(K.t0) / 4, 0.4), 0.85, 1.7);
      const n = clamp(Math.round(area / unit), 3, 8);
      let cx = 0,
        cz = 0,
        ct = 0,
        dx = 0,
        dz = 0,
        hh = 0,
        dd = 0,
        top = 0;
      for (const s of K.L) {
        const w = s.n / K.n;
        cx += s.p[0] * w;
        cz += s.p[2] * w;
        ct += s.t * w;
        dx += s.dx * w;
        dz += s.dz * w;
        hh += s.h * w;
        dd += s.d * w;
        top += s.top * w;
      }
      const az = Math.atan2(dz, dx),
        Wt = Array.from({ length: n }, (_, i) => (i === 0 ? 1.6 : 1) * Math.exp(R.g(0.35))),
        ws = Wt.reduce((a, b) => a + b, 0);
      const Hc = clamp(hh * 1.15, 0.05, 0.1),
        Dc = clamp(dd * 1.3, 0.12 * far, 0.22 * Math.max(1, far));
      for (let i = 0; i < n; i++) {
        const s = K.L[Math.floor(R() * K.L.length)];
        const pw = [mix(cx, s.p[0], 0.4) + R.g(0.012), top + 0.03, mix(cz, s.p[2], 0.4) + R.g(0.012)],
          p = env.toL(pw);
        const a = az + (i === 0 ? R.g(0.1) : R.g(0.4)),
          dl = env.dirL([Math.cos(a), 0, Math.sin(a)]);
        const st = i === 0 ? 0.8 : mix(0.35, 1.15, Math.pow(R(), 0.8)),
          D = Dc * st,
          H = Hc * (0.5 + 0.5 * st) * R.r(0.8, 1.1);
        const life = R.r(0.28, 0.36),
          hz = 24,
          m = Math.ceil(life * hz),
          P = [p[0], p[1], p[2]],
          ph = R() * 6.28,
          rr = R.r(0.015, 0.04),
          kk = R.r(8.5, 11.5),
          sink = R.r(0.08, 0.2);
        for (let j = 1; j <= m; j++) {
          const sT = j / hz,
            e = 1 - Math.exp(-kk * sT),
            on = ss(0.05, 0.5, sT),
            an = ph + sT * 5 * Math.exp(-sT * 1.5),
            q = rr * e;
          const al = D * e + Math.cos(an) * q + 0.06 * sT * on,
            up = H * (1 - Math.exp(-kk * 1.3 * sT)) + Math.sin(an) * q * 0.6 - sink * sT * on;
          P.push(
            p[0] + dl[0] * al + wind[0] * 0.25 * sT * on,
            Math.max(p[1] + up, p[1]),
            p[2] + dl[2] * al + wind[2] * 0.25 * sT * on,
          );
        }
        puffs.push({
          cls: 1,
          ev: 4,
          t: ct + R() * 0.05,
          P,
          hz,
          a: [
            (area * Wt[i]) / ws,
            0.03 * Math.max(1, far) * R.r(0.85, 1.25) * A.tight,
            (i === 0 ? 0.085 : 0.1) * far * R.r(0.85, 1.2) * A.tight,
            i === 0 ? R.r(1.2, 1.4) : R.r(1.4, 1.8),
          ],
          b: [0, 0, 0, 0.5],
          kind: KIND,
          seed: R() * 1000,
        });
      }
    }
  }
  let gq = 1,
    gp = 1;
  if (fitOn) {
    const I3 = v3Items(V3.B, V3.seen || V3.mute, env.toW, env.dirW);
    const every = Math.max(1, Math.floor(out.length / 12000));
    const mine = {
      grains: [],
      puffs: puffs.map((q) => {
        const P = [];
        for (let i = 0; i < q.P.length; i += 3) P.push(...env.toW([q.P[i], q.P[i + 1], q.P[i + 2]]));
        return {
          t: q.t,
          P,
          hz: q.hz,
          life: (q.P.length / 3 - 1) / q.hz,
          a: q.a[0],
          r0: q.a[1],
          g: q.a[2],
          dec: q.a[3],
        };
      }),
    };
    for (let i = 0; i < out.length; i += every) {
      const g = out[i];
      if (g.rank < 1)
        mine.grains.push({
          p: g.w,
          v: g.vw,
          k: g.k,
          t: g.t,
          life: g.life,
          gy: g.gy + env.oy,
          u: g.u % 1,
          w: every,
          size: 1,
          gain: A.grain * (g.u >= 1 ? 1.5 : 1),
          clear: env.clear ?? 0.6,
          cover: 1,
        });
    }
    const SM = samples([I3, mine], env, secs > 3 ? 24 : 14);
    const L3 = layAll(SM, I3),
      L1 = layAll(SM, mine);
    const want = [0, 1].map((c) => total(L3[c], V3.w || 1, V3.w || 1) * A.area);
    const each = (a, b) => [0, 1].map((c) => (want[c] > 0 && L1[c].length ? total(L1[c], a, b) / want[c] : 0));
    const ratio = (a, b) => Math.max(...each(a, b));
    if (want[1] > 0 || want[0] > 0) {
      const r0 = ratio(1, 1),
        qMax = Math.min(A.grainFit[1], store);
      const solve = (f, lo, hi) => {
        if (f(lo) >= 1) return lo;
        if (f(hi) <= 1) return hi;
        for (let i = 0; i < 7; i++) {
          const m = Math.sqrt(lo * hi);
          if (f(m) < 1) lo = m;
          else hi = m;
        }
        return lo;
      };
      const f = (x) => [clamp(x, A.dustFit[0], Math.max(A.dustFit[0], A.dustFit[1])), x];
      [gp, gq] = f(solve((x) => ratio(...f(x)), Math.min(1, A.grainFit[0]), Math.max(1, qMax)));
      info.cover = [r0 * A.area, ...each(gp, gq).map((v) => v * A.area), gq, gp].map((v) => +v.toFixed(2));
    }
  }
  for (const q of puffs) q.a[0] *= gp;
  out = out.filter((g) => (g.rank /= gq) < OVER);
  const shown = out.filter((g) => g.rank < 1),
    sub = shown.filter((_, i) => i % Math.max(1, Math.ceil(shown.length / 3000)) === 0);
  info.drawn = shown.length;
  info.gain = +(shown.length / S.length).toFixed(2);
  info.thrown = [
    quant(
      sub.map((g) => apex(g.v[1], g.k)),
      0.9,
    ),
    quant(
      sub.map((g) => Math.hypot(g.v[0], g.v[2]) * trav(g.k, g.life)),
      0.9,
    ),
  ].map((v) => +(v * 100).toFixed(1));
  info.v3thrown = [V3.rise || 0, V3.far || 0].map((v) => +(v * 100).toFixed(1));
  info.flight = +quant(
    sub.map((g) => g.life),
    0.5,
  ).toFixed(2);
  info.puffs = puffs.length;
  info.dust = +puffs.reduce((a, q) => a + q.a[0], 0).toFixed(3);
  info.v3dust = +a3.toFixed(3);
  const flakes = [],
    nf = Math.round(f3 * A.flakes);
  if (nf > 0) {
    const big = S.filter((s) => (s.r >= A.flakeR && varied) || s.r >= (varied ? 1.5 : 0.7) * A.flakeR);
    const pick = big
      .map((s) => [s, Math.pow(R(), 1 / (s.r * s.w * 1000))])
      .sort((a, b) => b[1] - a[1])
      .slice(0, nf)
      .map((a) => a[0]);
    for (const s of pick) {
      const k = Math.min(s.k, 3.6),
        vy = upFor(Math.max(0.03, s.h), k),
        tf = clamp(fall(vy, k, 0.02), 0.2, 0.4),
        vh = s.d / trav(k, 0.3);
      const p = env.toL(s.p),
        v = env.dirL([s.dx * vh, vy, s.dz * vh]),
        hz = 40,
        tv = -G / k,
        P = [...p];
      for (let i = 1; i / hz <= tf; i++) {
        const t = i / hz,
          e = trav(k, t);
        P.push(p[0] + v[0] * e, p[1] + tv * t + (v[1] - tv) * e, p[2] + v[2] * e);
      }
      flakes.push({
        cls: 0,
        ev: 4,
        t: s.t,
        P,
        hz,
        a: [clamp(s.r * 0.3, 0.0008, 0.0019), 0.05, 0.04, 1],
        b: [0, 0, 0, 0],
        kind: 0,
        seed: R() * 1000,
      });
    }
  }
  info.flakes = flakes.length;
  return { info, grains: out, puffs, flakes, grain: A.grain };
}

export function append(B, M, V3, live) {
  const tracks = [...M.puffs, ...M.flakes];
  const batches = [];
  for (let i = 0; i < M.grains.length;) {
    let j = i + 1;
    while (j < M.grains.length && j - i < KS && M.grains[j].t - M.grains[i].t < 0.12) j++;
    batches.push([i, j]);
    i = j;
  }
  let extra = 8 + M.grains.length * PER;
  for (const q of tracks) extra += q.P.length / 3;
  const N0 = B.N,
    N = N0 + tracks.length + batches.length,
    o0 = B.sm.length;
  const hd = new Float32Array(Math.max(1, N) * HS),
    sm = new Uint32Array(o0 + extra),
    F = new Float32Array(sm.buffer),
    start = new Float32Array(N);
  hd.set(B.hd.subarray(0, N0 * HS));
  sm.set(B.sm);
  start.set(B.start);
  let n = N0,
    o = o0 + 8,
    end = B.end;
  const ranges = [
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ],
    maxLen = [0, 0, 0, 0],
    ends = new Float32Array(N),
    base = [];
  for (const c of [1, 0]) {
    const L = tracks.filter((q) => q.cls === c).sort((a, b) => a.t - b.t);
    ranges[c] = [n, L.length];
    for (const q of L) {
      const P = q.P,
        m = P.length / 3,
        st = q.t - B.t0,
        len = (m - 1) / q.hz,
        l = [1e9, 1e9, 1e9],
        h = [-1e9, -1e9, -1e9];
      for (let i = 0; i < P.length; i++) {
        const a = i % 3,
          v = P[i];
        if (v < l[a]) l[a] = v;
        if (v > h[a]) h[a] = v;
      }
      const ext = Math.max(h[0] - l[0], h[1] - l[1], h[2] - l[2], 0.05);
      hd.set([o, st, m, q.hz, ...q.a, c, q.ev, q.kind, q.seed, ...q.b, l[0], l[1], l[2], ext], HS * n);
      base.push(q.a[0]);
      start[n] = st;
      ends[n] = st + len;
      n++;
      maxLen[c] = Math.max(maxLen[c], len);
      end = Math.max(end, st + len);
      for (let i = 0; i < m; i++, o++)
        sm[o] =
          (Math.round(((P[3 * i] - l[0]) / ext) * 2047) |
            (Math.round(((P[3 * i + 1] - l[1]) / ext) * 1023) << 11) |
            (Math.round(((P[3 * i + 2] - l[2]) / ext) * 2047) << 21)) >>>
          0;
    }
  }
  const nT = n - N0;
  ranges[3] = [n, batches.length];
  batches.forEach(([i, j], bi) => {
    const t0 = M.grains[i].t;
    let t1 = t0;
    for (let g = i; g < j; g++) {
      const q = M.grains[g];
      t1 = Math.max(t1, q.t + q.life);
      F.set(
        [q.p[0], q.p[1], q.p[2], q.t - B.t0, q.v[0], q.v[1], q.v[2], q.k, q.life, q.gy, q.u, q.rank],
        o + (g - i) * PER,
      );
    }
    const st = t0 - B.t0,
      len = Math.max(0.05, t1 - t0);
    hd.set([o, st, 3, 2 / len, o0, j - i, 0, 0, 3, 4, KIND, (bi * 7.31) % 997, 1, 0, 0, 0, 0, 0, 0, 1], HS * n);
    start[n] = st;
    ends[n] = st + len;
    n++;
    maxLen[3] = Math.max(maxLen[3], len);
    end = Math.max(end, st + len);
    o += (j - i) * PER;
  });
  const NB = { ...B, N, hd, sm, start, end, total: o };
  const ctl = new Float32Array(8);
  let sig = '',
    sig2 = '';
  const lower = (c, f) => {
    const [s, m] = ranges[c];
    let a = s,
      b = s + m;
    while (a < b) {
      const q = (a + b) >> 1;
      if (start[q] < f) a = q + 1;
      else b = q;
    }
    return a;
  };
  return {
    B: NB,
    fleck: patchFleck,
    gather(c, t, out, nf, E, low) {
      const K = live();
      for (let i = low(c, t - B.maxLen[c] - 0.1), e = low(c, t + 1e-5); i < e; i++)
        if (E[i] >= t && !(K.on && V3.mute[i])) out[nf++] = i;
      if (
        K.on &&
        ranges[c][1] &&
        (c !== 1 || K.dust * K.amount > 0) &&
        (c !== 3 || K.amount > 0) &&
        (c !== 0 || K.amount > 0)
      )
        for (let i = lower(c, t - maxLen[c] - 0.1), e = lower(c, t + 1e-5); i < e; i++) if (ends[i] >= t) out[nf++] = i;
      return nf;
    },
    frame(dev, bH, bS) {
      const K = live();
      ctl.set([Math.min(OVER, K.amount), K.size, K.lit, K.cover, K.clear, M.grain || 1, 0, 0]);
      const s = ctl.join();
      if (s !== sig) {
        sig = s;
        dev.queue.writeBuffer(bS, o0 * 4, ctl);
      }
      const d = K.dust * Math.min(OVER, K.amount),
        s2 = d.toFixed(3);
      if (s2 !== sig2 && nT) {
        sig2 = s2;
        const [a, m] = ranges[1];
        for (let i = 0; i < m; i++) hd[HS * (a + i) + 4] = base[i] * d;
        if (m) dev.queue.writeBuffer(bH, a * HS * 4, hd, a * HS, m * HS);
      }
    },
  };
}

export function patchFleck(code) {
  const rep = (a, b) => {
    if (!code.includes(a)) throw new Error('pwkick: grain shader anchor missing: ' + a);
    code = code.replace(a, () => b);
  };
  rep(
    '@vertex fn vsf(',
    `fn pkF(i: u32) -> f32 { return bitcast<f32>(sm[i]); }
fn pkV(i: u32) -> vec4f { return vec4f(pkF(i), pkF(i + 1u), pkF(i + 2u), pkF(i + 3u)); }
@vertex fn vsf(`,
  );
  rep(
    '  if (free) {\n    // grains of one handful',
    `  var pkC = vec4f(1.0); var pkG = 0.0; var pkS = 1.0; var pkO = 1.0; var pkU = h.y; let pk = free && t.kind == ${KIND}u;
  if (pk) {
    if (j >= u32(t.a.y)) { return o; }
    let ci = u32(t.a.x); pkC = pkV(ci); pkO = pkF(ci + 4u); pkS = pkF(ci + 5u);
    let q = t.off + j * ${PER}u; let P0 = pkV(q); let V0 = pkV(q + 4u); let Q0 = pkV(q + 8u);
    if (Q0.w >= pkC.x) { return o; }
    age = u.o.w - P0.w; let end = Q0.x;
    if (age <= 0.0 || age >= end) { return o; }
    let k = V0.w; let tv = vec3f(0.0, -9.81 / k, 0.0); let ex = exp(-k * age);
    p = P0.xyz + tv * age + (V0.xyz - tv) * (1.0 - ex) / k;
    vl = tv + (V0.xyz - tv) * ex;
    pkG = Q0.y; pkU = Q0.z;
    // larger soft aggregates
    if (pkU >= 1.0) { pkU -= 1.0; pkS *= 1.5; pkO *= 0.85; }
    fade = smoothstep(0.0, 0.02, age) * (1.0 - smoothstep(end * 0.65, end, age)) * smoothstep(pkG, pkG + 0.02, p.y);
  } else if (free) {
    // grains of one handful`,
  );
  rep(
    'else if (t.ev > 3u) { cov = 1.0 - 0.9 * beforeFox(wp); }',
    'else if (t.ev > 3u) { cov = 1.0 - 0.9 * pkO * beforeFox(wp); }',
  );
  rep(
    'let px = max(frame.resolution.y / 720.0, 0.6);',
    'let px = max(frame.resolution.y / 720.0, 0.6);\n  if (pk) { pkC.y *= mix(pkS, 1.0 + (pkS - 1.0) * 0.35, smoothstep(300.0, 650.0, ppm / px)); }',
  );
  rep(
    'let rad = select((0.0021 + 0.001 * sz) * cls * gs, 0.0005 + 0.0015 * h.y * h.y, step_);',
    'let rad = select((0.0021 + 0.001 * sz) * cls * gs, (0.0005 + 0.0015 * pkU * pkU) * pkC.y, step_);',
  );
  rep(
    'let rp = clamp(rt * 1.3, select(1.2 + 0.4 * h3.z, 1.05 + 0.35 * h.y, step_) * px * min(gs, 1.0) * gk, 4.5 * px);',
    'let rp = clamp(rt * 1.3, select(1.2 + 0.4 * h3.z, 1.05 + 0.35 * pkU, step_) * px * min(gs, 1.0) * gk * min(pkC.y, 2.0), 4.5 * px * max(pkC.y, 1.0));',
  );
  rep('* cov * fade * veil * pow(rp / hl, 0.55);', '* cov * fade * veil * pow(rp / hl, 0.55) * pkC.w;');
  rep(
    'if (free) { gain *= (0.75 + 0.4 * r3(t.seed * 13u + 5u).x) * mix(0.8, 1.05, smoothstep(0.0, 0.25, p.y - smp(t, 2u).y)); }',
    'if (pk) { gain *= (0.75 + 0.4 * h3.x) * mix(0.8, 1.05, smoothstep(0.0, 0.25, p.y - pkG)); } else if (free) { gain *= (0.75 + 0.4 * r3(t.seed * 13u + 5u).x) * mix(0.8, 1.05, smoothstep(0.0, 0.25, p.y - smp(t, 2u).y)); }',
  );
  rep('  o.c = vec4f(col, a);', '  o.c = vec4f(col * pkC.z, min(a, 1.0));');
  return code;
}
