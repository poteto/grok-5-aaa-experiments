import { WOOD, lift } from './plan.js';
import { FAR } from '../core/grids.js';
import { regroup, shade } from './trees.js';
import { dress, underControls } from './dress.js';

function settings(ctx) {
  const o = ctx.options?.rwood;
  if (o === false || o === 0) return null;
  const W = { ...WOOD, ...(ctx.film?.meta?.rwood || {}), ...(o && typeof o === 'object' ? o : {}) };
  return W.on ? W : null;
}

export async function ground(g, ctx) {
  const W = settings(ctx),
    F = ctx.film;
  if (!W || !F) return;
  const S = await F._sampling,
    h0 = F.layout.height;
  const st = 1.5,
    x0 = -84,
    z0 = -264,
    nx = 132,
    nz = 162,
    D = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * st,
        z = z0 + j * st;
      D[j * nx + i] = lift(x, z, h0(x, z), W);
    }
  const dl = (x, z) => {
    const fa = (x - x0) / st,
      fb = (z - z0) / st;
    if (fa < 0 || fb < 0 || fa >= nx - 1 || fb >= nz - 1) return 0;
    const i = fa | 0,
      j = fb | 0,
      u = fa - i,
      v = fb - j,
      k = j * nx + i;
    return (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + nx] * (1 - u) + D[k + nx + 1] * u) * v;
  };
  g.each(0, -36, 48, (x, z, o) => {
    if (z < -25) g.A[o] += dl(x, z);
  });
  const M = g.hf.far,
    mn = g.hf.FAR.n,
    ms = g.hf.FAR.size / mn,
    mh = g.hf.FAR.size / 2;
  for (let j = 0; j < mn; j++) {
    const z = (j + 0.5) * ms - mh;
    if (z > -25) break;
    for (let i = 0; i < mn; i++) M[j * mn + i] += dl((i + 0.5) * ms - mh, z);
  }
  if (S?.far?.h && !S.far.rwood) {
    S.far.rwood = 1;
    const A = (S.far.h = S.far.h.slice());
    for (let j = 0; j < FAR.n && FAR.rad[j] < 290; j++)
      for (let i = 0; i < FAR.w; i++) A[j * FAR.w + i] += dl(FAR.x(i, j), FAR.z(i, j));
  }
  const stats = {};
  F.rwood = ctx.world.rwood = {
    W,
    stats,
    regroup: (placed, lib, L) => {
      const p = regroup(placed, lib, L, F, W);
      stats.trees = p.wood;
      return p;
    },
    shade: (trees) => shade(trees, W),
    under: () => underControls(W),
    dress: (lib, I, sun) => {
      stats.dress = dress(lib, I, F, sun, W);
      return stats.dress;
    },
  };
}
