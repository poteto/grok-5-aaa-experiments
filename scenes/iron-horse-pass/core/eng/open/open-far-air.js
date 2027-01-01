import { FIELD as owField } from '../open-knobs.js';
//
import '../open-warp.js';
import { hasField, moveAt } from '../open-spread-cull.js';
import { farMove } from './range.js';

export const moved = () => owField.K?.on > 0.5;
export const shift = (x, y, z) => (hasField() ? moveAt(x, y, z) : farMove([x, y, z]));
export const carry = (p) => {
  const o = shift(p[0], p[1], p[2]);
  return [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
};
export const carryXZ = (x, z, y = 100) => {
  const o = shift(x, y, z);
  return [x + o[0], z + o[2]];
};

const cl = (v, a, b) => Math.min(b, Math.max(a, v));
//
//
export function carryBody(b, sgn = 1) {
  if (!moved()) return { ...b, grow: 1 };
  const [x, y, z] = b.c,
    o = shift(x, y, z),
    c = [x + o[0], y + o[1], z + o[2]];
  const ax = (a, l) => {
    const dx = Math.cos(a) * l,
      dz = Math.sin(a) * l,
      p = carryXZ(x - dx, z - dz, y),
      q = carryXZ(x + dx, z + dz, y);
    return [q[0] - p[0], q[1] - p[1], cl(Math.hypot(q[0] - p[0], q[1] - p[1]) / (2 * l), 0.8, 1.6)];
  };
  const A = ax(sgn * b.yaw, b.r[0] * 0.7),
    B = ax(sgn * b.yaw + Math.PI / 2, b.r[2]);
  return {
    ...b,
    c,
    r: [b.r[0] * A[2], b.r[1], b.r[2] * B[2]],
    yaw: sgn * Math.atan2(A[1], A[0]),
    grow: Math.sqrt(A[2] * B[2]),
  };
}
