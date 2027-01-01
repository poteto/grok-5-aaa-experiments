import { P, POSE_N, V } from './kit/core.js';
const ss = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export function ease(perf, plant, list) {
  const N = V.norm(plant.perches[0].normal);
  for (const a of perf.actors) {
    const T = a.track;
    for (let i = 0; i < perf.frames; i++) {
      const t = i / perf.fps,
        o = i * POSE_N;
      let lift = 0,
        share = 0;
      for (const w of list) {
        const e = perf.events?.[w.on];
        if (e == null) continue;
        const k = 1 - ss((Math.abs(t - e - w.at) - w.hold) / w.ramp);
        lift += k * (w.lift || 0);
        share += k * (w.tilt || 0);
      }
      if (!lift && !share) continue;
      for (let c = 0; c < 3; c++) T[o + P.pos + c] += N[c] * lift;
      const f = V.norm([T[o + 3], T[o + 4], T[o + 5]]),
        pitch = Math.asin(Math.min(1, Math.max(-1, V.dot(f, N))));
      const x = Math.max(0, pitch + 0.1),
        tilt = share * (x < 0.3 ? (x * x) / 0.6 : x - 0.15);
      if (tilt > 0) {
        const r = V.norm(V.cross(f, [T[o + 6], T[o + 7], T[o + 8]])),
          u = V.cross(r, f),
          c = Math.cos(tilt),
          s = Math.sin(tilt);
        for (let k = 0; k < 3; k++) {
          T[o + 3 + k] = f[k] * c - u[k] * s;
          T[o + 6 + k] = u[k] * c + f[k] * s;
        }
      }
    }
  }
  return perf;
}
