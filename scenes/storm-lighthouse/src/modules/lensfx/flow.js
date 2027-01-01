export const FLOW_N = 256;

export function buildFlow(seed = 7) {
  const N = FLOW_N;
  let s = seed;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pot = new Float32Array(N * N),
    psi = new Float32Array(N * N);
  const splat = (F, cx, cy, r, a, ax = 1) => {
    const R = Math.ceil(r * 3 * Math.max(ax, 1));
    for (let j = -R; j <= R; j++)
      for (let i = -R; i <= R; i++) {
        const x = (Math.floor(cx) + i + N * 4) % N,
          y = (Math.floor(cy) + j + N * 4) % N;
        const dx = (Math.floor(cx) + i - cx) / ax,
          dy = Math.floor(cy) + j - cy;
        F[y * N + x] += a * Math.exp(-(dx * dx + dy * dy) / (r * r));
      }
  };
  for (const [n, r, a] of [
    [26, 22, 1.0],
    [70, 12, 0.55],
    [180, 6, 0.3],
  ])
    for (let k = 0; k < n; k++) {
      const rr = r * (0.7 + 0.6 * rnd());
      splat(pot, rnd() * N, rnd() * N, rr, a * rr * (0.6 + 0.8 * rnd()), 1 + 0.6 * rnd());
    }
  for (const [n, r, a] of [
    [14, 30, 1.0],
    [50, 14, 0.6],
    [140, 7, 0.3],
  ])
    for (let k = 0; k < n; k++) {
      const rr = r * (0.7 + 0.6 * rnd());
      splat(psi, rnd() * N, rnd() * N, rr, a * rr * (rnd() < 0.5 ? -1 : 1));
    }
  const out = new Float32Array(N * N * 4);
  const at = (F, x, y) => F[((y + N) % N) * N + ((x + N) % N)];
  let e1 = 0,
    e2 = 0;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      const gx = (at(pot, x + 1, y) - at(pot, x - 1, y)) / 2,
        gy = (at(pot, x, y + 1) - at(pot, x, y - 1)) / 2;
      const hx = (at(psi, x + 1, y) - at(psi, x - 1, y)) / 2,
        hy = (at(psi, x, y + 1) - at(psi, x, y - 1)) / 2;
      out[i] = -gx;
      out[i + 1] = -gy;
      out[i + 2] = hy;
      out[i + 3] = -hx;
      e1 += gx * gx + gy * gy;
      e2 += hx * hx + hy * hy;
    }
  const k1 = 1 / Math.sqrt(e1 / (N * N)),
    k2 = 1 / Math.sqrt(e2 / (N * N));
  for (let i = 0; i < N * N * 4; i += 4) {
    out[i] *= k1;
    out[i + 1] *= k1;
    out[i + 2] *= k2;
    out[i + 3] *= k2;
  }
  return out;
}

export function toHalf(f32) {
  const u = new Uint32Array(f32.buffer, f32.byteOffset, f32.length),
    o = new Uint16Array(f32.length);
  for (let i = 0; i < u.length; i++) {
    const x = u[i],
      sg = (x >>> 16) & 0x8000,
      e = ((x >>> 23) & 0xff) - 112,
      m = (x >>> 13) & 0x3ff;
    o[i] = e <= 0 ? sg : e >= 31 ? sg | 0x7bff : sg | (e << 10) | m;
  }
  return o;
}
