/*bk:*/ import * as __bk from '../../core/eng/brisk-forest-kept.js';
/*kb*/ import * as __bg from '../../core/eng/brisk-forest-grown.js';
import * as __wt from './forge-walltidy.js';
import { seatTrees } from './seams.js';
//
import * as stands from './stands.js';
import { initTrees } from './trees/index.js';
import { ascMuteCtx } from './ascent/mute.js';
import { chasmLookCtx } from './chasm-wild-look.js';
import { massLookCtx } from './masslook.js';
import { cacheCosts } from './vccost.js';
export default {
  name: 'forest',
  lateAfter: 'physics',
  async init(ctx) {
    const trees = __bg.gap(ctx, await stands.growStands(ctx), (trees) => seatTrees(ctx, trees));
    __bg.step(ctx, trees, () => {
      ctx.terrain?.alpsTrees?.(trees);
    });
    __bg.publish(ctx, trees, () => __wt.take(ctx, { trees, ...(stands.forestApi?.(trees, ctx) || {}) }));
    __bg.step(ctx, trees, () => {
      ctx = ascMuteCtx(ctx);
    });
    ctx = chasmLookCtx(massLookCtx(ctx, trees), trees);
    const w = (await stands.initStands?.(ctx, trees)) || {},
      r = (await initTrees(ctx, trees)) || {};
    const both = [w, r],
      hooks = {};
    both.push((await (await import('./corefloor.js')).initCoreFloor(ctx)) || {});
    for (const k of ['lateInit', 'update', 'prepare', 'preTransparent', 'post', 'resize', 'dispose', 'compareHide'])
      if (both.some((o) => o[k]))
        hooks[k] =
          k === 'lateInit'
            ? async (c) => {
                for (const o of both) await o[k]?.(c);
              }
            : (...a) => {
                for (const o of both) o[k]?.(...a);
              };
    {
      const cc = cacheCosts(ctx),
        up = hooks.update;
      if (cc && up)
        hooks.update = (t, ...a) => {
          cc(t);
          return up(t, ...a);
        };
    }
    hooks.bakeInput = () => {
      const b = both.map((o) => o.bakeInput?.() || {});
      if (b.some((x) => x?.then))
        return Promise.all(b).then((r) => ({
          meshes: r.flatMap((x) => x?.meshes || []),
          probes: r.flatMap((x) => x?.probes || []),
        }));
      return { meshes: b.flatMap((x) => x.meshes || []), probes: b.flatMap((x) => x.probes || []) };
    };
    if (both.some((o) => o.traceInput))
      hooks.traceInput = async (t) => ({
        meshes: (await Promise.all(both.map((o) => (o.traceInput ? o.traceInput(t) : o.bakeInput?.())))).flatMap(
          (r) => r?.meshes || [],
        ),
      });
    return hooks;
  },
};
