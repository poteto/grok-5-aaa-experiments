import { bounds } from '../geometry.js';
import { signed } from './clusters.js';
import { PERF } from './config.js';
import { GENS as PLANT_GENS } from '../../world/plants/gens.js';
import { clusters, openGen, closeGen } from '../spd/load/cache-clusters.js';

export const SKIP_MATS = new Set(['glass', 'water']);

const HARD_MATS = new Set([
  'bark',
  'iron',
  'brick',
  'stone',
  'pave',
  'rock',
  'soil',
  'wood',
  'clay',
  'metal',
  'matte',
  'glossy',
  'glass',
  'water',
]);

const SOLID_MATS = new Set(['bark', 'stone', 'rock', 'soil', 'clay']);
const solid = (x) =>
  PERF.hardLod &&
  (x.hardLod ??
    (SOLID_MATS.has(x.mat ?? x.material?.name) &&
      (!x.material || (SOLID_MATS.has(x.material.name) && x.material.alphaTest == null && !x.material.shadeWgsl))));

export function prepFor(x, draft) {
  const g = x.geometry;
  if (!g || !g.index || !g.index.length || !g.normal || (!x.inertRig && (x.noLod || x.rig || g.skin || x.skin)))
    return null;
  const n = x.instances ? x.instances.length / 16 : 1;
  if (n <= 1 && g.index.length < 3 * PERF.minTris) return null;
  const m = lodMode(x);
  const K = clusters(
    g,
    x.localBounds,
    { per: PERF.clusterTris, whole: n > 1, lod: !draft && !!m, hard: m === 2 },
    bounds,
  );
  K.lod = !!m;
  if (m === 2) K.hard = true;
  return K;
}

const leafLod = (x) =>
  x.lod != null
    ? !!x.lod
    : x.mat
      ? x.mat === 'leaf' ||
        x.material?.giMode === 'foliage' ||
        !!x.material?.translucentShadow ||
        (!x.material && x.gen in PLANT_GENS && !HARD_MATS.has(x.mat))
      : x.giMode === 'foliage' || !!x.pl?.translucent;

export const lodMode = (x) => (leafLod(x) ? 1 : x.lod == null && solid(x) ? 2 : 0);
export const wantsLod = (x) => lodMode(x) > 0;
const modeOf = (K) => (K.lod ? (K.hard ? 2 : 1) : 0);
export function valid(K, g, instCount, o) {
  return (
    !!K &&
    (!o ||
      modeOf(K) === lodMode(o) ||
      (modeOf(K) === 1 && o.lod == null && !!o.material?.doubleSided && o.gen in PLANT_GENS)) &&
    K.whole === instCount > 1 &&
    signed(K.sig, g)
  );
}

export async function prepareInWorker(parts, info) {
  if (!PERF.gpuScene) return parts;
  await openGen();
  for (const p of parts) {
    if (SKIP_MATS.has(p.mat) || p.layer === 'glass' || p.layer === 'water') continue;
    try {
      const K = prepFor(p, info?.opts?.draft);
      if (K) p.perf = K;
    } catch (e) {}
  }
  await closeGen();
  return parts;
}
