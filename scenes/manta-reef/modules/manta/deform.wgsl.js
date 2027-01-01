import { BEND } from './bend.js';
import { U_EXT, FLESH_WGSL } from './flesh.js';

export const U_HEAD = 12;
export const U_X = U_HEAD + 4 * BEND.n + BEND.tailN;
export const U_SIZE = U_X + U_EXT;
export const mantaUStruct = (group) => `
struct MantaU {
  model: mat4x4f,
  body: vec4f,   //
  cephL: vec4f,  //
  cephR: vec4f,  //
  pad: array<vec4f, ${U_HEAD - 7}>,
  wing: array<vec4f, ${4 * BEND.n}>,   //
  tail: array<vec4f, ${BEND.tailN}>,   //
  ext: array<vec4f, ${U_EXT}>,   //
};
@group(${group}) @binding(0) var<uniform> mu: MantaU;
`;

export const BODY_WGSL = `
const PI_: f32 = 3.14159265;
fn rotX(v: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
fn bodyRot(v: vec3f) -> vec3f { return rotX(v, mu.body.y); }
fn bodyPos(p: vec3f) -> vec3f {
  let q = rotX(vec3f(p.x + mu.body.z * p.z * p.z, p.y, p.z), mu.body.y);
  return q + vec3f(0.0, mu.body.x, 0.0);
}
fn tailPos(p: vec3f, s: f32) -> vec3f {
  let f = clamp(s, 0.0, 1.0) * ${(BEND.tailN - 1).toFixed(1)};
  let i = min(i32(f), ${BEND.tailN - 2});
  return bodyPos(p + mix(mu.tail[i].xyz, mu.tail[i + 1].xyz, f - f32(i)));
}
`;

export const DEFORM_WGSL =
  BODY_WGSL +
  FLESH_WGSL +
  `
struct Def { p: vec3f, n: vec3f, tx: vec3f, tz: vec3f };

fn bodyLevel(p: vec3f, n: vec3f) -> Def {
  var d: Def; d.p = bodyPos(p); d.n = bodyRot(n); d.tx = vec3f(1.0, 0.0, 0.0); d.tz = vec3f(0.0, 0.0, 1.0); return d;
}

fn wingAt(ax: f32, side: f32) -> array<vec4f, 2> {
  let f = clamp((ax - ${BEND.x0.toFixed(3)}) / ${((BEND.x1 - BEND.x0) / (BEND.n - 1)).toFixed(6)}, 0.0, ${(BEND.n - 1).toFixed(1)});
  let i = min(i32(f), ${BEND.n - 2}); let t = f - f32(i);
  let k = select(${2 * BEND.n}, 0, side >= 0.0) + 2 * i;
  return array<vec4f, 2>(mix(mu.wing[k], mu.wing[k + 2], t), mix(mu.wing[k + 1], mu.wing[k + 3], t));
}

//
//
fn wingMap(A: array<vec4f, 2>, p: vec3f, side: f32) -> vec3f {
  let cs = A[0].zw;
  let dz = p.z - A[1].z; let r = min(dz, 0.0);
  let c = inverseSqrt(1.0 + A[1].x * A[1].x); let s = A[1].x * c;
  let y = p.y + A[1].w * r * r;
  let h = dz * s + y * c;
  let zz = (dz - 0.6 * A[1].w * A[1].w * r * r * r) * c - y * s;
  return vec3f((A[0].x - cs.y * h) * side, A[0].y + cs.x * h, A[1].z + zz + A[1].y);
}

//
fn deformSurface(p: vec3f, n: vec3f) -> Def {
  let ax = abs(p.x); let side = select(-1.0, 1.0, p.x >= 0.0);
  let fl = fleshLift(p);
  let r = vec3f(p.x, p.y + fl.x, p.z);
  let rn = normalize(n - vec3f(fl.y, 0.0, fl.z) * abs(n.y));
  if (ax <= ${BEND.x0.toFixed(3)}) {
    var d = bodyLevel(r, rn); d.tx = vec3f(1.0, 0.0, 0.0); d.tz = bodyRot(vec3f(0.0, 0.0, 1.0)); return d;
  }
  let A = wingAt(ax, side);
  let q = wingMap(A, r, side);
  //
  let e = 0.04;
  let m0 = vec3f(p.x, 0.0, p.z);
  let c0 = wingMap(A, m0, side);
  let tx = normalize((wingMap(wingAt(ax + e, side), m0, side) - c0) * side);
  let t0 = wingMap(A, m0 + vec3f(0.0, 0.0, e), side) - c0;
  let nr = normalize(cross(t0, tx));
  let tz = cross(tx, nr);
  var d = bodyLevel(q, tx * rn.x + nr * rn.y + tz * rn.z);
  d.tx = bodyRot(tx); d.tz = bodyRot(tz);
  return d;
}
`;
