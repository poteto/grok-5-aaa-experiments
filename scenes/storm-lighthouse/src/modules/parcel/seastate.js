import { makeRng } from '../../lib/rng.js';
import { SCENE } from '../../sceneDesc.js';

export const LOOP = SCENE.duration;
export const GRID = 256;
export const GRAV = 9.81;
const TAU = Math.PI * 2;
const W0 = TAU / LOOP;

export const BANDS = [
  { size: 912, turn: 0.0, chop: 1.4, lean: 0.55, mss: 0 },
  { size: 228, turn: 0.0, chop: 1.3, lean: 0.4, mss: 0.034 },
  { size: 41.3, turn: 0.61, chop: 1.4, lean: 0.4, mss: 0.03 },
  { size: 7.7, turn: -0.83, chop: 1.0, lean: 0.0, mss: 0.016 },
];

const CUTS = [0, TAU / 38, TAU / 8.2, TAU / 1.55, TAU / 0.09];

export const SEA_HS = SCENE.sea.significantHeight * 1.15;
const wl = Math.hypot(SCENE.wind.dir[0], SCENE.wind.dir[1]);
export const WIND = [SCENE.wind.dir[0] / wl, SCENE.wind.dir[1] / wl];
const WIND_ANGLE = Math.atan2(WIND[1], WIND[0]);

const SYSTEMS = [
  { share: 0.58, tp: 9.8, gamma: 2.6, off: -0.08, s: 15.0, tail: 1.2 },
  { share: 0.3, tp: 8.2, gamma: 2.8, off: 0.4, s: 14.0, tail: 1.0 },
  { share: 0.12, tp: 11.6, gamma: 3.0, off: -0.55, s: 14.0, tail: 0.4 },
];

export const PLACEMENT = { x: 552, z: 228, t: 8.5 };

export const STAGED = [
  [-26, -6, 0.4, 6.0],
  [-22, 12, 0.6, 4.5],
  [-52, 60, 1.5, 7.0],
  [-26, -14, 7.2, -4.5],
  [-26, -14, 10.3, 7.5],
  [-56, -14, 7.0, 5.0],
  [-4, 42, 8.5, 4.0],
];

function condition(modes, points, variance) {
  const n = points.length;
  if (!n) return;
  const ph = (m, p) => m.kx * p[0] + m.kz * p[1] - m.cyc * W0 * p[2];
  const M = modes.slice(0, 600);
  const cs = points.map((p) => {
    const c = new Float64Array(M.length),
      s = new Float64Array(M.length);
    M.forEach((m, i) => {
      const a = ph(m, p);
      c[i] = Math.cos(a);
      s[i] = Math.sin(a);
    });
    return { c, s };
  });
  let vm = 0;
  for (const m of M) vm += m.e;
  const A = points.map((p, i) => {
    const row = new Float64Array(n + 1);
    for (let j = 0; j < n; j++) {
      let v = 0;
      for (let k = 0; k < M.length; k++) v += M[k].e * (cs[i].c[k] * cs[j].c[k] + cs[i].s[k] * cs[j].s[k]);
      row[j] = v;
    }
    row[i] += 0.15 * vm;
    let h = 0;
    M.forEach((m, k) => {
      h += 2 * (m.re * cs[i].c[k] - m.im * cs[i].s[k]);
    });
    row[n] = p[3] - h;
    return row;
  });
  for (let i = 0; i < n; i++)
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = A[r][i] / A[i][i];
      for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c];
    }
  M.forEach((m, k) => {
    for (let i = 0; i < n; i++) {
      const l = (A[i][n] / A[i][i]) * m.e * 0.5;
      m.re += l * cs[i].c[k];
      m.im -= l * cs[i].s[k];
    }
  });
  let v = 0;
  for (const m of modes) v += 2 * (m.re * m.re + m.im * m.im);
  const f = Math.sqrt(variance / v);
  for (const m of modes) {
    m.re *= f;
    m.im *= f;
    m.e = 2 * (m.re * m.re + m.im * m.im);
  }
}

