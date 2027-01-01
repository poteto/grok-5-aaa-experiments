const r4 = (x) => Math.round(x * 1e4) / 1e4;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clean = (m) => {
  const o = {};
  if (m && typeof m === 'object')
    for (const k in m) {
      const v = m[k] && typeof m[k] === 'object' ? m[k].q : m[k];
      if (isNum(v)) o[k] = Math.max(-1, Math.min(1, v));
    }
  return o;
};

export const snapshot = (q, levels, more = {}) => ({
  q: r4(q),
  levels: Object.fromEntries(
    Object.entries(levels)
      .filter(([, v]) => Math.abs(v) >= 5e-5)
      .map(([k, v]) => [k, r4(v)]),
  ),
  ...more,
});

export function createTrace({ every = 0.05 } = {}) {
  const track = [];
  let s = 0,
    last = -1;
  return {
    push(dt, t, q, levels, cut, shot) {
      if (track.length) s += dt;
      if (!cut && track.length && s - last < every - 1e-6) return;
      last = s;
      track.push({ s: r4(s), t: r4(t), ...snapshot(q, levels), ...(cut && { cut: true, shot }) });
    },
    end(now) {
      return { ...now, track: track.slice() };
    },
  };
}

export function isRecording(x) {
  if (typeof x === 'string') return x === 'levels' || x === 'trace' || /^\s*[[{]/.test(x);
  if (Array.isArray(x)) return true;
  if (!x || typeof x !== 'object') return false;
  if (x.levels || x.track || x.perConsumer || x.free !== undefined) return true;
  if ('k' in x || 'perShot' in x) return false;
  return Object.values(x).some(isNum);
}

export function createReplay(x, o = {}) {
  if (typeof x === 'string') x = JSON.parse(x);
  if (Array.isArray(x)) x = { ...(x[x.length - 1] || {}), track: x };
  const { by, at, scale } = { ...x, ...o };
  const top = clean(x.levels || x.perConsumer || (isNum(x.q) || x.track || x.free !== undefined ? {} : x));
  const q0 = isNum(x.q) ? x.q : 0;
  let track =
    Array.isArray(x.track) && by !== 'hold'
      ? x.track
          .filter((e) => e && (e.levels || e.perConsumer || isNum(e.q)))
          .map((e, i) => ({
            s: e.s ?? i / 20,
            t: e.t ?? e.s ?? 0,
            q: isNum(e.q) ? e.q : q0,
            cut: !!e.cut,
            levels: clean(e.levels || e.perConsumer),
          }))
      : [];
  if (!scale) {
    delete top.resolution;
    for (const e of track) delete e.levels.resolution;
  }
  const a0 = track[0],
    z0 = track[track.length - 1],
    runs = track.length > 1 && z0.s > 0 && Math.abs((z0.t - a0.t) / z0.s - 1) < 0.1;
  const key = by === 't' || (!by && !isNum(at) && runs) ? 't' : 's';
  if (key === 't') track = track.slice().sort((a, b) => a.t - b.t);
  let s = isNum(at) ? at : 0,
    n = 0,
    seg = -1,
    cur = { q: q0, levels: top };
  const find = (v) => {
    let a = 0,
      b = track.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (track[m][key] <= v + 1e-6) a = m;
      else b = m - 1;
    }
    return a;
  };
  const segOf = (i) => {
    while (i > 0 && !track[i].cut) i--;
    return i;
  };
  return {
    free: x.free !== false,
    whole: !!(x.levels || x.perConsumer || track.length) && !x.partial,
    get now() {
      return cur;
    },
    get length() {
      return track.length ? track[track.length - 1].s : 0;
    },
    seek(v) {
      s = +v || 0;
      n = Math.max(0, Math.round(+v || 0));
    },
    step(t, dt, first) {
      if (!track.length) return false;
      let i,
        j,
        u = 0;
      if (by === 'frame') {
        i = j = Math.min(track.length - 1, n);
        n++;
      } else {
        if (key === 's' && !first && !isNum(at)) s += dt;
        const v = key === 't' ? t : s;
        i = find(v);
        j = Math.min(track.length - 1, i + 1);
        const a = track[i],
          b = track[j];
        if (b.cut || j === i) j = i;
        else u = Math.max(0, Math.min(1, (v - a[key]) / (b[key] - a[key] || 1)));
      }
      const a = track[i],
        b = track[j],
        levels = {};
      for (const k of new Set([...Object.keys(a.levels), ...Object.keys(b.levels)])) {
        const x = a.levels[k] ?? 0;
        levels[k] = x + ((b.levels[k] ?? 0) - x) * u;
      }
      cur = { q: a.q + (b.q - a.q) * u, levels };
      const g = segOf(i),
        cut = seg >= 0 && g !== seg;
      seg = g;
      return cut;
    },
  };
}
