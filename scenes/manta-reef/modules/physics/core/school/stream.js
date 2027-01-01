import { makeFlow } from './flow.js';
import { carry, cascade, centerFlow, locate, mantaField, alarmStep, ripples, steer, bounds, move } from './kernels.js';
import {
  TAU,
  clamp,
  mix,
  sstep,
  cleanKeys,
  keySampler,
  makeFocus,
  makeRng,
  hashSeed,
  makeFloor,
  makeCeiling,
  newManta,
  readManta,
  pushOut,
} from './util.js';

import { makeGrid, buildGrid, neighbours, NB } from './grid.js';

export const STREAM_DEFAULTS = {
  spacing: 1.0,
  separation: 1.0,
  alignment: 1.0,
  cohesion: 1.0,
  follow: 1.0,
  wander: 1.0,
  flow: 1.0,
  irregularity: 1.0,
  densityContrast: 1.0,
  elongation: 1.0,
  maxPitch: 0.3,
  maxPitchEscape: 0.46,
  turnRate: 2.4,
  turnRateEscape: 6.5,
  mantaRadii: [0.54, 0.17, 0.36],
  mantaOffset: -0.05,
  avoid: 1.0,
  clearance: 0.35,
  lookahead: 1.9,
  sideways: 0.3,
  cavityHeight: 0.3,
  cavityWidth: 1.0,
  rimPack: 1.0,
  alarmReach: 0.8,
  escapeSpeed: 2.0,
  waveReach: 0.9,
  flash: 1.0,
  waveSpeed: 6,
  waveEvery: 1.3,
  closeBehind: 1.0,
  ripples: 0.5,
  ambientAlarm: 0.06,
  roam: 1.0,
  clumps: 1.0,
  densityWaves: 1.0,
  flowGain: 1.0,
  flowCell: 1.0,
  centerBlend: 4,
  focusPull: 0.35,
  focusWindow: 1.6,
  focusStrength: 1.0,
  floorClearance: 0.5,
  floorCell: 0.5,
  ceilingClearance: 0.5,
  currentDrift: 0.15,
  lengthVar: 0.1,
  preroll: 3,
  stepHz: 20,
  drift: 1,
  sway: 1,
  sideBias: 0,
  period: 0,
  travelFrame: 0,
  keepOutPad: 0.4,
  guard: 0.45,
};
const quant = (w, T) => (T > 0 ? (Math.sign(w) * TAU * Math.max(1, Math.round((Math.abs(w) * T) / TAU))) / T : w);

