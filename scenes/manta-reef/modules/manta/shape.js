import { FORM, sculpt } from './body-form.js';
export const DW = 3.6;
export const HALF = DW / 2;
export const DL = 0.445 * DW;
export const ZF = 0.47 * DL;
export const zOf = (X) => ZF - X * DW;

export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function spline(pts) {
  const n = pts.length;
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const d = [],
    m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i],
      b = m[i + 1] / d[i],
      h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0,
      hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid;
      else hi = mid;
    }
    const h = xs[hi] - xs[lo],
      t = (x - xs[lo]) / h,
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[lo] +
      (t3 - 2 * t2 + t) * h * m[lo] +
      (-2 * t3 + 3 * t2) * ys[hi] +
      (t3 - t2) * h * m[hi]
    );
  };
}

export const PLANFORM = [
  [0.0, 0.0, 0.445],
  [0.05, 0.0, 0.435],
  [0.1, 0.0, 0.389],
  [0.125, 0.025, 0.373],
  [0.15, 0.054, 0.361],
  [0.175, 0.07, 0.344],
  [0.2, 0.082, 0.32],
  [0.25, 0.097, 0.283],
  [0.3, 0.107, 0.256],
  [0.35, 0.123, 0.235],
  [0.4, 0.137, 0.218],
  [0.45, 0.162, 0.211],
  [0.475, 0.181, 0.216],
  [0.49, 0.199, 0.226],
  [0.5, 0.223, 0.228],
];
export const MOUTH_HALF = 0.077 * DW;

const LE_PTS = [
  [0, 0.008],
  [0.015, 0.0076],
  [0.03, 0.0062],
  [0.042, 0.004],
  [0.052, 0.0015],
  [0.06, -0.0012],
  [0.066, -0.004],
  [0.071, -0.0062],
  [0.076, -0.0068],
  [0.082, -0.0058],
  [0.089, -0.003],
  [0.096, 0.0012],
  [0.103, 0.0065],
  [0.11, 0.0125],
  [0.117, 0.0192],
  [0.125, 0.0275],
  [0.137, 0.0405],
  ...PLANFORM.slice(4, 11).map((p) => [p[0], p[1]]),
  [0.475, 0.183],
  [0.49, 0.202],
  [0.5, 0.222],
];
const LE_AFT = spline(LE_PTS);

const TE_AFT = spline([
  ...PLANFORM.slice(0, 10).map((p) => [p[0], p[2]]),
  [0.45, 0.209],
  [0.475, 0.211],
  [0.49, 0.217],
  [0.5, 0.224],
]);

export const leadingZ = (x) => zOf(LE_AFT(Math.min(Math.abs(x) / DW, 0.5)));
export const trailingZ = (x) =>
  zOf(Math.max(TE_AFT(Math.min(Math.abs(x) / DW, 0.5)), LE_AFT(Math.min(Math.abs(x) / DW, 0.5)) + 0.002));

const gainAt = (Y) =>
  1 +
  mix(FORM.torso, FORM.root, smooth(0.08, 0.2, Y)) *
    (1 + FORM.wide * Math.exp(-(((Y - 0.1) / 0.05) ** 2))) *
    (1 - smooth(0.2, 0.42, Y));
export function thickRatio(x) {
  const Y = Math.abs(x) / DW;
  const base = mix(0.1 / 0.445, 0.235, smooth(0.06, 0.18, Y)) - 0.05 * smooth(0.22, 0.46, Y);
  return base * gainAt(Y);
}
export const maxThick = (x) => thickRatio(x) * (leadingZ(x) - trailingZ(x));

export function naca(u) {
  u = clamp(u, 0, 1);
  return Math.max(
    0,
    10 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1036 * u * u * u * u),
  );
}

