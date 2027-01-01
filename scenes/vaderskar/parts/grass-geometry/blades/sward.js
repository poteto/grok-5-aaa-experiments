import { TILE, CELLS, CELL, FW, CN, TYPES, LT, points, widthOf, matOf, bez, profile } from './swardfmt.js';
import { attachSorted } from './sorted.js';
import { HERO_N } from './hero.js';
import { makeVolume, splat, sweep, sample, VG } from './light.js';
import {
  NMAT,
  visOf,
  FORMK,
  MATS,
  optAt,
  ageOf,
  msOf,
  fibW,
  aggR,
  aggT,
  rollOf,
  matTable,
  MSK,
  SKYK,
  TAUMAX,
} from './optics.js';
import {
  swardCull,
  swardDraw,
  swardDrape,
  cardCull,
  cardDraw,
  LODS,
  MAXC,
  MAXK,
  KPER,
  TS,
  CAL_E,
  chunkTotal,
} from './swardwgsl.js';
import { buildCards, lightCards, cardTexture, writeCards, cardSize } from './cards.js';
import { mipTexture, writeMips } from './tiles.js';
import { sat, clamp } from './noise.js';
import { planVisible, createVisible } from './visible.js';

const s8 = (w) => ((w << 24) >> 24) / 127,
  u8 = (w) => (w & 255) / 255,
  q8 = (v) => (sat(v) * 255 + 0.5) | 0;

const FLOOR = {
  lawn: [0.05, 0.8, 0.1, 0.8],
  grazed: [0.05, 0.9, 0.4, 0.85],
  straw: [0.05, 0.8, 0.55, 0.7],
  seeding: [0.05, 0.75, 0.5, 0.7],
  hollow: [0.1, 0.75, 0.3, 0.75],
  thatch: [0.0, 0.9, 0.55, 0.6],
  fescue: [0.05, 0.9, 0.5, 0.7],
  hair: [0.1, 0.75, 0.5, 0.6],
  oats: [0.0, 0.75, 0.4, 0.9],
  calm: [0.0, 0.8, 0.4, 0.9],
  lush: [0.05, 0.75, 0.25, 0.9],
  pale: [0.0, 0.8, 0.55, 0.9],
  mixed: [0.05, 0.75, 0.35, 0.9],
  rough: [0.05, 0.8, 0.12, 0.85],
  heath: [0.0, 0.8, 0.5, 0.9],
};

const CLUMP = {
  lawn: 1,
  grazed: 1,
  straw: 1,
  seeding: 1,
  hollow: 1,
  thatch: 0.5,
  fescue: 0.9,
  hair: 1,
  oats: 1,
  calm: 1,
  lush: 1,
  pale: 1,
  mixed: 1,
  rough: 1,
  heath: 1,
};

const KEEP = {
  lawn: 1.4,
  grazed: 1.05,
  thatch: 0.7,
  fescue: 1.2,
  oats: 1.2,
  calm: 1.0,
  lush: 1.1,
  pale: 1.1,
  mixed: 1.2,
  rough: 1.4,
  heath: 1.3,
};

async function loadBin(env) {
  if (env.load) return env.load('sward.bin');
  const b = await (await fetch(new URL('./sward.bin', import.meta.url))).arrayBuffer();
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export async function loadSward(env) {
  const floorP = env.textures ? env.textures.loadAll('floor.bin').then((t) => t.floor) : null;
  if (floorP) floorP.catch(() => {});
  const buf = await loadBin(env),
    hl = new Uint32Array(buf, 0, 1)[0];
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))),
    base = 4 + hl;
  const U8 = ([o, n]) => new Uint8Array(buf, base + o, n),
    U32 = ([o, n]) => new Uint32Array(buf, base + o, n / 4);
  let total = 0;
  for (const t of head.types) total += t.n;
  const W = new Uint32Array(total * FW),
    cells = new Uint32Array(TYPES.length * CELLS * CELLS * 2);
  let at = 0;
  const types = head.types.map((t, i) => {
    const T = { ...TYPES[i], ...t, base: at, W: W.subarray(at * FW, (at + t.n) * FW), fl: U8(t.floor).slice() };
    const src = U8(t.fib),
      dst = new Uint8Array(W.buffer, at * 32, t.n * 32);
    for (let k = 0; k < 32; k++) {
      const s0 = k * t.n;
      for (let j = 0; j < t.n; j++) dst[j * 32 + k] = src[s0 + j];
    }
    const tab = U32(t.tab);
    for (let c = 0; c < CELLS * CELLS; c++) {
      cells[(i * 64 + c) * 2] = tab[c * 2] + at;
      cells[(i * 64 + c) * 2 + 1] = tab[c * 2 + 1];
    }
    at += t.n;
    env.vkHold || prepare(T);
    return T;
  });
  return { W, cells, total, types, floor: floorP ? await floorP : null };
}

