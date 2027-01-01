import { FOLD_OUT } from './fold.js';
import { ROAR, SPAN, ROOT } from './perform.js';

const guides = (rows) =>
  rows.flatMap((r) =>
    r.map((q, j) => {
      const o = j ? r[j - 1] : [0, 0, 0],
        d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]],
        l = Math.hypot(...d);
      return d.map((x) => x / l);
    }),
  );
const rest = guides([
  [
    [-1.82, -0.1, 3.73],
    [-4.83, -1.19, 5.66],
    [-8.09, -2.19, 5.06],
  ],
  [
    [-2.29, 0.0, 3.53],
    [-5.77, -0.93, 5.13],
    [-9.11, -2.02, 4.51],
  ],
  [
    [-2.33, 0.12, 2.88],
    [-5.51, -0.5, 4.26],
    [-8.51, -1.53, 3.76],
  ],
  [
    [-2.17, 0.23, 2.19],
    [-4.83, -0.14, 3.27],
    [-7.3, -1.05, 2.9],
  ],
]);

export const WRAP = { rest, out: FOLD_OUT, elbow: [-0.6, 0, 1.6], scale: 1.12 };

const ease = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function wrapDir(d0, c) {
  const { f, j, si, s, ruff, lift, breath } = c;
  const settle = ruff * (1 - ease(ROAR - 0.95, ROAR - 0.45, s) * (1 - ease(SPAN - 2.3, SPAN - 2.0, s))),
    roar = ruff - settle;
  const up = (lift - 0.3 * ruff - 0.2 + 0.2 * ease(SPAN - 1.9, SPAN - 1.1, s)) * 0.5 + 0.12 * settle + 0.1 * roar;
  const off = settle * (0.08 + 0.07 * f) + roar * (0.03 + 0.02 * f);
  const ride = ease(2.5, 3.5, s) * (1 - ease(SPAN - 1.8, SPAN - 1.2, s));
  const sway = ride * (si ? 1 : -1) * (ROOT.r(s) - ROOT.r(ROAR - 0.75)) * 0.05,
    rise = ride * (ROOT.u(s) - ROOT.u(ROAR - 0.75)) * 0.05;
  return [
    d0[0],
    d0[1] + off * (1 + 0.3 * j) + sway + 0.01 * f * (breath - 0.8),
    d0[2] + up * (j ? 1 : 0.3) + rise - (0.05 * settle + 0.015 * roar) * f - (si ? 0 : 0.03 * j + 0.02),
  ];
}
