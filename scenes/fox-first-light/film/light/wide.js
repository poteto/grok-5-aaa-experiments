import { FL_N } from './api.js';
import { fbm } from './bake.js';
import { hue, mix3, mul3, ss, clamp } from './gpu.js';

export const WIDE_KNOBS = {
  wideAir: 1,
  wideHaze: 1.1,
  widePool: 1.25,
  widePoolH: 1,
  wideFoot: 1.3,
  wideCrest: 1.5,
  wideCap: 1.5,
  wideTop: 0.6,
  wideGlow: 1,
  wideWarm: 0.4,
  wideBlue: 1,
  wideNear: 0.5,
  wideForm: 0.45,
  wideFade: 0.6,
  wideSide: 1,
  wideShade: 0.72,
  wideLit: 1.45,
  wideAlpenglow: 1.1,
  wideShare: 0.58,
  wideFlip: 1,
  wideMute: 0.6,
  wideWood: 0.92,
  wideMeter: 0,
  edgeBreak: 1,
};

const N = FL_N,
  W2 = N * 2;
function blur(src, w, h, rx, ry, passes = 2, wrap = false) {
  let a = Float32Array.from(src),
    b = new Float32Array(w * h);
  const pass = (s, d, n, m, st, ln, r) => {
    if (r < 1) {
      d.set(s);
      return;
    }
    for (let j = 0; j < m; j++) {
      const o = j * ln,
        at = (i) => s[o + (i < 0 ? 0 : i >= n ? n - 1 : i) * st];
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += at(i);
      for (let i = 0; i < n; i++) {
        d[o + i * st] = acc / (2 * r + 1);
        acc += at(i + r + 1) - at(i - r);
      }
    }
  };
  for (let p = 0; p < passes; p++) {
    pass(a, b, w, h, 1, w, rx);
    pass(b, a, h, w, w, 1, ry);
  }
  return a;
}

