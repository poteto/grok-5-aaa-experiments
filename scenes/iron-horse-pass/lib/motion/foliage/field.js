import { buildGusts, GAINS, GH } from './gusts.js';
export const TAU = Math.PI * 2;
export const SPECIES = { larch: 0, fir: 1, spruce: 2, pine: 3, snag: 4, log: 5, shrub: 6, scrub: 6 };
export const KIND = { tree: 0, shrub: 1, scrub: 1, grass: 2, branch: 3 };
export const SPEC = [
  [1.1, 0.95, 1.1, 0.78, 1.35, 0.75, 1.1, 0.19],
  [1.0, 1.0, 0.95, 0.86, 0.9, 0.3, 0.85, 0.17],
  [0.9, 1.0, 0.8, 0.82, 0.85, 0.45, 0.75, 0.17],
  [0.95, 0.82, 0.85, 0.78, 0.7, 0.1, 0.95, 0.2],
  [0.3, 1.6, 0.2, 1.8, 0.0, 0.0, 0.0, 0.08],
  [0.0, 1.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.1],
  [1.0, 1.0, 1.2, 1.4, 1.1, 0.2, 1.2, 0.45],
];
export const NM = 8;
export const BANK = 1 + 2 * NM;
export const O = { H: 0, SPEC: 12, BANK: 28 };
export const TREE_F = Array.from({ length: 16 }, (_, i) => 0.22 * Math.pow(1.5 / 0.22, i / 15));
export const B_GUST = 0,
  B_TREE = 1,
  B_BRANCH = 17,
  B_SHRUB = 18,
  B_GRASS = 19,
  B_FAR = 20,
  NBANK = 21;
O.DATA = O.BANK + NBANK * BANK;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, u) => a + (b - a) * u;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export function readWind(W) {
  const dx = W[0],
    dz = W[1],
    speed = W[2],
    n = Math.min(24, W[3] | 0 || 24);
  const kinds = [0, 1, 2, 3].map((k) => {
    const i = 8 + 12 * k;
    return {
      s0: W[i],
      ga: W[i + 1],
      gc: W[i + 2],
      u: W[i + 3],
      zeta: W[i + 4],
      flex: W[i + 5],
      uref: W[i + 6] || 10,
      expo: W[i + 7] || 1.5,
      limit: W[i + 8] || 0.5,
      h: W[i + 9],
    };
  });
  const modes = [];
  for (let i = 0; i < n; i++) {
    const o = 56 + 8 * i;
    modes.push({ kx: W[o], kz: W[o + 1], w: W[o + 2], ph: W[o + 3], ax: W[o + 4], az: W[o + 5], ay: W[o + 6] });
  }
  return { dx, dz, speed, z0: W[4], href: W[5], kinds, modes };
}
function fillKinds(w) {
  const D = [
    [0.0075, 10, 1.8, 0.12, 0.12, 15],
    [0.16, 10, 1.7, 0.45, 0.18, 1.2],
    [0.4, 7, 1.6, 0.7, 0.25, 0.6],
    [0.06, 10, 1.4, 0.3, 0.15, 12],
  ];
  const z0 = w.z0 || 0.1,
    hr = w.href || 10;
  w.z0 = z0;
  w.href = hr;
  w.kinds = D.map(([flex, uref, expo, limit, zeta, h]) => {
    const k = { flex, uref, expo, limit, zeta, h, u: (w.speed * Math.log((h + z0) / z0)) / Math.log((hr + z0) / z0) };
    [k.s0, k.ga, k.gc] = gains(k, k.u);
    return k;
  });
}
export const bend = (k, u) => k.limit * Math.tanh((k.flex / k.limit) * Math.pow(Math.max(u, 0) / k.uref, k.expo));
function gains(k, u) {
  if (u < 0.05) return [0, 0, 0];
  const e = 0.05 * u + 0.01,
    lo = Math.max(u - e, 0),
    s = bend(k, u);
  return [s, (bend(k, u + e) - bend(k, lo)) / (u + e - lo), s / u];
}
export function response(wind, kind, freq, exposure = 1, zetaK = 1) {
  const k = wind.kinds[kind],
    u = k.u * exposure,
    { dx, dz } = wind;
  const [s0, ga, gc] = exposure === 1 ? [k.s0, k.ga, k.gc] : gains(k, u);
  const w0 = TAU * freq,
    z = Math.min(0.95, k.zeta * zetaK);
  const m = wind.modes.map((q) => {
    const al = (q.ax * dx + q.az * dz) * ga,
      cr = (-q.ax * dz + q.az * dx) * gc;
    const A = w0 * w0 - q.w * q.w,
      B = 2 * z * w0 * q.w,
      g = (u * w0 * w0) / Math.hypot(A, B);
    return {
      kx: q.kx,
      kz: q.kz,
      w: q.w,
      ph: q.ph + Math.atan2(B, A),
      fx: (dx * al - dz * cr) * g,
      fz: (dz * al + dx * cr) * g,
    };
  });
  return { sx: dx * s0, sz: dz * s0, s0, m };
}
function reduce(r, n = NM, bias = () => 1) {
  const e = (q) => q.fx * q.fx + q.fz * q.fz;
  const tot = r.m.reduce((a, q) => a + e(q), 0);
  const top = [...r.m].sort((a, b) => e(b) * bias(b) - e(a) * bias(a)).slice(0, n),
    kept = top.reduce((a, q) => a + e(q), 0);
  const sc = kept > 0 ? Math.sqrt(tot / kept) : 0;
  return { ...r, rms: Math.sqrt(tot / 2), m: top.map((q) => ({ ...q, fx: q.fx * sc, fz: q.fz * sc })) };
}
export const treeFreq = (h) => clamp(0.0948 + 3.4317 / (0.65 * Math.max(h, 0.1)), 0.15, 2.0);
export const kindFreq = (k, h) => {
  h = Math.max(h, 0.1);
  return k === 0
    ? treeFreq(h)
    : k === 1
      ? clamp(2.2 / Math.sqrt(h), 0.8, 4)
      : k === 2
        ? clamp(1.4 / Math.sqrt(h), 1, 5)
        : clamp(2.55 * Math.pow(h, -0.59), 0.6, 6);
};
export const treeBin = (f) => clamp(Math.floor((Math.log(f / 0.22) / Math.log(1.5 / 0.22)) * 15 + 0.5), 0, 15);
export const sapling = (h) => 1 + 1.2 * (1 - smooth(2, 12, h));
function makeSlip(desc) {
  const V = desc.train.vehicles;
  let off = 0,
    hmax = 1,
    wsum = 0,
    open = 0;
  const faces = [];
  const H = (v) => v.height ?? 4,
    Ln = (v) => v.length ?? 13,
    hall = Math.max(1, ...V.map(H));
  const gaps = [];
  V.forEach((v, i) => {
    if (i > 0) {
      gaps.push(off);
      off += v.coupling?.gap ?? 0;
      if (H(V[i - 1]) < H(v) - 1) faces.push(off);
    }
    if (H(v) < 0.7 * hall) open += Ln(v);
    off += Ln(v);
    hmax = Math.max(hmax, H(v));
    wsum += (v.width ?? 3) * Ln(v);
  });
  const sj = desc.train.slipstream || {};
  return {
    gaps,
    len: off,
    halfw: (0.5 * wsum) / Math.max(off, 1),
    height: hmax,
    faces,
    gap: clamp(sj.gappiness ?? 0.4 + open / Math.max(off, 1), 0, 1),
    nosek: sj.nose ?? 0.8,
  };
}
function slipMean(S, a, d) {
  d = Math.max(d, 0);
  if (a < -12 || d > 14) return 0;
  const wall = mix(0.33, 0.55, S.gap),
    lam = mix(2, 2.8, S.gap),
    grow = (x) => 0.55 + 0.45 * smooth(0, 60, x);
  if (a <= S.len) {
    let u = a > 0 ? wall * grow(a) * Math.exp(-d / (lam * (0.6 + 0.4 * smooth(0, 80, a)))) * smooth(0, 6, a) : 0;
    const pulse = (x) => (x < 0 ? Math.exp(x / 1.6) : Math.exp(-x / 3.5));
    u += 1.6 * S.nosek * pulse(a - 1) * Math.exp(-d / 1.05);
    for (const f of S.faces) {
      const x = a - f;
      if (x > -5 && x < 12) u += 0.6 * pulse(x) * Math.exp(-d / 1.3);
    }
    return Math.min(u, 1.3);
  }
  const near = wall * grow(S.len) * Math.exp(-d / lam);
  const far =
    16 *
    Math.sqrt(clamp(S.len, 20, 600) / 181) *
    Math.pow(Math.max(a, 20), -0.85) *
    mix(0.85, 1, S.gap) *
    Math.exp(-d / 10);
  return mix(near, Math.min(far, 0.4), 1 - Math.exp(-(a - S.len) / 50)) * (1 - smooth(9, 14, d));
}
const WAKE_SETTLE = 2,
  WAKE_BODY = 0.145,
  WAKE_KICK = 0.37,
  WAKE_FALL = 1.3;
