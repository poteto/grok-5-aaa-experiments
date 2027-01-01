import { decodeTex } from './tex-codec.js';

let queue = Promise.resolve();
self.onmessage = ({ data: { id, ab } }) => {
  queue = queue.then(async () => {
    try {
      const t = performance.now(),
        r = await decodeTex(ab);
      self.postMessage({ id, ...r, ms: performance.now() - t }, [r.data.buffer]);
    } catch (e) {
      self.postMessage({ id, error: String((e && e.message) || e) });
    }
  });
};