function jonswap(w, wp, gamma) {
  const r = w / wp;
  if (r < 0.6) return 0;
  const sig = r <= 1 ? 0.07 : 0.09;
  const peak = Math.pow(gamma, Math.exp(-((r - 1) ** 2) / (2 * sig * sig)));
  return Math.pow(r, -5) * Math.exp(-1.25 / r ** 4) * peak;
}

function lgamma(z) {
  const c = [
    76.18009172947146, -86.50532032941678, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2,
    -0.5395239384953e-5,
  ];
  let y = z,
    x = 1.000000000190015;
  for (const v of c) x += v / ++y;
  const t = z + 5.5;
  return 0.5 * Math.log(TAU) + (z + 0.5) * Math.log(t) - t + Math.log(x / z);
}
function cos2s(theta, s) {
  const q = Math.exp(lgamma(s + 1) - lgamma(s + 0.5)) / (2 * Math.sqrt(Math.PI));
  return q * Math.pow(Math.abs(Math.cos(theta / 2)), 2 * s);
}
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wrapAngle = (a) => a - TAU * Math.round(a / TAU);

function spread(sys, r, theta) {
  const s = Math.max(1.3, sys.s * (r < 1 ? r ** 4 : r ** -2.2));
  const th = wrapAngle(theta - WIND_ANGLE - sys.off);
  const lobe = 0.62 * Math.min(1, Math.max(0, (r - 1.8) / 3));
  let d = lobe > 0 ? 0.5 * (cos2s(wrapAngle(th - lobe), s * 1.6) + cos2s(wrapAngle(th + lobe), s * 1.6)) : cos2s(th, s);
  const iso = 0.01 + 0.16 * Math.min(1, Math.max(0, (r - 2) / 6));
  return (1 - iso) * d + iso / TAU;
}

