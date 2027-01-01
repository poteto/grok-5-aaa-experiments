import { growBatch } from './grow.js';
import { transfer } from '../lib/pool.js';

export function run(D) {
  const r = growBatch(D);
  return transfer(r, [r.v, r.i.buffer, r.info.buffer, ...(r.seen ? [r.seen.buffer, r.looks.buffer] : [])]);
}
