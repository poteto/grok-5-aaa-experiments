import { fur, ZONE, LAYER, rnd, gauss } from './furlib.js';
import { ss, cl, mix, mix3, noise, rng } from './v3.js';
import { layout } from './pelt-map.js';
import { grid, envelope } from './pelt-surf.js';

export const DEF = {
  count: 220000,
  area: 1.35,
  len: 0.95,
  depth: 1,
  lock: 0.85,
  pull: 0.75,
  loose: 1.0,
  wander: 0.18,
  sink: 1,
  maxSink: 0.016,
  grow: 0.0,
  fit: 1,
  keep: 0,
  fillDip: 0.008,
  under: 0.3,
  guard: 0.3,
  stray: 0.006,
  underLen: 0.6,
  underH: 0.6,
  coverLen: 0.82,
  coverH: 0.8,
  guardLen: 1.06,
  guardH: 1.06,
  lenJ: 0.13,
  hJ: 0.1,
  tuck: 1.15,
  tuckVar: 0.5,
  tipTone: 0.85,
  strayLen: 1.2,
  strayH: 1.4,
  underW: 0.75,
  coverW: 0.95,
  guardW: 1.9,
  strayW: 1.4,
  tuft: 0.55,
  gather: 0.5,
  jitter: 0.06,
  lockYaw: 0.12,
  tuftYaw: 0.1,
  groupYaw: 0.05,
  group: 3,
  lockLen: 0.12,
  lockH: 0.1,
  tuftH: 0.13,
  groupH: 0,
  gaps: 0.06,
  lift: 1,
  calmH: 0.6,
  texH: 1.0,
  calm: 0.35,
  hairVar: 0.16,
  tuftVar: 0.18,
  lockVar: 0.04,
  relVar: 0.3,
  hueVar: 0.04,
  share: 0.15,
  own: 0.4,
  agouti: 0.6,
  darkH: 0.14,
  paleH: 0.08,
  band: 1,
  bandGain: 2.3,
  tipK: 1,
  rootK: 0.5,
  underK: 0.65,
  whiteVar: 0.1,
  whiteLock: 0.14,
  whiteDepth: 0.7,
  whitePull: 1.1,
  whiteH: 2.0,
  whiteGaps: 0.2,
  whiteRec: 1,
  whiteHair: 0.14,
  hangK: 0.75,
  edgeAt: 0.45,
  edgeW: 0.4,
  edgeMix: 0.5,
  edgeTint: 0.35,
  saddleRear: 0.11,
  saddleFront: 0.05,
  saddleEnd: 0.85,
  grizBack: 0.8,
  grizHaunch: 0.5,
  grizFlank: 0.12,
  grizNape: 0.2,
  thighWarm: 0.5,
  lowK: 0.6,
  patch: 0,
  cross: 0.3,
  bellyK: 0.8,
  bellyWhite: 0,
  bib: 0,
  napeK: 0.5,
  grizRec: 1,
  whiteOpen: 1.6,
  neckCalm: 0.6,
  U: [0, 0.28, 0.54, 0.8, 1.0],
  maxBand: 7,
  tipFloor: 0.3,
  calmBand: 1,
  stretch: 1,
  fleck: 0,
  chroma: 1,
  gapD: 0.35,
  gapU: 0.8,
  headCol: 1,
  whiteGather: 1.6,
  strayBack: 0,
  calmTone: 1,
  recGroup: 0,
  fleckW: 1,
  whiteRamp: 0,
  gmod: 0.3,
  ramp: [0.1, 0.7],
  saddleSoft: 0.04,
  saddleWob: 1,
  sockSoft: 0,
  sockMix: 0,
  mixSize: 0.55,
  tier: 0,
  tierTone: 0,
  sideTone: 0,
  lockRamp: 0,
  meet: 0,
  outK: 0,
  rough: 0,
  outGrow: 0,
  lockOpen: 0,
  haunchX: 0,
  throat: 0,
  neckFlow: 0,
  cleanK: 1,
  crestK: 1,
  bibDrop: 0,
  neckK: 1,
  cleanFlank: 0,
  cleanSh: 0,
  cleanGeo: 0,
  cleanSub: 0,
  cleanRamp: 0,
  crestFit: 0,
  crestTrim: 0,
  neckComb: 0,
  cleanRun: 0,
  cleanStreak: 0,
  grizK: 1,
  backShort: 0,
  backOpen: 1,
  localHue: 0,
  softFlank: 0,
  regGain: {},
  sock: 1,
  sockFront: 0.19,
  sockBack: 0.12,
  sockHind: 0.14,
  headMatch: 0.8,
  gain: 0.9,
  ao: 1,
  gloss: 1,
  openK: 1.4,
};

