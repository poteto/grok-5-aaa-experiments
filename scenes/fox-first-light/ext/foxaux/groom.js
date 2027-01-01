import { norm, mix3, gs, g3, curve } from './v3.js';
import { landmarks, makeMarks, MARK_DEF } from './groom-marks.js';
import { fur, ZONE, LAYER, gauss } from './furlib.js';
import { surfaceField, pointHash, meanGrid, tuftAt, SF } from './groom-grow.js';

export const DEF = {
  ...MARK_DEF,
  count: 110000,
  cover: 1.2,
  length: 1,
  muzzleLen: 0.85,
  crownLen: 0.9,
  cheekLen: 1.32,
  ruffLen: 1.1,
  throatLen: 0.95,
  jawLen: 0.85,
  fullness: 1,
  lift: 1.0,
  vary: 0.26,
  loose: 0.8,
  clump: 0.45,
  lockSize: 0.22,
  lockVary: 0.9,
  broad: 0.1,
  emerge: 0.75,
  gather: 1,
  coverLen: 0.88,
  tuftH: 0.14,
  tuftYaw: 0.07,
  rim: 0.4,
  rimPull: 0.4,
  gaps: 0.2,
  runLen: 7,
  calm: 1,
  calmLift: 0.74,
  calmEv: 0.8,
  velvet: 1,
  stream: 1,
  streamEv: 0.35,
  streamSize: 1.6,
  layer: 1,
  layerSize: 0.85,
  layerPull: 0.5,
  layerGaps: 0.04,
  leafEv: 0.5,
  leafLift: 0.2,
  fibreEv: 0.55,
  fibreW: 1.6,
  relief: 0.7,
  smear: 0.5,
  leafPig: 0.08,
  softWhite: 1,
  faceDeep: 0.5,
  muzDeep: 0.05,
  ruffDeep: 0,
  faceMute: 0,
  muzMute: 0.1,
  napeGriz: 0.2,
  overlap: 0.4,
  tuftPull: 0.7,
  wave: 0.012,
  tuft: 1.8,
  under: 0.28,
  guard: 0.2,
  guardLen: 1.08,
  guardLift: 1.12,
  guardW: 1.8,
  stray: 0.012,
  droop: 1.1,
  fan: 1,
  neckLen: 46,
  neckDepth: 15,
  level: 1,
  cal: [0.82, 0.88, 1.15],
  neckCal: 0.9,
  buffK: 1,
  napeRed: 0.6,
  deepShare: 0.15,
  jitter: 0.14,
  hue: 1,
  tick: 0.18,
  browTick: 0.4,
  crownTick: 0.06,
  tuftTick: 0.65,
  accent: 0.25,
  accentW: 1.8,
  darkTip: 0.45,
  griz: 0.3,
  grey: 0.05,
  underK: 0.5,
  lockTone: 0.06,
  smoke: 0.04,
  weave: 1,
  borderW: 1.15,
  cross: 1,
  detail: 0.8,
  locksK: 1,
  fineK: 1,
  lockEv: 0.13,
  tierEv: 0.19,
  flankEv: 0.21,
  rampEv: 0.25,
  coverEv: 0.35,
  grainEv: 0.34,
  underEv: 0.6,
  tickEv: 0.95,
  tipEv: 1.05,
  innerK: 0.1,
  shortK: 0.55,
  whiteK: 0.6,
  hold: 0.8,
  gain: 0,
  gainW: 0,
  tint: 0.12,
  hostLock: 0.15,
  hostClump: 0.3,
  neck: 1,
  cleanBib: 0,
  duskStops: 0.9,
  hostEdge: 0.2,
  hostRing: 0.5,
  hostSock: 0.6,
  hostRuff: 0.3,
  hostBlend: 0.2,
};

export const COATS = {
  a: { locksK: 0.6, fineK: 1.0, whiteK: 0.4 },
  b: {
    count: 120000,
    cover: 1.15,
    length: 1.04,
    cheekLen: 1.15,
    ruffLen: 1.12,
    throatLen: 1.05,
    crownLen: 1,
    fullness: 0.95,
    lift: 1.05,
    vary: 0.3,
    loose: 0.95,
    clump: 0.5,
    lockSize: 0.24,
    lockVary: 1.1,
    broad: 0.2,
    wave: 0.02,
    under: 0.22,
    guard: 0.25,
    guardLen: 1.15,
    guardLift: 1.2,
    guardW: 2.0,
    stray: 0.025,
    fan: 1.15,
    cal: [0.85, 0.83, 0.8],
    buffK: 0.9,
    napeRed: 0.7,
    deepShare: 0.2,
    jitter: 0.16,
    hue: 0.8,
    tick: 0.22,
    browTick: 0.5,
    crownTick: 0.28,
    accent: 0.2,
    darkTip: 0.6,
    griz: 1,
    grey: 0.08,
    underK: 0.6,
    lockTone: 0.07,
    smoke: 0.35,
    detail: 1.0,
    tickEv: 1.0,
    tipEv: 1.15,
    rim: 1.25,
    gaps: 0.28,
    tuftH: 0.17,
  },
};

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const satOf = (r, g, b) => {
  const mx = Math.max(r, g, b, 1e-4);
  return (mx - Math.min(r, g, b)) / mx;
};
const whiteOf = (r, g, b) => (1 - ss(0.3, 0.7, satOf(r, g, b))) * ss(0.12, 0.25, lum(r, g, b));
const hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
const rnd = (s, k) => {
  let x = (Math.imul(s + 1, 0x9e3779b1) + Math.imul(k + 1, 7919)) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const gn = (s, k) => {
  let h = Math.imul(s + 0x51ed, 0x9e3779b1) ^ Math.imul(k + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 16;
  return ((h & 1023) + ((h >>> 10) & 1023) + ((h >>> 20) & 1023) - 1534.5) / 512;
};

function makeFlow(K, P) {
  const E = K.emid,
    M = K.ntip[0] - E[0],
    back = Math.max(30, E[0] - K.ear[0]),
    N = K.nc;
  return (u, v, w) => {
    const t = (u - E[0]) / M,
      lip = K.lipV(Math.max(u, K.corner[0]));
    let fu = -1,
      fv = 0.04,
      fw = 0;
    const muz = ss(0.1, 0.5, t);
    const dn = hyp(u - N[0], v - N[1], w);
    const rad = ss(45, 12, dn);
    fv += (rad * 1.1 * (v - N[1])) / (dn + 4);
    fw += (rad * 1.1 * w) / (dn + 4);
    fv -= 0.18 * muz * ss(2, 10, w) * ss(lip + 22, lip + 4, v);
    const fore = gs(u, E[0] - 6, 26) * ss(E[1] - 4, E[1] + 10, v);
    fv += 0.7 * fore * (1 - ss(E[1] + 18, E[1] + 32, v));
    fw += 0.5 * fore * ss(3, 22, w);
    const ch = ss(E[0] + 22, E[0] - 4, u) * ss(E[1] + 20, E[1] + 2, v);
    const lowc = ss(E[1] + 8, lip - 18, v),
      rear = ss(E[0] - 5, E[0] - back, u);
    fv -= ch * (0.5 + 0.4 * lowc + 0.45 * rear) * P.droop;
    fw += ch * (0.35 * (1 - rear) + 0.1) * P.fan;
    const tmp = gs(u, E[0] - 28, 22) * gs(v, E[1] + 8, 12) * ss(20, 32, w);
    fv += 0.1 * tmp;
    const ex = u - E[0],
      ey = v - E[1],
      R = K.elen * 0.75;
    const q = Math.hypot(ex / 1.4, ey * 1.2) / R,
      near = Math.exp(-q * q * 0.45) * ss(5, 12, w);
    if (near > 0.01) {
      const sgn = clamp((ey + 1) / 4, -1, 1);
      fv += near * sgn * (1.4 * clamp(ex / R, -0.6, 1) + 0.2);
      fw += near * 0.25;
    }
    const th = ss(lip - 12, lip - 38, v) * ss(E[0] + 5, E[0] - 30, u);
    fv = mix(fv, -1.3, th);
    fu = mix(fu, -0.55, th);
    fw = mix(fw, 0.12, th);
    const ax = u - K.ear[0],
      ay = v - K.ear[1],
      az = w - K.ear[2],
      ar = hyp(ax, ay, az) / (K.earW * 0.6),
      en = Math.exp(-ar * ar);
    fv -= 0.6 * en * ss(-5, 15, ax);
    fw += 0.4 * en * clamp(az / 15, -1, 1);
    const np = ss(K.ear[0] - 5, K.ear[0] - 35, u);
    fv = mix(fv, Math.min(fv, -0.6 - 0.4 * ss(10, 30, w)), np);
    return norm([fu, fv, fw]);
  };
}

function findBib(ctx, K, P, sU, sV, sW) {
  const { m, C, n } = ctx,
    W = ctx.w,
    I = m.index,
    MP = m.pos,
    S0 = ctx.strands[0],
    Q = C.pos,
    CC = C.color,
    NC = C.count;
  const wv = (s) => {
    const t = 3 * C.tri[s],
      b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1];
    return (W[I[t]] || 0) * (1 - b1 - b2) + (W[I[t + 1]] || 0) * b1 + (W[I[t + 2]] || 0) * b2;
  };
  const rootOf = (s, out) => {
    const t = 3 * C.tri[s],
      a = 3 * I[t],
      b = 3 * I[t + 1],
      c = 3 * I[t + 2],
      b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1],
      b0 = 1 - b1 - b2;
    for (let k = 0; k < 3; k++) out[k] = MP[a + k] * b0 + MP[b + k] * b1 + MP[c + k] * b2;
    return out;
  };
  const R3 = [0, 0, 0];
  const MK0 = makeMarks(K, P);
  const endV = MK0.end[1];
  const NR = 24,
    NU = 60,
    RS = 8,
    US = 5,
    RV0 = endV + 24,
    RU0 = -200;
  const rows = new Float32Array(NR * NU * 4),
    FR0 = endV - 160,
    fr = new Float32Array(50).fill(-1e9);
  const inSet = new Uint8Array(NC);
  for (const s of S0) inSet[s] = 1;
  const neckS = [];
  if (P.neck > 0 && ctx.raw && ctx.neckW)
    for (let s = 0; s < NC; s++) {
      const o = 15 * s;
      if (inSet[s] || Q[o] < 0.13 || Q[o + 1] < 0.25) continue;
      const v = I[3 * C.tri[s]];
      if (ctx.part[v] || v >= (ctx.n0 || n)) continue;
      if (ctx.raw[3 * v] < 0.14 || ctx.raw[3 * v + 1] < 0.25 || ctx.headW[v] + ctx.neckW[v] < 0.08) continue;
      inSet[s] = 2;
      neckS.push(s);
    }
  for (let s = 0; s < NC; s += 2) {
    const o = 15 * s;
    if (Q[o] < 0.1 || Q[o + 1] < 0.15) continue;
    if (ctx.part[I[3 * C.tri[s]]]) continue;
    rootOf(s, R3);
    const x = R3[0] + 0.6 * (Q[o + 12] - Q[o]),
      y = R3[1] + 0.6 * (Q[o + 13] - Q[o + 1]),
      z = R3[2] + 0.6 * (Q[o + 14] - Q[o + 2]);
    const u = sU(x, y),
      v = sV(x, y),
      w = Math.abs(sW(z));
    if (w < 16 && u > -100) {
      const r = Math.floor((v - FR0) / 5);
      if (r >= 0 && r < 50 && u > fr[r]) fr[r] = u;
    }
    if (w < 22) continue;
    const r = Math.floor((RV0 - v) / RS),
      c = Math.floor((u - RU0) / US);
    if (r < 0 || c < 0 || r >= NR || c >= NU) continue;
    const k = 4 * (r * NU + c),
      wh = whiteOf(CC[o + 9], CC[o + 10], CC[o + 11]);
    rows[k] += wh;
    rows[k + 1]++;
    rows[k + 2] += wv(s);
    if (!inSet[s]) rows[k + 3] += wh;
  }
  const eU = new Float32Array(NR).fill(NaN),
    eW = new Float32Array(NR),
    eOut = new Float32Array(NR);
  for (let r = 0; r < NR; r++) {
    let prev = -1,
      pc = 0,
      seen = false;
    for (let c = NU - 1; c >= 0; c--) {
      let a = 0,
        b = 0,
        ww = 0,
        out = 0;
      for (let q = Math.max(0, c - 1); q <= Math.min(NU - 1, c + 1); q++) {
        const k = 4 * (r * NU + q);
        a += rows[k];
        b += rows[k + 1];
        ww += rows[k + 2];
        out += rows[k + 3];
      }
      if (b < 3 || eU[r] === eU[r]) continue;
      const f = a / b;
      if (f > 0.5) {
        seen = true;
        prev = f;
        pc = c;
        eW[r] = ww / b;
      } else if (seen) {
        eU[r] = RU0 + US * (c + 0.5 + ((pc - c) * (0.5 - f)) / Math.max(1e-3, prev - f));
        for (let q = c; q < Math.min(NU, c + 8); q++) eOut[r] += rows[4 * (r * NU + q) + 3];
      }
    }
  }
  let bib = null;
  {
    const ok = [];
    for (let r = 0; r < NR; r++) if (eU[r] === eU[r]) ok.push(r);
    if (ok.length > 3) {
      for (let r = 0; r < NR; r++)
        if (eU[r] !== eU[r]) {
          let b = ok[0];
          for (const q of ok) if (Math.abs(q - r) < Math.abs(b - r)) b = q;
          eU[r] = eU[b];
        }
      const sm = eU.map((_, r) => {
        let a = 0,
          b = 0;
        for (let q = -2; q <= 2; q++) {
          const k = clamp(r + q, 0, NR - 1),
            w = 3 - Math.abs(q);
          a += eU[k] * w;
          b += w;
        }
        return a / b;
      });
      const rowV = (r) => RV0 - (r + 0.5) * RS;
      let seamV = endV - 16,
        freeV = endV - 16;
      for (const r of ok) {
        if (eW[r] > 0.25) seamV = Math.min(seamV, rowV(r));
      }
      for (let r = 3; r < NR; r++) {
        if (eOut[r] > 6) break;
        freeV = rowV(r);
      }
      const to = Math.min(endV - 12, mix(Math.min(seamV, endV - 12), Math.max(endV - 64, freeV + 16), clamp(P.neck)));
      bib = {
        to,
        at: (v) => {
          const x = clamp((RV0 - v) / RS - 0.5, 0, NR - 1.001),
            r = x | 0;
          return mix(sm[r], sm[r + 1], x - r);
        },
      };
    }
  }
  let front = null;
  if (fr.some((x) => x > -1e8)) {
    for (let r = 48; r >= 0; r--) if (fr[r] < -1e8) fr[r] = fr[r + 1];
    for (let r = 1; r < 50; r++) if (fr[r] < -1e8) fr[r] = fr[r - 1];
    const fs = fr.map((_, r) => (fr[Math.max(0, r - 1)] + 2 * fr[r] + fr[Math.min(49, r + 1)]) / 4);
    front = (v) => {
      const x = clamp((v - FR0) / 5 - 0.5, 0, 48.99),
        r = x | 0;
      return mix(fs[r], fs[r + 1], x - r);
    };
  }
  const MK = makeMarks(K, P, bib, front);
  return { bib, front };
}

