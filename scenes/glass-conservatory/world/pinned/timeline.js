export const DURATION = 25.4;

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
    eye: [-0.5, 1.2, 3.3],
    frameWidth: 12,
    wind: [-0.6, 0, -0.8],
    listed: false,
    hero: false,
    shot: 0,
  },
  {
    id: 'perch',
    kind: 'perch',
    name: 'butterfly lands on a flower, stem dips',
    center: [0.8, 0.85, 3.15],
    radius: 0.5,
    t0: 6,
    t1: 9.6,
    event: 7,
    eye: [0.3, 1.2, 5.5],
    frameWidth: 1.82,
    start: 5.7,
    duration: 4,
    yaw: 0.21,
    from: [1.51, 1.13, 3.2],
    to: [1.51, 1.23, 3.2],
    leaveAt: 8.8,
    show: { span: [-0.8, 2], radius: 0.25 },
    shot: 1,
  },
  {
    id: 'drift',
    kind: 'drift',
    name: 'air moving over the wet path',
    center: [2.37, 0.1, 0.09],
    radius: 1.0,
    t0: 9.6,
    t1: 15.4,
    event: 11.6,
    eye: [1.9, 1.02, -3.2],
    frameWidth: 6,
    wind: [-0.6, 0, -0.8],
    listed: false,
    hero: false,
    shot: 2,
  },
  {
    id: 'drip',
    kind: 'drip',
    name: 'leaves falling with a dry twig bend a fern frond',
    center: [-1, 0.9, -11.3],
    radius: 0.8,
    t0: 21,
    t1: 25.4,
    event: 23,
    eye: [-2.85, 1.4, -14.1],
    frameWidth: 3.49,
    yaw: 2.558,
    dir: [-0.83, 0, 0.55],
    wind: [-0.83, 0, 0.55],
    from: [-0.92, 1.3, -11.36],
    to: [-1.17, 0.6, -11.19],
    show: { span: [-1, 1.8], radius: 0.45 },
    shot: 4,
  },
  {
    id: 'drip-quiet',
    kind: 'flight',
    name: 'no crossing in front of the twig',
    center: [-1, 0.9, -11.3],
    radius: 0.5,
    t0: 21,
    t1: 25.4,
    count: 0,
    hidden: true,
    shot: 4,
  },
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
  { shot: 0, from: [-0.6, 1.05, 2.9], to: [-1.4, 1.4, -2.6], r: 0.6 },
  { shot: 0, from: [-0.6, 1.05, 2.9], to: [2.4, 1.2, -3], r: 0.7 },
  { shot: 1, from: [0.3, 1.2, 5.5], to: [0.66, 0.95, 3.83], r: 0.3 },
  { shot: 2, from: [1.9, 1.02, -3.2], to: [2.4, 0.9, 1.5], r: 0.5 },
  { shot: 3, from: [-2.42, 1.42, -16.9], to: [-3.0, 1.5, -26], r: 0.5 },
  { shot: 4, from: [-2.85, 1.4, -14.1], to: [-1.38, 1, -11.88], r: 0.3 },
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
