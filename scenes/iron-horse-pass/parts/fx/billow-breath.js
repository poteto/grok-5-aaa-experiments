//
//
//
//
import { add, sub, mul, mad, dot, cross, norm, len, clamp, mix, smooth } from './util.js';
import { makeFlow } from './billow-flow.js';

export const LOOK = {
  sun: 0.66,
  amb: 0.68,
  desat: 0.36,
  knee: 8,
  gamma: 2.2,
  glow: 0.1,
  fwd: 0.5,
  back: -0.36,
  gain: 4.0,
  shd: 0.1,
  form: 0.8,
  trans: 0.06,
  cap: 1.6,
  lift: 1.3,
  keep: 0.8,
  relief: 0.9,
  relR: 1.5,
  con: 1.4,
  expo: 1.02,
  occ2: 0.12,
  macro: 1.8,
  macroMin: 0.4,
  ao: 0.7,
  keyUp: 0.8,
  fill: 0.4,
  soft: 0.7,
  near: 1.5,
  ero: 1.0,
  churn: 0.02,
  fine: 0.45,
  cool: 0.45,
  ribbon: 1.0,
  res: 0,
  mag: 0.1,
  grad: 0.35,
  field: 0.9,
  fieldF: 0.12,
  top: 0.45,
  dens: 2.5,
  part: 0.8,
  //
  dCap: 1.4,
  dLift: 1.2,
  dKeep: 0.8,
  dExpo: 0.95,
  dCon: 1.35,
  dLoc: 0.65,
  dLocR: 2.0,
  dRelief: 1.2,
  dFib: 0.3,
  dFibF: 0.12,
  dStretch: 0.3,
  dFibL: 0.2,
  dThru: 0.05,
  dGamma: 1.0,
  dGain: 2.0,
  dBack: -0.3,
  dComp: 0.05,
  dFront: 0.2,
  dShd: 0.04,
  dUp: 1.2,
  //
  cSun: 1.75,
  cAmb: 0.58,
  cGamma: 2.8,
  cGlow: 0.35,
  gK: 0.9,
  gN: 1.6,
  gLo: 0.1,
  gHi: 1.0,
  edge: 1.25,
  jSoft: 1.0,
  //
  nGK: 0.85,
  nGLo: 0.2,
  nGHi: 1.2,
  nCap: 0.55,
  nCapAll: 0.95,
  //
  stN: 0.7,
  stG: 0.75,
  stV: 0.8,
  stD: 0.6,
  stKeep: 1.15,
  stGap: 0.2,
  stCut: 0.05,
  stFine: 0.6,
  stShade: 0.22,
  stLen: 2.2,
  stWid: 1.8,
  st0: 1.0,
  st1: 1.1,
  stWarp: 0.9,
  stDKeep: 1.4,
  stDCut: 0.05,
  stBand: 18,
  stNCut: 0.0,
  stNKeep: 1.6,
  stNCap: 0.85,
  stVCut: 0.0,
  //
  //
  curl: 0.8,
  curlF: 0.5,
  bandK: 0.3,
  knee2: 2.6,
  kneeK: 0.3,
  cRel: 0.45,
  curlA: 0.55,
  //
  vExt: 2.2,
  vMin: 0.25,
  vTop: 0.15,
  vForm: 0.55,
  vGrad: 0.15,
  vCon: 1.15,
  vRel: 0.75,
  vSt: 0.1,
  vShd: 0.16,
  vBack: -0.3,
  vGain: 3.6,
  vEdge: 1.0,
  vBleed: 0.06,
  vDBack: -0.17,
  vDGain: 2.0,
  vDShd: 0.1,
  vDRel: 0.8,
  vDCon: 1.1,
  vDLoc: 0.35,
  vDSt: 1.2,
  vCShade: 0.5,
  vCLoc: 0.6,
  vCRel: 0.4,
  vCGrad: 0.4,
  vCShd: 0.2,
  vCExt: 2.2,
  vCAmb: 0.5,
  vCSun: 1.65,
  vCGamma: 2.8,
  cCap: 0.55,
  cCapAll: 2.0,
  cKeep: 0.6,
  cWisp: 1.1,
  cWispF: 0.11,
  cShade: 0.85,
  cLoc: 0.85,
  cThru: 0.12,
};

//
const SOFT = {
  sun: 0.56,
  amb: 0.8,
  gamma: 1.6,
  back: -0.24,
  gain: 3.5,
  shd: 0.19,
  form: 0.45,
  relief: 0.5,
  relR: 1.3,
  con: 1.3,
  occ2: 0.06,
  macro: 1.2,
  macroMin: 0.65,
  ao: 0.6,
  grad: 0.25,
  top: 0.35,
  fine: 0.25,
  part: 0.4,
};

export const AN = 160,
  NF = 16,
  NT = 8;
const CAP = 3072,
  ST = 44,
  PD = [16, 12, 12],
  GX = 48,
  GY = 16,
  GZ = 24,
  NC = GX * GY * GZ;
//
//
//

