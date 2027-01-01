import * as CAM from '../camera.js';
import { EDIT, SHOT_LIST, shotIndex } from '../core/edit.js';
import { TEAMS } from '../core/teams.js';
import { WORLD } from '../core/world.js';

export async function filmCameras(engine, step = 0.25) {
  const S = engine.services || {};
  const impacts =
    (engine.impactsPublished && S.impacts) || (S.impacts !== engine.defaultImpacts && S.impacts) || S.impacts;
  const rig = CAM;
  const sampler = TEAMS.surge?.sample || (EDIT.rig === 'legacy' ? null : TEAMS.camera?.sample);
  const sensor = EDIT.sensorHeightMm ?? 24,
    out = [];
  for (const sh of SHOT_LIST) {
    const len = sh.t1 - sh.t0,
      n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k <= n; k++) {
      const t = Math.min(sh.t0 + (len * k) / n, sh.t1 - 1e-3);
      let c;
      if (sampler) {
        c = { ...sampler(sh, t, { impacts, world: WORLD, services: S, shot: sh }) };
        c.fovY ??= 2 * Math.atan(sensor / 2 / (c.focalMm || 24));
        if (c.fovY > Math.PI) c.fovY *= Math.PI / 180;
      } else c = rig.authoredCamera(t, impacts);
      out.push({
        t,
        shot: shotIndex(t),
        shotId: sh.id,
        position: [...c.position],
        target: [...c.target],
        up: [...(c.up || [0, 1, 0])],
        fovY: c.fovY,
      });
    }
  }
  return out;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function makeViewFn(cams, { aspect = 16 / 9, height = 1080, margin = 1.08 } = {}) {
  const V = cams.map((c) => {
    const f = norm(sub(c.target, c.position)),
      r = norm(cross(f, c.up || [0, 1, 0])),
      u = cross(r, f),
      e = c.position;
    const ty = Math.tan(c.fovY / 2),
      tx = ty * aspect,
      P = [];
    const plane = (n) => {
      n = norm(n);
      P.push(n[0], n[1], n[2], -dot(n, e));
    };
    for (const s of [1, -1]) {
      plane([0, 1, 2].map((k) => f[k] * tx * margin + s * r[k]));
      plane([0, 1, 2].map((k) => f[k] * ty * margin + s * u[k]));
    }
    plane(f);
    return { e, f, P: Float64Array.from(P), k: (2 * ty) / height, shot: c.shot };
  });
  return function view(lo, hi) {
    if (!V.length) return { seen: true, footprint: 0.05, dist: 100, shots: [] };
    let fp = Infinity,
      dist = Infinity;
    const shots = [];
    for (const v of V) {
      const P = v.P;
      let inside = true;
      for (let i = 0; i < 20; i += 4) {
        const a = P[i],
          b = P[i + 1],
          c = P[i + 2];
        if (a * (a > 0 ? hi[0] : lo[0]) + b * (b > 0 ? hi[1] : lo[1]) + c * (c > 0 ? hi[2] : lo[2]) + P[i + 3] < 0) {
          inside = false;
          break;
        }
      }
      if (!inside) continue;
      const e = v.e,
        f = v.f;
      const dx = Math.max(lo[0] - e[0], 0, e[0] - hi[0]),
        dy = Math.max(lo[1] - e[1], 0, e[1] - hi[1]),
        dz = Math.max(lo[2] - e[2], 0, e[2] - hi[2]);
      const z = Math.max(
        0.05,
        ((f[0] > 0 ? lo[0] : hi[0]) - e[0]) * f[0] +
          ((f[1] > 0 ? lo[1] : hi[1]) - e[1]) * f[1] +
          ((f[2] > 0 ? lo[2] : hi[2]) - e[2]) * f[2],
      );
      const d = Math.hypot(dx, dy, dz);
      const q = Math.max(z, d * 0.7) * v.k;
      if (q < fp) fp = q;
      if (d < dist) dist = d;
      if (shots[shots.length - 1] !== v.shot && !shots.includes(v.shot)) shots.push(v.shot);
    }
    return { seen: fp < Infinity, footprint: fp, dist, shots };
  };
}
