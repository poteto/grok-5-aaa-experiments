//
//
//
import { rng, gn, tg, blur, coarse, noiseTable } from './fnoise.js';
import { sat, ss, mix, h3 } from './noise.js';
import { CROWN } from './flint-crown-knobs.js';
noiseTable();
const CW = CROWN.wear,
  crownK = (a, b) => a + (b - a) * CW.crisp;

export const WEAR = {
  on: 1,
  iters: 100, //
  gain: 1.35, //
  cut: 1.0, //
  fill: 0.55, //
  maxCut: 0.55,
  maxFill: 0.28,
  swell: 0.14, //
  broad: 0.35, //
  warp: CW.warp, //
  round: CW.round, //
  keep: 1.0, //
  grit: CW.grit, //
  crack: 1.1,
  own: 0.45, //
  soil: 0.9,
  joints: 1.0,
  seam: 0.35, //
};

//
function n3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = mix(h3(i, j, k), h3(i + 1, j, k), u),
    b = mix(h3(i, j + 1, k), h3(i + 1, j + 1, k), u);
  const c = mix(h3(i, j, k + 1), h3(i + 1, j, k + 1), u),
    d = mix(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u);
  return mix(mix(a, b, v), mix(c, d, v), w) * 2 - 1;
}
const f3 = (x, y, z) => n3(x, y, z) * 0.65 + n3(x * 2.1 + 7.3, y * 2.1 + 1.9, z * 2.1 + 4.1) * 0.35;
//
export function freshAt(x, y, z) {
  let best = 9;
  for (const q of CW.zones) {
    const dx = x - q[0],
      dy = (y - q[1]) / q[4],
      dz = z - q[2],
      d = Math.sqrt(dx * dx + dy * dy + dz * dz) / q[3];
    if (d < best) best = d;
  }
  if (best > 1 + CW.ragged) return 0;
  return ss(1.0, 0.6, best + CW.ragged * f3(x * 0.45 + 3, y * 0.4, z * 0.45));
}

function unit(N) {
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}

//
export const FILE = 'terrain-chasm-wear.bin',
  STRIDE = 14,
  OFF = 0.8,
  HOL = 4;
export function sign(P) {
  let h = P.length | 0;
  for (let i = 0; i < P.length; i += 997) h = Math.imul(h ^ Math.round(P[i] * 64), 16777619);
  return h >>> 0;
}
let STORED = null;
export const useStored = (b) => {
  STORED = b;
};
if (typeof location !== 'undefined' || typeof WorkerGlobalScope !== 'undefined') {
  try {
    const r = await fetch(new URL('../../../../assets/' + FILE, import.meta.url));
    if (r.ok) {
      let b = await r.arrayBuffer();
      const u = new Uint8Array(b);
      if (u[0] === 0x1f && u[1] === 0x8b)
        b = await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      STORED = b;
    }
  } catch (e) {
    STORED = null;
  }
}

