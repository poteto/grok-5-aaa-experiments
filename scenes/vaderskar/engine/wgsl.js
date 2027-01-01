import { FRAME_WGSL } from './frame.js';

export const DEBUG_VIEWS = [
  'albedo',
  'normal',
  'lighting',
  'shadow',
  'ambient',
  'direct',
  'ao',
  'roughness',
  'cascade',
  'clay',
];

export const SHARED_BINDINGS = [
  ['frame', 'uniform', 'Frame'],
  ['vk_L', 'uniform', 'vk_Light'],
  ['sLinear', 'sampler'],
  ['sRepeat', 'sampler'],
  ['sAniso', 'sampler'],
  ['vk_sCmp', 'cmp'],
  ['vk_sSky', 'sampler'],
  ['vk_tShadow', 'depthArray'],
  ['vk_tSky', 'tex'],
  ['vk_tEnv', 'tex'],
  ['vk_tHeight', 'utex'],
  ['vk_tCover', 'texArray'],
  ['vk_tNoise', 'tex'],
  ['vk_tScene', 'tex'],
  ['vk_tDepth', 'depth'],
  ['vk_tReflect', 'tex'],
  ['vk_tGI0', 'tex3'],
  ['vk_tGI1', 'tex3'],
  ['vk_tGI2', 'tex3'],
  ['vk_tGround', 'tex'],
  ['vk_tScreen', 'tex'],
  ['vk_tAux0', 'texArray'],
  ['vk_tAux1', 'tex3'],
  ['vk_P', 'uniform', 'array<vec4f, 256>'],
  ['vk_tHeightD', 'utexArray'],
  ['vk_tLayer', 'texArray'],
  ['vk_tCoast', 'tex'],
  ['vk_tFar', 'tex'],
  ['vk_tSky2', 'texArray'],
  ['vk_tSh0', 'texArray'],
  ['vk_tSh1', 'depthArray'],
  ['vk_tGI3', 'texArray'],
  ['vk_tScreen2', 'texArray'],
];
const TYPE = {
  sampler: 'sampler',
  cmp: 'sampler_comparison',
  depthArray: 'texture_depth_2d_array',
  depth: 'texture_depth_2d',
  tex: 'texture_2d<f32>',
  utex: 'texture_2d<f32>',
  utexArray: 'texture_2d_array<f32>',
  texArray: 'texture_2d_array<f32>',
  tex3: 'texture_3d<f32>',
};

export function sharedLayoutEntries() {
  const vis = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
  return SHARED_BINDINGS.map(([, k], binding) => {
    const e = { binding, visibility: vis };
    if (k === 'uniform') e.buffer = { type: 'uniform' };
    else if (k === 'sampler') e.sampler = { type: 'filtering' };
    else if (k === 'cmp') e.sampler = { type: 'comparison' };
    else
      e.texture = {
        sampleType:
          k === 'depthArray' || k === 'depth'
            ? 'depth'
            : k === 'utex' || k === 'utexArray'
              ? 'unfilterable-float'
              : 'float',
        viewDimension: { depthArray: '2d-array', texArray: '2d-array', utexArray: '2d-array', tex3: '3d' }[k] || '2d',
      };
    return e;
  });
}

const DECL = SHARED_BINDINGS.map(
  ([n, k, t], i) => `@group(0) @binding(${i}) var${k === 'uniform' ? '<uniform>' : ''} ${n}: ${t || TYPE[k]};`,
).join('\n');

