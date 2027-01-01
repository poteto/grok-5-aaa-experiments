import { mapQLog } from '../budget/index.js';
import { GI_PLAN } from '../../gi/look.js';

export function makeLevers(engine) {
  const out = [];
  const lod = globalThis.lod;
  if (lod?.on && typeof lod.tau === 'number') {
    const t0 = lod.tau;
    out.push({
      name: 'denseError',
      kind: 'geometry',
      weight: 1,
      min: -1,
      max: 0,
      rate: 0.5,
      cost: [
        [-1, -0.6],
        [0, 0],
      ],
      apply: (q) => {
        lod.tau = q >= 0 ? t0 : mapQLog(q, t0 * 2, t0, t0);
      },
      tris: () => lod.stats?.drawn || 0,
    });
  }
  const gi = engine.gi,
    c = gi?.consumer;
  const url = new URLSearchParams(globalThis.location?.search || '').get('q');
  if (c && engine.options?.q == null && (url == null || url === '')) {
    let share = 1;
    const follow = (t = engine.time) => {
      const i = engine.shotIndex ? engine.shotIndex(t, !!engine.cameraIsOverride) : 0;
      c.apply((i >= 0 ? (GI_PLAN[i] ?? 0) : 0) * share);
    };
    const update = gi.field.update;
    gi.field.update = function (state) {
      follow(state?.time);
      return update.call(this, state);
    };
    out.push({
      name: 'gi',
      kind: 'gi',
      weight: 1,
      min: -1,
      max: 0,
      rate: 0.5,
      cost: [
        [-1, -0.2],
        [0, 0],
      ],
      apply: (q) => {
        share = Math.min(1, Math.max(0, 1 + q));
        follow();
      },
    });
  }
  return out;
}
