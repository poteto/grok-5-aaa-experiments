import { CUP } from './drive.js';

const LADLE = (() => {
  const r = 0.056,
    dep = 0.033,
    top = CUP[1] + 0.018,
    bot = top - dep,
    Rs = (r * r + dep * dep) / (2 * dep);
  return { r, dep, top, bot, Rs, cy: bot + Rs, wall: 0.0018 };
})();
const Z0 = 0.06,
  Z1 = CUP[2] - LADLE.r + 0.004;

export function ladleGuard(l, c) {
  const { r, top, Rs, cy, wall } = LADLE,
    th = 0.0015;
  let hit = false;
  if (l[2] > Z0 && l[2] < Z1 + 0.004) {
    const u = Math.min(1, (l[2] - Z0) / (Z1 - Z0)),
      sy = (top + 0.002) * u + 0.006 * Math.sin(u * Math.PI),
      sr = 0.0065 + 0.004 * Math.max(0, (u - 0.8) / 0.2) ** 2 + th,
      ex = l[0],
      ey = l[1] - sy;
    if (ex * ex + ey * ey < sr * sr) {
      let dx = c[0],
        dy = c[1] - sy,
        d = Math.hypot(dx, dy);
      if (d < 1e-4) {
        dx = 0;
        dy = -1;
        d = 1;
      }
      dx /= d;
      dy /= d;
      const a = ex * dx + ey * dy,
        p = ex * ex + ey * ey - a * a,
        k = Math.sqrt(Math.max(0, sr * sr - p)) - a;
      l[0] += dx * k;
      l[1] += dy * k;
      hit = true;
    }
  }
  const qx = l[0] - CUP[0],
    qy = l[1] - cy,
    qz = l[2] - CUP[2];
  if (l[1] < top + th && Math.hypot(qx, qz) < r + wall + th) {
    const d = Math.hypot(qx, qy, qz) || 1e-6,
      R = Rs + wall + th;
    if (d < R && d > Rs - 0.02) {
      const k = R / d;
      l[0] = CUP[0] + qx * k;
      l[1] = cy + qy * k;
      l[2] = CUP[2] + qz * k;
      hit = true;
    }
  }
  return hit;
}
