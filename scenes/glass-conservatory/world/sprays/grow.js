import { Sprays } from './kit.js';
import * as C from './top-core.js';
import { shadeLeaf, shadeTree } from './top-shade.js';
import { Mesh } from '../gen/kit.js';
import { lightD, prune } from './room.js';
import * as F from '../gen/plants-field.js';
import * as Shared from '../gen/plants-shared.js';
const { makeRng } = C;

export let stats = {};

function grow(T, seed, spec) {
  T.scale = 1;
  T.dens = 1;
  T.meshWood = true;
  T.rng = makeRng(seed);
  const room = (x, y, z) =>
    Math.min(
      C.shellD(x, y, z) - 0.1,
      C.ironD(x, y, z) - 0.05,
      F.spaceD(x, y, z) - 0.3,
      F.camD(x, y, z) - 1.5,
      lightD(x, y, z) - 0.1,
    );
  const free = (x, y, z) => Math.min(room(x, y, z) + 0.05, Math.max(y - 2.5, F.pd(x, z) - 0.2), y - 1.5);
  const hang = (x, y, z) => Math.min(room(x, y, z) + 0.05, Math.max(y - 2.3, F.pd(x, z) - 0.1), y - 1.6);
  T.free = free;
  shadeTree(T, spec, shadeLeaf(T), free, room, hang);
  T.meshWood = false;
}
const trees = (T) =>
  grow(T, 410, {
    r: 0.15,
    twin: 1,
    budget: 22000,
    hang: 5,
    gaps: 0.33,
    occ: 4,
    drop: 1.1,
    roots: 0,
    reach: 6,
    trunk: [
      [4.0, 0, 6.8],
      [4.05, 0.9, 6.85],
      [3.95, 1.7, 6.95],
      [3.75, 2.5, 7.0],
    ],
    lobes: [
      [4.7, 3.2, 7.2, 0.72, 0.54, 0.96, 0.72],
      [2.7, 3.15, 7.6, 0.66, 0.46, 0.72, 0.85],
      [4.0, 4.25, 7.3, 1.08, 0.72, 1.02, 1.0],
      [2.3, 4.3, 7.0, 0.8, 0.62, 0.9, 1.0],
      [3.0, 5.2, 7.6, 0.78, 0.54, 0.78, 1.0],
    ],
  });

export async function generate(rng, opts = {}) {
  if (opts.draft || opts.sprays === 0 || opts.sprays === '0') return [];
  await Shared.load();
  const K = new Sprays('added'),
    T = C.makeCtx({ ground: (x, z) => F.surfH(x, z) }, { K, bark: new Mesh(4096), state: {} });
  const p = T.pal;
  T.V = {
    hang2: {
      kind: 'vine',
      pal: p.hang2,
      wood: p.green,
      L: 0.06,
      W: 0.7,
      n: 45,
      arr: 'spiral',
      fwd: 0.3,
      droop: 0.8,
      curl: 0.25,
      roll: 1.4,
      flex: 0.6,
      flutter: 0.35,
      r: 0.0022,
      t0: 0.05,
      miss: 0.08,
    },
  };
  const t = performance.now();
  trees(T);
  stats = { tree: [K.count, Math.round(performance.now() - t)] };
  stats.cut = prune(K);
  const out = K.parts();
  if (out.length && T.bark.ni) out.push({ name: 'sprays-wood', mat: 'bark', geometry: T.bark.build() });
  return out;
}
