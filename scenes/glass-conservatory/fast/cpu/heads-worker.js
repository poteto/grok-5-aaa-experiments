import '../boot/relay.js';
import { perchApi } from '../../world/j8/perch.js';
import { heads } from '../../world/j8/atelier/perch.js';
import { buffers } from './job.js';
self.onmessage = ({ data }) => {
  try {
    const m = heads(perchApi(data), {});
    self.postMessage(m, buffers(m));
  } catch {
    self.postMessage(null);
  }
};
