import { CACHE, DETAIL as D, GDETAIL, LAYER_K, ENV_PROBES, ENV_MIPS, MEDIUM_WGSL, SKY_WGSL } from './config.js';
import { SUN_ANGULAR_RADIUS, STRAIGHT, trackPos } from '../layout.js';
import { EXT_WGSL } from './lit/ext.js';
import { TRAIN_WGSL } from './lit/train.js';
import { ROUTE, PATCH, TRK_N } from './lit/route.js';
import { GHALF, GN, FIELD_DEPTH } from './light.js';
import { SEAM } from './lit/seam.js';
import { FOG_COMMON_WGSL } from './lit/fog.js';
import { X_WGSL } from './x/wgsl.js';
const f = (x) => (+x).toFixed(5);
//
const RC = [trackPos(ROUTE.s0 + 60), trackPos(ROUTE.s1 - 20)];
const SC = RC[0].map((v, k) => (v + RC[1][k]) / 2),
  SL = Math.hypot(RC[1][0] - RC[0][0], RC[1][2] - RC[0][2]) / 2;
export const SM = [
  { half: Math.round(Math.min(170, Math.max(120, SL + 15))), ...(SEAM.smCenter ? { center: SC } : {}) },
  { half: 560 },
];
if (!SEAM.smCenter) SM[0].half = 160;
export const SM_N = 4096,
  DYN_N = 2048;
export const MED_FAR = 30000;
export const DYN_LAYERS = SEAM.dynLayers >= 2 ? 2 : 1;
const L2 = DYN_LAYERS > 1;
const dl = (l) => (L2 ? `, ${l}` : '');

let z0 = 0;
const casc = CACHE.map((c) => {
  const r = `vec4f(${f(c.half)}, ${f(c.top)}, ${f(z0)}, ${f(c.nz - 1)})`;
  z0 += c.nz;
  return r;
});

