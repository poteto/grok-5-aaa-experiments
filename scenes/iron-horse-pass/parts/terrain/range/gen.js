//
//
//
//
//
//
//
import { clamp, sat, mix, sstep } from './rutil.js';
import { trackPos, TRACK_S_MIN, TRACK_S_MAX, riverCenterX } from './frame.js';
import { F32, boxBlur, upsample, downsample, noiseTile, tileAt, sortByHeight, field, window, ss } from './grid.js';
import { incise, flowMFD, refine, carve, dissect } from './erode.js';
import { coarseLandform, innerSides, smin } from './landform.js';
import { sunCeil, lineField } from './site.js';
import { gradients, talus, aprons, sunClearance, skyVis, windShelter, snowField } from './surface.js';
import { makeDetail } from './detail.js';
import { tin, trimSpikes } from './rock.js';
import { vcut } from './gully.js';
import { SH, SV } from './frame.js';
const CEIL = (Math.tan(11.8 / 57.2958) * SH) / SV;
import { sharpenHigh, highSnow } from './high.js';
import { shapeSlopes } from './slopes.js';
import { outerField, reshape } from './relief.js';
import { HIGH } from './plan.js';
import { applyBaked } from './baked.js';

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

function sample(A, n, fx, fz) {
  const m = n - 1.001;
  fx = fx < 0 ? 0 : fx > m ? m : fx;
  fz = fz < 0 ? 0 : fz > m ? m : fz;
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * n + i;
  const a = A[k] + (A[k + 1] - A[k]) * u,
    b = A[k + n] + (A[k + n + 1] - A[k + n]) * u;
  return a + (b - a) * v;
}

//
const floorRelief = (T, x, z) => 3.2 * tileAt(T, x / 6 + 31, z / 6 + 77) + 1.0 * tileAt(T, x / 1.7 + 200, z / 1.7 + 13);

//
function conform(h, n, x0, cell, T, rail) {
  if (genRange.shape) genRange.shape(h, n, x0, cell);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        v = h[k];
      if (v < -60) continue;
      const x = x0 + i * cell,
        z = x0 + j * cell,
        c = sunCeil(x, z);
      if (v > c - 60) h[k] = mix(v, smin(v, c, 60), ss(300, 900, Math.hypot(x, z)));
    }
}

//
function scarps(h, bluff, n, x0, cell, T, T2, rd) {
  const lo = 256,
    hi = 768,
    m = hi - lo,
    sub = F32(m * m);
  for (let j = 0; j < m; j++) sub.set(h.subarray((lo + j) * n + lo, (lo + j) * n + hi), j * m);
  const sm = boxBlur(sub, m, 3, 1);
  for (let j = 2; j < m - 2; j++)
    for (let i = 2; i < m - 2; i++) {
      const q = j * m + i,
        k = (lo + j) * n + lo + i,
        y = sm[q];
      if (y < 60 || y > 1100 || rd[k] < 150) continue;
      const x = x0 + (lo + i) * cell,
        z = x0 + (lo + j) * cell;
      const zone = tileAt(T, x / 11 + 140, z / 11 - 60);
      if (zone < 0.8) continue;
      const gx = (sm[q + 2] - sm[q - 2]) / (4 * cell),
        gz = (sm[q + 2 * m] - sm[q - 2 * m]) / (4 * cell),
        s = Math.sqrt(gx * gx + gz * gz);
      if (s < 0.35) continue;
      const w =
        ss(0.8, 1.4, zone) *
        ss(0.35, 0.55, s) *
        ss(60, 160, y) *
        (1 - ss(800, 1100, y)) *
        ss(150, 300, rd[k]) *
        ss(0, 40, Math.min(i, j, m - 1 - i, m - 1 - j));
      if (w <= 0) continue;
      const P = 170,
        c = (y + 0.12 * x - 0.08 * z + 40 * tileAt(T2, x / 6, z / 6)) / P,
        f = c - Math.floor(c);
      //
      const u = (f - 0.5) * P,
        half = Math.max(14, s * 22);
      const a = ss(-half, half, u) - ss(-80, 80, u);
      h[k] += 34 * w * a;
      const b = w * (1 - ss(half * 0.8, half * 1.8, Math.abs(u)));
      if (b > bluff[k]) bluff[k] = b;
    }
}

function railPts() {
  const p = [];
  for (let s = TRACK_S_MIN; s < TRACK_S_MAX; s += 40) p.push([...trackPos(s), 0]);
  p.push([...trackPos(TRACK_S_MAX), 0]);
  return p;
}

//
function restore(h, h0, n, r, amt) {
  const e = F32(n * n);
  for (let k = 0; k < e.length; k++) e[k] = h0[k] - h[k];
  const b = upsample(boxBlur(downsample(e, n, 4), n / 4, Math.max(1, r >> 2), 2), n / 4, 4, false);
  for (let k = 0; k < e.length; k++) h[k] += b[k] * amt;
}

