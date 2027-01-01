export const SHOTS = [
  {
    name: 'wide',
    dur: 3,
    from: 0,
    rate: 1,
    flare: true,
    what: 'The whole stall under its awning, with the lane running off behind it. Slow push in; the flare shows midway.',
    a: { position: [-1.3569, 1.5267, -0.6908], target: [-1.0498, 1.2, -3.6035], fovY: 0.7004 },
    b: { position: [-1.3431, 1.5133, -0.8092], target: [-0.9902, 1.2, -3.5965], fovY: 0.6596 },
    focus: [-1.05, 1, -3.3],
  },
  {
    name: 'wok',
    dur: 3,
    from: 0,
    rate: 1,
    flare: true,
    what: 'The wok resting on the burner, steam rising, then the oil catching fire. Slow push in.',
    a: { position: [-0.2181, 1.786, -2.1767], target: [-1.1319, 1.1953, -3.6107], fovY: 0.5233 },
    b: { position: [-0.2181, 1.786, -2.1767], target: [-1.1081, 1.2047, -3.6293], fovY: 0.4879 },
    focus: [-1.05, 0.97, -3.6],
  },
  {
    name: 'produce',
    dur: 3,
    from: 0,
    rate: 1,
    flare: false,
    what: 'Bok choy, eggs and chillies on the ledge in front of the range. Slow drift along the ledge.',
    a: { position: [0.2113, 1.555, -2.569], target: [-0.6169, 0.8507, -3.4514], fovY: 0.3267 },
    b: { position: [0.2113, 1.555, -2.569], target: [-0.5831, 0.8593, -3.4886], fovY: 0.3107 },
    focus: [-0.6, 0.88, -3.36],
    aperture: 0.008,
    calm: true,
    calmT: 4,
  },
  {
    name: 'steamers',
    dur: 3,
    from: 0,
    rate: 1,
    flare: false,
    what: 'Close over the range: noodles steaming in the wok, the ladle resting in them, crust around the burner. Slow push in.',
    a: { position: [-0.9538, 1.8499, -2.5538], target: [-1.1498, 0.95, -3.6083], fovY: 0.3783 },
    b: { position: [-0.9538, 1.8499, -2.5538], target: [-1.1302, 0.95, -3.6117], fovY: 0.3562 },
    focus: [-1.03, 0.94, -3.6],
    aperture: 0.006,
    calm: true,
    calmT: 9,
  },
  {
    name: 'counter',
    dur: 3,
    from: 0,
    rate: 1,
    flare: false,
    what: 'The stall seen from across the lane: hanging curtain and coat behind, produce along the counter. Slow pull back.',
    a: { position: [1.9, 1.5, -2.2], target: [-1.4101, 1.28, -3.6271], fovY: 0.4074 },
    b: { position: [1.9, 1.5, -2.2], target: [-1.3899, 1.28, -3.6729], fovY: 0.4326 },
    focus: [-1, 1, -3.6],
    calm: true,
    calmT: 14,
  },
];

export const DURATION = SHOTS.reduce((a, q) => a + q.dur, 0);

const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

export function shotCam(i, s) {
  const q = SHOTS[typeof i === 'string' ? SHOTS.findIndex((x) => x.name === i) : i];
  if (!q) return null;
  const x = Math.min(q.dur, Math.max(0, +s || 0)),
    v = x / q.dur;
  const u = 0.6 * v + 0.4 * v * v * (3 - 2 * v);
  const position = mix(q.a.position, q.b.position, u),
    target = mix(q.a.target, q.b.target, u);
  const f = [target[0] - position[0], target[1] - position[1], target[2] - position[2]],
    l = Math.hypot(f[0], f[1], f[2]) || 1;
  const focusDistance =
    ((q.focus[0] - position[0]) * f[0] + (q.focus[1] - position[1]) * f[1] + (q.focus[2] - position[2]) * f[2]) / l;
  const c = {
    position,
    target,
    fovY: q.a.fovY + (q.b.fovY - q.a.fovY) * u,
    focusDistance,
    shot: 0,
    setup: 'cut-' + q.name,
    view: q.name,
  };
  if (q.aperture !== undefined) c.lens = { aperture: q.aperture };
  if (q.calm) {
    c.calm = true;
    c.calmT = (q.calmT || 0) + x;
  }
  return c;
}

export const shotTime = (i, s) => {
  const q = SHOTS[i];
  return q.from + q.rate * Math.min(q.dur, Math.max(0, s));
};

const TABLE = Object.fromEntries(SHOTS.map((q, i) => [q.name, () => (t) => shotCam(i, (t - q.from) / q.rate)]));

export const cameras = {};
function offer(S) {
  for (const k of Object.keys(cameras)) delete cameras[k];
  Object.assign(cameras, TABLE);
  if (!S.cameras) S.cameras = {};
  Object.assign(S.cameras, TABLE);
  S.shotset = { SHOTS, DURATION, shotCam, shotTime };
}
export function scene(S) {
  offer(S);
}
export function world(S) {
  offer(S);
}
