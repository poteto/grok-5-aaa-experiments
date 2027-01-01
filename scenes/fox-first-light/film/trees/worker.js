import { buildTree, crownable, twigCrown } from './build.js';
import { bakeSprays } from './sprays.js';
self.onmessage = (e) => {
  try {
    const { job, ids, sunEl } = e.data;
    if (job === 'sprays') {
      const r = bakeSprays();
      self.postMessage(
        { r },
        r.mips.map((m) => m.data.buffer),
      );
      return;
    }
    if (job === 'crowns') {
      const r = ids.map((i) => ({ i, c: twigCrown(i, sunEl) }));
      self.postMessage(
        { r },
        r.filter((q) => q.c).map((q) => q.c.strands.buffer),
      );
      return;
    }
    const r = ids.map((i) => buildTree(i, sunEl));
    const tr = [];
    for (const t of r) {
      tr.push(t.strands.buffer);
      for (const m of t.meshes) tr.push(m.v.buffer, m.i.buffer);
      if (crownable(t.idx)) {
        t.alt = buildTree(t.idx, sunEl, null, true);
        tr.push(t.alt.strands.buffer);
        for (const m of t.alt.meshes) tr.push(m.v.buffer, m.i.buffer);
      }
    }
    self.postMessage({ r }, tr);
  } catch (err) {
    self.postMessage({ err: String(err.stack || err) });
  }
};
