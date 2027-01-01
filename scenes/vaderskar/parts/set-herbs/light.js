import { W } from './grow.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function bakeLight(B, sun, o = {}) {
  const cell = o.cell || 0.04;
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const b of B.buf)
    for (let i = 0; i < b.length; i += W)
      for (let k = 0; k < 3; k++) {
        const v = b[i + k],
          w = v + b[i + 4 + k];
        lo[k] = Math.min(lo[k], v, w);
        hi[k] = Math.max(hi[k], v, w);
      }
  if (lo[0] > hi[0]) return;
  let c = cell;
  const ext = [hi[0] - lo[0] + 0.2, hi[1] - lo[1] + 0.2, hi[2] - lo[2] + 0.2];
  while ((ext[0] / c) * (ext[1] / c) * (ext[2] / c) > 6e6) c *= 1.25;
  const x0 = lo[0] - 0.1,
    y0 = lo[1] - 0.1,
    z0 = lo[2] - 0.1;
  const nx = Math.ceil(ext[0] / c) + 1,
    ny = Math.ceil(ext[1] / c) + 1,
    nz = Math.ceil(ext[2] / c) + 1,
    nxy = nx * ny;
  const D = new Float32Array(nx * ny * nz);
  const inv = 1 / c,
    area2 = 1 / (c * c);
  for (const b of B.buf)
    for (let i = 0; i < b.length; i += W) {
      const ax = b[i + 4],
        ay = b[i + 5],
        az = b[i + 6],
        L = Math.hypot(ax, ay, az),
        mat = b[i + 19];
      const op = mat === 2 || mat === 3 ? 0.4 : mat === 0 ? 0.8 : 1.0;
      const A = L * b[i + 3] * (b[i + 7] === 10 ? 1.1 : 1.4) * op * area2,
        n = Math.max(1, Math.ceil(L * inv));
      for (let s = 0; s < n; s++) {
        const t = (s + 0.5) / n,
          q = 4 * t * (1 - t);
        const ix = ((b[i] + ax * t + b[i + 8] * q - x0) * inv) | 0,
          iy = ((b[i + 1] + ay * t + b[i + 9] * q - y0) * inv) | 0,
          iz = ((b[i + 2] + az * t + b[i + 10] * q - z0) * inv) | 0;
        if (ix >= 0 && iy >= 0 && iz >= 0 && ix < nx && iy < ny && iz < nz) D[ix + iy * nx + iz * nxy] += A / n;
      }
    }
  const trace = (x, y, z, dx, dy, dz, steps, grow) => {
    let acc = 0,
      st = 1,
      t = 1.0;
    for (let s = 0; s < steps; s++) {
      const ix = (x + dx * t) | 0,
        iy = (y + dy * t) | 0,
        iz = (z + dz * t) | 0;
      if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) break;
      acc += D[ix + iy * nx + iz * nxy] * st;
      t += st;
      st *= grow;
    }
    return acc;
  };
  const sky = [[0, 1, 0]];
  for (let k = 0; k < 6; k++) {
    const a = k * 1.047 + 0.3,
      e = k % 2 ? 0.45 : 0.85;
    sky.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]);
  }
  const cache = new Map();
  const kS = o.kSun ?? 1.1,
    kA = o.kSky ?? 0.9;
  const sunSteps = Math.ceil(0.9 / c);
  for (const b of B.buf)
    for (let i = 0; i < b.length; i += W) {
      const x = (b[i] + b[i + 4] * 0.5 + b[i + 8] - x0) * inv,
        y = (b[i + 1] + b[i + 5] * 0.5 + b[i + 9] - y0) * inv,
        z = (b[i + 2] + b[i + 6] * 0.5 + b[i + 10] - z0) * inv;
      const key = (x | 0) + (y | 0) * nx + (z | 0) * nxy;
      let r = cache.get(key);
      if (!r) {
        let v = 0;
        for (const d of sky) v += Math.exp(-kA * trace(x, y, z, d[0], d[1], d[2], 10, 1.3));
        v /= sky.length;
        const sv = Math.exp(-kS * trace(x, y, z, sun[0], sun[1], sun[2], sunSteps, 1.0));
        r = [v, sv];
        cache.set(key, r);
      }
      const P = B.plants[b[i + 20]],
        h = b[i + 1] + b[i + 5] * 0.5 - P.p[1];
      const sw = Math.max(P.sward, 0.05),
        u = Math.min(1, Math.max(0, h / (sw * 1.1)));
      const inSward = 0.35 + 0.65 * u * u * (3 - 2 * u);
      const mat = b[i + 19];
      if (mat === 2 || mat === 3) {
        b[i + 21] = Math.max(0.4, (0.6 + 0.4 * r[0]) * inSward);
        b[i + 22] = Math.max(0.4, (0.6 + 0.4 * r[1]) * (0.5 + 0.5 * u));
        continue;
      }
      const rel = clamp01(h / Math.max(0.2, P.H * 0.75)),
        deep = 0.7 + 0.3 * rel;
      b[i + 21] = Math.max(0.12, (0.2 + 0.8 * r[0]) * inSward * deep);
      b[i + 22] = Math.max(0.08, (0.15 + 0.85 * r[1]) * (0.35 + 0.65 * u) * (0.8 + 0.2 * rel));
    }
}
