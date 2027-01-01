import { fieldOn } from '../../../core/eng/open-spread-cull.js';
//
import { GEO, meshNormals, bounds } from './kit.js';
import { nearCams, stampCasters } from './world.js';
import { FL_BRDF, FL_SHADE } from './light.js';
import { detailTexture, detailWGSL, prepareDetail } from './detail.js';
import {
  NEAR_KNOBS,
  NEAR_WGSL,
  facing,
  skyKey,
  bakeNear,
  nearParams,
  nearOf,
  FAR_RADII,
  prepareNear,
  nearBuffer,
} from './near.js';
import {
  lookOf,
  lookParams,
  LOOK_WGSL,
  FINE_WGSL,
  KEYS,
  texelOf,
  pieceLook,
  lookAt,
  lookFor,
  lookSpare,
  wallField,
  zoned,
} from './look.js';
import { mkBuf, mipTexture, flush, fitOrtho, drawDepth, gpuOcclusion, shadowStamp } from './gpu.js';
import { joinPool } from './fload.js';
import { boldSys } from '../boldrock.js';
export const KNOBS = {
  clay: 0,
  gain: 1,
  amb: 1,
  cav: 1,
  spec: 0.6,
  sky: 1,
  dir: 1,
  bounce: 1,
  down: 1,
  eon: 0.7,
  micro: 0.6,
  soft: 1,
  dbg: 0,
  sun: 1,
  lift: 1,
  mip: 0.7,
  detail: 1,
  contact: 1,
  nvar: 1,
  relief: 1.0,
  ...NEAR_KNOBS,
};
const STRIDE = 28,
  XSTRIDE = 12,
  DSTRIDE = 24;
