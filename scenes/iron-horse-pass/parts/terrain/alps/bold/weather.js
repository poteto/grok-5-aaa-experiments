//
//
export const BANKS = [
  [-17, 6900, 640, [520, 110, 260], 0.008, 0.3, 0.2, { seed: 1.3, soft: 1.5 }],
  [-24, 9300, 1250, [800, 170, 380], 0.006, -0.2, 0.3, { seed: 3.7, soft: 1.4, trail: 1 }],
  [13, 8200, 1350, [700, 150, 320], 0.006, 0.1, -0.3, { seed: 5.1, soft: 1.4, trail: 1 }],
  [-6, 5900, 820, [420, 90, 200], 0.007, 0.4, 0.4, { seed: 2.2, soft: 1.6 }],
];
import { farMove } from '../../../../core/eng/open/range.js';
//
function carry(b) {
  const o = farMove(b.c),
    c = [b.c[0] + o[0], b.c[1] + o[1], b.c[2] + o[2]];
  const k = Math.hypot(c[0], c[2]) / Math.hypot(b.c[0], b.c[2]);
  return { ...b, c, r: b.r.map((v) => v * k), dens: (b.dens / k) * (k > 1.01 ? 0.75 : 1) };
}
export function banks(H, list = BANKS) {
  return banks0(H, list).map(carry);
}
function banks0(H, list) {
  return list.map(([b, r, y, rad, dens, yaw, lean, o]) => {
    const a = (b * Math.PI) / 180,
      x = r * Math.sin(a),
      z = -r * Math.cos(a);
    return { c: [x, Math.max(y, (H(x, z) ?? 0) + rad[1] * 0.3), z], r: rad, dens, yaw, lean, ...o };
  });
}
