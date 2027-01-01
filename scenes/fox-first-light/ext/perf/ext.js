import { startLoad, finishLoad } from './load.js';
import { setupFrame } from './frame.js';
import { TILES, tilePass } from './tiles.js';
import { holdUnused, release, spareOn } from './compile.js';
import { fieldHook } from './field.js';
import { createTwigCull, TWIGS, twigHook } from './twigs.js';
import { tileHook } from './tiles.js';

export const SETTINGS = {
  field: 1,
  tiles: 1,
  twigs: 1,
  headroom: 0,
  fur: 0,
  furCull: 0.7,
  furPx: 1.1,
  scale: 0,
  crisp: 0.8,
  grove: 0,
};
export const HEADROOM = { scale: 0.84 };
let F = null,
  on = true;

export const ext = {
  name: 'perf',
  order: 1000,
  knobs: { k: 1 },
  options: { perfLoad: true },
  shader(code, label) {
    return twigHook(tileHook(fieldHook(code)), label);
  },
  async early(ctx, api) {
    const r = ctx.renderer;
    Object.assign(api.params, SETTINGS, ctx.options.perf || {});
    globalThis.__perfField = ctx.options.perfField !== false;
    globalThis.__perfTwigs = createTwigCull;
    TWIGS.list = [];
    TWIGS.ok = true;
    TILES.made = [];
    TILES.ready = true;
    TILES.on = true;
    globalThis.__perfTiles = tilePass;
    r.perfScale0 = r.scale;
    const s =
      ctx.options.tune?.['perf.scale'] ??
      ((ctx.options.tune?.['perf.headroom'] ?? api.params.headroom) > 0 ? HEADROOM.scale : api.params.scale);
    if (r.scale < 1 && s > 0) r.scale = Math.min(0.99, Math.max(0.5, +s));
    if (ctx.options.perfLoad) {
      const { EXTS } = await import('../core.js');
      startLoad(
        ctx,
        EXTS.some((e) => e.wood?.site),
      );
      await holdUnused(ctx);
      globalThis.__perfSpareOn = spareOn;
    }
  },
  async create(ctx, api) {
    await finishLoad();
    release(ctx.renderer);
    F = await setupFrame(ctx, api, HEADROOM);
    return {
      name: 'perf',
      order: -1500,
      update(f) {
        F.update(f, on && api.params.k > 0);
      },
    };
  },
  off(v) {
    on = v;
    if (F) F.on = v;
  },
};
