const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const ahead = (cam, max) => {
  const l = gap(cam.position, cam.target) || 1,
    d = Math.min(max, Math.max(0.5, cam.focusDistance || l));
  return cam.position.map((v, k) => v + ((cam.target[k] - v) / l) * d);
};

export function windowGuide(home, sites, cameraAt, duration, off) {
  const shots = new Map();
  for (let t = 0.05; t < duration; t += 0.2) {
    const id = cameraAt(t).shot;
    if (id == null) continue;
    const s = shots.get(id) || [t, t];
    s[1] = t;
    shots.set(id, s);
  }
  const out = new Map(),
    fits = (c, k = 0) => off(c, home.center) + k <= home.radius * 0.85;
  for (const [id, [a, b]] of shots) {
    let mine = (sites || []).filter(
      (s) =>
        Array.isArray(s.center) &&
        !s.hidden &&
        s.inFrame !== false &&
        (s.shot != null ? s.shot === id : s.t0 < b && s.t1 > a),
    );
    if (!mine.length) {
      const c = ahead(cameraAt((a + b) / 2), 5);
      out.set(id, fits(c) ? home : { center: c, radius: home.radius });
      continue;
    }
    if (mine.some((s) => s.hero !== false)) mine = mine.filter((s) => s.hero !== false);
    if (mine.every((s) => fits(s.center, Math.min(s.radius || 0, 1)))) {
      out.set(id, home);
      continue;
    }
    const c = [0, 1, 2].map((k) => mine.reduce((m, s) => m + s.center[k], 0) / mine.length);
    const reach = Math.max(
      ...mine.map((s) => Math.max(off(s.center, c) + (s.radius || 0.8) + 1.5, (s.frameWidth || 0) * 0.6)),
    );
    out.set(id, { center: c, radius: Math.min(Math.max(6, home.radius), Math.max(home.radius, reach)) });
  }
  const paths = new Map(),
    at = (q, cam) => q.shot === cam.shot && gap(q.position, cam.position) < 0.05 && gap(q.target, cam.target) < 0.1;
  const pathOf = (id) => {
    if (!paths.has(id)) {
      const [a, b] = shots.get(id);
      paths.set(
        id,
        Array.from({ length: 257 }, (_, k) =>
          cameraAt(Math.min(duration - 1e-3, Math.max(0, a - 0.2 + ((b - a + 0.4) * k) / 256))),
        ),
      );
    }
    return paths.get(id);
  };
  const on = (cam, t) => {
    if (cam.free || !out.has(cam.shot)) return false;
    const c = cameraAt(t);
    return c.shot === cam.shot && (at(c, cam) || pathOf(c.shot).some((q) => at(q, cam)));
  };
  return (cam, t) => {
    if (on(cam, t)) return out.get(cam.shot);
    const c = ahead(cam, 4);
    return off(c, home.center) < 1.5 ? home : { center: c, radius: home.radius };
  };
}
