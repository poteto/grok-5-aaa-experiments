import * as V from '../../../world/geo/vast.js';
import { makeSite } from '../../../parts/cues/site.js';
import { SEAT } from './depth.js';
export const PLAN = [
  [1, 0.55, 300, -15, [150, 80, 150], 0.018, 0.9],
  [3, 0.7, 330, -10, [200, 100, 180], 0.018, 0.9],
  [3, 0.36, 300, 0, [150, 80, 150], 0.014, 0.9],
  [1, 0.8, 350, -40, [160, 45, 120], 0.011, 0.7, { tuck: 1, seed: 0.63, soft: 1.4 }],
  [2, 0.73, 540, 15, [360, 110, 150], 0.022, 0.5, { tuck: 1, seed: 2.8, soft: 1.5, trail: 1 }],
];
function along(K, u) {
  const f = Math.min(0.999, Math.max(0, u)) * (K.length - 1),
    i = Math.floor(f),
    t = f - i,
    a = K[i],
    b = K[i + 1];
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
  return { p: a.map((v, k) => v + (b[k] - v) * t), d: [(b[0] - a[0]) / l, (b[2] - a[2]) / l] };
}
const lift = (S, x, y, z, r) => {
  for (let k = 0; k < 8 && S.sun([x, y + r * 0.6, z]) < 0.6; k++) y += 15;
  return y;
};
export function seat(S, [ri, u, back, up, r, dens, lean = 0, o = {}], i) {
  const R = (V.RIDGES || [])[ri];
  if (!R) return null;
  const cam = SEAT,
    { p, d } = along(R.crest, u);
  const vx = p[0] - cam.o[0],
    vz = p[2] - cam.o[2],
    L = Math.hypot(vx, vz);
  const x = p[0] + (vx / L) * back,
    z = p[2] + (vz / L) * back;
  const crest = Math.max(p[1], S.H(p[0], p[2]));
  let sight = cam.o[1] + ((crest - cam.o[1]) * (L + back)) / L;
  if (o.tuck) {
    let m = -1;
    for (let s = L * 0.6; s < L + back - r[2] * 0.5; s += 15)
      m = Math.max(m, (S.H(cam.o[0] + (vx / L) * s, cam.o[2] + (vz / L) * s) - cam.o[1]) / s);
    sight = cam.o[1] + m * (L + back);
  }
  const y = lift(S, x, Math.max(sight + up, S.H(x, z) + r[1] * (o.tuck ? 0 : 0.5)), z, r[1]);
  const yaw = Math.atan2(-d[1], d[0]);
  return { c: [x, y, z], r, dens, yaw, seed: o.seed ?? 0.173 * i + 0.11, soft: o.soft, trail: o.trail, lean: -lean };
}
export function placeClouds(ctx, plan = PLAN) {
  const S = makeSite(ctx),
    cam = SEAT;
  const L = plan.map((p, i) => seat(S, p, i)).filter(Boolean);
  const dist = (b) => Math.hypot(b.c[0] - cam.o[0], b.c[2] - cam.o[2]);
  return L.sort((a, b) => dist(a) - dist(b));
}