const CH = [
  'logL',
  'H',
  'clump',
  'dens',
  'long',
  'muz',
  'brow',
  'crown',
  'cheek',
  'ruff',
  'throat',
  'nape',
  'edge',
  'eye',
  'd',
  'soft',
  'buff',
  'rust',
  'dusk',
  'griz',
  'bib',
  'wOld',
  'back',
  'white',
  'ear',
  'lift',
  'outer',
  'rim',
  'nape',
  'calm',
  'leaf',
  'hush',
  'stream',
  'top',
  'bridge',
  'rear',
];
const NC_ = CH.length,
  c_ = Object.fromEntries(CH.map((k, i) => [k, i]));
const c_logL = 0,
  c_H = 1,
  c_clump = 2,
  c_dens = 3,
  c_long = 4,
  c_muz = 5,
  c_brow = 6,
  c_crown = 7,
  c_cheek = 8,
  c_ruff = 9,
  c_throat = 10,
  c_nape = 11,
  c_edge = 12,
  c_eye = 13,
  c_d = 14,
  c_soft = 15,
  c_buff = 16,
  c_rust = 17,
  c_dusk = 18,
  c_griz = 19,
  c_bib = 20,
  c_wOld = 21,
  c_back = 22,
  c_white = 23,
  c_ear = 24,
  c_lift = 25,
  c_outer = 26,
  c_rim = 27,
  c_calm = 28,
  c_leaf = 29,
  c_hush = 30,
  c_stream = 31,
  c_top = 32,
  c_bridge = 33,
  c_rear = 34;