export function wearJob(job) {
  if (!WEAR.on || !STORED) return job;
  try {
    const { M, S, A } = job,
      nv = M.nv,
      hd = new Uint32Array(STORED, 0, 4);
    if (hd[0] !== nv || hd[1] !== sign(M.P) || STORED.byteLength < 16 + nv * STRIDE) return job;
    //
    const B = new Uint8Array(STORED, 16, nv * STRIDE).slice(),
      I = new Int8Array(B.buffer);
    for (let c = 0; c < STRIDE; c++) for (let v = c * nv + 1, e = (c + 1) * nv; v < e; v++) B[v] = B[v] + B[v - 1];
    //
    const own = new Int32Array(nv).fill(-1),
      bd = new Float32Array(nv).fill(1),
      Q = M.quad;
    for (const C of S.charts)
      for (let i = C.v0; i < C.v1; i++) {
        const v = S.src[i];
        if (own[v] < 0) own[v] = C.id;
        else if (own[v] !== C.id) bd[v] = 0;
      }
    const st = M.h,
      go = (a, b) => {
        if (bd[a] + st < bd[b]) bd[b] = bd[a] + st;
        else if (bd[b] + st < bd[a]) bd[a] = bd[b] + st;
      };
    for (let s = 0; s < 3; s++) {
      for (let q = 0; q < Q.length; q += 4) {
        go(Q[q], Q[q + 1]);
        go(Q[q + 1], Q[q + 2]);
        go(Q[q + 2], Q[q + 3]);
        go(Q[q + 3], Q[q]);
      }
      for (let q = Q.length - 4; q >= 0; q -= 4) {
        go(Q[q], Q[q + 3]);
        go(Q[q + 3], Q[q + 2]);
        go(Q[q + 2], Q[q + 1]);
        go(Q[q + 1], Q[q]);
      }
    }
    const n = S.n,
      D = new Float32Array(n * 3),
      N = new Float32Array(n * 3),
      F = new Float32Array(n * 2),
      ko = OFF / 127,
      ch = [0, 1, 2, 4];
    const fr = new Float32Array(nv),
      wkV = new Float32Array(nv);
    for (let v = 0; v < nv; v++) {
      const x = M.P[v * 3],
        y = M.P[v * 3 + 1],
        z = M.P[v * 3 + 2];
      fr[v] = freshAt(x, y, z) * (1 - CW.fresh);
      wkV[v] = mix(mix(CW.lo, CW.hi, ss(-0.3, 0.4, f3(x * CW.scale, y * CW.scale * 0.83, z * CW.scale))), 0, fr[v]);
    }
    const Z = new Float32Array(n),
      ZC = new Float32Array(S.charts.length),
      ZG = new Map();
    for (let i = 0; i < n; i++) {
      const v = S.src[i],
        wk = wkV[v],
        f = (Z[i] = fr[v]);
      for (let c = 0; c < 3; c++) {
        D[i * 3 + c] = I[c * nv + v] * ko * wk;
        N[i * 3 + c] = mix(S.nrm[i * 3 + c], I[(3 + c) * nv + v] / 127, wk);
      }
      F[i * 2] = (I[6 * nv + v] * HOL) / 127;
      F[i * 2 + 1] = bd[v];
      for (let c = 0; c < 4; c++) {
        const o = i * 8 + ch[c],
          x = B[(7 + c) * nv + v] / 255;
        A.raw[o] = mix(x * x, A.raw[o], 0.3 + 0.7 * f);
      }
      A.lit[i * 4] = Math.round(mix(B[11 * nv + v], A.lit[i * 4], 0.4 + 0.6 * f));
      A.lit[i * 4 + 1] = Math.round(mix(B[12 * nv + v], A.lit[i * 4 + 1], 0.4 + 0.6 * f));
      A.col[i * 4 + 3] = Math.round(mix(B[13 * nv + v], A.col[i * 4 + 3], 0.3 + 0.7 * f));
    }
    for (const C of S.charts) {
      let s = 0;
      for (let i = C.v0; i < C.v1; i++) s += Z[i];
      ZC[C.id] = s / Math.max(1, C.v1 - C.v0);
      const g = ZG.get(C.gid) || [0, 0];
      g[0] += s;
      g[1] += C.v1 - C.v0;
      ZG.set(C.gid, g);
    }
    job.S.wear = { W: WEAR, D, N: unit(N), F, Z, ZC, ZG };
  } catch (e) {
    job.S.wear = null;
  }
  return job;
}

//
export function wearCast(cast, S) {
  if (!S.wear) return cast;
  const k = S.wear.W.own,
    keys = ['wear', 'tone', 'warm', 'grain', 'lich', 'rust', 'wet'],
    mean = {};
  for (const q of keys) {
    let s = 0;
    for (const F of cast.values()) s += F[q];
    mean[q] = s / (cast.size || 1);
  }
  mean.wear += 0.06;
  mean.grain += 0.1;
  for (const [id, F] of cast) {
    const g = S.wear.ZG.get(id),
      kk = mix(k, 1, g ? g[0] / g[1] : 0);
    for (const q of keys) F[q] = mix(mean[q], F[q], kk);
  }
  return cast;
}

