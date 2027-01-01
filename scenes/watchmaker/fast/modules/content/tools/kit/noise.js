export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function hashU32(x) {
  x = x >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}
export function hash3i(x, y, z, seed = 0) {
  return hashU32(
    Math.imul(x | 0, 0x8da6b343) ^
      Math.imul(y | 0, 0xd8163841) ^
      Math.imul(z | 0, 0xcb1ab31f) ^
      Math.imul(seed | 0, 0x165667b1),
  );
}
export function makeRng(seed = 1, stream = '') {
  let s = hashU32((typeof seed === 'string' ? hashString(seed) : seed >>> 0) ^ hashString(String(stream)));
  const next = () => {
    s = (s + 0x9e3779b9) >>> 0;
    return hashU32(s);
  };
  let a = next(),
    b = next(),
    c = next(),
    d = next();
  const rng = () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 8; i++) rng();
  rng.range = (lo, hi) => lo + (hi - lo) * rng();
  rng.int = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  rng.pick = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];
  rng.sign = () => (rng() < 0.5 ? -1 : 1);
  rng.chance = (p) => rng() < p;
  rng.gauss = () => {
    const u = Math.max(rng(), 1e-9),
      v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  rng.inDisc = () => {
    const r = Math.sqrt(rng()),
      t = rng() * Math.PI * 2;
    return [r * Math.cos(t), r * Math.sin(t)];
  };
  rng.onSphere = () => {
    const z = rng() * 2 - 1,
      t = rng() * Math.PI * 2,
      r = Math.sqrt(1 - z * z);
    return [r * Math.cos(t), z, r * Math.sin(t)];
  };
  rng.fork = (name) => makeRng(next(), name);
  return rng;
}
const G3 = new Float32Array([
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1,
  -1,
]);
export function makeNoise(seed = 1) {
  const rng = makeRng(seed, 'simplex');
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  const perm = new Uint8Array(512),
    pm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) {
    perm[i] = p[i & 255];
    pm[i] = (perm[i] % 12) * 3;
  }
  const F3 = 1 / 3,
    G = 1 / 6;
  function noise3(xin, yin, zin) {
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s),
      j = Math.floor(yin + s),
      k = Math.floor(zin + s);
    const t = (i + j + k) * G;
    const x0 = xin - i + t,
      y0 = yin - j + t,
      z0 = zin - k + t;
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) {
        i1 = 1;
        j1 = 0;
        k1 = 0;
        i2 = 1;
        j2 = 1;
        k2 = 0;
      } else if (x0 >= z0) {
        i1 = 1;
        j1 = 0;
        k1 = 0;
        i2 = 1;
        j2 = 0;
        k2 = 1;
      } else {
        i1 = 0;
        j1 = 0;
        k1 = 1;
        i2 = 1;
        j2 = 0;
        k2 = 1;
      }
    } else {
      if (y0 < z0) {
        i1 = 0;
        j1 = 0;
        k1 = 1;
        i2 = 0;
        j2 = 1;
        k2 = 1;
      } else if (x0 < z0) {
        i1 = 0;
        j1 = 1;
        k1 = 0;
        i2 = 0;
        j2 = 1;
        k2 = 1;
      } else {
        i1 = 0;
        j1 = 1;
        k1 = 0;
        i2 = 1;
        j2 = 1;
        k2 = 0;
      }
    }
    const x1 = x0 - i1 + G,
      y1 = y0 - j1 + G,
      z1 = z0 - k1 + G;
    const x2 = x0 - i2 + 2 * G,
      y2 = y0 - j2 + 2 * G,
      z2 = z0 - k2 + 2 * G;
    const x3 = x0 - 1 + 3 * G,
      y3 = y0 - 1 + 3 * G,
      z3 = z0 - 1 + 3 * G;
    const ii = i & 255,
      jj = j & 255,
      kk = k & 255;
    let n = 0,
      tt,
      g;
    tt = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    if (tt > 0) {
      g = pm[ii + perm[jj + perm[kk]]];
      tt *= tt;
      n += tt * tt * (G3[g] * x0 + G3[g + 1] * y0 + G3[g + 2] * z0);
    }
    tt = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (tt > 0) {
      g = pm[ii + i1 + perm[jj + j1 + perm[kk + k1]]];
      tt *= tt;
      n += tt * tt * (G3[g] * x1 + G3[g + 1] * y1 + G3[g + 2] * z1);
    }
    tt = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    if (tt > 0) {
      g = pm[ii + i2 + perm[jj + j2 + perm[kk + k2]]];
      tt *= tt;
      n += tt * tt * (G3[g] * x2 + G3[g + 1] * y2 + G3[g + 2] * z2);
    }
    tt = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (tt > 0) {
      g = pm[ii + 1 + perm[jj + 1 + perm[kk + 1]]];
      tt *= tt;
      n += tt * tt * (G3[g] * x3 + G3[g + 1] * y3 + G3[g + 2] * z3);
    }
    return 32 * n;
  }
  const noise2 = (x, y) => noise3(x, y, 0.371);
  function fbm3(x, y, z, oct = 4, lac = 2.03, gain = 0.5) {
    let a = 1,
      f = 1,
      s = 0,
      n = 0;
    for (let o = 0; o < oct; o++) {
      s += a * noise3(x * f + o * 17.1, y * f + o * 31.7, z * f + o * 11.3);
      n += a;
      a *= gain;
      f *= lac;
    }
    return s / n;
  }
  const fbm2 = (x, y, oct = 4, lac = 2.03, gain = 0.5) => fbm3(x, y, 0.371, oct, lac, gain);
  function worley3(x, y, z) {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      zi = Math.floor(z);
    let f1 = 9,
      f2 = 9,
      id = 0;
    for (let k = -1; k <= 1; k++)
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const cx = xi + i,
            cy = yi + j,
            cz = zi + k;
          const h = hash3i(cx, cy, cz, seed);
          const px = cx + (h & 1023) / 1023,
            py = cy + ((h >>> 10) & 1023) / 1023,
            pz = cz + ((h >>> 20) & 1023) / 1023;
          const d = Math.hypot(px - x, py - y, pz - z);
          if (d < f1) {
            f2 = f1;
            f1 = d;
            id = h;
          } else if (d < f2) f2 = d;
        }
    return { f1, f2, id: (id >>> 0) / 4294967296 };
  }
  return { noise3, noise2, fbm3, fbm2, worley3 };
}