const HOST_U = /*wgsl*/ `
struct FlHost {
  sm: array<mat4x4f, 2>, si: array<vec4f, 2>,
  om: array<mat4x4f, 2>, oi: vec4f,
  reg: vec4f,
  k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f, cal: vec4f, k4: vec4f, k5: vec4f, k6: vec4f,
};
@group(1) @binding(40) var<uniform> fh: FlHost;
@group(1) @binding(41) var fhSM: texture_depth_2d_array;
@group(1) @binding(42) var fhCmp: sampler_comparison;
@group(1) @binding(43) var fhReg: texture_2d_array<f32>;
@group(1) @binding(44) var fhOM: texture_depth_2d_array;
`;
export const FL_SHADOW = /*wgsl*/ `
var<private> FL_TAP: array<vec2f, 12> = array<vec2f, 12>(vec2f(0.0, 0.0), vec2f(0.53, 0.18), vec2f(-0.21, 0.55), vec2f(-0.52, -0.25), vec2f(0.17, -0.56), vec2f(0.93, -0.21),
  vec2f(0.55, 0.78), vec2f(-0.38, 0.9), vec2f(-0.95, 0.22), vec2f(-0.7, -0.68), vec2f(0.05, -0.98), vec2f(0.72, -0.66));
fn flShadowAt(l: i32, p: vec3f, gn: vec3f, fnm: vec3f, L: vec3f, fw: f32, soft: f32, taps: i32) -> f32 {
  let I = fh.si[l]; let M = fh.sm[l]; let ts = I.x;
  let nl = dot(gn, L); let sn = sqrt(saturate(1.0 - nl * nl));
  let kc = fh.k4.y;
  let q = p + gn * (ts * mix(0.8 + 1.2 * sn, 0.5 + 0.7 * sn, kc));
  let c4 = M * vec4f(q, 1.0); let c = vec3f(c4.x * 0.5 + 0.5, 0.5 - c4.y * 0.5, c4.z);
  let slope = min(sn / max(nl, 0.12), 6.0);
  let rx = vec3f(M[0].x, M[1].x, M[2].x); let ry = vec3f(M[0].y, M[1].y, M[2].y); let rz = vec3f(M[0].z, M[1].z, M[2].z);
  let sx = length(rx); let sz = length(rz);
  let nf = vec3f(dot(fnm, rx) / sx, dot(fnm, ry) / sx, dot(fnm, rz) / sz);
  var dz = clamp(-nf.xy / min(nf.z, -0.2), vec2f(-4.0), vec2f(4.0));
  dz = dz * (sz / sx) * vec2f(2.0, -2.0) * kc;
  let zb = (ts * mix(0.7 + 0.6 * slope, 0.7 + 0.45 * slope, kc)) / I.y;
  let z = c.z - zb;
  let N = 1.0 / I.z;
  let sr = clamp(0.25 / ts, 2.0, 12.0);
  var bs = 0.0; var bn = 0.0;
  for (var i = 0; i < 5; i++) {
    let o = FL_TAP[select(i + 5, 0, i == 0)] * sr * I.z;
    let d = textureLoad(fhSM, clamp(vec2i((c.xy + o) * N), vec2i(0), vec2i(i32(N) - 1)), l, 0) - dot(o, dz);
    if (d < z) { bs += d; bn += 1.0; }
  }
  if (bn == 0.0) { return textureSampleCompareLevel(fhSM, fhCmp, c.xy, l, z); }
  let dist = (z - bs / bn) * I.y;
  let rad = clamp(max(dist * 0.0075 * soft, mix(0.6, 0.45, kc) * fw) / ts, mix(1.0, 0.8, kc), 10.0);
  let zz = z - ts * rad * mix(0.5, 0.25, kc) * slope / I.y;
  var s = 0.0;
  for (var i = 0; i < 12; i++) { if (i >= taps) { break; } let o = FL_TAP[i] * rad * I.z; s += textureSampleCompareLevel(fhSM, fhCmp, c.xy + o, l, zz + dot(o, dz)); }
  return s / f32(taps);
}
fn flInMap(l: i32, p: vec3f) -> f32 { let c = fh.sm[l] * vec4f(p, 1.0); return max(abs(c.x), abs(c.y)); }
fn flSelf(p: vec3f, gn: vec3f, fnm: vec3f, L: vec3f, fw: f32) -> f32 {
  let first = i32(fh.k3.w);
  if (first == 0 && fh.si[0].w > 0.5) {
    let e = flInMap(0, p);
    if (e < 0.97) {
      let a = flShadowAt(0, p, gn, fnm, L, fw, fh.k2.w, 12);
      if (e > 0.9 && fh.si[1].w > 0.5) { return mix(a, flShadowAt(1, p, gn, fnm, L, fw, fh.k2.w, 5), smoothstep(0.9, 0.97, e)); }
      return a;
    }
  }
  if (fh.si[1].w > 0.5 && flInMap(1, p) < 0.995) {
    if (fw < 0.08) { return flShadowAt(1, p, gn, fnm, L, fw, fh.k2.w, 12); }
    let I = fh.si[1]; let nl = dot(gn, L); let sn = sqrt(saturate(1.0 - nl * nl));
    let c4 = fh.sm[1] * vec4f(p + gn * (I.x * (1.0 + 1.5 * sn)), 1.0);
    let c = vec2f(c4.x * 0.5 + 0.5, 0.5 - c4.y * 0.5); let z = c4.z - I.x * (1.0 + 0.8 * min(sn / max(nl, 0.15), 5.0)) / I.y;
    let r = clamp(0.5 * fw / I.x, 0.75, 3.0) * I.z;
    return 0.25 * (textureSampleCompareLevel(fhSM, fhCmp, c + vec2f(r, 0.4 * r), 1, z) + textureSampleCompareLevel(fhSM, fhCmp, c - vec2f(r, 0.4 * r), 1, z)
      + textureSampleCompareLevel(fhSM, fhCmp, c + vec2f(-0.4 * r, r), 1, z) + textureSampleCompareLevel(fhSM, fhCmp, c + vec2f(0.4 * r, -r), 1, z));
  }
  return 1.0;
}
`;
const ENGINE = /*wgsl*/ `
fn flOthers(p: vec3f, n: vec3f) -> f32 {
  if (fh.oi.w < 0.5) { return objShadow(p + n * 0.2, n); }
  var l = 0; var c = smUV(fh.om[0], p); var ts = fh.oi.x;
  if (max(abs(c.x - 0.5), abs(c.y - 0.5)) > 0.49) { l = 1; c = smUV(fh.om[1], p); ts = fh.oi.y; if (max(abs(c.x - 0.5), abs(c.y - 0.5)) > 0.495) { return 1.0; } }
  c = smUV(fh.om[l], p + n * ts * 1.5);
  let z = c.z - ts * 1.5 / fh.oi.z; let N = f32(textureDimensions(fhOM).x); let tx = 1.0 / N;
  let d = textureLoad(fhOM, clamp(vec2i(c.xy * N), vec2i(0), vec2i(i32(N) - 1)), l, 0);
  var r = 1.2;
  if (d < z) { r = clamp((z - d) * fh.oi.z * SUN_RAD / ts, 1.2, 8.0); }
  else if (textureSampleCompareLevel(fhOM, fhCmp, c.xy + vec2f(2.0, 2.0) * tx, l, z) + textureSampleCompareLevel(fhOM, fhCmp, c.xy - vec2f(2.0, 2.0) * tx, l, z) > 1.999) { return 1.0; }
  var s = 0.0;
  for (var i = 0; i < 5; i++) { s += textureSampleCompareLevel(fhOM, fhCmp, c.xy + FL_TAP[i] * 1.7 * r * tx, l, z); }
  return s / 5.0;
}
struct FlSite { nb: vec3f, shade: f32, pen: f32, inside: f32, gain: f32, lit: f32, below: f32, h: f32 };
fn flSite(p: vec3f, gn: vec3f) -> FlSite {
  let uv = (p.xz - fh.reg.xy) * fh.reg.zw;
  let a = textureSampleLevel(fhReg, sLin, uv, 0, 0.0); let b = textureSampleLevel(fhReg, sLin, uv, 1, 0.0);
  var S: FlSite;
  S.shade = a.x; S.h = a.y; S.nb = normalize(vec3f(a.z, sqrt(max(1.0 - dot(a.zw, a.zw), 0.02)), a.w));
  S.inside = b.x; S.gain = b.y; S.lit = b.z; S.below = b.w; S.pen = 0.6;
  return S;
}
fn flTrainOcc(p: vec3f, n: vec3f) -> f32 { return trainOcc(p, n); }
fn flDyn(p: vec3f, gn: vec3f) -> f32 { return dynShadow(p, gn) * steamShadow(p); }
fn flOuterS(p: vec3f, gn: vec3f, S: FlSite, own: f32) -> f32 {
  var v = 1.0;
  if (own < 0.5) {
    let mine = smoothstep(-S.pen, S.pen, p.y + 0.3 - S.shade);
    if (S.inside > 0.99) { v = mine; } else { v = mix(terrainVisN(p + gn * 0.5, gn), mine, S.inside); }
  }
  if (v > 0.001) { v *= flOthers(p, gn); }
  if (v > 0.001) { v *= sunAtt(p); }
  return v;
}
fn flOuter(p: vec3f, gn: vec3f, S: FlSite, own: f32) -> f32 { let v = flOuterS(p, gn, S, own); return select(v, v * flDyn(p, gn), v > 0.001); }
struct FlAmb { F: Field, k: vec3f };
fn flAmbAt(p: vec3f, S: FlSite) -> FlAmb {
  var A: FlAmb;
  A.F = field(p + S.nb * 2.0 + vec3f(0.0, 1.0, 0.0));
  A.k = fh.cal.rgb * mix(1.0, S.gain, fh.k3.z) * flTrainOcc(p, S.nb);
  return A;
}
fn flIrr(A: FlAmb, S: FlSite, n: vec3f) -> vec3f {
  let hz = normalize(vec3f(frame.sunDir.x, 0.0, frame.sunDir.z));
  let k = fh.k1.z;
  let f0 = max(fieldE(A.F, S.nb), vec3f(1e-3));
  let f = clamp(fieldE(A.F, n) / f0, vec3f(0.5), vec3f(1.8));
  let sh = flSkyShape(n, hz, k) / flSkyShape(S.nb, hz, k);
  let r = mix(f, mix(f, vec3f(1.0), 0.5) * sh, 0.8 * min(k, 1.0));
  return f0 * A.k * clamp(r, vec3f(0.3), vec3f(2.2));
}
fn flSpecEnv(A: FlAmb, S: FlSite, p: vec3f, r: vec3f, rough: f32) -> vec3f {
  if (rough < 0.5) { return envSpec(p, r, rough); }
  return flIrr(A, S, r);
}
fn flDiffuseOnly() -> bool { return frame.tm.w > 0.5; }
`;
const HEAD = (X, VL, NL) => /*wgsl*/ `
struct FU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, i: vec4f, j: vec4f, k: vec4f, l: vec4f, m: vec4f, n: vec4f, o: vec4f, q: vec4f, r: vec4f };
@group(1) @binding(0) var<uniform> fu: FU;
@group(1) @binding(1) var fS: sampler;
@group(1) @binding(2) var fCol: texture_2d<f32>;
@group(1) @binding(3) var fLit: texture_2d<f32>;
@group(1) @binding(4) var fNrm: texture_2d<f32>;
@group(1) @binding(5) var fAux: texture_2d<f32>;
${HOST_U}
struct FVI { @location(0) p: vec3f, @location(1) n: vec2f, @location(2) col: vec4f, @location(3) lit: vec4f, @location(4) bent: vec4f${X ? ', @location(5) aux: vec4f, @location(6) uv: vec2f' : ''}${VL ? ', @location(9) la: vec4f, @location(10) lb: vec4f' : ''}${NL ? ', @location(11) na: vec4f, @location(12) nb: vec4f' : ''} };
struct FVO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) col: vec4f, @location(3) lit: vec4f, @location(4) bent: vec4f${X ? ', @location(5) aux: vec4f, @location(6) uv: vec2f' : ''}${VL ? ', @location(9) la: vec4f, @location(10) lb: vec4f' : ''}${NL ? ', @location(11) na: vec4f, @location(12) nb: vec4f' : ''} };
struct FlintIn { p: vec3f, n: vec3f, gn: vec3f, v: vec3f, uv: vec2f, fw: f32, albedo: vec3f, rough: f32, sky: f32, cav: f32, sun: f32, wet: f32, aux: vec4f, dx: vec3f, dy: vec3f, ux: vec2f, uy: vec2f };
struct FlintOut { albedo: vec3f, n: vec3f, rough: f32, sky: f32, cav: f32, sun: f32, wet: f32 };
fn flintPass(I: FlintIn) -> FlintOut { return FlintOut(I.albedo, I.n, I.rough, I.sky, I.cav, I.sun, I.wet); }
fn flOct(e: vec2f) -> vec3f { var n = vec3f(e.x, e.y, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
@vertex fn vs(v: FVI) -> FVO {
  var o: FVO; o.pos = frame.viewProj * vec4f(v.p, 1.0); o.w = v.p; o.n = flOct(v.n);
  o.col = vec4f(v.col.rgb * v.col.rgb, v.col.a); o.lit = v.lit; o.bent = v.bent;
  ${X ? 'o.aux = v.aux; o.uv = v.uv;' : ''}${VL ? ' o.la = v.la; o.lb = v.lb;' : ''}${NL ? ' o.na = v.na; o.nb = v.nb;' : ''}
  return o;
}
@vertex fn vsShadow(@location(0) p: vec3f) -> @builtin(position) vec4f { return shadowClip(p); }
`;
const BODY = (X, VL, NL, FN) => /*wgsl*/ `
${FN ? detailWGSL(45, 46) + FINE_WGSL : ''}
${FL_BRDF}
${FL_SHADE}
${NL ? NEAR_WGSL : ''}
${FL_SHADOW}
${LOOK_WGSL}
@fragment fn fs(i: FVO) -> GOut {
  let p = i.w; let V = normalize(frame.camPos.xyz - p); let L = frame.sunDir.xyz;
  let dx = dpdx(p); let dy = dpdy(p); let fw = max(length(dx), length(dy));
  let ndx = dpdx(i.n); let ndy = dpdy(i.n);
  ${X ? 'let uv = i.uv; var aux = i.aux;' : 'let uv = vec2f(0.0); var aux = vec4f(0.0);'}
  let ux0 = dpdx(uv); let uy0 = dpdy(uv);
  let mb = fh.cal.w * fu.d.w; let ux = ux0 * mb; let uy = uy0 * mb;
  let foot = sqrt(max(length(dx) * length(dy), 1e-10));
  var col = i.col; var lit = i.lit;
  let gn = flSafe(i.n, vec3f(0.0, 1.0, 0.0)); var n = gn;
  var spread = max(i.bent.w, 0.0) + min(sqrt(0.25 * (dot(ndx, ndx) + dot(ndy, ndy))), 0.25) * 0.5 * fh.k4.z;
  if (fu.a.x > 0.5) { let t = textureSampleGrad(fCol, fS, uv, ux, uy); col = vec4f(t.rgb * t.rgb, t.a); }
  if (fu.a.y > 0.5) { let t = textureSampleGrad(fLit, fS, uv, ux, uy); lit = vec4f(lit.rgb * t.rgb, max(lit.a, t.a)); }
  if (fu.a.z > 0.5) {
    let tn = textureSampleGrad(fNrm, fS, uv, ux0 * sqrt(mb), uy0 * sqrt(mb)).xyz * 2.0 - 1.0; let tl = length(tn);
    if (tl > 0.1) { n = tn / tl;
      spread = max(spread, sqrt(clamp((1.0 - tl - 0.012) / max(tl, 0.3) * 1.3, 0.0, 0.5)) * fh.k4.z); } }
  if (fu.a.w > 0.5) { aux = textureSampleGrad(fAux, fS, uv, ux, uy); }
  let n0a = n;
  var M = flintMat(FlintIn(p, n, gn, V, uv, fw, col.rgb, col.a, lit.r, lit.g, lit.b, lit.a, aux, dx, dy, ux, uy));
  n = flSafe(M.n, gn);
  let lk = saturate(fu.h.x);
  var LK: FlLook; LK.tone = 1.0; LK.hue = vec3f(1.0); LK.sunv = 1.0; LK.keyv = 1.0; LK.nb = gn; LK.K = vec3f(0.0, 1.0, 0.0); LK.rough = 0.5;
  var turf = 0.0; var st = 0.0; var mass = 0.0; var brk = 0.5;
  if (lk > 0.0 && fu.a.x > 0.5 && fu.a.y > 0.5 && fu.a.z > 0.5 && fu.o.w > 0.5) {
    if (fu.o.w > 1.5 && fu.a.w > 0.5) { st = smoothstep(0.1, 0.6, aux.g); turf = smoothstep(0.02, 0.12, (M.albedo.g - M.albedo.b) / max(M.albedo.g, 1e-3)) * step(0.05, aux.w); }
    let cm = saturate(fu.o.z * lk) * st;
    if (cm > 0.0) {
      let bc = textureSampleLevel(fCol, fS, uv, 5.0).rgb; let bl = textureSampleLevel(fLit, fS, uv, 4.0);
      M.albedo = mix(M.albedo, bc * bc, cm * (1.0 - turf));
      n = flSafe(mix(n, gn, cm), gn); M.cav = mix(M.cav, i.lit.g * bl.g, cm);
    }
${
  X
    ? `    if (fu.o.w > 2.5) {
      brk = i.aux.g; if (fu.o.w > 3.5) { brk = mix(brk, 0.1, saturate(aux.b)); }
      mass = (i.aux.r * 2.0 - 1.0) * fu.q.y + (i.aux.b * 2.0 - 1.0) * fu.q.w + (i.aux.a * 2.0 - 1.0) * fu.r.x;
    }`
    : ''
}
    brk = saturate(brk + fu.r.y);
    let dens = mix(1.0, mix(0.25, 1.5, smoothstep(0.2, 0.8, brk)), saturate(fu.q.x));
    // calm faces: take back some of the crinkle the material laid over the atlas
    let sk = saturate(fu.q.z * lk) * (1.0 - smoothstep(0.3, 0.8, brk)) * (1.0 - st) * (1.0 - turf);
    if (sk > 0.0) {
      n = flSafe(mix(n, flSafe(n0a, gn), sk), n);
      M.albedo = mix(M.albedo, col.rgb, sk * 0.8); M.cav = mix(M.cav, lit.g, sk);
    }
    LK = flLook(uv, ux0, uy0, gn, n, foot, (1.0 - st) * (1.0 - 0.7 * turf), sqrt(col.rgb), lit, dens, sk);
    if (fu.o.w < 2.5) { brk = LK.rough; }
    LK.dn *= 1.0 - 0.5 * sk; M.cav = clamp(M.cav + LK.cav, 0.0, 1.2);
    M.albedo *= LK.tone * LK.hue;
    n = flSafe(n + LK.dn * (fu.h.w * lk), n);
${
  FN
    ? `    // less on fresh breaks and on turf, more where the rock is broken
    let base = mix(1.1, 0.7, saturate(aux.x)) * (1.0 - 0.8 * turf) * mix(0.4, 1.0, smoothstep(0.04, 0.11, fu.n.w));
    let vary = base * mix(1.0, mix(0.1, 1.6, smoothstep(0.25, 0.8, brk)), saturate(fu.q.x)) + 0.5 * st * (1.0 - turf);
    let F = lkFine(p, dx, dy, gn, foot, vary * lk, base * mix(1.0, mix(0.6, 1.2, brk), saturate(fu.q.x)) * lk);
    let tilt = -(F.g - n * dot(F.g, n));
    M.albedo *= max(1.0 + F.tone, 0.3);
    M.cav = clamp(M.cav * (1.0 + F.cav), 0.1, 1.2);
    n = flSafe(n + tilt, n); LK.dn += tilt; spread += F.spread * lk;
    LK.keyv *= 1.0 + 0.6 * F.lit + 0.12 * saturate(vary * fu.m.w); LK.sunv *= 1.0 + 0.4 * F.lit;`
    : ''
}
  }
${X && !FN ? '  if (lk > 0.0 && fu.o.w < 0.5 && fu.a.x > 0.5 && fu.a.y > 0.5 && fu.a.z > 0.5 && fu.h.y + fu.h.w > 0.0) { let cr = lkCrisp(uv, ux0, uy0, gn, flSafe(n0a, gn), n, col.rgb, M.albedo, vec4f(lit.r, lit.g / max(i.lit.g, 0.01), saturate(M.sun), 0.0), L, lk); n = cr.n; M.albedo *= cr.tone; M.sun = cr.vis; LK.sunv = cr.sun; }\n' : ''}${FN ? '  if (fu.d.z > 0.0) { let F = lkBlock(p, dx, dy, gn, fu.d.z); M.albedo *= max(1.0 + F.tone, 0.3); M.cav = clamp(M.cav * (1.0 + F.cav), 0.3, 1.2); n = flSafe(n - (F.g - n * dot(F.g, n)), n); spread = max(spread, 0.1 * fu.d.z); }\n' : ''}  if (fh.k0.x > 0.5) { M.albedo = vec3f(0.2); M.rough = 0.9; M.wet = 0.0; if (fh.k0.x > 1.5) { n = gn; } }
  var alb = max(M.albedo, vec3f(0.0)) * fh.k0.y * fu.b.y;
  if (lk > 0.0) {
    let al = flLum(alb);
    alb = max(mix(vec3f(al), alb, mix(1.0, fu.k.x, lk)), vec3f(0.0)) * mix(1.0, fu.j.y, lk) * (vec3f(1.0) + vec3f(1.0, 0.0, -1.0) * (fu.k.y * lk));
  }
  var bn = n; var b0 = gn;
  if (fu.c.x > 0.5 && dot(i.bent.xyz, i.bent.xyz) > 0.01) {
    let b = normalize(i.bent.xyz);
    b0 = flSafe(b + (gn - b) * 0.25 * saturate(i.lit.r), gn);
    bn = flSafe(b + (n - gn) * 0.8 + (gn - b) * 0.25 * saturate(M.sky), n);
  }
${
  VL
    ? ''
    : `  let S = flSite(p, gn);
  let A = flAmbAt(p, S);`
}
  var sun = 0.0;
  let nl = dot(n, L);
  if (nl > -0.05 - 3.0 * spread && dot(gn, L) > -0.15 - spread && fh.k3.y > 0.0) {
    sun = saturate(M.sun);
${
  VL
    ? `    if (fu.c.y > 0.5) { sun *= i.la.w; } else if (sun > 0.001) { sun *= flOuterS(p, gn, flSite(p, gn), fu.b.w); }
    if (sun > 0.001 && fu.c.w < 0.5) {
      var fnm = flSafe(cross(dx, dy), gn); if (dot(fnm, gn) < 0.0) { fnm = -fnm; }
      sun = min(sun, flSelf(p, gn, fnm, L, fw) * i.lb.w); }
    if (sun > 0.001) { sun *= flDyn(p, gn); }`
    : `    if (sun > 0.001) { sun *= flOuter(p, gn, S, fu.b.w); }
    if (sun > 0.001 && fu.c.w < 0.5) {
      var fnm = flSafe(cross(dx, dy), gn); if (dot(fnm, gn) < 0.0) { fnm = -fnm; }
      sun = min(sun, flSelf(p, gn, fnm, L, fw)); }`
}
    sun *= fh.k3.y * LK.sunv * mix(1.0, fu.j.z, lk) * exp2(clamp(mass, -2.0, 2.0) * fu.r.z * lk);${NL ? ' if (fu.c.z > 0.0) { sun *= exp2(max(lkCleft(i.na), -1.0) * fu.c.z * fu.r.z * lk); }' : ''}
  }
  let E = frame.sunE.rgb;
  var Lt: FlLight;
  Lt.L = L; Lt.E = E; Lt.sun = sun;
  var ka = fh.k0.z * fu.b.z;
  var kb = 1.0;
  if (lk > 0.0) {
    let op = saturate(M.sky) * mix(1.0, saturate(M.cav), 0.5);
    let rc = clamp(exp2((op - 0.8) * 3.0 * fu.i.w * lk), 0.5, 1.2);
    let rd = dot(LK.dn, LK.K) * 2.0 * fu.i.x * lk;
    let rk = exp2(clamp(rd / (1.0 + abs(rd) * 0.7), -1.2, 0.8)) * LK.keyv;
${NL ? '    var mo = lkModel(select(i.na, vec4f(i.na.xyz, 0.5 * mix(i.na.w * 2.0, saturate(M.sky), 0.6)), fu.o.w > 0.5), i.nb, n, lk); if (fu.r.w + fu.c.z != 0.0) { mo *= lkForm(i.na, i.nb, gn, n, saturate(M.sky), sun, lk); }' : '    let mo = 1.0;'}
    let ms = exp2(clamp(mass, -2.0, 2.0) * lk);
    let kt = mix(rc * rk * mo * ms, min(rc * rk * mo, 1.0) * mix(1.0, ms, 0.5), 0.7 * turf);
    ka *= mix(1.0, fu.j.w, lk) * kt * (1.0 + fu.n.z * lk * (1.0 - saturate(op))); kb = mix(1.0, kt, 0.7);
  }
${
  VL
    ? `  let hz = normalize(vec3f(L.x, 0.0, L.z));
  let dk2 = clamp(flSkyShape(bn, hz, fh.k1.z) / flSkyShape(b0, hz, fh.k1.z), vec3f(0.5), vec3f(1.8));
  Lt.irr = i.la.rgb * mix(vec3f(1.0), dk2, 0.8 * min(fh.k1.z, 1.0)) * (ka * trainOcc(p, b0));
  let near = i.lb.x; let below = i.lb.y;`
    : `  Lt.irr = flIrr(A, S, bn) * ka;
  let near = S.lit; let below = S.below;`
}
  let facing = 0.55 + 0.45 * saturate(0.5 - 0.5 * dot(bn, L));
  Lt.bounce = E * vec3f(0.20, 0.175, 0.15) * (near * facing * 0.55 * fh.k1.w * fh.k3.y);
  let dn = saturate(0.5 - 0.5 * bn.y);
  Lt.down = E * vec3f(0.20, 0.165, 0.12) * (below * dn * dn * 0.5 * fh.k2.x * fh.k3.y);
  Lt.bounce *= kb; Lt.down *= kb;
  Lt.spec = vec3f(0.0);
  let dOnly = flDiffuseOnly();
${
  VL
    ? `  if (!dOnly && fh.k1.x > 0.0) { let rr = mix(M.rough, 0.3, M.wet * 0.8); if (rr < 0.5) { Lt.spec = envSpec(p, reflect(-V, n), rr) * ka; } else { Lt.spec = Lt.irr; } }`
    : `  if (!dOnly && fh.k1.x > 0.0) { Lt.spec = flSpecEnv(A, S, p, reflect(-V, n), mix(M.rough, 0.3, M.wet * 0.8)) * ka; }`
}
  let Sf = FlSurf(alb, n, gn, bn, V, M.rough, M.sky, M.cav, M.wet, spread);
${
  NL
    ? `  let nw = saturate(fu.e.x * fh.k5.x);
  let kn = FlKnob(fh.k0.w, fh.k1.x, fh.k2.y * (1.0 - 0.9 * saturate(fu.i.z * lk) * step(fu.o.w, 0.5)), fh.k2.z, fh.k1.y);
  var NA = i.na; var NB = i.nb;
  if (fu.o.w > 0.5) { NA.w = mix(NA.w, 0.5 * saturate(M.sky), 0.6); NB = vec4f(mix(NB.xyz, gn * 0.5 + 0.5, 0.5), NB.w); }
  let NX = flNear(flAmbOf(Sf, Lt, kn), NA, NB, gn, n, saturate(M.cav));
  Lt.bounce *= mix(1.0, NX.w, nw); Lt.down *= mix(1.0, NX.w, nw);
  var AX = NX.rgb; let aw = nw;`
    : `  let kn = FlKnob(fh.k0.w, fh.k1.x, fh.k2.y, fh.k2.z, fh.k1.y); var AX = vec3f(0.0); let aw = 0.0;`
}
  var cw = aw;
  if (lk > 0.0 && (fu.m.y != 0.0 || fu.o.x > 0.0 || fu.o.y > 0.0 || LK.pale > 0.0)) {
    AX = mix(flAmbOf(Sf, Lt, kn), AX, aw); cw = 1.0;
    if (fu.m.y != 0.0) {
      // on close rock the curve follows the light more than the albedo, so weathering keeps its own strength
      let q = flLum(AX * select(alb, mix(vec3f(0.2), alb, 0.5), fu.o.w < 0.5)) / fu.m.z;
      let cg = mix(1.0, clamp(pow(max(q, 1e-3), fu.m.y), 0.4, 1.8), lk);
      AX *= cg; Lt.spec *= cg;
    }
    AX = lkGrade(AX, alb, lk); Lt.spec = lkGrade(Lt.spec, alb, lk);
    let pg = exp2(-LK.pale * (1.0 - turf)); AX *= pg; Lt.spec *= pg; Lt.bounce *= pg; Lt.down *= pg;
  }
  var c = flShadeX(Sf, Lt, kn, dOnly, vec4f(AX, cw));
  return makeOut(c, p, p);
}`;
const BAKE = /*wgsl*/ `
${HOST_U}
${FL_BRDF}
${FL_SHADE}
${FL_SHADOW}
${ENGINE.replace('return trainOcc(p, n);', 'return 1.0;')}
struct BU { n: u32, own: f32, bent: f32, pad: f32 };
@group(1) @binding(50) var<uniform> bu: BU;
@group(1) @binding(51) var<storage, read> bvb: array<u32>;
@group(1) @binding(52) var<storage, read_write> bout: array<vec2u>;
fn bOct(w: u32) -> vec3f { let e = unpack2x16snorm(w); var n = vec3f(e.x, e.y, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + g.y * 65535u * 64u; if (i >= bu.n) { return; }
  let o = i * 7u;
  let p = vec3f(bitcast<f32>(bvb[o]), bitcast<f32>(bvb[o + 1u]), bitcast<f32>(bvb[o + 2u]));
  let gn = bOct(bvb[o + 3u]); let lit = unpack4x8unorm(bvb[o + 5u]); let bt = unpack4x8snorm(bvb[o + 6u]).xyz;
  var b0 = gn; if (bu.bent > 0.5 && dot(bt, bt) > 0.01) { let b = normalize(bt); b0 = flSafe(b + (gn - b) * 0.25 * saturate(lit.r), gn); }
  let S = flSite(p, gn); let A = flAmbAt(p, S);
  let irr = flIrr(A, S, b0);
  let att = sunAtt(p);
  var outer = 0.0; if (dot(gn, frame.sunDir.xyz) > -0.4 - max(unpack4x8snorm(bvb[o + 6u]).w, 0.0)) { outer = flOuterS(p, gn, S, bu.own); }
  bout[i * 2u] = vec2u(pack2x16float(irr.rg), pack2x16float(vec2f(irr.b, outer)));
  bout[i * 2u + 1u] = vec2u(pack2x16float(vec2f(S.lit, S.below)), pack2x16float(vec2f(0.0, att)));
}`;
const CUTS = [0, 4.5, 7.5, 12.5, 16, 21, 25.5, 1e9];
let cuts = CUTS;
export const shotAt = (t) => {
  let s = 1;
  while (s < 7 && t >= cuts[s]) s++;
  return s;
};
const maskOf = (s) => (s ? s.reduce((m, v) => m | (1 << v), 0) : 0xfe);
function octEnc(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z);
  if (!(l > 1e-9)) {
    x = 0;
    y = 1;
    z = 0;
  } else {
    x /= l;
    y /= l;
    z /= l;
  }
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  return ((Math.round(x * 32767) & 0xffff) | ((Math.round(y * 32767) & 0xffff) << 16)) >>> 0;
}
const spread10 = (v) => {
  v &= 1023;
  v = (v | (v << 16)) & 0x030000ff;
  v = (v | (v << 8)) & 0x0300f00f;
  v = (v | (v << 4)) & 0x030c30c3;
  v = (v | (v << 2)) & 0x09249249;
  return v;
};
export function chunk(pos, idx, box, size = 12000) {
  const nt = (idx.length / 3) | 0;
  const bb = (I, a, b) => {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = a; i < b; i++) {
      const k = I[i] * 3;
      for (let c = 0; c < 3; c++) {
        const v = pos[k + c];
        if (v < lo[c]) lo[c] = v;
        if (v > hi[c]) hi[c] = v;
      }
    }
    return { lo, hi };
  };
  if (nt <= size * 1.5) return { idx, chunks: [{ first: 0, count: nt * 3, ...box }] };
  const ext = Math.max(box.hi[0] - box.lo[0], box.hi[1] - box.lo[1], box.hi[2] - box.lo[2], 1e-3),
    s = 1023 / ext;
  const G = 32,
    key = new Uint16Array(nt),
    order = new Uint32Array(G * G * G),
    rank = new Uint16Array(G * G * G);
  for (let i = 0; i < G * G * G; i++) order[i] = i;
  const code = (i) => spread10(i % G) | (spread10(((i / G) | 0) % G) << 1) | (spread10((i / (G * G)) | 0) << 2);
  const codes = Array.from(order, code);
  order.sort((a, b) => codes[a] - codes[b]);
  order.forEach((v, r) => (rank[v] = r));
  const cnt = new Uint32Array(G * G * G + 1),
    q = 31.99 / ext;
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3,
      b = idx[t * 3 + 1] * 3,
      c = idx[t * 3 + 2] * 3;
    const x = (((pos[a] + pos[b] + pos[c]) / 3 - box.lo[0]) * q) | 0,
      y = (((pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3 - box.lo[1]) * q) | 0,
      z = (((pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 - box.lo[2]) * q) | 0;
    const k = rank[(x + y * G + z * G * G) % (G * G * G)];
    key[t] = k;
    cnt[k + 1]++;
  }
  for (let i = 0; i < G * G * G; i++) cnt[i + 1] += cnt[i];
  const out = new Uint32Array(nt * 3),
    fill = cnt.slice();
  for (let t = 0; t < nt; t++) {
    const o = fill[key[t]]++ * 3;
    out[o] = idx[t * 3];
    out[o + 1] = idx[t * 3 + 1];
    out[o + 2] = idx[t * 3 + 2];
  }
  const nC = Math.ceil(nt / size),
    per = Math.ceil(nt / nC),
    chunks = [];
  for (let i = 0; i < nC; i++) {
    const a = i * per * 3,
      b = Math.min(nt, (i + 1) * per) * 3;
    if (b > a) chunks.push({ first: a, count: b - a, ...bb(out, a, b) });
  }
  return { idx: out, chunks };
}
const u32of = (A, n) => {
  if (A.byteOffset % 4 === 0) return new Uint32Array(A.buffer, A.byteOffset, n);
  return new Uint32Array(new Uint8Array(A.buffer, A.byteOffset, n * 4).slice().buffer);
};
function pack(list, X) {
  let nv = 0,
    ni = 0;
  for (const P of list) {
    nv += P.pos.length / 3;
    ni += P.idx.length;
  }
  const buf = new ArrayBuffer(nv * STRIDE),
    F = new Float32Array(buf),
    W = new Uint32Array(buf),
    I8 = new Int8Array(buf);
  const xb = X ? new ArrayBuffer(nv * XSTRIDE) : null,
    XF = X && new Float32Array(xb),
    XW = X && new Uint32Array(xb);
  const idx = new Uint32Array(ni),
    chunks = [];
  let v0 = 0,
    i0 = 0;
  for (const P of list) {
    const n = P.pos.length / 3,
      pos = P.pos,
      nrm = P.nrm || meshNormals(pos, P.idx);
    const col = P.col && u32of(P.col, n),
      lit = P.lit && u32of(P.lit, n),
      bent = P.bent && u32of(P.bent, n),
      aux = X && P.aux && u32of(P.aux, n);
    const sp = Math.round(Math.min(1, P.spread || 0) * 127) << 24;
    for (let i = 0; i < n; i++) {
      const o = (v0 + i) * 7;
      F[o] = pos[i * 3];
      F[o + 1] = pos[i * 3 + 1];
      F[o + 2] = pos[i * 3 + 2];
      W[o + 3] = octEnc(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]);
      W[o + 4] = col ? col[i] : 0xdc696969;
      W[o + 5] = lit ? lit[i] : 0x00ffffff;
      W[o + 6] = ((bent ? bent[i] & 0xffffff : 0) | sp) >>> 0;
      if (X) {
        const e = (v0 + i) * 3;
        XW[e] = aux ? aux[i] : 0;
        if (P.uv) {
          XF[e + 1] = P.uv[i * 2];
          XF[e + 2] = P.uv[i * 2 + 1];
        }
      }
    }
    const C = chunk(pos, P.idx, P.box || bounds(pos));
    for (let i = 0; i < C.idx.length; i++) idx[i0 + i] = C.idx[i] + v0;
    for (const c of C.chunks) chunks.push({ ...c, first: c.first + i0 });
    i0 += C.idx.length;
    v0 += n;
  }
  return { buf, xb, idx, chunks, nv };
}
function toHalf(v) {
  F32[0] = v;
  const x = U32[0];
  const s = (x >> 16) & 0x8000,
    e = ((x >> 23) & 0xff) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | (e << 10) | (m >> 13);
}
const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
function blur(A, w, h, r) {
  if (r < 1) return A;
  const T = new Float32Array(A.length),
    O = new Float32Array(A.length);
  for (let pass = 0; pass < 2; pass++) {
    const S = pass ? O : A;
    for (let j = 0; j < h; j++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += S[j * w + Math.min(w - 1, Math.max(0, i))];
      for (let i = 0; i < w; i++) {
        T[j * w + i] = acc / (2 * r + 1);
        acc += S[j * w + Math.min(w - 1, i + r + 1)] - S[j * w + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < w; i++) {
      let acc = 0;
      for (let j = -r; j <= r; j++) acc += T[Math.min(h - 1, Math.max(0, j)) * w + i];
      for (let j = 0; j < h; j++) {
        O[j * w + i] = acc / (2 * r + 1);
        acc += T[Math.min(h - 1, j + r + 1) * w + i] - T[Math.max(0, j - r) * w + i];
      }
    }
  }
  return O;
}
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function regionMap(pieces, box, sun, world, covered) {
  const pad = 16,
    ext = Math.max(box.hi[0] - box.lo[0], box.hi[2] - box.lo[2]) + 2 * pad;
  const cell = Math.max(1, ext / 256),
    w = Math.ceil((box.hi[0] - box.lo[0] + 2 * pad) / cell),
    h = Math.ceil((box.hi[2] - box.lo[2] + 2 * pad) / cell),
    N = w * h;
  const x0 = box.lo[0] - pad,
    z0 = box.lo[2] - pad,
    H = world.heightAt;
  const top = new Float32Array(N).fill(-1e9),
    foot = new Float32Array(N);
  for (const P of pieces) {
    const p = P.pos,
      st = Math.max(1, Math.floor(p.length / 3 / 400000)) * 3;
    for (let i = 0; i < p.length; i += st) {
      const k = (((p[i + 2] - z0) / cell) | 0) * w + (((p[i] - x0) / cell) | 0);
      if (p[i + 1] > top[k]) top[k] = p[i + 1];
      foot[k] = 1;
    }
    if (P.idx.length < 600000)
      for (let t = 0; t < P.idx.length; t += 3) {
        const a = P.idx[t] * 3,
          b = P.idx[t + 1] * 3,
          c = P.idx[t + 2] * 3;
        const k =
            ((((p[a + 2] + p[b + 2] + p[c + 2]) / 3 - z0) / cell) | 0) * w +
            ((((p[a] + p[b] + p[c]) / 3 - x0) / cell) | 0),
          y = (p[a + 1] + p[b + 1] + p[c + 1]) / 3;
        if (y > top[k]) top[k] = y;
        foot[k] = 1;
      }
  }
  const base = new Float32Array(N),
    surf = new Float32Array(N);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        x = x0 + (i + 0.5) * cell,
        z = z0 + (j + 0.5) * cell;
      base[k] = H(x, z);
      if (covered) {
        const t = covered(x, z);
        if (t !== null) {
          foot[k] = 1;
          if (top[k] < -1e8) top[k] = t;
        }
      }
    }
  const R = Math.max(1, Math.round(3 / cell)),
    grown = blur(foot, w, h, R);
  for (let k = 0; k < N; k++) surf[k] = top[k] > -1e8 ? top[k] : base[k];
  const hl = Math.hypot(sun[0], sun[2]),
    sx = sun[0] / hl,
    sz = sun[2] / hl,
    rise = sun[1] / hl;
  const inF = (x, z) => {
    const i = ((x - x0) / cell) | 0,
      j = ((z - z0) / cell) | 0;
    return x >= x0 && z >= z0 && i < w && j < h && grown[j * w + i] > 0.08;
  };
  const S = 2,
    cw = Math.ceil(w / S) + 1,
    chh = Math.ceil(h / S) + 1,
    sh = new Float32Array(cw * chh);
  for (let j = 0; j < chh; j++)
    for (let i = 0; i < cw; i++) {
      const x = x0 + (i * S + 0.5) * cell,
        z = z0 + (j * S + 0.5) * cell;
      let m = -2000;
      for (let d = 1; d < 3000; d += d < 60 ? 1.5 : d * 0.04) {
        const qx = x + sx * d,
          qz = z + sz * d;
        if (d < 400 && inF(qx, qz)) continue;
        const v = H(qx, qz) - d * rise;
        if (v > m) m = v;
        if (m + d * rise > 4000) break;
      }
      sh[j * cw + i] = Math.max(m, -1500);
    }
  const lit = new Float32Array(N);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        y = surf[k] + 0.5;
      let v = 1;
      for (let d = cell * 1.5; d < 120; d += Math.max(cell, d * 0.08)) {
        const a = Math.floor(i + 0.5 + (sx * d) / cell),
          b = Math.floor(j + 0.5 + (sz * d) / cell);
        const hh =
          a >= 0 && b >= 0 && a < w && b < h
            ? surf[b * w + a]
            : H(x0 + (i + 0.5) * cell + sx * d, z0 + (j + 0.5) * cell + sz * d);
        if (hh > y + d * rise) {
          v = 0;
          break;
        }
      }
      lit[k] = v;
    }
  const bs = blur(surf, w, h, Math.max(1, Math.round(3 / cell))),
    bb = blur(blur(base, w, h, Math.max(1, Math.round(10 / cell))), w, h, Math.max(1, Math.round(10 / cell)));
  const nrmAt = (A, i, j) => {
    const i0 = Math.max(0, i - 1),
      i1 = Math.min(w - 1, i + 1),
      j0 = Math.max(0, j - 1),
      j1 = Math.min(h - 1, j + 1);
    const gx = (A[j * w + i0] - A[j * w + i1]) / ((i1 - i0) * cell),
      gz = (A[j0 * w + i] - A[j1 * w + i]) / ((j1 - j0) * cell),
      l = Math.hypot(gx, 1, gz);
    return [gx / l, 1 / l, gz / l];
  };
  const recv = new Float32Array(N),
    gainA = new Float32Array(N);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        n = nrmAt(bs, i, j);
      recv[k] = lit[k] * Math.min(1, Math.max(0, n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2] + 0.15));
      const x = x0 + (i + 0.5) * cell,
        z = z0 + (j + 0.5) * cell;
      const occ = world.occAt ? world.occAt(x, z) : 1,
        wgt = world.weightAt ? world.weightAt(x, z) : 0;
      const above = world.riverY ? base[k] - world.riverY(z) : 200;
      const deep = (1 - sstep(250, 600, Math.hypot(x, z))) * (1 - sstep(20, 110, above));
      const g1 = (1 + (occ - 1) * (0.8 - 0.4 * deep)) * (1 + 0.8 * deep);
      gainA[k] = occ + (g1 - occ) * wgt;
    }
  const gainB = blur(gainA, w, h, Math.max(1, Math.round(8 / cell)));
  const litN = blur(recv, w, h, Math.max(1, Math.round(6 / cell))),
    litW = blur(lit, w, h, Math.max(1, Math.round(14 / cell)));
  const out = new Uint16Array(N * 8);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        x = x0 + (i + 0.5) * cell,
        z = z0 + (j + 0.5) * cell;
      const fi = i / S,
        fj = j / S,
        a = fi | 0,
        b = fj | 0,
        u = fi - a,
        v = fj - b,
        q = b * cw + a;
      const shade = (sh[q] * (1 - u) + sh[q + 1] * u) * (1 - v) + (sh[q + cw] * (1 - u) + sh[q + cw + 1] * u) * v;
      let [gx, gy, gz] = nrmAt(bb, i, j);
      const gain = gainB[k];
      const ox = gx / (Math.hypot(gx, gz) || 1),
        oz = gz / (Math.hypot(gx, gz) || 1);
      const bi = Math.min(w - 1, Math.max(0, Math.round(i + (ox * 12) / cell))),
        bj = Math.min(h - 1, Math.max(0, Math.round(j + (oz * 12) / cell)));
      out[k * 4] = toHalf(shade);
      out[k * 4 + 1] = toHalf(base[k]);
      out[k * 4 + 2] = toHalf(gx);
      out[k * 4 + 3] = toHalf(gz);
      const o = N * 4 + k * 4;
      out[o] = toHalf(sstep(0.02, 0.3, grown[k]));
      out[o + 1] = toHalf(gain);
      out[o + 2] = toHalf(litN[k]);
      out[o + 3] = toHalf(litW[bj * w + bi]);
    }
  return { data: out, w, h, reg: [x0, z0, 1 / (w * cell), 1 / (h * cell)] };
}
const union = (list) => {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const b of list)
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c], b.lo[c]);
      hi[c] = Math.max(hi[c], b.hi[c]);
    }
  return { lo, hi };
};
const inView = (pl, c) => {
  if (!pl) return true;
  for (let i = 0; i < pl.length; i++) {
    const q = pl[i];
    if (
      q[0] * (q[0] > 0 ? c.hi[0] : c.lo[0]) +
        q[1] * (q[1] > 0 ? c.hi[1] : c.lo[1]) +
        q[2] * (q[2] > 0 ? c.hi[2] : c.lo[2]) +
        q[3] <
      0
    )
      return false;
  }
  return true;
};
function shotMasks(cams, heightAt, covered) {
  return (c) => {
    let m = 0;
    const cx = (c.lo[0] + c.hi[0]) / 2,
      cy = (c.lo[1] + c.hi[1]) / 2,
      cz = (c.lo[2] + c.hi[2]) / 2,
      r = Math.hypot(c.hi[0] - cx, c.hi[1] - cy, c.hi[2] - cz) + 2;
    for (let s = 1; s <= 7; s++) {
      let seen = !cams[s];
      for (const K of cams[s] || []) {
        const vx = cx - K.p[0],
          vy = cy - K.p[1],
          vz = cz - K.p[2],
          d = Math.hypot(vx, vy, vz);
        if (d < r + 5) {
          seen = true;
          break;
        }
        const f = vx * K.f[0] + vy * K.f[1] + vz * K.f[2];
        if (f < -r) continue;
        const ax = Math.abs(vx * K.r[0] + vy * K.r[1] + vz * K.r[2]),
          ay = Math.abs(vx * K.u[0] + vy * K.u[1] + vz * K.u[2]);
        if (ax - r * 1.5 > f * K.tx * 1.25 || ay - r * 1.5 > f * K.ty * 1.25) continue;
        if (!heightAt) {
          seen = true;
          break;
        }
        const probes = [
          [cx, c.hi[1], cz],
          [c.lo[0], c.hi[1], c.lo[2]],
          [c.hi[0], c.hi[1], c.hi[2]],
          [c.lo[0], cy, c.hi[2]],
          [c.hi[0], cy, c.lo[2]],
          [cx, cy, cz],
        ];
        for (const t of probes) {
          const dx = t[0] - K.p[0],
            dy = t[1] - K.p[1],
            dz = t[2] - K.p[2],
            L = Math.hypot(dx, dy, dz);
          let hit = false;
          for (let u = 4; u < L - r - 6; u += Math.max(2, u * 0.03)) {
            const x = K.p[0] + (dx * u) / L,
              y = K.p[1] + (dy * u) / L,
              z = K.p[2] + (dz * u) / L;
            if (heightAt(x, z) > y + 3 && !(covered && covered(x, z) !== null)) {
              hit = true;
              break;
            }
          }
          if (!hit) {
            seen = true;
            break;
          }
        }
        if (seen) break;
      }
      if (seen) m |= 1 << s;
    }
    return m;
  };
}
const NOMINAL = {};
async function filmCams(asp = 16 / 9) {
  const S = await import('../../../vista/slots.js').catch(() => null);
  if (!S?.FILM_SHOTS) return null;
  cuts = [...S.FILM_SHOTS.map((s) => s.t0), 1e9];
  const cams = [];
  const mk = (p, q, fov) => {
    const ty = Math.tan((fov * Math.PI) / 360);
    let f = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const l = Math.hypot(...f);
    f = f.map((v) => v / l);
    let r = [-f[2], 0, f[0]];
    const rl = Math.hypot(...r) || 1;
    r = r.map((v) => v / rl);
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    return [...p, ...f, ty].every(Number.isFinite) && l > 0 ? { p, f, r, u, ty, tx: ty * Math.max(asp, 16 / 9) } : null;
  };
  S.FILM_SHOTS.forEach((s, i) => {
    if (i >= 7) return;
    const list = [];
    try {
      if (S.filmCamera) {
        const n = Math.max(6, Math.min(12, Math.ceil((s.t1 - s.t0) / 0.75)));
        for (let q = 0; q <= n; q++) {
          const c = S.filmCamera(s.t0 + (s.t1 - s.t0) * Math.min(0.999, q / n), NOMINAL);
          const K = mk(Array.from(c.position), Array.from(c.target), c.fovY || s.fov || 40);
          if (!K) throw 0;
          list.push(K);
        }
      }
    } catch (e) {
      list.length = 0;
    }
    if (!list.length) {
      const K = s.keys || [];
      const n = Math.min(8, K.length);
      for (let q = 0; q < n; q++) {
        const k = K[Math.round((q * (K.length - 1)) / Math.max(1, n - 1))],
          C = mk([k[1], k[2], k[3]], [k[4], k[5], k[6]], s.fov || 40);
        if (C) list.push(C);
      }
    }
    if (!list.length) return;
    let gap = 0,
      turn = 1;
    for (let q = 1; q < list.length; q++) {
      const a = list[q - 1],
        b = list[q];
      gap = Math.max(gap, Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]));
      turn = Math.min(turn, a.f[0] * b.f[0] + a.f[1] * b.f[1] + a.f[2] * b.f[2]);
    }
    list.reach = gap * 0.75 + 3;
    list.cos = Math.cos(Math.min(0.5, Math.acos(Math.min(1, turn)) * 0.75) + 0.07);
    cams[i + 1] = list;
  });
  return cams;
}
function inEnvelope(list, c, asp) {
  if (!list || !c?.position || !c.target) return true;
  const p = c.position,
    x = c.target[0] - p[0],
    y = c.target[1] - p[1],
    z = c.target[2] - p[2],
    l = Math.hypot(x, y, z) || 1,
    ty = Math.tan(((c.fovY || 40) * Math.PI) / 360);
  for (const K of list)
    if (
      Math.hypot(p[0] - K.p[0], p[1] - K.p[1], p[2] - K.p[2]) <= list.reach &&
      (x * K.f[0] + y * K.f[1] + z * K.f[2]) / l >= list.cos &&
      ty <= K.ty * 1.1 &&
      ty * asp <= K.tx * 1.1
    )
      return true;
  return false;
}
function meshStats(P) {
  const p = P.pos,
    N = P.nrm,
    I = P.idx,
    st = Math.max(1, (I.length / 3 / 4000) | 0) * 3;
  let len = 0,
    n = 0,
    flip = 0;
  for (let t = 0; t + 2 < I.length; t += st) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2],
      vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    len += Math.sqrt(ux * ux + uy * uy + uz * uz);
    n++;
    if (N && x * N[a] + y * N[a + 1] + z * N[a + 2] < 0) flip++;
  }
  return { edge: n ? len / n : 1, flip: n ? flip / n : 0 };
}
const sigOf = (A, w, h) => {
  let s = w * 31 + h;
  const st = Math.max(1, (A.length / 997) | 0);
  for (let i = 0; i < A.length; i += st) s = (Math.imul(s, 16777619) ^ A[i]) >>> 0;
  return s + ':' + A.length;
};
const hasVar = (A, c) => {
  if (!A) return false;
  const st = Math.max(1, (A.length / 4 / 5000) | 0) * 4;
  for (let i = c; i < A.length; i += st) if (A[i] < 250) return true;
  return false;
};
const A_ = (l, o, f) => ({ shaderLocation: l, offset: o, format: f });
const vb0 = {
  arrayStride: STRIDE,
  attributes: [
    A_(0, 0, 'float32x3'),
    A_(1, 12, 'snorm16x2'),
    A_(2, 16, 'unorm8x4'),
    A_(3, 20, 'unorm8x4'),
    A_(4, 24, 'snorm8x4'),
  ],
};
const vb1 = { arrayStride: XSTRIDE, attributes: [A_(5, 0, 'unorm8x4'), A_(6, 4, 'float32x2')] };
const vb4 = { arrayStride: 8, attributes: [A_(11, 0, 'unorm8x4'), A_(12, 4, 'unorm8x4')] };
const vb3 = { arrayStride: 16, attributes: [A_(9, 0, 'float16x4'), A_(10, 8, 'float16x4')] };
const PLAIN = 'fn flintMat(I: FlintIn) -> FlintOut { return flintPass(I); }\n';
const HOST_L = [
  { binding: 40, visibility: 3, buffer: {} },
  { binding: 41, visibility: 2, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
  { binding: 42, visibility: 2, sampler: { type: 'comparison' } },
  { binding: 43, visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
  { binding: 44, visibility: 2, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
];
const layoutOf = (d, nt, DT) =>
  d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 3, buffer: {} },
      { binding: 1, visibility: 2, sampler: {} },
      { binding: 6, visibility: 2, sampler: {} },
      ...[2, 3, 4, 5, ...Array.from({ length: nt }, (_, i) => 8 + i)].map((binding) => ({
        binding,
        visibility: 2,
        texture: { sampleType: 'float' },
      })),
      ...HOST_L,
      ...(DT
        ? [
            { binding: 45, visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
            { binding: 46, visibility: 2, sampler: {} },
          ]
        : []),
    ],
  });
