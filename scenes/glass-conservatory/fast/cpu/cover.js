import { job, canWork } from './job.js';
const held = new WeakMap();

export function growCover(E, survey, solids, o, here) {
  if (!canWork() || held.has(E)) return null;
  const h = { rec: { kind: 'sprays', leaves: null, sprays: null, pals: null }, done: null };
  try {
    h.job = job('./cover-worker.js', { survey, solids, o });
  } catch {
    return null;
  }
  h.job = h.job.then((R) => {
    try {
      R ||= here();
      Object.assign(h.rec, R.rec);
      h.done?.(R);
    } catch (e) {
      console.warn('cover: ' + (e.stack || e));
      const i = E.canopyRecs.indexOf(h.rec);
      if (i >= 0) E.canopyRecs.splice(i, 1);
      if (E.coverEdge?.rec === h.rec) E.coverEdge = null;
    }
  });
  held.set(E, h);
  return h;
}
export async function joinCover(E) {
  const h = E && held.get(E);
  if (!h) return;
  await h.job;
  held.delete(E);
}
