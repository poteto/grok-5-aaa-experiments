import { SHADOW_WGSL } from '../shadows/wgsl.js';
import { LIGHT_COMMON_WGSL } from '../light/common-wgsl.js';
import { SHADE_COMMON_WGSL } from '../shade/common-wgsl.js';
import { EXT_WGSL } from '../ext.js';

export const COMMON_WGSL = /* wgsl */ `
const PI: f32 = 3.14159265359;
const TAU: f32 = 6.28318530718;

struct Frame {
  view: mat4x4f,
  proj: mat4x4f,
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  prevVP: mat4x4f,          //
  curVP: mat4x4f,           //
  gustA: vec4f,             //
  gustB: vec4f,             //
  cacheMin: vec4f,          //
  cacheInv: vec4f,          //
  look: array<vec4f, 4>,    //
  jitter: vec4f,
  tune: vec4f,
  camPos: vec4f,            //
  camFwd: vec4f,            //
  sunDir: vec4f,            //
  sunColor: vec4f,          //
  skyZenith: vec4f,         //
  skyHorizon: vec4f,        //
  groundColor: vec4f,       //
  fogParams: vec4f,         //
  fogColor: vec4f,          //
  wind: vec4f,              //
  viewport: vec4f,          //
  misc: vec4f,              //
  sh: array<vec4f, 9>,      //
  probeMin: vec4f,          //
  probeInvSize: vec4f,      //
  probeDims: vec4f,
  cascadeDepth: vec4f,      //
  shadowParams: vec4f,      // x = light angular radius scale, y = PCSS enable, z = max filter radius (texels), w = foliage transmittance enable
  shadowParams2: vec4f,      //
  ssvU: vec4f, ssvV: vec4f, ssvZ: vec4f,   //
  ssvS: vec4f, ssvX: vec4f, ssvY: vec4f,
  ssvA: vec4f, ssvB: vec4f, ssvC: vec4f, ssvD: vec4f, ssvE: vec4f, ssvF: vec4f,
  ssvG: vec4f, ssvH: vec4f,
  ext: array<vec4f, 48>,    //
};

@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var shadowMap: texture_depth_2d_array;
@group(0) @binding(2) var shadowSamp: sampler_comparison;
@group(0) @binding(3) var linSamp: sampler;
@group(0) @binding(4) var repSamp: sampler;
@group(0) @binding(5) var noiseTex: texture_2d<f32>;
@group(0) @binding(6) var probeTex: texture_3d<f32>;
@group(0) @binding(7) var envTex: texture_cube<f32>;
@group(0) @binding(8) var skyTex: texture_2d<f32>;
@group(0) @binding(9) var ssvVol: texture_2d<f32>;
@group(0) @binding(10) var ssvSolid: texture_depth_2d_array;
@group(0) @binding(12) var ssvNear: sampler;
@group(0) @binding(13) var ssvSamp: sampler;
@group(0) @binding(14) var anisoSamp: sampler;
@group(0) @binding(15) var cacheTex: texture_3d<f32>;
@group(0) @binding(16) var dynMap: texture_depth_2d;
${EXT_WGSL}

//
fn hash11(p: f32) -> f32 { var x = fract(p * 0.1031); x *= x + 33.33; x *= x + x; return fract(x); }
fn hash12(p: vec2f) -> f32 { var p3 = fract(vec3f(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
fn hash13(p: vec3f) -> f32 { var p3 = fract(p * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
fn hash22(p: vec2f) -> vec2f { var p3 = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
fn hash33(p: vec3f) -> vec3f { var p3 = fract(p * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }

//
//
fn tnoise(p: vec2f) -> f32 { return textureSampleLevel(noiseTex, repSamp, p, 0.0).r; }
fn tnoise4(p: vec2f) -> vec4f { return textureSampleLevel(noiseTex, repSamp, p, 0.0); }

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2f(1, 0)), u.x), mix(hash12(i + vec2f(0, 1)), hash12(i + vec2f(1, 1)), u.x), u.y);
}
fn vnoise3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(hash13(i), hash13(i + vec3f(1, 0, 0)), u.x), mix(hash13(i + vec3f(0, 1, 0)), hash13(i + vec3f(1, 1, 0)), u.x), u.y);
  let b = mix(mix(hash13(i + vec3f(0, 0, 1)), hash13(i + vec3f(1, 0, 1)), u.x), mix(hash13(i + vec3f(0, 1, 1)), hash13(i + vec3f(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
fn fbm2(p: vec2f) -> f32 { var s = 0.0; var a = 0.5; var q = p; for (var i = 0; i < 5; i++) { s += a * vnoise(q); q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 17.1; a *= 0.5; } return s / 0.96875; }
fn fbm3(p: vec3f) -> f32 { var s = 0.0; var a = 0.5; var q = p; for (var i = 0; i < 4; i++) { s += a * vnoise3(q); q = q * 2.03 + 11.7; a *= 0.5; } return s / 0.9375; }
//
fn tfbm(p: vec2f) -> f32 { var s = 0.0; var a = 0.5; var q = p; for (var i = 0; i < 4; i++) { s += a * tnoise(q); q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 0.37; a *= 0.5; } return s / 0.9375; }

fn voronoi(p: vec2f) -> vec3f { //
  let i = floor(p); let f = fract(p);
  var d1 = 8.0; var d2 = 8.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y)); let o = hash22(i + g); let r = g + o - f; let d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = hash12(i + g + 7.7); } else if (d < d2) { d2 = d; }
  } }
  return vec3f(sqrt(d1), sqrt(d2), id);
}

fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn srgbToLinear(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }

${SHADE_COMMON_WGSL}
${LIGHT_COMMON_WGSL}
//
${SHADOW_WGSL}

`;
