//
import { WEAR, WEAR_LOCO } from '../../../lib/wear/switch.js';
import * as body from './body/geo.js';
import * as gear from './gear/geo.js';
import * as mach from './mach/geo.js';
import * as freight from './freight/geo.js';
import * as hq from '../haul/loco/geo.js';
export function wearGeo(g, v, l, decals) {
  if (v < 2) {
    if (!WEAR.loco) return;
    const v0 = g.nv;
    if (WEAR_LOCO.body) body.finish?.(g, v, l, decals);
    if (v === 0) mach.clear(g, v0);
    if (WEAR_LOCO.gear) gear.finish?.(g, v, l, decals);
    mach.finish(g, v, l);
    hq.finish(g, v, l, decals);
  } else if (WEAR.freight) freight.finish?.(g, v, l, decals);
}
