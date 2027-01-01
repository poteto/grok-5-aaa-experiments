import { pack, HS } from '../pwgroom/shape.js';

export const LOOK = {
  dive: { perG: 60, most: 40 },
  dig: { perG: 55, most: 55 },
  pull: { perG: 24, most: 70 },
  seen: 3.0,
  pullDrag: 1.2,
  pullLife: 0.6,
  pullRight: 0.6,
  pullFocus: 2.0,
  pullSpread: 0.7,
  bunch: 0.07,
  spread: 0.06,
  drag: 1.8,
  life: 0.45,
  clear: 0.15,
  shed: 0.2,
  burst: 0.25,
  knots: 50,
  knotR: [0.002, 0.004],
  pullKnots: 120,
  pullKnotR: [0.003, 0.006],
  dust: 0.0025,
  dustMax: 0.012,
  puffs: 40,
  dustLife: 0.5,
  clumps: 30,
  soft: 25,
  clumpK: 1.1,
  clumpR: [0.008, 0.024],
  sink: 0.3,
  seg: 2,
  merge: 0.2,
  mouth: 0.11,
  replace: 1,
};

function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.g = (s) => (f() + f() + f() - 1.5) * 2 * s;
  return f;
}
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const nrm = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const fly = (p, v, k, t) => {
  const e = (1 - Math.exp(-k * t)) / k,
    tv = -9.81 / k;
  return [p[0] + v[0] * e, p[1] + tv * t + (v[1] - tv) * e, p[2] + v[2] * e];
};
const velAt = (v, k, t) => {
  const e = Math.exp(-k * t),
    tv = -9.81 / k;
  return [v[0] * e, tv + (v[1] - tv) * e, v[2] * e];
};
const reach = (p, z, k, T) => {
  const e = (1 - Math.exp(-k * T)) / k,
    tv = -9.81 / k;
  return [(z[0] - p[0]) / e, tv + (z[1] - p[1] - tv * T) / e, (z[2] - p[2]) / e];
};
const qAxis = (a, an) => {
  const s = Math.sin(an / 2);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(an / 2)];
};
const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const look = (rec, over) => {
  const L = rec.info?.look || {},
    K = { ...LOOK, ...L, ...over };
  for (const k of ['dive', 'dig', 'pull']) K[k] = { ...LOOK[k], ...(L[k] || {}), ...(over?.[k] || {}) };
  return K;
};
const phaseOf = (rec, t) => (t < rec.info.impact + 0.25 ? 'dive' : t < rec.info.out ? 'dig' : 'pull');

function choose(L, n, w, R) {
  if (L.length <= n) return L;
  return L.map((q) => [Math.pow(R(), 1 / Math.max(1e-9, w(q))), q])
    .sort((a, b) => b[0] - a[0])
    .slice(0, n)
    .map((a) => a[1]);
}

export function overFace(e, headAt, eyeAt, toL = (p) => p) {
  if (!headAt || !eyeAt) return 0;
  let hit = 0,
    all = 0;
  for (let i = 1; i <= 6; i++) {
    const s = (e.life * i) / 6,
      t = e.t + s,
      h = headAt(t),
      c = eyeAt(t),
      p = toL(fly(e.p, e.v, e.k, s));
    const d = [h[0] - c[0], h[1] - c[1], h[2] - c[2]],
      L = Math.hypot(...d) || 1,
      r = [p[0] - h[0], p[1] - h[1], p[2] - h[2]];
    const along = (r[0] * d[0] + r[1] * d[1] + r[2] * d[2]) / L,
      off = Math.sqrt(Math.max(0, r[0] ** 2 + r[1] ** 2 + r[2] ** 2 - along * along));
    all++;
    if (along < 0.05 && off < 0.11) hit++;
  }
  return Math.min(1, (2 * hit) / all);
}

function muzzle(rec, K, world) {
  const st = world?.fox?.hero?.state;
  if (!st || !K.mouth) return () => false;
  return (e) => {
    if (phaseOf(rec, e.t) !== 'pull') return false;
    for (let i = 1; i <= 6; i++) {
      const s = (e.life * i) / 6,
        p = fly(e.p, e.v, e.k, s),
        q = st(e.t + s),
        m = q.mouth || q.nose || q.head;
      if (Math.hypot(p[0] - m[0], p[1] - m[1] + 0.05, p[2] - m[2]) < K.mouth) return true;
    }
    return false;
  };
}