const matOf = (w) => (w && /fn\s+flintMat/.test(w) ? w + '\n' : PLAIN);
const codeOf = (k, m, VL, NL, adapter = ENGINE) => {
  const X = k === 1 || k === 3;
  return (
    HEAD(X, VL, NL) +
    (/@binding\(\s*6u?\s*\)/.test(m) ? '' : '@group(1) @binding(6) var fRep: sampler;\n') +
    m +
    BODY(X, VL, NL, k >= 2).replace('@fragment fn fs', adapter + '\n@fragment fn fs')
  );
};
const descOf = (k, VL, NL) => ({
  vertexBuffers: [vb0, ...(k & 1 ? [vb1] : []), ...(VL ? [vb3] : []), ...(NL ? [vb4] : [])],
  shadowBuffers: [{ arrayStride: STRIDE, attributes: [A_(0, 0, 'float32x3')] }],
});
const vlLayout = (d) =>
  d.createBindGroupLayout({
    entries: [
      ...HOST_L.map((e) => ({ ...e, visibility: 4 })),
      { binding: 50, visibility: 4, buffer: {} },
      { binding: 51, visibility: 4, buffer: { type: 'read-only-storage' } },
      { binding: 52, visibility: 4, buffer: { type: 'storage' } },
    ],
  });
