export function createTimeline({ duration, shots, loop = true, stills = [], info = {} }) {
  if (!Array.isArray(shots) || !shots.length) throw new Error('timeline needs at least one shot');
  const eps = 1e-6;
  const list = shots.map((s, i) => ({
    id: String(s.id ?? `shot${i}`),
    start: Number(s.start),
    end: Number(s.end),
    at: s.at,
    cut: s.cut !== false,
    index: i,
  }));
  list.forEach((s, i) => {
    const prev = i ? list[i - 1].end : 0;
    if (typeof s.at !== 'function') throw new Error(`shot ${s.id} has no at(localT, t)`);
    if (!(Math.abs(s.start - prev) < eps) || !(s.end > s.start))
      throw new Error(`shot ${s.id} (${s.start}-${s.end} s) must start at ${prev} s and have length`);
  });
  if (!(Math.abs(list[list.length - 1].end - duration) < 1e-3))
    throw new Error(`shots end at ${list[list.length - 1].end} s, duration is ${duration} s`);
  const n = list.length;
  const shotAt = (t) => {
    if (n === 1) return list[0];
    let u = t;
    if (u >= duration || u < 0) u = ((u % duration) + duration) % duration;
    for (let i = 1; i < n; i++) if (u < list[i].start - 1e-9) return list[i - 1];
    return list[n - 1];
  };
  const cuts = list
    .slice(1)
    .filter((s) => s.cut)
    .map((s) => s.start);
  const camera =
    n === 1
      ? (t) => list[0].at(t - list[0].start, t)
      : (t) => {
          const s = shotAt(t);
          const u = t >= duration || t < 0 ? ((t % duration) + duration) % duration : t;
          return s.at(Math.max(0, u - s.start), u);
        };
  const cameraNear = (t, offset) => {
    if (n === 1 && loop) return camera((((t + offset) % duration) + duration) % duration);
    const s = shotAt(t);
    const u = Math.min(Math.max(t + offset, s.start), s.end - 1e-6);
    return s.at(u - s.start, u);
  };
  return { duration, loop, shots: list, cuts, stills, info, shotAt, camera, cameraNear };
}

export function cutProblems(tl) {
  const out = [],
    max = Math.max(0, Math.min(30, Math.floor(tl.duration / 3 + 1e-9) - 1));
  if (tl.cuts.length > max) out.push(`${tl.cuts.length} cuts; at most ${max} allowed`);
  const e = [0, ...tl.cuts, tl.duration];
  if (tl.cuts.length)
    for (let i = 1; i < e.length; i++)
      if (e[i] - e[i - 1] < 1.5 - 1e-9) out.push(`shot ${e[i - 1]}-${e[i]} s is under 1.5 s`);
  return out;
}