export function bakeWide(land, { O, L, cams, alp, P }) {
  const t0 = performance.now();
  const data = new Float32Array(W2 * N * 4);
  const lv = land.levels[2],
    E = lv.E,
    H = lv.H,
    c = E / N;
  const Hat = (x, z) => land.at(x, z).h;
  let sx = 0,
    sz = 0,
    eye = 0;
  const V = cams.map((k) => {
    const dx = k.target[0] - k.position[0],
      dz = k.target[2] - k.position[2],
      l = Math.hypot(dx, dz) || 1;
    sx += dx / l;
    sz += dz / l;
    eye += k.position[1] / cams.length;
    return { az: Math.atan2(dz, dx), half: Math.atan((Math.tan((k.fovY * Math.PI) / 360) * 16) / 9) };
  });
  const az = Math.atan2(sz, sx),
    wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  let half = 0.3;
  for (const v of V) half = Math.max(half, Math.abs(wrapA(v.az - az)) + v.half);
  half = Math.min(half + 0.15, 1.5);
  const R0 = 50,
    R1 = Math.min(E * 0.6, 14000),
    span = Math.log(R1 / R0);
  const rOf = (j) => R0 * Math.exp(((j + 0.5) / N) * span),
    aOf = (i) => az + (((i + 0.5) / N) * 2 - 1) * half;
  const inside = (x, z) => Math.max(Math.abs(x), Math.abs(z)) < E * 0.49;
  const G = new Float32Array(N * N);
  for (let i = 0; i < N; i++) {
    const a = aOf(i),
      dx = Math.cos(a),
      dz = Math.sin(a);
    let last = O[1];
    for (let j = 0; j < N; j++) {
      const r = rOf(j),
        x = O[0] + dx * r,
        z = O[2] + dz * r;
      if (inside(x, z)) last = Hat(x, z);
      G[j * N + i] = last;
    }
  }
  const rise = Math.max(alp ? alp.rise : land.top - O[1], 200);
  const near = alp ? alp.near : 3000;
  const prof = new Float32Array(N);
  for (let j = 0; j < N; j++) {
    const row = Array.from(G.subarray(j * N, j * N + N)).sort((p, q) => p - q);
    prof[j] = row[Math.floor(N * 0.12)];
  }
  const fl = new Float32Array(N);
  let run = 1e9;
  for (let j = 0; j < N; j++) {
    const r = rOf(j);
    run = Math.min(run, prof[j]);
    fl[j] = r < near * 0.8 ? Math.min(prof[j], run + 10 + r * 0.01) : Math.min(prof[j], run + rise * 0.05);
  }
  const flS = blur(fl, N, 1, 12, 0, 2);
  const loc = new Float32Array(N * N);
  {
    const rw = 40;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let m = 1e9;
        for (let k = -rw; k <= rw; k += 4) m = Math.min(m, G[j * N + clamp(i + k, 0, N - 1)]);
        loc[j * N + i] = m;
      }
  }
  const locS = blur(loc, N, N, 24, 10, 2);
  const floor = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const q = j * N + i;
      floor[q] = flS[j] + clamp(locS[q] - flS[j], 0, 20 + rOf(j) * 0.03) * 0.6;
    }
  const crest = new Float32Array(N * N),
    cw = new Float32Array(N * N),
    steps = new Float32Array(N * N);
  const seen = [];
  for (let i = 0; i < N; i++) {
    let best = -1,
      last = 0,
      e0 = -1,
      w = 0,
      st = 0;
    const a = aOf(i);
    for (let j = 0; j < N; j++) {
      const q = j * N + i,
        r = rOf(j),
        h = G[q],
        e = (h - eye) / r;
      if (e > best) {
        if (last > 0 && r > last * 1.2 && r > 120) {
          const jump = Math.log2(r / last);
          e0 = best;
          w = ss(0.25, 1.2, jump);
          st += w * 0.8;
        }
        best = e;
        last = r;
        if (i % 3 === 0 && r > 1200) seen.push([O[0] + Math.cos(a) * r, h, O[2] + Math.sin(a) * r, r]);
      }
      crest[q] = e0 > -1 ? eye + e0 * r : h - 1000;
      cw[q] = e0 > -1 ? w : 0;
      steps[q] = st;
    }
  }
  const ce = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) ce[j * N + i] = cw[j * N + i] > 0 ? (crest[j * N + i] - eye) / rOf(j) : 0;
  const cws = blur(cw, N, N, 6, 2, 2),
    ces = blur(
      ce.map((v, q) => v * cw[q]),
      N,
      N,
      6,
      2,
      2,
    ),
    sts = blur(steps, N, N, 10, 4, 2);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const q = j * N + i,
        o = q * 8 - i * 4,
        r = rOf(j);
      data[o] = floor[q];
      data[o + 1] = cws[q] > 1e-3 ? eye + (ces[q] / cws[q]) * r : G[q] - 500;
      data[o + 2] = clamp(cws[q] * 1.2, 0, 1);
      data[o + 3] = Math.min(sts[q], 4);
    }
  const fx = Math.cos(az),
    fz = Math.sin(az),
    K0 = alp ? alp.K : L;
  let rx = -fz,
    rz = fx;
  const sg = (K0[0] * rx + K0[2] * rz >= 0 ? 1 : -1) * (P.wideFlip < 0 ? -1 : 1);
  rx *= sg;
  rz *= sg;
  let kx = rx - fx * 0.4,
    kz = rz - fz * 0.4;
  {
    const l = Math.hypot(kx, kz);
    kx /= l;
    kz /= l;
  }
  const side = new Float32Array(N * N);
  const Rb = clamp(rise * 0.2, 180, 420) / c,
    Rm = Rb * 0.45;
  const HB = blur(H, N, N, Math.max(1, Math.round(Rb)), Math.max(1, Math.round(Rb)), 3),
    HM = blur(H, N, N, Math.max(1, Math.round(Rm)), Math.max(1, Math.round(Rm)), 2);
  const grad = (A, i, j, e) => {
    const i0 = Math.max(i - e, 0),
      i1 = Math.min(i + e, N - 1),
      j0 = Math.max(j - e, 0),
      j1 = Math.min(j + e, N - 1);
    return [-(A[j * N + i1] - A[j * N + i0]) / ((i1 - i0) * c), -(A[j1 * N + i] - A[j0 * N + i]) / ((j1 - j0) * c)];
  };
  const eb = Math.max(1, Math.round(Rb * 0.8)),
    em = Math.max(1, Math.round(Rm));
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const [bx, bz] = grad(HB, i, j, eb),
        [mx, mz] = grad(HM, i, j, em);
      const b = (bx * kx + bz * kz) / (Math.hypot(bx, bz) + 0.08),
        m = (mx * kx + mz * kz) / (Math.hypot(mx, mz) + 0.12);
      const x = ((i + 0.5) / N - 0.5) * E,
        z = ((j + 0.5) / N - 0.5) * E;
      side[j * N + i] = 0.7 * b + 0.3 * m + (fbm(x / 700 + 3, z / 700 + 1, 2) - 0.5) * 0.3;
    }
  const idx = (x, z) =>
    clamp(Math.floor((z / E + 0.5) * N), 0, N - 1) * N + clamp(Math.floor((x / E + 0.5) * N), 0, N - 1);
  let lead = null,
    be = -1;
  for (const s of seen) {
    const e = (s[1] - O[1]) / s[3];
    if (s[1] > O[1] + rise * 0.6 && e > be) {
      be = e;
      lead = s;
    }
  }
  const top = lead ? Math.min(lead[1], alp ? alp.top : land.top) : alp ? alp.top : land.top;
  const hiS = seen
    .filter((s) => s[1] > O[1] + (top - O[1]) * 0.4 && (!lead || s[3] < lead[3] * 1.4))
    .map((s) => side[idx(s[0], s[2])])
    .sort((p, q) => p - q);
  const th = hiS.length > 20 ? hiS[Math.floor(hiS.length * (1 - clamp(P.wideShare, 0.2, 0.9)))] : 0;
  const sd =
    hiS.length > 20
      ? Math.max(0.15, (hiS[Math.floor(hiS.length * 0.85)] - hiS[Math.floor(hiS.length * 0.15)]) / 2)
      : 0.5;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) data[(j * W2 + N + i) * 4] = clamp((side[j * N + i] - th) / sd, -2, 2);
  const feet = [];
  for (let i = 0; i < N; i += 3) {
    let best = -1;
    for (let j = 0; j < N; j++) {
      const r = rOf(j),
        h = G[j * N + i],
        e = (h - eye) / r;
      if (e > best) {
        best = e;
        if (r > near * 0.7 && h > O[1] + (top - O[1]) * 0.05) {
          feet.push(h);
          break;
        }
      }
    }
  }
  feet.sort((p, q) => p - q);
  const foot = clamp(
    feet.length > 10 ? feet[Math.floor(feet.length * 0.4)] : O[1] + rise * 0.2,
    O[1],
    O[1] + (top - O[1]) * 0.4,
  );
  const lowF = Math.min(...flS);
  const ld = lead ? lead[3] : near * 1.2,
    starts = [],
    hs = [];
  for (let i = 0; i < N; i += 3) {
    let best = -1;
    for (let j = 0; j < N; j++) {
      const r = rOf(j),
        h = G[j * N + i],
        e = (h - eye) / r;
      if (r > ld * 1.1) break;
      if (e > best) {
        best = e;
        if (r > Math.max(900, ld * 0.3) && h > floor[j * N + i] + (top - O[1]) * 0.1) {
          starts.push(r);
          hs.push(floor[j * N + i]);
          break;
        }
      }
    }
  }
  starts.sort((p, q) => p - q);
  hs.sort((p, q) => p - q);
  const lower = starts.length > 8 ? clamp(starts[Math.floor(starts.length * 0.35)], ld * 0.3, near) : near * 0.6;
  const lowerH = hs.length > 8 ? hs[hs.length >> 1] : lowF;
  const poolH = clamp((top - O[1]) * 0.1, 60, 220);
  const ke = 0.3,
    K = [kx * Math.cos(ke), Math.sin(ke), kz * Math.cos(ke)];
  return {
    data,
    O,
    lower,
    lowerH,
    leadD: lead ? lead[3] : near * 1.2,
    az,
    half,
    R0,
    span,
    foot,
    top,
    near,
    poolH,
    lowF,
    th,
    sd,
    K,
    ms: performance.now() - t0,
    n: seen.length,
  };
}

