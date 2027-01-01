import { makeCache, TILE } from './sim.js';
import { fxEvents } from './events.js';
import { LAYERS } from './tracks/index.js';
export const TRACKS = { layers: ['trail', 'crater'] };
export function trackLayers(O) {
  const L = O.tracks ?? TRACKS.layers;
  return []
    .concat(L)
    .map((n) => LAYERS[n])
    .filter(Boolean);
}

export function applyLayers(cache, layers, { W, fox, seed, sink, knobs, args }) {
  const ev = fxEvents(W, args.t1),
    events = Object.assign(Object.create(ev), { owned: ev.linked && !!args.params?.link });
  const ctx = {
    fox,
    contacts: ev.contacts,
    events,
    height: args.height,
    impact: args.impact || ev.impacts[0] || null,
    t0: args.t0,
    t1: args.t1,
    seed,
    sink,
    makeCache,
    TILE,
    params: knobs || {},
  };
  for (const L of layers) {
    try {
      cache = (L.applyTracks || L.apply).call(L, cache, ctx, knobs) || cache;
    } catch (e) {
      console.warn('snow track layer failed', e?.stack || e);
    }
  }
  return cache;
}