export const CORE_WGSL = /* wgsl */ `
${FRAME_WGSL}
struct vk_Light {
  sh: array<vec4f, 9>,
  casc: array<mat4x4f, 6>,
  cascInfo: array<vec4f, 6>,
  shadow: vec4f,
  air: vec4f,
  air2: vec4f,
  misc: vec4f,
  misc2: vec4f,
  clip: vec4f,
  gi: array<vec4f, 8>,
  ext: array<vec4f, 16>,
  sky: array<vec4f, 8>,
  shx: array<vec4f, 8>,
  brdf: array<vec4f, 8>,
  screen: array<vec4f, 8>,
  gi2: array<vec4f, 8>,
  gi3: array<vec4f, 32>,
  cv: array<vec4f, 16>,
};
${DECL}

const VK_PI = 3.14159265;
const VK_TAU = 6.2831853;
const VIEW_MAIN = 0.0; const VIEW_SHADOW = 1.0; const VIEW_REFLECTION = 2.0; const VIEW_BAKE = 3.0;

fn vkLuma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn vkHash(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w;
}
fn vkHash2(p: vec2i) -> f32 {
  return f32(vkHash(bitcast<u32>(p.x) ^ vkHash(bitcast<u32>(p.y) + 1013904223u)) >> 8u) / 16777216.0;
}
fn vkHash3(p: vec3i) -> f32 {
  return f32(vkHash(bitcast<u32>(p.x) ^ vkHash(bitcast<u32>(p.y) ^ vkHash(bitcast<u32>(p.z)))) >> 8u) / 16777216.0;
}
fn vk_ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn frameNoise(px: vec2f) -> f32 { return vk_ign(floor(px) + 5.588238 * (frame.frameIndex % 64.0)); }
fn noiseTex(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(vk_tNoise, sRepeat, uv, lod); }

fn toClip(p: vec3f) -> vec4f { return frame.viewProj * vec4f(p, 1.0); }
fn isShadowView() -> bool { return frame.viewKind == VIEW_SHADOW; }
fn isMainView() -> bool { return frame.viewKind == VIEW_MAIN; }
fn viewDir(p: vec3f) -> vec3f { return normalize(frame.camPos - p); }
fn pixelSize(p: vec3f) -> f32 {
  return select(distance(p, frame.camPos) * frame.pixelAngle, frame.texelSize, frame.texelSize > 0.0);
}
fn screenUV(fragCoord: vec4f) -> vec2f { return fragCoord.xy * frame.invResolution; }
fn worldToUV(p: vec3f) -> vec2f { let c = frame.viewProj * vec4f(p, 1.0); return c.xy / c.w * vec2f(0.5, -0.5) + 0.5; }
fn linearDepth(d: f32) -> f32 { return frame.near / max(d, 1e-9); }
fn worldFromDepth(uv: vec2f, d: f32) -> vec3f {
  let q = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, max(d, 1e-7), 1.0); return q.xyz / q.w;
}
fn viewRay(uv: vec2f) -> vec3f { return normalize(worldFromDepth(uv, 0.5) - frame.camPos); }
fn vk_px(p: vec3f) -> vec2f { return floor(worldToUV(p) * frame.resolution); }
fn motionVector(p: vec3f, prevP: vec3f) -> vec2f {
  let a = frame.viewProjStable * vec4f(p, 1.0); let b = frame.prevViewProj * vec4f(prevP, 1.0);
  if (b.w <= 1e-4 || a.w <= 1e-4) { return vec2f(0.0); }
  return (b.xy / b.w - a.xy / a.w) * vec2f(0.5, -0.5);
}
fn vk_objMotion(p: vec3f, prevP: vec3f) -> vec2f {
  if (all(p == prevP)) { return vec2f(0.0); }
  let a = frame.prevViewProj * vec4f(p, 1.0); let b = frame.prevViewProj * vec4f(prevP, 1.0);
  if (b.w <= 1e-4 || a.w <= 1e-4) { return vec2f(0.0); }
  return (b.xy / b.w - a.xy / a.w) * vec2f(0.5, -0.5);
}

fn windGust(xz: vec2f, t: f32) -> f32 {
  let q = xz - frame.windDir * (t * max(frame.windSpeed, 0.5) * 1.1);
  let side = vec2f(-frame.windDir.y, frame.windDir.x);
  let r = vec2f(dot(q, frame.windDir), dot(q, side));
  let a = textureSampleLevel(vk_tNoise, sRepeat, r / vec2f(160.0, 260.0), 0.0).r;
  let b = textureSampleLevel(vk_tNoise, sRepeat, r / vec2f(47.0, 71.0) + vec2f(t * 0.013, 0.37), 0.0).g;
  return clamp(0.25 + 1.5 * (a * 0.65 + b * 0.35), 0.0, 1.6);
}
fn windAt(p: vec3f, t: f32) -> vec3f {
  let g = windGust(p.xz, t) * frame.windSpeed; return vec3f(frame.windDir.x * g, 0.0, frame.windDir.y * g);
}

struct Cover { rock: f32, grass: f32, dry: f32, shrub: f32, forest: f32, path: f32, shore: f32, built: f32 };
fn terrainUV(xz: vec2f) -> vec2f { return (xz - frame.terrainMin) * frame.terrainInvSize; }
fn vk_h(i: vec2i, n: vec2i) -> f32 { return textureLoad(vk_tHeight, clamp(i, vec2i(0), n - 1), 0).r; }
fn vk_hd(i: vec2i, n: vec2i, l: i32) -> f32 { return textureLoad(vk_tHeightD, clamp(i, vec2i(0), n - 1), l, 0).r; }
fn vk_detail(xz: vec2f) -> i32 {
  for (var l = 0; l < 4; l++) {
    let r = frame.reserved[l]; if (r.z <= 0.0) { break; }
    let uv = (xz - r.xy) * r.zw; if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0))) { return l; }
  }
  return -1;
}
fn vk_far(xz: vec2f) -> vec2f {
  let r = frame.reserved[5]; let uv = (xz - r.xy) * r.z;
  if (r.z <= 0.0 || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec2f(-16.0, 0.0); }
  return textureSampleLevel(vk_tFar, sLinear, uv, 0.0).xy;
}
fn insideTerrain(xz: vec2f) -> bool { let uv = terrainUV(xz); return all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0)); }
fn terrainHeight(xz: vec2f) -> f32 {
  let l = vk_detail(xz);
  if (l >= 0) {
    let r = frame.reserved[l]; let n = vec2i(textureDimensions(vk_tHeightD));
    let s = clamp((xz - r.xy) * r.zw * vec2f(n) - 0.5, vec2f(0.0), vec2f(n - 1));
    let i = vec2i(floor(s)); let w = s - floor(s);
    return mix(mix(vk_hd(i, n, l), vk_hd(i + vec2i(1, 0), n, l), w.x), mix(vk_hd(i + vec2i(0, 1), n, l), vk_hd(i + vec2i(1, 1), n, l), w.x), w.y);
  }
  let tuv = terrainUV(xz);
  if (frame.reserved[5].z > 0.0 && (any(tuv < vec2f(0.0)) || any(tuv > vec2f(1.0)))) { return vk_far(xz).x; }
  let n = vec2i(textureDimensions(vk_tHeight));
  let s = clamp(tuv * vec2f(n) - 0.5, vec2f(0.0), vec2f(n - 1));
  let i = vec2i(floor(s)); let w = s - floor(s);
  return mix(mix(vk_h(i, n), vk_h(i + vec2i(1, 0), n), w.x), mix(vk_h(i + vec2i(0, 1), n), vk_h(i + vec2i(1, 1), n), w.x), w.y);
}
fn terrainNormal(xz: vec2f) -> vec3f {
  let l = vk_detail(xz); var e = frame.terrainTexel;
  if (l >= 0) { e = frame.reserved[4][l]; } else if (frame.reserved[5].z > 0.0 && !insideTerrain(xz)) { e = frame.reserved[5].w; }
  return normalize(vec3f(terrainHeight(xz - vec2f(e, 0.0)) - terrainHeight(xz + vec2f(e, 0.0)), 2.0 * e, terrainHeight(xz - vec2f(0.0, e)) - terrainHeight(xz + vec2f(0.0, e))));
}
fn terrainCover(xz: vec2f) -> Cover {
  let uv = terrainUV(xz);
  if (frame.reserved[5].z > 0.0 && !insideTerrain(xz)) {
    let f = vk_far(xz); let up = step(0.0, f.x);
    return Cover(mix(1.0, 1.0 - 0.7 * f.y, up), 0.5 * f.y * up, 0.6 * up, 0.2 * f.y * up, f.y * up, 0.0, 1.0 - saturate(f.x / 1.5), 0.0);
  }
  let a = textureSampleLevel(vk_tCover, sLinear, uv, 0, 0.0);
  let b = textureSampleLevel(vk_tCover, sLinear, uv, 1, 0.0);
  return Cover(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w);
}
fn coastDist(xz: vec2f) -> f32 { return textureSampleLevel(vk_tCoast, sLinear, terrainUV(xz), 0.0).r; }
fn groundCanopy(xz: vec2f) -> vec4f { return textureSampleLevel(vk_tLayer, sLinear, terrainUV(xz), 0, 0.0); }
fn groundSurface(xz: vec2f) -> vec4f { return textureSampleLevel(vk_tLayer, sLinear, terrainUV(xz), 1, 0.0); }
fn waterDepth(xz: vec2f) -> f32 { return max(frame.seaLevel - terrainHeight(xz), 0.0); }

fn sceneColor(uv: vec2f) -> vec3f { return textureSampleLevel(vk_tScene, sLinear, uv, 0.0).rgb; }
fn sceneColorLod(uv: vec2f, lod: f32) -> vec3f { return textureSampleLevel(vk_tScene, sLinear, uv, lod).rgb; }
fn sceneDepthRaw(uv: vec2f) -> f32 {
  let n = vec2i(textureDimensions(vk_tDepth));
  return textureLoad(vk_tDepth, clamp(vec2i(uv * vec2f(n)), vec2i(0), n - 1), 0);
}
fn sceneDepth(uv: vec2f) -> f32 { let d = sceneDepthRaw(uv); return select(linearDepth(d), 1e6, d <= 0.0); }
fn sceneWorldPos(uv: vec2f) -> vec3f { return worldFromDepth(uv, sceneDepthRaw(uv)); }
fn reflectionAt(uv: vec2f) -> vec4f { return textureSampleLevel(vk_tReflect, sLinear, uv, 0.0) * vk_L.misc.w; }
fn reflectionAtLod(uv: vec2f, lod: f32) -> vec4f {
  return textureSampleLevel(vk_tReflect, sLinear, uv, lod) * vk_L.misc.w;
}
`;

