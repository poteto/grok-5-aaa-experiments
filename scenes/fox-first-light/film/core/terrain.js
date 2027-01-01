import { COMMON_WGSL, SHADOW_PASS_WGSL } from '../../engine/common.js';
import { shader, vertexBuffer, indexBuffer, uniformBuffer, generateMips } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE, DEPTH_FORMAT } from '../../engine/renderer.js';
import { OPTICS_WGSL, OPT_BOUNCE } from '../../modules/snow/optics.js';
import { f32to16 } from '../../modules/volumetric/envmap.js';
import { INNER, FAR } from './grids.js';
import { makeDetail, tileMaps } from './detail.js';
import { landVisWGSL, hasLight, withLight } from './fl.js';
import { SHADE, stageWeight } from './ground.js';
import { VALE, bake as valeBake, FRAME as VF } from '../rvalley/land-gen.js';
import { patch as valePatch, LOOK as VLOOK } from '../rvalley/land-shade.js';
import { makeValeDetail } from '../rvalley/land-detail.js';
import { VHELD, closeShot } from '../rvalley/land-keep.js';

export const LOOK = {
  rock: 1,
  forest: 1,
  forestFrom: 150,
  forestTo: 420,
  detail: 1,
  sun: 1,
  sky: 1,
  shade: 1,
  ao: 1,
  rockAmb: 1.3,
  woodAmb: 1.4,
  roll: 1.8,
  alpSun: 1.4,
  rockAlb: 1,
  woodAlb: 1,
  rockBias: 0,
  rockBreak: 1,
  woodSun: 1.1,
  woodDens: 1,
  alpWrap: 0.08,
  woodLie: 1,
  alpGlow: 0.5,
  woodFill: 0,
  woodFillTo: 1400,
  rockCalm: 1,
  treesTo: 0,
  rockVeil: 0.45,
  pkRelief: 1,
  pkRock: 1,
  pkTrees: 1,
  pkFine: 1,
  snowCap: 1.45,
  woodSize: 1,
  woodGap: 0.35,
  woodUp: 1,
  woodClose: 0.3,
  pk3: 1,
  pkRib: 0.5,
  pkRibFine: 0.6,
  pkCut: 0.6,
  pkWood: 1,
  pkWoodSize: 1,
  pkWoodDark: 1,
  pkWoodDens: 1,
  pkTilt: 0.5,
  pkBias: 0,
};

const REAL = hasLight(COMMON_WGSL),
  FILL = REAL ? 1 : 1 / 1.5;
export const LAND_WGSL =
  `const LAND_ROCK = ${REAL ? '12.0' : '0.6'}; const LAND_WOOD = ${REAL ? '8.5' : '0.6'};
` +
  /* wgsl */ `
fn landN(p: vec2f) -> vec2f { return textureSampleLevel(noiseTex, repeatSmp, p, 0.0).rg - 0.5; }
fn landG(p: vec2f, s: f32) -> vec2f {
  let e = 1.5 / 256.0; let q = p / s;
  return vec2f(landN(q + vec2f(e, 0.0)).x - landN(q - vec2f(e, 0.0)).x, landN(q + vec2f(0.0, e)).x - landN(q - vec2f(0.0, e)).x);
}
// Snow lit as the near snow renderer lights open ground. Returns (sun, sky) through out params.
struct LandOut { sun: vec3f, amb: vec3f, n: vec3f, cls: f32 };
fn landSnow(g: vec2f, gd: vec2f, v: vec3f, vis: f32, ao: f32, K: vec4f) -> LandOut {
  let l = frame.sunDir.xyz; let E = frame.sunColor.rgb;
  let nG = normalize(vec3f(-g.x, 1.0, -g.y)); let nD = normalize(vec3f(-g.x - gd.x, 1.0, -g.y - gd.y));
  let nlG = dot(nG, l); let nlD = dot(nD, l);
  let gate = smoothstep(-0.03, 0.08, nlG);
  let w0 = mix(max(nlG, 0.0), max((nlG + 0.3) / 1.3, 0.0) * gate, 0.4);
  let wrap = max((nlD + 0.3) / 1.3, 0.0) * gate;
  let irr = max(mix(mix(max(nlD, 0.0), wrap, 0.4), w0 + 1.3 * (nlD - nlG) * max(gate, 0.3), K.w), 0.0);
  let nB = select(nD, normalize(nD + l * (0.12 - nlD)), nlD < 0.12);
  var o: LandOut;
  o.sun = min(vec3f(0.6), optBrdf(nB, l, v, 0.0, 0.78)) * irr * E * vis * K.z * K.x;
  o.amb = skyIrradiance(nD) * snowCavity(clamp(ao, 0.3, 1.0), 0.0, 0.0, 1.15) * optAlbedo(0.0) * K.z * K.y;
  if (frame.fm[0].w > 0.0) {
    let kh = normalize(frame.fm[0].xz); let F = frame.fm[10];
    let face = (-dot(g, kh) * F.x + F.w) * 1.3;
    o.amb *= fmFill(face / (1.0 + abs(face)), 1.0, 0.2, frame.fm[11].w);
    o.sun *= mix(vec3f(1.0), vec3f(1.25, 1.0, 0.7) * 0.95, F.z);
  }
  o.n = nD; o.cls = 1.0;
  return o;
}
// Rock and distant forest over snow. m = rock, birch, spruce, brush. fp = metres per pixel.
fn landCover(o0: LandOut, wp: vec3f, g: vec2f, v: vec3f, vis: f32, ao: f32, m: vec4f, fp: f32, U0: vec4f, U1: vec4f) -> LandOut {
  var o = o0;
  let l = frame.sunDir.xyz; let E = frame.sunColor.rgb;
  let nG = normalize(vec3f(-g.x, 1.0, -g.y));
  let lrk = m.x * U0.x;
  if (lrk > 0.01) {
    let s1 = max(fp * 24.0, 6.0);
    // strata on steep faces, patches on gentle ones
    let side = abs(nG.x) / (abs(nG.x) + abs(nG.z) + 1e-3);
    let q = vec2f(mix(wp.x, wp.z, side), wp.y * 2.2);
    let a = landN(q / 90.0 + wp.xz / 400.0); let b = landN(q / 23.0 + 0.3);
    let c = landN(q / (s1 * 3.0));
    let steep = 1.0 - nG.y;
    let cover = smoothstep(0.35, 0.6, lrk + (a.x + b.y * 0.7) * 0.9 + (steep - 0.3) * 0.8);
    let bump = landG(q, 40.0) * 3.0 + landG(q, 11.0) * 2.0 * (1.0 - smoothstep(0.5, 3.0, fp));
    let n = normalize(nG + vec3f(bump.x, bump.y * 0.6, bump.x * 0.7 - bump.y * 0.4));
    let alb = mix(vec3f(0.11, 0.105, 0.10), vec3f(0.24, 0.22, 0.20), saturate(0.5 + a.y * 1.5 + c.x));
    let rs = alb / PI * E * max(dot(n, l), 0.0) * vis * U1.y;
    let ra = alb * skyIrradiance(n) * ao * 1.3 * U1.z;
    o.sun = mix(o.sun, rs, cover); o.amb = mix(o.amb, ra, cover); o.n = normalize(mix(o.n, n, cover));
    if (cover > 0.5) { o.cls = LAND_ROCK; }
  }
  let dist = length(wp.xz);
  let fk = smoothstep(U0.z, U0.w, dist) * U0.y;
  let dens = m.y + m.z;
  if (fk > 0.0 && dens > 0.01) {
    // crowns seen from afar: a stipple of stems that closes up at grazing view
    let t1 = landN(wp.xz / 160.0); let t2 = landN(wp.xz / 47.0 + 0.5);
    let fine = 1.0 - smoothstep(1.0, 6.0, fp);
    let graze = 1.0 - saturate(dot(nG, v));
    let sp = m.z / max(dens, 1e-3);
    let d = saturate(dens) * (0.75 + t1.x * 1.2);
    let cov = saturate(d * mix(0.55, 0.95, sp) * (1.0 + 1.2 * graze * graze) + t2.x * 0.8 * fine * saturate(d * 3.0)) * fk;
    let alb = mix(vec3f(0.20, 0.16, 0.15), vec3f(0.045, 0.065, 0.05), sp);
    let n = normalize(nG + vec3f(t2.x, 0.3, t2.y) * 1.5 * fine + vec3f(l.x, 0.0, l.z) * 0.35);
    let fs = alb / PI * E * saturate(dot(n, l) + 0.1) * vis * U1.y;
    let fa = alb * skyIrradiance(n) * ao * 1.4 * U1.z;
    o.sun = mix(o.sun, fs, cov); o.amb = mix(o.amb, fa, cov);
    if (cov > 0.5) { o.cls = LAND_WOOD; }
  }
  return o;
}
`;

