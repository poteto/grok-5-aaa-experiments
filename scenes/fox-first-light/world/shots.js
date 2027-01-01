import { clamp } from '../engine/math.js';
import { DURATION, FOX_TRACK, EDIT, BEATS } from './staging.js';
import { PLAN, cutTimes } from './camera_plan.js';
import { ACTIVE, editCuts } from './cam_edit.js';
import * as G from './ground.js';
import * as GS from '../modules/geometry/slot.js';
import { CUT as FILM_CUT } from '../film/core/layout.js';

const NEW_SET = !!(
  G.GROUND_EDIT ||
  G.GROUND_LOAD ||
  Object.values(G.DRESSING || {}).some((v) => v != null) ||
  GS.MODULES?.length
);
export const redesigned = (w) => NEW_SET || !!(w?.geo || w?.geometry);
export const COVER = {
  solve: null,
  hidden: !!PLAN.late,
  late: false,
  clear: true,
  expose() {
    this.hidden = false;
    return this.solve?.() ?? null;
  },
  camera(i, t, w) {
    if (this.hidden && w?.fox && redesigned(w)) this.hidden = false;
    return this.hidden ? null : this.solve?.()?.shots[i].cam(t);
  },
};
const cut0 = (ACTIVE ? editCuts : cutTimes)({
  stop: BEATS.stalkEnd - 0.35,
  exit: Math.min(DURATION - 1, BEATS.restEnd + 0.27),
}).cuts;
export const SHOTS = PLAN.shots.map((q, i) => ({
  id: q.id,
  t0: i ? cut0[i] : 0,
  t1: i < PLAN.shots.length - 1 ? cut0[i + 1] : DURATION,
  camera: (t, shot, env) => COVER.camera(i, t, env.world) ?? env.base(t),
}));

export const CUT = { ...EDIT, t0: FILM_CUT.t0, t1: FILM_CUT.t1 };
export const shotIndex = (t) => {
  let i = 0;
  while (i < SHOTS.length - 1 && t >= SHOTS[i + 1].t0 - 1e-7) i++;
  return i;
};
export const shotAt = (t) => SHOTS[shotIndex(t)];

export const CAMERA_TRACK = [
  [-5.6, 13.6],
  [-4.4, 13.4],
  [-3.0, 13.1],
  [-2.2, 12.9],
  [-1.9, 12.85],
  [-0.9, 12.7],
  [0.0, 12.6],
  [1.4, 12.8],
];
const EXTRA = SHOTS.flatMap((s) => s.clear || []);

export function distToPolyline(x, z, pts) {
  let best = pts.length === 1 ? Math.hypot(x - pts[0][0], z - pts[0][1]) : Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1];
    const dx = bx - ax,
      dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

export const CORRIDOR_REACH = 9;

export function keepOut(x, z, r = 0) {
  if (distToPolyline(x, z, FOX_TRACK) < 1.2 + r) return true;
  return false;
}
export function keepOutOld(x, z, r = 0) {
  if (distToPolyline(x, z, FOX_TRACK) < 1.2 + r) return true;
  if (distToPolyline(x, z, CAMERA_TRACK) < 1.5 + r) return true;
  for (let i = 0; i < CAMERA_TRACK.length; i++) {
    const [cx, cz] = CAMERA_TRACK[i];
    for (let k = 0; k < FOX_TRACK.length - 1; k++) {
      const [fx, fz] = FOX_TRACK[k];
      if (Math.abs(fx - cx) > CORRIDOR_REACH) continue;
      if (
        distToPolyline(x, z, [
          [cx, cz],
          [fx, fz],
        ]) <
        0.9 + r
      )
        return true;
    }
  }
  for (const c of EXTRA) {
    if (Math.hypot(x - c[0], z - c[1]) < 1.0 + r) return true;
    for (const f of FOX_TRACK)
      if (Math.hypot(f[0] - c[0], f[1] - c[1]) < 2 * CORRIDOR_REACH && distToPolyline(x, z, [c, f]) < 0.9 + r)
        return true;
  }
  return false;
}
