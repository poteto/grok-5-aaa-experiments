import { announce, record, reset } from './index.js';
import { globalOf, isObj } from './stage.js';
export default {
  setup(ctx) {
    reset();
    if (globalOf(ctx?.config) !== false) announce(ctx?.config);
  },
  extend(q) {
    const fx =
      isObj(q.fxKit) && q.fxKit.earth !== undefined
        ? q.fxKit.earth
        : isObj(q.whole?.fxKit)
          ? q.whole.fxKit.earth
          : undefined;
    record(q.id, { fx, noEarth: !!q.works && q.works.id !== undefined && !q.shot?.earth });
  },
};
