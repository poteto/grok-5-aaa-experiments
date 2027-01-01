import { FONT, FONT_PTS, clamp, mix, ss, fbm, noise } from '../layout.js';
import { X } from './kit.js';
export { clamp, mix, ss, fbm, noise };
function h3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) * 2.3283064e-10;
}
export function n3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = mix(h3(i, j, k), h3(i + 1, j, k), u),
    b = mix(h3(i, j + 1, k), h3(i + 1, j + 1, k), u);
  const c = mix(h3(i, j, k + 1), h3(i + 1, j, k + 1), u),
    d = mix(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u);
  return mix(mix(a, b, v), mix(c, d, v), w);
}
export function f3(x, y, z, o = 3) {
  let a = 0.5,
    t = 0,
    n = 0;
  for (let k = 0; k < o; k++) {
    t += a * n3(x, y, z);
    n += a;
    a *= 0.5;
    x = x * 2.07 + 17.3;
    y = y * 2.07 + 5.1;
    z = z * 2.07 + 9.7;
  }
  return t / n;
}
export const sf3 = (x, y, z, o = 3) => (f3(x, y, z, o) - 0.5) * 2.6;
export const smin = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return mix(b, a, h) - k * h * (1 - h);
};
const fx = FONT.dir[0],
  fz = FONT.dir[1];
export const FXF = X.basis([fz, 0, -fx], [0, 1, 0], [fx, 0, fz], [FONT.pier[0], 0, FONT.pier[1]]);
export const toF = (x, z) => {
  const dx = x - FONT.pier[0],
    dz = z - FONT.pier[1];
  return { x: dx * fz - dz * fx, z: dx * fx + dz * fz };
};
export const fromF = (x, z) => {
  const p = FONT_PTS.at(z, 0, -x);
  return [p[0], p[2]];
};
export function prep(m) {
  m.C = [0, 0, 0];
  m.E = [0, 0, 0, 0];
  m.col = m.C;
  m.ex = m.E;
  return m;
}
export function shade(m, r, g, b, ao, e0, e1, e2, e3) {
  const C = m.C,
    E = m.E;
  C[0] = r;
  C[1] = g;
  C[2] = b;
  m.ao = ao;
  E[0] = e0;
  E[1] = e1;
  E[2] = e2;
  E[3] = e3;
}
export function triN(m, a, b, c) {
  const d = m.d,
    A = a * 20,
    B = b * 20,
    C = c * 20;
  const ux = d[B] - d[A],
    uy = d[B + 1] - d[A + 1],
    uz = d[B + 2] - d[A + 2],
    vx = d[C] - d[A],
    vy = d[C + 1] - d[A + 1],
    vz = d[C + 2] - d[A + 2];
  const s =
    (uy * vz - uz * vy) * (d[A + 3] + d[B + 3] + d[C + 3]) +
    (uz * vx - ux * vz) * (d[A + 4] + d[B + 4] + d[C + 4]) +
    (ux * vy - uy * vx) * (d[A + 5] + d[B + 5] + d[C + 5]);
  if (s < 0) m.tri(a, c, b);
  else m.tri(a, b, c);
}
