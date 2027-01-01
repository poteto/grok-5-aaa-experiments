import * as L from './layout.js';
import { GRIDS, FAR, INNER, OUTER, sampleRows, presampled } from './grids.js';
import { Heightfield, NEAR } from '../../modules/terrain/heightfield.js';
import { makeNoise } from '../../engine/noise.js';
import { applyVale } from '../rvalley/land-apply.js';
import { hold as keepHold, seal as keepSeal, VKEEP } from '../rvalley/lead-keep.js';
import { VALE as VKEEP_V } from '../rvalley/land-gen.js';
import { VHELD } from '../rvalley/land-keep.js';
import { zstdDecompress } from '../../engine/zstd.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const sss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

const pts = (a) =>
  (Array.isArray(a) ? a : a?.path || a?.points || [])
    .map((p) => (Array.isArray(p) ? [p[0], p.length === 3 ? p[2] : p[1]] : [p?.x, p?.z]))
    .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
const PLANNED = pts(L.raw.route || L.meta.route);
const FALLBACK = [
  [-12, -2.7],
  [-8.4, -1.85],
  [-5.9, -1.2],
  [-4.2, -0.8],
  [-2.5, -0.2],
  [-1.6, 0],
  [-0.1, 0.14],
  [-0.4, 0.42],
  [-1.0, 0.24],
  [-1.6, -0.45],
  [-3.0, -1.9],
  [-4.5, -3.1],
  [-6.0, -4.2],
  [-7.5, -5.2],
];
export const ROUTE = (PLANNED.length > 1 ? PLANNED : FALLBACK).map((p) => p.slice());

