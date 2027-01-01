import { rng } from '../../engine/math.js';

export function makeGen(seed) {
  const r = rng(seed);
  const P = new Uint16Array(1024);
  const p = Array.from({ length: 512 }, (_, i) => i);
  for (let i = 511; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 1024; i++) P[i] = p[i & 511];
  const GX = new Float32Array(512),
    GY = new Float32Array(512),
    V = new Float32Array(512);
  for (let i = 0; i < 512; i++) {
    const a = r() * Math.PI * 2;
    GX[i] = Math.cos(a);
    GY[i] = Math.sin(a);
    V[i] = r();
  }
  function gn(x, y) {
    const ix = Math.floor(x),
      iy = Math.floor(y);
    const fx = x - ix,
      fy = y - iy;
    const X = ix & 511,
      Y = iy & 511;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const h00 = P[P[X] + Y],
      h10 = P[P[X + 1] + Y],
      h01 = P[P[X] + Y + 1],
      h11 = P[P[X + 1] + Y + 1];
    const a = GX[h00] * fx + GY[h00] * fy;
    const b = GX[h10] * (fx - 1) + GY[h10] * fy;
    const c = GX[h01] * fx + GY[h01] * (fy - 1);
    const d = GX[h11] * (fx - 1) + GY[h11] * (fy - 1);
    return 1.41 * ((a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v);
  }
  function vn(x, y) {
    const ix = Math.floor(x),
      iy = Math.floor(y);
    const fx = x - ix,
      fy = y - iy;
    const X = ix & 511,
      Y = iy & 511;
    const u = fx * fx * (3 - 2 * fx),
      v = fy * fy * (3 - 2 * fy);
    const a = V[P[P[X] + Y]],
      b = V[P[P[X + 1] + Y]],
      c = V[P[P[X] + Y + 1]],
      d = V[P[P[X + 1] + Y + 1]];
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  function fbm(x, y, oct) {
    let s = 0,
      a = 0.5,
      f = 1;
    for (let o = 0; o < oct; o++) {
      s += a * gn(x * f + o * 31.7, y * f - o * 17.3);
      const nx = x * 0.8 - y * 0.6,
        ny = x * 0.6 + y * 0.8;
      x = nx;
      y = ny;
      f *= 2.03;
      a *= 0.5;
    }
    return s;
  }
  function hc(i, j, k = 0) {
    return V[P[P[i & 511] + ((j + P[k & 511]) & 511)] & 511];
  }
  function hc2(i, j, k = 0) {
    let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(k + seed, 0x9e3779b9);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  return { gn, vn, fbm, hc, hc2, rng: r };
}