export const COATS = {
  a: {
    count: 220000,
    len: 1.0,
    depth: 1.05,
    lock: 0.95,
    pull: 0.85,
    under: 0.3,
    guard: 0.32,
    stray: 0.003,
    strayBack: 0.008,
    strayLen: 1.25,
    strayH: 1.5,
    strayW: 1.7,
    gain: 0.95,
    tuck: 1.1,
    throat: 1,
    neckFlow: 0.8,
    cleanK: 1.2,
    crestK: 0.5,
    bibDrop: 0.012,
    neckK: 0.6,
    cleanFlank: 1,
    cleanSh: 0.1,
    cleanGeo: 0.9,
    cleanSub: 0.32,
    cleanRamp: 0.45,
    cleanRun: 0.7,
    cleanStreak: 0.2,
    grizK: 0.4,
    backShort: 1,
    backOpen: 0.5,
    localHue: 0.6,
    softFlank: 1,
    crestFit: 1,
    crestTrim: 0.003,
    neckComb: 0.8,
    hangK: 0.75,
    mixSize: 1.1,
    tier: 0.2,
    tierTone: 0.12,
    sideTone: 0.2,
    lockRamp: 0.25,
    meet: 0.7,
    outK: 0.15,
    outGrow: 1,
    lockOpen: 0.3,
    rough: 0,
    gather: 0.58,
    lenJ: 0.1,
    hJ: 0.08,
    lockLen: 0.16,
    lockYaw: 0.13,
    sockSoft: 0.02,
    sockMix: 0.6,
    grizBack: 1.0,
    grizHaunch: 0.85,
    grizFlank: 0.05,
    grizNape: 0.2,
    saddleRear: 0.1,
    saddleFront: 0.045,
    saddleEnd: 0.8,
    saddleSoft: 0.055,
    haunchX: -0.02,
    saddleWob: 0.3,
    grizRec: 1,
    agouti: 0.62,
    darkH: 0.18,
    paleH: 0.1,
    band: 0.9,
    bandGain: 2.3,
    tipK: 0.9,
    tipFloor: 0.25,
    maxBand: 10,
    cross: 0.1,
    lowK: 0.3,
    bellyK: 0.5,
    thighWarm: 0.4,
    calmBand: 0.3,
    tuft: 0.36,
    stretch: 1.8,
    fleck: 0.3,
    tuftVar: 0.2,
    lockVar: 0.02,
    tipTone: 0.7,
    share: 0,
    own: 0.4,
    lockH: 0.08,
    tuftH: 0.12,
    gaps: 0.1,
    gapD: 0.28,
    gapU: 0.65,
    texH: 1.0,
    calmH: 0.7,
    calm: 0.4,
    calmTone: 0.6,
    guardW: 2.0,
    recGroup: 0,
    fleckW: 1.0,
    gmod: 0.1,
    ramp: [0.1, 0.9],
    sockFront: 0.215,
    sockBack: 0.15,
    sockHind: 0.16,
    whiteDepth: 0.75,
    whitePull: 0.95,
    whiteLock: 0.17,
    whiteVar: 0.1,
    whiteH: 2.0,
    whiteGaps: 0.16,
    whiteOpen: 1.4,
    whiteRec: 1,
    whiteGather: 1.0,
    whiteRamp: 0.25,
    palette: (p) => ({
      flank: [0.55, 0.235, 0.085],
      shoulder: [0.56, 0.245, 0.09],
      neck: [0.52, 0.215, 0.075],
      nape: [0.44, 0.19, 0.08],
      arm: [0.53, 0.23, 0.085],
      low: [0.5, 0.225, 0.09],
      patch: p.buff,
      back: [0.26, 0.155, 0.092],
      haunch: [0.31, 0.23, 0.175],
      shank: [0.46, 0.23, 0.11],
      cross: [0.32, 0.17, 0.095],
      inner: [0.46, 0.29, 0.18],
      belly: [0.4, 0.27, 0.19],
      fringe: p.buff,
      white: [0.75, 0.68, 0.56],
      whiteIn: [0.39, 0.355, 0.31],
      tick: [0.9, 0.52, 0.3],
      tip: [0.1, 0.045, 0.022],
      under: [0.19, 0.12, 0.08],
      leg: p.leg,
    }),
  },
  b: {
    count: 250000,
    area: 1.35,
    len: 1.0,
    depth: 1.0,
    lock: 0.95,
    pull: 0.85,
    loose: 1.15,
    wander: 0.22,
    gain: 0.9,
    headCol: 0.7,
    calmBand: 0.6,
    under: 0.28,
    guard: 0.32,
    stray: 0.012,
    guardLen: 1.12,
    guardH: 1.1,
    strayLen: 1.3,
    strayH: 1.5,
    guardW: 2.1,
    jitter: 0.08,
    lockYaw: 0.13,
    tuftYaw: 0.12,
    lockLen: 0.14,
    lockH: 0.12,
    tuftH: 0.15,
    gaps: 0.08,
    calmH: 0.3,
    texH: 1.0,
    hairVar: 0.2,
    tuftVar: 0.38,
    lockVar: 0.1,
    tipTone: 0.75,
    calm: 0.15,
    grizBack: 1.0,
    grizHaunch: 0.85,
    grizFlank: 0.06,
    grizNape: 0.3,
    saddleRear: 0.11,
    saddleFront: 0.055,
    saddleEnd: 0.8,
    thighWarm: 0.45,
    grizRec: 0.9,
    agouti: 0.65,
    darkH: 0.2,
    paleH: 0.1,
    band: 1.1,
    bandGain: 2.6,
    tipK: 1.1,
    cross: 0.1,
    lowK: 0.7,
    patch: 0.4,
    bellyWhite: 0.3,
    napeK: 0.8,
    sockFront: 0.18,
    sockBack: 0.08,
    sockHind: 0.1,
    sock: 0.85,
    whiteDepth: 0.75,
    whitePull: 1.2,
    whiteVar: 0.16,
    whiteLock: 0.3,
    whiteH: 3.0,
    whiteGaps: 0.3,
    whiteOpen: 2,
    whiteRec: 1,
    whiteHair: 0.18,
    reg: {
      chest: { len: 64, lock: 6.5, pull: 0.7, loose: 1.1 },
      haunch: { loose: 1.3 },
      shoulder: { loose: 0.5, len: 52, pull: 0.5 },
      flank: { loose: 1.0 },
      back: { loose: 0.85 },
      nape: { loose: 0.7 },
    },
    palette: (p) => ({
      flank: [0.58, 0.29, 0.065],
      shoulder: [0.6, 0.28, 0.065],
      neck: [0.4, 0.185, 0.05],
      nape: [0.33, 0.155, 0.05],
      arm: [0.54, 0.27, 0.07],
      low: [0.58, 0.37, 0.16],
      patch: [0.58, 0.39, 0.19],
      back: [0.36, 0.245, 0.15],
      haunch: [0.39, 0.3, 0.235],
      shank: [0.48, 0.27, 0.1],
      cross: [0.42, 0.23, 0.1],
      inner: [0.58, 0.43, 0.28],
      belly: [0.56, 0.48, 0.4],
      fringe: p.buff,
      white: [0.7, 0.66, 0.6],
      whiteIn: [0.35, 0.33, 0.31],
      tick: [0.72, 0.58, 0.43],
      tip: [0.08, 0.056, 0.044],
      under: [0.21, 0.145, 0.1],
      leg: p.leg,
    }),
  },
};

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function gather(ctx, list, comps, fn, passes) {
  const { m, n, C } = ctx,
    A = new Float32Array(comps * n),
    W = new Float32Array(n),
    tmp = new Float32Array(comps);
  for (const s of list) {
    if (fn(s, tmp) === false) continue;
    const t = 3 * C.tri[s];
    for (let j = 0; j < 3; j++) {
      const v = m.index[t + j];
      W[v] += 1;
      for (let c = 0; c < comps; c++) A[comps * v + c] += tmp[c];
    }
  }
  const S = ctx.smooth(A, comps, passes, 0.7),
    SW = ctx.smooth(W, 1, passes, 0.7);
  for (let v = 0; v < n; v++) if (SW[v] > 1e-4) for (let c = 0; c < comps; c++) S[comps * v + c] /= SW[v];
  return { S, W: SW };
}