const FAR_WGSL = /* wgsl */ `
@group(2) @binding(0) var<uniform> LU: array<vec4f, 15>;
@group(2) @binding(1) var maskT: texture_2d<f32>;
@group(2) @binding(2) var tileA: texture_2d<f32>;   // gradient, sun, sky
@group(2) @binding(3) var tileB: texture_2d<f32>;   // rock, flow, convexity, alpine
@group(2) @binding(4) var tileC: texture_2d<f32>;   // birch, conifer
@group(2) @binding(5) var detT: texture_2d_array<f32>;
struct VI { @location(0) p: vec3f, @location(1) g: vec2f, @location(2) a: vec2f, @location(3) uv: vec2f };
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) g: vec2f, @location(2) a: vec2f, @location(3) uv: vec2f };
@vertex fn vs(i: VI) -> VO { var o: VO; o.wp = i.p; o.g = i.g; o.a = i.a; o.uv = i.uv; o.pos = frame.viewProj * vec4f(i.p, 1.0); return o; }
@vertex fn vsS(@location(0) p: vec3f) -> @builtin(position) vec4f { return shadowPass.viewProj * vec4f(p, 1.0); }

fn det(q: vec2f, l: i32, s: f32, fp: f32) -> vec4f { return textureSampleLevel(detT, repeatSmp, q / s, l, max(log2(fp * 512.0 / s), 0.0)); }
fn detG(q: vec2f, l: i32, s: f32, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleLevel(detT, repeatSmp, q / s, l, max(log2(max(dx.x, 1e-4) * 512.0 / s), 0.0)); }
fn decG(e: vec2f) -> vec2f { let c = e * 2.0 - 1.0; return c * abs(c) * 3.0; }
fn pkHash(p: vec2f) -> vec2f { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// single conifers standing on a slope, seen from the side. q in cells, one tree per cell at most.
fn pkTrees(q: vec2f, dens: f32, aa: f32) -> f32 {
  let c = floor(q); let f = q - c; let r = pkHash(c); let r2 = pkHash(c + 17.0);
  let on = step(r2.x, dens);
  let hgt = 0.5 + 0.3 * r2.y; let cx = 0.32 + 0.36 * r.x; let y = (f.y - 0.18 * fract(r.y * 7.3)) / hgt;
  let w = 0.3 * (1.0 - y) * (0.8 + 0.3 * r.y);
  let e = max(aa, 0.03);
  return on * (1.0 - smoothstep(w - e, w + e, abs(f.x - cx))) * smoothstep(-e, e, y) * (1.0 - smoothstep(1.0 - e, 1.0 + e, y));
}

@fragment fn fs(i: VO) -> GOut {
  let wp = i.wp; let toC = frame.camPos.xyz - wp; let dist = length(toC); let v = toC / dist;
  let fp = dist * 2.0 * frame.resolution.w / abs(frame.proj[1][1]);
  // one footprint per pixel stands in for anisotropic filtering
  let fx0 = length(dpdx(wp)); let fy0 = length(dpdy(wp));
  let fpa = clamp(sqrt(max(fx0, fy0) * max(min(fx0, fy0), fp * 0.5)), fp, fp * 4.0);
  let ddx = vec3f(fpa); let ddy = vec3f(fpa);
  let l = frame.sunDir.xyz;
  var m = textureSampleLevel(maskT, linearSmp, i.uv, 0.0);
  var g = i.g; var ao = i.a.x;
  var E4 = vec4f(m.x, 0.0, 0.5, smoothstep(250.0, 550.0, wp.y));
  let tuv = (wp.xz - LU[4].xy) / LU[4].z;
  let edge = min(min(tuv.x, tuv.y), min(1.0 - tuv.x, 1.0 - tuv.y));
  let tw = smoothstep(0.0, 0.04, edge) * LU[4].w * smoothstep(150.0, 260.0, max(abs(wp.x), abs(wp.z)));
  var landV = hostLandVis(wp + vec3f(0.0, 0.5 + fp, 0.0));
  var pkC = vec2f(0.0); var pkG = vec2f(0.0); var pkW = 0.0;
  var p3 = 0.0; var p3G = vec2f(0.0); var p3W = 0.0;
  var woodV = 1.0;
  let fl = flLandAt(wp.xz);
  if (flOn() > 0.0) { woodV = mix(1.0, flFarCanopy(wp, fl), flBeyond(wp)); }
  if (tw > 0.0) {
    let lod = max(log2(fp * LU[5].x), 0.0);
    let A = textureSampleLevel(tileA, linearSmp, tuv, lod);
    let B = textureSampleLevel(tileB, linearSmp, tuv, lod);
    let C = textureSampleLevel(tileC, linearSmp, tuv, 0.0);
    g = mix(g, decG(A.xy), tw);
    landV = mix(landV, A.z, tw);
    ao = mix(ao, mix(0.55, 1.0, A.w) * mix(mix(0.8, 0.9, B.w * LU[8].z), 1.05, B.z), tw);
    E4 = mix(E4, B, tw);
    if (LU[9].x > 0.0) {
      pkC = C.zw; pkW = tw * C.w;
      if (pkW > 0.0) { pkG = decG(textureSampleLevel(tileA, linearSmp, tuv, lod + 3.0).xy); }
      if (LU[10].z > 0.0) {
        p3 = pkW * LU[10].z;
        if (p3 > 0.0) { p3G = decG(textureSampleLevel(tileA, linearSmp, tuv, lod + 4.5).xy); }
        p3W = tw * LU[10].z * LU[12].w * C.z;
      }
    }
    m = mix(m, vec4f(B.x, C.x, C.y, m.w), tw);
  }
  landV = mix(1.0, landV, LU[3].x);
  ao = mix(1.0, min(ao, 1.0), LU[1].w);
  let nG0 = normalize(vec3f(-g.x, 1.0, -g.y)); var nG = nG0;
  let slope = length(g);
  let vd = viewDepth(wp);
  var cas = 1.0;
  if (vd < frame.cascadeSplits.w && landV > 0.0) { cas = flCasc(wp, nG, i.pos.xy, 2); }
  let vis = landV * cas;
  let far = smoothstep(70.0, 200.0, max(abs(wp.x), abs(wp.z)));
  let k = LU[1].x * far;
  let alp = E4.w;

  // ---- relief below the maps
  var r1 = vec4f(0.5); var r2 = vec4f(0.5); var r3 = vec4f(0.5);
  if (k > 0.0) {
    r1 = det(wp.xz, 0, 1400.0, fpa);
    r2 = det(wp.xz + 77.0, 0, 310.0, fpa);
    if (fpa < 6.0) { r3 = det(wp.xz - 31.0, 0, 67.0, fpa); }
  }
  let rough = 0.35 + 0.9 * saturate(slope * 1.5) + 0.6 * alp;
  var gd = ((r1.xy - 0.5) * 0.7 * smoothstep(300.0, 1500.0, dist) + (r2.xy - 0.5) * 0.6 + (r3.xy - 0.5) * 0.5) * rough * k;
  // gullies down the fall line, projected on the two vertical planes
  let wx = abs(nG.x) / (abs(nG.x) + abs(nG.z) + 1e-4);
  let bw = smoothstep(0.3, 0.7, wx);
  let qa = vec2f(wp.x, -wp.y); let qb = vec2f(wp.z, -wp.y);
  var st = vec4f(0.5); var st2 = vec4f(0.5); var sg = 0.0;
  let steepK = smoothstep(0.25, 0.7, slope);
  if (k > 0.0 && (steepK > 0.0 || m.x > 0.02)) {
    let S1 = 600.0; let S2 = 130.0;
    if (bw <= 0.0 || bw >= 1.0) {
      let q = select(qa, qb, bw >= 1.0);
      st = det(q, 1, S1, fpa); st2 = det(q + 13.0, 1, S2, fpa);
    } else {
      st = mix(det(qa, 1, S1, fpa), det(qb, 1, S1, fpa), bw); st2 = mix(det(qa + 13.0, 1, S2, fpa), det(qb + 13.0, 1, S2, fpa), bw);
    }
    sg = (st2.x - 0.5) * 0.5 + (st.x - 0.5) * 0.3;
    gd += mix(vec2f(sg, 0.0), vec2f(0.0, sg), bw) * 0.6 * steepK * k * (0.2 + alp);
  }
  var pkF = vec4f(0.5); var rb3 = vec4f(0.0, 0.0, 0.5, 0.5);
  if (pkW > 0.0) {
    // fractured relief laid on the face, strongest on ribs and rock, calm in snow-filled hollows
    let pq = vec2f(dot(wp.xz, STEM_AX.xy) + dot(wp.xz, STEM_AX.zw) * 0.35, wp.y);
    let f1 = det(vec2f(pq.x * 1.25, pq.y * 0.8), 0, 340.0, fp * 1.2);
    let f2 = det(vec2f(pq.x * 0.8 - pq.y * 0.6, pq.y * 0.8 + pq.x * 0.6) + 41.0, 0, 130.0, fp * 1.2);
    // short chutes: streaks cut into pieces by the fracture field
    let f3 = det(vec2f(pq.x + pq.y * 0.25, pq.y * 2.2) + 17.0, 1, 420.0, fp * 1.5);
    let f4 = det(vec2f(pq.x - pq.y * 0.3, pq.y * 2.0) + 91.0, 1, 260.0, fp * 1.5);
    let seg = smoothstep(0.42, 0.58, f1.z);
    let ch = mix(f3.x, f4.x, seg);
    pkF = vec4f(ch, mix(f3.y, f4.y, seg), f1.z * 0.6 + f2.z * 0.4, f1.w * 0.5 + f2.w * 0.5);
    let amt = (0.12 + 0.7 * smoothstep(0.5, 0.75, E4.z) + 0.7 * m.x) * (1.0 - 0.7 * E4.y) * LU[9].w;
    let side = STEM_AX.xy * ((f1.x - 0.5) * 0.25 + (f2.x - 0.5) * 0.5 + (ch - 0.5) * 0.4);
    let up = ((f1.y - 0.5) * 0.15 + (f2.y - 0.5) * 0.3 + (pkF.y - 0.5) * 0.35) * g / max(slope, 0.3);
    gd = mix(gd, (side + up) * amt * k, pkW);
    if (p3 > 0.0) {
      // fine ribs and gullies below the size of the baked ones, broken into short runs
      let al3 = dot(wp.xz, STEM_AX.zw);
      let rq = vec2f(dot(wp.xz, STEM_AX.xy) + al3 * 0.3, -wp.y - al3 * 0.15);
      let q1 = det(vec2f(rq.x + rq.y * 0.18, rq.y * 1.3), 4, 640.0, fp * 1.5);
      let q2 = det(vec2f(-rq.x + rq.y * 0.25, rq.y * 1.2) + 131.0, 4, 420.0, fp * 1.6);
      rb3 = vec4f(mix(q1.x - 0.5, 0.5 - q2.x, seg), mix(q1.y, q2.y, seg) - 0.5, mix(q1.z, q2.z, seg), mix(q1.w, q2.w, seg));
      let a3 = (0.3 + 0.4 * smoothstep(0.45, 0.75, E4.z) + 0.5 * m.x) * (1.0 - 0.6 * E4.y) * smoothstep(0.4, 0.9, slope) * LU[12].y;
      gd += (STEM_AX.xy * rb3.x * 0.6 + g / max(slope, 0.3) * rb3.y * 0.3) * a3 * k * p3;
    }
  }

  // ---- snow
  let K = vec4f(LU[2].x * LU[1].y, LU[2].y * LU[1].z, LU[2].z, LU[2].w);
  // near the seam keep the shading the snow renderer blends into
  let near = 1.0 - far;
  if (near > 0.0) {
    gd += (landG(wp.xz, 900.0) * 1.6 + landG(wp.xz + 31.0, 260.0) * 1.4 * (1.0 - smoothstep(3.0, 10.0, fp)) + landG(wp.xz - 17.0, 70.0) * 1.2 * (1.0 - smoothstep(0.8, 3.0, fp)) + landG(wp.xz + 5.0, 18.0) * (1.0 - smoothstep(0.2, 0.8, fp))) * LU[1].x * near;
  }
  var o = landSnow(g, gd, v, vis * woodV, ao, K);
  // roll off the excess on slopes turned to the sun
  {
    let flatI = max(l.y, 0.08) * 1.3;
    let nlG = max(dot(nG, l), 0.0);
    let x = log2(max(nlG, 1e-3) / flatI);
    if (x > 0.0 && LU[6].x > 0.0) { o.sun *= mix(1.0, exp2(LU[6].x * tanh(x / LU[6].x) - x), far); }
    // high snow catches a little more of the low sun
    let aw = LU[7].w * far * alp;
    if (aw > 0.0) {
      let nD = o.n; let wr = saturate((dot(nD, l) + aw * 2.0) / (1.0 + aw * 2.0));
      o.sun += frame.sunColor.rgb * K.x * K.z * (0.8 / PI) * flatI * 1.6 * wr * mix(0.35, 1.0, vis) * saturate(aw * 6.0);
    }
    o.sun *= mix(1.0, LU[6].y, far * alp) * mix(vec3f(1.0), vec3f(1.18, 0.96, 0.86), far * alp * LU[3].z);
    // never far above open snow
    let cap = dot(frame.sunColor.rgb, vec3f(0.2126, 0.7152, 0.0722)) * K.x * flatI * 0.3 * 2.2 * LU[11].x;
    let sl = dot(o.sun, vec3f(0.2126, 0.7152, 0.0722));
    if (sl > cap * 0.6) { let e = sl - cap * 0.6; let r = cap * 0.6; o.sun *= mix(1.0, (cap * 0.6 + r * (1.0 - exp(-e / r))) / sl, far); }
  }

  var p3d = 0.0; var p3n = o.n;
  if (p3 > 0.0) {
    // the light follows the large masses; lean each rib's flanks a little further so they keep a lit and a shaded side
    let K3 = pkKey().xyz; let nB3 = normalize(vec3f(-p3G.x, 1.0, -p3G.y));
    p3d = dot(nG0, K3) - dot(nB3, K3);
    let lean = clamp(p3d * 0.9, -0.45, 0.35) * p3 * LU[13].w * pkMassK();
    nG = normalize(nG0 + K3 * lean); o.n = normalize(o.n + K3 * lean);
  }
  let E = flSunColor() * LU[1].y;
  if (p3 > 0.0) {
    nG = nG0; o.n = p3n;
    o.sun *= max(0.0, 1.0 + p3 * LU[12].x * clamp(p3d * 1.0 + (E4.z - 0.5) * 0.25, -0.45, 0.3));
  }
  var cls = 1.0;

  // ---- rock
  let rk = m.x * LU[0].x;
  if (rk > 0.02) {
    let n = (st.x - 0.5) * 1.5 + (st2.x - 0.5) * 1.2 + (st2.z - 0.5) * 0.6 + (r3.z - 0.5) * 0.9 + (r2.z - 0.5) * 0.7;
    let ledge = (st2.y - 0.5) + (st.y - 0.5) * 0.6;
    let cvx = E4.z - 0.5;
    let soft = clamp(fp * 0.04, 0.06, 0.3);
    // high up the baked exposures lead; noise only roughens their rims
    let calm = alp * LU[8].z * tw;
    let brk = mix(n * 0.6 + cvx * 0.4 - ledge * 0.4 * (1.0 - alp * 0.5) + clamp(slope - 1.0, -0.5, 0.5) * 0.2 - E4.y * 0.5,
      ((st.x - 0.5) * 1.4 + (st2.x - 0.5) * 0.9 + (r2.z - 0.5) * 0.8 + ledge * 0.6) * 0.75 + cvx * 0.2, calm);
    var edgeW = mix(soft, 0.32, calm); var brk2 = brk;
    if (pkW > 0.0) {
      edgeW = mix(edgeW, clamp(0.08 + fp * 0.03, 0.1, 0.25), pkW);
      brk2 = mix(brk, (pkF.z - 0.5) * 0.9 + (pkF.w - 0.5) * 0.6 + (pkF.x - 0.5) * 0.7 + (pkF.y - 0.5) * 0.5 + cvx * 0.3 - E4.y * 0.3, pkW);
    }
    var bias3 = LU[5].w;
    if (p3 > 0.0) { brk2 += (rb3.z - 0.5) * 0.35 * LU[12].z * p3; bias3 += LU[10].w * p3; }
    let cover = smoothstep(0.5 - edgeW, 0.5 + edgeW, rk * 0.95 + bias3 + brk2 * LU[7].x);
    if (cover > 0.0) {
      let q = mix(qa, qb, step(0.5, bw));
      let rb = det(q, 0, 90.0, fpa); var rc = vec4f(0.5); if (fpa < 2.0) { rc = det(q + 5.0, 0, 23.0, fpa); }
      let bump = (rb.xy - 0.5) * 1.6 + (rc.xy - 0.5) * 1.2;
      let t3 = mix(vec3f(bump.x, -bump.y, 0.0), vec3f(0.0, -bump.y, bump.x), bw);
      let nr = normalize(nG + t3 + vec3f(0.0, ledge * 0.5, 0.0));
      // green-grey schist
      let tone = saturate(0.5 + (st.w - 0.5) * 1.2 + (rb.z - 0.5) * 0.8 + ledge * 0.4);
      let alb = mix(vec3f(0.10, 0.105, 0.10), vec3f(0.27, 0.26, 0.24), tone) * LU[6].z * (1.0 + 0.35 * calm);
      let cav = mix(0.55, 1.0, saturate(rb.w * 0.6 + rc.w * 0.6));
      let nl = max(dot(nr, l), 0.0) * smoothstep(-0.15, 0.1, dot(nG, l));
      let rs = alb / PI * E * nl * vis * woodV * mix(0.6, 1.0, cav);
      let ra = alb * flAmbient(wp, nr, 1.0) * ao * cav * LU[1].z * LU[5].y;
      // snow lies in chutes and on ledges inside an exposure, and distance veils the contrast
      let chute = smoothstep(0.42, 0.62, 1.0 - st.x + (st2.x - 0.5) * 0.8 + ledge * 0.5);
      let dust = calm * saturate(LU[8].w * (0.6 + 1.1 * chute));
      var rcov = cover * (1.0 - mix(dust, LU[8].w * (0.12 + 1.1 * smoothstep(0.45, 0.25, pkF.x * 0.6 + pkF.w * 0.4 + (pkF.y - 0.5) * 0.4)), pkW * LU[9].z));
      // narrow snow chutes through the exposures
      if (p3 > 0.0) { rcov *= 1.0 - saturate(0.6 * LU[12].z * p3 * smoothstep(0.22, 0.08, rb3.z)); }
      o.sun = mix(o.sun, rs * mix(1.0, 0.72, pkW * LU[9].z), rcov); o.amb = mix(o.amb, ra, rcov); o.n = normalize(mix(o.n, nr, rcov));
      if (cover > 0.5) { cls = 4.0; }
    }
  }

  // ---- forest to the horizon
  let rd = length(wp.xz);
  // the conifer belt under the bare faces holds even where the trees part moves painted wood further out
  let fk = max(smoothstep(LU[0].z, LU[0].w, rd), p3W) * LU[0].y;
  let dens = m.y + m.z;
  if (fk > 0.0 && dens > 0.01) {
    let sp = mix(saturate(m.z / max(dens, 1e-3)), 1.0, 0.7 * p3W);
    let big = det(wp.xz + 400.0, 1, 2600.0, fp);
    // as on Altai ridges: trees gather in gullies and on shaded flanks, crests and sunny faces stay opener
    var d = saturate(dens * LU[7].z) * (1.35 + 0.4 * (big.w - 0.5) + 0.25 * (r1.z - 0.5));
    let cvx = (E4.z - 0.5) * 2.0;
    let hz2 = normalize(l.xz + vec2f(1e-4, 0.0));
    let sunny = -dot(g, hz2) / max(slope, 0.15);
    // the middle distance under thinning trees is filled in
    let fill = LU[8].x * (1.0 - smoothstep(LU[8].y * 0.7, LU[8].y * 1.4, rd));
    d += fill * 0.5 * saturate(dens * 2.5);
    let hill = smoothstep(0.12, 0.4, slope) * LU[3].y * (1.0 - 0.6 * fill);
    d = max(d, 0.0) * max(0.0, 1.0 + hill * (-0.9 * clamp(cvx, -1.0, 1.0) - 0.3 * sunny + 0.5 * E4.y * (1.0 - alp) + (st.x - 0.5) * 0.12));
    d *= 1.0 - 0.8 * smoothstep(1.0, 1.7, slope + (st.x - 0.5) * 0.2 + (r3.z - 0.5) * 0.3);
    d *= 1.0 - 0.7 * smoothstep(0.35, 0.8, E4.y + (st.x - 0.5) * 0.3) * saturate(alp * 2.0);
    d *= 1.0 - saturate(rk * 1.5);
    d = d + (st.x - 0.5) * 0.3 * saturate(alp * 3.0) - 0.25 * alp;
    d = smoothstep(mix(0.12, 0.04, LU[10].y), mix(0.62, 1.0, LU[10].y), d + (r3.z - 0.5) * 0.2);
    var d3 = 0.0;
    if (p3W > 0.0) {
      // the layout's planting on the far slopes, closed into stands with a clear upper edge and open chutes
      let rag = (st.x - 0.5) * 0.5 + (r2.z - 0.5) * 0.4 + cvx * 0.15;
      d3 = smoothstep(0.2, 0.5, saturate(dens * LU[7].z) * LU[14].x + rag * 0.5 * saturate(dens * 3.0));
      d3 *= (1.0 - 0.8 * smoothstep(0.55, 0.85, E4.y + (st.x - 0.5) * 0.3)) * (1.0 - smoothstep(0.3, 0.8, rk)) * (1.0 - 0.6 * smoothstep(1.5, 2.2, slope));
      d = mix(d, d3, p3W);
    }
    if (d > 0.0) {
    // one true size at every distance: crowns about 6 m across, trees 13-21 m tall
    let CS = 200.0 * LU[11].y;
    let c = det(wp.xz, 2, CS, fpa);
    let graze = 1.0 - saturate(dot(nG, v));
    // seen from the side, trees stand upright: strokes laid on a plane that leans back a little, so they keep their height on any slope
    let hv = -v.xz / max(length(v.xz), 1e-3);
    let axial = smoothstep(0.55, 0.8, dot(hv, STEM_AX.zw));
    let rise = dot(g, STEM_AX.zw) + 0.08;
    let sideK = max(smoothstep(0.2, 0.5, slope), LU[11].w * smoothstep(0.7, 0.9, graze)) * axial * smoothstep(0.02, 0.06, rise);
    var sm = vec4f(0.4, 0.5, 0.5, 0.5);
    if (sideK > 0.0) {
      let along = dot(wp.xz, STEM_AX.zw);
      let q = vec2f(dot(wp.xz, STEM_AX.xy) + along * 0.012, -wp.y - along * 0.08);
      sm = det(q, 3, 340.0 * LU[11].y, fp * 1.2);
    }
    let crown = mix(smoothstep(0.02, 0.3, c.y) * smoothstep(c.z - 0.12, c.z + 0.12, d * 1.3), saturate(sm.y * 1.3) * smoothstep(sm.z - 0.15, sm.z + 0.15, d * 1.2), sideK);
    let mean = saturate(d * 1.05);
    let sub = smoothstep(3.0, 14.0, fp);
    var cov = mix(max(crown, mean * (0.45 + 0.4 * graze + 0.15 * fill) * (1.0 - LU[11].z)), mean, sub);
    cov = saturate(cov * (1.0 + 0.5 * graze * graze * (1.0 - 0.6 * LU[11].z))) * fk;
    var t3c = vec4f(0.3, 0.5, 0.5, 0.5); var sh3 = 1.0;
    if (p3W > 0.0) {
      // small conifers standing upright, thinning tree by tree toward the treeline
      let al3 = dot(wp.xz, STEM_AX.zw); let TS = 320.0 * LU[13].x;
      let tq = vec2f(dot(wp.xz, STEM_AX.xy) + al3 * 0.05, -wp.y - al3 * 0.12);
      t3c = det(tq, 5, TS, fp * 1.1);
      let dd3 = d3 * 0.88;
      let w3 = clamp(0.04 + fp / TS * 12.0, 0.05, 0.4);
      let one = 1.0 - smoothstep(dd3 - w3, dd3 + w3, t3c.y);
      let c3 = mix(one, dd3, smoothstep(5.0, 14.0, fp / LU[13].x)) * smoothstep(0.0, 0.1, dd3);
      sh3 = mix(1.0, 0.55, (1.0 - smoothstep(dd3 - w3, dd3 + w3, t3c.w)) * smoothstep(0.0, 0.1, dd3) * (1.0 - smoothstep(5.0, 12.0, fp)));
      cov = mix(cov, c3 * fk, p3W);
    }
    let albB = vec3f(0.14, 0.105, 0.095); let albC = vec3f(0.035, 0.052, 0.038);
    let alb = mix(albB, albC, sp) * (0.8 + 0.4 * big.z) * LU[6].w * mix(1.0, LU[13].y, p3W);
    let nlG = dot(nG, l);
    let lit = mix(mix(0.15 + mix(c.x * 1.3, sm.x * 1.5, sideK), 0.5, sub), mix(0.1 + t3c.x * 1.3, 0.45, sub), p3W);
    let facing = saturate(nlG * 1.6 + 0.45);
    let back = pow(saturate(dot(v, -l)), 4.0);
    let fsun = alb / PI * E * vis * (lit * facing * LU[7].y + back * 0.25 * (1.0 - sp));
    let depth = mix(mix(0.55 + 0.7 * mix(c.y, sm.y * 0.8, sideK), 0.85, sub), mix(0.6 + 0.6 * t3c.z, 0.85, sub), p3W);
    let famb = alb * flAmbient(wp + vec3f(0.0, 12.0, 0.0), normalize(nG + vec3f(0.0, 0.5, 0.0)), 1.0) * depth * ao * LU[1].z * LU[5].z;
    // snow held in the crowns
    let held = mix(0.12, 0.16, sp) * (0.4 + 0.9 * mix(c.y, t3c.z * 0.5, p3W));
    let opacity = mix(0.86, 0.96, sp);
    // crown shadows on the snow between trees
    let gapSh = mix(mix(1.0, c.w, saturate(d * 1.5) * fk * (1.0 - sub)) * mix(1.0, 1.0 - 0.6 * mean, sub * fk), mix(1.0, sh3, fk), p3W);
    o.sun *= gapSh;
    o.sun = mix(o.sun, fsun + o.sun * held, cov * opacity);
    o.amb = mix(o.amb, famb + o.amb * held, cov * opacity);
    if (cov > 0.5) { cls = 0.5; }
    }
  }
  if (pkW > 0.0) {
    let K4 = pkKey();
    let nC = normalize(vec3f(-pkG.x, 1.0, -pkG.y));
    let dn = dot(o.n, K4.xyz) - dot(nC, K4.xyz);
    let cv = E4.z - 0.5;
    let amt = pkW * LU[9].y;
    // the key saturates on faces turned to it; give the fine relief its contrast back
    o.sun *= max(0.0, 1.0 + amt * clamp(dn * 1.1 + cv * 0.4 + 0.05, -0.35, 0.3));
    let fill = dot(o.n, normalize(vec3f(-K4.x, 1.2, -K4.z))) - dot(nC, normalize(vec3f(-K4.x, 1.2, -K4.z)));
    o.amb *= max(0.3, 1.0 + amt * clamp(cv * 0.7 + fill * 0.8 - E4.y * 0.05 + 0.05, -0.3, 0.35));
    let td = select(pkC.x, 0.0, LU[13].z > 0.0) * LU[10].x * pkW * (1.0 - saturate(rk * 2.0));
    if (td > 0.01) {
      let tq = vec2f(dot(wp.xz, STEM_AX.xy) + dot(wp.xz, STEM_AX.zw) * 0.4, wp.y) / vec2f(14.0, 26.0);
      let aa = fp / 14.0;
      let dd = saturate(td * (1.6 * smoothstep(0.35, 0.6, r2.z + (r1.z - 0.5) * 0.5)));
      let tr = mix(max(pkTrees(tq, dd, aa), pkTrees(tq * 1.3 + 7.5, dd * 0.8, aa * 1.3)), dd * 0.3, smoothstep(0.15, 0.4, aa)) * 0.85;
      let ta = vec3f(0.05, 0.065, 0.055);
      o.sun = mix(o.sun, o.sun * ta * 1.6, tr); o.amb = mix(o.amb, o.amb * ta * 2.2, tr);
    }
  }
  let col = o.sun + o.amb;
  setAmbientFraction(o.amb * 0.8, col);
  let ng = normalize(o.n + v * max(0.05 - dot(o.n, v), 0.0));
  return flOut(col, staticVelocity(wp), ng, 0.6, cls);
}
`;

