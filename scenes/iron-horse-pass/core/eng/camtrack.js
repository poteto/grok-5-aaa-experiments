//
import * as shots from '../../shots.js';
const A = (v) => [v[0], v[1], v[2]];
import { played } from '../../vista/open-cam.js';
export function prevShotCamera(t, dt, cam, train) {
  const c = prev0(t, dt, cam, train);
  return cam.played && c !== cam ? played(t - dt, c, cam.playedAt ?? t) : c;
}
function prev0(t, dt, cam, train) {
  const tp = t - dt;
  if (typeof shots.shotCameraAt === 'function') {
    const c = shots.shotCameraAt(cam.shot, tp, train);
    if (c) return c;
  }
  const list = shots.SHOTS,
    S = list && typeof cam.shot === 'number' ? list[cam.shot] : null;
  if (tp >= 0 && (!S || tp >= S.t0)) {
    const c = shots.shotCamera(tp, train);
    if (c.shot === cam.shot) return c;
  }
  //
  const n = shots.shotCamera(t + dt, train);
  if (n.shot !== cam.shot) return cam;
  const x = (a, b) => A(a).map((v, i) => 2 * v - b[i]);
  return {
    position: x(cam.position, n.position),
    target: x(cam.target, n.target),
    fovY: 2 * cam.fovY - n.fovY,
    shot: cam.shot,
  };
}
export function shotInfo(t, cam) {
  const list = shots.SHOTS;
  if (!list) return {};
  let i = typeof cam?.shot === 'number' ? cam.shot : list.findIndex((s) => t < s.t1);
  if (i < 0) i = list.length - 1;
  const S = list[i];
  if (!S) return {};
  return { shot: i, grade: typeof S.grade === 'function' ? S.grade(t) : S.grade };
}
