export const FX_COMMON = /* wgsl */ `
// Droplet / ice-grain phase: a narrow forward lobe plus a broad forward shoulder (Mie-like), and a weak back lobe.
// The shoulder keeps backlit vapor glowing at the 40-50 degree sun offset of the authored camera.
fn fxVaporPhase(c: f32, g: f32) -> f32 {
  return 0.45 * phaseHG(c, g) + 0.45 * phaseHG(c, g * 0.55) + 0.10 * phaseHG(c, -0.2);
}
fn fxAmbient(upness: f32) -> vec3f {
  // sky from above, snow bounce from below
  let sky = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let bounce = sky * 0.8 + frame.sunColor.rgb * max(frame.sunDir.y, 0.0) * 0.85 / PI;
  return mix(bounce, sky, clamp(upness * 0.5 + 0.5, 0.0, 1.0));
}
// Soft sun visibility for media: 4 taps spread across a small disc, so twig shadows do not alias.
fn fxShadowSoft(p: vec3f, rad: f32) -> f32 {
  let L = frame.sunDir.xyz;
  let a = normalize(cross(L, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-4, 0.0, 0.0));
  let b = cross(L, a);
  var s = sunShadowCheap(p + a * rad);
  s += sunShadowCheap(p - a * rad);
  s += sunShadowCheap(p + b * rad);
  s += sunShadowCheap(p - b * rad);
  return s * 0.25;
}
// Wider, rotated shadow filter for dense powder, where light diffuses across shadow edges.
fn fxShadowWide(p: vec3f, rad: f32, rot: f32) -> f32 {
  let L = frame.sunDir.xyz;
  let a = normalize(cross(L, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-4, 0.0, 0.0));
  let b = cross(L, a);
  var s = 0.0;
  for (var i = 0; i < 6; i++) {
    let ang = f32(i) * 2.39996 + rot * 6.283;
    let r = rad * sqrt((f32(i) + 0.5) / 6.0);
    s += sunShadowCheap(p + (a * cos(ang) + b * sin(ang)) * r);
  }
  return s / 6.0;
}
// In-scattered fog light between camera and p, matching the standard height fog (3 shadowed taps).
fn fxFog(p: vec3f) -> vec4f {
  let T = fogTransmittance(p);
  let ro = frame.camPos.xyz;
  let rd = normalize(p - ro);
  let ph = phaseHG(dot(rd, frame.sunDir.xyz), frame.fogParams.w);
  var sh = 0.0;
  for (var i = 0; i < 3; i++) { sh += sunShadowCheap(mix(ro, p, (f32(i) + 0.5) / 3.0)); }
  sh /= 3.0;
  let amb = skyIrradiance(vec3f(0.0, 1.0, 0.0)) * 0.9;
  let L = (frame.sunColor.rgb * sh * ph + amb) * frame.fogColor.rgb;
  return vec4f(L * (1.0 - T), T);
}
fn fxLuma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
`;
