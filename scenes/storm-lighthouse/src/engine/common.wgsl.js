import { FRAME_WGSL } from './frame.js';
import { LOOK_LIGHTING_WGSL } from '../modules/look/lighting.wgsl.js';
import '../modules/look/adapt.js';

export const GLOBALS_WGSL =
  FRAME_WGSL +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var sampClamp: sampler;
@group(0) @binding(2) var sampRepeat: sampler;
@group(0) @binding(3) var envCube: texture_cube<f32>;
@group(0) @binding(4) var keyShadowMap: texture_depth_2d;
@group(0) @binding(5) var sampShadow: sampler_comparison;
@group(0) @binding(6) var beamShadowMap: texture_depth_2d_array;
@group(0) @binding(7) var noiseTex: texture_2d<f32>;
@group(0) @binding(8) var noiseVol: texture_3d<f32>;
@group(0) @binding(9) var<storage, read> skySH: array<vec4f, 9>;
@group(0) @binding(10) var sampEnv: sampler;
`;

export const MATH_WGSL = /* wgsl */ `
const PI: f32 = 3.14159265359;
const TAU: f32 = 6.28318530718;
const INV_PI: f32 = 0.31830988618;

fn saturate(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn saturate3(x: vec3f) -> vec3f { return clamp(x, vec3f(0.0), vec3f(1.0)); }
fn luminance(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn sqr(x: f32) -> f32 { return x * x; }
fn remap(x: f32, a: f32, b: f32, c: f32, d: f32) -> f32 { return c + (x - a) * (d - c) / (b - a); }
fn remapSat(x: f32, a: f32, b: f32, c: f32, d: f32) -> f32 { return c + saturate((x - a) / (b - a)) * (d - c); }
fn maxComp(v: vec3f) -> f32 { return max(v.x, max(v.y, v.z)); }

fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn pcg3(v0: vec3u) -> vec3u {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
fn hash11(x: f32) -> f32 { return f32(pcg(bitcast<u32>(x))) / 4294967295.0; }
fn hash12(p: vec2f) -> f32 { let q = pcg3(vec3u(bitcast<vec2u>(p), 0x9e37u)); return f32(q.x) / 4294967295.0; }
fn hash13(p: vec3f) -> f32 { let q = pcg3(bitcast<vec3u>(p)); return f32(q.x) / 4294967295.0; }
fn hash22(p: vec2f) -> vec2f { let q = pcg3(vec3u(bitcast<vec2u>(p), 0x7f4au)); return vec2f(q.xy) / 4294967295.0; }
fn hash33(p: vec3f) -> vec3f { let q = pcg3(bitcast<vec3u>(p)); return vec3f(q) / 4294967295.0; }
fn hashU(x: u32) -> f32 { return f32(pcg(x)) / 4294967295.0; }

fn ign(px: vec2f, frameIdx: f32) -> f32 {
  let p = px + 5.588238 * (frameIdx % 64.0);
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}

fn rotate2(a: f32) -> mat2x2f { let c = cos(a); let s = sin(a); return mat2x2f(c, s, -s, c); }

fn basis(n: vec3f) -> mat3x3f {
  let s = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (s + n.z);
  let b = n.x * n.y * a;
  let t = vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x);
  let bt = vec3f(b, s + n.y * n.y * a, -n.y);
  return mat3x3f(t, bt, n);
}

fn octWrap(v: vec2f) -> vec2f { return (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
fn octEncode(n0: vec3f) -> vec2f {
  var n = n0 / (abs(n0.x) + abs(n0.y) + abs(n0.z));
  var r = n.xy;
  if (n.z < 0.0) { r = octWrap(n.xy); }
  return r;
}
fn octDecode(e: vec2f) -> vec3f {
  var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = saturate(-n.z);
  n.x += select(t, -t, n.x >= 0.0);
  n.y += select(t, -t, n.y >= 0.0);
  return normalize(n);
}
`;

export const NOISE_WGSL = /* wgsl */ `
fn texNoise(uv: vec2f) -> vec4f { return textureSampleLevel(noiseTex, sampRepeat, uv, 0.0); }
fn volNoise(p: vec3f) -> vec4f { return textureSampleLevel(noiseVol, sampRepeat, p, 0.0); }

fn vnoise2(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash12(i); let b = hash12(i + vec2f(1.0, 0.0));
  let c = hash12(i + vec2f(0.0, 1.0)); let d = hash12(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn gnoise3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = 0.0;
  let n000 = dot(hash33(i) * 2.0 - 1.0, f);
  let n100 = dot(hash33(i + vec3f(1, 0, 0)) * 2.0 - 1.0, f - vec3f(1, 0, 0));
  let n010 = dot(hash33(i + vec3f(0, 1, 0)) * 2.0 - 1.0, f - vec3f(0, 1, 0));
  let n110 = dot(hash33(i + vec3f(1, 1, 0)) * 2.0 - 1.0, f - vec3f(1, 1, 0));
  let n001 = dot(hash33(i + vec3f(0, 0, 1)) * 2.0 - 1.0, f - vec3f(0, 0, 1));
  let n101 = dot(hash33(i + vec3f(1, 0, 1)) * 2.0 - 1.0, f - vec3f(1, 0, 1));
  let n011 = dot(hash33(i + vec3f(0, 1, 1)) * 2.0 - 1.0, f - vec3f(0, 1, 1));
  let n111 = dot(hash33(i + vec3f(1, 1, 1)) * 2.0 - 1.0, f - vec3f(1, 1, 1));
  r = mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y), mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
  return r;
}
fn fbm3(p0: vec3f, oct: i32) -> f32 {
  var p = p0; var a = 0.5; var s = 0.0;
  for (var i = 0; i < oct; i++) { s += a * gnoise3(p); p = p * 2.03 + vec3f(17.1, 3.7, 9.2); a *= 0.5; }
  return s;
}
`;

export const VIEW_WGSL = /* wgsl */ `
fn linearDepth(d: f32) -> f32 { return frame.params.z / max(d, 1e-9); }
fn worldFromDepth(uv: vec2f, d: f32) -> vec3f {
  let ndc = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0);
  let w = frame.invViewProj * ndc;
  return w.xyz / w.w;
}
fn viewRay(uv: vec2f) -> vec3f {
  let ndc = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0, 1.0);
  let w = frame.invViewProjNJ * ndc;
  return normalize(w.xyz / w.w - frame.camPos.xyz);
}
fn viewRayJittered(uv: vec2f) -> vec3f {
  let ndc = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0, 1.0);
  let w = frame.invViewProj * ndc;
  return normalize(w.xyz / w.w - frame.camPos.xyz);
}
fn velocityFromClip(cur: vec4f, prev: vec4f) -> vec2f {
  let a = cur.xy / cur.w; let b = prev.xy / prev.w;
  return (a - b) * vec2f(0.5, -0.5);
}
fn cameraVelocity(worldPos: vec3f) -> vec2f {
  return velocityFromClip(frame.viewProjNJ * vec4f(worldPos, 1.0), frame.prevViewProjNJ * vec4f(worldPos, 1.0));
}
`;

export const BRDF_WGSL = /* wgsl */ `
fn F_Schlick(f0: vec3f, voh: f32) -> vec3f { let f = pow(1.0 - voh, 5.0); return f0 + (1.0 - f0) * f; }
fn F_Schlick1(f0: f32, voh: f32) -> f32 { let f = pow(1.0 - voh, 5.0); return f0 + (1.0 - f0) * f; }
fn F_SchlickRough(f0: vec3f, nov: f32, rough: f32) -> vec3f {
  return f0 + (max(vec3f(1.0 - rough), f0) - f0) * pow(1.0 - nov, 5.0);
}
fn D_GGX(noh: f32, a: f32) -> f32 { let a2 = a * a; let d = noh * noh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
fn V_SmithGGX(nov: f32, nol: f32, a: f32) -> f32 {
  let a2 = a * a;
  let gv = nol * sqrt(nov * nov * (1.0 - a2) + a2);
  let gl = nov * sqrt(nol * nol * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-5);
}
fn envBRDFApprox(f0: vec3f, rough: f32, nov: f32) -> vec3f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022);
  let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let r = rough * c0 + c1;
  let a004 = min(r.x * r.x, exp2(-9.28 * nov)) * r.x + r.y;
  let ab = vec2f(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y;
}
fn specularGGX(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l);
  let nov = max(dot(n, v), 1e-4); let nol = max(dot(n, l), 0.0);
  let noh = max(dot(n, h), 0.0); let voh = max(dot(v, h), 0.0);
  let a = max(rough * rough, 0.002);
  return D_GGX(noh, a) * V_SmithGGX(nov, nol, a) * F_Schlick(f0, voh) * nol;
}
fn phaseHG(cosT: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * cosT, 1e-4), 1.5));
}
fn phaseDual(cosT: f32, g0: f32, g1: f32, w: f32) -> f32 { return mix(phaseHG(cosT, g0), phaseHG(cosT, g1), w); }
`;

export const LIGHTING_WGSL =
  LOOK_LIGHTING_WGSL +
  /* wgsl */ `
