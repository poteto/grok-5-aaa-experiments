//
import { clamp, sat } from './rutil.js';
import { F32, boxBlur, field, upsample, downsample, sortByHeight, tileAt, ss as sstep } from './grid.js';

//
function fatan(x) {
  const a = x < 0 ? -x : x,
    z = a > 1 ? 1 / a : a;
  let r = z * (0.7853982 - (z - 1) * (0.2447 + 0.0663 * z));
  if (a > 1) r = 1.5707963 - r;
  return x < 0 ? -r : r;
}
import { DI, DJ } from './erode.js';
import { receivers, jitterTable } from './gully.js';
import { SX, SZ, STAN } from './site.js';

const offs = (n) => Int32Array.from(DI, (d, q) => d + DJ[q] * n);

export function gradients(h, n, cell) {
  const gx = F32(n * n),
    gz = F32(n * n),
    sl = F32(n * n),
    f = 0.5 / cell;
  for (let j = 0; j < n; j++) {
    const jm = j > 0 ? -n : 0,
      jp = j < n - 1 ? n : 0;
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        a = (h[k + (i < n - 1 ? 1 : 0)] - h[k - (i > 0 ? 1 : 0)]) * f,
        b = (h[k + jp] - h[k + jm]) * f;
      gx[k] = a;
      gz[k] = b;
      sl[k] = Math.sqrt(a * a + b * b);
    }
  }
  return { gx, gz, sl };
}

//
export function talus(h, n, cell, order, supply, repose = 0.72) {
  const N = n * n,
    off = offs(n),
    flux = F32(N),
    dep = F32(N),
    sh = 31 - Math.clz32(n);
  const sc = Float64Array.from([1, 1, 1, 1, 0.7071, 0.7071, 0.7071, 0.7071], (v) => v / cell);
  for (let s = N - 1; s >= 0; s--) {
    const k = order[s],
      hk = h[k];
    if (hk < 150) break;
    let f = flux[k];
    const sup = supply[k];
    if (f <= 0.02 && sup <= 0) continue;
    const i = k & (n - 1),
      j = k >> sh;
    if (i === 0 || j === 0 || i === n - 1 || j === n - 1) continue;
    let mx = 0,
      m1 = -1,
      d2 = 0,
      m2 = -1;
    for (let q = 0; q < 8; q++) {
      const m = k + off[q],
        d = (hk - h[m]) * sc[q];
      if (d > mx) {
        d2 = mx;
        m2 = m1;
        mx = d;
        m1 = m;
      } else if (d > d2) {
        d2 = d;
        m2 = m;
      }
    }
    if (mx > 0.85) f += sup * Math.min(1.5, (mx - 0.85) * 1.5);
    if (f <= 0.02) continue;
    flux[k] = f;
    let stop = m1 < 0 ? 1 : (repose - mx) / (repose * 0.6);
    stop = stop < 0 ? 0 : stop;
    const put = stop >= 1 ? f : f * (0.04 + 0.5 * stop * stop);
    dep[k] = put;
    f -= put;
    if (f > 0.02 && m1 >= 0) {
      const a = (f * d2 * d2) / (mx * mx + d2 * d2);
      flux[m1] += f - a;
      if (m2 >= 0) flux[m2] += a;
    }
  }
  return { flux, dep };
}

//
export function aprons(h, n, cell, dep, maxT, repose = 0.66) {
  const N = n * n,
    top = boxBlur(dep, n, 1, 1);
  for (let k = 0; k < N; k++) top[k] = h[k] + (top[k] < maxT ? top[k] : maxT);
  const d1 = repose * cell,
    d2 = d1 * 1.4142;
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      let v = top[k],
        t;
      t = top[k - 1] - d1;
      if (t > v) v = t;
      t = top[k - n] - d1;
      if (t > v) v = t;
      t = top[k - n - 1] - d2;
      if (t > v) v = t;
      t = top[k - n + 1] - d2;
      if (t > v) v = t;
      if (v > top[k]) top[k] = v > h[k] + maxT ? h[k] + maxT : v;
    }
  for (let j = n - 2; j > 0; j--)
    for (let i = n - 2; i > 0; i--) {
      const k = j * n + i;
      let v = top[k],
        t;
      t = top[k + 1] - d1;
      if (t > v) v = t;
      t = top[k + n] - d1;
      if (t > v) v = t;
      t = top[k + n + 1] - d2;
      if (t > v) v = t;
      t = top[k + n - 1] - d2;
      if (t > v) v = t;
      if (v > top[k]) top[k] = v > h[k] + maxT ? h[k] + maxT : v;
    }
  for (let k = 0; k < N; k++) top[k] -= h[k];
  return top;
}

