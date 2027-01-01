import { CORE } from './compat.js';
export const COMMON =
  CORE +
  /* wgsl */ `
fn rlSat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn rlLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn rlHash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn rlHash2(p: vec2f) -> vec2f { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// environment BRDF (split sum fit) with multiple scattering folded in
fn rlEnvBRDF(f0: vec3f, r: f32, nv: f32) -> vec3f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022); let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let q = r * c0 + c1; let a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y; let ab = vec2f(-1.04, 1.04) * a + q.zw;
  let F = f0 * ab.x + ab.y; let Fm = 1.0 + f0 * (1.0 / max(ab.x + ab.y, 0.2) - 1.0); return F * Fm;
}
fn rlFres(f0: vec3f, c: f32) -> vec3f { let k = pow(1.0 - rlSat(c), 5.0); return f0 + (1.0 - f0) * k; }
// anisotropic GGX, same convention as ggxSpec (x N.L x pi)
fn rlAniso(n: vec3f, t: vec3f, v: vec3f, l: vec3f, at: f32, ab: f32, f0: vec3f) -> vec3f {
  let b = cross(n, t); let h = normalize(v + l); let nl = max(dot(n, l), 0.0); let nv = max(dot(n, v), 1e-3); let nh = max(dot(n, h), 0.0);
  let ht = dot(h, t) / at; let hb = dot(h, b) / ab; let d = ht * ht + hb * hb + nh * nh; let D = 1.0 / (at * ab * d * d);
  let lv = nl * length(vec3f(at * dot(t, v), ab * dot(b, v), nv)); let ll = nv * length(vec3f(at * dot(t, l), ab * dot(b, l), nl));
  return min(D * 0.5 / max(lv + ll, 1e-4), 60.0) * nl * rlFres(f0, dot(v, h));
}
fn rlBump(n: vec3f, g: vec3f) -> vec3f { return normalize(n - (g - n * dot(n, g))); }
fn rlSpecAA(r: f32, varr: f32) -> f32 { let a = r * r; return sqrt(sqrt(rlSat(a * a + min(varr, 0.18)))); }
`;