fn shIrradiance(n: vec3f) -> vec3f {
  let r = skySH[0].rgb * 0.282095
    + skySH[1].rgb * 0.488603 * n.y + skySH[2].rgb * 0.488603 * n.z + skySH[3].rgb * 0.488603 * n.x
    + skySH[4].rgb * 1.092548 * n.x * n.y + skySH[5].rgb * 1.092548 * n.y * n.z
    + skySH[6].rgb * 0.315392 * (3.0 * n.z * n.z - 1.0) + skySH[7].rgb * 1.092548 * n.x * n.z
    + skySH[8].rgb * 0.546274 * (n.x * n.x - n.y * n.y);
  return max(r, vec3f(0.0));
}
fn ambientDiffuse(n: vec3f) -> vec3f {
  let a = shIrradiance(n) * INV_PI * frame.keyColor.w;
  if (!lookOn()) { return a; }
  return mix(a, luminance(a) * vec3f(0.84, 0.98, 1.18), 0.85) + lookSkyFill(n) * frame.opt3.x;
}
const ENV_MIPS: f32 = 9.0;
fn envRadiance(dir: vec3f, rough: f32) -> vec3f {
  return textureSampleLevel(envCube, sampEnv, dir, rough * (ENV_MIPS - 1.0)).rgb;
}
fn ambientSpecular(n: vec3f, v: vec3f, rough: f32, f0: vec3f) -> vec3f {
  let r = reflect(-v, n);
  let nov = max(dot(n, v), 1e-4);
  var env: vec3f;
  if (lookOn()) { env = envRadiance(normalize(vec3f(r.x, max(r.y, 0.02), r.z)), rough) * frame.keyColor.w * mix(0.5, 1.0, smoothstep(-0.3, 0.1, r.y)); }
  else { env = envRadiance(r, rough) * frame.keyColor.w; }
  return env * envBRDFApprox(f0, rough, nov);
}

