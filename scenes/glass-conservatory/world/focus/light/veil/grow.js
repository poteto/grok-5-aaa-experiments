import * as Shared from '../../../gen/plants-shared.js';
import { grow, toParts } from '../../../heir/extra/kit.js';
import { LAYOUT } from '../../../heir/extra/layout.js';
import { shapeLayout } from '../../../heir/light/shape.js';
import { thin } from '../../../heir/light/thin.js';

export let stats = {};

export async function generate(rng, opts = {}) {
  if (opts.draft || opts.veil === 0 || opts.canopy === 0 || opts.canopy === '0') return [];
  if (opts.canopydemo && opts.canopydemo !== '0') return [];
  await Shared.load();
  const dens = +(opts.vden ?? 1) * +(opts.canopyk ?? 1);
  const res = grow(shapeLayout(typeof LAYOUT === 'function' ? LAYOUT() : LAYOUT), dens !== 1 ? { dens } : {});
  stats = res.stats;
  if (opts.thin !== 0 && opts.thin !== '0') stats.thinned = thin(res.rec);
  const out = toParts(res);
  for (const p of out)
    if (p.records) {
      p.name = 'sprays-veil';
      p.records.veil = true;
      p.records.hrStats = stats;
    }
  return out;
}
