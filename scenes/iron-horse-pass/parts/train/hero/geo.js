//
//
//
//
import * as A from './locoGeo.js';
import * as B from './freightGeo.js';
import { wearGeo } from '../wear/geo.js';
const wrap = (X) => ({
  prepare: X.prepare,
  finish: (g, v, l, d) => {
    X.finish?.(g, v, l, d);
    wearGeo(g, v, l, d);
  },
});
const WA = wrap(A),
  WB = wrap(B);
import { isHaul } from '../haul/core/consist.js';
const NONE = {};
export const heroGeo = (v) => (v < 2 ? WA : isHaul(v) ? NONE : WB);
