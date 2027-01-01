import { loadTrack } from './timeline.js';

export function decode(u8) {
  const tr = loadTrack(u8),
    { win, times, info } = tr.meta,
    N = win.n * win.n;
  const get = (t, id) => tr.sample(t, id, new Float32Array(N));
  const frames = times.map((t) => ({ h: get(t, 'offset'), c: get(t, 'compaction'), l: get(t, 'loose') }));
  const events = tr.events.map((e) => ({ ...e, p: Array.from(e.p), v: Array.from(e.v) })),
    byId = new Map();
  for (const e of events)
    if (e.body) {
      e.P = new Float32Array(e.n * 7);
      e.hz = tr.fps;
      e.t1 = tr.start + e.f0 / tr.fps;
      byId.set(e.id, e);
    }
  for (let f = 0; f < tr.frames && byId.size; f++) {
    const p = tr.particles(tr.start + f / tr.fps, 'clumps');
    if (!p) break;
    for (let i = 0; i < p.count; i++) {
      const e = byId.get(p.ids[i]);
      if (!e) continue;
      const j = f - e.f0;
      if (j >= 0 && j < e.n) e.P.set(p.data.subarray(i * 7, i * 7 + 7), j * 7);
    }
  }
  return { win, times, info, frames, events, track: tr };
}
