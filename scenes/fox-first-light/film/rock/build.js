import { VS } from './mesh.js';
import { clamp, sstep, mix } from './util.js';

export function voxelize(m, cell, pad = 2, floorFn = null) {
  const V = m.v.a,
    nv = m.nv,
    I = m.i.a,
    ni = m.i.n;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < nv; i++)
    for (let k = 0; k < 3; k++) {
      const v = V[i * VS + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  for (let k = 0; k < 3; k++) {
    lo[k] -= pad * cell;
    hi[k] += pad * cell;
  }
  const n = [0, 1, 2].map((k) => Math.max(1, Math.ceil((hi[k] - lo[k]) / cell)));
  const g = new Uint8Array(n[0] * n[1] * n[2]),
    inv = 1 / cell;
  const mark = (x, y, z) => {
    const i = ((x - lo[0]) * inv) | 0,
      j = ((y - lo[1]) * inv) | 0,
      k = ((z - lo[2]) * inv) | 0;
    g[(k * n[1] + j) * n[0] + i] = 1;
  };
  for (let t = 0; t < ni; t += 3) {
    const a = I[t] * VS,
      b = I[t + 1] * VS,
      c = I[t + 2] * VS;
    const ux = V[b] - V[a],
      uy = V[b + 1] - V[a + 1],
      uz = V[b + 2] - V[a + 2],
      vx = V[c] - V[a],
      vy = V[c + 1] - V[a + 1],
      vz = V[c + 2] - V[a + 2];
    const L = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
    const s = Math.max(1, Math.ceil(L * inv * 1.5));
    for (let i = 0; i <= s; i++)
      for (let j = 0; j <= s - i; j++) {
        const p = i / s,
          q = j / s;
        mark(V[a] + ux * p + vx * q, V[a + 1] + uy * p + vy * q, V[a + 2] + uz * p + vz * q);
      }
  }
  return { g, n, lo, cell, inv, floorFn };
}
export function trace(vx, x, y, z, dx, dy, dz, maxT, step = 1) {
  const { g, n, lo, inv, cell } = vx;
  const st = cell * step;
  let t = 0;
  const fl = vx.floorFn;
  while (t < maxT) {
    t += st;
    const px = x + dx * t,
      py = y + dy * t,
      pz = z + dz * t;
    if (fl && dy < 0 && py < fl(px, pz)) return t;
    const i = Math.floor((px - lo[0]) * inv),
      j = Math.floor((py - lo[1]) * inv),
      k = Math.floor((pz - lo[2]) * inv);
    if (i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2]) return -1;
    if (g[(k * n[1] + j) * n[0] + i]) return t;
  }
  return -1;
}
const DIRS = [];
{
  const N = 48;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    DIRS.push([r * Math.cos(a), y, r * Math.sin(a)]);
  }
}

export function bakeAO(m, vx, range, from = 0) {
  const V = m.v.a,
    nv = m.nv,
    cache = new Map();
  const { n, lo, inv, cell } = vx;
  for (let i = from; i < nv; i++) {
    const o = i * VS,
      x = V[o],
      y = V[o + 1],
      z = V[o + 2],
      nx = V[o + 3],
      ny = V[o + 4],
      nz = V[o + 5];
    const ox = x + nx * cell * 1.6,
      oy = y + ny * cell * 1.6,
      oz = z + nz * cell * 1.6;
    const ci = Math.floor((ox - lo[0]) * inv),
      cj = Math.floor((oy - lo[1]) * inv),
      ck = Math.floor((oz - lo[2]) * inv);
    const ax = Math.abs(nx),
      ay = Math.abs(ny),
      az = Math.abs(nz),
      oct = ax > ay && ax > az ? (nx > 0 ? 0 : 1) : ay > az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
    const key = ((ck * n[1] + cj) * n[0] + ci) * 6 + oct;
    let res = cache.get(key);
    if (!res) {
      let s = 0,
        w = 0,
        sky = 0,
        sw = 0,
        near = 0;
      for (let d = 0; d < DIRS.length; d++) {
        const D = DIRS[d],
          c = D[0] * nx + D[1] * ny + D[2] * nz;
        const up = D[1] > 0.55;
        if (c < 0.15 && !up) continue;
        const t = trace(vx, ox, oy, oz, D[0], D[1], D[2], range, d & 1 ? 1.3 : 1.0);
        if (c >= 0.15) {
          w += c;
          if (t < 0) s += c;
          else {
            s += c * 0.5 * (t / range);
            if (t < range * 0.15) near += c;
          }
        }
        if (up) {
          sw += D[1];
          if (t < 0) sky += D[1];
        }
      }
      res = [w ? s / w : 1, sw ? sky / sw : 1, w ? near / w : 0];
      cache.set(key, res);
    }
    V[o + 6] = res[0];
    V[o + 11] = res[1];
  }
}

export function bakeSun(m, vx, L, range) {
  const V = m.v.a,
    nv = m.nv,
    cache = new Map(),
    { n, lo, inv, cell } = vx;
  let tx = -L[2],
    tz = L[0];
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl;
  tz /= tl;
  const rays = [
    [L[0], L[1], L[2]],
    [L[0] + tx * 0.03, L[1] + 0.02, L[2] + tz * 0.03],
    [L[0] - tx * 0.03, L[1] - 0.01, L[2] - tz * 0.03],
  ];
  for (let i = 0; i < nv; i++) {
    const o = i * VS;
    const ox = V[o] + V[o + 3] * cell * 1.8 + L[0] * cell,
      oy = V[o + 1] + V[o + 4] * cell * 1.8 + L[1] * cell,
      oz = V[o + 2] + V[o + 5] * cell * 1.8 + L[2] * cell;
    const key =
      (Math.floor((oz - lo[2]) * inv) * n[1] + Math.floor((oy - lo[1]) * inv)) * n[0] + Math.floor((ox - lo[0]) * inv);
    let r = cache.get(key);
    if (r === undefined) {
      r = 0;
      for (const d of rays) if (trace(vx, ox, oy, oz, d[0], d[1], d[2], range, 1.0) < 0) r += 1 / 3;
      cache.set(key, r);
    }
    V[o + 15] = r;
  }
}