function prepare(T) {
  const { W, n } = T,
    P = (T.P = new Float32Array(n * 12)),
    f = new Float32Array(12);
  const V = (T.V = makeVolume(T.top));
  const S = (T.S = new Float32Array(n * 9));
  for (let i = 0; i < n; i++) {
    points(W, i * FW, f);
    P.set(f, i * 12);
    splat(V, f, 0, widthOf(W, i * FW), matOf(W, i * FW), T.k);
    for (let s = 0; s < 3; s++) {
      bez(f, 0, LT[s], Q);
      S[i * 9 + s * 3] = Q[0];
      S[i * 9 + s * 3 + 1] = Q[1];
      S[i * 9 + s * 3 + 2] = Q[2];
    }
  }
  const M = CN - 1,
    sc = CN / TILE,
    Z = new Float32Array(CN * CN).fill(-1),
    ID = new Int32Array(CN * CN).fill(-1),
    TT = new Float32Array(CN * CN);
  const A = [0, 0, 0],
    B = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const o = i * 12,
      w = widthOf(W, i * FW),
      mat = matOf(W, i * FW);
    const len = Math.hypot(P[o + 9] - P[o], P[o + 11] - P[o + 2]) * sc,
      ns = Math.max(2, Math.ceil(len / 6));
    bez(P, o, 0, A);
    for (let s = 1; s <= ns; s++) {
      bez(P, o, s / ns, B);
      const ax = A[0] * sc + CN * 4,
        az = A[2] * sc + CN * 4,
        dx = (B[0] - A[0]) * sc,
        dz = (B[2] - A[2]) * sc;
      const st = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)))),
        t = (s - 0.5) / ns,
        wide = w * profile(mat, t) * sc * 2 > 1.3;
      for (let k = 0; k <= st; k++) {
        const u = k / st,
          x = (ax + dx * u) | 0,
          z = (az + dz * u) | 0,
          y = A[1] + (B[1] - A[1]) * u;
        let e = ((z & M) << 9) | (x & M);
        if (y > Z[e]) {
          Z[e] = y;
          ID[e] = i;
          TT[e] = t;
        }
        if (wide) {
          e = ((z & M) << 9) | ((x + 1) & M);
          if (y > Z[e]) {
            Z[e] = y;
            ID[e] = i;
            TT[e] = t;
          }
          e = (((z + 1) & M) << 9) | (x & M);
          if (y > Z[e]) {
            Z[e] = y;
            ID[e] = i;
            TT[e] = t;
          }
        }
      }
      A[0] = B[0];
      A[1] = B[1];
      A[2] = B[2];
    }
  }
  T.ID = ID;
  T.TT = TT;
  {
    const G = 64,
      E = new Float32Array(G * G),
      W8 = new Float32Array(G * G);
    for (let e = 0; e < CN * CN; e++) {
      const g = ((e >> 12) << 6) | ((e & 511) >> 3);
      E[g] += Math.max(0, Z[e]);
      W8[g]++;
    }
    let A_ = E.map((v, i) => v / W8[i]);
    for (let it = 0; it < 2; it++) {
      const B_ = new Float32Array(G * G);
      for (let j = 0; j < G; j++)
        for (let i = 0; i < G; i++) {
          let s = 0;
          for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += A_[(((j + b) & 63) << 6) | ((i + a) & 63)];
          B_[j * G + i] = s / 9;
        }
      A_ = B_;
    }
    T.env = A_;
  }
  const map = (T.map = new Uint8Array(CN * CN * 4));
  T.lit = new Uint8Array(CN * CN * 4);
  const [fa, ft, flo] = FLOOR[T.name];
  T.fa = Math.max(T.dry + fa, flo) - T.dry;
  T.ft = ft;
  let mAge = 0,
    mTone = 0,
    mSky = 0;
  for (let e = 0; e < CN * CN; e++) {
    const i = ID[e];
    let age, tone, sky, h;
    if (i < 0) {
      age = T.fa;
      tone = ft;
      sky = T.fl[low(e) * 2 + 1] / 255;
      h = 0;
    } else {
      const o = i * FW,
        t = TT[e],
        mat = matOf(W, o);
      age = ageOf(mat, T.dry, s8(W[o + 5]) * 0.8, t, u8(W[o + 6])) - T.dry;
      tone = u8(W[o + 5] >>> 8) * 2 * MATS[mat].c[1];
      sky = along(u8(W[o + 6] >>> 16), u8(W[o + 6] >>> 24), u8(W[o + 7]), t);
      h = Z[e] / T.top;
    }
    map[e * 4] = q8(0.5 + age / 1.6);
    map[e * 4 + 1] = q8(tone / 2);
    map[e * 4 + 2] = q8(h);
    map[e * 4 + 3] = q8(sky);
    mAge += age;
    mTone += tone;
    mSky += sky;
  }
  T.mAge = mAge / CN / CN;
  T.mTone = mTone / CN / CN;
  T.mSky = mSky / CN / CN;
  T.tau = new Float32Array(n * 3);
  T.vol = new Float32Array(V.D.length);
  const step = Math.max(1, Math.floor(n / 5000));
  T.sub = [];
  for (let i = 0; i < n; i += step) {
    const o = i * 12,
      w = i * FW,
      mat = matOf(W, w),
      len = Math.hypot(P[o + 9] - P[o], P[o + 10] - P[o + 1], P[o + 11] - P[o + 2]);
    let lx = P[o + 9] - P[o],
      lz = P[o + 11] - P[o + 2];
    const roll = u8(W[w + 5] >>> 16),
      tw = s8(W[w + 5] >>> 24) * 4;
    if (lx * lx + lz * lz < 1e-6) {
      lx = Math.cos(roll * 6.283);
      lz = Math.sin(roll * 6.283);
    }
    const ll = Math.hypot(lx, lz);
    lx /= ll;
    lz /= ll;
    for (let s = 0; s < 3; s++) {
      const t = LT[s];
      bez(P, o, Math.max(0, t - 0.05), A);
      bez(P, o, Math.min(1, t + 0.05), B);
      const tg = nrm([B[0] - A[0], B[1] - A[1], B[2] - A[2]]);
      let S0 = [-lz, 0, lx];
      const dd = dot(S0, tg);
      S0 = nrm([S0[0] - tg[0] * dd, -tg[1] * dd, S0[2] - tg[2] * dd]);
      const N0 = cross(S0, tg),
        an = rollOf(roll, tw, t),
        ca = Math.cos(an),
        sa = Math.sin(an);
      const Sd = [0, 1, 2].map((k) => S0[k] * ca + N0[k] * sa),
        N = cross(Sd, tg);
      const age = ageOf(mat, T.dry, s8(W[w + 5]) * 0.8, t, u8(W[w + 6])),
        [r, tr] = optAt(age),
        tone = u8(W[w + 5] >>> 8) * 2,
        Mt = MATS[mat];
      T.sub.push({
        i: i * 3 + s,
        tg,
        N,
        r: r.map((v, k) => v * Mt.c[k] * tone),
        t: tr.map((v, k) => v * Mt.c[k] * tone * Mt.t),
        lam: T.lam * Mt.lam,
        sky: s === 2 ? u8(W[w + 7]) : u8(W[w + 6] >>> (16 + 8 * s)),
        a: len * widthOf(W, w) * profile(mat, t),
        vv: [0, 0, 0],
      });
    }
  }
  const tmp = T.vol;
  CAL_E.forEach((vy, k) => {
    const h = Math.sqrt(1 - vy * vy);
    sweep(V, [h * 0.8, vy, h * 0.6], tmp);
    for (const q of T.sub) q.vv[k] = Math.exp(-sample(V, tmp, S[q.i * 3], S[q.i * 3 + 1], S[q.i * 3 + 2]));
  });
}
const Q = [0, 0, 0];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const low = (e) => (((e >> 9) >> 2) << 7) | ((e & 511) >> 2);
function along(a, b, c, t) {
  if (t < LT[1]) return a + (b - a) * sat((t - LT[0]) / (LT[1] - LT[0]));
  return b + (c - b) * sat((t - LT[1]) / (LT[2] - LT[1]));
}
const skyF = (r, t, k) => (r + t * 0.6) * (k + (1 - k) * (r + t) * 0.4) * SKYK;

