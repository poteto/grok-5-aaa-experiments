const WIDE = { lo: 0.6, hi: 2.2, own0: 0.3, own1: 1.3, alpha: 0.35, gamma: 0.85, floor: 0.4, sharp: 0.8, ztol: 0.04 };

export function keepCrisp(r, k = 1) {
  const S = r.post?.engTrack;
  if (!S || S.draft || S.all) return false;
  S.draft = true;
  const own = { ...S.K },
    wide = { ...own, ...WIDE };
  wide.alpha = 0.16 + (WIDE.alpha - 0.16) * k;
  wide.gamma = 1.3 + (WIDE.gamma - 1.3) * k;
  S.all = true;
  r.frameHooks.push((cam, t) => {
    let ev = false;
    for (const a of S.acts) {
      if (t < a.start - 0.5 || t > a.end + 0.5) continue;
      const f = [0, 1, 2].map((i) => cam.target[i] - cam.position[i]),
        fl = Math.hypot(...f) || 1;
      const v = [0, 1, 2].map((i) => a.focus.center[i] - cam.position[i]),
        l = Math.hypot(...v) || 1;
      if (l > 8) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (v[0] * f[0] + v[1] * f[1] + v[2] * f[2]) / (l * fl))));
      if (ang < (cam.fovY || 1) * 0.9 + Math.atan((a.focus.radius || 0.6) / l)) {
        ev = true;
        break;
      }
    }
    S.K = ev ? own : wide;
  });
  return true;
}