export function patchSnow(src) {
  const rep = (a, b) => {
    if (!src.includes(a)) {
      console.warn('[film] snow splice missing: ' + a);
      return;
    }
    src = src.replace(a, () => b);
  };
  rep('fn baseGrad(', landVisWGSL(COMMON_WGSL) + LAND_WGSL + 'fn baseGrad(');
  rep(
    'let gb0 = baseGrad(p, clamp(pxw * 1.5, TP.nearTex.z, 1.5));',
    'let gb0 = baseGrad(p, clamp(pxw * 1.5, select(TP.nearTex.z, 0.75, max(abs(p.x), abs(p.y)) > 46.0), 1.5));',
  );
  rep(
    'let driftVis = hz.r;',
    (hasLight(COMMON_WGSL)
      ? 'let landV = 1.0;'
      : 'let landV = mix(1.0, hostLandVis(wp + vec3f(0.0, 0.3, 0.0)), VP.def.x);') +
      '\n  let driftVis = min(hz.r, landV);',
  );
  rep(
    'return gOut(col, staticVelocity(wp), ng, 0.6, 1.0);',
    `{
    let lm = textureSampleLevel(vCol, linearSmp, p / 256.0 + 0.5, 0.0);
    let le = max(abs(p.x), abs(p.y));
    let seam = smoothstep(${(INNER - 24).toFixed(1)}, ${(INNER - 4).toFixed(1)}, le);
    if (lm.x * VP.o.x > 0.01 || seam > 0.0) {
      let lv = outer;
      let K = vec4f(frame.params2.x * VP.ext.y, frame.params2.y * VP.ext.z, TP.tune2.y, frame.lk[0].w);
      let k = VP.ext.x;
      let gd = (landG(p, 900.0) * 1.6 + landG(p + 31.0, 260.0) * 1.4 * (1.0 - smoothstep(3.0, 10.0, pxw)) + landG(p - 17.0, 70.0) * 1.2 * (1.0 - smoothstep(0.8, 3.0, pxw)) + landG(p + 5.0, 18.0) * (1.0 - smoothstep(0.2, 0.8, pxw))) * k;
      var lo = landSnow(gb0, gd, v, lv, 1.0, K);
      lo.sun = mix(sunL, lo.sun, seam); lo.amb = mix(amb, lo.amb, seam); lo.n = normalize(mix(nD, lo.n, seam));
      lo = landCover(lo, wp, gb0, v, lv, 1.0, lm, pxw, VP.o, VP.ext);
      let lc = lo.sun + lo.amb;
      setAmbientFraction(lo.amb * 0.8, lc);
      return gOut(lc, staticVelocity(wp), normalize(lo.n + v * max(0.05 - dot(lo.n, v), 0.0)), 0.6, lo.cls);
    }
  }
  return gOut(col, staticVelocity(wp), ng, 0.6, 1.0);`,
  );
  return src;
}

