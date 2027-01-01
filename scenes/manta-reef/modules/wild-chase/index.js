import { leadState } from './wild-chase-flight.js';

export default async function create(ctx) {
  const { engine, shared } = ctx;
  return {
    name: 'wild-chase',
    link() {
      shared.chaseAt = (u) => leadState(u * 36);
      const m = engine.modules[0],
        pre = m.preUpdate;
      m.preUpdate = function (state) {
        state.manta = shared.mantaState = leadState(state.time);
        return pre?.call(this, state);
      };
    },
  };
}
