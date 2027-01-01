const COMMON = `
const FISH_LW = vec3f(0.2126, 0.7152, 0.0722);
//
struct LightCtx {
  sun: vec3f,      //
  up: vec3f,       //
  dn: vec3f,       //
};
fn lightCtx(p: vec3f) -> LightCtx {
  return LightCtx(sunIrradiance(p), ambientIrradiance(p, vec3f(0.0, 1.0, 0.0)), ambientIrradiance(p, vec3f(0.0, -1.0, 0.0)));
}
fn ctxAmb(c: LightCtx, N: vec3f) -> vec3f { return mix(c.dn, c.up, clamp(0.5 + 0.5 * N.y, 0.0, 1.0)); }

// Surface radiance at p that reaches the camera looking like the open water behind p. Both ends are read
//
fn fishBackdrop(p: vec3f) -> vec3f {
  let o = frame.camPos.xyz;
  let dv = p - o;
  let r = max(length(dv), 1e-3);
  let v = dv / r;
  var far = 100.0;
  if (v.y > 1e-3) { far = clamp(-o.y / v.y, r + 1.0, 100.0); }
  let base = applyMediumForward(vec3f(0.0), p);
  let want = max(applyMediumForward(vec3f(0.0), o + v * max(far, r + 1.0)) - base, vec3f(0.0));
  let c0 = want / max(mediumTransmittance(p), vec3f(0.03));
  let got = max(applyMediumForward(c0, p) - base, vec3f(0.0));
  //
  let k = clamp(dot(want, FISH_LW) / max(dot(got, FISH_LW), 1e-5), 0.5, 2.0);
  let hue = clamp(want / max(got * k, vec3f(1e-5)), vec3f(0.6), vec3f(1.6));
  return min(c0 * k * hue, vec3f(8.0));
}
`;

export { FISH_LIGHT_WGSL, LIGHT_PASS_WGSL } from './look-light.wgsl.js';

export function reflectWGSL(lightingWGSL) {
  const w = lightingWGSL || '';
  if (/fn\s+volumeCaustic\s*\(\s*\w+\s*:\s*vec3f\s*\)\s*->\s*f32/.test(w))
    return (
      COMMON +
      `
//
fn fishCaustic(p: vec3f) -> f32 { return volumeCaustic(p); }
fn fishCausticFace(k: f32, N: vec3f) -> f32 { return mix(1.0, k, smoothstep(-0.1, 0.5, dot(N, frame.sunDir.xyz))); }
`
    );
  return (
    COMMON +
    `
fn fishCaustic(p: vec3f) -> f32 { return causticFactor(p, frame.sunDir.xyz).g; }
fn fishCausticFace(k: f32, N: vec3f) -> f32 { return mix(1.0, k, smoothstep(-0.1, 0.5, dot(N, frame.sunDir.xyz))); }
`
  );
}
