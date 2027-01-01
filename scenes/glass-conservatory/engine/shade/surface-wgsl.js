export const SURFACE_DEF_WGSL = /* wgsl */ `
struct Surface {
  albedo: vec3f, roughness: f32, metalness: f32, specular: f32, n: vec3f, ao: f32,
  transmission: vec3f,   //
  emissive: vec3f, alpha: f32, clearcoat: f32, clearcoatRough: f32,
  sheen: f32,
  transFwd: f32,         //
  model: vec4f,          //
  aux: vec4f,
  aoBack: f32,           //
};

fn defaultSurface(si: SurfaceIn) -> Surface {
  var s: Surface;
  s.albedo = si.col.rgb; s.roughness = 0.6; s.metalness = 0.0; s.specular = 0.5; s.n = si.n; s.ao = 1.0;
  s.transmission = vec3f(0.0); s.emissive = vec3f(0.0); s.alpha = 1.0; s.clearcoat = 0.0; s.clearcoatRough = 0.1; s.sheen = 0.0;
  s.transFwd = 0.2; s.aoBack = -1.0;
  return s;
}

fn norm_safe(v: vec3f) -> vec3f { let l = length(v); return select(vec3f(0.0, 1.0, 0.0), v / l, l > 1e-12); }
// Bump mapping from a scalar height field h (meters) using screen derivatives (Mikkelsen 2010). Call in uniform control flow.
fn bumpNormal(n: vec3f, wp: vec3f, h: f32, strength: f32) -> vec3f {
  let dpdx_ = dpdx(wp); let dpdy_ = dpdy(wp);
  let r1 = cross(dpdy_, n); let r2 = cross(n, dpdx_);
  let det = dot(dpdx_, r1);
  let grad = sign(det) * (dpdx(h) * r1 + dpdy(h) * r2);
  return norm_safe(abs(det) * n - strength * grad);
}
//
fn applyTangentNormal(n: vec3f, wp: vec3f, uv: vec2f, tn: vec3f) -> vec3f {
  let dp1 = dpdx(wp); let dp2 = dpdy(wp); let du1 = dpdx(uv); let du2 = dpdy(uv);
  let dp2p = cross(dp2, n); let dp1p = cross(n, dp1);
  let T = dp2p * du1.x + dp1p * du2.x; let B = dp2p * du1.y + dp1p * du2.y;
  let im = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  return norm_safe(T * im * tn.x + B * im * tn.y + n * tn.z);
}
`;
