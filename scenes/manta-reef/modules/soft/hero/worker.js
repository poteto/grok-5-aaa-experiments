import { grow } from './grow.js';
self.onmessage = (m) => {
  const { id, job } = m.data;
  try {
    const g = grow(job);
    self.postMessage({ id, g }, [g.rig.data.buffer, g.strands.F.buffer, g.strands.I.buffer]);
  } catch (e) {
    self.postMessage({ id, error: String((e && e.stack) || e) });
  }
};
