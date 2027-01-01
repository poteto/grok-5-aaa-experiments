export const LOOP = 24;
const TAU = Math.PI * 2,
  G = 9.81;
const WIND_A = Math.atan2(0.34, 0.94);

const BASE = [
  [3, 0.0, 3.0, 0.85, 1.5],
  [2, -0.22, 3.3, 0.8, 1.4],
  [3, 0.14, 2.4, 0.9, 1.3],
  [2, 0.3, 2.7, 0.8, 1.5],
  [2, -0.04, 2.4, 0.9, 1.3],
  [3, 0.42, 1.3, 0.95, 1.2],
  [3, -0.3, 1.5, 1.0, 1.2],
  [4, -0.4, 1.0, 1.0, 0.9],
  [4, 0.36, 0.9, 1.0, 0.9],
  [5, -0.12, 0.75, 1.05, 0.8],
  [5, 0.7, 0.6, 1.05, 0.7],
  [5, -0.62, 0.55, 1.05, 0.8],
  [6, 0.2, 0.5, 1.1, 0.8],
  [6, -0.3, 0.45, 1.1, 0.7],
  [7, 0.45, 0.36, 1.1, 0.8],
  [7, -0.05, 0.34, 1.1, 0.7],
];

export const HERO = { x: -20, z: 18, t: 6.0 };

export const SITES = [
  [4, 33, 1.0, -1.6],
  [-6, 26, 6.0, 3.4],
  [-2, 29, 11.0, 8.4],
];

export async function stagedSites(world) {
  if (!world?.height) return SITES;
  try {
    const { stagedSwell } = await import('../surf/staging.js');
    const none = [];
    const st = stagedSwell(world, none);
    if (st === none || st.length % 2) return SITES;
    const out = [];
    for (let i = 0; i < st.length; i += 2) {
      const [x, z, t, h] = st[i],
        lo = st[i + 1];
      if (h <= 0 || lo[3] >= 0) return SITES;
      const r = Math.hypot(x - 20, z + 5) || 1;
      out.push([x, z, t + 0.3, t - Math.min(2.6, (t - lo[2] + LOOP) % LOOP), (x - 20) / r, (z + 5) / r]);
    }
    return out.length ? out : SITES;
  } catch {
    return SITES;
  }
}

export const SWELL = BASE.map(([n, da, a, chop, span], i) => {
  const w = (TAU * n) / LOOP,
    k = (w * w) / G,
    ang = WIND_A + da;
  const dx = Math.cos(ang),
    dz = Math.sin(ang);
  const focus = i === 0 ? 0 : i < 6 ? [0, 0.9, -0.7, 1.6, 1.1, -1.3][i] : (i * 2.39996) % TAU;
  const phase = (w * HERO.t - k * (dx * HERO.x + dz * HERO.z) + focus + TAU * 8) % TAU;
  const eAng = ang + 1.25 * (i % 2 ? 1 : -1) + 0.3 * Math.sin(i * 1.7);
  const ek = k / (span * 2.6);
  const ew = (TAU / LOOP) * (i % 3 === 2 ? 0 : 1);
  const ex = Math.cos(eAng),
    ez = Math.sin(eAng);
  const ephase =
    i < 6 ? (ew * HERO.t - ek * (ex * HERO.x + ez * HERO.z) + focus * 0.5 + TAU * 8) % TAU : (i * 1.3247) % TAU;
  return { dx, dz, k, w, a, q: chop * (i < 9 ? 1.2 : 1.4), ex, ez, ek, ew, phase, ephase };
});
