//
import { SH, SV, W, toWX, toWZ, trackPos, trackTangent, TRACK_S_MIN, TRACK_S_MAX, SUN_DIR } from './frame.js';
import { troughZ, troughY, basinX, basinY, basinW } from '../../../world/geo/country.js';
import { sstep } from './rutil.js';
export const SUN_H = Math.hypot(SUN_DIR[0], SUN_DIR[2]);
export const SX = SUN_DIR[0] / SUN_H,
  SZ = SUN_DIR[2] / SUN_H,
  STAN = SUN_DIR[1] / SUN_H;
export const HEAD_Z = -3600;
export const axisX = (z) => -basinX(toWZ(z)) / SH;
export const floorY = (z) => basinY(toWZ(z)) / SV;
export const floorW = (z) => (basinW(toWZ(z)) / SH) * (1 - 0.6 * sstep(300, 2000, -toWZ(z)));
export function smooth(P, step = 80) {
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(P.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[2] - b[2]) / step));
    for (let s = 0; s < n; s++) {
      const t = s / n,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        b.map(
          (_, q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 +
              (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3),
        ),
      );
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

const poly = (P) => smooth(P.map(([x, y, z, e]) => [...W([x, y, z]), e]));
//
export function trough() {
  const P = [];
  for (let x = -10500; x <= 10500; x += 250)
    P.push([...W([x, troughY(x), troughZ(x)]), 420 / SH + 120 * Math.sin(x / 1700)]);
  return P;
}
export function railLine() {
  const pts = [];
  for (let s = TRACK_S_MIN; s < TRACK_S_MAX; s += 40) pts.push([...trackPos(s), 0]);
  const a = trackPos(TRACK_S_MIN);
  //
  const A = poly([
    [-3400, -60, 2100, 3200],
    [-2600, -40, 1500, 2200],
    [-2000, -30, 1100, 1300],
    [-1500, -22, 750, 450],
  ]);
  return [...A, [...a, 0], ...pts.slice(1)];
}
export function tributaries() {
  const J = (z) => [basinX(z), basinY(z), z, 0],
    T = (x) => [x, troughY(x), troughZ(x), 0];
  return [
    poly([
      J(-700),
      [-900, 30, -600, 700],
      [-1800, 120, -800, 1700],
      [-2700, 300, -1000, 2600],
      [-3300, 550, -1100, 3200],
    ]),
    poly([J(-2400), [-300, 180, -3200, 1000], [300, 450, -4000, 2000]]),
    poly([J(-3000), [-2200, 300, -3500, 1200], [-3000, 600, -4000, 2200]]),
    poly([J(-500), [600, 90, -900, 800], [1300, 220, -1700, 1900], [2300, 420, -2400, 3100]]),
    poly([
      [2300, 420, -2400, 0],
      [3600, 600, -3400, 1600],
      [4200, 850, -4600, 2900],
    ]),
    poly([T(-2500), [-2200, -150, 4200, 1900], [-2600, 200, 6000, 3800], [-2400, 600, 8000, 5800]]),
    poly([T(2500), [3200, -100, 3300, 2000], [4200, 250, 5000, 4000], [4600, 600, 7000, 6000]]),
    poly([T(5200), [5600, -50, -200, 2100], [6400, 300, -2200, 4300]]),
    poly([J(-650), [-300, 0, -400, 300]]),
    poly([T(-4000), [-5500, -150, 3000, 2000], [-7500, 100, 2600, 4200], [-9500, 400, 2200, 6200]]),
  ];
}
//
export function lineField(pts, n, x0, z0, cell, reach) {
  const N = n * n,
    d = new Float32Array(N).fill(reach),
    y = new Float32Array(N),
    e = new Float32Array(N).fill(1e4);
  for (let s = 0; s < pts.length - 1; s++) {
    const a = pts[s],
      b = pts[s + 1];
    const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach - x0) / cell)),
      i1 = Math.min(n - 1, Math.ceil((Math.max(a[0], b[0]) + reach - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(a[2], b[2]) - reach - z0) / cell)),
      j1 = Math.min(n - 1, Math.ceil((Math.max(a[2], b[2]) + reach - z0) / cell));
    const ex = b[0] - a[0],
      ez = b[2] - a[2],
      il = 1 / (ex * ex + ez * ez || 1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = x0 + i * cell - a[0],
          pz = z0 + j * cell - a[2];
        let u = (px * ex + pz * ez) * il;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const qx = px - ex * u,
          qz = pz - ez * u,
          d2 = qx * qx + qz * qz,
          k = j * n + i;
        if (d2 < d[k] * d[k]) {
          const dd = Math.sqrt(d2);
          d[k] = dd;
          y[k] = a[1] + (b[1] - a[1]) * u;
          e[k] = a[3] + (b[3] - a[3]) * u;
        }
      }
  }
  return { d, y, e };
}
//
//
const GAP = [125, 130, 135, 140].map((a) => [-Math.cos(a / 57.2958), Math.sin(a / 57.2958)]);
const GT = (Math.tan(14 / 57.2958) * SH) / SV;
export function sunCeil(x, z) {
  const cx = x - 30 / SH;
  if (z < -300) return 1e5;
  let best = 1e5;
  for (const [ux, uz] of GAP) {
    const al = cx * ux + z * uz;
    if (al < -250) continue;
    const out = Math.max(0, Math.abs(-cx * uz + z * ux) - (260 + 0.1 * Math.max(0, al)));
    const c = Math.max(15, -30 + al * GT * 0.8) + out * 0.4;
    if (c < best) best = c;
  }
  return best;
}
