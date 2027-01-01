export const FRAME_WGSL = `
const PI: f32 = 3.14159265359;
const TAU: f32 = 6.28318530718;

struct Frame {
  view: mat4x4f,
  proj: mat4x4f,
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  invView: mat4x4f,
  invProj: mat4x4f,
  shadowMat: array<mat4x4f, 2>,
  camPos: vec4f,      //
  camFwd: vec4f,      //
  sunDir: vec4f,      //
  sunDirAir: vec4f,   //
  sunColor: vec4f,    //
  resolution: vec4f,  //
  timing: vec4f,      //
  surge: vec4f,       //
  shadowParams: vec4f,//
  water: array<vec4f, 8>, //
  misc: vec4f,
  look: array<vec4f, 14>, //
};

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var shadowMap: texture_depth_2d_array;
@group(0) @binding(2) var shadowSampler: sampler_comparison;
@group(0) @binding(3) var linearClamp: sampler;
@group(0) @binding(4) var linearRepeat: sampler;

fn frameTime() -> f32 { return frame.camPos.w; }
fn loopPhase() -> f32 { return frame.camFwd.w; }
//
fn loopRate(cycles: f32) -> f32 { return TAU * cycles / frame.timing.x; }
`;

export const NOISE_WGSL = `
fn hash11(p: f32) -> f32 { var x = fract(p * 0.1031); x *= x + 33.33; x *= x + x; return fract(x); }
fn hash12(p: vec2f) -> f32 { var p3 = fract(vec3f(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
fn hash13(p: vec3f) -> f32 { var p3 = fract(p * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
fn hash22(p: vec2f) -> vec2f { var p3 = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
fn hash33(p: vec3f) -> vec3f { var p3 = fract(p * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }

fn vnoise2(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2f(1, 0)), u.x), mix(hash12(i + vec2f(0, 1)), hash12(i + vec2f(1, 1)), u.x), u.y);
}
fn vnoise3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(hash13(i), hash13(i + vec3f(1, 0, 0)), u.x), mix(hash13(i + vec3f(0, 1, 0)), hash13(i + vec3f(1, 1, 0)), u.x), u.y);
  let b = mix(mix(hash13(i + vec3f(0, 0, 1)), hash13(i + vec3f(1, 0, 1)), u.x), mix(hash13(i + vec3f(0, 1, 1)), hash13(i + vec3f(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
fn gnoise2(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let ga = hash22(i) * 2.0 - 1.0; let gb = hash22(i + vec2f(1, 0)) * 2.0 - 1.0;
  let gc = hash22(i + vec2f(0, 1)) * 2.0 - 1.0; let gd = hash22(i + vec2f(1, 1)) * 2.0 - 1.0;
  return mix(mix(dot(ga, f), dot(gb, f - vec2f(1, 0)), u.x), mix(dot(gc, f - vec2f(0, 1)), dot(gd, f - vec2f(1, 1)), u.x), u.y) * 1.4;
}
fn fbm2(p: vec2f, oct: i32) -> f32 {
  var s = 0.0; var a = 0.5; var q = p; var n = 0.0;
  for (var i = 0; i < oct; i++) { s += a * vnoise2(q); n += a; a *= 0.5; q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 17.1; }
  return s / n;
}
fn fbm3(p: vec3f, oct: i32) -> f32 {
  var s = 0.0; var a = 0.5; var q = p; var n = 0.0;
  for (var i = 0; i < oct; i++) { s += a * vnoise3(q); n += a; a *= 0.5; q = q * 2.03 + vec3f(17.1, 3.7, 9.2); }
  return s / n;
}
//
fn worley2(p: vec2f) -> vec3f {
  let i = floor(p); let f = fract(p);
  var f1 = 8.0; var f2 = 8.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y)); let o = hash22(i + g); let r = g + o - f; let d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; id = hash12(i + g + 7.7); } else if (d < f2) { f2 = d; }
  } }
  return vec3f(sqrt(f1), sqrt(f2), id);
}
fn worley3(p: vec3f) -> vec3f {
  let i = floor(p); let f = fract(p);
  var f1 = 8.0; var f2 = 8.0; var id = 0.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec3f(f32(x), f32(y), f32(z)); let o = hash33(i + g); let r = g + o - f; let d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; id = hash13(i + g + 7.7); } else if (d < f2) { f2 = d; }
  } } }
  return vec3f(sqrt(f1), sqrt(f2), id);
}
fn luminance(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn srgbToLinear(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn linearToSrgb(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
`;

