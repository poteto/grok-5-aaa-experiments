import { Canopy } from './render.js';
import { previewGeometry } from './kit.js';
import { takeSprays } from '../../fast/cpu/sprays.js';

export default {
  take(parts, { engine }) {
    engine.canopyRecs = parts.filter((p) => p.records?.kind === 'sprays').map((p) => p.records);
    return parts.filter((p) => p.records?.kind !== 'sprays');
  },
  async build({ engine, renderer: r }) {
    const recs = engine.canopyRecs || [],
      T = engine.options.tune || {};
    if (!recs.length) return null;
    const made = await takeSprays(recs, engine.parts, T.cproxy);
    const proxies = (T.cproxy === 0 ? [] : recs)
      .map((rec, k) => {
        const g = made ? made.proxies[k] : previewGeometry(rec, 30000, T.cproxy ?? 0.45),
          n = g.position.length / 3;
        const E = new Float32Array(n * 4);
        for (let i = 0; i < n * 4; i += 4) {
          E[i] = 1;
          E[i + 1] = 0.4;
          E[i + 2] = 0.5;
          E[i + 3] = 0.6;
        }
        return r.addObject({
          name: 'canopy-proxy',
          geometry: { ...g, extra: E },
          material: engine.mats.leaf,
          ownPipeline: true,
          noLod: true,
          castShadow: false,
          giMode: 'foliage',
        });
      })
      .filter(Boolean);
    const C = (engine.canopy = new Canopy(engine, recs, engine.parts, made));
    engine.canopyRecs = null;
    engine.addFeature(C);
    r.canopyPts = proxies.map((o) => o.geometry.position);
    return {
      finalizeOrder: 150,
      async finalize() {
        r.objects = r.objects.filter((o) => !proxies.includes(o));
        for (const o of proxies) {
          o.vb.destroy();
          o.ib.destroy();
        }
        await C.start();
        engine.loadLog.push(`sprays: ${C.K.nl} leaves, ${C.K.ns} sprays`);
      },
    };
  },
};
