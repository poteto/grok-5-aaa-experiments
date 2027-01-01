import { handoff as handoff0 } from './handoff.js';
import { clearArms } from './x13clip-out-body-arms.js';
import { easeLimbs } from './x13clip-f2-body-limbs.js';
export { BEAT } from './handoff.js';

export function handoff(G, E = 1, cfg = {}) {
  const r = handoff0(G, E, cfg);
  E = cfg.energy ?? E ?? 1;
  if (G.shot && cfg.repair !== false) {
    for (const [p, w] of [
      [r.A, 'A'],
      [r.B, 'B'],
    ])
      clearArms(p, 'work-2', w, E, !cfg.stage, G);
    easeLimbs(r.B, 'work-2', 'B', E, !cfg.stage);
  }
  return r;
}
export { worker } from './worker.js';
export { aboard } from './aboard.js';
export { LAYERS } from './repair.js';