function maskTex(dev, n, data, fn) {
  const b = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++)
    for (let c = 0; c < 4; c++)
      b[i * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, data[i * 4 + c] * (fn ? fn(i) : 1))));
  const t = dev.createTexture({
    size: [n, n],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  dev.queue.writeTexture({ texture: t }, b, { bytesPerRow: n * 4 }, [n, n]);
  return t;
}

export function uploadShade(r, G, k = 1) {
  if (!r.keyMap || r.keyMap.width !== SHADE.n * 2 || !COMMON_WGSL.includes('fn landShade(')) return;
  if (hasLight(COMMON_WGSL)) k = 0;
  const n = SHADE.n,
    D = new Float32Array(n * 2 * n * 4);
  G.shade.levels.forEach((Lv, l) => {
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const q = j * n + i,
          o = (j * 2 * n + l * n + i) * 4;
        D[o] = k > 0 ? Math.max(-2000, Math.min(8000, Lv.c[q])) : -2000;
        D[o + 1] = Math.min(400, Math.max(l ? 4 : 0.6, Lv.d[q] * 0.012));
        D[o + 2] = Lv.h[q];
        D[o + 3] = 1;
      }
  });
  r.device.queue.writeTexture({ texture: r.keyMap }, f32to16(D), { bytesPerRow: n * 16 }, [n * 2, n]);
}