fn gateNoise(x: f32) -> f32 { let i = floor(x); let f = x - i; return mix(hash11(i + 0.5), hash11(i + 1.5), f * f * (3.0 - 2.0 * f)); }
fn sunGate(worldPos: vec3f) -> f32 {
  if (frame.opt.x <= 0.0) { return 1.0; }
  let L = frame.keyDir.xyz;
  let side = normalize(vec2f(-L.z, L.x));
  let kd = normalize(L.xz);
  let g = worldPos.xz + kd * (600.0 - worldPos.y) * length(L.xz) / max(L.y, 0.08);
  let x = dot(g, side) + dot(g, kd) * 0.3 - frame.camPos.w * 8.0;
  let n = gateNoise(x / 700.0 + 11.0) * 0.7 + gateNoise(x / 230.0 + 41.0) * 0.3;
  return mix(1.0, 0.35 + 0.65 * smoothstep(0.25, 0.6, n), frame.opt.x);
}
fn sunPhase(c: f32, k: f32) -> f32 { return mix(phaseHG(c, 0.78 * k), phaseHG(c, -0.2 * k), 0.2); }
fn keyShadowGeo(worldPos: vec3f, n: vec3f) -> f32 {
  if (frame.keyDir.w < 0.5) { return 1.0; }
  let p = worldPos + n * frame.shadowParams.x * 1.5;
  let c = frame.keyShadowMat * vec4f(p, 1.0);
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  let look = lookOn();
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || c.z <= 0.0 || c.z >= 1.0) {
    if (look) { return lookKeyPool(worldPos) * mix(0.03, 1.0, lookKeyFar(worldPos, n)); }
    return 1.0;
  }
  let ts = 1.0 / vec2f(textureDimensions(keyShadowMap));
  var s = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    s += textureSampleCompareLevel(keyShadowMap, sampShadow, uv + vec2f(f32(x), f32(y)) * ts * select(1.25, 2.0, look), c.z + 0.0005);
  } }
  if (look) {
    let rim = max(smoothstep(0.75, 0.98, max(abs(c.x), abs(c.y))), 1.0 - smoothstep(0.05, 0.25, c.z));
    var v = s / 9.0;
    if (rim > 0.0) { v = mix(v, lookKeyFar(worldPos, n), rim); }
    return mix(0.03, 1.0, v) * lookKeyPool(worldPos);
  }
  return s / 9.0;
}
fn keyShadow(worldPos: vec3f, n: vec3f) -> f32 { return keyShadowGeo(worldPos, n) * sunGate(worldPos); }
fn flashShadow(worldPos: vec3f) -> f32 { if (!lookOn()) { return 1.0; } return lookFlashVis(worldPos, frame.flashDir.xyz); }

fn flashLight(worldPos: vec3f) -> vec4f {
  let d = frame.flashPos.xyz - worldPos;
  let dist2 = dot(d, d);
  let r = frame.flashColor.w;
  let atten = frame.flashPos.w * (r * r) / (dist2 + r * r);
  let l = d * inverseSqrt(max(dist2, 1e-4));
  if (lookOn()) {
    if (atten <= 0.0) { return vec4f(l, 0.0); }
    return vec4f(l, atten * mix(0.12, 1.0, lookFlashVis(worldPos, l)));
  }
  return vec4f(l, atten);
}