const wakeLeft = (S, a, v) => 1 - smooth(0, WAKE_SETTLE * v, a - S.len);
function wakeBend(S, a, d, v) {
  d = Math.max(d, 0);
  if (a < -4 || a > S.len + WAKE_SETTLE * v || d > 8) return 0;
  const c = (v / 6.4) ** 2,
    k = (2 * c) / (1 + c);
  const fall =
    Math.exp(-Math.max(d - 1, 0) / (WAKE_FALL * mix(0.85, 1.15, smooth(0, 80, a)))) *
    (d < 1 ? Math.exp(0.3 * (1 - d)) : 1);
  let gap = 1;
  for (const g of S.gaps) {
    const x = a - g - 1;
    if (x > -5 && x < 6) {
      gap = 1 + 0.25 * Math.exp((-x * x) / 5);
      break;
    }
  }
  const body = WAKE_BODY * gap * smooth(0, 8, a) * fall * wakeLeft(S, a, v);
  const x = (a - 1) / v / 0.25,
    kick =
      WAKE_KICK * clamp(0.8 + (0.2 * S.nosek) / 1.6, 0.8, 1.1) * Math.exp(-x * x) * Math.exp(-Math.max(d - 1, 0) / 1.3);
  return k * mix(0.9, 1, S.gap) * Math.sqrt(body * body + kick * kick);
}
function eddyTable(f0, hz, n, seed) {
  let h = seed >>> 0;
  const rnd = () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 2147483648 - 1;
  };
  const A = new Float32Array(n),
    w = TAU * f0,
    c = 2 * 0.35 * w,
    dt = 1 / hz;
  let x = 0,
    v = 0,
    e = 0,
    en = 0,
    tg = 0.6,
    left = 0;
  for (let i = -200; i < n; i++) {
    v += (-w * w * x - c * v + rnd() * w * w) * dt;
    x += v * dt;
    if (--left <= 0) {
      left = Math.round(hz * (0.7 + 0.9 * (rnd() + 1)));
      tg = rnd() < -0.3 ? 0.2 : 0.7 + 0.5 * (rnd() + 1);
    }
    e += (tg - e) * Math.min(1, dt * 4);
    if (i >= 0) {
      A[i] = x * e;
      en += A[i] * A[i];
    }
  }
  const k = 1 / Math.sqrt(en / n || 1);
  for (let i = 0; i < n; i++) A[i] *= k;
  return A;
}
const EDDY = 0.3;
function slipDist(S, lat, hgt) {
  const side = Math.max(Math.abs(lat) - S.halfw, 0),
    top = Math.max(hgt - S.height, 0) * 1.6,
    below = Math.max(-hgt - 0.5, 0) * 1.5;
  return Math.sqrt(side * side + top * top + below * below);
}
function slipPush(S, a, d) {
  const e = Math.exp(-d / 1.8);
  return (0.5 * Math.exp(-(((a - 0.5) / 1.8) ** 2)) - 0.25 * Math.exp(-(((a - 4.5) / 2.5) ** 2))) * S.nosek * e;
}
function bendDelta(k, ax, az, sx, sz, out) {
  const u0 = Math.hypot(ax, az),
    x = ax + sx,
    z = az + sz,
    u1 = Math.hypot(x, z);
  const b0 = u0 > 1e-6 ? bend(k, u0) / u0 : 0,
    b1 = u1 > 1e-6 ? bend(k, u1) / u1 : 0;
  out[0] = x * b1 - ax * b0;
  out[1] = z * b1 - az * b0;
  return out;
}
const curve = (c) => {
  if (c == null) return () => 1;
  if (typeof c === 'number') return () => c;
  const f = Array.from(c).flat();
  if (f.length < 2) return () => f[0] ?? 1;
  return (t) => {
    if (t <= f[0]) return f[1];
    for (let i = 2; i < f.length; i += 2)
      if (t <= f[i]) return mix(f[i - 1], f[i + 1], (t - f[i - 2]) / Math.max(f[i] - f[i - 2], 1e-9));
    return f[f.length - 1];
  };
};
function groundFn(desc, T) {
  const G = (desc.ground?.grids || []).filter((g) => g && g.data);
  if (!G.length) return T?.heightAt ? (x, z) => T.heightAt(x, z) : null;
  const samp = (g, x, z) => {
    const fx = clamp((x - g.origin[0]) / g.cell, 0, g.nx - 1),
      fz = clamp((z - g.origin[1]) / g.cell, 0, g.nz - 1);
    const i = Math.min(fx | 0, g.nx - 2),
      k = Math.min(fz | 0, g.nz - 2),
      u = fx - i,
      v = fz - k,
      o = k * g.nx + i,
      D = g.data;
    return mix(mix(D[o], D[o + 1], u), mix(D[o + g.nx], D[o + g.nx + 1], u), v);
  };
  return (x, z) => {
    for (const g of G)
      if (
        x >= g.origin[0] &&
        z >= g.origin[1] &&
        x <= g.origin[0] + g.cell * (g.nx - 1) &&
        z <= g.origin[1] + g.cell * (g.nz - 1)
      )
        return samp(g, x, z);
    return samp(G[G.length - 1], x, z);
  };
}
export const WL = 10,
  WLAT0 = -0.5,
  WDL = 0.9;
export const JL = 12,
  JDL = 0.75;
