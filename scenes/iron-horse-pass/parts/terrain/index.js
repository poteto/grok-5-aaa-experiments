/*bk:*/ import { blHook as __blHook } from '../../core/eng/brisk-land.js';
/*kb*/ import * as farHost from './farhost.js';
import * as flint from './flint/index.js';
import { withFarAir } from './range/farair.js';
//
import { prebuildLand, buildLand, makeApi, drawLand } from './land.js';
import * as rock from './rock/index.js';
import { shapeShelfRock, initShelfRock } from './ascent/index.js';
import { ledgeStart } from './ledge/index.js';
import { startSummit, buildSummit } from './range/summit.js';
import { dressLand } from './dress/ground.js';
import { ascMuteCtx } from '../forest/ascent/mute.js';
export default {
  name: 'terrain',
  preload: (a) => {
    /*bk:*/ __blHook(a);
    /*kb*/ const r = prebuildLand();
    try {
      flint.preload?.(a);
    } catch (e) {
      console.warn(e);
    }
    return r;
  },
  async init(ctx) {
    const summit = startSummit(ctx);
    farHost.start(ctx);
    /*bk:*/ __blHook(ctx);
    /*kb*/ const land = await buildLand(ctx);
    globalThis.__ihpLandDone?.();
    if (!ctx.baking && ctx.quality !== 'ref' && ctx.features?.overlap && !ctx.query?.has('nooverlap'))
      import('../forest/trees/ahead.js').then((m) => m.prebuildTrees(ctx.layout)).catch(() => {});
    if (!ctx.baking && ctx.quality !== 'ref' && ctx.features?.overlap && !ctx.query?.has('nooverlap'))
      import('../forest/fir/close/early.js').then((m) => m.startEarlyCrowns?.()).catch(() => {});
    ledgeStart(ctx, land);
    land.baseGrids = land.grids.map((g) => ({ ...g, heights: g.heights.slice(), albedo: g.albedo.slice() }));
    land.base = makeApi({ ...land, grids: land.baseGrids }); //
    const on = ctx.param('rock', 1);
    if (on) await rock.shapeRock?.(ctx, land); //
    if (on) await flint.shape(ctx, land);
    await shapeShelfRock(ctx, land);
    ctx.terrain = makeApi(land);
    ctx.terrain.baseHeightAt = land.base.heightAt;
    await ctx.ensureEngine?.(ctx.terrain.grids);
    const r = (on && (await rock.initRock?.(ctx, land))) || {};
    if (on) await flint.init(ctx, land, r);
    const shelfRock = (await initShelfRock(ctx, land, r)) || {};
    ctx = await farHost.begin(ctx, land, r);
    ctx = ascMuteCtx(ctx);
    ctx = await (flint.dress ? flint.dress(dressLand, ctx, land, r) : dressLand(ctx, land, r));
    farHost.end(ctx, land, r);
    const l =
      (await drawLand(withFarAir(ctx), farHost.land(ctx, await buildSummit(ctx, land, summit)), {
        hide: r.hide,
        shaderHook: r.shaderHook,
      })) || {};
    const both = [l, r],
      hooks = {};
    both.push(shelfRock);
    if (ctx.terrain.farHooks) both.push(ctx.terrain.farHooks);
    if (ctx.terrain.alpsHooks) both.push(ctx.terrain.alpsHooks);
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
      hooks.traceInput = (t) => ({
        meshes: both.flatMap((o) => (o.traceInput ? o.traceInput(t) : o.bakeInput?.())?.meshes || []),
      });
    return hooks;
  },
};
