//
//
export const BEATS = {
  wide: [
    { t: 0, dur: 5, who: 'A', what: 'cruise' },
    { t: 0, dur: 1.2, who: 'C', what: 'lean out' },
    { t: 1.2, dur: 2.1, who: 'C', what: 'hook bag' },
    { t: 2.0, dur: 0.7, who: 'B', what: 'bolt kick' },
  ],
  lock: [
    { t: 0, dur: 1.15, who: 'C', what: 'gather', w: 0.8 },
    { t: 1.15, dur: 1.0, who: 'C', what: 'haul across', w: 1.3 },
    { t: 2.15, dur: 1.3, who: 'C', what: 'press', w: 2 },
    { t: 3.45, dur: 1.55, who: 'C', what: 'ease off', w: 0.8 },
  ],
  work: [
    { t: 0, dur: 0.6, who: 'A', what: 'wind-up', w: 0.8 },
    { t: 0.6, dur: 0.5, who: 'A', what: 'shove', w: 1.5 },
    { t: 1.1, dur: 1.2, who: 'A', what: 'glide', w: 1.5 },
    { t: 2.3, dur: 0.2, who: 'A', what: 'catch', w: 2 },
    { t: 2.3, dur: 1.3, who: 'A', what: 'swing', w: 1.5 },
    { t: 3.6, dur: 1.4, who: 'A', what: 'settle', w: 0.8 },
  ],
  close: [
    { t: 0, dur: 0.4, who: 'B', what: 'seat the driver', w: 0.8 },
    { t: 0.4, dur: 1.2, who: 'B', what: 'drive bolt', w: 1.3 },
    { t: 1.75, dur: 0.8, who: 'B', what: 'stow tool', w: 1 },
    { t: 2.85, dur: 1.15, who: 'B', what: 'take handles', w: 1.5 },
  ],
  'work-2': [
    { t: 0, dur: 1.0, who: 'B', what: 'draw', w: 0.8 },
    { t: 1.0, dur: 0.68, who: 'B', what: 'drive', w: 1.3 },
    { t: 1.68, dur: 0.32, who: 'A', what: 'transfer', w: 2 },
    { t: 2.0, dur: 1.2, who: 'A', what: 'absorb', w: 1.5 },
    { t: 3.2, dur: 2.8, who: 'A', what: 'sets off toward the hatch', w: 0.7 },
  ],
};
export const HANDOFF = { t0: 1.68, t1: 2.0, from: 'B', to: 'A' };

const num = (...v) => v.find((x) => typeof x === 'number' && isFinite(x));
/*                                                                                                   */
export function eventsOf(ev, shot, dur = 5, fallback = true) {
  let list = [];
  if (Array.isArray(ev)) list = ev;
  else if (ev && typeof ev === 'object')
    list = Object.entries(ev).map(([what, v]) =>
      typeof v === 'number' ? { what, t: v } : Array.isArray(v) ? { what, t: v[0], t1: v[1] } : { what, ...v },
    );
  const out = [];
  for (const e of list) {
    if (!e || typeof e !== 'object') continue;
    const t = num(e.t, e.t0, e.start, e.at, e.time);
    if (t == null) continue;
    const t1 = num(e.t1, e.end, e.stop),
      d = num(e.dur, e.duration, e.len, e.seconds, t1 != null ? t1 - t : undefined) ?? 1;
    out.push({
      ...e,
      t,
      dur: Math.max(0.1, Math.min(d, dur - t)),
      who: e.who || e.id || e.actor || 'A',
      what: String(e.what || e.name || e.kind || e.label || 'beat'),
    });
  }
  return out.length || !fallback
    ? out.sort((a, b) => a.t - b.t)
    : (BEATS[shot] || []).map((b) => ({ ...b, target: true }));
}

/*                                */
export function weightAt(shot, crew, t) {
  const h = crew?.handoff,
    h0 = num(h?.t0, h?.t, h?.release, h?.start);
  if (shot === 'work-2' && h0 != null) return 0.7 + 1.3 * Math.exp(-(((t - h0 - 0.3) / 1.0) ** 2));
  const own = (crew?.events || []).filter((e) => !e.target);
  if (own.length)
    return own.reduce(
      (w, e) =>
        t >= e.t - 0.15 && t <= e.t + e.dur + 0.15
          ? Math.max(
              w,
              /catch|transfer|grab|hand ?off|receiv/i.test(e.what)
                ? 2
                : /shove|push|glide|coast|swing|pivot|stop|launch|drive/i.test(e.what)
                  ? 1.5
                  : 0.9,
            )
          : w,
      0.7,
    );
  return (BEATS[shot] || []).reduce(
    (w, b) => (t >= b.t - 0.15 && t <= b.t + b.dur + 0.15 ? Math.max(w, b.w || 1) : w),
    0.7,
  );
}
