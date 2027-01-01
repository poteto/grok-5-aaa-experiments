import { seenSets } from './seen.js';
const M = new Map();
self.onmessage = (e) => {
  const d = e.data;
  try {
    if (d.mesh) {
      M.set(d.id, d.mesh);
      return;
    }
    const m = M.get(d.id),
      t = performance.now(),
      r = seenSets(m.h, m.P, 3, d.sets, { ...d.o, hide: m.hide });
    self.postMessage(
      { r, ms: performance.now() - t },
      r.flatMap((s) => [s.at.buffer, s.n.buffer, s.I.buffer]),
    );
  } catch (err) {
    self.postMessage({ err: String(err.stack || err) });
  }
};