fn beamDirI(i: i32) -> vec3f { if (i == 0) { return frame.beamDir0.xyz; } return frame.beamDir1.xyz; }
fn beamShadow(i: i32, worldPos: vec3f) -> f32 {
  var m = frame.beamShadowMat0;
  if (i == 1) { m = frame.beamShadowMat1; }
  let c = m * vec4f(worldPos, 1.0);
  if (c.w <= 0.0) { return 1.0; }
  let ndc = c.xyz / c.w;
  let uv = ndc.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || ndc.z <= 0.0) { return 1.0; }
  return textureSampleCompareLevel(beamShadowMap, sampShadow, uv, i, ndc.z + 0.00002);
}
fn beamProfile(cosA: f32) -> f32 {
  let cosOuter = frame.beamDir0.w; let cosInner = frame.beamDir1.w;
  let core = smoothstep(cosOuter, cosInner, cosA);
  let skirt = smoothstep(cosOuter - (1.0 - cosOuter) * 6.0, cosInner, cosA);
  return core * core * 0.85 + skirt * 0.15;
}
fn beamLight(i: i32, worldPos: vec3f) -> vec4f {
  let d = worldPos - frame.beamOrigin.xyz;
  let dist = length(d);
  let l = d / max(dist, 1e-3);
  let cosA = dot(l, beamDirI(i));
  let prof = beamProfile(cosA);
  if (prof <= 0.0) { return vec4f(-l, 0.0); }
  let range = frame.beamColor.w;
  let atten = 1.0 / (1.0 + sqr(dist / 6.0));
  let fade = 1.0 - smoothstep(range * 0.6, range, dist);
  let ext = exp(-frame.fog.x * 0.6 * dist);
  return vec4f(-l, frame.beamOrigin.w * prof * atten * fade * ext);
}

struct SurfaceSample {
  albedo: vec3f,
  roughness: f32,
  metallic: f32,
  normal: vec3f,
  ao: f32,
  emissive: vec3f,
  f0: f32,
  translucency: f32,
};

fn defaultSurface() -> SurfaceSample {
  var s: SurfaceSample;
  s.albedo = vec3f(0.5); s.roughness = 0.5; s.metallic = 0.0; s.normal = vec3f(0.0, 1.0, 0.0);
  s.ao = 1.0; s.emissive = vec3f(0.0); s.f0 = 0.04; s.translucency = 0.0;
  return s;
}

fn directLight(s: SurfaceSample, v: vec3f, l: vec3f, radiance: vec3f) -> vec3f {
  let f0 = mix(vec3f(s.f0), s.albedo, s.metallic);
  let nol = dot(s.normal, l);
  let diff = s.albedo * (1.0 - s.metallic) * INV_PI * max(nol, 0.0);
  let trans = s.albedo * s.translucency * INV_PI * max(-nol, 0.0) * 0.5;
  let spec = specularGGX(s.normal, v, l, s.roughness, f0);
  return (diff + trans + spec) * radiance;
}

fn shadeSurface(s: SurfaceSample, worldPos: vec3f, v: vec3f) -> vec3f {
  let f0 = mix(vec3f(s.f0), s.albedo, s.metallic);
  var c = s.emissive;
  if (frame.keyDir.w > 0.5) {
    let sh = keyShadow(worldPos, s.normal);
    c += directLight(s, v, frame.keyDir.xyz, frame.keyColor.rgb * sh);
  }
  if (frame.flashPos.w > 0.0) {
    let fl = flashLight(worldPos);
    c += directLight(s, v, fl.xyz, frame.flashColor.rgb * fl.w);
  }
  if (frame.beamOrigin.w > 0.0) {
    for (var i = 0; i < 2; i++) {
      let bl = beamLight(i, worldPos);
      if (bl.w > 0.0) {
        c += directLight(s, v, bl.xyz, frame.beamColor.rgb * bl.w * beamShadow(i, worldPos + s.normal * 0.05));
      }
    }
  }
  let nov = max(dot(s.normal, v), 1e-4);
  let spec = ambientSpecular(s.normal, v, s.roughness, f0);
  let kd = (1.0 - s.metallic) * (1.0 - envBRDFApprox(f0, s.roughness, nov));
  c += (s.albedo * kd * ambientDiffuse(s.normal) + spec * mix(1.0, s.ao, 0.7)) * s.ao;
  return c;
}
`;

export const OUTPUT_WGSL = /* wgsl */ `
struct SceneOut {
  @location(0) color: vec4f,
  @location(1) velocity: vec2f,
};
`;