export function buildGuide(C, O) {
  const { t0, t1, center, ext, speed } = C;
  let K = cleanKeys(C.spec.path);
  const pre = O.preroll;
  const fallback = ext[0] >= ext[2] ? [1, 0, 0] : [0, 0, 1];
  if (K.length >= 2 && !Number.isFinite(K[0][0])) {
    let t = t0;
    K = K.map((k, i) => {
      if (i) t += Math.max(1e-3, Math.hypot(k[1] - K[i - 1][1], k[2] - K[i - 1][2], k[3] - K[i - 1][3]) / speed);
      return [t, k[1], k[2], k[3]];
    });
  }
  let len = 0;
  for (let i = 1; i < K.length; i++) len += Math.hypot(K[i][1] - K[i - 1][1], K[i][3] - K[i - 1][3]);
  const hasPath = K.length >= 2 && len > 0.05;
  const p = [0, 0, 0];
  if (!hasPath) {
    const c = K.length && !C.hasCenter ? [K[0][1], K[0][2], K[0][3]] : center;
    K = [
      [t0, c[0], c[1], c[2]],
      [t0 + 10, c[0] + fallback[0] * speed * 10, c[1], c[2] + fallback[2] * speed * 10],
    ];
  }
  const pathAt = keySampler(K, 0);
  const focus = makeFocus(C.spec.focus, Math.max(0.1, O.focusWindow), pathAt);
  const focusWide = makeFocus(C.spec.focus, Math.max(0.1, O.focusWindow) * 1.6, pathAt);
  pathAt(t0, p);
  let off = [0, 0, 0];
  if (hasPath && C.hasCenter && O.centerBlend > 0) off = [center[0] - p[0], center[1] - p[1], center[2] - p[2]];
  const fp = [0, 0, 0];
  const goal = (t, o) => {
    pathAt(t, o);
    const w = 1 - sstep(0, Math.max(O.centerBlend, 1e-3), t - t0);
    o[0] += off[0] * w;
    o[1] += off[1] * w;
    o[2] += off[2] * w;
    if (focusWide && O.focusPull > 0) {
      const fw = focusWide(t, fp) * clamp(O.focusPull, 0, 1);
      for (let j = 0; j < 3; j++) o[j] += (fp[j] - o[j]) * fw;
    }
    return o;
  };
  const reach = Math.max(ext[0], ext[2]) * 1.8 * Math.max(1, O.elongation) + 4;
  const h = Math.max(0.05, (t1 - t0) / 4000);
  const ta = t0 - pre - 2 - Math.min(60, reach / Math.max(0.3, speed)),
    tb = t1 + 2 + Math.min(60, reach / Math.max(0.3, speed));
  const nt = Math.ceil((tb - ta) / h) + 1;
  const TP = new Float64Array(nt * 3),
    TS = new Float64Array(nt);
  for (let i = 0; i < nt; i++) {
    goal(ta + i * h, p);
    TP[i * 3] = p[0];
    TP[i * 3 + 1] = p[1];
    TP[i * 3 + 2] = p[2];
    if (i) {
      const a = (i - 1) * 3,
        b = i * 3;
      TS[i] = TS[i - 1] + Math.hypot(TP[b] - TP[a], (TP[b + 1] - TP[a + 1]) * 0.5, TP[b + 2] - TP[a + 2]);
    }
  }
  const total = TS[nt - 1];
  const ds = Math.max(0.2, total / 6000);
  const pad = Math.ceil((reach + 6) / ds);
  const ni = Math.ceil(total / ds) + 1,
    ns = ni + 2 * pad;
  const SP = new Float64Array(ns * 3);
  let k = 0;
  for (let i = 0; i < ni; i++) {
    const s = Math.min(total, i * ds);
    while (k < nt - 2 && TS[k + 1] < s) k++;
    const seg = TS[k + 1] - TS[k],
      u = seg > 1e-12 ? clamp((s - TS[k]) / seg, 0, 1) : 0;
    for (let j = 0; j < 3; j++) SP[(i + pad) * 3 + j] = TP[k * 3 + j] + (TP[k * 3 + 3 + j] - TP[k * 3 + j]) * u;
  }
  const back = Math.max(1, Math.min(ni - 1, Math.round(1.5 / ds)));
  const ext1 = (i0, i1, dir, cnt, step) => {
    let dx = SP[i0 * 3] - SP[i1 * 3],
      dz = SP[i0 * 3 + 2] - SP[i1 * 3 + 2];
    let l = Math.hypot(dx, dz);
    if (l < 1e-6) {
      dx = fallback[0] * dir;
      dz = fallback[2] * dir;
      l = 1;
    }
    for (let m = 1; m <= cnt; m++) {
      const q = (i0 + step * m) * 3;
      SP[q] = SP[i0 * 3] + (dx / l) * ds * m;
      SP[q + 1] = SP[i0 * 3 + 1];
      SP[q + 2] = SP[i0 * 3 + 2] + (dz / l) * ds * m;
    }
  };
  ext1(pad, pad + back, -1, pad, -1);
  ext1(pad + ni - 1, pad + ni - 1 - back, 1, pad, 1);
  const ST = new Float64Array(ns * 3);
  const wv = Math.max(1, Math.round(0.8 / ds));
  let lx = fallback[0],
    lz = fallback[2];
  for (let i = 0; i < ns; i++) {
    const a = Math.max(0, i - wv) * 3,
      b = Math.min(ns - 1, i + wv) * 3;
    let dx = SP[b] - SP[a],
      dy = SP[b + 1] - SP[a + 1],
      dz = SP[b + 2] - SP[a + 2];
    const l = Math.hypot(dx, dz);
    if (l > 1e-4) {
      lx = dx / l;
      lz = dz / l;
    }
    ST[i * 3] = lx;
    ST[i * 3 + 1] = l > 1e-4 ? clamp(dy / l, -0.45, 0.45) : 0;
    ST[i * 3 + 2] = lz;
  }
  const SC = new Float64Array(ns),
    wc = Math.max(1, Math.round(1.5 / ds));
  for (let i = wc; i < ns - wc; i++) {
    const a = (i - wc) * 3,
      b = (i + wc) * 3;
    SC[i] = (ST[a + 2] * ST[b] - ST[a] * ST[b + 2]) / (2 * wc * ds);
  }
  const s0 = pad * ds;
  const sAt = (t) => {
    const x = clamp((t - ta) / h, 0, nt - 1.0001),
      i = x | 0;
    return s0 + TS[i] + (TS[i + 1] - TS[i]) * (x - i);
  };
  const at = (s, o) => {
    let x = s / ds;
    if (x < 0) x = 0;
    else if (x > ns - 1.001) x = ns - 1.001;
    const i = x | 0,
      u = x - i,
      a = i * 3,
      b = a + 3;
    o[0] = SP[a] + (SP[b] - SP[a]) * u;
    o[1] = SP[a + 1] + (SP[b + 1] - SP[a + 1]) * u;
    o[2] = SP[a + 2] + (SP[b + 2] - SP[a + 2]) * u;
    const tx = ST[a] + (ST[b] - ST[a]) * u,
      tz = ST[a + 2] + (ST[b + 2] - ST[a + 2]) * u;
    const l = 1 / (Math.sqrt(tx * tx + tz * tz) || 1);
    o[3] = tx * l;
    o[4] = ST[a + 1] + (ST[b + 1] - ST[a + 1]) * u;
    o[5] = tz * l;
    return o;
  };
  let minx = 1e9,
    maxx = -1e9,
    minz = 1e9,
    maxz = -1e9;
  for (let t = t0 - pre; t <= t1 + h; t += h) {
    goal(t, p);
    minx = Math.min(minx, p[0]);
    maxx = Math.max(maxx, p[0]);
    minz = Math.min(minz, p[2]);
    maxz = Math.max(maxz, p[2]);
  }
  return { SP, ST, SC, ds, ns, at, sAt, goal, focus, bounds: [minx - reach, minz - reach, maxx + reach, maxz + reach] };
}

