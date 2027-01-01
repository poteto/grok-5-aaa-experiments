import { clamp, lerp, smoothstep } from '../../engine/math.js';

export const TAU = Math.PI * 2;
export const win = (a, b, c, d, t) => smoothstep(a, b, t) * (1 - smoothstep(c, d, t));
export const bump = (a, b, t) => {
  if (t <= a || t >= b) return 0;
  const s = Math.sin((Math.PI * (t - a)) / (b - a));
  return s * s;
};
export const soft = (x, m) => m * Math.tanh(x / m);

export function curve(keys, loose = 0) {
  const n = keys.length,
    arr = Array.isArray(keys[0][1]),
    dim = arr ? keys[0][1].length : 1;
  const T = keys.map((k) => k[0]);
  const V = keys.map((k) => (arr ? k[1] : [k[1]]));
  const S = keys.map(() => new Array(dim).fill(0));
  for (let i = 1; i < n - 1; i++) {
    const h0 = T[i] - T[i - 1],
      h1 = T[i + 1] - T[i];
    for (let c = 0; c < dim; c++) {
      const d0 = (V[i][c] - V[i - 1][c]) / h0,
        d1 = (V[i + 1][c] - V[i][c]) / h1;
      let m = d0 * d1 <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
      if (loose) m = lerp(m, (V[i + 1][c] - V[i - 1][c]) / (h0 + h1), loose);
      S[i][c] = m;
    }
  }
  return (t) => {
    if (t <= T[0]) return keys[0][1];
    if (t >= T[n - 1]) return keys[n - 1][1];
    let lo = 0,
      hi = n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (T[m] <= t) lo = m;
      else hi = m;
    }
    const h = T[hi] - T[lo],
      u = (t - T[lo]) / h,
      u2 = u * u,
      u3 = u2 * u;
    const a = 2 * u3 - 3 * u2 + 1,
      b = (u3 - 2 * u2 + u) * h,
      c = -2 * u3 + 3 * u2,
      d = (u3 - u2) * h;
    if (!arr) return a * V[lo][0] + b * S[lo][0] + c * V[hi][0] + d * S[hi][0];
    const o = new Array(dim);
    for (let k = 0; k < dim; k++) o[k] = a * V[lo][k] + b * S[lo][k] + c * V[hi][k] + d * S[hi][k];
    return o;
  };
}

export function hermite(p0, v0, p1, v1, D) {
  return (s) => {
    const u = clamp(s / D, 0, 1),
      u2 = u * u,
      u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * D * v0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * D * v1;
  };
}

export function rampDist(s, V, R) {
  if (s <= 0) return 0;
  if (s >= R) return V * (s - R / 2);
  const u = s / R;
  return V * R * (u ** 6 - 3 * u ** 5 + 2.5 * u ** 4);
}
