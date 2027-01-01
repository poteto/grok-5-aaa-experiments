const r3 = (v) => Math.round(v * 1000) / 1000 || 0;

export const SCALES = [
  [0, 1, 1],
  [-0.25, 0.65 / 0.7, 0.945],
  [-0.5, 0.6 / 0.7, 0.885],
  [-0.75, 0.55 / 0.7, 0.845],
  [-1, 0.5 / 0.7, 0.805],
];

function resolution(E, saved) {
  const B = E.budget;
  if (!B?.cfg || B.fixed || !B.enabled || !(B.cfg.scale > 0) || typeof E.resize !== 'function') return null;
  const T = SCALES.map((s, i) => [s[0], s[1], saved?.[i] > 0.3 && saved[i] <= 1 ? saved[i] : s[2]]);
  const s0 = B.cfg.scale;
  let want = s0,
    now = s0;
  const at = (q) => {
    let b = T[0];
    for (const s of T) if (Math.abs(s[0] - q) < Math.abs(b[0] - q)) b = s;
    return b;
  };
  return {
    name: 'resolution',
    kind: 'resolution',
    min: -1,
    max: 0,
    steps: T.slice(1).map((s) => s[0]),
    scale: (q) => at(q)[2],
    cost: T.map((s) => [s[0], r3((s[2] - 1) * 14.5)]).reverse(),
    apply(q) {
      want = q >= 0 ? s0 : r3(s0 * at(q)[1]);
    },
    flush() {
      if (want === now || B.fixed || !E.outW) return false;
      now = want;
      B.cfg.scale = now;
      const w = E.outW,
        h = E.outH;
      B.toggling = true;
      E.outW = 0;
      try {
        E.resize(w, h, 1);
      } finally {
        B.toggling = false;
      }
      return true;
    },
    scaleNow: () => now,
    release() {
      want = s0;
    },
  };
}

const HELD = ['trimFog', 'trimWeather', 'trimSurge', 'trimFarField'];
export function savings(E) {
  const T = E.trimBudget;
  if (!T || !Array.isArray(T.consumers) || !T.consumers.length) return [];
  const got = [];
  if (typeof T.register === 'function')
    T.register(
      {
        add: (c) => {
          got.push(c);
          return c;
        },
      },
      { max: 0, keep: HELD },
    );
  else
    for (const c of T.consumers)
      if (c && typeof c.apply === 'function' && !HELD.includes(c.name))
        got.push({ ...c, max: 0, apply: (q) => c.apply(q) });
  return got
    .filter((c) => c && typeof c.apply === 'function')
    .map((c) => ({
      ...c,
      src: T.find?.(c.name) || c,
      max: 0,
      apply(q) {
        c.apply(Math.min(0, q));
      },
      release() {
        c.apply(0);
      },
    }));
}

export function levers(E, ctrl, cfg) {
  if (cfg === false || E.off?.has('geofxLevers')) return [];
  const out = [],
    skip = Array.isArray(cfg?.skip) ? cfg.skip : [];
  for (const f of [resolution]) {
    try {
      const c = f(E, cfg?.scales);
      if (c && !skip.includes(c.name)) out.push(c);
      else c?.release();
    } catch (e) {
      console.warn('[geofx-control] lever skipped:', e?.message || e);
    }
  }
  return out;
}

export const READS = [
  [10, 7.8],
  [14.0, 11.6],
  [14.8, 12.6],
  [15.5, 13.6],
  [16.1, 14.7],
  [16.5, 15.7],
  [16.9, 16.9],
];
export function queued(ms, T = READS) {
  if (ms >= T[T.length - 1][0]) return ms;
  if (ms <= T[0][0]) return Math.max(0.5, ms - (T[0][0] - T[0][1]));
  for (let i = 1; i < T.length; i++)
    if (ms <= T[i][0]) {
      const a = T[i - 1],
        b = T[i];
      return a[1] + ((b[1] - a[1]) * (ms - a[0])) / (b[0] - a[0]);
    }
  return ms;
}
