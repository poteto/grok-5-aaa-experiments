import { growGiant } from './body.js';
import { transfer } from '../lib/pool.js';

export function run(g) {
  const r = growGiant(g);
  return transfer(r, [r.v, r.i.buffer, r.info.buffer, r.recs.buffer, ...(r.keep ? [r.keep.v, r.keep.i.buffer] : [])]);
}