export function build(ctx) {
  const F = fur(ctx);
  if (!F) return;
  const coat = COATS[F.coat] || COATS.a;
  const O = { ...DEF, ...coat, ...(ctx.P.pelt || {}) };
  O.col = { ...O.palette(F.pal), ...(ctx.P.pelt?.col || {}) };
  for (const k in O.regGain)
    if (O.col[k]) {
      const g = O.regGain[k];
      O.col[k] = O.col[k].map((v, c) => v * (Array.isArray(g) ? g[c] : g));
    }
  if (O.chroma !== 1)
    for (const k of [
      'flank',
      'shoulder',
      'neck',
      'nape',
      'arm',
      'low',
      'patch',
      'back',
      'haunch',
      'shank',
      'cross',
      'inner',
      'fringe',
    ]) {
      const c = O.col[k],
        l = lum(c[0], c[1], c[2]);
      O.col[k] = c.map((v) => Math.max(0.005, l + (v - l) * O.chroma));
    }
  const { m, n, K } = ctx,
    V = F.v,
    I = m.index,
    nv = Math.min(n, V.h.length);
  if (K !== 5) return;
  let C = ctx.C;
  const t0 = performance.now();
  const old = F.list(ZONE.body).filter((s) => C.width[s] > 0 && C.opacity[s] > 0);
  if (!old.length) return;
  let area0 = 0;
  for (const s of old) area0 += ctx.len(s) * C.width[s] * C.opacity[s];
  const ao0 = gather(
    ctx,
    old,
    2,
    (s, o) => {
      o[0] = C.ao[K * s];
      o[1] = C.ao[K * s + 4];
    },
    10,
  );
  const headL = F.list(ZONE.head).filter((s) => {
    const v = I[3 * C.tri[s]];
    return v < nv && ctx.w[v] < 0.97 && C.pos[3 * K * s] < 0.32 && C.opacity[s] > 0;
  });
  const isWhite = (s) => {
    const o = 3 * (K * s + 3),
      r = C.color[o],
      g = C.color[o + 1],
      b = C.color[o + 2],
      mx = Math.max(r, g, b, 1e-4);
    return (mx - Math.min(r, g, b)) / mx < 0.45 && lum(r, g, b) > 0.25;
  };
  const hGeo = gather(
    ctx,
    headL,
    6,
    (s, o) => {
      const r = 3 * K * s,
        e = r + 12,
        dx = C.pos[e] - C.pos[r],
        dy = C.pos[e + 1] - C.pos[r + 1],
        dz = C.pos[e + 2] - C.pos[r + 2];
      o[0] = ctx.len(s);
      o[1] = Math.max(0, dx * C.nrm[3 * s] + dy * C.nrm[3 * s + 1] + dz * C.nrm[3 * s + 2]);
      o[2] = dx;
      o[3] = dy;
      o[4] = dz;
      o[5] = isWhite(s) ? 1 : 0;
    },
    16,
  );
  const avgC = (s, o) => {
    o[0] = o[1] = o[2] = 0;
    for (let i = 2; i < 5; i++) for (let c = 0; c < 3; c++) o[c] += C.color[3 * (K * s + i) + c] / 3;
  };
  const hCol = gather(ctx, headL, 3, (s, o) => (isWhite(s) ? false : avgC(s, o)), 24);
  const hWh = gather(ctx, headL, 3, (s, o) => (isWhite(s) ? avgC(s, o) : false), 24);
  const M = layout(ctx, F, O);
  const headNear = ctx.smooth(
    Float32Array.from({ length: n }, (_, v) => (v < nv && !ctx.part[v] ? cl(ctx.w[v] * 1.6) : 0)),
    1,
    20,
    0.6,
  );
  for (let v = 0; v < nv; v++) {
    if (!M.len[v] || ctx.part[v]) continue;
    const w = cl(headNear[v] * 1.5) * O.headMatch * ss(0.01, 0.2, hGeo.W[v]);
    M.toHead[v] = w;
    if (w <= 0) continue;
    const g = 6 * v,
      L = hGeo.S[g] * 1.1,
      D = hGeo.S[g + 1] * 1.1;
    M.len[v] = Math.exp(mix(Math.log(M.len[v]), Math.log(Math.max(L, 0.01)), w * 0.8));
    M.depth[v] = mix(M.depth[v], Math.max(D * 1.1, 0.005), w * 0.7);
    const fl = Math.hypot(hGeo.S[g + 2], hGeo.S[g + 3], hGeo.S[g + 4]) || 1;
    for (let c = 0; c < 3; c++)
      M.flow[3 * v + c] = mix(
        M.flow[3 * v + c],
        hGeo.S[g + 2 + c] / fl,
        w * 0.6 * (1 - 0.7 * M.white[v] * ss(0.26, 0.22, m.pos[3 * v])),
      );
    M.white[v] = mix(M.white[v], hGeo.S[g + 5], w);
    const wc = w * ss(0.01, 0.2, hCol.W[v]);
    for (let c = 0; c < 3; c++) M.col[3 * v + c] = mix(M.col[3 * v + c], hCol.S[3 * v + c] / O.gain, wc * O.headCol);
  }
  if (O.throat > 0)
    for (let v = 0; v < nv; v++) {
      if (!M.len[v] || ctx.part[v]) continue;
      const i = 3 * v,
        x = m.pos[i],
        y = m.pos[i + 1],
        z = m.pos[i + 2];
      const k = O.throat * ss(0.21, 0.245, x) * ss(0.37, 0.34, y) * ss(0.1, -0.45, m.nrm[i + 1]);
      if (k <= 0) continue;
      M.flow[i] = mix(M.flow[i], -1, k);
      M.flow[i + 1] = mix(M.flow[i + 1], -0.45, k);
      M.flow[i + 2] = mix(M.flow[i + 2], 0.05 * Math.sign(z), k);
      M.len[v] *= 1 - 0.4 * k;
      M.depth[v] *= 1 - 0.4 * k;
      M.body[v] *= 1 - 0.7 * k;
      M.hang[v] *= 1 - k;
    }
  if (O.neckFlow > 0) {
    const Fs = ctx.smooth(M.flow, 3, 30, 0.6);
    for (let v = 0; v < nv; v++) {
      if (!M.len[v] || ctx.part[v]) continue;
      const i = 3 * v,
        k = O.neckFlow * ss(0.08, 0.16, m.pos[i]) * (1 - M.white[v]);
      for (let c = 0; c < 3; c++) M.flow[i + c] = mix(M.flow[i + c], Fs[i + c], k);
    }
  }
  const verts = [];
  for (let v = 0; v < nv; v++) if (!ctx.part[v] && m.pos[3 * v] > -0.34 && m.pos[3 * v + 1] > 0.06) verts.push(v);
  const envL = [];
  for (let s = 0; s < C.count; s++) {
    const x = C.pos[3 * K * s];
    if (x > -0.32 && x < 0.32 && C.pos[3 * K * s + 1] > 0.08 && !ctx.part[I[3 * C.tri[s]]]) envL.push(s);
  }
  const E0 = envelope(ctx, verts, envL, nv);
  const MEAN = 0.76;
  let sink = new Float32Array(n);
  for (let v = 0; v < nv; v++) {
    if (ctx.part[v] || !M.len[v]) continue;
    let e0 = Number.isFinite(E0[v]) ? Math.max(0.002, E0[v]) : V.depth0[v] || 0.008;
    {
      const dx = (m.pos[3 * v] - 0.12) / 0.06;
      e0 += O.fillDip * Math.exp(-dx * dx) * ss(0.3, 0.8, m.nrm[3 * v + 1]);
    }
    e0 = Math.max(
      0.002,
      e0 + 0.001 * M.out[v] * O.outGrow * (1 - M.toHead[v]) * (O.crestK < 1 ? 1 - ss(0.2, 0.6, m.nrm[3 * v + 1]) : 1),
    );
    E0[v] = e0;
    sink[v] =
      cl(M.depth[v] * MEAN - e0 - O.grow, 0, O.maxSink) *
      O.sink *
      ss(0.4, 1, M.share[v]) *
      (1 - cl(headNear[v] * 2)) *
      (1 - 0.5 * M.limb[v]);
  }
  sink = ctx.smooth(sink, 1, 14, 0.6);
  for (let v = 0; v < n; v++) if (v >= nv || ctx.part[v] || ctx.w[v] > 0.5 || sink[v] < 2e-4) sink[v] = 0;
  if (O.sink > 0) F.sink(sink);
  else sink.fill(0);
  if (O.fit > 0) {
    const D = new Float32Array(n);
    for (let v = 0; v < nv; v++) {
      if (!M.len[v] || ctx.part[v]) continue;
      const want = (E0[v] + sink[v] + O.grow) / MEAN;
      D[v] = mix(M.depth[v], cl(want, 0.45 * M.depth[v], 1.25 * M.depth[v]), O.fit);
    }
    const Ds = ctx.smooth(D, 1, 6, 0.5);
    for (let v = 0; v < nv; v++) if (D[v]) M.depth[v] = Ds[v];
  }
  const nt = I.length / 3,
    P = m.pos,
    N = m.nrm,
    cdf = new Float64Array(nt),
    tris = [];
  let acc = 0,
    skinA = 0,
    lockA = 0;
  for (let t = 0; t < nt; t++) {
    const a = I[3 * t],
      b = I[3 * t + 1],
      c = I[3 * t + 2];
    if (a >= nv || b >= nv || c >= nv || ctx.part[a] || ctx.part[b] || ctx.part[c]) continue;
    const sh = (M.share[a] + M.share[b] + M.share[c]) / 3;
    if (sh < 0.02 || !M.len[a] || !M.len[b] || !M.len[c]) continue;
    const ux = P[3 * b] - P[3 * a],
      uy = P[3 * b + 1] - P[3 * a + 1],
      uz = P[3 * b + 2] - P[3 * a + 2],
      vx = P[3 * c] - P[3 * a],
      vy = P[3 * c + 1] - P[3 * a + 1],
      vz = P[3 * c + 2] - P[3 * a + 2];
    const A = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (A <= 0) continue;
    skinA += A * sh;
    lockA += (A * sh) / (M.lock[a] * M.lock[a] * 2.6);
    acc += (A * sh * (M.dens[a] + M.dens[b] + M.dens[c])) / 3;
    cdf[tris.length] = acc;
    tris.push(t);
  }
  const total = Math.max(old.length, Math.round(O.count * F.dense));
  const s0 = F.grow(total - old.length, old, ZONE.body);
  C = ctx.C;
  const rec = F.sync();
  const ids = new Int32Array(total);
  for (let i = 0; i < total; i++) ids[i] = i < old.length ? old[i] : s0 + i - old.length;
  const R = rng(F.coat === 'b' ? 7717 : 4241);
  const pickTri = () => {
    const u = R() * acc;
    let lo = 0,
      hi = tris.length - 1;
    while (lo < hi) {
      const md = (lo + hi) >> 1;
      if (cdf[md] < u) lo = md + 1;
      else hi = md;
    }
    return tris[lo];
  };
  const FN = [
    'len',
    'depth',
    'lock',
    'pull',
    'loose',
    'white',
    'griz',
    'dark',
    'chest',
    'hang',
    'curv',
    'toHead',
    'limb',
    'toLeg',
    'toTail',
    'body',
  ];
  const S = {};
  for (const k of FN) S[k] = new Float32Array(total);
  const root = new Float32Array(3 * total),
    nrm = new Float32Array(3 * total),
    flw = new Float32Array(3 * total),
    col = new Float32Array(3 * total),
    wcol = new Float32Array(3 * total),
    aoS = new Float32Array(2 * total);
  const W0 = O.col.white;
  for (let i = 0; i < total; i++) {
    const s = ids[i];
    let t, b1, b2;
    if (i < old.length && R() < O.keep) {
      t = C.tri[s];
      b1 = C.bary[2 * s];
      b2 = C.bary[2 * s + 1];
      if (!M.len[I[3 * t]]) t = -1;
    } else t = -1;
    if (t < 0) {
      t = pickTri();
      b1 = R();
      b2 = R();
      if (b1 + b2 > 1) {
        b1 = 1 - b1;
        b2 = 1 - b2;
      }
    }
    C.tri[s] = t;
    C.bary[2 * s] = b1;
    C.bary[2 * s + 1] = b2;
    const a = I[3 * t],
      b = I[3 * t + 1],
      c = I[3 * t + 2],
      b0 = 1 - b1 - b2;
    for (const k of FN) {
      const A = M[k];
      S[k][i] = A[a] * b0 + A[b] * b1 + A[c] * b2;
    }
    for (let k = 0; k < 3; k++) {
      root[3 * i + k] = P[3 * a + k] * b0 + P[3 * b + k] * b1 + P[3 * c + k] * b2;
      nrm[3 * i + k] = N[3 * a + k] * b0 + N[3 * b + k] * b1 + N[3 * c + k] * b2;
      flw[3 * i + k] = M.flow[3 * a + k] * b0 + M.flow[3 * b + k] * b1 + M.flow[3 * c + k] * b2;
      col[3 * i + k] = (M.col[3 * a + k] * b0 + M.col[3 * b + k] * b1 + M.col[3 * c + k] * b2) * O.gain;
      const hw = S.toHead[i] * ss(0.01, 0.2, hWh.W[a]);
      wcol[3 * i + k] =
        hw > 0 ? mix(W0[k], hWh.S[3 * a + k] * b0 + hWh.S[3 * b + k] * b1 + hWh.S[3 * c + k] * b2, hw * 0.7) : W0[k];
    }
    const q = 3 * i;
    let l = Math.hypot(nrm[q], nrm[q + 1], nrm[q + 2]) || 1;
    nrm[q] /= l;
    nrm[q + 1] /= l;
    nrm[q + 2] /= l;
    const d = flw[q] * nrm[q] + flw[q + 1] * nrm[q + 1] + flw[q + 2] * nrm[q + 2];
    flw[q] -= nrm[q] * d;
    flw[q + 1] -= nrm[q + 1] * d;
    flw[q + 2] -= nrm[q + 2] * d;
    l = Math.hypot(flw[q], flw[q + 1], flw[q + 2]);
    if (l < 1e-4) {
      flw[q] = nrm[q + 1];
      flw[q + 1] = -nrm[q];
      flw[q + 2] = 0;
      l = Math.hypot(flw[q], flw[q + 1]) || 1;
    }
    flw[q] /= l;
    flw[q + 1] /= l;
    flw[q + 2] /= l;
    const has = ao0.W[a] > 0.02;
    aoS[2 * i] = has ? ao0.S[2 * a] * b0 + ao0.S[2 * b] * b1 + ao0.S[2 * c] * b2 : 0.5;
    aoS[2 * i + 1] = has ? ao0.S[2 * a + 1] * b0 + ao0.S[2 * b + 1] * b1 + ao0.S[2 * c + 1] * b2 : 0.9;
  }
  let meanLock = 0;
  for (let i = 0; i < total; i += 97) meanLock += S.lock[i];
  meanLock /= Math.ceil(total / 97);
  const seeds = (count, scale, vary = 0.55) => {
    const cnt = Math.max(16, Math.round(count)),
      Lp = new Float32Array(3 * cnt),
      inv = new Float32Array(cnt),
      src = new Int32Array(cnt);
    let k = 0,
      tries = 0;
    while (k < cnt && tries++ < cnt * 20) {
      const i = (R() * total) | 0;
      if (R() > (meanLock / S.lock[i]) ** 2 * 0.6) continue;
      src[k] = i;
      Lp[3 * k] = root[3 * i];
      Lp[3 * k + 1] = root[3 * i + 1];
      Lp[3 * k + 2] = root[3 * i + 2];
      const r = S.lock[i] * scale * (1.025 - vary / 2 + vary * R() ** (vary > 0.6 ? 1.5 : 1) * (vary > 0.6 ? 1.25 : 1));
      inv[k] = 1 / (r * r);
      k++;
    }
    return { cnt: k, Lp, inv, src, G: grid(Lp, k, meanLock * scale * 1.8) };
  };
  const TF = seeds(lockA / (O.tuft * O.tuft), O.tuft),
    LK = seeds(lockA, 1, O.mixSize),
    GP = seeds(lockA / (O.group * O.group), O.group);
  const of = new Int32Array(total);
  for (let i = 0; i < total; i++) {
    const q = 3 * i,
      f =
        O.stretch > 1
          ? TF.G.nearAlong(
              root[q],
              root[q + 1],
              root[q + 2],
              TF.inv,
              flw[q],
              flw[q + 1],
              flw[q + 2],
              1 / O.stretch,
              1.5 * S.lock[i] * O.tuft,
            )
          : TF.G.near(root[q], root[q + 1], root[q + 2], TF.inv);
    of[i] = f < 0 ? 0 : f;
  }
  const nT = TF.cnt,
    tLock = new Int32Array(nT),
    tGroup = new Int32Array(nT);
  for (let t = 0; t < nT; t++) {
    const i = TF.src[t],
      q = 3 * i,
      o = 0.5 * S.lock[i] * gauss(t, 700);
    const x = root[q] + flw[q] * o,
      y = root[q + 1] + flw[q + 1] * o,
      z = root[q + 2] + flw[q + 2] * o;
    tLock[t] = Math.max(
      0,
      O.stretch > 1
        ? LK.G.nearAlong(x, y, z, LK.inv, flw[q], flw[q + 1], flw[q + 2], 1 / Math.sqrt(O.stretch), 1.8 * S.lock[i])
        : LK.G.near(x, y, z, LK.inv),
    );
    tGroup[t] = Math.max(0, GP.G.near(x, y, z, GP.inv));
  }
  const skinG = grid(P, 0, 0.012, verts);
  const U = O.U;
  const tX = new Float32Array(3 * nT),
    tEdge = new Float32Array(nT),
    tBody = new Float32Array(3 * nT),
    guide = new Float32Array(15 * nT),
    tInfo = new Float32Array(12 * nT);
  const Q = C.pos,
    CC = C.color,
    pal = O.col;
  const tick = pal.tick,
    tip = pal.tip,
    und = pal.under,
    legc = pal.leg,
    wIn = pal.whiteIn;
  const ul = lum(und[0], und[1], und[2]),
    tl = lum(tick[0], tick[1], tick[2]),
    tpl = lum(tip[0], tip[1], tip[2]);
  const ROOT = [1, 0.7, 0.3, 0.05, 0],
    WR = [1, 0.8, 0.45, 0.1, 0];
  const BANDS = [
    [
      [0, 0, 0.1, 1, 0],
      [0, 0, 0, 0, 1],
    ],
    [
      [0, 0, 0.6, 0.8, 0],
      [0, 0, 0, 0.1, 1],
    ],
    [
      [0, 0, 0, 0.8, 0.5],
      [0, 0, 0, 0, 0.6],
    ],
  ];
  const DK = [0, 0, 0.1, 0.55, 0.95],
    PL = [0, 0, 0.1, 0.6, 0.75];
  const FLECKS = [
    [
      [0, 0, 0.2, 1, 0],
      [0, 0, 0, 0, 1],
    ],
    [
      [0, 0, 0.8, 0.7, 0],
      [0, 0, 0, 0.2, 1],
    ],
    [
      [0, 0, 0, 0.9, 0.7],
      [0, 0, 0, 0, 0.4],
    ],
  ];
  const FDK = [0, 0, 0.2, 0.7, 1],
    FPL = [0, 0, 0.2, 0.8, 0.85],
    SDK = [0, 0.1, 0.3, 0.5, 0.6],
    SPL = [0, 0.1, 0.35, 0.5, 0.5];
  const TN = [0, 0.1, 0.35, 1, 1].map((v) => 1 - O.tipTone * (1 - v)),
    TC = [0, 0.1, 0.35, 1, 1].map((v) => 1 - O.tipTone * O.calmTone * (1 - v));
  const WRAMP = [1, 1, 0.8, 0.25, -0.3];
  const LR = [0.8, 0.8, 0.6, 0, -0.5];
  const streak = (x, y, z) => {
    const a = (x * 0.6 + y * 0.8) * 55,
      b = (x * 0.8 - y * 0.6) * 190;
    return cl(2.6 * noise(a + 11, b, z * 190) + 1.4 * noise(a * 1.7, b * 1.6 + 5, z * 300), -1.4, 1.4);
  };
  const paint = (out, o, i, type, t, hu, bk, tk, bv, isU, isW, dark, edge, fk, lr, comb = 0) => {
    const q = 3 * i;
    if (isW) {
      const dep = O.whiteDepth * (isU ? 1.7 : 1),
        et = edge * O.edgeTint;
      for (let k = 0; k < 5; k++) {
        const e = Math.min(1, WR[k] * dep + (isU ? 0.25 : 0)),
          tt = (1 + (t - 1) * (0.5 + 0.5 * TN[k])) * (1 - 0.4 * O.whiteRamp * WRAMP[k] + 0.12 * O.whiteRamp);
        for (let c = 0; c < 3; c++)
          out[o + 3 * k + c] = Math.min(
            0.98,
            mix(mix(wcol[q + c] * tt, wIn[c] * tt, e), pal.fringe[c] * O.gain * 1.3, et),
          );
      }
      return;
    }
    const et = edge * O.edgeTint;
    const cr = mix(col[q], wcol[q] * 0.85, et),
      cg = mix(col[q + 1], wcol[q + 1] * 0.85, et),
      cb = mix(col[q + 2], wcol[q + 2] * 0.85, et),
      cl0 = lum(cr, cg, cb);
    const hr = cr,
      hg = cg * (1 + hu),
      hb = cb * (1 + 1.4 * hu);
    const us = (cl0 * O.underK) / ul,
      uk = O.underK;
    const ur = mix(und[0] * us, cr * uk, 0.5),
      ug = mix(und[1] * us, cg * uk, 0.5),
      ub = mix(und[2] * us, cb * uk, 0.5);
    const long = fk > 0.05 && rnd(i, 51) < fk * 1.25,
      BB = long ? FLECKS[bv] : BANDS[bv],
      BW = BB[0],
      TW = BB[1],
      TNk = long || O.calmTone === 1 ? TN : TC,
      tickS = Math.min(1.3, (cl0 * O.bandGain) / tl) * Math.sqrt(t);
    const tipS = Math.max(1, (cl0 * Math.max(O.tipFloor, O.bandGain / O.maxBand)) / tpl);
    const lh = O.localHue,
      sf = O.softFlank > 0 && type > 1 && S.griz[i] < 0.35;
    const tr = mix(tick[0], (cr / cl0) * tl, lh * 0.5),
      tg = mix(tick[1], (cg / cl0) * tl, lh * 0.5),
      tb = mix(tick[2], (cb / cl0) * tl, lh * 0.5);
    const pr = mix(tip[0], (cr / cl0) * tpl * 1.1, lh),
      pg = mix(tip[1], (cg / cl0) * tpl * 0.97, lh),
      pb = mix(tip[2], (cb / cl0) * tpl * 0.85, lh);
    for (let k = 0; k < 5; k++) {
      const e = Math.min(1, ROOT[k] * O.rootK + (isU ? 0.6 : 0)),
        tk1 = Math.max(
          0.2,
          1 +
            (t - 1) * (comb > 0 ? mix(TNk[k], 1, comb) : comb < 0 && k < 3 ? TNk[k] * (1 + comb) : TNk[k]) -
            lr * LR[k],
        );
      let r1 = mix(hr * tk1, ur * (isU ? tk1 : 1), e),
        g1 = mix(hg * tk1, ug * (isU ? tk1 : 1), e),
        b1 = mix(hb * tk1, ub * (isU ? tk1 : 1), e),
        bw = 0,
        tw = 0,
        dk = 1;
      if (type === 1) {
        bw = BW[k] * bk;
        tw = TW[k] * tk;
      } else if (type === 2) {
        tw = (sf ? SDK : long ? FDK : DK)[k] * tk;
        dk = 1.25;
      } else if (type === 3) bw = (sf ? SPL : long ? FPL : PL)[k] * bk;
      else if (!isU && k === 4) tw = 0.35 * S.griz[i] * tk;
      if (bw > 0) {
        bw = Math.min(1, bw);
        r1 = mix(r1, tr * tickS, bw);
        g1 = mix(g1, tg * tickS, bw);
        b1 = mix(b1, tb * tickS, bw);
      }
      if (tw > 0) {
        tw = Math.min(1, tw);
        r1 = mix(r1, pr * tipS * dk, tw);
        g1 = mix(g1, pg * tipS * dk, tw);
        b1 = mix(b1, pb * tipS * dk, tw);
      }
      if (dark > 0) {
        const d = k < 2 ? 0.7 : 0.95;
        r1 = mix(r1, legc[0] * dark, d);
        g1 = mix(g1, legc[1] * dark, d);
        b1 = mix(b1, legc[2] * dark, d);
      }
      out[o + 3 * k] = r1;
      out[o + 3 * k + 1] = g1;
      out[o + 3 * k + 2] = b1;
    }
  };
  const typeOf = (r, griz, gmod) => {
    const pA = Math.min(0.6, O.agouti * griz * gmod),
      pD = O.darkH * (0.35 * O.calmBand + griz),
      pP = O.paleH * (0.6 * O.calmBand + griz);
    return r < pA ? 1 : r > 1 - pD ? 2 : r > 1 - pD - pP ? 3 : 0;
  };
  for (let t = 0; t < nT; t++) {
    const i = TF.src[t],
      q = 3 * i,
      L0 = tLock[t],
      G0 = tGroup[t];
    const x = root[q],
      y = root[q + 1],
      z = root[q + 2],
      nx = nrm[q],
      ny = nrm[q + 1],
      nz = nrm[q + 2],
      fx = flw[q],
      fy = flw[q + 1],
      fz = flw[q + 2];
    const bx = ny * fz - nz * fy,
      by = nz * fx - nx * fz,
      bz = nx * fy - ny * fx;
    let whP = S.white[i],
      isW = 0;
    if (x > 0.0 || whP > 0) {
      const a = S.len[i] * O.edgeAt,
        v = skinG.near(x + fx * a, y + fy * a, z + fz * a, null, 2);
      if (v >= 0 && M.len[v]) whP = mix(whP, M.white[v], 0.7 * (1 - ss(0.8, 0.95, whP) * S.toHead[i]));
    }
    if (whP > 0.02 && whP < 0.98) {
      const wob = 0.3 * noise(x * 45 + 3, y * 45, z * 45) + 0.2 * noise(x * 130, y * 90 + 5, z * 130);
      whP = ss(0.5 - O.edgeW, 0.5 + O.edgeW, whP + wob * Math.sqrt(4 * whP * (1 - whP)));
      isW = rnd(t, 702) < whP ? 1 : 0;
    } else {
      whP = whP >= 0.98 ? 1 : 0;
      isW = whP;
    }
    tEdge[t] = whP;
    const soft = Math.max(S.chest[i], isW),
      griz = isW ? 0 : S.griz[i],
      loose = S.loose[i];
    const tex = mix(O.calm, 1, ss(O.ramp[0], O.ramp[1], griz)) * mix(1, O.neckCalm, S.toHead[i]);
    const top1 = ss(0.35, 0.8, ny),
      crest = O.outK * ss(0.5, 0.9, ny),
      ck = mix(1, O.crestK, top1);
    const clean = isW ? 1 : mix(O.cleanK, O.grizK, ss(0.1, 0.6, griz));
    const def = isW
      ? 0
      : mix(O.cleanFlank, O.cleanSh, ss(0.03, 0.1, x)) *
        ss(0.8, 0.4, griz) *
        ss(-0.11, -0.05, x) *
        ss(0.2, 0.15, x) *
        (1 - S.limb[i]) *
        (1 - top1) *
        (1 - soft);
    const comb = isW ? 0 : O.neckComb * ss(0.13, 0.19, x) * ss(0.26, 0.31, y);
    const body = S.body[i] * (1 - 0.5 * S.toHead[i] * (1 - comb)) * ck,
      tier = cl(gauss(L0, 820) * 1.2 + 0.4 * gauss(G0, 905) * (O.crestK < 1 ? 0.5 * ck : 1), -1.3, 1.3);
    const sub =
      ((x - LK.Lp[3 * L0]) * bx + (y - LK.Lp[3 * L0 + 1]) * by + (z - LK.Lp[3 * L0 + 2]) * bz >
      0.3 * S.lock[i] * gauss(L0, 732)
        ? 1
        : 0) +
      2 * L0;
    const subT = cl(gauss(sub, 731), -1.5, 1.5);
    const geo = O.cleanGeo * def,
      sh1 = O.backShort * ss(0.4, 0.85, griz);
    tX[3 * t] = def;
    tX[3 * t + 1] = comb;
    tX[3 * t + 2] = sh1;
    const gap =
      rnd(L0, 802) <
      mix(
        O.gaps * (1 + 0.6 * geo) * (1 - comb) * (1 - 0.6 * sh1) * Math.max(tex, O.tier > 0 ? 0.8 * body : 0),
        O.whiteGaps,
        soft,
      )
        ? 1
        : 0;
    const hk = mix(O.calmH + (O.texH - O.calmH) * ss(O.ramp[0], O.ramp[1], griz), O.whiteH, soft);
    const rel = cl(
      (O.lockH * gauss(L0, 803) + O.tuftH * gauss(t, 703) + O.groupH * gauss(G0, 901)) * hk +
        O.tier * tier * body * (1 + crest) * (1 + geo) * (1 - 0.5 * comb) * (1 - 0.4 * sh1) +
        0.08 * geo * subT -
        O.gapD * gap * ck,
      -0.7,
      mix(0.28 + 0.2 * crest + 0.1 * geo, 0.14, cl((1 - ck) * 2)),
    );
    let L =
      S.len[i] *
      (1 - 0.12 * sh1) *
      Math.exp(
        cl(
          O.lockLen * gauss(L0, 804) * mix(1, 1.3, soft) * (1 + 0.6 * crest) +
            0.12 * gauss(t, 704) +
            0.05 * gauss(G0, 902) -
            0.15 * gap,
          -0.5,
          0.3 + 0.15 * crest - 0.3 * (1 - ck),
        ),
      );
    const H = Math.min(S.depth[i] * Math.exp(rel), 0.62 * L);
    const yaw =
      (O.lockYaw * gauss(L0, 805) + O.tuftYaw * gauss(t, 705) + O.groupYaw * gauss(G0, 903)) *
      loose *
      mix(1, 1.3, soft) *
      (isW ? 1 : mix(1, O.neckK, ss(0.1, 0.17, x)));
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      tx = fx * cy + bx * sy,
      ty = fy * cy + by * sy,
      tz = fz * cy + bz * sy;
    const sx = ny * tz - nz * ty,
      sy2 = nz * tx - nx * tz,
      sz = nx * ty - ny * tx;
    let run = Math.sqrt(Math.max(L * L - H * H, 0.05 * L * L)) * 0.97;
    const bend = (gauss(L0, 806) * 0.06 + gauss(t, 706) * 0.03) * L * loose * (1 - 0.6 * comb);
    let px = LK.Lp[3 * L0] - x,
      py = LK.Lp[3 * L0 + 1] - y,
      pz = LK.Lp[3 * L0 + 2] - z;
    {
      const dn = px * nx + py * ny + pz * nz;
      px -= nx * dn;
      py -= ny * dn;
      pz -= nz * dn;
      const al = px * fx + py * fy + pz * fz,
        da = al * mix(0.7, 1, O.meet);
      px -= fx * da;
      py -= fy * da;
      pz -= fz * da;
      const pl = Math.hypot(px, py, pz),
        lim = Math.min(0.25 * L, 2.2 * S.lock[i]);
      tBody[3 * t] = body;
      tBody[3 * t + 1] = tier;
      tBody[3 * t + 2] = cl(pl / Math.max(1e-4, 1 / Math.sqrt(LK.inv[L0])));
      if (O.meet > 0)
        L = Math.max(
          0.6 * L,
          L +
            cl(al, -0.25 * L, 0.25 * L) *
              Math.min(1, O.meet * (1 + 0.4 * geo)) *
              Math.min(1, body) *
              (1 - 0.7 * comb) *
              (1 - 0.6 * sh1),
        );
      if (pl > lim) {
        px *= lim / pl;
        py *= lim / pl;
        pz *= lim / pl;
      }
    }
    if (O.meet > 0) run = Math.sqrt(Math.max(L * L - H * H, 0.05 * L * L)) * 0.97;
    const pull = Math.min(
      0.9,
      S.pull[i] * (0.6 + 0.8 * rnd(L0, 807)) * mix(1, O.whitePull, soft) * (1 + 0.4 * geo) * (1 - 0.35 * sh1),
    );
    let drop = 0;
    {
      const ex = x + tx * run,
        ey = y + ty * run,
        ez = z + tz * run,
        v = skinG.near(ex, ey, ez, null, 2);
      if (v >= 0 && N[3 * v] * nx + N[3 * v + 1] * ny + N[3 * v + 2] * nz > 0.3) {
        const d = (P[3 * v] - ex) * nx + (P[3 * v + 1] - ey) * ny + (P[3 * v + 2] - ez) * nz;
        drop = cl(d, -0.5 * run, 0.2 * run) * (1 - 0.4 * S.hang[i]);
      }
    }
    const fitL = Math.min(1.05, L / Math.max(1e-4, Math.hypot(run, H + drop)));
    const lr = 0.5 * rnd(L0, 808) + 0.5 * rnd(t, 717),
      ex =
        mix(
          Math.max(0.6, mix(O.tuck + O.tuckVar * (2 * lr - 1), 0.85 + 0.25 * (2 * lr - 1), soft)) *
            (1 + 0.08 * gauss(t, 707)),
          0.75 + 0.1 * (2 * lr - 1),
          comb,
        ) +
        0.5 * sh1;
    for (let k = 1; k < 5; k++) {
      const u = U[k],
        a = run * u,
        h = H * Math.pow(u, ex) + drop * u * u,
        sd = bend * u * u,
        c = pull * Math.pow(u, 1.6),
        j = 15 * t + 3 * k;
      guide[j] = (tx * a + sx * sd + nx * h + px * c) * fitL;
      guide[j + 1] = (ty * a + sy2 * sd + ny * h + py * c) * fitL;
      guide[j + 2] = (tz * a + sz * sd + nz * h + pz * c) * fitL;
    }
    const gmod = 1 + O.gmod * (rnd(G0, 904) - 0.5);
    const type = comb > 0.5 ? 0 : typeOf(rnd(t, 708) < O.share ? rnd(L0, 809) : rnd(t, 709), griz, gmod);
    const ltone = gauss(L0, 810),
      ttone = gauss(t, 710);
    const bt =
      body * clean * (1 + 0.5 * def) * (O.tierTone * tier - O.sideTone * (1 + comb) * (tBody[3 * t + 2] - 0.6)) +
      O.cleanSub * (def + 0.4 * comb) * subT +
      (O.cleanStreak > 0 && def > 0
        ? O.cleanStreak * def * streak(x + tx * run * 0.8, y + ty * run * 0.8, z + tz * run * 0.8)
        : 0);
    tBody[3 * t] = body * clean;
    const tone = isW
      ? Math.exp(O.whiteVar * ttone + O.whiteLock * ltone + 0.9 * rel + 0.5 * bt)
      : Math.exp(
          cl(
            (O.tuftVar * ttone * (1 - 0.3 * sh1) + O.lockVar * ltone + O.relVar * rel * (1 - 0.6 * sh1)) * tex + bt,
            -0.7,
            0.6,
          ),
        );
    const dP = S.dark[i],
      dark = !isW && dP > 0.03 && rnd(t, 711) < dP ? 0.8 + 0.7 * rnd(t, 712) : 0;
    const f = 12 * t;
    tInfo[f] = type;
    tInfo[f + 1] = tone;
    tInfo[f + 2] = O.hueVar * (gauss(t, 713) + 0.6 * gauss(L0, 811));
    tInfo[f + 3] = O.band * (0.75 + 0.45 * rnd(t, 714));
    tInfo[f + 4] = O.tipK * (0.8 + 0.4 * rnd(t, 715));
    tInfo[f + 5] = (rnd(t, 716) * 3) | 0;
    tInfo[f + 6] = isW;
    tInfo[f + 7] = dark;
    tInfo[f + 8] = rel;
    tInfo[f + 9] = gap;
    tInfo[f + 10] = cl(0.6 * ltone + 0.3 * ttone, -1, 1);
    tInfo[f + 11] = tex;
  }
  const layer = new Uint8Array(total),
    white = new Uint8Array(total),
    lens = new Float32Array(total),
    wts = new Float32Array(total);
  const U12 = U.map((u) => Math.pow(u, 1.2)),
    U08 = U.map((u) => Math.pow(u, 0.8)),
    U2 = U.map((u) => u * u);
  let area1 = 0;
  for (let i = 0; i < total; i++) {
    const s = ids[i],
      q = 3 * i,
      o = 15 * s,
      t = of[i],
      f = 12 * t,
      gq = 3 * TF.src[t];
    const x = root[q],
      y = root[q + 1],
      z = root[q + 2],
      nx = nrm[q],
      ny = nrm[q + 1],
      nz = nrm[q + 2];
    const eP = tEdge[t],
      edge = 4 * eP * (1 - eP),
      isW = edge > 0 && rnd(s, 40) < O.edgeMix ? (rnd(s, 41) < eP ? 1 : 0) : tInfo[f + 6],
      gap = tInfo[f + 9],
      rel = tInfo[f + 8],
      tex = tInfo[f + 11],
      soft = Math.max(S.chest[i], isW);
    const rl = rnd(s, 11),
      strayP =
        (O.stray + O.strayBack * ss(0.4, 0.85, ny) * ss(0.2, 0.12, x)) *
        (1 - 0.8 * S.limb[i]) *
        (1 - 0.7 * S.toHead[i]) *
        (1 - 0.6 * soft);
    const underP = gap ? O.gapU : O.under;
    const lay =
      rl < strayP
        ? LAYER.stray
        : rl < strayP + underP
          ? LAYER.under
          : rl < strayP + underP + O.guard
            ? LAYER.guard
            : LAYER.cover;
    layer[i] = lay;
    white[i] = isW;
    const isU = lay === LAYER.under,
      isG = lay === LAYER.guard,
      isS = lay === LAYER.stray;
    const fk = isW || isU || isS ? 0 : O.fleck * ss(0.15, 0.9, S.griz[i]),
      def = tX[3 * t],
      comb = tX[3 * t + 1],
      sh1 = tX[3 * t + 2],
      fe = Math.max(fk, O.cleanGeo * def * 0.8);
    const ls =
      (isU
        ? O.underLen
        : isG
          ? O.guardLen
          : isS
            ? O.strayLen * (0.9 + 0.2 * rnd(s, 12))
            : mix(O.coverLen, O.guardLen, 0.6 * fe)) *
      (1 + O.lenJ * (1 - 0.6 * fe) * cl(gauss(s, 13), -2, 1.8));
    const hs =
      (isU
        ? O.underH
        : isG
          ? O.guardH
          : isS
            ? O.strayH * (0.9 + 0.25 * rnd(s, 14))
            : mix(O.coverH, O.guardH, 0.6 * fe)) *
      (1 + O.hJ * (1 - 0.6 * fe) * gauss(s, 15));
    let ox = x - root[gq],
      oy = y - root[gq + 1],
      oz = z - root[gq + 2];
    const far = ox * ox + oy * oy + oz * oz > 0.0001 * O.stretch;
    const gat =
      isS || far ? 0 : isU ? 0.25 : O.gather * (0.7 + 0.6 * rnd(s, 16)) * mix(1, O.whiteGather, soft) * (1 + 0.5 * fe);
    const gatM = gat < 0.95 ? gat : 0.95;
    const gx = guide[15 * t + 12],
      gy = guide[15 * t + 13],
      gz = guide[15 * t + 14];
    let bx = ny * gz - nz * gy,
      by = nz * gx - nx * gz,
      bz = nx * gy - ny * gx;
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz),
      bl = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
    const sw =
      (O.jitter * S.loose[i] * gauss(s, 17) * (isU ? 3 : isS ? 3 : isG ? 1.3 : 1) * (1 - 0.6 * comb) * gl) / bl;
    bx *= sw;
    by *= sw;
    bz *= sw;
    Q[o] = x;
    Q[o + 1] = y;
    Q[o + 2] = z;
    let len = 0,
      px = x,
      py = y,
      pz = z;
    for (let k = 1; k < 5; k++) {
      const j = 15 * t + 3 * k,
        c = gatM * U12[k],
        w2 = U2[k];
      const ax = guide[j],
        ay = guide[j + 1],
        az = guide[j + 2],
        h = ax * nx + ay * ny + az * nz,
        dh = h * (hs - ls);
      const nx_ = x + ax * ls + nx * dh - ox * c + bx * w2,
        ny_ = y + ay * ls + ny * dh - oy * c + by * w2,
        nz_ = z + az * ls + nz * dh - oz * c + bz * w2;
      Q[o + 3 * k] = nx_;
      Q[o + 3 * k + 1] = ny_;
      Q[o + 3 * k + 2] = nz_;
      const dx_ = nx_ - px,
        dy_ = ny_ - py,
        dz_ = nz_ - pz;
      len += Math.sqrt(dx_ * dx_ + dy_ * dy_ + dz_ * dz_);
      px = nx_;
      py = ny_;
      pz = nz_;
    }
    lens[i] = len;
    const w =
      (isU ? O.underW : isG ? O.guardW : isS ? O.strayW : O.coverW) *
      (0.85 + 0.3 * rnd(s, 20)) *
      (0.7 + 0.3 * cl(len / 0.045)) *
      (tInfo[f] > 0 ? mix(1, O.fleckW, fk) : 1);
    wts[i] = w;
    area1 += w * len;
    const griz = isW ? 0 : S.griz[i];
    let type = tInfo[f];
    if (isU || comb > 0.5) type = 0;
    else if (isS || isW !== tInfo[f + 6] || rnd(s, 21) < O.own * (1 - 0.8 * fk)) type = typeOf(rnd(s, 23), griz, 1);
    const tone =
      (isU ? Math.sqrt(tInfo[f + 1]) : tInfo[f + 1]) *
      Math.exp((isW ? O.whiteHair : O.hairVar * (0.7 + 0.5 * tex) * (1 + 0.8 * comb + 0.4 * sh1)) * gauss(s, 22));
    let dark = tInfo[f + 7];
    if (O.sockMix > 0 && !isW && S.dark[i] > 0.03 && rnd(s, 60) < O.sockMix)
      dark = rnd(s, 61) < S.dark[i] ? 0.8 + 0.7 * rnd(s, 62) : 0;
    const bd = tBody[3 * t];
    paint(
      CC,
      o,
      i,
      type,
      tone,
      tInfo[f + 2],
      tInfo[f + 3],
      tInfo[f + 4] * (0.85 + 0.3 * rnd(s, 26)),
      rnd(s, 27) < 0.5 * (1 - fk) ? (rnd(s, 28) * 3) | 0 : tInfo[f + 5],
      isU,
      isW,
      dark,
      edge,
      fk,
      isU ? 0 : (O.lockRamp * bd + O.cleanRamp * def * (0.6 + 0.4 * (0.5 + 0.5 * tBody[3 * t + 1]))) * (1 - comb),
      comb > 0 || sh1 <= 0 ? Math.max(comb, O.cleanRun * def) : -0.6 * sh1,
    );
    const a0 = aoS[2 * i],
      a1 = aoS[2 * i + 1];
    const ok1 = mix(1, O.backOpen, sh1),
      open = cl(
        0.5 +
          O.openK * (isW ? O.whiteOpen : ok1) * rel +
          O.lockOpen * ok1 * bd * (tBody[3 * t + 1] - 0.8 * (tBody[3 * t + 2] - 0.6)) +
          (isU ? -0.25 : isG ? 0.1 : isS ? 0.4 : 0),
      );
    const uScale = isU ? 0.65 : 1,
      aoMod = 0.4 * (open - 0.5) * O.ao;
    for (let k = 0; k < 5; k++) {
      C.ao[K * s + k] = cl(mix(a0, a1, U08[k] * uScale) * (1 + aoMod * U[k]), 0.05, 1);
    }
    C.nrm[3 * s] = nx;
    C.nrm[3 * s + 1] = ny;
    C.nrm[3 * s + 2] = nz;
    C.opacity[s] = 1;
    C.gloss[s] = (isU ? 0.25 : isG || isS ? 0.85 + 0.4 * rnd(s, 30) : 0.6 + 0.3 * rnd(s, 30)) * O.gloss;
    F.take(s);
    rec.zone[s] = ZONE.body;
    rec.layer[s] = lay;
    rec.lock[s] = O.recGroup && !isW ? 200000 + tGroup[t] : 100000 + tLock[t];
    rec.white[s] = isW ? O.whiteRec * (1 - 0.35 * edge) : 0.2 * edge;
    rec.dark[s] = dark > 0 ? 1 : 0;
    rec.griz[s] = isW ? 0 : Math.max(griz * O.grizRec, O.rough * Math.min(1, bd));
    rec.depth[s] = S.depth[i];
    rec.len[s] = len;
    rec.open[s] = open;
    rec.tone[s] = O.tier > 0 ? cl(tBody[3 * t + 1] * bd * ok1, -1, 1) : tInfo[f + 10] * 0.6;
  }
  if (O.crestFit > 0) {
    const X0 = -0.24,
      DX = 0.01,
      NB = 44,
      bins = Array.from({ length: NB }, () => []);
    for (let i = 0; i < total; i++) {
      if (layer[i] < LAYER.cover || layer[i] === LAYER.stray || nrm[3 * i + 1] < 0.5) continue;
      const o = 15 * ids[i];
      for (let k = 3; k < 5; k++) {
        if (Math.abs(Q[o + 3 * k + 2]) > 0.025) continue;
        const b = Math.floor((Q[o + 3 * k] - X0) / DX);
        if (b >= 0 && b < NB) bins[b].push(Q[o + 3 * k + 1]);
      }
    }
    const top = new Float32Array(NB),
      ok = new Uint8Array(NB);
    for (let b = 0; b < NB; b++)
      if (bins[b].length > 20) {
        bins[b].sort((p, q) => p - q);
        top[b] = bins[b][Math.floor(bins[b].length * 0.9)];
        ok[b] = 1;
      }
    const sm = new Float32Array(NB);
    for (let b = 0; b < NB; b++) {
      let sw = 0,
        sx = 0,
        sy = 0,
        sxx = 0,
        sxy = 0;
      for (let d = -7; d <= 7; d++) {
        const j = b + d;
        if (j < 0 || j >= NB || !ok[j]) continue;
        const w = Math.exp((-d * d) / 18);
        sw += w;
        sx += w * d;
        sy += w * top[j];
        sxx += w * d * d;
        sxy += w * d * top[j];
      }
      if (sw <= 0) continue;
      const den = sw * sxx - sx * sx,
        sl = den > 1e-6 ? (sw * sxy - sx * sy) / den : 0;
      const dx = (X0 + (b + 0.5) * DX + 0.07) / 0.06;
      sm[b] = (sy - sl * sx) / sw - O.crestTrim * Math.exp(-dx * dx);
    }
    const at = (A, x) => {
      const f = cl((x - X0) / DX - 0.5, 0, NB - 1.001),
        b = f | 0;
      return mix(A[b], A[b + 1], f - b);
    };
    for (let b = 0; b < NB; b++) if (!ok[b]) top[b] = sm[b];
    for (let i = 0; i < total; i++) {
      const ny = nrm[3 * i + 1];
      if (ny < 0.3 || layer[i] === LAYER.stray) continue;
      const o = 15 * ids[i],
        xt = Q[o + 12],
        zt = Math.abs(Q[o + 14]);
      const w = O.crestFit * ss(0.3, 0.7, ny) * ss(-0.23, -0.18, xt) * ss(0.19, 0.13, xt) * ss(0.07, 0.04, zt);
      if (w <= 0) continue;
      const line = at(sm, xt),
        shift = cl(line - at(top, xt), -0.008, 0.006),
        give = 0.0015 + 0.002 * rnd(ids[i], 71) * (layer[i] === LAYER.guard ? 1.5 : 0.5);
      for (let k = 1; k < 5; k++) {
        const u = U[k];
        let y = Q[o + 3 * k + 1] + shift * u * w;
        const lim = at(sm, Q[o + 3 * k]) + give - (0.6 * Math.max(0, Math.abs(Q[o + 3 * k + 2]) - 0.02) ** 2) / 0.05;
        if (y > lim) y -= (y - lim) * 0.7 * w;
        Q[o + 3 * k + 1] = y;
      }
    }
  }
  {
    const cell = 0.025,
      Gm = new Map(),
      key = (i, j, k) => (i + 64) * 16384 + (j + 64) * 128 + k + 64;
    const VW = [0, 0.05, 0.3, 0.4, 0.25],
      cellOf = new Int32Array(total);
    for (let i = 0; i < total; i++) {
      const s = ids[i];
      if (white[i] || rec.dark[s] || rec.white[s] > 0) {
        cellOf[i] = -1;
        continue;
      }
      const q = 3 * i,
        id = key(Math.floor(root[q] / cell), Math.floor(root[q + 1] / cell), Math.floor(root[q + 2] / cell));
      cellOf[i] = id;
      let e = Gm.get(id);
      if (!e) Gm.set(id, (e = new Float64Array(6)));
      const w = (layer[i] === LAYER.under ? 0.3 : 1) * wts[i] * lens[i];
      for (let c = 0; c < 3; c++) {
        let a = 0;
        for (let k = 1; k < 5; k++) a += CC[15 * s + 3 * k + c] * VW[k];
        e[c] += a * w;
        e[3 + c] += col[q + c] * w;
      }
    }
    const fix = new Map();
    for (const [id] of Gm) {
      const a = new Float64Array(6);
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++)
          for (let dk = -1; dk <= 1; dk++) {
            const e = Gm.get(id + di * 16384 + dj * 128 + dk);
            if (e) for (let c = 0; c < 6; c++) a[c] += e[c];
          }
      fix.set(
        id,
        [0, 1, 2].map((c) => cl(a[3 + c] / Math.max(a[c], 1e-9), 0.6, 1.8)),
      );
    }
    for (let i = 0; i < total; i++) {
      const f = fix.get(cellOf[i]);
      if (!f) continue;
      const o = 15 * ids[i];
      for (let k = 0; k < 5; k++)
        for (let c = 0; c < 3; c++) CC[o + 3 * k + c] = Math.min(0.97, CC[o + 3 * k + c] * f[c]);
    }
  }
  const ws = (area0 * O.area) / area1;
  let Lsum = 0,
    Dsum = 0;
  for (let i = 0; i < total; i++) {
    C.width[ids[i]] = wts[i] * ws;
    Lsum += lens[i];
    Dsum += S.depth[i];
  }
  for (let v = 0; v < nv; v++) {
    if (ctx.part[v] || !M.len[v] || Math.round(m.mat[4 * v]) !== 0) continue;
    const w = ss(0.2, 0.8, M.share[v]);
    if (w <= 0) continue;
    for (let c = 0; c < 3; c++) {
      let t = mix(M.col[3 * v + c] * O.gain * 0.7, W0[c] * 0.6, M.white[v]);
      t = mix(t, legc[c] * 1.5, M.dark[v]);
      m.color[3 * v + c] = mix(m.color[3 * v + c], t, w);
      m.comb[3 * v + c] = mix(m.comb[3 * v + c], M.flow[3 * v + c], w);
    }
    m.mat[4 * v + 2] = mix(m.mat[4 * v + 2], M.depth[v], w);
  }
  if (O.sockMix > 0) {
    const keep = [];
    for (let i = 0; i < total; i++) {
      const s = ids[i];
      if (root[3 * i + 1] < 0.27 && !white[i] && !rec.dark[s]) keep.push(s);
    }
    const saved = new Float32Array(15 * keep.length);
    keep.forEach((s, j) => saved.set(CC.subarray(15 * s, 15 * s + 15), 15 * j));
    ctx._pelt = { keep, saved, O };
  }
  let smax = 0;
  for (let v = 0; v < nv; v++) smax = Math.max(smax, sink[v]);
  ctx.fx.info.pelt = {
    n: total,
    old: old.length,
    locks: LK.cnt,
    tufts: nT,
    len: +((Lsum / total) * 1000).toFixed(1),
    depth: +((Dsum / total) * 1000).toFixed(1),
    guardW: +(ws * O.guardW * 1000).toFixed(3),
    sink: +(smax * 1000).toFixed(1),
    ms: Math.round(performance.now() - t0),
  };
}

