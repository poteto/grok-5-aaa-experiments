import { build, prepare, REPORT } from './plants-grow.js';
export let lastStats;
export async function generate(rng, opts = {}) {
  await prepare();
  const out = build('under');
  lastStats = REPORT;
  return out;
}
