import { SHADING_WGSL } from './shading.js';

import { CDLOD_WGSL } from './cdlodwgsl.js';
import { SNOW_SHADOW } from './shadow.js';
import { OPTICS_WGSL, OPT_BOUNCE } from './optics.js';

export const SURFACE_WGSL =
  OPTICS_WGSL +
  OPT_BOUNCE +
  SNOW_SHADOW +
  /* wgsl */ `
struct TParams { near: vec4f, far: vec4f, nearTex: vec4f, wind: vec4f, deform: vec4f, deform2: vec4f, feat: vec4f, tune: vec4f, tune2: vec4f, cr0: vec4f, cr1: vec4f, ct0: vec4f, ct1: vec4f, ct2: vec4f, feet: array<vec4f, 4>, body: vec4f };
@group(2) @binding(0) var<uniform> TP: TParams;
@group(2) @binding(1) var nearH: texture_2d<f32>;
@group(2) @binding(2) var farH: texture_2d<f32>;
@group(2) @binding(3) var nearAux: texture_2d<f32>;
@group(2) @binding(4) var tMid: texture_2d<f32>;
@group(2) @binding(5) var tFine: texture_2d<f32>;
@group(2) @binding(6) var repSmp: sampler;
@group(2) @binding(7) var fA: texture_2d<f32>;
@group(2) @binding(8) var fB: texture_2d<f32>;
@group(2) @binding(9) var fC: texture_2d<f32>;
@group(2) @binding(10) var horizonTex: texture_2d<f32>;
@group(2) @binding(11) var tRub: texture_2d<f32>;
@group(2) @binding(12) var tRip: texture_2d<f32>;

struct VParams { o: vec4f, ext: vec4f, k: vec4f, sun: vec4f, def: vec4f };
@group(2) @binding(14) var<uniform> VP: VParams;
@group(2) @binding(15) var vCol: texture_2d<f32>;
const VCUT = 0.25; const VKEEP = 0.12;
fn vmask(p: vec2f) -> f32 { let q = (p - VP.o.xz) / VP.ext.xz; if (VP.ext.w < 1.01 || any(q <= vec2f(0.0)) || any(q >= vec2f(1.0))) { return 0.0; } return textureSampleLevel(vCol, linearSmp, q, 0.0).g; }
var<private> gVol: f32 = 0.0; var<private> gVN: vec3f; var<private> gVW: vec3f; var<private> gVPath: f32; var<private> gVSky: f32; var<private> gVCrease: f32;
fn vg(n: vec3f) -> vec2f { return -n.xz / max(n.y, 0.08); }
fn nearUV(p: vec2f) -> vec2f { return (p - TP.near.xy) * TP.near.w + 0.5; }
fn baseH(p: vec2f) -> f32 {
  let uv = nearUV(p);
  if (max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0 < 0.995) { return textureSampleLevel(nearH, linearSmp, uv, 0.0).r; }
  return textureSampleLevel(farH, linearSmp, (p - TP.far.xy) * TP.far.w + 0.5, 0.0).r;
}
fn defUV(p: vec2f) -> vec2f { return (p - TP.deform.xy) * TP.deform.zw; }
fn defInside(uv: vec2f) -> bool { return TP.deform2.y > 0.5 && all(uv > vec2f(0.0)) && all(uv < vec2f(1.0)); }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
const TSET = 2.0; const TFINE = 0.25; const TRUB = 0.5;


fn defH(p: vec2f, lod: f32) -> f32 {
  let uv = defUV(p);
  if (!defInside(uv)) { return 0.0; }
  let a = textureSampleLevel(fA, linearSmp, uv, lod);
  var d = a.r;
  return d;
}
` +
  CDLOD_WGSL +
  /* wgsl */ `
struct VOut { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) gp: vec2f };
// Lateral displacement: lips of deep cavities lean out over the void and walls bulge in lumps,
// so a height field carries true overhangs.
fn lipShift(wp: vec3f) -> vec2f {
  let uv = defUV(wp.xz);
  if (!defInside(uv) || TP.nearTex.w <= 0.0) { return vec2f(0.0); }
  let g = textureSampleLevel(fB, linearSmp, uv, 2.0).xy; let gl = length(g);
  if (gl < 0.5) { return vec2f(0.0); }
  let h = textureSampleLevel(fA, linearSmp, uv, 1.0).r;
  let hw = textureSampleLevel(fA, linearSmp, uv, 3.0).r;
  let wall = smoothstep(0.5, 1.3, gl) * smoothstep(0.015, 0.07, -hw);
  if (wall <= 0.0) { return vec2f(0.0); }
  let pwz = 1.0 - smoothstep(TP.ct2.z * 0.7, max(TP.ct2.z, 0.01), distance(wp.xz, TP.ct2.xy)); let keepLip = 1.0 - mix(0.8 * TP.ct0.x, 0.5 * TP.ct0.y, pwz);
  let nz = vnoise(wp.xz * 14.0);
  let lip = (1.0 - smoothstep(0.0, 0.06, -h - 0.01)) * smoothstep(0.4, 0.75, nz) * smoothstep(0.05, 0.12, -hw);
  // lumpy broken face, varying with depth so columns lose their vertical fluting
  let lump = vnoise3(wp * vec3f(26.0, 36.0, 26.0)) - 0.5;
  let amp = 0.016 * clamp(-hw / 0.1 + 0.4, 0.0, 1.3);
  return -g / gl * wall * keepLip * TP.nearTex.w * (0.022 * lip + amp * lump);
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var o: VOut; let w = terrainVertex(vi, ii).wp; o.gp = w.xz; let s = lipShift(w); o.wp = w + vec3f(s.x, 0.0, s.y); o.pos = frame.viewProj * vec4f(o.wp, 1.0); return o;
}
@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  gCaster = true; return shadowPass.viewProj * vec4f(terrainVertex(vi, ii).wp, 1.0);
}

${SHADING_WGSL}`;
export const SHARED_WGSL = SURFACE_WGSL.slice(0, SURFACE_WGSL.indexOf(CDLOD_WGSL));