let KEEP = ROUTE;
export const STAGE = { x0: 0, x1: 0, z0: 0, z1: 0, keep: L.meta.stageKeep ?? 1.3, blend: L.meta.stageBlend ?? 2.2 };
function bounds() {
  const xs = ROUTE.map((p) => p[0]),
    zs = ROUTE.map((p) => p[1]);
  Object.assign(STAGE, { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) });
}
bounds();
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function setRoute(live) {
  const P = [];
  for (const p of live) if (!P.length || dist(P[P.length - 1], p) > 0.35) P.push([p[0], p[1]]);
  if (live.length && P.length && dist(P[P.length - 1], live[live.length - 1]) > 0.05)
    P.push(live[live.length - 1].slice(0, 2));
  if (P.length < 2) return;
  KEEP = P;
  let head = [],
    tail = [];
  if (PLANNED.length > 1) {
    const near = (p, a, b) => {
      let bi = -1,
        bd = 1.2;
      for (let i = a; i < b; i++) {
        const d = dist(PLANNED[i], p);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      return bi;
    };
    const i0 = near(P[0], 0, PLANNED.length),
      i1 = near(P[P.length - 1], Math.max(0, i0), PLANNED.length);
    if (i0 > 0 && polyDist(P, ...PLANNED[i0 - 1]) > 0.5) head = PLANNED.slice(0, i0);
    if (i1 >= 0 && i1 < PLANNED.length - 1 && polyDist(P, ...PLANNED[i1 + 1]) > 0.5) tail = PLANNED.slice(i1 + 1);
  }
  ROUTE.splice(0, ROUTE.length, ...head, ...P, ...tail);
  bounds();
}
function polyDist(R, x, z) {
  let best = 1e9;
  for (let i = 0; i < R.length - 1; i++) {
    const ax = R[i][0],
      az = R[i][1],
      dx = R[i + 1][0] - ax,
      dz = R[i + 1][1] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const ex = x - ax - dx * t,
      ez = z - az - dz * t,
      d = ex * ex + ez * ez;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
export function routeDist(x, z) {
  const far = Math.max(STAGE.x0 - x, x - STAGE.x1, STAGE.z0 - z, z - STAGE.z1);
  return far > 60 ? far : polyDist(ROUTE, x, z);
}

export const stageDist = (x, z) => Math.max(0, routeDist(x, z) - STAGE.keep);
export const stageWeight = (x, z) => 1 - sss(0, STAGE.blend, stageDist(x, z));

export function startSampling(opts = {}) {
  const out = {};
  for (const k in GRIDS) {
    const G = GRIDS[k];
    out[k] = {
      G,
      n: G.n,
      w: G.w,
      h: G.h ? new Float32Array(G.n * G.w) : null,
      m: G.m ? new Float32Array(G.n * G.w * 4) : null,
    };
  }
  const jobs = [],
    pre = opts.presampled === false ? null : presampled();
  if (pre) for (const k in pre) Object.assign(out[k], pre[k]);
  for (const k of ['tile', 'far', 'near', 'mid', 'nearM']) {
    if (!GRIDS[k] || pre?.[k]) continue;
    const n = GRIDS[k].n,
      step = k === 'tile' ? 32 : 16;
    for (let j = 0; j < n; j += step) jobs.push({ id: jobs.length, g: k, j0: j, j1: Math.min(n, j + step) });
  }
  if (!jobs.length) return Promise.resolve(out);
  const put = (J, r) => {
    const O = out[J.g];
    if (r.h) O.h.set(r.h, J.j0 * O.w);
    if (r.m) O.m.set(r.m, J.j0 * O.w * 4);
    J.done = true;
  };
  const here = () => {
    for (const J of jobs) if (!J.done) put(J, sampleRows(GRIDS[J.g], L, J.j0, J.j1));
    return out;
  };
  const nw =
    typeof Worker === 'undefined' || opts.noWorkers || L.meta.workers === false
      ? 0
      : clamp((navigator.hardwareConcurrency || 4) - 2, 0, 6);
  if (!nw) return Promise.resolve().then(here);
  let next = 0;
  const run = () =>
    new Promise((res) => {
      let w;
      const end = () => {
        w?.terminate();
        res();
      };
      const feed = () => {
        if (next >= jobs.length) return end();
        w.postMessage(jobs[next++]);
      };
      try {
        w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        w.onmessage = (e) => {
          if (e.data.error) {
            console.warn('[film] sampler: ' + e.data.error);
            return end();
          }
          put(jobs[e.data.id], e.data);
          feed();
        };
        w.onerror = (e) => {
          e.preventDefault?.();
          end();
        };
        feed();
      } catch {
        end();
      }
    });
  return Promise.all(Array.from({ length: nw }, run)).then(here);
}

function bilin(A, n, fx, fz, s = 1, c = 0) {
  fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
  fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = (j * n + i) * s + c,
    r = n * s;
  return (A[k] * (1 - u) + A[k + s] * u) * (1 - v) + (A[k + r] * (1 - u) + A[k + r + s] * u) * v;
}
const linAt = (O, x, z, A = O.h, s = 1, c = 0) => {
  const h = O.G.half,
    k = (O.n - 1) / (2 * h);
  return bilin(A, O.n, (x + h) * k, (z + h) * k, s, c);
};

function upsample(src, m, dst, n, size) {
  const w = new Float32Array(n * 4),
    idx = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const f = ((i + 0.5) / n) * (m - 1),
      a = Math.min(m - 2, f | 0),
      t = f - a;
    idx[i] = a;
    w[i * 4] = ((-0.5 * t + 1) * t - 0.5) * t;
    w[i * 4 + 1] = (1.5 * t - 2.5) * t * t + 1;
    w[i * 4 + 2] = ((-1.5 * t + 2) * t + 0.5) * t;
    w[i * 4 + 3] = (0.5 * t - 0.5) * t * t;
  }
  const row = new Float32Array(m * n);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const a = idx[i],
        o = j * m;
      row[j * n + i] =
        src[o + Math.max(0, a - 1)] * w[i * 4] +
        src[o + a] * w[i * 4 + 1] +
        src[o + a + 1] * w[i * 4 + 2] +
        src[o + Math.min(m - 1, a + 2)] * w[i * 4 + 3];
    }
  for (let j = 0; j < n; j++) {
    const a = idx[j],
      r0 = Math.max(0, a - 1) * n,
      r1 = a * n,
      r2 = (a + 1) * n,
      r3 = Math.min(m - 1, a + 2) * n,
      w0 = w[j * 4],
      w1 = w[j * 4 + 1],
      w2 = w[j * 4 + 2],
      w3 = w[j * 4 + 3];
    for (let i = 0; i < n; i++)
      dst[j * n + i] = row[r0 + i] * w0 + row[r1 + i] * w1 + row[r2 + i] * w2 + row[r3 + i] * w3;
  }
  return dst;
}

export const MID = { size: 384, n: 1024, cx: 0, cz: 0 };

async function loadStage() {
  let b = await (await fetch(new URL('./stage.bin', import.meta.url))).arrayBuffer();
  const u8 = new Uint8Array(b);
  if (u8[0] === 0x28 && u8[1] === 0xb5 && u8[2] === 0x2f && u8[3] === 0xfd) {
    const dec = zstdDecompress(u8);
    b = dec.buffer.slice(dec.byteOffset, dec.byteOffset + dec.byteLength);
  }
  const [i0, j0, w, h] = new Int32Array(b, 0, 4),
    n = w * h;
  const q = new Int16Array(b, 16, n),
    H = new Float32Array(n),
    P = new Uint8Array(b, 16 + n * 2, n * 3),
    A = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    H[i] = q[i] * 1e-4;
    A[i * 4] = P[i];
    A[i * 4 + 2] = P[n + i];
    A[i * 4 + 3] = P[2 * n + i];
  }
  return { i0, j0, w, h, H, A };
}

