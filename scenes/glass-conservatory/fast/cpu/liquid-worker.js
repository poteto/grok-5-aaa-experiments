import '../boot/relay.js';

import { decodePackedLiquid } from '../../world/focus/water/nave/pour/kit/src/player.js';
import { buffers } from './job.js';
self.onmessage = async ({ data: { url, opts, doc, bytes } }) => {
  try {
    if (!(doc?.codec && doc.pack && bytes)) throw 0;
    const dec = await decodePackedLiquid(doc, url, opts, bytes);
    self.postMessage({ doc, dec }, buffers(dec));
  } catch {
    self.postMessage(null);
  }
};
