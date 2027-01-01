import { installGroups } from './groups.js';
import { paceWarmer } from './pace.js';

export function fetchPlan() {
  return Promise.resolve({ until: 'motion-late' });
}

const wanted = (engine) => {
  const t = engine.options?.tune || {};
  return !!engine.renderer.broker?.on && t.preheat !== 0 && !engine.only && !t.draft;
};

export async function prepareLoad(engine) {
  if (!wanted(engine) || globalThis.__engRecord) return;
  const plan = (engine.loadPlan = await (engine.planJob || fetchPlan()));
  if (plan?.until && engine.options?.tune?.groups !== 0) installGroups(engine.renderer, plan.until);
}

export function startPreheat(engine) {
  const r = engine.renderer;
  paceWarmer(r.broker);
  if (!wanted(engine)) return;
  if (globalThis.__engRecord) {
    globalThis.__engRecord(engine);
    return;
  }
}
