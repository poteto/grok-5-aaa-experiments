import { policy, want } from '../../engine/compile.js';
import { LOOK } from '../../world/look.js';

const HOLD = new Set([
  'fxCloudOff',
  'dofCov',
  'lens_cov',
  'fl_gatherL',
  'foxProxy',
  'lodSkin',
  'rockPlain',
  'rockClay',
  'rockClayOld',
]);
let spare = null;

export async function holdUnused(ctx) {
  const { exTune, EXTS } = await import('../core.js');
  const T = (globalThis.__perfTune = { ...LOOK.tune, ...exTune(), ...(ctx.options.tune || {}) });
  const rep = EXTS.find((e) => e.replace?.post);
  spare = rep?.name === 'lens' && (T['lens.k'] ?? rep.knobs?.k ?? 1) > 0 ? [] : null;
  policy.hold = (d) => HOLD.has(d.label) || !!globalThis.__perfHold || !!globalThis.__perfSpare;
  policy.held = (p) => {
    if (globalThis.__perfSpare && !globalThis.__perfHold && !HOLD.has(p.label)) spare?.push(p);
  };
}
export const spareOn = (v) => {
  globalThis.__perfSpare = !!(v && spare);
};
export function release(r) {
  if (spare && !globalThis.__perfOther) for (const p of spare) want(p);
  spare = null;
  globalThis.__perfOther = false;
  globalThis.__perfSpare = false;
  policy.hold = policy.held = null;
}