export function toTracks(rec, { O, d, S, world }, over = {}) {
  const K = look(rec, over),
    R = rng(17),
    out = [],
    count = {};
  const dirL = (v) => [v[0] * d[0] + v[2] * d[1], v[1], -v[0] * d[1] + v[2] * d[0]];
  const toL = (p) => dirL([p[0] - O[0], p[1] - O[1], p[2] - O[2]]);
  const add = (cls, ev, t, P, hz, a, b = [0, 0, 0, 0], kind = 0) => {
    if (P.length >= 9) out.push({ cls, ev, t, P, hz, a, b, kind, seed: R() * 1000, own: 0 });
  };
  const seen = (e) => {
    if (phaseOf(rec, e.t) !== 'pull') return 1;
    const face = 1 - (1 - K.clear) * overFace(e, S?.skullAt, S?.eyeAt, toL);
    if (!K.seen || !S?.eyeAt) return face;
    const c = S.eyeAt(e.t),
      q = toL(e.p),
      w = dirL(e.v),
      dx = q[0] - c[0],
      dz = q[2] - c[2],
      l = Math.hypot(dx, dz) || 1;
    const side = (w[2] * dx - w[0] * dz) / l,
      across = Math.abs(side) * (side > 0 ? 1 : K.pullRight),
      up = Math.max(0, e.v[1]) ** 2 / 19.62 + Math.max(0, e.p[1] - e.g);
    return face * (0.35 + K.seen * Math.min(1, across / 1.5) * Math.min(1, up / 0.25));
  };
  const handful = (t, p, v, k, life, g, share, packed, wide = 1) => {
    const pull = phaseOf(rec, t) === 'pull';
    const q = toL(p),
      w = dirL(v),
      sp = Math.hypot(...v),
      L = clamp(life * 1.25 + 0.05, 0.2, pull ? K.pullLife : K.life);
    add(
      3,
      3,
      t,
      [q[0], q[1], q[2], q[0], q[1], q[2], q[0], Math.min(g - O[1], q[1]) - 0.03, q[2]],
      2 / L,
      [w[0], w[1], w[2], Math.max(pull ? K.pullDrag : K.drag, k)],
      [Math.min(1, share), sp * K.spread * wide, packed ? R.r(0.03, 0.14) : R.r(0.02, 0.05), R.r(0.1, 0.3)],
      packed ? 4 : 0,
    );
  };
  const solid = rec.events.filter((e) => e.kind !== 'dust');
  for (const ph of ['dive', 'dig', 'pull']) {
    const C = K[ph],
      E = solid.filter((e) => phaseOf(rec, e.t) === ph);
    if (!E.length || !C.perG) continue;
    const G = new Map();
    for (const e of E) {
      const key = [
        Math.floor(e.t / 0.05),
        Math.floor(e.p[0] / K.bunch),
        Math.floor(e.p[2] / K.bunch),
        Math.round(Math.atan2(e.v[2], e.v[0]) / 0.8),
      ].join();
      let g = G.get(key);
      if (!g) G.set(key, (g = { w: 0, L: [] }));
      g.w += e.m * (e.kind === 'clump' ? (e.hit ? 0.15 : 0.5) : 1);
      g.L.push(e);
    }
    const S2 = [...G.values()];
    for (const g of S2) {
      g.e = g.L.reduce((a, b) => (b.m > a.m ? b : a));
      g.w *= seen(g.e);
    }
    const tot = S2.reduce((a, g) => a + g.w, 0),
      want = Math.min(C.most * 64, tot * 1000 * C.perG),
      n = Math.max(1, Math.ceil(want / 48)),
      each = want / n / 64;
    count[ph] = Math.round(want);
    const W2 = S2.map((g) => g.w ** (ph === 'pull' ? K.pullFocus : 1.5)),
      t2 = W2.reduce((a, b) => a + b, 0);
    let acc = R();
    S2.forEach((g, i) => {
      acc += (n * W2[i]) / t2;
      const m = Math.floor(acc);
      acc -= m;
      for (let j = 0; j < m; j++) {
        const e = g.L[j % g.L.length],
          f = j >= g.L.length ? R.r(0.8, 1.08) : 1;
        handful(
          e.t + (j >= g.L.length ? R() * 0.03 : 0),
          [e.p[0], e.p[1] + 0.01, e.p[2]],
          e.v.map((x) => x * f),
          e.k,
          e.life,
          e.g,
          each * R.r(0.7, 1.3),
          R() < 0.55,
          ph === 'pull' ? K.pullSpread : 1,
        );
      }
    });
  }
  const hits = muzzle(rec, K, world),
    clumps = solid.filter((e) => e.kind === 'clump' && !hits(e));
  for (const e of clumps) {
    if (e.life < 0.12 || e.hit || !K[phaseOf(rec, e.t)].perG) continue;
    if (R() < K.shed) {
      const s = e.life * R.r(0.2, 0.5);
      handful(
        e.t + s,
        fly(e.p, e.v, e.k, s),
        velAt(e.v, e.k, s).map((x) => x * 0.85),
        3,
        0.3,
        e.g,
        0.2,
        true,
        1.5,
      );
    }
    if (!e.body && !e.rest && R() < K.burst) {
      const p = fly(e.p, e.v, e.k, e.life),
        v = velAt(e.v, e.k, e.life);
      handful(
        e.t + e.life,
        [p[0], e.g + 0.015, p[2]],
        [v[0] * 0.3, 0.5 + 0.2 * Math.abs(v[1]), v[2] * 0.3],
        3.5,
        0.25,
        e.g,
        0.3,
        false,
        3,
      );
    }
  }
  const path = (e, most) => {
    const hz = 40,
      P = [];
    for (let i = 0; i / hz <= Math.min(most, e.life) + 1e-6; i++) P.push(...toL(fly(e.p, e.v, e.k, i / hz)));
    return P;
  };
  for (const e of choose(
    clumps.filter((e) => !e.body && !e.hit && e.life > 0.15),
    K.soft,
    (e) => e.r * seen(e),
    R,
  ))
    add(
      2,
      3,
      e.t,
      path(e, 0.5),
      40,
      [clamp(e.r * 0.8, 0.008, 0.016), 1.15, R.r(4, 10) * (R() < 0.5 ? -1 : 1), 8],
      [R.r(1.0, 1.6), 1, R(), 0],
    );
  for (const e of choose(
    solid.filter(
      (e) => e.kind === 'grain' && e.life > 0.15 && phaseOf(rec, e.t) !== 'pull' && K[phaseOf(rec, e.t)].perG,
    ),
    K.knots,
    (e) => e.m,
    R,
  ))
    add(0, 3, e.t, path(e, K.life), 40, [clamp(e.r * 1.3, ...K.knotR), 0.04, 0.025, 1]);
  if (K.pull.perG)
    for (const e of choose(
      solid.filter((e) => e.kind === 'grain' && e.life > 0.15 && phaseOf(rec, e.t) === 'pull'),
      K.pullKnots,
      (e) => e.m * seen(e) ** 2,
      R,
    ))
      add(0, 3, e.t, path(e, K.pullLife), 40, [R.r(...K.pullKnotR), 0.05, 0.03, 1]);
  const D = rec.events.filter((e) => e.kind === 'dust' && K[phaseOf(rec, e.t)].perG),
    kept = choose(D, K.puffs, (e) => e.m, R);
  const scale = D.reduce((s, e) => s + e.m, 0) / (kept.reduce((s, e) => s + e.m, 0) || 1);
  let area = 0;
  if (K.dust > 0)
    for (const e of kept) {
      const a = Math.min(K.dustMax, e.m * 1000 * scale * K.dust);
      if (a < 0.001) continue;
      area += a;
      const p = toL(e.p),
        v = dirL(e.v),
        w = dirL(e.w || [0, 0, 0]),
        hz = 20,
        P = [],
        life = Math.min(K.dustLife, e.life);
      for (let i = 0; i / hz <= life; i++) {
        const t = i / hz,
          x = (1 - Math.exp(-5 * t)) / 5;
        P.push(
          p[0] + w[0] * t + (v[0] - w[0]) * x,
          Math.max(p[1], p[1] - 0.1 * t + (v[1] + 0.1) * x),
          p[2] + w[2] * t + (v[2] - w[2]) * x,
        );
      }
      add(1, 4, e.t, P, hz, [a, 0.03 * R.r(0.85, 1.2), 0.08 * R.r(0.85, 1.2), R.r(1.2, 1.6)], [0, 0, 0, 0.5]);
    }
  return { T: out, K, count: { ...count, dust: +area.toFixed(3) } };
}

