//
import { ENV_N } from '../config.js';

//
function shrink(S, W, H, w, h) {
  const o = new Float32Array(w * h * 3),
    fx = W / w,
    fy = H / h,
    sx = Math.max(1, Math.floor(fx / 4)),
    sy = Math.max(1, Math.floor(fy / 4));
  for (let j = 0; j < h / 2; j++)
    for (let i = 0; i < w; i++) {
      let r = 0,
        g = 0,
        b = 0,
        n = 0;
      for (let y = Math.floor(j * fy); y < Math.floor((j + 1) * fy); y += sy)
        for (let x = Math.floor(i * fx); x < Math.floor((i + 1) * fx); x += sx) {
          const k = (y * W + x) * 3;
          r += S[k];
          g += S[k + 1];
          b += S[k + 2];
          n++;
        }
      const q = (j * w + i) * 3;
      o[q] = r / n;
      o[q + 1] = g / n;
      o[q + 2] = b / n;
    }
  return o;
}
const SW = 512,
  SH = 256;
function tap(S, u, v, o) {
  const x = u * SW - 0.5,
    y = Math.min(SH / 2 - 1, Math.max(0, v * SH - 0.5)),
    i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j;
  const i0 = (i + SW) % SW,
    i1 = (i0 + 1) % SW,
    j1 = Math.min(SH / 2 - 1, j + 1);
  for (let c = 0; c < 3; c++)
    o[c] +=
      (S[(j * SW + i0) * 3 + c] * (1 - a) + S[(j * SW + i1) * 3 + c] * a) * (1 - b) +
      (S[(j1 * SW + i0) * 3 + c] * (1 - a) + S[(j1 * SW + i1) * 3 + c] * a) * b;
}

/*                                                                        */
export function reskyEnv(env, oldS, oW, oH, newS, nW, nH) {
  const N = ENV_N,
    A = shrink(oldS, oW, oH, SW, SH),
    B = shrink(newS, nW, nH, SW, SH),
    P = env.length / (N * N * 4);
  const d = new Float32Array(N * N * 3),
    o = new Float32Array(N * N * 3),
    up = new Uint8Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      if (Math.abs(((i + 0.5) / N) * 2 - 1) + Math.abs(((j + 0.5) / N) * 2 - 1) > 1) continue;
      const a = [0, 0, 0],
        b = [0, 0, 0];
      for (let s = 0; s < 4; s++) {
        const x = ((i + 0.25 + 0.5 * (s & 1)) / N) * 2 - 1,
          z = ((j + 0.25 + 0.5 * (s >> 1)) / N) * 2 - 1,
          y = Math.max(0.002, 1 - Math.abs(x) - Math.abs(z));
        const e = Math.asin(y / Math.hypot(x, y, z)) / (Math.PI / 2),
          u = Math.atan2(z, x) / (2 * Math.PI) + 0.5,
          v = 0.5 - 0.5 * Math.sqrt(e);
        tap(A, u, v, a);
        tap(B, u, v, b);
      }
      for (let c = 0; c < 3; c++) {
        o[k * 3 + c] = a[c] / 4;
        d[k * 3 + c] = (b[c] - a[c]) / 4;
      }
      up[k] = 1;
    }
  let n = 0;
  for (let p = 0; p < P; p++)
    for (let k = 0; k < N * N; k++) {
      if (!up[k]) continue;
      const q = (p * N * N + k) * 4,
        inv = env[q + 3];
      //
      let w = 1;
      if (inv > 0) {
        if (inv > 0.004) continue;
        const e = Math.abs(env[q + 1] - o[k * 3 + 1]) / Math.max(o[k * 3 + 1], 1e-3);
        w = Math.max(0, 1 - e * 4) * (1 - inv / 0.004);
        if (w <= 0) continue;
      }
      for (let c = 0; c < 3; c++) env[q + c] = Math.max(0, env[q + c] + d[k * 3 + c] * w);
      n++;
    }
  return n;
}
