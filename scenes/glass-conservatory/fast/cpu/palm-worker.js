import '../boot/relay.js';
import { grow } from '../../world/focus/foliage/j7/palm/kit.js';
import { use } from '../../world/focus/foliage/j7/palm/lib.js';
import { fitOf, probe } from '../../world/focus/foliage/j7/palm/fit.js';
import { buffers } from './job.js';
self.onmessage = async ({ data: { D, plans } }) => {
  try {
    if (D) {
      use(D);
      self.postMessage(probe());
      await grow('kentia', { seed: 1, lod: 2 });
      await grow('areca', { seed: 1, lod: 2 });
      return;
    }
    const out = [];
    for (const p of plans)
      out.push(await grow(p.sp, { seed: p.seed, lod: p.lod, height: p.height, fit: { ...fitOf(p.site), ...p.fit } }));
    self.postMessage(out, buffers(out));
  } catch {
    self.postMessage(null);
  }
};