export function attach(B, KX, rec, env, over) {
  const { T, K, count } = toTracks(rec, env, over);
  if (!T.length) return KX;
  const M = pack(T, B.t0),
    N0 = B.N,
    o0 = B.sm.length;
  const hd = new Float32Array((N0 + M.N) * HS),
    sm = new Uint32Array(o0 + M.sm.length),
    start = new Float32Array(N0 + M.N),
    ends = new Float32Array(M.N);
  hd.set(B.hd.subarray(0, N0 * HS));
  hd.set(M.hd, N0 * HS);
  sm.set(B.sm);
  sm.set(M.sm, o0);
  start.set(B.start.subarray(0, N0));
  start.set(M.start, N0);
  for (let i = 0; i < M.N; i++) {
    hd[(N0 + i) * HS] += o0;
    ends[i] = M.start[i] + (M.hd[i * HS + 2] - 1) / M.hd[i * HS + 3];
  }
  const mute = new Uint8Array(N0);
  let muted = 0;
  if (K.replace)
    for (let i = 0; i < N0; i++)
      if (B.hd[i * HS + 9] === 3) {
        mute[i] = 1;
        muted++;
      }
  const lower = (c, f) => {
    let [a, n] = M.ranges[c],
      b = a + n;
    while (a < b) {
      const m = (a + b) >> 1;
      if (M.start[m] < f) a = m + 1;
      else b = m;
    }
    return a;
  };
  const ctl = { on: true, muted, counts: M.ranges.map((r) => r[1]), grains: count };
  env.world.sharedSnowAir = ctl;
  return {
    B: { ...B, N: N0 + M.N, hd, sm, start, end: Math.max(B.end, M.end), total: o0 + M.total },
    fleck: KX ? KX.fleck : (c) => c,
    frame(dev, bH, bS) {
      KX?.frame(dev, bH, bS);
    },
    gather(c, t, out, nf, E, low) {
      const s0 = nf;
      if (KX) nf = KX.gather(c, t, out, nf, E, low);
      else for (let i = low(c, t - B.maxLen[c] - 0.1), e = low(c, t + 1e-5); i < e; i++) if (E[i] >= t) out[nf++] = i;
      if (!ctl.on || !M.ranges[c][1]) return nf;
      if (muted) {
        let w = s0;
        for (let i = s0; i < nf; i++) if (!mute[out[i]]) out[w++] = out[i];
        nf = w;
      }
      for (let i = lower(c, t - M.maxLen[c] - 0.1), e = lower(c, t + 1e-5); i < e; i++)
        if (ends[i] >= t) out[nf++] = N0 + i;
      return nf;
    },
  };
}

