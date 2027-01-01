//
//
//
//
//

import { makeCross } from './cross.js';
import { makeChasm } from './chasm.js';
export const VAST = { on: true, version: 9 };

//
const CROSSING0 = {
  s0: -50,
  s1: 210,
  portal: 250, //
  //
  span: [0, 44, 6.5],
  waterY: -108, //
  riverS: 22, //
  riverHalf: 9,
};

//
//
const PROFILE0 = [
  [-70, -0.6],
  [-53, -0.6],
  [-52, -3.2],
  [-48.5, -3.2],
  [-45, -12],
  [-40, -28],
  [-34, -46],
  [-28, -62],
  [-21, -77],
  [-14, -89],
  [-11, -94],
  [1, -94], //
  [5, -103],
  [10, -110.5],
  [34, -111],
  [39, -104],
  [43, -97],
  [55, -97], //
  [66, -100],
  [80, -98],
  [100, -88],
  [125, -71],
  [150, -53],
  [175, -34],
  [195, -17],
  [204, -8],
  [208.5, -3.2],
  [212, -3.2],
  [213, -0.6],
  [224, -0.6],
];
function profileAt0(s) {
  const P = PROFILE0;
  if (s <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++)
    if (s <= P[i][0]) {
      const a = P[i - 1],
        b = P[i];
      return a[1] + ((b[1] - a[1]) * (s - a[0])) / Math.max(1e-6, b[0] - a[0]);
    }
  return P[P.length - 1][1];
}
//
const SEATS0 = [
  { name: 'near-end', kind: 'end-bent', s0: -52, s1: -48.5, halfWidth: 3.5, up: -3.2 },
  { name: 'tower-seat', kind: 'tower', s0: -11, s1: 1, halfWidth: 14, up: -94 },
  { name: 'far-tower-seat', kind: 'tower2', s0: 43, s1: 55, halfWidth: 14, up: -97 },
  { name: 'far-end', kind: 'end-bent', s0: 208.5, s1: 212, halfWidth: 3.5, up: -3.2 },
];

//
//
//
//
export const AXIS = [
  [-6400, -2300, 470, 150, 300, 400],
  [-5800, -1900, 400, 200, 350, 500],
  [-5200, -1550, 320, 260, 400, 560],
  [-4600, -1250, 230, 320, 450, 600],
  [-4000, -950, 150, 380, 480, 620],
  [-3400, -700, 80, 440, 500, 620],
  [-2800, -480, 20, 500, 480, 600],
  [-2200, -280, -30, 540, 430, 560],
  [-1650, -120, -62, 540, 350, 500],
  [-1150, 10, -84, 460, 260, 420],
  [-750, 60, -96, 400, 190, 300],
  [-480, 70, -101.5, 320, 140, 170],
  [-290, 70, -104.5, 190, 122, 150],
  [-150, 70, -106, 120, 112, 140],
  [-60, 70, -107.2, 85, 110, 140],
  [0, 70, -108, 80, 110, 140],
  [100, 75, -110.5, 120, 100, 140],
  [250, 90, -117, 220, 70, 170],
  [500, 120, -133, 360, 50, 210],
  [900, 80, -172, 480, 40, 260],
  [1300, -120, -222, 560, 30, 240],
  [1700, -380, -245, 600, 20, 200],
];

//
export const RIDGES = [
  {
    floor: -100,
    k: 0.9,
    crest: [
      [-1000, 150, -900],
      [-700, 110, -800],
      [-450, 55, -720],
      [-250, -10, -670],
      [-110, -120, -640],
    ],
  },
  {
    floor: -85,
    k: 0.95,
    crest: [
      [-1400, 280, -1650],
      [-1000, 220, -1500],
      [-650, 140, -1380],
      [-380, 50, -1300],
      [-200, -100, -1250],
    ],
  },
  {
    floor: -70,
    k: 0.95,
    crest: [
      [1400, 480, -1900],
      [950, 380, -1760],
      [580, 270, -1650],
      [280, 140, -1580],
      [60, -90, -1540],
    ],
  },
  {
    floor: -20,
    k: 0.95,
    crest: [
      [-1900, 480, -2850],
      [-1400, 390, -2680],
      [-1000, 280, -2540],
      [-680, 150, -2440],
      [-460, -40, -2380],
    ],
  },
  {
    floor: 60,
    k: 0.95,
    crest: [
      [900, 600, -3700],
      [400, 500, -3520],
      [-50, 370, -3380],
      [-380, 230, -3280],
      [-560, 40, -3230],
    ],
  },
];
export const SPURS = [];

