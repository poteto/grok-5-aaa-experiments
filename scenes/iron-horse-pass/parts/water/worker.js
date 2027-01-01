import { runJob } from './jobs.js';
const bufs = (o, s = new Set()) => {
  if (ArrayBuffer.isView(o)) s.add(o.buffer);
  else if (o && typeof o === 'object') for (const v of Object.values(o)) bufs(v, s);
  return s;
};
self.onmessage = (e) => {
  try {
    const out = runJob(e.data.job);
    self.postMessage({ id: e.data.id, out }, [...bufs(out)]);
  } catch (err) {
    self.postMessage({ id: e.data.id, err: String((err && err.stack) || err) });
  }
};
