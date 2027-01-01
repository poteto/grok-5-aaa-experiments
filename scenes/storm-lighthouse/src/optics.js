import { WORLD } from './core/world.js';
import edit from './teams/camera/edit.js';
import { SEA_DATA as sea } from './core/world.js';
const I = WORLD.impacts;
export const OPTICS = {
  floor: edit.floor ?? 16,
  sunCorridor: 0.5,
  view: WORLD.layout.view,
  crests: I.map((e) => e.t),
  crestSide: I.map((e) => e.side ?? 0),
  plume: I.map((e) => e.plume ?? 1),
  impactOrder: I.map((e, i) => e.order ?? i),
  shore: sea.legacyShore || { h: 0.4, m: 0.3, churn: 0.4 },
  strikes: I.map((e) => [e.pos[0], e.pos[2], e.t]),
  guideAt: I.map((e) => [e.pos[0], e.pos[2], e.t + (e.delay || 0)]),
  guides: I.map((e) => e.guide || [1, 0]),
  cues: I.map((e) => (e.cue ? [e.cue[0], e.cue[2], e.t + (e.cueDt || 0)] : [e.pos[0], e.pos[2], e.t])),
  heroImpacts: I.map((e) => ({ t: e.t, pos: e.pos, h: 25 })),
  lightning: WORLD.light.lightning.map(({ t, ...e }) => ({ ...e, t0: t })),
  sensorHeightMm: edit.sensorHeightMm ?? 24,
  shutter: edit.shutter ?? 1 / 48,
};

export function legacyWindow(t) {
  const W = sea.legacyObservers || [],
    L = WORLD.loop,
    s = ((t % L) + L) % L,
    q = Math.floor(s * 2) / 2;
  for (let i = 0; i < W.length; i++) {
    const d = (((q - W[i].t0) % L) + L) % L;
    if (d < W[i].t1 - W[i].t0) return i < I.length ? { i, d, w: W[i] } : null;
  }
  return null;
}
export const shotOf = (t) => legacyWindow(t)?.i ?? -1;
export { sea as LEGACY_SEA };
