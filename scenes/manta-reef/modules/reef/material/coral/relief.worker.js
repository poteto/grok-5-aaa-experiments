import { deriveRelief } from './relief.js';
import { transfer } from '../../lib/pool.js';

export function run(job) {
  const r = deriveRelief(job);
  return transfer(
    r,
    r.a.map((c) => c.buffer),
  );
}