const DRAW = /*wgsl*/ `
struct U { vp: mat4x4f, cam: vec4f, go: vec4f, gx: vec4f, gz: vec4f, sun: vec4f, sunE: vec4f, k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f, key: vec4f, fa: vec4f, fb: vec4f, k4: vec4f, k5: vec4f, k6: vec4f, k7: vec4f, k8: vec4f, t0: vec4f, tx: vec4f, tz: vec4f, gd: vec4f, k9: vec4f, k10: vec4f, k11: vec4f };
@group(0) @binding(0) var<uniform> U0: U;
@group(0) @binding(1) var<storage, read> S: array<vec4f>;
@group(0) @binding(2) var AT: texture_2d_array<f32>;
@group(0) @binding(3) var SM: sampler;
@group(0) @binding(4) var DP: texture_depth_2d;
@group(0) @binding(5) var NZ: texture_3d<f32>;
@group(0) @binding(6) var SR: sampler;
@group(0) @binding(7) var LS: texture_3d<f32>;
@group(0) @binding(8) var LA: texture_3d<f32>;
@group(0) @binding(9) var FG: texture_3d<f32>;
@group(0) @binding(10) var LG: texture_3d<f32>;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec4f, @location(1) @interpolate(flat) i: u32,
  @location(2) li: vec4f, @location(3) am: vec4f, @location(4) @interpolate(flat) ld: vec4f, @location(5) w: vec4f, @location(6) g: vec3f, @location(7) f: vec3f };
fn hg(c: f32, g: f32) -> f32 { let k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (12.566 * k * sqrt(k)); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let q = vec2f(f32((50u >> vi) & 1u), f32((44u >> vi) & 1u) * 2.0 - 1.0);
  let b = ii * 11u; let A = mix(S[b], S[b + 1u], q.x); let B = mix(S[b + 2u], S[b + 3u], q.x);
  let w = A.xyz + B.xyz * q.y; let c = U0.vp * vec4f(w, 1.0);
  let ctr = (S[b].xyz + S[b + 1u].xyz) * 0.5; let rd = normalize(ctr - U0.cam.xyz);
  let d = ctr - U0.go.xyz;
  let g = vec3f(dot(d, U0.gx.xyz), d.y * U0.go.w, dot(d, U0.gz.xyz));
  let dw = mix(ctr, w, 0.8) + rd * length(B.xyz) * 0.1 - U0.go.xyz;
  let gw = vec3f(dot(dw, U0.gx.xyz), dw.y * U0.go.w, dot(dw, U0.gz.xyz));
  let mu = dot(rd, U0.sun.xyz);
  let E0 = textureSampleLevel(LS, SM, g, 0.0).rgb / (3.1416 * (mix(hg(mu, 0.5), hg(mu, -0.3), 0.4) + 0.05));
  let Y4 = S[b + 10u]; let cl = Y4.w > 0.5;
  var E = mix(E0, U0.sunE.rgb, select(U0.sunE.w, 0.45, cl));
  E = mix(E, vec3f(dot(E, vec3f(0.3, 0.6, 0.1))), select(U0.k0.z, 0.35, cl)) * select(U0.k0.x, U0.k9.x, cl);
  let L = S[b + 6u]; let X = S[b + 7u]; let M = S[b + 5u];
  let amb = textureSampleLevel(LA, SM, g, 0.0).rgb * select(U0.k0.y, U0.k9.y * L.y, cl);
  let ax = normalize(S[b + 1u].xyz - S[b].xyz + vec3f(1e-5, 0.0, 0.0)); let ay = normalize(B.xyz + vec3f(0.0, 1e-5, 0.0));
  let K = select(U0.key.xyz, normalize(U0.sun.xyz + vec3f(0.0, 0.5, 0.0)), cl);
  var ld = vec3f(dot(K, ax), dot(K, ay) * M.z, -dot(K, rd));
  if (Y4.x > 0.0) {
    // light mostly across the face of the sprite, where the baked shading has its range
    let K2 = normalize(K + vec3f(0.0, U0.k7.z, 0.0));
    let l2 = vec3f(dot(K2, ax), dot(K2, ay) * M.z, -dot(K2, rd) * U0.k7.x);
    ld = normalize(mix(ld, normalize(l2 + vec3f(0.0, 0.05 * M.z * sign(ay.y + 1e-3), 0.0)), Y4.x));
  }
  // forward lobe for thin edges
  let fw = min(hg(mu, U0.k1.z) * 12.566, 3.0) * select(U0.k1.y, U0.k9.w, cl) * X.z;
  let along = dot(normalize(w - ctr + vec3f(0.0, 1e-4, 0.0)), K) * X.w;
  let RC = S[b + 9u];
  var form = 0.0;
  if (RC.w > 0.0) { let o = (mix(ctr, w, 0.8) - RC.xyz) * RC.w; form = clamp(dot(o, normalize(K + vec3f(0.0, 0.6, 0.0))), -1.2, 1.2) * U0.key.w; }
  let dk = Y4.z;
  let f = vec3f((dot(w, U0.fa.xyz) - U0.fa.w) * mix(0.7, U0.k5.z, dk), w.y - U0.fb.w, dot(w, U0.fb.xyz)) * mix(U0.k4.y, U0.k5.y, dk);
  return VO(c, vec4f(B.w, q.y, A.w, c.w), b, vec4f(E * L.z, select(1.0 + along + form, clamp(L.x * (1.0 + along), 0.0, 1.3), cl)), vec4f(amb * L.z, fw), vec4f(ld, length(B.xyz)), vec4f(w, q.y * ay.y), gw, f);
}
struct MO { @location(0) c: vec4f, @location(1) aux: vec4f };
@fragment fn fs(in: VO) -> MO {
  let D = S[in.i + 4u]; let M = S[in.i + 5u]; let G = S[in.i + 6u]; let X = S[in.i + 7u]; let Q = S[in.i + 8u];
  var tau: f32; var l: f32; var ao: f32; var thin: f32;
  // pixels hidden behind the scene or too near the eye leave before any texture is read
  let z = in.uv.w; let sf = max(in.ld.w * U0.cam.w * M.w, 0.05);
  let dep = textureLoad(DP, min(vec2i(in.pos.xy * U0.k3.y), vec2i(textureDimensions(DP)) - 1), 0);
  let dz = select(1e9, 0.25 / max(dep, 1e-9), dep > 0.0) - z;
  let bias = select(0.45, -0.15, M.w < 0.3);
  let vis0 = smoothstep(0.0, 1.0, saturate(dz / sf + bias)) * saturate((z - 0.4) / U0.k2.w);
  if (vis0 <= 0.0) { discard; }
  let ld = in.ld.xyz; let Y4 = S[in.i + 10u]; let dk = Y4.x; let ga = select(1.0, G.y, D.x < 0.0); var fibd = 0.0; let cl = Y4.w > 0.5; var core = 0.0;
  if (D.x < 0.0 && cl) {
    let u = in.uv.x; let y = in.uv.y; let fl = mix(D.z, D.w, u);
    let sd = G.w; let age = mix(X.x, X.y, u);
    if (Q.x > 0.0 && Q.y > 0.0) {
      // close view: a narrow tapered jet that opens into rolling clumps further down
      let a = textureSampleLevel(NZ, SR, vec3f(fl * 0.35, y * 0.22 + sd, sd * 3.1), 0.0);
      let b = textureSampleLevel(NZ, SR, vec3f(fl * 0.9, y * 0.5 + a.a * 0.5, sd * 1.7), 0.0);
      let c2 = textureSampleLevel(NZ, SR, vec3f(fl * 2.1, y * 1.1 + b.a * 0.3, sd * 0.7), 0.0);
      let e1 = textureSampleLevel(NZ, SR, vec3f(fl * 0.6 + a.a * 0.2, y * 0.4 + sd * 1.3, sd * 2.3 + age * 0.3), 0.0);
      let r = (y + ((a.a - 0.5) * 0.9 + (b.r - 0.5) * 0.4 + (e1.a - 0.5) * 0.8) * (0.45 + age)) * 1.5;
      let st = (a.r - 0.5) * 1.5 + (b.g - 0.5) * 1.3 + (b.r - 0.5) * 1.0 + (c2.g - 0.5) * 0.8 + (c2.b - 0.45) * 0.6 + (e1.r - 0.5) * 1.8 + (e1.g - 0.5) * 1.0;
      let t0 = in.uv.z * max(exp(-r * r * 2.4) * exp2(st * (1.8 + 2.6 * age)) - 0.27 * age, 0.0) * (1.0 - smoothstep(0.6, 1.0, abs(y)));
      let l0 = saturate(0.62 + 0.55 * clamp(r, -1.0, 1.0) * ld.y + 0.4 * st + 0.15 * ld.z);
      let pw = in.w.xyz - U0.t0.xyz; let tt = U0.t0.w * 20.0;
      let hx = dot(pw, U0.tx.xyz); let hy = pw.y - U0.tx.y * hx;
      let jq = vec3f((hx + tt * 7.0) * 0.3, hy * 0.5, tt * 0.25);
      let g1 = textureSampleLevel(NZ, SR, jq, 0.0);
      let g2 = textureSampleLevel(NZ, SR, jq * 2.3 + (g1.rga - 0.5) * 0.4, 0.0);
      let br = (g1.r - 0.5) * 2.2 + (g1.g - 0.5) * 1.2 + (g2.r - 0.5) * 1.0 + (g2.g - 0.5) * 0.5;
      let open = smoothstep(0.05 + 0.25 * Q.z, 0.5 + 0.3 * Q.z, age);
      let rk = y + ((g1.a - 0.5) * 1.0 + (g1.r - 0.5) * 0.6 + (g2.a - 0.5) * 0.4) * (0.25 + 0.7 * open);
      let pr = exp(-rk * rk * (3.6 + 2.0 * Q.z * (1.0 - open)));
      let tk = in.uv.z * 1.5 * max(pr * exp2(clamp(br, -0.8, 0.6) * (0.8 + 2.2 * open) * (1.3 - 0.6 * pr)) - 0.08 - 0.3 * open, 0.0) * (1.0 - smoothstep(0.5, 1.0, abs(y))) * smoothstep(0.0, 0.2, hy);
      tau = mix(t0, tk / (1.0 + tk * (0.5 - 0.2 * Q.z + 0.5 * open)), Q.x);
      l = saturate(mix(l0, 0.62 + 0.4 * clamp(rk, -1.0, 1.0) * ld.y + 0.5 * br + 0.15 * ld.z, Q.x));
    } else if (Q.x > 0.0) {
      // cylinder jets: open early into a soft, turbulent stream; every jet shares one field so overlaps keep the breakup
      let pw = in.w.xyz - U0.t0.xyz; let tt = U0.t0.w * 20.0;
      let hx = dot(pw, U0.tx.xyz); let hy = pw.y - U0.tx.y * hx;
      let jq = vec3f((hx + tt * 7.0) * 0.34, hy * 0.55, tt * 0.25);
      let g1 = textureSampleLevel(NZ, SR, jq, 0.0);
      let g2 = textureSampleLevel(NZ, SR, jq * 2.3 + (g1.rga - 0.5) * 0.5, 0.0);
      let br = (g1.r - 0.5) * 2.3 + (g1.g - 0.5) * 1.2 + (g2.r - 0.5) * 1.4 + (g2.g - 0.5) * 0.7;
      let open = smoothstep(0.0, 0.4, age);
      let rk = y + ((g1.a - 0.5) * 1.2 + (g1.r - 0.5) * 0.8 + (g2.a - 0.5) * 0.8) * (0.35 + 0.8 * open);
      let pr = exp(-rk * rk * 3.0);
      let tk = 2.2 * max(pr * exp2(clamp(br, -0.7, 0.6) * (1.1 + 2.0 * open) * (1.35 - 0.55 * pr)) - 0.06 - 0.2 * open, 0.0);
      // fades along the jet and at its borders come after compression, so no blunt end shows
      tau = tk / (1.0 + tk * (0.7 + 0.8 * open) * U0.k7.w) * (1.0 - smoothstep(0.4, 1.0, abs(y))) * smoothstep(-0.1, 0.2, hy + br * 0.15) * (1.0 - smoothstep(0.45, 1.0, age + br * 0.2)) * smoothstep(0.0, 0.05, age) * (1.2 * (1.0 - exp(-in.uv.z * 0.5))) * smoothstep(0.0, 0.5, in.uv.z);
      l = saturate(0.6 + 0.4 * clamp(rk, -1.0, 1.0) * ld.y + 0.5 * br + 0.15 * ld.z);
    } else {
    let a = textureSampleLevel(NZ, SR, vec3f(fl * 0.35, y * 0.22 + sd, sd * 3.1), 0.0);
    let b = textureSampleLevel(NZ, SR, vec3f(fl * 0.9, y * 0.5 + a.a * 0.5, sd * 1.7), 0.0);
    let c2 = textureSampleLevel(NZ, SR, vec3f(fl * 2.1, y * 1.1 + b.a * 0.3, sd * 0.7), 0.0);
    // the jet core is torn into clumps that travel down it
    let tb = Y4.z;
    let e1 = textureSampleLevel(NZ, SR, vec3f(fl * 0.6 + a.a * 0.2, y * 0.4 + sd * 1.3, sd * 2.3 + age * 0.3), 0.0);
    let r = (y + ((a.a - 0.5) * 0.9 + (b.r - 0.5) * 0.4 + (e1.a - 0.5) * 0.8 * tb) * (0.15 + 0.3 * tb + age)) * (1.3 + 0.2 * tb);
    let st = (a.r - 0.5) * 1.5 + (b.g - 0.5) * 1.3 + (b.r - 0.5) * 1.0 + (c2.g - 0.5) * 0.8 + (c2.b - 0.45) * 0.6 + ((e1.r - 0.5) * 1.8 + (e1.g - 0.5) * 1.0) * tb;
    tau = in.uv.z * max(exp(-r * r * 2.4) * exp2(st * (0.8 + 1.0 * tb + 2.6 * age)) - 0.12 * age - 0.15 * tb * age, 0.0) * (1.0 - smoothstep(0.6, 1.0, abs(y)));
    l = saturate(0.62 + 0.55 * clamp(r, -1.0, 1.0) * ld.y + (0.25 + 0.15 * tb) * st + 0.15 * ld.z);
    }
    ao = 0.8 + 0.3 * in.w.w;
    thin = 1.0 - saturate(tau * 0.5);
  } else if (D.x < 0.0) {
    // jet core: a dense narrow stream that opens into rolling, streaked billows
    let u = in.uv.x; let y = in.uv.y; let fl = mix(D.z, D.w, u);
    let sd = G.w; let age = mix(X.x, X.y, u);
    let a = textureSampleLevel(NZ, SR, vec3f(fl * 0.35, y * 0.15 + sd, sd * 3.1), 0.0);
    if (Y4.z > 0.0) {
      // cylinder jets: open early into a soft, turbulent stream that stays joined along its length
      let g1 = textureSampleLevel(NZ, SR, vec3f(fl * 0.5, y * 0.35, 0.37), 0.0);
      let g2 = textureSampleLevel(NZ, SR, vec3f(fl * 1.1 + g1.a * 0.35, y * 0.7 + g1.r * 0.45, 0.71), 0.0);
      let br = (g1.r - 0.5) * 2.0 + (g1.g - 0.5) * 1.2 + (g2.r - 0.5) * 1.1 + (g2.g - 0.5) * 0.6 + (a.r - 0.5) * 0.6;
      let open = smoothstep(0.1 + 0.3 * Q.z, 0.55 + 0.3 * Q.z, age);
      let rk = y + ((g1.a - 0.5) * 1.2 + (g1.r - 0.5) * 0.8 + (g2.a - 0.5) * 0.5 + (a.a - 0.5) * 0.4) * (0.2 + 0.9 * open);
      let pr = exp(-rk * rk * mix(4.5, 3.0, open));
      let tk = in.uv.z * 1.5 * max(pr * exp2(clamp(br, -0.8, 0.7) * (1.3 + 1.8 * open) * (1.25 - 0.5 * pr)) - 0.08 - 0.2 * open, 0.0);
      tau = tk / (1.0 + tk * (0.3 - 0.15 * Q.z + 0.8 * open) * U0.k7.w) * (1.0 - smoothstep(0.4, 1.0, abs(y))) * (1.0 - smoothstep(0.35 + 0.3 * Q.z, 1.0, age + br * 0.2)) * smoothstep(0.0, 0.6, in.uv.z);
      l = saturate(0.55 + 0.3 * clamp(rk, -1.0, 1.0) * ld.y + 0.35 * br + 0.05 * (1.0 - age));
    } else {
    let r = (y + (a.a - 0.5) * 0.6 * (0.2 + age)) * 1.5;
    let b = textureSampleLevel(NZ, SR, vec3f(fl * 0.8, r * 0.3 + a.a * 0.3, sd * 1.7), 0.0);
    // fibres run along the stream
    let c2 = textureSampleLevel(NZ, SR, vec3f(fl * 0.12, r * 0.7 + b.a * 0.15, sd * 0.7), 0.0);
    let c3 = textureSampleLevel(NZ, SR, vec3f(fl * 0.25, r * 1.5 + b.r * 0.12, sd * 2.3), 0.0);
    let fibj = (c2.r - 0.5) * 1.5 + (c2.g - 0.5) * 0.8 + (c3.r - 0.5) * 1.0 + (c3.b - 0.45) * 0.6;
    let st = (a.r - 0.5) * 1.2 + (b.g - 0.5) * 1.3 + (b.r - 0.5) * 1.0;
    let prof = exp(-r * r * 2.2);
    tau = in.uv.z * max(prof * exp2(fibj * 1.5 + st * (0.5 + 2.0 * age)) - 0.03 - 0.15 * age, 0.0) * (1.0 - smoothstep(0.6, 1.0, abs(y)));
    let side = clamp(r, -1.0, 1.0) * ld.y;
    l = saturate(0.52 + 0.3 * side + 0.15 * st + 0.15 * fibj + 0.08 * (1.0 - age));
    }
    tau *= smoothstep(D.y - 0.1, D.y + 0.25, in.w.y + (a.r - 0.5) * 0.2);
    ao = 0.85 + 0.25 * in.w.w;
    thin = 1.0 - saturate(tau * 0.5);
  } else if (fract(Y4.w) > 0.1) {
    // strands: a bundle of long, wavering filaments drawn out along the flow, parting and thinning with age
    let x = in.uv.x; let y = in.uv.y; let sd = D.y; let age = D.z;
    let w0 = textureSampleLevel(NZ, SR, vec3f(x * 0.22 + sd * 3.1 + age * 0.1, y * 0.15 + sd * 1.7, sd * 5.3 + age * 0.15), 0.0);
    let yy = y + ((w0.a - 0.5) * 2.2 + (w0.r - 0.5) * 1.4) * (0.4 + 0.6 * age);
    let s1 = textureSampleLevel(NZ, SR, vec3f(x * 0.2 + sd * 7.7 - age * 0.12, yy * 0.5 + sd * 2.9, sd * 4.1 + age * 0.1), 0.0);
    let s2 = textureSampleLevel(NZ, SR, vec3f(x * 0.4 + sd * 1.3 - age * 0.2, yy * 1.3 + (s1.r - 0.5) * 0.4, sd * 9.1), 0.0);
    var acc = 0.0;
    for (var i = 0; i < 3; i++) {
      let fi = f32(i); let h1 = fract(sin(sd * 91.7 + fi * 12.9) * 437.5); let h2 = fract(sin(sd * 47.3 + fi * 7.1) * 271.3); let h3 = fract(h1 * 7.13 + h2 * 3.7);
      let c0 = (fi - 1.0) * 0.38 + (h1 - 0.5) * 0.3;
      let cy = c0 * (0.6 + 0.5 * age + 0.3 * x) + 0.16 * sin(x * (1.8 + 2.0 * h2) + h3 * 6.28 + age * 2.0);
      let xc = (h2 - 0.5) * 0.7; let xl = 0.45 + 0.45 * h3;
      let u = (x - xc) / xl;
      let along = saturate(1.0 - u * u);
      let th_ = (0.16 + 0.16 * h1) * (0.3 + 0.7 * along) * (1.0 + 0.5 * age);
      let dd = (yy - cy) / th_;
      acc += exp(-dd * dd) * along * along * (0.6 + 0.6 * h3);
    }
    let fil = (s1.r - 0.5) * 3.0 + (s2.r - 0.5) * 1.8 * D.w;
    let brk = smoothstep(-0.8 + 0.7 * age, 0.6 + 0.5 * age, fil);
    let edge = (1.0 - smoothstep(0.7, 1.0, abs(y))) * (1.0 - smoothstep(0.8, 1.0, abs(x)));
    // fine vapor drifting between the filaments
    let env = exp(-yy * yy * 4.0) * saturate(1.0 - x * x);
    let fine = env * smoothstep(0.42, 0.7, s2.r * 0.6 + s1.r * 0.4) * 0.35 * D.w;
    tau = in.uv.z * edge * (acc * (0.1 + 0.9 * brk) + fine);
    tau *= smoothstep(X.x - X.y * 0.3, X.x + X.y, in.w.y + (s1.r - 0.5) * X.y);
    let up = clamp(in.w.w * 1.5, -1.0, 1.0);
    if (cl) {
      tau *= smoothstep(0.002, 0.01, in.uv.z);
      l = pow(saturate(0.55 + 0.2 * up + 0.25 * fil), 1.6);
    } else {
      if (dk > 0.5 && U0.tx.w > 0.0) {
        let pw = in.w.xyz - U0.t0.xyz; let hx = dot(pw, U0.tx.xyz); let hy = pw.y - U0.tx.y * hx - U0.tz.w;
        tau *= mix(1.0, smoothstep(-0.5, 0.4, hy + (s1.r - 0.5) * 0.8), U0.tx.w);
      }
      tau *= G.y * smoothstep(0.01, 0.04, in.uv.z);
      l = saturate(0.5 + 0.12 * up + 0.12 * fil);
    }
    ao = 0.9 + 0.15 * up;
    thin = exp(-tau * 0.9);
  } else {
    let uv0 = vec2f(in.uv.x, in.uv.y * M.z) * 0.5 + 0.5;
    let nq = vec3f(uv0 * 0.9, D.x * 0.013) + select(vec3f(Q.z * 7.31, Q.z * 3.17, D.x * 0.004), vec3f(floor(D.x / 16.0) * 0.31, 0.0, D.x * 0.004), cl);
    let n1 = textureSampleLevel(NZ, SR, nq, 0.0);
    let uv = clamp(uv0 + (n1.ar - 0.5) * U0.k2.y, vec2f(0.0), vec2f(1.0));
    let i0 = i32(D.x) * 2; let i1 = i32(D.y) * 2;
    let A = mix(textureSampleLevel(AT, SM, uv, i0, G.w), textureSampleLevel(AT, SM, uv, i1, G.w), D.z);
    var t0 = A.a * A.a * 8.0; let traw = t0;
    if (t0 < 0.004) { discard; }
    let B = mix(textureSampleLevel(AT, SM, uv, i0 + 1, G.w), textureSampleLevel(AT, SM, uv, i1 + 1, G.w), D.z);
    let n2 = textureSampleLevel(NZ, SR, nq * 2.7 + (n1.rga - 0.5) * 0.3, 0.0);
    let fib = (n1.r - 0.5) * 1.2 + (n2.g - 0.5) * 0.9 + (n2.r - 0.5) * 0.7;
    // condensation threshold: thin parts evaporate first
    let e = D.w * U0.k2.x;
    // crest on the lit side, soft fringe on the lee and underside
    let lee = U0.k11.x * smoothstep(0.35, -0.6, dot(vec2f(in.uv.x, in.uv.y * M.z), ld.xy) * 1.2 + 0.5 * in.w.w);
    let wisp = step(64.0, D.x);
    let sc = mix(2.2, 1.0, wisp);
    var mac = 0.0;
    let fw = Q.x * U0.k4.x;
    if (Y4.z > 0.5) {
      // fibres drawn out along the track, shared by every parcel of the stream
      let m0 = textureSampleLevel(NZ, SR, in.f * vec3f(0.8, 0.35, 0.35), 0.0);
      let fq = in.f + (m0.arg - 0.5) * vec3f(0.2, 0.5, 0.5);
      let m1 = textureSampleLevel(NZ, SR, fq, 0.0);
      let m2 = textureSampleLevel(NZ, SR, fq * vec3f(1.7, 2.4, 2.4) + (m1.rga - 0.5) * 0.25, 0.0);
      fibd = ((m1.r - 0.5) * 1.7 + (m1.g - 0.5) * 0.6 + (m2.r - 0.5) * 1.0 + (m2.b - 0.45) * 0.5 + (m0.r - 0.5) * 0.8) * Q.x * U0.k5.x;
    } else if (fw > 0.01) {
      // one field shared by every parcel, so overlapping sprites thin and part together
      let m1 = textureSampleLevel(NZ, SR, in.f, 0.0);
      let m2 = textureSampleLevel(NZ, SR, in.f * 2.3 + (m1.rga - 0.5) * 0.4, 0.0);
      mac = ((m1.r - 0.5) * 1.8 + (m1.g - 0.5) * 0.8 + (m2.r - 0.5) * 0.8 + (m2.g - 0.5) * 0.5) * fw;
    }
    if (!cl) {
    let th = max(e * sc * (0.6 + fib) - min(mac, 0.0) * sc * 0.5, 0.0);
    let c0 = t0 * max(0.0, 1.0 + fib * U0.k2.z * (0.5 + e) * (1.0 - 0.6 * wisp) + mac * 0.8);
    // soft threshold: edges feather out instead of cutting
    let th2 = th * (1.0 + 0.8 * lee) + 0.25 * lee;
    t0 = c0 * c0 / (c0 + th2 * 1.5 + 1e-4) * (1.0 + e * 0.5);
    t0 = mix(t0, max(c0 - th, 0.0) * (1.0 + e * 0.8), max(0.35 + 0.25 * U0.k11.x - 0.6 * lee, 0.0));
    tau = t0 * in.uv.z;
    // compress the core and lift the fringe so light passes through the body
    let tc = max(tau, 0.0);
    tau = mix(tc, (tc * 1.3 + 0.12 * sqrt(tc)) / (1.0 + tc * 1.1), max(Q.y, lee));
    // passages open through the body after compression, so they survive in thick cores
    tau *= exp2(clamp(mac, -0.8, 0.6) * U0.k3.w);
    tau *= exp2(clamp(fibd, -1.2, 0.8) * 1.6);
    if (dk > 0.5 && U0.tx.w > 0.0) {
      // the stream stays above the deck; its underside fades out unevenly before the timbers
      let pw = in.w.xyz - U0.t0.xyz;
      let hx = dot(pw, U0.tx.xyz); let hy = pw.y - U0.tx.y * hx - U0.tz.w;
      if (hy < 1.6) {
        let b1 = textureSampleLevel(NZ, SR, vec3f((hx + U0.t0.w * 100.0) * 0.12, hy * 0.15, dot(pw, U0.tz.xyz) * 0.1), 0.0);
        let bn = (b1.r - 0.5) * 1.8 + (b1.g - 0.5) * 0.8 + (n1.r - 0.5) * 1.0 + (n2.g - 0.5) * 0.5;
        tau *= mix(1.0, smoothstep(-0.7, 0.35, hy + clamp(bn, -0.5, 0.8) * 0.7), U0.tx.w);
      }
    }
    // the last of a parcel's life fades after compression, so it never cuts off
    tau *= G.y * smoothstep(0.01, 0.04, in.uv.z);
    }
    let w3 = ld * ld;
    l = w3.x * select(A.g, A.r, ld.x > 0.0) + w3.y * select(B.r, A.b, ld.y > 0.0) + w3.z * select(B.b, B.g, ld.z > 0.0);
    if (cl) {
      core = traw;
      let cn = max(traw * (1.0 + fib * 0.35 * (0.5 + e) * (1.0 - 0.7 * wisp)), 0.0); let tn = e * mix(2.2, 0.8, wisp) * (0.6 + fib);
      tau = mix(max(cn - tn, 0.0), cn * cn / (cn + tn * 1.6 + 0.4), lee) * (1.0 + e * 0.8) * in.uv.z;
      l = pow(max(l, 0.0), U0.k9.z);
      // feathered rim, widest on the leading side, so a fast front never sweeps across as a hard edge
      if (Q.w > 0.0) { let fr = length(vec2f(in.uv.x * select(0.7, 1.35, in.uv.x > 0.0), in.uv.y)) + (n1.r - 0.5) * 0.5 + (n2.g - 0.5) * 0.3; tau *= mix(1.0, 1.0 - smoothstep(0.2, 1.0, fr), Q.w); }
      if (Y4.z > 0.0) {
        // wisps shared by every parcel over the wheels, drifting back with the stream
        let cw = U0.cam.xyz - U0.t0.xyz; let pw = in.w.xyz - U0.t0.xyz;
        let cz = dot(cw, U0.tz.xyz); let pz = dot(pw, U0.tz.xyz);
        let zp = sign(cz) * 0.9; let dzc = pz - cz;
        let uu = clamp((zp - cz) / select(dzc, 1e-3, abs(dzc) < 1e-3), 0.0, 4.0);
        let h = cw + (pw - cw) * uu;
        let hx = dot(h, U0.tx.xyz); let hy = h.y - U0.tx.y * hx;
        let tt = U0.t0.w * 20.0;
        let wq = vec3f((hx + tt * 7.0) * U0.k10.y, hy * U0.k10.y * 1.5 - tt * 0.08, tt * 0.12);
        let w1 = textureSampleLevel(NZ, SR, wq, 0.0);
        let w2 = textureSampleLevel(NZ, SR, wq * vec3f(1.8, 2.4, 2.0) + (w1.rga - 0.5) * 0.3, 0.0);
        let wn = (w1.r - 0.5) * 1.8 + (w1.g - 0.5) * 0.8 + (w2.r - 0.5) * 1.0 + (w2.g - 0.5) * 0.5;
        let over = smoothstep(0.15, 0.75, hy + wn * 0.2) * smoothstep(U0.gd.y + 0.3, U0.gd.y - 1.2, hx) * smoothstep(1.5, 3.0, abs(cz));
        let vw = Y4.z * over;
        tau *= exp2(clamp(wn, -1.0, 0.7) * U0.k10.x * 1.6 * vw);
        tau = mix(tau, tau * 1.15 / (1.0 + tau * 0.35), vw);
        l = max(l * (1.0 + (wn * 0.35 + fib * 0.3) * U0.k10.z * Y4.z), 0.0);
      }
    } else { l = pow(saturate(l + mac * 0.06), mix(U0.k1.x, U0.k6.x, dk)); }
    ao = mix(1.0, (A.b * 0.5 + (A.r + A.g + B.g) * 0.17) * 1.6, select(U0.k3.x, 0.55, cl)) * (1.0 + 0.2 * in.w.w);
    thin = exp(-tau * 0.9);
    if (cl && Q.y > 0.0) {
      // the lower edge rolls and fades unevenly with the moving steam, so it never cuts straight along the rail
      let bh = (in.w.y - X.x) / X.y;
      var bn = (0.5 - n1.g) * 1.4 + (n1.r - 0.5) * 1.6 + (n2.r - 0.5) * 1.0 + (n1.a - 0.5) * 0.8;
      if (bh < 2.8) {
        let bw = in.w.xyz - U0.t0.xyz;
        let b1 = textureSampleLevel(NZ, SR, vec3f((dot(bw, U0.tx.xyz) + U0.t0.w * 120.0) * 0.3, bw.y * 0.3, dot(bw, U0.tz.xyz) * 0.3), 0.0);
        bn += (0.5 - b1.g) * 2.2 + (b1.r - 0.5) * 2.2;
        tau *= smoothstep(-0.5, 1.1, bh + (1.0 - Q.y) * 0.8 - U0.k10.w * clamp(0.45 + 1.4 * bn, -0.2, 1.3));
      }
      // each parcel also closes underneath in its own rounded lobes
      let dn = -in.w.w + (n1.g - 0.5) * 0.9 + (n2.r - 0.5) * 0.6;
      tau *= 1.0 - Q.y * smoothstep(0.2, 0.95, dn + 0.3 * abs(in.uv.x));
    } else {
      tau *= smoothstep(X.x - X.y * 0.3, X.x + X.y, in.w.y + (n1.a - 0.5) * X.y);
    }
  }
  tau *= vis0;
  if (Y4.y > 0.0 && U0.gd.w > 0.0) {
    // light guard: only dense cores before the front drivers thin, with a wide irregular falloff
    let cw = U0.cam.xyz - U0.t0.xyz; let pw = in.w.xyz - U0.t0.xyz;
    let cz = dot(cw, U0.tz.xyz); let pz = dot(pw, U0.tz.xyz);
    let sd = sign(cz); let zp = sd * 0.9; let dzc = pz - cz;
    if (abs(dzc) > 0.05 && (zp - cz) / dzc > 0.0) {
      let h = cw + (pw - cw) * ((zp - cz) / dzc);
      let hx = dot(h, U0.tx.xyz); let hy = h.y - U0.tx.y * hx;
      let nzg = (textureSampleLevel(NZ, SR, vec3f(hx * 0.07 + U0.t0.w * 2.0, hy * 0.1, U0.t0.w * 1.5), 0.0).rga - 0.5) * U0.k8.y;
      let mid = mix(U0.gd.x, U0.gd.y, U0.gd.z);
      let q2 = vec2f((hx - mid) / 2.8, (hy - 0.85) / 1.15) + nzg.xy * 0.6;
      let inside = exp(-dot(q2, q2) * 1.2) * smoothstep(1.5, 3.0, abs(cz));
      tau *= 1.0 - U0.k8.x * inside * Y4.y * U0.gd.w * smoothstep(U0.k8.z, U0.k8.w, core + nzg.z * 0.5);
    }
  }
  tau = max(tau, 0.0);
  if (tau < 0.003) { discard; }
  // stored at half depth; the composite restores and compresses the total
  let al = 1.0 - exp(-tau * 0.5);
  var col: vec3f;
  if (cl) {
    let vis = in.li.w;
    let vs2 = select(0.0, Y4.z * U0.k10.z, D.x >= 0.0 && Y4.w < 1.1);
    let direct = (l * (1.0 + 0.2 * vs2) * vis + 0.05 * vis * (0.5 + 0.5 * l)) * (1.0 - 0.6 * vs2 * (0.5 - 0.5 * clamp(in.w.w * 1.6, -1.0, 1.0)));
    ao *= 1.0 - 0.4 * vs2 * (1.0 - saturate(l * 2.0));
    let glow = in.am.w * (0.1 + 0.9 * thin) * (0.3 + 0.7 * l) * mix(0.3, 1.0, vis);
    col = in.li.rgb * (direct + glow) + in.am.rgb * ao * mix(vec3f(0.9, 0.97, 1.1), vec3f(1.0), saturate(vis));
    col = col / (1.0 + col / 4.0);
  } else {
  let lg = textureSampleLevel(LG, SM, in.g, 0.0).rg;
  let vis = clamp(mix(1.0, lg.r, G.x) * in.li.w, 0.0, 1.4);
  let occ = mix(1.0, lg.g, G.x * 0.5 + 0.5 * ga);
  // remap the light between a cool shaded tone and a lit tone
  var f = saturate((l * vis + U0.k1.w + Q.w * thin + U0.k11.y * thin * vis * vis) * U0.k4.z);
  f = mix(f, saturate((l * vis + U0.k6.z + Q.w * thin + U0.k11.y * thin * vis * vis) * U0.k6.y + fibd * U0.k5.w + U0.k6.w * thin), dk);
  let glow = in.am.w * (0.2 + 0.8 * thin) * (0.4 + 0.6 * l) * mix(0.4, 1.0, vis);
  let cool = mix(vec3f(1.0), vec3f(0.84, 0.95, 1.16), U0.k3.z);
  let shadeC = (in.am.rgb * ao * occ + in.li.rgb * mix(U0.k4.w, U0.k7.y, dk) * ao * occ) * cool;
  col = mix(shadeC, in.li.rgb + in.am.rgb * 0.5, f) + in.li.rgb * glow;
  col = col / (1.0 + col / U0.k0.w);
  }
  col = col * textureLoad(FG, vec3u(1u, 0u, 0u), 0).rgb + textureLoad(FG, vec3u(0u), 0).rgb;
  let a2 = 1.0 - exp(-select(min(tau, 1.2), tau, cl));
  return MO(vec4f(min(col * al, vec3f(60.0)), al), vec4f(M.xy * a2, a2 / clamp(z, 0.25, 20000.0), a2));
}`;

