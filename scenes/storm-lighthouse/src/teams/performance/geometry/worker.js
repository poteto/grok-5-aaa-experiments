import { runJob } from './build.js';
self.onmessage = (e) => {
  try {
    const res = e.data.map(runJob),
      move = [];
    for (const r of res) for (const l of r) move.push(l.idx.buffer);
    self.postMessage({ res }, move);
  } catch (err) {
    self.postMessage({ error: String((err && err.stack) || err) });
  }
};
