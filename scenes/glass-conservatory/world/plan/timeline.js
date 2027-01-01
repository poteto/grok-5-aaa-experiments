import { gather, END, retime } from '../stage/index.js';
export const DURATION = END;

export const SITES = [
  {
    id: 'g-open',
    kind: 'gust',
    name: 'gust of wind through foliage',
    center: [0.5, 1.5, 0],
    radius: 4,
    t0: 0,
    t1: 6,
    event: 2.5,
    eye: [0.18, 1.26, 2.4],
    frameWidth: 12,
    wind: [-0.6, 0, -0.8],
    listed: false,
    hero: false,
    shot: 0,
  },
  ...gather('SITES', 'perch'),
  {
    id: 'drift',
    kind: 'drift',
    name: 'air moving over the wet path',
    center: [2.37, 0.1, 0.09],
    radius: 1.0,
    t0: retime(9.6),
    t1: retime(15.4),
    event: retime(11.6),
    eye: [1.9, 1.02, -3.2],
    frameWidth: 6,
    wind: [-0.6, 0, -0.8],
    listed: false,
    hero: false,
    shot: 2,
  },
  ...gather('SITES', 'drop'),
  {
    id: 'spill',
    kind: 'spill',
    name: 'fountain overflow spills from a leaf',
    center: [-1.55, 0.1, -2.7],
    radius: 0.8,
    t0: 1.5,
    t1: 5.4,
    hero: false,
    inFrame: false,
    hidden: true,
  },
];

export const SHOWN = SITES.filter((s) => s.t0 != null && s.t1 != null && !s.hidden && s.listed !== false).map((s) => {
  const o = s.show || {},
    r = (v) => Math.round(v * 100) / 100;
  return {
    name: s.name || s.id,
    center: o.center || s.center,
    radius: o.radius ?? s.radius,
    start: o.span ? r(Math.max(s.t0, s.event + o.span[0])) : s.t0,
    end: o.span ? r(Math.min(s.t1, s.event + o.span[1])) : s.t1,
  };
});

export const SIGHTLINES = [
  { shot: 0, from: [0.2, 1.26, 2.6], to: [-1.4, 1.4, -2.6], r: 0.6 },
  { shot: 0, from: [0.2, 1.26, 2.6], to: [1.8, 1.2, -3.5], r: 0.6 },
  ...gather('SIGHTLINES', 'perch'),
  { shot: 2, from: [1.42, 1.7, -4.3], to: [2.2, 0.9, 2.4], r: 0.55 },
  { shot: 3, from: [-2.42, 1.42, -16.2], to: [-2.8, 1.6, -27.5], r: 0.6 },
  { shot: 3, from: [-2.42, 1.42, -16.2], to: [-4.8, 1.2, -25.8], r: 0.45 },
  { shot: 3, from: [-2.42, 1.42, -16.2], to: [-5.2, 2.4, -23.5], r: 0.45 },
  ...gather('SIGHTLINES', 'drop'),
];

export function sightlineDist(x, y, z) {
  let best = 1e9;
  for (const l of SIGHTLINES) {
    const a = l.from,
      ex = l.to[0] - a[0],
      ey = l.to[1] - a[1],
      ez = l.to[2] - a[2];
    const px = x - a[0],
      py = y - a[1],
      pz = z - a[2],
      t = Math.min(1, Math.max(0, (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez)));
    best = Math.min(best, Math.hypot(px - ex * t, py - ey * t, pz - ez * t) - l.r);
  }
  return best;
}
