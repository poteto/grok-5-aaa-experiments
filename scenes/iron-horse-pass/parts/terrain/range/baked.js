//
//
import { SUMMITS } from '../../../world/geo/country.js';
import { ss } from './grid.js';
export const BAKED_NAME = 'terrain-land-range.bin';
//
export const rangeWeight = (x, z) => ss(1000, 1500, Math.hypot(x, z));
const sig = () => {
  let h = 7;
  for (const c of JSON.stringify(SUMMITS)) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  return h;
};
const n = 1024,
  N = n * n;
//
export function packRange(h, m0, m1) {
  const M = N / 4,
    buf = new ArrayBuffer(8 + N * 2 + M * 8 + N),
    u = new Uint32Array(buf, 0, 2),
    q = new Int16Array(buf, 8, N);
  u[0] = 0x4c384e44;
  u[1] = sig();
  for (let j = 0; j < n; j++) {
    let p = 0;
    for (let i = 0; i < n; i++) {
      const v = Math.round(h[j * n + i] * 8);
      q[j * n + i] = v - p;
      p = v;
    }
  }
  const b = new Uint8Array(buf, 8 + N * 2);
  [m0, m1].forEach((m, a) => {
    for (let c = 0; c < 4; c++)
      for (let j = 0; j < 512; j++)
        for (let i = 0; i < 512; i++) {
          const o = (j * 2 * n + i * 2) * 4 + c;
          b[(a * 4 + c) * M + j * 512 + i] = (m[o] + m[o + 4] + m[o + n * 4] + m[o + n * 4 + 4] + 2) >> 2;
        }
  });
  for (let k = 0; k < N; k++) b[8 * M + k] = m0[k * 4 + 3];
  return new Uint8Array(buf);
}
export function unpackRange(buf) {
  if (!buf || buf.byteLength < 8) return null;
  const u = new Uint32Array(buf, 0, 2);
  if (u[0] !== 0x4c384e44 || u[1] !== sig()) return null; //
  const q = new Int16Array(buf, 8, N),
    h = new Float32Array(N);
  for (let j = 0; j < n; j++) {
    let p = 0;
    for (let i = 0; i < n; i++) {
      p += q[j * n + i];
      h[j * n + i] = p / 8;
    }
  }
  return { h, m: new Uint8Array(buf, 8 + N * 2) };
}

//
export function bakedAt(B, c, i, j) {
  const x = Math.min(510.999, Math.max(0, i / 2 - 0.25)),
    y = Math.min(510.999, Math.max(0, j / 2 - 0.25)),
    a = x | 0,
    b = y | 0,
    u = x - a,
    v = y - b,
    k = c * 262144 + b * 512 + a,
    m = B.m;
  return ((m[k] * (1 - u) + m[k + 1] * u) * (1 - v) + (m[k + 512] * (1 - u) + m[k + 513] * u) * v) / 255;
}
//
export function applyBaked(B, G, isMid) {
  const { m0, m1, g1, g2 } = G,
    u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const fi = isMid ? 384 + i / 4 : i,
        fj = isMid ? 384 + j / 4 : j,
        w = bakedAt(B, 7, fi, fj);
      if (w <= 0) continue;
      const k = j * n + i,
        o = k * 4,
        set = (A, c, v) => {
          A[o + c] = A[o + c] + (u8(v) - A[o + c]) * w;
        };
      const pot = isMid ? bakedAt(B, 3, fi, fj) : B.m[8 * 262144 + k] / 255,
        fl = bakedAt(B, 4, fi, fj);
      set(m0, 0, bakedAt(B, 0, fi, fj));
      set(m0, 1, bakedAt(B, 1, fi, fj));
      set(m0, 2, 0);
      set(m0, 3, bakedAt(B, 2, fi, fj));
      set(m1, 0, ss(-0.5, 0.5, (pot - 0.5) * 6));
      set(m1, 1, fl);
      set(m1, 3, 0.3 * ss(0.6, 1, fl));
      set(g1, 0, pot);
      set(g1, 1, 0.2 + 0.5 * bakedAt(B, 6, fi, fj));
      set(g1, 3, bakedAt(B, 5, fi, fj));
      if (g2) set(g2, 1, 0.3 + 0.5 * bakedAt(B, 6, fi, fj));
    }
}