export function snowHook(ctx, G) {
  const dev = ctx.device,
    M = G.S.nearM,
    P = G.look;
  const tex = maskTex(dev, M.n, M.m, (i) => 1 - stageWeight(M.G.at(i % M.n), M.G.at((i / M.n) | 0)));
  const ub = uniformBuffer(dev, 80),
    U = new Float32Array(20);
  G.U = U;
  const update = () => {
    const tp = ctx.world.snow?.tp,
      p2 = ctx.renderer.settings.params2 || [1, 1];
    U.set([
      P.rock,
      P.forest,
      P.forestFrom,
      P.forestTo,
      P.detail,
      P.sun,
      P.sky,
      P.ao,
      p2[0],
      p2[1],
      tp ? tp[33] : 1,
      ctx.renderer.settings.lk?.[3] ?? 0.6,
      P.shade,
      0,
      0,
      0,
    ]);
    dev.queue.writeBuffer(ub, 0, U);
  };
  update();
  (ctx.world.tunables ||= {}).land = P;
  return { tex, ub, update, code: patchSnow };
}

function tex8(dev, w, h, data, mips = false, layers = 1) {
  const lv = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
  const t = dev.createTexture({
    size: [w, h, layers],
    format: 'rgba8unorm',
    mipLevelCount: lv,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | (mips ? GPUTextureUsage.RENDER_ATTACHMENT : 0),
  });
  (layers > 1 ? data : [data]).forEach((d, z) =>
    dev.queue.writeTexture({ texture: t, origin: [0, 0, z] }, d, { bytesPerRow: w * 4 }, [w, h, 1]),
  );
  if (mips) generateMips(dev, t);
  return t;
}