function relight(T, L, out) {
  const { V, S, n, tau, vol } = T;
  sweep(V, L, vol);
  const G = 64,
    cs_ = TILE / G,
    F = new Float32Array(G * G),
    hl = Math.hypot(L[0], L[2]) || 1,
    at = (i, j) => T.env[((j & 63) << 6) | (i & 63)];
  let fmean = 0;
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const gx = (at(i + 2, j) - at(i - 2, j)) / (4 * cs_),
        gz = (at(i, j + 2) - at(i, j - 2)) / (4 * cs_);
      F[j * G + i] = -(gx * L[0] + gz * L[2]) / hl;
      fmean += F[j * G + i];
    }
  fmean /= G * G;
  const form = T.form || (T.form = new Float32Array(n));
  for (let i = 0; i < n; i++) {
    let w = 0;
    for (let s = 0; s < 3; s++) {
      const j = i * 3 + s,
        v = sample(V, vol, S[j * 3], S[j * 3 + 1], S[j * 3 + 2]);
      tau[j] = v;
      w |= q8(v / TAUMAX) << (8 * s);
    }
    const gi = (Math.floor(S[i * 9 + 3] / cs_) + 256) & 63,
      gj = (Math.floor(S[i * 9 + 5] / cs_) + 256) & 63;
    form[i] = clamp(1 + FORMK * 1.6 * (F[gj * G + gi] - fmean), 0.45, 1.5);
    out[T.base + i] = (w | (q8(form[i] / 2) << 24)) >>> 0;
  }
  const fv = new Float32Array(VG * VG),
    fm = new Float32Array(VG * VG);
  for (let e = 0; e < VG * VG; e++) {
    fv[e] = visOf(vol[e]);
    fm[e] = msOf(vol[e]);
  }
  let mv = 0,
    mm = 0;
  for (let e = 0; e < CN * CN; e++) {
    const i = T.ID[e],
      l = low(e);
    let v = fv[l],
      m = fm[l];
    if (i >= 0) {
      const a = along(tau[i * 3], tau[i * 3 + 1], tau[i * 3 + 2], T.TT[e]);
      v = visOf(a) * form[i];
      m = msOf(a);
    }
    T.lit[e * 4] = q8(v / 1.5);
    T.lit[e * 4 + 1] = q8(m * 2);
    T.lit[e * 4 + 2] = q8(fv[l]);
    T.lit[e * 4 + 3] = q8(fm[l] * 2);
    mv += v;
    mm += m;
  }
  T.mVis = mv / CN / CN;
  T.mMS = mm / CN / CN;
  const pk = T.pk || (T.pk = new Uint8Array(CN * CN * 4)),
    lo = T.lo || (T.lo = new Uint8Array(128 * 128 * 4));
  for (let e = 0; e < CN * CN * 4; e += 4) {
    pk[e] = T.map[e];
    pk[e + 1] = T.lit[e];
    pk[e + 2] = T.map[e + 3];
    pk[e + 3] = T.map[e + 1];
  }
  for (let e = 0; e < 128 * 128; e++) {
    lo[e * 4] = T.fl[e * 2];
    lo[e * 4 + 1] = T.fl[e * 2 + 1];
    lo[e * 4 + 2] = q8(fv[e]);
    lo[e * 4 + 3] = q8(fm[e] * 2);
  }
  const ref = [];
  for (let e = 0; e < CN * CN; e += 97) {
    const [r, t] = optAt(T.dry + (T.map[e * 4] / 255 - 0.5) * 1.6),
      tn = T.map[e * 4 + 1] / 127.5;
    ref.push([
      r.map((v) => v * tn),
      t.map((v) => v * tn),
      T.lit[e * 4] / 170,
      T.lit[e * 4 + 1] / 510,
      T.map[e * 4 + 3] / 255,
    ]);
  }
  let skr = 0;
  for (const [r, t, , , k] of ref) skr += skyF(r[1], t[1], k);
  skr /= ref.length;
  const w = [0, 0];
  T.cal = [];
  for (let k = 0; k < 3; k++) {
    const vy = CAL_E[k],
      h = Math.sqrt(1 - vy * vy),
      D = [0, 0, 0],
      Dm = [0, 0, 0];
    let ws = 0,
      sk = 0;
    for (let az = 0; az < 6; az++) {
      const a = az * 1.0472 + 0.3,
        Vd = [Math.cos(a) * h, vy, Math.sin(a) * h],
        cs = dot(Vd, L),
        ar = aggR(cs),
        at_ = aggT(cs);
      for (const q of T.sub) {
        const wt = q.vv[k] * q.a;
        if (wt < 1e-9) continue;
        let ndl = dot(q.N, L);
        if (dot(q.N, Vd) < 0) ndl = -ndl;
        fibW(ndl, dot(q.tg, L), cs, q.lam, w);
        const ta = tau[q.i],
          v = visOf(ta) * form[(q.i / 3) | 0],
          m = msOf(ta) * MSK;
        for (let c = 0; c < 3; c++) {
          const s = q.r[c] + q.t[c];
          D[c] += wt * ((q.r[c] * w[0] + q.t[c] * w[1]) * v + s * s * m);
        }
        if (!az) sk += wt * skyF(q.r[1], q.t[1], q.sky);
        ws += wt;
      }
      for (const [r, t, v, m] of ref)
        for (let c = 0; c < 3; c++) {
          const s = r[c] + t[c];
          Dm[c] += ((r[c] * ar + t[c] * at_) * v + s * s * m * MSK) / ref.length;
        }
    }
    const cal = D.map((v, c) => v / ws / (Dm[c] / 6));
    T.cal.push([
      ...cal.map((v) => clamp(clamp(v, cal[1] * 0.75, cal[1] * 1.3), 0.3, 4)),
      clamp(sk / (ws / 6) / skr, 0.3, 4),
    ]);
  }
}

