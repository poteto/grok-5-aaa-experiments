export const GROUPS = { close: ['s2', 's8'], macro: ['s4', 's6'], tight: ['s1', 's3', 's5', 's7', 's9'] };
const NONE = { close: 0, macro: 0, tight: 0 };
export const SHARES = {
  metal: {
    source: 3.0e6,
    drawn: 250e3,
    ms: NONE,
    shots: { s2: 0.5, s5: 0.8, s8: 0.3, s4: 2.2, s6: 2.2, s7: 1.4 },
    data: 15,
    code: 200,
    gpu: 120,
    load: 2.0,
    tau: 0.75,
  },
  act: {
    source: 4.0e6,
    drawn: 200e3,
    ms: NONE,
    shots: { s2: 2.5, s5: 2.0, s8: 2.5 },
    data: 15,
    code: 200,
    gpu: 120,
    load: 2.0,
    tau: 1.0,
  },
  lod: { source: 1.0e6, drawn: 100e3, ms: NONE, data: 5, code: 400, gpu: 40, load: 0.6, tau: 1.0 },
};
export const SHOT_TAU = {};
export function msFor(team, shot) {
  const s = SHARES[team];
  if (!s) return 0;
  if (s.shots && s.shots[shot] !== undefined) return s.shots[shot];
  const g = Object.keys(GROUPS).find((k) => GROUPS[k].includes(shot));
  return g ? s.ms[g] : 0;
}
export function tauFor(cfg, asset, shot) {
  const share = SHARES[asset.team] || { tau: 1 };
  const own = asset.tau ?? (asset.subject ? 0.75 : share.tau);
  const h = shot ? setFor(cfg, asset, shot) : undefined,
    k = shot && ((h !== undefined ? h : cfg.solved !== false ? solvedFor(asset, shot) : undefined) ?? SHOT_TAU[shot]);
  return cfg.tau * own * ((typeof k === 'number' && k) || 1) * (cfg.scale || 1);
}
export const SOLVED = {};
export const SETTINGS = { look: {}, fit: null, on: false, one: false, given: {}, manual: null };
export function useSetting(fit) {
  for (const k in SOLVED) delete SOLVED[k];
  if (SETTINGS.one) {
    SETTINGS.on = true;
    SETTINGS.manual = SETTINGS.given.tau || null;
    Object.assign(SOLVED, SETTINGS.look || {});
    return;
  }
  SETTINGS.on = !!(fit && SETTINGS.fit);
  SETTINGS.manual = (SETTINGS.on ? SETTINGS.given.fit : SETTINGS.given.tau) || null;
  Object.assign(SOLVED, (SETTINGS.on ? SETTINGS.fit : SETTINGS.look) || {});
}
function pickFor(s, asset) {
  if (s == null || typeof s !== 'object') return s;
  if (asset.id && s[asset.id] !== undefined) return s[asset.id];
  return s[asset.team] ?? s['*'];
}
export const solvedFor = (asset, shot) => pickFor(SOLVED[shot], asset);
export function plainShots(shots) {
  for (const k in shots || {}) {
    const s = shots[k];
    if (s && typeof s === 'object' && !Object.hasOwn(s, 'valueOf'))
      Object.defineProperty(s, 'valueOf', { value: () => (typeof s['*'] === 'number' && s['*']) || 1 });
  }
  return shots;
}
export const setFor = (cfg, asset, shot) => pickFor(cfg.shots[shot], asset);
export function fitScale(count, limit, most = 64) {
  if (!(limit > 0)) return 1;
  let n = count(1);
  if (n <= limit) return 1;
  let lo = 1,
    hi = 1;
  while (n > limit && hi < most) {
    lo = hi;
    hi = Math.min(most, hi * Math.min(4, Math.max(1.25, Math.sqrt(n / limit))));
    n = count(hi);
  }
  if (n > limit) return hi;
  for (let i = 0; i < 5; i++) {
    const m = Math.sqrt(lo * hi);
    if (count(m) <= limit) hi = m;
    else lo = m;
  }
  return hi;
}
