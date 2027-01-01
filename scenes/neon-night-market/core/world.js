import './speed-host-reuse.js';
import { apply as naturalApply } from '../parts/natural.js';
import { makeScene } from './mesh.js';
import './speed-host.js';
import { LAYOUT } from './layout.js';
import * as fx from '../fx/index.js';
import { lamps } from './lamps.js';
import { hook } from '../parts/index.js';
export async function buildWorld(opts = {}) {
  const S = makeScene(LAYOUT);
  S.opts = opts;
  naturalApply(S);
  const skip = opts.skip || [];
  const { fetchJsonCached } = await import('../snap/fast-plates.js');
  const bs = await fetchJsonCached(new URL('../snap/world-set.json', import.meta.url).href);
  const loaded = !!bs;
  if (!loaded) {
    throw new Error('missing world-set.json');
  }
  for (const l of bs.lights || []) S.lights.push(l);
  for (const e of bs.emitters || []) S.emitters.push(e);
  if (bs.roofs && bs.roofs.length) S.roofs = bs.roofs.slice();
  S.mesh.v = new Float32Array(64 * 16);
  S.mesh.idx = new Uint32Array(64 * 6);
  await hook(S, 'scene', S, {});
  if (!skip.includes('fx')) await fx.build(S);
  if (!opts.noLamps) lamps(S);
  await hook(S, 'world', S);
  return S;
}
