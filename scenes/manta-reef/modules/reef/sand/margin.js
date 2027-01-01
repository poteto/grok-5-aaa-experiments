import { LANE, laneGap } from '../terrain/lane.js';
import { vnoise, fbm, smooth, sat, mix, clamp, blur } from './util.js';

export const MARGIN = {
  on: true,
  reach: [0.8, 4.4],
  share: 0.8,
  hid: 0.6,
  stray: 0.12,
  pieces: 11,
  blocks: 160,
  bed: 0.75,
  crust: 0.9,
  film: 0.75,
  grow: 1.3,
};

function midX(z) {
  for (let s = 0; s < LANE.length - 1; s++) {
    const A = LANE[s],
      B = LANE[s + 1];
    if (z <= A[1] && z >= B[1]) return mix(A[0], B[0], (A[1] - z) / (A[1] - B[1]));
  }
  return z > LANE[0][1] ? LANE[0][0] : LANE[LANE.length - 1][0];
}

export function laneMargin(F, o = MARGIN) {
  const { nx, nz, cell, minX, minZ, dist } = F,
    N = nx * nz;
  const fan = new Float32Array(N),
    crust = new Float32Array(N),
    film = new Float32Array(N),
    map = new Uint8Array(N * 4);
  F.margin = { fan, crust, film, map };
  if (!o.on || !F.swept) return F.margin;
  const R = Math.round(4 / cell),
    tmp = new Float32Array(N),
    wide = new Float32Array(N);
  const i0 = clamp(Math.floor((-12 - minX) / cell), 0, nx - 1),
    i1 = clamp(Math.ceil((20 - minX) / cell), 0, nx - 1);
  for (let j = 0; j < nz; j++)
    for (let i = i0; i <= i1; i++) {
      let m = 0;
      for (let q = Math.max(0, i - R); q <= Math.min(nx - 1, i + R); q += 2) m = Math.max(m, dist[j * nx + q]);
      tmp[j * nx + i] = m;
    }
  for (let j = 0; j < nz; j++)
    for (let i = i0; i <= i1; i++) {
      let m = 0;
      for (let q = Math.max(0, j - R); q <= Math.min(nz - 1, j + R); q += 2) m = Math.max(m, tmp[q * nx + i]);
      wide[j * nx + i] = m;
    }
  const W = blur(wide, nx, nz, 4, 1);
  const zTop = LANE[0][1] + 6,
    zBot = LANE[LANE.length - 1][1] - 6;
  for (let j = 0; j < nz; j++) {
    const z = minZ + j * cell;
    if (z > zTop || z < zBot) continue;
    const mx = midX(z),
      ends = smooth(zTop, zTop - 6, z) * smooth(zBot, zBot + 6, z);
    for (let i = i0; i <= i1; i++) {
      const k = j * nx + i,
        d = dist[k];
      if (d < -1.5) continue;
      const x = minX + i * cell,
        g = laneGap(x, z);
      if (g > 7) continue;
      const zone = (1 - smooth(3.5, 7, g)) * ends;
      const side = x < mx ? 0 : 1,
        s = side * 57;
      const big = smooth(0.4, 0.62, fbm(z * 0.14, x * 0.08 + side * 9, 3, 301 + s));
      const tongue = smooth(0.5, 0.85, vnoise(z * 0.45 + side * 13, x * 0.3, 311 + s));
      const fine = (vnoise(x * 1.1, z * 1.1, 321) - 0.5) * 0.9 + (vnoise(x * 0.5, z * 0.5, 322) - 0.5) * 0.8;
      const cap = Math.max(0.8, W[k] * o.share);
      const reach = Math.min(cap, mix(o.reach[0], o.reach[1], sat(big * 0.85 + tongue * 0.5)));
      const e = Math.max(d, 0) + fine;
      const clump = smooth(0.35, 0.6, fbm(x * 0.7, z * 0.7, 2, 331));
      const body = 1 - smooth(reach * 0.45, reach, e);
      const f = sat(body * (0.35 + 0.8 * clump) + (1 - smooth(0.3, 1.0, e)) * 0.5);
      const out =
        smooth(0.6, 0.72, fbm(x * 0.5, z * 0.5, 2, 341)) *
        (1 - smooth(reach, Math.min(reach + 1.3, cap + 0.3), e)) *
        0.6;
      fan[k] = Math.max(f, out) * zone;
      const cn = smooth(0.42, 0.58, fbm(x * 0.4 + 4, z * 0.4, 3, 351 + s));
      crust[k] = sat((1 - smooth(o.hid, reach * 0.8 + 0.2, e)) * cn * 1.4) * zone;
      film[k] = sat(1 - smooth(reach * 0.5, Math.min(reach * 1.4 + 0.5, cap + 0.8), e)) * (0.65 + 0.35 * clump) * zone;
      const q = k * 4;
      map[q] = fan[k] * 255;
      map[q + 1] = crust[k] * 255;
      map[q + 2] = film[k] * 255;
      map[q + 3] = zone * 255;
    }
  }
  return F.margin;
}

export const MARGIN_TINT = [
  [0.46, 0.35, 0.23],
  [0.4, 0.29, 0.18],
  [0.36, 0.28, 0.15],
  [0.44, 0.3, 0.22],
  [0.52, 0.43, 0.31],
  [0.32, 0.24, 0.15],
];
export const BLOCK_TINT = [
  [0.36, 0.26, 0.17],
  [0.32, 0.26, 0.16],
  [0.4, 0.28, 0.24],
  [0.38, 0.3, 0.21],
];
