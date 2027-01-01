import { ss, mix, vnoise } from '../util.js';
export const harbour = true;

const known = (L) => !!(L && (L.buildings || []).some((b) => b.id === 'boathouse-h1'));

const EYE = [74.41, -65.08],
  F = [0.515, -0.857],
  R = [0.857, 0.515];

export function prepare(env) {
  if (!known(env.L)) return null;
  if (env.heightAt(84, -71.5) < 0) return null;
  const X0 = 80,
    X1 = 90,
    Z0 = -77,
    Z1 = -66;
  for (const g of env.grids) {
    const i0 = Math.max(0, Math.floor((X0 - g.x0) / g.cell)),
      i1 = Math.min(g.n - 1, Math.ceil((X1 - g.x0) / g.cell));
    const j0 = Math.max(0, Math.floor((Z0 - g.z0) / g.cell)),
      j1 = Math.min(g.n - 1, Math.ceil((Z1 - g.z0) / g.cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = g.x0 + (i + 0.5) * g.cell,
          z = g.z0 + (j + 0.5) * g.cell,
          k = j * g.n + i;
        const dx = x - EYE[0],
          dz = z - EYE[1],
          d = dx * F[0] + dz * F[1],
          s = dx * R[0] + dz * R[1];
        if (d < 6) continue;
        const n = vnoise(x / 1.5, z / 1.5, 301) - 0.5;
        const out = s - (0.56 * d + 1.3) + n * 0.8;
        const w = (1 - ss(-0.6, 1.6, out)) * ss(7, 9, d) * (1 - ss(14, 16, d));
        if (w <= 0) continue;
        const floor = -0.45 + n * 0.1,
          h = g.H[k];
        if (h > floor) g.H[k] = mix(h, floor, w);
      }
  }
  return null;
}