export function buildField(P, opts = {}, T = null) {
  const core = P.core,
    desc = P.desc || {};
  const wind = readWind(P.wind?.table?.length >= 248 ? P.wind.table : core.windTable);
  if (P.fallback || core.isFallback) fillKinds(wind);
  const gain = 1,
    emph = opts.emphasis ?? 1,
    wakeK = opts.wake ?? 1,
    turb = P.wind?.turbulence ?? desc.wind?.turbulence ?? 0.25;
  const lift = (target) =>
    wind.speed > 0.05 ? 1 + emph * Math.max(0, Math.min(target, 2 * wind.speed + 1) / wind.speed - 1) : 1;
  const eTree = lift(4.6),
    eBranch = lift(5),
    eShrub = lift(6.5),
    eGrass = lift(5.2);
  const dur = core.meta.duration || desc.duration || 35;
  const head = new Float32Array(O.DATA * 4),
    extra = [];
  const put = (i, a, b = 0, c = 0, d = 0) => {
    head[i * 4] = a;
    head[i * 4 + 1] = b;
    head[i * 4 + 2] = c;
    head[i * 4 + 3] = d;
  };
  const bank = (b, r, sf = 1, df = 1) => {
    const o = O.BANK + b * BANK;
    put(o, r.sx * sf, r.sz * sf, (r.rms || 0) * df, sf * r.s0);
    for (let i = 0; i < NM; i++) {
      const q = r.m[i] || { kx: 0, kz: 0, w: 0, ph: 0, fx: 0, fz: 0 };
      put(o + 1 + 2 * i, q.kx, q.kz, q.w, q.ph);
      put(o + 2 + 2 * i, q.fx * df, q.fz * df, q.fx * q.w * df, q.fz * q.w * df);
    }
  };
  let gk = Math.max(0.05, 2.5 * turb);
  {
    const raw = (x, z, t) =>
      wind.modes
        .slice(0, 6)
        .reduce((a, q) => a + (q.ax * wind.dx + q.az * wind.dz) * Math.cos(q.kx * x + q.kz * z - q.w * t + q.ph), 0);
    if (P.wind?.gust) {
      let num = 0,
        den = 0;
      for (let i = 0; i < 64; i++) {
        const x = i * 13.7 - 300,
          z = ((i * 7.1) % 200) - 100,
          t = i * 0.5,
          g = P.wind.gust(x, z, t) - 0.5,
          r = raw(x, z, t);
        if (Math.abs(g) < 0.45) {
          num += r * g;
          den += r * r;
        }
      }
      if (den > 0 && num > 0) gk = den / num;
    }
    const k = 1 / gk;
    const m = wind.modes
      .slice(0, 6)
      .map((q) => ({
        kx: q.kx,
        kz: q.kz,
        w: q.w,
        ph: q.ph,
        fx: (q.ax * wind.dx + q.az * wind.dz) * k,
        fz: (-q.ax * wind.dz + q.az * wind.dx) * k,
      }));
    bank(B_GUST, { sx: 0.5, sz: 0, s0: 0, rms: turb, m });
  }
  const ek = wind.speed > 0.05 ? clamp(emph, 0, 1) : 0,
    wStatic = 1,
    zEx = 1 + 0.4 * ek;
  const wDyn = 1 + 0.25 * ek,
    dtree = 1,
    tDyn = 1 + 0.6 * ek + 0.5 * clamp(emph - 1, 0, 1) * ek;
  TREE_F.forEach((f, i) => {
    bank(B_TREE + i, reduce(response(wind, 0, f, eTree, dtree)), gain * wStatic, gain * tDyn);
  });
  bank(B_BRANCH, reduce(response(wind, 3, kindFreq(3, 2.5), eBranch, zEx)), gain, gain * (1 + 0.5 * ek));
  bank(B_SHRUB, reduce(response(wind, 1, kindFreq(1, 1.0), eShrub)), gain * wStatic, gain * wDyn);
  bank(B_GRASS, reduce(response(wind, 2, kindFreq(2, 0.6), eGrass), NM), gain * wStatic, gain * wDyn);
  {
    const r = response(wind, 2, kindFreq(2, 0.6), eGrass);
    const slow = r.m.filter((q) => Math.hypot(q.kx, q.kz) < TAU / 5);
    bank(B_FAR, reduce(slow.length >= 3 ? { ...r, m: slow } : r, 6), gain, gain * wDyn * 1.2);
  }
  SPEC.forEach((s, i) => {
    put(O.SPEC + 2 * i, s[0], s[1], s[2], s[3]);
    put(O.SPEC + 2 * i + 1, s[4], s[5], s[6], s[7]);
  });
  const live =
    wind.speed > 0.05 ? clamp(Math.pow((wind.speed * eBranch) / 5, 1.2), 0, 3) * clamp(emph, 0, 2) ** 0.5 : 0;
  put(0, 0, 0, gain, 1);
  put(2, wind.dx, wind.dz, wind.speed, live);
  put(9, ek, Math.min(emph, 2), 0, 0);
  const z0 = Math.max(wind.z0, 0.005);
  put(10, z0, 1 / Math.log(((wind.href || 10) + z0) / z0), gk, 0);
  head[39] = clamp(1.4 * wind.speed, 1.5, 12) * 0.7;
  const alloc = (n) => {
    const a = O.DATA + extra.reduce((s, e) => s + e.length / 4, 0);
    const arr = new Float32Array(n * 4);
    extra.push(arr);
    return [a, arr];
  };
  const info = { eTree, eGrass, live, wake: false, jets: 0 };
  const gusty = (opts.gusts ?? 1) > 0 && ek > 0;
  if (gusty) {
    const g = buildGusts(wind),
      [go, arr] = alloc(g.data.length / 4);
    arr.set(g.data);
    head[43] = go;
    info.gusts = g.info;
    const K = { ...GAINS, ...(opts.gains || {}) };
    put(GH, K.grass, K.buff, K.trunk, K.branch);
    put(GH + 1, K.tbuff, K.sheen, K.wake, K.tsheen);
  }
  let tl = null;
  const hasTrain = desc.train && desc.train.vehicles?.length && core.meta.vehicles?.length;
  if (hasTrain && wakeK > 0 && !opts.noWake) {
    const S = makeSlip(desc);
    const HZ = 20,
      T0 = -6,
      NT = Math.ceil((dur - T0) * HZ) + 2;
    tl = {
      HZ,
      T0,
      NT,
      s: new Float64Array(NT),
      v: new Float64Array(NT),
      e: new Float64Array(NT),
      c: new Float64Array(NT),
    };
    for (let i = 0; i < NT; i++) {
      const q = core.trainAt(T0 + i / HZ);
      tl.s[i] = q.s;
      tl.v[i] = q.speed;
      tl.e[i] = q.effort;
      tl.c[i] = q.crank;
    }
    const tAt = sAtFn(tl);
    const sMin = Math.min(...tl.s) - S.len - 150,
      sMax = Math.max(...tl.s) + 20;
    const TDS = 2,
      tn = Math.ceil((sMax - sMin) / TDS) + 1;
    const trk = [];
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (let i = 0; i < tn; i++) {
      const f = core.trackAt(sMin + i * TDS),
        l = Math.hypot(f.forward[0], f.forward[2]) || 1;
      trk.push([f.position[0], f.position[1], f.position[2], f.forward[0] / l, f.forward[2] / l]);
      x0 = Math.min(x0, f.position[0]);
      x1 = Math.max(x1, f.position[0]);
      z0 = Math.min(z0, f.position[2]);
      z1 = Math.max(z1, f.position[2]);
    }
    const M = 20;
    x0 -= M;
    z0 -= M;
    x1 += M;
    z1 += M;
    let cell = 4;
    while (((x1 - x0) * (z1 - z0)) / (cell * cell) > 40000) cell *= 1.25;
    const nx = Math.ceil((x1 - x0) / cell) + 1,
      nz = Math.ceil((z1 - z0) / cell) + 1;
    const [go, G] = alloc(nx * nz);
    const best = new Float32Array(nx * nz).fill(1e18),
      bi = new Int32Array(nx * nz).fill(-1),
      R = Math.ceil(M / cell);
    for (let i = 0; i < tn; i += 2) {
      const ci = Math.round((trk[i][0] - x0) / cell),
        ck = Math.round((trk[i][2] - z0) / cell);
      for (let k = Math.max(0, ck - R); k <= Math.min(nz - 1, ck + R); k++)
        for (let j = Math.max(0, ci - R); j <= Math.min(nx - 1, ci + R); j++) {
          const ex = x0 + j * cell - trk[i][0],
            ez = z0 + k * cell - trk[i][2],
            d = ex * ex + ez * ez,
            o = k * nx + j;
          if (d < best[o]) {
            best[o] = d;
            bi[o] = i;
          }
        }
    }
    const fr = (s) => {
      const u = clamp((s - sMin) / TDS, 0, tn - 1.001),
        i = u | 0,
        w = u - i,
        a = trk[i],
        b = trk[i + 1];
      const fx = mix(a[3], b[3], w),
        fz = mix(a[4], b[4], w),
        l = Math.hypot(fx, fz);
      const over = (s - sMin) / TDS - u;
      return [
        mix(a[0], b[0], w) + (fx / l) * over * TDS,
        mix(a[1], b[1], w),
        mix(a[2], b[2], w) + (fz / l) * over * TDS,
        fx / l,
        fz / l,
      ];
    };
    for (let o = 0; o < nx * nz; o++) {
      const i = bi[o];
      if (i < 0) {
        G[o * 4 + 1] = 1e4;
        continue;
      }
      const x = x0 + (o % nx) * cell,
        z = z0 + ((o / nx) | 0) * cell;
      let s = sMin + i * TDS,
        f = trk[i];
      for (let it = 0; it < 3; it++) {
        s += (x - f[0]) * f[3] + (z - f[2]) * f[4];
        f = fr(s);
      }
      G[o * 4] = s;
      G[o * 4 + 1] = -(x - f[0]) * f[4] + (z - f[2]) * f[3];
      G[o * 4 + 2] = f[1];
      G[o * 4 + 3] = 1;
    }
    for (let o = 0; o < nx * nz; o++)
      if (bi[o] < 0) {
        const j = o % nx,
          k = (o / nx) | 0;
        let n = -1;
        for (const [a, b] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const jj = j + a,
            kk = k + b;
          if (jj >= 0 && kk >= 0 && jj < nx && kk < nz && bi[kk * nx + jj] >= 0) {
            n = bi[kk * nx + jj];
            break;
          }
        }
        if (n >= 0) {
          const f = trk[n],
            x = x0 + j * cell - f[0],
            z = z0 + k * cell - f[2];
          G[o * 4] = sMin + n * TDS + x * f[3] + z * f[4];
          G[o * 4 + 1] = -x * f[4] + z * f[3];
          G[o * 4 + 2] = f[1];
        } else G[o * 4] = sMin;
      }
    put(3, x0, z0, 1 / cell, nx);
    put(4, nz, go, 0, 0);
    const [to, TT] = alloc(tn);
    for (let i = 0; i < tn; i++) TT.set([trk[i][3], trk[i][4], trk[i][1], 0], i * 4);
    let vs = 0,
      vn = 0;
    for (let i = 0; i < NT; i++)
      if (T0 + i / HZ >= 0 && tl.v[i] > 0.5) {
        vs += tl.v[i];
        vn++;
      }
    const vref = clamp(vn ? vs / vn : 6, 2.5, 30);
    const A0 = -10,
      DA = 1,
      na = Math.ceil((S.len + 150 - A0) / DA) + 1;
    const [wo, WK] = alloc(na * 2 * WL);
    put(4, nz, go, wo, 0);
    put(5, A0, 1 / DA, na, vref);
    put(6, S.halfw, S.len, to, S.height);
    put(7, sMin, 1 / TDS, tn, wakeK * (gusty ? (opts.gains?.wake ?? GAINS.wake) : 1));
    const fmid = fr(tAt.s(dur / 2));
    const d2 = [0, 0];
    const kg = wind.kinds[2],
      ks = wind.kinds[1];
    const classes = [
      [kg, 0.6, 0.25 * 0.6, 0, 0, 2],
      [ks, 1.2, 0.45 * 1.2, 2, 0.6, 1],
    ];
    const ek1 = clamp(emph, 0, 1),
      emu = clamp(emph, 0, 2),
      WD = 12,
      WS = 0.75;
    let WT = null;
    if (emu > 0) {
      WT = new Float32Array(na * WD);
      for (let j = 0; j < WD; j++)
        for (let i = 0; i < na; i++) {
          const a = A0 + i * DA,
            d = j * WS;
          WT[i * WD + j] =
            wakeBend(S, a, d, vref) * (emu > 1 ? 1 + 0.3 * (emu - 1) : emu) * (1 - smooth(WD - 4, WD - 1, j));
        }
    }
    const wtab = (a, d) => {
      const fa = (a - A0) / DA;
      if (fa < 0 || fa >= na - 1) return 0;
      const fl = clamp(d / WS, 0, WD - 1.001),
        i = fa | 0,
        j = fl | 0,
        o = i * WD + j;
      return mix(mix(WT[o], WT[o + 1], fl - j), mix(WT[o + WD], WT[o + WD + 1], fl - j), fa - i);
    };
    const wpush = (a, d) => slipPush(S, a, Math.max(d, 0)) * 1.5;
    for (let side = 0; side < 2; side++) {
      const sg = side ? 1 : -1;
      for (const [k, h, r, ch, hgt, kn] of classes) {
        const ambA = (wind.dx * fmid[3] + wind.dz * fmid[4]) * k.u,
          ambO = (-wind.dx * fmid[4] + wind.dz * fmid[3]) * k.u * sg;
        const w0 = TAU * kindFreq(kn, h),
          lim = gusty ? Math.min(k.limit, 0.5) : k.limit * 1.2,
          zk = gusty ? Math.max(k.zeta, 0.35) : k.zeta;
        for (let j = 0; j < WL; j++) {
          const lat = S.halfw + WLAT0 + j * WDL,
            d = slipDist(S, Math.max(lat - 0.6 * r, 0), hgt);
          let x = 0,
            o = 0,
            vx = 0,
            vo = 0;
          const sub = Math.max(2, Math.ceil((w0 * (DA / vref)) / 0.3)),
            hh = DA / vref / sub;
          for (let i = 0; i < na; i++) {
            const a = A0 + i * DA;
            for (let q = 0; q < sub; q++) {
              const aa = a - DA + ((q + 1) * DA) / sub;
              const tail = aa - S.len;
              let u = slipMean(S, aa, d),
                p = u < 1e-3 ? 0 : slipPush(S, aa, d);
              if (u >= 1e-3 && tail > 0 && tail < 20) p -= 0.12 * Math.exp(-tail / 8) * Math.exp(-d / 2.5);
              if (u >= 1e-3) bendDelta(k, ambA, ambO, u * vref, p * vref, d2);
              else d2[0] = d2[1] = 0;
              if (WT) {
                const dd = Math.max(lat - S.halfw, 0),
                  b = wtab(aa, dd) * (ch ? SHRUB_K : 1),
                  keep = mix(1, wakeLeft(S, aa, vref), ek1);
                d2[0] *= keep;
                d2[1] *= keep;
                if (b > Math.hypot(d2[0], d2[1])) {
                  d2[0] = b;
                  d2[1] = b * clamp(wpush(aa, dd), -0.4, 0.6);
                }
              }
              vx += (w0 * w0 * (d2[0] - x) - 2 * zk * w0 * vx) * hh;
              vo += (w0 * w0 * (d2[1] - o) - 2 * zk * w0 * vo) * hh;
              x += vx * hh;
              o += vo * hh;
              const l = Math.hypot(x, o);
              if (l > lim) {
                x *= lim / l;
                o *= lim / l;
              }
            }
            const fade = 1 - smooth(na - 40, na - 1, i),
              idx = ((side * na + i) * WL + j) * 4 + ch;
            WK[idx] = x * fade;
            WK[idx + 1] = o * fade;
          }
        }
      }
    }
    info.wake = true;
    info.slip = S;
    info.vref = vref;
    {
      const [lo, TL] = alloc(NT);
      for (let i = 0; i < NT; i++) {
        TL[i * 4] = tl.s[i];
        TL[i * 4 + 1] = tl.v[i];
      }
      put(1, T0, HZ, NT, lo);
    }
    const verge = opts.noVerge ? null : usableVerge(P);
    if (verge)
      put(
        9,
        ek,
        Math.min(emph, 2),
        bakeVerge(
          P,
          verge,
          wind,
          dur,
          alloc,
          put,
          WT &&
            ((V, L, slot, st, hz, nt) => {
              const no = V.offsets.length,
                per = V.ns * no,
                w2 = (TAU * 2.6) ** 2,
                cz = 2 * 0.4 * TAU * 2.6,
                sub = Math.max(2, Math.ceil(30 / hz)),
                hh = 1 / hz / sub,
                pre = Math.round(hz * 2);
              const EN = 2048,
                EH = 24,
                tab = (f, sd) => [0, 1, 2, 3].map((k) => eddyTable(f, EH, EN, sd + k * 101)),
                EA = tab(1.6, 7),
                EB = tab(1.9, 33),
                EC = tab(0.35, 61);
              const NO = new Float32Array(nt + pre),
                SP = new Float32Array(nt + pre),
                PU = new Float32Array(na);
              for (let i = 0; i < nt + pre; i++) {
                const t = (i - pre) / hz;
                NO[i] = tAt.s(t);
                SP[i] = Math.pow(clamp(tAt.v(t) / vref, 0, 2), 0.8);
              }
              let tailFree = true;
              for (const j of desc.jets || []) {
                if (j.kind === 'stack' || (j.carrier ?? 0) < 0) continue;
                let off = 0;
                for (let i = 0; i < j.carrier && i < S.gaps.length; i++) off = S.gaps[i];
                if (S.len - off < 30) tailFree = false;
              }
              const LT = new Float32Array(na);
              for (let i = 0; i < na; i++) LT[i] = tailFree ? 1 - 0.85 * ek1 * (1 - wakeLeft(S, A0 + i * DA, vref)) : 1;
              for (let i = 0; i < na; i++) PU[i] = wpush(A0 + i * DA, 1);
              for (let i = 0; i < per * V.sides.length; i++) {
                const sd = V.sides[(i / per) | 0] < 0 ? -1 : 1,
                  s = V.s0 + (((i % per) / no) | 0) * V.ds,
                  dd = Math.max(V.offsets[i % no] - S.halfw, 0),
                  f = fr(s),
                  k0 = 12 + slot[i] * 2,
                  pe = Math.exp((-(dd - 1) * 0.75) / 1.8);
                const drop = f[1] - desc.plants[V.first + i].position[1];
                if (drop > 4.6 || drop < -S.height - 5) continue;
                const sh = Math.round((-s / (0.45 * vref)) * EH + (sd > 0 ? 0 : 700) + dd * 3),
                  u = (s - V.s0) / 5 + dd * 0.25,
                  ui = u & 3,
                  uj = (ui + 1) & 3,
                  uw = u - Math.floor(u),
                  ka = Math.cos(uw * 1.5708),
                  kb = Math.sin(uw * 1.5708);
                const A1 = EA[ui],
                  A2 = EA[uj],
                  B1 = EB[ui],
                  B2 = EB[uj],
                  C1 = EC[ui],
                  C2 = EC[uj];
                let x = 0,
                  o = 0,
                  vx = 0,
                  vo = 0;
                for (let q = 0; q < nt + pre; q++) {
                  const a = NO[q] - s;
                  if (a < A0 && Math.abs(x) + Math.abs(vx) < 1e-3) continue;
                  const t = (q - pre) / hz,
                    b = wtab(a, dd) * SP[q];
                  let ta = 0,
                    tb = 0;
                  if (a > S.len && q >= pre) {
                    const kl = LT[Math.min(na - 1, ((a - A0) / DA) | 0)],
                      d = k0 + (q - pre) * st * 4;
                    L[d] *= kl;
                    L[d + 1] *= kl;
                  }
                  if (b > 0) {
                    const ei = (t * EH + sh) & (EN - 1);
                    ta = clamp(
                      b * (1 + EDDY * (A1[ei] * ka + A2[ei] * kb) + 0.12 * (C1[ei] * ka + C2[ei] * kb)),
                      0,
                      0.6,
                    );
                    tb = b * (clamp(PU[((a - A0) / DA) | 0] * pe, -0.4, 0.6) + 0.12 * (B1[ei] * ka + B2[ei] * kb));
                  } else if (Math.abs(x) + Math.abs(vx) < 2e-3) {
                    x = o = vx = vo = 0;
                    continue;
                  }
                  for (let m = 0; m < sub; m++) {
                    vx += (w2 * (ta - x) - cz * vx) * hh;
                    vo += (w2 * (tb - o) - cz * vo) * hh;
                    x += vx * hh;
                    o += vo * hh;
                  }
                  if (q < pre) continue;
                  const wx = f[3] * x - f[4] * o * sd,
                    wz = f[4] * x + f[3] * o * sd,
                    d = k0 + (q - pre) * st * 4,
                    cx = L[d],
                    cz2 = L[d + 1];
                  if (cx === 0 && cz2 === 0) {
                    L[d] = wx;
                    L[d + 1] = wz;
                    continue;
                  }
                  const lw = Math.sqrt(wx * wx + wz * wz),
                    lc = Math.sqrt(cx * cx + cz2 * cz2),
                    l = Math.cbrt(lw * lw * lw + lc * lc * lc),
                    mx = wx * lw + cx * lc,
                    mz = wz * lw + cz2 * lc,
                    g = l / (Math.sqrt(mx * mx + mz * mz) || 1);
                  L[d] = mx * g;
                  L[d + 1] = mz * g;
                }
              }
            }),
        ),
        head[39],
      );
    const ground = verge ? null : groundFn(desc, T);
    const jets = (desc.jets || [])
      .filter((j) => (j.kind || 'cock') !== 'stack' && (j.carrier ?? 0) >= 0)
      .map((j) => {
        const dir = j.direction || [0.8, -0.35, 0.5],
          l = Math.hypot(...dir) || 1;
        let off = 0;
        const car = clamp(j.carrier ?? 0, 0, desc.train.vehicles.length - 1);
        for (let i = 0; i < car; i++)
          off += (desc.train.vehicles[i].length ?? 13) + (desc.train.vehicles[i + 1].coupling?.gap ?? 0);
        return {
          off,
          car,
          pos: j.position || [-3, 0.3, 1.07],
          dir: Array.from(dir, (v) => v / l),
          speed: j.speed ?? 130,
          dia: Math.max(0.002, j.diameter ?? 0.03),
          open: curve(j.open),
          pulse: j.pulse == null ? NaN : j.pulse,
          effort: j.followEffort ?? true,
          reach: clamp(j.reach ?? 10, 0.5, 18),
          linger: clamp(j.linger ?? 0, 0, 20),
        };
      });
    const linger = Math.max(0, ...jets.map((j) => j.linger));
    const bents = desc.trestle?.bents,
      deck = bents?.length ? [bents[0].s, bents[bents.length - 1].s] : null,
      dTop = -Math.abs(desc.trestle?.deckDepth ?? 0.14),
      dHalf = desc.trestle?.deckHalfWidth ?? 1.6;
    if (jets.length && ground) {
      const JS = 20;
      const steps = [];
      let ja = 1e9,
        jb = -1e9;
      const jc = (u0, D, x) => u0 * Math.min(1, (6.2 * D) / Math.max(x, 1e-6)),
        jw = (D, x) => 0.5 * D + 0.11 * Math.max(x, 0);
      for (let t = -2; t <= dur; t += 1 / JS) {
        for (const J of jets) {
          let k = clamp(J.open(t), 0, 1);
          if (k <= 0.01) continue;
          if (J.effort) k *= 0.35 + 0.65 * Math.sqrt(Math.max(0, tAt.e(t)));
          if (!isNaN(J.pulse)) k *= 0.25 + 0.75 * Math.max(0, Math.sin(tAt.c(t) + J.pulse));
          const u = J.speed * k;
          if (u < 0.5) continue;
          const s = tAt.s(t) - J.off + J.pos[0],
            f = fr(s);
          const X = f[0] - f[4] * J.pos[2],
            Y = f[1] + J.pos[1],
            Z = f[2] + f[3] * J.pos[2];
          const DX = f[3] * J.dir[0] - f[4] * J.dir[2],
            DY = J.dir[1],
            DZ = f[4] * J.dir[0] + f[3] * J.dir[2];
          let hit = 1e9,
            pass = 0;
          if (DY < -0.02)
            for (let x = 0.1; x < 12; x += 0.15) {
              const ss = s + J.dir[0] * x,
                ll = J.pos[2] + J.dir[2] * x,
                hh2 = J.pos[1] + DY * x;
              if (deck && ss >= deck[0] && ss <= deck[1] && Math.abs(ll) <= dHalf) {
                if (hh2 < dTop) {
                  hit = x;
                  pass = 0.4;
                  break;
                }
                continue;
              }
              if (Y + DY * x < ground(X + DX * x, Z + DZ * x)) {
                hit = x;
                break;
              }
            }
          const flat = Math.hypot(DX, DZ) || 1e-9;
          steps.push({
            t,
            s,
            lat: J.pos[2],
            X,
            Y,
            Z,
            DX,
            DY,
            DZ,
            u,
            hit,
            D: J.dia,
            reach: J.reach,
            uh: hit < 1e8 ? jc(u, J.dia, hit) * (1 - pass) : 0,
            b0: hit < 1e8 ? jw(J.dia, hit) : 0,
            fl: flat,
            fx: DX / flat,
            fz: DZ / flat,
          });
          ja = Math.min(ja, s - 8);
          jb = Math.max(jb, s + 14);
        }
      }
      if (steps.length) {
        info.jets = jets.length;
        ja = Math.max(ja, sMin);
        jb = Math.min(jb, sMax);
        const jds = Math.max(0.75, (jb - ja) / 240),
          jn = Math.ceil((jb - ja) / jds) + 1;
        const [jo, JT] = alloc(jn * 2 * JL);
        const tau = opts.linger ?? (linger > 0 ? linger : 1.2);
        put(4, nz, go, wo, jo);
        put(8, ja, 1 / jds, jn, tau);
        const bucket = Array.from({ length: jn }, () => []);
        for (const q of steps) {
          const R2 = Math.min(10, q.reach + (q.hit < 1e8 ? q.hit : 6));
          for (
            let i = Math.max(0, Math.floor((q.s - R2 - ja) / jds));
            i <= Math.min(jn - 1, Math.ceil((q.s + R2 - ja) / jds));
            i++
          )
            bucket[i].push(q);
        }
        const HS = [0.1, 0.3, 0.5];
        for (let i = 0; i < jn; i++) {
          const s = ja + i * jds,
            f = fr(s),
            B = bucket[i];
          for (let side = 0; side < 2; side++) {
            const sg = side ? 1 : -1;
            const ambA = (wind.dx * f[3] + wind.dz * f[4]) * kg.u,
              ambO = (-wind.dx * f[4] + wind.dz * f[3]) * kg.u * sg;
            for (let j = 0; j < JL; j++) {
              const l = 0.75 + j * JDL,
                px = f[0] - f[4] * l * sg,
                pz = f[2] + f[3] * l * sg,
                gy = ground(px, pz);
              let peak = 0,
                pa = 0,
                po = 0,
                tOn = 1e9,
                tEnd = -1e9;
              let cur = -1e9,
                ma = 0,
                mo = 0;
              const flush = () => {
                const L2 = Math.hypot(ma, mo);
                if (L2 > 1e-6) {
                  const ue = Math.sqrt(L2);
                  bendDelta(kg, ambA, ambO, (ma / L2) * ue, (mo / L2) * ue, d2);
                  const tn2 = Math.hypot(d2[0], d2[1]);
                  if (ue > 4 && tn2 > 0.15) {
                    if (cur < tOn) tOn = cur;
                    if (tn2 >= 0.7 * peak) tEnd = cur;
                    if (tn2 > peak) {
                      peak = tn2;
                      pa = d2[0];
                      po = d2[1];
                    }
                  }
                }
                ma = mo = 0;
              };
              for (const q of B) {
                if (q.t !== cur) {
                  flush();
                  cur = q.t;
                }
                if (q.lat * sg < -0.2) continue;
                let lx = 0,
                  lz = 0,
                  ws = 0;
                for (const hy of HS) {
                  const py = gy + hy;
                  let vx = 0,
                    vz = 0,
                    vm = 0;
                  const rx = px - q.X,
                    ry = py - q.Y,
                    rz = pz - q.Z;
                  const x = rx * q.DX + ry * q.DY + rz * q.DZ;
                  if (x > 0 && x < q.hit + 0.3) {
                    const ex = rx - q.DX * x,
                      ey = ry - q.DY * x,
                      ez = rz - q.DZ * x,
                      r2 = ex * ex + ey * ey + ez * ez,
                      b = jw(q.D, x);
                    if (r2 < 9 * b * b) {
                      const c =
                        jc(q.u, q.D, x) *
                        Math.exp(-r2 / (b * b)) *
                        (1 - smooth(12, 18, x)) *
                        (q.reach < 10 ? 1 - smooth(0.6 * q.reach + 2, q.reach + 2, x) : 1);
                      vx = q.DX * c;
                      vz = q.DZ * c;
                      vm = vx * vx + vz * vz;
                    }
                  }
                  if (q.hit < 1e8) {
                    const hx = px - (q.X + q.DX * q.hit),
                      hz = pz - (q.Z + q.DZ * q.hit),
                      hg = py - (q.Y + q.DY * q.hit),
                      dist = Math.hypot(hx, hz);
                    if (dist > 1e-3 && dist < Math.min(10, q.reach) && hg > -0.5) {
                      const ux = hx / dist,
                        uz = hz / dist;
                      const bias = mix(1, Math.max(0.1, 1 + 1.6 * (ux * q.fx + uz * q.fz)), q.fl);
                      const th = q.b0 + 0.12 * dist,
                        hh3 = Math.max(hg, 0) / th;
                      const c =
                        q.uh *
                        (q.hit / (q.hit + dist)) *
                        bias *
                        Math.exp(-hh3 * hh3) *
                        smooth(0, Math.max(q.b0, 0.2), dist + 0.1) *
                        (1 - smooth(0.6 * q.reach, q.reach, dist));
                      if (c * c > vm) {
                        vx = ux * c;
                        vz = uz * c;
                        vm = c * c;
                      }
                    }
                  }
                  if (vm > 0) {
                    const sp = Math.sqrt(vm);
                    lx += vx * sp * hy;
                    lz += vz * sp * hy;
                  }
                  ws += hy;
                }
                lx /= ws;
                lz /= ws;
                ma += lx * f[3] + lz * f[4];
                mo += (-lx * f[4] + lz * f[3]) * sg;
              }
              flush();
              const o = ((side * jn + i) * JL + j) * 4;
              if (peak > 0) {
                const g = Math.min(peak, 0.75) / peak;
                JT[o] = pa * g;
                JT[o + 1] = po * g;
                JT[o + 2] = tOn;
                JT[o + 3] = Math.max(tEnd, tOn + 0.15);
              } else {
                const tt = tAt.t(s);
                JT[o + 2] = tt;
                JT[o + 3] = tt + 0.15;
              }
            }
          }
        }
        for (let side = 0; side < 2; side++)
          for (let j = 0; j < JL; j++) {
            const at = (i) => ((side * jn + i) * JL + j) * 4;
            for (let i = 0; i < jn; i++) {
              const o = at(i);
              if (JT[o] || JT[o + 1]) continue;
              for (const n of [i - 1, i + 1])
                if (n >= 0 && n < jn && (JT[at(n)] || JT[at(n) + 1])) {
                  JT[o + 2] = JT[at(n) + 2];
                  JT[o + 3] = JT[at(n) + 3];
                  break;
                }
            }
          }
      }
    }
  }
  let total = O.DATA;
  for (const e of extra) total += e.length / 4;
  const data = new Float32Array(total * 4);
  data.set(head);
  let o = head.length;
  for (const e of extra) {
    data.set(e, o);
    o += e.length;
  }
  const tAt = tl && sAtFn(tl);
  const setTime = (t, tp, g = 1) => {
    data[0] = t;
    data[1] = tp;
    data[2] = g;
  };
  info.verge = !!data[11 * 4 + 2];
  return { data, wind, info, setTime, gain, desc };
}
function usableVerge(P) {
  const V = P.verge,
    pl = P.desc?.plants;
  if (
    !V ||
    P.fallback ||
    !Array.isArray(pl) ||
    !(V.ns >= 2) ||
    !(V.offsets?.length >= 2) ||
    V.offsets.length > 8 ||
    !V.sides ||
    !P.core.out?.plants
  )
    return null;
  return pl[V.first + V.ns * V.offsets.length * V.sides.length - 1]?.position ? V : null;
}
function bakeVerge(P, V, wind, dur, alloc, put, more) {
  const core = P.core,
    no = V.offsets.length,
    cells = V.ns * 2 * no,
    stride = (cells + 1) >> 1;
  const hz = Math.max(4, Math.min(12, 6e5 / (cells * dur))),
    nt = Math.floor(dur * hz) + 1;
  const [lo, L] = alloc(3 + stride * nt);
  put(11, V.s0, 1 / V.ds, V.ns, lo);
  L.set([no, V.fade ?? 4, stride, hz]);
  V.offsets.forEach((o, i) => (L[4 + i] = o));
  const plants = P.desc.plants.slice(V.first, V.first + V.sides.length * V.ns * no),
    slot = new Int32Array(plants.length);
  plants.forEach((p, i) => {
    const sd = V.sides[(i / (V.ns * no)) | 0];
    slot[i] = (sd < 0 ? 0 : 1) * V.ns * no + (i % (V.ns * no));
  });
  const H = V.height || 0.7,
    NM_ALL = wind.modes.length,
    amb = new Float32Array(plants.length * NM_ALL * 4),
    st = new Float32Array(plants.length * 2),
    ready = new Uint8Array(plants.length);
  const cache = new Map(),
    keep = isFinite(P.t) ? P.t : 0,
    rot = new Float32Array(NM_ALL * 2);
  const prep = (i) => {
    const p = plants[i],
      k = KIND[p.kind] ?? 2,
      fq = p.freq || kindFreq(k, p.height),
      key = k + ':' + fq + ':' + (p.exposure ?? 1);
    let r = cache.get(key);
    if (!r) cache.set(key, (r = response(wind, k, fq, p.exposure ?? 1)));
    st[2 * i] = r.sx * p.height;
    st[2 * i + 1] = r.sz * p.height;
    for (let m = 0; m < NM_ALL; m++) {
      const q = r.m[m],
        ps = q.kx * p.position[0] + q.kz * p.position[2] + q.ph,
        c = Math.cos(ps) * p.height,
        sn = Math.sin(ps) * p.height,
        o = (i * NM_ALL + m) * 4;
      amb[o] = q.fx * c;
      amb[o + 1] = q.fx * sn;
      amb[o + 2] = q.fz * c;
      amb[o + 3] = q.fz * sn;
    }
    ready[i] = 1;
  };
  for (let f = 0; f < nt; f++) {
    const t = f / hz;
    core.evaluate(t, P.MASK?.plants ?? 16);
    const Q = core.out.plants,
      base = (3 + f * stride) * 4;
    for (let m = 0; m < NM_ALL; m++) {
      rot[2 * m] = Math.cos(wind.modes[m].w * t);
      rot[2 * m + 1] = Math.sin(wind.modes[m].w * t);
    }
    for (let i = 0; i < plants.length; i++) {
      const o = (V.first + i) * 8,
        mag = Q[o + 7];
      if (mag === 0) continue;
      if (!ready[i]) prep(i);
      let x = st[2 * i],
        z = st[2 * i + 1];
      for (let m = 0, q = i * NM_ALL * 4; m < NM_ALL; m++, q += 4) {
        const c = rot[2 * m],
          sn = rot[2 * m + 1];
        x += amb[q] * c + amb[q + 1] * sn;
        z += amb[q + 2] * c + amb[q + 3] * sn;
      }
      const ex = Q[o] - x,
        ez = Q[o + 2] - z,
        k = mag / (Math.hypot(ex, ez) || 1) / H,
        d = base + slot[i] * 2;
      L[d] = ex * k;
      L[d + 1] = ez * k;
    }
  }
  if (more && V.sides.length === 2) more(V, L, slot, stride, hz, nt);
  core.evaluate(keep);
  return nt;
}
function sAtFn(tl) {
  const g = (A, t) => {
    const u = clamp((t - tl.T0) * tl.HZ, 0, tl.NT - 1.001),
      i = u | 0;
    return A[i] + (A[i + 1] - A[i]) * (u - i);
  };
  return {
    s: (t) => g(tl.s, t),
    v: (t) => g(tl.v, t),
    e: (t) => g(tl.e, t),
    c: (t) => g(tl.c, t),
    t: (s) => {
      for (let i = 1; i < tl.NT; i++)
        if (tl.s[i] >= s) {
          const u = (s - tl.s[i - 1]) / Math.max(tl.s[i] - tl.s[i - 1], 1e-9);
          return tl.T0 + (i - 1 + clamp(u, 0, 1)) / tl.HZ;
        }
      return tl.T0 + tl.NT / tl.HZ;
    },
  };
}
export function evalBank(D, b, x, z, t, out = [0, 0, 0, 0]) {
  const o = (O.BANK + b * BANK) * 4;
  let px = D[o],
    pz = D[o + 1],
    vx = 0,
    vz = 0;
  for (let i = 0; i < NM; i++) {
    const q = o + 4 + i * 8,
      ph = D[q] * x + D[q + 1] * z + D[q + 3] - D[q + 2] * t,
      c = Math.cos(ph),
      s = Math.sin(ph);
    px += D[q + 4] * c;
    pz += D[q + 5] * c;
    vx += D[q + 6] * s;
    vz += D[q + 7] * s;
  }
  out[0] = px;
  out[1] = pz;
  out[2] = vx;
  out[3] = vz;
  return out;
}
function bil(D, o, stride, u, v, out) {
  for (let c = 0; c < 4; c++) {
    const a = D[o * 4 + c],
      b = D[o * 4 + 4 + c],
      e = D[(o + stride) * 4 + c],
      f = D[(o + stride) * 4 + 4 + c];
    out[c] = mix(mix(a, b, u), mix(e, f, u), v);
  }
  return out;
}
const jetEnv = (D, o, t) => smooth(D[o + 2] - 0.05, D[o + 2] + 0.2, t) * Math.exp(-Math.max(t - D[o + 3], 0) / D[35]);
function vergeAt(D, s, al, side, t, out) {
  const lo = D[47],
    h0 = lo * 4,
    no = D[h0],
    ns = D[46],
    st = D[h0 + 2],
    fu = clamp((s - D[44]) * D[45], 0, ns - 1.001),
    i = fu | 0;
  let k = 0;
  while (k < no - 2 && al > D[h0 + 5 + k]) k++;
  const fv = clamp((al - D[h0 + 4 + k]) / (D[h0 + 5 + k] - D[h0 + 4 + k]), 0, 1),
    fade = 1 - clamp((al - D[h0 + 3 + no]) / D[h0 + 1], 0, 1);
  const ft = clamp(t * D[h0 + 3], 0, D[38] - 1.001),
    fi = ft | 0,
    b = (side * ns + i) * no + k;
  out[0] = out[1] = 0;
  for (let q = 0; q < 8; q++) {
    const x = q & 1,
      y = (q >> 1) & 1,
      z = q >> 2,
      w = (x ? fv : 1 - fv) * (y ? fu - i : 1 - fu + i) * (z ? ft - fi : 1 - ft + fi) * fade;
    const o = (lo + 3 + (fi + z) * st) * 4 + 2 * (b + x + y * no);
    out[0] += D[o] * w;
    out[1] += D[o + 1] * w;
  }
  return out;
}
export const SHRUB_K = 0.12;
export const BUFFET = { along: 0.4, across: 0.35, f0: 1.5, jitter: 0.9 };
export function buffet(cx, cz, fx, fz, ph, own, t, k, out) {
  const l = Math.hypot(fx, fz);
  out[0] = out[1] = 0;
  if (l < 1e-4 || k <= 0) return out;
  const w = TAU * BUFFET.f0,
    w2 = TAU * (1.9 + 0.9 * own),
    q = cx * 1.9 + cz * 1.4 + BUFFET.jitter * Math.sin(ph),
    q2 = cx * 0.8 - cz * 1.6 + own * 20;
  const tail = Math.sin(w * t - q) + Math.sin(w * 1.13 * t - q * 1.3 + 1) + 0.8 * Math.sin(w2 * t + q2);
  const side =
    Math.sin(w * 1.07 * t - q + 2) + Math.sin(w * 0.93 * t - q * 0.7 + 4) + 0.8 * Math.sin(w2 * 1.09 * t + q2 * 1.7);
  const g = clamp(0.6 + 0.55 * Math.sin(1.9 * t - q * 0.37 + own * 5) + 0.4 * Math.sin(3.1 * t + q2 * 0.6), 0, 1.3);
  const m = ((k * g * l) / (1 + 1.2 * l)) * 0.55,
    a = (BUFFET.along * m * (tail * (1.05 + 0.2 * clamp(tail, -1, 1)))) / l,
    c = (BUFFET.across * m * side) / l;
  out[0] = fx * a - fz * c;
  out[1] = fz * a + fx * c;
  return out;
}
export function evalForced(D, x, y, z, t, h, shrubK, out = [0, 0]) {
  evalForcedRaw(D, x, y, z, t, h, shrubK, out);
  if (D[43] > 0) {
    const l2 = out[0] * out[0] + out[1] * out[1],
      k = 1 / Math.sqrt(Math.sqrt(1 + (l2 * l2) / 0.13));
    out[0] *= k;
    out[1] *= k;
  }
  return out;
}
function evalForcedRaw(D, x, y, z, t, h, shrubK, out) {
  out[0] = out[1] = 0;
  const nx = D[15];
  if (!nx) return out;
  const nz = D[16],
    gx = (x - D[12]) * D[14],
    gz = (z - D[13]) * D[14];
  if (gx < 0 || gz < 0 || gx >= nx - 1 || gz >= nz - 1) return out;
  const i = gx | 0,
    k = gz | 0,
    c = bil(D, D[17] + k * nx + i, nx, gx - i, gz - k, [0, 0, 0, 0]);
  const s = c[0],
    al = Math.abs(c[1]),
    rel = y + h - c[2];
  if (al > 12 || rel < -4 || y - c[2] > D[27] + 5) return out;
  const side = c[1] < 0 ? 0 : 1,
    K = D[31] * D[2];
  let vw = 0,
    vx = 0,
    vz = 0;
  if (D[46] > 0) {
    const s1 = D[44] + (D[46] - 1) / D[45];
    vw = smooth(D[44], D[44] + 6, s) * (1 - smooth(s1 - 6, s1, s));
    if (vw > 0) {
      vergeAt(D, s, al, side, t, out);
      const m = K * mix(1, SHRUB_K, shrubK);
      vx = out[0] * m;
      vz = out[1] * m;
      if (vw >= 1) {
        out[0] = vx;
        out[1] = vz;
        return out;
      }
    }
  }
  const ft = clamp((t - D[4]) * D[5], 0, D[6] - 1.001),
    to = (D[7] + (ft | 0)) * 4,
    nose = mix(D[to], D[to + 4], ft % 1),
    v = mix(D[to + 1], D[to + 5], ft % 1);
  let a = 0,
    o = 0;
  const na = D[22],
    fa = clamp((nose - s - D[20]) * D[21], 0, na - 1.001),
    fl = clamp((al - D[24] - WLAT0) / WDL, 0, WL - 1.001);
  const w = bil(D, D[18] + (side * na + (fa | 0)) * WL + (fl | 0), WL, fl % 1, fa % 1, [0, 0, 0, 0]);
  const sp = Math.pow(clamp(v / D[23], 0, 2.5), 1.5) * (1 - smooth(WL - 2.5, WL - 1, fl)) * (1 - smooth(0.5, 3, -rel));
  const cc = s - 0.5 * D[23] * t + side * 1.7,
    ed = 1 + 0.5 * Math.sin(cc * 0.83 + al * 0.7) + 0.3 * Math.sin(cc * 1.37 - al * 1.3);
  a = mix(w[0], w[2], shrubK) * sp * ed;
  o = mix(w[1], w[3], shrubK) * sp + Math.abs(a) * 0.3 * Math.sin(cc * 1.1 + 1.3 + al);
  const jn = D[34];
  if (jn > 0) {
    const fs = (s - D[32]) * D[33],
      fj = (al - 0.75) / JDL;
    if (fs >= 0 && fs < jn - 1 && fj < JL - 1) {
      const jj = clamp(fj, 0, JL - 1.001),
        b = D[19] + (side * jn + (fs | 0)) * JL + (jj | 0),
        uu = jj % 1,
        vv = fs % 1;
      let ja = 0,
        jo = 0;
      for (let q = 0; q < 4; q++) {
        const oo = (b + (q & 1) + (q >> 1) * JL) * 4,
          wt = (q & 1 ? uu : 1 - uu) * (q >> 1 ? vv : 1 - vv) * jetEnv(D, oo, t);
        ja += D[oo] * wt;
        jo += D[oo + 1] * wt;
      }
      const kj = mix(1, SHRUB_K, shrubK);
      ja *= kj;
      jo *= kj;
      const lw = Math.hypot(a, o),
        u = smooth(0.6 * lw, 1.4 * lw + 1e-4, Math.hypot(ja, jo));
      a = mix(a, ja, u);
      o = mix(o, jo, u);
    }
  }
  const ti = clamp(Math.floor((s - D[28]) * D[29] + 0.5), 0, D[30] - 1),
    q = (D[26] + ti) * 4,
    fx = D[q],
    fz = D[q + 1],
    sg = side ? 1 : -1;
  out[0] = mix((fx * a - fz * o * sg) * K, vx, vw);
  out[1] = mix((fz * a + fx * o * sg) * K, vz, vw);
  return out;
}
export { makeSlip, slipMean, slipPush };