//
//
const COMP = /*wgsl*/ `
struct C { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h0: vec4f, h1: vec4f, h2: vec4f, s0: vec4f, s1: vec4f, s2: vec4f, s3: vec4f, x0: vec4f, x1: vec4f };
@group(0) @binding(4) var NZ: texture_3d<f32>;
@group(0) @binding(5) var SR: sampler;
// x: share of optical depth kept, y: shading, z: weight. Strands drawn out along the flow and carried with it.
fn strands(uv: vec2f, tau: f32) -> vec3f {
  if (K.s0.x <= 0.0) { return vec3f(1.0, 1.0, 0.0); }
  let q = vec3f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0);
  let hw = dot(K.h2.xyz, q);
  if (hw <= 1e-5) { return vec3f(1.0, 1.0, 0.0); }
  let p = vec2f(dot(K.h0.xyz, q), dot(K.h1.xyz, q)) / hw;
  let back = K.h0.w - p.x;
  let w = K.s0.x * smoothstep(K.s0.y, K.s0.z, back) * (1.0 - smoothstep(K.h1.w, K.h2.w, p.y));
  if (w <= 0.001) { return vec3f(1.0, 1.0, 0.0); }
  let fx = p.x + K.s0.w;
  let sc = K.s1.xy;
  // broad warp bends the strands; slower evolution keeps them from boiling
  let w0 = textureSampleLevel(NZ, SR, vec3f(fx * sc.x * 1.6, p.y * sc.y * 0.4, K.s1.z), 0.0);
  let wp = vec2f(fx, p.y) + vec2f((w0.r - 0.5) * 2.0, (w0.a - 0.5) * 2.8 + (w0.g - 0.5) * 1.2) * K.s3.x;
  let s1 = textureSampleLevel(NZ, SR, vec3f(wp.x * sc.x * 1.3, wp.y * sc.y * 1.8, K.s1.z + 0.37), 0.0);
  let s2 = textureSampleLevel(NZ, SR, vec3f((wp.x + K.s3.y) * sc.x * 2.4, wp.y * sc.y * 3.6 + (s1.r - 0.5) * 0.2, K.s1.z * 1.3 + 0.71), 0.0);
  let g0 = textureSampleLevel(NZ, SR, vec3f(wp.x * sc.x * 4.0 + 0.3, wp.y * sc.y * 0.9, K.s1.z * 0.7 + 0.13), 0.0);
  // bands across the flow, of uneven spacing and strength, each fading in and out on its own
  let ph = wp.y * K.s3.z + (s1.a - 0.5) * 5.5 + (g0.a - 0.5) * 2.5;
  let band = sin(ph) * (0.55 + (g0.g - 0.5) * 1.1) + sin(ph * 1.67 + 1.3 + (w0.r - 0.5) * 6.0) * (0.45 + (s1.g - 0.5) * 1.1) + sin(ph * 0.57 + 4.0 + (g0.r - 0.5) * 3.0) * 0.28;
  var fib = band * 0.85 + (s1.r - 0.5) * 2.1 + (s2.r - 0.5) * 1.9 * K.s1.w;
  if (K.x0.x > 0.0) {
    // curling eddies, drawn out only gently along the flow
    let cq = vec3f(fx * K.x0.y * K.x0.w, p.y * K.x0.y, K.s1.z * 1.5 + 0.21);
    let e0 = textureSampleLevel(NZ, SR, cq * 0.6, 0.0);
    let e1 = textureSampleLevel(NZ, SR, cq + (e0.arg - 0.5) * 0.5, 0.0);
    let e2 = textureSampleLevel(NZ, SR, cq * 2.2 + (e1.rga - 0.5) * 0.45 + 0.4, 0.0);
    let ed = (e1.r - 0.5) * 2.6 + (e1.g - 0.5) * 1.6 + (e2.r - 0.5) * 1.5 + (e2.g - 0.5) * 0.9 + band * K.x0.z;
    fib = mix(fib, ed, K.x0.x);
  }
  let gap = (g0.r - 0.5) * 2.4 + sin(fx * sc.x * 34.0 + (g0.a - 0.5) * 7.0 + wp.y * K.s3.z * 0.3) * 0.4;
  // thin rims and older steam give way first; dense remnants hold on
  let age = smoothstep(K.s0.y, K.s0.z * 2.5, back);
  let rem = smoothstep(0.68, 0.85, g0.b) * 0.5;
  let v = fib + gap * (0.4 + 0.6 * age) + rem + (saturate(tau / 4.0) - 0.5) * 0.3 - K.s2.z - 0.2 * age;
  let keep = smoothstep(-0.7, 0.6, v);
  let m = mix(K.s2.y, K.s2.x, keep);
  // fine drifting vapor in the gaps
  let haze = smoothstep(0.5, 0.75, s2.g) * 0.3 * K.s1.w * (1.0 - keep);
  let sh = 1.0 + K.s2.w * clamp(fib * 0.65 + gap * 0.3 + (s2.r - 0.5) * 1.5, -0.8, 0.6);
  return vec3f(mix(1.0, m + haze, w), mix(1.0, sh, w), w);
}
@group(0) @binding(0) var LO: texture_2d<f32>;
@group(0) @binding(1) var SM: sampler;
@group(0) @binding(2) var<uniform> K: C;
@group(0) @binding(3) var DP: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
fn th(uv: vec2f) -> f32 { return min(-log(max(1.0 - textureSampleLevel(LO, SM, uv, 0.0).a, 0.004)) * 2.0, 5.0); }
fn ease(c: vec3f) -> vec3f { let l = dot(c, vec3f(0.3, 0.6, 0.1)); let o = max(l - K.x1.x, 0.0); return c * (l - o + o / (1.0 + o * K.x1.y)) / max(l, 1e-4); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let full = vec2f(textureDimensions(DP));
  let uv = fc.xy / full;
  var s: vec4f;
  if (K.d.w > 1.5) {
    // drawn at reduced size: bring it up along the edges of the scene so steam stays behind thin spokes
    let mx = vec2i(full) - 1; let hs = vec2i(textureDimensions(LO)) - 1; let sc = i32(K.d.w);
    let d0 = textureLoad(DP, vec2i(fc.xy), 0);
    let q = fc.xy / K.d.w - 0.5; let b = vec2i(floor(q)); let f = fract(q);
    var acc = vec4f(0.0); var ws = 0.0;
    for (var k = 0; k < 4; k++) {
      let o = vec2i(k & 1, k >> 1); let c = clamp(b + o, vec2i(0), hs);
      let sd = textureLoad(DP, min(c * sc + sc / 2, mx), 0);
      let bw = mix(1.0 - f, f, vec2f(o)); let rel = abs(sd - d0) / max(max(sd, d0), 1e-7);
      let w = (bw.x * bw.y + 0.01) / (0.005 + rel * rel * 20.0);
      acc += textureLoad(LO, c, 0) * w; ws += w;
    }
    s = acc / ws;
  } else { s = textureLoad(LO, vec2i(fc.xy), 0); }
  if (s.a < 0.0005) { discard; }
  let tau = -log(max(1.0 - s.a, 0.004)) * 2.0;
  let ST = strands(uv, tau);
  var col = s.rgb / s.a; let col0 = col;
  var a0 = 1.0 - exp(-tau); var c0 = col0;
  if (K.d.z > 0.001) {
    // around the slip: thick cores over the wheels are compressed so the spokes show through
    let ax = K.e.zw - K.e.xy; let L2 = max(dot(ax, ax), 1e-6);
    let rel0 = uv - K.e.xy; let s = dot(rel0, ax) / L2;
    let upv = K.f.xy; let hgt = dot(rel0 - ax * s, upv) / max(dot(upv, upv), 1e-6);
    let over = K.f.z * smoothstep(0.05, 0.4, hgt) * smoothstep(1.05, 0.8, s) * smoothstep(-0.6, -0.1, s);
    var m = 0.0; var lm = vec2f(0.0);
    for (var i = 0; i < 6; i++) {
      let an = f32(i) * 2.4; let rr = select(1.0, 0.5, (i & 1) == 1);
      let q = textureSampleLevel(LO, SM, uv + vec2f(cos(an), sin(an)) * K.d.xy * rr * 1.5, 0.0);
      m += min(-log(max(1.0 - q.a, 0.004)) * 2.0, 6.0);
      lm += vec2f(dot(q.rgb, vec3f(0.3, 0.6, 0.1)), q.a);
    }
    m = max(m / 6.0, 0.05);
    let cap = mix(K.g.y, K.g.x, over);
    let g = cap * (1.0 - exp(-m / cap)) / m;
    let t2 = min(mix(cap * (1.0 - exp(-tau / cap)), tau * g, K.g.z), cap * 1.4);
    let t3 = mix(t2, K.s3.w * (1.0 - exp(-t2 / max(K.s3.w, 0.1))), ST.z);
    a0 = 1.0 - exp(-t3 * ST.x);
    let l0 = dot(col0, vec3f(0.3, 0.6, 0.1));
    let lc = clamp(pow(max(l0, 0.05) / max(lm.x / max(lm.y, 0.002), 0.05), K.g.w), 0.7, 1.35);
    c0 = col0 * lc * ST.y * (1.0 + K.f.w * saturate(1.0 - t2 / max(tau, 1e-3)) * 2.0);
    if (K.x1.z > 0.0) {
      // broad form over the wheels: lit from above, shaded beneath
      let dd = K.b.xy * 2.2;
      let u1 = (th(uv + dd) + th(uv + dd * 2.5)) * 0.5; let d1 = (th(uv - dd) + th(uv - dd * 2.5)) * 0.5;
      let rl = (d1 - u1) / (d1 + u1 + 0.5);
      c0 *= max(0.5, 1.0 + K.x1.z * rl * smoothstep(0.05, 0.6, tau));
    }
    c0 = ease(c0);
    if (K.d.z > 0.999) { return vec4f(min(c0 * a0, vec3f(60.0)), a0); }
  }
  let d = K.b.xy * K.b.z;
  let n = vec2f(-d.y, d.x);
  var up = 0.0; var dn = 0.0;
  for (var i = 1; i <= 3; i++) {
    let k = f32(i) * f32(i) * 0.42;
    up += th(uv + d * k) + 0.5 * (th(uv + d * k + n * k * 0.6) + th(uv + d * k - n * k * 0.6));
    dn += th(uv - d * k) + 0.5 * (th(uv - d * k + n * k * 0.6) + th(uv - d * k - n * k * 0.6));
  }
  up /= 6.0; dn /= 6.0;
  let rel = (dn - up) / (dn + up + 0.6);
  let body = smoothstep(0.1, 1.0, tau);
  let sh = max(0.3, 1.0 + K.b.w * rel * body - K.c.z * saturate(up / 3.0) * body);
  col = col * sh * mix(vec3f(1.0), vec3f(0.9, 0.97, 1.1), saturate(-rel * 2.0) * K.b.w);
  let lum = dot(col, vec3f(0.3, 0.6, 0.1));
  var lc = 1.0;
  if (K.c.w > 0.001) {
    // inner contrast: lift each fold away from the mean of its neighbourhood
    var acc = vec2f(0.0);
    for (var i = 0; i < 8; i++) {
      let an = f32(i) * 2.4; let rr = select(1.0, 0.5, (i & 1) == 1);
      let q = textureSampleLevel(LO, SM, uv + vec2f(cos(an), sin(an)) * K.d.xy * rr, 0.0);
      acc += vec2f(dot(q.rgb, vec3f(0.3, 0.6, 0.1)), q.a);
    }
    let l0 = dot(s.rgb / s.a, vec3f(0.3, 0.6, 0.1));
    let lm = acc.x / max(acc.y, 0.002);
    lc = clamp(pow(max(l0, 0.05) / max(lm, 0.05), K.c.w), 0.6, 1.6);
  }
  col *= lc * pow(max(lum, 0.05) / 1.0, K.c.x - 1.0) * K.c.y;
  // compress against the local mean so inner variation survives
  let t1 = tau * K.a.y;
  let mean = max((up + dn) * 0.5 * K.a.y, 0.05);
  let g = K.a.x * (1.0 - exp(-mean / K.a.x)) / mean;
  let t2 = min(mix(K.a.x * (1.0 - exp(-t1 / K.a.x)), t1 * g, K.a.z), K.a.x * 1.3);
  let al = mix(1.0 - exp(-t2 * ST.x), a0, K.d.z);
  col *= ST.y;
  // light that would have been held in the core is carried through the thinner body
  col *= 1.0 + K.a.w * saturate(1.0 - t2 / max(t1, 1e-3)) * 2.0;
  col = mix(ease(col), c0, K.d.z);
  return vec4f(min(col * al, vec3f(60.0)), al);
}`;

