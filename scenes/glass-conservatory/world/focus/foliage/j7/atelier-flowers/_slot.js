import { KNOBS, layers } from './look.js';
export default {
  knobs: KNOBS,
  layer: () => layers(),
  async after(parts, ctx) {
    const { after } = await import('./after.js');
    return after(parts, ctx);
  },
};
