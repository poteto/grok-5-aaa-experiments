import * as C from './cache.js';
import * as K from './cache-clusters.js';
import { startOccl } from './cache-occl.js';
import { skyReady } from './cache-sky.js';
import { startSim, closeSim } from './cache-sim.js';
import { lookReady } from './cache-look.js';

let live = 0;
export async function cachesReady(engine) {
  if (!C.cacheOn('')) return;
  if (live++ === 0) {
    for (const k in C.stats) delete C.stats[k];
    C.listen(true);
  }
  engine.spdCache = true;
  (engine.spdStats ||= {}).cache = C.stats;
  await skyReady();
  K.startPage();
  startOccl();
  startSim();
  engine.fastSync = lookReady;
}
export function cachesDone(engine) {
  if (!engine.spdCache) return;
  engine.spdCache = false;
  (engine.loadLog ||= []).push(`spd cache: ${C.summary() || 'unused'}`);
  K.closePage();
  if (live === 1) closeSim();
  if (--live === 0) C.listen(false);
}
