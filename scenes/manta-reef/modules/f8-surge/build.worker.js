import { build } from './build.js';
import { load } from './grown.js';
import { transfer } from './pool.js';

load().catch(() => {});
export async function run(job) {
  await load();
  const r = build(job);
  return transfer(r, [r.v, r.i.buffer]);
}
