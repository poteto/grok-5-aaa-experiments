export function sampleViews(cameraAt, duration, step = 0.5) {
  const out = [];
  for (let t = 0.05; t < duration; t += step) out.push(viewOf(cameraAt(t), t));
  return out;
}
export function viewOf(c, t = c.t ?? 0, aspect = 16 / 9) {
  const e = c.position || c.eye,
    a = c.target || c.at;
  let f = [a[0] - e[0], a[1] - e[1], a[2] - e[2]];
  const l = Math.hypot(...f) || 1;
  f = f.map((v) => v / l);
  let r = [-f[2], 0, f[0]];
  const m = Math.hypot(r[0], r[2]) || 1;
  r = [r[0] / m, 0, r[2] / m];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return {
    t,
    shot: c.shot ?? 0,
    eye: [...e],
    fwd: f,
    right: r,
    up: u,
    fovY: c.fovY || c.fov,
    tanY: Math.tan((c.fovY || c.fov) / 2),
    aspect,
  };
}

export function footprint(views, o = {}) {
  const H = o.height || 1080,
    mg = 1 + (o.margin ?? 0.15),
    R = o.radius || 0;
  const V = views.filter((v) => !o.shots || o.shots.includes(v.shot));
  return (x, y, z) => {
    let best = Infinity;
    for (const v of V) {
      const dx = x - v.eye[0],
        dy = y - v.eye[1],
        dz = z - v.eye[2];
      const d = dx * v.fwd[0] + dy * v.fwd[1] + dz * v.fwd[2];
      if (d < -R) continue;
      const k = (2 * Math.max(d, 0.02) * v.tanY) / H;
      if (k >= best) continue;
      const h = d * v.tanY * mg + R;
      if (
        Math.abs(dx * v.right[0] + dz * v.right[2]) > h * v.aspect ||
        Math.abs(dx * v.up[0] + dy * v.up[1] + dz * v.up[2]) > h
      )
        continue;
      best = k;
    }
    return best;
  };
}
