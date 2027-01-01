import { cutOf } from './b-cut.js';
import { applyTune } from './q-tune.js';
import { lateCamera } from './xtr-late.js';
import { watchManta, earlyGrip } from './xtr-grip.js';

import { createLook } from '../engine/look.js';
import { cutProblems } from '../engine/timeline.js';
import { chaseTimeline } from '../modules/wild-chase/wild-chase-camera.js';
import { leadState, inChase } from '../modules/wild-chase/wild-chase-flight.js';
import { timeline, useCamera, cameraSource, cameraWorld } from '../engine/camera-link.js';
import { LOOK } from './look.js';
import { SEA } from '../modules/reef/monument/sea.js';
import { builtinLook } from './look-params.js';

const BOUNDS = { min: [-32, -22, -45], max: [32, SEA - 1, 28] };

export function moduleOrder(known, required) {
  if (!required) return known;
  const out = known.slice(),
    have = new Set(known.map((k) => k[0]));
  let after = -1;
  for (const name of required) {
    if (have.has(name)) {
      after = out.findIndex((k) => k[0] === name);
      continue;
    }
    if (!/^[A-Za-z0-9_-]+$/.test(name)) throw new Error(`bad module name ${name}`);
    out.splice(++after, 0, [name, () => import(`../modules/${name}/index.js`)]);
    have.add(name);
  }
  return out;
}

export async function beginAssembly(ctx) {
  watchManta(ctx);
  const c = ctx.options.cameraModule;
  useCamera(
    typeof c === 'string' ? await import(new URL('../' + c.replace(/^\.?\//, ''), import.meta.url)) : c || null,
  );
  ctx.engine.look = createLook(() => ctx.engine.resetHistory());
  ctx.shared.cameraAt = ctx.layout.cameraAt;
  ctx.engine.timeline = ctx.shared.timeline = ctx.timeline = timeline();
  cutOf(ctx);
}

export async function installShared(ctx, mods) {
  const mat = await import('../modules/materials/index.js');
  for (const p of mat.LOOK || []) ctx.engine.lookSlot({ owner: 'materials', ...p });
  ctx.engine.addSharedWGSL('materials', mat.MATERIALS_WGSL || '');
  ctx.shared.materials = { params: { ...(mat.PARAMS || {}) }, wgsl: mat.MATERIALS_WGSL || '' };
  await mat.install?.(ctx);
  for (const m of mods) await m?.install?.(ctx);
}

export function earlySeen(ctx) {
  const { engine, options, shared, layout } = ctx;
  if (
    options.cameraModule ||
    options.save !== undefined ||
    !engine.save?.ahead ||
    globalThis.location?.search?.includes('save')
  )
    return;
  const go = () => {
    try {
      engine.save.ahead(chaseTimeline(timeline()), layout.DURATION);
    } catch {}
  };
  if (shared.reefLate) shared.reefLate.then(go, () => {});
  else go();
}

export function prepareSeen({ engine, options, shared, layout }) {
  if (
    !shared.reefLate ||
    options.cameraModule ||
    options.save !== undefined ||
    !engine.save?.prepare ||
    globalThis.location?.search?.includes('save')
  )
    return;
  try {
    engine.save.prepare(chaseTimeline(timeline()), layout.DURATION);
  } catch {}
}

export async function solveCamera(ctx, next) {
  if (!ctx.shared.xtrlate && !['water', 'reef', 'proxy'].includes(next))
    ctx.shared.xtrlate = await lateCamera(ctx).catch(() => ({}));
  earlyGrip(ctx);
  const src = cameraSource();
  if (!src.solve || ctx.cameraSolved || ['water', 'reef', 'proxy', 'physics'].includes(next)) return;
  ctx.cameraSolved = true;
  const spec = await src.solve(ctx, cameraWorld());
  if (spec?.shots) ctx.engine.timeline = ctx.shared.timeline = ctx.timeline = useCamera({ ...spec, shots: spec.shots });
}

export async function finishAssembly(ctx) {
  const { engine, layout, shared, options } = ctx;
  await solveCamera(ctx, null);
  for (const m of engine.modules.slice()) await m.link?.(ctx);
  const look = engine.look;
  look.add(builtinLook(engine, shared));
  look.add(engine.slotLook);
  for (const m of engine.modules) if (m.look) look.add(m.look, m.name);
  const unknown = look.bake({ ...(layout.LOOK || {}), ...LOOK });
  if (unknown.length && !options.modules) console.warn('unknown look parameters:', unknown.join(', '));
  if (options.look) look.set(options.look);
  applyTune(engine, options);
  const tl = options.cameraModule
    ? timeline()
    : (engine.timeline = shared.timeline = ctx.timeline = chaseTimeline(timeline()));
  for (const p of cutProblems(tl)) console.warn('timeline:', p);
  engine.loops = tl.loop;
  engine.shotIndex = (t, free) => (free ? -1 : tl.shotAt(t).index);
  return tl;
}

export function sceneHooks(ctx, tl) {
  const { engine, layout: L, shared } = ctx,
    D = L.DURATION;
  const info = tl.info || {};
  const bounds = info.bounds || L.CAMERA_BOUNDS || BOUNDS;
  const radius = (L.MANTA_DISC_WIDTH || 3.6) / 2;
  const shots = tl.shots.map(({ id, start, end }) => ({ id, start, end }));
  const hasManta = engine.modules.some((m) => m.name === 'manta');
  return {
    timeline: tl,
    camera: tl.camera,
    temporal: engine.modules.some((m) => m.temporal),
    sceneInfo(t = 0) {
      const u = (((t / D) % 1) + 1) % 1;
      const m = hasManta
        ? inChase(u * D)
          ? leadState(u * D)
          : shared.mantaAt
            ? shared.mantaAt(u)
            : L.mantaAt?.(u)
        : null;
      return {
        unitsPerMeter: 1,
        scale: 10,
        bounds,
        floor: L.CHANNEL_FLOOR ?? -15,
        surfaceY: SEA,
        ...(m ? { subject: { position: [...m.position], forward: [...m.forward], radius } } : {}),
        ...info,
        shots,
        stills: tl.stills,
      };
    },
    isValidCamera(cam, t = 0) {
      const p = cam?.position;
      if (!p) return false;
      for (let i = 0; i < 3; i++) if (!(p[i] >= bounds.min[i] && p[i] <= bounds.max[i])) return false;
      const q = [p[0], p[1], p[2]];
      if (shared.monument && shared.monument.sdf(q[0], q[1], q[2]) < 1.0) return false;
      if (shared.reef?.sdf) return shared.reef.sdf(q) > 0.3;
      return !L.macroHeight || q[1] > L.macroHeight(q[0], q[2]) + 0.3;
    },
    debug: { look: engine.look, world: shared, timeline: tl },
  };
}
