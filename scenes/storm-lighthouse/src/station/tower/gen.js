import { G, World, Bins } from './kit.js';
import { S } from './stone.js';
import { TW, buildShaft } from './tower.js';
import { buildLantern } from './lantern.js';
import { LAYOUT as L } from '../../teams/geometry/share.js';

export function buildTower(ctx = {}) {
  const opts = ctx.opts || {},
    t0 = performance.now();
  S.lod = Math.min(2, Math.max(0.25, +(opts.lod ?? 1) || 1));
  const W = new World();
  const ground = ctx.ground || (() => TW.base);
  const B = { W, bins: new Bins(), g: new G(100000), iron: new G(50000), cage: new G(30000), ground };
  buildShaft(B);
  B.stones.flush(W);
  buildLantern(B);
  W.add(B.g, { name: 'tw-shell' });
  W.add(B.iron, { name: 'tw-iron', noHeight: true });
  W.add(B.cage, { name: 'tw-cage', noHeight: true, shadow: false });
  B.bins.flush(W);
  W.info.lamp = L.lamp;
  W.info.stance = B.stance;
  W.info.tower = {
    blocks: B.bins.blocks,
    tris: W.tris,
    verts: W.meshes.reduce((s, m) => s + m.geo.nv, 0),
    draws: W.meshes.length,
    ms: Math.round(performance.now() - t0),
  };
  return W;
}