export function simulateStream(C, env, O, rec) {
  const { n, t0, t1, ext, L, speed, current, seed } = C;
  const rng = makeRng(hashSeed(seed + ':stream'));
  const G = buildGuide(C, O);
  const [bx0, bz0, bx1, bz1] = G.bounds;
  const F = makeFloor(env, bx0 - 4, bz0 - 4, bx1 + 4, bz1 + 4, Math.max(0.05, O.floorCell));
  const CE = makeCeiling(env);
  const g = new Float64Array(6),
    g2 = new Float64Array(6);
  G.at(G.sAt(t0), g);
  let A = O.travelFrame ? ext[0] : Math.sqrt((ext[0] * g[3]) ** 2 + (ext[2] * g[5]) ** 2);
  let B = O.travelFrame ? ext[2] : Math.sqrt((ext[0] * g[5]) ** 2 + (ext[2] * g[3]) ** 2);
  const H = ext[1];
  if (O.elongation !== 1) {
    const e = Math.max(0.3, O.elongation);
    A *= Math.pow(e, 0.6);
    B /= Math.pow(e, 0.4);
  }
  const vol = (4 / 3) * Math.PI * A * B * H;
  const cell = Math.cbrt(vol / Math.max(1, n));
  const want = Math.max(0.3, O.spacing) * L;
  const nnd = clamp(cell * 0.72, want * 0.6, want * 1.8);
  const dsep = nnd * 1.45;
  const Rn = Math.max(dsep * 1.9, 2.2 * L);
  const irr = clamp(O.irregularity, 0, 2),
    con = clamp(O.densityContrast, 0, 2);
  const nl = Math.round(clamp(4 + A / Math.max(B, 0.3), 4, 8));
  const lobes = [];
  for (let i = 0; i < nl; i++) {
    const u = (i + 0.5) / nl;
    const a = mix(-0.62, 0.6, u) + rng.gauss() * 0.05;
    const prof = Math.sin(Math.PI * clamp(0.12 + 0.8 * u + 0.1 * u * (1 - u), 0.05, 0.97));
    const fat = mix(
      Math.sqrt(1 - a * a),
      (0.55 + 0.5 * u * 1.3) * Math.sqrt(Math.max(0.1, 1 - Math.max(0, a) ** 2 * 1.3)) * 1.05,
      clamp(irr, 0, 1),
    );
    const main = i === Math.floor(nl * 0.62) || i === Math.floor(nl * 0.3);
    lobes.push({
      a,
      b: rng.gauss() * 0.28 * irr * fat,
      h: rng.gauss() * 0.22 * irr * fat,
      ra: (1.5 / nl + 0.22) * rng.range(0.85, 1.25),
      rb: 0.82 * fat * rng.range(0.8, 1.2),
      rh: 0.85 * fat * rng.range(0.8, 1.2),
      w: (0.5 + prof) * (main ? 1 + 0.9 * con : rng.range(0.55, 1.0)) * mix(1, 0.6 + 0.8 * u, clamp(irr, 0, 1)),
      core: main ? 1 : rng.range(0.3, 0.8),
      f1: rng.range(0.25, 0.55),
      f2: rng.range(0.2, 0.5),
      f3: rng.range(0.2, 0.45),
      p1: rng() * TAU,
      p2: rng() * TAU,
      p3: rng() * TAU,
    });
  }
  const bendPh = rng() * TAU,
    bendPh2 = rng() * TAU,
    bendAmp = 0.22 * irr;
  const T = O.period;
  for (const l of lobes) {
    l.f1 = quant(l.f1, T);
    l.f2 = quant(l.f2, T);
    l.f3 = quant(l.f3, T);
  }
  const wsum = lobes.reduce((s, l) => s + l.w, 0);
  const aA = new Float64Array(n),
    aB = new Float64Array(n),
    aH = new Float64Array(n);
  const lob = new Int32Array(n),
    pers = new Float64Array(n),
    gain = new Float64Array(n),
    lag = new Float64Array(n);
  const ph = new Float64Array(n * 4),
    side = new Float64Array(n),
    thr = new Float64Array(n);
  const wisps = [];
  const nw = irr > 0.05 ? 3 : 0;
  for (let i = 0; i < nw; i++) {
    const sg = rng() < 0.5 ? -1 : 1;
    wisps.push({
      a0: rng.range(-0.5, 0.3),
      a1: rng.range(-1.25, -0.85),
      b0: sg * rng.range(0.3, 0.6),
      b1: sg * rng.range(0.5, 1.15),
      h0: rng.gauss() * 0.2,
      h1: rng.gauss() * 0.5,
      c: rng() * TAU,
    });
  }
  let mA = 0,
    mB = 0,
    mH = 0;
  for (let i = 0; i < n; i++) {
    let a, b, h, core, li;
    const r = rng();
    if (nw && r < 0.045 * Math.min(irr, 1.5)) {
      const w = wisps[(rng() * nw) | 0],
        u = Math.pow(rng(), 1.3);
      a = mix(w.a0, w.a1, u) + rng.gauss() * 0.04;
      b = mix(w.b0, w.b1, u) + 0.18 * Math.sin(u * 4 + w.c) + rng.gauss() * 0.09;
      h = mix(w.h0, w.h1, u) + rng.gauss() * 0.12;
      core = -0.3;
      li = -1;
    } else if (r < 0.045 * Math.min(irr, 1.5) + 0.04 * Math.min(con, 1.5)) {
      const th = rng() * TAU,
        zz = rng.range(-1, 1),
        rr = Math.sqrt(1 - zz * zz),
        rad = rng.range(0.8, 1.2);
      a = Math.cos(th) * rr * rad - 0.08;
      b = Math.sin(th) * rr * rad * 1.05;
      h = zz * rad;
      core = -0.4;
      li = -1;
    } else {
      let q = rng() * wsum;
      li = 0;
      while (li < nl - 1 && q > lobes[li].w) {
        q -= lobes[li].w;
        li++;
      }
      const l = lobes[li];
      const th = rng() * TAU,
        zz = rng.range(-1, 1),
        rr = Math.sqrt(1 - zz * zz);
      const rad = Math.pow(rng(), 1 / 3 + 0.22 * con * l.core);
      a = l.a + Math.cos(th) * rr * rad * l.ra;
      b = l.b + Math.sin(th) * rr * rad * l.rb;
      h = l.h + zz * rad * l.rh;
      core = l.core * (1 - rad) + 0.25 * (1 - rad);
    }
    aA[i] = a;
    aB[i] = b;
    aH[i] = h;
    lob[i] = li;
    mA += a;
    mB += b;
    mH += h;
    pers[i] = clamp(1.12 - 0.55 * con * core, 0.7, 1.5) * rng.range(0.82, 1.22);
    gain[i] = rng.range(0.6, 1.4) * (li < 0 ? 0.75 : 1);
    lag[i] = rng.range(0.75, 1.25);
    for (let j = 0; j < 4; j++) ph[i * 4 + j] = rng() * TAU;
    side[i] = rng() < 0.5 ? -1 : 1;
    thr[i] = rng.range(0.15, 0.5);
  }
  mA /= n || 1;
  mB /= n || 1;
  mH /= n || 1;
  let vA = 0,
    vB = 0,
    vH = 0;
  for (let i = 0; i < n; i++) {
    aA[i] -= mA;
    aB[i] -= mB;
    aH[i] -= mH;
    vA += aA[i] ** 2;
    vB += aB[i] ** 2;
    vH += aH[i] ** 2;
  }
  const kA = (0.45 * A) / (Math.sqrt(vA / (n || 1)) || 1),
    kB = (0.45 * B) / (Math.sqrt(vB / (n || 1)) || 1),
    kH = (0.45 * H) / (Math.sqrt(vH / (n || 1)) || 1);
  for (const l of lobes) {
    l.A = (l.a - mA) * kA;
    l.B = (l.b - mB) * kB;
    l.H = (l.h - mH) * kH;
  }
  for (let i = 0; i < n; i++) {
    aA[i] *= kA;
    aB[i] *= kB;
    aH[i] *= kH;
  }
  const clumps = clamp(O.clumps, 0, 2),
    ncl = Math.round(clamp(n / 160, 3, 28));
  const crng = makeRng(hashSeed(seed + ':clump'));
  const clumpOf = new Int32Array(n).fill(-1),
    CP = new Float64Array(ncl * 4);
  let nCl = 0;
  for (let tries = 0, c = 0; clumps > 0 && n > 30 && c < ncl && tries < ncl * 20; tries++) {
    const i = (crng() * n) | 0;
    if (lob[i] < 0) continue;
    let ok = true;
    const sep = Math.cbrt(vol / ncl) * 0.8;
    for (let j = 0; j < c; j++)
      if (Math.hypot(CP[j * 4] - aA[i], (CP[j * 4 + 1] - aB[i]) * 1.2, (CP[j * 4 + 2] - aH[i]) * 1.5) < sep) {
        ok = false;
        break;
      }
    if (!ok) continue;
    CP.set([aA[i], aB[i], aH[i], crng()], c * 4);
    c++;
    nCl = c;
  }
  const pullC = Array.from({ length: nCl }, () => clamp(clumps * crng.range(0.25, 0.6), 0, 0.7));
  for (let i = 0; i < n && nCl; i++) {
    if (lob[i] < 0) continue;
    let best = 1e9,
      bj = 0;
    for (let j = 0; j < nCl; j++) {
      const d = (CP[j * 4] - aA[i]) ** 2 * 0.6 + (CP[j * 4 + 1] - aB[i]) ** 2 + (CP[j * 4 + 2] - aH[i]) ** 2 * 1.8;
      if (d < best) {
        best = d;
        bj = j;
      }
    }
    clumpOf[i] = bj;
    const w = pullC[bj];
    aA[i] += (CP[bj * 4] - aA[i]) * w;
    aB[i] += (CP[bj * 4 + 1] - aB[i]) * w;
    aH[i] += (CP[bj * 4 + 2] - aH[i]) * w;
  }
  if (nCl)
    [
      [aA, 0],
      [aB, 1],
      [aH, 2],
    ].forEach(([arr, j]) => {
      let m = 0,
        v = 0;
      for (let i = 0; i < n; i++) {
        m += arr[i] / n;
        v += (arr[i] * arr[i]) / n;
      }
      const k = clamp((0.45 * [A, B, H][j]) / Math.sqrt(Math.max(1e-9, v - m * m)), 0.8, 1.25);
      for (let i = 0; i < n; i++) arr[i] = (arr[i] - m) * k;
      for (let c = 0; c < nCl; c++) CP[c * 4 + j] = (CP[c * 4 + j] - m) * k;
    });
  const primary = lobes[Math.floor(nl * 0.62)];
  const pj3 = lobes.indexOf(primary) * 3;
  for (let i = 0; i < n; i++) if (lob[i] < 0) lob[i] = nl;
  const dt = rec.dt,
    nPre = Math.round(O.preroll / dt),
    tStart = t0 - nPre * dt;
  const hardF = Math.max(0.1, 0.6 * L),
    hardC = Math.max(0.1, 0.5 * L);
  const Z = (k = 1) => new Float64Array(n * k);
  const X = {
    n,
    P: Z(3),
    V: Z(3),
    outV: Z(3),
    S: Z(),
    LC: Z(10),
    SP: G.SP,
    ST: G.ST,
    SC: G.SC,
    ns: G.ns,
    ids: 1 / G.ds,
    fr: new Float64Array(16),
    cfg: new Float64Array(48),
    rk: new Float64Array(20),
    key: 0,
    aA,
    aB,
    aH,
    lob,
    lo: new Float64Array((nl + 1) * 3),
    ph,
    wx: Z(),
    ws: Z(),
    wy: Z(),
    FW: new Float64Array(25),
    MF: new Float64Array(48),
    MO: Z(10),
    FL: Z(3),
    WP: Z(3),
    FF: Z(3),
    WF: Z(3),
    TB: Z(),
    CO: Z(3),
    side,
    commit: Z(),
    commitU: Z(),
    mem: Z(),
    nb: Z(NB),
    wave: Z(),
    fl: Z(),
    refr: Z(),
    thr,
    rip: Z(),
    rsg: Z(),
    cas: Z(),
    Cas: new Int32Array(n),
    D: Z(4),
    gain,
    lag,
    hx: Z(),
    hz: Z(),
    yaw: Z(),
    yr: Z(),
    pit: Z(),
    spd: Z(),
    slip: Z(3),
    al: Z(),
    top: Z(),
    floorAt: F.at,
    floorTop: F.top,
    hasF: !F.none,
    ceil0: CE.constant,
    ceilAt: CE.at,
    cclear: hardC,
  };
  const { P, V, fr, cfg, lo } = X;
  if (T > 0) {
    X.wq = [0.35, 0.5, 0.33, 0.29].map((w) => quant(w, T));
    X.wb = TAU / T;
  }
  X.guard = O.guard;
  X.sway = O.sway;
  X.centre = O.travelFrame ? 1 : 0;
  for (let i = 0; i < n; i++) {
    const j = clumpOf[i];
    if (j >= 0) {
      const w = Math.min(1, clumps);
      X.CO[i * 3] = (CP[j * 4] - aA[i]) * w;
      X.CO[i * 3 + 1] = (CP[j * 4 + 1] - aB[i]) * w;
      X.CO[i * 3 + 2] = (CP[j * 4 + 2] - aH[i]) * w;
    }
  }
  const fscale = clamp(0.5 * (A + B), 1.2, 8);
  const fw = [];
  for (let i = 0; i < 5; i++) {
    const th = rng() * TAU,
      kk = (TAU / fscale) * rng.range(0.5, 1.2);
    X.FW[i * 5] = (0.75 + 0.3 * Math.cos(th)) * kk * 0.75;
    X.FW[i * 5 + 1] = rng.range(-0.7, 0.7) * kk;
    X.FW[i * 5 + 2] = Math.sin(th) * kk * 0.7;
    fw.push([quant(rng.range(0.5, 1.1) * (i & 1 ? -1 : 1), T), rng() * TAU]);
  }
  const ouA = Math.exp(-dt / 1.4);
  const fR = Math.max(4 * L, 0.3 * (A + B));
  cfg.set([
    1 / A,
    B * bendAmp,
    bendPh,
    bendPh2,
    (1.6 + 1.0 * clamp(O.roam, 0, 2)) * Math.max(L, nnd * 0.8) * O.wander * O.drift,
    0.06 * fscale * O.flow,
    1 / (fR * fR),
    ouA,
    Math.sqrt(1 - ouA * ouA) * 3.4641,
    O.avoid,
    clamp(O.sideways, 0, 1),
    O.closeBehind,
    O.flash,
    O.follow,
    O.wander,
    O.flow,
    0.5 * O.alignment,
    0.22 * O.cohesion,
    1.5 * O.separation,
    O.escapeSpeed,
    current[0] * O.currentDrift,
    current[2] * O.currentDrift,
    Rn,
    O.cohesion,
    dsep,
    O.floorClearance,
    O.ceilingClearance,
    0.6 + 2 * L,
    O.turnRate,
    O.turnRateEscape,
    O.maxPitch,
    O.maxPitchEscape,
    O.ambientAlarm,
    hardF,
    speed,
    0.8 + 1.5 * Math.max(0, O.waveReach),
    Math.max(0.5, O.waveSpeed),
    Math.max(0.3, 0.6 * H),
    0,
    Math.max(0, O.roam) * (2.5 * L) ** 2,
    0,
    0,
  ]);
  const k_ = (tau) => 1 - Math.exp(-dt / tau);
  X.rk.set([
    Math.exp(-dt / 0.3),
    k_(0.1),
    k_(0.12),
    Math.exp(-dt / 0.35),
    Math.exp(-dt / 2.2),
    k_(0.3),
    k_(0.08),
    k_(0.4),
    k_(0.15),
    k_(0.55),
    k_(0.3),
    k_(0.3),
    k_(0.15),
    Math.exp(-dt / 0.35),
    k_(0.08),
    k_(0.35),
    Math.tan(Math.min(1.3, O.maxPitchEscape)),
    k_(0.12),
  ]);
  cfg[42] = TAU / clamp(0.9 * A, 8 * L, 9);
  cfg[43] = (0.3 * clamp(O.densityWaves, 0, 2)) / cfg[42];
  cfg[44] = T > 0 ? quant(cfg[42] * 0.5 * speed, T) / cfg[42] : 0.5 * speed;
  const flowE = makeFlow(env, n, O.flowGain, Math.max(0.1, O.flowCell), dt, seed, 1.5);
  if (flowE) {
    Object.assign(X, flowE);
    cfg[40] = O.flowGain * clamp(0.25 / L, 0.4, 1.3) * 0.9;
    cfg[41] = O.flowGain * clamp(Math.sqrt(0.25 / L), 0.5, 1.6);
    X.rk[18] = flowE.kCarry;
    X.rk[19] = flowE.kAdapt;
  }
  let sC = G.sAt(tStart);
  const v0 = clamp((G.sAt(tStart + 0.5) - sC) / 0.5, 0.4 * speed, 3 * speed);
  for (let i = 0; i < n; i++) {
    X.S[i] = sC + aA[i];
    G.at(X.S[i], g);
    const an = aA[i] / A;
    const b =
      aB[i] +
      B * bendAmp * (Math.sin(an * 2.6 + bendPh + tStart * 0.35) + 0.4 * Math.sin(an * 5.1 + bendPh2 - tStart * 0.5));
    P[i * 3] = g[0] + g[5] * b;
    P[i * 3 + 1] = g[1] + aH[i];
    P[i * 3 + 2] = g[2] - g[3] * b;
    X.yaw[i] = Math.atan2(-g[5], g[3]) + rng.gauss() * 0.1;
    X.hx[i] = Math.cos(X.yaw[i]);
    X.hz[i] = -Math.sin(X.yaw[i]);
    X.spd[i] = v0;
    V[i * 3] = X.hx[i] * v0;
    V[i * 3 + 2] = X.hz[i] * v0;
    X.ws[i] = rng.gauss();
    X.wx[i] = rng.gauss();
    X.wy[i] = rng.gauss();
    P[i * 3 + 1] = Math.min(
      Math.max(P[i * 3 + 1], F.at(P[i * 3], P[i * 3 + 2]) + hardF + 0.1),
      CE.at(P[i * 3], P[i * 3 + 2]) - hardC,
    );
  }
  X.outV.set(V);
  const rips = [];
  if (O.ripples > 0 && n > 20 && T > 0) {
    for (let t = rng.range(0, 1.5); t < T; t += rng.range(1.2, 2.8) / clamp(O.ripples * 2, 0.25, 4)) {
      const r = {
        i: (rng() * n) | 0,
        set: false,
        x: 0,
        y: 0,
        z: 0,
        amp: Math.min(0.6, 0.25 + 0.3 * O.ripples),
        sign: rng() < 0.5 ? -1 : 1,
      };
      for (let k = Math.floor((tStart - t) / T); t + k * T < t1; k++)
        if (t + k * T >= tStart) rips.push({ ...r, t: t + k * T });
    }
  } else if (O.ripples > 0 && n > 20) {
    for (let t = t0 - 0.8 + rng.range(0, 1.5); t < t1; t += rng.range(1.2, 2.8) / clamp(O.ripples * 2, 0.25, 4))
      rips.push({
        t,
        i: (rng() * n) | 0,
        set: false,
        x: 0,
        y: 0,
        z: 0,
        amp: Math.min(0.6, 0.25 + 0.3 * O.ripples),
        sign: rng() < 0.5 ? -1 : 1,
      });
  }
  const grid = makeGrid(n),
    dmin = Math.min(0.7 * L, dsep * 0.6);
  const waveAtt = 1 / Math.max(0.3, O.waveReach);
  const every = Math.max(1, Math.round(0.1 / dt));
  const M = newManta(),
    M2 = newManta(),
    tla = Math.max(0.1, Math.min(O.lookahead, 2));
  const fpt = [0, 0, 0];
  let wasOn = false,
    nextCas = -1e9,
    casId = 0,
    cas = [];
  readManta(env, tStart, M, O);
  const extra = (env.extraBodies || []).map((fn) => {
    const e = { manta: fn };
    return {
      e,
      M: readManta(e, tStart, newManta(), O),
      MO: Z(10),
      FL: Z(3),
      WP: Z(3),
      FF: Z(3),
      commit: Z(),
      commitU: Z(),
      MF: new Float64Array(48),
    };
  });
  const KEYS = ['MO', 'FL', 'WP', 'FF', 'commit', 'commitU', 'MF'];
  const own = {};
  for (const k of KEYS) own[k] = X[k];
  const total = nPre + rec.nS,
    nT = Math.max(1, Math.round(T / dt));
  for (let step = 0; step < total; step++) {
    const t = tStart + step * dt;
    if (M.on) keepOut(M, P, n, O.keepOutPad * L);
    for (const x of extra) if (x.M.on) keepOut(x.M, P, n, O.keepOutPad * L);
    if (step >= nPre) {
      rec.put(step - nPre, P, X.outV, X.yr, X.al);
      if (step === total - 1) break;
    }
    const tn = t + dt,
      sPrev = sC;
    sC = G.sAt(tn);
    const vg = clamp((sC - sPrev) / dt, 0, speed * 4 + 4),
      vref = Math.max(vg, 0.45 * speed);
    G.at(sC, g);
    fr[0] = t;
    fr[1] = dt;
    fr[2] = sC;
    fr[3] = vg;
    fr[4] = vref;
    fr[11] = t - t0;
    let o0 = 0,
      o1 = 0,
      o2 = 0;
    for (let j = 0; j < nl; j++) {
      const l = lobes[j];
      lo[j * 3] = A * 0.06 * irr * Math.sin(t * l.f1 + l.p1);
      lo[j * 3 + 1] = B * 0.2 * irr * Math.sin(t * l.f2 + l.p2);
      lo[j * 3 + 2] = H * 0.18 * irr * Math.sin(t * l.f3 + l.p3);
      o0 += lo[j * 3] / nl;
      o1 += lo[j * 3 + 1] / nl;
      o2 += lo[j * 3 + 2] / nl;
    }
    for (let j = 0; j < nl; j++) {
      lo[j * 3] -= o0;
      lo[j * 3 + 1] -= o1;
      lo[j * 3 + 2] -= o2;
    }
    fr[5] = 0;
    if (G.focus) {
      const w = Math.min(1.5, G.focus(tn, fpt) * O.focusStrength);
      if (w > 0.01) {
        const dx = fpt[0] - g[0],
          dz = fpt[2] - g[2],
          m = Math.min(1, w);
        fr[5] = w;
        fr[6] = clamp(dx * g[3] + dz * g[5], -A, A);
        fr[7] = clamp(dx * g[5] - dz * g[3], -B, B);
        fr[8] = clamp(fpt[1] - g[1], -H * 1.2, H * 1.2);
        lo[pj3] = mix(lo[pj3], fr[6] - primary.A, m);
        lo[pj3 + 1] = mix(lo[pj3 + 1], fr[7] - primary.B, m);
        lo[pj3 + 2] = mix(lo[pj3 + 2], fr[8] - primary.H, m);
      }
    }
    for (let j = 0; j < 5; j++) X.FW[j * 5 + 4] = fw[j][0] * t + fw[j][1];
    X.key = (seed & 0xffff) * 7 + (T > 0 ? ((Math.round(t / dt) % nT) + nT) % nT : step) * 3;
    if (step % every === 0) {
      buildGrid(grid, n, Math.max(Rn, 0.03), P, V, X.wave);
      neighbours(grid, n, Rn, dsep, dmin, pers, X.wave, waveAtt, X.nb, (step / every) | 0);
    }
    locate(X);
    centerFlow(X);
    const kt = 0.35 * dt * Math.min(1.5, O.follow) * (fr[5] > 0 ? 0.2 : 1);
    fr[9] = clamp(fr[9] + fr[12] * kt, -0.3 * vref, 0.3 * vref);
    fr[10] = clamp(fr[10] + fr[13] * kt, -0.2 * vref, 0.2 * vref);
    readManta(env, tn, M, O);
    if (M.on && O.avoid > 0) {
      approachFrame(X.MF, M, readManta(env, tn + tla, M2, O), g, vg, vref, O, L, F, CE, A, B, H);
      mantaField(X);
      wasOn = true;
      if (O.flash > 0 && O.waveReach > 0 && O.waveEvery > 0 && t >= nextCas && step % every === 0) {
        let hits = 0,
          pick = -1,
          best = 0;
        for (let i = 0; i < n; i++)
          if (X.MO[i * 10 + 6] > 0.6) {
            hits++;
            const sc = rng();
            if (sc > best) {
              best = sc;
              pick = i;
            }
          }
        if (hits > Math.max(4, n * 0.005)) {
          cas.push({ id: ++casId, age: 0, x: P[pick * 3], y: P[pick * 3 + 1], z: P[pick * 3 + 2] });
          nextCas = t + O.waveEvery * rng.range(0.7, 1.4);
        }
      }
    } else if (wasOn) {
      X.MO.fill(0);
      X.WP.fill(0);
      X.FF.fill(0);
      X.commit.fill(0);
      X.commitU.fill(0);
      wasOn = false;
    }
    for (const x of extra) {
      readManta(x.e, tn, x.M, O);
      if (!x.M.on || !(O.avoid > 0) || Math.hypot(x.M.p[0] - g[0], x.M.p[2] - g[2]) > 16 + A) continue;
      approachFrame(x.MF, x.M, readManta(x.e, tn + tla, M2, O), g, vg, vref, O, L, F, CE, A, B, H);
      for (const k of KEYS) X[k] = x[k];
      mantaField(X);
      for (const k of KEYS) X[k] = own[k];
      const a = own.MO,
        b = x.MO;
      for (let i = 0; i < n; i++) {
        const o = i * 10;
        if (b[o + 9] + b[o + 6] <= a[o + 9] + a[o + 6]) continue;
        for (let j = 0; j < 10; j++) a[o + j] = b[o + j];
        for (let j = 0; j < 3; j++) own.FL[i * 3 + j] = x.FL[i * 3 + j];
      }
    }
    alarmStep(X);
    if (cas.length) {
      for (const c of cas) {
        c.x += g[3] * vg * dt;
        c.z += g[5] * vg * dt;
      }
      cascade(X, cas);
      cas = cas.filter((c) => 0.4 + c.age * cfg[36] < cfg[35]);
      if (!cas.length) X.cas.fill(0);
    }
    if (rips.length) {
      for (const r of rips)
        if (!r.set && t >= r.t) {
          r.set = true;
          G.at(sC + 0.6 * A, g2);
          r.x = mix(P[r.i * 3], g2[0], 0.6);
          r.y = mix(P[r.i * 3 + 1], g2[1], 0.6);
          r.z = mix(P[r.i * 3 + 2], g2[2], 0.6);
          r.c = clamp(6 * speed, 2, 10);
          r.R = clamp(1.3 * A, 2, 8);
        }
      for (const r of rips)
        if (r.set) {
          r.x += g[3] * vg * dt;
          r.z += g[5] * vg * dt;
        }
      ripples(X, rips, t);
    }
    if (flowE) {
      flowE.sample(P, tn);
      carry(X);
    }
    steer(X);
    bounds(X);
    move(X);
  }
}

