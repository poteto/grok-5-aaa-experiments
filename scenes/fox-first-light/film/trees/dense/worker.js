import { buildDense, preload, transfers } from './hook.js';
self.onmessage = async (e) => {
  try {
    await preload(e.data);
    const r = buildDense(e.data);
    self.postMessage({ r }, transfers(r));
  } catch (err) {
    self.postMessage({ err: String(err.stack || err) });
  }
};
