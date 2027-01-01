import { rasterHeights, World } from '../../station/geo.js';
import { buildLand, rockHeight } from '../../station/land/gen.js';
import { buildTower } from '../../station/tower/gen.js';
import * as Site from './share.js';

export default {
  modules: [],
  disable: [],
  async generate(opts = {}) {
    const W = await buildLand(opts),
      nl = W.info.land.reefMeshes ?? W.meshes.length;
    const ground = rasterHeights({ meshes: W.meshes.slice(0, nl) }, rockHeight);
    const works = rasterHeights({ meshes: W.meshes.slice(nl) }, () => -99);
    const { n, ext, data } = ground,
      cell = (2 * ext) / n,
      kind = new Uint8Array(n * n),
      rk = W.info.reefKind;
    for (let j = 0, k = 0; j < n; j++)
      for (let i = 0; i < n; i++, k++) {
        if (works.data[k] > data[k] + 0.02) {
          data[k] = works.data[k];
          kind[k] = 1;
        } else if (rk && data[k] > 5) kind[k] = rk((i + 0.5) * cell - ext, (j + 0.5) * cell - ext);
      }
    const T = opts.noTower ? new World() : await buildTower({ ground: (x, z) => ground.at(x, z), opts });
    const top = rasterHeights(T, (x, z) => ground.at(x, z));
    W.merge(T);
    const L = Site.LAYOUT,
      height = (x, z) => ground.at(x, z);
    const kindAt = (x, z) => {
      const i = Math.floor((x + ext) / cell),
        j = Math.floor((z + ext) / cell);
      return i >= 0 && j >= 0 && i < n && j < n ? kind[j * n + i] : 0;
    };
    const sdf = (x, y, z) => Site.solidSDF(x, y, z, height);
    const collision = {
      grid: { x0: -ext, z0: -ext, nx: n, nz: n, cell, heights: data, kind },
      sdf,
      height,
      kind: kindAt,
    };
    Object.assign(W.info, {
      bedding: { normal: L.geo.N, strike: L.geo.X, ...W.info.bedding },
      seaLevel: 0,
      anchors: W.info.anchors || [],
      surfaceKind: kindAt,
      sdf,
      towerRadius: Site.towerRadius,
      towerSDF: Site.towerSDF,
      collision: (c = cell) =>
        c === cell ? collision.grid : Site.collisionGrid(c, -ext, -ext, 2 * ext, height, kindAt),
    });
    return { world: W, ground, top, rockHeight, collision };
  },
};