const SHADOW_TAP_COUNT = 12,
  SHADOW_SEARCH_COUNT = 5;
const shadowTaps = (n, phase, scale, body) =>
  Array.from({ length: n }, (_, i) => {
    const a = i * 2.39996323,
      r = Math.sqrt((i + phase) / n);
    return `  { let o = vec2f(${(Math.cos(a) * r).toFixed(7)}, ${(Math.sin(a) * r).toFixed(7)}) * ${scale}; ${body} }`;
  }).join('\n');

export const SHADOW_WGSL = `
//
//
const SHADOW_TAPS: i32 = ${SHADOW_TAP_COUNT};
const SHADOW_SPREAD: f32 = 0.018; //

//
fn shadowDepthScale(cascade: i32) -> f32 {
  let m = frame.shadowMat[cascade];
  return length(vec3f(m[0].z, m[1].z, m[2].z));
}

fn shadowCascade(worldPos: vec3f, N: vec3f, cascade: i32, softness: f32) -> f32 {
  let texel = select(frame.shadowParams.y, frame.shadowParams.z, cascade == 1);
  let m = frame.shadowMat[cascade];
  let ndl = clamp(dot(N, frame.sunDir.xyz), 0.0, 1.0);
  let offset = N * texel * (0.6 + 1.4 * (1.0 - ndl));
  let lp = m * vec4f(worldPos + offset, 1.0);
  let uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || lp.z > 1.0) { return -1.0; }
  let dims = vec2f(textureDimensions(shadowMap));
  let zScale = shadowDepthScale(cascade);
  //
  let rx = vec3f(m[0].x, m[1].x, m[2].x);
  let ry = vec3f(m[0].y, m[1].y, m[2].y);
  let rz = vec3f(m[0].z, m[1].z, m[2].z);
  let nl = vec3f(dot(rx, N) / dot(rx, rx), dot(ry, N) / dot(ry, ry), dot(rz, N) / dot(rz, rz));
  let nz = select(min(nl.z, -0.15 * length(nl)), max(nl.z, 0.15 * length(nl)), nl.z >= 0.0);
  var grad = vec2f(-nl.x / nz * 2.0, nl.y / nz * 2.0);
  let gMax = 6.0 * zScale * texel * dims.x;
  grad = clamp(grad, vec2f(-gMax), vec2f(gMax));
  let bias = zScale * texel * 0.75;
  //
  //
  let mPerUv = texel * dims.x;
  let search = 0.12 / mPerUv;
  var bsum = 0.0; var bn = 0.0;
${shadowTaps(SHADOW_SEARCH_COUNT, 0, 'search', 'let tc = clamp(vec2i((uv + o) * dims), vec2i(0), vec2i(dims) - 1); let gap = (lp.z + dot(grad, o) - textureLoad(shadowMap, tc, cascade, 0)) / zScale; if (gap > 0.05) { bsum += gap; bn += 1.0; }')}
  let pen = min(bsum / max(bn, 1.0) * SHADOW_SPREAD, 0.12) / texel;
  let radius = max(max(softness, 1.0), pen) / dims;
  var s = 0.0;
${shadowTaps(SHADOW_TAP_COUNT, 0.5, 'radius', 's += textureSampleCompareLevel(shadowMap, shadowSampler, uv + o, cascade, lp.z + dot(grad, o) - bias);')}
  return s / f32(SHADOW_TAPS);
}

//
//
//
//
fn sunShadowSoft(worldPos: vec3f, N: vec3f, softness: f32) -> f32 {
  if (frame.shadowParams.w < 0.5) { return 1.0; }
  let d = distance(worldPos, frame.camPos.xyz);
  var c = select(1, 0, d < frame.shadowParams.x);
  var a = 0.0; var blend = -1.0;
  loop {
    let b = shadowCascade(worldPos, N, c, softness);
    if (c == 1) {
      let far = select(b, 1.0, b < 0.0);
      if (blend < 0.0) { return far; }
      return mix(a, far, blend);
    }
    if (b >= 0.0) {
      blend = smoothstep(frame.shadowParams.x * 0.8, frame.shadowParams.x, d);
      if (blend <= 0.0) { return b; }
      a = b;
    }
    c = 1;
  }
  return 1.0;
}
fn sunShadow(worldPos: vec3f, N: vec3f) -> f32 { return sunShadowSoft(worldPos, N, 2.0); }
//
fn sunShadowTap(worldPos: vec3f) -> f32 {
  if (frame.shadowParams.w < 0.5) { return 1.0; }
  var c = 0;
  if (distance(worldPos, frame.camPos.xyz) > frame.shadowParams.x) { c = 1; }
  let lp = frame.shadowMat[c] * vec4f(worldPos, 1.0);
  let uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || lp.z > 1.0) { return 1.0; }
  let texel = select(frame.shadowParams.y, frame.shadowParams.z, c == 1);
  return textureSampleCompareLevel(shadowMap, shadowSampler, uv, c, lp.z - shadowDepthScale(c) * texel * 1.5);
}
`;

