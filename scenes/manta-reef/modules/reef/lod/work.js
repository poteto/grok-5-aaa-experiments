import { setup, buildOne, buildPacked, transfers } from './core.js';
import { transfer } from '../lib/pool.js';

let env = null;
export async function run(job) {
  if (job.env) env = job.env;
  if (!env) return transfer(null, []);
  await setup(env);
  const out = [],
    list = [];
  for (const c of job.cols) {
    const r = job.pack ? await buildPacked(c, job.pack) : await buildOne(c);
    out.push(r);
    transfers(r, list);
  }
  return transfer(out, list);
}
