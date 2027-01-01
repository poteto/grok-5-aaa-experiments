import '../../../fast/boot/relay.js';
import { buildAll } from './build.js';
self.onmessage = ({ data }) => {
  try {
    const r = buildAll(data.Sk, data.D, data.opt),
      tr = [];
    for (const p of r.parts) {
      tr.push(p.V.buffer, p.I.buffer);
      if (p.maps) for (const m of [...p.maps.a, ...p.maps.b]) tr.push(m.buffer);
    }
    if (r.press) tr.push(r.press.rec.buffer);
    self.postMessage({ r }, tr);
  } catch (e) {
    self.postMessage({ error: String(e.stack || e) });
  }
};
