import { makeHost } from './build.js';
import { packFields, setFields } from './field.js';
const H = makeHost();
onmessage = (e) => {
  const d = e.data;
  try {
    let r;
    if (d.op === 'fields') {
      postMessage({ id: d.id, r: packFields() });
      return;
    }
    if (d.op === 'set') {
      setFields(d.f);
      postMessage({ id: d.id, r: 1 });
      return;
    }
    if (d.op === 'prep') {
      r = H.prep(d.obj, d.src);
      postMessage({ id: d.id, r }, [r.rest.buffer, ...r.tiles.map((t) => t.idx.buffer)]);
      return;
    }
    if (d.op === 'tile') r = H.tile(d.obj, d.t, d.level);
    postMessage({ id: d.id, r }, [r.vb, r.xb, r.I.buffer]);
  } catch (err) {
    postMessage({ id: d.id, error: String(err?.stack || err) });
  }
};
