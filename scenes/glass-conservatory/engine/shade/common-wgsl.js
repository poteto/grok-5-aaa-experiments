export const SHADE_COMMON_WGSL = /* wgsl */ `
fn D_GGX(NoH: f32, a: f32) -> f32 { let a2 = a * a; let d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
fn V_SmithGGXCorrelated(NoV: f32, NoL: f32, a: f32) -> f32 {
  let a2 = a * a; let gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2); let gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-5);
}
fn F_Schlick(f0: vec3f, VoH: f32) -> vec3f { let f = pow(1.0 - VoH, 5.0); return f0 + (1.0 - f0) * f; }
fn F_Schlick1(f0: f32, VoH: f32) -> f32 { return f0 + (1.0 - f0) * pow(1.0 - VoH, 5.0); }

fn envBRDF(f0: vec3f, rough: f32, NoV: f32) -> vec3f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022); let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let r = rough * c0 + c1; let a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  let AB = vec2f(-1.04, 1.04) * a004 + r.zw;
  return f0 * AB.x + AB.y;
}

fn wetAlbedo(dry: vec3f, q: f32) -> vec3f {
  let film = (0.98 * 0.525) * dry / (1.0 - 0.475 * dry);
  return film * mix(1.0, 0.6, clamp(q, 0.0, 1.0));
}
`;