export function build(ctx) {
  const F = fur(ctx);
  if (!F || ctx.K !== 5 || !ctx.C || !ctx.A) return;
  const P = { ...DEF, ...(COATS[F.coat] || {}), ...(ctx.P?.groom || {}) };
  const { m, n, A, w: W } = ctx,
    pal = F.pal,
    V = F.v;
  const K = landmarks(ctx),
    Fr = K.F,
    mm = Fr.mm;
  const I = m.index,
    MP = m.pos,
    MN = m.nrm;
  const [f0, f1] = Fr.F,
    [u0, u1] = Fr.U,
    [o0, o1, o2] = Fr.O;
  const sU = (x, y) => ((x - o0) * f0 + (y - o1) * f1) / mm,
    sV = (x, y) => ((x - o0) * u0 + (y - o1) * u1) / mm,
    sW = (z) => (z - o2) / mm;
  const rX = (u, v) => o0 + (f0 * u + u0 * v) * mm,
    rY = (u, v) => o1 + (f1 * u + u1 * v) * mm,
    rZ = (w) => o2 + w * mm;
  const { bib, front } = findBib(ctx, K, P, sU, sV, sW);
  const MK = makeMarks(K, P, bib, front);
  const old = F.list(ZONE.head);
  if (old.length < 100) return;
  let area0 = 0;
  {
    const C = ctx.C;
    const Q0 = C.pos;
    for (let q = 0; q < old.length; q += 4) {
      const s = old[q];
      let l = 0;
      for (let o = 15 * s + 3, e = o + 12; o < e; o += 3)
        l += hyp(Q0[o] - Q0[o - 3], Q0[o + 1] - Q0[o - 2], Q0[o + 2] - Q0[o - 1]);
      area0 += 4 * l * C.width[s] * (C.opacity ? C.opacity[s] : 1);
    }
  }
  const SK = new Float32Array(3 * n),
    SN = new Float32Array(3 * n),
    mask = new Uint8Array(n),
    verts = [];
  for (let i = 0; i < n; i++) {
    if (ctx.part[i] || MP[3 * i] < 0.12 || MP[3 * i + 1] < 0.2) continue;
    const x = MP[3 * i],
      y = MP[3 * i + 1],
      u = sU(x, y),
      v = sV(x, y);
    SK[3 * i] = u;
    SK[3 * i + 1] = v;
    SK[3 * i + 2] = sW(MP[3 * i + 2]);
    const nx = MN[3 * i],
      ny = MN[3 * i + 1];
    SN[3 * i] = nx * f0 + ny * f1;
    SN[3 * i + 1] = nx * u0 + ny * u1;
    SN[3 * i + 2] = MN[3 * i + 2];
    if (W[i] > 0 || (u > -140 && v > -160 && ctx.headW[i] + ctx.neckW[i] > 0.1)) {
      mask[i] = 1;
      verts.push(i);
    }
  }
  const adj = ctx.getAdj();
  const nv = verts.length,
    off = new Int32Array(nv + 1);
  let nb;
  {
    const ix = new Int32Array(n).fill(-1);
    for (let q = 0; q < nv; q++) ix[verts[q]] = q;
    let tot = 0;
    for (let q = 0; q < nv; q++) tot += adj.off[verts[q] + 1] - adj.off[verts[q]];
    nb = new Int32Array(tot);
    let w = 0;
    for (let q = 0; q < nv; q++) {
      const i = verts[q];
      for (let e = adj.off[i]; e < adj.off[i + 1]; e++) {
        const k = ix[adj.A[e]];
        if (k >= 0) nb[w++] = k;
      }
      off[q + 1] = w;
    }
  }
  const blur = (X, c, it, lam = 0.5, chans = null) => {
    const cs = chans || Array.from({ length: c }, (_, i) => i),
      m8 = cs.length;
    let a = new Float32Array(nv * m8),
      b = new Float32Array(nv * m8);
    const acc = new Float64Array(m8);
    for (let q = 0; q < nv; q++) for (let z = 0; z < m8; z++) a[m8 * q + z] = X[c * verts[q] + cs[z]];
    for (let k = 0; k < it; k++) {
      for (let q = 0; q < nv; q++) {
        const s0 = off[q],
          s1 = off[q + 1],
          o = m8 * q;
        if (s1 === s0) {
          for (let z = 0; z < m8; z++) b[o + z] = a[o + z];
          continue;
        }
        for (let z = 0; z < m8; z++) acc[z] = 0;
        for (let e = s0; e < s1; e++) {
          const p = m8 * nb[e];
          for (let z = 0; z < m8; z++) acc[z] += a[p + z];
        }
        const inv = 1 / (s1 - s0);
        for (let z = 0; z < m8; z++) b[o + z] = a[o + z] + (acc[z] * inv - a[o + z]) * lam;
      }
      [a, b] = [b, a];
    }
    const out = X;
    for (let q = 0; q < nv; q++) for (let z = 0; z < m8; z++) out[c * verts[q] + cs[z]] = a[m8 * q + z];
    return out;
  };
  const ES = A.eyeShape && typeof A.eyeShape === 'object' && typeof A.eyeShape.dist === 'function' ? A.eyeShape : null;
  const efn = (k) => (ES && typeof ES[k] === 'function' ? ES[k] : null);
  const eyeFlow = efn('flow'),
    eyeLen = efn('furLen'),
    eyeClear = efn('clear');
  const lipD = A.lipShape && typeof A.lipShape.dist === 'function' ? A.lipShape.dist : null;
  const noseD = A.noseShape && typeof A.noseShape.dist === 'function' ? A.noseShape.dist : null;
  const eyeDist = (x, y, z) => {
    if (ES) {
      const d = ES.dist(x, y, z);
      return Number.isFinite(d) ? d / mm : 80;
    }
    return hyp(sU(x, y) - K.emid[0], (sV(x, y) - K.emid[1]) * 1.6, Math.abs(sW(z)) - K.emid[2]) - K.elen * 0.45;
  };
  const E = K.emid,
    M = K.ntip[0] - E[0],
    back = Math.max(30, E[0] - K.ear[0]);
  const along = (u) => (u < E[0] ? (u - K.ear[0]) / back : 1 + (u - E[0]) / M);
  const topL = curve([
    [-0.8, 40],
    [-0.3, 36],
    [0.1, 27],
    [0.45, 20],
    [0.8, 15],
    [1.05, 11],
    [1.3, 6.5],
    [1.7, 5],
    [2, 4.5],
  ]);
  const sideL = curve([
    [-0.8, 44],
    [0, 42],
    [0.3, 38],
    [0.55, 31],
    [0.8, 22],
    [1.0, 14],
    [1.2, 8.5],
    [1.45, 6],
    [1.8, 5],
    [2, 4.5],
  ]);
  const lowL = curve([
    [-0.8, 46],
    [0.2, 44],
    [0.5, 34],
    [0.75, 20],
    [1.0, 13],
    [1.25, 9],
    [1.55, 7],
    [2, 6],
  ]);
  const flow = makeFlow(K, P);
  let G = new Float32Array(NC_ * n),
    T = new Float32Array(3 * n);
  const mk = {},
    pt = [0, 0, 0];
  const hasD = !!(A.depth && A.depth.length >= n),
    hasCD = !!(A.coatDepth && A.coatDepth.length >= n);
  let halfW = 30;
  const rowW = new Float32Array(40);
  for (const i of verts)
    if (W[i] > 0.5 && SK[3 * i] < E[0]) {
      const w = Math.abs(SK[3 * i + 2]),
        r = clamp(Math.floor((SK[3 * i + 1] + 120) / 5), 0, 39);
      halfW = Math.max(halfW, w);
      if (w > rowW[r]) rowW[r] = w;
    }
  const rowS = rowW.map((_, r) => {
    let m = 0;
    for (let q = -1; q <= 1; q++) m = Math.max(m, rowW[clamp(r + q, 0, 39)]);
    return Math.max(m, 0.7 * halfW);
  });
  const rimW = (v) => rowS[clamp(Math.floor((v + 120) / 5), 0, 39)];
  for (const i of verts) {
    const u = SK[3 * i],
      v = SK[3 * i + 1],
      wz = SK[3 * i + 2],
      w = Math.abs(wz),
      sg = wz < 0 ? -1 : 1,
      o = NC_ * i;
    pt[0] = MP[3 * i];
    pt[1] = MP[3 * i + 1];
    pt[2] = MP[3 * i + 2];
    const a = along(u),
      lip = K.lipV(Math.max(u, K.corner[0]));
    const nu = SN[3 * i],
      nv = SN[3 * i + 1],
      nw = SN[3 * i + 2] * sg;
    const up = ss(E[1] - 2, E[1] + 22, v) * mix(0.6, 1, ss(-0.2, 0.6, nv));
    const low = ss(lip + 10, lip - 16, v);
    const throat = ss(lip - 8, lip - 30, v) * ss(1.15, 0.7, a);
    let lt = topL(a),
      ls = sideL(a),
      ll = lowL(a);
    const kC = gs(a, 0.45, 0.35),
      kR = ss(0.5, 0.1, a),
      kK = gs(a, 0.7, 0.25),
      kM = ss(1.15, 1.4, a);
    lt *= mix(1, P.crownLen, kC) * mix(1, P.muzzleLen, kM);
    ls *= mix(1, P.cheekLen, kK) * mix(1, P.ruffLen, kR) * mix(1, P.muzzleLen, kM);
    ll *= mix(1, P.throatLen, ss(1, 0.6, a)) * mix(1, P.jawLen, gs(a, 0.95, 0.3)) * mix(1, P.muzzleLen, kM);
    let L = Math.exp(mix(mix(Math.log(ls), Math.log(lt), up), Math.log(ll), low));
    const CD = hasCD ? Math.max(0.5, A.coatDepth[i] / mm) : L * 0.8;
    const hw = W[i] || 0;
    if (hasCD && hw > 0) L = Math.exp(mix(Math.log(L), Math.log(clamp(4 + 1.05 * CD, 4.5, 50)), 0.3 * hw));
    L *= P.length;
    let de = 80,
      clr = 0;
    if (hyp(u - E[0], v - E[1], w - E[2]) < 50) {
      de = eyeDist(pt[0], pt[1], pt[2]);
      if (eyeClear && de < 12) clr = eyeClear(pt) || 0;
      const k = ss(0, 16, de);
      L = mix(Math.min(L, 4.5), L, k);
      if (eyeLen && de < 24) {
        const cap = (eyeLen(pt) / mm) * 1.25;
        if (cap > 1 && cap < L) L = mix(L, cap, ss(24, 10, de));
      }
    }
    let dn = 40;
    if (noseD && u > K.nc[0] - 30) {
      dn = noseD(pt[0], pt[1], pt[2]) / mm;
      if (!Number.isFinite(dn)) dn = 40;
    } else if (u > K.nc[0] - 40)
      dn = (hyp((u - K.nc[0]) / (K.nw * 0.45), (v - K.nc[1]) / (K.nh * 0.55), w / (K.nw * 0.55)) - 1) * 10;
    L *= mix(0.75, 1, ss(0, 10, dn));
    let dl = 40;
    if (lipD && u > K.corner[0] - 10 && Math.abs(v - lip) < 14) {
      dl = lipD(pt[0], pt[1], pt[2]) / mm;
      if (!Number.isFinite(dl)) dl = 40;
      L *= mix(0.8, 1, ss(0, 6, dl));
    }
    const dEar = hyp(u - K.ear[0], v - K.ear[1] - 4, w - K.ear[2]);
    const ear = ss(K.earW * 0.55, K.earW * 0.25, dEar);
    L *= mix(1, 0.7, ear);
    const edge = 1 - ss(0.15, 0.95, hw);
    L = Math.exp(mix(Math.log(L), Math.log(P.neckLen), edge * 0.8));
    const long = ss(8, 30, L);
    let H = L * mix(0.17, 0.3, long);
    if (hasD && hw > 0) {
      const D = clamp(A.depth[i] / mm, 0.6, 18);
      H = mix(H, clamp(D * 1.05, 0.14 * L, 0.45 * L), 0.8);
    }
    H = mix(H, P.neckDepth, edge * 0.8) * P.fullness * P.lift;
    H *= mix(0.6, 1, ss(0, 10, de)) * mix(1, 0.7, ear) * mix(1, 0.75, low * gs(a, 0.9, 0.35));
    MK.at(u, v, wz, mk);
    const brow = Math.max(
      mk.griz,
      gs(u, E[0] - 6, 22) * gs(v, E[1] + 15, 11) * ss(3, 10, w),
      0.8 * gs(u, E[0] - 10, 24) * ss(E[1] + 8, E[1] + 18, v),
    );
    const crown = ss(1.0, 0.75, a) * ss(-0.3, 0.1, a) * ss(E[1] + 10, E[1] + 22, v);
    const cheek = gs(a, 0.72, 0.3) * gs(v, E[1] - 18, 20) * ss(18, 30, w);
    const ruff = gs(a, 0.15, 0.45) * gs(v, E[1] - 24, 34) * ss(22, 36, w);
    const nape = ss(0.35, -0.2, a) * ss(-10, 25, v) * (1 - 0.6 * ss(25, 55, w));
    const calm =
      P.calm *
      ss(E[1] + 2, E[1] + 16, v) *
      ss(1.35, 1.1, a) *
      ss(-0.8, -0.2, a) *
      (1 - 0.7 * ss(0.75, 0.95, w / halfW) * ss(E[1] + 26, E[1] + 14, v));
    const velvet = P.velvet * ss(1.2, 1.5, a);
    L *= mix(1, 0.93, calm);
    H *= mix(1, 0.75, velvet);
    G[o + c_logL] = Math.log(L);
    G[o + c_H] = H;
    G[o + c_clump] =
      ss(7, 18, L) *
      (0.6 - 0.25 * up + 0.5 * Math.max(cheek, ruff) + 0.25 * throat) *
      (1 - 0.6 * ear) *
      (1 - 0.5 * calm) *
      (1 - velvet);
    let dens = Math.pow(14 / clamp(L, 5, 45), 0.6) * (1 + 0.25 * Math.max(brow, cheek) + 0.2 * velvet + 0.1 * calm);
    dens *= (1 - clamp(clr)) * (de < 0.3 ? 0 : 1) * (dn < -1 ? 0 : 1);
    G[o + c_dens] = dens;
    G[o + c_outer] =
      Math.max(ss(0.85, 0.45, a) * ss(E[1] + 22, E[1] + 4, v) * ss(24, 36, w), 0.8 * throat, ss(0.2, 0.8, edge) * 0.8) *
      (1 - brow);
    G[o + c_rim] =
      ss(0.74, 0.92, w / rimW(v)) *
      ss(E[1] + 20, E[1] + 4, v) *
      ss(0.95, 0.6, a) *
      ss(-75, -50, v) *
      (1 - ear) *
      mix(0.4, 1, ss(2, 12, Math.abs(mk.d)));
    G[o + c_calm] = calm;
    G[o + c_rear] = ss(0.7, 0.35, a) * ss(E[1] + 16, E[1] + 2, v) * ss(lip - 30, lip - 10, v);
    G[o + c_top] = ss(E[1] - 2, E[1] + 12, v) * ss(0.0, 0.5, a) * ss(52, 34, w) * ss(1.4, 1.15, a);
    G[o + c_bridge] = ss(1.1, 1.3, a) * ss(E[1] - 32, E[1] - 20, v);
    const leaf =
      clamp(P.layer) *
      ss(1.12, 0.85, a) *
      ss(E[1] + 22, E[1] + 6, v) *
      ss(18, 28, w) *
      (1 - 0.6 * throat) *
      (1 - 0.8 * brow) *
      (1 - ear) *
      ss(4, 12, de);
    G[o + c_leaf] = leaf;
    G[o + c_stream] =
      clamp(P.stream) *
      (0.35 * ss(1.95, 1.7, a) + 0.65 * ss(1.6, 1.3, a)) *
      (1 - 0.8 * leaf) *
      (1 - throat) *
      ss(0.0, 0.4, a) *
      (1 - ear);
    G[o + c_hush] = clamp(P.softWhite) * ss(lip - 2, lip - 18, v) * ss(1.3, 1.0, a);
    G[o + c_long] = long;
    G[o + c_muz] = velvet;
    G[o + c_brow] = brow;
    G[o + c_crown] = crown;
    G[o + c_cheek] = cheek;
    G[o + c_ruff] = ruff;
    G[o + c_throat] = throat;
    G[o + c_nape] = nape;
    G[o + c_edge] = edge;
    G[o + c_eye] = Math.min(de, 60);
    G[o + c_d] = clamp(mk.d, -60, 60);
    G[o + c_soft] = MK.soft(u, v);
    G[o + c_buff] = mk.buff;
    G[o + c_rust] = mk.rust;
    G[o + c_dusk] = mk.dusk;
    G[o + c_griz] = mk.griz;
    G[o + c_bib] = mk.bib;
    G[o + c_wOld] = V.white[i];
    G[o + c_back] = V.back[i];
    G[o + c_ear] = ear;
    G[o + c_lift] =
      (1 - 0.2 * Math.max(brow, crown, up * ss(1.2, 0.9, a)) + 0.15 * Math.max(cheek, ruff)) *
      mix(1, P.calmLift / 0.8, calm);
    let f = flow(u, v, w);
    f = [f[0], f[1], f[2] * sg];
    if (eyeFlow && de < 22) {
      const ef = eyeFlow(pt);
      if (ef && Number.isFinite(ef[0] + ef[1] + ef[2])) f = norm(mix3(f, norm(Fr.dirSkull(ef)), 0.7 * ss(18, 5, de)));
    }
    if (edge > 0) {
      const q = Fr.dirSkull(g3(V.flow0, i));
      f = norm(mix3(f, q, 0.5 * edge));
    }
    T[3 * i] = f[0];
    T[3 * i + 1] = f[1];
    T[3 * i + 2] = f[2];
  }
  G = blur(
    G,
    NC_,
    2,
    0.75,
    [
      'logL',
      'H',
      'clump',
      'long',
      'brow',
      'crown',
      'cheek',
      'ruff',
      'throat',
      'edge',
      'lift',
      'outer',
      'rim',
      'nape',
      'calm',
      'leaf',
      'hush',
      'stream',
      'top',
      'bridge',
      'rear',
    ].map((k) => c_[k]),
  );
  T = blur(T, 3, 3, 0.6);
  const sN = blur(SN, 3, 3);
  for (const i of verts) {
    const o = 3 * i;
    let l = hyp(sN[o], sN[o + 1], sN[o + 2]) || 1;
    sN[o] /= l;
    sN[o + 1] /= l;
    sN[o + 2] /= l;
    const d = T[o] * sN[o] + T[o + 1] * sN[o + 1] + T[o + 2] * sN[o + 2];
    T[o] -= sN[o] * d;
    T[o + 1] -= sN[o + 1] * d;
    T[o + 2] -= sN[o + 2] * d;
    l = hyp(T[o], T[o + 1], T[o + 2]);
    if (l < 1e-4) {
      T[o] = -1;
      T[o + 1] = 0;
      T[o + 2] = 0;
    } else {
      T[o] /= l;
      T[o + 1] /= l;
      T[o + 2] /= l;
    }
  }
  const lo = [-150, -170, -110],
    hi = [200, 110, 110];
  const S = surfaceField(lo, hi, 5);
  const tris = [],
    acc = [];
  let tot = 0,
    skinA = 0;
  const sv = new Float64Array(SF);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (!mask[a] || !mask[b] || !mask[c] || a === b) continue;
    const A3 = 3 * a,
      B3 = 3 * b,
      C3 = 3 * c;
    const ex = SK[B3] - SK[A3],
      ey = SK[B3 + 1] - SK[A3 + 1],
      ez = SK[B3 + 2] - SK[A3 + 2],
      gx = SK[C3] - SK[A3],
      gy = SK[C3 + 1] - SK[A3 + 1],
      gz = SK[C3 + 2] - SK[A3 + 2];
    const ar = 0.5 * hyp(ey * gz - ez * gy, ez * gx - ex * gz, ex * gy - ey * gx);
    if (ar < 1e-6) continue;
    for (let k = 0; k < 3; k++) {
      sv[4 + k] = (sN[A3 + k] + sN[B3 + k] + sN[C3 + k]) / 3;
      sv[7 + k] = (T[A3 + k] + T[B3 + k] + T[C3 + k]) / 3;
    }
    sv[10] = (G[NC_ * a + c_H] + G[NC_ * b + c_H] + G[NC_ * c + c_H]) / 3;
    sv[11] = Math.exp((G[NC_ * a] + G[NC_ * b] + G[NC_ * c]) / 3);
    const ns = Math.min(12, 1 + Math.floor(ar / 6));
    for (let q = 0; q < ns; q++) {
      let b1 = ns === 1 ? 1 / 3 : rnd(t + q, 71),
        b2 = ns === 1 ? 1 / 3 : rnd(t + q, 72);
      if (b1 + b2 > 1) {
        b1 = 1 - b1;
        b2 = 1 - b2;
      }
      const b0 = 1 - b1 - b2;
      S.add(
        SK[A3] * b0 + SK[B3] * b1 + SK[C3] * b2,
        SK[A3 + 1] * b0 + SK[B3 + 1] * b1 + SK[C3 + 1] * b2,
        SK[A3 + 2] * b0 + SK[B3 + 2] * b1 + SK[C3 + 2] * b2,
        ar / ns,
        sv,
      );
    }
    const hw = (W[a] + W[b] + W[c]) / 3;
    if (hw <= 0) continue;
    skinA += ar * hw;
    const wt = (ar * hw * (G[NC_ * a + c_dens] + G[NC_ * b + c_dens] + G[NC_ * c + c_dens])) / 3;
    if (wt > 0) {
      tot += wt;
      tris.push(t / 3);
      acc.push(tot);
    }
  }
  S.finish(4);
  if (!tris.length) return;
  const ACC = Float64Array.from(acc),
    TRI = Int32Array.from(tris),
    NB8 = 4096,
    BK = new Int32Array(NB8 + 1);
  for (let b = 0, q = 0; b <= NB8; b++) {
    const x = (b / NB8) * tot;
    while (q < ACC.length - 1 && ACC[q] < x) q++;
    BK[b] = q;
  }
  const pickTri = (r) => {
    const x = r * tot;
    let l = BK[(r * NB8) | 0],
      h = BK[((r * NB8) | 0) + 1];
    while (l < h) {
      const md = (l + h) >> 1;
      if (ACC[md] < x) l = md + 1;
      else h = md;
    }
    return TRI[l];
  };
  const want = Math.max(old.length, Math.round(P.count * (F.dense ?? 1)));
  const list = old.slice();
  if (want > old.length) {
    const s0 = F.grow(want - old.length, old, ZONE.head);
    for (let i = 0; i < want - old.length; i++) list.push(s0 + i);
  }
  const C = ctx.C,
    Q = C.pos,
    CC = C.color,
    R = F.rec,
    NS = list.length;
  const g = new Float64Array(NC_),
    root = new Float64Array(9);
  const sample = (t, b1, b2) => {
    const a = I[3 * t],
      b = I[3 * t + 1],
      c = I[3 * t + 2],
      b0 = 1 - b1 - b2;
    const A_ = NC_ * a,
      B_ = NC_ * b,
      C_ = NC_ * c;
    for (let k = 0; k < NC_; k++) g[k] = G[A_ + k] * b0 + G[B_ + k] * b1 + G[C_ + k] * b2;
    for (let k = 0; k < 3; k++) {
      root[k] = SK[3 * a + k] * b0 + SK[3 * b + k] * b1 + SK[3 * c + k] * b2;
      root[3 + k] = sN[3 * a + k] * b0 + sN[3 * b + k] * b1 + sN[3 * c + k] * b2;
      root[6 + k] = T[3 * a + k] * b0 + T[3 * b + k] * b1 + T[3 * c + k] * b2;
    }
    let l = hyp(root[3], root[4], root[5]) || 1;
    root[3] /= l;
    root[4] /= l;
    root[5] /= l;
    const d = root[6] * root[3] + root[7] * root[4] + root[8] * root[5];
    root[6] -= root[3] * d;
    root[7] -= root[4] * d;
    root[8] -= root[5] * d;
    l = hyp(root[6], root[7], root[8]) || 1;
    root[6] /= l;
    root[7] /= l;
    root[8] /= l;
  };
  const sf = new Float64Array(SF);
  const walk = (out, oo, L, H, swing, curl, rise, follow, wave, ph, grav, dip = 0) => {
    let x = root[0],
      y = root[1],
      z = root[2],
      nx = root[3],
      ny = root[4],
      nz = root[5],
      tx = root[6],
      ty = root[7],
      tz = root[8];
    const H0 = Math.max(g[c_H], 0.3);
    let off = 0;
    if (S.at(x, y, z, sf)) off = (x - sf[1]) * sf[4] + (y - sf[2]) * sf[5] + (z - sf[3]) * sf[6];
    out[oo] = x;
    out[oo + 1] = y;
    out[oo + 2] = z;
    const seg = L / 4;
    let hPrev = 0,
      px = x,
      py = y,
      pz = z;
    const cA = Math.cos(swing + curl / 4),
      sA = Math.sin(swing + curl / 4),
      cB = Math.cos(curl / 4),
      sB = Math.sin(curl / 4);
    for (let i = 1; i < 5; i++) {
      const s = i / 4;
      let bx = ny * tz - nz * ty,
        by = nz * tx - nx * tz,
        bz = nx * ty - ny * tx;
      const ca = i === 1 ? cA : cB,
        sa = i === 1 ? sA : sB;
      let dx = tx * ca + bx * sa,
        dy = ty * ca + by * sa,
        dz = tz * ca + bz * sa;
      const pr = (rise < 0 ? Math.pow(s, -rise) : 1 - Math.pow(1 - s, rise)) * (1 - dip * s * s * s);
      let h = H * pr;
      const run = Math.sqrt(Math.max(0.15 * seg * seg, seg * seg - (h - hPrev) * (h - hPrev)));
      let qx = x + dx * run,
        qy = y + dy * run,
        qz = z + dz * run;
      let mx = nx,
        my = ny,
        mz = nz,
        fx = dx,
        fy = dy,
        fz = dz;
      if (follow > 0 && (i !== 1 || L > 16) && S.at(qx, qy, qz, sf)) {
        const dist = (qx - sf[1]) * sf[4] + (qy - sf[2]) * sf[5] + (qz - sf[3]) * sf[6] - off;
        const k = clamp(dist, -seg, seg) * follow;
        qx -= sf[4] * k;
        qy -= sf[5] * k;
        qz -= sf[6] * k;
        mx = mix(nx, sf[4], follow);
        my = mix(ny, sf[5], follow);
        mz = mix(nz, sf[6], follow);
        let l = hyp(mx, my, mz) || 1;
        mx /= l;
        my /= l;
        mz /= l;
        const cbx = sf[5] * sf[9] - sf[6] * sf[8],
          cby = sf[6] * sf[7] - sf[4] * sf[9],
          cbz = sf[4] * sf[8] - sf[5] * sf[7];
        const a2 = swing + curl * s,
          c2 = 1 - 0.5 * a2 * a2,
          s2 = a2 - (a2 * a2 * a2) / 6;
        const kf = 0.5 * follow;
        fx = mix(dx, sf[7] * c2 + cbx * s2, kf);
        fy = mix(dy, sf[8] * c2 + cby * s2, kf);
        fz = mix(dz, sf[9] * c2 + cbz * s2, kf);
        h *= mix(1, clamp(sf[10] / H0, 0.7, 1.3), 0.6 * follow);
      }
      if (grav) {
        fy -= grav * s;
      }
      let d = fx * mx + fy * my + fz * mz;
      fx -= mx * d;
      fy -= my * d;
      fz -= mz * d;
      let l = hyp(fx, fy, fz);
      if (l < 1e-5) {
        fx = dx;
        fy = dy;
        fz = dz;
      } else {
        fx /= l;
        fy /= l;
        fz /= l;
      }
      x = qx;
      y = qy;
      z = qz;
      nx = mx;
      ny = my;
      nz = mz;
      tx = fx;
      ty = fy;
      tz = fz;
      hPrev = h;
      let wv = 0;
      if (wave) wv = wave * Math.sin(ph + s * 5.5) * s;
      bx = ny * tz - nz * ty;
      by = nz * tx - nx * tz;
      bz = nx * ty - ny * tx;
      let ex = x + nx * h + bx * wv - px,
        ey = y + ny * h + by * wv - py,
        ez = z + nz * h + bz * wv - pz;
      l = hyp(ex, ey, ez) || 1;
      const kk = clamp(seg / l, 0.8, 1.25);
      ex *= kk;
      ey *= kk;
      ez *= kk;
      px += ex;
      py += ey;
      pz += ez;
      out[oo + 3 * i] = px;
      out[oo + 3 * i + 1] = py;
      out[oo + 3 * i + 2] = pz;
    }
  };
  const makeLocks = (scale, seed, tries, minL, rMin, rMax) => {
    const H = pointHash(Math.max(3, rMax * 0.9), tries),
      data = [];
    for (let k = 0; k < tries; k++) {
      const id = seed + k,
        t = pickTri(rnd(id, 1));
      let b1 = rnd(id, 2),
        b2 = rnd(id, 3);
      if (b1 + b2 > 1) {
        b1 = 1 - b1;
        b2 = 1 - b2;
      }
      const a = I[3 * t],
        b = I[3 * t + 1],
        c = I[3 * t + 2],
        b0 = 1 - b1 - b2;
      const L = Math.exp(G[NC_ * a] * b0 + G[NC_ * b] * b1 + G[NC_ * c] * b2);
      if (L < minL) continue;
      const x = SK[3 * a] * b0 + SK[3 * b] * b1 + SK[3 * c] * b2,
        y = SK[3 * a + 1] * b0 + SK[3 * b + 1] * b1 + SK[3 * c + 1] * b2,
        z = SK[3 * a + 2] * b0 + SK[3 * b + 2] * b1 + SK[3 * c + 2] * b2;
      const lf = G[NC_ * a + c_leaf];
      const r =
        clamp(L * scale, rMin, rMax) * mix(0.75 + 0.5 * rnd(id, 4), P.layerSize * (0.75 + 0.55 * rnd(id, 4)), lf);
      if (!H.free(x, y, z, r)) continue;
      H.insert(x, y, z, r);
      data.push([t, b1, b2, id]);
    }
    return { H, data, n: data.length };
  };
  const lkS = P.lockSize / 0.2;
  const big = makeLocks(0.42 * lkS, 500000, 10000, 12, 7 * lkS, 17 * lkS);
  const small = makeLocks(P.lockSize, 700000, 45000, 8, 3.0 * lkS, 6.5 * lkS);
  const NL = small.n,
    LW = 16,
    LP = new Float32Array(15 * NL),
    LA = new Float32Array(LW * NL);
  const BA = new Float32Array(4 * big.n),
    BP = new Float32Array(15 * big.n);
  const kv0 = P.lockVary,
    kv = kv0;
  for (let j = 0; j < big.n; j++) {
    const [t, b1, b2, id] = big.data[j];
    BA[4 * j] = gauss(id, 5) * 0.08;
    BA[4 * j + 1] = gauss(id, 6) * 0.08;
    BA[4 * j + 2] = gauss(id, 7) * 0.1;
    BA[4 * j + 3] = gauss(id, 8);
    sample(t, b1, b2);
    const L = Math.exp(g[c_logL]);
    walk(
      BP,
      15 * j,
      L * (1 + BA[4 * j + 1] * kv),
      g[c_H] * g[c_lift] * (1 + BA[4 * j + 2] * kv),
      BA[4 * j] * kv,
      0,
      1.8,
      0.8,
      0,
      0,
      0.25 * g[c_throat],
    );
  }
  for (let j = 0; j < NL; j++) {
    const [t, b1, b2, id] = small.data[j];
    sample(t, b1, b2);
    const L = Math.exp(g[c_logL]);
    let par = big.H.near(root[0], root[1], root[2]);
    if (big.H.d > 1.6) par = -1;
    const pb = (q) => (par >= 0 ? BA[4 * par + q] : 0);
    const side = Math.max(g[c_cheek], g[c_ruff]),
      rim = clamp(g[c_rim]) * P.rim,
      calm = clamp(g[c_calm]),
      leaf = clamp(g[c_leaf]),
      hush = clamp(g[c_hush]);
    const kv = kv0 * mix(0.5, 1.1, Math.max(g[c_outer], 0.5 * side, leaf)) * (1 - 0.7 * calm) * (1 - 0.4 * hush);
    const tier = clamp(0.85 * gauss(id, 7) + 1.5 * pb(2), -1.8, 1.8);
    const gap =
        (0.45 * rnd(id, 15) + 0.55 * (par >= 0 ? rnd(par + 500000, 19) : rnd(id, 15)) - 0.5) * 1.4 + 0.5 <
        Math.max(P.gaps * clamp(rim), P.layerGaps * leaf * (1 - hush))
          ? 1
          : 0,
      reach = clamp(0.7 * gauss(id, 16) + (par >= 0 ? 0.8 * gauss(par + 500000, 21) : 0), -1.8, 1.8);
    const sw = (gauss(id, 5) * (0.08 + 0.04 * leaf) + pb(0)) * kv + 0.12 * gauss(id, 17) * rim;
    const lk = clamp(
      1 +
        (gauss(id, 6) * 0.12 + pb(1) + 0.05 * tier) * kv +
        rim * 0.14 * reach -
        (0.15 + 0.12 * clamp(rim)) * gap +
        0.08 * gauss(id, 6) * leaf,
      0.55,
      1.45,
    );
    const hk = clamp(1 + mix(0.2, 0.28 * P.relief, leaf) * tier * kv + rim * (0.25 * reach) - 0.4 * gap, 0.5, 1.5);
    const curl = gauss(id, 9) * (0.07 + 0.05 * leaf) * kv,
      o = LW * j;
    LA[o] = sw;
    LA[o + 1] = lk;
    LA[o + 2] = hk;
    LA[o + 3] = mix(0.7 + 0.6 * rnd(id, 10), 0.85 + 0.3 * rnd(id, 10), leaf) * (1 + P.rimPull * rim);
    LA[o + 4] = clamp(gauss(id, 8) * 0.6 + 0.15 * pb(3) + 0.35 * tier - 0.4 * gap, -1, 1);
    LA[o + 5] = par;
    LA[o + 6] = curl;
    LA[o + 7] = rnd(id, 11);
    LA[o + 8] = tier - 0.8 * gap;
    LA[o + 9] = L * lk;
    LA[o + 10] = root[3];
    LA[o + 11] = root[4];
    LA[o + 12] = root[5];
    LA[o + 13] = rim;
    LA[o + 14] = gap;
    LA[o + 15] = rnd(id, 20);
    const arch = rnd(id, 12),
      late = calm < 0.3 && rnd(id, 18) < mix(P.emerge, 1, leaf) * (1 - 0.5 * hush);
    const rise = late
      ? -mix(0.75 + 0.45 * arch, 0.9 + 0.4 * arch * P.relief, leaf)
      : calm > 0.3
        ? 2.0
        : 1.8 + 0.8 * arch;
    const dip = calm > 0.3 ? 0.1 : late ? 0.08 * leaf * P.relief * clamp(tier) : 0.08 * arch;
    walk(
      LP,
      15 * j,
      L * lk,
      g[c_H] * g[c_lift] * hk * (late ? 1.2 + 0.1 * leaf : 1),
      sw,
      curl,
      rise,
      mix(mix(0.92, 0.8, side * clamp(tier)), 0.7, clamp(rim) * clamp(0.5 + 0.5 * reach)),
      P.wave * L * (0.5 + rnd(id, 13)) * (1 - calm),
      rnd(id, 14) * 6.28,
      0.25 * g[c_throat] + 0.08 * side,
      dip,
    );
    if (par >= 0 && P.broad > 0) pull(LP, 15 * j, BP, 15 * par, (P.broad + 0.15 * clamp(rim)) * g[c_clump], 1.6, L);
  }
  const pts = new Float64Array(15),
    col = new Float64Array(15),
    tgt = new Float64Array(3),
    ev = new Float64Array(5);
  const rec = {
    w: new Float32Array(C.count),
    white: new Float32Array(C.count),
    tear: new Float32Array(C.count),
    d: new Float32Array(C.count),
    shade: new Float32Array(C.count),
    ev: new Float32Array(5 * C.count),
    fine: new Float32Array(5 * C.count),
    on: new Uint8Array(C.count),
    reg: new Float32Array(2 * C.count),
  };
  const toff = new Float64Array(3);
  const aux = new Float32Array(4 * C.count);
  const dusk = [0.08, 0.041, 0.028];
  const cal = P.cal,
    face = [0, 1, 2].map((k) => pal.face[k] * cal[k] * P.level),
    buff = [0, 1, 2].map((k) => pal.buff[k] * cal[k] * P.level);
  const tR = Math.min(0.8, pal.tick[0] * 1.15);
  const tickC = [tR, tR * 0.6, tR * 0.32],
    paleC = [tR, tR * 0.68, tR * 0.42],
    tipC = [pal.tip[0] * 1.3, pal.tip[1] * 0.95, pal.tip[2] * 0.8],
    underC = pal.under,
    whiteC = pal.white.map((v) => v * 0.94);
  const smokeC = [0.5, 0.49, 0.48];
  const MG = meanGrid(lo, hi, 14, 12),
    accV = new Float64Array(12);
  const KW = 12,
    keep = new Float32Array(KW * NS);
  const HP = new Float32Array(NS * 5 * 4);
  const BAND0 = [0, 0, 0.2, 1, 0.1],
    BAND1 = [0, 0, 0.9, 0.6, 0],
    BAND2 = [0, 0, 0.2, 1, 0.9];
  const LEAF = [-0.3, -0.35, -0.2, 0.6, 0.45],
    STRM = [-0.5, -0.4, 0.1, 0.8, 0.7];
  const soff = new Float64Array(3);
  const grizC = [tR * 0.9, tR * 0.56, tR * 0.32];
  const SP = [0, 0.25, 0.5, 0.75, 1].map((x, i) => mix(x, [0, 0.4, 0.64, 0.83, 1][i], P.gather));
  const lipC = K.lipV(K.corner[0]);
  let area1 = 0,
    sumL = 0,
    nWhite = 0,
    nAcc = 0;
  const nLayer = [0, 0, 0, 0, 0];
  const neckC = [0, 1, 2].map((k) => pal.shoulder[k] * P.neckCal),
    napeC = [0, 1, 2].map((k) => pal.back[k] * P.neckCal);
  const grow = (j) => {
    const s = list[j],
      id = j + 17;
    const t = pickTri(rnd(id, 21));
    let b1 = rnd(id, 22),
      b2 = rnd(id, 23);
    if (b1 + b2 > 1) {
      b1 = 1 - b1;
      b2 = 1 - b2;
    }
    sample(t, b1, b2);
    C.tri[s] = t;
    C.bary[2 * s] = b1;
    C.bary[2 * s + 1] = b2;
    const L0 = Math.exp(g[c_logL]),
      H0 = g[c_H] * g[c_lift],
      long = g[c_long],
      muz = g[c_muz],
      brow = g[c_brow],
      thr = g[c_throat],
      de = g[c_eye];
    const crown = g[c_crown],
      side = Math.max(g[c_cheek], g[c_ruff]),
      rim = clamp(g[c_rim]) * P.rim;
    const calm = clamp(g[c_calm]),
      hush = clamp(g[c_hush]) * (1 - 0.6 * clamp(rim)),
      leaf = clamp(g[c_leaf]) * (1 - 0.5 * hush);
    const strm = clamp(g[c_stream]);
    const even = Math.max(calm, muz, 0.75 * hush),
      rough = 1 - 0.7 * even;
    const nearEye = ss(14, 3, de);
    const rx = root[0],
      ry = root[1],
      rz = root[2],
      nx = root[3],
      ny = root[4],
      nz = root[5],
      tx = root[6],
      ty = root[7],
      tz = root[8];
    const bx = ny * tz - nz * ty,
      by = nz * tx - nx * tz,
      bz = nx * ty - ny * tx;
    let pU = mix(0.12, P.under, long) + 0.06 * leaf;
    const pG = P.guard * mix(0.6, 1, long) * (1 + 0.8 * brow + 0.4 * crown) * (1 - 0.6 * nearEye),
      pS =
        P.stray *
        ss(10, 22, L0) *
        (1 - g[c_ear]) *
        (1 - nearEye) *
        (1 - 0.6 * thr) *
        (1 - clamp(2 * Math.max(crown, brow, calm))) *
        (0.5 + 0.7 * clamp(rim));
    const tf = tuftAt(rx, ry, rz, P.tuft * (muz > 0.5 ? 0.6 : calm > 0.5 ? 0.75 : long > 0.5 ? 1.3 : 0.8), toff),
      tfT = gn(tf, 61),
      tfR = rnd(tf, 62),
      tfR2 = rnd(tf, 63),
      tfL = gn(tf, 71),
      tfH = gn(tf, 72);
    let lk = -1,
      ld = 0;
    const ck = Math.min(1.2, Math.max(g[c_clump], 0.9 * leaf)),
      c1 = Math.min(1, ck);
    if (L0 > 8 && ck > 0.02) {
      const rr = clamp(L0 * P.lockSize, 3.4, 8.5) * mix(1, P.layerSize, leaf),
        ov = P.overlap * (1 - 0.6 * clamp(rim)) * (1 - 0.2 * leaf),
        ja = ov * rr * (0.4 * gn(id, 25) + 0.9 * tfL),
        jb = 0.3 * ov * rr * (0.4 * gn(id, 26) + 0.9 * tfH);
      lk = small.H.near(
        rx + toff[0] + tx * ja + bx * jb,
        ry + toff[1] + ty * ja + by * jb,
        rz + toff[2] + tz * ja + bz * jb,
        tx,
        ty,
        tz,
        mix(0.85, 0.7, leaf),
      );
      ld = small.H.d;
      if (ld > 1.8) lk = -1;
    }
    const o8 = LW * Math.max(lk, 0),
      has = lk >= 0;
    const lsw = has ? LA[o8] : 0,
      llen = has ? LA[o8 + 1] : 1,
      lh = has ? LA[o8 + 2] : 1,
      lpk = has ? LA[o8 + 3] : 0,
      tone = has ? LA[o8 + 4] : 0;
    const lcurl = has ? LA[o8 + 6] : 0,
      lr = has ? LA[o8 + 7] : 0.5,
      tier = has ? LA[o8 + 8] * c1 : 0,
      gap = has ? LA[o8 + 14] : 0;
    if (gap) pU = mix(pU, 0.6, Math.max(clamp(rim), leaf));
    const rl = rnd(id, 24);
    const layer = rl < pS ? LAYER.stray : rl < pS + pG ? LAYER.guard : rl < pS + pG + pU ? LAYER.under : LAYER.cover;
    nLayer[layer]++;
    const isG = layer >= LAYER.guard,
      isU = layer === LAYER.under;
    const edge = g[c_edge];
    const ng = clamp(P.napeGriz * g[c_nape]);
    const grz = clamp(P.griz * (0.1 * crown + 0.25 * g[c_ruff] + 0.5 * g[c_back] * edge + 0.1 * g[c_cheek]) + ng);
    const pTick = isU
      ? 0
      : clamp(
          (isG ? 1 : mix(0.25, 0.4, Math.max(brow, crown, ng))) *
            (P.tick * mix(0.3, 1, long) * (1 - 0.3 * calm) + P.browTick * brow + P.crownTick * crown + 0.5 * grz) *
            (1 - nearEye) *
            (1 - muz),
        );
    const tick = !isU && (rnd(id, 44) < P.tuftTick * (1 - 0.6 * calm) * (1 - 0.6 * leaf) ? tfR : rnd(id, 64)) < pTick;
    const accent = tick && isG && rnd(id, 65) < P.accent * (0.25 + 0.6 * Math.max(brow, 0.8 * ng));
    let L =
      L0 *
      clamp(1 + P.vary * rough * (1 - 0.4 * leaf) * (0.3 * gn(id, 28) + 0.5 * tfL), 0.6, 1.4) *
      mix(1, llen, 0.9 * c1);
    let H = H0 * clamp(1 + (0.07 * gn(id, 29) + P.tuftH * tfH) * rough, 0.65, 1.4) * mix(1, lh, 0.9 * c1);
    let swing =
        lsw * c1 + (mix(0.1, 0.06, long) * gn(id, 30) + P.tuftYaw * gn(tf, 74) * long) * P.loose * (1 - 0.5 * even),
      curl = lcurl * c1 + gn(id, 31) * 0.06 * P.loose * (0.3 + long) * rough;
    let rise = 1.8,
      follow = mix(0.9, 0.75, long),
      pullK = mix(P.clump * ck, P.layerPull * Math.max(ck, 0.8), leaf) * lpk,
      wave = 0,
      open = 0.5,
      wid = 1,
      gloss = 0.7,
      grav = 0.25 * thr + 0.08 * side,
      lay = 1;
    if (isU) {
      L *= mix(0.75, 0.62, long);
      lay = 0.6;
      swing += gn(id, 32) * 0.25;
      rise = 2.6;
      pullK *= 0.35;
      wave = 0.06 * L * long;
      open = 0.22;
      wid = 0.8;
      gloss = 0.25;
    } else if (layer === LAYER.cover) {
      L *= mix(1, P.coverLen, long * (1 - 0.5 * leaf));
      lay = mix(1, 0.95, long);
      open = 0.5;
      gloss = 0.6 + 0.3 * rnd(id, 33);
    } else if (layer === LAYER.guard) {
      L *= mix(mix(1.1, P.guardLen, Math.max(long, brow)), 1.03, even);
      lay = mix(mix(1.1, P.guardLift, Math.max(long, brow)) * (1 + 0.1 * brow), 1.04, even);
      rise = calm > 0.3 ? 1.9 : -0.9;
      follow *= 0.7;
      pullK *= 0.85;
      swing += gn(id, 32) * 0.05 * P.loose;
      if (leaf > 0 && rnd(id, 76) < 0.12 * leaf) {
        pullK *= 0.3;
        swing += gn(id, 77) * 0.2;
      }
      open = 0.78;
      wid = mix(P.guardW, 1.25, Math.max(muz, 0.6 * calm));
      gloss = 1.0 + 0.3 * rnd(id, 33);
    } else {
      L *= 1.2 + 0.25 * rnd(id, 34);
      lay = 1.5 + 0.5 * rnd(id, 35);
      swing += gn(id, 32) * 0.3;
      curl += gn(id, 36) * 0.35;
      rise = 1.3;
      follow = 0.4;
      pullK = 0;
      open = 1;
      wid = P.guardW * 0.8;
      gloss = 1.1;
    }
    if (accent) {
      wid *= mix(P.accentW, 1.4, calm);
      lay *= mix(1.12, 1.04, calm);
      L *= 1.05;
      pullK *= 0.4;
      swing += gn(id, 66) * 0.08;
      nAcc++;
    }
    H = Math.min(H * lay, (layer === LAYER.stray ? 0.6 : 0.5 + 0.15 * clamp(rim)) * L);
    if (thr > 0) {
      wave += 0.03 * L * thr * (1 - 0.6 * hush);
      rise = mix(rise, 2.2, thr);
    }
    let across = 0,
      alongL = 0;
    if (has) {
      const q = 15 * lk,
        dx = rx - LP[q],
        dy = ry - LP[q + 1],
        dz = rz - LP[q + 2],
        rr = small.H.R[lk] * 0.6;
      across = clamp((dx * bx + dy * by + dz * bz) / rr, -1.3, 1.3);
      alongL = clamp((dx * tx + dy * ty + dz * tz) / rr, -1.3, 1.3);
    }
    if (has && layer !== LAYER.stray && !accent) {
      const q = 15 * lk;
      let sc = clamp((L / LA[o8 + 9]) * (1 + 0.06 * leaf), 0.5, 1.6);
      if (leaf > 0 && !isU) sc = mix(sc, clamp(1 + (sc - 1) * 0.6 - 0.08 * across * across, 0.7, 1.25), leaf);
      const k = Math.min(0.85, pullK * (0.8 + 0.4 * rnd(id, 38)));
      const taper = Math.max(leaf, clamp(rim)) * (isU ? 0.3 : 1);
      const ox = rx - LP[q],
        oy = ry - LP[q + 1],
        oz = rz - LP[q + 2];
      const al = (ox * tx + oy * ty + oz * tz) * mix(0.65, 0.4, taper);
      let px = ox - tx * al,
        py = oy - ty * al,
        pz = oz - tz * al;
      const pl = hyp(px, py, pz),
        pmax = mix(0.4, 0.6, taper) * L;
      if (pl > pmax) {
        const f8 = pmax / pl;
        px *= f8;
        py *= f8;
        pz *= f8;
      }
      const dn = toff[0] * nx + toff[1] * ny + toff[2] * nz,
        tk8 = P.tuftPull * (isU ? 0.4 : 1) * (1 - 0.3 * calm);
      const ux = (toff[0] - nx * dn) * tk8,
        uy = (toff[1] - ny * dn) * tk8,
        uz = (toff[2] - nz * dn) * tk8;
      const gx = LA[o8 + 10],
        gy = LA[o8 + 11],
        gz = LA[o8 + 12];
      const own = swing - lsw * c1,
        hOwn = mix(H / Math.max(H0 * lh, 0.2), 1, 0.25 * taper);
      const jit = gn(id, 67) * 0.025 * L * P.loose;
      pts[0] = rx;
      pts[1] = ry;
      pts[2] = rz;
      for (let i = 1; i < 5; i++) {
        const sN = SP[i],
          f4 = 4 * sN * sc,
          f = Math.min(4, f4),
          i0 = Math.min(3, f | 0),
          fr = f - i0,
          a = q + 3 * i0;
        let vx = LP[a] + (LP[a + 3] - LP[a]) * fr - LP[q],
          vy = LP[a + 1] + (LP[a + 4] - LP[a + 1]) * fr - LP[q + 1],
          vz = LP[a + 2] + (LP[a + 5] - LP[a + 2]) * fr - LP[q + 2];
        if (f4 > 4) {
          const e = f4 / 4;
          vx *= e;
          vy *= e;
          vz *= e;
        }
        const hh = vx * gx + vy * gy + vz * gz,
          up = hh * (hOwn - 1);
        const c = k * sN * mix(Math.sqrt(sN) * (0.7 + 0.3 * sN), 0.4 + 0.6 * sN, taper),
          c2 = Math.sqrt(sN) * (1 - 0.5 * c),
          lat = own * L * sN * (1 - 0.6 * k) + jit * sN * sN;
        pts[3 * i] = rx + vx + gx * up - px * c + ux * c2 + bx * lat;
        pts[3 * i + 1] = ry + vy + gy * up - py * c + uy * c2 + by * lat;
        pts[3 * i + 2] = rz + vz + gz * up - pz * c + uz * c2 + bz * lat;
      }
    } else if (L < 10) {
      const dx = tx + bx * swing,
        dy = ty + by * swing,
        dz = tz + bz * swing,
        run = Math.sqrt(Math.max(0.2 * L * L, L * L - H * H));
      pts[0] = rx;
      pts[1] = ry;
      pts[2] = rz;
      for (let i = 1; i < 5; i++) {
        const sN = i / 4,
          a = run * sN,
          h = H * (1 - (1 - sN) * (1 - sN));
        pts[3 * i] = rx + dx * a + nx * h;
        pts[3 * i + 1] = ry + dy * a + ny * h;
        pts[3 * i + 2] = rz + dz * a + nz * h;
      }
    } else {
      walk(pts, 0, L, H, swing, curl, rise, follow, wave, rnd(id, 37) * 6.28, grav);
      if (has && pullK > 0.005) pull(pts, 0, LP, 15 * lk, Math.min(0.7, pullK), 2, L);
    }
    let sT = 0,
      sA = 0;
    if (strm > 0.02) {
      const cs = P.streamSize * (L0 > 13 ? 1.3 : L0 < 8 ? 0.75 : 1);
      const sid = tuftAt(rx * 0.33, ry * 0.7, rz * 1.15, cs, soff);
      soff[0] /= 0.33;
      soff[1] /= 0.7;
      soff[2] /= 1.15;
      sT = clamp(1.2 * gn(sid, 81), -1.4, 1.4);
      sA = rnd(sid, 82);
      const lat = (soff[0] * bx + soff[1] * by + soff[2] * bz) * 0.6 * strm * (isU ? 0.3 : 1);
      for (let i = 1; i < 5; i++) {
        const c = (lat * i) / 4;
        pts[3 * i] += bx * c;
        pts[3 * i + 1] += by * c;
        pts[3 * i + 2] += bz * c;
      }
    }
    const outer = Math.max(clamp(g[c_outer]) * ss(14, 26, L0), leaf * ss(9, 16, L0)),
      lkK = mix(P.innerK, 1, outer);
    open = clamp(
      0.5 +
        ((open - 0.5) * 0.7 +
          (0.14 * tier - 0.08 * (across * across - 0.4) * c1) * lkK * mix(1, 0.8 * P.smear + 0.3, leaf) +
          0.1 * tfH) *
          (1 - 0.75 * even) +
        0.12 * sT * strm,
    );
    let hidden = false;
    if (de < L + 4) {
      if (de < 3 && eyeDist(rX(pts[0], pts[1]), rY(pts[0], pts[1]), rZ(pts[2])) < 0) hidden = true;
      else
        for (let i = 2; i < 5; i += 2)
          if (eyeDist(rX(pts[3 * i], pts[3 * i + 1]), rY(pts[3 * i], pts[3 * i + 1]), rZ(pts[3 * i + 2])) < 0.4) {
            const cut = Math.max(0.25, (i - 1.5) / 4);
            for (let k = 3; k < 15; k++) pts[k] = pts[k % 3] + (pts[k] - pts[k % 3]) * cut;
            L *= cut;
            break;
          }
    }
    const vx = pts[0] + 0.6 * (pts[12] - pts[0]),
      vy = pts[1] + 0.6 * (pts[13] - pts[1]),
      vz = pts[2] + 0.6 * (pts[14] - pts[2]);
    let d = g[c_d],
      sw = g[c_soft],
      bf = g[c_buff],
      rust = g[c_rust],
      dk = g[c_dusk];
    if (L > 7 && (Math.abs(d) < 12 + 0.7 * L || (pts[0] > E[0] - 25 && pts[0] < K.nc[0] && pts[1] < E[1] + 8))) {
      const at = 0.6 + (rnd(id, 68) - 0.5) * 0.5 * P.cross * long * (1 - 0.3 * leaf);
      let ex = pts[12] - pts[0],
        ey = pts[13] - pts[1],
        ez = pts[14] - pts[2];
      if (leaf > 0) {
        const hh = ex * nx + ey * ny + ez * nz,
          rn = 0.85 * L0,
          kb = 0.7 * leaf;
        ex = mix(ex, tx * rn + nx * hh, kb);
        ey = mix(ey, ty * rn + ny * hh, kb);
        ez = mix(ez, tz * rn + nz * hh, kb);
      }
      MK.at(pts[0] + at * ex, pts[1] + at * ey, pts[2] + at * ez, mk);
      d = mk.d;
      sw = MK.soft(vx, vy);
      bf = mk.buff;
      rust = mk.rust;
      dk = mk.dusk;
    }
    const toBib = Math.max(g[c_bib], ss(0.3, 1, edge));
    const wOld = g[c_wOld];
    sw *= P.borderW;
    const clean = ss(E[0] + 25, E[0] - 10, vx) * ss(lipC - 8, lipC - 24, vy) * ss(54, 36, Math.abs(vz));
    let wN = mix(ss(-sw, sw, d), ss(0.2, 0.8, wOld), toBib);
    if (clean > 0) wN = mix(wN, Math.max(wN, ss(0.45, 0.72, wN)), clean);
    const dT = mix(d, (wOld - 0.5) * 30, toBib);
    const wh = wN <= 0.04 ? 0 : wN >= 0.96 ? 1 : mix(wN, rnd(id, 40) < wN ? 1 : 0, P.weave);
    const kN = ss(0.1, 1, edge),
      bk = clamp(g[c_back]);
    const deep = P.napeRed * clamp(g[c_nape] * 1.2 + 0.35 * crown + 0.3 * g[c_ruff] * ss(E[1] - 20, E[1] + 10, vy));
    for (let k = 0; k < 3; k++) {
      let c = mix(face[k], buff[k], clamp(bf * P.buffK) * 0.85);
      c *= 1 - (k === 0 ? 0.1 : 0.28) * rust;
      c *= 1 - (k === 0 ? 0.12 : k === 1 ? 0.3 : 0.3) * deep;
      tgt[k] = mix(c, mix(neckC[k], napeC[k], bk), kN);
    }
    const mute = clamp(P.faceMute * g[c_top] + P.muzMute * g[c_bridge], 0, 0.6),
      deepn = clamp(Math.max(P.faceDeep * g[c_top], P.ruffDeep * g[c_rear]) + P.muzDeep * g[c_bridge], 0, 1.5);
    {
      const l = lum(tgt[0], tgt[1], tgt[2]),
        kg = P.grey * grz * (1 - kN) + 0.5 * mute;
      for (let k = 0; k < 3; k++) tgt[k] = mix(tgt[k], l, kg);
      if (ng > 0) {
        tgt[0] *= 1 - 0.3 * ng;
        tgt[1] *= 1 - 0.3 * ng;
        tgt[2] *= 1 - 0.3 * ng;
      }
    }
    let grizS = 0;
    const jit = P.jitter * mix(0.7, 1, long) * (1 - 0.3 * calm) * (1 + 0.4 * ng);
    const own = mix(0.6, 0.85, even) * gn(id, 41) + mix(0.85, 0.55, even) * tfT;
    const lt = Math.exp(jit * own + P.lockTone * tone * c1 * lkK * mix(1, P.smear, leaf) + 0.07 * sT * strm);
    const flank = across * across;
    const lf = has ? P.leafEv * leaf * (0.75 + 0.5 * LA[o8 + 15]) * (0.85 + 0.3 * clamp(tier, -1, 1)) : 0,
      spine = clamp(1.25 - 1.4 * flank, -0.9, 0.9);
    const lgap = has ? (gap ? -0.45 : 0.22 * clamp(tier, -1.5, 1.5)) * P.leafEv * leaf : 0;
    const leafAt = (i) => (isU ? -0.35 * lf : lf * (LEAF[i] > 0 ? LEAF[i] * spine : LEAF[i])) + lgap;
    const sK = P.streamEv * strm * (sA < 0.25 ? 1.3 : 0.8) * (1 - 0.3 * calm * (1 - brow));
    ev[0] = ev[1] = ev[2] = ev[3] = ev[4] = 0;
    if (wh < 1) {
      const hu = (0.5 * gn(id, 42) + 0.8 * gn(tf, 69)) * 0.08 * P.hue * (1 - 0.5 * even);
      let r = tgt[0] * lt * (1 - 0.3 * hu),
        gg = tgt[1] * lt * (1 + hu),
        b = tgt[2] * lt * (1 + 1.4 * hu);
      const kq = rnd(id, 43) < 0.6 * (1 - 0.6 * even) ? tfR2 : rnd(id, 73);
      let extra = 0;
      if (kq < P.deepShare + 0.1 * ng) {
        r *= 0.88;
        gg *= 0.76;
        b *= 0.72;
        extra = -0.35;
      } else if (kq > 0.88) {
        const k8 = 0.5 * (1 - 0.5 * muz);
        r = mix(r, buff[0] * 1.1, k8);
        gg = mix(gg, buff[1] * 1.15, k8);
        b = mix(b, buff[2] * 1.2, k8);
        extra = 0.35;
      }
      ev[0] = extra;
      const uk = (isU ? P.underK : layer === LAYER.cover ? P.underK * 0.35 : 0.1) + 0.25 * ng;
      const tk = accent ? 1 : mix(0.55, 0.8, Math.max(brow, ng)) + 0.2 * rnd(id, 45),
        TC = accent && brow > 0.3 ? paleC : ng > 0.3 ? grizC : tickC;
      const tipped =
        !isU &&
        rnd(id, 46) <
          (tick
            ? accent
              ? 0.3
              : 0.95
            : P.darkTip *
              (isG ? 1 : 0.4 + 0.4 * ng) *
              mix(0.5, 1.2, clamp(long * 0.6 + grz)) *
              (1 - 0.5 * calm) *
              (1 - 0.7 * muz));
      const tipK = tick ? 0.85 + 0.15 * rnd(id, 47) : 0.5 + 0.4 * rnd(id, 47),
        band = !tipped ? BAND2 : rnd(tf, 48) < 0.6 ? BAND0 : BAND1;
      const tickEv = P.tickEv * (accent ? 1.5 : 1) * (0.7 + 0.6 * rnd(id, 70)) * (1 + 0.3 * brow + 0.3 * ng);
      grizS = clamp(Math.max(grz, 0.3 * leaf * P.layer) + 0.15 * brow * (tick ? 1 : 0.3));
      for (let i = 0; i < 5; i++) {
        const ku = uk * (isU ? 1 - (0.3 * i) / 4 : 1 - i / 4) * mix(0.4, 1, long);
        let cr = mix(r, underC[0] * lt, ku),
          cg = mix(gg, underC[1] * lt, ku),
          cb = mix(b, underC[2] * lt, ku);
        if (tick) {
          const kk = tk * band[i] * 0.8;
          cr = mix(cr, TC[0], kk);
          cg = mix(cg, TC[1], kk);
          cb = mix(cb, TC[2], kk);
          ev[i] += tickEv * band[i];
        }
        if (tipped && i >= 3) {
          const w8 = i === 4 ? 1 : tick ? 0.1 : 0.3,
            kk = tipK * w8 * (tick ? 0.9 : 0.75);
          cr = mix(cr, tipC[0], kk);
          cg = mix(cg, tipC[1], kk);
          cb = mix(cb, tipC[2], kk);
          ev[i] -= P.tipEv * tipK * w8 * (tick ? 0.7 : 1) * (1 + 0.3 * ng);
        }
        if (lf > 0) {
          const x = clamp(leafAt(i) / P.leafEv, -1.2, 1.2) * P.leafPig;
          cr *= 1 + 0.8 * x;
          cg *= 1 + 1.2 * x;
          cb *= 1 + 1.3 * x;
        }
        col[3 * i] = cr;
        col[3 * i + 1] = cg;
        col[3 * i + 2] = cb;
      }
    }
    if (wh > 0) {
      const warm = (1 - ss(0, 8, dT)) * 0.1 * P.buff;
      const wl = Math.exp(0.4 * jit * own * (1 - 0.5 * hush));
      const sm = P.smoke * thr * (isU ? 1.6 : rnd(id, 49) < 0.25 ? 1.5 : 0.3);
      for (let i = 0; i < 5; i++) {
        const ks = clamp(sm * (isU ? 1 : 1 - (0.6 * i) / 4));
        ev[i] = mix(ev[i], -0.8 * ks, wh);
        for (let k = 0; k < 3; k++) {
          let c = mix(whiteC[k] * wl * (isU ? 0.95 : 1), buff[k], warm);
          c = mix(c, smokeC[k], ks * 0.6);
          col[3 * i + k] = wh >= 1 ? c : col[3 * i + k];
          if (wh < 1) {
            const a = Math.sqrt(col[3 * i + k]),
              b = Math.sqrt(c),
              e = a + (b - a) * wh;
            col[3 * i + k] = e * e;
          }
        }
      }
    }
    const o = 15 * s;
    let L1 = 0;
    for (let i = 0; i < 5; i++) {
      const x = pts[3 * i],
        y = pts[3 * i + 1],
        z = pts[3 * i + 2];
      Q[o + 3 * i] = rX(x, y);
      Q[o + 3 * i + 1] = rY(x, y);
      Q[o + 3 * i + 2] = rZ(z);
      if (i) L1 += hyp(x - pts[3 * i - 3], y - pts[3 * i - 2], z - pts[3 * i - 1]);
      const hh = (x - rx) * nx + (y - ry) * ny + (z - rz) * nz,
        h4 = 20 * j + 4 * i;
      HP[h4] = x - nx * hh;
      HP[h4 + 1] = y - ny * hh;
      HP[h4 + 2] = z - nz * hh;
      HP[h4 + 3] = hh / Math.max(H0, 0.5);
    }
    for (let k = 0; k < 15; k++) CC[o + k] = col[k];
    C.nrm[3 * s] = f0 * nx + u0 * ny;
    C.nrm[3 * s + 1] = f1 * nx + u1 * ny;
    C.nrm[3 * s + 2] = nz;
    const aoR = mix(0.7, 0.56, long) * mix(1, 1.12, wh),
      macro = mix(0.78, 1, ss(0, 12, de));
    for (let i = 0; i < 5; i++)
      C.ao[5 * s + i] = clamp(
        macro * mix(aoR, 0.98, Math.max(clamp(HP[20 * j + 4 * i + 3]), ((0.75 * i) / 4) * (isU ? 0.7 : 1))),
        0.05,
        1,
      );
    const wd = wid * mix(0.85, 1.25, long) * (0.85 + 0.3 * rnd(id, 50));
    C.width[s] = wd;
    C.opacity[s] = hidden ? 0 : 1;
    if (C.gloss) C.gloss[s] = gloss * mix(0.8, 1, long);
    if (!hidden) area1 += L1 * mm * wd;
    sumL += L1;
    nWhite += wN;
    let kd = 0;
    if (dk > 0.02) kd = clamp(mix(dk, rnd(id, 51) < dk ? 1 : 0, 0.4));
    const str =
      mix(P.shortK, 1, Math.max(long, 0.85 * brow, 0.75 * crown, 0.8 * leaf)) *
      (1 - 0.8 * nearEye * (1 - 0.5 * leaf)) *
      (1 - 0.6 * kd) *
      mix(1, P.calmEv, calm * (accent ? 0.4 : 1)) *
      (1 - 0.4 * muz);
    const wk = mix(1, P.whiteK * (1 - 0.5 * hush), wh) * mix(1, 0.55, ss(14, 3, Math.abs(dT)) * leaf),
      sStr = (1 - ss(6, 1.5, de)) * (1 - 0.7 * kd) * wk;
    const bk8 = mix(1, P.smear, leaf);
    const body = (P.lockEv * tone + P.tierEv * tier * 0.6) * c1 * bk8;
    let fT = 0,
      fAt = 3,
      fK = 0;
    if (has && leaf > 0.02 && !isU) {
      const rr = small.H.R[lk] * 0.6,
        fb = lk * 64 + 8 + Math.floor((across * rr) / P.fibreW + 0.5 * lr) + 16 * (alongL > 0.2 ? 1 : 0);
      fT = clamp(1.3 * gn(fb, 91), -1.5, 1.5);
      const q8 = rnd(fb, 92);
      fAt = q8 < 0.25 ? 2 : q8 < 0.75 ? 3 : 4;
      fK = P.fibreEv * leaf * wk * str;
    }
    const grain = P.grainEv * own * (1 + 0.15 * leaf);
    const layerEv = (isU ? -P.underEv : isG ? 0.12 : 0) * (1 - 0.6 * even);
    const half = clamp((P.runLen / Math.max(L1, 4)) * 0.5 * 1.6, 0.25, 0.45),
      ra = rnd(tf, 75),
      at = ra < 0.3 ? 0.5 : ra < 0.75 ? 0.75 : 1;
    const stroke = (grain * wk + ev[0] * (1 - wh)) * str * P.detail * 1.35;
    const amp = clamp(stroke, -2, 2) / Math.max(P.detail, 0.05),
      g0 = clamp(grain * wk * str * 0.2, -1, 1);
    for (let i = 0; i < 5; i++) {
      const sN = i / 4;
      const shape =
        c1 * (P.flankEv * (0.45 - flank) * sN * sN * 1.3 + P.rampEv * (sN - 0.62) * 1.6 + 0.25 * P.rampEv * alongL);
      rec.ev[5 * s + i] =
        ((body * (0.3 + 0.9 * sN) + shape * bk8) * lkK + leafAt(i) + layerEv * mix(0.5, 1, outer)) * wk * str;
      const xs = (sN - at) / half;
      rec.fine[5 * s + i] =
        ((i ? ev[i] : 0) * (isU ? 0.5 : 1) + g0 * sN) * str +
        amp * clamp(1 - xs * xs) +
        fK * fT * (i === fAt ? 1 : i === fAt - 1 || i === fAt + 1 ? 0.35 : 0) +
        sK * sStr * (0.5 * sT * (0.5 + 0.5 * sN) + 0.3 * STRM[i] * (0.5 + sA));
    }
    const vis = hidden ? 0 : (isU ? 0.5 : isG ? 1.15 : 1) * Math.min(wd, 1.6);
    const kj = KW * j;
    keep[kj] = vx;
    keep[kj + 1] = vy;
    keep[kj + 2] = vz;
    keep[kj + 3] = 1 - wh;
    keep[kj + 4] = kd;
    keep[kj + 5] = 0.8 + 0.4 * rnd(id, 52);
    keep[kj + 6] = vis;
    keep[kj + 7] = str * wk * c1 * Math.max(lkK, 0.8 * leaf) * mix(1, P.smear, leaf) * (accent ? 0.3 : 1);
    keep[kj + 8] = (0.5 + 0.5 * clamp(tier * 0.5 + 0.5)) * (isU ? 0.6 : 1);
    if (wh === 0 && vis > 0) {
      for (let k = 0; k < 3; k++) {
        accV[k] = (0.25 * col[6 + k] + 0.45 * col[9 + k] + 0.3 * col[12 + k]) * vis;
        accV[3 + k] = tgt[k] * vis;
      }
      accV[6] = vis;
      if (j & 1) {
        for (let k = 0; k < 7; k++) accV[k] *= 2;
        MG.add(vx, vy, vz, accV, 0, 7);
      }
    }
    F.take(s);
    R.layer[s] = layer;
    R.lock[s] = lk;
    R.white[s] = wh;
    R.dark[s] = kd;
    R.griz[s] = grizS * (1 - wh);
    R.depth[s] = H0 * mm;
    R.len[s] = L1 * mm;
    R.open[s] = open;
    R.tone[s] = tone * c1 * lkK;
    rec.reg[2 * s] = (deepn - P.leafLift * leaf * (0.5 + 0.5 * g[c_cheek])) * (1 - wh);
    rec.reg[2 * s + 1] = mute * (1 - wh);
    rec.w[s] = Math.max(0.004, 1 - ss(0.5, 1, edge) * 0.6);
    rec.white[s] = wN;
    rec.d[s] = dT * mm;
    rec.tear[s] = kd;
    aux[4 * s] = open;
    aux[4 * s + 1] = 0.5 + 0.5 * tone;
    aux[4 * s + 2] = lr;
    aux[4 * s + 3] = 1 + c1 * (1 - 0.8 * calm);
  };
  for (let j = 0; j < NS; j++) grow(j);
  if (P.coverEv > 0) {
    const HG = meanGrid(lo, hi, 5, 2);
    for (let j = 0; j < NS; j += 2) {
      if (keep[KW * j + 7] <= 0.02) continue;
      const w8 = 2 * keep[KW * j + 8];
      for (let i = 2; i < 5; i++) {
        const h4 = 20 * j + 4 * i;
        HG.add1(HP[h4], HP[h4 + 1], HP[h4 + 2], clamp(HP[h4 + 3], 0, 2.5), w8);
      }
    }
    for (let j = 0; j < NS; j++) {
      const k = keep[KW * j + 7] * P.coverEv;
      if (k <= 0.01) continue;
      const e = 5 * list[j];
      for (let i = 4; i >= 2; i--) {
        const h4 = 20 * j + 4 * i,
          mu = HG.mean1(HP[h4], HP[h4 + 1], HP[h4 + 2], 0.05);
        if (mu === mu) {
          const d = k * clamp((clamp(HP[h4 + 3], 0, 2.5) - mu) * 2.2, -1.2, 1);
          rec.ev[e + i] += d;
          if (i === 2) rec.ev[e + 1] += 0.7 * d;
        }
      }
    }
  }
  for (let j = 0; j < NS; j += 2) {
    const kj = KW * j,
      vis = 2 * keep[kj + 6];
    if (vis <= 0) continue;
    const s = list[j],
      e = 5 * s,
      cs = keep[kj + 3];
    const E1 = rec.ev,
      E2 = rec.fine;
    let acc8 = 0;
    for (let i = 2; i < 5; i++) {
      acc8 +=
        (i === 2 ? 0.25 : i === 3 ? 0.45 : 0.3) *
        Math.pow(2, clamp(E1[e + i] * P.detail * P.locksK + E2[e + i] * P.detail * P.fineK, -2, 2));
    }
    const gn = acc8 * vis * keep[kj + 8];
    const w8 = vis * keep[kj + 8];
    accV[7] = gn * cs;
    accV[8] = w8 * cs;
    accV[9] = gn * (1 - cs);
    accV[10] = w8 * (1 - cs);
    MG.add(keep[kj], keep[kj + 1], keep[kj + 2], accV, 7, 11);
  }
  MG.blur();
  const wScale = clamp((P.cover * 1.1 * area0) / Math.max(area1, 1e-9), 0.00004, 0.0006);
  const vAcc = new Float32Array(5 * n);
  let areaF = 0,
    evS = 0,
    evN = 0;
  const cache = new Map(),
    E1 = rec.ev,
    E2 = rec.fine;
  for (let j = 0; j < NS; j++) {
    const s = list[j],
      o = 15 * s,
      kj = KW * j,
      cs = keep[kj + 3],
      kd = keep[kj + 4];
    let g0 = 1,
      g1 = 1,
      g2 = 1;
    const cx = Math.floor(keep[kj] / 5),
      cy = Math.floor(keep[kj + 1] / 5),
      cz = Math.floor(keep[kj + 2] / 5),
      key = (cx + 200) * 160000 + (cy + 200) * 400 + cz + 200;
    let accV = cache.get(key);
    if (!accV) {
      accV = MG.get(cx * 5 + 2.5, cy * 5 + 2.5, cz * 5 + 2.5, new Float32Array(12));
      cache.set(key, accV);
    }
    if (cs > 0 && accV[6] > 1e-3) {
      const pr = 2;
      g0 = mix(1, clamp((accV[3] + pr * face[0]) / (accV[0] + pr * face[0]), 0.7, 1.5), cs);
      g1 = mix(1, clamp((accV[4] + pr * face[1]) / (accV[1] + pr * face[1]), 0.7, 1.5), cs);
      g2 = mix(1, clamp((accV[5] + pr * face[2]) / (accV[2] + pr * face[2]), 0.7, 1.5), cs);
    }
    const mC = (accV[7] + 1) / (accV[8] + 1),
      mW = (accV[9] + 1) / (accV[10] + 1);
    const fix = (-Math.log2(mix(mW, mC, cs)) * P.hold) / Math.max(0.5, P.locksK) + mix(P.gainW, P.gain, cs);
    for (let i = 0; i < 5; i++) {
      const q = 5 * s + i;
      E1[q] = clamp(E1[q] * P.detail + fix, -2.5, 2.5);
      E2[q] = clamp(E2[q] * P.detail, -2.5, 2.5);
    }
    if (cs === 1) {
      const e = E1[5 * s + 3] + E2[5 * s + 3];
      evS += e * e;
      evN++;
    }
    rec.on[s] = 1;
    for (let i = 0; i < 15; i += 3) {
      let r = CC[o + i] * g0,
        gg = CC[o + i + 1] * g1,
        b = CC[o + i + 2] * g2;
      if (kd > 0) {
        const tn = keep[kj + 5],
          kk = kd * 0.8;
        r = mix(Math.sqrt(r), Math.sqrt(dusk[0] * tn), kk) ** 2;
        gg = mix(Math.sqrt(gg), Math.sqrt(dusk[1] * tn), kk) ** 2;
        b = mix(Math.sqrt(b), Math.sqrt(dusk[2] * tn), kk) ** 2;
      }
      CC[o + i] = Math.min(0.95, r);
      CC[o + i + 1] = Math.min(0.95, gg);
      CC[o + i + 2] = Math.min(0.95, b);
    }
    C.width[s] *= wScale;
    areaF += R.len[s] * C.width[s] * C.opacity[s];
    const t3 = 3 * C.tri[s],
      b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1];
    for (let k = 0; k < 3; k++) {
      const vi = 5 * I[t3 + k],
        bw = k === 0 ? 1 - b1 - b2 : k === 1 ? b1 : b2;
      vAcc[vi] += CC[o + 6] * bw;
      vAcc[vi + 1] += CC[o + 7] * bw;
      vAcc[vi + 2] += CC[o + 8] * bw;
      vAcc[vi + 3] += rec.white[s] * bw;
      vAcc[vi + 4] += bw;
    }
  }
  const sm = blur(vAcc, 5, 4, 0.7);
  for (const i of verts) {
    const w = W[i] || 0;
    if (w <= 0 || Math.round(m.mat[4 * i]) !== 0) continue;
    const k = w * w * (3 - 2 * w),
      c = sm[5 * i + 4],
      o = NC_ * i;
    if (c > 0.02) {
      const pl = sm[5 * i + 3] / c,
        gn = mix(1.22, 1.05, pl) * 0.72 * 0.85,
        gr = 0.2 * (1 - pl),
        gc = [0.16, 0.13, 0.11];
      for (let q = 0; q < 3; q++)
        m.color[3 * i + q] = mix(m.color[3 * i + q], mix((sm[5 * i + q] / c) * gn, gc[q] * 0.85, gr), k);
    }
    if (m.comb) {
      const tx = T[3 * i],
        ty = T[3 * i + 1],
        d = norm(mix3(g3(m.comb, i), [f0 * tx + u0 * ty, f1 * tx + u1 * ty, T[3 * i + 2]], k));
      m.comb.set(d, 3 * i);
    }
    m.mat[4 * i + 1] = mix(m.mat[4 * i + 1], 0.6, k);
    m.mat[4 * i + 2] = mix(m.mat[4 * i + 2], G[o + c_H] * mm + 0.001, k);
  }
  F.head = { len: P.neckLen * 0.001 * 1.0, depth: P.neckDepth * mm, cal: P.neckCal, marks: MK };
  ctx._groom = { rec, P, marks: MK, aux };
  ctx.fx.groom = bakeLive(
    ctx,
    P,
    W,
    verts.filter((i) => W[i] > 0),
  );
  ctx._groom.frame = { sU, sV, sW, E, lip: K.lipV(K.corner[0]), whiteC, mm };
  ctx.fx.info.groom = {
    coat: F.coat,
    n: NS,
    locks: NL,
    groups: big.n,
    layers: nLayer.slice(1),
    white: +(nWhite / NS).toFixed(2),
    len: +((sumL / NS) * mm * 1000).toFixed(1),
    width: +(wScale * 1000).toFixed(3),
    area: +(areaF / Math.max(area0, 1e-9)).toFixed(2),
    join: MK.join.map(Math.round),
    accents: nAcc,
    ev: +Math.sqrt(evS / Math.max(1, evN)).toFixed(2),
  };
}