export function flipTexture(d, raw) {
  const NL = NT * NF * 2,
    M = AN * AN * NL,
    mips = 5;
  const tex = d.createTexture({
    size: [AN, AN, NL],
    mipLevelCount: mips,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  let px = new Uint8Array(M * 4);
  for (let c = 0; c < 4; c++) {
    let v = 0;
    const o = c * M;
    for (let i = 0; i < M; i++) {
      v = ((i % AN ? v : 0) + raw[o + i]) & 255;
      px[i * 4 + c] = v;
    }
  }
  for (let l = 0, n = AN; l < mips; l++, n >>= 1) {
    d.queue.writeTexture({ texture: tex, mipLevel: l }, px, { bytesPerRow: n * 4, rowsPerImage: n }, [n, n, NL]);
    if (l === mips - 1) break;
    const h = n >> 1,
      nx = new Uint8Array(h * h * NL * 4),
      row = n * 4;
    for (let y = 0, k = 0; y < h * NL; y++)
      for (let x = 0; x < h; x++) {
        const i = (y * 2 * n + x * 2) * 4;
        for (let c = 0; c < 4; c++)
          nx[k++] = (px[i + c] + px[i + 4 + c] + px[i + row + c] + px[i + row + 4 + c] + 2) >> 2;
      }
    px = nx;
  }
  return tex;
}

async function __blwpDec(b) {
  if (!b || b.byteLength < 16 || new DataView(b).getUint32(0, true) !== 0x50574c42) return b;
  const dv = new DataView(b),
    la = dv.getUint32(4, true),
    l2 = dv.getUint32(8, true),
    lb = dv.getUint32(12, true),
    W = 16 * AN,
    H = 8 * AN;
  const rd = async (o, l) => {
    const u = new Uint8Array(b, o, l),
      ty = u[4] === 0x66 && u[5] === 0x74 ? 'image/avif' : 'image/webp';
    const im = await createImageBitmap(new Blob([u], { type: ty }), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
    const g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0);
    im.close();
    return new Uint8Array(g.getImageData(0, 0, W, H).data.buffer);
  };
  const [Ar, Aa, Br] = await Promise.all([rd(16, la), rd(16 + la, l2), rd(16 + la + l2, lb)]);
  for (let i = 3; i < Ar.length; i += 4) Ar[i] = Aa[i - 3];
  return { __blwp: [new Int32Array(Ar.buffer), new Int32Array(Br.buffer)] };
}
function __blwpTex(d, [A, B]) {
  const NL = NT * NF * 2,
    mips = 5,
    W = 16 * AN,
    M = 0x00ff00ff,
    R = 0x00020002;
  const tex = d.createTexture({
    size: [AN, AN, NL],
    mipLevelCount: mips,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const lv = [];
  for (let l = 0, n = AN; l < mips; l++, n >>= 1) lv.push(new Int32Array(n * n * 16));
  const O = lv[0];
  for (let z = 0; z < NL; z += 16) {
    for (let u = 0; u < 16; u++) {
      const k = (z + u) >> 1,
        S = (z + u) & 1 ? B : A,
        tx = (k & 15) * AN,
        ty = (k >> 4) * AN;
      for (let y = 0; y < AN; y++) O.set(S.subarray((ty + y) * W + tx, (ty + y) * W + tx + AN), (u * AN + y) * AN);
    }
    for (let l = 0, n = AN; l < mips; l++, n >>= 1) {
      d.queue.writeTexture(
        { texture: tex, mipLevel: l, origin: [0, 0, z] },
        new Uint8Array(lv[l].buffer),
        { bytesPerRow: n * 4, rowsPerImage: n },
        [n, n, 16],
      );
      if (l < mips - 1) {
        const I = lv[l],
          Q = lv[l + 1];
        for (let j = 0, o = 0, p = 0; j < (n >> 1) * 16; j++, p += n)
          for (const e = p + n; p < e; p += 2) {
            const a = I[p],
              b = I[p + 1],
              c = I[p + n],
              f = I[p + n + 1];
            Q[o++] =
              ((((a & M) + (b & M) + (c & M) + (f & M) + R) >>> 2) & M) |
              (((((a >>> 8) & M) + ((b >>> 8) & M) + ((c >>> 8) & M) + ((f >>> 8) & M) + R) << 6) & 0xff00ff00);
          }
      }
    }
  }
  return tex;
}
export async function makeBreathRenderer(ctx) {
  const d = ctx.device,
    BU = GPUBufferUsage,
    TU = GPUTextureUsage;
  const asset = Promise.resolve(ctx.loadAsset('fx-billow-breath.bin', true))
    .then(__blwpDec)
    .catch(() => null);
  const md = await ctx.shader(DRAW, 'fx-billow');
  const T = {
    u: { buffer: {} },
    r: { buffer: { type: 'read-only-storage' } },
    a: { texture: { viewDimension: '2d-array' } },
    s: { sampler: {} },
    d: { texture: { sampleType: 'depth' } },
    3: { texture: { viewDimension: '3d' } },
  };
  const lD = d.createBindGroupLayout({
    entries: [...'urasd3s3333'].map((s, binding) => ({ binding, visibility: 3, ...T[s] })),
  });
  const bl = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    tg1 = { format: 'rgba16float', blend: { color: bl, alpha: bl } };
  const pD = await d.createRenderPipelineAsync({
    label: 'fx-billow',
    layout: d.createPipelineLayout({ bindGroupLayouts: [lD] }),
    vertex: { module: md, entryPoint: 'vs' },
    fragment: { module: md, entryPoint: 'fs', targets: [tg1, tg1] },
  });
  const mc = await ctx.shader(COMP, 'fx-billow-comp');
  const lC = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, texture: {} },
      { binding: 1, visibility: 2, sampler: {} },
      { binding: 2, visibility: 2, buffer: {} },
      { binding: 3, visibility: 2, texture: { sampleType: 'depth' } },
      { binding: 4, visibility: 2, texture: { viewDimension: '3d' } },
      { binding: 5, visibility: 2, sampler: {} },
    ],
  });
  const pC = await d.createRenderPipelineAsync({
    label: 'fx-billow-comp',
    layout: d.createPipelineLayout({ bindGroupLayouts: [lC] }),
    vertex: { module: mc, entryPoint: 'vs' },
    fragment: {
      module: mc,
      entryPoint: 'fs',
      targets: [{ format: 'rgba16float', blend: { color: bl, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }],
    },
  });
  const raw = await asset;
  return (W, steam, noise, share, atlas) => {
    if (!atlas) {
      if (!raw) return null;
      if (raw.__blwp) {
        atlas = __blwpTex(d, raw.__blwp);
      } else {
        if (raw.byteLength !== AN * AN * NT * NF * 8) return null;
        atlas = flipTexture(d, new Uint8Array(raw.buffer || raw, raw.byteOffset || 0, raw.byteLength));
      }
    }
    const sr = d.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        addressModeW: 'repeat',
      }),
      smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    const res = [atlas],
      own = (x) => (res.push(x), x),
      buf = (size, usage = BU.UNIFORM) => own(d.createBuffer({ size, usage: usage | BU.COPY_DST }));
    const U = new Float32Array(116),
      data = new Float32Array(CAP * ST),
      tmp = new Float32Array(CAP * ST),
      key = new Float32Array(CAP),
      ord = new Uint16Array(CAP),
      DU = new Float32Array(108);
    const GN = 48,
      grid = new Float32Array(GN * GN),
      gl = new Float32Array(CAP * 3),
      gidx = new Uint16Array(CAP),
      PM = new Float32Array(CAP);
    const P = new Float32Array(CAP * 6); //
    const uB = buf(U.byteLength),
      sB = buf(data.byteLength, BU.STORAGE),
      kB = buf(256),
      aB = buf(16),
      gS = buf(432),
      gA = buf(432);
    const t3 = (size, format = 'rgba16float', usage = TU.STORAGE_BINDING) =>
      own(d.createTexture({ size, dimension: '3d', format, usage: usage | TU.TEXTURE_BINDING }));
    const one = t3([1, 1, 1], 'rgba16float', TU.COPY_DST);
    d.queue.writeTexture({ texture: one }, new Uint16Array([0, 0x3c00, 0, 0]), { bytesPerRow: 8 }, [1, 1, 1]);
    const [v1, vS, vA, vF] = [one, t3(PD), t3(PD), t3([2, 1, 1])].map((x) => x.createView());
    const bS = share.gL(gS, v1, vS),
      bA = share.gL(gA, v1, vA),
      bF = share.gL(gS, v1, vF);
    const bind = [
      { buffer: uB },
      { buffer: sB },
      atlas.createView({ dimension: '2d-array' }),
      smp,
      null,
      noise.createView(),
      sr,
      vS,
      vA,
      vF,
      null,
    ];
    const lgT = t3([GX, GY, GZ], 'rg8unorm', TU.COPY_DST);
    bind[10] = lgT.createView();
    const den = new Float32Array(NC),
      occ = new Float32Array(NC),
      lgO = new Uint8Array(NC * 2);
    const sun = norm(Array.from(ctx.layout.SUN_DIR || [0, 1, 0])),
      sunE = Array.from(ctx.sunE || [3, 2.5, 2]);
    const tgs = new Map();
    let sim = makeFlow(ctx, W, steam),
      n = 0,
      Tg = null,
      rect,
      cold = true,
      scale = 1,
      over = false;
    const R = {
      get sim() {
        return sim;
      },
      get target() {
        return Tg?.t[0];
      },
      get count() {
        return n;
      },
      get active() {
        return n > 0 || cold;
      },
      get over() {
        return over;
      },
      idle() {
        n = 0;
      },
      rebuild() {
        sim = makeFlow(ctx, W, steam);
      },
      update(t, fr) {
        n = 0;
        const gain = ctx.param('fx.steam', 1);
        if (gain <= 0) return;
        let J = LOOK;
        const m = fr.viewProj,
          pm = fr.prevViewProj || m,
          cam = fr.camPos,
          dt = fr.dt ?? 1 / 60;
        const sy = Math.hypot(m[1], m[5], m[9]),
          sx = Math.hypot(m[0], m[4], m[8]),
          pxa = 2 / sy / fr.height;
        let x0 = 9,
          y0 = 9,
          x1 = -9,
          y1 = -9;
        const pr = (M, i, x, y, z) => M[i] * x + M[i + 4] * y + M[i + 8] * z + M[i + 12];
        const quad = (p, e, vel) => {
          if (n >= CAP) return -1;
          const w = pr(m, 3, p[0], p[1], p[2]);
          if (w < -e) return -1;
          const ww = Math.max(w, 0.3),
            x = pr(m, 0, p[0], p[1], p[2]) / ww,
            y = pr(m, 1, p[0], p[1], p[2]) / ww,
            ex = (e * sx) / ww,
            ey = (e * sy) / ww;
          if (x - ex > 1 || x + ex < -1 || y - ey > 1 || y + ey < -1) return -1;
          if (w < e) {
            x0 = y0 = -1;
            x1 = y1 = 1;
          } else {
            x0 = Math.min(x0, x - ex);
            x1 = Math.max(x1, x + ex);
            y0 = Math.min(y0, y - ey);
            y1 = Math.max(y1, y + ey);
          }
          const o = n * ST,
            bx = p[0] - vel[0] * dt,
            by = p[1] - vel[1] * dt,
            bz = p[2] - vel[2] * dt,
            wb = Math.max(0.3, pr(pm, 3, bx, by, bz));
          tmp[o + 20] = clamp((x - pr(pm, 0, bx, by, bz) / wb) * 0.5, -0.5, 0.5);
          tmp[o + 21] = clamp((y - pr(pm, 1, bx, by, bz) / wb) * -0.5, -0.5, 0.5);
          key[n] = w;
          ord[n] = n;
          n++;
          return o;
        };
        const v4 = (o, v, w, s = 1) => {
          tmp[o] = v[0] * s;
          tmp[o + 1] = v[1] * s;
          tmp[o + 2] = v[2] * s;
          tmp[o + 3] = w;
        };
        const f4 = (o, a, b, c, e) => {
          tmp[o] = a;
          tmp[o + 1] = b;
          tmp[o + 2] = c;
          tmp[o + 3] = e;
        };
        //
        const emit = (p, r, ax, hl, tau, take, ph, ero, vel, o2) => {
          if (tau < (o2.classic ? 0.002 : 0.006)) return;
          const o = quad(p, Math.max(r, hl), vel);
          if (o < 0) return;
          const toC = sub(cam, p),
            dist = len(toC) || 1,
            v = mul(toC, 1 / dist),
            q = mad(ax, v, -dot(ax, v)),
            al = len(q);
          const rt = norm([v[2] + 1e-3, 0, -v[0]]);
          const an = mul(q, 1 / Math.max(al, 1e-4));
          const ka = smooth(0.05, 0.4, al),
            rr = dot(an, rt) < 0 ? mul(rt, -1) : rt;
          let X = norm(add(mul(an, ka), mul(rr, 1.001 - ka))),
            Y = cross(v, X);
          const spin = o2.spin || 0;
          if (spin) {
            const cs = Math.cos(spin),
              sn = Math.sin(spin);
            [X, Y] = [add(mul(X, cs), mul(Y, sn)), add(mul(Y, cs), mul(X, -sn))];
          }
          const flip = o2.flip ?? (Y[1] < -0.2 ? -1 : 1);
          const h = mix(r, hl, al),
            f = clamp(ph, 0, 1) * (NF - 1),
            f0 = Math.min(NF - 1, Math.floor(f)),
            f1 = Math.min(NF - 1, f0 + 1);
          const g = tau * gain;
          v4(o, mad(p, X, -h), g);
          v4(o + 4, mad(p, X, h), g);
          v4(o + 8, Y, -1, r);
          v4(o + 12, Y, 1, r);
          f4(o + 16, take * NF + f0, take * NF + f1, f - f0, ero);
          if (o2.strand) f4(o + 16, 100, o2.strand, clamp(ph, 0, 1), ero);
          tmp[o + 22] = flip;
          tmp[o + 23] = o2.soft ?? 1;
          const cl = !!o2.classic;
          if (cl) ncl++;
          f4(
            o + 40,
            o2.deck ? 1 : o2.side || 0,
            o2.guard || 0,
            cl ? o2.veil || 0 : o2.deck ? 1 : 0,
            (cl ? 1 : 0) + (o2.strand ? 0.25 : 0),
          );
          f4(
            o + 24,
            o2.shade ?? 1,
            cl ? 1 : (o2.out ?? 1),
            o2.bright ?? 1,
            Math.min(4, Math.max(0, Math.log2((AN * dist * pxa) / (r * 2))) + (o2.lod || 0)),
          );
          f4(
            o + 28,
            o2.gy ?? -1e5,
            o2.gf ?? 0.5,
            o2.glow ?? 1,
            o2.grad ?? (cl ? (inV ? J.vCGrad : 0.6) : capK ? J.vGrad : J.grad),
          );
          f4(o + 32, o2.field || 0, o2.soften || 0, o2.seed || 0, o2.trans ?? J.trans);
          if (o2.ctr) v4(o + 36, o2.ctr, 1 / Math.max(0.2, o2.R));
          else f4(o + 36, 0, 0, 0, 0);
          const k = (n - 1) * 6;
          P[k] = p[0];
          P[k + 1] = p[1];
          P[k + 2] = p[2];
          P[k + 3] = r;
          P[k + 4] = o2.strand ? 0 : Math.min(3, g * (take >= 4 ? 0.6 : 1.1) * (1 - ero * 0.6)) * (o2.gm ?? 1);
          P[k + 5] = cl ? (o2.shade ?? 1) : 1;
          PM[n - 1] = o2.strand ? 0 : Math.min(3, g * (1 - ero * 0.7) * 2.0);
        };
        const ribbon = (A, B, vel, seed, o2 = {}) => {
          if (A.tau < 0.01 && B.tau < 0.01) return;
          const c = mul(add(A.w, B.w), 0.5),
            o = quad(c, Math.max(A.wd, B.wd) + len(sub(A.w, B.w)) / 2, vel);
          if (o < 0) return;
          key[n - 1] -= o2.bias ?? 0.2;
          const g = gain * J.ribbon;
          v4(o, A.w, A.tau * g);
          v4(o + 4, B.w, B.tau * g);
          v4(o + 8, A.s, 0, A.wd);
          v4(o + 12, B.s, 1, B.wd);
          f4(o + 16, -1, o2.gy ?? -1e5, A.f, B.f);
          tmp[o + 22] = 1;
          tmp[o + 23] = o2.soft ?? 0.6;
          f4(o + 40, o2.deck ? 1 : 0, o2.guard || 0, o2.classic ? o2.turb || 0 : o2.rag || 0, o2.classic ? 1 : 0);
          if (o2.classic) ncl++;
          f4(o + 24, o2.shade ?? 0.4, 0, o2.bright ?? 1.1, seed);
          f4(o + 28, A.u, B.u, o2.glow ?? 1, 0);
          f4(o + 32, o2.rag || 0, inV, o2.sharp || 0, 0);
          f4(o + 36, 0, 0, 0, 0);
          const k = (n - 1) * 6;
          P[k] = c[0];
          P[k + 1] = c[1];
          P[k + 2] = c[2];
          P[k + 3] = A.wd;
          P[k + 4] = 0;
          P[k + 5] = o2.shade ?? 0.4;
          PM[n - 1] = 0;
        };
        let ncl = 0;
        const F_ = sim.frame(t),
          inV = F_.view || 0,
          capK = F_.capK || 0;
        sim.emit(t, cam, emit, ribbon, pxa);
        if (!n) return;
        if (ncl) {
          //
          const K = norm([sun[0], sun[1] + 0.5, sun[2]]),
            KU = norm(cross(K, [0, 1, 0])),
            KV = cross(KU, K),
            lo = [1e9, 1e9],
            hi = [-1e9, -1e9];
          for (let i = 0; i < n; i++) {
            const k = i * 6,
              x = P[k],
              y = P[k + 1],
              z = P[k + 2],
              r = P[k + 3];
            const a = x * KU[0] + y * KU[1] + z * KU[2],
              b = x * KV[0] + y * KV[1] + z * KV[2];
            gl[i * 3] = a;
            gl[i * 3 + 1] = b;
            gl[i * 3 + 2] = x * K[0] + y * K[1] + z * K[2];
            gidx[i] = i;
            if (a - r < lo[0]) lo[0] = a - r;
            if (a + r > hi[0]) hi[0] = a + r;
            if (b - r < lo[1]) lo[1] = b - r;
            if (b + r > hi[1]) hi[1] = b + r;
          }
          const cs = Math.max(0.25, Math.max(hi[0] - lo[0], hi[1] - lo[1]) / (GN - 2));
          grid.fill(0);
          const gi = gidx.subarray(0, n).sort((a, b) => gl[b * 3 + 2] - gl[a * 3 + 2] || a - b);
          for (let s = 0; s < n; s++) {
            const i = gi[s],
              k = i * 6,
              r = Math.max(P[k + 3] * 0.8, cs * 0.75),
              cx = (gl[i * 3] - lo[0]) / cs,
              cy = (gl[i * 3 + 1] - lo[1]) / cs,
              rc = r / cs;
            const oc = grid[clamp(cy | 0, 0, GN - 1) * GN + clamp(cx | 0, 0, GN - 1)] + PM[i] * 0.25;
            if (tmp[i * ST + 43] > 0.5) {
              tmp[i * ST + 24] = mix(
                1,
                inV
                  ? J.vCShd +
                      (1 - J.vCShd) *
                        (0.55 * Math.exp(-oc * J.vCExt) +
                          0.3 * Math.exp(-oc * J.vCExt * 0.5) +
                          0.15 * Math.exp(-oc * J.vCExt * 0.25))
                  : 0.3 + 0.7 / (1 + oc),
                P[k + 5],
              );
              tmp[i * ST + 25] = 1 - 0.275 * (1 - 1 / (1 + oc * 0.3));
            }
            const mass = PM[i] * Math.min(1, (P[k + 3] * 0.8) ** 2 / (r * r));
            if (mass <= 0) continue;
            const e = Math.min(rc, 8);
            for (let yy = Math.max(0, Math.floor(cy - e)); yy <= Math.min(GN - 1, Math.ceil(cy + e)); yy++)
              for (let xx = Math.max(0, Math.floor(cx - e)); xx <= Math.min(GN - 1, Math.ceil(cx + e)); xx++) {
                const dd = ((xx + 0.5 - cx) ** 2 + (yy + 0.5 - cy) ** 2) / (e * e);
                if (dd < 1) grid[yy * GN + xx] += mass * (1 - dd);
              }
          }
        }
        const idx = ord.subarray(0, n).sort((a, b) => key[b] - key[a] || a - b);
        for (let i = 0; i < n; i++) data.set(tmp.subarray(idx[i] * ST, idx[i] * ST + ST), i * ST);
        rect = [Math.max(-1, x0), Math.max(-1, y0), Math.min(1, x1), Math.min(1, y1)];
        //
        const F = sim.frame(t),
          ez = Math.max(F.ease || 0, F.easeV || 0);
        if (ez > 0) {
          J = { ...J };
          for (const k in SOFT) J[k] = mix(J[k], SOFT[k], ez);
        }
        const vk2 = F.capK || 0,
          ms = vk2;
        if (vk2)
          J = {
            ...J,
            form: J.vForm,
            grad: J.vGrad,
            con: J.vCon,
            relief: J.vRel,
            stShade: J.vSt,
            shd: J.vShd,
            back: J.vBack,
            gain: J.vGain,
            dBack: J.vDBack,
            dGain: J.vDGain,
            dShd: J.vDShd,
            dRelief: J.vDRel,
            dCon: J.vDCon,
            dLoc: J.vDLoc,
          };
        if (F.view)
          J = {
            ...J,
            cShade: J.vCShade,
            cLoc: J.vCLoc,
            cRel: J.vCRel,
            cAmb: J.vCAmb,
            cSun: J.vCSun,
            cGamma: J.vCGamma,
            stShade: J.vSt,
          };
        const N3 = [GX, GY, GZ],
          L0 = [1e9, 1e9, 1e9],
          L1 = [-1e9, -1e9, -1e9];
        for (let i = 0; i < n; i++) {
          const k = i * 6,
            x = P[k],
            z = P[k + 2],
            r = P[k + 3];
          P[k] = F.a[0] * x + F.a[2] * z;
          P[k + 2] = F.b[0] * x + F.b[2] * z;
          for (let c = 0; c < 3; c++) {
            if (P[k + c] - r < L0[c]) L0[c] = P[k + c] - r;
            if (P[k + c] + r > L1[c]) L1[c] = P[k + c] + r;
          }
        }
        const cs = [0, 1, 2].map(
          (c) => 1.25 ** Math.ceil(Math.log(Math.max([8, 4, 6][c], (L1[c] - L0[c]) * 1.1) / N3[c]) / Math.log(1.25)),
        );
        const og = [0, 1, 2].map((c) => Math.floor((L0[c] + L1[c]) / 2 / cs[c] - N3[c] / 2) * cs[c]),
          vol = cs[0] * cs[1] * cs[2],
          L2 = GX * GY;
        den.fill(0);
        for (let i = 0; i < n; i++) {
          const k = i * 6,
            m = P[k + 4];
          if (m <= 0) continue;
          const r = P[k + 3],
            cx = (P[k] - og[0]) / cs[0] - 0.5,
            cy = (P[k + 1] - og[1]) / cs[1] - 0.5,
            cz = (P[k + 2] - og[2]) / cs[2] - 0.5;
          const ex = Math.max(1.2, (r * 0.85) / cs[0]),
            ey = Math.max(1.2, (r * 0.85) / cs[1]),
            ez = Math.max(1.2, (r * 0.85) / cs[2]);
          const w = (m * J.dens * r * r * 2.0) / vol / (ex * ey * ez * 1.6);
          const xa = Math.max(0, Math.ceil(cx - ex)),
            xb = Math.min(GX - 1, Math.floor(cx + ex)),
            ya = Math.max(0, Math.ceil(cy - ey)),
            yb = Math.min(GY - 1, Math.floor(cy + ey)),
            za = Math.max(0, Math.ceil(cz - ez)),
            zb = Math.min(GZ - 1, Math.floor(cz + ez));
          for (let zz = za; zz <= zb; zz++)
            for (let yy = ya; yy <= yb; yy++)
              for (let xx = xa; xx <= xb; xx++) {
                const s = 1 - ((xx - cx) / ex) ** 2 - ((yy - cy) / ey) ** 2 - ((zz - cz) / ez) ** 2;
                if (s > 0) den[xx + GX * yy + L2 * zz] += w * s;
              }
        }
        const K = norm([sun[0], sun[1] + J.keyUp, sun[2]]),
          path = cs[1] / K[1],
          sx_ = (dot(K, F.a) * path) / cs[0],
          sz_ = (dot(K, F.b) * path) / cs[2];
        const ix = Math.floor(sx_),
          iz = Math.floor(sz_),
          fx = sx_ - ix,
          fz = sz_ - iz;
        const oc = (i, j, k) => (i < 0 || k < 0 || i >= GX || k >= GZ ? 0 : occ[i + GX * j + L2 * k]);
        for (let j = GY - 1; j >= 0; j--)
          for (let k = 0; k < GZ; k++)
            for (let i = 0; i < GX; i++) {
              const c = i + GX * j + L2 * k,
                a = i + ix,
                b = k + iz,
                u = j + 1;
              occ[c] =
                den[c] * path +
                (u < GY
                  ? mix(mix(oc(a, u, b), oc(a + 1, u, b), fx), mix(oc(a, u, b + 1), oc(a + 1, u, b + 1), fx), fz)
                  : 0);
            }
        const sg = Math.max(1, 1.0 / cs[1]),
          dk0 = F.deck || 0,
          mMin = mix(mix(J.macroMin, 0.6, dk0), J.vMin, ms),
          mK = mix(J.macro, 1.3, dk0),
          mTop = mix(mix(J.top, 0.35, dk0), J.vTop, ms);
        for (let k = 0; k < GZ; k++)
          for (let i = 0; i < GX; i++) {
            const c0 = i + L2 * k;
            let tot = 0,
              cen = 0,
              up = 0;
            for (let j = 0; j < GY; j++) {
              const dd = den[c0 + GX * j];
              tot += dd;
              cen += dd * j;
            }
            cen = tot > 0.02 ? cen / tot : GY * 0.4;
            for (let j = GY - 1; j >= 0; j--) {
              const c = c0 + GX * j,
                dd = den[c] * cs[1],
                o = occ[c] - den[c] * path * 0.5;
              let v = 1 / (1 + o * mK);
              //
              if (ms > 0) {
                const x = Math.max(0, o) * J.vExt;
                v = mix(v, (Math.exp(-x) + 0.5 * Math.exp(-x * 0.5) + 0.25 * Math.exp(-x * 0.25)) / 1.75, ms);
              }
              if (tot > 0.02)
                v = mix(v, clamp(0.75 + ((j - cen) / sg) * 0.35, 0.2, 1), mTop * smooth(0.02, 0.5, tot * cs[1]));
              lgO[c * 2] = 255 * (mMin + (1 - mMin) * v);
              lgO[c * 2 + 1] = 255 * (1 - J.ao * 0.6 * (1 - 1 / (1 + (up + dd / 2) * 0.8)));
              up += dd;
            }
          }
        d.queue.writeTexture({ texture: lgT }, lgO, { bytesPerRow: GX * 2, rowsPerImage: GY }, N3);
        const size = cs.map((c, k) => c * N3[k]),
          O = add(add(mul(F.a, og[0]), [0, og[1], 0]), mul(F.b, og[2]));
        DU.fill(0);
        DU.set([
          O[0],
          O[1] + 0.3,
          O[2],
          1,
          ...F.a,
          1,
          0,
          1,
          0,
          0,
          ...F.b,
          0,
          ...size,
          1,
          ...PD,
          0,
          cam[0],
          cam[1],
          cam[2],
          0.01,
          1,
          1,
          1,
          -1,
          0,
          0,
          0,
          1,
          0,
          1,
          0,
          8,
        ]);
        DU[61] = 1;
        d.queue.writeBuffer(gS, 0, DU);
        DU[36] = 1;
        DU[37] = 0;
        d.queue.writeBuffer(gA, 0, DU);
        //
        scale = J.res || (F.o && sy / Math.max(1, len(sub(cam, F.o))) > J.mag ? 2 : 1);
        U.set(m, 0);
        U.set(
          [
            cam[0],
            cam[1],
            cam[2],
            J.soft,
            ...O,
            1 / size[1],
            ...mul(F.a, 1 / size[0]),
            0,
            ...mul(F.b, 1 / size[2]),
            0,
            ...sun,
            0,
            sunE[0],
            sunE[1],
            sunE[2],
            J.fill,
            mix(J.sun, 0.55, dk0),
            mix(J.amb, 0.8, dk0),
            J.desat,
            J.knee,
            J.gamma,
            J.glow,
            J.fwd,
            J.back,
            J.ero,
            J.churn,
            J.fine,
            J.near,
            mix(J.ao, 0.6, dk0),
            scale,
            J.cool,
            J.part,
            ...K,
            mix(J.form, 0.5, dk0),
            ...F.a,
            F.oa || 0,
            ...F.b,
            F.ob || 0,
            J.field,
            J.fieldF,
            J.gain,
            J.shd,
            J.dFib,
            J.dFibF,
            J.dStretch,
            J.dFibL,
            J.dGamma,
            J.dGain,
            J.dBack,
            J.dThru,
            J.dFront,
            J.dShd,
            J.dUp,
            J.jSoft,
            F.view ? J.nGK : J.gK,
            J.gN,
            F.view ? J.nGLo : J.gLo,
            F.view ? J.nGHi : J.gHi,
            ...F.o,
            t * 0.05,
            ...F.x,
            F.below || 0,
            ...F.z,
            F.top || 0,
            F.w0,
            F.w1,
            F.w2,
            F.guard,
            J.cSun,
            J.cAmb,
            J.cGamma,
            J.cGlow,
            J.cWisp,
            J.cWispF,
            J.cShade,
            J.edge,
            vk2 || F.view ? J.vEdge : 0,
            vk2 ? J.vBleed : 0,
            0,
            0,
          ],
          16,
        );
        //
        const cw = add(O, add(add(mul(F.a, size[0] / 2), [0, size[1] / 2, 0]), mul(F.b, size[2] / 2))),
          cw2 = mad(cw, norm([K[0], K[1] + 0.5, K[2]]), 1);
        const w0 = Math.max(0.5, pr(m, 3, ...cw)),
          w1 = Math.max(0.5, pr(m, 3, ...cw2));
        let dx = (pr(m, 0, ...cw2) / w1 - pr(m, 0, ...cw) / w0) * fr.width,
          dy = -(pr(m, 1, ...cw2) / w1 - pr(m, 1, ...cw) / w0) * fr.height - (0.3 * sy * fr.height) / w0;
        const dl = Math.hypot(dx, dy) || 1;
        dx /= dl;
        dy /= dl;
        const pxm = (sy * 0.5 * fr.height) / w0,
          rr = clamp(pxm * 0.35 * J.relR, 1.5, 14);
        over = (F.deck || 0) > 0.5;
        const dk = F.deck || 0,
          M_ = (a, b) => mix(a, b, dk),
          lr = clamp(pxm * 0.5 * J.dLocR, 3, 30);
        //
        const band = [
          0,
          0,
          1,
          0,
          0,
          -0.1,
          0,
          J.cThru,
          (F.view ? J.nCap : J.cCap) * (0.9 + 0.25 * (F.swell || 0)),
          F.view ? J.nCapAll : J.cCapAll,
          J.cKeep,
          J.cLoc,
        ];
        if (F.classic > 0.001 && F.o) {
          const cz = dot(sub(cam, F.o), F.z),
            sd = cz < 0 ? -1 : 1,
            P2 = (x, y) => {
              const w = mad(mad(F.o, F.x, x), F.z, sd * 0.9);
              w[1] += y;
              const ww = Math.max(0.3, pr(m, 3, ...w));
              return [(pr(m, 0, ...w) / ww) * 0.5 + 0.5, 0.5 - (pr(m, 1, ...w) / ww) * 0.5];
            };
          const A = P2(F.w0, 0),
            B = P2(F.w1, 0),
            M0 = P2((F.w0 + F.w1) / 2, 0),
            M1 = P2((F.w0 + F.w1) / 2, 1.5);
          band.splice(0, 7, A[0], A[1], B[0], B[1], M1[0] - M0[0], M1[1] - M0[1], smooth(1.5, 3, Math.abs(cz)));
        }
        //
        const strandU = new Array(28).fill(0);
        if (F.o && F.strand) {
          const S_ = F.strand,
            rel = sub(cam, F.o),
            cz = dot(rel, F.z),
            sd = cz < 0 ? -1 : 1,
            dist = len(rel) || 1;
          const X = norm([F.x[0], F.x[1], F.x[2]]),
            Zh = norm([F.z[0], 0, F.z[2]]);
          //
          const el = clamp(rel[1] / dist, -0.5, 0.8),
            Y = norm(add(mul([0, 1, 0], Math.sqrt(1 - el * el)), mul(Zh, -sd * el)));
          const o = mad(mad(F.o, Zh, sd * S_.z), [0, 1, 0], 0);
          const col3 = (v, w) => [0, 1, 3].map((i) => m[i] * v[0] + m[i + 4] * v[1] + m[i + 8] * v[2] + m[i + 12] * w);
          const A = col3(X, 0),
            B = col3(Y, 0),
            Cc = col3(o, 1);
          const r0 = cross(B, Cc),
            r1 = cross(Cc, A),
            r2 = cross(A, B),
            det = dot(A, r0);
          if (Math.abs(det) > 1e-9) {
            const near = F.view ? 1 : 0,
              vk = S_.via || 0;
            const k = near ? J.stN : mix(mix(J.stG, J.stV, vk), J.stD, dk);
            const sc = near ? 1 : mix(mix(0.55, 0.4, vk), 0.42, dk);
            const b0 = (near ? 0.5 : mix(1.2, 2.5, dk)) * J.st0,
              b1 = (near ? 1.8 : mix(mix(4.0, 6, vk), 6.0, dk)) * J.st1;
            strandU.splice(
              0,
              28,
              ...mul(r0, 1 / det),
              S_.x,
              ...mul(r1, 1 / det),
              near ? 3.0 : 3.6,
              ...mul(r2, 1 / det),
              near ? 3.8 : 5.0,
              k * smooth(0.15, 0.35, Math.abs(cz) / dist),
              b0,
              b1,
              S_.drift,
              (0.07 * sc * clamp((Math.abs(cz) / dist) * 1.3, 0.4, 1)) / J.stLen,
              (0.42 * sc) / J.stWid,
              t * 0.03,
              J.stFine,
              near ? J.stNKeep : mix(J.stKeep, J.stDKeep, dk),
              mix(J.stGap, 0.25, dk),
              near ? J.stNCut : mix(mix(J.stCut, J.stVCut, vk), J.stDCut, dk),
              J.stShade * mix(1, vk2 ? J.vDSt : 2.2, dk),
              (0.35 * J.stWarp) / sc,
              t * 0.6,
              J.stBand * sc,
              J.stNCap,
            );
          }
        }
        d.queue.writeBuffer(
          kB,
          0,
          new Float32Array([
            M_(J.cap, J.dCap),
            M_(J.lift, J.dLift),
            M_(J.keep, J.dKeep),
            J.dComp * dk,
            (dx * rr) / fr.width,
            (dy * rr) / fr.height,
            1,
            M_(J.relief, J.dRelief),
            M_(J.con, J.dCon),
            M_(J.expo, J.dExpo),
            M_(J.occ2 || 0, 0.08),
            J.dLoc * dk,
            lr / fr.width,
            lr / fr.height,
            F.classic || 0,
            scale,
            ...band,
            ...strandU,
            J.curl,
            J.curlF * (F.view ? 1 : 0.45),
            J.bandK,
            F.capK ? J.curlA : 0.7,
            J.knee2,
            J.kneeK,
            F.view ? J.cRel : 0,
            0,
          ]),
        );
        d.queue.writeBuffer(uB, 0, U);
        d.queue.writeBuffer(sB, 0, data, 0, n * ST);
      },
      draw(e, tg) {
        if ((tg.format || 'rgba16float') !== 'rgba16float') return;
        if (Tg && (Tg.key !== tg.depthView || Tg.W !== tg.width || Tg.H !== tg.height)) {
          for (const T of tgs.values()) T.t.forEach((x) => x.destroy());
          tgs.clear();
          Tg = null;
        }
        if (tgs.has(scale)) Tg = tgs.get(scale);
        else {
          const w = Math.ceil(tg.width / scale),
            h = Math.ceil(tg.height / scale);
          const t = [0, 1].map(() =>
              d.createTexture({
                size: [w, h],
                format: 'rgba16float',
                usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING | TU.COPY_SRC,
              }),
            ),
            v = t.map((x) => x.createView());
          const aS = scale === 1 ? aB : buf(16);
          d.queue.writeBuffer(aS, 0, new Float32Array([w * scale, h * scale, scale, 0]));
          bind[4] = tg.depthView;
          Tg = {
            key: tg.depthView,
            W: tg.width,
            H: tg.height,
            s: scale,
            t,
            v,
            gD: d.createBindGroup({ layout: lD, entries: bind.map((resource, binding) => ({ binding, resource })) }),
            gC: d.createBindGroup({
              layout: lC,
              entries: [v[0], smp, { buffer: kB }, tg.depthView, bind[5], sr].map((resource, binding) => ({
                binding,
                resource,
              })),
            }),
            gA: share.gA(v[1], aS),
          };
          tgs.set(scale, Tg);
        }
        const warm = cold;
        cold = false;
        if (!n && !warm) return;
        const r = n ? rect : [0, 0, 0.01, 0.01];
        if (!n) {
          U.fill(0);
          U[53] = 1;
          d.queue.writeBuffer(
            kB,
            0,
            new Float32Array([2, 1, 0, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0]),
          );
          d.queue.writeBuffer(uB, 0, U);
          DU.fill(0);
          DU.set([1, 1, 1, 1], 16);
          DU[61] = 1;
          d.queue.writeBuffer(gS, 0, DU);
          d.queue.writeBuffer(gA, 0, DU);
        }
        const c = e.beginComputePass();
        c.setPipeline(share.pL);
        c.setBindGroup(0, tg.frameBG);
        for (const g of [bS, bA]) {
          c.setBindGroup(1, g);
          c.dispatchWorkgroups(...PD.map((v) => v / 4));
        }
        c.setBindGroup(1, bF);
        c.dispatchWorkgroups(1);
        c.end();
        let p = e.beginRenderPass({
          colorAttachments: Tg.v.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
        });
        p.setPipeline(pD);
        p.setBindGroup(0, Tg.gD);
        p.draw(6, n || 1);
        p.end();
        const blit = (view, pipe, g, W_, H_) => {
          const x = clamp(Math.floor((r[0] * 0.5 + 0.5) * W_) - 2, 0, W_ - 1),
            y = clamp(Math.floor((0.5 - r[3] * 0.5) * H_) - 2, 0, H_ - 1);
          p = e.beginRenderPass({ colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }] });
          p.setPipeline(pipe);
          p.setBindGroup(0, g);
          p.setScissorRect(
            x,
            y,
            clamp(Math.ceil((r[2] * 0.5 + 0.5) * W_) + 2 - x, 1, W_ - x),
            clamp(Math.ceil((0.5 - r[1] * 0.5) * H_) + 2 - y, 1, H_ - y),
          );
          p.draw(3);
          p.end();
        };
        blit(tg.colorView, pC, Tg.gC, tg.width, tg.height);
        const A = ctx.param('fx.aux', 1) > 0 ? ctx.lensAux?.acquire?.('fx', e, { clear: true }) : null;
        if (A?.view && (A.format || 'rgba16float') === 'rgba16float') blit(A.view, share.pA, Tg.gA, A.width, A.height);
      },
      dispose() {
        res.forEach((x) => x.destroy());
        for (const T of tgs.values()) T.t.forEach((x) => x.destroy());
        tgs.clear();
      },
    };
    return R;
  };
}
