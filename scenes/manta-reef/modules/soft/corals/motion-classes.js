import { MOTION_CLASSES, CLASS_NAMES, CLASS_INDEX } from '../core/motion.js';

export const CORAL_CLASSES = {
  dendroTrunk: {
    l: 0.35,
    D: 0.05,
    EI: 8.0e-2,
    cd: 1.2,
    tau: 0.04,
    maxBend: 0.5,
    sway: { amp: 0.13, quick: 0.5, even: 1, eddy: 0.5 },
  },
  dendroTip: {
    l: 0.12,
    D: 0.01,
    EI: 5.0e-5,
    cd: 1.2,
    tau: 0.05,
    maxBend: 0.7,
    sway: { amp: 0.13, quick: 0.5, even: 1, eddy: 0.5 },
  },
  crinoidArm: { l: 0.14, D: 0.004, EI: 1.5e-4, cd: 1.2, tau: 0.08, maxBend: 0.5 },
  seaFan: { l: 0.7, D: 0.015, EI: 1.5e-1, cd: 1.2, tau: 0.06, maxBend: 0.45, taper: { tipD: 0.8, tipE: 0.1 } },
  seaWhip: { l: 1.0, D: 0.007, EI: 3.0e-2, cd: 1.2, tau: 0.18, maxBend: 1.25, taper: { tipD: 0.5, tipE: 0.1 } },
};

export function registerClasses() {
  for (const [k, v] of Object.entries(CORAL_CLASSES)) {
    if (CLASS_INDEX[k] !== undefined) continue;
    MOTION_CLASSES[k] = v;
    CLASS_INDEX[k] = CLASS_NAMES.length;
    CLASS_NAMES.push(k);
  }
}
