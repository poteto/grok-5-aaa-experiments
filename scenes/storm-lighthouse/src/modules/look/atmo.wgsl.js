import { CEIL_EXTENT, CEIL_LO, CEIL_HI } from './params.js';

export const LOOK_ATMO_WGSL = /* wgsl */ `
fn lookCeiling1(p: vec3f, layer: i32) -> f32 {
  let g = p.xz / (2.0 * ${CEIL_EXTENT}.0) + 0.5;
  if (any(g < vec2f(0.002)) || any(g > vec2f(0.998)) || !lookHasMaps()) { return 1.0; }
  let y = saturate((p.y - ${CEIL_LO}.0) / ${CEIL_HI - CEIL_LO}.0);
  return textureSampleCompareLevel(beamShadowMap, sampShadow, g * (512.0 / f32(textureDimensions(beamShadowMap).x)), layer, y);
}

fn lookSquall(p: vec3f, dist: f32) -> f32 {
  if (vu.far.y <= 0.0 || p.y > 700.0 || dist <= 250.0) { return 0.0; }
  let ph = vu.misc.w / 24.0;
  let q = p.xz + vu.wind.xy * p.y * 0.4;
  let f0 = fract(ph); let f1 = fract(ph + 0.5);
  let w0 = 1.0 - abs(2.0 * f0 - 1.0);
  let a = (q - vu.wind.xy * (f0 - 0.5) * 500.0) / 3200.0;
  let b = (q - vu.wind.xy * (f1 - 0.5) * 500.0) / 3200.0 + vec2f(0.37, 0.61);
  let n = mix(volNoise(vec3f(b.x, p.y / 2500.0 + 0.2, b.y)).a, volNoise(vec3f(a.x, p.y / 2500.0 + 0.7, a.y)).a, w0);
  let m = smoothstep(0.42, 0.72, (n - 0.5) * 1.3 + 0.5);
  return m * vu.far.y * smoothstep(250.0, 700.0, dist) * (1.0 - smoothstep(250.0, 700.0, p.y));
}

fn lookHaze(p: vec3f, dist: f32) -> f32 {
  let y = max(p.y, 0.0);
  let behind = max(dist - min(length(frame.camPos.xz - vec2f(12.0, -4.0)), 320.0), 0.0);
  let tall = frame.fog.x * exp(-y * frame.fog.y) * (0.3 + 1.2 * pow(saturate(behind / 1500.0), 1.0));
  let low = frame.fog.x * (1.8 * exp(-y / 22.0) * smoothstep(120.0, 450.0, dist) + 4.2 * exp(-y / 50.0) * smoothstep(60.0, 650.0, behind));
  return (tall + low) * vu.fogA.x;
}

fn lookAirlight(dir: vec3f, p: vec3f) -> vec3f {
  let hz = normalize(dir.xz + vec2f(1e-5, 0.0));
  let sky = envRadiance(normalize(vec3f(hz.x, 0.03 + 0.6 * max(dir.y, 0.0), hz.y)), 0.35);
  let side = dot(hz, normalize(frame.keyDir.xz)) * 0.5 + 0.5;
  return (min(sky, vec3f(4.0)) + frame.fogColor.rgb * 0.3 * (1.0 - side * side) * mix(0.4, 1.2, exp(-max(p.y, 0.0) / 120.0))) * vu.far.z * frame.ev7.y;
}
`;
