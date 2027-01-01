import { preloadSim } from './sim/index.js';
import { naveWater } from './nave/index.js';
export default {
  ...naveWater,
  async env(engine, r) {
    preloadSim(r?.opts?.tune || engine?.options?.tune || {});
    await naveWater.env(engine, r);
  },
};
