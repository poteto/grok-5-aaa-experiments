import { makeNoise } from '../../../engine/rng.js';

import { landTrend, noiseGrid } from '../../../scene/wland.js';

const nz = makeNoise(911);
let grid = null;

export function channelFloor(layout, x, z) {
  return landTrend(x, z);
}

export function baseSandHeight(layout, x, z) {
  let h = channelFloor(layout, x, z);
  h += nz.fbm(x * 0.05, 0.5, z * 0.05, 3) * 0.8;
  h += nz.fbm(x * 0.21 + 7.1, 2.5, z * 0.21, 2) * 0.18;
  return h;
}

export function baseSandGrid(xs, zs) {
  grid ||= noiseGrid(911, nz);
  const nx = xs.length,
    nzs = zs.length,
    out = new Float32Array(nx * nzs);
  const a = grid.fbm(
    xs.map((x) => x * 0.05),
    0.5,
    zs.map((z) => z * 0.05),
    3,
  );
  const b = grid.fbm(
    xs.map((x) => x * 0.21 + 7.1),
    2.5,
    zs.map((z) => z * 0.21),
    2,
  );
  for (let j = 0; j < nzs; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let h = landTrend(xs[i], zs[j]);
      h += a[k] * 0.8;
      h += b[k] * 0.18;
      out[k] = h;
    }
  return out;
}