export const DEFAULT_LIGHTING_WGSL = `
fn sunIrradiance(worldPos: vec3f) -> vec3f {
  let depth = max(-worldPos.y, 0.0);
  let ext = frame.water[0].xyz;
  return frame.sunColor.rgb * frame.sunDir.w * exp(-ext * depth / max(frame.sunDir.y, 0.2));
}
fn causticFactor(worldPos: vec3f, N: vec3f) -> vec3f {
  let p = worldPos.xz * 1.3 + worldPos.y * 0.2;
  let t = loopPhase() * TAU;
  var c = 0.0;
  for (var i = 0; i < 3; i++) {
    let fi = f32(i);
    let q = p * (1.0 + fi * 0.7) + vec2f(sin(t + fi), cos(t * 2.0 + fi * 1.7)) * 0.6;
    let w = worley2(q + vec2f(gnoise2(q * 0.7 + fi), gnoise2(q * 0.7 - fi)) * 0.8);
    c += pow(1.0 - smoothstep(0.0, 0.35, w.y - w.x), 3.0) * (0.6 - fi * 0.15);
  }
  return vec3f(0.55 + c * 1.6);
}
fn ambientIrradiance(worldPos: vec3f, N: vec3f) -> vec3f {
  let depth = max(-worldPos.y, 0.0);
  let down = frame.water[1].xyz * exp(-frame.water[2].xyz * depth);
  let up = frame.water[3].xyz * exp(-frame.water[2].xyz * depth);
  return mix(up, down, N.y * 0.5 + 0.5) * PI;
}
fn mediumTransmittance(worldPos: vec3f) -> vec3f {
  return exp(-frame.water[0].xyz * distance(worldPos, frame.camPos.xyz));
}
fn backgroundRadiance(dir: vec3f) -> vec3f {
  let depth = max(-frame.camPos.y, 0.0);
  let base = frame.water[1].xyz * exp(-frame.water[2].xyz * depth);
  let up = clamp(dir.y, -1.0, 1.0);
  return base * (0.55 + 0.9 * smoothstep(-0.3, 1.0, up)) ;
}
fn applyMediumForward(color: vec3f, worldPos: vec3f) -> vec3f {
  let T = mediumTransmittance(worldPos);
  let dir = normalize(worldPos - frame.camPos.xyz);
  return color * T + backgroundRadiance(dir) * (1.0 - T);
}
fn applyMedium(color: vec3f, worldPos: vec3f) -> vec3f { return applyMediumForward(color, worldPos); }
fn surfaceSurge(worldPos: vec3f) -> vec3f { return frame.surge.xyz; }
`;

