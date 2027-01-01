import '../boot/relay.js';
import { growAll } from './atelier-grow.js';
import { buffers } from './job.js';
self.onmessage = ({ data: { names } }) => {
  try {
    const out = growAll(names);
    self.postMessage(out, buffers(out));
  } catch {
    self.postMessage(null);
  }
};
