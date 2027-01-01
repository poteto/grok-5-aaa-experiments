import { later, canWork } from './job.js';
let heads = null,
  body = null;

export function startHeads(act) {
  if (!canWork() || heads) return;
  const { S, plant, perf } = act.data.crt;
  heads = {
    act,
    start: act.start,
    rot: perf.rot,
    job: later('./heads-worker.js', { start: act.start, data: { start: act.data.start, crt: { S, plant, perf } } }),
  };
}

export async function takeHeads(act) {
  const H = heads;
  heads = null;
  if (!H || H.act !== act || H.start !== act.start || H.rot !== act.data.crt.perf.rot) return null;
  return H.job;
}

export function startBody(id, wing, bytes) {
  if (!canWork() || body) return;
  body = {
    id,
    wing: !!wing,
    job: Promise.resolve(bytes)
      .then(({ buf, blob }) =>
        later('./body-worker.js', { id, wing, buf, blob }, async (m) => (await import('./body.js')).buildBody(m), 200),
      )
      .catch(() => null),
  };
}
export const bodyStarted = (id) => !!body && body.id === id;
export function dropBody() {
  body = null;
}
export async function takeBody(id, wing) {
  const B = body;
  if (!B || B.id !== id || B.wing !== !!wing) return null;
  body = null;
  return B.job;
}
