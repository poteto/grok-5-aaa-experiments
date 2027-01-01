import { unpack } from './carry.js';
import { buildMat } from './build.js';
import { field, narrow } from '../core/tiles.js';
import { pack } from '../core/pack.js';

self.onmessage = ({ data }) => {
  try {
    const t = performance.now(),
      h = data.H;
    const B = buildMat(unpack(data.P), h ? field(h.g, h.w, h.h, h.x0, h.z0, h.tx) : null, data.look);
    const pk = pack(B.mesh),
      I = narrow(B.mesh.indices, B.tiles);
    self.postMessage({ pk, I, tiles: B.tiles, keep: B.keep, ms: performance.now() - t }, [
      pk.data.buffer,
      I.S.buffer,
      I.W.buffer,
    ]);
  } catch (e) {
    self.postMessage({ error: String((e && e.message) || e) });
  }
};
