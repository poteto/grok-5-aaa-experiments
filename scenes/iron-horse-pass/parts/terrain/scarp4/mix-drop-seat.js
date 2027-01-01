//
//
//
import { deepOn, SHELLS } from './scarp-alt-ground.js';
import { lipCrags } from './mix-drop-crag.js';

const STEP = 0.25;

/*                                                                                                     */
export function seatCovers(covers, site) {
  if (!deepOn || !covers) return covers;
  const pts = [];
  for (const g of SHELLS)
    for (let i = 0; i + 1 < g.path.length; i++) {
      const a = g.path[i],
        b = g.path[i + 1],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.max(1, Math.ceil(l));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        pts.push([
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          a[2] + (b[2] - a[2]) * t,
          -(b[1] - a[1]) / l,
          (b[0] - a[0]) / l,
        ]);
      }
    }
  return covers.map((c) => {
    const { Fr, nx, D, j0, j1, Wl } = c;
    const D2 = D.slice(),
      j02 = j0.slice ? j0.slice() : Int32Array.from(j0);
    for (let i = 0; i < nx; i++) {
      const j = Math.min(j1[i], j0[i] + 6),
        d = D[j * nx + i];
      if (!d) continue;
      const x = Fr.X[i] + Fr.NX[i] * d,
        z = Fr.Z[i] + Fr.NZ[i] * d,
        y = Wl.y0 + j0[i] * STEP;
      let best = 1e9,
        q = null,
        o = 0;
      for (const p of pts) {
        const dx = x - p[0],
          dz = z - p[1],
          al = Math.abs(dx * p[4] - dz * p[3]),
          oo = dx * p[3] + dz * p[4];
        if (al < 1.5 && oo > -12 && oo < 8 && al + Math.abs(oo) * 0.2 < best) {
          best = al + Math.abs(oo) * 0.2;
          q = p;
          o = oo;
        }
      }
      if (!q) continue;
      //
      const along = Fr.NX[i] * q[3] + Fr.NZ[i] * q[4];
      const top = Math.max(y, q[2] - 1.5);
      const jj = Math.min(j1[i] - 8, Math.max(j0[i], Math.round((top - Wl.y0) / STEP)));
      if (jj < 0) continue;
      const dd = along > 0.5 ? d + (-0.5 - o) / along : d;
      j02[i] = jj;
      D2[Math.min(j1[i], jj + 6) * nx + i] = Math.max(0.3, dd);
    }
    return { ...c, D: D2, j0: j02 };
  });
}

/*                                                                  */
export function seated(graft, hero, R, site, F, Lt) {
  if (!hero || !deepOn) return graft(hero, R, site, F, Lt);
  const real = hero.covers,
    tmp = { ...hero, covers: seatCovers(real, site) },
    n = tmp.covers.length;
  graft(tmp, R, site, F, Lt);
  real.push(...tmp.covers.slice(n));
  lipCrags(hero, R, site, F, Lt);
  return hero;
}
