import { generate, transfers } from './variants.js';

self.onmessage = (e) => {
  const { spec, seed } = e.data;
  const v = generate(spec, seed);
  self.postMessage(v, transfers(v));
};
