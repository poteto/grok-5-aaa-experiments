import '../boot/relay.js';
import { buildBody } from './body.js';
import { buffers } from './job.js';
self.onmessage = async ({ data }) => {
  try {
    const out = await buildBody(data);
    self.postMessage(out, buffers(out));
  } catch {
    self.postMessage(null);
  }
};
