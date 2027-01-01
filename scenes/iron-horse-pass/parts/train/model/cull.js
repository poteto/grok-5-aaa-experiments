//
import { Geo } from './geo.js';
import { MAT } from './mats.js';

const KEEP = new Set([MAT.LAMP, MAT.GLOW, MAT.GLASS]);

/*                                                                                                            */
export function cullSmall(g, { size, thin, thinMoving = thin, inside = 0 }) {
  for (const k of ['box', 'lathe', 'tube', 'extrude', 'sweep', 'cyl', 'rod', 'pipe', 'beam'])
    g[k] = function (...a) {
      if (g.culling) return Geo.prototype[k].apply(g, a);
      g.culling = true;
      const v0 = g.nv,
        i0 = g.idx.n;
      Geo.prototype[k].apply(g, a);
      g.culling = false;
      if (g.nv === v0 || KEEP.has(g.M[v0 * 4])) return g;
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let i = v0; i < g.nv; i++)
        for (let c = 0; c < 3; c++) {
          const x = g.P[i * 3 + c];
          if (x < lo[c]) lo[c] = x;
          if (x > hi[c]) hi[c] = x;
        }
      const e = [0, 1, 2].map((c) => hi[c] - lo[c]).sort((p, q) => p - q);
      const hidden = g.bone === 0 && inside && hi[2] < inside && lo[2] > -inside && hi[1] < 2.0;
      if (
        e[2] < size * (hidden ? 4 : 1) ||
        (e[1] < (g.bone ? thinMoving : thin) && e[2] < 4) ||
        (hidden && e[1] < thin * 4)
      ) {
        g.nv = v0;
        g.idx.n = i0;
      }
      return g;
    };
  return g;
}