export function settle(ctx) {
  const G = ctx._groom,
    F = ctx.fur;
  if (!G?.frame || !F || !(G.P.cleanBib > 0)) return;
  const { sU, sV, sW, E, lip, whiteC } = G.frame,
    C = ctx.C,
    Q = C.pos,
    CC = C.color,
    R = F.rec,
    V = F.v;
  let fixed = 0;
  for (let s = 0; s < C.count; s++) {
    if (R.zone[s] !== ZONE.body || !R.on[s] || R.white[s] > 0.5) continue;
    const o = 15 * s;
    if (Q[o] < 0.18 || Q[o + 1] < 0.22) continue;
    const v = sV(Q[o], Q[o + 1]);
    if (v > lip - 8 || v < G.marks.join[1] - 20) continue;
    const w0 = F.at(V.white, s);
    if (w0 < 0.85) continue;
    if (Math.abs(sW(Q[o + 2])) > 40 || sU(Q[o], Q[o + 1]) < G.marks.join[0] - 10) continue;
    const k = 0.92 + 0.1 * rnd(s, 77);
    for (let i = 0; i < 5; i++) for (let c = 0; c < 3; c++) CC[o + 3 * i + c] = whiteC[c] * k * (0.9 + (0.1 * i) / 4);
    R.white[s] = 1;
    R.dark[s] = 0;
    R.griz[s] = 0;
    fixed++;
  }
  if (ctx.fx.info.groom) ctx.fx.info.groom.cleaned = fixed;
}