//
//
//
export function sunClearance(h, n, cell, outer = null) {
  return { S: F32(n * n), C: F32(n * n) };
}

//
export function skyVis(h, n, cell, gx, gz, NA = 8, maxD = 3000, outer = null) {
  const out = F32(n * n),
    steps = [];
  for (let d = 1; d * cell < maxD; d = d * 1.8 + 0.6) steps.push(d);
  const NS = steps.length,
    P = Math.ceil(steps[NS - 1]) + 1,
    W = n + 2 * P;
  const pad = F32(W * W).fill(-1e5);
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) {
      const x = i - P,
        z = j - P;
      if (x >= 0 && z >= 0 && x < n && z < n) pad[j * W + i] = h[z * n + x];
      else if (outer) pad[j * W + i] = outer(x, z);
    }
  const oo = new Int32Array(NA * NS),
    inv = new Float64Array(NA * NS),
    ca = new Float64Array(NA),
    sa = new Float64Array(NA);
  for (let a = 0; a < NA; a++) {
    const t = ((a + 0.37) / NA) * 6.2831853;
    ca[a] = Math.cos(t);
    sa[a] = Math.sin(t);
    for (let s = 0; s < NS; s++) {
      const q = a * NS + s,
        ox = Math.round(ca[a] * steps[s]),
        oz = Math.round(sa[a] * steps[s]);
      oo[q] = ox + oz * W;
      inv[q] = 1 / (Math.hypot(ox, oz) * cell);
    }
  }
  //
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        c = (j + P) * W + i + P,
        h0 = h[k] + cell * 0.1;
      const ny = 1 / Math.sqrt(gx[k] * gx[k] + gz[k] * gz[k] + 1);
      let vis = 0,
        tot = 0;
      for (let a = 0, q = 0; a < NA; a++) {
        let m = -10;
        for (const e = q + NS; q < e; q++) {
          const t = (pad[c + oo[q]] - h0) * inv[q];
          if (t > m) m = t;
        }
        const an = -(gx[k] * ca[a] + gz[k] * sa[a]) * ny,
          tt = -an / ny;
        const top = an * 0.785398 + ny * 0.5,
          c0 = 1 / (1 + tt * tt);
        const f0 = top - (an * (fatan(tt) * 0.5 + tt * c0 * 0.5) + ny * tt * tt * c0 * 0.5);
        tot += f0;
        if (m <= tt) vis += f0;
        else {
          const c1 = 1 / (1 + m * m);
          vis += top - (an * (fatan(m) * 0.5 + m * c1 * 0.5) + ny * m * m * c1 * 0.5);
        }
      }
      const v = vis / (tot > 1e-4 ? tot : 1e-4);
      out[k] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
  return out;
}

//
export function windShelter(h, n, cell, wx, wz, dmax = 120, minH = -1e9) {
  const out = F32(n * n),
    a0 = Math.atan2(-wz, -wx),
    R = 3,
    S = 4;
  const ox = new Int32Array(R * S),
    oz = new Int32Array(R * S),
    inv = new Float64Array(R * S);
  for (let r = 0; r < R; r++)
    for (let s = 0; s < S; s++) {
      const a = a0 + (r - 1) * 0.45,
        d = Math.max(1, ((dmax / cell) * (s + 1)) / S),
        q = r * S + s;
      ox[q] = Math.round(Math.cos(a) * d);
      oz[q] = Math.round(Math.sin(a) * d);
      inv[q] = 1 / (Math.hypot(ox[q], oz[q]) * cell);
      ox[q] += oz[q] * n;
    }
  const B = Math.ceil(dmax / cell) + 1;
  for (let j = B; j < n - B; j++)
    for (let i = B; i < n - B; i++) {
      const k = j * n + i,
        hk = h[k];
      if (hk < minH) continue;
      let acc = 0;
      for (let r = 0; r < R; r++) {
        let m = -5;
        for (let q = r * S; q < r * S + S; q++) {
          const t = (h[k + ox[q]] - hk) * inv[q];
          if (t > m) m = t;
        }
        acc += fatan(m);
      }
      out[k] = (acc / R) * 57.3;
    }
  return out;
}

