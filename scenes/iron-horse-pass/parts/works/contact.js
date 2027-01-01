//
import { MAT, SHAPE, CL } from './kit.js';

export function contactField(W, reach = 0.5) {
  const cell = 2.5,
    grid = new Map(),
    boxes = [];
  const key = (i, j, k) => ((i + 4096) * 8192 + (k + 4096)) * 1024 + (j + 512);
  const add = (c, ax, ay, az, h, own, w = 1) => {
    const b = { c, ax, ay, az, h, own, w, D: Float64Array.from([...c, ...ax, ...ay, ...az, ...h]) };
    boxes.push(b);
    const e = [0, 1, 2].map((a) => Math.abs(ax[a]) * h[0] + Math.abs(ay[a]) * h[1] + Math.abs(az[a]) * h[2] + reach);
    for (let i = Math.floor((c[0] - e[0]) / cell); i <= Math.floor((c[0] + e[0]) / cell); i++)
      for (let j = Math.floor((c[1] - e[1]) / cell); j <= Math.floor((c[1] + e[1]) / cell); j++)
        for (let k = Math.floor((c[2] - e[2]) / cell); k <= Math.floor((c[2] + e[2]) / cell); k++) {
          const q = key(i, j, k);
          let l = grid.get(q);
          if (!l) grid.set(q, (l = []));
          l.push(b);
        }
  };
  for (const p of W.parts) {
    if (p.cl === CL.FARONLY || p.cl === CL.TINY || p.shape === SHAPE.BLOCK || p.cl === CL.DETAIL) continue;
    if (Math.max(p.hy, p.hz) < 0.05) continue;
    add(p.c, p.ax, p.ay, p.az, [p.L / 2, p.hy, p.hz], p, p.role === 'decktie' ? 0.6 : p.mat === MAT.IRON ? 0.7 : 1);
  }
  for (const b of W.solidsBoxes) {
    const lu = Math.hypot(...b.U) || 1,
      U = b.U.map((v) => v / lu);
    add(b.c, U, [0, 1, 0], b.V, [b.hu * lu, b.hh, b.hv], null, 0.8);
  }
  /*                                                                      */
  return (x, y, z, n, own) => {
    const l = grid.get(key(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)));
    if (!l) return 1;
    let vis = 1;
    for (let q = 0; q < l.length; q++) {
      const b = l[q];
      if (b.own === own) continue;
      const D = b.D,
        dx = x - D[0],
        dy = y - D[1],
        dz = z - D[2];
      const lx = dx * D[3] + dy * D[4] + dz * D[5];
      if (lx > D[12] + reach || lx < -D[12] - reach) continue;
      const ly = dx * D[6] + dy * D[7] + dz * D[8];
      if (ly > D[13] + reach || ly < -D[13] - reach) continue;
      const lz = dx * D[9] + dy * D[10] + dz * D[11];
      if (lz > D[14] + reach || lz < -D[14] - reach) continue;
      const cx = lx > D[12] ? D[12] : lx < -D[12] ? -D[12] : lx,
        cy = ly > D[13] ? D[13] : ly < -D[13] ? -D[13] : ly,
        cz = lz > D[14] ? D[14] : lz < -D[14] ? -D[14] : lz;
      const ox = cx - lx,
        oy = cy - ly,
        oz = cz - lz,
        d = Math.sqrt(ox * ox + oy * oy + oz * oz);
      if (d >= reach) continue;
      let f = 1;
      if (d > 1e-3) {
        const wx = D[3] * ox + D[6] * oy + D[9] * oz,
          wy = D[4] * ox + D[7] * oy + D[10] * oz,
          wz = D[5] * ox + D[8] * oy + D[11] * oz;
        const c = (wx * n[0] + wy * n[1] + wz * n[2]) / d;
        f = Math.min(1, Math.max(0, 0.55 + 0.9 * c));
      }
      const t = 1 - d / reach;
      //
      vis *= 1 - Math.min(1, b.w * f * (0.9 * t * t + 0.1 * t));
    }
    return vis;
  };
}