async function loadRelief() {
  try {
    if (typeof DecompressionStream === 'undefined') return null;
    const res = await fetch(new URL('./relief.bin', import.meta.url));
    if (!res.ok) return null;
    let b = await res.arrayBuffer();
    const u8 = new Uint8Array(b);
    if (u8[0] === 0x28 && u8[1] === 0xb5 && u8[2] === 0x2f && u8[3] === 0xfd) {
      const dec = zstdDecompress(u8);
      b = dec.buffer.slice(dec.byteOffset, dec.byteOffset + dec.byteLength);
    } else if (u8[0] === 0x1f && u8[1] === 0x8b)
      b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const [i0, j0, w, h] = new Int32Array(b, 0, 4),
      P = new Uint8Array(b, 16, w * h),
      D = new Float32Array(w * h);
    for (let j = 0; j < h; j++) {
      let p = 0;
      for (let i = 0; i < w; i++) {
        p = ((p + P[j * w + i]) << 24) >> 24;
        D[j * w + i] = p * 0.001;
      }
    }
    return { i0, j0, w, h, D, X: new Uint8Array(b, 16 + w * h, (w * h) / 8) };
  } catch (e) {
    console.warn('[film] fine relief not loaded', e);
    return null;
  }
}

function folder(F, ts) {
  const { w, D } = F,
    a = Math.round(6 / ts),
    b = Math.round(26 / ts),
    L = b - a;
  const fold = (i) => {
    if (i >= a && i < w - a) return i;
    let t = i < a ? a - i : i - (w - a - 1);
    t %= 2 * L;
    if (t >= L) t = 2 * L - 1 - t;
    return i < a ? a + t : w - a - 1 - t;
  };
  return { fold, at: (i, j) => D[fold(j) * w + fold(i)] };
}
function addRelief(A, aux, n, ts, F, k) {
  const h0 = (n * ts) / 2,
    { i0, j0, w, h, D, X } = F,
    C = w / 4,
    out = new Float32Array(n * n);
  const { fold } = folder(F, ts),
    M = new Int32Array(n);
  for (let i = 0; i < n; i++) M[i] = fold(i - i0);
  const q = 8,
    cw = Math.ceil(n / q) + 1,
    K = new Float32Array(cw * cw);
  for (let j = 0; j < cw; j++)
    for (let i = 0; i < cw; i++) {
      const x = (i * q + 0.5) * ts - h0,
        z = (j * q + 0.5) * ts - h0;
      K[j * cw + i] = k * (0.5 + 0.5 * ss(1.5, 6, routeDist(x, z)));
    }
  for (let j = 0; j < n; j++) {
    const fj = j / q,
      cj = fj | 0,
      v = fj - cj,
      sj = M[j];
    for (let i = 0; i < n; i++) {
      const fi = i / q,
        ci = fi | 0,
        u = fi - ci,
        c = cj * cw + ci;
      const g = (K[c] * (1 - u) + K[c + 1] * u) * (1 - v) + (K[c + cw] * (1 - u) + K[c + cw + 1] * u) * v;
      if (g <= 0) continue;
      const si = M[i],
        o = j * n + i;
      out[o] = D[sj * w + si] * g;
      A[o] += out[o];
      const x = (sj >> 2) * C + (si >> 2),
        m = g < 1 ? g : 1;
      aux[o * 4] = aux[o * 4] + (X[x] - aux[o * 4]) * m;
      aux[o * 4 + 2] = X[C * C + x] * m;
    }
  }
  return out;
}

