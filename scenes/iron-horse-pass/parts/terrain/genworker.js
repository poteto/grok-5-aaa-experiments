import { runJob, onEarly } from './genjobs.js';
const bufs = (v, l = new Set()) => {
  if (ArrayBuffer.isView(v)) l.add(v.buffer);
  else if (v && typeof v === 'object') for (const k in v) bufs(v[k], l);
  return l;
};
onEarly((r) => postMessage({ early: r }));
self.onmessage = ({ data: { id, job } }) => {
  try {
    const r = runJob(job);
    postMessage({ id, r }, [...bufs(r)]);
  } catch (e) {
    postMessage({ id, err: String(e?.stack || e) });
  }
};
