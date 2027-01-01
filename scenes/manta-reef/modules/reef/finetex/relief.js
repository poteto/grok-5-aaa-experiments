import { MAP_N, MAPS, RIM } from './macro.js';

export const REL_COUNT = MAPS.limb[0];
export const REL_SLOPE = 1.0;
export const REL_HEIGHT = 0.12;

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

function blur(src, n, r) {
  const tmp = new Float32Array(n * n),
    out = new Float32Array(n * n),
    k = 1 / (2 * r + 1);
  const at = (i) => (i < 0 ? 0 : i >= n ? n - 1 : i);
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += src[j * n + at(i)];
    for (let i = 0; i < n; i++) {
      tmp[j * n + i] = s * k;
      s += src[j * n + at(i + r + 1)] - src[j * n + at(i - r)];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += tmp[at(j) * n + i];
    for (let j = 0; j < n; j++) {
      out[j * n + i] = s * k;
      s += tmp[at(j + r + 1) * n + i] - tmp[at(j - r) * n + i];
    }
  }
  return out;
}

export function reliefMaps(maps) {
  const n = MAP_N,
    S = (n / 2) * RIM,
    out = [];
  for (let l = 0; l < REL_COUNT; l++) {
    const img = new Uint8Array(n * n * 4),
      Z0 = maps.relief?.[l];
    if (!Z0) {
      img.fill(128);
      out.push(img);
      continue;
    }
    const Z = blur(Z0, n, 2),
      B = blur(Z0, n, 12);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const o = j * n + i;
        const gx = ((Z[j * n + Math.min(n - 1, i + 1)] - Z[j * n + Math.max(0, i - 1)]) * S) / 2;
        const gy = ((Z[Math.min(n - 1, j + 1) * n + i] - Z[Math.max(0, j - 1) * n + i]) * S) / 2;
        img[o * 4] = u8(0.5 + (0.5 * gx) / REL_SLOPE);
        img[o * 4 + 1] = u8(0.5 + (0.5 * gy) / REL_SLOPE);
        img[o * 4 + 2] = u8(0.5 + (0.5 * (Z[o] - B[o])) / REL_HEIGHT);
        img[o * 4 + 3] = 255;
      }
    out.push(img);
  }
  return out;
}
