import { L } from './ground.js';
import { gather, STAGES, retime } from '../stage/index.js';
export const VENT = [L.x1, 2.2, 1.5];
export const INLET = [4.0, 1.6, 8.5];
export const WIND_DIR = [-0.6, -0.8];
export const GUST = { start: 0.8, speed: 4.5 };
export const VISITS = gather('VISITS');

const D = [-0.6, -0.05, -0.8];
export const SQUALLS = [
  {
    id: 'main',
    origin: [6.0, 1.6, 3.0],
    dir: [-0.88, -0.05, -0.47],
    start: 0.8,
    peak: 4.2,
    frontSpeed: 4.5,
    decay: 30,
    halfAngle: 1.5,
    width: 12,
    sway: 1.3,
    lasts: 5.2,
    snap: true,
  },
  {
    id: 'g3',
    origin: INLET,
    dir: D,
    start: retime(9.6),
    peak: 4.0,
    frontSpeed: 5,
    decay: 22,
    halfAngle: 1.5,
    width: 8,
    sway: 1.1,
    lasts: 5.8,
    snap: true,
  },
  {
    id: 'g4',
    origin: [-1.6, 1.5, -14.5],
    dir: [-0.12, -0.04, -1],
    start: retime(15.4),
    peak: 3.6,
    frontSpeed: 5,
    decay: 24,
    halfAngle: 1.5,
    width: 6,
    sway: 1.0,
    lasts: 5.6,
    snap: true,
  },
];

export function arriveAt(g, p) {
  const l = Math.hypot(...g.dir),
    d = g.dir.map((v) => v / l);
  return (
    g.start +
    Math.max(0, (p[0] - g.origin[0]) * d[0] + (p[1] - g.origin[1]) * d[1] + (p[2] - g.origin[2]) * d[2]) / g.frontSpeed
  );
}

export const SHELTERS = gather('SHELTERS');

export const QUIET = STAGES.map((s) => [s.T0, s.T1 + s.quiet]);
export const quiet = (t, d = 0) => QUIET.some(([a, b]) => t + d > a && t < b);
export const sheltered = (x, z, pad = 0) => SHELTERS.some(([cx, cz, , r]) => Math.hypot(x - cx, z - cz) < r + pad);
