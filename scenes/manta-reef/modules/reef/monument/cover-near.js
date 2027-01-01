import { H, STRIDE } from '../corals/site.js';
import { SPECIES } from '../corals/species.js';

export const NEAR = {
  ease: [1.2, 9],
  pixel: 8,
  on: true,
  reach: 12,
  pad: 1.15,
  least: 5.5,
  cap: 0.06,
  fill: { max: 1300, far: 28, gap: 0.08, per: 3, lod: 1.1, lodMin: 7, budget: 2.4e6, off: 0.3, offFar: 20, wide: 0.06 },
};

export function filmView(film, n = 90) {
  const cams = [];
  for (let i = 0; i < n; i++) {
    const c = film.cameraAt(((i + 0.5) / n) * film.DURATION),
      p = c.position,
      t = c.target;
    let fx = t[0] - p[0],
      fy = t[1] - p[1],
      fz = t[2] - p[2];
    const l = Math.hypot(fx, fy, fz);
    fx /= l;
    fy /= l;
    fz /= l;
    let rx = -fz,
      rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl;
    rz /= rl;
    const ty = Math.tan((c.fovY * Math.PI) / 360);
    cams.push([p[0], p[1], p[2], fx, fy, fz, rx, rz, -rz * fy, rz * fx - rx * fz, rx * fy, ty, (ty * 16) / 9]);
  }
  return (x, y, z, r = 0.5, max = 1e9) => {
    let best = max;
    for (const c of cams) {
      const dx = x - c[0],
        dy = y - c[1],
        dz = z - c[2],
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= best * best) continue;
      const f = dx * c[3] + dy * c[4] + dz * c[5];
      if (
        f > 0.3 &&
        Math.abs(dx * c[6] + dz * c[7]) < f * c[12] + r &&
        Math.abs(dx * c[8] + dy * c[9] + dz * c[10]) < f * c[11] + r
      )
        best = Math.sqrt(d2);
    }
    return best;
  };
}

export function refineNear(D, n, film, o = NEAR) {
  if (!o.on) return 0;
  const view = filmView(film),
    cost = (R, d) => (R / Math.max(2, d)) ** 2,
    list = [];
  let total = 0,
    extra = 0;
  for (let i = 0; i < n; i++) {
    const b = i * STRIDE,
      R = D[b + H.R],
      d0 = D[b + H.dist],
      form = SPECIES[D[b + H.sp]].form;
    total += cost(R, d0);
    if (d0 <= o.least || form === 'table' || form === 'shelf') continue;
    const d = view(D[b], D[b + 1] + 0.2, D[b + 2], R * 0.6, o.reach);
    if (d >= o.reach) continue;
    const least = form === 'branch' || form === 'hispid' || form === 'bush' ? 9.8 : form === 'whorl' ? 7.5 : o.least;
    const d1 = Math.max(least, d * o.pad);
    if (d1 < d0 * 0.85) {
      list.push([b, d0, d1, R]);
      extra += cost(R, d1) - cost(R, d0);
    }
  }
  let k = 1;
  for (let it = 0; it < 16 && extra > total * o.cap; it++) {
    k *= 0.85;
    extra = 0;
    for (const [, d0, d1, R] of list) extra += cost(R, d0 * (d1 / d0) ** k) - cost(R, d0);
  }
  for (const [b, d0, d1] of list) D[b + H.dist] = d0 * (d1 / d0) ** k;
  return list.length;
}