export const COMMON_WGSL = /*wgsl*/ `
${MEDIUM_WGSL}
${SKY_WGSL}
const SUN_RAD = ${SUN_ANGULAR_RADIUS.toFixed(6)};
const MED_FAR = ${f(MED_FAR)};
struct Frame {
  viewProj: mat4x4f, prevViewProj: mat4x4f, viewProjNJ: mat4x4f, invViewProj: mat4x4f,
  camPos: vec4f,     // w = time
  sunDir: vec4f,     // w = frame index
  sunE: vec4f,       // w = debug flags
  res: vec4f,        // w, h, 1/w, 1/h
  wind: vec4f,       // xyz = velocity, w = previous time
  tm: vec4f,         // x = time, y = exposure, z = fog scale, w = 1 if diffuse-only compare
  sm0: mat4x4f, sm1: mat4x4f, sm2: mat4x4f,
  smInfo: vec4f,     // world texel size of sm0, sm1, sm2; w = dyn enabled
  smDepth: vec4f,    // depth range in meters of each map
  trainPos: vec4f,   // xyz center of the consist, w = front arc length
  envP: array<vec4f, 6>,
  flags: vec4f,      // x = fine caches present, y = train length on track
${L2 ? '  sm3: mat4x4f,\n  sm3Info: vec4f,    // near train map: texel m, depth range, on, half extent\n  xU: array<vec4f, 15>, // extension slots\n' : ''}};
struct View { vp: mat4x4f, info: vec4f };
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> view: View;
@group(0) @binding(2) var sLin: sampler;
@group(0) @binding(3) var sRep: sampler;
@group(0) @binding(4) var sCmp: sampler_comparison;
@group(0) @binding(5) var tSky: texture_2d<f32>;
@group(0) @binding(6) var tF0: texture_3d<f32>;
@group(0) @binding(7) var tF1: texture_3d<f32>;
@group(0) @binding(8) var tF2: texture_3d<f32>;
@group(0) @binding(9) var tBase: texture_2d<f32>;
@group(0) @binding(10) var tGround: texture_2d_array<f32>;
@group(0) @binding(11) var tSField: texture_2d_array<f32>;
@group(0) @binding(12) var tEnv: texture_2d_array<f32>;
@group(0) @binding(13) var tNoise: texture_3d<f32>;
@group(0) @binding(14) var tSM: texture_depth_2d_array;
@group(0) @binding(15) var tDyn: ${L2 ? 'texture_depth_2d_array' : 'texture_depth_2d'};
@group(0) @binding(16) var tD0: texture_3d<f32>;
@group(0) @binding(17) var tD1: texture_3d<f32>;
@group(0) @binding(18) var tD2: texture_3d<f32>;
@group(0) @binding(19) var tGDet: texture_2d<f32>;
@group(0) @binding(20) var tMist: texture_2d<f32>;
${SEAM.mat ? '@group(0) @binding(21) var tMat: texture_2d_array<f32>;\n@group(0) @binding(22) var sMat: sampler;' : ''}
fn mistMap(xz: vec2f) -> vec2f { if (any(abs(xz) > vec2f(MIST_HALF))) { return vec2f(0.0); } return textureSampleLevel(tMist, sLin, xz / (2.0 * MIST_HALF) + 0.5, 0.0).xy; }
fn mistMap4(xz: vec2f) -> vec4f { if (any(abs(xz) > vec2f(MIST_HALF))) { return vec4f(0.0); } return textureSampleLevel(tMist, sLin, xz / (2.0 * MIST_HALF) + 0.5, 0.0); }
${EXT_WGSL}
// (arc length, lateral offset) of a world point on the track
const TDIR = vec2f(${f(STRAIGHT.dir[0])}, ${f(STRAIGHT.dir[1])});
var<private> litCK: vec3f = vec3f(1e9); var<private> litCV: vec4f;
// cached track coordinates of the last point asked about in this invocation
fn litT(p: vec3f) -> vec4f { if (any(p.xz != litCK.xz)) { litCK = p; litCV = litTrack(p); } return litCV; }
fn trackCoord(p: vec3f) -> vec2f { let c = litT(p); if (c.w > 0.5) { return c.xy; } return vec2f(dot(p.xz, TDIR), dot(p.xz, vec2f(-TDIR.y, TDIR.x))); }

fn shadowClip(p: vec3f) -> vec4f { return view.vp * vec4f(p, 1.0); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn hash13(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn hash33(p: vec3f) -> vec3f { var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
fn ign(px: vec2f) -> f32 { let q = px + 5.588238 * (frame.sunDir.w % 64.0); return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715)))); }
fn noise3(p: vec3f) -> vec4f { return textureSampleLevel(tNoise, sRep, p, 0.0); }
fn skyRad(d: vec3f) -> vec3f { return textureSampleLevel(tSky, sRep, skyUV(d), 0.0).rgb; }
fn frameTime() -> f32 { return frame.camPos.w; }
fn framePrevTime() -> f32 { return frame.wind.w; }

// ---------- indirect light cascade
var<private> CASC = array<vec4f, 3>(${casc.join(',')});
struct Field { r: vec4f, g: vec4f, b: vec4f };
fn fieldUV(p: vec3f, i: i32) -> vec3f {
  let c = CASC[i];
  let uv = clamp(p.xz / (2.0 * c.x) + 0.5, vec2f(0.006), vec2f(0.994));
  let base = textureSampleLevel(tBase, sLin, uv, 0.0)[i];
  let h = max(p.y - base - 0.6, 0.0);
  let k = min(log(1.0 + h / c.y * ${f(Math.exp(LAYER_K) - 1)}) / ${f(LAYER_K)}, 1.0) * c.w;
  return vec3f(uv, (c.z + k + 0.5) / ${f(FIELD_DEPTH)});
}
fn unpackF(a: vec4f, b: vec4f, c: vec4f) -> Field { return Field(vec4f(a.x, a.w, b.x, b.y), vec4f(a.y, b.z, b.w, c.x), vec4f(a.z, c.yzw)); }
fn mixF(a: Field, b: Field, w: f32) -> Field { return Field(mix(a.r, b.r, w), mix(a.g, b.g, w), mix(a.b, b.b, w)); }
fn fieldAt(p: vec3f, i: i32) -> Field {
  let q = fieldUV(p, i);
  return unpackF(textureSampleLevel(tF0, sLin, q, 0.0), textureSampleLevel(tF1, sLin, q, 0.0), textureSampleLevel(tF2, sLin, q, 0.0));
}
fn detCoord(p: vec3f) -> vec4f {
  if (frame.flags.x < 0.5) { return vec4f(0.0); }
  let c = litT(p); let h = p.y - c.z;
  let A = tLit.detA; let B = tLit.detB;
  if (c.w < 0.5 || c.x < A.x || c.x > A.w || c.y < ${f(D.lat0)} || c.y > ${f(D.lat1)} || h > ${f(D.up)} || h < ${f(D.split - D.depth)}) { return vec4f(0.0); }
  var u: f32;
  if (c.x < A.y) { u = (c.x - A.x) / (A.y - A.x) * B.x; } else if (c.x < A.z) { u = B.x + (c.x - A.y) / (A.z - A.y) * (B.y - B.x); } else { u = B.y + (c.x - A.z) / (A.w - A.z) * (1.0 - B.y); }
  var k: f32;
  if (h >= ${f(D.split)}) { k = ${f(D.below)} + (h - ${f(D.split)}) * ${f((D.dims[2] - 1 - D.below) / (D.up - D.split))}; }
  else { let w = (${f(D.split)} - h) / ${f(D.depth)}; k = ${f(D.below)} * (1.0 - (sqrt(0.0625 + 3.0 * w) - 0.25) / 1.5); }
  let v = (c.y - ${f(D.lat0)}) / ${f(D.lat1 - D.lat0)};
  let e = min(min(c.x - A.x, A.w - c.x) * 0.5, min(min(c.y - ${f(D.lat0)}, ${f(D.lat1)} - c.y), ${f(D.up)} - h));
  return vec4f(u, v, (k + 0.5) / ${f(D.dims[2])}, smoothstep(0.0, 3.0, e));
}
fn fieldCoarse(p: vec3f) -> Field {
  let m = max(abs(p.x), abs(p.z));
  let i = select(select(2, 1, m < CASC[1].x), 0, m < CASC[0].x);
  var a = fieldAt(p, i);
  let w = smoothstep(0.85, 0.99, m / CASC[i].x);
  if (w > 0.0 && i < 2) { a = mixF(a, fieldAt(p, i + 1), w); }
  return a;
}
fn field(p: vec3f) -> Field {
  if (frame.tm.w > 1.5) { return Field(vec4f(0.0), vec4f(0.0), vec4f(0.0)); }
  let d = detCoord(p);
  var a: Field;
  if (d.w > 0.0) { a = unpackF(textureSampleLevel(tD0, sLin, d.xyz, 0.0), textureSampleLevel(tD1, sLin, d.xyz, 0.0), textureSampleLevel(tD2, sLin, d.xyz, 0.0)); if (d.w >= 1.0) { return a; } }
  let b = fieldCoarse(p);
  if (d.w > 0.0) { return mixF(b, a, d.w); }
  return b;
}
fn fieldE(F: Field, n: vec3f) -> vec3f { let v = vec4f(1.0, n); let m = vec3f(F.r.x, F.g.x, F.b.x); return clamp(vec3f(dot(F.r, v), dot(F.g, v), dot(F.b, v)), m * 0.05, m * 3.0); }
fn fieldM(F: Field) -> vec3f { return vec3f(F.r.x, F.g.x, F.b.x); }
fn ambient(p: vec3f, n: vec3f) -> vec3f { return fieldE(field(p), n); }
fn ambientAvg(p: vec3f) -> vec3f {
  let m = max(abs(p.x), abs(p.z));
  let i = select(select(2, 1, m < CASC[1].x), 0, m < CASC[0].x);
  var a = textureSampleLevel(tF0, sLin, fieldUV(p, i), 0.0).rgb;
  let w = smoothstep(0.85, 0.99, m / CASC[i].x);
  if (w > 0.0 && i < 2) { a = mix(a, textureSampleLevel(tF0, sLin, fieldUV(p, i + 1), 0.0).rgb, w); }
  return a;
}

// ---------- ground cache and terrain shadow surface
var<private> GHF = array<f32, 3>(${GHALF.map(f).join(',')});
fn gLevel(p: vec3f) -> i32 { let m = max(abs(p.x), abs(p.z)); return select(select(2, 1, m < GHF[1] * 0.98), 0, m < GHF[0] * 0.98); }
fn groundCache(p: vec3f) -> vec4f {
  let l = gLevel(p); let a = textureSampleLevel(tGround, sLin, p.xz / (2.0 * GHF[l]) + 0.5, l, 0.0);
  let w = smoothstep(0.9, 0.98, max(abs(p.x), abs(p.z)) / GHF[l]);
  if (w > 0.0 && l < 2) { return mix(a, textureSampleLevel(tGround, sLin, p.xz / (2.0 * GHF[l + 1]) + 0.5, l + 1, 0.0), w); }
  return a;
}
fn groundAmbient(p: vec3f, n: vec3f, geoN: vec3f) -> vec3f {
  if (frame.tm.w > 1.5) { return vec3f(0.0); }
  var c = vec3f(0.0); var w = 0.0;
  if (frame.flags.x > 0.5) {
    let tc = litT(p);
    let q = (tc.xy - tLit.gs.xz) * tLit.gs.yw;
    let e = min(min(q.x, 1.0 - q.x) / tLit.gs.y, min(q.y, 1.0 - q.y) / tLit.gs.w);
    if (tc.w > 0.5 && e > 0.0) {
      w = smoothstep(0.0, 6.0, e);
      c = textureSampleLevel(tGDet, sLin, vec2f(q.x, clamp(q.y, 0.002, 0.998) * ${f(GDETAIL.h / GDETAIL.H)}), 0.0).rgb;
    }
    if (w < 1.0) {
      let np = i32(tLit.envH.z);
      for (var i = 0; i < ${PATCH.max}; i++) {
        if (i >= np) { break; }
        let P = tLit.gp[i]; let r = (p.xz - P.xy) * tLit.envH.w + 0.5; let m = max(abs(r.x - 0.5), abs(r.y - 0.5));
        if (m < 0.49) {
          let pw = 1.0 - smoothstep(0.38, 0.49, m);
          let pc = textureSampleLevel(tGDet, sLin, P.zw + r * vec2f(${f(PATCH.n / GDETAIL.w)}, ${f(PATCH.n / GDETAIL.H)}), 0.0).rgb;
          c = mix(pc, c, w / max(w + pw * (1.0 - w), 1e-4)); w = w + pw * (1.0 - w); break;
        }
      }
    }
  }
  if (w < 1.0) { c = mix(groundCache(p).rgb, c, w); }
  if (dot(n, geoN) > 0.9995) { return c; }
  let F = field(p + vec3f(0.0, 1.0, 0.0));
  let r = (fieldE(F, n) + 1e-4) / (fieldE(F, geoN) + 1e-4);
  return c * clamp(r, vec3f(0.4), vec3f(2.0));
}
fn sfieldVis(p: vec3f, l: i32) -> f32 {
  let q = textureSampleLevel(tSField, sLin, p.xz / (2.0 * GHF[l]) + 0.5, l, 0.0).xyz;
  let dy = p.y - q.x;
  return saturate(0.5 + dy / (3.0 * max(select(q.y, q.z, dy > 0.0), 0.05)));
}
fn terrainSunVis(p: vec3f) -> f32 {
  let l = gLevel(p); let a = sfieldVis(p, l);
  let w = smoothstep(0.9, 0.98, max(abs(p.x), abs(p.z)) / GHF[l]);
  if (w > 0.0 && l < 2) { return mix(a, sfieldVis(p, l + 1), w); }
  return a;
}

// ---------- fixed sun-space maps for objects, and the moving train
fn smUV(m: mat4x4f, p: vec3f) -> vec3f { let c = m * vec4f(p, 1.0); return vec3f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5, c.z); }
fn rot2(i: i32, a: f32, n: f32) -> vec2f { let r = sqrt((f32(i) + 0.5) / n); let t = f32(i) * 2.39996 + a; return vec2f(cos(t), sin(t)) * r; }
fn objShadow(p: vec3f, n: vec3f) -> f32 {
  var c = smUV(frame.sm0, p); var l = 0; var ts = frame.smInfo.x; var dr = frame.smDepth.x;
  if (max(abs(c.x - 0.5), abs(c.y - 0.5)) > 0.49) {
    c = smUV(frame.sm1, p); l = 1; ts = frame.smInfo.y; dr = frame.smDepth.y;
    if (max(abs(c.x - 0.5), abs(c.y - 0.5)) > 0.495) { return 1.0; }
    c = smUV(frame.sm1, p + n * ts * 1.5);
  } else { c = smUV(frame.sm0, p + n * ts * 1.5); }
  let z = c.z - ts * 1.0 / dr;
  let ang = fract(52.9829189 * fract(dot(floor(c.xy * 6000.0) + p.xy * 37.0, vec2f(0.06711056, 0.00583715))) + frame.sunDir.w * 0.618034) * 6.2832;
  let tx = 1.0 / ${f(SM_N)};
  var bs = 0.0; var bn = 0.0;
  for (var i = 0; i < 5; i++) {
    let o = select(rot2(i, ang, 5.0) * clamp(0.6 / ts, 2.0, 10.0), vec2f(0.0), i == 0);
    let d = textureLoad(tSM, clamp(vec2i((c.xy + o * tx) * ${f(SM_N)}), vec2i(0), vec2i(${SM_N - 1})), l, 0);
    if (d < z) { bs += d; bn += 1.0; }
  }
  if (bn == 0.0) { return 1.0; }
  let rad = clamp((z - bs / bn) * dr * SUN_RAD / ts, 1.0, 14.0);
  var s = 0.0;
  for (var i = 0; i < 8; i++) { s += textureSampleCompareLevel(tSM, sCmp, c.xy + rot2(i, ang, 8.0) * rad * tx, l, z); }
  return s / 8.0;
}
fn objShadow1(p: vec3f) -> f32 {
  var c = smUV(frame.sm0, p);
  if (max(abs(c.x - 0.5), abs(c.y - 0.5)) < 0.49) { return textureSampleCompareLevel(tSM, sCmp, c.xy, 0, c.z); }
  c = smUV(frame.sm1, p);
  if (max(abs(c.x - 0.5), abs(c.y - 0.5)) < 0.495) { return textureSampleCompareLevel(tSM, sCmp, c.xy, 1, c.z); }
  return 1.0;
}
fn litDynFar(c: vec3f) -> f32 {
  if (any(c.xy < vec2f(0.002)) || any(c.xy > vec2f(0.998))) { return 1.0; }
  let ts = frame.smInfo.z; let z = min(c.z, 1.0) - ts / frame.smDepth.z; let tx = 1.6 / ${f(DYN_N)};
  return 0.25 * (textureSampleCompareLevel(tDyn, sCmp, c.xy + vec2f(tx, tx)${dl(0)}, z) + textureSampleCompareLevel(tDyn, sCmp, c.xy + vec2f(-tx, tx)${dl(0)}, z) + textureSampleCompareLevel(tDyn, sCmp, c.xy + vec2f(tx, -tx)${dl(0)}, z) + textureSampleCompareLevel(tDyn, sCmp, c.xy - vec2f(tx, tx)${dl(0)}, z));
}
${
  L2
    ? `// near layer: contact-hardening filter sized by the sun's angular radius
