import * as air from '../anim/air.js';
import * as anim from '../anim/ext.js';
import * as table from '../anim/table.js';
import { SUN_DIR } from '../plan/sun.js';

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const OFF = [
  [0, 0.5, 0],
  [2, 0.5, 0],
  [-2, 0.5, 0],
  [0, 0.5, 2],
  [0, 0.5, -2],
  SUN_DIR.map((v) => v * 2.5),
  SUN_DIR.map((v) => v * 5),
];

const motionKnown = !!(air.reach && anim.liveGusts && anim.gustFade);

export function stirAt(c, t) {
  if (!motionKnown) return 1;
  const span = table.MSPAN || 6,
    tune = anim.AIR?.tune?.[0] ?? 1;
  let best = 0;
  for (const g of anim.liveGusts(t) || []) {
    const fade = anim.gustFade(g, t);
    let k = 0;
    for (const o of OFF) {
      const [delay, u] = air.reach(g, [c[0] + o[0], c[1] + o[1], c[2] + o[2]]);
      const age = t - g.start - delay,
        load = ((1.4 * u * u) / (u * u + 4)) * tune;
      k = Math.max(k, sm(0.1, 0.25, load) * sm(-1.0, 0.2, age) * (1 - sm(span * 0.6, span, age)));
      if (k >= 1) break;
    }
    best = Math.max(best, k * fade);
  }
  return best * best * (3 - 2 * best);
}
