import '../fast/boot/relay.js';
import { run } from './gens.js';
import { prepareInWorker } from '../engine/perf/prepare.js';
const scan = (tr, o) => {
  if (o)
    for (const a of Object.values(o)) if (ArrayBuffer.isView(a) && a.buffer instanceof ArrayBuffer) tr.add(a.buffer);
};
self.onmessage = async ({ data: { name, seed, opts } }) => {
  try {
    const parts = await prepareInWorker(await run(name, seed, opts), { name, seed, opts });
    const tr = new Set();
    for (const p of parts) {
      scan(tr, p);
      scan(tr, p.geometry);
      scan(tr, p.records);
      scan(tr, p.perf);
      scan(tr, p.previewGeometry);
    }
    self.postMessage({ name, parts }, [...tr]);
  } catch (e) {
    self.postMessage({ name, error: String(e.stack || e) });
  }
};
