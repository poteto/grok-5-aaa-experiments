import { AUTHORED_BEATS } from '../../engine/timeline.js';
import { TIMELINE } from '../../world/staging.js';

export const LEGACY_BEATS = AUTHORED_BEATS;

export function warpPerformance(P) {
  if (!TIMELINE.retimed) return P;
  const { retime: F, untime: G } = TIMELINE;
  return {
    ...P,
    controls: (t) => P.debug.controls(G(t)),
    matrices: (t, out) => P.matrices(G(t), out),
    channels: (t) => P.channels(G(t)),
    evaluate: (t) => {
      const e = P.evaluate(G(t)),
        k = (G(t + 0.02) - G(t - 0.02)) / 0.04;
      return { ...e, velocity: e.velocity.map((v) => v * k) };
    },
    contactEvents: P.contactEvents.map((e) => ({
      ...e,
      t0: F(e.t0),
      t1: F(e.t1),
      ...(e.path && { path: e.path.map(([t, ...r]) => [F(t), ...r]) }),
    })),
    breathEvents: P.breathEvents.map((e) => ({ ...e, t: F(e.t) })),
    impact: P.impact && { ...P.impact, t: F(P.impact.t) },
  };
}
