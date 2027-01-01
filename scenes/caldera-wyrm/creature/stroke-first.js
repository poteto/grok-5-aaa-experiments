import { ss, clamp } from './m.js';

export const FIRST_STROKE = { gain: 1.0, e0: 0.1, e1: 0.07, e2: 0.12, yaw: 0.1 };

export function firstStroke(ctl, q) {
  const K = FIRST_STROKE;
  if (K.gain <= 0) return;
  const out = 1 - ss(0.56, 0.97, q);
  const x = clamp(q / 0.45),
    k = K.gain * (0.6 * x + 0.4 * ss(0, 1, x)) * out;
  ctl.e0 -= K.e0 * k;
  ctl.e1 -= K.e1 * k;
  ctl.e2 -= K.e2 * k;
  ctl.yaw += K.yaw * k;
}
