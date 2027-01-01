//
//
//
//
//
//
//
//
import { add, sub, mul, madd, dot, cross, len, norm, mix, clamp } from '../models/core.js';
import { moveAt, pose, pace, basis } from '../layers/blocking/rig.js';
import { focalToFov } from '../direction/camera.js';

const D2R = Math.PI / 180;
const fovOf = (k, d) => k.fov ?? k.fovY ?? (k.focalMm || k.mm ? focalToFov(k.focalMm || k.mm) : d);
const isOrbit = (k) =>
  k && !k.position && (k.az != null || k.el != null || k.dist != null || k.at != null || k.h != null);

function rolled(k, deg) {
  if (!deg) return k.up || [0, 1, 0];
  const B = basis(sub(k.target, k.position), k.up || [0, 1, 0]),
    c = Math.cos(deg * D2R),
    s = Math.sin(deg * D2R);
  return add(mul(B.u, c), mul(B.r, s));
}
const fit = (b, fov) => (b.radius / Math.sin((fov * D2R) / 2)) * 0.95;
function orbitOf(k, b, base) {
  const fov = fovOf(k, base?.fov ?? 35);
  return {
    at: k.at || k.target || base?.at || b.center,
    az: k.az ?? base?.az ?? 35,
    el: k.el ?? base?.el ?? 12,
    dist: k.dist ?? (k.h ? k.h / 2 / Math.tan((fov * D2R) / 2) : null) ?? base?.dist ?? fit(b, fov),
    fov,
    off: k.off || base?.off || [0, 0],
    roll: k.roll ?? base?.roll ?? 0,
  };
}
function keyOf(k, b, fov0 = 35, up0) {
  if (isOrbit(k)) return pose(orbitOf(k, b, { fov: fov0 }));
  const o = {
    position: Array.from(k.position),
    target: Array.from(k.target || b.center),
    fovY: fovOf(k, fov0),
    up: Array.from(k.up || up0 || [0, 1, 0]),
  };
  if (k.roll) o.up = rolled(o, k.roll);
  if (k.frameOffset || k.off) o.frameOffset = k.frameOffset || k.off;
  return o;
}
const sample = (n, f) => Array.from({ length: n + 1 }, (_, i) => ({ u: i / n, ...f(i / n) }));

export function cameraKeys(c, duration, b, S) {
  if (c == null) c = { from: { az: 30, el: 12 }, to: { az: 42 } };
  if (typeof c === 'function') {
    const n = clamp(Math.ceil(duration * 6), 12, 90);
    return { ease: 'linear', keys: sample(n, (u) => keyOf(c(u * duration, u, S), b)) };
  }
  if (Array.isArray(c)) c = { keys: c };
  if (typeof c.path === 'function')
    return cameraKeys((t, u) => ({ fov: fovOf(c, 35), ...c.path(t, u) }), duration, b, S);
  if (!c.from && isOrbit(c) && (c.slide || c.rise || c.push)) {
    //
    const o = orbitOf(c, b),
      k = pose(o),
      B = basis(sub(k.target, k.position), k.up),
      R = norm([B.r[0], 0, B.r[2]]);
    return {
      ease: 'linear',
      keys: sample(12, (u) => {
        const s = u - 0.5,
          mv = madd(mul(R, (c.slide || 0) * s), [0, 1, 0], (c.rise || 0) * s);
        const piv = madd(madd(k.position, B.f, o.dist + (c.pivot || 0)), mv, c.track || 0),
          p = madd(add(k.position, mv), B.f, (c.push || 0) * s),
          C = basis(sub(piv, p), B.u);
        return { position: p, target: madd(p, C.f, o.dist), up: C.u, fovY: o.fov };
      }),
    };
  }
  const fov0 = fovOf(c, 35);
  if (c.keys) {
    const K = c.keys,
      keys = K.map((k, i) => ({
        u: k.u ?? (k.t != null ? k.t / duration : K.length > 1 ? i / (K.length - 1) : 0),
        ...keyOf(k, b, fov0, c.up),
      }));
    if (keys.length === 1) keys.push({ ...keys[0], u: 1 });
    return { ease: c.ease || 'linear', keys, ...(c.frameOffset ? { frameOffset: c.frameOffset } : {}) };
  }
  let A0 = c.from || c,
    B0 = c.from
      ? c.to || {}
      : { position: c.to, target: c.targetTo, fov: c.fovTo ?? c.fovYTo, roll: c.rollTo, up: c.upTo };
  if (!c.from && isOrbit(c)) B0 = c.to || {};
  const timing = c.pace ?? c.ease ?? 'linear';
  if (isOrbit(A0)) {
    const from = orbitOf(A0, b, { fov: fov0 }),
      to = orbitOf(B0, b, from);
    return {
      ease: 'linear',
      keys: sample(16, (u) => moveAt({ from, to, pace: timing, paces: c.paces, via: c.via }, u)),
    };
  }
  const a = keyOf(A0, b, fov0, c.up),
    z = keyOf(
      {
        ...A0,
        ...Object.fromEntries(Object.entries(B0).filter(([, v]) => v !== undefined)),
        ...(B0.fovY != null && B0.fov == null ? { fov: B0.fovY } : {}),
      },
      b,
      a.fovY,
      c.up,
    );
  return {
    ease: 'linear',
    keys: sample(12, (u) => {
      const e = pace(timing, u),
        o = {
          position: mix(a.position, z.position, e),
          target: mix(a.target, z.target, e),
          up: norm(mix(a.up, z.up, e)),
          fovY: mix(a.fovY, z.fovY, e),
        };
      if (a.frameOffset || z.frameOffset) o.frameOffset = mix(a.frameOffset || [0, 0], z.frameOffset || [0, 0], e);
      return o;
    }),
  };
}

/*                                          */
export function cameraAt(cam, u) {
  const K = cam.keys;
  let i = 0;
  while (i < K.length - 2 && K[i + 1].u < u) i++;
  const a = K[i],
    z = K[Math.min(i + 1, K.length - 1)],
    e = clamp((u - a.u) / Math.max(1e-9, z.u - a.u));
  return {
    position: mix(a.position, z.position, e),
    target: mix(a.target, z.target, e),
    up: norm(mix(a.up, z.up, e)),
    fovY: mix(a.fovY, z.fovY, e),
  };
}
