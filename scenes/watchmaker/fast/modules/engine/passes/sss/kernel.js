export const burleyCcdf = (x) => 0.25 * Math.exp(-x) + 0.75 * Math.exp(-x / 3);
export const burleyCdf = (x) => 1 - burleyCcdf(x);
export const burleyRadialPdf = (x) => 0.25 * Math.exp(-x) + 0.25 * Math.exp(-x / 3);
export function burleyInvCdf(u) {
  let lo = 0,
    hi = 60;
  for (let i = 0; i < 60; i++) {
    const m = 0.5 * (lo + hi);
    if (burleyCdf(m) < u) lo = m;
    else hi = m;
  }
  let x = 0.5 * (lo + hi);
  for (let i = 0; i < 3; i++) x -= (burleyCdf(x) - u) / Math.max(burleyRadialPdf(x), 1e-12);
  return Math.max(x, 0);
}
export const BURLEY_GAUSS_V = [0.002, 0.03, 0.1, 0.3, 0.8, 2, 5, 12, 30];
export const BURLEY_GAUSS_W = [0.0397, 0.0587, 0.0607, 0.1109, 0.1339, 0.1578, 0.1821, 0.1358, 0.1184];
export const SEPARABLE_W = [0.0337, 0.0706, 0.108, 0.1492, 0.1428, 0.1404, 0.1906, 0.0, 0.1648];
function erf(x) {
  const s = x < 0 ? -1 : 1;
  x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}
const phi = (x) => 0.5 * (1 + erf(x / Math.SQRT2));
function kernelHalfCdf(weights, x) {
  let s = 0,
    n = 0;
  for (let i = 0; i < weights.length; i++) {
    s += weights[i] * (phi(x / Math.sqrt(BURLEY_GAUSS_V[i])) - 0.5);
    n += weights[i];
  }
  return s / n;
}
function kernelPdf(weights, x) {
  let s = 0,
    n = 0;
  for (let i = 0; i < weights.length; i++) {
    const v = BURLEY_GAUSS_V[i];
    s += (weights[i] * Math.exp((-x * x) / (2 * v))) / Math.sqrt(2 * Math.PI * v);
    n += weights[i];
  }
  return s / n;
}
export function kernelWeights(kind) {
  return kind === 'marginal' ? BURLEY_GAUSS_W : SEPARABLE_W;
}
export function tapLayout(sideTaps, { inner = 0.12, outer = 9.0, kind = 'separable' } = {}) {
  const w = kernelWeights(kind);
  const n = sideTaps;
  const edges = [];
  const ratio = Math.pow(outer / inner, 1 / n);
  for (let i = 0; i <= n; i++) edges.push(inner * Math.pow(ratio, i));
  const offsets = [0];
  for (let i = 1; i <= n; i++) {
    const a = edges[i - 1],
      b = edges[i];
    let num = 0,
      den = 0;
    const steps = 64;
    for (let k = 0; k < steps; k++) {
      const x = a + ((b - a) * (k + 0.5)) / steps;
      const p = kernelPdf(w, x) + kernelPdf(w, x / 0.3) / 0.3;
      num += p * x;
      den += p;
    }
    offsets.push(den > 0 ? num / den : 0.5 * (a + b));
  }
  return { offsets, edges };
}
export function tapWeights(layout, q, kind = 'separable') {
  const w = kernelWeights(kind);
  const { edges } = layout;
  const n = edges.length - 1;
  const out = new Array(n + 1);
  const c = (x) => kernelHalfCdf(w, x / q);
  out[0] = 2 * c(edges[0]);
  for (let i = 1; i <= n; i++) out[i] = (i === n ? 0.5 : c(edges[i])) - c(edges[i - 1]);
  return out;
}
export const Q_MIN = 1 / 32;
export function buildWeightLut(layout, rows = 64, kind = 'separable') {
  const taps = layout.offsets.length;
  const texels = Math.ceil(taps / 4);
  const data = new Float32Array(texels * 4 * rows);
  for (let r = 0; r < rows; r++) {
    const q = qFromRow(r, rows);
    const w = tapWeights(layout, q, kind);
    for (let t = 0; t < taps; t++) data[r * texels * 4 + t] = w[t];
  }
  return { data, texels, rows };
}
export function qFromRow(r, rows) {
  return Math.exp(Math.log(Q_MIN) * (1 - r / (rows - 1)));
}
export function burleySamples(n, mix = [0.5, 0.25, 0.25], trunc = 0.985) {
  const counts = mix.map((m) => Math.max(1, Math.round(m * n)));
  while (counts.reduce((a, b) => a + b, 0) > n) counts[counts.indexOf(Math.max(...counts))]--;
  while (counts.reduce((a, b) => a + b, 0) < n) counts[0]++;
  const out = [];
  const GA = Math.PI * (3 - Math.sqrt(5));
  let k = 0;
  const left = counts.slice();
  const order = [];
  for (let i = 0; i < n; i++) {
    let best = 0,
      bv = -1;
    for (let c = 0; c < 3; c++) {
      const v = left[c] / counts[c];
      if (left[c] > 0 && v > bv) {
        bv = v;
        best = c;
      }
    }
    left[best]--;
    order.push(best);
  }
  const seen = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const c = order[i];
    const j = seen[c]++;
    const u = ((j + 0.5) / counts[c]) * trunc;
    const a = k++ * GA;
    out.push(burleyInvCdf(u), Math.cos(a), Math.sin(a), c);
  }
  return { data: new Float32Array(out), counts, frac: counts.map((c) => c / n) };
}
