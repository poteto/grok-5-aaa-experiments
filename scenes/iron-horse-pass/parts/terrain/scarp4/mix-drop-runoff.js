//
//
import { DEEP } from './scarp-alt-river.js';
import { vnoise } from '../../water/util.js';

const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  ss = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  mix = (a, b, t) => a + (b - a) * t;
const ONE = { len: 1, trail: 1, life: 1, k: 1, plume: 1, clear: 1 };
const LOW = { len: 0.6, trail: 0.8, life: 0.9, k: 0.95, plume: 0.65, clear: 1 };
const UP = { len: 1, trail: 0.85, life: 0.6, k: 0.9, plume: 0.6, clear: 1 };

/*                                                   */
export function runoffOf(F) {
  return !DEEP.on ? ONE : F.name === 'lower' ? LOW : F.name === 'great' ? UP : ONE;
}

/*                                                                 */
export function runoffStep(z) {
  if (!DEEP.on) return 0;
  let k = 0;
  for (const [z0, len] of DEEP.runs) k = Math.max(k, ss(z0 - 3, z0 + 2, z) * (1 - ss(z0 + len, z0 + len + 8, z)));
  return k;
}

/*                                                                                                       */
export function runoffKeep(z) {
  if (!DEEP.on || z < -10) return 1;
  //
  if (z < DEEP.fall.z1 + 20) return mix(1, 0.25, ss(-10, 4, z) * (1 - ss(DEEP.fall.z1, DEEP.fall.z1 + 4, z)));
  return mix(1, mix(0.3, 1, runoffStep(z)), ss(DEEP.fall.z1 + 20, DEEP.fall.z1 + 30, z));
}

/*                                                                                                            */
export function lipFoam(F, G) {
  if (!DEEP.on || F.name !== 'lower') return;
  const { NX, A, Z, cj, wet, B, churn, trail, plume, clear } = G;
  for (let j = cj(Z(F.f.a) - 40); j <= cj(Z(F.f.b) + 4); j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!wet[k] || B.surface[k] < F.yTop - 2) continue;
      const a = A(i),
        d = F.takeAt(a) - Z(j) + 5 * (vnoise(a / 7, 3, 73) - 0.5);
      if (d > 38) continue;
      const keep = ss(14, 36, d);
      churn[k] *= keep;
      trail[k] *= 0.15 + 0.85 * keep;
      plume[k] *= 0.2 + 0.8 * keep;
      clear[k] = Math.max(clear[k], 1 - keep);
      for (const q of F.teeth || []) {
        const r = Math.hypot((a - q.a) / (q.w * 0.6 + 1.0), (d - 1.5) / 3);
        churn[k] = Math.max(churn[k], 0.5 * ss(1.4, 0.7, r));
      }
    }
}
