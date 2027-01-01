import { skipEmpty, skipTaps } from './skip.js';
import { reorder } from './order.js';
import { plan, makeCopies, usable } from './noise.js';
import { need } from './wgsl.js';

const own = (fn) => (S, ctx) => ({ ...S, own: fn(S.own, ctx) });
const positive = (K) => {
  for (const k of ['wpDet', 'wpDet2', 'wpLDet']) need(!(K[k] < 0), k + ' is negative');
};

export const ALL = {
  skipempty: own((c, { K }) => {
    positive(K);
    return skipEmpty(c);
  }),
  skiptaps: own((c, { K }) => {
    positive(K);
    return skipTaps(c);
  }),
  noise2: (S, { E }) => {
    const r = plan(S.own, S.own, [0, S.own.length]);
    if (E) usable(E, r.copies);
    return { S: { ...S, own: r.code }, after: (E) => makeCopies(E, r.copies) };
  },
  rayorder: (S) => ({ ...S, post: reorder(S.post) }),
};