export const BRDF_WGSL = `
struct Surface {
  albedo: vec3f,
  normal: vec3f,
  roughness: f32,
  specular: f32,      //
  metallic: f32,
  ao: f32,
  translucency: f32,  //
  emission: vec3f,
  sheen: f32,
};

//
fn defaultSurface(albedo: vec3f, n: vec3f) -> Surface {
  var s: Surface;
  s.albedo = albedo; s.normal = n; s.roughness = 0.6; s.specular = 0.03; s.metallic = 0.0;
  s.ao = 1.0; s.translucency = 0.0; s.emission = vec3f(0.0); s.sheen = 0.0;
  return s;
}

fn dGGX(nh: f32, a: f32) -> f32 { let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
//
fn vSmith(nv: f32, nl: f32, a: f32) -> f32 {
  let a2 = a * a;
  let gv = nl * sqrt(nv * nv * (1.0 - a2) + a2);
  let gl = nv * sqrt(nl * nl * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-5);
}
fn fSchlick(f0: vec3f, vh: f32) -> vec3f { return f0 + (1.0 - f0) * pow(1.0 - vh, 5.0); }
//
fn fSchlickF90(f0: vec3f, f90: f32, vh: f32) -> vec3f { return f0 + (max(vec3f(f90), f0) - f0) * pow(1.0 - vh, 5.0); }
//
fn sheenCharlie(nh: f32, nl: f32, nv: f32, rough: f32) -> f32 {
  let invA = 1.0 / max(rough * rough, 0.07);
  let sin2 = max(1.0 - nh * nh, 0.0078125);
  let d = (2.0 + invA) * pow(sin2, invA * 0.5) / TAU;
  let v = 1.0 / (4.0 * (nl + nv - nl * nv) + 1e-4);
  return d * v;
}

//
fn lightSurface(sIn: Surface, worldPos: vec3f) -> vec3f {
  //
  //
  var s = sIn;
  s.albedo = clamp(s.albedo, vec3f(0.0), vec3f(1.0));
  s.specular = clamp(s.specular, 0.0, 1.0);
  s.metallic = clamp(s.metallic, 0.0, 1.0);
  s.ao = clamp(s.ao, 0.0, 1.0);
  s.translucency = clamp(s.translucency, 0.0, 1.0);
  s.sheen = clamp(s.sheen, 0.0, 1.0);
  s.emission = max(s.emission, vec3f(0.0));
  let N = normalize(s.normal);
  let V = normalize(frame.camPos.xyz - worldPos);
  let L = frame.sunDir.xyz;
  let nlRaw = dot(N, L);
  let nl = max(nlRaw, 0.0);
  let nv = max(dot(N, V), 1e-3);
  let H = normalize(V + L);
  let nh = max(dot(N, H), 0.0);
  let rough = clamp(s.roughness, 0.08, 1.0);
  let a = rough * rough;
  let f0d = 0.08 * s.specular;
  let f0 = mix(vec3f(f0d), s.albedo, s.metallic);
  let f90 = mix(clamp(f0d * 25.0, 0.0, 1.0), 1.0, s.metallic);
  let F = fSchlickF90(f0, f90, max(dot(V, H), 0.0));
  let spec = dGGX(nh, a) * vSmith(nv, nl, a) * F;
  let kd = (1.0 - F) * (1.0 - s.metallic);
  let shadow = sunShadow(worldPos, N);
  let sun = sunIrradiance(worldPos) * causticFactor(worldPos, N) * shadow;
  var col = (kd * s.albedo / PI + spec) * sun * nl;
  if (s.sheen > 0.0) {
    col += s.sheen * mix(s.albedo, vec3f(1.0), 0.25) * sheenCharlie(nh, nl, nv, max(rough, 0.3)) * sun * nl;
  }
  //
  if (s.translucency > 0.0) {
    let back = max(-nlRaw, 0.0) * 0.6 + 0.4 * pow(max(dot(V, -L), 0.0), 4.0);
    let wrap = max((nlRaw + 0.5) / 1.5, 0.0) - nl;
    col += s.albedo * s.translucency * sunIrradiance(worldPos) * mix(1.0, shadow, 0.7) * (back + max(wrap, 0.0)) / PI;
  }
  //
  let amb = ambientIrradiance(worldPos, N);
  col += kd * s.albedo * amb / PI * s.ao;
  let R = reflect(-V, N);
  let ambSpec = ambientIrradiance(worldPos, R) / PI;
  let fs = f0 + (max(vec3f((1.0 - rough) * f90), f0) - f0) * pow(1.0 - nv, 5.0);
  col += ambSpec * fs * s.ao * (1.0 - rough * 0.7);
  col += s.sheen * s.albedo * amb / PI * pow(1.0 - nv, 3.0) * s.ao;
  col += s.emission;
  return col;
}

fn shadeSurface(s: Surface, worldPos: vec3f) -> vec3f { return applyMedium(lightSurface(s, worldPos), worldPos); }
fn shadeSurfaceForward(s: Surface, worldPos: vec3f) -> vec3f { return applyMediumForward(lightSurface(s, worldPos), worldPos); }
`;