function microRelief(k, wx, wz) {
  const N = makeNoise(911);
  const broad = (x, z) => {
    const u = x * wx + z * wz,
      v = -x * wz + z * wx;
    const busy = 0.6 + 0.6 * ss(-0.5, 0.5, N.simplex2(x * 0.06 + 11, z * 0.06));
    const wu = u + 2.2 * N.simplex2(x * 0.09, z * 0.09 + 5);
    const dn = N.simplex2(wu * 0.09, v * 0.24),
      crest = 1 - Math.sqrt(dn * dn + 0.04);
    const swell = N.simplex2(x * 0.11 + 3, z * 0.11) * 0.2 + N.simplex2(x * 0.24, z * 0.24 + 8) * 0.08;
    return k * (swell + (crest * crest - 0.4) * 0.22) * busy;
  };
  const fine = (x, z) => {
    const u = x * wx + z * wz,
      v = -x * wz + z * wx;
    return (
      k *
      (0.03 * N.simplex2(x * 0.45, z * 0.45) +
        0.014 * N.simplex2(u * 0.5 + 7, v * 1.0) +
        0.005 * N.simplex2(x * 1.6, z * 1.6 + 3))
    );
  };
  const warp = (x, z) => [
    N.simplex2(x * 0.12 + 40, z * 0.12) * 1.6 + N.simplex2(x * 0.35, z * 0.35 + 40) * 0.5,
    N.simplex2(x * 0.12 - 40, z * 0.12 + 9) * 1.6 + N.simplex2(x * 0.35 + 20, z * 0.35 - 30) * 0.5,
  ];
  return { broad, fine, warp };
}

function mounds(lat, m, at, k, wx, wz, weight, cx, cz) {
  let s = 4242;
  const R = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const st = at(1) - at(0),
    o = at(0);
  for (let c = 0; c < 150; c++) {
    const a = R() * 6.283,
      d = 3 + Math.sqrt(R()) * 36,
      x = cx + Math.cos(a) * d,
      z = cz + Math.sin(a) * d;
    const hollow = R() < 0.35,
      len = 1.6 + R() * R() * 4.5,
      wid = len * (0.4 + R() * 0.35),
      amp = (hollow ? -0.55 : 1) * (0.07 + 0.055 * len) * (0.6 + 0.8 * R()) * k;
    const ang = Math.atan2(wz, wx) + (R() - 0.5) * 1.4,
      ca = Math.cos(ang),
      sa = Math.sin(ang),
      ext = len * 2.8;
    const i0 = Math.max(0, ((x - ext - o) / st) | 0),
      i1 = Math.min(m - 1, ((x + ext - o) / st) | 0),
      j0 = Math.max(0, ((z - ext - o) / st) | 0),
      j1 = Math.min(m - 1, ((z + ext - o) / st) | 0);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = at(i) - x,
          dz = at(j) - z;
        let u = (dx * ca + dz * sa) / len;
        const v = (-dx * sa + dz * ca) / wid;
        if (u > 0) u *= 0.75;
        const q = u * u + v * v;
        if (q < 4) lat[j * m + i] += amp * Math.max(0, Math.exp(-q * 1.2) - 0.008) * weight[j * m + i];
      }
  }
}

