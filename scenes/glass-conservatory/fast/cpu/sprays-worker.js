import '../boot/relay.js';
import { pack, withTails } from '../../world/sprays/pack.js';
import { density, meshDensity } from '../../world/sprays/density.js';
import { previewGeometry } from '../../world/sprays/kit.js';
import { printOf } from './sprays.js';
import { buffers } from './job.js';
self.onmessage = ({ data: { recs, parts, cproxy } }) => {
  try {
    const print = printOf({ recs, parts });
    const proxies = cproxy === 0 ? [] : recs.map((rec) => previewGeometry(rec, 30000, cproxy ?? 0.45));
    const out = { print, proxies, K: pack(recs), dens: density(withTails(recs), meshDensity(parts)) };
    self.postMessage(out, buffers(out));
  } catch {
    self.postMessage(null);
  }
};
