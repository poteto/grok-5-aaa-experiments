import __next from './next/_slot.js';

import { swap } from './swap.js';
import { restore } from './light.js';

const __both = (a, b) => (p, o, E) => {
  o = a(p, o, E);
  return o ? b(p, o, E) : o;
};
export default {
  knobs: __next.knobs,
  textures: __next.textures,
  layer: __next.layer,
  last: swap,
  object: __both(restore, __next.object),
  after: (parts, ctx) => __next.after(parts, ctx),
};
