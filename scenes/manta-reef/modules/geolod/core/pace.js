const PERIOD = 1000 / 60;

const MAP = [
  [4, 3.6],
  [9.8, 8.9],
  [12.4, 10.6],
  [13.8, 12.4],
  [14.8, 14.2],
  [16.3, 16.2],
  [20, 20],
];
export function fromReading(r) {
  if (r <= MAP[0][0]) return r * 0.9;
  for (let i = 1; i < MAP.length; i++)
    if (r <= MAP[i][0]) {
      const a = MAP[i - 1],
        b = MAP[i];
      return a[1] + ((b[1] - a[1]) * (r - a[0])) / (b[0] - a[0]);
    }
  return r;
}

export function createPace(device) {
  const queue = device.queue;
  let k0 = 1,
    k = 1,
    infl = 0,
    iv = PERIOD,
    raw = 0,
    early = 0,
    n = 0,
    over = 0,
    gen = 0,
    began = 0,
    calm = 0,
    hit = 0,
    easy = 0,
    rest = 0,
    rose = 0,
    deep = 0;
  const hist = [];
  const api = {
    get k() {
      return k;
    },
    get k0() {
      return k0;
    },
    ms: 0,
    behind: false,
    get seen() {
      return raw ? fromReading(raw) : 0;
    },
    setK(v) {
      k0 = k = v > 0 ? v : 1;
      easy = 0;
    },
    onEase: null,
    begin() {
      began = performance.now();
    },
    end() {
      const s = performance.now(),
        g = gen;
      queue.onSubmittedWorkDone().then(
        () => {
          if (g === gen) early += ((began < s ? 1 : 0) - early) * 0.08;
        },
        () => {},
      );
    },
    flush() {
      gen++;
      infl = 0;
      iv = PERIOD;
      raw = 0;
      early = 0;
      n = 0;
      over = 0;
      hist.length = 0;
      rest = 0;
      rose = 0;
      deep = 0;
      api.behind = false;
    },
    read(f, reading, expect, dt) {
      n++;
      infl += ((f.inFlight || 0) - infl) * 0.1;
      const gap = f.frameMs > 0 && f.frameMs < 250 ? f.frameMs : PERIOD;
      iv += (Math.min(gap, 40) - iv) * 0.05;
      if (reading > 0 && f.gpuMs != null) raw = raw ? raw + (reading - raw) * 0.15 : reading;
      const behind = n > 45 && ((iv > PERIOD * 1.05 && infl > 1.5) || infl > 3);
      over = behind ? Math.min(0.6, over + dt) : Math.max(0, over - dt * 2);
      api.behind = over > 0.4;
      if (!(expect > 0)) {
        if (f.gpuMs == null) return f;
        let g = fromReading(raw || reading);
        if (api.behind) g = Math.max(g, iv, PERIOD + 0.5);
        api.ms = g;
        return { ...f, gpuMs: g };
      }
      hist.push(expect);
      if (hist.length > 12) hist.shift();
      const e = hist[0];
      rest -= dt;
      deep = api.behind ? Math.max(deep, infl) : 0;
      if (api.behind) {
        const want = Math.min(k0 * 2, Math.max(iv, PERIOD + 0.3) / e);
        if (behind && want > k && rest <= 0 && infl > deep - 0.5) {
          const hard = iv > PERIOD * 1.15;
          const up = Math.min((want - k) * Math.min(1, dt * 3), dt * (hard ? 0.8 : 0.4));
          k += up;
          rose += up;
          if (rose > (hard ? 0.3 : 0.12)) {
            rose = 0;
            rest = 0.8;
          }
        }
        calm = 0;
        hit = k;
      } else if (n > 40 && raw) {
        const seen = fromReading(raw);
        easy = k0 > 1.08 && k <= k0 + 0.01 && infl < 2 && seen < e * k0 * 0.8 ? easy + dt : Math.max(0, easy - dt);
        if (easy > 3) {
          k0 = k = Math.max(1, Math.min(k0, (seen + 1) / e));
          easy = 0;
          api.onEase?.(k0);
        }
        if (seen < e * k * 0.85 && k > k0)
          k = Math.max(k0, Math.min(k, (raw - 1) / e), k + (seen / e - k) * Math.min(1, dt));
        else if (k > k0 && infl < 1.4 && iv < PERIOD * 1.02) {
          calm += dt;
          const fl = Math.max(k0, Math.min(k, (raw - 1) / e));
          if (calm > 1) k = Math.max(fl, k - dt * Math.max(0.02, (hit - k0) * 0.15));
        }
      }
      const g = hist[Math.max(0, hist.length - 7)] * k;
      api.ms = g;
      if (n <= 60 && !api.behind)
        return {
          ...f,
          gpuMs: g,
          saturated: false,
          missed: false,
          frameMs: Math.min(f.frameMs || PERIOD, PERIOD),
          inFlight: Math.min(f.inFlight || 0, 1.5),
        };
      return { ...f, gpuMs: g, saturated: api.behind };
    },
  };
  return api;
}