export const SNOWLINE = 1200;

//
//
//
export function snowField(G) {
  const { h, n, cell, gx, gz, sl, cav, cavB, sx, off, glac, cir, tile, x0, order, outer, coul } = G;
  const N = n * n,
    m = n / 2,
    M = m * m,
    P = F32(N).fill(-4);
  const slS = boxBlur(downsample(sl, n, 2), m, 1, 1),
    h2 = downsample(h, n, 2);
  const gx2 = boxBlur(downsample(gx, n, 2), m, 1, 1),
    gz2 = boxBlur(downsample(gz, n, 2), m, 1, 1);
  const nA = field(tile, m, x0, cell * 2, 14, 100, 40, 2),
    nB = field(tile, m, x0, cell * 2, 6, -300, 220, 2),
    sup2 = F32(M);
  const base = F32(M).fill(-1500),
    pn2 = F32(M),
    ex2 = F32(M).fill(-1500);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const q = j * m + i,
        y = h2[q];
      if (y < 400) continue;
      const k = (j * n + i) * 2,
        g = slS[q];
      const insol = (-gx2[q] * 0.25 + 0.62 - gz2[q] * 0.74) / Math.sqrt(g * g + 1); //
      let e = y - (SNOWLINE + off[k] + 220 * (insol - 0.55) + 70 * nA[q]);
      //
      let sp = sat((e + 250) / 450) * clamp(1 + 0.9 * nB[q], 0.1, 2.2);
      const ow = outer[k],
        nb = nB[(q + 91234) & (M - 1)];
      if (ow > 0) {
        //
        e += ow * (110 * (insol - 0.55) - 30 + 130 * nb);
        sp += (sat((e + 250) / 450) * 2.0 * sstep(-0.1, 0.9, nB[q] + 0.7 * nb) - sp) * ow;
        //
        const X = (x0 + i * cell * 2) / 3.2,
          Z = (x0 + j * cell * 2) / 3.2,
          Y = y / 3.2;
        pn2[q] = tileAt(tile, X + 0.6 * Y, Z - 0.8 * Y) + 0.6 * tileAt(tile, 71 + Z - 0.8 * Y, 13 + X + 0.5 * Y);
      }
      const ck = coul ? coul[k] : 0;
      if (ck > 0) sp += (0.4 + 2.2 * sat((e + 400) / 500) - sp) * ck;
      ex2[q] = e;
      sup2[q] = sp;
      const cb = clamp(cavB[k], -1, 1.2),
        gate = sstep(-600, -50, e);
      //
      let b = Math.min(e, 100) * 0.8 + 0.15 * Math.max(0, e - 100) - 210;
      b +=
        gate *
          (210 * sstep(0.15, 0.95, cb) + 320 * cir[k] + 200 * glac[k] * sstep(1.0, 0.6, g) + 200 * sstep(1.1, 0.7, g)) -
        160 * sstep(0.1, 1.0, -cb);
      b += 3 * clamp(sx[q], -25, 30) - 500 * sstep(1.15, 1.9, g);
      if (ow > 0) {
        //
        const pn = pn2[q] * 0.85;
        let o = Math.min(e, 100) * 0.8 + 0.15 * Math.max(0, e - 100) - 270;
        o +=
          gate *
          (280 * sstep(0.0, 0.8, cb) * sstep(-1.4, 0.2, pn + 0.5 * nb) +
            340 * cir[k] +
            200 * glac[k] * sstep(1.2, 0.7, g) +
            220 * sstep(1.35, 0.8, g));
        o += gate * 300 * sstep(0.3, 1.3, pn + 0.4 * nb + 0.5 * cb) * sstep(1.8, 1.1, g);
        o += 130 * pn * gate - 160 * sstep(0.1, 1.0, -cb) + 2 * clamp(sx[q], -25, 30) - 600 * sstep(1.25, 1.9, g);
        b += (o - b) * ow;
      }
      if (ck > 0) b += ck * (300 * sstep(0.3, 1.0, cb) - 150 + 200 * cir[k]);
      base[q] = b;
    }
  const ex = upsample(ex2, m, 2, false),
    S = upsample(slS, m, 2, false);
  const C = couloirs(h, n, order, ex, upsample(sup2, m, 2, false), S, cav, cavB, outer, pn2);
  snowFine(P, h, cav, C, upsample(base, m, 2, false), ex, outer);
  return P;
}

