import { Geo } from '../station/geo.js';

export function orient(g) {
  const { f, s, idx, ni } = g;
  for (let t = 0; t < ni; t += 3) {
    const a = idx[t] * 8,
      b = idx[t + 1] * 8,
      c = idx[t + 2] * 8;
    const ux = f[b] - f[a],
      uy = f[b + 1] - f[a + 1],
      uz = f[b + 2] - f[a + 2],
      vx = f[c] - f[a],
      vy = f[c + 1] - f[a + 1],
      vz = f[c + 2] - f[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const p = a * 4 + 12,
      q = b * 4 + 12,
      r = c * 4 + 12;
    if (nx * (s[p] + s[q] + s[r]) + ny * (s[p + 1] + s[q + 1] + s[r + 1]) + nz * (s[p + 2] + s[q + 2] + s[r + 2]) < 0) {
      const k = idx[t + 1];
      idx[t + 1] = idx[t + 2];
      idx[t + 2] = k;
    }
  }
  return g;
}
