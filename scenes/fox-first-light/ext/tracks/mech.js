import { clamp, noiseTile } from './util.js';

export const MECH = {
  sigma0: 700,
  xi: 5,
  L0: 0.15,
  hetero: 0.9,
  area: 0.0022,
  mass: 5.5,
  alpha: 0.14,
  kick: 0.1,
  k: 1000,
  d1: 1.0,
};

export function makeMech(seed, over = {}, stances = []) {
  const M = { ...MECH, ...over },
    N = noiseTile(seed * 19 + 5),
    N2 = noiseTile(seed * 19 + 6);
  const bw = M.mass * 9.81;
  const raw = (q) => 0.5 * q.load + 0.6 * (q.meanLoad || q.load);
  const byLeg = new Map(),
    all = [];
  for (const q of stances || []) {
    if (!q || !(q.load > 0) || !isFinite(q.t0)) continue;
    const k = String(q.leg);
    if (!byLeg.has(k)) byLeg.set(k, []);
    byLeg.get(k).push(q);
    all.push(raw(q));
  }
  all.sort((a, b) => a - b);
  const norm = all.length > 4 && M.norm ? clamp(M.norm / all[all.length >> 1], 0.25, 4) : 1;
  const load = (s) => {
    let best = null,
      bd = 0.2;
    if (!s.pre)
      for (const q of byLeg.get(String(s.leg)) || []) {
        const d = Math.abs(q.t0 - s.t0);
        if (d < bd && Math.hypot(q.x - s.x, q.z - s.z) < 0.1) {
          bd = d;
          best = q;
        }
      }
    if (best) return clamp(raw(best) * norm, 10, M.norm ? 60 : 80);
    return bw * (s.front ? 0.3 : 0.27) * (1.6 + 0.2 * clamp(s.speed || 1, 0, 4));
  };
  const press = (s, jitter = 0) => {
    const het = (N(s.x, s.z, 2.5) - 0.5) * 3 + jitter;
    const sig0 = M.sigma0 * Math.exp(M.hetero * het),
      L0 = M.L0 * (0.8 + 0.4 * N2(s.x, s.z, 1.8));
    const F = load(s),
      sig = F / (M.area * (s.front ? 1.08 : 0.92));
    const eps = Math.max(0.05, Math.log(sig / sig0) / M.xi);
    return { F, sig, sig0, eps, sink: L0 * (1 - Math.exp(-eps)), soft: clamp(0.5 - het * 0.4, 0, 1) };
  };
  const alpha = (fast) => M.alpha + M.kick * fast;
  const plunge = (v0) => {
    let z = 0,
      v = v0;
    const dt = 0.0005;
    for (let i = 0; i < 2000 && v > 0; i++) {
      v += (9.81 - (M.k * z) / M.mass - (v * v) / M.d1) * dt;
      z += Math.max(v, 0) * dt;
    }
    return z;
  };
  return { M, press, alpha, plunge };
}