function pull(A, a, B, b, k, p, L) {
  let gx = B[b + 12] - B[b],
    gy = B[b + 13] - B[b + 1],
    gz = B[b + 14] - B[b + 2];
  const gl = hyp(gx, gy, gz) || 1;
  gx /= gl;
  gy /= gl;
  gz /= gl;
  let dx = B[b + 12] - A[a + 12],
    dy = B[b + 13] - A[a + 13],
    dz = B[b + 14] - A[a + 14];
  const al = dx * gx + dy * gy + dz * gz;
  dx -= gx * al * 0.8;
  dy -= gy * al * 0.8;
  dz -= gz * al * 0.8;
  const dl = hyp(dx, dy, dz),
    lim = dl > 0.6 * L ? (0.6 * L) / dl : 1;
  for (let i = 1; i < 5; i++) {
    const c = k * lim * Math.pow(i / 4, p);
    A[a + 3 * i] += dx * c;
    A[a + 3 * i + 1] += dy * c;
    A[a + 3 * i + 2] += dz * c;
  }
}

function bakeLive(ctx, P, W, verts) {
  const MP = ctx.m.pos,
    c1 = [0, 0],
    c0 = [0, 0];
  let n1 = 0,
    n0 = 0;
  const mid = [];
  for (let i = 0; i < ctx.n; i++) {
    if (ctx.part[i] || MP[3 * i] < 0.12 || MP[3 * i + 1] < 0.2) continue;
    const w = W[i] || 0;
    if (w > 0.9) {
      c1[0] += MP[3 * i];
      c1[1] += MP[3 * i + 1];
      n1++;
    } else if (w < 0.1) {
      c0[0] += MP[3 * i];
      c0[1] += MP[3 * i + 1];
      n0++;
    } else mid.push(i);
  }
  let dir = [1, 0, 0],
    a = 0.24,
    b = 0.29;
  if (n1 && n0) {
    dir = norm([c1[0] / n1 - c0[0] / n0, c1[1] / n1 - c0[1] / n0, 0]);
    let lo = 0,
      nl = 0,
      hi = 0,
      nh = 0;
    for (const i of mid) {
      const t = MP[3 * i] * dir[0] + MP[3 * i + 1] * dir[1];
      if (W[i] < 0.5) {
        lo += t;
        nl++;
      } else {
        hi += t;
        nh++;
      }
    }
    if (nl > 10 && nh > 10) {
      const l = lo / nl,
        h = hi / nh,
        c = (l + h) / 2,
        r = Math.max(0.012, h - l);
      a = c - r;
      b = c + r;
    } else {
      let mn = 1e9;
      for (const i of verts) mn = Math.min(mn, MP[3 * i] * dir[0] + MP[3 * i + 1] * dir[1]);
      a = mn - 0.01;
      b = mn + 0.01;
    }
  }
  return {
    dir: [dir[0], dir[1]],
    ramp: [a, b],
    edge: P.hostEdge,
    ring: P.hostRing,
    sock: P.hostSock,
    ruff: P.hostRuff,
    blend: P.hostBlend,
    dusk: P.duskStops,
    detail: P.detail,
    tint: P.tint,
    perStrand: 0,
    knobs: { k: 1, locks: P.locksK, fine: P.fineK, white: 1, ev: 0, evW: 0, tint: P.tint, dusk: P.duskStops },
  };
}

