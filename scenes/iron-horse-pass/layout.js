//
//
import { BLOCKOUT as B } from './world/blockout.js';
import { CROSSING as VX, riverRows } from './world/geo/vast.js';
export * from './world/sun.js';
export * from './world/timeline.js';
export { BLOCKOUT } from './world/blockout.js';

export const RAIL_GAUGE = 1.435;
export const TRACK = B.track; //
export const SIDING = B.siding;
export const TRACK_S_MIN = TRACK[0][0],
  TRACK_S_MAX = TRACK[TRACK.length - 1][0];
const DS = TRACK[1][0] - TRACK[0][0];

//
function evalTrack(s) {
  const n = TRACK.length,
    c = Math.min(TRACK_S_MAX, Math.max(TRACK_S_MIN, s)),
    x = (c - TRACK_S_MIN) / DS,
    i = Math.min(n - 2, Math.floor(x)),
    u = x - i;
  const g = (k, a) =>
    k < 0 ? 2 * TRACK[0][a] - TRACK[1][a] : k >= n ? 2 * TRACK[n - 1][a] - TRACK[n - 2][a] : TRACK[k][a];
  const p = [0, 0, 0],
    d = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const p0 = g(i - 1, a + 1),
      p1 = g(i, a + 1),
      p2 = g(i + 1, a + 1),
      p3 = g(i + 2, a + 1);
    const b1 = 0.5 * (p2 - p0),
      b2 = p0 - 2.5 * p1 + 2 * p2 - 0.5 * p3,
      b3 = 0.5 * (p3 - p0) + 1.5 * (p1 - p2);
    p[a] = p1 + u * (b1 + u * (b2 + u * b3));
    d[a] = (b1 + u * (2 * b2 + 3 * u * b3)) / DS;
  }
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  for (let a = 0; a < 3; a++) {
    d[a] /= l;
    p[a] += d[a] * (s - c);
  }
  return { p, d };
}
export const trackPos = (s) => evalTrack(s).p;
export const trackTangent = (s) => evalTrack(s).d;
//
export function trackAt(s, lat = 0, up = 0) {
  const { p, d } = evalTrack(s),
    l = Math.hypot(d[0], d[2]);
  return [p[0] - (d[2] / l) * lat, p[1] + up, p[2] + (d[0] / l) * lat];
}
//
const SEG = TRACK.slice(0, -1).map((a, i) => {
  const b = TRACK[i + 1],
    dx = b[1] - a[1],
    dz = b[3] - a[3];
  return [a[1], a[3], dx, dz, 1 / (dx * dx + dz * dz), a[0]];
});
const NS = SEG.length,
  BK = 40,
  BKN = 80,
  bucket = new Int32Array(BKN * BKN);
for (let j = 0; j < BKN; j++)
  for (let i = 0; i < BKN; i++) {
    const x = (i - BKN / 2 + 0.5) * BK,
      z = (j - BKN / 2 + 0.5) * BK;
    let best = 1e18;
    for (let k = 0; k < NS; k++) {
      const g = SEG[k],
        e = (g[0] - x) ** 2 + (g[1] - z) ** 2;
      if (e < best) {
        best = e;
        bucket[j * BKN + i] = k;
      }
    }
  }
export function trackProject(x, z) {
  let best = 1e18,
    bs = 0,
    bl = 0;
  const c =
    bucket[
      Math.min(BKN - 1, Math.max(0, Math.floor(z / BK + BKN / 2))) * BKN +
        Math.min(BKN - 1, Math.max(0, Math.floor(x / BK + BKN / 2)))
    ];
  for (let i = Math.max(0, c - 24), e1 = Math.min(NS - 1, c + 24); i <= e1; i++) {
    const g = SEG[i],
      dx = g[2],
      dz = g[3],
      rx = x - g[0],
      rz = z - g[1];
    let u = (rx * dx + rz * dz) * g[4];
    if (i > 0 && u < 0) u = 0;
    if (i < NS - 1 && u > 1) u = 1;
    const ex = rx - dx * u,
      ez = rz - dz * u,
      e = ex * ex + ez * ez;
    if (e < best) {
      best = e;
      bs = g[5] + u * DS;
      bl = (-dz * ex + dx * ez < 0 ? -1 : 1) * Math.sqrt(e);
    }
  }
  return [bs, bl];
}
const T0 = evalTrack(0).d,
  TL = Math.hypot(T0[0], T0[2]);
