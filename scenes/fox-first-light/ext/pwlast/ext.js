import { wrapLate } from '../pwfield/ext.js';
import * as shared from '../sharedsnow/hook.js';
export const ext = {
  name: 'pwlast',
  order: 9000,
  async early(ctx) {
    wrapLate(ctx.renderer);
    await shared.load(ctx);
  },
  snow: shared.snow,
  create: shared.ready,
};
