import { cameraAt, SHOTS } from '../../../camera.js';
import * as W from '../../../layout.js';
export {
  Mesh,
  grid,
  tube,
  X,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
  packInst,
} from '../../../gen/kit.js';
export {
  clamp,
  mix,
  ss,
  hash,
  noise,
  fbm,
  prof,
  frames,
  spline,
  resample,
  TAU,
  GOLD,
  UP,
} from '../../../gen/plants-flora.js';

export const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

export const editable = (p) => {
  const g = p?.geometry;
  return (
    !!g &&
    p.mat === 'leaf' &&
    !p.material &&
    !p.far &&
    !p.rig &&
    !p.skin &&
    !p.bind &&
    !p.records &&
    !p.dynamic &&
    !g.skin &&
    !!g.index &&
    Object.keys(CH).every((k) => g[k])
  );
};

export const xfP = (M, o, x, y, z) => [
  M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3],
  M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7],
  M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11],
];
export const xfD = (M, o, x, y, z) => [
  M[o] * x + M[o + 1] * y + M[o + 2] * z,
  M[o + 4] * x + M[o + 5] * y + M[o + 6] * z,
  M[o + 8] * x + M[o + 9] * y + M[o + 10] * z,
];
export const seedOf = (x, y, z) =>
  (Math.imul(Math.round(x * 997), 73856093) ^
    Math.imul(Math.round(y * 991), 19349663) ^
    Math.imul(Math.round(z * 983), 83492791)) >>>
  0;

export function views(per = 3) {
  const out = [];
  for (const s of SHOTS)
    for (let i = 0; i < per; i++) {
      const t = s.t0 + (s.t1 - s.t0) * (per === 1 ? 0.5 : 0.1 + (0.8 * i) / (per - 1)),
        c = cameraAt(t);
      let f = [0, 1, 2].map((k) => c.target[k] - c.position[k]);
      const l = Math.hypot(...f);
      f = f.map((x) => x / l);
      let r = [-f[2], 0, f[0]];
      const m = Math.hypot(...r) || 1;
      r = r.map((x) => x / m);
      out.push({
        shot: s.name,
        t,
        e: c.position,
        f,
        r,
        u: [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
        tv: Math.tan(c.fovY / 2),
      });
    }
  return out;
}

export function seen(V, x, y, z, size = 1, pad = 0.1) {
  let best = 0;
  for (const v of V) {
    const dx = x - v.e[0],
      dy = y - v.e[1],
      dz = z - v.e[2],
      d = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
    if (d < 0.2) continue;
    const k = size / (2 * d * v.tv);
    if (k <= best) continue;
    const sx = (dx * v.r[0] + dy * v.r[1] + dz * v.r[2]) / ((d * v.tv * 16) / 9),
      sy = (dx * v.u[0] + dy * v.u[1] + dz * v.u[2]) / (d * v.tv);
    if (Math.abs(sx) < 1 + pad + k && Math.abs(sy) < 1 + pad + k) best = k;
  }
  return best;
}

export const EVENTS = (W.SITES || []).filter(
  (s) => s.center && s.t0 != null && !s.hidden && (s.kind === 'perch' || s.kind === 'event' || s.act || s.owned),
);
export function nearEvent(x, y, z, pad = 0.3) {
  for (const s of EVENTS) {
    const c = s.center,
      r = Math.min(s.radius || 0.5, 1) + pad;
    if (Math.hypot(x - c[0], y - c[1], z - c[2]) < r) return true;
    if (s.eye) {
      const a = s.eye,
        d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
        t = Math.max(
          0,
          Math.min(
            1,
            ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2),
          ),
        );
      if (Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) < 0.25 + pad) return true;
    }
  }
  return false;
}
