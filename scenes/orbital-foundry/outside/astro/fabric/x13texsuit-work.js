import { build, merge } from './x13texsuit-garment.js';
let list, r;
self.onmessage = (e) => {
  try {
    const t = performance.now(),
      d = e.data;
    if (d.list) {
      list = d.list;
      r = list.map((c) => build(c, d.mid));
      self.postMessage({ ms: Math.round(performance.now() - t) });
    } else {
      list.forEach((c, i) => merge(c, r[i], d.old[i], d.tone));
      self.postMessage(
        { r: d.old, ms: Math.round(performance.now() - t) },
        d.old.map((p) => p.buffer),
      );
    }
  } catch {
    self.postMessage(null);
  }
};
