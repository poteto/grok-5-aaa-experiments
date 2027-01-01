import { makeMotion, attachSkin, checkFox, bakeControls, fillFox } from './rig.js';
import { DURATION, TIMELINE } from '../world/staging.js';
import { correctedMotion } from './authored.js';
import * as anim from '../modules/animation/slot.js';
import * as body from '../modules/creature/slot.js';

const custom = (ctx) =>
  ctx.options.body === 'legacy'
    ? null
    : ctx.options.body === 'proxy'
      ? async () => ({
          create: (c) => {
            c.world.fox = fillFox(c.world.motion);
            return { name: 'fox', order: 10 };
          },
        })
      : body.BODY;

export async function loadMotion() {
  return {
    async create(ctx) {
      globalThis.__foxForm = ctx.options?.fox?.form;
      const t0 = performance.now(),
        W = ctx.world,
        seed = ctx.seed || 1;
      const { buildSkeleton } = await import('../modules/fox/skeleton.js');
      const { buildPerformance } = await import('../modules/fox/perform.js');
      const skel = buildSkeleton(),
        terrain = W.physics.for('motion').footing(W.terrain.foxGround || W.terrain),
        H = (x, z) => terrain.height(x, z);
      const o = {
        skel,
        terrain,
        seed,
        pose: ctx.options?.fox?.pose,
        physics: W.physics,
        hook: W.physics.provider?.legacyHook,
      };
      let cached;
      const legacy = () => (cached ||= buildPerformance(o));
      const pick = anim.MOTION && ctx.options.motion !== 'legacy';
      let P = pick
        ? await (
            await anim.MOTION()
          ).build({
            ...o,
            ctx,
            H,
            duration: DURATION,
            timeline: TIMELINE,
            legacy,
            rebuildLegacy: (hook) => buildPerformance({ ...o, hook }),
            bakeControls: (a) => bakeControls(skel, { duration: DURATION, H, ...a }),
          })
        : legacy();
      const P0 = P;
      P =
        (await W.physics.stage('motion', P, {
          skel,
          H,
          duration: DURATION,
          rebuildLegacy: pick ? null : (hook) => buildPerformance({ ...o, hook }),
          bakeControls: (a) => bakeControls(skel, { duration: DURATION, H, ...a }),
          seed,
          custom: !!pick,
        })) || P;
      const how = { H, duration: DURATION, source: pick ? 'custom' : 'legacy' };
      W.motion = P === P0 ? makeMotion(skel, P, how) : correctedMotion(W, ctx, skel, P0, P, how);
      TIMELINE.publish(P.beats);
      W.motion.buildMs = performance.now() - t0;
      return null;
    },
  };
}

export async function loadBody() {
  return {
    async create(ctx) {
      const alt = custom(ctx),
        m = await (await (alt ? alt() : import('../modules/fox/index.js'))).create(ctx);
      const W = ctx.world;
      W.body = alt ? 'custom' : 'legacy';
      if (W.fox && Object.isExtensible(W.fox))
        for (const k of ['prey', 'beats'])
          if (W.fox[k] === undefined && W.motion[k] !== undefined) W.fox[k] = W.motion[k];
      if (!alt || !W.fox) return m;
      const err = checkFox(W.fox, DURATION);
      if (err.length) throw new Error(err.join('; '));
      const mod = m || { order: 10 };
      mod.name = 'fox';
      mod.hero = true;
      const skin = attachSkin(ctx.device, W.fox);
      if (skin) {
        const u = mod.update;
        mod.update = (f) => {
          u?.call(mod, f);
          skin(f);
        };
      }
      return mod;
    },
  };
}

export async function loadCoat() {
  return {
    async create(ctx) {
      if (!body.COAT || ctx.options.coat === false) return null;
      const m = await (await body.COAT()).create(ctx);
      if (m) {
        m.name ||= 'fur';
        m.hero = true;
      }
      return m;
    },
  };
}