//
export function wearBase(C, X, G, NA, mask, filled) {
  const { S, UV, PAD } = X,
    R = S.wear;
  if (!R) return null;
  const w = C.w,
    h = C.h,
    tx = C.tx,
    N = w * h,
    out = S.out;
  const A = new Float32Array(N * 6),
    done = new Uint8Array(N);
  const val = (i, c) => (c < 3 ? R.N[i * 3 + c] : c < 5 ? R.F[i * 2 + c - 3] : R.Z[i]);
  const va = new Float32Array(18);
  const tri = (i0, i1, i2) => {
    const ax = (UV[i0 * 2] - C.a0) / tx + PAD,
      ay = (UV[i0 * 2 + 1] - C.b0) / tx + PAD,
      bx = (UV[i1 * 2] - C.a0) / tx + PAD,
      by = (UV[i1 * 2 + 1] - C.b0) / tx + PAD,
      cx = (UV[i2 * 2] - C.a0) / tx + PAD,
      cy = (UV[i2 * 2 + 1] - C.b0) / tx + PAD;
    for (let c = 0; c < 6; c++) {
      va[c] = val(i0, c);
      va[6 + c] = val(i1, c);
      va[12 + c] = val(i2, c);
    }
    for (let k = 0; k < 3; k++) {
      const px = Math.round(k === 0 ? ax : k === 1 ? bx : cx),
        py = Math.round(k === 0 ? ay : k === 1 ? by : cy),
        t = py * w + px;
      if (t >= 0 && t < N && !done[t]) {
        done[t] = 1;
        for (let c = 0; c < 6; c++) A[t * 6 + c] = va[k * 6 + c];
      }
    }
    const ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(ar) < 1e-8) return;
    const ia = 1 / ar;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
      x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))),
      y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
      y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const w1 = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) * ia,
          w2 = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) * ia,
          w0 = 1 - w1 - w2;
        if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
        const t = y * w + x;
        done[t] = 2;
        for (let c = 0; c < 6; c++) A[t * 6 + c] = va[c] * w0 + va[6 + c] * w1 + va[12 + c] * w2;
      }
  };
  for (const q of C.quads) {
    const a = out[q * 4],
      b = out[q * 4 + 1],
      c = out[q * 4 + 2],
      d = out[q * 4 + 3];
    tri(a, b, c);
    tri(a, c, d);
  }
  //
  let front = [];
  for (let t = 0; t < N; t++)
    if (done[t] && (!done[t - 1] || !done[t + 1] || !done[t - w] || !done[t + w])) front.push(t);
  while (front.length) {
    const nf = [];
    for (const t of front) {
      const x = t % w;
      for (let k = 0; k < 4; k++) {
        const s = k === 0 ? (x > 0 ? t - 1 : -1) : k === 1 ? (x < w - 1 ? t + 1 : -1) : k === 2 ? t - w : t + w;
        if (s < 0 || s >= N || done[s]) continue;
        done[s] = 3;
        for (let c = 0; c < 6; c++) A[s * 6 + c] = A[t * 6 + c];
        nf.push(s);
      }
    }
    front = nf;
  }
  const hol = new Float32Array(N),
    bd = new Float32Array(N),
    zf = new Float32Array(N),
    fn = C.F.n;
  for (let t = 0; t < N; t++) {
    let x = A[t * 6],
      y = A[t * 6 + 1],
      z = A[t * 6 + 2];
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l < 1e-6) {
      x = fn[0];
      y = fn[1];
      z = fn[2];
    } else {
      x /= l;
      y /= l;
      z /= l;
    }
    const q = t * NA,
      f = (zf[t] = A[t * 6 + 5]);
    if (f > 0) {
      x = mix(x, G[q + 3], f);
      y = mix(y, G[q + 4], f);
      z = mix(z, G[q + 5], f);
      const m = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      x *= m;
      y *= m;
      z *= m;
    }
    G[q + 3] = x;
    G[q + 4] = y;
    G[q + 5] = z;
    hol[t] = A[t * 6 + 3];
    bd[t] = A[t * 6 + 4];
  }
  return { W: R.W, hol, bd, G, NA, zf, zc: R.ZC[C.id] };
}

