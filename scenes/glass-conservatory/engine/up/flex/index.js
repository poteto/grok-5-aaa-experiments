import { visitFollow, VISIT } from './visit.js';

const done = new WeakSet();
export function flexVisits(engine, acts) {
  const t = engine.options?.tune || {};
  if (t.flex === 0) return;
  const o = {};
  for (const k in VISIT) if (t['flex.' + k] != null && typeof VISIT[k] === 'number') o[k] = +t['flex.' + k];
  for (const act of acts || []) {
    const crt = act.data?.crt;
    if (!crt?.perf?.rot || done.has(crt.perf)) continue;
    done.add(crt.perf);
    try {
      const t0 = performance.now(),
        v = visitFollow(crt, o);
      if (!v) continue;
      crt.perf.rot = v.rot;
      (engine.engFlex ||= []).push({ id: act.id, ms: Math.round(performance.now() - t0), ...v.report });
    } catch (e) {
      console.warn('plant follow-through skipped:', e?.message || e);
    }
  }
}
