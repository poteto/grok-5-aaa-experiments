export const DURATION = 35;
export const GROUND = 0.8;
export const SHOCKS = [
  {
    name: 'van',
    t: 1.5,
    g: 0.08,
    len: 0.8,
    f: 12,
    dir: [0.3, 1, -0.3],
    lowG: 0.06,
    lowF: 2.2,
    lowLen: 1.8,
    lowDir: [0.1, 1, 0.1],
    maxD: 2.2,
    weight: 0.5,
  },
  {
    name: 'joint',
    t: 11.5,
    g: 0.1,
    len: 0.5,
    f: 14,
    dir: [0.35, 1, -0.3],
    lowG: 0.004,
    lowF: 3,
    lowLen: 1,
    maxD: 0.35,
    weight: 0.65,
  },
  {
    name: 'approach',
    t: 12.6,
    g: 0.13,
    len: 2.6,
    f: 13,
    dir: [0.2, 1, -0.15],
    lowG: 0.004,
    lowF: 3,
    lowLen: 2.4,
    maxD: 0.4,
    weight: 0.2,
  },
  {
    name: 'crossing',
    t: 23.3,
    g: 0.36,
    len: 0.6,
    f: 10,
    dir: [0.9, 0.2, -0.45],
    jolt: 0.5,
    lowG: 0.012,
    lowF: 2.8,
    lowLen: 0.6,
    maxD: 1.1,
    weight: 1.0,
  },
];
const sm = (a, b, x) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const SLOW = 0.8,
  IN0 = 22.5,
  IN1 = 22.8,
  OUT0 = 25,
  OUT1 = 26.5;
const ri = (a, b, t) => {
  if (t <= a) return 0;
  if (t >= b) return (b - a) / 2 + t - b;
  const u = (t - a) / (b - a);
  return (b - a) * u * u * u * (1 - u / 2);
};
const lost = (t) => SLOW * (ri(IN0, IN1, t) - ri(OUT0, OUT1, t)),
  LOST = lost(DURATION);
export const timeScale = (t) => 1 - SLOW * sm(IN0, IN1, t) + SLOW * sm(OUT0, OUT1, t);
export const physTime = (t) => t - lost(t);
export function filmTime(p) {
  if (p <= IN0) return p;
  if (p >= OUT1 - LOST) return p + LOST;
  let a = IN0,
    b = OUT1;
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    if (physTime(m) < p) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
export const CLOCK = {
  duration: DURATION,
  physDuration: DURATION - LOST,
  rate: timeScale,
  phys: physTime,
  film: filmTime,
};
export const loopTime = (t) => (physTime(t) * DURATION) / (DURATION - LOST);
export const CTX_CLOCK = {
  ...CLOCK,
  physTime,
  filmTime,
  speed: timeScale,
  timeScale,
  loopTime,
  loopDuration: DURATION,
  shocks: SHOCKS,
};