//
//
export function wearRelief(Fc, tint, C, K, seed) {
  if (!K || C.hid) return;
  const zf = K.zf;
  let any = false,
    all = true;
  for (let k = 0; k < zf.length; k++) {
    if (zf[k] > 0.01) any = true;
    if (zf[k] < 0.95) all = false;
  }
  if (!any) return wearRelief0(Fc, tint, C, K, seed);
  if (all) return;
  const L = [Fc.hgt, Fc.wv, Fc.age, Fc.tone, Fc.crack, Fc.jd, Fc.rough, tint].filter(Boolean),
    keep = L.map((a) => a.slice());
  wearRelief0(Fc, tint, C, K, seed);
  L.forEach((a, i) => {
    const b = keep[i];
    for (let k = 0; k < zf.length; k++) if (zf[k] > 0) a[k] = mix(a[k], b[k], Math.min(1, zf[k] * 1.03));
  });
}
function wearRelief0(Fc, tint, C, K, seed) {
  const { W, bd } = K,
    { w, h, t } = Fc,
    N = w * h,
    ph = (seed % 997) * 0.731;
  const st = Math.max(3, Math.round(0.16 / t));
  const wx = coarse(
    w,
    h,
    st,
    (i, j) => ((gn(i * t * 0.55 + ph, j * t * 0.45) * 1.0 + gn(i * t * 1.7 + ph, j * t * 1.5 + 9) * 0.35) * W.warp) / t,
  );
  const wy = coarse(
    w,
    h,
    st,
    (i, j) =>
      ((gn(i * t * 0.5 + ph + 40, j * t * 0.6 + 17) * 1.0 + gn(i * t * 1.6 + ph, j * t * 1.8 + 31) * 0.35) * W.warp) /
      t,
  );
  //
  const live = coarse(w, h, st, (i, j) =>
    ss(-0.45, 0.35, gn(i * t * 0.4 + ph + 70, j * t * 0.33 + 5) + 0.4 * gn(i * t * 1.1 + ph, j * t * 0.9 + 60)),
  );
  const wv = Fc.wv;
  const src = new Float32Array(N);
  for (let k = 0; k < N; k++) src[k] = Fc.hgt[k] - (wv ? wv[k] : 0);
  const warp = (A, near) => {
    const O = new Float32Array(N);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i,
          fx = Math.min(w - 1.001, Math.max(0, i + wx[k])),
          fy = Math.min(h - 1.001, Math.max(0, j + wy[k])),
          a = fx | 0,
          b = fy | 0,
          q = b * w + a;
        if (near) {
          O[k] = A[q];
          continue;
        }
        const u = fx - a,
          v = fy - b;
        O[k] = (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + w] * (1 - u) + A[q + w + 1] * u) * v;
      }
    return O;
  };
  const H0 = warp(src),
    r = Math.max(1, W.round / t);
  const H1 = blur(H0, w, h, r, 2),
    H2 = blur(H1, w, h, r * 2.8, 2),
    H3 = blur(H2, w, h, Math.max(3, 0.6 / t), 1);
  //
  const mag = new Float32Array(N);
  for (let k = 0; k < N; k++) mag[k] = Math.abs(H1[k] - H3[k]);
  const big = blur(mag, w, h, Math.max(2, 0.15 / t), 1);
  const age = blur(warp(Fc.age, 1), w, h, r * 1.5, 1),
    tone = blur(warp(Fc.tone, 1), w, h, r * 1.5, 1),
    cr = warp(Fc.crack),
    jd = warp(Fc.jd, 1),
    ro = blur(warp(Fc.rough, 1), w, h, r, 1);
  const g = W.grit * (C.s.ground ? 0.5 : 1);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        x = i * t + ph,
        y = j * t,
        L = live[k];
      //
      const e = H0[k] - H1[k],
        B = ss(0.012, 0.045, big[k]);
      let z = H1[k] + e * (e > 0 ? crownK(0.25, 0.55) : crownK(0.6, 0.85)) * (crownK(0.5, 0.6) + crownK(0.5, 0.4) * B);
      z = mix(H2[k], z, (crownK(0.45, 0.65) + crownK(0.55, 0.35) * L) * (crownK(0.6, 0.75) + crownK(0.4, 0.25) * B));
      z = (H3[k] + (z - H3[k]) * mix(0.85, 1.4, B)) * W.keep;
      //
      const p1 = tg(x * 1.3, y * 1.0),
        p2 = tg(x * 3.1 + 11, y * 2.7),
        p3 = tg(x * 7.3 + 3, y * 6.9 + 5),
        p4 = tg(x * 15 + 21, y * 14);
      const pit = Math.max(0, tg(x * 4.1 + 50, y * 4.3) - 0.25);
      const gr = (p1 * 0.03 + p2 * 0.014 + p3 * 0.0045 + p4 * 0.002 - pit * 0.03) * g * (0.55 + 0.9 * ro[k]);
      const ease = 0.25 + 0.75 * ss(0, W.seam, bd[k]);
      const fine = (wv ? wv[k] * 0.8 : 0) + gr * 0.5;
      Fc.hgt[k] = (z + gr * 0.5) * ease + fine;
      if (wv) wv[k] = fine;
      Fc.age[k] = Math.max(0.3, age[k] * 0.8 + 0.17);
      Fc.tone[k] = tone[k] * 0.7;
      Fc.crack[k] = cr[k] * W.crack * L * ease;
      Fc.jd[k] = jd[k] + (1 - L) * 0.5;
      Fc.rough[k] = 0.35 + 0.6 * ro[k];
      tint[k] = 1 + (tint[k] - 1) * 0.8;
    }
  if (!C.s.ground && !C.hid && t < 0.07) joints(Fc, C, K, seed);
}

