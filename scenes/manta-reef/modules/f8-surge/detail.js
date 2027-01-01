import { Rng, TAU, clamp } from './geo.js';
export const DRES = 256;
export function detailMips() {
  const N = DRES,
    H = new Float32Array(N * N),
    T = new Float32Array(N * N).fill(0.5),
    R = new Rng(77);
  const stamp = (cx, cy, r, h, tone, arms, rot) => {
    const e = Math.ceil(r);
    for (let j = -e; j <= e; j++)
      for (let i = -e; i <= e; i++) {
        const d = Math.hypot(i, j) / r;
        if (d > 1) continue;
        const a = Math.atan2(j, i) + rot,
          star = arms ? 0.72 + 0.28 * Math.cos(a * arms) : 1;
        const q = d / star;
        if (q > 1) continue;
        const v = h * Math.sqrt(1 - q * q) * (arms ? 1 - 0.25 * Math.exp(-q * q * 30) : 1);
        const k = ((((cy + j) % N) + N) % N) * N + ((((cx + i) % N) + N) % N);
        if (v > H[k]) {
          H[k] = v;
          T[k] = tone;
        }
      }
  };
  for (let i = 0; i < 40; i++) stamp(R.i(0, N - 1), R.i(0, N - 1), R.r(20, 40), R.r(0.2, 0.4), R.r(0.3, 0.6), 0, 0);
  const G = 16,
    c = N / G;
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++)
      stamp(
        Math.round((i + (j % 2) * 0.5 + R.r(-0.3, 0.3)) * c),
        Math.round((j + R.r(-0.3, 0.3)) * c),
        c * R.r(0.55, 0.8),
        R.r(0.6, 1),
        R.r(0.2, 1),
        8,
        R.r(0, TAU),
      );
  const at = (i, j) => H[((j + N) % N) * N + ((i + N) % N)];
  let cur = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      cur[k * 4] = clamp(0.5 + (at(i + 1, j) - at(i - 1, j)) * 1.6, 0, 1);
      cur[k * 4 + 1] = clamp(0.5 + (at(i, j + 1) - at(i, j - 1)) * 1.6, 0, 1);
      cur[k * 4 + 2] = H[k];
      cur[k * 4 + 3] = T[k];
    }
  const out = [];
  let n = N;
  for (;;) {
    out.push({ n, data: Uint8Array.from(cur, (v) => Math.round(v * 255)) });
    if (n === 1) break;
    const m = n / 2,
      nx = new Float32Array(m * m * 4);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++)
        for (let a = 0; a < 4; a++)
          nx[(j * m + i) * 4 + a] =
            0.25 *
            (cur[(2 * j * n + 2 * i) * 4 + a] +
              cur[(2 * j * n + 2 * i + 1) * 4 + a] +
              cur[((2 * j + 1) * n + 2 * i) * 4 + a] +
              cur[((2 * j + 1) * n + 2 * i + 1) * 4 + a]);
    cur = nx;
    n = m;
  }
  return out;
}
