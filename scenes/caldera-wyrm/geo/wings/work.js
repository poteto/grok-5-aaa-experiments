import { buildTubes } from './tubes.js';
import { bakeFolds } from './memb.js';
self.onmessage = (e) => {
  try {
    const { M, mem } = e.data;
    if (mem) {
      const mips = bakeFolds(mem);
      self.postMessage(
        mips,
        mips.map((m) => m.buffer),
      );
      return;
    }
    const B = buildTubes(M, 0, 0, {});
    B.idx = B.idx.slice();
    self.postMessage(B, [B.rec.buffer, B.att.buffer, B.idx.buffer]);
  } catch (err) {
    self.postMessage({ err: String(err?.stack || err) });
  }
};
