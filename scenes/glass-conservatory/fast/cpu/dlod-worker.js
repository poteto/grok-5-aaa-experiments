import '../boot/relay.js';
import { decode } from '../../engine/lod/store.js';
import { buffers } from './job.js';
self.onmessage = ({ data: { bufs } }) => {
  try {
    const s = bufs.map((b) => {
      try {
        return b ? decode(new Uint8Array(b)) : null;
      } catch {
        return null;
      }
    });
    self.postMessage(s, buffers(s));
  } catch {
    self.postMessage(null);
  }
};
