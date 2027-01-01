import { createTimeline } from './timeline.js';
import * as authored from '../scene/camera.js';

let world = null,
  active = null,
  source = authored;

function build(mod) {
  const spec = typeof mod.createShots === 'function' ? mod.createShots(world) : mod.default(world);
  return createTimeline({
    duration: world.duration,
    loop: spec.loop ?? true,
    shots: spec.shots,
    stills: spec.stills || [],
    info: spec.info || {},
  });
}

export function attachWorld(w) {
  world = w;
  active = null;
  return (t) => (active || (active = build(source))).camera(t);
}
export const timeline = () => active || (active = build(source));
export const cameraSource = () => source;

export function useCamera(modOrTimeline) {
  if (!modOrTimeline) {
    source = authored;
    active = null;
  } else if (modOrTimeline.camera && modOrTimeline.shotAt) active = modOrTimeline;
  else if (modOrTimeline.shots && !modOrTimeline.createShots)
    active = createTimeline({ duration: world.duration, ...modOrTimeline });
  else {
    source = modOrTimeline;
    active = null;
  }
  return timeline();
}
export const cameraWorld = () => world;