//
function restoreRidges(h, h0, n, A, ca, r, amt) {
  const e = F32(n * n),
    w = F32(n * n);
  for (let k = 0; k < e.length; k++)
    if (A[k] <= 2.5 * ca) {
      e[k] = h0[k] - h[k];
      w[k] = 1;
    }
  const m = n / 4,
    eb = boxBlur(downsample(e, n, 4), m, r >> 2, 2),
    wb = boxBlur(downsample(w, n, 4), m, r >> 2, 2);
  for (let k = 0; k < eb.length; k++) eb[k] = wb[k] > 0.01 ? (amt * eb[k]) / wb[k] : 0;
  const b = upsample(eb, m, 4, false);
  for (let k = 0; k < e.length; k++) h[k] += b[k];
}

//
export function rangeDetail(seed = 1) {
  seed = (Number(seed) || 1) | 0;
  return makeDetail(seed, noiseTile(seed + 11, 512, 4, 6, 0.55), noiseTile(seed + 12, 512, 8, 5, 0.6));
}
export function genRange(seed = 1, withDetail = true) {
  seed = (Number(seed) || 1) | 0;
  const T0 = performance.now(),
    timing = {};
  let tl = T0;
  const lap = (s) => {
    const t = performance.now();
    timing[s] = Math.round(t - tl);
    tl = t;
  };
  const L = coarseLandform(seed);
  lap('coarse');
  const tile = noiseTile(seed + 11, 512, 4, 6, 0.55),
    tile2 = noiseTile(seed + 12, 512, 8, 5, 0.6);
  //
  let n = 512,
    cell = 32;
  const x0 = -8192;
  let h = upsample(L.h, 256, 2);
  const early5 = Float32Array.from(h);
  //
  const cap5 = upsample(L.cap, 256, 2, false),
    base5 = upsample(L.base, 256, 2, false),
    hiW = F32(n * n);
  const out5 = outerField(n, x0, cell),
    RS = reshape(HIGH, seed, L.MS, L.MS.warp, cap5, base5, out5);
  let late5;
  for (let k = 0; k < n * n; k++) {
    const sk = Math.min(L.MS.H[k], cap5[k] + 0.25 * Math.max(0, cap5[k] - base5[k]));
    const w = (hiW[k] = ss(650, 1150, Math.max(sk, h[k])));
    if (w > 0) h[k] = Math.max(base5[k], mix(Math.max(h[k], Math.min(sk, 900)), sk, w));
  }
  let lift5 = null;
  if (genRange.early) lift5 = genRange.early(h, early5, hiW, n, x0, cell);
  const hard5 = upsample(L.F.hard, 256, 2, false),
    glac5 = upsample(L.F.glac, 256, 2, false);
  const fa = field(tile, n, x0, cell, 9, 0, 0, 2),
    fb = field(tile, n, x0, cell, 6, 300, 0, 2),
    fc = field(tile2, n, x0, cell, 5, 0, 0, 2);
  const mask5 = F32(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        x = x0 + i * cell,
        z = x0 + j * cell;
      const a = sstep(80, 900, h[k]);
      h[k] += (a * (18 * fa[k] + 6 * fc[k]) + 4 * fa[k]) * (1 - 0.8 * hiW[k]) * (lift5 ? 1 - 0.5 * lift5[k] : 1);
      //
      hard5[k] = sat(hard5[k] * 0.75 + 0.3 * fb[k] + 0.07 * fc[(k + 31337) & 262143]);
      mask5[k] =
        (0.3 + 0.7 * a) *
        (1 - 0.5 * glac5[k] * sstep(900, 1400, h[k])) *
        sat(0.75 + 0.5 * fa[(k + 7777) & 262143] + 0.2);
    }
  let h0 = Float32Array.from(h);
  const S5 = upsample(L.S, 256, 2, false),
    st5 = F32(n * n);
  //
  for (let k = 0; k < n * n; k++) {
    st5[k] =
      (250 + 600 * hard5[k] + 300 * (1 - mask5[k])) * (1 + 4 * (1 - sstep(400, 1100, h[k]))) * Math.exp(0.9 * fb[k]);
    S5[k] = S5[k] * (0.8 + 0.5 * hard5[k]) + 3 * hiW[k];
    st5[k] *= 1 + 6 * hiW[k];
  }
  if (lift5)
    for (let k = 0; k < n * n; k++)
      if (lift5[k] > 0) {
        S5[k] = Math.max(S5[k], 1.2);
      }
  const net5 = refine(h, n, cell, seed + 7, 2, st5, S5, 120, 7);
  //
  const cw = F32(n * n),
    cs = F32(n * n);
  for (let k = 0; k < n * n; k++) {
    const hiK = ss(600, 1200, h[k]) * (lift5 ? 1 - lift5[k] : 1);
    cw[k] =
      (1 - hiK) * Math.max(sat(0.6 + 0.8 * fb[k]), lift5 ? lift5[k] : 0) +
      0.5 * hiK * ss(0.0, 1.0, fc[k] + 0.5 * fb[k]);
    cs[k] = 0.9 + 0.5 * hard5[k] + 6 * hiK;
    mask5[k] = mix(mask5[k], 1.3 * sat(0.8 + 0.5 * fc[k]), hiK);
  }
  if (lift5) for (let k = 0; k < n * n; k++) cs[k] = Math.max(cs[k], 1.5 * lift5[k]);
  carve(h, n, cell, seed + 9, 2, 0.075, 20, cw, cs, net5);
  if (lift5) for (let k = 0; k < n * n; k++) h[k] -= 25 * lift5[k];
  restore(h, h0, n, 8, 0.85);
  {
    const fe = field(tile2, n, x0, cell, 12, 200, 300, 2),
      fg = field(tile2, n, x0, cell, 7, -100, 150, 1);
    const dw = F32(n * n),
      dK = F32(n * n),
      dS = F32(n * n),
      fl5 = L.attr.flute,
      fc5 = L.attr.face,
      cr5 = L.MS.cir;
    h0 = Float32Array.from(h);
    for (let k = 0; k < n * n; k++) {
      const w = (dw[k] = ss(550, 1000, h[k]) * (1 - cr5[k]) * (lift5 ? 1 - lift5[k] : 1));
      if (w <= 0) continue;
      const amt = sat(fl5[k] + 0.35 * fa[(k + 50001) & 262143] - 0.5 * fc5[k] * ss(0, 1, -fb[(k + 90001) & 262143]));
      h[k] += w * amt * (16 * fe[k] + 4 * fg[k]);
      dK[k] = 0.1 * w * (0.1 + amt) * Math.exp(0.5 * fg[k]);
      dS[k] = clamp(1.7 + 0.6 * fc5[k] + 0.3 * fg[k], 1.3, 2.6);
    }
    dissect(h, n, cell, net5, 4, dK, dS, dw, 4);
    trimSpikes(h, n, cell, 1.3, 500);
    restoreRidges(h, h0, n, net5.A, cell * cell, 8, 1.0);
    //
    //
    const g = early5,
      gw = F32(n * n),
      gc = RS.cir;
    for (let k = 0; k < n * n; k++) {
      dK[k] = 0;
      dw[k] = 0;
      if (out5[k] <= 0) {
        g[k] = h[k];
        continue;
      }
      const sk = RS.H[k],
        w0 = (gw[k] = ss(650, 1150, Math.max(sk, g[k])));
      if (w0 <= 0) {
        g[k] = h[k];
        continue;
      }
      g[k] =
        Math.max(base5[k], mix(Math.max(g[k], Math.min(sk, 900)), sk, w0)) + (22 * fa[k] + 6 * fc[k]) * (1 - 0.8 * w0);
      const w = (dw[k] = ss(550, 1000, g[k]) * (1 - gc[k]));
      if (w <= 0) continue;
      //
      const amt =
        sat(fl5[k] + 0.35 * fa[(k + 50001) & 262143] - 0.5 * fc5[k] * ss(0, 1, -fb[(k + 90001) & 262143])) +
        0.5 * ss(0.3, 1.3, fb[(k + 120007) & 262143]);
      g[k] += w * ((18 + 6 * amt) * fe[k] + 2 * amt * fg[k]);
      dK[k] = 0.25 * w * (0.05 + 1.4 * ss(0.5, 1.3, amt + 0.4 * fg[k]));
      dS[k] = clamp(1.7 + 0.6 * fc5[k] + 0.3 * fg[k], 1.3, 2.6);
    }
    h0 = Float32Array.from(g);
    dissect(g, n, cell, net5, 2, dK, dS, dw, 4);
    trimSpikes(g, n, cell, 1.3, 500);
    restoreRidges(g, h0, n, net5.A, cell * cell, 8, 1.0);
    for (let k = 0; k < n * n; k++) g[k] = mix(h[k], g[k], gw[k]);
    late5 = g;
  }
  lap('level32');
  //
  n = 1024;
  cell = 16;
  const N = n * n;
  h = upsample(h, 512, 2, true);
  const outer = upsample(out5, 512, 2, false),
    late = upsample(late5, 512, 2, true),
    cir2 = upsample(RS.cir, 512, 2, false);
  const hard = upsample(hard5, 512, 2, false);
  const up = (A) => upsample(A, 256, 4, false);
  const tone = up(L.F.tone),
    soff = up(L.F.snow),
    glac = up(L.F.glac);
  const thickLow = F32(N);
  if (lift5) {
    //
    const lw = upsample(boxBlur(lift5, 512, 6, 2), 512, 2, false);
    for (let k = 0; k < N; k++) {
      const w = sat(lw[k] * 3);
      if (w > 0) {
        soff[k] += 900 * w;
        tone[k] = mix(tone[k], 0.2, w);
        thickLow[k] = w;
      }
    }
  }
  const flute = upsample(L.attr.flute, 512, 2, false),
    cir = upsample(L.MS.cir, 512, 2, false),
    face = upsample(L.attr.face, 512, 2, false);
  const z1 = field(tile, n, x0, cell, 8, -200, 90, 4);
  const W2 = F32(N);
  for (let k = 0; k < N; k++) {
    if (h[k] < 450) continue;
    const a = ss(450, 900, h[k]) * (1 - cir[k]) * (1 - thickLow[k]);
    W2[k] = a * (0.25 + 0.75 * sat(flute[k] * 1.1 + 0.4 * z1[k] - 0.6 * face[k] * ss(-0.2, 0.8, -z1[k])));
  }
  const act = (x, z) => {
    const k = (z < 0 ? 0 : z > 1023 ? 1023 : z | 0) * n + (x < 0 ? 0 : x > 1023 ? 1023 : x | 0);
    return h[k] > 450 || late[k] > 450;
  };
  const f1 = tin(n, 240 / cell, 0.5, 1.3, seed + 31, (x, z, R) => 90 * (R() - 0.5), act);
  const f2 = tin(n, 110 / cell, -0.8, 1.2, seed + 32, (x, z, R) => 36 * (R() - 0.5), act);
  const f3 = tin(n, 56 / cell, 0.2, 1.2, seed + 33, (x, z, R) => 16 * (R() - 0.5), act);
  for (let k = 0; k < N; k++)
    if (h[k] > 450)
      h[k] +=
        W2[k] * (f1[k] * 0.8 + f2[k] * 0.6) +
        ss(450, 900, h[k]) * (1 - cir[k]) * (1 - thickLow[k]) * (0.5 + 0.5 * W2[k]) * f3[k];
  h0 = Float32Array.from(h);
  vcut(h, n, cell, W2, 10, 10, 80, 1.05, 450, seed + 2);
  restore(h, h0, n, 12, 0.7);
  for (let k = 0; k < N; k++) if (h[k] > 2500) h[k] = 2500 + 200 * Math.tanh((h[k] - 2500) / 200);
  lap('level16');
  const rp = railPts();
  const railF = lineField(rp, n, x0, x0, cell, 320);
  const bluffF = F32(N);
  if (0) {
    const sides = innerSides(256, -2048, 16, seed, L.nz);
    for (let j = 0; j < 256; j++)
      for (let i = 0; i < 256; i++) {
        const k = (384 + j) * n + 384 + i,
          q = j * 256 + i,
          w = ss(40, 200, railF.d[k]);
        h[k] += sides.add[q] * w;
        bluffF[k] = sides.bluff[q] * w;
      }
  }
  scarps(h, bluffF, n, x0, cell, tile, tile2, railF.d);
  const chute = shapeSlopes(h, bluffF, n, x0, cell, seed + 300, tile, tile2, railF.d, thickLow);
  for (let k = 0; k < N; k++) {
    const o = outer[k];
    if (o <= 0) continue;
    let v = late[k];
    if (v > 450) {
      const a = ss(450, 900, v) * (1 - cir2[k]);
      v += a * (1.15 * (f1[k] + f2[k]) + (0.5 + 0.575 * a) * f3[k]);
    }
    if (v > 2500) v = 2500 + 200 * Math.tanh((v - 2500) / 200);
    const top = v > h[k] ? v : h[k];
    if (top <= 500) continue;
    h[k] += (v - h[k]) * o * ss(500, 900, top);
    if (h[k] > 700) chute[k] *= 1 - o;
  }
  const GW = F32(N);
  for (let k = 0; k < N; k++)
    if (h[k] > 700)
      GW[k] =
        ss(700, 1050, h[k]) *
        (1 - thickLow[k]) *
        (0.55 + 0.45 * sat(0.5 + z1[k])) *
        (1 - 0.6 * sat((face[k] - 0.4) * 3));
  const h1 = Float32Array.from(h),
    gut = sharpenHigh(h, n, cell, GW, cir2, seed);
  restore(h, h1, n, 12, 0.6);
  //
  for (let j = 0; j < n; j++)
    for (let i = n / 2; i < n; i++) {
      const k = j * n + i;
      if (h[k] < 900) continue;
      const x = x0 + i * cell,
        z = x0 + j * cell,
        r = Math.hypot(x, z),
        az = Math.atan2(z, -x) * 57.2958,
        w = ss(-146, -139, az) * (1 - ss(-104, -99, az));
      if (w > 0) {
        const lim = r * CEIL,
          knee = lim * 0.92;
        if (h[k] > knee) h[k] = mix(h[k], knee + (lim - knee) * Math.tanh((h[k] - knee) / (lim - knee)), w);
      }
    }
  lap('inner');
  //
  if (lift5) {
    const b = boxBlur(h, n, 2, 1),
      zn = field(tile, n, x0, cell, 3, 210, 40, 2);
    for (let j = 200; j < 800; j++)
      for (let i = 200; i < 830; i++) {
        const k = j * n + i,
          w = thickLow[k];
        if (w < 0.1) continue;
        const s = Math.hypot(b[k + 1] - b[k - 1], b[k + n] - b[k - n]) / (2 * cell),
          x = (i - 512) * cell,
          z = (j - 512) * cell;
        const per = 190,
          q = (h[k] + 0.15 * x + 0.1 * z + 30 * zn[k]) / per,
          f = q - Math.floor(q);
        const wt = w * ss(0.0, 0.6, zn[k] + 0.4 * z1[k]) * ss(0.4, 0.65, s);
        h[k] += wt * 26 * (ss(0.45, 0.6, f) - f);
        bluffF[k] = Math.max(bluffF[k], wt * ss(0.4, 0.46, f) * (1 - ss(0.6, 0.68, f)) * 1.4);
      }
  }
  //
  //
  const ht = downsample(h, n, 2),
    supply = F32(N / 4),
    fs = field(tile, 512, x0, 32, 12, 90, 0, 2);
  for (let k = 0; k < N / 4; k++)
    if (ht[k] > 300)
      supply[k] =
        3.2 * ss(300, 900, ht[k]) * (lift5 ? 1 - lift5[k] : 1) * sat(0.6 + 0.5 * fs[k]) * (1.2 - 0.6 * hard5[k]);
  const tal = talus(ht, 512, 32, sortByHeight(ht), supply);
  const thick = upsample(aprons(ht, 512, 32, tal.dep, 30), 512, 2, false);
  for (let k = 0; k < N; k++) h[k] += thick[k];
  const BK = genRange.baked;
  if (BK) h.set(BK.h);
  conform(h, n, x0, cell, tile, railF);
  lap('talus');
  //
  const mn = 1024,
    mc = 4,
    mx0 = -2048;
  const m5 = window(h, n, 384, 384, 2, 512, true),
    mh5 = window(hard, n, 384, 384, 2, 512);
  const ga = field(tile, 512, mx0, 8, 3.5, 400, 100, 2),
    gb = field(tile2, 512, mx0, 8, 2, 0, 0, 1);
  const m50 = Float32Array.from(m5),
    mm5 = F32(512 * 512);
  for (let j = 0; j < 512; j++)
    for (let i = 0; i < 512; i++) {
      const k = j * 512 + i,
        x = mx0 + i * 8,
        z = mx0 + j * 8,
        r = Math.sqrt(x * x + z * z);
      const w = sstep(0, 40, Math.min(i, j, 511 - i, 511 - j));
      m5[k] += w * ((0.8 + 4 * sstep(20, 300, m5[k])) * ga[k] + 0.6 * gb[k] * sstep(100, 400, r));
      mm5[k] =
        w * sstep(120, 350, r) * 0.35 * sstep(0.2, 1.4, ga[(k + 40011) & 262143]) * (0.4 + 0.6 * sstep(20, 200, m5[k]));
      if (r > 520) mm5[k] = mix(mm5[k], w * (0.5 + 0.5 * sstep(20, 200, m5[k])), sstep(520, 750, r));
    }
  const m51 = Float32Array.from(m5);
  incise(m5, 512, 8, 2, 0.05, mh5, 300, seed + 3, mm5);
  restore(m5, m51, 512, 8, 0.8);
  //
  const g5 = gradients(m5, 512, 8).sl,
    b5 = window(bluffF, n, 384, 384, 2, 512);
  const act5 = (x, z) => {
    const k = (z < 0 ? 0 : z > 511 ? 511 : z | 0) * 512 + (x < 0 ? 0 : x > 511 ? 511 : x | 0);
    return g5[k] > 0.45 || b5[k] > 0;
  };
  const f5 = tin(512, 5, 0.6, 1.3, seed + 70, (x, z, R) => 9 * (R() - 0.5), act5),
    f6 = tin(512, 2.5, -0.4, 1.2, seed + 71, (x, z, R) => 4 * (R() - 0.5), act5);
  for (let k = 0; k < m5.length; k++)
    m5[k] += (f5[k] + f6[k]) * Math.max(ss(0.6, 1.0, g5[k]), b5[k]) * 0.6 * mm5[k] * ss(100, 300, m50[k]);
  const mFlow5 = flowMFD(m5, 512, 8, sortByHeight(m5), true);
  for (let k = 0; k < m5.length; k++) {
    const r = Math.hypot(mx0 + (k & 511) * 8, mx0 + (k >> 9) * 8),
      lim = 8 + 30 * sstep(520, 750, r);
    m5[k] = clamp(m5[k] - m50[k], -lim, lim);
  }
  const mh = window(h, n, 384, 384, 4, mn, true),
    md = upsample(m5, 512, 2);
  for (let k = 0; k < N; k++) mh[k] += md[k];
  const railM = lineField(rp, 512, mx0, mx0, 8, 320);
  conform(mh, mn, mx0, mc, tile, { d: upsample(railM.d, 512, 2, false), y: upsample(railM.y, 512, 2, false) });
  for (let j = 0; j < mn; j++)
    for (let i = 0; i < mn; i++) {
      const e = Math.min(i, j, mn - 1 - i, mn - 1 - j);
      if (e >= 80) {
        i = mn - 81;
        continue;
      }
      const k = j * mn + i,
        l = sample(h, n, 384 + i / 4, 384 + j / 4);
      mh[k] = l + (mh[k] - l) * ss(0, 80, e);
    }
  lap('midgeo');
  //
  if (genRange.onHeights)
    genRange.onHeights({ far: { nx: n, x0, z0: x0, cell, h }, mid: { nx: mn, x0: mx0, z0: mx0, cell: mc, h: mh } });
  const ord = sortByHeight(h),
    A = flowMFD(h, n, cell, ord, true);
  const far = cover({
    gut,
    lowF: thickLow,
    outer,
    ord,
    chute,
    cir: cir2,
    warm: upsample(L.attr.warm, 512, 2, false),
    flute,
    coul: upsample(L.attr.coul, 512, 2, false),
    face,
    h,
    n,
    cell,
    x0,
    A,
    thick,
    bluff: bluffF,
    tone,
    soff,
    glac,
    tile,
    tile2,
    isMid: false,
  });
  lap('farcover');
  const mid = cover({
    h: mh,
    n: mn,
    cell: mc,
    x0: mx0,
    A: upsample(mFlow5, 512, 2, false),
    Afar: window(A, n, 384, 384, 4, mn),
    lowF: window(thickLow, n, 384, 384, 4, mn),
    chute: window(chute, n, 384, 384, 4, mn),
    thick: window(thick, n, 384, 384, 4, mn),
    bluff: window(bluffF, n, 384, 384, 4, mn),
    tone: window(tone, n, 384, 384, 4, mn),
    tile,
    tile2,
    isMid: true,
    outerH: (i, j) => sample(h, n, 384 + i / 4, 384 + j / 4),
    outerS: (i, j) => sample(far.S, n, 384 + i / 4, 384 + j / 4),
  });
  if (BK) {
    applyBaked(BK, far.out, false);
    applyBaked(BK, mid.out, true);
    far.out.thin = mid.out.thin = 1;
  }
  lap('midcover');
  const detail = withDetail ? makeDetail(seed, tile, tile2) : null;
  lap('detail');
  timing.total = Math.round(performance.now() - T0);
  return { seed, baked: !!BK, far: far.out, mid: mid.out, detail, timing, tile, tile2 };
}