const sb = (v) => Math.round(clamp(v, -1, 1) * 127) & 255;
const ub = (v) => Math.round(clamp(v) * 255);
const rsb = (x, i) => {
  const b = (x >>> (8 * i)) & 255;
  return (b > 127 ? b - 256 : b) / 127;
};

export function packed(ctx, Pk) {
  const G = ctx._groom;
  if (!G || !Pk.order) return;
  packedLocks(ctx, Pk);
  const { rec } = G,
    nc = Pk.nc,
    total = nc + (Pk.nw || 0);
  const hf = new Float32Array(Pk.head);
  const hasEx = Pk.head.byteLength >= total * 48 + nc * 16;
  const ex = hasEx ? new Uint32Array(Pk.head, total * 48, nc * 4) : null;
  for (let i = 0; i < nc; i++) {
    const s = Pk.order[i],
      w = rec.w[s];
    if (!(w > 0)) continue;
    if (rec.shade[s] > 0) hf[12 * i + 9] = rec.shade[s];
    if (!ex) continue;
    const reg = ex[4 * i + 1],
      slot = reg === 4 ? 0 : reg === 2 ? 2 : -1;
    if (slot >= 0) {
      const c = ex[4 * i + slot];
      const wh = mix(rsb(c, 1), rec.white[s] * (1 - rec.tear[s]), w * 0.8),
        tr = mix(rsb(c, 2), 0.4 * rec.tear[s], w);
      ex[4 * i + slot] = ((c & 0xff0000ff) | (sb(wh) << 8) | (sb(tr) << 16)) >>> 0;
    }
    ex[4 * i + 3] = (Math.max(1, ub(w)) | (ub(0.5 + rec.d[s] / 0.08) << 8) | (ub(rec.tear[s]) << 16) | (0 << 24)) >>> 0;
  }
  if (ctx.fx.groom) ctx.fx.groom.perStrand = hasEx ? 1 : 0;
}

