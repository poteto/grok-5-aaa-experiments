import { matteFigLeaves } from './event/look-matte.js';
import { startFig } from '../../j8/fig/index.js';
export default {
  setup: ({ engine }) => {
    startFig(engine);
    return Promise.resolve();
  },
  build({ engine }) {
    matteFigLeaves(engine);
    return null;
  },
};