//
function joints(Fc, C, K, seed) {
  const { w, h, t, hgt, crack, jd } = Fc,
    { W, bd } = K,
    R = rng(seed * 13 + 5),
    rr = (a, b) => a + (b - a) * R();
  const Wm = w * t,
    Hm = h * t,
    top = C.F.n[1] > 0.7;
  const n = Math.floor((C.area / 5) * W.joints + R());
  for (let m = 0; m < Math.min(n, 24); m++) {
    let ox = 0,
      oy = 0,
      ok = false;
    for (let i = 0; i < 10 && !ok; i++) {
      ox = R() * Wm;
      oy = R() * Hm;
      ok = bd[((oy / t) | 0) * w + ((ox / t) | 0)] > 0.5;
    }
    if (!ok) continue;
    const steep = R() < 0.65,
      a = top ? R() * 3.14 : (steep ? 1.57 : 0.15) + (R() - 0.5) * 0.7;
    const dx = Math.cos(a),
      dy = Math.sin(a),
      len = Math.min(Math.max(Wm, Hm), rr(1.2, steep ? 5 : 3.2));
    const dep = rr(0.02, 0.055) * Math.min(1.2, 0.5 + len * 0.25),
      wd = rr(0.1, 0.24),
      step = (R() < 0.75 ? rr(0.5, 1.1) : 0) * dep * (R() < 0.5 ? 1 : -1);
    const ph = R() * 100,
      wander = rr(0.06, 0.16) * Math.min(1.5, len / 2),
      tail = rr(0.5, 1.2);
    const ext = Math.max(wd * 3, step ? tail : 0) + wander * 1.6;
    const tn = Math.ceil(len / t) + 2,
      O = new Float32Array(tn),
      A = new Float32Array(tn);
    for (let q = 0; q < tn; q++) {
      const s = q * t;
      O[q] = wander * (gn(s * 0.45 + ph, ph) * 1.3 + gn(s * 1.8 + ph, 7.1) * 0.3 + gn(s * 6 + ph, 3.3) * 0.12);
      A[q] = ss(0, 0.3, Math.min(s, len - s) / len) * (0.35 + 0.65 * ss(-0.4, 0.3, gn(s * 0.9 + ph, 21)));
    }
    const ex = (Math.abs(dx) * len) / 2 + Math.abs(dy) * ext,
      ey = (Math.abs(dy) * len) / 2 + Math.abs(dx) * ext;
    const i0 = Math.max(0, ((ox - ex) / t) | 0),
      i1 = Math.min(w - 1, ((ox + ex) / t) | 0),
      j0 = Math.max(0, ((oy - ey) / t) | 0),
      j1 = Math.min(h - 1, ((oy + ey) / t) | 0);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = i * t - ox,
          py = j * t - oy,
          s = px * dx + py * dy + len / 2;
        if (s <= 0 || s >= len) continue;
        const q = (s / t) | 0,
          u = -px * dy + py * dx - O[q];
        if (u > ext || u < -ext) continue;
        const k = j * w + i,
          e = A[q] * ss(0, W.seam * 1.5, bd[k]);
        if (e <= 0) continue;
        const ww = wd * (0.5 + 0.7 * A[q]),
          x = Math.abs(u) / ww;
        //
        let z = dep * (0.6 * Math.exp(-x * x * 1.5) + 0.45 * Math.max(0, 1 - x * 4));
        if (step) {
          const v = u * Math.sign(step);
          z += Math.abs(step) * ss(-ww * 0.3, ww * 0.8, v) * (1 - ss(0, tail, v));
        }
        hgt[k] -= z * e;
        const c = Math.max(0, 1 - Math.abs(u) / Math.max(t, ww * 0.15)) * e * 0.8;
        if (c > crack[k]) crack[k] = c;
        const rel = Math.abs(u) / 0.8;
        if (e > 0.3 && rel < jd[k]) jd[k] = rel;
      }
  }
}