fn litDynNear(p: vec3f, n: vec3f) -> f32 {
  let ts = frame.sm3Info.x; let dr = frame.sm3Info.y; let tx = 1.0 / ${f(DYN_N)};
  let c = smUV(frame.sm3, p + n * max(ts * 1.5, 0.012));
  let z = min(c.z, 1.0) - max(ts * 1.5, 0.01) / dr;
  let ang = fract(52.9829189 * fract(dot(floor(c.xy * ${f(DYN_N)}) + p.xz * 91.0, vec2f(0.06711056, 0.00583715))) + frame.sunDir.w * 0.618034) * 6.2832;
  let sr = clamp(0.12 / ts, 2.0, 24.0);
  var bs = 0.0; var bn = 0.0;
  for (var i = 0; i < 6; i++) {
    let o = select(rot2(i, ang, 6.0) * sr, vec2f(0.0), i == 0);
    let d = textureLoad(tDyn, clamp(vec2i((c.xy + o * tx) * ${f(DYN_N)}), vec2i(0), vec2i(${DYN_N - 1})), 1, 0);
    if (d < z) { bs += d; bn += 1.0; }
  }
  if (bn == 0.0) { return 1.0; }
  let rad = clamp((z - bs / bn) * dr * SUN_RAD / ts, 1.25, 24.0);
  var s = 0.0;
  for (var i = 0; i < 8; i++) { s += textureSampleCompareLevel(tDyn, sCmp, c.xy + rot2(i, ang, 8.0) * rad * tx, 1, z); }
  return s / 8.0;
}
fn litNearW(p: vec3f) -> f32 { if (frame.sm3Info.z < 0.5) { return 0.0; } let c = smUV(frame.sm3, p).xy - 0.5; return 1.0 - smoothstep(0.40, 0.47, max(abs(c.x), abs(c.y))); }`
    : ''
}
fn dynShadow(p: vec3f, n: vec3f) -> f32 {
  if (frame.smInfo.w < 0.5) { return 1.0; }
  let c = smUV(frame.sm2, p + n * frame.smInfo.z * 1.5);
${
  L2
    ? `  let w = litNearW(p);
  if (w > 0.0) { let nr = litDynNear(p, n); if (w >= 1.0) { return nr; } return mix(litDynFar(c), nr, w); }`
    : ''
}
  return litDynFar(c);
}
fn dynShadow1(p: vec3f) -> f32 {
  if (frame.smInfo.w < 0.5) { return 1.0; }
  let c = smUV(frame.sm2, p);
  if (any(c.xy < vec2f(0.0)) || any(c.xy > vec2f(1.0))) { return 1.0; }
  return textureSampleCompareLevel(tDyn, sCmp, c.xy${dl(0)}, min(c.z, 1.0));
}
fn sunAtt(p: vec3f) -> f32 { return mistSunT(p, frame.sunDir.xyz); }
fn terrainVisN(p: vec3f, n: vec3f) -> f32 { let l = gLevel(p); let ts = 2.0 * GHF[l] / ${f(GN)}; return terrainSunVis(p + n * ts * 0.75 + vec3f(0.0, ts * 0.25, 0.0)); }
fn sunVisRaw(p: vec3f, n: vec3f) -> f32 { let t = terrainVisN(p, n); if (t <= 0.001) { return 0.0; } var v = t * objShadow(p, n) * dynShadow(p, n); if (v > 0.0) { v *= steamShadow(p); } return v; }
// returns visibility including attenuation by the valley mist
fn sunVis(p: vec3f, n: vec3f) -> f32 { let v = sunVisRaw(p, n); if (v <= 0.0) { return 0.0; } return v * sunAtt(p); }
fn groundSun(p: vec3f, n: vec3f) -> f32 {
  let c = smUV(frame.sm1, p); let e = max(abs(c.x - 0.5), abs(c.y - 0.5));
  let outer = e > 0.49;
  var v = 0.0; var ga = 0.0;
  if (e > 0.42) { ga = groundCache(p).a; }
  if (outer) { v = ga; } else { v = terrainVisN(p, n); if (v > 0.001) { v *= objShadow(p, n); } }
  let inner = !outer && v > 0.001;
  if (inner || (outer && v > 0.0) || (!outer && e > 0.42)) {
    let ds = dynShadow(p, n);
    if (outer) { return v * (ds * steamShadow(p) * sunAtt(p)); }
    if (inner) { v *= ds; }
    if (e > 0.42) { v = mix(v, ga * ds, smoothstep(0.42, 0.49, e)); }
  }
  if (v <= 0.0) { return 0.0; }
  return v * steamShadow(p) * sunAtt(p);
}
fn sunVisVolume(p: vec3f) -> f32 { let t = terrainSunVis(p); if (t <= 0.001) { return 0.0; } return t * objShadow1(p) * dynShadow1(p); }

// ---------- specular environment
// parallax-corrected lookup of probe i, using baked inverse distance
fn envTap(i: i32, p: vec3f, r: vec3f, lod: f32) -> vec3f {
  let inv = textureSampleLevel(tEnv, sLin, octUV(r), i, 2.0).a;
  let off = p - tLit.env[i].xyz; let ol = length(off);
  let k = min(inv, 0.7 / max(ol, 1.0));
  return textureSampleLevel(tEnv, sLin, octUV(normalize(r + off * k)), i, lod).rgb;
}
// neighbouring probes along the route (x, weight) ; river chain likewise
fn litRouteW(p: vec3f) -> vec2f {
  let nr = tLit.envH.x; let tc = litT(p); var s = tc.x;
  if (tc.w < 0.5) { s = select(tLit.trkH.x, tLit.trkH.z, dot(p.xz, TDIR) > dot(0.5 * (tLit.trk[0].xz + tLit.trk[${TRK_N - 1}].xz), TDIR)); }
  let x = clamp((s - tLit.envR.x) * tLit.envR.y, 0.0, nr - 1.0); let i = min(floor(x), nr - 2.0); return vec2f(i, x - i);
}
fn litRiverW(p: vec3f) -> vec2f {
  let nr = i32(tLit.envH.x); let nw = i32(tLit.envH.y); var lo = 0;
  if (p.z > tLit.env[nr + nw / 2].w) { lo = nw / 2; }
  for (var k = 0; k < 12; k++) { if (lo >= nw - 2) { break; } if (p.z <= tLit.env[nr + lo + 1].w) { break; } lo++; }
  let i = nr + lo; let a = tLit.env[i].w; return vec2f(f32(i), saturate((p.z - a) / max(tLit.env[i + 1].w - a, 1e-3)));
}
fn litEnv2(W: vec2f, p: vec3f, d: vec3f, lod: f32) -> vec3f {
  let i = i32(W.x) + select(0, 1, W.y > 0.97); let two = W.y >= 0.03 && W.y <= 0.97;
  var a = vec3f(0.0);
  for (var k = 0; k < select(1, 2, two); k++) { let t = envTap(i + k, p, d, lod); if (k == 0) { a = t; } else { a = mix(a, t, W.y); } }
  return a;
}
fn envSpec(p: vec3f, r: vec3f, rough: f32) -> vec3f {
  let d = normalize(r); let lod = clamp(rough, 0.0, 1.0) * ${f(ENV_MIPS - 1)};
  var w = 0.0; var R = vec2f(0.0); var haveR = false;
  if (tLit.envH.y > 1.5) {
    let tc = litT(p);
    // below the deck, or away from the line and near the water
    w = smoothstep(9.0, 15.0, -p.y);
    if (w < 1.0 && abs(tc.y) > 30.0) { R = litRiverW(p); haveR = true; let q = mix(tLit.env[i32(R.x)].xyz, tLit.env[i32(R.x) + 1].xyz, R.y); w = max(w, smoothstep(30.0, 45.0, abs(tc.y)) * (1.0 - smoothstep(6.0, 14.0, p.y - q.y)) * (1.0 - smoothstep(40.0, 80.0, abs(p.x - q.x)))); }
  }
  if (w > 0.0 && !haveR) { R = litRiverW(p); }
  var W = R; if (w < 1.0) { W = litRouteW(p); }
  var o = vec3f(0.0);
  for (var k = 0; k < select(1, 2, w > 0.0 && w < 1.0); k++) { let t = litEnv2(W, p, d, lod); if (k == 0) { o = t; } else { o = mix(o, t, w); } W = R; }
  return o;
}
// rough specular from the light field alone: one lookup set instead of two probes; good for rough > 0.6
fn envRough(F: Field, r: vec3f) -> vec3f { return fieldE(F, r); }
fn ggxSpec(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: vec3f) -> vec3f {
  let nl = max(dot(n, l), 0.0); if (nl <= 0.0) { return vec3f(0.0); }
  let nv = max(dot(n, v), 1e-3); let h = normalize(v + l); let nh = max(dot(n, h), 0.0); let vh = max(dot(v, h), 0.0);
  let a = max(rough * rough, 0.004); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; let D = a2 / (PI * d * d);
  let V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
  let F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  return min(D * V * nl * PI, 200.0) * F;
}
fn envBRDF(f0: vec3f, rough: f32, nv: f32) -> vec3f {
  let r = rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; let ab = vec2f(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y;
}
// specOcc scales the reflected environment (1 = as baked)
fn shadeStdOcc(p: vec3f, n: vec3f, v: vec3f, albedo: vec3f, rough: f32, f0: vec3f, sun: f32, amb: vec3f, specOcc: f32) -> vec3f {
  let nl = max(dot(n, frame.sunDir.xyz), 0.0);
  let dif = albedo * (frame.sunE.rgb * nl * sun + amb);
  if (frame.tm.w > 0.5) { return dif; }
  let nv = max(dot(n, v), 1e-3); let fe = envBRDF(f0, rough, nv); let R = reflect(-v, n);
  return dif * (1.0 - fe) + fe * envSpec(p, R, rough) * specOcc + ggxSpec(n, v, frame.sunDir.xyz, rough, f0) * frame.sunE.rgb * sun;
}
fn shadeStd(p: vec3f, n: vec3f, v: vec3f, albedo: vec3f, rough: f32, f0: vec3f, sun: f32, amb: vec3f) -> vec3f { return shadeStdOcc(p, n, v, albedo, rough, f0, sun, amb, 1.0); }

${FOG_COMMON_WGSL}
${TRAIN_WGSL}
// ---------- outputs
struct GOut { @location(0) color: vec4f, @location(1) vel: vec2f };
fn motion(p: vec3f, pp: vec3f) -> vec2f {
  let a = frame.viewProjNJ * vec4f(p, 1.0); let b = frame.prevViewProj * vec4f(pp, 1.0);
  return (a.xy / a.w - b.xy / max(b.w, 1e-4)) * vec2f(0.5, -0.5);
}
fn finite3(c: vec3f) -> vec3f { let b = bitcast<vec3u>(c) & vec3u(0x7f800000u); return select(clamp(c, vec3f(0.0), vec3f(200.0)), vec3f(0.0), b == vec3u(0x7f800000u)); }
fn makeOut(c: vec3f, p: vec3f, pp: vec3f) -> GOut { return GOut(vec4f(finite3(c), 1.0), motion(p, pp)); }
${X_WGSL}
`;
