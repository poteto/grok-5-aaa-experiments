// Runs once the interior is built: releases load-time data nothing draws from.
// Adapted from the exterior's lib/freemem.js. scene.geometry() rebuilds the same arrays if anything asks again.
import { trimBay as __memInBay } from '../lib/mem_in.js';
export function afterLoad(eng) {
  let n = 0;
  try {
    const G = eng?.scene?._geos;
    if (G && typeof eng.scene.geometry === 'function') {
      const seen = new Set();
      for (const k of Object.keys(G)) {
        const g = G[k];
        if (!/^\d+\|false\|/.test(k) || !ArrayBuffer.isView(g?.positions)) continue;
        for (const v of Object.values(g))
          if (ArrayBuffer.isView(v) && !seen.has(v.buffer)) {
            seen.add(v.buffer);
            n += v.buffer.byteLength;
          }
        delete G[k];
      }
    }
  } catch {}
  try {
    n += __memInBay(eng);
  } catch (e) {
    console.warn('mem-in: ' + (e?.message || e));
  }
  globalThis.__joinTrimFreed = Math.round(n / 1048576);
}