function keepOut(M, P, n, pad) {
  const R = Math.max(M.rx, M.ry, M.rz) + pad + 0.01;
  for (let i = 0; i < n * 3; i += 3) {
    const dx = P[i] - M.p[0];
    if (dx > R || dx < -R) continue;
    pushOut(M, P, i, pad);
  }
}

function approachFrame(MF, M, M2, g, vg, vref, O, L, F, CE, A, B, H) {
  let ax = M.v[0] - g[3] * vg,
    ay = M.v[1] - g[4] * vg,
    az = M.v[2] - g[5] * vg;
  let vc = Math.hypot(ax, ay, az);
  if (vc > 0.25) {
    ax /= vc;
    ay /= vc;
    az /= vc;
  } else {
    ax = M.f[0];
    ay = M.f[1];
    az = M.f[2];
    vc = 0.25;
  }
  let ux = M.u[0],
    uy = M.u[1],
    uz = M.u[2];
  let qx = uy * az - uz * ay,
    qy = uz * ax - ux * az,
    qz = ux * ay - uy * ax,
    l = Math.hypot(qx, qy, qz);
  if (l < 1e-3) {
    qx = M.r[0];
    qy = M.r[1];
    qz = M.r[2];
    l = 1;
  }
  qx /= l;
  qy /= l;
  qz /= l;
  ux = ay * qz - az * qy;
  uy = az * qx - ax * qz;
  uz = ax * qy - ay * qx;
  const sup = (x, y, z) =>
    Math.hypot(
      M.rx * (x * M.r[0] + y * M.r[1] + z * M.r[2]),
      M.ry * (x * M.u[0] + y * M.u[1] + z * M.u[2]),
      M.rz * (x * M.f[0] + y * M.f[1] + z * M.f[2]),
    );
  const cl = O.clearance;
  const wideK = clamp(1.3 - O.sideways, 0, 1);
  const rb = sup(qx, qy, qz) + cl * 0.7 + 0.2 * L;
  const across = Math.abs(qx * g[3] + qz * g[5]),
    half = Math.sqrt((across * A) ** 2 + (1 - across * across) * B * B);
  const rq = rb + (0.5 + Math.max(0, Math.min(half, 2 * B) * 0.9 - rb) * 0.6) * O.cavityWidth * wideK;
  const ru = sup(ux, uy, uz) + cl * 0.45 + O.cavityHeight * clamp(H / 1.8, 0.6, 1.2),
    ra = sup(ax, ay, az) + cl * 0.5;
  const nose = ra + clamp(vc * O.lookahead, 1.0, 7),
    tail = ra + clamp((vc * 0.7) / clamp(O.closeBehind, 0.4, 2.5), 0.8, 4);
  const split =
    -O.sideBias * 0.6 * ru * (uy >= 0 ? 1 : -1) +
    clamp(0.4 * ((g[0] - M.p[0]) * ux + (g[1] - M.p[1]) * uy + (g[2] - M.p[2]) * uz), -0.3 * ru, 0.3 * ru);
  let kq = 0,
    ku = 0;
  const tf = Math.max(0.1, Math.min(O.lookahead, 2));
  if (M2.on) {
    const ex = M2.p[0] - M.p[0] - M.v[0] * tf,
      ey = M2.p[1] - M.p[1] - M.v[1] * tf,
      ez = M2.p[2] - M.p[2] - M.v[2] * tf,
      dd = Math.max(0.5, vc * tf) ** 2;
    kq = clamp((ex * qx + ey * qy + ez * qz) / dd, -0.3, 0.3);
    ku = clamp((ex * ux + ey * uy + ez * uz) / dd, -0.3, 0.3);
  }
  const wide = Math.max(nose, tail) + 2.2 * rq + O.waveReach + 1;
  MF.set([
    M.p[0],
    M.p[1],
    M.p[2],
    ax,
    ay,
    az,
    qx,
    qy,
    qz,
    ux,
    uy,
    uz,
    rq,
    ru,
    ra,
    nose,
    tail,
    vc,
    kq,
    ku,
    wide * wide,
    ...M.r,
    ...M.u,
    ...M.f,
    M.rx,
    M.ry,
    M.rz,
    vref,
    split,
    1,
    1,
    rq,
  ]);
  const below = (M.p[1] - F.at(M.p[0], M.p[2]) - O.floorClearance) / ru,
    above = (CE.at(M.p[0], M.p[2]) - O.ceilingClearance - M.p[1]) / ru;
  const kd = sstep(0.75, 1.35, below),
    kuu = sstep(0.75, 1.35, above);
  MF[35] = uy >= 0 ? kd : kuu;
  MF[36] = uy >= 0 ? kuu : kd;
  MF[37] = rb;
  MF[38] = (0.6 * ru + 0.3) / clamp(O.rimPack, 0.4, 2.5);
  MF[39] = cl * 0.6 + 0.1;
  MF[40] = MF[39] + Math.max(0.1, O.alarmReach);
}
