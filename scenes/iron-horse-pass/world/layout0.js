//
import { BLOCKOUT as B } from './blockout.js';
import { trackAt } from '../layout.js';
export * from '../layout.js';
export const TRESTLE = { sStart: B.trestle_s[0], sEnd: B.trestle_s[1], formationDrop: 0.6 };
export const SPANS = B.spans.map(([s0, s1, depth]) => ({ s0, s1, depth }));
export const BUILDINGS = B.buildings;
export const PEAKS = B.peaks;
export const WIND = B.wind;

//
export const LIGHT_TARGETS = [
  ...[-130, -100, -60, -20, 10, 40, 80].map((s) => ({ p: trackAt(s, 0, 2.5), lit: true })),
  { p: [5, -32, 20], lit: false },
];

export const RIVER = B.river; //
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
    region: { center: [-80, 10, 62], radius: 8 },
    times: [2, 12],
  },
  {
    name: 'crossing downstream',
    subject: { center: [-5, -8, 0], radius: 35 },
    region: { center: [10, 8, 80], radius: 14 },
  },
  {
    name: 'crossing upstream',
    subject: { center: [0, -8, 0], radius: 30 },
    region: { center: [0, 12, -60], radius: 8 },
  },
  { name: 'exit', subject: { center: [70, 4, -12], radius: 20 }, region: { center: [75, 16, 30], radius: 8 } },
  area('siding and hut', trackAt(-300, -6, 1), 22, trackAt(-272, 34, 9), 7),
  area('upper approach', trackAt(-195, 0, 2), 20, trackAt(-170, 40, 10), 7, [0, 8]),
  area('crossing from the near side', [-20, -8, 0], 25, trackAt(-34, 62, 2), 6, [16, 26]),
  area('gorge below the bridge', [riverGuideX(45), -36, 45], 14, [riverGuideX(85) + 1, riverGuideY(85) + 16, 85], 4),
  area('falls head', [riverGuideX(-207), -17, -207], 14, [riverGuideX(-165), -8, -165], 5),
  area('tunnel portal', trackAt(190, 0, 4), 10, trackAt(158, 9, 10), 5),
];
export const VIEW_REGION = VIEW_AREAS[1].region;
//
export const heroCamera = (t) => ({ position: [16, 6, 140], target: [9, 8, 0], fovY: 23 });