export function settle(ctx) {
  const K = ctx._pelt,
    F = ctx.fur,
    sock = F?.brush?.sock;
  if (!K || !sock) return;
  const { keep, saved, O } = K,
    C = ctx.C,
    R = F.rec,
    Q = C.pos,
    CC = C.color,
    V = F.v,
    I = ctx.m.index,
    leg = F.pal.leg;
  let n = 0;
  for (let j = 0; j < keep.length; j++) {
    const s = keep[j],
      o = 15 * s,
      x = Q[o],
      y = Q[o + 1],
      z = Q[o + 2],
      v = I[3 * C.tri[s]];
    if (Math.max(V.fore[v] || 0, V.hind[v] || 0) < 0.6) continue;
    const st = noise(x * 320 + 7, y * 25, z * 320),
      off = 0.035 * st + 0.012 * gauss(s, 63);
    if (R.dark[s] > 0.5) {
      if (sock(x, y + 0.03, z) < 0.5 && sock(x, y + Math.max(0, off) + 0.004, z) < 0.5 && rnd(s, 64) < 0.75) {
        CC.set(saved.subarray(15 * j, 15 * j + 15), o);
        R.dark[s] = 0;
        n++;
      }
    } else if (off < 0 && sock(x, y + off * 1.2, z) > 0.5 && rnd(s, 65) < O.sockMix) {
      const k = 1.3 + 0.6 * rnd(s, 66);
      for (let i = 0; i < 5; i++)
        for (let c = 0; c < 3; c++) CC[o + 3 * i + c] = mix(saved[15 * j + 3 * i + c], leg[c] * k, i < 2 ? 0.5 : 0.9);
      R.dark[s] = 1;
      n++;
    }
  }
  if (ctx.fx.info.pelt) ctx.fx.info.pelt.sockMixed = n;
  ctx._pelt = null;
}
