import { trackEvents } from '../../../engine/up/track/track.js';
export default {
  afterLoad(engine, r) {
    trackEvents(r, engine.acts);
  },
};
