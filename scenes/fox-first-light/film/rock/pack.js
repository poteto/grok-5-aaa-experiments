import { VS } from './mesh.js';
export const STRIDE = 28;
const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const s8 = (v) => Math.round((v < -1 ? -1 : v > 1 ? 1 : v) * 127);

export function packVerts(V, out, base = 0) {
  const n = V.length / VS;
  out ||= new ArrayBuffer(n * STRIDE);
  const f = new Float32Array(out),
    s = new Int8Array(out),
    b = new Uint8Array(out);
  for (let i = 0; i < n; i++) {
    const q = i * VS,
      o = (base + i) * STRIDE,
      kind = V[q + 13];
    f[o >> 2] = V[q];
    f[(o >> 2) + 1] = V[q + 1];
    f[(o >> 2) + 2] = V[q + 2];
    s[o + 12] = s8(V[q + 3]);
    s[o + 13] = s8(V[q + 4]);
    s[o + 14] = s8(V[q + 5]);
    s[o + 15] = s8(V[q + 15] * 2 - 1);
    b[o + 16] = u8(V[q + 6]);
    b[o + 17] = u8(V[q + 7]);
    b[o + 18] = u8(V[q + 8]);
    b[o + 19] = u8(V[q + 9] * 0.5 + 0.5);
    b[o + 20] = u8(V[q + 10]);
    b[o + 21] = u8(V[q + 11]);
    b[o + 22] = u8(kind === 1 || kind === 2 ? V[q + 12] / 0.5 : V[q + 12]);
    b[o + 23] = kind;
    b[o + 24] = u8(V[q + 14]);
    if (V[q + 17] >= 10) {
      b[o + 25] = V[q + 16];
      b[o + 26] = V[q + 17] - 10;
      b[o + 27] = 220;
      continue;
    }
    b[o + 25] = u8(V[q + 16] / 4);
    b[o + 26] = V[q + 17] > 1.5 ? 0 : u8(V[q + 17]);
    b[o + 27] = V[q + 17] > 2.5 ? 160 : V[q + 17] > 1.5 ? 255 : 0;
  }
  return out;
}

export function writeInst(A, k, I) {
  const o = k * 16,
    F = I.frame;
  A[o] = I.p[0];
  A[o + 1] = I.p[1];
  A[o + 2] = I.p[2];
  A[o + 3] = I.s ?? 1;
  A[o + 4] = Math.cos(I.yaw || 0);
  A[o + 5] = Math.sin(I.yaw || 0);
  A[o + 6] = I.tile || 3;
  A[o + 7] = I.seed || 0;
  A[o + 8] = F[0];
  A[o + 9] = F[1];
  A[o + 10] = F[2];
  A[o + 11] = I.snow ?? 1;
  A[o + 12] = F[3];
  A[o + 13] = F[4];
  A[o + 14] = F[5];
  A[o + 15] = I.tint ?? 1;
}

export function tileFor(kind, size) {
  return kind === 'cliff' || kind === 'mass'
    ? Math.min(40, Math.max(8, size * 0.6))
    : kind === 'slab'
      ? Math.min(8, Math.max(3, size * 1.0))
      : kind === 'outcrop'
        ? Math.min(8, Math.max(2.5, size * 0.6))
        : kind === 'erratic'
          ? Math.min(5, Math.max(2, size * 1.5))
          : Math.min(4, Math.max(1.2, size * 1.1));
}
