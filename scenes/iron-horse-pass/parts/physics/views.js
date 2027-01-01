//
export async function loadShots() {
  let m;
  try {
    m = await import('../../shots.js');
  } catch {
    return [];
  }
  return (m.SHOTS || []).map((s, i) => {
    const o = { name: s.name, t0: s.t0, t1: s.t1, watch: s.watch };
    try {
      const t = (s.t0 + s.t1) / 2,
        c = m.shotCameraAt ? m.shotCameraAt(i, t) : m.shotCamera(t);
      if (c?.position && c.target) {
        o.eye = Array.from(c.position);
        o.target = Array.from(c.target);
        o.fovY = c.fovY ?? s.fov;
      }
    } catch {}
    return o;
  });
}
