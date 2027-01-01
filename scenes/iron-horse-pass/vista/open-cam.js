//
//
import { CAMS as A } from './open-cam-a.js';
import { CAMS as B } from './open-cam-b.js';
export const CAMS = { ...A, ...B };
const D = Math.PI / 180;
export function openCam(t, cam, C = CAMS, at = t) {
  const key = Object.keys(C).find((k) => at >= +k - 1e-6 && at < C[k].t1 + (C[k].t1 >= 35 ? 1 : 0));
  if (key === undefined) return {};
  const S = C[key],
    t0 = +key;
  let u = Math.min(1, Math.max(0, (t - t0) / (S.t1 - t0)));
  u = u * u * (3 - 2 * u);
  if (S.rig) return S.rig(t, cam, u) || {};
  if (S.eye) {
    //
    const w = Math.min(1, Math.max(0, (t - t0) / (S.t1 - t0))),
      e = S.lin ? w : w * 0.6 + u * 0.4;
    const L3 = (A, B) => A.map((v, i) => v + (B[i] - v) * e);
    const P = L3(S.eye[0], S.eye[1] || S.eye[0]),
      Q = L3(S.aim[0], S.aim[1] || S.aim[0]);
    if (S.follow)
      for (let i = 0; i < 3; i++) {
        const d = (cam.target[i] - S.ref[i]) * S.follow;
        Q[i] += d;
        P[i] += d * (S.carry || 0);
      }
    const fv = Array.isArray(S.fov) ? S.fov[0] + (S.fov[1] - S.fov[0]) * e : S.fov;
    const f = [Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]],
      L = Math.hypot(...f);
    //
    const at = S.at || [0, 0],
      th = Math.tan((fv * D) / 2);
    const az = Math.atan2(f[2], f[0]) - Math.atan((at[0] * th * 16) / 9),
      el = Math.asin(f[1] / L) - Math.atan(at[1] * th);
    const g = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
    return {
      position: P,
      target: [P[0] + g[0] * L, P[1] + g[1] * L, P[2] + g[2] * L],
      fovY: fv,
      focusDistance: S.focus || L,
    };
  }
  const g = (n, d) => {
    const v = S[n] ?? d;
    return Array.isArray(v) ? v[0] + (v[1] - v[0]) * u : v;
  };
  const p = cam.position,
    q = cam.target,
    back = g('back', 1),
    o = g('orbit', 0) * D;
  let x = (p[0] - q[0]) * back,
    y = (p[1] - q[1]) * back,
    z = (p[2] - q[2]) * back;
  const co = Math.cos(o),
    so = Math.sin(o);
  [x, z] = [x * co - z * so, x * so + z * co];
  const P = [q[0] + x, q[1] + y + g('up', 0), q[2] + z];
  let f = [q[0] - P[0], q[1] - P[1], q[2] - P[2]];
  const L = Math.hypot(...f);
  const az = Math.atan2(f[2], f[0]) + g('yaw', 0) * D,
    el = Math.asin(f[1] / L) + g('tilt', 0) * D;
  f = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
  const fovY = (2 * Math.atan(Math.tan((cam.fovY * D) / 2) * g('zoom', 1))) / D;
  return {
    position: P,
    target: [P[0] + f[0] * L, P[1] + f[1] * L, P[2] + f[2] * L],
    fovY,
    focusDistance: ((cam.focusDistance || L / back) * L) / Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
  };
}
const CUTS = [0, 4.5, 7.5, 12.5, 16, 18.5, 22.3, 24.7, 26.8, 35];
//
export const played = (t, cam, at) => {
  if (!cam || !cam.position || cam.played) return cam;
  if (at === undefined) {
    const i = cam.shot;
    at = i >= 0 && i < 9 ? Math.min(CUTS[i + 1] - 1e-4, Math.max(CUTS[i], t)) : t;
  }
  const o = openCam(t, cam, undefined, at);
  return o.position ? { ...cam, ...o, played: true, playedAt: at } : cam;
};