export const swardParams = (P) => ({
  kd0: P('kd0', 5.5),
  kpow: P('kpow', 1.5),
  krange: P('krange', 38),
  kwide: P('kwide', 0.55),
  l0: P('l0', 0.0033),
  l1: P('l1', 0.0057),
  l2: P('l2', 0.0104),
  minw: P('minw', 0.55),
  relief: P('relief', 0.6),
  cgain2: P('cgain2', 1),
  fgain: P('fgain', 1),
  region: P('region', 1),
  fdry: P('fdry', 0.16),
  ftone: P('ftone', 0.25),
  wmax: P('wmax', 4.5),
  hand: P('hand', 0.6),
  ms: P('ms', 1),
  nosward: P('nosward', 0),
  strip: P('strip', 0),
  csp: P('csp', 0.8),
  cd0: P('cd0', 30),
  crange: P('crange', 150),
  cstart: P('cstart', 9),
  ck: P('ck', 0.95),
  ccon: P('ccon', 1.15),
  csize: P('csize', 1.25),
  fstr: P('fstr', 1),
  nocards: P('nocards', 0),
  gsheen: P('gsheen', 1),
  mflow: P('mflow', 1),
  mdepth: P('mdepth', 1),
  mglow: P('mglow', 1),
  mgust: P('mgust', 1),
  mkeep: P('mkeep', 1),
  mshade: P('mshade', 1),
  nohero: P('nohero', 0),
  mcard: P('mcard', 1),
  mfill: P('mfill', 0.8),
  mnod: P('mnod', 1),
  mup: P('mup', 1),
  mfar: P('mfar', 1),
});

