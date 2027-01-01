export const COMMON = /* wgsl */ `
const LUMA = vec3f(0.2126, 0.7152, 0.0722);
fn luma(c: vec3f) -> f32 { return dot(c, LUMA); }
fn maxc(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)); }
fn toYCoCg(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0.0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn fromYCoCg(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
fn sanitize(c: vec3f) -> vec3f {
  // kill NaN / Inf and negatives so one bad pixel can never poison history or bloom
  let bad = (c != c) | (abs(c) > vec3f(6e4));
  return clamp(select(c, vec3f(0.0), bad), vec3f(0.0), vec3f(6e4));
}
fn sat1(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }

// Uniform block shared by every post pass.
struct PostU {
  a: vec4f,   // x exposure, y bloom mix, z into-sun glare limit weight, w glare cap
  b: vec4f,   // x focus dist (m), y coc scale (full-res px radius at infinity), z max coc radius px, w f-stop
  c: vec4f,   // x history valid, y taa min blend, z sharpen, w frame seed
  d: vec4f,   // x motion blur scale (shutter fraction), y max blur radius px, z time, w reference flag
  e: vec4f,   // xy sun screen uv, z sun glare strength, w sun on-screen factor
  f: vec4f,   // xy coverage = sat(d * x + y) from reverse-Z d; zw haze grade depth range (m)
  g: vec4f,   // x chromatic aberration px, y side-light factor, z taa enabled, w dof enabled
  h: vec4f,   // x mb enabled, y debug view, z near coc limit, w cat-eye strength
  i: vec4f,   // xy half-res size, zw 1/half-res size
  j: vec4f,   // x focal mm, y aperture blades, z foreground blur reduction, w foreground blur cap in px, 0 off
  k: vec4f,   // rgb sun color normalized, w veil strength
  l: vec4f,   // x coc slope per reverse-Z unit, y edge unmix strength
  m: vec4f,   // taa reconstruction weights 0..3
  n: vec4f,   // 4..7
  o: vec4f,   // 8, max weight
};
`;

export const COC = /* wgsl */ `
// Signed circle of confusion radius in full-res pixels. Negative = near field.
// foreground blur, scaled and eased under a cap
fn nearCap(c: f32) -> f32 { var n = c * (1.0 - U.j.z); if (U.j.w > 0.0) { n = n / sqrt(1.0 + n * n / (U.j.w * U.j.w)); } return n; }
fn cocRadius(z: f32) -> f32 {
  var c = U.b.y * (z - U.b.x) / max(z, 1e-3); if (c < 0.0) { c = nearCap(c); }
  return clamp(c, -U.b.z, U.b.z);
}
// Reverse-Z depth is linear in CoC, so both CoC and in-focus coverage come straight from the depth texel.
fn cocD(d: f32) -> f32 { let c = U.b.y - d * U.l.x; return clamp(select(c, nearCap(c), c < 0.0), -U.b.z, U.b.z); }
fn cocD4(d: vec4f) -> vec4f { let c = vec4f(U.b.y) - d * U.l.x; var n = c * (1.0 - U.j.z); if (U.j.w > 0.0) { n = n / sqrt(1.0 + n * n / (U.j.w * U.j.w)); } return clamp(select(c, n, c < vec4f(0.0)), vec4f(-U.b.z), vec4f(U.b.z)); }
// In-focus layer coverage of one sample: 1 at the focal plane and in front, 0 once clearly behind it.
fn covD(d: f32) -> f32 { return sat1(d * U.f.x + U.f.y); }
fn covD4(d: vec4f) -> vec4f { return clamp(d * U.f.x + U.f.y, vec4f(0.0), vec4f(1.0)); }
// Near-field coverage of one sample (same ramp as 0.35..1.25 half-res px of near CoC).
fn nearD(d: f32) -> f32 { return smoothstep(0.7, 2.5, -cocD(d)); }
fn nearD4(d: vec4f) -> vec4f { return smoothstep(vec4f(0.7), vec4f(2.5), -cocD4(d)); }
// Resolved alpha packs both: 0..1 in-focus coverage, 1..2 near-field coverage on top of full coverage.
fn layD(d: f32) -> f32 { return covD(d) + nearD(d); }
fn layD4(d: vec4f) -> vec4f { return covD4(d) + nearD4(d); }
fn depthAt(t: texture_depth_2d, p: vec2i) -> f32 {
  let d = textureLoad(t, p, 0);
  return select(linearDepth(d), 1e5, d <= 0.0);
}
`;
