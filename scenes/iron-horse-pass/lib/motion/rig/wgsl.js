//
export function rigWGSL(binding = 0, group = 1) {
  return /*wgsl*/ `
// n0..n2, p0..p2: rows of the current and previous transforms. spin: world axle xyz, radians turned since
// the previous frame. hub: world axle centre, w = wheel radius (0 for parts that do not spin).
struct RigBone { n0: vec4f, n1: vec4f, n2: vec4f, p0: vec4f, p1: vec4f, p2: vec4f, spin: vec4f, hub: vec4f };
@group(${group}) @binding(${binding}) var<storage, read> rigBones: array<RigBone>;
struct RigVert { pos: vec3f, prev: vec3f, n: vec3f };
fn rigPos(b: u32, p: vec3f) -> vec3f { let r = rigBones[b]; let q = vec4f(p, 1.0); return vec3f(dot(r.n0, q), dot(r.n1, q), dot(r.n2, q)); }
fn rigNormal(b: u32, n: vec3f) -> vec3f { let r = rigBones[b]; return normalize(vec3f(dot(r.n0.xyz, n), dot(r.n1.xyz, n), dot(r.n2.xyz, n))); }
// Exact position of this mesh point at the previous frame, wheel rotation included.
fn rigPrev(b: u32, p: vec3f) -> vec3f { let r = rigBones[b]; let q = vec4f(p, 1.0); return vec3f(dot(r.p0, q), dot(r.p1, q), dot(r.p2, q)); }
fn rigVert(b: u32, p: vec3f, n: vec3f) -> RigVert { let r = rigBones[b]; let q = vec4f(p, 1.0);
  return RigVert(vec3f(dot(r.n0, q), dot(r.n1, q), dot(r.n2, q)), vec3f(dot(r.p0, q), dot(r.p1, q), dot(r.p2, q)), normalize(vec3f(dot(r.n0.xyz, n), dot(r.n1.xyz, n), dot(r.n2.xyz, n)))); }
// Position of a wheel vertex part way through the frame interval, following the arc (f = 0 previous, 1 now).
fn rigAlongArc(b: u32, p: vec3f, f: f32) -> vec3f {
  let r = rigBones[b]; let now = rigPos(b, p); let prev = rigPrev(b, p);
  if (r.hub.w <= 0.0) { return mix(prev, now, f); }
  let tr = vec3f(r.n0.w, r.n1.w, r.n2.w); let d = r.hub.xyz - tr;
  let hm = vec4f(dot(r.n0.xyz, d), dot(r.n1.xyz, d), dot(r.n2.xyz, d), 1.0);
  let hubPrev = vec3f(dot(r.p0, hm), dot(r.p1, hm), dot(r.p2, hm));
  let rel = now - r.hub.xyz; let k = r.spin.xyz; let a = -r.spin.w * (1.0 - f); let c = cos(a); let s = sin(a);
  return mix(hubPrev, r.hub.xyz, f) + rel * c + cross(k, rel) * s + k * dot(k, rel) * (1.0 - c);
}
// Blend two bones, for a hose or chain hanging between two vehicles. pa, pb: the same point in each mesh space.
fn rigBlend(a: u32, b: u32, w: f32, pa: vec3f, pb: vec3f) -> vec3f { return mix(rigPos(a, pa), rigPos(b, pb), w); }
fn rigBlendPrev(a: u32, b: u32, w: f32, pa: vec3f, pb: vec3f) -> vec3f { return mix(rigPrev(a, pa), rigPrev(b, pb), w); }
`;
}
