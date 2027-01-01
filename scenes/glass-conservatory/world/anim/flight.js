import { SPECIES } from './species.js';

const { sin, cos, abs, min, max, atan2, hypot, floor, ceil, PI, sqrt, round } = Math;
const TAU = 2 * PI,
  RAD = PI / 180,
  UP = [0, 1, 0],
  Z = [0, 0, 0];
const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, u) => a + (b - a) * u;
const ss = (u) => {
  u = cl(u);
  return u * u * (3 - 2 * u);
};
const sm = (a, b, x) => ss((x - a) / (b - a));
const num = (x, d) => (Number.isFinite(x) ? x : d);
const mad = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => mad(a, b, -1);
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const len = (a) => hypot(a[0], a[1], a[2]);
const dist = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const nrm = (a, f = UP) => {
  const l = len(a);
  return l > 1e-8 ? scl(a, 1 / l) : f;
};
const cap = (a, m) => (len(a) > m ? scl(a, m / len(a)) : a);
const mix3 = (a, b, u) => mad(a, sub(b, a), u);
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const by = (arr, key) =>
  arr
    .map((x) => [key(x), x])
    .sort((x, y) => x[0] - y[0])
    .map((x) => x[1]);
const wrap = (a) => a - TAU * round(a / TAU);
const v3 = (a, f) => (a && a.length >= 3 && isFinite(a[0] + a[1] + a[2]) ? [+a[0], +a[1], +a[2]] : f);
const yawOf = (d) => atan2(-d[2], d[0]);
const flat = (d, f = [1, 0, 0]) => nrm([d[0], 0, d[2]], f);
const qn = (q) => {
  const l = hypot(q[0], q[1], q[2], q[3]);
  return l > 1e-8 && isFinite(l) ? q.map((c) => c / l) : [0, 0, 0, 1];
};
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const rot = (q, v) => {
  const u = crs(q, v);
  return mad(mad(v, u, 2 * q[3]), crs(q, u), 2);
};
const qdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
const nlerp = (a, b, u, g = qdot(a, b) < 0 ? -1 : 1) => {
  const s = u * g;
  return qn(a.map((c, i) => c * (1 - u) + b[i] * s));
};

function ypr(y, p, r = 0) {
  const a = cos(y / 2),
    b = sin(y / 2),
    c = cos(p / 2),
    d = sin(p / 2),
    e = cos(r / 2),
    g = sin(r / 2);
  const x = b * d,
    yy = b * c,
    z = a * d,
    w = a * c;
  return [x * e + w * g, yy * e + z * g, z * e - yy * g, w * e - x * g];
}
const tiltTo = (u) => (u[1] < -0.999 ? [1, 0, 0, 0] : qn([u[2], 0, -u[0], 1 + u[1]]));

