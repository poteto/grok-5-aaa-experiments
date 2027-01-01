import { withPetals } from './shade.js';
import { regrowParts, regrowAct } from './regrow.js';
import { SHOTS } from '../../../shots.js';

function detail(p) {
  let best = 0;
  for (const s of SHOTS) {
    if (!s.p0) continue;
    const d = Math.hypot(p[0] - s.p0[0], p[1] - s.p0[1], p[2] - s.p0[2]);
    best = Math.max(best, (s.mm || 30) / Math.max(d, 0.5));
  }
  return best > 16 ? 2 : best > 8 ? 1 : 0;
}

export default {
  materials(M) {
    if (M.leaf?.wgsl) M.leaf.wgsl = withPetals(M.leaf.wgsl);
  },
  prepare(parts, ctx) {
    const t = performance.now(),
      stats = { n: 0, tris: 0 };
    try {
      for (const a of ctx.engine?.acts || []) if (a.kind === 'perch' && !a.data?.meta?.owned) regrowAct(a, stats);
      parts = regrowParts(parts, detail, stats);
    } catch (e) {
      console.warn('bloom: ' + e);
    }
    globalThis.bloomStats = { ...stats, ms: Math.round(performance.now() - t) };
    return parts;
  },
};