export function solidClumps(rec, list, over = {}, world) {
  const K = look(rec, over),
    R = rng(29);
  if (!K.clumps) return 0;
  const st = world?.fox?.hero?.state,
    cam = world?.film?.cameraAt;
  const headAt =
      st && cam
        ? (t) => {
            const s = st(t);
            return s.head || s.nose;
          }
        : null,
    eyeAt = headAt && ((t) => cam(t).position);
  const hits = muzzle(rec, K, world);
  const all = rec.events.filter((e) => e.kind === 'clump' && !hits(e));
  const L = [
    ...all.filter((e) => e.body || e.hit),
    ...choose(
      all.filter((e) => !e.body && !e.hit && e.life > 0.1),
      K.clumps,
      (e) => e.r * (phaseOf(rec, e.t) === 'pull' ? 1 - (1 - K.clear) * overFace(e, headAt, eyeAt) : 1),
      R,
    ),
  ];
  const made = [];
  for (const e of L) {
    const r = clamp(e.r * K.clumpK, ...K.clumpR),
      body = !!e.body;
    const q0 = body ? Array.from(e.q) : nrm([R() - 0.5, R() - 0.5, R() - 0.5, R() - 0.5]),
      ax = body ? nrm(Array.from(e.ax)) : nrm([R() - 0.5, R() - 0.5, R() - 0.5]);
    const rate = body ? e.rate : R.r(6, 16),
      sp = body ? Array.from(e.asp) : [R.r(1.1, 1.5), R.r(0.65, 0.95), R.r(0.8, 1.15)];
    const base = { r, comp: 0.2, vi: -1, off: [0, 0, 0], fwd: [1, 0, 0], sp, seed: e.seed, flat: 0.3, persist: 1 };
    const seg = (t0, T, p, v, k, q, a, w, o = {}) => {
      const c = { ...base, t0, att: t0, p, v, k, tl: t0 + T, end: t0 + T, q, ax: a, rate: w, child: true, ...o };
      made.push(c);
      return c;
    };
    if (e.hit) {
      if (e.life < 0.1) continue;
      seg(e.t, e.life, e.p, e.v, e.k, q0, ax, rate, { child: !!e.knocked });
      continue;
    }
    if (!body) {
      seg(e.t, e.life, e.p, e.v, e.k, q0, ax, rate, { child: false, end: e.t + e.life + 0.1, fade: 1 });
      continue;
    }
    const P = e.P,
      n = e.n,
      at = (i) => [P[i * 7], P[i * 7 + 1] - K.sink * r * Math.min(1, i / 6), P[i * 7 + 2]],
      qt = (i) => nrm([P[i * 7 + 3], P[i * 7 + 4], P[i * 7 + 5], P[i * 7 + 6]]);
    const T = Math.max(0.02, e.t1 - e.t);
    seg(e.t, T, e.p, reach(e.p, at(0), e.k, T), e.k, q0, ax, rate, { child: false });
    let i = 0,
      c = null;
    while (i < n - 1) {
      const j = Math.min(n - 1, i + K.seg),
        dt = (j - i) / e.hz,
        a = qt(i);
      let b = qt(j);
      let dq = qMul(b, [-a[0], -a[1], -a[2], a[3]]);
      if (dq[3] < 0) dq = dq.map((x) => -x);
      const s = Math.hypot(dq[0], dq[1], dq[2]),
        an = 2 * Math.atan2(s, dq[3]);
      c = seg(
        e.t1 + i / e.hz,
        dt,
        at(i),
        reach(at(i), at(j), 2, dt),
        2,
        a,
        s > 1e-6 ? [dq[0] / s, dq[1] / s, dq[2] / s] : [0, 1, 0],
        an / dt,
      );
      i = j;
    }
    if (!c) c = seg(e.t1, 0.02, at(0), reach(at(0), at(0), 2, 0.02), 2, qt(0), [0, 1, 0], 0);
    const hold = 0.03,
      z = at(n - 1);
    seg(c.tl, hold, z, reach(z, z, 2, hold), 2, qt(n - 1), [0, 1, 0], 0, {
      end: c.tl + hold + (e.gone && e.gone < c.tl + K.merge ? 0.08 : K.merge),
      fade: 1,
    });
  }
  let f = 0;
  for (let i = 0; i < list.length && f < made.length; i++) {
    const c = list[i];
    if (c.end <= c.t0 && c.att >= c.t0) list[i] = made[f++];
  }
  for (; f < made.length; f++) list.push(made[f]);
  return [L.length, made.length];
}