function cover(G) {
  const { h, n, cell, x0, A, thick, tile, tile2, isMid } = G,
    N = n * n;
  const { gx, gz, sl } = gradients(h, n, cell);
  const b1 = boxBlur(h, n, isMid ? 5 : 2, 1);
  const h4 = downsample(h, n, 4);
  const b2 = upsample(boxBlur(h4, n / 4, isMid ? 8 : 3, 2), n / 4, 4, false);
  const cav = F32(N),
    cavB = F32(N),
    flow = F32(N);
  const l0 = Math.log(isMid ? 1200 : 2000),
    lf = Math.log(20000),
    ic1 = 1 / (isMid ? 3.5 : 9),
    ic2 = 1 / (isMid ? 22 : 45),
    Af = G.Afar;
  for (let k = 0; k < N; k++) {
    cav[k] = (b1[k] - h[k]) * ic1;
    cavB[k] = (b2[k] - h[k]) * ic2;
    let f = (Math.log(A[k] + 1) - l0) / 6.5;
    if (Af) {
      const g = (0.8 * (Math.log(Af[k] + 1) - lf)) / 5;
      if (g > f) f = g > 0.8 ? 0.8 : g;
    }
    flow[k] = f < 0 ? 0 : f > 1 ? 1 : f;
  }
  const flowS = boxBlur(flow, n, 1, 1);
  const sh = sunClearance(h, n, cell, G.outerS || null);
  const sf = 4,
    hn = n / sf,
    hg = gradients(h4, hn, cell * sf);
  const sv = upsample(
    skyVis(h4, hn, cell * sf, hg.gx, hg.gz, 6, 2400, G.outerH ? (i, j) => G.outerH(i * sf, j * sf) : null),
    hn,
    sf,
    false,
  );
  let P = null;
  if (!isMid) {
    const sx = windShelter(downsample(h, n, 2), n / 2, cell * 2, 0.94, 0.34, 140, 600);
    if (G.gut)
      P = highSnow({ h, n, x0, cell, sl, off: G.soff, glac: G.glac, cir: G.cir, cavB, gut: G.gut, tile, order: G.ord });
    else
      P = snowField({
        h,
        n,
        cell,
        gx,
        gz,
        sl,
        flow: flowS,
        cav,
        cavB,
        sx,
        off: G.soff,
        glac: G.glac,
        cir: G.cir,
        tile,
        x0,
        order: G.ord,
        outer: G.outer,
        coul: G.coul,
      });
  }
  //
  const st = isMid ? 2 : 1,
    m = n / st,
    mc = cell * st;
  const F1 = field(tile, m, x0, mc, 7, 250, 60, 2),
    F2 = field(tile2, m, x0, mc, isMid ? 1.2 : 2.5, 17, 300, isMid ? 1 : 2);
  const F3 = field(tile, m, x0, mc, 20, -80, 190, isMid ? 4 : 8),
    F4 = field(tile, m, x0, mc, 12, 500, -200, 4);
  const depS = isMid ? boxBlur(thick, n, 4, 1) : thick;
  const flux = G.chute;
  const bluff = G.bluff,
    tone = G.tone,
    PP = P || F32(N).fill(-4);
  let m0 = new Uint8Array(m * m * 4),
    m1 = new Uint8Array(m * m * 4),
    g1 = new Uint8Array(m * m * 4);
  const g0 = new Uint8Array(N * 4);
  const slm = isMid ? boxBlur(sl, n, 1, 1) : sl;
  //
  const full = isMid ? m : 1600 / cell;
  maskRows(
    m,
    n,
    st,
    mc,
    x0,
    isMid,
    h,
    gx,
    gz,
    slm,
    cav,
    cavB,
    flowS,
    depS,
    flux,
    bluff,
    tone,
    PP,
    F1,
    F2,
    F3,
    F4,
    m0,
    m1,
    g1,
    full,
    G.lowF,
  );
  if (full < m) for (const A of [m0, m1, g1]) fillBoard(A, m, full);
  if (st > 1) {
    m0 = upBytes(m0, m);
    m1 = upBytes(m1, m);
    g1 = upBytes(g1, m);
  }
  const icr = 255 / (isMid ? 40 : 120),
    C = sh.C;
  for (let k = 0, o = 0; k < N; k++, o += 4) {
    const il = 127.5 / Math.sqrt(sl[k] * sl[k] + 1);
    g0[o] = (128 + gx[k] * il) | 0;
    g0[o + 1] = (128 + gz[k] * il) | 0;
    const c = 128 + C[k] * icr;
    g0[o + 2] = c < 0 ? 0 : c > 255 ? 255 : c | 0;
    g0[o + 3] = u8(sv[k] * (1 - 0.12 * (cav[k] > 0 ? (cav[k] > 1 ? 1 : cav[k]) : 0)));
  }
  const g2 = isMid ? null : new Uint8Array(N * 4);
  if (!isMid) {
    const F5 = field(tile, n, x0, cell, 6, 333, 111, 4);
    for (let k = 0, o = 0; k < N; k++, o += 4) {
      const f5 = F5[k];
      g2[o] = u8(G.warm[k] + 0.1 * F3[k]);
      //
      g2[o + 1] = u8(0.1 + 0.7 * G.flute[k] + 0.45 * f5 - 0.5 * G.face[k] * sat(0.3 - f5) + 0.2 * cav[k]);
      g2[o + 2] = u8(0.5 + 0.3 * F5[(k + 300123) & (N - 1)] + 0.15 * F1[k]);
      g2[o + 3] = u8(0.5 + 0.4 * cavB[k]);
      //
      g1[o] = u8(0.5 + P[k] / 6);
    }
  }
  return { S: sh.S, out: { nx: n, nz: n, x0, z0: x0, cell, h, m0, m1, g0, g1, g2 } };
}

