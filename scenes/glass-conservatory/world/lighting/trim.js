export const TRIM = {};

export function setupTrim(r, shots, sites) {
  r.trims = shots.map((s) => {
    const T = s && TRIM[s.name];
    if (!T) return null;
    const site = (sites || []).find((q) => (s.sites || []).includes(q.id));
    const at = site?.show?.center || site?.center || s.q0;
    return { ev: T.ev ?? 1, a: [T.lift || 0, T.key || 0, T.solid || 1, T.reach || 1], b: [at[0], at[1], at[2], 1] };
  });
}

export const trimFor = (r, cam, t) => {
  const T = r.trims && cam && r.trims[cam.shot];
  return T && (!r.meter || r.meter.authored(cam, t)) ? T : null;
};
