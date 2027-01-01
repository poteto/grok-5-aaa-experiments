import { clamp } from '../motion/util.js';

const EASE = { io: (u) => u * u * (3 - 2 * u), out: (u) => 1 - (1 - u) ** 3, in: (u) => u * u * u };

export function keys(K) {
  return (t) => {
    if (t <= K[0][0]) return K[0][1];
    for (let i = 1; i < K.length; i++)
      if (t < K[i][0]) {
        const [t0, a] = K[i - 1],
          [t1, b, e = 'io'] = K[i];
        return a + (b - a) * EASE[e]((t - t0) / (t1 - t0));
      }
    return K[K.length - 1][1];
  };
}

export function path(K) {
  const n = K.length,
    V = K.map((k, i) => {
      if (k[2]) return k[2];
      const a = K[Math.max(0, i - 1)],
        b = K[Math.min(n - 1, i + 1)],
        h = b[0] - a[0] || 1;
      return [0, 1, 2].map((j) => (b[1][j] - a[1][j]) / h);
    });
  return (t) => {
    t = clamp(t, K[0][0], K[n - 1][0]);
    let i = 0;
    while (i < n - 2 && t > K[i + 1][0]) i++;
    const h = K[i + 1][0] - K[i][0],
      u = (t - K[i][0]) / h,
      u2 = u * u,
      u3 = u2 * u;
    const A = 2 * u3 - 3 * u2 + 1,
      B = (u3 - 2 * u2 + u) * h,
      C = 3 * u2 - 2 * u3,
      D = (u3 - u2) * h;
    return [0, 1, 2].map((j) => A * K[i][1][j] + B * V[i][j] + C * K[i + 1][1][j] + D * V[i + 1][j]);
  };
}

export const bell = (t, t0, T) => {
  const u = (t - t0) / T;
  return u <= 0 || u >= 1 ? 0 : (2 / T) * Math.sin(Math.PI * u) ** 2;
};

export const hit = (t, t0, rise, fall) => {
  const u = t - t0;
  if (u <= 0) return 0;
  if (u < rise) {
    const v = u / rise;
    return v * v * (3 - 2 * v);
  }
  return Math.exp(-(u - rise) / fall);
};
