import { createLook } from '../engine/look.js';
import { cutProblems } from '../engine/timeline.js';
import { chaseTimeline } from '../modules/wild-chase/wild-chase-camera.js';
import { leadState, inChase } from '../modules/wild-chase/wild-chase-flight.js';
import { timeline, useCamera, cameraSource, cameraWorld } from '../engine/camera-link.js';
import { LOOK } from './look.js';
import { builtinLook } from './look-params.js';
import * as link8 from '../engine/camera-link.js';
let keep8 = null;

export async function lateCamera(ctx0) {
  const keep = (keep8 = link8.timeline()),
    mods = [...(ctx0.engine?.modules || [])];
  if (!mods.some((m) => m.name === 'manta') && !(ctx0.options?.modules && !ctx0.options.modules.includes('manta')))
    mods.push({ name: 'manta' });
  const engine = Object.create(ctx0.engine || {});
  engine.modules = mods;
  const shared = { ...ctx0.shared },
    options = ctx0.options || {},
    layout = ctx0.layout;
  const ctx = { ...ctx0, engine, shared, options, layout };
  try {
    {
      const tl = options.cameraModule
        ? timeline()
        : (engine.timeline = shared.timeline = ctx.timeline = chaseTimeline(timeline()));
    }
    if (engine.timeline !== keep) link8.useCamera(engine.timeline);
    let tl = link8.timeline();
    if (
      tl === keep &&
      shared.cameraAt &&
      shared.cameraAt !== layout.cameraAt &&
      shared.cameraAt !== ctx0.shared?.cameraAt
    )
      tl = { ...keep, camera: shared.cameraAt };
    return { timeline: tl, mantaAt: shared.mantaAt };
  } finally {
    link8.useCamera(keep);
  }
}
