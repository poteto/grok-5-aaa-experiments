//
//
//
//
//
//
//
//
import { trackAt, trainFrontS } from '../layout.js';

const D = Math.PI / 180,
  ASP = 16 / 9;
const val = (v, d, u) => (v === undefined ? d : Array.isArray(v) ? v[0] + (v[1] - v[0]) * u : v);

export function frameAt(S, t, cam, u) {
  const g = (n, d) => val(S[n], d, u);
  const s = trainFrontS(t),
    along = g('along', -8);
  const E = trackAt(s + along, 0, 2.2);
  const mid = trainFrontS(S.mid ?? t),
    A = trackAt(mid + (s - mid) * g('drift', 1) + along, 0, 2.2);
  const b = g('bear', 60) * D,
    r = g('dist', 100);
  const P = [A[0] + Math.cos(b) * r, A[1] + g('high', 20), A[2] + Math.sin(b) * r];
  const fovY = g('fov', 42),
    th = Math.tan((fovY * D) / 2);
  const v = [E[0] - P[0], E[1] - P[1], E[2] - P[2]],
    L = Math.hypot(...v);
  const sx = (g('x', 0.5) * 2 - 1) * th * ASP,
    sy = (1 - g('y', 0.6) * 2) * th;
  const el0 = Math.asin(v[1] / L),
    az0 = Math.atan2(v[2], v[0]);
  //
  let el = el0 - Math.atan(sy),
    az = az0;
  for (let i = 0; i < 5; i++) {
    const ce = Math.cos(el),
      se = Math.sin(el),
      fw = ce - sy * se,
      upv = se + sy * ce;
    el += el0 - Math.asin(upv / Math.hypot(fw, upv, sx));
    az = az0 - Math.atan2(sx, fw);
  }
  const f = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
  return { position: P, target: [P[0] + f[0] * L, P[1] + f[1] * L, P[2] + f[2] * L], fovY, focusDistance: L };
}
const shot = (S) => ({ ...S, rig: (t, cam, u) => frameAt(S, t, cam, u) });

export const CAMS = {
  //
  0: shot({
    t1: 4.5,
    mid: 2.25,
    drift: 0.6,
    bear: [68, 64],
    dist: [122, 108],
    high: [42, 38],
    fov: 45,
    x: 0.66,
    y: 0.7,
  }),
  4.5: { t1: 7.5, back: 1.12, up: 0.4, orbit: 4, yaw: 0, tilt: 0, zoom: 1 },
  //
  7.5: shot({
    t1: 12.5,
    mid: 10,
    drift: 0.85,
    bear: [42, 39],
    dist: [38, 34],
    high: [15, 15],
    fov: 43,
    x: [0.66, 0.68],
    y: 0.72,
  }),
  //
  12.5: shot({
    t1: 16,
    mid: 14.25,
    drift: 0.6,
    bear: [100, 96],
    dist: [126, 114],
    high: [48, 44],
    fov: 44,
    x: 0.7,
    y: 0.74,
  }),
};