const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
function h16(v) {
  F32[0] = v;
  const x = U32[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) + (((x & 0x7fffff) + 0x1000) >> 13));
}
function f16(h) {
  const s = h & 0x8000 ? -1 : 1,
    e = (h >> 10) & 31,
    f = h & 1023;
  return e === 0 ? s * f * 2 ** -24 : e === 31 ? 0 : s * (1 + f / 1024) * 2 ** (e - 15);
}
function packedLocks(ctx, Pk) {
  const G = ctx._groom;
  if (!G?.aux || !Pk.order || !Pk.pts || Pk.K !== 5) return;
  const { aux, P } = G,
    view = (A) =>
      A instanceof ArrayBuffer ? new Uint32Array(A) : new Uint32Array(A.buffer, A.byteOffset, A.byteLength >> 2);
  const hu = view(Pk.head),
    pu = view(Pk.pts);
  for (let i = 0; i < Pk.nc; i++) {
    const s = Pk.order[i],
      own = aux[4 * s + 3];
    if (!(own >= 1)) continue;
    const o = 12 * i;
    if (((hu[o + 11] >> 8) & 255) !== 0) continue;
    const b = hu[o + 7],
      ck = own - 1;
    for (let k = 0; k < 3; k++) {
      const p = 4 * (b + k) + 1,
        w = pu[p],
        hi = w >>> 16;
      if (hi) pu[p] = ((w & 0xffff) | (h16(f16(hi) * P.hostLock) << 16)) >>> 0;
    }
    const w0 = pu[4 * b + 3];
    const c2 = ub(mix(mix(0.5, ((w0 >> 16) & 255) / 255, P.hostClump), aux[4 * s + 2], 0.5 * ck * P.hostClump));
    const rel = ub(mix((w0 >>> 24) / 255, 0.5 + (aux[4 * s] - 0.5) * 0.8 * (0.4 + 0.6 * ck), 0.8));
    const c1 = ub(mix(mix(0.5, ((w0 >> 8) & 255) / 255, P.hostClump), aux[4 * s + 1], 0.5 * ck * P.hostClump));
    for (let k = 0; k < 5; k++) {
      const p = 4 * (b + k) + 3;
      pu[p] = ((pu[p] & 255) | (c1 << 8) | (c2 << 16) | (rel << 24)) >>> 0;
    }
  }
}