export async function buildGround(ctx, sampling, edits = []) {
  const t0 = performance.now();
  const fk = ctx.options.filmFine ?? L.meta.fineRelief ?? 1;
  const [S, P, FR] = await Promise.all([
    sampling,
    loadStage(),
    fk > 0 && (ctx.options.filmRelief ?? L.meta.relief ?? 0.7) > 0 ? loadRelief() : null,
  ]);
  const wind = ctx.world.physics?.wind?.(0) || [0.8, 0.6],
    wl = Math.hypot(wind[0], wind[1]) || 1;
  const hf = Object.create(Heightfield.prototype);
  Object.assign(hf, {
    seed: ctx.seed || 1,
    wx: wind[0] / wl,
    wz: wind[1] / wl,
    opts: {},
    stats: {},
    timings: {},
    FAR: MID,
  });
  const n = NEAR.n,
    size = NEAR.size,
    ts = size / n,
    h0 = size / 2;
  const rk = ctx.options.filmRelief ?? L.meta.relief ?? 0.7;
  const lat = S.near.h.slice(),
    m = S.near.n;
  const midL = S.mid.h.slice();
  if (rk > 0) {
    const f = microRelief(rk, hf.wx, hf.wz),
      at = S.near.G.at,
      wt = new Float32Array(m * m),
      src = S.near.h;
    const wk = Math.min(1.5, rk) * (L.meta.reliefWarp ?? 1);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) {
        const x = at(i),
          z = at(j),
          d = routeDist(x, z),
          w = ss(1.3, 4, d) * (0.7 + 0.5 * ss(4, 14, d)),
          o = j * m + i;
        wt[o] = w;
        if (w <= 0) continue;
        let h = src[o];
        if (wk > 0) {
          const [ox, oz] = f.warp(x, z),
            q = wk * ss(2, 6, d);
          h += clamp(linAt(S.near, x + ox * q, z + oz * q, src) - h, -0.7, 0.7);
        }
        lat[o] = h + (f.broad(x, z) + f.fine(x, z) * (FR ? 0.4 : 1)) * w;
      }
    mounds(lat, m, at, rk, hf.wx, hf.wz, wt, (STAGE.x0 + STAGE.x1) / 2, (STAGE.z0 + STAGE.z1) / 2);
    const mm = S.mid.n,
      mt = S.mid.G.at;
    for (let j = 0; j < mm; j++)
      for (let i = 0; i < mm; i++) {
        const x = mt(i),
          z = mt(j),
          e = Math.max(Math.abs(x), Math.abs(z));
        if (e > 120) continue;
        midL[j * mm + i] += f.broad(x, z) * 1.2 * (1 - ss(70, 120, e));
      }
  }
  const A = (hf.near = upsample(lat, m, new Float32Array(n * n), n, size));
  const aux = (hf.nearAux = new Uint8Array(n * n * 4));
  new Uint32Array(aux.buffer).fill((40 | (255 << 24)) >>> 0);
  if (FR) hf.fine = addRelief(A, aux, n, ts, FR, fk);
  const mid = (hf.far = upsample(midL, S.mid.n, new Float32Array(MID.n * MID.n), MID.n, MID.size));
  if (FR) {
    const { at } = folder(FR, ts),
      ms = MID.size / MID.n,
      mh = MID.size / 2,
      S2 = 2,
      g = fk * 1.8;
    for (let j = 0; j < MID.n; j++) {
      const z = (j + 0.5) * ms - mh;
      if (Math.abs(z) > 150) continue;
      for (let i = 0; i < MID.n; i++) {
        const x = (i + 0.5) * ms - mh,
          e = Math.max(Math.abs(x), Math.abs(z));
        if (e > 150 || e < 36) continue;
        mid[j * MID.n + i] +=
          at(Math.round((x / S2 + h0) / ts) - FR.i0, Math.round((z / S2 + h0) / ts) - FR.j0) * g * (1 - ss(90, 150, e));
      }
    }
  }
  const midAt = (x, z) => hf.sampleGrid(mid, MID.n, MID.size, 0, 0, x, z);
  for (let j = 0; j < n; j++) {
    const z = (j + 0.5) * ts - h0;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * ts - h0,
        e = Math.max(Math.abs(x), Math.abs(z));
      if (e < 40) {
        if (Math.abs(z) < 40) i = Math.floor((40 + h0) / ts) - 1;
        continue;
      }
      const w = ss(40, 47.5, e),
        o = j * n + i;
      A[o] += (midAt(x, z) - A[o]) * w;
    }
  }
  const { i0, j0, w: pw, h: ph, H: old } = P;
  const Wt = new Float32Array(pw * ph);
  const cs = 4,
    cw = Math.ceil(pw / cs) + 1,
    ch = Math.ceil(ph / cs) + 1,
    C = new Float32Array(cw * ch),
    O = new Float32Array(cw * ch),
    Q = new Float32Array(cw * ch);
  const X = (a) => (i0 + a + 0.5) * ts - h0,
    Z = (b) => (j0 + b + 0.5) * ts - h0;
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      const a = Math.min(pw - 1, i * cs),
        b = Math.min(ph - 1, j * cs),
        d = Math.max(0, polyDist(KEEP, X(a), Z(b)) - STAGE.keep),
        k = j * cw + i;
      C[k] = d;
      if (d < 0.2) {
        O[k] = old[b * pw + a] - A[(j0 + b) * n + i0 + a];
        Q[k] = 1;
      }
    }
  for (let it = 0; it < 24; it++) {
    const O2 = O.slice(),
      Q2 = Q.slice();
    for (let j = 1; j < ch - 1; j++)
      for (let i = 1; i < cw - 1; i++) {
        const k = j * cw + i;
        if (C[k] < 0.2) continue;
        let s = 0,
          c = 0;
        for (const q of [k - 1, k + 1, k - cw, k + cw])
          if (Q[q]) {
            s += O[q];
            c++;
          }
        if (c) {
          O2[k] = s / c;
          Q2[k] = 1;
        }
      }
    O.set(O2);
    Q.set(Q2);
  }
  const cg = (G, a, b) => {
    const fa = a / cs,
      fb = b / cs,
      i = Math.min(cw - 2, fa | 0),
      j = Math.min(ch - 2, fb | 0),
      u = fa - i,
      v = fb - j,
      k = j * cw + i;
    return (G[k] * (1 - u) + G[k + 1] * u) * (1 - v) + (G[k + cw] * (1 - u) + G[k + cw + 1] * u) * v;
  };
  for (let b = 0; b < ph; b++)
    for (let a = 0; a < pw; a++) {
      let d = cg(C, a, b);
      if (d >= STAGE.blend) continue;
      const edge = Math.min(a, b, pw - 1 - a, ph - 1 - b) * ts;
      d = Math.max(d, STAGE.blend - edge);
      const q = b * pw + a,
        o = (j0 + b) * n + i0 + a;
      if (d <= 0) {
        A[o] = old[q];
        Wt[q] = 1;
        if (hf.fine) hf.fine[o] = 0;
      } else {
        const w = 1 - sss(0, STAGE.blend, d),
          off = cg(O, a, b),
          lifted = A[o] + off * w;
        const rise = old[q] - (A[o] + off);
        const w2 = 1 - sss(0, STAGE.blend * (0.5 - 0.15 * ss(-0.03, 0.05, rise)), d);
        A[o] = lifted + (old[q] - lifted) * w2;
        Wt[q] = w;
      }
      const w = Wt[q];
      for (let c = 0; c < 4; c++) aux[o * 4 + c] = Math.round(aux[o * 4 + c] + (P.A[q * 4 + c] - aux[o * 4 + c]) * w);
    }
  if (ctx.world?.pwfield?.pre) {
    const W = ctx.world,
      prev = W.terrain,
      hadH = hf.height;
    hf.height = (x, z) =>
      Math.max(Math.abs(x), Math.abs(z)) < 0.995 * h0 ? hf.sampleGrid(A, n, size, 0, 0, x, z) : midAt(x, z);
    W.terrain = { ...(prev || {}), hf, height: hf.height };
    try {
      await W.pwfield.pre(W.terrain);
    } finally {
      W.terrain = prev;
      hf.height = hadH;
    }
  }
  if (edits.length) {
    const keep = A.slice();
    const g = groundApi(hf);
    for (const e of edits) {
      try {
        await e(g);
      } catch (err) {
        console.error('[film] ground edit failed: ' + (err?.stack || err));
      }
    }
    for (let b = 0; b < ph; b++)
      for (let a = 0; a < pw; a++) {
        const w = Wt[b * pw + a];
        if (w > 0) {
          const o = (j0 + b) * n + i0 + a;
          A[o] = keep[o] + (A[o] - keep[o]) * (1 - ss(0.6, 1, w));
        }
      }
  }
  hf.buildMinMax();
  const F = S.far,
    fw = FAR.w,
    fr = FAR.n;
  for (let j = 0; j < fr; j++) {
    if (FAR.rad[j] > 260) break;
    for (let i = 0; i < fw; i++) {
      const x = FAR.x(i, j),
        z = FAR.z(i, j),
        e = Math.max(Math.abs(x), Math.abs(z));
      if (e < 180) {
        const o = j * fw + i,
          w = 1 - ss(INNER + 20, 180, e);
        F.h[o] += (midAt(x, z) - F.h[o]) * w;
      }
    }
  }
  const pol = (A, x, z, s = 1, c = 0) => {
    const fa = Math.min(fw - 1.001, FAR.ia(x, z)),
      fb = Math.min(fr - 1.001, FAR.ir(x, z)),
      i = fa | 0,
      j = fb | 0,
      u = fa - i,
      v = fb - j,
      k = (j * fw + i) * s + c,
      r = fw * s;
    return (A[k] * (1 - u) + A[k + s] * u) * (1 - v) + (A[k + r] * (1 - u) + A[k + r + s] * u) * v;
  };
  const E = L.eroded,
    TL = S.tile;
  const tileAt = TL
    ? (x, z) => bilin(TL.h, TL.n, ((x - E.x0) / E.S) * TL.n - 0.5, ((z - E.z0) / E.S) * TL.n - 0.5)
    : null;
  const farAt = TL
    ? (x, z) =>
        x > E.x0 + 8 &&
        z > E.z0 + 8 &&
        x < E.x0 + E.S - 8 &&
        z < E.z0 + E.S - 8 &&
        Math.max(Math.abs(x), Math.abs(z)) > 180
          ? tileAt(x, z)
          : pol(F.h, x, z)
    : (x, z) => pol(F.h, x, z);
  let vale = false;
  keepHold([A, mid, S.near?.h, S.mid?.h, F.h, F.m, TL?.h, E?.M]);
  try {
    vale = applyVale(ctx, {
      S,
      E,
      H: (x, z) => {
        const e = Math.max(Math.abs(x), Math.abs(z));
        return e < 0.995 * h0 ? hf.sampleGrid(A, n, size, 0, 0, x, z) : e < INNER + 20 ? midAt(x, z) : farAt(x, z);
      },
      A,
      n,
      h0,
      mid,
      mn: MID.n,
      msize: MID.size,
      routeDist,
    });
    if (vale) {
      hf.buildMinMax();
      keepSeal(VKEEP_V.delta);
    }
  } catch (e) {
    console.error('[vale] ' + (e.stack || e));
  }
  hf.height = (x, z) => {
    const e = Math.max(Math.abs(x), Math.abs(z));
    if (e < 0.995 * h0) return hf.sampleGrid(A, n, size, 0, 0, x, z);
    if (e < INNER + 20) return midAt(x, z);
    return farAt(x, z);
  };
  const range0 = hf.range.bind(hf);
  hf.range = (x0, z0, x1, z1) => {
    const r = range0(x0, z0, x1, z1);
    if (x0 < -h0 || z0 < -h0 || x1 > h0 || z1 > h0) {
      const p = (x1 - x0) * 0.1;
      r[0] -= p;
      r[1] += p;
    }
    return r;
  };
  const mask = (x, z, c) =>
    Math.max(Math.abs(x), Math.abs(z)) < 126 ? linAt(S.nearM, x, z, S.nearM.m, 4, c) : pol(F.m, x, z, 4, c);
  const G = { hf, S, farAt, mask, midAt, eroded: E, vale, ms: performance.now() - t0 };
  if (!(vale && VHELD.on)) G.shade = buildShade(hf.height, ctx.renderer.sun.dir);
  if (vale && !VHELD.on) {
    VKEEP.swap(true);
    const s0 = buildShade(hf.height, ctx.renderer.sun.dir);
    VKEEP.swap(false);
    const s1 = G.shade.at;
    G.shade.at = (x, y, z) => (VKEEP.old ? s0.at(x, y, z) : s1(x, y, z));
  }
  if (vale && VHELD.on) {
    G.held = VHELD.bind(hf, hf.height);
    G.farAt = VHELD.farAt;
    G.shade = buildShade(G.held, ctx.renderer.sun.dir);
  }
  console.log('[film] ground', Math.round(performance.now() - t0), 'ms');
  return G;
}