export function createFar(ctx, G) {
  const r = ctx.renderer,
    dev = r.device,
    F = G.S.far,
    W = FAR.w,
    NR = FAR.n,
    H = F.h,
    P = G.look,
    sun = r.sun.dir;
  const ST = 9,
    V = new Float32Array(W * NR * ST);
  const wrap = (i) => (i + FAR.NA) % FAR.NA,
    cl = (j) => (j < 0 ? 0 : j >= NR ? NR - 1 : j);
  const h = (i, j) => H[cl(j) * W + wrap(i)];
  for (let j = 0; j < NR; j++)
    for (let i = 0; i < W; i++) {
      const o = (j * W + i) * ST,
        x = FAR.x(i, j),
        z = FAR.z(i, j),
        y = H[j * W + i];
      const a = wrap(i - 1),
        b = wrap(i + 1),
        j0 = cl(j - 1),
        j1 = cl(j + 1),
        R = FAR.rad[j];
      const ax = (FAR.ca[b] - FAR.ca[a]) * R,
        az = (FAR.sa[b] - FAR.sa[a]) * R,
        ah = h(b, j) - h(a, j);
      const dr = FAR.rad[j1] - FAR.rad[j0],
        rx = FAR.ca[i] * dr,
        rz = FAR.sa[i] * dr,
        rh = h(i, j1) - h(i, j0);
      const det = ax * rz - az * rx || 1;
      const gx = (ah * rz - az * rh) / det,
        gz = (ax * rh - ah * rx) / det;
      let occ = 0;
      if (R < 400 || !G.eroded || !G.eroded.inside(x, z)) {
        const e = Math.max(8, R * 0.06);
        for (let q = 0; q < 6; q++) {
          const c = Math.cos(q * 1.047),
            s = Math.sin(q * 1.047);
          let mx = 0;
          for (const f of [1, 3]) mx = Math.max(mx, (G.farAt(x + c * e * f, z + s * e * f) - y) / (e * f));
          occ += (mx * mx) / (1 + mx * mx);
        }
        occ /= 6;
      }
      const e = Math.max(Math.abs(x), Math.abs(z));
      const tuck = e < INNER + 0.01 ? 0.03 + Math.max(0, INNER - 3 - e) * 0.1 : 0;
      V[o] = x;
      V[o + 1] = y - tuck;
      V[o + 2] = z;
      V[o + 3] = gx;
      V[o + 4] = gz;
      V[o + 5] = 1 - 0.6 * occ;
      V[o + 6] = 0;
      V[o + 7] = (i + 0.5) / W;
      V[o + 8] = (j + 0.5) / NR;
    }
  const CA = 48,
    CR = 16,
    idx = new Uint32Array(FAR.NA * (NR - 1) * 6),
    chunks = [];
  let ni = 0;
  for (let cj = 0; cj < CR; cj++)
    for (let ci = 0; ci < CA; ci++) {
      const s0 = ni,
        b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      const ja = Math.floor((cj * (NR - 1)) / CR),
        jb = Math.floor(((cj + 1) * (NR - 1)) / CR),
        ia = (ci * FAR.NA) / CA,
        ib = ((ci + 1) * FAR.NA) / CA;
      for (let j = ja; j < jb; j++)
        for (let i = ia; i < ib; i++) {
          const p = j * W + i,
            q = p + 1,
            s = p + W,
            t = s + 1;
          if (
            Math.max(Math.abs(V[t * ST]), Math.abs(V[t * ST + 2]), Math.abs(V[s * ST]), Math.abs(V[s * ST + 2])) <
            INNER - 6
          )
            continue;
          if (Math.abs(H[p] - H[t]) < Math.abs(H[q] - H[s])) {
            idx[ni++] = p;
            idx[ni++] = s;
            idx[ni++] = t;
            idx[ni++] = p;
            idx[ni++] = t;
            idx[ni++] = q;
          } else {
            idx[ni++] = p;
            idx[ni++] = s;
            idx[ni++] = q;
            idx[ni++] = q;
            idx[ni++] = s;
            idx[ni++] = t;
          }
          for (const u of [p, t])
            for (let c = 0; c < 3; c++) {
              const v = V[u * ST + c];
              if (v < b[c]) b[c] = v;
              if (v > b[c + 3]) b[c + 3] = v;
            }
        }
      if (ni > s0) {
        b[1] -= 20;
        b[4] += 20;
        chunks.push({ s0, cnt: ni - s0, b, near: FAR.rad[ja] < 250 });
      }
    }
  const vb = vertexBuffer(dev, V, 'landVB'),
    ib = indexBuffer(dev, idx.subarray(0, ni), 'landIB');
  const mb = new Uint8Array(W * NR * 4);
  for (let i = 0; i < mb.length; i++) mb[i] = 255 * Math.min(1, Math.max(0, F.m[i]));
  const mt = tex8(dev, W, NR, mb);
  const E = G.eroded,
    TL = G.vale && VHELD.on && G.S.tile && VHELD.tile ? { ...G.S.tile, h: VHELD.tile } : G.S.tile,
    one = () => tex8(dev, 1, 1, new Uint8Array(4));
  let tA,
    tB,
    tC,
    PK = false,
    P3 = false;
  if (E && TL) {
    const n = TL.n,
      st = E.S / n,
      Lv = G.shade.levels[1],
      sn = SHADE.n;
    const outside = (k) => {
      const x = E.x0 + ((k % n) + 0.5) * st,
        z = E.z0 + (((k / n) | 0) + 0.5) * st;
      const i = Math.min(sn - 1, Math.max(0, ((x + Lv.half) / Lv.ts) | 0)),
        j = Math.min(sn - 1, Math.max(0, ((z + Lv.half) / Lv.ts) | 0));
      return Lv.c[j * sn + i];
    };
    tA = tex8(dev, n, n, tileMaps(TL.h, n, st, sun, outside), true);
    const c = n / 4,
      C = new Uint8Array(c * c * 4);
    for (let j = 0; j < c; j++)
      for (let i = 0; i < c; i++) {
        const o = (j * 4 * n + i * 4) * 4;
        C[(j * c + i) * 4] = 255 * TL.m[o + 1];
        C[(j * c + i) * 4 + 1] = 255 * TL.m[o + 2];
      }
    tB = tex8(dev, n, n, E.M, true);
    const M = E.M;
    PK = M[1] === 80 && M[2] === 76 && M[5] === 84 && M[6] === 52;
    P3 = PK && M[9] === 70 && M[10] === 51;
    if (PK) {
      let top = 1;
      for (let i = 0; i < n * n; i += 7) if (TL.h[i] > top) top = TL.h[i];
      const from3 = (M[14] || 95) * 20;
      if (P3 && M[13] > 0) top = M[13] * 16;
      const sm = (a, b, x) => {
        const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };
      for (let j = 1; j < c - 1; j++)
        for (let i = 1; i < c - 1; i++) {
          const k = (j * 4 + 2) * n + i * 4 + 2,
            h = TL.h[k],
            rel = h / top,
            o = (j * c + i) * 4;
          const x = E.x0 + (i + 0.5) * 4 * st,
            z = E.z0 + (j + 0.5) * 4 * st,
            R = Math.hypot(x, z);
          const sl = Math.hypot(TL.h[k + 4] - TL.h[k - 4], TL.h[k + 4 * n] - TL.h[k - 4 * n]) / (8 * st);
          const fl = M[k * 4 + 1] / 255,
            cv = M[k * 4 + 2] / 255 - 0.5;
          const wob = 0.06 * Math.sin(x / 310 + 2 * Math.sin(z / 470)) + 0.04 * Math.sin(z / 170 + x / 230);
          const t =
            (1 - sm(0.36, 0.55, rel + wob * 1.5 - cv * 0.5 + fl * 0.12)) *
            sm(0.06, 0.14, rel) *
            (1 - sm(1.4, 2.2, sl)) *
            (1 - sm(0.45, 0.8, fl));
          C[o + 2] = 255 * Math.min(1, t);
          C[o + 3] = 255 * sm(0.06, 0.16, rel) * sm(1200, 1800, R);
          if (P3) C[o + 2] = 255 * sm(from3, from3 + 400, R) * sm(0.06, 0.14, rel);
        }
    }
    tC = tex8(dev, c, c, C);
  } else {
    tA = one();
    tB = one();
    tC = one();
  }
  const D = makeDetail(sun, P3),
    dt = tex8(dev, D.n, D.n, D.layers, true, D.layers.length);
  const ub = uniformBuffer(dev, 240),
    U = new Float32Array(60);
  U.set(E && TL ? [E.x0, E.z0, E.S, 1] : [0, 0, 1, 0], 16);
  const layE = [
    { binding: 0, visibility: 3, buffer: {} },
    ...[1, 2, 3, 4].map((binding) => ({ binding, visibility: 2, texture: {} })),
    { binding: 5, visibility: 2, texture: { viewDimension: '2d-array' } },
  ];
  const lay = dev.createBindGroupLayout({ entries: layE });
  const bgE = [
    { buffer: ub },
    mt.createView(),
    tA.createView(),
    tB.createView(),
    tC.createView(),
    dt.createView({ dimension: '2d-array' }),
  ].map((resource, binding) => ({ binding, resource }));
  let vlay = lay,
    vbgE = bgE,
    vbody = FAR_WGSL,
    VU = null,
    vub = null,
    VP = null,
    voff = null;
  if (VALE.on && P3 && G.vale) {
    try {
      vbody = valePatch(FAR_WGSL, REAL && COMMON_WGSL.includes('fn flWideAir(') && COMMON_WGSL.includes('fn flLandF('));
      const [g0, g1] = VALE.grids,
        vt = tex8(dev, g0.n, g0.n, [], true, 8),
        VD = makeValeDetail(),
        vd = tex8(dev, VD.n, VD.n, VD.layers, true, VD.layers.length);
      vub = uniformBuffer(dev, 128);
      VU = new Float32Array(32);
      VU.set([VF.rx, VF.rz, VF.fx, VF.fz, g0.u0, g0.v0, g0.S, 1 / g0.st, g1.u0, g1.v0, g1.S, 1 / g1.st]);
      VP = (ctx.world.tunables ||= {}).vale = {
        ...VLOOK,
        ...(ctx.options.vale && typeof ctx.options.vale === 'object' ? ctx.options.vale : {}),
      };
      vlay = dev.createBindGroupLayout({
        entries: [
          ...layE,
          { binding: 9, visibility: 2, buffer: {} },
          { binding: 10, visibility: 2, texture: { viewDimension: '2d-array' } },
          { binding: 11, visibility: 2, texture: { viewDimension: '2d-array' } },
        ],
      });
      vbgE = [
        ...bgE,
        { binding: 9, resource: { buffer: vub } },
        { binding: 10, resource: vt.createView({ dimension: '2d-array' }) },
        { binding: 11, resource: vd.createView({ dimension: '2d-array' }) },
      ];
      const vub0 = uniformBuffer(dev, 128);
      dev.queue.writeBuffer(vub0, 0, VU);
      voff = dev.createBindGroup({
        layout: vlay,
        entries: vbgE.map((e) => (e.binding === 9 ? { binding: 9, resource: { buffer: vub0 } } : e)),
      });
      VALE.rebake = (trees, shared) => {
        valeBake(G.hf.height, sun, trees, shared)
          .flat()
          .forEach((d, z) =>
            dev.queue.writeTexture({ texture: vt, origin: [0, 0, z] }, d, { bytesPerRow: g0.n * 4 }, [g0.n, g0.n, 1]),
          );
        generateMips(dev, vt);
      };
    } catch (e) {
      console.error('[vale] ' + (e.stack || e));
      vlay = lay;
      vbgE = bgE;
      vbody = FAR_WGSL;
      VU = null;
      voff = null;
    }
  }
  const bg = dev.createBindGroup({ layout: vlay, entries: vbgE });
  const visW = REAL ? '\nfn hostLandVis(p: vec3f) -> f32 { return flLandVis(p); }\n' : landVisWGSL(COMMON_WGSL);
  const fx = Math.cos(FAR.mid),
    fz = Math.sin(FAR.mid),
    fl = -fz * sun[0] + fx * sun[2] > 0 ? 1 : -1,
    f4 = (v) => v.toFixed(4);
  const pkW0 = COMMON_WGSL.includes('fn flAlpLit(')
    ? 'fn pkKey() -> vec4f { let a = flP(44); return select(vec4f(frame.sunDir.xyz, 0.0), a, a.w > 0.0); }\n'
    : 'fn pkKey() -> vec4f { return vec4f(frame.sunDir.xyz, 0.0); }\n';
  const pkM = COMMON_WGSL.includes('fn flMass(')
    ? 'fn pkMassK() -> f32 { return saturate(flP(70).y * 1.4); }\n'
    : 'fn pkMassK() -> f32 { return 0.0; }\n';
  const axW = pkW0 + pkM + `const STEM_AX = vec4f(${f4(-fz * fl)}, ${f4(fx * fl)}, ${f4(fx)}, ${f4(fz)});\n`;
  const head = withLight(COMMON_WGSL) + SHADOW_PASS_WGSL + OPTICS_WGSL + OPT_BOUNCE + visW + LAND_WGSL + axW;
  const mod = shader(dev, head + vbody, 'land');
  const at = (l, o, f) => ({ shaderLocation: l, offset: o * 4, format: f });
  const pipe = dev.createRenderPipeline({
    label: 'land',
    layout: r.pipelineLayout([vlay]),
    vertex: {
      module: mod,
      entryPoint: 'vs',
      buffers: [
        {
          arrayStride: ST * 4,
          attributes: [at(0, 0, 'float32x3'), at(1, 3, 'float32x2'), at(2, 5, 'float32x2'), at(3, 7, 'float32x2')],
        },
      ],
    },
    fragment: { module: mod, entryPoint: 'fs', targets: OPAQUE_TARGETS },
    depthStencil: DEPTH_STATE,
    primitive: { cullMode: 'none' },
  });
  const spipe = dev.createRenderPipeline({
    label: 'landS',
    layout: r.pipelineLayout([], true),
    vertex: { module: mod, entryPoint: 'vsS', buffers: [{ arrayStride: ST * 4, attributes: [at(0, 0, 'float32x3')] }] },
    depthStencil: {
      format: DEPTH_FORMAT,
      depthWriteEnabled: true,
      depthCompare: 'greater',
      depthBias: -2,
      depthBiasSlopeScale: -2,
    },
  });
  let vis = chunks,
    cast = false;
  const planes = (m) => {
    const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]],
      a = row(0),
      b = row(1),
      w = row(3);
    return [
      [a, 1],
      [a, -1],
      [b, 1],
      [b, -1],
    ].map(([q, s]) => w.map((v, i) => v + s * q[i]));
  };
  const seen = (Pl, b) =>
    Pl.every(
      (p) =>
        p[0] * (p[0] > 0 ? b[3] : b[0]) + p[1] * (p[1] > 0 ? b[4] : b[1]) + p[2] * (p[2] > 0 ? b[5] : b[2]) + p[3] >= 0,
    );
  const land = {
    name: 'land',
    order: 500,
    staticShadow: true,
    shadowSource: () => [null, cast ? 1 : 0],
    stats: { tris: ni / 3 },
    update(f) {
      U.set(G.U.subarray(0, 16));
      U[13] = P.woodLie;
      U[14] = P.alpGlow;
      U.set(
        [
          E ? E.n / E.S : 1,
          P.rockAmb * FILL,
          P.woodAmb * FILL,
          P.rockBias,
          P.roll,
          P.alpSun,
          P.rockAlb,
          P.woodAlb,
          P.rockBreak,
          P.woodSun,
          P.woodDens,
          P.alpWrap,
          P.woodFill,
          P.woodFillTo,
          P.rockCalm,
          P.rockVeil,
          PK ? 1 : 0,
          P.pkRelief ?? 1,
          P.pkRock ?? 1,
          P.pkFine ?? 1,
          P.pkTrees ?? 1,
        ],
        20,
      );
      U.set([P.snowCap ?? 1, P.woodSize ?? 1, P.woodGap ?? 0, P.woodUp ?? 0], 44);
      U[41] = P.woodClose ?? 0;
      U[42] = P3 ? (P.pk3 ?? 1) : 0;
      U[43] = P.pkBias ?? 0;
      U.set(
        [
          P.pkRib ?? 1,
          P.pkRibFine ?? 1,
          P.pkCut ?? 1,
          P.pkWood ?? 1,
          P.pkWoodSize ?? 1,
          P.pkWoodDark ?? 0.75,
          P3 ? 1 : 0,
          P.pkTilt ?? 1,
          P.pkWoodDens ?? 1.3,
        ],
        48,
      );
      dev.queue.writeBuffer(ub, 0, U);
      if (VU) {
        VU.set(
          [
            VP.k,
            VP.relief,
            VP.floor,
            VP.tshadow,
            VP.rock,
            VP.sky,
            VP.fine,
            VP.dark,
            VP.scrub,
            VP.stones,
            VP.deep,
            VP.scale,
            VP.carry,
            VP.clear,
            VP.lift,
            VP.dbg,
            VP.form,
            VP.band,
            VP.mist,
            VP.apron,
          ],
          12,
        );
        dev.queue.writeBuffer(vub, 0, VU);
        G.farMesh.bg = closeShot(ctx.film, f) ? voff : bg;
      }
      const Pl = planes(f.viewProjNJ);
      vis = chunks.filter((c) => seen(Pl, c.b));
      const c = f.cam.position;
      cast = Math.max(Math.abs(c[0]), Math.abs(c[2])) + r.settings.shadowDistance > INNER;
      G.dense?.update(f);
    },
    shadowCascades: [2, 3],
    drawShadow(p) {
      if (!cast) return;
      p.setPipeline(spipe);
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      for (const c of chunks) if (c.near) p.drawIndexed(c.cnt, 1, c.s0);
    },
    drawOpaque(p) {
      if (G.dense?.draw(p, vis)) return;
      p.setPipeline(pipe);
      p.setBindGroup(1, r.emptyBG);
      p.setBindGroup(2, voff ? G.farMesh.bg : bg);
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      for (const c of vis) p.drawIndexed(c.cnt, 1, c.s0);
    },
  };
  G.farMesh = { head, body: FAR_WGSL, lay, layE, bgE, bg, pipe, vb, ib, idx: idx.subarray(0, ni), chunks, V, ST, W };
  return land;
}
