import { carve } from './carve.js';
self.onmessage = (e) => {
  const { id, src, o } = e.data;
  try {
    const r = carve(src, o);
    self.postMessage({ id, r }, [r.buf, r.morph, r.idx.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
