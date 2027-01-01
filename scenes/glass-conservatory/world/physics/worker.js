import '../../fast/boot/relay.js';
import { buildSite } from './build.js';
self.onmessage = async ({ data }) => {
  try {
    const r = await buildSite(data.site, data.seed, data.built, data.visits);
    self.postMessage({ id: data.id, r });
  } catch (e) {
    self.postMessage({ id: data.id, error: String(e.stack || e) });
  }
};
