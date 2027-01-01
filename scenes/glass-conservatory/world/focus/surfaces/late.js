import { active } from './module.js';
import { naveSurfaces } from './nave/index.js';
import { joinCover } from '../../../fast/cpu/cover.js';
export default {
  async prepare(parts, ctx) {
    for (const l of active(ctx.engine))
      if (l.late) parts = (await l.late(parts, { ...ctx, ...ctx.engine.srf })) || parts;
    parts = await naveSurfaces.run('late', parts, ctx);
    await joinCover(ctx.engine);
    return parts;
  },
};
