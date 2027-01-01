import { warmStill, installStill, refusal } from './cache.js';

export function warm(engine, r) {
  warmStill(engine, r);
}

export async function install(engine, r, S, { cameraAt, duration, hub }) {
  const A = await installStill(
    engine,
    r,
    cameraAt,
    duration,
    engine.dense?.stillOver || {},
    () => !!hub.opening || (!!hub.onPath && !!engine.dense?.still?.(hub.shot)),
  );
  if (!A) {
    S.note = refusal() || 'nothing kept';
    S.installed = S.on = false;
    return;
  }
  S.cache = A;
  S.mb = Math.round(A.bytes / 1e6);
  A.on = S.on;
  S.apply = (on) => {
    A.on = !!on;
    if (!on) {
      A.live = false;
      S.note = 'switched off';
    }
  };
  A.frame = (a) => {
    S.active = a.live;
    if (a.live) S.frames++;
    S.note = a.why;
  };
}