//
export const STRAIGHT = { s0: B.straight_s[0], s1: B.straight_s[1], dir: [T0[0] / TL, T0[2] / TL], grade: T0[1] / TL };
export const TRACK_R = 250;

export const TRESTLE = { sStart: VX.s0, sEnd: VX.s1, formationDrop: 0.6 };
export const SPANS = [VX.span].map(([s0, s1, depth]) => ({ s0, s1, depth }));
export const BUILDINGS = B.buildings;
export const PEAKS = B.peaks;
export const WIND = B.wind;

//
export const LIGHT_TARGETS = [
  ...[-130, -100, -60, -20, 10, 40, 80].map((s) => ({ p: trackAt(s, 0, 2.5), lit: true })),
  { p: [22, VX.waterY + 4, 20], lit: false },
];

export const RIVER = riverRows(); //
const rz0 = RIVER[0][2],
  rz1 = RIVER[RIVER.length - 1][2];
const rIdx = new Int32Array(Math.ceil(rz1 - rz0) + 2);
for (let q = 0, i = 0; q < rIdx.length; q++) {
  while (i < RIVER.length - 2 && RIVER[i + 1][2] <= rz0 + q) i++;
  rIdx[q] = i;
}
function river(z, k) {
  let i = rIdx[Math.max(0, Math.floor(z - rz0))];
  while (i < RIVER.length - 2 && RIVER[i + 1][2] < z) i++;
  const a = RIVER[i],
    b = RIVER[i + 1];
  return a[k] + ((b[k] - a[k]) * (z - a[2])) / (b[2] - a[2]);
}
export const RIVER_Z = [rz0, rz1];
export const riverGuideX = (z) => river(Math.min(rz1, Math.max(rz0, z)), 0);
export const riverGuideY = (z) =>
  z < rz0 ? RIVER[0][1] + (rz0 - z) * 0.08 : z > rz1 ? RIVER[RIVER.length - 1][1] : river(z, 1);
export const riverGuideHalfWidth = (z) =>
  z < rz0 ? Math.max(2, RIVER[0][3] - (rz0 - z) * 0.02) : river(Math.min(rz1, z), 3);

//
export const GRIDS = [
  { n: 1024, half: 256 },
  { n: 1024, half: 2048 },
  { n: 1024, half: 10240 },
];

//
const r1 = (p) => p.map((v) => Math.round(v * 10) / 10);
const area = (name, sub, sr, reg, rr, times) => ({
  name,
  subject: { center: r1(sub), radius: sr },
  region: { center: r1(reg), radius: rr },
  ...(times ? { times } : {}),
});
export const VIEW_AREAS = [
  {
    name: 'approach',
    subject: { center: [-100, 0, 20], radius: 25 },
    region: { center: [-84, 10, 52], radius: 6 },
    times: [2, 12],
  },
  {
    name: 'crossing downstream',
    subject: { center: [30, -30, -5], radius: 70 },
    region: { center: [50, 5, 170], radius: 14 },
  },
  {
    name: 'crossing upstream',
    subject: { center: [30, -25, -5], radius: 60 },
    region: { center: [30, 15, -150], radius: 8 },
  },
  { name: 'exit', subject: { center: [90, -15, -17], radius: 40 }, region: { center: [120, 20, 90], radius: 8 } },
  area('siding and hut', trackAt(-300, -6, 1), 22, trackAt(-258, 12, 9), 4),
  area('upper approach', trackAt(-195, 0, 2), 20, trackAt(-150, 14, 7), 4, [0, 8]),
  area('crossing from the near side', [-10, -15, 0], 35, trackAt(-30, 95, 0), 6, [16, 26]),
  area(
    'gorge below the bridge',
    [riverGuideX(45), riverGuideY(45), 45],
    14,
    [riverGuideX(85) + 1, riverGuideY(85) + 16, 85],
    4,
  ),
  area(
    'river above the bridge',
    [riverGuideX(-400), riverGuideY(-400), -400],
    20,
    [riverGuideX(-300) + 20, riverGuideY(-300) + 40, -300],
    6,
  ),
  area('tunnel portal', trackAt(VX.portal - 10, 0, 4), 10, trackAt(VX.portal - 42, 9, 10), 5),
];
export const VIEW_REGION = VIEW_AREAS[1].region;
//
export const heroCamera = (t) => ({ position: [16, 6, 140], target: [9, 8, 0], fovY: 23 });
