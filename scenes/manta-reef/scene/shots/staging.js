import { DURATION } from './curve.js';
import { makeRig } from './rig.js';
import { SHOTS, EVENTS } from './edit.js';

const route = { at: (t) => world.mantaAt(t / DURATION) };
let world = null,
  built = null;
const rig = () => (built ||= makeRig(SHOTS, route.at, { span: world.span }));
const wrap = (t) => (t >= 0 && t < DURATION ? t : ((t % DURATION) + DURATION) % DURATION);

export function bindStaging(w) {
  world = w;
  return STAGING;
}
const authored = (t) => rig().at(wrap(t));
const CUTS = SHOTS.slice(1).map((s) => s.t0);
const index = (t) => CUTS.filter((c) => wrap(t) >= c).length;

export function viewAt(t, cameraAt = authored) {
  const c = cameraAt(t),
    p = c.position,
    d = c.target.map((v, i) => v - p[i]),
    n = Math.hypot(...d),
    f = d.map((v) => v / n);
  const h = Math.hypot(f[0], f[2]),
    r = [-f[2] / h, 0, f[0] / h],
    u = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]];
  const ty = Math.tan((c.fovY * Math.PI) / 360),
    tx = ty * (16 / 9),
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return {
    position: p,
    forward: f,
    right: r,
    up: u,
    fovY: c.fovY,
    focusDistance: c.focusDistance,
    project(q) {
      const v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
        z = dot(v, f);
      return z > 0.05 ? [dot(v, r) / z / tx, dot(v, u) / z / ty, z] : null;
    },
    unproject(x, y, z) {
      return [0, 1, 2].map((i) => p[i] + (f[i] + r[i] * x * tx + u[i] * y * ty) * z);
    },
  };
}

const shots = SHOTS.map((S, index) => ({
  index,
  id: S.id,
  size: S.size,
  intent: S.intent,
  t0: S.t0,
  t1: S.t1,
  fovY: S.fov,
}));
let ev = null;
const events = () =>
  EVENTS.map((e) => {
    const S = SHOTS[index(e.t)],
      m = route.at(e.t);
    const position = e.position || m.position,
      c = authored(e.t).position;
    return {
      t0: S.t0,
      t1: S.t1,
      ...e,
      shot: S.id,
      position,
      distance: Math.hypot(...position.map((v, i) => v - c[i])),
      ...(e.with === 'manta' ? { heading: m.forward, speed: m.speed } : {}),
    };
  });

export const STAGING = {
  duration: DURATION,
  cuts: CUTS,
  loop: false,
  shots,
  get events() {
    return (ev ||= events());
  },
  viewAt,
  shotAt: (t) => shots[index(t)],
};
