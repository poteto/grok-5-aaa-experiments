import { keyWGSL } from './keylight.js';
import { EX_ON, EX_ROWS, EX_FIELDS, EX_WGSL } from '../ext/static.js';

export const CASCADES = 4;
export const SHADOW_SIZE = 2048;

export const FRAME_FLOATS = 16 * 6 + 16 * 4 + 4 * 16 + 4 * 9 + 4 * 6 + 4 * 15 + (EX_ON ? 4 * EX_ROWS : 0);

export const COMMON_WGSL = /* wgsl */ `
const PI: f32 = 3.14159265359;
const TAU: f32 = 6.28318530718;

struct Frame {
  view: mat4x4f,
  proj: mat4x4f,
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  viewProjNJ: mat4x4f,
  prevViewProjNJ: mat4x4f,
  shadowMat: array<mat4x4f, 4>,
  camPos: vec4f,        // xyz camera, w = time (s)
  sunDir: vec4f,        // xyz toward sun, w = angular radius (rad)
  sunColor: vec4f,      // rgb sun irradiance at ground, w = exposure
  resolution: vec4f,    // w, h, 1/w, 1/h
  jitter: vec4f,        // xy ndc jitter, zw pixel jitter
  cascadeSplits: vec4f, // far distance of each cascade (view depth)
  cascadeTexel: vec4f,  // world-space texel size per cascade
  cascadeDepth: vec4f,  // world-space depth range per cascade
  fogParams: vec4f,     // x density, y height falloff, z base height, w anisotropy g
  fogColor: vec4f,      // rgb fog albedo, w mist amount
  wind: vec4f,          // xy wind dir, z strength, w gust phase
  misc: vec4f,          // x frame index, y dt, z prev time, w seed
  camFwd: vec4f,        // xyz forward, w near plane
  params: vec4f,        // x shadow softness, y ao strength, z debug view, w unused
  params2: vec4f,
  params3: vec4f,
  sh: array<vec4f, 9>,  // sky irradiance SH9 (already convolved, divide-by-pi included => radiance out for albedo 1)
  lk: array<vec4f, 6>,    // look trims, see modules/engine/rig.js
  fm: array<vec4f, 15>,   // directional form, see modules/lighting/form.js
${EX_FIELDS}};

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var shadowMap: texture_depth_2d_array;
@group(0) @binding(2) var shadowSmp: sampler_comparison;
@group(0) @binding(3) var linearSmp: sampler;
@group(0) @binding(4) var repeatSmp: sampler;
@group(0) @binding(5) var skyCube: texture_cube<f32>;
@group(0) @binding(6) var noiseTex: texture_2d<f32>;
${keyWGSL()}
struct ShadowPass { viewProj: mat4x4f, cascade: vec4f };

// ---------- hashes and noise ----------
fn hash11(p: f32) -> f32 { var x = fract(p * 0.1031); x *= x + 33.33; x *= x + x; return fract(x); }
fn hash12(p: vec2f) -> f32 { var p3 = fract(vec3f(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
fn hash13(p: vec3f) -> f32 { var p3 = fract(p * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
fn hash22(p: vec2f) -> vec2f { var p3 = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
fn hash33(p: vec3f) -> vec3f { var p3 = fract(p * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
fn hashU(x: u32) -> u32 { var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v; }
fn hashUf(x: u32) -> f32 { return f32(hashU(x) & 0xffffffu) / 16777216.0; }

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2f(1, 0)), u.x), mix(hash12(i + vec2f(0, 1)), hash12(i + vec2f(1, 1)), u.x), u.y);
}
fn vnoise3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3f(1, 0, 0)), u.x), mix(hash13(i + vec3f(0, 1, 0)), hash13(i + vec3f(1, 1, 0)), u.x), u.y),
             mix(mix(hash13(i + vec3f(0, 0, 1)), hash13(i + vec3f(1, 0, 1)), u.x), mix(hash13(i + vec3f(0, 1, 1)), hash13(i + vec3f(1, 1, 1)), u.x), u.y), u.z);
}
fn gnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(hash22(i) * 2.0 - 1.0, f);
  let b = dot(hash22(i + vec2f(1, 0)) * 2.0 - 1.0, f - vec2f(1, 0));
  let c = dot(hash22(i + vec2f(0, 1)) * 2.0 - 1.0, f - vec2f(0, 1));
  let d = dot(hash22(i + vec2f(1, 1)) * 2.0 - 1.0, f - vec2f(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.4;
}
fn fbm2(p: vec2f, oct: i32) -> f32 {
  var s = 0.0; var a = 0.5; var q = p;
  for (var i = 0; i < oct; i++) { s += a * gnoise(q); q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 3.1; a *= 0.5; }
  return s;
}
fn fbm3(p: vec3f, oct: i32) -> f32 {
  var s = 0.0; var a = 0.5; var q = p;
  for (var i = 0; i < oct; i++) { s += a * (vnoise3(q) - 0.5); q = q * 2.03 + 7.1; a *= 0.5; }
  return s;
}
// Interleaved gradient noise, animated per frame for TAA.
fn ign(px: vec2f) -> f32 { return fract(52.9829189 * fract(dot(px, vec2f(0.06711056, 0.00583715)))); }
fn ignT(px: vec2f) -> f32 { return ign(px + 5.588238 * (frame.misc.x % 64.0)); }

// ---------- encoding ----------
fn octWrap(v: vec2f) -> vec2f { return (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v.xy >= vec2f(0.0)); }
fn octEncode(n: vec3f) -> vec2f {
  var p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
  if (n.z < 0.0) { p = octWrap(p); }
  return p;
}
fn octDecode(e: vec2f) -> vec3f {
  var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.0);
  n.x += select(t, -t, n.x >= 0.0);
  n.y += select(t, -t, n.y >= 0.0);
  return normalize(n);
}

// ---------- geometry helpers ----------
fn viewDepth(worldPos: vec3f) -> f32 { return dot(worldPos - frame.camPos.xyz, frame.camFwd.xyz); }
fn worldFromDepth(uv: vec2f, d: f32) -> vec3f {
  let ndc = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0);
  let w = frame.invViewProj * ndc;
  return w.xyz / w.w;
}
fn linearDepth(d: f32) -> f32 { return frame.camFwd.w / max(d, 1e-7); }

// Screen-space motion in UV units (current - previous), from unjittered clip positions.
fn velocityOf(curClip: vec4f, prevClip: vec4f) -> vec2f {
  let c = curClip.xy / curClip.w; let p = prevClip.xy / prevClip.w;
  return (c - p) * vec2f(0.5, -0.5);
}
fn staticVelocity(worldPos: vec3f) -> vec2f {
  return velocityOf(frame.viewProjNJ * vec4f(worldPos, 1.0), frame.prevViewProjNJ * vec4f(worldPos, 1.0));
}

// G-buffer outputs shared by all opaque and cutout materials.
struct GOut {
  @location(0) color: vec4f,   // HDR radiance (pre-exposed)
  @location(1) vel: vec2f,     // uv motion
  @location(2) normal: vec4f,  // xy oct normal, z = roughness, w = material class (0 default, 1 snow, 2 fur, 3 bark, 0.5 foliage)
};
// Ambient fraction of the last shadeStandard() call, exported in color alpha for ambient-only AO.
// alpha in [0.02, 0.98] encodes the fraction; 1.0 means unknown (custom lighting).
var<private> gAmbientFrac: f32 = -1.0;
// Custom lighting can declare its ambient share (ambient and total radiance) before calling gOut().
fn setAmbientFraction(ambient: vec3f, total: vec3f) {
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  gAmbientFrac = clamp(dot(ambient, lw) / max(dot(total, lw), 1e-6), 0.0, 1.0);
}
fn gOut(color: vec3f, vel: vec2f, n: vec3f, rough: f32, matClass: f32) -> GOut {
  var o: GOut;
  o.color = vec4f(color, select(1.0, 0.02 + 0.96 * gAmbientFrac, gAmbientFrac >= 0.0));
  o.vel = vel;
  o.normal = vec4f(octEncode(n), rough, matClass);
  return o;
}

// ---------- sky / ambient ----------
fn skyIrradiance(n: vec3f) -> vec3f {
  // returns outgoing radiance for a white lambertian surface (E/pi)
  var r = frame.sh[0].rgb * 0.282095;
  r += frame.sh[1].rgb * 0.488603 * n.y;
  r += frame.sh[2].rgb * 0.488603 * n.z;
  r += frame.sh[3].rgb * 0.488603 * n.x;
  r += frame.sh[4].rgb * 1.092548 * n.x * n.y;
  r += frame.sh[5].rgb * 1.092548 * n.y * n.z;
  r += frame.sh[6].rgb * 0.315392 * (3.0 * n.z * n.z - 1.0);
  r += frame.sh[7].rgb * 1.092548 * n.x * n.z;
  r += frame.sh[8].rgb * 0.546274 * (n.x * n.x - n.y * n.y);
  return max(r, vec3f(0.0));
}
// Light lost inside the denser stand around the clearing; fixed in the world.
fn standShade(p: vec3f) -> f32 {
  let q = vec2f(max(abs(p.x) - 3.0, 0.0), abs(p.z - 1.0)); let r = length(q) + 4.0 * (vnoise(p.xz * 0.1 + 40.0) - 0.5);
  return 1.0 - frame.lk[0].x * smoothstep(frame.lk[0].y, frame.lk[0].y + frame.lk[0].z, r);
}
// Directional form shared by every surface. fm[0]: direction of the bright sky around the sun, w = on.
fn fmOn(x: f32) -> f32 { return select(1.0, x, frame.fm[0].w > 0.0); }
// -1 turned away from the key .. 1 facing it
fn fmSide(n: vec3f) -> f32 { return clamp(dot(n, frame.fm[0].xyz), -1.0, 1.0); }
// gain and tint of soft light: warmer and brighter toward the key, dimmer and cooler away from it
fn fmFill(s: f32, k: f32, warm: f32, cool: f32) -> vec3f {
  let t = mix(mix(vec3f(1.0), vec3f(0.86, 0.99, 1.2), cool * saturate(-s)), mix(vec3f(1.0), vec3f(1.16, 0.98, 0.80), warm), saturate(s));
  return t / dot(t, vec3f(0.2126, 0.7152, 0.0722)) * exp2(s * k);
}
fn lookTrim(c: vec3f, g: f32, s: f32) -> vec3f { return max(mix(vec3f(dot(c, vec3f(0.2126, 0.7152, 0.0722))), c, s), vec3f(0.0)) * g; }
fn skyRadiance(d: vec3f) -> vec3f { return textureSampleLevel(skyCube, linearSmp, d, 0.0).rgb; }
fn skyRadianceLod(d: vec3f, lod: f32) -> vec3f { return textureSampleLevel(skyCube, linearSmp, d, lod).rgb; }

// ---------- shadows ----------
fn cascadeIndex(vd: f32) -> i32 {
  if (vd < frame.cascadeSplits.x) { return 0; }
  if (vd < frame.cascadeSplits.y) { return 1; }
  if (vd < frame.cascadeSplits.z) { return 2; }
  return 3;
}
const POISSON = array<vec2f, 16>(
  vec2f(-0.94201624, -0.39906216), vec2f(0.94558609, -0.76890725), vec2f(-0.09418410, -0.92938870), vec2f(0.34495938, 0.29387760),
  vec2f(-0.91588581, 0.45771432), vec2f(-0.81544232, -0.87912464), vec2f(-0.38277543, 0.27676845), vec2f(0.97484398, 0.75648379),
  vec2f(0.44323325, -0.97511554), vec2f(0.53742981, -0.47373420), vec2f(-0.26496911, -0.41893023), vec2f(0.79197514, 0.19090188),
  vec2f(-0.24188840, 0.99706507), vec2f(-0.81409955, 0.91437590), vec2f(0.19984126, 0.78641367), vec2f(0.14383161, -0.14100790));

fn shadowCascade(ci: i32, worldPos: vec3f, n: vec3f, rot: f32, softness: f32) -> f32 {
  let texel = frame.cascadeTexel[ci];
  let nl = dot(n, frame.sunDir.xyz);
  let offs = n * texel * (1.5 + 1.5 * (1.0 - abs(nl))) ;
  let sp = frame.shadowMat[ci] * vec4f(worldPos + offs, 1.0);
  let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  let z = sp.z + texel * 0.5 / frame.cascadeDepth[ci];
  let radius = softness / f32(${SHADOW_SIZE});
  let cs = cos(rot); let sn = sin(rot);
  var s = 0.0;
  for (var i = 0; i < 12; i++) {
    let p = POISSON[i];
    let o = vec2f(p.x * cs - p.y * sn, p.x * sn + p.y * cs) * radius;
    s += textureSampleCompareLevel(shadowMap, shadowSmp, uv + o, ci, z);
  }
  return s / 12.0;
}

// Sun visibility with cascade blending. px = fragment pixel coords for rotation noise.
fn sunShadow(worldPos: vec3f, n: vec3f, px: vec2f) -> f32 {
  let vd = viewDepth(worldPos);
  let ci = cascadeIndex(vd);
  let rot = ignT(px) * TAU;
  let soft = frame.params.x;
  var s = shadowCascade(ci, worldPos, n, rot, soft);
  let split = frame.cascadeSplits[ci];
  let blendStart = split * 0.88;
  if (vd > blendStart && ci < 3) {
    let s2 = shadowCascade(ci + 1, worldPos, n, rot, soft);
    s = mix(s, s2, (vd - blendStart) / (split - blendStart));
  }
  if (ci == 3) { s = mix(s, 1.0, smoothstep(split * 0.85, split, vd)); }
  return s;
}
// Cheap single-tap version for volumetrics and particles.
fn sunShadowCheap(worldPos: vec3f) -> f32 {
  let vd = viewDepth(worldPos);
  let ci = cascadeIndex(vd);
  let sp = frame.shadowMat[ci] * vec4f(worldPos, 1.0);
  let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || sp.z < 0.0) { return 1.0; }
  return textureSampleCompareLevel(shadowMap, shadowSmp, uv, ci, sp.z);
}

// ---------- BRDF ----------
fn D_GGX(nh: f32, a: f32) -> f32 { let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
fn V_Smith(nv: f32, nl: f32, a: f32) -> f32 {
  let a2 = a * a;
  let gv = nl * sqrt(nv * nv * (1.0 - a2) + a2);
  let gl = nv * sqrt(nl * nl * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-5);
}
fn F_Schlick(f0: vec3f, vh: f32) -> vec3f { return f0 + (1.0 - f0) * pow(1.0 - vh, 5.0); }
fn F_Schlick1(f0: f32, vh: f32) -> f32 { return f0 + (1.0 - f0) * pow(1.0 - vh, 5.0); }

fn specGGX(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l);
  let nl = max(dot(n, l), 0.0); let nv = max(dot(n, v), 1e-4);
  let a = max(rough * rough, 0.002);
  return D_GGX(max(dot(n, h), 0.0), a) * V_Smith(nv, nl, a) * F_Schlick(f0, max(dot(v, h), 0.0)) * nl;
}

// Standard lit surface: lambert + GGX sun + SH ambient + sky specular approximation.
fn shadeStandard(albedo: vec3f, n: vec3f, v: vec3f, rough: f32, f0: f32, shadow: f32, ao: f32) -> vec3f {
  let l = frame.sunDir.xyz;
  let nl = max(dot(n, l), 0.0);
  let sun = frame.sunColor.rgb * shadow;
  var c = albedo / PI * nl * sun;
  c += specGGX(n, v, l, rough, vec3f(f0)) * sun;
  let amb = albedo * skyIrradiance(n) * ao;
  let r = reflect(-v, n);
  let fr = F_Schlick(vec3f(f0), max(dot(n, v), 0.0)) * (1.0 - rough);
  let ambS = amb + skyRadianceLod(r, rough * 6.0) * fr * ao;
  c += ambS;
  setAmbientFraction(ambS, c);
  return c;
}

// ---------- participating media ----------
fn phaseHG(cosT: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * cosT, 1e-4), 1.5));
}
fn fogDensityAt(p: vec3f) -> f32 {
  let h = max(p.y - frame.fogParams.z, 0.0);
  return frame.fogParams.x * exp(-h * frame.fogParams.y);
}
// Analytic height-fog transmittance between camera and p (no shadows).
fn fogTransmittance(p: vec3f) -> f32 {
  let ro = frame.camPos.xyz; let rd = p - ro; let d = length(rd);
  let k = frame.fogParams.y;
  let h0 = ro.y - frame.fogParams.z;
  let kdy = k * rd.y;
  var integ: f32;
  if (abs(kdy) > 1e-4) { integ = exp(-k * h0) * (1.0 - exp(-kdy)) / kdy; } else { integ = exp(-k * h0); }
  return exp(-frame.fogParams.x * max(integ, 0.0) * d);
}
${EX_WGSL}`;

export const SHADOW_PASS_WGSL = /* wgsl */ `
@group(1) @binding(0) var<uniform> shadowPass: ShadowPass;
`;