export function lyingClumps(rec, over = {}) {
  const K = look(rec, over),
    out = [];
  for (const e of rec.events)
    if (e.body && e.lie) {
      const o = (e.n - 1) * 7;
      out.push({
        t: e.t1 + (e.n - 1) / e.hz,
        x: e.P[o],
        z: e.P[o + 2],
        r: clamp(e.r * K.clumpK * 0.9, 0.009, 0.018),
        seed: e.seed,
      });
    }
  return out;
}

export function spoilCrumbs(rec, over = {}) {
  const K = look(rec, over),
    W = rec.win,
    n = W.n,
    F = rec.frames,
    last = F[F.length - 1].h,
    out = [];
  const most = K.crumbs ?? 80;
  if (!most) return out;
  const R = rng(41),
    C = [],
    rad = 3;
  for (let j = rad; j < n - rad; j++)
    for (let i = rad; i < n - rad; i++) {
      const k = j * n + i,
        h = last[k];
      if (h < 0.008) continue;
      let top = true,
        m = 0,
        c = 0;
      for (let b = -rad; b <= rad && top; b++)
        for (let a = -rad; a <= rad; a++) {
          const v = last[k + b * n + a];
          if (v > h) {
            top = false;
            break;
          }
          m += v;
          c++;
        }
      if (top) C.push({ k, h, w: (h - m / c + 0.004) * (0.5 + R()) });
    }
  C.sort((a, b) => b.w - a.w);
  const busy = rec.info.busy ? new Set(rec.info.busy) : null;
  for (const { k, h } of C) {
    if (out.length >= most) break;
    const x = W.x0 + (k % n) * W.cell,
      z = W.z0 + ((k / n) | 0) * W.cell;
    if (busy && busy.has(((k / n / 4) | 0) * 1000 + (((k % n) / 4) | 0))) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 0.025)) continue;
    let f = F.length - 1;
    while (f > 0 && F[f - 1].h[k] > 0.75 * h) f--;
    out.push({
      t: rec.times[f],
      x,
      z,
      r: clamp(0.007 + h * 0.08 + R() ** 1.5 * 0.006, 0.007, 0.015),
      seed: R(),
      tall: 0.55 + 0.25 * R(),
    });
  }
  return out;
}