function upBytes(a, m) {
  const n = m * 2,
    out = new Uint8Array(n * n * 4);
  for (let j = 0; j < m; j++) {
    const j1 = j < m - 1 ? j + 1 : j;
    for (let i = 0; i < m; i++) {
      const i1 = i < m - 1 ? i + 1 : i,
        p = (j * m + i) * 4,
        q = (j * m + i1) * 4,
        r = (j1 * m + i) * 4,
        s = (j1 * m + i1) * 4,
        o = (j * 2 * n + i * 2) * 4,
        o2 = o + n * 4;
      for (let c = 0; c < 4; c++) {
        const A = a[p + c],
          B = a[q + c],
          C = a[r + c],
          D = a[s + c];
        out[o + c] = A;
        out[o + 4 + c] = (A + B + 1) >> 1;
        out[o2 + c] = (A + C + 1) >> 1;
        out[o2 + 4 + c] = (A + B + C + D + 2) >> 2;
      }
    }
  }
  return out;
}

function maskRows(
  m,
  n,
  st,
  mc,
  x0,
  isMid,
  h,
  gx,
  gz,
  sl,
  cav,
  cavB,
  flowS,
  depS,
  flux,
  bluff,
  tone,
  P,
  F1,
  F2,
  F3,
  F4,
  m0,
  m1,
  g1,
  full,
  low,
) {
  for (let j = 0; j < m; j++)
    maskRow(
      j,
      m,
      n,
      st,
      mc,
      x0,
      isMid,
      h,
      gx,
      gz,
      sl,
      cav,
      cavB,
      flowS,
      depS,
      flux,
      bluff,
      tone,
      P,
      F1,
      F2,
      F3,
      F4,
      m0,
      m1,
      g1,
      full,
      low,
    );
}
//
function fillBoard(a, m, full) {
  const hc = m / 2,
    w = m * 4;
  for (let j = 1; j < m - 1; j++) {
    const inner = Math.abs(j - hc) < full;
    for (let i = 1 + (j & 1); i < m - 1; i += 2) {
      if (inner && Math.abs(i - hc) < full) continue;
      const o = j * w + i * 4;
      for (let q = o; q < o + 4; q++) a[q] = (a[q - 4] + a[q + 4] + a[q - w] + a[q + w] + 2) >> 2;
    }
  }
}
function maskRow(
  j,
  m,
  n,
  st,
  mc,
  x0,
  isMid,
  h,
  gx,
  gz,
  sl,
  cav,
  cavB,
  flowS,
  depS,
  flux,
  bluff,
  tone,
  P,
  F1,
  F2,
  F3,
  F4,
  m0,
  m1,
  g1,
  full,
  low,
) {
  const z = x0 + j * mc,
    hc = m / 2,
    edge = j === 0 || j === m - 1,
    inner = Math.abs(j - hc) < full;
  for (let i = 0; i < m; i++) {
    if (((i + j) & 1) === 1 && !edge && i > 0 && i < m - 1 && !(inner && Math.abs(i - hc) < full)) continue;
    const q = j * m + i,
      k = (j * n + i) * st,
      o = q * 4,
      x = x0 + i * mc,
      lw = low[k],
      y = h[k] - 120 * lw,
      s = sl[k] * (1 - 0.25 * lw);
    const n1 = F1[q],
      n2 = F2[q],
      n3 = F3[q],
      c = cav[k],
      fl = flowS[k];
    const sunny = (-gx[k] * 0.3 - gz[k] * 0.95) / Math.sqrt(s * s + 1);
    const alt = y + 70 * n3 - 60 * sunny;
    const cb = cavB[k] < -1 ? -1 : cavB[k] > 1 ? 1 : cavB[k];
    const veg = alt < 400 ? 1 : 1 - ss(800, 1200, alt + 80 * n2 + 100 * n1 - 120 * cb);
    //
    const rk = s + 0.12 * n2 + 0.3 * (1 - veg) + 0.1 * ss(450, 950, y) - 0.15 * c;
    const rb = isMid ? 0.25 * (1 - ss(200, 400, y)) : 0.15 * (1 - ss(200, 400, y));
    let rock = rk > 1.02 + rb ? ss(1.02 + rb, 1.25 + rb, rk) : 0;
    if (s > 0.3 && rock < 1 && y > (isMid ? 220 : 250)) {
      const oc = 0.5 * n1 + 0.3 * n2 - 1.0 * c - 0.6 * cb + 1.5 * (s - 0.6) - 0.5 * (1 - ss(120, 450, y));
      if (oc > 1.4) rock = Math.max(rock, ss(1.4, 1.9, oc) * ss(0.5, 0.75, s));
      if (bluff[k] > 0) rock = Math.max(rock, ss(0.3, 0.7, bluff[k] + 0.25 * n2 - 0.15 * c) * ss(0.3, 0.55, s));
    }
    let scree = 0;
    if (flux[k] > 0.05 && rock < 1 && y > 300) scree = ss(0.2, 0.7, flux[k] + 0.2 * n2) * (1 - rock);
    if (alt > 350 && rock < 1) {
      if (depS[k] + 1.5 * n2 > 1.5)
        scree = Math.max(scree, ss(1.5, 7, depS[k] + 1.5 * n2) * (1 - rock) * ss(350, 800, alt));
      if (veg < 1) {
        scree = Math.max(
          scree,
          (1 - veg) * (1 - rock) * ss(-0.6, 0.6, n1 * 0.7 + n2 * 0.5 + (alt - 1000) / 300) * (1 - ss(0.8, 1.0, s)),
        );
        rock = Math.max(rock, (1 - veg) * (1 - scree));
      }
    }
    let gravel = 0;
    if (fl > 0.72 && s < 0.35) {
      const r = Math.sqrt((x - 35) * (x - 35) + (z - 110) * (z - 110));
      gravel = ss(0.72, 0.95, fl) * (1 - ss(0.15, 0.35, s)) * ss(600, 1000, r) * 0.9;
      rock *= 1 - gravel;
      scree *= 1 - gravel;
    }
    const grass = Math.max(0, 1 - rock - scree - gravel);
    const p = P[k],
      snow = p > -0.5 ? ss(-0.5, 0.5, p) : 0;
    let forest = 0;
    if (grass > 0 && y < 1000) {
      const tl = 760 + 90 * n3 + 50 * sunny + 50 * n1;
      forest =
        (1 - ss(tl - 160, tl + 100, y + 40 * n2 - 90 * cb + 60 * c)) *
        (1 - ss(0.95, 1.25, s)) *
        grass *
        (1 - 0.8 * ss(0.65, 0.95, fl)) *
        (1 - snow);
      const patch = ss(-1.6, -1.0, n1 * 0.5 + 0.8 * n3 + 0.1 * n2 + 0.7 * cb);
      const r = Math.sqrt((x - 35) * (x - 35) + (z - 110) * (z - 110));
      const lo = 0.6 - 0.55 * ss(400, 1100, r);
      forest *= lo + (1 - lo) * patch;
    }
    let belt = 0;
    if (lw > 0) {
      //
      const top = 560 + 140 * n3 + 80 * n1 + 110 * cb + 30 * n2;
      const glade = ss(0.5, 0.9, n1 * 0.8 - 0.5 * n3 + 0.3 * n2);
      forest = mix(
        forest,
        grass * (1 - snow) * (1 - ss(top - 90, top + 60, h[k])) * (1 - 0.85 * glade) * (1 - ss(1.1, 1.5, sl[k])),
        lw,
      );
      belt = ss(-0.5, 0.1, 0.8 * n3 + 0.6 * F2[(q + 90011) & (m * m - 1)] + 0.5 * cb - 0.2 * sunny);
    }
    const cc = c < -1 ? -1 : c > 1 ? 1 : c;
    m0[o] = u8(rock);
    m0[o + 1] = u8(scree);
    m0[o + 2] = u8(gravel);
    m0[o + 3] = u8(forest);
    m1[o] = u8(snow);
    m1[o + 1] = u8(fl);
    m1[o + 2] = u8(
      0.5 + 0.15 * n2 + 0.12 * n1 + 0.25 * cc + 0.2 * cb + 0.3 * fl - 0.35 * sunny - 0.25 * ss(300, 900, y),
    );
    m1[o + 3] = fl > 0 ? u8((fl > 0.55 ? ss(0.55, 1, fl) * 0.6 : 0) + 0.2 * (cc > 0 ? cc : 0) * fl) : 0;
    g1[o] = u8(0.5 + p / 6);
    g1[o + 1] = u8(tone[k] + 0.12 * n3);
    g1[o + 2] = u8(0.5 + 0.4 * c);
    g1[o + 3] = u8(
      mix(
        0.4 + 0.28 * F4[q] + 0.4 * sunny + 0.3 * ss(100, 550, y) - 0.3 * fl - 0.3 * cb,
        0.9 - 0.9 * belt + 0.1 * n2,
        sat(lw * 1.5),
      ),
    );
    if (lw > 0) m1[o + 1] = u8(mix(fl, 0.1 + 0.9 * belt, sat(lw * 1.5) * sat(forest * 2)));
  }
}
