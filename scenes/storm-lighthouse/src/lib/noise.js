import { makeRng } from './rng.js';

export function makeNoise(seed = 1) {
  const rng = makeRng(seed);
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const grad3 = [
    [1, 1, 0],
    [-1, 1, 0],
    [1, -1, 0],
    [-1, -1, 0],
    [1, 0, 1],
    [-1, 0, 1],
    [1, 0, -1],
    [-1, 0, -1],
    [0, 1, 1],
    [0, -1, 1],
    [0, 1, -1],
    [0, -1, -1],
    [1, 1, 0],
    [-1, 1, 0],
    [0, -1, 1],
    [0, -1, -1],
  ];
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a, b, t) => a + t * (b - a);
  function g(h, x, y, z) {
    const q = grad3[h & 15];
    return q[0] * x + q[1] * y + q[2] * z;
  }
  function noise3(x, y, z) {
    const X = Math.floor(x),
      Y = Math.floor(y),
      Z = Math.floor(z);
    const xf = x - X,
      yf = y - Y,
      zf = z - Z;
    const xi = X & 255,
      yi = Y & 255,
      zi = Z & 255;
    const u = fade(xf),
      v = fade(yf),
      w = fade(zf);
    const A = perm[xi] + yi,
      AA = perm[A] + zi,
      AB = perm[A + 1] + zi;
    const B = perm[xi + 1] + yi,
      BA = perm[B] + zi,
      BB = perm[B + 1] + zi;
    return lerp(
      lerp(
        lerp(g(perm[AA], xf, yf, zf), g(perm[BA], xf - 1, yf, zf), u),
        lerp(g(perm[AB], xf, yf - 1, zf), g(perm[BB], xf - 1, yf - 1, zf), u),
        v,
      ),
      lerp(
        lerp(g(perm[AA + 1], xf, yf, zf - 1), g(perm[BA + 1], xf - 1, yf, zf - 1), u),
        lerp(g(perm[AB + 1], xf, yf - 1, zf - 1), g(perm[BB + 1], xf - 1, yf - 1, zf - 1), u),
        v,
      ),
      w,
    );
  }
  function noise2(x, y) {
    return noise3(x, y, 0.371);
  }
  function fbm3(x, y, z, oct = 5, lac = 2.03, gain = 0.5) {
    let s = 0,
      a = 0.5,
      f = 1,
      n = 0;
    for (let i = 0; i < oct; i++) {
      s += a * noise3(x * f + i * 17.1, y * f - i * 9.3, z * f + i * 5.7);
      n += a;
      a *= gain;
      f *= lac;
    }
    return s / n;
  }
  function fbm2(x, y, oct = 5, lac = 2.03, gain = 0.5) {
    return fbm3(x, y, 0.371, oct, lac, gain);
  }
  function ridged3(x, y, z, oct = 5) {
    let s = 0,
      a = 0.5,
      f = 1,
      n = 0,
      prev = 1;
    for (let i = 0; i < oct; i++) {
      let r = 1 - Math.abs(noise3(x * f + i * 31.7, y * f, z * f - i * 11.3));
      r *= r;
      s += r * a * prev;
      n += a;
      prev = r;
      a *= 0.5;
      f *= 2.07;
    }
    return s / n;
  }
  function hash3i(x, y, z) {
    let h =
      Math.imul(x | 0, 0x8da6b343) ^
      Math.imul(y | 0, 0xd8163841) ^
      Math.imul(z | 0, 0xcb1ab31f) ^
      Math.imul(seed, 0x165667b1);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
    h = Math.imul(h, 0x297a2d39);
    h ^= h >>> 15;
    return h >>> 0;
  }
  function worley3(x, y, z, jitter = 1) {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      zi = Math.floor(z);
    let f1 = 1e9,
      f2 = 1e9,
      id = 0;
    for (let k = -1; k <= 1; k++)
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const cx = xi + i,
            cy = yi + j,
            cz = zi + k;
          const h = hash3i(cx, cy, cz);
          const px = cx + 0.5 + ((h & 1023) / 1023 - 0.5) * jitter;
          const py = cy + 0.5 + (((h >>> 10) & 1023) / 1023 - 0.5) * jitter;
          const pz = cz + 0.5 + (((h >>> 20) & 1023) / 1023 - 0.5) * jitter;
          const d = Math.sqrt((px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2);
          if (d < f1) {
            f2 = f1;
            f1 = d;
            id = h;
          } else if (d < f2) f2 = d;
        }
    return { f1, f2, id };
  }
  function worley2(x, y, jitter = 1) {
    const xi = Math.floor(x),
      yi = Math.floor(y);
    let f1 = 1e9,
      f2 = 1e9,
      id = 0,
      cx1 = 0,
      cy1 = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const cx = xi + i,
          cy = yi + j;
        const h = hash3i(cx, cy, 7);
        const px = cx + 0.5 + ((h & 1023) / 1023 - 0.5) * jitter;
        const py = cy + 0.5 + (((h >>> 10) & 1023) / 1023 - 0.5) * jitter;
        const d = Math.sqrt((px - x) ** 2 + (py - y) ** 2);
        if (d < f1) {
          f2 = f1;
          f1 = d;
          id = h;
          cx1 = px;
          cy1 = py;
        } else if (d < f2) f2 = d;
      }
    return { f1, f2, id, cx: cx1, cy: cy1 };
  }
  return { noise3, noise2, fbm3, fbm2, ridged3, worley3, worley2, hash3i };
}
