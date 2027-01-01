//
const r9 = (x) => Math.round(x * 1e9) / 1e9;

export function timeline({ at, from, len, extDuration, extCuts = [], intCuts = [] }) {
  const duration = r9(extDuration + len),
    end = r9(at + len),
    tail = at < extDuration;
  const inner = intCuts.filter((c) => c > from + 1e-9 && c < from + len - 1e-9);
  const innerJ = inner.map((c) => r9(at + (c - from)));
  const later = extCuts.filter((c) => c > at + 1e-9 && c < extDuration);
  const laterJ = later.map((c) => r9(c + len));
  const cuts = [...extCuts.filter((c) => c < at - 1e-9), at, ...innerJ, ...(tail ? [end] : []), ...laterJ].filter(
    (c) => c > 0 && c < duration,
  );
  // Keep a time that sits on a joined cut on the same side of the host's own cut.
  const snap = (t, local, J, L) => {
    for (let i = 0; i < J.length; i++) {
      if (Math.abs(t - J[i]) > 1e-6) continue;
      if (t >= J[i]) return Math.max(local, L[i]);
      if (local >= L[i]) return L[i] - 1e-9;
    }
    return local;
  };
  const clamp = (t) => Math.min(duration, Math.max(0, +t || 0));
  /** 0 exterior before, 1 interior, 2 exterior after */
  const seg = (t) => (t < at ? 0 : t < end || !tail ? 1 : 2);
  const local = (t) => {
    const s = seg(t);
    if (s === 0) return t;
    if (s === 1) return Math.min(from + len, snap(t, from + (t - at), innerJ, inner));
    return Math.min(extDuration, Math.max(at, snap(t, t - len, laterJ, later)));
  };
  const fromExt = (t) => (t >= at ? r9(t + len) : t);
  const fromInt = (t) => r9(at + (t - from));
  /** shots: [{id, start, duration}] in host time -> joined list */
  const shots = (ext, int) => {
    const out = [];
    const clip = (list, a, b, map, pre) => {
      for (const s of list) {
        const x = Math.max(a, s.start),
          y = Math.min(b, s.start + s.duration);
        if (y - x > 1e-6) out.push({ id: pre + s.id, start: r9(map(x)), duration: r9(y - x) });
      }
    };
    clip(ext, 0, at, (x) => x, '');
    clip(int, from, from + len, fromInt, 'in-');
    clip(ext, at, extDuration, (x) => x + len, '');
    return out;
  };
  return { at, from, len, extDuration, duration, end, tail, cuts, clamp, seg, local, fromExt, fromInt, shots };
}

export function shotsOf(m) {
  if (Array.isArray(m.shots) && m.shots.length)
    return m.shots.map((s, i) => {
      const start = +(s.start ?? s.t0 ?? s.from ?? 0),
        e = s.end ?? s.t1 ?? s.to ?? start + s.duration;
      return { id: String(s.id ?? s.name ?? 'shot' + (i + 1)), start, duration: e - start };
    });
  const e = [0, ...(m.cuts || []), m.duration];
  return e.slice(1).map((b, i) => ({ id: 'shot' + (i + 1), start: e[i], duration: b - e[i] }));
}
