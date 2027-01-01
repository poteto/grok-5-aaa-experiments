import { World } from '../geo.js';
import { buildReef, reefHeight } from './reef.js';
import { buildQuay } from './quay.js';
import { rockCeiling, workAt } from '../../teams/geometry/share.js';
import { rasterHeights } from '../geo.js';
import { buildAnnex, annexCeil } from './annex/index.js';

const X0 = -16,
  Z0 = -20,
  NX = 124,
  NZ = 96,
  CELL = 0.5;
let CAP = null;
function caps() {
  if (CAP) return CAP;
  CAP = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const x = X0 + i * CELL,
        z = Z0 + j * CELL,
        d = workAt(x, z).d;
      CAP[j * NX + i] =
        d > 9 ? 99 : Math.max(5.5, rockCeiling(x, z)) + (d < 0.6 ? 0 : 1 + (d - 0.6) * 0.5 + Math.max(0, d - 6) * 6);
    }
  return CAP;
}
function cap(x, y, z) {
  return annexCeil(x, cap0(x, y, z), z);
}
function cap0(x, y, z) {
  const fx = (x - X0) / CELL,
    fz = (z - Z0) / CELL;
  if (y < 5 || fx < 0 || fz < 0 || fx >= NX - 1 || fz >= NZ - 1) return y;
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * NX + i,
    C = CAP || caps();
  const c = (C[k] * (1 - u) + C[k + 1] * u) * (1 - v) + (C[k + NX] * (1 - u) + C[k + NX + 1] * u) * v;
  return y > c ? c + (y - c) * 0.1 : y;
}

export function rockHeight(x, z) {
  return cap(x, reefHeight(x, z), z);
}
export async function buildLand(opts = {}) {
  const lod = Math.min(2, Math.max(0.2, +(opts.lod ?? 1) || 1)),
    W = new World();
  const reef = await buildReef(W, { lod, opts }),
    rt = W.tris,
    reefMeshes = W.meshes.length;
  for (const m of W.meshes)
    if (!m.inst) {
      const f = m.geo.f;
      for (let i = 0, o = 0; i < m.geo.nv; i++, o += 8) f[o + 1] = cap(f[o], f[o + 1], f[o + 2]);
    }
  if (!opts.noWorks) {
    await buildQuay(W, { lod, opts, rockHeight });
    const H = rasterHeights(W, rockHeight, 256);
    buildAnnex(W, { lod, ground: (x, z) => H.at(x, z) });
  }
  W.info.land = { tris: W.tris, reefTris: rt, reefMeshes, meshes: W.meshes.length, reef };
  return W;
}
