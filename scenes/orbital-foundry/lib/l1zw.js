//
import { unz, unpack } from './l1codec.js';
const buffers = (v) => {
  const s = new Set(),
    seen = new Set();
  const w = (x) => {
    if (!x || typeof x !== 'object' || seen.has(x)) return;
    seen.add(x);
    if (ArrayBuffer.isView(x)) {
      s.add(x.buffer);
      return;
    }
    if (Array.isArray(x)) {
      for (const y of x) w(y);
      return;
    }
    if (x instanceof Map) {
      for (const [k, y] of x) {
        w(k);
        w(y);
      }
      return;
    }
    if (x instanceof Set) {
      for (const y of x) w(y);
      return;
    }
    for (const k in x) w(x[k]);
  };
  w(v);
  return [...s];
};
self.onmessage = async ({ data: { id, b, snap } }) => {
  try {
    const t = performance.now(),
      r = await unz(new Uint8Array(b));
    if (snap) {
      const o = unpack(r.buffer);
      self.postMessage({ id, o, ms: performance.now() - t }, buffers(o));
    } else self.postMessage({ id, b: r.buffer, ms: performance.now() - t }, [r.buffer]);
  } catch (e) {
    self.postMessage({ id, err: String(e?.stack || e) });
  }
};