export async function createSward(env, X) {
  const { dev, own, buf, raw, group, base, C, P, sun, rb, rcb, dib, nIdx, draw, params } = X;
  const t0 = performance.now();
  const SW = await X.loading;
  const H = X.hero || { n: 0, grids: [], W: new Uint32Array(0), L: new Uint32Array(0) };
  const L8 = new Uint32Array(SW.total + H.n);
  L8.set(H.L.subarray(0, H.n), SW.total);
  const FW_ = H.n ? new Uint32Array((SW.total + H.n) * FW) : SW.W;
  if (H.n) {
    FW_.set(SW.W);
    FW_.set(H.W.subarray(0, H.n * FW), SW.total * FW);
  }
  const cells = new Uint32Array(SW.cells.length + 2 * HERO_N * HERO_N * 2);
  cells.set(SW.cells);
  H.grids.slice(0, 2).forEach((g, i) => {
    const o = SW.cells.length + i * HERO_N * HERO_N * 2;
    for (let k = 0; k < g.tab.length; k += 2) {
      cells[o + k] = g.tab[k] + SW.total;
      cells[o + k + 1] = g.tab[k + 1];
    }
  });
  const tab = new Float32Array((NMAT * 3 + SW.types.length * TS) * 4);
  tab.set(matTable());
  const fill = () =>
    SW.types.forEach((T, i) => {
      const o = (NMAT * 3 + i * TS) * 4;
      tab.set(
        [
          T.dry,
          T.h,
          T.top,
          T.sheen,
          T.fold,
          T.flex,
          T.lam,
          T.gain,
          FLOOR[T.name][0],
          FLOOR[T.name][1],
          T.mVis,
          T.mSky,
          ...T.cal.flat(),
          ...(T.tint || [1, 1, 1]),
          T.mMS,
          FLOOR[T.name][2],
          FLOOR[T.name][3],
          ...cardSize(T),
          T.mAge,
          T.mTone,
          CLUMP[T.name],
          KEEP[T.name] || 1,
        ],
        o,
      );
    });
  let vkPre = SW.vk || null;
  delete SW.vk;
  if (vkPre && (vkPre.sun[0] !== sun[0] || vkPre.sun[1] !== sun[1] || vkPre.sun[2] !== sun[2])) {
    vkPre = null;
    for (const T of SW.types) prepare(T);
  }
  if (vkPre) {
    vkPre.apply();
    L8.set(vkPre.L);
  } else for (const T of SW.types) relight(T, sun, L8);
  fill();
  let cards = vkPre ? vkPre.cards : buildCards(SW.types);
  if (!vkPre) lightCards(cards);
  const cardT = own(cardTexture(dev, cards));
  writeCards(dev, cardT, cards);
  const fb = buf(FW_),
    lb = buf(L8),
    tb = buf(tab),
    cb = buf(cells);
  const layers = SW.types.map((T) => T.pk);
  const mapT = own(mipTexture(dev, layers, CN));
  const flT = SW.floor
    ? SW.floor.texture
    : own(
        mipTexture(
          dev,
          [0, 1].map(() => Uint8Array.from({ length: 16 }, (_, i) => [128, 128, 128, 200][i & 3])),
          2,
        ),
      );
  const lowT = own(dev.createTexture({ size: [128, 128, SW.types.length], format: 'rgba8unorm', usage: 6 }));
  const putLow = () =>
    SW.types.forEach((T, i) =>
      dev.queue.writeTexture({ texture: lowT, origin: [0, 0, i] }, T.lo, { bytesPerRow: 512 }, [128, 128, 1]),
    );
  putLow();
  const idx = [],
    args = new Uint32Array(24);
  LODS.forEach(([segs, ch], l) => {
    const tip = segs > 2;
    args.set([ch * (segs * 6 - (tip ? 3 : 0)), 0, idx.length, 0, 0], l * 5);
    for (let i = 0; i < ch; i++)
      for (let s = 0; s < segs; s++) {
        const a = (l << 16) + (i << 4) + s * 2;
        idx.push(a, a + 1, a + 2);
        if (!tip || s < segs - 1) idx.push(a + 1, a + 3, a + 2);
      }
  });
  const vis = planVisible(env, C, P, swardDraw(C), cells);
  const ib = buf(new Uint32Array(idx), 16),
    ab = buf(args, 128 | 256 | 4),
    ub = raw(272, 64 | 8);
  const recb = raw(MAXC * 176, 128),
    kb = raw(vis ? vis.bytes : chunkTotal() * 16, 128);
  const B = [...base, [20, 'read-only-storage', tb], [21, 'uniform', ub]];
  const cg = group(
    [...B, [22, 'read-only-storage', cb], [23, 'storage', recb], [24, 'storage', kb], [25, 'storage', ab]],
    4,
  );
  const comp = async (code, g, e) => {
    const mod = dev.createShaderModule({ code: env.commonWGSL + '\n' + code, label: e });
    try {
      return await dev.createComputePipelineAsync({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [env.frameBGL, g.bindGroupLayout] }),
        compute: { module: mod, entryPoint: e },
      });
    } catch (err) {
      const m = (await mod.getCompilationInfo()).messages.filter((m) => m.type === 'error');
      throw new Error(e + ': ' + (m.map((e) => e.lineNum + ' ' + e.message).join('\n') || err.message));
    }
  };
  const kargs = new Uint32Array([KPER * 6, 0, 0, 0, 0, 0, 0, 0]),
    kab = buf(kargs, 128 | 256 | 4),
    kgb = raw(MAXK * 80, 128);
  const kidx = [];
  for (let i = 0; i < KPER; i++) kidx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  const kib = buf(new Uint32Array(kidx), 16);
  const kg = group([...B, [22, 'storage', kgb], [23, 'storage', kab]], 4);
  const pcs = Promise.all([comp(swardCull(C), cg, 'swCull'), comp(cardCull(C), kg, 'swCardCull')]);
  const V = await createVisible(env, vis, { dev, raw, B, cb, recb, kb, ab, fb, lb, ib, args, params, P });
  const hs = [
    env.addDrawable({
      label: 'blades-sward',
      code: V ? vis.draw : swardDraw(C),
      ...group(
        [
          ...B,
          [22, 'read-only-storage', fb],
          [23, 'read-only-storage', recb],
          [24, 'read-only-storage', kb],
          [25, 'read-only-storage', lb],
        ],
        1,
      ),
      order: 0,
      bake: false,
      draw(pass) {
        if (params.nosward || (V && V.draw(pass))) return;
        pass.setIndexBuffer(ib, 'uint32');
        for (let l = 0; l < LODS.length; l++) pass.drawIndexedIndirect(ab, l * 20);
      },
    }),
  ];
  const tex = [
    [22, 'tex', mapT.createView({ dimension: '2d-array' })],
    [23, 'tex', flT.createView({ dimension: '2d-array' })],
    [24, 'tex', lowT.createView({ dimension: '2d-array' })],
    [
      25,
      'smp',
      dev.createSampler({
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        magFilter: 'linear',
        minFilter: 'linear',
        mipmapFilter: 'linear',
        maxAnisotropy: P('aniso', 4),
      }),
    ],
  ];
  if (C.refined)
    hs.push(
      env.addDrawable({
        label: 'blades-canopy',
        code: swardDrape(C, false),
        ...group([...B, [7, 'read-only-storage', rb], ...tex], 3),
        order: 10,
        bake: false,
        draw(pass) {
          const n = draw.full();
          if (params.nodrape || !n) return;
          pass.setIndexBuffer(dib, 'uint32');
          pass.drawIndexed(nIdx, n, 0, 0, 0);
        },
      }),
    );
  hs.push(
    env.addDrawable({
      label: 'blades-canopy-edge',
      code: swardDrape(C, true),
      ...group([...B, [7, 'read-only-storage', rcb], ...tex], 3),
      order: P('edgeorder', 120),
      bake: false,
      draw(pass) {
        const n = draw.cut();
        if (params.nodrape || !n) return;
        pass.setIndexBuffer(dib, 'uint32');
        pass.drawIndexed(nIdx, n, 0, 0, 0);
      },
    }),
  );
  hs.push(
    env.addDrawable({
      label: 'blades-clumps',
      code: cardDraw(C),
      ...group(
        [
          ...B,
          [22, 'read-only-storage', kgb],
          [23, 'tex', cardT.createView({ dimension: '2d-array' })],
          [24, 'smp', dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' })],
        ],
        3,
      ),
      order: 2,
      bake: false,
      draw(pass) {
        if (params.nocards) return;
        pass.setIndexBuffer(kib, 'uint32');
        pass.drawIndexedIndirect(kab, 0);
      },
    }),
  );
  const Z = attachSorted(env, { dev, buf, raw, group, B, C, P, fb, recb, kb, lb, ab, ib, comp, params }, hs[0], V);
  const [pc, pk] = await pcs;
  await Promise.all(hs.map((h) => h.ready));
  const U = new Float32Array(68);
  let win = [0, 0],
    kwin = [0, 0];
  const rbuf = raw(96, 1 | 8);
  let busy = false,
    fn = 0,
    stats = {};
  const api = {
    ms: Math.round(performance.now() - t0),
    SW,
    vis: V,
    update(eye, cam, fsc, hl, bounds) {
      const range = params.krange,
        dmax = range / fsc + hl + 1;
      let [x0, x1, z0, z1] = bounds(dmax + Math.hypot(eye[0] - cam[0], eye[2] - cam[2]));
      x0 = Math.max(x0, eye[0] - dmax);
      x1 = Math.min(x1, eye[0] + dmax);
      z0 = Math.max(z0, eye[2] - dmax);
      z1 = Math.min(z1, eye[2] + dmax);
      const i0 = Math.floor(x0 / CELL),
        j0 = Math.floor(z0 / CELL);
      win = [clamp(Math.ceil(x1 / CELL) - i0, 0, 1500), clamp(Math.ceil(z1 / CELL) - j0, 0, 1500)];
      U.set([
        params.kd0,
        params.kpow,
        range,
        params.kwide,
        params.l0,
        params.l1,
        params.l2,
        params.minw,
        params.relief,
        params.cgain2,
        params.fgain,
        params.region,
        (2 * 0.4663) / 1080,
        params.fdry,
        params.ftone,
        params.wmax,
        i0,
        j0,
        win[0],
        win[1],
        params.hand,
        params.strip,
        params.strip - 100,
        params.gsheen,
      ]);
      U.set(
        [params.csp, params.cd0, params.crange, params.cstart, params.ck, params.ccon, params.csize, params.fstr],
        24,
      );
      kwin = [0, 0];
      for (let l = 0; l < 4; l++) {
        const bs = params.csp * (1 << l),
          dm = Math.min(params.crange, l < 3 ? params.cd0 * Math.pow(4 ** (l + 1), 1 / 1.4) : 1e9) / fsc + hl + 2;
        let [a0, a1, b0, b1] = bounds(dm + Math.hypot(eye[0] - cam[0], eye[2] - cam[2]));
        a0 = Math.max(a0, eye[0] - dm);
        a1 = Math.min(a1, eye[0] + dm);
        b0 = Math.max(b0, eye[2] - dm);
        b1 = Math.min(b1, eye[2] + dm);
        const ci = Math.floor(a0 / bs),
          cj = Math.floor(b0 / bs),
          nx = clamp(Math.ceil(a1 / bs) - ci, 0, 800),
          nz = clamp(Math.ceil(b1 / bs) - cj, 0, 800);
        U.set([ci, cj, nx, nz], 32 + l * 4);
        kwin = [Math.max(kwin[0], nx), Math.max(kwin[1], nz)];
      }
      U.set(
        [
          params.mflow,
          params.mdepth,
          params.mglow,
          params.mgust,
          params.mkeep,
          params.mshade,
          params.nohero ? 0 : 1,
          params.mcard,
        ],
        48,
      );
      for (let i = 0; i < 2; i++) {
        const g = H.grids[i];
        U.set(g ? [g.i0, g.j0, HERO_N, SW.cells.length / 2 + i * HERO_N * HERO_N] : [0, 0, 0, 0], 56 + i * 4);
      }
      U.set([params.mfill, params.mnod, params.mup, params.mfar], 64);
      dev.queue.writeBuffer(ub, 0, U);
    },
    prepare(enc) {
      dev.queue.writeBuffer(ab, 0, args);
      dev.queue.writeBuffer(kab, 0, kargs);
      const doV = V && V.cull(enc, U, params.nosward ? [0, 0] : win);
      const doF = !doV && !params.nosward && win[0] && win[1],
        doK = !params.nocards && kwin[0] && kwin[1];
      if (!doF && !doK && !doV) return;
      const p = enc.beginComputePass({ label: 'sward-cull' });
      p.setBindGroup(0, env.frameBG);
      if (doF) {
        p.setBindGroup(1, cg.bindGroup);
        p.setPipeline(pc);
        p.dispatchWorkgroups(Math.ceil(win[0] / 8), Math.ceil(win[1] / 8));
      }
      if (doK) {
        p.setBindGroup(1, kg.bindGroup);
        p.setPipeline(pk);
        p.dispatchWorkgroups(Math.ceil(kwin[0] / 8), Math.ceil(kwin[1] / 8), 4);
      }
      p.end();
      if (!busy && fn++ % 8 === 1) {
        enc.copyBufferToBuffer(ab, 0, rbuf, 0, 96);
        busy = true;
        setTimeout(
          () =>
            rbuf
              .mapAsync(1)
              .then(() => {
                const a = new Uint32Array(rbuf.getMappedRange());
                const per = LODS.map((l, i) => a[i * 5 + 1]);
                stats = { cells: a[20], chunks: per, tris: per.reduce((s, c, i) => s + (c * a[i * 5]) / 3, 0) };
                rbuf.unmap();
                busy = false;
              })
              .catch(() => {
                busy = false;
              }),
          0,
        );
      }
    },
    setSun(d) {
      if (vkPre) {
        vkPre = null;
        for (const T of SW.types) prepare(T);
        cards = buildCards(SW.types);
      }
      for (const T of SW.types) relight(T, d, L8);
      fill();
      lightCards(cards);
      writeCards(dev, cardT, cards);
      dev.queue.writeBuffer(lb, 0, L8);
      dev.queue.writeBuffer(tb, 0, tab);
      writeMips(dev, mapT, layers, CN);
      putLow();
    },
    hero: H.n,
    types: SW.types,
    retab() {
      fill();
      dev.queue.writeBuffer(tb, 0, tab);
    },
    stats: () => ({
      ...stats,
      vis: V ? V.info() : null,
      hero: H.n,
      cal: SW.types.map(
        (T) =>
          T.name +
          ' ' +
          T.cal.map((c) => c.map((v) => v.toFixed(2)).join('/')).join(' ') +
          ' vis ' +
          T.mVis.toFixed(2) +
          ' sky ' +
          T.mSky.toFixed(2),
      ),
    }),
  };
  if (Z) {
    if (globalThis.__vkL2?.grass) globalThis.__vkL2.grass(Z.ready);
    else await Z.ready;
    api.prepare = Z.wrap(api.prepare);
    const st = api.stats;
    api.stats = () => ({ ...st(), sorted: Z.info() });
  }
  return api;
}

export const vkL2 = { prepare, relight };
