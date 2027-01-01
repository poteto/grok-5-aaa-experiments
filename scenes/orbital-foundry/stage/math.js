//
//
import * as A from '../lib/api.js';
export {
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  clamp,
  smooth,
  rng,
  keys,
  spline,
  fillet,
  circle,
  superellipse,
  rrect,
  TAU,
} from '../models/core.js';
import { add, sub, mul, madd, dot, cross, len, norm, clamp, mix, perp } from '../models/core.js';

export const mix3 = mix;
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (a, b) => len(sub(a, b));
export const D2R = Math.PI / 180;

export const I4 = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
/*                                           */
export const T = (x, y, z) => {
  if (typeof x !== 'number') [x, y, z] = x;
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
};
export const RX = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
};
export const RY = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
};
export const RZ = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
};
export const SC = (x, y = x, z = x) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
/*                                                                                        */
export const M = (...ms) => ms.filter(Boolean).reduce((a, b) => A.m4mul(a, b), I4());
export const inv = (m) => A.m4inv(m);
export const point = (m, p) => A.m4p(m, p);
export const dir = (m, d) => A.norm(A.m4d(m, d));
/*                                                        */
export const rot = (axis, a, pivot = [0, 0, 0]) => {
  const q = A.qaxis(norm(axis), a);
  return A.m4(sub(pivot, A.qrot(q, pivot)), q);
};
/*                                                                              */
export const place = (position = [0, 0, 0], rotation = [0, 0, 0], scale = 1) =>
  A.m4(position, A.eulerQuat(rotation), scale);
/*                                                                               */
export const aimX = (origin, x, up = [0, 1, 0]) => {
  x = norm(x);
  const y = perp(x, up),
    z = cross(x, y);
  return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...origin, 1]);
};
/*                                                */
export const aimY = (origin, y, hint = [0, 0, 1]) => {
  y = norm(y);
  const z = perp(y, hint),
    x = cross(y, z);
  return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...origin, 1]);
};

/*                                                                                                                       */
export function toMatrix(o) {
  if (o == null) return I4();
  if (o.length === 16) return o instanceof Float32Array ? o : Float32Array.from(o);
  if (o.length === 3) return T(o);
  if (o.matrix) return toMatrix(o.matrix);
  return A.m4(o.position || o.at || [0, 0, 0], o.quat || A.eulerQuat(o.rotation || [0, 0, 0]), o.scale ?? 1);
}

//
/*                                             */
export const ramp = (t, t0, t1) => {
  const u = clamp((t - t0) / Math.max(1e-6, t1 - t0));
  return u * u * u * (u * (u * 6 - 15) + 10);
};
export const ease = (u) => {
  u = clamp(u);
  return u * u * (3 - 2 * u);
};
/*                                         */
export const glide = (t, t0, t1, a, b) => mix(a, b, ramp(t, t0, t1));
