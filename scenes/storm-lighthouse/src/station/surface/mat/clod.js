import { build, KNOBS } from '../../../crownlod/engine.js';
export default {
  name: 'clod',
  knobs: KNOBS,
  async build(env) {
    try {
      const b = await build(env);
      if (b) return b;
    } catch (e) {
      console.error('[crownlod] disabled:', e?.stack || e);
      env.ctx.services.crownlod = null;
    }
    return { wgsl: (await import('../../../crownlod/stub.js')).STUB };
  },
};
