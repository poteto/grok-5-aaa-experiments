import { cameraAt, SHOTS } from '../../camera.js';
import { WL } from './read.js';

const nrm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
function view(c) {
  const e = c.position,
    f = nrm([c.target[0] - e[0], c.target[1] - e[1], c.target[2] - e[2]]),
    r = nrm([-f[2], 0, f[0]]);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
    tv = Math.tan(c.fovY / 2);
  return (x, z) => {
    const a = x - e[0],
      b = WL - e[1],
      d = z - e[2],
      zz = f[0] * a + f[1] * b + f[2] * d;
    if (zz < 0.3) return 0;
    const sx = (r[0] * a + r[2] * d) / zz / tv / 1.78,
      sy = (u[0] * a + u[1] * b + u[2] * d) / zz / tv;
    return Math.abs(sx) < 1 && Math.abs(sy) < 1.02 ? Math.min(2, 4 / (zz * tv)) : 0;
  };
}
export function eyes() {
  const out = [];
  for (const s of SHOTS) {
    if (!(s.t1 > s.t0)) continue;
    const V = [0.15, 0.5, 0.85].map((k) => cameraAt(s.t0 + (s.t1 - s.t0) * k));
    const vs = V.map(view);
    out.push({ name: s.name, e: V[1].position.slice(), sees: (x, z) => (vs[0](x, z) + vs[1](x, z) + vs[2](x, z)) / 3 });
  }
  return out;
}
