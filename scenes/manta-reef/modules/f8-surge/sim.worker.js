import { solve } from './sim.js';
import { transfer } from './pool.js';
export function run(cfg) {
  const r = solve(cfg);
  return transfer(r, [r.data.buffer, r.solid.buffer]);
}
