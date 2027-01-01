import { clamp, hashSeed, makeRng } from './util.js';

export function makeFlow(env, n, gain, cell, dt, seed, adaptTau) {
  if (!env || typeof env.flow !== 'function' || !(gain > 0)) return null;
  const rng = makeRng(hashSeed(seed + ':flow'));
  const WM = new Float64Array(n);
  for (let i = 0; i < n; i++) WM[i] = 0.6 + 0.4 * rng();
  const every = Math.max(1, Math.round(0.25 / dt));
  let G = new Float64Array(3 * 4096),
    stamp = new Int32Array(4096),
    gen = 0,
    step = 0;
  const WT = new Float64Array(n * 3);
  return {
    WT,
    WF: new Float64Array(n * 3),
    AD: new Float64Array(n * 3),
    TB: new Float64Array(n),
    WM,
    kCarry: 1 - Math.exp(-dt / 0.25),
    kAdapt: 1 - Math.exp(-dt / adaptTau),
    sample(P, t) {
      if (step++ % every) return;
      gen++;
      let x0 = 1e9,
        y0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        y1 = -1e9,
        z1 = -1e9;
      for (let q = 0; q < n * 3; q += 3) {
        const x = P[q],
          y = P[q + 1],
          z = P[q + 2];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      let c = cell,
        nx,
        ny,
        nz,
        ox,
        oy,
        oz;
      for (;;) {
        ox = Math.floor(x0 / c);
        oy = Math.floor(y0 / c);
        oz = Math.floor(z0 / c);
        nx = Math.floor(x1 / c) - ox + 2;
        ny = Math.floor(y1 / c) - oy + 2;
        nz = Math.floor(z1 / c) - oz + 2;
        if (nx * ny * nz < 200000) break;
        c *= 1.6;
      }
      if (nx * ny * nz > stamp.length) {
        stamp = new Int32Array(nx * ny * nz + 4096);
        G = new Float64Array(stamp.length * 3);
      }
      const node = (i, j, k) => {
        const id = i + nx * (j + nz * k);
        if (stamp[id] !== gen) {
          stamp[id] = gen;
          const v = env.flow((ox + i) * c, (oy + k) * c, (oz + j) * c, t);
          for (let a = 0; a < 3; a++) {
            const w = v ? +v[a] : 0;
            G[id * 3 + a] = Number.isFinite(w) ? clamp(w, -4, 4) : 0;
          }
        }
        return id * 3;
      };
      const ic = 1 / c;
      for (let q = 0; q < n * 3; q += 3) {
        const fx = P[q] * ic - ox,
          fy = P[q + 1] * ic - oy,
          fz = P[q + 2] * ic - oz;
        const i = Math.min(nx - 2, fx | 0),
          k = Math.min(ny - 2, fy | 0),
          j = Math.min(nz - 2, fz | 0);
        const u = fx - i,
          w = fy - k,
          s = fz - j;
        const a0 = node(i, j, k),
          a1 = node(i + 1, j, k),
          b0 = node(i, j + 1, k),
          b1 = node(i + 1, j + 1, k);
        const c0 = node(i, j, k + 1),
          c1 = node(i + 1, j, k + 1),
          d0 = node(i, j + 1, k + 1),
          d1 = node(i + 1, j + 1, k + 1);
        for (let a = 0; a < 3; a++) {
          const lo0 = G[a0 + a] + (G[a1 + a] - G[a0 + a]) * u,
            lo1 = G[b0 + a] + (G[b1 + a] - G[b0 + a]) * u;
          const hi0 = G[c0 + a] + (G[c1 + a] - G[c0 + a]) * u,
            hi1 = G[d0 + a] + (G[d1 + a] - G[d0 + a]) * u;
          const lo = lo0 + (lo1 - lo0) * s,
            hi = hi0 + (hi1 - hi0) * s;
          WT[q + a] = lo + (hi - lo) * w;
        }
      }
    },
  };
}
