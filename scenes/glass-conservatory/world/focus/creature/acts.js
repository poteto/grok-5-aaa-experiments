import { HERO, POSE_N } from './kit/core.js';
import { grow, perform } from './kit/pick.js';
import { dress } from './dress.js';
import { ease } from './ease.js';

function plain(v) {
  if (typeof v === 'function') return undefined;
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  if (Array.isArray(v)) return v.map(plain);
  const o = {};
  for (const k in v) {
    const q = plain(v[k]);
    if (q !== undefined) o[k] = q;
  }
  return o;
}
async function visit(o) {
  const S = o.stage,
    act = { ...HERO, ...S.act },
    seed = S.seed || 1,
    t0 = performance.now();
  const plant = await grow(seed, { height: act.height, sun: act.sun, eye: act.eye, detail: 1, ...(S.grow || {}) });
  if (S.damp) for (const b of plant.bones) if (b.kind === 'stem') b.damp = S.damp;
  const t1 = performance.now(),
    perf = await perform(act, plant, seed),
    t2 = performance.now();
  if (S.ease) ease(perf, plant, S.ease);
  const start = o.start || 0,
    dur = perf.duration,
    fps = 30,
    n = Math.round(dur * fps) + 1,
    pose = new Float32Array(n * 24),
    T = perf.actors[0].track;
  for (let f = 0; f < n; f++) {
    const k = Math.min(perf.frames - 1, Math.round((f / fps) * perf.fps)) * POSE_N,
      x = T[k],
      y = T[k + 1],
      z = T[k + 2];
    pose.set(
      [1, 0, 0, S.c * x + S.s * z, 0, 1, 0, y, 0, 0, 1, -S.s * x + S.c * z, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
      f * 24,
    );
  }
  let parts = [];
  if (S.dress)
    try {
      parts = await dress(o.built, S, { seed: o.seed, ...S.dress });
    } catch (e) {
      console.warn('dressing skipped: ' + e);
    }
  const timing = {};
  for (const k in perf.events || {}) if (typeof perf.events[k] === 'number') timing[k] = start + perf.events[k];
  const { perches, ...rest } = plant;
  const data = {
    name: perf.interaction?.name || 'butterfly visit',
    kind: 'event',
    start,
    end: start + dur,
    fps,
    n,
    bones: 2,
    pose,
    drops: new Float32Array(0),
    dIdx: new Int32Array(n + 1),
    peak: 0,
    spray: new Float32Array(0),
    impacts: [],
    leaves: [],
    anchors: [],
    nodes: [],
    focus: { center: S.o, radius: 0.4 },
    view: o.view || { eye: [S.o[0], S.o[1] + 0.5, S.o[2] + 1.5], at: S.o, fov: 0.35 },
    timing,
    metrics: {
      contactTime: 0,
      growMs: Math.round(t1 - t0),
      simMs: Math.round(t2 - t1),
      bones: plant.bones.length,
      tris: plant.geometry.index.length / 3,
      ...(plain(perf.metrics) || {}),
    },
    crt: {
      S,
      plant: { ...plain(rest), perches: perches.map(({ patch, nectar, ...q }) => plain(q)) },
      perf: plain(perf),
    },
  };
  return { name: data.name, data, parts };
}
export const ACTS = { 'crt-visit': visit };
