import { FIT, LOOK, FALL } from './navefit.js';
export default {
  ahead() {
    import('./fit.js').catch(() => {});
  },
  tune: FALL === 'v15' ? { ...FIT, nave_fall: 0 } : FIT,
  async env(engine, r) {
    if (engine.naveW?.length) await (await import('./fit.js')).installFit(engine, r, LOOK);
  },
};