const vlOn = (ctx) =>
  ctx.param('flintvl', 1) && ctx.compute && ctx.commonWGSL && ctx.engine?.mainView && ctx.engine.bgl;
const pools = new WeakMap();
function poolOf(ctx) {
  const d = ctx.device,
    E = ctx.engine;
  let P = pools.get(d);
  if (P) return P;
  const made = new Map(),
    lays = new Map();
  P = {
    layout(nt, DT) {
      const k = nt + ':' + !!DT;
      if (!lays.has(k)) lays.set(k, layoutOf(d, nt, DT));
      return lays.get(k);
    },
    vl() {
      if (!P.v) {
        const bgl = vlLayout(d);
        P.v = {
          bgl,
          job: ctx.compute(
            ctx.commonWGSL + BAKE,
            'flint-vlight',
            'main',
            d.createPipelineLayout({ bindGroupLayouts: [E.bgl, bgl] }),
          ),
        };
        P.v.job.catch(() => {});
      }
      return P.v;
    },
    key: (desc, sig) => sig + desc.cullMode + desc.code,
    has: (desc, sig) => made.has(P.key(desc, sig)),
    warm(desc, sig) {
      const k = P.key(desc, sig);
      if (made.has(k)) return;
      const dr = ctx.addDrawable({ ...desc, draw() {} }),
        i = E.drawables.indexOf(dr);
      if (i >= 0) E.drawables.splice(i, 1);
      const j = E.pending.indexOf(dr.job);
      if (j >= 0)
        E.pending[j] = dr.job.catch(() => {
          made.delete(k);
        });
      made.set(k, dr);
    },
    add(desc, sig) {
      const k = P.key(desc, sig),
        src = made.get(k);
      if (!src || (desc.castsStaticShadow && !src.castsStaticShadow)) {
        const dr = ctx.addDrawable(desc);
        made.set(k, dr);
        return dr;
      }
      const dr = { ...desc, layer: 'opaque', owner: src.owner, readsScene: false };
      dr.job = src.job.then(
        () => {
          dr.pipe = src.pipe;
          dr.spipe = desc.castsStaticShadow ? src.spipe : undefined;
        },
        () => {
          const r = ctx.addDrawable(desc);
          E.drawables.splice(E.drawables.indexOf(r), 1);
          return r.job.then(() => {
            dr.pipe = r.pipe;
            dr.spipe = r.spipe;
          });
        },
      );
      dr.job.catch(() => {});
      E.pending.push(dr.job);
      E.drawables.push(dr);
      return dr;
    },
  };
  pools.set(d, (P = joinPool(ctx, P)));
  return P;
}
const canPool = (ctx) => {
  const E = ctx.engine;
  return !!(E?.bgl && E.pending && E.drawables && !E.isolate && ctx.track && ctx.param('flintshare', 1));
};
const leafy = (g) => /plant|scrub|grass|shrub|turf/.test(g.P.name || '');
export function prepareDraw(ctx, known) {
  if (ctx.param('flintnear', 1) > 0)
    try {
      prepareNear(ctx.device, STRIDE);
    } catch (e) {}
  if (!known || !canPool(ctx) || !ctx.param('flintwarm', 1)) return;
  try {
    const P = poolOf(ctx),
      VL = !!vlOn(ctx);
    if (VL) P.vl();
    P.join?.(known[0]?.join);
    for (const R of known) {
      if (R.owner === 'chisel' || R.owner === 'dress' || R.owner === 'p4talus') continue;
      const m = matOf(R.wgsl),
        bgl = P.layout(R.nt, R.DT);
      for (const [k, cull, cast] of R.v)
        P.warm(
          {
            label: 'flint-' + R.owner,
            code: codeOf(k, m, VL, R.NL),
            bindGroupLayout: bgl,
            ...descOf(k, VL, R.NL),
            cullMode: cull,
            castsStaticShadow: cast,
          },
          R.nt + ':' + !!R.DT,
        );
    }
  } catch (e) {
    console.warn('flint: early compile skipped', e);
  }
}
export function prealloc(ctx) {
  const d = ctx.device,
    N = ctx.param('flintsm', 4096),
    smT = d.createTexture({ label: 'flint-sm', size: [N, N, 2], format: 'depth32float', usage: 16 | 4 });
  return {
    host: {
      smT,
      smView: smT.createView({ dimension: '2d-array' }),
      cmp: d.createSampler({ magFilter: 'linear', minFilter: 'linear', compare: 'less-equal' }),
      sm: [null, { m: new Float32Array(16), ts: 1, range: 1, N, off: true }],
    },
  };
}
import * as __lod from '../../../core/lod/index.js';
export async function drawSets(ctx, sets, world = {}) {
  if (!ctx.flintEnv)
    sets = await __lod.before(ctx, sets, world, ctx.layout?.SUN_DIR ? Array.from(ctx.layout.SUN_DIR) : GEO.sun);
  const __H = await __drawSets(ctx, sets, world);
  if (!ctx.flintEnv && __H.host?.batches?.length) {
    __H.sun = ctx.layout?.SUN_DIR ? Array.from(ctx.layout.SUN_DIR) : GEO.sun;
    __H.order = sets;
    __H.shotAt = shotAt;
    __H.world = world;
    __lod.after(ctx, __H);
  }
  return __H;
}
async function __drawSets(ctx, sets, world = {}) {
  const d = ctx.device,
    env = ctx.flintEnv || null,
    trash = [],
    t0 = performance.now(),
    ms = {};
  const sun = env?.sun || (ctx.layout?.SUN_DIR ? Array.from(ctx.layout.SUN_DIR) : GEO.sun);
  const K = {};
  for (const k in KNOBS) K[k] = ctx.param('flint' + k, env?.knobs?.[k] ?? KNOBS[k]);
  const lookK = env ? 0 : ctx.param('flintlook', 1),
    farOn = !env && lookK > 0 && !!ctx.param('flintfar', 1);
  const nearOn = (s) =>
    s.skyLight !== undefined
      ? !!s.skyLight
      : s.role === 'close' || (farOn && (s.role === 'wall' || /^talus/.test(s.owner || '')));
  if (!env && ctx.param('flintnear', 1) > 0 && sets.some(nearOn)) prepareNear(d, STRIDE);
  const all = [];
  const headroom = world.headroom ?? +ctx.param('headroom', 1);
  for (const s of sets)
    for (const P of s.pieces || [])
      if (P.pos?.length && P.idx?.length && !(P.headroom && !headroom)) {
        P.box = P.box || bounds(P.pos);
        P.mask = maskOf(P.shots);
        P.set = s;
        all.push(P);
      }
  const host = { K, trash, batches: [], layer: 0, headroom };
  const empty = {
    sets: sets.map(() => ({ drawables: [], hide() {}, dispose() {} })),
    update() {},
    hide() {},
    stats: () => ({}),
    dispose() {},
    host,
  };
  if (!all.length) return empty;
  const box = union(all.map((P) => P.box));
  const pick = (s, pref) => {
    const lim = all.filter((P) => P.set === s && P.shots);
    if (!lim.length) return 0;
    return pref.find((q) => lim.some((P) => P.mask & (1 << q)));
  };
  const only5 = (P) => P.shots && P.mask === 32;
  const byShot =
    !!world.split ||
    (!env &&
      sets.some((s) => s.role === 'close' && all.some((P) => P.set === s && only5(P))) &&
      all.some((P) => P.set.role !== 'close' && P.shots && !(P.mask & 32) && P.mask & 30));
  for (const s of sets) {
    s.nearShot = byShot ? 5 : pick(s, [5, 4, 6, 7, 3, 2, 1]);
    s.farShot = byShot ? 6 : pick(s, [7, 6, 5, 4, 3, 2, 1]);
  }
  const hasRock = !env && sets.some((s) => (s.role === 'close' || s.role === 'wall') && all.some((P) => P.set === s));
  const isDress = (P) => hasRock && P.set.role !== 'close' && P.set.role !== 'wall' && only5(P);
  for (const P of all) P.dress = isDress(P);
  if (!byShot) {
    const farQ = sets.find((s) => s.farShot >= 6)?.farShot;
    if (farQ) for (const s of sets) if (all.some((P) => P.set === s && P.dress) && s.farShot === 5) s.farShot = farQ;
  }
  const isNear = (P) => !P.shots || P.mask & (1 << P.set.nearShot),
    isFar = (P) => !P.shots || P.mask & (1 << P.set.farShot);
  const aniso = ctx.param('flintaniso', 16);
  const smp = d.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: aniso,
  });
  const smpR = d.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: aniso,
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const white = mipTexture(d, 1, 1, new Uint8Array([255, 255, 255, 255]), 'flint1');
  trash.push(white);
  const wv = white.createView();
  const texs = new Map(),
    seen = new Map();
  const tex = (A, w, h, k) => {
    let key = seen.get(A);
    if (!key) {
      key = k + sigOf(A, w, h);
      seen.set(A, key);
    }
    let v = texs.get(key);
    if (!v) {
      const t = mipTexture(d, w, h, A, 'flint-' + k, k === 'col' ? 'sq' : 'lin');
      trash.push(t);
      texs.set(key, (v = { view: t.createView(), key }));
    }
    return v;
  };
  const autoAO = ctx.param('flintao', 1),
    autoCull = ctx.param('flintback', 1);
  for (const s of sets) {
    const groups = new Map();
    for (const P of all) {
      if (P.set !== s) continue;
      const at = P.uv && P.atlas ? P.atlas : null;
      const X = !!(P.aux || P.uv),
        dk = at ? 0 : +(P.detail ?? s.detail) || 0;
      const T = {};
      let tk = '';
      if (at)
        for (const k of ['col', 'lit', 'nrm', 'aux'])
          if (at[k]) {
            T[k] = tex(at[k], at.w, at.h, k);
            tk += T[k].key;
          }
      let ao = 0;
      if (autoAO && P.bake !== false && s.bake !== false) {
        const hasSky = hasVar(P.lit, 0) || (at?.lit && hasVar(at.lit, 0)),
          hasCav = hasVar(P.lit, 1) || (at?.lit && hasVar(at.lit, 1));
        if (!hasSky || P.bake === true) ao |= 1;
        if (!hasCav || P.bake === true) ao |= 2;
        if (!P.bent) ao |= 4;
      }
      const farV = P.shots && !P.shots.includes(5) && P.shots.every((q) => q >= 6);
      const baked = farV && ctx.param('flintvsun', 1) && !at?.lit ? 1 : 0;
      if (baked) ao |= 8;
      const ms_ = P.lodStats || meshStats(P);
      const cull = P.cull || s.cull || (autoCull && !P.dress && ms_.flip < 0.02 ? 'back' : 'none');
      const vOut = ms_.edge < (farV || s.role === 'wall' ? 0.6 : 0.15) ? 1 : 0;
      const K0 = P;
      const key = [
        K0.mask,
        X,
        dk,
        P.mip || 1,
        tk,
        !!P.ownSun,
        !!P.bent || !!(ao & 4),
        ao,
        baked,
        cull,
        vOut,
        K0.cast !== false,
        P.gain || 1,
        P.amb || 1,
      ].join('|');
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { s, X, dk, cull, vOut, T, ao, baked, P: K0, list: [], nv: 0 }));
      if (g.nv > 3e6) {
        g = { ...g, list: [], nv: 0 };
        groups.set(key + groups.size, g);
      }
      g.list.push(P);
      g.nv += P.pos.length / 3;
    }
    host.batches.push(...groups.values());
  }
  ms.tex = performance.now() - t0;
  let bytes = 0,
    tris = 0;
  const fld = (g) =>
      farOn && g.s.role === 'wall' && g.T.aux && g.T.col && g.T.lit && g.T.nrm && !g.list.some((P) => P.aux),
    FB = host.batches.filter(fld);
  let WF = null;
  if (FB.length)
    try {
      const tf = performance.now();
      {
        const L = FB.flatMap((g) => g.list),
          O = L.map((P) => (P.was ? { ...P, pos: P.was } : P)),
          M = wallField(O, sun);
        WF = new Map(L.map((P, i) => [P, M.get(O[i])]));
      }
      ms.field = performance.now() - tf;
    } catch (e) {
      console.warn('flint: wall field unavailable', (e && e.message) || e);
    }
  for (const g of host.batches) {
    let list = g.list;
    if (WF && fld(g) && list.every((P) => WF.get(P))) {
      g.wf = zoned(g.s.pieces) ? 2 : 1;
      list = list.map((P) => ({ ...P, aux: WF.get(P) }));
    }
    const M = pack(list, g.X);
    g.vb = mkBuf(d, new Uint8Array(M.buf), 32 | 128 | 8);
    g.ib = mkBuf(d, M.idx, 16);
    trash.push(g.vb, g.ib);
    if (M.xb) {
      g.xb = mkBuf(d, new Uint8Array(M.xb), 32 | 128);
      trash.push(g.xb);
      bytes += M.xb.byteLength;
    }
    bytes += M.buf.byteLength + M.idx.byteLength + (env ? 0 : M.nv * 16);
    tris += M.idx.length / 3;
    g.M = M;
    g.plist = list;
    g.chunks = M.chunks;
    g.count = M.idx.length;
    g.nv = M.nv;
    g.box = union(g.list.map((P) => P.box));
    g.near = !!isNear(g.P);
    g.far = !!isFar(g.P);
    g.mask = world.split ? 0xfe : g.P.mask;
    g.dn = g.df = [g];
    g.close = g.s.role === 'close';
    g.dress = !!g.P.dress;
  }
  ms.pack = performance.now() - t0 - ms.tex - (ms.field || 0);
  let t1 = performance.now();
  const N = ctx.param('flintsm', env?.sm || 4096);
  const casters = host.batches.filter((g) => g.P.selfCast !== false);
  const nearC = casters.filter((g) => g.near),
    farC = casters.filter((g) => g.far);
  const nearD = nearC.flatMap((g) => g.dn),
    farD = farC.flatMap((g) => g.df);
  const closeC = nearC.filter((g) => g.close);
  const lb = (g) => (g.list.some((P) => P.litBox) ? union(g.list.map((P) => P.litBox || P.box)) : g.box);
  let fineBox = union((closeC.length ? closeC : nearC).map(lb));
  if (closeC.length) {
    const b0 = fineBox;
    for (const g of nearC)
      if (g.dress)
        fineBox = union([
          fineBox,
          {
            lo: g.box.lo.map((v, c) => Math.max(v, b0.lo[c] - 8)),
            hi: g.box.hi.map((v, c) => Math.min(v, b0.hi[c] + 8)),
          },
        ]);
  }
  if (!closeC.length && !env) {
    const c = {
      lo: [Math.max(box.lo[0], -100), Math.max(box.lo[1], -45), Math.max(box.lo[2], 5)],
      hi: [Math.min(box.hi[0], -35), box.hi[1], Math.min(box.hi[2], 85)],
    };
    if (c.hi[0] - c.lo[0] > 5 && c.hi[2] - c.lo[2] > 5 && c.hi[1] > c.lo[1]) fineBox = c;
  }
  const split = casters.some((g) => g.near !== g.far);
  const F0 = fitOrtho(sun, [fineBox], [box], N),
    F1 = fitOrtho(sun, [box], [box], N);
  const two = split || F1.size > F0.size * 1.3;
  const layers = two ? 2 : 1;
  const smT =
    world.pre?.smT ||
    d.createTexture({ label: 'flint-sm', size: [N, N, layers], format: 'depth32float', usage: 16 | 4 });
  trash.push(smT);
  host.sm = [F0, two ? F1 : null];
  host.smView = world.pre?.smView || smT.createView({ dimension: '2d-array' });
  {
    const e = d.createCommandEncoder(),
      tmp = [];
    drawDepth(
      d,
      e,
      smT.createView({ dimension: '2d', baseArrayLayer: 0, arrayLayerCount: 1 }),
      F0.m,
      nearD,
      STRIDE,
      tmp,
    );
    if (two || world.pre) {
      const F = two ? F1 : F0;
      host.smLand = F;
      drawDepth(
        d,
        e,
        smT.createView({ dimension: '2d', baseArrayLayer: 1, arrayLayerCount: 1 }),
        F.m,
        two ? farD : nearD,
        STRIDE,
        tmp,
      );
    }
    d.queue.submit([e.finish()]);
    d.queue.onSubmittedWorkDone().then(() => tmp.forEach((b) => b.destroy()));
  }
  host.cmp = world.pre?.cmp || d.createSampler({ magFilter: 'linear', minFilter: 'linear', compare: 'less-equal' });
  const aoT = host.batches.filter((g) => g.ao);
  if (aoT.length) {
    const run = (T, C, o) => {
      if (T.length)
        gpuOcclusion(
          d,
          T.map((g) => ({ vb: g.vb, count: g.nv, flags: g.ao })),
          C,
          union(T.map((g) => g.box)),
          [box],
          STRIDE,
          { sun, ...o },
        );
    };
    const ext = (b) => Math.max(b.hi[0] - b.lo[0], b.hi[2] - b.lo[2]);
    const inA = (g) => g.near && !(byShot && g.far && !g.close);
    const A = aoT.filter(inA),
      B = aoT.filter((g) => !inA(g));
    const opt = (T) => {
      if (!T.length) return {};
      const e = ext(union(T.map((g) => g.box)));
      const big = e > 120;
      return { dirs: big ? 40 : 64, res: 2048, skyR: big ? 30 : 10, cavR: big ? 2.5 : 0.7, sunSpread: 0.15 };
    };
    const Ac = A.filter((g) => g.close || g.dress),
      Aw = A.filter((g) => !g.close && !g.dress);
    run(Ac, nearD, opt(Ac));
    run(Aw, nearD, opt(Aw));
    run(B, farD, opt(B));
  }
  ms.shadow = performance.now() - t1;
  let nkey = [0, 1, 0],
    fkey = [0, 1, 0],
    nearJob = null;
  const NA = !env && ctx.param('flintnear', 1) > 0 ? host.batches.filter((g) => nearOn(g.s)) : [];
  const isFarL = (g) => farOn && g.s.role !== 'close' && (g.s.role === 'wall' || NA.some((q) => q.s === g.s && q.far)),
    NT = NA.filter((g) => !isFarL(g)),
    FA = NA.filter(isFarL),
    ownF = (g) => /^p4/.test(g.s.owner || '') && g.s.owner !== 'p4west',
    FT = FA.some((g) => !ownF(g)) ? FA.filter((g) => !ownF(g)) : FA;
  if (NT.length)
    try {
      const tn = performance.now(),
        pcs = NT.flatMap((g) => g.list),
        cam = world.nearCam || (await nearCams())[1];
      const F = facing(pcs, sun, cam.p),
        own = NT.find((g) => g.s.skyLight?.keyDir)?.s.skyLight.keyDir;
      nkey = own || skyKey(F, sun, cam.f);
      const nb = union(NT.map(lb));
      NT.forEach((g) => {
        g.nb = nearBuffer(d, g.nv);
        trash.push(g.nb);
        bytes += g.nv * 8;
      });
      nearJob = bakeNear(
        d,
        NT.map((g) => ({ vb: g.vb, count: g.nv, out: g.nb })),
        nearD,
        nb,
        [{ lo: nb.lo.map((v) => v - 20), hi: nb.hi.map((v) => v + 20) }],
        STRIDE,
        nkey,
        F,
      ).catch((e) => {
        console.warn('flint: shaped sky light unavailable', (e && e.message) || e);
        K.near = 0;
        writeU();
      });
      host.nearKey = nkey;
      ms.near = performance.now() - tn;
    } catch (e) {
      console.warn('flint: shaped sky light unavailable', (e && e.message) || e);
    }
  if (FT.length)
    try {
      const pcs = FT.filter((g) => g.s.role === 'wall').flatMap((g) => g.list),
        fc = (await filmCams())?.[6],
        cam = fc?.[fc.length >> 1];
      const F = facing(pcs.length ? pcs : FT.flatMap((g) => g.list), sun, cam?.p);
      fkey = FT.find((g) => g.s.skyLight?.keyDir)?.s.skyLight.keyDir || skyKey(F, sun, cam?.f);
      const nb = union(FT.map((g) => g.box));
      FT.forEach((g) => {
        g.nb = nearBuffer(d, g.nv);
        g.farL = true;
        g.texel = texelOf(g.P);
        trash.push(g.nb);
        bytes += g.nv * 8;
      });
      const j2 = bakeNear(
        d,
        FT.map((g) => ({ vb: g.vb, count: g.nv, out: g.nb })),
        farD,
        nb,
        [{ lo: nb.lo.map((v) => v - 40), hi: nb.hi.map((v) => v + 40) }],
        STRIDE,
        fkey,
        F,
        { radii: FAR_RADII, dirs: 40 },
      ).catch((e) => {
        console.warn('flint: shaped sky light unavailable', (e && e.message) || e);
        K.near = 0;
        writeU();
      });
      nearJob = Promise.all([nearJob, j2]);
      host.farKey = fkey;
      //
      for (const S4 of new Set(FA.filter((g) => !FT.includes(g)).map((g) => g.s))) {
        const G4 = FA.filter((g) => g.s === S4),
          b4 = union(G4.map((g) => g.box)),
          F4 = facing(
            G4.flatMap((g) => g.list),
            sun,
            cam?.p,
          );
        S4.key4 = S4.skyLight?.keyDir || skyKey(F4, sun, cam?.f);
        G4.forEach((g) => {
          g.nb = nearBuffer(d, g.nv);
          g.farL = true;
          g.texel = texelOf(g.P);
          trash.push(g.nb);
          bytes += g.nv * 8;
        });
        nearJob = Promise.all([
          nearJob,
          bakeNear(
            d,
            G4.map((g) => ({ vb: g.vb, count: g.nv, out: g.nb })),
            farD,
            b4,
            [{ lo: b4.lo.map((v) => v - 40), hi: b4.hi.map((v) => v + 40) }],
            STRIDE,
            S4.key4,
            F4,
            { radii: FAR_RADII, dirs: 32 },
          ).catch((e) => {
            console.warn('flint: shaped sky light unavailable', (e && e.message) || e);
            K.near = 0;
            writeU();
          }),
        ]);
      }
    } catch (e) {
      console.warn('flint: shaped sky light unavailable', (e && e.message) || e);
    }
  t1 = performance.now();
  let R;
  if (env || !world.heightAt) R = { w: 1, h: 1, reg: [0, 0, 1, 1], data: new Uint16Array(8) };
  else
    R = regionMap(
      all
        .filter(byShot ? isFar : isNear)
        .map((P) => (P.was || P.wasI ? { pos: P.was || P.pos, idx: P.wasI || P.idx } : P)),
      box,
      sun,
      world,
      world.covered,
    );
  const regT = d.createTexture({ label: 'flint-reg', size: [R.w, R.h, 2], format: 'rgba16float', usage: 4 | 2 });
  trash.push(regT);
  d.queue.writeTexture({ texture: regT }, R.data, { bytesPerRow: R.w * 8, rowsPerImage: R.h }, [R.w, R.h, 2]);
  ms.region = performance.now() - t1;
  t1 = performance.now();
  const E = ctx.engine,
    castOut = !env && ctx.param('flintcast', 1);
  const useOM = castOut && E?.sm && E.sViews && E.draw;
  const ON = 2048 * ctx.param('flintom', 2);
  const omT = d.createTexture({
    label: 'flint-om',
    size: useOM ? [ON, ON, 2] : [1, 1, 1],
    format: 'depth32float',
    usage: 16 | 4,
  });
  trash.push(omT);
  let omDone = !useOM;
  const bakeOthers = () => {
    omDone = true;
    const list = E.drawables.filter((x) => x.castsStaticShadow && x.spipe && !x.flint);
    const e = d.createCommandEncoder();
    const planes = (m) => {
      const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]],
        R3 = r(3);
      const c = (b, s) => {
        const p = R3.map((v, i) => v + s * b[i]),
          l = Math.hypot(p[0], p[1], p[2]) || 1;
        return p.map((v) => v / l);
      };
      return [c(r(0), 1), c(r(0), -1), c(r(1), 1), c(r(1), -1), c(r(2), -1)];
    };
    for (let i = 0; i < 2; i++) {
      const p = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: omT.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
          depthClearValue: 1,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      p.setBindGroup(0, E.sViews[i].bg);
      try {
        E.draw(p, list, {
          kind: 'shadow',
          level: i,
          texel: E.sm[i].ts,
          camPos: ctx.layout.heroCamera ? ctx.layout.heroCamera(6).position : [0, 0, 0],
          planes: planes(E.sm[i].m),
          viewProj: E.sm[i].m,
          t: 0,
          prevT: 0,
          width: 4096,
          height: 4096,
        });
      } catch (err) {
        console.warn('flint: others shadow', err);
      }
      p.end();
    }
    d.queue.submit([e.finish()]);
    writeU();
  };
  let stamp = null;
  const C5 = host.batches.filter((g) => (g.close || g.dress) && g.P.cast5);
  if (world.split && useOM && E.smTex && C5.length && ctx.param('flintcast5', 1))
    try {
      const K5 = stampCasters(
          C5.flatMap((g) => g.list),
          sun,
        ),
        D5 = [{ vb: mkBuf(d, K5.pos, 32), ib: mkBuf(d, K5.idx, 16), count: K5.idx.length }];
      trash.push(D5[0].vb, D5[0].ib);
      stamp = shadowStamp(d, E.smTex, [E.sm[0].m, E.sm[1].m], D5, union(C5.map((g) => g.box)), 12, trash);
    } catch (e) {
      console.warn('flint: close cliff shadows unavailable', e);
    }
  const hub = d.createBuffer({ size: 448, usage: 64 | 8 });
  trash.push(hub);
  host.ub = hub;
  const HU = new Float32Array(112);
  const writeU = () => {
    host.sm.forEach((F, i) => {
      if (F) {
        HU.set(F.m, i * 16);
        HU.set([F.ts, F.range, 1 / F.N, 1], 32 + i * 4);
      }
    });
    if (useOM) {
      HU.set(E.sm[0].m, 40);
      HU.set(E.sm[1].m, 56);
      HU.set([(E.sm[0].ts * 4096) / ON, (E.sm[1].ts * 4096) / ON, E.sm[0].range, omDone ? 1 : 0], 72);
    }
    HU.set(R.reg, 76);
    HU.set(
      [
        K.clay,
        K.gain,
        K.amb,
        K.cav,
        K.spec,
        K.sky,
        K.dir,
        K.bounce,
        K.down,
        K.eon,
        K.micro,
        K.soft,
        K.dbg || 0,
        K.sun,
        K.lift,
        host.layer,
        1.0,
        1.015,
        1.027,
        K.mip,
        0,
        K.contact,
        K.nvar,
        0,
        K.near,
        K.nlevel,
        K.nkey,
        K.noccl,
        K.nform,
        K.nresp,
        K.nfill,
        0,
      ],
      80,
    );
    d.queue.writeBuffer(hub, 0, HU);
  };
  writeU();
  let vlDirty = true;
  const relight = [],
    byEye = [];
  const setK = (k, v) => {
    if (K[k] !== v && (k === 'dir' || k === 'lift')) vlDirty = true;
    K[k] = v;
    writeU();
    if (k === 'look') for (const f of relight) f();
  };
  for (const k in K) ctx.watch?.('flint' + k, env?.knobs?.[k] ?? KNOBS[k], (v) => setK(k, v));
  host.set = setK;
  const pool = !env && canPool(ctx) ? poolOf(ctx) : null;
  const hostB = [
    { binding: 40, resource: { buffer: hub } },
    { binding: 41, resource: host.smView },
    { binding: 42, resource: host.cmp },
    { binding: 43, resource: regT.createView({ dimension: '2d-array' }) },
    { binding: 44, resource: omT.createView({ dimension: '2d-array' }) },
  ];
  ms.other = performance.now() - t1;
  t1 = performance.now();
  let bakeVL = null,
    VL = false,
    vlPipe = null;
  const later = [];
  if (nearJob) {
    if (ctx.track) later.push(nearJob);
    else await nearJob;
  }
  const defer = !!ctx.track && !env;
  const redo = [];
  if (!env && vlOn(ctx))
    try {
      const { bgl, job } = poolOf(ctx).vl();
      if (defer)
        later.push(
          job.then(
            (pp) => {
              vlPipe = pp;
            },
            (e) => {
              console.warn('flint: per-vertex light unavailable', (e && e.message) || e);
              VL = false;
              for (const f of redo) f();
            },
          ),
        );
      else vlPipe = await job;
      for (const g of host.batches) {
        g.lb = d.createBuffer({ size: Math.max(16, g.nv * 16), usage: 32 | 128 });
        trash.push(g.lb);
        const u = new ArrayBuffer(16);
        new Uint32Array(u)[0] = g.nv;
        new Float32Array(u).set([g.P.ownSun ? 1 : 0, g.P.bent || g.ao & 4 ? 1 : 0], 1);
        const ub = mkBuf(d, new Uint8Array(u), 64);
        trash.push(ub);
        g.vbg = d.createBindGroup({
          layout: bgl,
          entries: [
            ...hostB,
            { binding: 50, resource: { buffer: ub } },
            { binding: 51, resource: { buffer: g.vb } },
            { binding: 52, resource: { buffer: g.lb } },
          ],
        });
      }
      bakeVL = () => {
        vlDirty = false;
        if (!omDone) bakeOthers();
        const e = d.createCommandEncoder(),
          p = e.beginComputePass();
        p.setPipeline(vlPipe);
        p.setBindGroup(0, E.mainView.bg);
        for (const g of host.batches) {
          const n = Math.ceil(g.nv / 64);
          p.setBindGroup(1, g.vbg);
          p.dispatchWorkgroups(Math.min(n, 65535), Math.ceil(n / 65535));
        }
        p.end();
        d.queue.submit([e.finish()]);
      };
      VL = true;
    } catch (e) {
      console.warn('flint: per-vertex light unavailable', (e && e.message) || e);
    }
  ms.other += performance.now() - t1;
  t1 = performance.now();
  const cams = env ? null : await filmCams(E?.w && E?.h ? E.w / E.h : 16 / 9);
  const vis = cams && ctx.param('flintcull', 1) ? shotMasks(cams, world.heightAt, world.covered) : null;
  for (const g of host.batches) for (const c of g.chunks) c.mask = vis ? vis(c) : 0xfe;
  for (const g of host.batches) {
    g.order = [];
    if (cams && g.chunks.length > 1 && ctx.param('flintsort', 1))
      for (let s = 1; s <= 7; s++) {
        const K0 = cams[s]?.[cams[s].length >> 1];
        if (!K0 || !(g.mask & (1 << s))) continue;
        const dist = (c) =>
          Math.hypot(
            (c.lo[0] + c.hi[0]) / 2 - K0.p[0],
            (c.lo[1] + c.hi[1]) / 2 - K0.p[1],
            (c.lo[2] + c.hi[2]) / 2 - K0.p[2],
          );
        g.order[s] = g.chunks.filter((c) => c.mask & (1 << s)).sort((a, b) => dist(a) - dist(b));
      }
  }
  ms.cull = performance.now() - t1;
  let dtex = null;
  const looks = new Map(sets.map((s) => [s, lookK > 0 ? lookOf(s, ctx) : null]));
  for (const g of host.batches) {
    const L = looks.get(g.s);
    g.FN = !!(
      (g.dk > 0 || (L && (L.fine > 0 || L.grain > 0) && g.T.col && g.s.role !== 'close')) &&
      ctx.param('flintdetailon', 1)
    );
  }
  if (host.batches.some((g) => g.FN)) {
    const td = performance.now();
    await prepareDetail();
    dtex = detailTexture(d);
    ms.detail = performance.now() - td;
  }
  const plain = PLAIN,
    adapter = env ? env.wgsl : ENGINE;
  if (world.rec) world.rec.pipes = [];
  const stats = { drawn: 0, calls: 0 };
  const handles = [];
  t1 = performance.now();
  const anchor = world.anchor || new Set(E?.drawables || []);
  const settle = () => {
    if (env || !E?.drawables) return;
    const mine = handles.flatMap((h) => h.drawables);
    if (!mine.length || !mine.every((x) => E.drawables.includes(x))) return;
    const set = new Set(mine),
      rest = E.drawables.filter((x) => !set.has(x));
    let at = 0;
    rest.forEach((x, i) => {
      if (anchor.has(x)) at = i + 1;
    });
    rest.splice(at, 0, ...mine);
    E.drawables.splice(0, E.drawables.length, ...rest);
  };
  for (const s of sets) {
    const mine = host.batches.filter((g) => g.s === s);
    const tx = (s.textures || []).slice(0, 24);
    const extra = tx.map((t, i) => {
      const x = mipTexture(d, t.w, t.h, t.data, 'flintx' + i, t.srgb || t.kind === 'col' ? 'sq' : 'lin');
      trash.push(x);
      return x.createView();
    });
    const DT = mine.some((g) => g.FN),
      sig = tx.length + ':' + DT,
      bgl = pool ? pool.layout(tx.length, DT) : layoutOf(d, tx.length, DT);
    let mat = matOf(s.wgsl);
    const NL = mine.some((g) => g.nb),
      far = mine.some((g) => g.farL),
      key = far ? s.key4 || fkey : nkey;
    const LK = looks.get(s),
      NP = nearOf(s, far);
    if (LK) {
      (host.looks ||= {})[s.owner] = {
        look: LK,
        sky: NP,
        apply: () => {
          for (const f of relight) f();
        },
      };
      for (const k of KEYS)
        ctx.watch?.(`flint.${s.owner}.${k}`, LK[k], (v) => {
          if (LK[k] !== v) {
            LK[k] = v;
            for (const f of relight) f();
          }
        });
      if (NL)
        for (const k in NP)
          if (typeof NP[k] === 'number')
            ctx.watch?.(`flint.${s.owner}.sky.${k}`, NP[k], (v) => {
              if (NP[k] !== v) {
                NP[k] = v;
                for (const f of relight) f();
              }
            });
    }
    const build = (k, m) => codeOf(k, m, VL, NL, adapter),
      kind = (g) => (g.FN && !g.X ? 2 : g.FN ? 3 : g.X ? 1 : 0),
      casts = (g) => !!castOut && g.P.cast !== false && g.far;
    if (world.rec && mine.length) {
      const v = new Map();
      for (const g of mine) {
        const q = kind(g) + g.cull;
        v.set(q, [kind(g), g.cull, casts(g) || !!v.get(q)?.[2]]);
      }
      world.rec.pipes.push({ owner: s.owner, wgsl: s.wgsl || '', nt: tx.length, DT, NL, v: [...v.values()] });
    }
    let check = null;
    const known =
      pool && mine.length && mine.every((g) => pool.has({ code: build(kind(g), mat), cullMode: g.cull }, sig));
    if (mat !== plain && ctx.shader && ctx.commonWGSL && !known) {
      const fail = (e) => {
        console.error('flint: wgsl of ' + s.owner + ' failed, using the default material\n' + e.message);
        host.error = e.message;
        mat = plain;
      };
      check = ctx.shader(ctx.commonWGSL + build(1, mat), 'flint-' + s.owner).then(() => {}, fail);
      if (!defer) {
        const tc = performance.now();
        await check;
        ms.check = (ms.check || 0) + performance.now() - tc;
        check = null;
      }
    }
    const h = {
      drawables: [],
      hidden: false,
      hide(on = true) {
        h.hidden = on;
      },
      dispose() {},
    };
    handles.push(h);
    const adds = [];
    const emit = () => {
      const codes = [0, 1, 2, 3].map((k) => (mine.some((g) => kind(g) === k) ? build(k, mat) : ''));
      for (const dr of h.drawables) {
        const i = E.drawables.indexOf(dr);
        if (i >= 0) E.drawables.splice(i, 1);
      }
      h.drawables.length = 0;
      for (const f of adds) {
        const dr = f(codes);
        dr.flint = true;
        h.drawables.push(dr);
      }
      settle();
    };
    mine.forEach((g, gi) => {
      const fl = (k) => (g.T[k] ? 1 : 0),
        P = g.P;
      const PL = LK && g.T.col ? pieceLook(P, NP, ctx, g.wf === 2) : null,
        L1 = PL ? PL.look : LK,
        N1 = PL ? PL.sky : NP;
      if (PL) {
        (host.looks ||= {})[PL.name] = {
          look: L1,
          sky: N1,
          afar: PL.afar,
          apply: () => {
            for (const f of relight) f();
          },
        };
        for (const k of KEYS)
          ctx.watch?.(`flint.${PL.name}.${k}`, L1[k], (v) => {
            if (L1[k] !== v) {
              L1[k] = v;
              for (const f of relight) f();
            }
          });
        if (NL)
          for (const k in N1)
            if (typeof N1[k] === 'number')
              ctx.watch?.(`flint.${PL.name}.sky.${k}`, N1[k], (v) => {
                if (N1[k] !== v) {
                  N1[k] = v;
                  for (const f of relight) f();
                }
              });
      }
      let afarT = 0;
      const U = () =>
        new Float32Array([
          fl('col'),
          fl('lit'),
          fl('nrm'),
          fl('aux'),
          boldSys(s.owner, leafy(g)),
          P.gain || 1,
          P.amb || 1,
          P.ownSun ? 1 : 0,
          P.bent || g.ao & 4 ? 1 : 0,
          g.vOut,
          ...lookSpare(
            LK && (g.T.col || !leafy(g)) ? (PL ? lookAt(L1, PL.afar, afarT) : lookFor(L1, P, s)) : null,
            g.baked,
            g.FN ? g.dk : 0,
          ),
          P.mip || s.mip || 1,
          ...nearParams(s, key, N1),
          ...lookParams(
            LK && (g.T.col || !leafy(g)) ? (PL ? lookAt(L1, PL.afar, afarT) : lookFor(L1, P, s)) : null,
            K.look,
            key,
            far ? g.texel || 0.14 : 0.14,
            far ? (s.role === 'wall' ? 2 + (g.wf || 0) : 1) : 0,
          ),
        ]);
      const ub = mkBuf(d, U(), 64 | 8);
      trash.push(ub);
      if (LK) relight.push(() => d.queue.writeBuffer(ub, 0, U()));
      if (PL?.afar) {
        const c = g.box.lo.map((v, i) => (v + g.box.hi[i]) / 2),
          [a, b] = PL.span || [140, 210];
        byEye.push((e) => {
          const t = Math.round(sstep(a, b, Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2])) * 32) / 32;
          if (t !== afarT) {
            afarT = t;
            d.queue.writeBuffer(ub, 0, U());
          }
        });
      }
      const bg = d.createBindGroup({
        layout: bgl,
        entries: [
          { binding: 0, resource: { buffer: ub } },
          { binding: 1, resource: tx.some((t) => t.repeat) && !g.T.col && !g.T.nrm && !g.T.lit ? smpR : smp },
          { binding: 6, resource: smpR },
          ...['col', 'lit', 'nrm', 'aux'].map((k, i) => ({ binding: 2 + i, resource: g.T[k]?.view || wv })),
          ...extra.map((r, i) => ({ binding: 8 + i, resource: r })),
          ...hostB,
          ...(DT
            ? [
                { binding: 45, resource: dtex.view },
                { binding: 46, resource: dtex.smp },
              ]
            : []),
        ],
      });
      const cast = casts(g),
        k = kind(g),
        first = cast || mine.some((q) => kind(q) === k && q.cull === g.cull && casts(q));
      g.lodH = h;
      g.lodBake = () => {
        if (VL && vlDirty && vlPipe) bakeVL();
      };
      adds.push((codes) => {
        const vl = VL,
          desc = {
            label: `flint-${s.owner}-${P.name || 'piece'}${mine.length > 1 ? gi : ''}`,
            flint: true,
            code: codes[k],
            bindGroupLayout: bgl,
            bindGroup: bg,
            ...descOf(k, VL, NL),
            cullMode: g.cull,
            castsStaticShadow: cast,
            draw(p, v) {
              if (v.kind !== 'main') {
                p.setVertexBuffer(0, g.vb);
                p.setIndexBuffer(g.ib, 'uint32');
                p.drawIndexed(g.count);
                return;
              }
              if (h.hidden || host.hidden) return;
              const sh = shotAt(v.t),
                bit = env ? 0xfe : 1 << sh;
              if (!(g.mask & bit)) return;
              if (vl && vlDirty) {
                if (!vlPipe) return;
                bakeVL();
              }
              const free = host.free || env;
              if (g.lod && g.lod.draw(p, v, vl, NL)) return;
              let bound = false,
                a = -1,
                n = 0;
              const list = (!free && g.order[sh]) || g.chunks;
              for (const c of list) {
                if ((free || c.mask & bit) && inView(v.planes, c)) {
                  if (!bound) {
                    p.setVertexBuffer(0, g.vb);
                    if (g.xb) p.setVertexBuffer(1, g.xb);
                    if (vl) p.setVertexBuffer(g.xb ? 2 : 1, g.lb);
                    if (NL) p.setVertexBuffer((g.xb ? 2 : 1) + (vl ? 1 : 0), g.nb);
                    p.setIndexBuffer(g.ib, 'uint32');
                    bound = true;
                  }
                  if (a >= 0 && a + n === c.first && n < 72000) n += c.count;
                  else {
                    if (a >= 0) {
                      p.drawIndexed(n, 1, a);
                      stats.calls++;
                    }
                    a = c.first;
                    n = c.count;
                  }
                  stats.drawn += c.count / 3;
                }
              }
              if (a >= 0) {
                p.drawIndexed(n, 1, a);
                stats.calls++;
              }
            },
          };
        if (!pool) return ctx.addDrawable(desc);
        if (first && !cast && !pool.has(desc, sig)) pool.warm({ ...desc, castsStaticShadow: true }, sig);
        return pool.add(desc, sig);
      });
    });
    if (check) later.push(check.then(emit));
    else emit();
    if (mine.length)
      redo.push(() => {
        if (h.drawables.length) emit();
      });
  }
  const ready = Promise.all(later);
  if (later.length) ctx.track(ready);
  flush(d);
  ms.other += performance.now() - t1 - (ms.check || 0);
  ms.total = performance.now() - t0;
  const last = { drawn: 0, calls: 0 };
  return {
    sets: handles,
    host,
    ready,
    update(t, fr) {
      if (!omDone) bakeOthers();
      last.drawn = stats.drawn;
      last.calls = stats.calls;
      stats.drawn = stats.calls = 0;
      //
      const s = shotAt(t);
      const cam = fr?.cam;
      host.free = cam
        ? fieldOn() || !inEnvelope(cams?.[s], cam, fr.width && fr.height ? fr.width / fr.height : 16 / 9)
        : false;
      if (cam?.position) for (const f of byEye) f(cam.position);
      if (stamp) stamp(true);
      const layer = two && split && !byShot && s >= 6 ? 1 : 0;
      if (layer !== host.layer) {
        host.layer = layer;
        writeU();
      }
    },
    hide(on = true) {
      host.hidden = on;
    },
    stats: () => ({
      tris,
      batches: host.batches.length,
      chunks: host.batches.reduce((a, g) => a + g.chunks.length, 0),
      MB: +(bytes / 1e6).toFixed(1),
      drawn: last.drawn,
      calls: last.calls,
      shadowTexel: host.sm.filter(Boolean).map((F) => +F.ts.toFixed(4)),
      ao: aoT.length,
      ms: Object.fromEntries(Object.entries(ms).map(([k, v]) => [k, Math.round(v)])),
    }),
    dispose() {
      host.hidden = true;
      for (const t of trash) t.destroy();
    },
  };
}
export async function drawSet(ctx, set, owner) {
  set.owner ||= owner;
  const H = await drawSets(ctx, [set]);
  return { ...H.sets[0], dispose: H.dispose, host: H };
}
