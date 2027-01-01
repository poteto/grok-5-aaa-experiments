import { WING } from './rig.js';
import { sub, norm, len } from './m.js';

const { S, E, W, F } = WING;
export const CLAW = [
  [7.3, 0.85, -3.6],
  [7.75, 0.85, -4.9],
];

const SEGS = [
  [S, E],
  [E, W],
];
F.forEach((f) => {
  let p = W;
  for (const q of f) {
    SEGS.push([p, q]);
    p = q;
  }
});
SEGS.push(CLAW);
export const BD = SEGS.map(([a, b]) => norm(sub(b, a)));
export const BL = SEGS.map(([a, b]) => len(sub(a, b)));