export function wideRows(D, W, P, w, L0, ask) {
  if (!W || w <= 0 || P.wideAir <= 0) {
    D(80, 0, 0, 0, 0);
    return;
  }
  const k = w * clamp(P.wideAir, 0, 1);
  D(80, k, P.wideHaze * ask, P.widePool, P.wideCrest);
  D(81, W.O[0], W.O[2], W.az, W.half);
  D(82, W.R0, 1 / W.span, W.poolH * P.widePoolH, Math.max(P.wideCap, 0.3));
  const lo = hue(mix3([1, 1, 1], [0.68, 0.99, 1.8], P.wideBlue).map((v) => Math.max(v, 0.2)));
  const hi = hue(mix3([1, 1, 1], [0.84, 1.0, 1.42], P.wideBlue).map((v) => Math.max(v, 0.2)));
  D(83, ...mul3(lo, L0 * 1.05), P.wideWarm);
  D(84, ...mul3(hi, L0 * 1.05), P.wideGlow);
  D(85, P.wideSide, P.wideShade, P.wideMute, P.wideLit);
  D(86, W.foot, Math.max(W.top - W.foot, 100), W.near, P.wideTop);
  D(88, P.wideWood, P.wideAlpenglow, P.wideFade, P.wideFoot);
  D(89, ...W.K, W.leadD);
  D(90, P.wideForm, W.lower, W.lowerH, P.wideNear);
}
