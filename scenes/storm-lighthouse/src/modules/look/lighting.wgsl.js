import { CEIL_EXTENT, CEIL_LO, CEIL_HI, FLASH_R, FLASH_C } from './params.js';

export const LOOK_LIGHTING_WGSL = /* wgsl */ `
fn lookOn() -> bool { return frame.shadowParams.w > 0.5; }
fn lookHasMaps() -> bool { return textureNumLayers(beamShadowMap) >= 5u; }

fn lookCeiling(p: vec3f, layer: i32, soft: f32) -> f32 {
  let E = ${CEIL_EXTENT}.0;
  let g = (p.xz / (2.0 * E) + 0.5);
  if (any(g < vec2f(0.002)) || any(g > vec2f(0.998))) { return 1.0; }
  let sc = 512.0 / f32(textureDimensions(beamShadowMap).x);
  let uv = g * sc;
  let y = saturate((p.y - ${CEIL_LO}.0) / ${CEIL_HI - CEIL_LO}.0);
  let dy = soft / ${CEIL_HI - CEIL_LO}.0;
  let o = 0.75 / f32(textureDimensions(beamShadowMap).x);
  return 0.25 * (textureSampleCompareLevel(beamShadowMap, sampShadow, uv + vec2f(o, 0.3 * o), layer, y + dy)
    + textureSampleCompareLevel(beamShadowMap, sampShadow, uv + vec2f(-o, -0.3 * o), layer, y + dy)
    + textureSampleCompareLevel(beamShadowMap, sampShadow, uv + vec2f(-0.3 * o, o), layer, y - dy)
    + textureSampleCompareLevel(beamShadowMap, sampShadow, uv + vec2f(0.3 * o, -o), layer, y - dy));
}

fn lookKeyPool(p: vec3f) -> f32 {
  let L = frame.keyDir.xyz;
  let g = p.xz - L.xz / max(L.y, 0.08) * (p.y - 20.0);
  return 1.0;
}

fn lookKeyFar(p: vec3f, n: vec3f) -> f32 {
  if (!lookHasMaps()) { return 1.0; }
  return lookCeiling(p + n * 7.0 + vec3f(0.0, 5.0, 0.0), 2, 4.0);
}

fn lookFlashNear(p: vec3f) -> vec2f {
  let L = frame.flashDir.xyz;
  let R = ${FLASH_R}.0;
  var up = vec3f(0.0, 1.0, 0.0);
  if (abs(L.y) > 0.99) { up = vec3f(0.0, 0.0, 1.0); }
  let s = normalize(cross(-L, up));
  let u = cross(s, -L);
  let q = p - vec3f(${FLASH_C.map((v) => v.toFixed(1)).join(', ')});
  let c = vec2f(dot(q, s), dot(q, u)) / R;
  let z = (2.0 * R + dot(q, L)) / (4.0 * R - 0.1);
  let m = max(abs(c.x), abs(c.y));
  if (m > 1.0 || z <= 0.0 || z >= 1.0) { return vec2f(1.0, 0.0); }
  let uv = c * vec2f(0.5, -0.5) + 0.5;
  let o = 2.5 / f32(textureDimensions(beamShadowMap).x);
  let r = z + 0.6 / (4.0 * R);
  let v = 0.25 * (textureSampleCompareLevel(beamShadowMap, sampShadow, uv + vec2f(o, o), 4, r)
    + textureSampleCompareLevel(beamShadowMap, sampShadow, uv + vec2f(-o, o * 0.5), 4, r)
    + textureSampleCompareLevel(beamShadowMap, sampShadow, uv + vec2f(o * 0.5, -o), 4, r)
    + textureSampleCompareLevel(beamShadowMap, sampShadow, uv + vec2f(-o * 0.5, -o * 0.8), 4, r));
  return vec2f(v, 1.0 - smoothstep(0.8, 0.98, m));
}

fn lookFlashVis(p: vec3f, l: vec3f) -> f32 {
  if (!lookHasMaps()) { return 1.0; }
  let nr = lookFlashNear(p + l * 0.25);
  if (nr.y >= 1.0) { return nr.x; }
  let far = lookCeiling(p + l * 9.0 + vec3f(0.0, 5.0, 0.0), 3, 6.0);
  return mix(far, nr.x, nr.y);
}

fn lookSkyDir() -> vec3f {
  let g = vec2f(skySH[3].g, skySH[2].g) / max(skySH[0].g, 1e-4);
  let d = g * 2.0 + normalize(frame.keyDir.xz) * 0.5;
  return normalize(vec3f(d.x, 0.0, d.y));
}
fn lookFront() -> f32 { return smoothstep(0.1, 0.9, -dot(normalize(frame.camFwd.xz + vec2f(1e-5, 0.0)), normalize(frame.keyDir.xz))); }

fn lookLandFill(n: vec3f) -> vec3f {
  let kh = lookSkyDir();
  let side = vec3f(-kh.z, 0.0, kh.x);
  let main = normalize(kh - side * 0.5 + vec3f(0.0, 0.5, 0.0));
  let lee = normalize(kh * -0.73 + side * 0.68 + vec3f(0.0, 0.4, 0.0));
  let a = saturate(dot(n, main) * 0.8 + 0.2);
  let b = saturate(dot(n, lee) * 1.1 - 0.05);
  let s0 = max(skySH[0].rgb * 0.282 + (skySH[3].rgb * kh.x + skySH[2].rgb * kh.z) * 0.488, vec3f(1e-3));
  let tint = mix(vec3f(0.92, 0.98, 1.05), s0 / max(luminance(s0), 1e-3), 0.8);
  let cool = vec3f(0.86, 0.97, 1.10);
  let top = saturate(n.y);
  let c = saturate(dot(n, normalize(-kh * 0.7 - side + vec3f(0.0, 0.5, 0.0))));
  return 1.3 * (tint * 0.5 * a * a * mix(1.0, 0.25, lookFront()) + cool * (1.05 * (b * b * 1.6 + 0.4 * c * c) + 0.14 * (0.3 + top) * mix(1.0, 0.5, lookFront()))) * frame.misc.x;
}
fn lookRockSun(alb: vec3f, n: vec3f, nc: vec3f, v: vec3f, l: vec3f, rough: f32, film: f32, rad: vec3f) -> vec3f {
  let w = saturate((dot(n, l) + 0.1 * (1.0 - lookFront())) / 1.05);
  let matte = smoothstep(0.5, 0.65, rough);
  let s = (specularGGX(nc, v, l, max(rough, 0.32), vec3f(0.03)) * film * 1.2 + specularGGX(n, v, l, 0.56, vec3f(0.03)) * 0.5) * (1.0 - 0.85 * matte);
  let wf = mix(w, w * smoothstep(0.1, 1.0, w) * 1.3, 0.7) * mix(0.75, 1.4, saturate(n.y * 1.5));
  let c = (alb * INV_PI * mix(w * 1.2, wf, lookFront()) + min(s, vec3f(2.5))) * rad;
  return c / (1.0 + luminance(c) / 0.6);
}
fn lookLandSun(p: vec3f) -> vec3f { return lookLandSunFr(p, lookFront()); }
fn lookLandSunFr(p: vec3f, fr: f32) -> vec3f {
  let far = smoothstep(180.0, 420.0, length(p.xz));
  let kd = normalize(frame.keyDir.xz);
  let sd = vec2f(-kd.y, kd.x);
  let ramp = mix(0.6, 1.3, smoothstep(-5.0, 45.0, p.y + 0.35 * dot(p.xz - vec2f(12.0, -4.0), sd)));
  let near = mix(vec3f(1.3), vec3f(1.03, 1.0, 0.96) * 0.82 * ramp, fr) * 0.95;
  if (far <= 0.0) { return near; }
  let x = dot(p.xz, sd) - (frame.camPos.w - 7.5) * 4.0;
  let nz0 = textureSampleLevel(noiseTex, sampRepeat, p.xz / 2400.0 + 0.3, 0.0).r - 0.5;
  let u = x / 900.0 + dot(p.xz, kd) / 2200.0 + p.y / 700.0 + nz0 * 0.8 + 0.1;
  let m = smoothstep(0.1, 0.85, sin(u * TAU));
  let g = mix(0.5, 1.6 * mix(1.0, 0.7, fr), m) * mix(0.5, 1.2, smoothstep(5.0, 100.0, p.y));
  return mix(near, vec3f(1.07, 0.99, 0.9) * g, far);
}
fn lookSheen(c: vec3f) -> vec3f { return c / (1.0 + luminance(c) / 0.3); }

fn lookSkyFill(n: vec3f) -> vec3f {
  let kh = normalize(vec3f(frame.keyDir.x, 0.0, frame.keyDir.z));
  let side = vec3f(-kh.z, 0.0, kh.x);
  let main = normalize(kh + side * 0.45 + vec3f(0.0, 0.35, 0.0));
  let back = normalize(-kh * 0.8 - side * 0.3 + vec3f(0.0, 0.45, 0.0));
  let a = saturate(dot(n, main) * 0.75 + 0.25);
  let b = saturate(dot(n, back) * 0.8 + 0.2);
  let wall = 1.0 - 0.6 * smoothstep(0.6, 0.95, n.y);
  let cool = vec3f(0.84, 0.95, 1.10);
  return cool * ((0.42 * a * a + 0.30 * b * b) * wall + 0.02 * saturate(n.y * 0.5 + 0.5)) * frame.misc.x;
}

fn lookSoftLight(albedo: vec3f, metal: f32, n: vec3f, v: vec3f, l: vec3f, rad: vec3f) -> vec3f {
  let nol = dot(n, l);
  let w = saturate((nol + 0.35) / 1.35);
  let spec = specularGGX(n, v, l, 0.7, vec3f(0.03)) * 0.5;
  return (albedo * (1.0 - 0.6 * metal) * INV_PI * w * w + spec) * rad;
}
`;
