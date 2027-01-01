import { wrap } from './fronts.js';
import { OPTICS } from '../../optics.js';

export function cueSites() {
  return {
    count: OPTICS.crests.length,
    rate(l, i, t) {
      const s = { x: l.x[i], z: l.z[i] };
      let best = null;
      for (let shot = 0; shot < OPTICS.cues.length; shot++) {
        if (!(OPTICS.plume?.[shot] > 0)) continue;
        const q = OPTICS.cues[shot],
          d = Math.hypot(s.x - q[0], s.z - q[1]),
          dt = Math.abs(wrap(t - q[2] + 12) - 12);
        if (d > 26 || dt > 1.8) continue;
        const k = Math.exp(-((d / 12) ** 2) * 0.5 - (dt / 1.0) ** 2) * (0.4 + Math.max(0, -l.nx[i]));
        if (!best || k > best.k) best = { shot, k, size: OPTICS.plume[shot] };
      }
      return best;
    },
  };
}
