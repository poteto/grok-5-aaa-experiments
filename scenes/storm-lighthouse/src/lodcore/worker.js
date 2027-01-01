import { runJob } from './reduce.js';
self.onmessage = (e) => {
  const move = [];
  const res = e.data.map((j) => {
    try {
      const r = runJob(j);
      if ('thin' in r) {
        /* copied */
      } else if (r.tree) move.push(r.tree.buffer);
      else for (const l of r.chain) move.push(l.idx.buffer);
      return r;
    } catch (err) {
      return { error: String((err && err.message) || err) };
    }
  });
  self.postMessage(res, [...new Set(move)]);
};
