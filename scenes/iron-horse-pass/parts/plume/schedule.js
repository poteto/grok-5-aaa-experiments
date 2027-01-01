export const SCHEDULE = [
  [-40, 0.88, 1.0, 1.1, 0.1, 0.5],
  [-2, 0.9, 1.0, 1.1, 0.1, 0.5],
  [1.1, 1.0, 1.0, 1.0, 0.1, 0.5],
  [4.8, 0.95, 1.0, 0.95, 0.1, 0.55],
  [5.6, 1.05, 1.0, 0.95, 0.1, 0.55],
  [7.5, 0.95, 1.0, 0.95, 0.1, 0.55],
  [11, 0.92, 1.0, 1.05, 0.15, 0.55],
  [15, 0.88, 1.0, 1.1, 0.25, 0.6],
  [19, 0.86, 1.0, 1.16, 0.3, 0.6],
  [23.5, 0.85, 1.0, 1.21, 0.3, 0.5],
  [40, 0.85, 1.0, 1.22, 0.3, 0.5],
];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
for (const r of SCHEDULE)
  if (!Array.isArray(r) || r.length !== 6 || !r.every(Number.isFinite))
    throw new Error('plume: each SCHEDULE row needs six numbers');
export function schedule(t) {
  const S = SCHEDULE;
  if (t <= S[0][0]) return S[0].slice(1);
  for (let i = 1; i < S.length; i++)
    if (t <= S[i][0]) {
      const u = smooth(S[i - 1][0], S[i][0], t);
      return S[i].slice(1).map((v, j) => mix(S[i - 1][j + 1], v, u));
    }
  return S[S.length - 1].slice(1);
}
function rng(seed) {
  let s = seed >>> 0 || 7;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function knots(R, t0, t1, a, b) {
  const K = [];
  let sg = 1;
  for (let t = t0 - b; t < t1 + 2 * b; t += mix(a, b, R())) {
    if (R() < 0.8) sg = -sg;
    K.push([t, sg * mix(0.3, 1, R())]);
  }
  return (t) => {
    let lo = 0,
      hi = K.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (K[m][0] <= t) lo = m;
      else hi = m;
    }
    return mix(K[lo][1], K[hi][1], smooth(K[lo][0], K[hi][0], t));
  };
}
export function fates(seed, t0, t1) {
  const R = rng(seed * 41 + 7),
    G = [];
  let up = R() < 0.5;
  for (let t = t0 - 3; t < t1 + 3;) {
    const len = mix(1.4, 2.4, R());
    up = !up;
    G.push({ t, len, lv: up ? mix(0.8, 1.8, R()) : mix(-1.5, -0.7, R()), k: mix(0.6, 0.9, R()) });
    t += len;
  }
  const at = (g, t) => g.lv - g.k * (t - g.t - g.len / 2);
  return (t) => {
    let lo = 0,
      hi = G.length - 1;
    while (hi > lo) {
      const m = (lo + hi + 1) >> 1;
      if (G[m].t <= t) lo = m;
      else hi = m - 1;
    }
    const g = G[lo],
      e = 0.35;
    if (lo > 0 && t - g.t < e) return mix(at(G[lo - 1], t), at(g, t), smooth(-e, e, t - g.t));
    if (lo < G.length - 1 && g.t + g.len - t < e)
      return mix(at(g, t), at(G[lo + 1], t), smooth(-e, e, t - g.t - g.len));
    return at(g, t);
  };
}
export function stretches(seed, t0, t1) {
  const R = rng(seed);
  return {
    lift: knots(R, t0, t1, 0.9, 2.4),
    lift2: knots(R, t0, t1, 0.35, 0.9),
    size: knots(R, t0, t1, 0.8, 2.6),
    life: knots(R, t0, t1, 0.7, 1.8),
    fate: fates(seed, t0, t1),
  };
}
export function makeHeads(S, P) {
  const R = rng(P.take * 7 + 3),
    sl = S.slugs,
    N = sl.length,
    out = [];
  for (const gen of [0, 1]) {
    let n = 0,
      side = 1,
      t = sl[0].t + gen * 0.2,
      prev = 1,
      run = 1.2,
      runLeft = 0;
    while (n < N - 1) {
      while (n < N - 1 && sl[n].t < t) n++;
      const s = sl[n];
      let cls = R() < 0.35 ? 0 : R() < 0.6 ? 1 : 2;
      if (cls === prev && cls === 2) cls = 0;
      prev = cls;
      if (runLeft-- <= 0) {
        const weak = run > 1;
        runLeft = weak ? Math.floor(R() * 1.6) : Math.floor(R() * 2.2);
        run = weak ? mix(0.8, 0.95, R()) : mix(1.0, 1.15, R());
      }
      const size = (gen ? [0.72, 1.0, 1.28] : [0.65, 0.95, 1.35])[cls] * mix(0.88, 1.1, R());
      const dist = (gen ? 3.8 * (s.gapF ?? s.full) : 1.9) * (0.4 + 0.6 * size) * mix(0.8, 1.25, R()) * P.headGap;
      const gap = dist / Math.max(3, s.rel);
      if (R() < 0.7) side = -side;
      const life = run * mix(0.88, 1.12, R()) * (0.9 + 0.1 * size);
      out.push({
        gen,
        n,
        t: s.t,
        size,
        life,
        gap,
        up: mix(-0.05, 0.35, R()) + (cls - 1) * 0.18,
        across: side * mix(0.1, 0.45, R()),
        along: mix(-0.2, 0.2, R()),
        stretch: mix(1.0, 1.5, R()),
        smoke: mix(0.6, 1.3, R()),
        sub: 0,
      });
      if (gen ? R() < 0.7 : R() < 0.45)
        out.push({
          gen,
          n,
          t: s.t,
          size: size * mix(0.45, 0.7, R()),
          life: life * mix(0.8, 1.05, R()),
          gap,
          up: mix(-0.2, 0.6, R()),
          across: -side * mix(0.3, 0.6, R()),
          along: mix(0.35, 0.8, R()) * (R() < 0.5 ? -1 : 1),
          stretch: mix(0.9, 1.3, R()),
          smoke: mix(0.6, 1.3, R()),
          sub: 1,
        });
      t += gap > 0.01 ? gap : 0.01;
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
export function firing(seed, t0, t1) {
  const R = rng(seed * 13 + 5),
    C = [];
  for (let t = t0 - 3; t < t1 + 3;) {
    const len = mix(3.0, 4.5, R());
    C.push({ t, len, k: mix(0.75, 1.0, R()), w: mix(0.4, 0.5, R()), g: R() });
    t += len;
  }
  const dip = knots(rng(seed * 29 + 11), t0, t1, 0.8, 2.0);
  return (t) => {
    let i = 0;
    while (i < C.length - 1 && C[i + 1].t <= t) i++;
    const c = C[i],
      u = (t - c.t) / c.len;
    return [c.k * smooth(0, 0.45, u) * (1 - smooth(c.w, 1.0, u)), smooth(-0.1, 0.7, dip(t))];
  };
}
const LAYOUT = [
  [-40, 1.1],
  [-2, 1.1],
  [1.1, 1.0],
  [4.8, 0.95],
  [7.5, 0.95],
  [11, 1.05],
  [15, 1.1],
  [19, 1.3],
  [23.5, 1.45],
  [40, 1.5],
];
export function layoutFull(t) {
  const S = LAYOUT;
  if (t <= S[0][0]) return S[0][1];
  for (let i = 1; i < S.length; i++)
    if (t <= S[i][0]) return mix(S[i - 1][1], S[i][1], smooth(S[i - 1][0], S[i][0], t));
  return S[S.length - 1][1];
}