export function late(ctx, Pk) {
  const G = ctx._groom,
    live = ctx.fx.groom;
  if (!G?.rec || !live || G.P.gainOff || !Pk?.order || !Pk.pts || Pk.K !== 5) return;
  const { rec } = G,
    nc = Pk.nc,
    R = ctx.fur.rec;
  const src =
    Pk.pts instanceof Uint32Array
      ? Pk.pts
      : new Uint32Array(Pk.pts.buffer || Pk.pts, Pk.pts.byteOffset || 0, Pk.pts.byteLength >> 2);
  let cnt = 0;
  for (let i = 0; i < nc; i++) if (rec.on[Pk.order[i]]) cnt++;
  if (!cnt) return;
  const base = src.length >> 2,
    ni = Math.ceil(nc / 4),
    out = new Uint32Array(src.length + 4 * (2 + ni + cnt));
  out.set(src);
  const K = live.knobs;
  new Float32Array(out.buffer, 16 * base, 8).set([K.k, K.locks, K.fine, K.white, K.ev, K.evW, K.tint, K.dusk]);
  const eb = (v) => ub(0.5 + v / 5),
    w4 = (a, b, c, d) => (a | (b << 8) | (c << 16) | (d << 24)) >>> 0;
  const ix = 4 * (base + 2),
    rows = ix + 4 * ni;
  let r = 0;
  for (let i = 0; i < nc; i++) {
    const s = Pk.order[i];
    if (!rec.on[s]) continue;
    const e = rec.ev,
      f = rec.fine,
      q = 5 * s,
      o = rows + 4 * r;
    out[o] = w4(eb(e[q]), eb(e[q + 1]), eb(e[q + 2]), eb(e[q + 3]));
    out[o + 1] = w4(eb(f[q]), eb(f[q + 1]), eb(f[q + 2]), eb(f[q + 3]));
    out[o + 2] = w4(eb(e[q + 4]), eb(f[q + 4]), ub(R.white[s]), ub(rec.tear[s]));
    out[o + 3] = w4(ub(0.25 + rec.reg[2 * s] / 2), ub(rec.reg[2 * s + 1]), 0, 0);
    out[ix + i] = ++r;
  }
  Pk.pts = out;
  live.base = base;
  live.nc = nc;
  live.rows = base + 2 + ni;
}
