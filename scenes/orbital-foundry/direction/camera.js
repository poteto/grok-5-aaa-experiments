//
//
//
//   import { createFilm } from './camera.js';
//
//
//
//
//
//
//
//
//

export const SENSOR_HEIGHT_MM = 24;
const D2R = Math.PI / 180;
export const fovToFocal = (fovY, h = SENSOR_HEIGHT_MM) => h / 2 / Math.tan((fovY * D2R) / 2);
export const focalToFov = (f, h = SENSOR_HEIGHT_MM) => (2 * Math.atan(h / 2 / f)) / D2R;

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const clamp01 = (x) => Math.min(1, Math.max(0, x));

//
export function cameraEase(kind, u) {
  u = clamp01(u);
  const s = u * u * (3 - 2 * u);
  switch (kind) {
    case 'linear':
      return u;
    case 'in':
      return lerp(u, u * u, 0.8);
    case 'out':
      return lerp(u, 1 - (1 - u) * (1 - u), 0.8);
    case 'stop':
      return s;
    default:
      return lerp(u, s, 0.6);
  }
}

export function basis(position, target, up = [0, 1, 0]) {
  const f = norm(sub(target, position));
  let r = cross(f, up);
  if (len(r) < 1e-6) r = cross(f, Math.abs(f[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  r = norm(r);
  return { forward: f, right: r, up: cross(r, f) };
}

//
function spline(keys, field, u) {
  const n = keys.length;
  if (n === 1 || u <= keys[0].u) return keys[0][field];
  if (u >= keys[n - 1].u) return keys[n - 1][field];
  let i = 0;
  while (i < n - 2 && u > keys[i + 1].u) i++;
  const k1 = keys[i],
    k2 = keys[i + 1],
    h = Math.max(1e-9, k2.u - k1.u),
    s = (u - k1.u) / h;
  const scalar = typeof k1[field] === 'number';
  const g = (k) => (scalar ? [k[field]] : k[field]);
  const p1 = g(k1),
    p2 = g(k2);
  let out;
  if (n === 2) out = p1.map((v, j) => lerp(v, p2[j], s));
  else {
    const k0 = keys[i - 1],
      k3 = keys[i + 2];
    const s2 = s * s,
      s3 = s2 * s;
    out = p1.map((v, j) => {
      const w = p2[j];
      const m1 = k0 ? ((w - g(k0)[j]) / Math.max(1e-9, k2.u - k0.u)) * h : w - v;
      const m2 = k3 ? ((g(k3)[j] - v) / Math.max(1e-9, k3.u - k1.u)) * h : w - v;
      return (2 * s3 - 3 * s2 + 1) * v + (s3 - 2 * s2 + s) * m1 + (-2 * s3 + 3 * s2) * w + (s3 - s2) * m2;
    });
  }
  return scalar ? out[0] : out;
}

export function slerpDir(a, b, t) {
  a = norm(a);
  b = norm(b);
  const d = Math.min(1, Math.max(-1, dot(a, b))),
    th = Math.acos(d);
  if (th < 1e-6) return a;
  const s = Math.sin(th) || 1;
  return norm(add(mul(a, Math.sin((1 - t) * th) / s), mul(b, Math.sin(t * th) / s)));
}

export function aimCamera(c, aspect = 16 / 9) {
  const [ox, oy] = c.frameOffset || [0, 0];
  if (!ox && !oy) return { ...c, frameOffset: [0, 0] };
  const b = basis(c.position, c.target, c.up);
  const ty = Math.tan((c.fovY * D2R) / 2),
    tx = ty * aspect;
  const d = len(sub(c.target, c.position));
  //
  const f = norm(add(b.forward, add(mul(b.right, -ox * tx), mul(b.up, -oy * ty))));
  return { ...c, target: add(c.position, mul(f, d)), up: b.up, frameOffset: [0, 0], subject: c.target };
}

export function createFilm(plan) {
  let t0 = 0;
  const shots = plan.shots.map((s, index) => {
    const cam = s.camera || {};
    const raw = cam.keys || [];
    const keys = raw.map((k, i) => ({
      u: k.u ?? (raw.length > 1 ? i / (raw.length - 1) : 0),
      position: k.position,
      target: k.target,
      fovY: k.fovY ?? (k.focalMm ? focalToFov(k.focalMm) : (cam.fovY ?? (cam.focalMm ? focalToFov(cam.focalMm) : 35))),
      up: norm(k.up || cam.up || [0, 1, 0]),
      frameOffset: k.frameOffset || cam.frameOffset || [0, 0],
    }));
    const shot = { ...s, index, start: t0, end: t0 + s.duration, keys };
    t0 += s.duration;
    return shot;
  });
  const duration = t0;
  const cuts = shots.slice(1).map((s) => s.start);
  const shotIndexAt = (t) => {
    for (let i = 0; i < shots.length - 1; i++) if (t < shots[i].end - 1e-9) return i;
    return shots.length - 1;
  };
  const shotAt = (t) => shots[shotIndexAt(t)];
  const cameraAt = (t) => {
    const tc = Math.min(duration, Math.max(0, t));
    const s = shotAt(tc),
      local = tc - s.start,
      u = clamp01(local / s.duration);
    const e = cameraEase(s.camera?.ease, u);
    const position = spline(s.keys, 'position', e).slice(),
      target = spline(s.keys, 'target', e).slice();
    const fovY = spline(s.keys, 'fovY', e),
      up = norm(spline(s.keys, 'up', e));
    const frameOffset = spline(s.keys, 'frameOffset', e).slice();
    return {
      position,
      target,
      up,
      fovY,
      focalMm: fovToFocal(fovY),
      frameOffset,
      shot: s.index,
      shotId: s.id,
      local,
      u,
    };
  };
  const sunAt = (t) => {
    const tc = Math.min(duration, Math.max(0, t));
    const s = shotAt(tc),
      u = clamp01((tc - s.start) / s.duration),
      sun = s.sun || { dir: [0.5, 0.5, 0.5] };
    let dir = norm(sun.dir);
    if (sun.keys?.length) dir = norm(spline(sun.keys, 'dir', u));
    else if (sun.dirEnd) dir = slerpDir(dir, sun.dirEnd, u);
    let exposure = s.exposure ?? 1;
    if (Array.isArray(s.exposureKeys)) exposure = spline(s.exposureKeys, 'v', u);
    const strength = sun.strength ?? 1;
    return { dir, strength: sun.strengthEnd != null ? lerp(strength, sun.strengthEnd, u) : strength, exposure };
  };
  const cutBetween = (a, b) => cuts.some((c) => c > a + 1e-9 && c <= b + 1e-9) || b < a;
  return { duration, cuts, shots, shotAt, shotIndexAt, cameraAt, sunAt, cutBetween };
}

//
//
export function sunAboveLimb(planet, azimuthDeg, aboveLimbDeg) {
  const d = len(planet.center),
    dip = Math.acos(Math.min(1, planet.radius / d));
  const e = aboveLimbDeg * D2R - dip,
    a = azimuthDeg * D2R;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}
