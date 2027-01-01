import { make } from './gi/core.js';
import * as bake from './gi/bake/index.js';
import { solution } from './gi/bake/shared.js';
import * as kitchen from './gi/kitchen/index.js';
import * as fire from './gi/fire/index.js';
import * as refl from './gi/refl/index.js';
import * as live from './gi/live/index.js';
const PARTS = { bake, kitchen, fire, refl, live };

export async function world(S) {
  const o = S.opts ? S.opts.gi : undefined;
  globalThis.__gi = null;
  if (o === 0 || o === false || o === '0' || typeof GPUDevice === 'undefined' || !S.stall2) return;
  const G = (S.gi = globalThis.__gi = make(S, typeof o === 'object' && o ? o : {}));
  const sol = await solution(),
    look = (sol && sol.H.look) || {};
  await Promise.all(
    Object.entries(PARTS).map(async ([k, m]) => {
      if (G.cfg[k] === 0 || G.cfg[k] === false || !m.world) return;
      try {
        await m.world(G, { ...(look[k] || {}), ...(typeof G.cfg[k] === 'object' && G.cfg[k] ? G.cfg[k] : {}) });
      } catch (e) {
        G.fail(k, e);
      }
    }),
  );
}
export function ext(ctx) {
  const G = ctx.S.gi;
  if (!G) return null;
  return { order: 2000, passes: [async (host) => G.pass(host), async () => G.more || []] };
}