//
//
function couloirs(h, n, order, ex, sup, slS, cav, cavB, outer, pn) {
  const N = n * n,
    sh = 31 - Math.clz32(n),
    F = F32(N),
    C = F32(N).fill(-3),
    rc = new Float64Array(4),
    jit = jitterTable(7, 0.1);
  const lw = F32(512);
  for (let a = 0; a < 512; a++) lw[a] = 1.15 * Math.log2((a * 2 + 1) / 20);
  for (let s = N - 1; s >= 0; s--) {
    const k = order[s];
    if (h[k] < 550) break;
    const e = ex[k];
    let f = F[k] + sup[k];
    if (f < 0.5) continue;
    const i = k & (n - 1),
      j = k >> sh;
    if (i < 1 || j < 1 || i > n - 2 || j > n - 2) continue;
    const g = slS[k],
      ease = sstep(1.05, 0.6, g),
      melt = sstep(-250, -650, e);
    if (f > 8) {
      let w =
        lw[f < 1022 ? (f * 0.5) | 0 : 511] * (0.6 + 0.4 * sstep(2.0, 1.1, g)) + 1.3 * ease * sstep(8, 50, f) - 3 * melt;
      const ow = outer[k];
      if (ow > 0) {
        //
        const hold = Math.max(sstep(0.4, 1.2, cav[k]) * sstep(0.1, 0.6, cavB[k]), sstep(0.35, 0.9, cavB[k]), ease);
        w +=
          ow *
          (4 * hold -
            2.9 +
            1.2 * ease +
            1.8 * pn[((j >> 1) << (sh - 1)) + (i >> 1)] -
            2.2 * (1 - sstep(25, 100, f)) * (1 - ease));
      }
      const wm = 3.2 + 1.3 * ow;
      C[k] = w > wm ? wm : w < -3 ? -3 : w;
    }
    f *= 1 - (0.004 + 0.018 * outer[k] + 0.12 * ease + 0.2 * melt);
    receivers(h, k, n, rc, jit);
    if (rc[0] < 0) continue;
    const w1 = rc[2] * rc[2] * rc[2],
      w2 = rc[3] * rc[3] * rc[3],
      a = f * (w2 / (w1 + w2)) * (0.4 + 0.6 * ease);
    F[rc[0]] += f - a;
    if (rc[1] >= 0) F[rc[1]] += a;
  }
  //
  for (let j = 1; j < n - 1; j++)
    for (let k = j * n + 1, e = j * n + n - 1; k < e; k++) {
      const a = C[k - 1],
        b = C[k - n],
        c = C[k - n - 1],
        d = C[k - n + 1];
      let t = a > b ? a : b;
      const u = (c > d ? c : d) - 0.33;
      if (u > t) t = u;
      if (t - 0.8 <= C[k]) continue;
      t -= cav[k] < 0 ? 0.8 * (1 - cav[k]) : 0.8;
      if (t > C[k]) C[k] = t;
    }
  for (let j = n - 2; j > 0; j--)
    for (let k = j * n + n - 2, e = j * n; k > e; k--) {
      const a = C[k + 1],
        b = C[k + n],
        c = C[k + n + 1],
        d = C[k + n - 1];
      let t = a > b ? a : b;
      const u = (c > d ? c : d) - 0.33;
      if (u > t) t = u;
      if (t - 0.8 <= C[k]) continue;
      t -= cav[k] < 0 ? 0.8 * (1 - cav[k]) : 0.8;
      if (t > C[k]) C[k] = t;
    }
  return boxBlur(C, n, 1, 1);
}

function snowFine(P, h, cav, C, base, ex, outer) {
  for (let k = 0; k < h.length; k++) {
    if (h[k] < 550) continue;
    const c = cav[k] * (1 - 0.7 * outer[k]);
    let v = base[k];
    if (c > 0.2) v += 120 * sstep(-600, -50, ex[k]) * sstep(0.2, 1.0, c);
    else if (c < 0) v -= 300 * sstep(0.05, 0.7, -c);
    v /= 200;
    const w = C[k] * 0.8 + 0.3;
    P[k] = w > v ? w : v;
  }
}