export const headWeight = (x) => 1 - smooth(0.075, 0.125, Math.abs(x) / DW);
const NOSE = 0.075;
function sectionProfile(hw, u) {
  const n0 = naca(u);
  const n = u > 0.3 && hw > 0 ? Math.pow(n0, 1 - FORM.aft * hw) : n0;
  if (hw <= 0) return n;
  const k = Math.min(1, u / NOSE);
  const ell = Math.sqrt(1 - (1 - k) * (1 - k));
  const blunt = ell * (FORM.nose + (1 - FORM.nose) * (1 - (1 - clamp((u - 0.02) / 0.3, 0, 1)) ** 2.2));
  return mix(n, Math.max(n, blunt), hw * (1 - smooth(0.28, 0.42, u)));
}

function edgeScale(x) {
  const sl = (leadingZ(x + 0.004) - leadingZ(x - 0.004)) / 0.008;
  return 1 / Math.sqrt(1 + sl * sl);
}

const smax = (a, b) => {
  const k = 0.012;
  const h = clamp(0.5 + (0.5 * (a - b)) / k, 0, 1);
  return mix(b, a, h) + k * h * (1 - h) * (b > 0 ? 1 : 0);
};
let memo = { x: NaN };
function station(x) {
  if (memo.x === x) return memo;
  const le = leadingZ(x),
    te = trailingZ(x),
    Y = Math.abs(x) / DW;
  const hw = 1 - smooth(0.13, 0.17, Y);
  return (memo = {
    x,
    le,
    te,
    Y,
    hw,
    T: thickRatio(x) * (le - te),
    gain: gainAt(Y),
    head: headWeight(x),
    es: hw > 0 ? edgeScale(x) : 1,
    hr: 1 - smooth(0.095, 0.135, Y),
    padY: Math.exp(-(((Y - 0.08) / 0.016) ** 2)),
  });
}
export function bodyHeights(x, z) {
  const { le, te, Y, hw, T, gain, head, es, hr, padY } = station(x);
  const C = Math.max(le - te, 1e-4);
  const c = clamp((le - z) / C, 0, 1);
  const ce = hw > 0 ? mix(c, c * mix(1, es, 1 - smooth(0.0, 0.25, c)), hw) : c;
  let f = sectionProfile(head, ce);
  if (hr > 0) {
    const z0 = zOf(0.004);
    const cs = clamp((z0 - z) / (z0 - te), 0, 1);
    const fs = sectionProfile(head, cs + 0.012 * (1 - smooth(0.0, 0.3, cs)));
    const dEdge = (le - z) / DW;
    const rk = clamp(dEdge / 0.034, 0, 1);
    const fh = fs * Math.sqrt(1 - (1 - rk) * (1 - rk));
    f = mix(f, Math.min(fh, f * 1.15 + 0.02), hr);
  }
  const dE = (le - z) / DW;
  const pad = padY * Math.sqrt(clamp(dE / 0.008, 0, 1)) * (1 - smooth(0.025, 0.08, dE));
  const padH = 0.017 * DW * pad;
  const hb = smax(0.5 * T * f, padH);
  const add = hb * (1 - 1 / gain) * FORM.under;
  const o = sculpt(Math.abs(x), ZF - z, le - z, z - te, C, hb - add, (hb + add) * ventralForm(Y, (ZF - z) / DW, c));
  return { top: o[0], bot: o[1], mid: 0, c, T, f };
}

const g = (v, m, w) => {
  const e = (v - m) / w;
  return Math.exp(-e * e);
};
export function ventralForm(Y, X, c) {
  if (Y > 0.32) return 1;
  const gillZone = smooth(0.04, 0.1, X) * (1 - smooth(0.17, 0.26, X));
  const gillC = mix(0.135, 0.105, smooth(0.08, 0.19, X));
  const chamber = FORM.chamber * (1 - smooth(gillC * 0.4, gillC * 1.55, Y)) * gillZone;
  const abdomen = FORM.abdomen * g(Y, 0, 0.11) * g(X, 0.27, 0.1);
  const flankC = mix(0.175, 0.095, smooth(0.14, 0.34, X));
  const flank = -FORM.flank * g(Y, flankC, 0.07) * smooth(0.12, 0.23, X) * (1 - smooth(0.32, 0.41, X));
  const edge = smooth(0.0, 0.08, c) * (1 - smooth(0.85, 1.0, c));
  return 1 + (chamber + abdomen + flank) * edge;
}
