import { decodeChunk } from './knots.js';
import { readModel, decodeTracks } from './tracks.js';
import { decodeVol } from './vol.js';
let model = null;
self.onmessage = ({ data: { id, kind, b, m, T, c, nb, nk, H } }) => {
  try {
    const t = performance.now();
    if (kind !== 'v') {
      const r = kind === 't' ? decodeTracks(b, (model ||= readModel(m)), T.rc, c) : decodeChunk(b, T, c);
      self.postMessage(
        { id, r, ms: performance.now() - t },
        ['b0', 'len', 'off', 'id', 'pos', 'f', 'mode', 'aer', 'cls'].map((k) => r[k].buffer),
      );
    } else {
      const r = decodeVol(b, nb, nk, H);
      self.postMessage({ id, r, ms: performance.now() - t }, [r.buffer]);
    }
  } catch {
    self.postMessage({ id, r: null });
  }
};
