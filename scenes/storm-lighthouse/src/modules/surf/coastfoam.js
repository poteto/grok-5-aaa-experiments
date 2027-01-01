import { smoothstep } from '../../lib/math.js';

export const COAST_N = 512;

export function coastMap(G) {
  const { n, h, cell, dist, shade } = G;
  const out = new Uint8Array(n * n * 4);
  for (let o = 0; o < n * n; o++) {
    const d = Math.max(dist[o], 0);
    let dep = 0;
    const i = o % n,
      j = (o / n) | 0,
      s = Math.max(1, Math.round(10 / cell));
    for (const [a, b] of [
      [0, 0],
      [s, 0],
      [-s, 0],
      [0, s],
      [0, -s],
    ]) {
      const q = Math.min(n - 1, Math.max(0, j + b)) * n + Math.min(n - 1, Math.max(0, i + a));
      dep += -h[q] / 5;
    }
    const ex = h[o] > 0 ? 0.6 : 1 - 0.8 * smoothstep(0.1, 0.9, shade[o]);
    out[o * 4] = Math.round(255 * Math.min(1, d / 160));
    out[o * 4 + 1] = Math.round(255 * ex);
    out[o * 4 + 2] = Math.round(255 * (1 - smoothstep(3, 16, dep)));
    out[o * 4 + 3] = Math.round(
      255 * (h[o] > 0 ? 0 : smoothstep(0.15, 0.8, shade[o]) * (1 - 0.5 * smoothstep(0.85, 1, shade[o]))),
    );
  }
  return out;
}
