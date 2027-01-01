export const GI_DOM = [-32, -20, -60],
  GI_DN = [128, 56, 176];
export const GI_RANGE = 8.0;

export const GI_LAYOUT = () => {
  const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
  return [15, 16, 17, 18].map((binding) => ({
    binding,
    visibility: V,
    texture: { sampleType: binding === 15 ? 'uint' : 'float', viewDimension: '3d' },
  }));
};

export const GI_API_WGSL = `
@group(1) @binding(15) var giIdx: texture_3d<u32>;
@group(1) @binding(16) var giA: texture_3d<f32>;
@group(1) @binding(17) var giB: texture_3d<f32>;
@group(1) @binding(18) var giC: texture_3d<f32>;
//
struct GI { a: vec4f, d: vec4f, b: vec3f };
fn giAt(p: vec3f) -> GI {
  let q = clamp((p - vec3f(${GI_DOM.map((v) => v.toFixed(1)).join(', ')})) * 2.0, vec3f(0.001), vec3f(${GI_DN.map((v) => (v - 0.001).toFixed(3)).join(', ')}));
  let c = textureLoad(giIdx, vec3i(q), 0);
  let l = fract(q * exp2(-f32(c.w)));
  let uvw = (vec3f(c.xyz) * 8.0 + 0.5 + l * 7.0) * LU.ga.xyz;
  let A = textureSampleLevel(giA, wSampClamp, uvw, 0.0);
  let B = textureSampleLevel(giB, wSampClamp, uvw, 0.0);
  let C = textureSampleLevel(giC, wSampClamp, uvw, 0.0);
  return GI(vec4f(A.xy * A.xy * LU.gw.w, A.zw * 2.0 - 1.0), vec4f(B.xyz * 2.0 - 1.0, B.w), C.xyz * 4.0 - 2.0);
}
//
//
const GI_HUE = vec2f(0.726, -0.688);
fn giPack0(g: GI) -> vec4f { return vec4f(g.a.xy, dot(g.a.zw, GI_HUE), g.b.x); }
fn giPack1(g: GI) -> vec4f { return vec4f(g.d.xz / max(length(g.d.xyz), 1e-3), g.b.yz); }
//
fn giUnpack(a: vec4f, d: vec4f) -> GI {
  let top = max(LU.gw.w, 0.0);
  let e = clamp(a.xy, vec2f(0.0), vec2f(top));
  let h = GI_HUE * clamp(a.z, -1.2, 1.2);
  var q = clamp(d.xy, vec2f(-1.0), vec2f(1.0));
  q *= min(1.0, inverseSqrt(max(dot(q, q), 1e-6)));
  let ax = vec3f(q.x, sqrt(max(1.0 - dot(q, q), 0.0)), q.y) * 0.98;
  return GI(vec4f(e, h), vec4f(ax, 1.0), clamp(vec3f(a.w, d.zw), vec3f(-2.0), vec3f(2.0)));
}
//
fn giPack2(g: GI) -> vec4f { return vec4f(g.d.w, min(length(g.d.xyz), 1.0), g.d.y, 0.0); }
fn giUnpack3(a: vec4f, d: vec4f, c: vec4f) -> GI {
  var g = giUnpack(a, d);
  let v = vec3f(g.d.x, clamp(c.z, -1.0, 1.0) * 0.98 / max(c.y, 0.02), g.d.z);
  g.d = vec4f(v / max(length(v), 1e-3) * clamp(c.y, 0.02, 1.0), saturate(c.x));
  return g;
}
fn giSunShare(g: GI) -> f32 { return g.d.w; }
//
//
//
fn giEval(g: GI, n: vec3f) -> vec3f {
  let r = max(length(g.d.xyz), 1e-3);
  let t = min(r, 1.0);
  let x = max(clamp(dot(n, g.d.xyz) / r, -1.0, 1.0) + 0.575, 0.0);
  let w = g.a.x * (1.0 - t + t * 1.536 * x * x);
  let y = clamp(1.0 + dot(g.b, n), 0.0, 2.0);
  let b = g.a.y * y * y;
  return LU.gw.rgb * w + max(vec3f(1.0 + g.a.z, 1.0 - 0.2972 * g.a.z - 0.101 * g.a.w, 1.0 + g.a.w), vec3f(0.0)) * b;
}
fn giLight(p: vec3f, n: vec3f, ng: vec3f) -> vec3f { return giLive(p, n, giEval(giAt(p + ng * LU.gb.x), n)); }
`;
