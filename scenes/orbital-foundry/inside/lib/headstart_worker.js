import '../join-share/files.js';

import { build } from '../models/models.js';
import { normalizeModel } from './api.js';
import { prepareModel, geoFits, geoSignature, geoPrint } from './mesh_geom.js';
import { chunkModel } from './chunks.js';
const kept = new Map();
self.onmessage = ({ data: { id, name, o, prep, keep, held, chunks } }) => {
  if (prep || held != null) {
    try {
      let m = prep;
      if (!m) {
        m = normalizeModel(kept.get(held));
        kept.delete(held);
        if (!geoFits(m)) throw 0;
      }
      const g = prepareModel(m, {}, { fitPlanar: true }, { keepGeo: true }),
        move = [g.idx.buffer, g.P.buffer, g.attr.buffer, g.pb.buffer];
      if (chunks) {
        g.ch = chunkModel(g);
        if (g.ch) move.push(g.ch.idx.buffer, g.ch.order.buffer);
      }
      self.postMessage(
        { id, g, sig: prep ? null : geoSignature(m, m.parts), print: prep ? 0 : geoPrint(m.mesh) },
        move,
      );
    } catch {
      self.postMessage({ id, g: null });
    }
    return;
  }
  try {
    const m = build(name, o);
    delete m.demo;
    const move = [
      ...new Set(
        Object.values(m.mesh)
          .filter((a) => a && a.buffer)
          .map((a) => a.buffer),
      ),
    ];
    if (keep && m.mesh?.indices?.length >= 9000) {
      const mesh = {};
      for (const k in m.mesh) mesh[k] = ArrayBuffer.isView(m.mesh[k]) ? m.mesh[k].slice() : m.mesh[k];
      kept.set(id, { ...m, mesh });
      self.postMessage({ id, m, kept: true, sig: geoSignature(m, m.parts || []), nv: m.mesh.positions.length }, move);
      return;
    }
    self.postMessage({ id, m }, move);
  } catch (e) {
    self.postMessage({ id, error: String((e && e.stack) || e) });
  }
};
