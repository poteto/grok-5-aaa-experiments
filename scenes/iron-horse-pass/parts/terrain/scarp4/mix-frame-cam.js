//
//
//
//
import { DEEP } from './scarp-alt-river.js';
const D = Math.PI / 180;
export const SUMMIT = [187.4, 88.3, -139.2]; //
export const FOOT = [28.4, DEEP.fall.y1, DEEP.fall.z1]; //
//
//
//
export const MOVES = [
  {
    t0: 18.5,
    t1: 22.3,
    k: [
      [18.5, 24, -7, -8, 0, 0.045, 0.95, 8, 2.8, 0],
      [22.3, 14, -6, -8, 0, 0.05, 0.945, 14, 2.2, 0],
    ],
  },
  {
    t0: 24.7,
    t1: 26.8,
    k: [
      [24.7, 32, -13, 26, 0, 0.055, 0.95, 8, 3.8, -0.2],
      [26.8, 20, -13, 26, 0, 0.06, 0.94, 16, 3.3, 0],
    ],
  },
  {
    t0: 26.8,
    t1: 35,
    k: [
      [26.8, 54, -8, -30, 0, 0.06, 0.95, 6, 5.2, -0.5],
      [28, 38, -10, -30, 0, 0.07, 0.935, 18, 4.1, 0],
      [30, 16, -2, -14, 0, 0.15, 0.92, 28, 1.5, 0.8],
      [32, 4, 0, 0, 0, 0.3, 0.915, 32, 0.3, 1],
      [35, 0, 0, 0, 0, 0.3, 0.925, 32, 0, 1],
    ],
  },
];
function keyAt(K, t) {
  const n = K.length;
  if (t <= K[0][0]) return K[0].slice(1);
  if (t >= K[n - 1][0]) return K[n - 1].slice(1);
  let i = 1;
  while (t > K[i][0]) i++;
  const a = K[i - 1],
    b = K[i],
    T = b[0] - a[0],
    u = (t - a[0]) / T,
    u2 = u * u,
    u3 = u2 * u;
  //
  const m = (j, c) => {
    if (j <= 0 || j >= n - 1) return 0;
    const h0 = K[j][0] - K[j - 1][0],
      h1 = K[j + 1][0] - K[j][0],
      s0 = (K[j][c] - K[j - 1][c]) / h0,
      s1 = (K[j + 1][c] - K[j][c]) / h1;
    if (s0 * s1 <= 0) return 0;
    const w0 = 2 * h1 + h0,
      w1 = h1 + 2 * h0;
    return (w0 + w1) / (w0 / s0 + w1 / s1);
  };
  return a.slice(1).map((v, j) => {
    const c = j + 1;
    return (
      (2 * u3 - 3 * u2 + 1) * v +
      (u3 - 2 * u2 + u) * T * m(i - 1, c) +
      (3 * u2 - 2 * u3) * b[c] +
      (u3 - u2) * T * m(i, c)
    );
  });
}
export function fit(cam, [back, up, side, turn, top, bot, pool, fov, hold = 0]) {
  const p = cam.position,
    q = cam.target;
  const h0 = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1,
    dx = (q[0] - p[0]) / h0,
    dz = (q[2] - p[2]) / h0;
  const P = [p[0] - dx * back - dz * side, p[1] + up, p[2] - dz * back + dx * side];
  const yaw = Math.atan2(q[2] - P[2], q[0] - P[0]) + turn * D,
    cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  const h = Math.hypot(q[0] - P[0], q[2] - P[2]),
    d = Math.hypot(h, q[1] - P[1]);
  //
  const vy = (X, a) => {
    const x = X[0] - P[0],
      y = X[1] - P[1],
      z = X[2] - P[2],
      f = x * cy + z * sy,
      c = Math.cos(a),
      s = Math.sin(a);
    return (y * c - f * s) / (f * c + y * s);
  };
  const L = [FOOT[0], FOOT[1], FOOT[2] + pool],
    yt = 1 - 2 * top,
    yb = 1 - 2 * bot;
  let a = Math.atan2(q[1] - P[1], h),
    tn = Math.tan(((cam.fovY + Math.max(0, fov)) * D) / 2);
  for (let i = 0; i < 10; i++) {
    const u = vy(SUMMIT, a),
      l = vy(L, a);
    const eb = l - yb * tn,
      et = u - yt * tn;
    a += Math.atan(eb + (et - eb) * Math.min(1, Math.max(0, 0.5 * (1 - hold))));
  }
  const c = Math.cos(a);
  return {
    position: P,
    target: [P[0] + cy * c * d, P[1] + Math.sin(a) * d, P[2] + sy * c * d],
    fovY: (2 * Math.atan(tn)) / D,
    focusDistance: cam.focusDistance + back,
  };
}
export function reframe(cam, t, M = MOVES.find((m) => t >= m.t0 && t < m.t1)) {
  return M ? fit(cam, keyAt(M.k, t)) : {};
}
export const spans = (moves = MOVES) =>
  moves.map((M) => ({
    t0: M.t0,
    t1: M.t1,
    shots: [{ t0: M.t0, t1: M.t1, keep: true, rig: (t, train, cam) => reframe(cam, t, M) }],
  }));
export const SPANS = spans();
