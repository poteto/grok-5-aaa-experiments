import { elbow, knee, armTo, legTo } from './posing.js';
import { AX } from './rig.js';
import { qeul, qmul, qaxis, QI, D2R } from './util.js';
const both = (f) => ({ ...f('L', 1), ...f('R', -1) });
const tw = (j, d) => qaxis(AX[j], d * D2R);
export const POSES = [
  [
    'stand',
    () => ({
      rot: both((s, k) => ({
        ['arm' + s]: armTo(s, [k * 0.36, -0.93, 0.04], [-k * 0.3, 0, 1]),
        ['fore' + s]: elbow(s, 15),
      })),
      grip: { L: 0.2, R: 0.2 },
    }),
  ],
  [
    'reach up',
    () => ({
      rot: {
        armL: armTo('L', [0.45, 0.6, 0.65], [-0.2, 0.3, 1]),
        foreL: elbow('L', 30),
        armR: armTo('R', [-0.95, 0.1, 0.1], [0, 1, 0.3]),
        foreR: elbow('R', 100),
        head: qeul(-20, 25),
        spine: qeul(-8, 0, 6),
      },
      grip: { L: 0.1, R: 1 },
    }),
  ],
  [
    'deep bends',
    () => ({
      rot: {
        ...both((s, k) => ({
          ['arm' + s]: armTo(s, [k * 0.35, -0.8, 0.5], [0, 1, 0.3]),
          ['fore' + s]: elbow(s, 120),
          ['thigh' + s]: legTo(s, [k * 0.2, -0.2, 0.96]),
          ['shin' + s]: knee(s, 100),
          ['foot' + s]: qeul(-10),
        })),
        spine: qeul(12),
        chest: qeul(10),
      },
      grip: { L: 1, R: 1 },
      drop: 0.47,
    }),
  ],
  [
    'cross reach',
    () => ({
      rot: {
        armL: armTo('L', [-0.25, -0.25, 0.93], [-1, 0.2, 0]),
        foreL: elbow('L', 50),
        armR: armTo('R', [-0.4, -0.85, -0.3], [0, 0, 1]),
        foreR: elbow('R', 60),
        spine: qeul(5, -15),
        chest: qeul(5, -15),
        head: qeul(10, -40),
        thighL: legTo('L', [0.1, -0.5, 0.85]),
        shinL: knee('L', 80),
        thighR: legTo('R', [-0.1, -1, -0.2]),
        shinR: knee('R', 20),
      },
      grip: { L: 0.8, R: 0.3 },
    }),
  ],
  [
    'twist',
    () => ({
      rot: both((s, k) => ({
        ['arm' + s]: qmul(armTo(s, [k * 0.8, -0.3, 0.5], [0, 1, 0]), tw('arm' + s, 50 * k)),
        ['fore' + s]: elbow(s, 70),
        ['hand' + s]: qmul(tw('hand' + s, 80), qeul(0, 0, 0)),
        ['thigh' + s]: legTo(s, [k * 0.45, -0.88, 0.1]),
        ['shin' + s]: knee(s, 30),
      })),
      grip: { L: 0, R: 0.5 },
    }),
  ],
  [
    'float',
    () => ({
      rot: {
        spine: qeul(8),
        chest: qeul(6),
        head: qeul(-10, 15),
        armL: armTo('L', [0.5, -0.6, 0.6], [-0.3, 0.5, 1]),
        foreL: elbow('L', 55),
        armR: armTo('R', [-0.4, -0.7, 0.55], [0.3, 0.5, 1]),
        foreR: elbow('R', 40),
        thighL: legTo('L', [0.15, -0.75, 0.65]),
        shinL: knee('L', 60),
        footL: qeul(15),
        thighR: legTo('R', [-0.12, -0.85, 0.5]),
        shinR: knee('R', 45),
        footR: qeul(15),
      },
      grip: { L: 0.3, R: 0.3 },
    }),
  ],
];
export function studioPerform(mode, cfg = {}) {
  return (shot, t) => {
    if (mode === 'poses') {
      const i = cfg.pose ?? Math.min(POSES.length - 1, Math.floor(t / 0.8));
      const P = POSES[i][1]();
      return { a: { pos: [0, 1.0 - (P.drop || 0), 0], quat: qeul(0, cfg.yaw ?? 0), ...P }, b: null };
    }
    if (mode === 'bind') return { a: { pos: [0, 1, 0], quat: qeul(0, cfg.yaw ?? 0), rot: {} }, b: null };
    const yaw = cfg.yaw ?? Math.floor(t / 0.6) * 45;
    return { a: { pos: [0, 1.0, 0], quat: qeul(0, yaw), ...POSES[cfg.pose ?? 0][1]() }, b: null };
  };
}
