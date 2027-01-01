import { SHOTS } from '../../shots.js';
import { OPENINGS, SUN_DIR } from '../../plan/light.js';
import { FRAME, RING } from '../../gen/arch-frame-plan.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};

function camera(e, q, mm) {
  const f = norm(sub(q, e)),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f),
    k = mm / 18;
  return (p) => {
    const d = sub(p, e),
      z = dot(d, f);
    return z < 0.5 ? null : [(dot(d, r) / z) * k, (dot(d, u) / z) * k, k / z];
  };
}

let VIEWS = null;
function views() {
  if (VIEWS) return VIEWS;
  VIEWS = [];
  for (const s of SHOTS) {
    if (!s.p0 || !s.q0 || s.p0[2] < -9.5 || (s.name !== 'clearing' && s.name !== 'doorway')) continue;
    for (const [e, q] of [
      [s.p0, s.q0],
      [s.p1 || s.p0, s.q1 || s.q0],
    ]) {
      const P = camera(e, q, s.mm || 24),
        keep = [];
      for (const c of FRAME.columns)
        for (let y = 1.6; y < RING.y; y += 0.25) {
          const a = P([c[0], y, c[1]]);
          if (a) keep.push([a[0], a[1], 0.12 * a[2]]);
        }
      for (const o of OPENINGS)
        if (o.shot === s.name && o.role === 'key' && o.at)
          for (let t = 0.5; t < 6; t += 0.3) {
            const a = P(o.at.map((v, i) => v + SUN_DIR[i] * t));
            if (a) keep.push([a[0], a[1], 0.45 * Math.min(o.w, o.h) * a[2]]);
          }
      VIEWS.push({ P, keep });
    }
  }
  return VIEWS;
}

export function clearInView(x, y, z, r = 0.4) {
  for (const c of FRAME.columns) if (Math.hypot(c[0] - x, c[1] - z) < 0.9) return false;
  for (const { P, keep } of views()) {
    const a = P([x, y, z]);
    if (!a || Math.abs(a[0]) > 1.1 || Math.abs(a[1]) > 0.7) continue;
    const R = r * a[2];
    for (const b of keep) if (Math.hypot(a[0] - b[0], a[1] - b[1]) < R + b[2]) return false;
  }
  return true;
}
