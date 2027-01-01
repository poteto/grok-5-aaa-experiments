import '../../fast/boot/relay.js';
import { buildLevels } from './build.js';
import { channels } from './geo.js';

onmessage = ({ data: { id, job } }) => {
  try {
    const t0 = performance.now(),
      b = buildLevels(job),
      seen = new Set(),
      move = [];
    const add = (a) => {
      if (a && !seen.has(a.buffer)) {
        seen.add(a.buffer);
        move.push(a.buffer);
      }
    };
    const geo = { index: b.geometry.index };
    for (const [k] of channels(b.geometry)) geo[k] = b.geometry[k];
    Object.values(geo).forEach(add);
    let out;
    if (b.h) {
      const { count, data, indices, level, sourceTriangles, levels, near } = b.h;
      [data, indices, level].forEach(add);
      out = { type: b.type, geometry: geo, h: { count, data, indices, level, sourceTriangles, levels, near } };
    } else {
      for (const q of b.groups) for (const l of q.levels) add(l.index);
      out = {
        type: b.type,
        geometry: geo,
        changed: b.geometry.position !== job.geometry.position,
        groups: b.groups.map((q) => ({
          sphere: Array.from(q.sphere),
          levels: q.levels.map(({ index, error, tris }) => ({ index, error, tris })),
        })),
      };
    }
    postMessage({ id, out, ms: performance.now() - t0 }, move);
  } catch (e) {
    postMessage({ id, error: String(e?.stack || e) });
  }
};
