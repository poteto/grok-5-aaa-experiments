import { buildLayer, fields, setFields, setTextures, bakeSprays, driftField } from './gen/gen.js';
import { build, transfers } from './pack.js';
import { growJob } from './gen/grown.js';
import { preload } from './dense/hook.js';
onmessage = (e) => {
  const d = e.data;
  try {
    if (d.op === 'tex') {
      const r = buildLayer(d.l, d.S, d.mask);
      postMessage({ id: d.id, ...r }, [r.A.buffer, r.N.buffer, ...(r.D ? [r.D.buffer] : [])]);
    } else if (d.op === 'fields') {
      setTextures(d.t);
      const f = fields();
      postMessage(
        { id: d.id, f },
        Object.values(f)
          .filter((v) => v.buffer)
          .map((v) => v.buffer),
      );
    } else if (d.op === 'set') {
      setFields(d.f);
      postMessage({ id: d.id });
    } else if (d.op === 'sprays') {
      const m = bakeSprays().mips;
      postMessage(
        { id: d.id, m },
        m.map((q) => q.data.buffer),
      );
    } else if (d.op === 'drift') {
      const f = driftField(...d.a);
      postMessage({ id: d.id, f }, f ? [f.H.buffer, f.D.buffer] : []);
    } else if (d.op === 'grow') {
      const r = growJob(d.j, d.S);
      postMessage(
        { id: d.id, ...r },
        r.L.map((l) => l.buffer),
      );
    } else if (d.op === 'build' && d.job.lodx) {
      preload(d.job)
        .then(() => {
          const list = build(d.job);
          postMessage({ id: d.id, list }, transfers(list));
        })
        .catch((err) => postMessage({ id: d.id, error: String(err?.stack || err) }));
    } else if (d.op === 'build') {
      const list = build(d.job);
      postMessage({ id: d.id, list }, transfers(list));
    }
  } catch (err) {
    postMessage({ id: d.id, error: String(err?.stack || err) });
  }
};