function rngFrom(a) {
  a |= 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function herm(a, b, t, o) {
  const h = b.t - a.t,
    u = h > 1e-9 ? cl((t - a.t) / h) : 1,
    w = 1 - u;
  const A = w * w * (1 + 2 * u),
    B = w * w * u * h,
    C = u * u * (3 - 2 * u),
    E = -u * u * w * h;
  for (let j = 0; j < 3; j++) o[j] = A * a.p[j] + B * a.v[j] + C * b.p[j] + E * b.v[j];
  return o;
}

const clip = (v, e, s, ...k) => ({ v, e, s, k }),
  CLIPS = [
    clip(1.1, 1, 0.7, [0.6, 1, 0.25, 1.15], [1, 0.8, 0, 0.85]),
    clip(1.15, 1.2, 0.9, [0.2, 0.1, 0.2, 1.2], [0.7, 0.3, 0.92, 1.1], [1, 0.35, 1, 0.75]),
    clip(1.1, 0, 1.05, [0.45, 0.4, -0.6, 1.05], [1, 0.7, -1, 1]),
    clip(1.2, 1.15, 1, [1, 0.25, 0.1, 1]),
    clip(0.85, 0.95, 0.95, [0.5, 0.6, -0.5, 0.9], [1, 1, 0.2, 1.1]),
    clip(0.5, 1.05, 0.8, [1, 0.6, -0.3, 1]),
  ];

const sty = (t, w, h, pace, soft, amp, irr, glide, ...wt) => ({ t, w, h, pace, soft, amp, irr, glide, wt });
const STYLE = {
  morpho: sty(0.68, 0.45, 0.5, 0.95, 1.1, 1, 0.03, 0.62, 1, 7, 0, 0.5, 0.8, 0),
  papilio: sty(0.55, 0.45, 0.26, 0.85, 1, 0.98, 0.05, 0.6, 2, 3, 0, 2.2, 1, 0.3),
  caligo: sty(0.6, 0.3, 0.16, 0.88, 1.05, 0.98, 0.06, 0.5, 2, 2, 0, 1.5, 3, 0.2),
  dryas: sty(0.5, 0.38, 0.2, 0.98, 1, 0.96, 0.07, 0.5, 2.2, 2.5, 0, 1.5, 2, 0.4),
  heliconius: sty(0.34, 0.24, 0.12, 0.98, 0.9, 0.9, 0.18, 0.33, 2.5, 2, 0, 0.8, 4, 1),
  siproeta: sty(0.42, 0.42, 0.22, 0.88, 0.85, 0.98, 0.07, 0.45, 3, 2.5, 0, 3, 1, 0.25),
  pierid: sty(0.3, 0.3, 0.22, 0.96, 0.75, 1, 0.14, 0.32, 5, 4, 0, 2, 0.8, 0.3),
};
const adv0 = (L, T, st) => (L * st.glide) / T;
const RATE = 30,
  NS = 20;

export function planFlights({ duration, seed = 1, rng, count, species, env, hero, cues } = {}) {
  const D = duration > 0 && duration < 1e4 ? +duration : 20;
  env = env || {};
  let sd = 2166136261;
  for (const c of String(seed)) sd = Math.imul(sd ^ c.charCodeAt(0), 16777619);
  if (typeof rng === 'function') sd ^= floor(num(rng(), 0) * 2 ** 31);
  const grid = (t) => round(t * RATE) / RATE,
    R = rngFrom(sd),
    rr = (a, b) => a + (b - a) * R(),
    one = (a) => a[floor(R() * a.length)],
    sgn = () => (R() < 0.5 ? -1 : 1);
  const SP = species && species.length ? species : SPECIES;
  const spIdx = (s) => {
    const i = typeof s === 'string' ? SP.findIndex((q) => q.id === s) : floor(num(s, 0));
    return ((i % SP.length) + SP.length) % SP.length;
  };
  const B0 = env.bounds || {},
    lo = v3(B0.min, [-5, 0, -5]),
    hi = v3(B0.max, [5, 6, 5]).map((c, j) => max(c, lo[j] + 0.1));
  const ext = sub(hi, lo),
    mid = mix3(lo, hi, 0.5);
  const inB = (p, m = 0) =>
    p.map((c, j) => {
      const e = min(m, ext[j] * 0.4);
      return cl(c, lo[j] + e, hi[j] - e);
    });
  const clr = env.clear
    ? (x, y, z) => {
        const c = +env.clear(x, y, z);
        return c > 0 ? c : 0;
      }
    : () => 2;
  const C = (p) => clr(p[0], p[1], p[2]);
  const sunAt = (p) => cl(num(env.sun ? env.sun(p[0], p[1], p[2]) : 0.5, 0.5));
  const windAt = (p, t) => cap(v3(env.wind ? env.wind(p[0], p[1], p[2], t) : Z, Z), 4);
  const delta = (a, t) => v3(env.anchorDelta ? env.anchorDelta(a, t) : Z, Z);
  const sunD = nrm(v3(env.sunDir, [0.3, 0.9, 0.3])),
    sunY = yawOf(sunD);
  const inside = (p) => dist(p, inB(p)) < 1e-6;
  const probes = Array.from({ length: 200 }, (_, i) => {
    const p = lo.map((c, j) => c + ext[j] * R());
    return { p, c: C(p), e: {}, i };
  });
  const cs = probes.map((q) => q.c).sort((a, b) => a - b);
  const M = cs[140] > 0.35 ? 0.23 : max(0.005, min(0.23, cs[199] * 0.5, cs[150] * 0.7 + 0.005));
  const K = cl(min(ext[0] + ext[2], ext[1] * 4) / 16, 0.2, 1);
  let free = probes.filter((q) => q.c >= M * 1.6);
  if (free.length < 6) free = probes.filter((q) => q.c >= M);
  if (!free.length) free = [probes.find((q) => q.c === cs[199])];
  function los(a, b, m = M) {
    const L = dist(a, b),
      d = sub(b, a);
    for (let s = 0; ;) {
      const u = L > 0 ? min(1, s / L) : 1,
        c = clr(a[0] + d[0] * u, a[1] + d[1] * u, a[2] + d[2] * u);
      if (c < m) return false;
      if (u >= 1) return true;
      s += max(c - m * 0.6, m * 0.7, L / 80);
    }
  }
  const grad = ([x, y, z], e = 0.04) =>
    nrm([
      clr(x + e, y, z) - clr(x - e, y, z),
      clr(x, y + e, z) - clr(x, y - e, z),
      clr(x, y, z + e) - clr(x, y, z - e),
    ]);
  const open = (p) => C(p) >= M && inside(p);
  const nearest = (p) => by(free, (q) => dist(q.p, p)).map((q) => [dist(q.p, p), q]);
  const memo = new Map();
  const RM = M * 1.6,
    roomy = (p) => C(p) >= RM && inside(p);
  function escape(p, dir = UP) {
    if (roomy(p)) return p;
    const key = p.join();
    if (memo.has(key)) return memo.get(key);
    let best;
    for (const need of [RM, M * 1.2])
      for (let d = 0.08; d < 1.8 && !best; d += 0.12)
        for (let j = 0; j < 14; j++) {
          const u = j > 1 ? nrm([cos(j * 2.4), (j % 4) * 0.4 - 0.25, sin(j * 2.4)]) : j ? UP : nrm(dir),
            q = mad(p, u, d);
          if (inside(q) && C(q) >= need && los(mix3(p, q, 0.2), q, M / 5)) {
            best = q;
            break;
          }
        }
    memo.set(key, (best ||= by(free, (q) => dist(q.p, p))[0].p));
    return best;
  }
  const plen = (r) => r.reduce((s, p, i) => (i ? s + dist(r[i - 1], p) : 0), 0);
  function route(a, b) {
    const m = M * 0.95;
    if (los(a, b, m)) return [a, b];
    const c = mix3(a, b, 0.5),
      g = grad(c),
      L = dist(a, b);
    for (let i = 0; i < 8; i++) {
      const w = inB(
        mad(
          c,
          nrm(mad(i & 4 ? UP : g, [rr(-1, 1), rr(0, 1), rr(-1, 1)])),
          (0.35 + 0.25 * (i & 3)) * (L * 0.5 + 0.5 * K),
        ),
        M,
      );
      if (C(w) > M && los(a, w, m) && los(w, b, m)) return [a, w, b];
    }
    const link = (p, fn) => {
      let k = 0;
      for (const [d, q] of nearest(p).slice(0, 30))
        if (los(p, q.p, M * 0.85)) {
          fn(q, d);
          if (++k > 4) break;
        }
    };
    const goal = new Set(),
      prev = new Map(),
      todo = [];
    let end;
    link(b, (q) => goal.add(q));
    link(a, (q, d) => {
      prev.set(q, null);
      todo.push([d + dist(q.p, b), q, d]);
    });
    for (let it = 0; it < 100 && todo.length && goal.size; it++) {
      todo.sort((x, y) => y[0] - x[0]);
      const [, q, g0] = todo.pop();
      if (goal.has(q)) {
        end = q;
        break;
      }
      for (const [d, o] of q.nb || (q.nb = nearest(q.p).slice(1, 12))) {
        if (prev.has(o)) continue;
        if ((q.e[o.i] ??= o.e[q.i] = los(q.p, o.p, m))) {
          prev.set(o, q);
          todo.push([g0 + d + dist(o.p, b), o, g0 + d]);
        }
      }
    }
    if (!end) return null;
    const r = [b],
      out = [a];
    for (let q = end; q; q = prev.get(q)) r.unshift(q.p);
    for (let i = 0; i < r.length;) {
      let j = r.length - 1;
      while (j > i && !los(out.at(-1), r[j], M * 0.85)) j--;
      out.push(r[j]);
      i = j + 1;
    }
    return out;
  }
  const AN = [],
    NF = ceil(D * RATE) + 3,
    occ = new Float32Array(ceil(D * 4) + 8);
  (env.anchors || []).forEach((a, i) => {
    const pos = a && v3(a.pos);
    if (!pos) return;
    const up = nrm(v3(a.up, UP));
    let ap = v3(a.approach, mad(pos, up, 0.4));
    if (dist(ap, pos) < 0.05) ap = mad(pos, up, 0.4 * K);
    AN.push({
      i,
      kind: a.kind || 'perch',
      pos,
      up,
      ap,
      ex: escape(ap, sub(ap, pos)),
      sun: cl(num(a.sun, sunAt(ap))),
      bk: [],
      tilt: tiltTo(up),
    });
  });
  for (let i = AN.length - 1; i >= 0; i--) if (!roomy(AN[i].ex)) AN.splice(i, 1);
  for (const a of AN) {
    a.far = dist(a.ap, a.ex);
    a.near = AN.filter((b) => dist(a.pos, b.pos) < 0.08);
  }
  const isFree = (a, t0, t1, pad = 1) => !a.near.some((b) => b.bk.some((k) => k[1] > t0 - pad && k[0] < t1 + pad));
  const span = (t0, t1, f) => {
    for (let b = max(0, floor(t0 * 4)); b <= min(occ.length - 1, floor(t1 * 4)); b++) f(b);
  };
  const book = (a, t0, t1) => {
    a.bk.push([t0, t1]);
    if (t0 < D) span(t0, t1, (b) => occ[b]++);
  };
  const load = (t0, t1, pk) => {
    let s = 0,
      n = 0;
    span(t0, max(t0, min(t1, D)), (b) => {
      s = pk ? max(s, occ[b]) : s + occ[b];
      n++;
    });
    return pk ? s : n ? s / n : 0;
  };
  const H = (hero || []).filter((h) => h && typeof h.pose === 'function');
  const N = max(H.length, floor(num(count, 12)));
  const pool = [];
  for (let r = 0; r < 8; r++) SP.forEach((q, i) => (num(q && q.count, 2) > r ? pool.push(i) : 0));
  if (!pool.length) pool.push(0);
  const floorY = abs(lo[1]) < 0.8 ? 0 : lo[1];
  function cast(i, si, h) {
    const q = { ...SPECIES[4], stand: 0, ...SP[si] },
      st = STYLE[q.id] || STYLE.dryas,
      va = () => rr(0.92, 1.08);
    const alt = q.alt && isFinite(q.alt[1]) ? q.alt : [0.6, 2];
    let a0 = cl(floorY + alt[0], lo[1], hi[1]),
      a1 = cl(floorY + alt[1], lo[1], hi[1]);
    if (a1 - a0 < 0.5 * K) {
      a0 = lo[1] + ext[1] * 0.15;
      a1 = lo[1] + ext[1] * 0.6;
    }
    return {
      i,
      si,
      id: q.id,
      st,
      h,
      bask: q.bask,
      a0,
      a1,
      alt: rr(a0, a1),
      seed: R(),
      scale: va(),
      stand: q.stand || 0.2 * q.R,
      v: 0.95 * q.speed * st.pace * va() * (0.6 + 0.4 * K),
      hz: q.hz * va() * (q.id === 'morpho' ? 0.92 : 1),
      mid: ((q.top + q.bot) / 2) * RAD,
      pitch: q.pitch * RAD,
      glide: q.glide * va(),
      beta: cl((90 - q.beta) * RAD * 0.6, 0, 0.4),
      bob: cl(0.004 + q.R * 0.13, 0.008, 0.013) * va(),
      debt: rr(0, 0.3),
      yaw: rr(-3, 3),
      aps: [],
      tl: [],
      t: 0,
    };
  }
  const F = Array.from({ length: N }, (_, i) =>
    cast(i, H[i] ? spIdx(H[i].species) : pool[(i - H.length) % pool.length], H[i]),
  );
  const shut = (f) => f.bask === 'closed';
  const kindOf = (f, a) =>
    a.kind === 'bloom'
      ? 'feed'
      : a.sun > 0.45 && !(f.bask === 'mixed' && f.seed < 0.3) && f.id !== 'caligo'
        ? 'bask'
        : 'rest';
  const seat = (a, f) => mad(a.pos, a.up, f.stand);
  const offBand = (f, p) => max(0, f.a0 - p[1], p[1] - f.a1);
  const ahead = (f, p) => (f.dir ? dot(flat(sub(p, f.p), Z), f.dir) : 0);
  let fb;
  function roam(f, from, want, bias, any) {
    let best,
      bs = -1e9;
    fb = 0;
    const th0 = f.dir && any ? atan2(f.dir[2], f.dir[0]) : rr(0, TAU);
    for (let k = 0; k < 20; k++) {
      const th = th0 + rr(-1, 1) * (0.6 + k * 0.15),
        y = bias ? bias[1] : mix(f.alt, rr(f.a0, f.a1), 0.8),
        u = (k > 13 ? 0.6 : rr(0.85, 1.2)) * want;
      const p = inB(
          mad(from, [cos(th) * u, cl(mix(y, from[1], 0.4) - from[1] + rr(-0.1, 0.1), -0.5 * u, 0.5 * u), sin(th) * u]),
          M,
        ),
        c = C(p);
      if (c < RM) continue;
      const s =
        -2.5 * abs(dist(p, from) / (want + 0.1) - 1) -
        3 * offBand(f, p) -
        (c > 1.9 || c < M * 1.6 ? 0.5 : 0) -
        (bias ? dist(p, bias) : 0) +
        (any ? ahead(f, p) : 0) +
        R() * 0.6;
      if (s > bs && los(from, p, M * 0.95)) {
        bs = s;
        best = p;
      }
    }
    if (any && !best)
      best = by(free, (q) => abs(dist(q.p, from) - want * 0.6))
        .slice(0, 3)
        .find((q) => (fb = route(from, q.p)))?.p;
    if (any && !best) best = roam(f, from, want * 0.5, 0, 0);
    if (any && !best) {
      let a0 = 0;
      for (let j = 0; j < 24; j++) {
        const q = inB(mad(from, nrm([cos(j * 2.4), (j % 5) * 0.3 - 0.3, sin(j * 2.4)]), 0.5 * K), M),
          c = C(q);
        if (c > a0 && c > C(from) && los(from, q, min(M * 0.95, C(from) * 0.7))) {
          a0 = c;
          best = q;
          fb = [from, q];
        }
      }
      if (!best)
        best = by(free, (q) => abs(dist(q.p, from) - 2 * K))
          .slice(3, 9)
          .find((q) => (fb = route(from, q.p)))?.p;
    }
    return best || (any ? from : null);
  }
  function hp(f, t) {
    const P = f.h.pose(t) || [],
      q = qn([P[4], P[5], P[6], P[7]]);
    return { p: mad(v3(P, f.hm || mid), rot(q, UP), f.stand - num(f.h.height, f.stand)), q };
  }
  const vel = (f, t) => cap(scl(sub(hp(f, t + 0.06).p, hp(f, t).p), 16.7), 2);
  for (const f of F) {
    const h = f.h;
    if (!h) continue;
    const l0 = num(h.landAt, num(h.approachAt, D / 2)),
      a0 = min(l0, num(h.approachAt, l0)),
      l1 = max(l0, num(h.leaveAt, l0 + 4)),
      a1 = max(l1, num(h.goneAt, l1));
    const m = hp(f, (l0 + l1) / 2),
      s = hp(f, a0),
      e = hp(f, a1);
    f.hm = m.p;
    const near = by(
      AN.filter((a) => dist(a.pos, m.p) < 0.15),
      (a) => dist(a.pos, m.p),
    )[0];
    const a = near || { i: -1, kind: 'perch', pos: m.p, ap: m.p, up: rot(m.q, UP), sun: sunAt(m.p), bk: [] };
    book(a, a0, a1);
    f.aps.push(
      (f.ap = {
        hero: 1,
        a,
        t0: a0,
        t1: a1,
        l0,
        l1,
        s,
        e,
        p0: s.p,
        p1: e.p,
        v0: a0 < l0 ? vel(f, a0) : Z,
        v1: a1 > l1 ? vel(f, a1 - 0.06) : Z,
      }),
    );
  }
  const gapT = (f, a, b) => (dist(a, b) * 1.5) / f.v + 1.2;
  const fits = (f, x) =>
    f.aps.every((o) => (o.t1 <= x.t0 ? x.t0 - o.t1 >= gapT(f, o.p1, x.p0) : o.t0 - x.t1 >= gapT(f, x.p1, o.p0)));
  for (const c of (cues || []).filter((c) => c && isFinite(c.t) && v3(c.near)).sort((x, y) => x.t - y.t)) {
    const t = cl(c.t, 0, D),
      near = v3(c.near),
      want = c.species == null ? -1 : spIdx(c.species),
      bask = c.kind === 'bask';
    let cs2 = F.filter((f) => !f.h);
    if (want >= 0 && !cs2.some((f) => f.si === want)) {
      const f = cs2.find((f) => !f.aps.length);
      if (f) Object.assign(f, cast(f.i, want));
    }
    cs2 = by(cs2, (f) => (want >= 0 && f.si !== want ? 9 : 0) + f.aps.length + (bask && shut(f) ? 2 : 0) + R() * 0.5);
    if (c.kind === 'fly') {
      const p = escape(near),
        x = { t0: grid(t), t1: grid(t), p0: p, p1: p },
        f = cs2.find((f) => fits(f, x));
      if (f) f.aps.push(x);
    } else
      for (const a of by(AN, (a) => dist(a.pos, near) + (bask ? 1.5 - 1.5 * a.sun + (a.kind === 'bloom') : 0)).slice(
        0,
        10,
      )) {
        const t0 = t < 1.5 ? 0 : grid(t - 0.4),
          t1 = grid(t + rr(4, 6)),
          x = { a, t0, t1, p0: a.ex, p1: a.ex };
        const f = isFree(a, t0, t1) && (N < 2 || load(t0, t1, 1) < N - 1) && cs2.find((f) => fits(f, x));
        if (f) {
          if (bask) x.kind = 'bask';
          f.aps.push(x);
          book(a, t0, t1);
          break;
        }
      }
  }
  const homes = [];
  const spread = (f) => {
    const p = by(
      Array.from({ length: 16 }, () => {
        const q = one(free).p,
          p = [q[0], mix(q[1], rr(f.a0, f.a1), 0.85), q[2]];
        return C(p) < RM ? q : p;
      }),
      (p) => offBand(f, p) - min(4, ...homes.map((h) => dist(h, p))),
    )[0];
    homes.push(p);
    return p;
  };
  const lim = N < 2 ? 1 : min(N - 1, ceil(N * 0.62));
  const go = (f, t1, p, x) => {
    if (t1 > f.t) {
      f.tl.push({ fly: 1, t0: f.t, t1, a: f.at, p0: f.p, p1: p, v0: f.v0, ...x });
      f.dir = flat(sub(p, f.p), f.dir);
      f.t = t1;
      f.at = f.v0 = null;
    }
    f.p = p;
  };
  const sit = (f, x) => {
    x.kind ||= kindOf(f, x.a);
    f.tl.push(x);
    f.t = max(f.t, x.t1);
    f.p = x.p1 || x.a.ex;
    f.last2 = f.last;
    f.last = x.a;
    f.at = !x.hero && x.a;
    f.v0 = x.v1;
    f.lt = x.t1;
  };
  const keep = (f, x) => {
    if (x.a) x.kind ||= kindOf(f, x.a);
    const S = f.tl.at(-1),
      to = x.p0 || x.a.ex,
      need = (dist(f.p, to) * 1.7) / f.v + 1.5 + (x.a ? 1 : 0);
    if (f.at && S && S.a === f.at && x.t0 - f.t > need + 0.8 && isFree(f.at, f.t, x.t0, 1)) {
      const e = grid(x.t0 - need);
      f.at.bk.push([f.t, e]);
      span(f.t, min(e, D), (b) => occ[b]++);
      S.t1 = f.t = f.lt = e;
    }
    go(f, x.t0, x.p0 || x.a.ex, x.hero ? { v1: x.v0 } : x.a ? { b: x.a, kind: x.kind, r: x.r } : {});
    if (x.a) sit(f, x);
  };
  function choose(f, t0, t1, want, now) {
    const c = [];
    for (const a of AN) {
      const d = dist(a.ex, f.p);
      if (a === f.last || a === f.last2 || a.far > 1 || d > (now ? 5 : want * 1.6 + 0.5) || d < (now ? 0 : want * 0.6))
        continue;
      let s =
        (-3 * abs(d - want)) / (want + 0.4) +
        (f.at || now ? 0 : 1.5 * ahead(f, a.ex)) -
        a.far -
        offBand(f, a.pos) +
        1.2 * R();
      s +=
        a.kind === 'bloom'
          ? f.bask === 'flutter'
            ? 2.4
            : 1.8
          : f.id === 'caligo'
            ? -a.sun
            : a.sun * (shut(f) ? 0.8 : 1.7) - (a.kind === 'ground' ? 0.3 : 0);
      if (isFree(a, t0, t1)) c.push([s, a]);
    }
    for (const [, a] of c.sort((x, y) => y[0] - x[0]).slice(0, 3)) {
      if (now) return [a];
      const r = route(f.p, a.ex);
      if (r && plen(r) < want * 1.8 + 0.5 && plen(r) < 1.8 * dist(f.p, a.ex) + 0.5) return [a, r];
    }
  }
  for (const f of F) {
    f.aps.sort((x, y) => x.t0 - y.t0);
    const x = f.aps[0];
    f.p = spread(f);
    if (x && x.t0 <= 0) {
      keep(f, f.aps.shift());
      continue;
    }
    if (x) f.p = roam(f, escape(x.p0), min(4, x.t0 * f.v * 0.5) * K + 0.2) || escape(x.p0);
    const t1 = grid(rr(1.3, x ? min(8, max(1.5, x.t0 - 3)) : 8));
    if (N > 1 && (!x || x.t0 > 5) && load(0, t1, 1) < N * 0.5 && R() < 0.7) {
      const a = choose(f, 0, t1, 0.3, 1)?.[0];
      if (a) {
        book(a, 0, t1);
        sit(f, { a, t0: 0, t1 });
      }
    }
  }
  for (;;) {
    const f = F.reduce((a, b) => (b.t < D && (!a || b.t < a.t) ? b : a), null);
    if (!f) break;
    const x = f.aps[0],
      spare = x ? x.t0 - f.t - gapT(f, f.p, x.p0) - 0.5 : 99;
    if (spare < 1.6) {
      keep(f, f.aps.shift());
      continue;
    }
    const ovh = (f.at ? 0.7 : 0) + 1.5,
      up = f.t - (f.at ? f.t : f.lt || -1);
    let tf = min(spare, ovh + rr(0.2, 1.8) + (1.7 * K) / f.v),
      stay = rr(3.5, 9.5);
    if (x) stay = min(stay, spare - tf);
    let tl = grid(f.t + tf);
    const te = tl + stay,
      busy = load(tl, tl + 2) / N;
    if (AN.length && stay > 2.5 && load(tl, te, 1) < lim && busy < 0.6 + up * 0.025 + rr(-0.05, 0.05)) {
      const ch = choose(f, f.t + ovh, te + 1.5, max(0.2, (tf - ovh) * f.v * 0.72));
      if (ch) {
        const [a, r] = ch;
        tl = grid(f.t + cl(plen(r) / (f.v * 0.72) + (a.far + (f.at?.far || 0)) / f.v + ovh - 0.45, 1.9, 12));
        let t2 = grid(tl + stay);
        if ((f.seed * 13) % 1 < 0.4)
          for (let t = tl + 2; t < min(t2, D); t += 0.4)
            if (len(windAt(a.ap, t)) > 1.9 + f.seed * 0.4) {
              t2 = min(t2, grid(t + rr(0, 0.8)));
              break;
            }
        if (
          isFree(a, tl, t2) &&
          (tl > D || load(tl, t2, 1) < lim) &&
          (!x || (t2 <= x.t0 - gapT(f, a.ex, x.p0) && route(a.ex, escape(x.p0))))
        ) {
          book(a, tl, t2);
          keep(f, { a, r, t0: tl, t1: t2 });
          continue;
        }
      }
    }
    const d = min(max(2.4, spare), rr(2.6, 4) + (f.at ? 0.5 : 0)),
      p = roam(f, f.p, d * f.v * 0.8, x && mix3(f.p, escape(x.p0), min(1, d / (x.t0 - f.t))), 1);
    go(
      f,
      grid(
        f.t +
          (x && spare < 4
            ? d
            : max(d * 0.8, fb && plen(fb) / f.v + 0.8, dist(f.p, p) / (f.v * 0.8)) + (f.at?.far || 0) / f.v),
      ),
      p,
      { r: fb },
    );
  }
  function cruise(f, r, t0, T, keys, T0) {
    const st = f.st,
      cum = [0];
    r.forEach((p, i) => i && cum.push(cum[i - 1] + dist(r[i - 1], p)));
    const L = cum[cum.length - 1],
      out = [],
      m = M * 0.9;
    const at = (s) => {
      let i = 1;
      while (i < r.length - 1 && cum[i] < s) i++;
      return [mix3(r[i - 1], r[i], cl((s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1))), i];
    };
    const tort = cl((f.v * T) / (L + 0.05), 1, 1.8);
    let s = 0,
      used = 0,
      cur = r[0],
      cb = r[0],
      cI = 1,
      ox = Z,
      side = sgn(),
      prev = -1,
      fw = flat(sub(r[1], r[0])),
      wt = 0,
      mood = 0,
      lv = 0;
    while (L > 0.02 ? s < L - 1e-4 : used < T) {
      const w = st.wt.slice(),
        oy = ox[1],
        H0 = st.h * K;
      if (used > mood) {
        mood = used + rr(0.6, 3);
        lv = rr(-1, 1);
      }
      if (prev >= 0) w[prev] *= prev === 1 ? 0.8 : 0.7;
      w[1] *= cl(1.2 - (2.2 * oy) / H0 + lv, 0.1, 3) * 0.7;
      w[4] *= 1.3;
      w[3] *= 0.6;
      w[5] *= tort > 1.7 ? 1.5 : 0.3;
      if (tort > 1.5) {
        w[1] *= 0.6;
        w[4] *= 1.6;
      }
      let x = R() * w.reduce((a, b) => a + b),
        ci = max(
          0,
          w.findIndex((v) => (x -= v) < 0),
        );
      const ahead = sub(at(s + (L * st.glide) / T)[0], at(s)[0]);
      if (
        prev !== 2 &&
        ahead[1] < 0.2 * len(ahead) + 0.02 &&
        adv0(L, T, st) > 0.12 * K &&
        R() < f.glide * 3.6 + f.debt * 1.2 + 0.4 * lv
      )
        ci = 2;
      const cp = CLIPS[ci],
        gl = ci === 2;
      let dur = gl
        ? cl(st.glide * (0.55 + R() ** 1.5 * 0.9) + 0.1, 0.33, 0.78)
        : st.t * (0.55 + 1.5 * R() * R() + 0.3 * R()) * (ci === 5 ? 1.4 : 1);
      f.debt = cl(f.debt + (gl ? -dur * (0.85 - f.glide) : dur * f.glide), -0.8, 1);
      const speed = f.v * cp.v * rr(0.9, 1.12),
        A = at(s)[0];
      let adv = min(L - s, (L * dur * cp.v) / T);
      if (L > 0.02 && L - s - adv < 0.15 * K) {
        dur *= (L - s) / adv;
        adv = L - s;
      } else if (adv && s + adv > cum[cI] && cum[cI] - s > 0.6 * adv) {
        dur *= (cum[cI] - s) / adv;
        adv = cum[cI] - s - 1e-3;
      }
      const B = at(s + adv)[0];
      fw = flat(sub(B, A), fw);
      const sd = [-fw[2], 0, fw[0]],
        ol = dot(ox, sd);
      side = abs(ol) > st.w * K * 0.8 ? -Math.sign(ol) : R() < 0.55 ? -side : side;
      const arc = speed * dur,
        acc = cl(1 + (used - wt) * 2, 0.3, 2);
      const room = cl(sqrt(max(0, arc * arc - adv * adv)) * 1.3 * acc, 0.3 * arc, 0.8 * K);
      const v = 0.35 + 1.5 * R() ** 2,
        W = min(st.w * K * (0.6 + R()) * acc, room, 0.25 * K + adv),
        Hh = min(
          gl ? mix(room * 0.8, 0.5 * K, 0.5) : room * 0.8,
          gl ? max(0.1, dur * rr(0.4, 0.7) + max(0, ahead[1])) : H0 * v * acc * (ci === 1 ? 1.15 : 0.8),
          gl ? max(0.3 * adv, 0.06) : 9,
          0.42 * arc + 0.03,
        );
      const wd = windAt(A, T0 + t0 + min(used, T));
      const gs = len(wd),
        base = mad(scl(ox, ci === 0 ? 0.55 : 0.7), cap(wd, 2), 0.08 * K),
        yy = ci === 0 || ci === 4 ? rr(-1.3, 1.3) - oy / H0 : ci === 3 ? rr(-3, 1.5) : 1;
      base[1] = gl ? max(oy, -1.3 * H0) : cl(mix(oy, lv * H0 * 0.6, 0.25), -1.3 * H0, 1.3 * H0);
      let u0 = 0;
      cp.k.forEach(([u, l, y, pc], j) => {
        if (j < cp.k.length - 1) u += rr(-0.1, 0.1);
        const [bp, ii] = at(s + adv * u);
        const fade = L > 0.02 ? cl((L - s - adv * u) / (0.7 * K)) : cl((T - used - dur * u) / 0.8);
        const o = cap(scl(mad(mad(base, sd, side * l * W), UP, y * Hh * yy), fade), K);
        let p = null;
        for (let k = 1; k > 0.2 && fade > 0; k *= 0.5) {
          const q = mad(bp, o, k);
          if (inside(q) && C(q) >= M && los(cur, q, m) && los(q, r[ii], m) && los(q, bp, m)) {
            p = q;
            break;
          }
        }
        if (!p) {
          p = bp;
          if (!los(cur, bp, m * 0.95))
            for (const v of [cb, ...r.slice(cI, ii)]) {
              const dd = dist(cur, v);
              if (dd > 0.01) out.push({ p: v, w: dd / speed, e: cp.e, s: 0.8 });
              cur = v;
            }
        }
        const d = dist(cur, p);
        out.push({
          p,
          w: max(d / (speed * pc * (0.75 + 0.25 * fade)), dur * (ci === 5 ? 0.7 : 0.2) * (u - u0)),
          e: gs > 1.4 || (gl && p[1] > cur[1] - 0.1 * Hh) ? max(1, cp.e) : cp.e,
          s: st.soft * cp.s,
          gs,
        });
        cur = p;
        cb = bp;
        cI = ii;
        u0 = u;
        ox = sub(p, bp);
        wt += out[out.length - 1].w;
      });
      s += adv;
      used += dur;
      prev = ci;
    }
    if (dist(cur, r.at(-1)) > 1e-6 || !out.length)
      out.push({ p: r.at(-1), w: max(0.1, dist(cur, r.at(-1)) / f.v), e: 1, s: 1 });
    let q0 = r[0];
    for (const k of out) {
      k.d = dist(q0, k.p);
      q0 = k.p;
    }
    for (let it = 0; it < 3; it++) {
      const sc = T / out.reduce((a, k) => a + k.w, 0);
      for (const k of out) k.w = max(k.w, k.d / (1.5 * f.v) / sc);
    }
    const tot = out.reduce((a, k) => a + k.w, 0);
    for (const k of out) {
      k.t = t0 += (k.w / tot) * T;
      keys.push(k);
    }
  }
  function flight(f, S) {
    const T = S.t1 - S.t0,
      keys = [],
      push = (t, p, o) => keys.push({ t, p, e: 1, s: 1, ...o }) && keys.at(-1);
    const p0 = S.a ? seat(S.a, f) : S.p0,
      p1 = S.b ? seat(S.b, f) : S.p1;
    push(0, p0, {
      v: S.a
        ? mad(scl(nrm(sub(S.a.ap, p0)), 0.3 * min(1, T / 3)), UP, 0.1)
        : S.v0 || (S.t0 <= 0 && los(p0, mad(p0, nrm(sub(p1, p0), Z), 0.3)) ? scl(nrm(sub(p1, p0), Z), f.v * 0.6) : Z),
      fl: S.a ? 0.2 : 0,
    });
    const A = S.a ? S.a.ex : escape(p0),
      B = S.b ? S.b.ex : escape(p1),
      ex = (a, p) => dist(p, a.ap) + dist(a.ap, a.ex);
    let r = (S.r || route(A, B) || [A, B]).slice();
    let ta = A === p0 ? 0 : S.a ? 0.1 + ex(S.a, p0) / max(0.8, f.v) : 0.2 + (1.3 * dist(A, p0)) / f.v;
    let tb = B === p1 ? 0 : S.b ? rr(0.3, 1) + ex(S.b, p1) / max(0.55, f.v * 0.65) : 0.2 + (1.3 * dist(B, p1)) / f.v;
    const fit = min(1, (T * 0.85) / (ta + tb + 1e-6), max(0.65, T / (ta + tb + (1.3 * plen(r)) / f.v)));
    S.ta = ta *= fit;
    tb *= fit;
    if (S.a) {
      const ua = S.a.far > 0.03 ? cl(1 - S.a.far / ex(S.a, p0), 0.2, 0.85) : 1;
      push(ta * ua * 0.35, mix3(p0, S.a.ap, 0.4), { e: 1.3, tight: 1, fl: 0.25 });
      if (ua < 1) push(ta * ua, S.a.ap, { e: 1.25, tight: 1, s: 0.6 });
      push(ta, A, { e: 1.2, tight: 1, fl: 0.1 });
    } else if (ta) push(ta, A, { tight: 1 });
    const tc = T - ta - tb;
    if (S.b && tc > 2 && plen(r) < tc * f.v * 0.62 && R() < 0.8) {
      const fw = flat(sub(B, r.at(-2))),
        sg = sgn() * rr(0.3, 0.45) * K,
        circ = R() < 0.45;
      const pts = (
        circ
          ? [
              [0.2, 0.7],
              [-0.6, 1],
              [-0.8, 0.1],
            ]
          : [
              [1, 0.5],
              [0.5, 1.1],
            ]
      ).map(([u, l]) => mad(mad(B, fw, u * abs(sg)), [-fw[2] * sg, 0.1 * K, fw[0] * sg], l));
      const ring = [circ ? r.at(-2) : B, ...pts, B];
      if (ring.every((p, i) => !i || (open(p) && los(ring[i - 1], p))))
        r = [...r.slice(0, circ ? -1 : r.length), ...pts, B];
    }
    const want = max(tc * f.v * 0.78, r.length === 2 && dist(A, B) > 1.5 * K ? 1.1 * dist(A, B) : 0);
    for (let k = 0, L = plen(r); k < 16 && want - L > 0.15 * K; k++) {
      let j = 0,
        jl = 0;
      for (let i = 0, l; i < r.length - 1; i++) if ((l = dist(r[i], r[i + 1]) * rr(1, 1.5)) > jl) [j, jl] = [i, l];
      const a = r[j],
        b = r[j + 1],
        d = dist(a, b),
        more = min(want - L, 3 * K),
        th = rr(0, TAU),
        c = mix3(a, b, rr(0.35, 0.65));
      const w = mad(c, [cos(th), rr(-0.25, 0.25), sin(th)], 0.5 * sqrt(more * (more + 2 * d)) * rr(0.8, 1.2)),
        g = dist(a, w) + dist(w, b) - d;
      if (
        g < more * 1.1 + 0.2 * K &&
        (k > 10 || (offBand(f, w) <= offBand(f, c) + 0.2 && (d < 0.5 || dot(nrm(sub(w, a)), nrm(sub(b, w))) > 0.1))) &&
        C(w) > M &&
        inside(w) &&
        los(a, w) &&
        los(w, b)
      ) {
        r.splice(j + 1, 0, w);
        L += g;
      }
    }
    const rc = [r[0]];
    for (let i = 1; i < r.length - 1; i++) {
      const u = mix3(r[i], r[i - 1], min(0.4, 0.35 / dist(r[i], r[i - 1]))),
        w = mix3(r[i], r[i + 1], min(0.4, 0.35 / dist(r[i], r[i + 1])));
      rc.push(...(los(u, w) ? [u, w] : [r[i]]));
    }
    rc.push(B);
    cruise(f, rc, ta, tc, keys, S.t0);
    let end = keys.at(-1);
    if (S.b) {
      const b = S.b,
        t0 = end.t,
        q0 = t0 + (b.far > 0.03 ? (0.8 * tb * b.far) / ex(b, p1) : 0),
        st2 = R(),
        n = st2 < 0.3 ? 1 : 2 + (st2 > 0.7);
      const hov = (T - q0) * rr(0.1, 0.25) + 0.15 * n,
        z = rr(0.025, 0.06) * K,
        sd = nrm(crs(sub(b.ap, p1), [0.2, 1, 0.1]), [1, 0, 0]),
        deep = rr(0.3, 0.5);
      S.look = t0;
      S.legs = rr(0.45, 0.85);
      S.turn = rr(0.2, 1);
      if (q0 > t0) push(q0, b.ap, { tight: 1, s: 0.8 });
      const look = (tt, u, l, y, fl) => {
        const c = mix3(b.ap, p1, u),
          p = mad(mad(c, sd, l * z), b.up, y * z);
        push(tt, C(p) >= C(c) * 0.8 ? p : c, { e: 1.05, tight: 1, fl });
      };
      for (let i = 1; i <= n; i++)
        look(q0 + (hov * i) / n, deep * (n > 2 && i === 2 ? 1.5 : i / n), rr(-1.4, 1.4), rr(-0.3, 1), rr(0.1, 0.3));
      look(mix(q0 + hov, T, rr(0.4, 0.6)), rr(0.75, 0.88), rr(-0.5, 0.5), rr(0.3, 1), rr(0.3, 0.6));
      push(T, p1, { v: Z, tight: 1 });
    } else {
      if (tb) end = push(T, p1, { tight: 1 });
      end.v = S.v1 || Z;
    }
    for (let i = 1; i < keys.length - 1; i++) {
      const [a, k, b] = [keys[i - 1], keys[i], keys[i + 1]],
        h0 = max(1e-3, k.t - a.t),
        h1 = max(1e-3, b.t - k.t);
      k.v = cap(
        scl(mix3(scl(sub(k.p, a.p), 1 / h0), scl(sub(b.p, k.p), 1 / h1), h0 / (h0 + h1)), k.s),
        1.25 * min(dist(a.p, k.p) / h0, dist(k.p, b.p) / h1),
      );
    }
    const o = [0, 0, 0];
    for (let pass = 0; pass < 2; pass++)
      for (let i = 1; i < keys.length; i++) {
        const a = keys[i - 1],
          b = keys[i];
        const lim = b.tight ? -1 : M * 0.88,
          n = ceil(dist(a.p, b.p) / 0.12) + 2;
        for (let j = 1; j < n; j++) {
          const c = C(herm(a, b, mix(a.t, b.t, j / n), o));
          if (lim < 0 ? c < C(mix3(a.p, b.p, j / n)) - 0.04 : c < lim) {
            for (const k of [a, b]) if (k !== keys[0] && k !== keys.at(-1)) k.v = scl(k.v, pass ? 0 : 0.4);
            break;
          }
        }
      }
    return keys;
  }
  const sheet = (v) => {
    const k = [[-99, v, v, 1]],
      s = {
        to(t, w, d = 0.4) {
          k.push([t, s.at(t), w, d]);
          return s;
        },
        at(t) {
          let i = k.length - 1;
          while (k[i][0] > t) i--;
          return mix(k[i][1], k[i][2], ss((t - k[i][0]) / k[i][3]));
        },
      };
    return s;
  };
  const twitch = (f, t, per = 0.7) => {
    const x = t / per + f.seed * 90,
      k = floor(x),
      h = (n) => {
        const s = sin(n * 91.7 + f.seed * 474.5) * 9631.17;
        return (s - floor(s)) * 2 - 1;
      };
    return mix(h(k - 1), h(k), ss((x - k) * (3.5 + 1.5 * h(k + 400))));
  };
  const landYaw = (f, a, kind, from) => {
    const y = from ? yawOf(sub(a.pos, from)) : f.yaw;
    return kind === 'bask'
      ? shut(f)
        ? sunY + (wrap(y - sunY) > 0 ? 1.57 : -1.57)
        : sunY + PI + rr(-0.9, 0.9)
      : y + rr(-0.6, 0.6);
  };
  function seated(a, y, dip = 0, lean = 0) {
    const inv = [-a.tilt[0], 0, -a.tilt[2], a.tilt[3]],
      l = rot(inv, [cos(y), 0.4 * (1 - a.up[1]), -sin(y)]);
    return qmul(a.tilt, ypr(yawOf(l), -dip, lean));
  }
  function stay(f, kind, T, pre, leaves) {
    const fl = f.bask === 'flutter',
      [op, am, fo, fd, hd, dp, ln, gs] = [f.mid, 1, 1, 0, 0, 0, 0, 0].map(sheet),
      C1 = 1.5;
    const stop = min(leaves ? T - 0.9 : T, D + 5),
      W = (t, o, m, s, d = 0.45) => {
        op.to(t, o, d);
        am.to(t, m, min(d, 0.35));
        fo.to(t, s, d);
      };
    const q = R(),
      pw = rr(0.5, 1.3) * min(1, T / 2.5),
      pre2 = rr(0.55, 0.85);
    let t = pre ? -2 : 0.05 + 0.6 * R() ** 2,
      h = 0;
    const turn = (t, a) => hd.to(t, (h = cl(h + sgn() * a * rr(0.4, 1.2), -1.6, 1.6)), rr(0.3, 0.9));
    if (kind === 'feed') {
      const pose = shut(f) || R() < 0.45 ? C1 : rr(0.4, 1.2);
      for (; t < stop; t += rr(0.4, 1.1)) {
        const hold = rr(0.8, 3.5) * (1.3 - q * 0.6),
          o = fl ? f.mid + 0.1 : min(C1, pose + rr(-0.15, 0.3));
        W(t, o, fl ? rr(0.45, 0.85) : 0, fl ? 0.85 : o < 1.3 ? 0.6 : 0.05, rr(0.3, 0.7));
        fd.to(t + 0.1, 1, rr(0.25, 0.6));
        dp.to(t + 0.1, 0.15);
        for (let p = t + 0.6; p < t + hold; p += rr(0.25, 0.8)) {
          fd.to(p, rr(0.8, 1), 0.15);
          dp.to(p, rr(0.05, 0.22), rr(0.12, 0.3));
        }
        if (fl && R() < 0.7) W(t + hold * rr(0.3, 0.7), rr(0.3, 0.9), R() < 0.6 ? 0 : 0.3, 0.8, 0.3);
        t += hold;
        fd.to(t, rr(0, 0.8), 0.25);
        dp.to(t, 0, 0.3);
        if (R() < 0.4 + q * 0.6) {
          turn(t + 0.05, 0.7);
          if (!fl && o < 1.3) am.to(t, 0.35, 0.2).to(t + 0.35, 0, 0.25);
        }
      }
    } else if (kind === 'bask' && !shut(f)) {
      const lo2 = rr(0.02, 0.4);
      W(t, R() < 0.3 ? 1.1 : lo2, 0, 0.85, rr(0.35, 0.9));
      op.to(t + 0.9, lo2, 0.8);
      ln.to(t + 0.2, rr(0, 0.2), 1);
      for (t += rr(1.7, 2.5); t < stop; t += rr(0.5, 3.5) * (1.4 - q)) {
        const d = rr(0.7, 2),
          u = R();
        if (u < 0.3)
          for (let k = 0; k < 1 + (R() < 0.3); k++, t += 0.45)
            op.to(t, rr(1, 1.45), 0.13).to(t + rr(0.16, 0.3), lo2, 0.3);
        else if (u < 0.45) turn(t, 0.6);
        else if (u < 0.85) {
          op.to(t, rr(0.5, 1.5), d).to(t + d + rr(0, 1.5), lo2, d * rr(0.7, 1.3));
          t += 2.3 * d;
        }
      }
    } else {
      const o = fl ? rr(0.9, 1.4) : C1;
      W(t, o, 0, 0.03, rr(0.4, 1));
      if (kind === 'bask') ln.to(t + 0.4, rr(0.25, 0.55), 1);
      for (t += rr(1.2, 3.5); t < stop; t += rr(1.6, 4.5) * (1.4 - q * 0.7)) {
        const u = R();
        if (u < 0.4) op.to(t, rr(0.6, 1.25), rr(0.2, 0.6)).to(t + 0.7, o, 0.7);
        else if (u < 0.8) turn(t, 0.5);
        else dp.to(t, rr(-0.15, 0.12), 0.3).to(t + 0.8, 0);
      }
    }
    return {
      gs,
      at(t) {
        const lv = (a, b) => (leaves ? sm(T - a * pw, T - b * pw, t) : 0),
          off = 1 - lv(0.95, 0.55),
          prep = lv(0.85, 0.55),
          g = gs.at(t) * (pre ? 1 : sm(0.2, 0.6, t));
        return [
          mix(am.at(t) * (1 - g) * (fl ? 1 : off), mix(pre2, 1, lv(0.2, 0)), lv(0.7, 0.45)) * f.st.amp,
          mix(mix(op.at(t), 1.4, g), f.mid, prep),
          mix(mix(fo.at(t), 0.1, g), 1, prep),
          fd.at(t) * off,
          hd.at(t) * off,
          dp.at(t) * off,
          ln.at(t) * off * (1 - g),
        ];
      },
    };
  }
  function build(f) {
    const tr = (f.tr = new Float32Array(NF * NS)),
      an = (f.an = new Int16Array(NF).fill(-1)),
      tl = f.tl;
    const fx = () => new Float32Array(NF),
      E = fx().fill(1),
      FL = fx(),
      YT = fx().fill(9e9),
      WB = fx(),
      Q = [];
    tl.forEach((S, i) => {
      const X = tl[i + 1];
      if (S.fly && X?.fly) {
        const v = scl(nrm(sub(X.p1, S.p0), Z), f.v * 0.8);
        S.v1 = X.v0 = los(mad(S.p1, v, -0.5), mad(S.p1, v, 0.5)) ? v : Z;
      }
    });
    let yaw = f.yaw;
    for (let n = 0; n < tl.length && tl[n].t0 < D + 0.1; n++) {
      const S = tl[n],
        i0 = max(0, round(S.t0 * RATE)),
        i1 = min(NF - 1, round(S.t1 * RATE) + (n === tl.length - 1 ? 9 : 0)),
        T = S.t1 - S.t0;
      if (S.fly) {
        const K2 = flight(f, S),
          o = [0, 0, 0],
          dw = min(0.6, T / 2);
        const ha = tl[n - 1]?.hero ? tl[n - 1] : 0,
          hb = tl[n + 1]?.hero ? tl[n + 1] : 0;
        const y0 = yaw,
          y1 = S.b
            ? (yaw = landYaw(f, S.b, S.kind, K2[max(0, K2.length - 7)].p))
            : hb
              ? yawOf(rot(hb.s.q, [1, 0, 0]))
              : 0;
        const qa = ha ? ha.e.q : S.a && seated(S.a, y0),
          qb = hb ? hb.s.q : S.b && seated(S.b, y1);
        const ga = ha ? ha.t1 - ha.l1 : S.a ? 0.1 : 9,
          gb = hb ? hb.l0 - hb.t0 : S.b ? 0 : 9,
          look = hb ? T - 1.3 : S.b ? S.look - S.turn : 1e9;
        for (let i = i0, k = 0; i <= i1; i++) {
          const t = min(i / RATE - S.t0, T),
            c = i * NS,
            r = T - t,
            wa = qa ? 1 - ss(t / dw) : 0,
            wb = qb ? 1 - ss(r / dw) : 0,
            away = min(t + ga, r + gb);
          while (k < K2.length - 2 && K2[k + 1].t < t) k++;
          const a = K2[k],
            b = K2[k + 1],
            A = wa > wb ? S.a : wb ? S.b : 0;
          tr.set(herm(a, b, t, o), c);
          E[i] = b.e;
          FL[i] = mix(a.fl || 0, b.fl || 0, ss((t - a.t) / (b.t - a.t || 1))) + (b.gs > 1 ? 0.1 * twitch(f, t * 4) : 0);
          WB[i] = max(wa, wb);
          Q[i] = wa > wb ? qa : qb;
          if (A) {
            an[i] = A.i;
            tr[c + 18] = WB[i];
          } else tr[c + 18] = 0;
          if (t > look) YT[i] = y1;
          else if (S.a && t < 0.2) YT[i] = y0;
          tr[c + 11] = 1 - min(sm(0.12, 0.62, t + ga), sm(0.12, S.legs || 0.62, r + gb));
          tr[c + 12] = 0;
          tr[c + 19] = sm(0.15, 0.55, away);
        }
        continue;
      }
      const a = S.a,
        l0 = S.l0 ?? S.t0,
        l1 = S.l1 ?? S.t1,
        pre = S.t0 <= 0 && !S.hero,
        p = seat(a, f);
      if (pre) yaw = landYaw(f, a, S.kind);
      const st = stay(f, S.kind, l1 - l0, pre, n < tl.length - 1 || S.hero);
      for (let t = max(0, l0), on = 0; t < min(D, l1); t += 0.25) {
        const g = +(len(windAt(a.ap, t)) > (on ? 0.6 : 0.9));
        if (g !== on) st.gs.to(t - l0, (on = g), 0.5);
      }
      const lean = S.hero ? 1 : dot(rot(seated(a, yaw), [0, 0, 1]), sunD) > 0 ? 1 : -1;
      for (let i = i0; i <= i1; i++) {
        const t = i / RATE,
          c = i * NS,
          air = t < l0 ? l0 - t : t > l1 ? t - l1 : 0,
          h = S.hero && hp(f, cl(t, S.t0, S.t1));
        const [am, op, sw, fd, hd, dp, ln] = air > 0 ? [f.st.amp, f.mid, 1, 0, 0, 0, 0] : st.at(t - l0);
        tr.set(h ? h.p : p, c);
        Q[i] = h ? qmul(h.q, ypr(hd * 0.5, -dp, ln * 0.5)) : seated(a, yaw + hd, dp, ln * lean * (a.up[1] > 0.5));
        WB[i] = 1;
        YT[i] = h ? yawOf(rot(h.q, [1, 0, 0])) : yaw + hd;
        tr.set(
          [am, op, sw, 1 - sm(0.12, 0.62, air), fd, 0, 0, 0, 0, 0, h ? 0 : 1, air > 0 ? sm(0.15, 0.55, air) : -1],
          c + 8,
        );
        E[i] = 1;
        an[i] = h ? -1 : a.i;
      }
    }
    const V = new Float32Array(NF * 3),
      Y = fx(),
      P = fx(),
      Rl = fx();
    for (let i = 0; i < NF; i++) {
      const a = max(0, i - 3) * NS,
        b = min(NF - 1, i + 3) * NS;
      for (let j = 0; j < 3; j++) V[i * 3 + j] = ((tr[b + j] - tr[a + j]) * RATE * NS) / (b - a);
    }
    let y = f.yaw;
    for (let i = 0; i < min(NF, 90); i++)
      if (YT[i] < 1e9 || hypot(V[i * 3], V[i * 3 + 2]) > 0.12) {
        y = YT[i] < 1e9 ? YT[i] : atan2(-V[i * 3 + 2], V[i * 3]);
        break;
      }
    const smooth = (A, k) => {
      for (const d of [1, -1, 1, -1])
        for (let j = 1; j < NF; j++) {
          const i = d > 0 ? j : NF - 1 - j;
          A[i] += (A[i - d] - A[i]) * k;
        }
    };
    for (let i = 0; i < NF; i++) {
      const [vx, vy, vz] = V.subarray(i * 3, i * 3 + 3),
        s = hypot(vx, vz) / f.v,
        aim = YT[i] < 1e9;
      if (aim || s > 0.1) {
        const e = wrap((aim ? YT[i] : atan2(-vz, vx)) - y);
        y += tr[i * NS + 19] < 0 ? e : cl(e * (aim ? 0.25 : min(s * 0.5, 0.3)), -0.2, 0.2);
      }
      Y[i] = y;
      P[i] = f.pitch + 0.3 * (1 - cl(s)) + cl(vy * 0.2, -0.15, 0.2) + FL[i] - (E[i] ? 0 : 0.12);
    }
    smooth(Y, 0.6);
    smooth(P, 0.7);
    const W = (i) => (Y[min(NF - 1, i + 3)] - Y[max(0, i - 3)]) * (RATE / 6);
    for (let i = 0; i < NF; i++) Rl[i] = -cl(Math.atan((W(i) * hypot(V[i * 3], V[i * 3 + 2])) / 4.5), -0.8, 0.8);
    smooth(Rl, 0.65);
    let ph = 10 + f.seed * 7,
      g = 0,
      on = 0,
      rt = 1,
      held = 0,
      run = 0,
      bs = 0,
      pq = [0, 0, 0, 0];
    for (let i = 0; i < NF; i++) {
      const c = i * NS,
        t = i / RATE,
        free = tr[c + 19],
        e = E[i];
      const fr = ph % 1,
        air = !e && free >= 1;
      run = air ? run + 1 : 0;
      if (on) on = ++held < 7 || (air && held < 21);
      else if (run && run < 10 && V[i * 3 + 1] < 0.1 && !E[min(i + 6, NF - 1)] && fr > 0.05 && fr < 0.1 + f.hz / RATE) {
        on = 1;
        held = 0;
      }
      g = cl(g + (on ? 0.25 : -0.3));
      rt += (1 + 0.06 * twitch(f, t * 2.5 + 50) + (e > 1.1 ? 0.08 : 0) - rt) * 0.25;
      ph += (f.hz * rt) / RATE;
      tr[c + 7] = ph;
      tr[c + 13] = 0.7 * twitch(f, t);
      let q = ypr(Y[i], P[i], Rl[i]);
      if (free >= 0) {
        const k = ss(g),
          sp = hypot(V[i * 3], V[i * 3 + 2]) / f.v;
        tr[c + 8] =
          f.st.amp * (1 - f.st.irr * free * (e > 1.1 ? 0.3 : 1) * (0.5 + 0.5 * twitch(f, t * 5 + 99))) * (1 - k);
        tr[c + 9] = mix(f.mid, 0.1 + f.seed * 0.12, k);
        tr[c + 10] = 1 - 0.12 * k;
        tr[c + 14] = cl(-V[i * 3 + 1] * 0.15, -0.2, 0.2) * free;
        tr[c + 15] = (f.beta * cl(sp, 0.3, 1.3) - FL[i] * 0.4) * free;
        tr[c + 16] = cl(-W(i) * 0.05, -0.2, 0.2) * free;
        tr[c + 17] = free * (1 - k);
      }
      if (WB[i] >= 1 || !(WB[i] > 0)) {
        bs = 0;
        if (WB[i] >= 1) q = Q[i];
      } else q = nlerp(q, Q[i], WB[i], (bs ||= qdot(q, Q[i]) < 0 ? -1 : 1));
      for (let j = 0, sg = qdot(q, pq) < 0 ? -1 : 1; j < 4; j++) pq[j] = tr[c + 3 + j] = q[j] * sg;
    }
  }
  const tp3 = new Float64Array(3);
  function tpos(tr, t) {
    const x = cl(t * RATE, 0, NF - 1.001),
      k = x | 0,
      u = x - k,
      o = k * NS,
      m = k ? o - NS : o,
      n = o + NS,
      e = k < NF - 2 ? n + NS : n;
    for (let j = 0; j < 3; j++) {
      const a = tr[m + j],
        b = tr[o + j],
        c = tr[n + j],
        d = tr[e + j];
      tp3[j] = b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
    }
    return tp3;
  }
  const getQ = (tr, o) => [tr[o + 3], tr[o + 4], tr[o + 5], tr[o + 6]];
  const events = [];
  for (const f of F) {
    build(f);
    const ap = f.ap,
      tr = f.tr;
    if (ap) [ap.c0, ap.c1] = [sub(ap.p0, tpos(tr, ap.t0)), sub(ap.p1, tpos(tr, ap.t1))];
    const ev = (kind, a, t0, t1) => {
      t0 = max(0, t0);
      t1 = min(D, t1);
      if (t1 > t0) events.push({ fly: f.i, kind, anchor: a.i, t0, t1, pos: ap ? f.hm.slice() : seat(a, f) });
    };
    for (const S of f.tl) {
      if (S.hero) {
        ev('land', S.a, S.t0, S.l0);
        ev(S.kind, S.a, S.l0, S.l1);
        ev('leave', S.a, S.l1, max(S.t1, S.l1 + 0.5));
      } else if (S.a && !S.fly) ev(S.kind, S.a, S.t0, S.t1);
      else {
        if (S.a) ev('leave', S.a, S.t0, S.t0 + S.ta);
        if (S.b) ev('land', S.b, S.t0 + S.look, S.t1);
      }
    }
  }
  events.sort((a, b) => a.t0 - b.t0);
  function sample(i, t, out, o = 0) {
    const f = F[i];
    if (!f) return out;
    t = t > 0 ? min(t, D) : 0;
    const tr = f.tr,
      x = t * RATE,
      k = x | 0,
      u = x - k,
      c = k * NS,
      n = c + NS;
    for (let j = 3; j < 17; j++) out[o + j] = tr[c + j] + (tr[n + j] - tr[c + j]) * u;
    const p = tpos(tr, t),
      g = mix(tr[c + 17], tr[n + 17], u);
    let px = p[0],
      py = p[1],
      pz = p[2];
    const w = mix(tr[c + 18], tr[n + 18], u),
      ai = f.an[k] >= 0 ? f.an[k] : f.an[k + 1],
      ap = f.ap;
    if (w > 0 && ai >= 0) {
      const d = delta(ai, t);
      px += d[0] * w;
      py += d[1] * w;
      pz += d[2] * w;
    }
    if (ap) {
      if (t >= ap.t0 && t <= ap.t1) {
        const h = hp(f, t),
          b = sm(0, 0.3, min(t - ap.l0, ap.l1 - t));
        [px, py, pz] = h.p;
        const q = nlerp(h.q, getQ(out, o), b),
          s = qdot(q, getQ(tr, c)) < 0 ? -1 : 1;
        for (let j = 0; j < 4; j++) out[o + 3 + j] = q[j] * s;
      } else if (t > ap.t0 - 1 && t < ap.t1 + 1) {
        const e = t < ap.t0 ? ap.c0 : ap.c1,
          b = 1 - ss(t < ap.t0 ? ap.t0 - t : t - ap.t1);
        px += e[0] * b;
        py += e[1] * b;
        pz += e[2] * b;
      }
    }
    let qx = out[o + 3],
      qy = out[o + 4],
      qz = out[o + 5],
      qw = out[o + 6];
    if (g > 0) {
      const ph = (out[o + 7] % 1) * TAU,
        s = 0.08 * g * cos(ph - 0.15),
        A = qx,
        B = qz;
      py -= cos(ph - 0.3) * f.bob * g;
      out[o + 14] -= 0.2 * g * cos(ph - 0.7);
      qx += qy * s;
      qy -= A * s;
      qz += qw * s;
      qw -= B * s;
    }
    const l = 1 / sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
    out[o] = px;
    out[o + 1] = py;
    out[o + 2] = pz;
    out[o + 3] = qx * l;
    out[o + 4] = qy * l;
    out[o + 5] = qz * l;
    out[o + 6] = qw * l;
    out[o + 17] = f.seed;
    out[o + 18] = f.scale;
    out[o + 19] = 0;
    return out;
  }
  return { flies: F.map((f) => ({ species: f.si })), sample, events };
}
