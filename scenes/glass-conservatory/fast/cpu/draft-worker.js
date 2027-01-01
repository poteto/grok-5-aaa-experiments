import '../boot/relay.js';

import { readFlow, readGrid, bakeField } from '../../world/draft/field.js';
self.onmessage = async ({ data: { H, buf: bytes, opts } }) => {
  try {
    const t0 = performance.now();
    let buf = bytes;
    const u8 = new Uint8Array(buf, 0, 2);
    if (u8[0] === 0x1f && u8[1] === 0x8b)
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const F = H.grid ? readGrid(H, buf) : readFlow(H, buf);
    if (!F) throw 0;
    const flowMs = performance.now() - t0,
      D = bakeField(F, opts);
    const A = D.data,
      half = new Uint16Array(A.length),
      U32 = new Uint32Array(A.buffer, A.byteOffset, A.length);
    for (let i = 0; i < A.length; i++) {
      const x = U32[i];
      if ((x & 0x7fffffff) === 0) continue;
      const e = ((x >>> 23) & 0xff) - 112;
      if (e > 0) half[i] = ((x >>> 16) & 0x8000) | (e << 10) | ((x >>> 13) & 0x3ff);
    }
    self.postMessage({ F, data: A, stats: D.stats, half, flowMs }, [F.data.buffer, A.buffer, half.buffer]);
  } catch {
    self.postMessage(null);
  }
};
