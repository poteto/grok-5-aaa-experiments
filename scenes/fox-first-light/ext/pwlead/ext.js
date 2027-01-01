import { LOOK } from './look.js';
export const ext = {
  name: 'pwlead',
  order: 55,
  options: LOOK.options,
  tune: LOOK.tune,
  early(ctx) {
    const o = ctx.options;
    if (LOOK.metered && o.pwlead?.meter !== 'live' && !o.light?.metered)
      o.light = { ...(o.light || {}), metered: LOOK.metered };
  },
};
