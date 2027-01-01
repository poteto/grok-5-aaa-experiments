import { packBoughs } from './boughs.js';
self.onmessage = () => {
  try {
    const r = packBoughs();
    self.postMessage({ r }, [r.data.buffer]);
  } catch (err) {
    self.postMessage({ err: String(err.stack || err) });
  }
};
