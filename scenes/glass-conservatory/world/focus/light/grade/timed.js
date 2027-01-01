export const NEUTRAL = { ev: 0, contrast: 1, sat: 1, warm: 0, high: 0, low: 0, pivot: 0, band: 0 };
const KEYS = Object.keys(NEUTRAL);

export function timedAt(list, t, out = {}) {
  for (const k of KEYS) out[k] = NEUTRAL[k];
  for (const e of list || []) {
    if (t < e.at) break;
    let u = e.fade > 0 ? Math.min(1, (t - e.at) / e.fade) : 1;
    u = u * u * (3 - 2 * u);
    for (const k of KEYS) out[k] += ((e[k] ?? NEUTRAL[k]) - out[k]) * u;
  }
  return out;
}

export const gradesOf = (list) =>
  (list || [])
    .filter((e) => e.at > 0)
    .map((e) => ({ at: e.at, ...(e.fade > 0 ? { fade: e.fade } : {}), name: e.name }));
