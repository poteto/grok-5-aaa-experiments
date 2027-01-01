const TABLE = [
  [6, 4.6],
  [9.7, 6.9],
  [11.7, 8.4],
  [15.1, 11.7],
  [15.75, 12.8],
  [16.35, 14.4],
  [16.6, 15.8],
  [17.2, 17.2],
];

export function queued(raw, T = TABLE) {
  if (raw <= T[0][0]) return (raw * T[0][1]) / T[0][0];
  for (let i = 1; i < T.length; i++)
    if (raw <= T[i][0]) {
      const a = T[i - 1],
        b = T[i];
      return a[1] + ((b[1] - a[1]) * (raw - a[0])) / (b[0] - a[0]);
    }
  return raw;
}

export function estimator(o = {}) {
  const T = o.table || TABLE,
    trust = o.trust ?? 0.25,
    slack = o.slack ?? 1.5;
  let k = 1,
    k0 = 1,
    avg = 0,
    n = 0,
    deep = 0,
    iv = 16.7,
    pace = 16.7,
    owed = 0,
    held = 0;
  return {
    set k(v) {
      if (v > 0 && isFinite(v)) k = k0 = v;
    },
    get k() {
      return k;
    },
    follow(v) {
      if (!(v > 0)) return;
      const d = Math.abs(v / k0 - 1);
      const to = d > 0.12 ? v : d < 0.06 ? k0 : k;
      k += (to - k) * 0.02;
    },
    cut() {
      avg = 0;
      n = 0;
      deep = 0;
      pace = 16.7;
      owed = 0;
      held = 0;
    },
    read(m, raw, planned) {
      if (m.frameMs > 0 && m.frameMs < 200) {
        iv += (m.frameMs - iv) * 0.05;
        pace += (m.frameMs - pace) * 0.08;
        owed = Math.max(0, Math.min(60, owed * 0.9 + m.frameMs - 16.7));
      }
      if (m.missed && pace < 17.4 && owed < 14 && !(raw > 16)) m.missed = false;
      deep += ((m.inFlight >= 2 ? 1 : 0) - deep) * 0.1;
      const step = Math.min(50, Math.max(0, m.frameMs || 16.7)) / 1000;
      if (deep > 0.5 || (m.saturated && iv > 17.5) || raw > 17.4) held = Math.min(1, held + step);
      else if (m.gpuMs != null) held = Math.max(0, held - step);
      if (m.gpuMs == null || !(raw > 0)) return m.gpuMs;
      const over = deep > 0.5 || (m.saturated && iv > 17.5) || raw > 17.4,
        full = over && held >= 0.3;
      const est = queued(raw, T);
      if (full) return Math.max(est, raw);
      if (over) {
        m.missed = false;
        m.saturated = false;
        if (m.inFlight > 1) m.inFlight = 1;
        return planned == null ? (n ? avg : Math.min(est, 15.5)) : Math.max(1, planned * k);
      }
      avg = n++ ? avg + (est - avg) * 0.08 : est;
      if (planned == null) return avg;
      const want = planned * k;
      const d = avg - want,
        far = Math.max(0, Math.abs(d) - slack);
      const w = Math.min(1, trust + far / (d > 0 ? 1.5 : 3));
      return Math.max(1, want + d * w * (n > 20 ? 1 : n / 20));
    },
  };
}