//
//
//
//
export const HERO = {
  name: 'approach escarpment',
  rim: [
    [-190, -420, -5, 120, 0.5],
    [-120, -220, -4, 100, 0.5],
    [-80, -110, -3, 90, 0.55],
    [-58, -40, -3, 70, 0.6],
    [-49, -8, -3, 50, 0.6],
    [-47, 24, -3, 55, 0.6],
    [-53, 39, -3, 55, 0.6],
    [-66, 51, -4, 60, 0.7],
    [-103, 63, -6, 66, 0.64],
    [-107, 72, -9, 62, 0.42],
    [-136, 79, -12, 72, 0.42],
    [-145, 77, -16, 80, 0.7],
    [-181, 98, -26, 110, 0.72],
    [-189, 111, -32, 130, 0.5],
    [-230, 139, -45, 170, 0.5],
    [-292, 191, -60, 200, 0.5],
    [-398, 297, -80, 220, 0.5],
  ],
  //
  from: [-47, 20],
  to: [-190, 110],
  facing: 70, //
};

//
export const CLIFFS = [
  { name: 'bridal fall', lip: [640, 190, -1000], dir: [-0.4, 0.92], foot: -30, width: 100, back: 600 },
];

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
//
export function axis(z, c) {
  const K = AXIS,
    m = K.length;
  if (z <= K[0][0]) return K[0][c];
  if (z >= K[m - 1][0]) return K[m - 1][c];
  let i = 1;
  while (K[i][0] < z) i++;
  const a = K[i - 1],
    b = K[i],
    p = K[Math.max(0, i - 2)],
    q = K[Math.min(m - 1, i + 1)],
    d = b[0] - a[0],
    t = (z - a[0]) / d;
  const ma = i > 1 ? ((b[c] - p[c]) / (b[0] - p[0])) * d : 0,
    mb = i < m - 1 ? ((q[c] - a[c]) / (q[0] - a[0])) * d : 0,
    t2 = t * t,
    t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * ma + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * mb;
}
export const valleyX = (z) => axis(z, 1);
export const valleyY = (z) => axis(z, 2);
export const valleyHalf = (z) => axis(z, 3);

//
export const CUES = {
  //
  falls: CLIFFS.map((c) => {
    const l = Math.hypot(c.dir[0], c.dir[1]),
      d = [c.dir[0] / l, c.dir[1] / l],
      drop = c.lip[1] - c.foot,
      o = drop * 0.2;
    return {
      name: c.name,
      x: c.lip[0],
      z: c.lip[2],
      drop,
      lip: c.lip,
      foot: [c.lip[0] + d[0] * o, c.foot, c.lip[2] + d[1] * o],
      dir: d,
      halfWidth: 10,
    };
  }),
  //
  hamlet: { x: -10, z: -1140, r: 120 },
  //
  hut: { s: -76, lat: -11 },
  //
  birds: [
    { c: [60, -30, -160], r: 70 },
    { c: [0, 60, -700], r: 160 },
  ],
};

//
export function coarseHeight(x, z) {
  const cx = axis(z, 1),
    y = axis(z, 2),
    w = axis(z, 3),
    top = axis(z, x < cx ? 4 : 5),
    d = Math.abs(x - cx) - w;
  if (d <= 0) return y + 1.5 + 3 * sm(0, w, Math.abs(x - cx));
  const run = Math.max(90, top * 1.3),
    u = Math.min(1, d / run);
  return y + 4.5 + top * (u * u * (3 - 2 * u) * 0.6 + 0.4 * Math.sqrt(u));
}

