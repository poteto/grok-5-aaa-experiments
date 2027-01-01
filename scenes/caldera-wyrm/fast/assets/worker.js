import { decode, decodeChunk } from './codec.js';
self.onmessage = async ({ data }) => {
  if (data.warm) {
    await import('./crag.js').catch(() => {});
    self.postMessage({ warm: 1 });
    return;
  }
  try {
    const out = data.chunk ? (await decodeChunk(new Uint8Array(data.b))).buffer : await decode(data.b);
    self.postMessage({ id: data.id, out }, [out]);
  } catch (e) {
    self.postMessage({ id: data.id, err: String(e?.message || e) });
  }
};
