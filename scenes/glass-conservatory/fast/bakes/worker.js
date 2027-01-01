import '../boot/relay.js';

import { unpack } from './codec.js';
import { solveLiquid } from './liquid.js';

const bufs = (v, out = new Set()) => {
  if (ArrayBuffer.isView(v)) out.add(v.buffer);
  else if (v && typeof v === 'object') for (const k in v) bufs(v[k], out);
  return out;
};
self.onmessage = async ({ data: [name, buf] }) => {
  try {
    const t0 = performance.now(),
      bytes = buf.byteLength;
    let v = unpack(buf);
    const tune = v.tune;
    if (name === 'liquid') v = solveLiquid(v);
    v.ms = performance.now() - t0;
    v.bytes = bytes;
    v.tune = tune;
    self.postMessage({ name, v }, [...bufs(v)]);
  } catch (e) {
    self.postMessage({ name, v: null });
  }
};