//
export function wearSoil(Fc, D, C, K, live, E) {
  if (!K) return;
  const { W, hol, G, NA } = K,
    { w, h, t } = Fc,
    N = w * h,
    alb = D.alb;
  if (E) for (let k = 0; k < N; k++) E.grain[k] = mix(0.3 + 0.65 * E.grain[k], E.grain[k], K.zf[k]);
  if (C.s.ground || C.hid) return;
  const hb = blur(Fc.hgt, w, h, Math.max(2, 0.4 / t), 1);
  const st = Math.max(2, Math.round(0.15 / t));
  const drift = coarse(w, h, st, (i, j) => {
    const q = (Math.min(h - 1, j) * w + Math.min(w - 1, i)) * NA;
    return f3(G[q] * 0.5 + 40, G[q + 1] * 0.4, G[q + 2] * 0.5);
  });
  const dry = coarse(w, h, st, (i, j) => {
    const q = (Math.min(h - 1, j) * w + Math.min(w - 1, i)) * NA;
    return sat(0.5 + 1.2 * n3(G[q] * 0.7, G[q + 1] * 0.7 + 30, G[q + 2] * 0.7));
  });
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (!live[k]) continue;
      const q = k * NA,
        up = G[q + 4];
      const a = G[q] * 0.8 - G[q + 2] * 0.6 + (G[q] * 0.6 + G[q + 2] * 0.8) * 0.5,
        b = G[q + 1] + G[q + 2] * 0.4;
      const hollow = ss(0.1, 0.7, hol[k]) + ss(0.9, 0.1, G[q + 13]) * 0.5;
      const ledge = ss(0.4, 0.8, up);
      const low = ss(0.005, 0.04, hb[k] - Fc.hgt[k]);
      const v0 = (ledge * 0.7 + hollow * (0.3 + 0.6 * ss(0.0, 0.5, up)) + low * 0.3) * W.soil + drift[k] * 0.8;
      if (v0 < 0.0) continue;
      const n1 = tg(a * 2.3, b * 2.1),
        n2 = tg(a * 7.1 + 9, b * 6.7),
        n3_ = tg(a * 16 + 3, b * 15);
      const v = v0 + n1 * 0.3 + n2 * 0.2 + n3_ * 0.1;
      const m = ss(0.6, 0.85, v) * 0.8 * (1 - 0.8 * K.zf[k]);
      if (m <= 0) continue;
      const s = 0.75 + 0.5 * (n2 + 0.5) * 0.8 + n3_ * 0.35,
        d = dry[k];
      const r = mix(0.055, 0.105, d) * s,
        g = mix(0.058, 0.09, d) * s,
        bl = mix(0.03, 0.055, d) * s;
      alb[k * 3] = mix(alb[k * 3], r, m);
      alb[k * 3 + 1] = mix(alb[k * 3 + 1], g, m);
      alb[k * 3 + 2] = mix(alb[k * 3 + 2], bl, m);
    }
}

//
export function wearMove(g) {
  const R = g.S.wear;
  if (!R) return;
  const { S, K } = g,
    P = new Float32Array(S.pos.length),
    P2 = new Float32Array(S.pos.length);
  for (let i = 0; i < P.length; i++) {
    P[i] = S.pos[i] + R.D[i];
    P2[i] = K.pos[i] + R.D[i];
  }
  g.S = { ...S, pos: P, nrm: R.N };
  g.piece = { ...g.piece, pos: P2, nrm: R.N };
}

//
export function wearFinish(set, g) {
  const R = g.S.wear;
  if (!R) return set;
  const P = set.pieces[0];
  if (g.worn) P.nrm = unit(g.worn);
  set.look = {
    ...set.look,
    v: 12,
    form: 0.3,
    crisp: 0.35,
    clarity: 0.32,
    relief: 0.2,
    rake: 0.22,
    contact: 0.22,
    cleft: 0.35,
  };
  return set;
}

//
export function wearChart(C, S, sun) {
  if (!S.wear) return;
  const f = S.wear.ZC[C.id],
    k = mix(S.wear.W.own, 1, f);
  C.tk = 1 + (C.tk - 1) * k;
  if (C.mean0 === undefined) C.mean0 = C.mean;
  C.mean = mix(0.165, C.mean0, 0.6 + 0.4 * f);
  if (!C.s.worn) {
    const s = { ...C.s, worn: 1 };
    s.age = mix(0.65, s.age, 0.5 + 0.5 * f);
    s.dmg = mix(0.3, s.dmg !== undefined ? s.dmg : 0.3, 0.6 + 0.4 * f);
    if (s.lift) s.lift = mix(1, s.lift, 0.5 + 0.5 * f);
    if (f < 0.5) s.chr = 0;
    C.s = s;
  }
}
//
export function wearShadow(SH, K) {
  if (!K) return SH;
  for (let k = 0; k < SH.length; k++) SH[k] = mix(1, SH[k], mix(0.85 * ss(0, K.W.seam, K.bd[k]), 1, K.zf[k]));
  return SH;
}
