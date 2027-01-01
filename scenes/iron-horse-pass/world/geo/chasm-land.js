//
//
import { CHASM as P } from './chasm.js';
import { trackAt } from '../../layout.js';

const at = (s, l = 0, up = 0) => trackAt(s, l, up);
const prof = (s) => {
  const K = P.profile;
  if (s <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++)
    if (s <= K[i][0]) {
      const a = K[i - 1],
        b = K[i];
      return a[1] + ((b[1] - a[1]) * (s - a[0])) / Math.max(1e-6, b[0] - a[0]);
    }
  return K[K.length - 1][1];
};
export const profAt = prof;

const F0 = P.falls[0],
  F1 = P.falls[1] || { z0: 70, z1: 73.5, y0: P.waterY - 1, y1: P.waterY - 8, half: 15 };
const cx = P.riverS * 0.98458,
  cz = P.riverS * -0.17493;
const rxAt = (z) => {
  const K = P.path;
  let o = K[0][1];
  for (let i = 1; i < K.length; i++)
    if (z <= K[i][0]) {
      const a = K[i - 1],
        b = K[i];
      o = a[1] + ((b[1] - a[1]) * (z - a[0])) / (b[0] - a[0]);
      break;
    }
  return cx + o;
};

//
let rs = (P.span2[0] + P.span2[1]) / 2,
  rlow = 1e9;
for (const [s, u] of P.profile)
  if (s > P.span2[0] && s < P.span2[1] && u < rlow) {
    rlow = u;
    rs = s;
  }
const R0 = at(rs, 0, rlow);
const pt = (s, l, dy, w) => {
  const p = at(s, l);
  return [p[0], R0[1] + dy, p[2], w];
};
//
const G1 = P.was ? P.was.falls[1] : F1;
const mouthZ = G1.z1 + 48,
  mouthX = rxAt(mouthZ) + 16;
const m1 = at(rs - 1, 32),
  m2 = at(rs - 4, 70);
const lerp = (a, b, t) => a + (b - a) * t;
//
export const RAVINE = [
  pt(rs + 60, -120, 34, 4),
  pt(rs + 44, -95, 24, 5),
  pt(rs + 22, -70, 14, 6),
  pt(rs + 8, -42, 6, 6),
  pt(rs, -18, 1.5, 6.5),
  pt(rs, 0, 0, 6.5),
  pt(rs, 15, -1.5, 7),
  [m1[0], R0[1] - 8, m1[2], 8],
  [m2[0], R0[1] - 18, m2[2], 9],
  [lerp(m2[0], mouthX, 0.35), lerp(R0[1] - 18, G1.y1, 0.45), lerp(m2[2], mouthZ, 0.5), 10],
  [lerp(m2[0], mouthX, 0.7), lerp(R0[1] - 18, G1.y1, 0.8), lerp(m2[2], mouthZ, 0.8), 12],
  [mouthX, G1.y1 + 0.5, mouthZ, 16],
];
//
export const RAVINE0 = RAVINE.slice();
if (P.ravine) RAVINE.splice(RAVINE.length - (P.ravineCut || 2), P.ravineCut || 2, ...P.ravine);

//
const M = (name, s, l, up, a, b, az, k = 3.2) => {
  const p = at(s, l, up);
  return { name, x: p[0], z: p[2], y: p[1], a, b, az, k };
};
const W = P.towerW,
  E = P.towerE,
  s2 = P.span2;
const A = (name, x, z, y, a, b, az, k = 3.2) => ({ name, x, z, y, a, b, az, k });
const eP = at((E[0] + E[1]) / 2),
  gP = at((E[1] + s2[0]) / 2 + 6, 0, prof((E[1] + s2[0]) / 2 + 6)),
  rP = at(s2[1] + 16, 0, prof(s2[1] + 16)),
  fP = at(s2[1] + 45, 0, prof(s2[1] + 45));
export const MASSES = [
  //
  M('east prow', E[0] + 26, 20, E[2] - 20, 8, 5, 105, 5),
  A('great buttress', gP[0] + 16, gP[2] + 34, gP[1] - 26, 17, 11, 100, 4),
  A('buttress step', gP[0] + 16, gP[2] + 66, gP[1] - 38, 16, 10, 115, 3.6),
  A('ravine gate', rP[0] + 18, rP[2] + 32, rP[1] - 24, 15, 12, 115, 3.6),
  A('long rib', rP[0] + 28, rP[2] + 70, rP[1] - 36, 20, 13, 100, 3.2),
  A('rib nose', rP[0] + 18, rP[2] + 108, rP[1] - 50, 16, 10, 110, 3),
  A('far spur', fP[0] + 36, fP[2] + 90, fP[1] - 50, 22, 14, 100, 2.6),
];

//
export const VIEWS = [
  { p: [-60, -1, 99], q: [-57, -3, 6], f: 28 },
  { p: [55, -60, 183], q: [27, -45, -5], f: 46 },
  { p: [35, -50, 220], q: [27, -42, -5], f: 46 },
  { p: [30, -8, 16], q: [-20, -4, 4], f: 43 },
  { p: [59, 18, 100], q: [15, -12, 0], f: 47 },
  { p: [70, 50, 240], q: [40, -5, -5], f: 47 },
  { p: [83, 88, 380], q: [41, 20, -11], f: 47 },
  { p: [30, -85, 60], q: [26, -80, -40], f: 55 },
];

export const LAND = {
  fall: F0,
  lower: F1,
  seat: G1.y1,
  cross: [cx, cz],
  ravineS: rs,
  ravine: RAVINE,
  masses: MASSES,
  views: VIEWS,
};
