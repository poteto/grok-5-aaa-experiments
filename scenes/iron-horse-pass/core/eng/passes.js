//
export const PASS_WGSL = /*wgsl*/ `
@vertex fn vsF(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0); }
struct CU { inv: mat4x4f, cur: mat4x4f, prev: mat4x4f, hist: mat4x4f, a: vec4f, b: vec4f }; // a.xy in size, a.z scale, a.w mode; b.xy out size
@group(0) @binding(0) var<uniform> cu: CU;
@group(0) @binding(1) var tVel: texture_2d<f32>;
@group(0) @binding(2) var tDep: texture_depth_2d;
@group(0) @binding(3) var tSrc: texture_2d<f32>;
@group(0) @binding(4) var sl: sampler;
fn mv(m: mat4x4f, p: vec3f) -> vec2f { let a = cu.cur * vec4f(p, 1.0); let b = m * vec4f(p, 1.0); return (a.xy / a.w - b.xy / max(b.w, 1e-4)) * vec2f(0.5, -0.5); }
// Velocity between the previously rendered frame and this one.
@fragment fn fsFix(@builtin(position) fc: vec4f) -> @location(0) vec2f {
  let ip = vec2i(fc.xy); let d = textureLoad(tDep, ip, 0);
  if (d <= 0.0) { return vec2f(0.0); }
  let uv = fc.xy / cu.a.xy; let q = cu.inv * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0); let w = q.xyz / q.w;
  let obj = textureLoad(tVel, ip, 0).xy - mv(cu.prev, w);
  return mv(cu.hist, w) + clamp(obj, vec2f(-1.0), vec2f(1.0)) * cu.a.z;
}
struct UO { @location(0) v: vec2f, @builtin(frag_depth) d: f32 };
@fragment fn fsUp(@builtin(position) fc: vec4f) -> UO {
  let ip = clamp(vec2i(fc.xy / cu.b.xy * cu.a.xy), vec2i(0), vec2i(cu.a.xy) - 1);
  return UO(textureLoad(tVel, ip, 0).xy, textureLoad(tDep, ip, 0));
}
@fragment fn fsOne() -> @location(0) vec4f { return vec4f(0.0, 0.0, 0.0, 1.0); }
`;
