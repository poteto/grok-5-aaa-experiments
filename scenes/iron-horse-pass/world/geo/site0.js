//
//
//
import { BLOCKOUT as B } from '../blockout.js';
import { EVENTS, FRONT } from '../timeline.js';

const fAt = (t) => FRONT[Math.min(FRONT.length - 1, Math.max(0, Math.round(t / (FRONT[1][0] - FRONT[0][0]))))][1];
const [TA, TB] = B.trestle_s,
  [R0, R1, DEPTH] = B.spans[0];

//
//
export const CROSSING_PROFILE = [
  [TA - 12, -0.6],
  [TA - 3, -0.6],
  [TA - 2, -3.2],
  [TA + 1.5, -3.2],
  [TA + 3, -5],
  [TA + 9, -8],
  [TA + 12, -13],
  [TA + 21, -15],
  [TA + 25, -19.5],
  [R0 + 0.5, -19.5],
  [R0 + 6, -33.5],
  [R0 + 8, -36],
  [R1 - 8, -36],
  [R1 - 6, -33.5],
  [R1 - 0.8, -11.6],
  [R1 + 4.5, -11.6],
  [R1 + 5.5, -6],
  [TB - 1.5, -3.2],
  [TB + 2, -3.2],
  [TB + 3, -0.6],
  [TB + 12, -0.6],
];
export function crossingProfile(s) {
  const P = CROSSING_PROFILE;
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
export const LEDGES = [
  { name: 'near-end', kind: 'end-bent', s0: TA - 2, s1: TA + 1.5, halfWidth: 3.5, up: -3.2 },
  { name: 'tower-seat', kind: 'tower', s0: R0 - 8, s1: R0 + 0.5, halfWidth: 7, up: -19.5 },
  { name: 'abutment-seat', kind: 'abutment', s0: R1 - 0.8, s1: R1 + 4.5, halfWidth: 4.5, up: -11.6 },
  { name: 'far-end', kind: 'end-bent', s0: TB - 1.5, s1: TB + 2, halfWidth: 3.5, up: -3.2 },
];
//
export const TRUSS = { s0: R0, s1: R1, depth: DEPTH, topUp: -0.9, halfGauge: 2.0, panels: 8 };
//
export const STANDS = [
  { name: 'under-timber', shot: 5, s: -15, lat: 26.5, up: -21.5, radius: 4 }, //
  { name: 'approach-knoll', shot: 1, s: -86, lat: 46, up: -1.9, radius: 5 }, //
];

//
//
export const FRAMING_SHOULDERS = [
  {
    name: 'west shoulder',
    shots: [1, 6],
    edge: 'right',
    edges: ['right', 'left'],
    radius: 70,
    crest: [
      [-430, -140],
      [-385, -185],
      [-340, -215],
      [-300, -260],
    ],
  },
];

//
//
export const GEOLOGY = { dipDeg: 22, beddingUp: [-0.37, 0.927, 0.06], bandHalf: 140, snowline: 950, treeline: 560 };

//
//
//
export const PORTALS = [
  { name: 'summit tunnel', kind: 'tunnel', s: 200, dir: 1, halfWidth: 2.8, height: 6.8, length: 100 },
  { name: 'spur snowshed', kind: 'snowshed', s: -525, dir: -1, halfWidth: 3.2, height: 6.8, length: 55 },
];
//
export const CULVERTS = [
  { s: -178, drop: 7 },
  { s: 118, drop: 6 },
];
//
const rw = (z) => B.river.reduce((a, r) => (Math.abs(r[2] - z) < Math.abs(a[2] - z) ? r : a));
export const FALLS = [
  [-217, -215.6, 8],
  [-201, -199.8, 7],
].map(([a, b, pool]) => {
  const t = rw(a),
    f = rw(b);
  return {
    lip: t.slice(0, 3),
    foot: f.slice(0, 3),
    halfWidth: t[3],
    drop: Math.round((t[1] - f[1]) * 10) / 10,
    poolRadius: pool,
  };
});
//
export const SIDE_STREAM = [
  [-420, 22, -640],
  [-260, 8, -420],
  [-150, 0, -290],
  [-95, -6, -225],
  [-55, -13, -182],
  [rw(-150)[0] - 22, -19, -163],
  [rw(-150)[0] - 4, -24.8, -150],
];

//
export const ROADBED = {
  drop: 0.6,
  halfWidth: 2.6,
  ballastHalf: 2.1,
  ditch: { lat: -3.6, depth: 0.5 },
  clearHalf: 4.5,
};

//
export const SLIP_ZONE = { s0: fAt(EVENTS.driver_slip[0]) - 18, s1: fAt(EVENTS.grip_returns) + 4 };
//
export const HERO_TREES = [
  { name: 'slip-larch', species: 'larch', s: fAt(EVENTS.driver_slip[0]) - 4, lat: -8.5, height: 19, sheds: true },
];
//
export const FIRE_STRIP = { uphill: 14, downhill: 24 };
//
export const POLE_LINE = { lat: -7.5, spacing: 45 };

//
const segDist = (p, a, b) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    r = [p[0] - a[0], p[1] - a[1], p[2] - a[2]],
    L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
  const u = Math.min(1, Math.max(0, (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / L2));
  return Math.hypot(r[0] - d[0] * u, r[1] - d[1] * u, r[2] - d[2] * u);
};
export function regionDistance(areas, p) {
  let best = 1e9;
  for (const a of areas)
    for (const g of a.regions || [a.region]) {
      if (g.center)
        best = Math.min(best, Math.hypot(p[0] - g.center[0], p[1] - g.center[1], p[2] - g.center[2]) - g.radius);
      else {
        const q = [0, 1, 2].map((i) => Math.max(g.min[i] - p[i], p[i] - g.max[i], 0));
        const o = Math.hypot(...q);
        best = Math.min(
          best,
          o > 0 ? o : -Math.min(...[0, 1, 2].map((i) => Math.min(p[i] - g.min[i], g.max[i] - p[i]))),
        );
      }
    }
  return best;
}
const center = (g) =>
  g.center ? g.center : g.track ? g.track[g.track.length >> 1].slice(1) : g.min.map((v, i) => (v + g.max[i]) / 2);
const radius = (g) => g.radius ?? Math.min(...g.min.map((v, i) => (g.max[i] - v) / 2));
//
export function viewClearance(areas, p) {
  let best = regionDistance(areas, p);
  for (const a of areas)
    for (const g of a.regions || [a.region])
      best = Math.min(best, segDist(p, center(g), center(a.subject)) - Math.min(radius(g), 6));
  return best;
}
