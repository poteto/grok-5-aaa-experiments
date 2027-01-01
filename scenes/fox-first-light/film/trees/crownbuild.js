import { growCrown, rand, grid } from '../hero/dense/crown-grow.js';
import { clamp, sat, lerp, sstep, mixv, un8, sn8, Buf } from './util.js';

export const NT = 250;
export const FOPT = {
  per: 45,
  max: 3200,
  min: 1500,
  cov: 0.105,
  fill: 1.1,
  segL: 0.45,
  over: 1.0,
  down: 1.0,
  one: 6,
  maxSeg: 2,
  carSeg: 1,
  gap: 0.7,
  gapSize: 2.8,
  step: 2.4,
  tol: 0.045,
  len: 1.35,
  kids: 0.6,
  minL: 0.45,
  env: 0.55,
  tight: 1.2,
  spread: 0.8,
  droop: 1.4,
  kink: 1.0,
  loose: 0.7,
  thick: 1.3,
  taper: 0.5,
  hangP: 0.85,
  fall: 0.45,
};

export function buildTwigCrown(T, spec, LF, LOOK, sunEl = 0.1, extra) {
  const O = { ...FOPT, ...(extra || {}) },
    t0 = Date.now();
  const R = rand(spec.seed * 17 + 1),
    span = Math.max(1, T.h - T.clo),
    young = spec.d < 0.07;
  const mature = sstep(7, 12, T.h);
  const guides = [];
  for (const s of T.sprays) {
    const l = s.limb,
      P = l.p,
      n = P.length;
    let j = 0,
      bd = 1e9;
    for (let q = 0; q < n; q++) {
      const d = (P[q][0] - s.a[0]) ** 2 + (P[q][1] - s.a[1]) ** 2 + (P[q][2] - s.a[2]) ** 2;
      if (d < bd) {
        bd = d;
        j = q;
      }
    }
    const hr = sat((s.a[1] - T.clo) / span);
    let hang = s.tpl < 20 ? 1 : 0.2,
      b = s.b;
    const dx = s.b[0] - s.a[0],
      dy = s.b[1] - s.a[1],
      dz = s.b[2] - s.a[2],
      L = Math.hypot(dx, dy, dz) || 1;
    if (hang < 0.5 && !young && R() < O.hangP * mature * (1 - 0.6 * sstep(0.7, 1, hr))) {
      hang = 0.85;
      const k = 1 / Math.hypot((dx / L) * 0.8, 1, (dz / L) * 0.8);
      b = [s.a[0] + dx * 0.8 * k * 1.1, s.a[1] - L * k * 1.1, s.a[2] + dz * 0.8 * k * 1.1];
    } else if (hang < 0.5) {
      hang = lerp(0.1, 0.4, mature);
    }
    const Lb = L * 1.1;
    const at = (u) => {
      const f = clamp(j + u * 1.2 - (j === n - 1 ? Math.abs(u) : 0), 0, n - 1.001),
        q = f | 0,
        w = f - q,
        A = P[q],
        B = P[q + 1];
      const ex = B[0] - A[0],
        ey = B[1] - A[1],
        ez = B[2] - A[2],
        e = Math.hypot(ex, ey, ez) || 1;
      return { p: u === 0 ? s.a : [A[0] + ex * w, A[1] + ey * w, A[2] + ez * w], d: [ex / e, ey / e, ez / e] };
    };
    const inner = 1;
    guides.push({
      gi: guides.length,
      a: s.a,
      b,
      hw: Lb * 0.3,
      area: O.cov * (hang > 0.5 ? 1 : 0.85) * Lb * Lb * clamp(s.gain / 0.8, 0.7, 1.4) * inner,
      hang,
      dead: false,
      s,
      at: n > 1 ? at : null,
      bias: (1 - s.sh) * 0.15,
    });
  }
  let A = 0;
  for (const g of guides) A += g.area;
  const budget = Math.round(clamp(A * O.per * 2.6, O.min, O.max));
  const width = O.width || clamp(((A * O.fill) / (budget * O.segL) / 2) * 1.15, 0.006, 0.05);
  const G = growCrown(guides, {
    ...O,
    width,
    budget,
    seed: spec.seed,
    scale: 1,
    ladder: 1,
    foot: () => O.tol,
    maxWiden: 4,
    floor: 0.3,
    catkin: 0,
    catkinPx: 0.03,
    buds: 0,
    reach: 1.25,
  });
  if (!G.shoots.length) return null;
  const V = grid(G.lo, G.hi, 0.45, 40),
    inv = 1 / V.cs ** 3;
  for (const s of G.shoots) {
    if (s.kind) continue;
    const P = s.p,
      a = ((s.area * s.w) / (s.n - 1)) * inv;
    for (let i = 1; i < s.n; i++) V.add(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], a);
  }
  const ce = Math.cos(sunEl),
    se = Math.sin(sunEl),
    dirs = [0, 1, 2].map((k) => [ce * Math.cos(k * 2.0944), se, ce * Math.sin(k * 2.0944)]);
  const through = (x, y, z, d) => {
    let t = 0;
    for (let k = 1; k <= 5; k++) t += V.get(x + d[0] * k * V.cs, y + d[1] * k * V.cs, z + d[2] * k * V.cs);
    return t * V.cs;
  };
  const kids = new Map();
  for (const s of G.shoots)
    if (s.kind) {
      let k = kids.get(s.par);
      if (!k) kids.set(s.par, (k = []));
      k.push(s);
    }
  const B = new Buf(12, G.stats.segs + 8);
  const NB = 64,
    table = new Uint32Array(NB + 1);
  let tb = 0;
  let mean = [0, 0, 0],
    mw = 0;
  for (const s of G.shoots) {
    if (s.kind) continue;
    const e = ((s.n / 2) | 0) * 3,
      x = s.p[e],
      y = s.p[e + 1],
      z = s.p[e + 2];
    s.loc = dirs.map((d) => Math.exp(-through(x, y, z, d) * 2.5));
    for (let c = 0; c < 3; c++) mean[c] += s.loc[c] * s.area;
    mw += s.area;
  }
  mean = mean.map((v) => v / Math.max(mw, 1e-6));
  const pt = [0, 0, 0];
  const low = (i, v) => {
    if (Math.abs(B.f[i]) < 0.02) B.f[i] = B.f[i] < 0 ? -0.02 : 0.02;
    B.u[i] = ((B.u[i] & ~1023) | v) >>> 0;
  };
  const emit = (s) => {
    const g = s.g.s,
      P = s.p,
      root = s.kind ? s.par : s;
    if (!s.kind) {
      const e = ((s.n / 2) | 0) * 3;
      pt[0] = P[e];
      pt[1] = P[e + 1];
      pt[2] = P[e + 2];
      const lf = LF.sample(pt);
      const lf0 = (s.g.lf0 ||= Array.from(LF.sample(mixv(g.a, g.b, 0.55))));
      s.lf = [0, 1, 2].map((c) => sat(lerp(lf[c], lf0[c], 0.6) * clamp(s.loc[c] / Math.max(mean[c], 0.05), 0.65, 1.4)));
      s.ao = lerp(lf[4], lf0[4], 0.6);
      const ax = s.g.b[0] - g.a[0],
        ay = s.g.b[1] - g.a[1],
        az = s.g.b[2] - g.a[2],
        al = sat(
          ((pt[0] - g.a[0]) * ax + (pt[1] - g.a[1]) * ay + (pt[2] - g.a[2]) * az) / (ax * ax + ay * ay + az * az || 1),
        );
      s.sh = Math.min(0.98, sat(g.sh + (al - 0.5) * 0.25));
      s.hr = sat((pt[1] - T.clo) / span);
      s.lk = s.par ? s.par.lk * 0.45 + s.luck * 0.55 : s.luck;
      const u = sat((s.lk - 0.5) * (s.par ? 1.5 : 1) + 0.5);
      s.resp = (u > 0.66 ? 1.22 + (u - 0.66) * 1.1 : 0.62 + u * 0.55) * (s.lvl === 0 ? 0.8 : 1.06);
      s.sw0 = s.par ? lerp(s.par.sw0, s.par.sw1, 0.5) : g.w * 0.6;
      s.sw1 = Math.min(1, s.sw0 + 0.1 + s.len * 0.2);
      s.col = mixv(LOOK.twig, LOOK.twig2, g.tone);
    }
    const sw0 = root.sw0,
      sw1 = s.kind ? root.sw1 : root.sw1,
      a0 = s.kind ? root.sw1 : sw0;
    const c = s.kind === 1 ? [0.16, 0.12, 0.07] : root.col;
    const colw = un8(Math.sqrt(c[0] * s.tone), Math.sqrt(c[1] * s.tone), Math.sqrt(c[2] * s.tone), root.ao);
    const lw = un8(root.lf[0], root.lf[1], root.lf[2], root.sh);
    const rank = Math.min(255, Math.floor(root.q * 256));
    for (let k = 1; k < s.idx.length; k++) {
      const i = s.idx[k - 1],
        j = s.idx[k],
        f0 = i / (s.n - 1),
        f1 = j / (s.n - 1),
        o = B.next(),
        f = B.f,
        u = B.u;
      const wk = s.kind === 1 ? 2.2 : s.w;
      f[o] = P[i * 3];
      f[o + 1] = P[i * 3 + 1];
      f[o + 2] = P[i * 3 + 2];
      f[o + 3] = lerp(s.r0, s.r1, f0) * wk;
      f[o + 4] = P[j * 3];
      f[o + 5] = P[j * 3 + 1];
      f[o + 6] = P[j * 3 + 2];
      f[o + 7] = lerp(s.r0, s.r1, f1) * wk;
      u[o + 8] = colw;
      const resp = root.resp * (s.kind === 1 ? 1.3 : 0.85 + (0.35 * (f0 + f1)) / 2);
      u[o + 9] =
        ((NT + (s.g.hang > 0.5 ? 0 : 1) + (s.lvl === 0 ? 2 : 0)) |
          ((sat(lerp(a0, sw1, f0)) * 255) << 8) |
          (rank << 16) |
          ((sat(resp / 4) * 255) << 24)) >>>
        0;
      u[o + 10] = lw;
      u[o + 11] = sn8(sat(lerp(a0, sw1, f1)), g.clump, root.hr, 0);
      if (k === s.idx.length - 1) f[o + 3] = -f[o + 3];
      for (let c = 0; c < 3; c++) low(o + c, (s.g.gi >> (c * 10)) & 1023);
    }
  };
  for (const s of G.shoots) {
    if (s.kind) continue;
    while (tb <= NB && s.q > tb / NB) table[tb++] = B.n;
    emit(s);
    const k = kids.get(s);
    if (k) for (const q of k) emit(q);
  }
  while (tb <= NB) table[tb++] = B.n;
  const from = new Float32Array(guides.length * 3);
  guides.forEach((g, i) => from.set(g.a, i * 3));
  return { strands: B.out(), n: B.n, table, from, source: G.source, stats: { ...G.stats, ms: Date.now() - t0 } };
}