function groundApi(hf) {
  const n = NEAR.n,
    ts = NEAR.size / n,
    h0 = NEAR.size / 2,
    A = hf.near;
  const ix = (v) => clamp(((v + h0) / ts) | 0, 0, n - 1);
  const each = (x, z, R, fn) => {
    const i0 = ix(x - R),
      i1 = ix(x + R),
      j0 = ix(z - R),
      j1 = ix(z + R);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) fn((i + 0.5) * ts - h0, (j + 0.5) * ts - h0, j * n + i);
  };
  return {
    A,
    n,
    ts,
    h0,
    aux: hf.nearAux,
    hf,
    routeDist,
    stageDist,
    each,
    at: (x, z) => A[ix(z) * n + ix(x)],
    mound(x, z, rx, rz = rx, amp = 0.1, ang = 0) {
      const c = Math.cos(ang),
        s = Math.sin(ang);
      each(x, z, Math.max(rx, rz) * 2.2, (px, pz, o) => {
        const dx = px - x,
          dz = pz - z,
          u = (dx * c + dz * s) / rx,
          v = (-dx * s + dz * c) / rz,
          q = u * u + v * v;
        if (q < 4.8) A[o] += amp * Math.exp(-q);
      });
    },
  };
}

export const SHADE = { n: 256, half: [768, OUTER] };
async function buildShadeAsync(H, sun, opts = {}) {
  if (typeof Worker === 'undefined' || opts?.noWorkers || (navigator.hardwareConcurrency || 4) < 2)
    return buildShade(H, sun);
  const n = SHADE.n,
    hl = Math.hypot(sun[0], sun[2]) || 1,
    ux = sun[0] / hl,
    uz = sun[2] / hl,
    rise = sun[1] / hl;
  const levels = SHADE.half.map((half) => {
    const ts = (2 * half) / n,
      h = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) h[j * n + i] = H(-half + (i + 0.5) * ts, -half + (j + 0.5) * ts);
    return { half, ts, h, c: new Float32Array(n * n), d: new Float32Array(n * n) };
  });
  const [near, far] = levels;
  const nw = Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 1));
  const jobs = [];
  const step = Math.ceil(n / nw);
  for (const isNear of [false, true]) {
    for (let j0 = 0; j0 < n; j0 += step) jobs.push({ id: jobs.length, isNear, j0, j1: Math.min(n, j0 + step) });
  }
  try {
    let next = 0;
    const runW = () =>
      new Promise((res, rej) => {
        const w = new Worker(new URL('./shade_worker.js', import.meta.url), { type: 'module' });
        const feed = () => {
          if (next >= jobs.length) {
            w.terminate();
            return res();
          }
          const J = jobs[next++];
          w.postMessage({
            id: J.id,
            n,
            nearH: near.h,
            farH: far.h,
            nearHalf: near.half,
            farHalf: far.half,
            nearTs: near.ts,
            farTs: far.ts,
            ux,
            uz,
            rise,
            isNear: J.isNear,
            j0: J.j0,
            j1: J.j1,
          });
        };
        w.onmessage = (e) => {
          const { isNear, j0, c, d } = e.data;
          const Lv = isNear ? near : far;
          Lv.c.set(c, j0 * n);
          Lv.d.set(d, j0 * n);
          feed();
        };
        w.onerror = (err) => {
          err.preventDefault?.();
          w.terminate();
          rej(err);
        };
        feed();
      });
    await Promise.all(Array.from({ length: nw }, runW));
  } catch {
    return buildShade(H, sun);
  }
  const look = (Lv, A, x, z) => bilin(A, n, (x + Lv.half) / Lv.ts - 0.5, (z + Lv.half) / Lv.ts - 0.5);
  const at = (x, y, z) => {
    const Lv = Math.max(Math.abs(x), Math.abs(z)) < near.half * 0.95 ? near : far;
    const c = look(Lv, Lv.c, x, z),
      d = look(Lv, Lv.d, x, z),
      pen = Math.max(0.3, d * 0.012);
    return ss(-pen, pen, y - c);
  };
  return { levels, at };
}
function buildShade(H, sun) {
  const n = SHADE.n,
    hl = Math.hypot(sun[0], sun[2]) || 1,
    ux = sun[0] / hl,
    uz = sun[2] / hl,
    rise = sun[1] / hl;
  const levels = SHADE.half.map((half) => {
    const ts = (2 * half) / n,
      h = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) h[j * n + i] = H(-half + (i + 0.5) * ts, -half + (j + 0.5) * ts);
    return { half, ts, h, c: new Float32Array(n * n), d: new Float32Array(n * n) };
  });
  const look = (Lv, A, x, z) => bilin(A, n, (x + Lv.half) / Lv.ts - 0.5, (z + Lv.half) / Lv.ts - 0.5);
  const [near, far] = levels;
  for (const Lv of [far, near]) {
    const skip = Lv === near ? 3 : 1.5;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = -Lv.half + (i + 0.5) * Lv.ts,
          z = -Lv.half + (j + 0.5) * Lv.ts;
        let best = -1e4,
          bd = Lv.ts;
        for (let s = skip * Lv.ts, k = 0; k < 90 && s < 9000; k++, s *= 1.07) {
          const px = x + ux * s,
            pz = z + uz * s,
            e = Math.max(Math.abs(px), Math.abs(pz));
          if (e > far.half) break;
          const c = (e < near.half - 2 * near.ts ? look(near, near.h, px, pz) : look(far, far.h, px, pz)) - s * rise;
          if (c > best) {
            best = c;
            bd = s;
          }
        }
        Lv.c[j * n + i] = best;
        Lv.d[j * n + i] = bd;
      }
  }
  const at = (x, y, z) => {
    const Lv = Math.max(Math.abs(x), Math.abs(z)) < near.half * 0.95 ? near : far;
    const c = look(Lv, Lv.c, x, z),
      d = look(Lv, Lv.d, x, z),
      pen = Math.max(0.3, d * 0.012);
    return ss(-pen, pen, y - c);
  };
  return { levels, at };
}
