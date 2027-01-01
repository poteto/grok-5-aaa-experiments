import { GEO } from '../kit.js';
const AZ = (60 * Math.PI) / 180;
export const FR = { az: 60, ox: -110, oz: 80, nx: Math.cos(AZ), nz: Math.sin(AZ), ux: Math.sin(AZ), uz: -Math.cos(AZ) };
export const wx = (u, d) => FR.ox + FR.ux * u + FR.nx * d;
export const wz = (u, d) => FR.oz + FR.uz * u + FR.nz * d;
export const toU = (x, z) => (x - FR.ox) * FR.ux + (z - FR.oz) * FR.uz;
export const toD = (x, z) => (x - FR.ox) * FR.nx + (z - FR.oz) * FR.nz;
export const dirToFrame = (v) => [v[0] * FR.ux + v[2] * FR.uz, v[1], v[0] * FR.nx + v[2] * FR.nz];
export const slopeOf = (az) => Math.tan(((az - FR.az) * Math.PI) / 180);
export function facetOf(n) {
  const f = dirToFrame(n);
  return { s: -f[0] / f[2], lean: f[1] / f[2] };
}
export const SUN = dirToFrame(GEO.sun);
export const J1 = facetOf(GEO.J1),
  J2 = facetOf(GEO.J2),
  J3 = facetOf(GEO.J3);
export function makeGrid(u0, u1, y0, y1, cell) {
  const w = Math.round((u1 - u0) / cell) + 1,
    h = Math.round((y1 - y0) / cell) + 1;
  return {
    u0,
    y0,
    cell,
    w,
    h,
    n: w * h,
    U: (i) => u0 + i * cell,
    Y: (j) => y0 + j * cell,
    I: (u) => (u - u0) / cell,
    J: (y) => (y - y0) / cell,
  };
}
export function sample(G, A, u, y) {
  let fi = (u - G.u0) / G.cell,
    fj = (y - G.y0) / G.cell;
  fi = fi < 0 ? 0 : fi > G.w - 1.001 ? G.w - 1.001 : fi;
  fj = fj < 0 ? 0 : fj > G.h - 1.001 ? G.h - 1.001 : fj;
  const i = fi | 0,
    j = fj | 0,
    a = fi - i,
    b = fj - j,
    k = j * G.w + i;
  return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + G.w] * (1 - a) + A[k + G.w + 1] * a) * b;
}
