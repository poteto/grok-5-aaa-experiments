import { unpack } from '../../world/j8/nave/curb/store.js';
import { buffers } from '../cpu/job.js';
self.onmessage = ({ data }) => {
  try {
    const D = unpack(data);
    self.postMessage(D, buffers(D));
  } catch {
    self.postMessage(null);
  }
};
