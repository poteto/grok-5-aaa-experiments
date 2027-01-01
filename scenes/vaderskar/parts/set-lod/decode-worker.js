import { vkc, vkcPiece, strict } from './vkc.js';
import { unpackSource } from './source.js';
strict.on = true;
const buffers = (o, out = new Set()) => {
  if (ArrayBuffer.isView(o)) out.add(o.buffer);
  else if (o && typeof o === 'object') for (const k in o) buffers(o[k], out);
  return out;
};
onmessage = async ({ data: { id, job } }) => {
  try {
    const r = job.buf ? unpackSource(await vkc(job.buf, job.done)) : await vkcPiece(job);
    postMessage({ id, r }, [...buffers(r)]);
  } catch (e) {
    postMessage({ id, err: String((e && e.message) || e) });
  }
};