export const NOISE_WGSL = /* wgsl */ `
fn vkNoise(p: vec2f) -> f32 { let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(vkHash2(i), vkHash2(i + vec2i(1, 0)), u.x), mix(vkHash2(i + vec2i(0, 1)), vkHash2(i + vec2i(1, 1)), u.x), u.y);
}
fn vkNoise3(p: vec3f) -> f32 { let i = vec3i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(vkHash3(i), vkHash3(i + vec3i(1, 0, 0)), u.x), mix(vkHash3(i + vec3i(0, 1, 0)), vkHash3(i + vec3i(1, 1, 0)), u.x), u.y);
  let b = mix(mix(vkHash3(i + vec3i(0, 0, 1)), vkHash3(i + vec3i(1, 0, 1)), u.x), mix(vkHash3(i + vec3i(0, 1, 1)), vkHash3(i + vec3i(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
fn vkGrad(i: vec2i) -> vec2f { let a = vkHash2(i) * VK_TAU; return vec2f(cos(a), sin(a)); }
fn vkGradNoise(p: vec2f) -> f32 {
  let i = vec2i(floor(p)); let f = p - floor(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(dot(vkGrad(i), f), dot(vkGrad(i + vec2i(1, 0)), f - vec2f(1, 0)), u.x), mix(dot(vkGrad(i + vec2i(0, 1)), f - vec2f(0, 1)), dot(vkGrad(i + vec2i(1, 1)), f - vec2f(1, 1)), u.x), u.y);
}
fn vkFbm(p0: vec2f, oct: i32) -> f32 { var p = p0; var a = 0.5; var s = 0.0;
  for (var i = 0; i < min(oct, 12); i++) {
    s += a * vkGradNoise(p); p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + 17.3; a *= 0.5;
  }
  return s;
}
`;