//
export const RIVER_SPAN = [-4800, 1700];
//
const BENDS = [
  [-3600, 0],
  [-3250, -230],
  [-2800, 0],
  [-2400, 200],
  [-2000, 40],
  [-1560, -230],
  [-1260, 40],
  [-1000, 90],
  [-800, 30],
  [-640, 60],
  [-420, -30],
  [-150, 0],
];
function bend(z) {
  const K = BENDS;
  if (z <= K[0][0] || z >= K[K.length - 1][0]) return 0;
  let i = 1;
  while (K[i][0] < z) i++;
  const a = K[i - 1],
    b = K[i],
    p = K[Math.max(0, i - 2)],
    q = K[Math.min(K.length - 1, i + 1)],
    d = b[0] - a[0],
    t = (z - a[0]) / d;
  const ma = ((b[1] - p[1]) / (b[0] - p[0])) * d,
    mb = ((q[1] - a[1]) / (q[0] - a[0])) * d,
    t2 = t * t,
    t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * ma + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * mb;
}
function riverX0(z) {
  const cx = axis(z, 1),
    w = axis(z, 3),
    free = sm(40, 500, Math.abs(z + 4));
  const m = 0.6 * Math.sin(z / 300 + 0.9) + 0.28 * Math.sin(z / 125 + 2.1) + 0.12 * Math.sin(z / 47 + 1.0);
  const guided = sm(-3900, -3500, z) * (1 - sm(-300, -150, z));
  const off = m * Math.min(w, 420) * 0.55 * (1 - 0.8 * guided) + bend(z);
  return 21.7 + (cx - 21.7) * sm(10, 200, Math.abs(z + 4)) + off * free;
}
function riverHalf0(z) {
  const a = Math.abs(z + 4),
    base = z < 0 ? 9 + 14 * sm(150, 1600, a) * (1 - 0.7 * sm(3200, 4800, a)) : 9 + 8 * sm(150, 1200, a);
  return base * (1 + 0.18 * Math.sin(z / 63 + 1.3) * sm(30, 150, a) + 0.1 * Math.sin(z / 23) * sm(20, 100, a));
}
//
function riverY0(z) {
  const y = axis(z, 2);
  return y;
}
//
export const OLD = {
  CROSSING: CROSSING0,
  PROFILE: PROFILE0,
  SEATS: SEATS0,
  profileAt: profileAt0,
  riverX: riverX0,
  riverHalf: riverHalf0,
  riverY: riverY0,
  axis,
};
export const CROSS = makeChasm(OLD, makeCross(OLD));
export const SILL_FALLS = CROSS.FALLS;
export const { CROSSING, PROFILE, SEATS, riverX, riverHalf, riverY } = CROSS;
export function profileAt(s) {
  const P = PROFILE;
  if (s <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++)
    if (s <= P[i][0]) {
      const a = P[i - 1],
        b = P[i];
      return a[1] + ((b[1] - a[1]) * (s - a[0])) / Math.max(1e-6, b[0] - a[0]);
    }
  return P[P.length - 1][1];
}
export function riverRows() {
  const out = [];
  for (let z = RIVER_SPAN[0]; z <= RIVER_SPAN[1]; z += Math.abs(z) < 300 ? 1 : Math.abs(z) < 400 ? 5 : 15)
    out.push([+riverX(z).toFixed(2), +riverY(z).toFixed(2), z, +riverHalf(z).toFixed(2)]);
  return out;
}

//
//
//
//
export function valleyClaim(x, z) {
  const r = Math.hypot(x, z),
    near = 1 - sm(1300, 1800, r);
  const cx = axis(z, 1),
    hw = axis(z, 3),
    top = axis(z, x < cx ? 4 : 5);
  const cs = 1 / Math.hypot(1, (axis(z + 40, 1) - axis(z - 40, 1)) / 80);
  const d = Math.abs(x - cx) * cs - hw - Math.max(160, top * 0.9);
  const trough = (1 - sm(0, 500, d)) * sm(-4600, -3800, z) * (1 - sm(1200, 2000, z));
  return Math.max(near, trough);
}
