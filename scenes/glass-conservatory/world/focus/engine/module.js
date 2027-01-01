import { releaseLater } from '../../../engine/spd/mem/release.js';
export default {
  afterLoad(engine, r) {
    releaseLater(engine, r);
  },
};