export const outWGSL = ({
  mode = 0,
  cutoff = 0.5,
  samples = 1,
  depthOnly = false,
  debug = true,
  clip = true,
}) => /* wgsl */ `
const vk_MODE = ${mode};
const vk_DEBUG = ${debug ? 'true' : 'false'};
const vk_CLIP = ${clip ? 'true' : 'false'};
const vk_CUTOFF = ${(+cutoff).toFixed(4)};
const vk_MSAA = ${samples > 1 ? 'true' : 'false'};
const vk_DEPTH_ONLY = ${depthOnly ? 'true' : 'false'};
struct SurfaceOut { @location(0) vk_color: vec4f, @location(1) vk_aux: vec4f };

fn vk_cover(alpha: f32, p: vec3f) -> f32 {
  if (vk_CLIP && frame.viewKind == VIEW_REFLECTION && p.y < frame.seaLevel - 0.05) { discard; }
  if (vk_MODE == 0) { return 1.0; }
  if (vk_MODE == 3) { return alpha; }
  if (vk_MODE == 1) { if (alpha < vk_CUTOFF) { discard; } return 1.0; }
  if (alpha <= 0.004) { discard; }
  if (alpha >= 0.996) { return 1.0; }
  if (vk_DEPTH_ONLY) { if (alpha < vkHash2(vec2i(vk_px(p)))) { discard; } return 1.0; }
  if (vk_MSAA) { return alpha; }
  if (alpha < frameNoise(vk_px(p))) { discard; }
  return 1.0;
}
fn alphaClip(alpha: f32, p: vec3f) { _ = vk_cover(alpha, p); }
fn vk_finite(c: vec3f) -> vec3f {
  let b = bitcast<vec3u>(c) & vec3u(0x7f800000u);
  return select(clamp(c, vec3f(0.0), vec3f(4000.0)), vec3f(0.0), b == vec3u(0x7f800000u));
}
fn vk_out(c: vec3f, a: f32, m: vec2f, direct: f32, reactive: f32) -> SurfaceOut {
  var col = vk_finite(c);
  if (frame.viewKind == VIEW_BAKE) {
    return SurfaceOut(vec4f(min(col / max(frame.sunColor * 0.6 + frame.skyColor, vec3f(1e-3)), vec3f(0.9)), 1.0), vec4f(0.0, 1.0, 0.0, 1.0));
  }
  return SurfaceOut(vec4f(col, a), vec4f(clamp(m, vec2f(-2.0), vec2f(2.0)), direct, reactive));
}
fn makeOutput(color: vec3f, p: vec3f, prevP: vec3f) -> SurfaceOut {
  return vk_out(color, vk_cover(1.0, p), vk_objMotion(p, prevP), -1.0, 0.0);
}
fn makeOutputEx(color: vec3f, alpha: f32, p: vec3f, prevP: vec3f, reactive: f32) -> SurfaceOut {
  return vk_out(color, vk_cover(alpha, p), vk_objMotion(p, prevP), -1.0, reactive);
}
fn makeOutputLit(color: vec3f, alpha: f32, p: vec3f, prevP: vec3f, reactive: f32, directShare: f32) -> SurfaceOut {
  return vk_out(color, vk_cover(alpha, p), vk_objMotion(p, prevP), directShare, reactive);
}
`;
