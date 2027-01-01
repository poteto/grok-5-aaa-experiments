const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const FILM_SHOCKS = [
  { name: 'van', t: 1.5, g: 0.05, len: 0.6, f: 9 },
  { name: 'joint', t: 11.5, g: 0.1, len: 0.5, f: 8 },
  { name: 'approach', t: 12.6, g: 0.06, len: 2.6, f: 14 },
  { name: 'crossing', t: 23.3, g: 0.9, len: 0.6, f: 12 },
];
export const filmRate = (t) => 1 - 0.8 * ss(22.5, 22.8, t) + 0.8 * ss(25, 26.5, t);
export function makeFxClock(src, duration = 35) {
  src = src || {};
  const D = src.duration || duration;
  let phys = src.physTime || src.phys || src.mechTime || src.toPhys || src.time;
  let speed = src.speed || src.rate || src.timeScale;
  if (typeof phys !== 'function') phys = null;
  if (typeof speed !== 'function') speed = null;
  if (!phys) {
    const r = speed || (D >= 27 ? filmRate : () => 1),
      n = Math.ceil(D * 240),
      h = D / n,
      T = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
      const a = i * h;
      T[i + 1] = T[i] + (h / 6) * (r(a) + 4 * r(a + h / 2) + r(a + h));
    }
    phys = (t) => {
      if (t <= 0) return 0;
      if (t >= D) return T[n];
      const x = t / h,
        i = Math.floor(x);
      return T[i] + (T[i + 1] - T[i]) * (x - i);
    };
    speed = r;
  }
  const bind = (f) => f.bind(src);
  const P = bind(phys),
    S = speed
      ? bind(speed)
      : (t) => (P(Math.min(D, t + 0.01)) - P(Math.max(0, t - 0.01))) / (Math.min(D, t + 0.01) - Math.max(0, t - 0.01));
  const shocks = (src.shocks || (D >= 27 ? FILM_SHOCKS : [])).map((s) => ({
    ...s,
    g: s.g ?? (s.a ?? s.strength ?? 1) * 0.1,
    len: s.len ?? 0.6,
    p: P(s.t),
  }));
  const L = P(D);
  let loop = src.loopTime || src.clockTime,
    LD = src.loopDuration;
  if (typeof loop === 'function') {
    loop = bind(loop);
    LD = LD || loop(D) || D;
  } else {
    loop = P;
    LD = L;
  }
  return {
    duration: D,
    physDuration: L,
    loopDuration: LD,
    shocks,
    phys: P,
    speed: S,
    loop,
    omega: (hz) => (2 * Math.PI * Math.max(1, Math.round(hz * LD))) / LD,
    shake(p) {
      let e = 0;
      for (const s of shocks) {
        const u = p - s.p;
        if (u < 0 || u > s.len + 3) continue;
        e += Math.min(1, Math.sqrt(s.g)) * ss(0, 0.04, u) * Math.exp(-Math.max(0, u - s.len * 0.5) / 0.45);
      }
      return e;
    },
  };
}