export function buildSpectrum(seed, place = PLACEMENT, staged = STAGED) {
  const rng = makeRng(seed * 7919 + 4241);
  const target = (SEA_HS / 4) ** 2;
  const norm = SYSTEMS.map((sys) => {
    const wp = TAU / sys.tp;
    let sum = 0;
    for (let w = 0.3; w < 30; w *= 1.01) sum += jonswap(w, wp, sys.gamma) * w * 0.01;
    return (sys.share * target) / sum;
  });
  const bands = BANDS.map((b, bi) => {
    const dk = TAU / b.size,
      n = GRID;
    const re = new Float32Array(n * n),
      im = new Float32Array(n * n),
      cyc = new Float32Array(n * n);
    const r = rng.fork('band' + bi);
    const kmax = Math.min(CUTS[bi + 1], dk * 110);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const mi = i < n / 2 ? i : i - n,
          mj = j < n / 2 ? j : j - n;
        const kx = mi * dk,
          kz = mj * dk,
          k = Math.hypot(kx, kz);
        if (k < CUTS[bi] || k >= kmax || k === 0) continue;
        const w = Math.sqrt(GRAV * k);
        const theta = Math.atan2(kz, kx) + b.turn;
        let e = 0;
        SYSTEMS.forEach((sys, si) => {
          const wp = TAU / sys.tp,
            rr = w / wp;
          let S = jonswap(w, wp, sys.gamma) * norm[si];
          if (rr > 1.5) S *= sys.tail + (1 - sys.tail) * Math.exp(-(rr - 1.5) * 2);
          if (S > 0) e += S * spread(sys, rr, theta);
        });
        const varr = ((e * (GRAV / (2 * w))) / k) * dk * dk;
        if (w < 1.6 * W0) continue;
        const amp = Math.sqrt(varr / 2);
        const o = j * n + i;
        let g1 = r.gauss(),
          g2 = r.gauss();
        if (bi === 0) {
          const m = Math.hypot(g1, g2) / Math.SQRT2;
          const f = ((0.55 + 0.45 * Math.min(m, 1.8)) / Math.max(m, 1e-3)) * 1.02;
          g1 *= f;
          g2 *= f;
        }
        re[o] = g1 * Math.SQRT1_2 * amp;
        im[o] = g2 * Math.SQRT1_2 * amp;
        cyc[o] = Math.max(1, Math.round(w / W0));
      }
    return { ...b, dk, re, im, cyc, kmax };
  });
  const scales = [];
  let rest = target;
  for (let bi = bands.length - 1; bi >= 0; bi--) {
    const b = bands[bi];
    let m0 = 0,
      m2 = 0;
    for (let o = 0; o < b.re.length; o++) {
      if (!b.cyc[o]) continue;
      const i = o % GRID,
        j = (o / GRID) | 0,
        mi = i < GRID / 2 ? i : i - GRID,
        mj = j < GRID / 2 ? j : j - GRID;
      const e = 2 * (b.re[o] ** 2 + b.im[o] ** 2);
      m0 += e;
      m2 += e * (mi * mi + mj * mj) * b.dk * b.dk;
    }
    const f = b.mss ? b.mss / m2 : rest / m0;
    rest -= f * m0;
    scales[bi] = Math.sqrt(f);
  }
  const data = new Float32Array(GRID * GRID * 8 * bands.length);
  const modes = [];
  bands.forEach((b, bi) => {
    const n = GRID,
      scale = scales[bi];
    let v = 0,
      mss = 0,
      steep = 0,
      vel = 0;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const o = j * n + i;
        if (!b.cyc[o]) continue;
        const mi = i < n / 2 ? i : i - n,
          mj = j < n / 2 ? j : j - n;
        const kx = mi * b.dk,
          kz = mj * b.dk,
          k = Math.hypot(kx, kz);
        const ph = kx * place.x + kz * place.z - b.cyc[o] * W0 * place.t;
        const c = Math.cos(ph) * scale,
          s = Math.sin(ph) * scale;
        const a = b.re[o] * c - b.im[o] * s,
          d = b.re[o] * s + b.im[o] * c;
        b.re[o] = a;
        b.im[o] = d;
        const e = 2 * (a * a + d * d);
        v += e;
        mss += e * k * k;
        vel += e * (b.cyc[o] * W0) ** 2;
        const len = TAU / k;
        const wg = bi === 1 ? sstep(18, 34, len) : sstep(320, 120, len) * 0.5 + 0.6 * (0.4 + 0.6 * sstep(38, 60, len));
        steep += e * (k * wg) ** 2;
        if (bi === 0) modes.push({ mi, mj, kx, kz, k, cyc: b.cyc[o], re: a, im: d, e });
      }
    b.variance = v;
    b.mss = mss;
    b.steepSd = Math.sqrt(steep);
    b.velSd = Math.sqrt(vel);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const o = j * n + i,
          q = ((n - j) % n) * n + ((n - i) % n);
        const mi = i < n / 2 ? i : i - n,
          mj = j < n / 2 ? j : j - n;
        const p = (bi * n * n + o) * 8;
        data[p] = b.re[o];
        data[p + 1] = b.im[o];
        data[p + 2] = b.re[q];
        data[p + 3] = -b.im[q];
        data[p + 4] = mi * b.dk;
        data[p + 5] = mj * b.dk;
        data[p + 6] = b.cyc[o] || b.cyc[q];
      }
  });
  modes.sort((a, b) => b.e - a.e);
  if (staged.length) {
    const b = bands[0],
      n = GRID;
    condition(modes, staged, b.variance);
    for (const m of modes) {
      const o = ((m.mj + n) % n) * n + ((m.mi + n) % n);
      b.re[o] = m.re;
      b.im[o] = m.im;
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const o = j * n + i,
          q = ((n - j) % n) * n + ((n - i) % n),
          p = o * 8;
        data[p] = b.re[o];
        data[p + 1] = b.im[o];
        data[p + 2] = b.re[q];
        data[p + 3] = -b.im[q];
      }
    modes.sort((a, b) => b.e - a.e);
  }
  return { bands, data, modes };
}
