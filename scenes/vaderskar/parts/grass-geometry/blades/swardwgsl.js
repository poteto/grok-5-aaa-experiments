import { commonWGSL } from './shaders.js';
import { OPT_WGSL, TAUMAX, NMAT } from './optics.js';
import { TILE, CELLS, CELL, OFF, CN, TYPES, LT, MEADOW0, TY } from './swardfmt.js';
import { HERO_SCALE, HERO_OFF } from './hero.js';
import { KC, KV } from './cards.js';

const f = (x) => (+x).toFixed(5);
export const TS = 9;
export const NT = TYPES.length;

export const LODS = [
  [6, 32, 40000],
  [4, 16, 60000],
  [2, 8, 120000],
  [1, 8, 120000],
];
export const MAXC = 100000;
export const MAXK = 24000,
  KPER = 12;
export const CAL_E = [0.12, 0.35, 0.8];
export const REGION = 4.2;
const MUTE = '0.8';

const COMMON = (C) =>
  commonWGSL(C) +
  OPT_WGSL +
  /*wgsl*/ `
@group(1) @binding(20) var<storage, read> swTab: array<vec4f>;
fn swTy(t: u32, i: u32) -> vec4f { return swTab[${NMAT * 3}u + t * ${TS}u + i]; }
fn swM3(xz: vec2f) -> vec4f { return blE(xz, 8); }
fn swIsM(ty: u32) -> bool { return ty >= ${MEADOW0}u; }
fn swMute(c: vec3f, ty: u32) -> vec3f {
  if (ty < ${MEADOW0}u || ty > ${TY.mixed}u) { return c; }
  let l = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  return mix(vec3f(l) * vec3f(0.94, 1.03, 0.95), c, ${MUTE});
}
fn swLawnK(ty: u32, mw: f32) -> vec3f {
  return select(vec3f(1.0), mix(vec3f(1.0), vec3f(0.56, 0.68, 0.66), mw), ty == 0u);
}
fn swRoll(xz: vec2f, t: f32) -> f32 {
  let d = bwG[0].xy; let a = dot(xz, d); let c = dot(xz, vec2f(-d.y, d.x));
  let n = blN(vec2f(a - t * 2.6, c) / vec2f(70.0, 110.0) + vec2f(0.37, 0.11)).y;
  let m = blN(vec2f(a - t * 3.1, c * 1.3) / 40.0 + vec2f(0.71, 0.53)).y;
  return smoothstep(0.45, 0.85, n * 0.75 + m * 0.35);
}
fn swShiver(xz: vec2f, t: f32) -> f32 {
  let d = bwG[0].xy; let a = dot(xz, d); let c = dot(xz, vec2f(-d.y, d.x));
  let n = blN(vec2f(a - t * 3.4, c + t * 0.4) / vec2f(26.0, 34.0) + vec2f(0.13, 0.61)).y;
  let m = blN(vec2f(a - t * 2.3, c - t * 0.7) / 19.0 + vec2f(0.57, 0.29)).z;
  return smoothstep(0.5, 0.8, n * 0.65 + m * 0.45);
}
fn swMSway(xz: vec2f, s: vec2f, t: f32, k: f32) -> vec2f {
  let d = bwG[0].xy; let mean = d * bwG[0].w;
  let g = swRoll(xz, t); let p = swShiver(xz, t);
  let v = mean * 0.1 + (s - mean) * 0.35 + d * ((g * 0.08 + p * 0.06) * su.m0.w);
  return mix(s, v, k);
}
fn swNod(seed: f32, t: f32) -> vec2f {
  let a = bwWalk(seed, 1.4 + 1.3 * fract(seed * 5.17), t).xy;
  let b = bwWalk(fract(seed * 3.71 + 0.31), 2.6 + 1.4 * fract(seed * 9.13), t).zw;
  return a + b * 0.45;
}
fn swKeep(d: f32) -> f32 {
  let k = min(1.0, pow(su.a.x / max(d, 0.1), su.a.y)) * min(bu.p4.w, 1.0);
  return k * (1.0 - smoothstep(su.a.z * 0.6, su.a.z, d));
}
fn swS0(xz: vec2f) -> vec4u {
  if (blIn(xz)) {
    let tc = vec2i(clamp((xz - bu.ins.xy) * bu.ins.z * bu.ins.w, vec2f(0.0), vec2f(bu.ins.w - 1.0)));
    return vec4u(textureLoad(bIns, tc, 5, 0) * 255.0 + 0.5);
  }
  let tc = vec2i(clamp(blUV(xz) * bu.gnd.w, vec2f(0.0), vec2f(bu.gnd.w - 1.0)));
  return vec4u(textureLoad(bEco, tc, 5, 0) * 255.0 + 0.5);
}
fn swEdge(xz: vec2f) -> f32 { ${C.refined ? 'return blFine(xz).y;' : 'return blEdgeAt(xz) * 4.0;'} }
fn swRegion(xz: vec2f) -> vec2i {
  let w = blN(xz / 23.0).yz - 0.5;
  let q = (xz + w * 3.0) / ${f(REGION)};
  let i = vec2i(floor(q)); var best = 9.0; var bh = 0u;
  for (var b = -1; b <= 1; b++) { for (var a = -1; a <= 1; a++) {
      let c = i + vec2i(a, b); let h = blH2(c, 911u);
      let o = vec2f(c) + 0.2 + 0.6 * vec2f(f32(h & 255u), f32((h >> 8u) & 255u)) / 255.0 - q; let d = dot(o, o);
      if (d < best) { best = d; bh = h; }
    } }
  return vec2i(i32((bh >> 16u) & 7u), i32((bh >> 20u) & 7u));
}
fn swFK(ty: u32) -> f32 { return select(1.0, 0.5, ty == 0u) * bu.p4.x; }
fn swMottle(xz: vec2f, ty: u32) -> vec2f {
  if (ty != 0u) { return vec2f(0.0, 1.0); }
  let q = xz + vec2f(11.1, 3.7);
  let a = blN(q / 26.0 + 0.21); let b = blN(q.yx / 22.0 + 0.63);
  let m = clamp((a.z - 0.5) * 2.4 + (b.w - 0.5) * 1.4, -1.0, 1.0);
  let n = clamp((b.z - 0.5) * 2.0 + (a.w - 0.5) * 1.4, -1.0, 1.0);
  return vec2f((m * 0.1 - 0.005) * bu.p4.x, max(0.5, 1.0 + (n * 0.2 + m * 0.08) * bu.p4.x));
}
fn swAir(xz: vec2f, p: vec3f) -> vec3f {
  let w = smoothstep(14.0, 32.0, bu.cam.y) * su.k2.w;
  if (w <= 0.0) { return vec3f(0.0); }
  let a = blN(xz / 110.0 + 0.13); let b = blN(xz.yx / 95.0 + 0.57);
  return vec3f(w, clamp((a.z - 0.5) * 2.2 + (b.w - 0.5) * 1.3, -1.0, 1.0), clamp((b.z - 0.5) * 2.0 + (a.w - 0.5) * 1.2, -1.0, 1.0));
}
fn swAirDry(dry: f32, air: vec3f, coast: f32, ty: u32) -> f32 {
  let k = air.x * select(1.0, 0.3, ty == 0u);
  return mix(dry, mix(dry, 0.46, 0.2 + 0.5 * coast) + 0.04 * coast + air.y * 0.13, k);
}
fn swAirTone(tone: f32, air: vec3f, coast: f32) -> f32 {
  return tone * mix(1.0, (1.0 + 0.3 * coast) * (1.0 + air.z * 0.22 + air.y * 0.06), air.x);
}
fn swNear(d: f32) -> f32 { return 1.0 - smoothstep(6.0, 10.5, d); }
fn swFillOf(ty: u32) -> f32 { if (ty <= 1u) { return 0.0; } return 0.45; }
fn swPatch(xz: vec2f, k: f32) -> vec3f {
  if (k <= 0.0) { return vec3f(0.0, 1.0, 1.0); }
  let a = blN(xz / 22.0 + vec2f(0.31, 0.77)); let b = blN(xz.yx / 13.0 + vec2f(0.52, 0.19));
  let c = blN(xz / 17.0 + vec2f(0.83, 0.41));
  let p1 = smoothstep(0.3, 0.7, a.y * 0.7 + b.y * 0.3) * 2.0 - 1.0;
  let p2 = smoothstep(0.3, 0.7, c.y * 0.7 + c.x * 0.3) * 2.0 - 1.0;
  let p3 = smoothstep(0.3, 0.7, b.x * 0.5 + a.x * 0.5) * 2.0 - 1.0;
  let w = k * bu.p4.x;
  return vec3f(p2 * 0.11 * w, max(0.6, 1.0 + (p1 * 0.8 + p2 * 0.3) * 0.22 * min(w, 1.3)), 1.0 + (p3 * 0.7 + p1 * 0.4) * 0.3 * k);
}
fn swCardLam(d: f32) -> f32 {
  return min(1.0, pow(su.k.y / max(d, 0.1), 1.4)) * min(bu.p4.w, 1.0) * (1.0 - smoothstep(su.k.z * 0.6, su.k.z, d));
}
fn swCal(t: u32, vy: f32) -> vec4f {
  let a = swTy(t, 3u); let b = swTy(t, 4u); let c = swTy(t, 5u);
  return mix(mix(a, b, saturate((vy - ${f(CAL_E[0])}) / ${f(CAL_E[1] - CAL_E[0])})), c, saturate((vy - ${f(CAL_E[1])}) / ${f(CAL_E[2] - CAL_E[1])}));
}
`;
const UNI = /*wgsl*/ `
struct SU {
  a: vec4f, b: vec4f, c: vec4f, d: vec4f, w: vec4f, w2: vec4f, k: vec4f, k2: vec4f, kw: array<vec4f, 4>, m0: vec4f, m1: vec4f, hg: array<vec4f, 2>, m2: vec4f
};
@group(1) @binding(21) var<uniform> su: SU;
`;
const REC = /*wgsl*/ `
struct SC {
  a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, i: vec4f, j: vec4f, k: vec4f
};
`;

export function swardCull(C) {
  let o = 0;
  const offs = LODS.map((l) => {
    const r = o;
    o += l[2];
    return r;
  });
  return (
    UNI +
    COMMON(C) +
    REC +
    /*wgsl*/ `
@group(1) @binding(22) var<storage, read> swCells: array<vec2u>;
@group(1) @binding(23) var<storage, read_write> swC: array<SC>;
@group(1) @binding(24) var<storage, read_write> swK: array<vec4u>;
@group(1) @binding(25) var<storage, read_write> swA: array<atomic<u32>>;
fn swInView(c: vec3f, r: f32) -> bool {
  for (var i = 0; i < 5; i++) {
    if (dot(bu.pl[i].xyz, c) + bu.pl[i].w < -r) { return false; }
  }
  return true;
}

fn swEmit(R: SC, ty: u32, sub: u32, share: f32, lod: u32) {
  let tc = swCells[ty * ${CELLS * CELLS}u + sub];
  let keep = min(1.0, R.e.z * swTy(ty, 8u).w) * share;
  let n = min(tc.y, u32(ceil(keep * f32(tc.y))));
  if (n == 0u) { return; }
  let ci = atomicAdd(&swA[20], 1u);
  if (ci >= ${MAXC}u) { return; }
  var r = R; r.e.z = select(keep, 1.3, keep >= 0.999); r.g.z = f32(ty);
  let T0 = swTy(ty, 0u);
  r.a.w = max(min(r.a.w, R.h.x / max(T0.y * 1.1, 0.05)), min(r.a.w, select(0.5, 0.25, swIsM(ty))));
  r.h.x = R.g.z;
  r.g.w = min(su.d.w, pow(1.0 / clamp(R.e.z * swTy(ty, 8u).w, 0.01, 1.0), su.a.w));
  r.d = R.d * swTy(ty, 1u).y;
  if (R.h.w >= 32.0) { r.g.w *= 1.4; }
  swPut(r, ci, tc, n, lod);
}
fn swPut(r: SC, ci: u32, tc: vec2u, n: u32, lod: u32) {
  swC[ci] = r;
  var cs = ${LODS[0][1]}u; var base = ${offs[0]}u; var cap = ${LODS[0][2]}u;
  ${LODS.slice(1)
    .map((l, i) => `if (lod == ${i + 1}u) { cs = ${l[1]}u; base = ${offs[i + 1]}u; cap = ${l[2]}u; }`)
    .join('\n  ')}
  let nk = (n + cs - 1u) / cs;
  let s0 = atomicAdd(&swA[lod * 5u + 1u], nk);
  if (s0 + nk > cap) { atomicMin(&swA[lod * 5u + 1u], cap); }
  for (var k = 0u; k < nk; k++) {
    if (s0 + k >= cap) { break; }
    let st = k * cs;
    swK[base + s0 + k] = vec4u(ci, tc.x + st, min(cs, n - st) | (st << 8u), tc.y | (lod << 24u));
  }
}

@compute @workgroup_size(8, 8) fn swCull(@builtin(global_invocation_id) id: vec3u) {
  if (f32(id.x) >= su.w.z || f32(id.y) >= su.w.w) { return; }
  let c = vec2i(su.w.xy) + vec2i(id.xy);
  let o = vec2f(c) * ${f(CELL)}; let xz = o + ${f(CELL / 2)};
  let uv = blUV(xz); if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return; }
  let eye = blEye(xz);
  if (length(xz - eye.xz) * bu.cam.w > su.a.z) { return; }
  let e0 = swEdge(xz); if (e0 < -0.45) { return; }
  let y = gHeight(xz); let p = vec3f(xz.x, y, xz.y);
  if (!swInView(p + vec3f(0.0, 0.3, 0.0), 1.0)) { return; }
  let d = distance(p, eye) * bu.cam.w;
  let vyw = max(normalize(eye - p).y, 0.0);
  let M3 = swM3(xz); let mw = M3.w;
  var keep = swKeep(d) * mix(1.0, mix(0.8, 1.1, smoothstep(0.08, 0.5, vyw)), smoothstep(6.0, 14.0, d));
  if (mw > 0.0) {
    let km = min(1.0, pow(su.a.x * 1.3 * su.m1.x / max(d, 0.1), 1.8)) * min(bu.p4.w, 1.0) * (1.0 - smoothstep(su.a.z * 0.6, su.a.z, d));
    keep = mix(keep, km, mw);
  }
  if (keep <= 0.0005) { return; }
  let h0 = blH2(c, 301u + u32(bu.tm.w)); let h1 = blHash(h0); let h2 = blHash(h1);
  let r0 = blR(h0); let r1 = blR(h1); let r2 = blR(h2);
  let wn = blN(xz / 7.0);
  var S0 = swS0(xz + (wn.zw - 0.5) * 0.9 + (vec2f(r0, r1) - 0.5) * 0.3);
  var S1 = blE(xz, 6);
  if (su.w2.y > 0.5) {
    let q = u32(clamp(floor((xz.y - su.w2.z) / 1.5), 0.0, 7.0)); S0 = vec4u(q, q, 0u, 255u);
    S1 = vec4f(0.25, swTy(q, 0u).x, 0.5, 1.0);
  }
  let D = blE(xz, 3);
  let dist = distance(p, bu.cam.xyz);
  let px = dist * bu.tm.z;
  let lpx = d * su.d.x * (0.85 + 0.3 * r1) * mix(1.0, 0.75, mw);
  var lod = 0u; if (lpx > su.b.x) { lod = 1u; } if (lpx > su.b.y) { lod = 2u; } if (lpx > su.b.z) { lod = 3u; }
  var reg = vec2i(0); if (su.c.w > 0.5) { reg = swRegion(xz); }
  let sc = (c + reg) & vec2i(${CELLS - 1});
  let sub = u32(sc.y * ${CELLS} + sc.x);
  let inT = vec2f(sc) * ${f(CELL)};
  var R: SC;
  let C_ = ${f(CELL)};
  let g = vec4f(gHeight(o), gHeight(o + vec2f(C_, 0.0)), gHeight(o + vec2f(0.0, C_)), gHeight(o + C_)) - y;
  var hs = S1.x * 4.0 * bu.p4.y;
  let S2 = blE(xz, 7);
  let F = blF(xz, 0.0);
  hs *= max(0.4, 1.0 + (F.x - 0.5) * su.c.x * bu.p3.y * (1.0 - 0.3 * S2.y) * (1.0 - 0.6 * mw));
  let pa = swPatch(xz, S2.w * (1.0 - 0.6 * S2.x));
  hs *= pa.z;
  let full = max(${C.refined ? 'blE(xz, 2).w' : '0.0'}, max(S2.x * 0.8, S2.y));
  hs *= mix(mix(0.7, 1.0, smoothstep(-0.1, 1.0, e0)), 1.0, full);
  R.a = vec4f(o.x - inT.x, y, o.y - inT.y, hs);
  R.b = clamp(g, vec4f(-0.6), vec4f(0.6));
  let lp = p + vec3f(0.0, 0.25, 0.0);
  let sv = ${C.vis1}(lp);
  let Ls = gSunDir();
  let gn = normalize(vec3f(-(g.y - g.x + g.w - g.z) / (2.0 * C_), 1.0, -(g.z - g.x + g.w - g.y) / (2.0 * C_)));
  let slp = clamp(1.0 + select(0.3, 0.8, S0.x == 0u) * (dot(gn, Ls) / max(Ls.y, 0.3) - 1.0), 0.7, 1.2);
  R.c = vec4f(gAmbient(lp, vec3f(0.0, 4.0 + saturate(sv), 0.0)), sv * slp * vk_giSwardSun(lp));
  let wk = bu.p0.w * (1.0 - smoothstep(50.0, 110.0, d));
  let wseed = blN(xz / 5.0).y;
  var s0 = vec3f(0.0, 0.0, 0.5); var s1 = s0;
  var roll = 0.0;
  if (wk > 0.001) { s0 = bwSway(xz, wseed, 0u, 1.2, bu.tm.x); s1 = bwSway(xz, wseed, 0u, 1.2, bu.tm.y);
    if (mw > 0.0) {
      s0 = vec3f(swMSway(xz, s0.xy, bu.tm.x, mw), s0.z); s1 = vec3f(swMSway(xz, s1.xy, bu.tm.y, mw), s1.z);
      roll = swRoll(xz, bu.tm.x) * mw * wk;
    }
    }
  var M4 = vec4f(1.0, 0.35, 0.5, 0.0); var shv = 0.0;
  if (mw > 0.0) {
    M4 = blE(xz, 9); let st_ = mix(1.0, M4.z * 2.0, mw); s0 = vec3f(s0.xy * st_, s0.z); s1 = vec3f(s1.xy * st_, s1.z);
    shv = saturate(swShiver(xz, bu.tm.x) + 0.5 * roll + (s0.z - 0.5)) * mw;
  }
  R.d = vec4f(s0.xy, s1.xy) * wk * (1.0 - 0.7 * M3.z);
  let wmean = bwG[0].w * wk; let toE = normalize(bu.cam.xz - xz + vec2f(1e-4));
  var gsh = 1.0 + clamp(su.w2.w * (1.5 * (length(s0.xy * wk) - wmean) + 0.4 * dot(s0.xy * wk - bwG[0].xy * wmean, toE)), -0.25, 0.4) * min(1.0, swTy(S0.x, 1u).y);
  if (mw > 0.0) {
    gsh = mix(gsh, 1.0 + clamp(su.w2.w * (0.8 * (length(s0.xy * wk) - wmean * 0.4) + 0.08 * roll + 0.06 * shv), -0.1, 0.18), mw);
  }
  let dens = f32(S0.w) / 255.0 * mix(mix(0.8, 1.0, smoothstep(0.0, 0.9, e0)), 1.0, full);
  let mo = swMottle(xz, S0.x);
  let fk = swFK(S0.x) * (1.0 - 0.3 * S2.y) * (1.0 - 0.55 * mw);
  let tuft = mix(1.0, 1.0 + 0.15 * (smoothstep(0.15, 0.85, F.x) * 1.6 - 0.9), S2.w * min(bu.p0.z, 1.0));
  R.e = vec4f(S1.y + bu.p4.z + (F.w - 0.5) * su.d.y * fk + mo.x + pa.x, S1.z * 2.0 * (1.0 + (F.z - 0.5) * su.d.z * fk) * mo.y * pa.y * tuft, keep, px);
  R.f = vec4f(4.0);
  if (e0 < 0.8) { R.f = vec4f(swEdge(o), swEdge(o + vec2f(C_, 0.0)), swEdge(o + vec2f(0.0, C_)), swEdge(o + C_)); }
  R.g = vec4f(inT, D.x, min(su.d.w, pow(1.0 / clamp(keep, 0.01, 1.0), su.a.w)));
  R.h = vec4f(select(9.0, S1.w * 1.2, S1.w < 0.99), D.y * 2.0 - 1.0, gsh, r2);
  R.i = vec4f((M3.xy - 0.5) * 2.0 * mw, M3.z, mw);
  R.j = vec4f(1.0, 0.0, R.c.w, swTy(S0.x, 0u).y * hs);
  R.k = vec4f(M4.y, shv * min(wk, 1.5), hs, 0.0);
  if (mw > 0.0) {
    R.j.x = M4.x; R.j.z = ${C.vis1}(p + vec3f(0.0, 0.75, 0.0)) * slp; R.j.w = mix(R.j.w, max(M4.w, 0.05) * bu.p4.y, 0.6 * mw);
  }
  let m = f32(S0.z) / 255.0;
  let nz = blN(xz / 3.1 + 0.37).x;
  let mb = select(saturate((m - nz) * 3.0 + 0.5) * step(0.01, m), 0.0, S0.x == S0.y);
  let nr = swNear(d);
  let mg = (1.0 - smoothstep(12.0, 20.0, d)) * S2.w * (1.0 - 0.6 * S2.x);
  R.h.w = r2 * 0.99 + 2.0 * round(mg * 15.0);
  if (mw > 0.0 && su.m1.z > 0.5) {
    for (var g_ = 0; g_ < 2; g_++) {
      let HG = su.hg[g_]; let hc = c - vec2i(HG.xy); let hn = i32(HG.z);
      if (hc.x >= 0 && hc.y >= 0 && hc.x < hn && hc.y < hn) {
        let tc = swCells[u32(HG.w) + u32(hc.y * hn + hc.x)];
        if (tc.y > 0u) {
          let ci = atomicAdd(&swA[20], 1u);
          if (ci < ${MAXC}u) {
            var Q = R; Q.a = vec4f(o.x - ${f(HERO_OFF)}, y, o.y - ${f(HERO_OFF)}, 1.0);
            Q.e = vec4f(0.5 + bu.p4.z, 1.0, 1.3, px); Q.f = vec4f(4.0);
            Q.g = vec4f(${f(HERO_OFF)}, ${f(HERO_OFF)}, f32(${TY.oats}u), 1.0);
            Q.h = vec4f(D.x, R.h.y, gsh, r2 * 0.99); Q.j.y = 1.0;
            Q.d = vec4f(s0.xy, s1.xy) * wk;
            Q.j.z = ${C.vis1}(p + vec3f(0.0, 1.0, 0.0)) * slp;
            swPut(Q, ci, tc, tc.y, select(0u, 1u, lpx > su.b.y));
          }
        }
      }
    }
  }
  if (mw > 0.5 && swIsM(S0.x) && su.m2.x > 0.0) {
    let fk2 = (1.0 - smoothstep(14.0, 24.0, dist)) * 0.3 * su.m2.x * dens;
    if (fk2 > 0.02) {
      let sc2 = (sc + vec2i(3, 5)) & vec2i(7);
      let inT2 = vec2f(sc2) * ${f(CELL)};
      var U = R;
      U.a = vec4f(o.x - inT2.x, y, o.y - inT2.y, max(hs, 0.5) * 0.62);
      U.g = vec4f(inT2, D.x, R.g.w);
      U.k = vec4f(0.2, shv * 0.4, U.a.w, 1.0);
      U.i = vec4f(R.i.xy * 0.5, R.i.zw);
      U.d = R.d * 0.5;
      swEmit(U, S0.x, u32(sc2.y * 8 + sc2.x), fk2, max(lod, 1u));
    }
  }
  let fillK = nr * (1.0 - mw) * mix(0.6 * (1.0 - smoothstep(4.0, 7.0, d)), 1.0, S2.w) * mix(swFillOf(S0.x), swFillOf(S0.y), mb) * dens;
  let give = 1.0 - 0.4 * fillK;
  if (mb < 0.97) { swEmit(R, S0.x, sub, (1.0 - mb) * dens * give, lod); }
  if (mb > 0.03) {
    var R2 = R;
    if (mw > 0.5) {
      let q = swTy(S0.x, 0u).y / swTy(S0.y, 0u).y;
      R2.a.w = hs * clamp(q * select(select(1.0, 0.8, S0.y == 0u), 1.35, q < 0.6), 0.3, 2.5);
    }
    swEmit(R2, S0.y, sub, mb * dens * give, lod);
  }
  if (fillK > 0.02) {
    let sc2 = (sc + vec2i(3, 5)) & vec2i(7);
    let inT2 = vec2f(sc2) * C_;
    var U = R;
    let body = swTy(S0.x, 0u).y * hs;
    U.a = vec4f(o.x - inT2.x, y, o.y - inT2.y, clamp(body / 0.07 * 0.65, 0.85, 1.4) * 1.05);
    U.g = vec4f(inT2, D.x, R.g.w);
    U.e.x = mix(R.e.x, 0.5, 0.1);
    U.e.y *= 0.7;
    U.h.w = fract(r2 + 0.5) * 0.99 + 2.0 * round(mg * 15.0) + 32.0;
    swEmit(U, 1u, u32(sc2.y * 8 + sc2.x), fillK, max(lod, select(2u, 1u, lpx < su.b.x * 1.3)));
  }
}`
  );
}

const KREC = /*wgsl*/ `
struct SK { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f };
`;
export function cardCull(C) {
  return (
    UNI +
    COMMON(C) +
    KREC +
    /*wgsl*/ `
@group(1) @binding(22) var<storage, read_write> swG: array<SK>;
@group(1) @binding(23) var<storage, read_write> swA: array<atomic<u32>>;
fn swRep(b: vec2i, l: u32) -> vec2i {
  var c = b;
  for (var i = l; i > 0u; i--) {
    let h = blH2(c, 500u + i); c = c * 2 + vec2i(i32(h & 1u), i32((h >> 1u) & 1u));
  }
  return c;
}
@compute @workgroup_size(8, 8) fn swCardCull(@builtin(global_invocation_id) id: vec3u) {
  let l = id.z; let W = su.kw[l];
  if (f32(id.x) >= W.z || f32(id.y) >= W.w) { return; }
  let b = vec2i(W.xy) + vec2i(id.xy);
  let c = swRep(b, l);
  let last = l == 3u;
  if (!last) { if (all(swRep(b >> vec2u(1u), l + 1u) == c)) { return; } }
  let hi = pow(0.25, f32(l)); let rank = mix(select(hi * 0.25, 0.0, last), hi, blR(blH2(c, 555u)));
  let h0 = blH2(c, 611u + u32(bu.tm.w)); let h1 = blHash(h0); let h2 = blHash(h1);
  let r0 = blR(h0); let r1 = blR(h1); let r2 = blR(h2);
  let xz = (vec2f(c) + vec2f(r0, r1)) * su.k.x;
  let uv = blUV(xz); if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return; }
  let eye = blEye(xz); let dh = length(xz - eye.xz) * bu.cam.w;
  if (dh > su.k.z || rank > swCardLam(dh) + 0.01) { return; }
  let e0 = swEdge(xz); if (e0 < r2 * 0.3) { return; }
  let y = gHeight(xz); let p = vec3f(xz.x, y, xz.y);
  let d = distance(p, eye) * bu.cam.w; let dist = distance(p, bu.cam.xyz);
  let lam = swCardLam(d);
  let M3 = swM3(xz); let mw = M3.w;
  let st = su.k.w * (0.8 + 0.4 * r2) * mix(1.0, 1.5, mw);
  let fade = saturate((lam - rank) / (0.45 * lam + 1e-4)) * smoothstep(st, st * 1.8, d) * (1.0 - smoothstep(120.0, 180.0, dist));
  if (fade <= 0.02) { return; }
  let grow = clamp(inverseSqrt(clamp(lam, 0.03, 1.0)), 1.0, 5.0);
  for (var i = 0; i < 5; i++) { if (dot(bu.pl[i].xyz, p) + bu.pl[i].w < -(1.0 + grow * su.k.x)) { return; } }
  let S0 = swS0(xz); let S1 = blE(xz, 6); let D = blE(xz, 3); let S2 = blE(xz, 7);
  let ty = select(S0.x, S0.y, fract(r0 * 7.7 + r2) < f32(S0.z) / 255.0);
  let T0 = swTy(ty, 0u); let T8 = swTy(ty, 8u);
  let F = blF(xz, clamp(log2(d * su.d.x / 0.047) + 1.0, 0.0, 5.0));
  var share = T8.z * mix(mix(0.55, 1.0, smoothstep(0.0, 0.5, F.x)) * mix(0.45, 1.0, smoothstep(st * 1.2, st * 2.6, d)), 1.0, S2.x);
  if (mw > 0.0) { share = mix(share, T8.z * mix(0.6, 1.0, smoothstep(st, st * 2.2, d)) * su.m1.w, mw); }
  let full = max(${C.refined ? 'blE(xz, 2).w' : '0.0'}, S2.x * 0.8);
  var hs = S1.x * 4.0 * bu.p4.y * max(0.4, 1.0 + (F.x - 0.5) * su.c.x * bu.p3.y * (1.0 - 0.4 * mw)) * (1.0 - 0.4 * M3.z) * mix(1.0, 1.0 + 0.12 * su.m2.w, mw * select(0.0, 1.0, swIsM(ty))) * mix(mix(0.5, 1.0, smoothstep(0.0, 1.2, e0)), 1.0, full);
  let pa = swPatch(xz, S2.w * (1.0 - 0.6 * S2.x)); hs *= pa.z;
  if (mw > 0.5 && ty != S0.x) {
    let q = swTy(S0.x, 0u).y / T0.y; hs *= clamp(q * select(1.0, 1.35, q < 0.6), 0.3, 2.5);
  }
  let ceil = select(9.0, S1.w * 1.2, S1.w < 0.99);
  hs = max(min(hs, ceil / max(T0.y * 1.1, 0.05)), min(hs, select(0.5, 0.25, swIsM(ty))));
  let slot = atomicAdd(&swA[1], 1u);
  if (slot >= ${MAXK}u) { atomicMin(&swA[1], ${MAXK}u); return; }
  let lp = p + vec3f(0.0, 0.3, 0.0);
  let g = 0.7;
  let slope = clamp(vec2f(gHeight(xz + vec2f(g, 0.0)) - y, gHeight(xz + vec2f(0.0, g)) - y) / g, vec2f(-1.5), vec2f(1.5));
  let L = gSunDir(); let gn = normalize(vec3f(-slope.x, 1.0, -slope.y));
  let sl = clamp(0.7 + 0.35 * dot(gn, L) / max(L.y, 0.3), 0.7, 1.25);
  var sw = vec2f(0.0); var gsh = 1.0;
  let wk = bu.p0.w * (1.0 - smoothstep(50.0, 110.0, d));
  if (wk > 0.01) {
    sw = bwSway(xz, r1, 0u, 1.2, bu.tm.x).xy * wk;
    gsh = 1.0 + clamp(su.w2.w * 1.5 * (length(sw) - bwG[0].w * wk), -0.25, 0.4) * min(1.0, swTy(ty, 1u).y);
    if (mw > 0.0) {
      sw = swMSway(xz, sw / wk, bu.tm.x, mw) * wk;
      gsh = mix(gsh, 1.0 + clamp(su.w2.w * (0.8 * (length(sw) - bwG[0].w * wk * 0.4) + 0.12 * swRoll(xz, bu.tm.x) * wk), -0.12, 0.22), mw);
    }
    sw *= swTy(ty, 1u).y;
  }
  var R: SK;
  R.a = vec4f(p, min(grow, 1.5 + max(e0, 0.0) * 2.0));
  let sv0 = ${C.vis1}(lp);
  R.b = vec4f(gAmbient(lp, vec3f(0.0, 4.0 + saturate(sv0), 0.0)), sv0 * (1.0 + 0.2 * (D.y * 2.0 - 1.0) * bu.p0.z) * sl * gsh * vk_giSwardSun(lp));
  var fk = swFK(ty);
  if (mw > 0.0) {
    fk *= 1.0 - 0.55 * mw;
    R.b = vec4f(R.b.rgb * mix(1.0, blE(xz, 9).x, saturate(su.m1.y * 0.8)), R.b.w * max(0.3, 1.0 + 0.4 * mw * (D.y * 2.0 - 1.0) * bu.p0.z * su.m1.y));
  }
  let mo = swMottle(xz, ty);
  let air = swAir(xz, p);
  R.c = vec4f(swAirDry(S1.y, air, S2.z, ty) + pa.x + bu.p4.z + (F.w - 0.5) * su.d.y * fk + mo.x, swAirTone(S1.z * 2.0, air, S2.z) * pa.y * (1.0 + (F.z - 0.5) * su.d.z * fk) * mo.y, f32(ty), fade * f32(S0.w) / 255.0 * share);
  R.d = vec4f(slope, hs, dist * bu.tm.z);
  R.e = vec4f(sw, r2, D.x);
  swG[slot] = R;
}`
  );
}

export function cardDraw(C) {
  return (
    UNI +
    COMMON(C) +
    KREC +
    /*wgsl*/ `
@group(1) @binding(22) var<storage, read> swG: array<SK>;
@group(1) @binding(23) var swCards: texture_2d_array<f32>;
@group(1) @binding(24) var swCS: sampler;
struct KV {
  @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) uv: vec4f, @location(2) d: vec4f, @location(3) s: vec4f, @location(4) t: vec3f
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> KV {
  let R = swG[ii]; let ci = vi / 4u; let cv = vi % 4u;
  let ty = u32(R.c.z); let T1 = swTy(ty, 1u); let T2 = swTy(ty, 2u); let T6 = swTy(ty, 6u); let T7 = swTy(ty, 7u);
  let T8 = swTy(ty, 8u);
  let h = blHash(u32(R.e.z * 16777215.0) + ci * 7919u); let h1 = blHash(h); let h2 = blHash(h1);
  let r0 = blR(h); let r1 = blR(h1); let r2 = blR(h2); let r3 = fract(r2 * 7.31 + r0);
  let grow = R.a.w;
  let ev = saturate((R.c.w * 1.3 - (f32(ci) + 0.5) / ${KPER}.0) / 0.3);
  let ang = f32(ci) * 2.4 + r0; let rad = sqrt((f32((ci * 5u) % ${KPER}u) + r1) / ${KPER}.0) * su.k.x * 0.65 * min(grow, 3.0);
  let o = vec2f(cos(ang), sin(ang)) * rad;
  let foot = R.a.xyz + vec3f(o.x, dot(R.d.xy, o) - 0.02, o.y);
  let F = blF(foot.xz, clamp(log2(R.d.w / 0.047) + 1.0, 0.0, 5.0));
  let V = normalize(bu.cam.xyz - foot);
  let sd = normalize(vec3f(V.z, 0.0, -V.x) + vec3f(1e-4, 0.0, 0.0));
  let big = min(pow(grow, 0.75), 2.8) * su.k2.z;
  let H = T7.w * R.d.z * (0.8 + 0.4 * r2) * (0.8 + 0.4 * F.x) * (1.0 + 0.4 * (big - 1.0)) * mix(0.4, 1.0, ev);
  let Wd = T7.z * big * (0.85 + 0.3 * r3) * ev * (1.0 + 0.5 * max(R.d.z - 1.3, 0.0));
  let sx = f32(cv & 1u) * 2.0 - 1.0; let up = f32(cv >> 1u);
  let back = -normalize(vec3f(V.x, 0.0, V.z) + vec3f(1e-4, 0.0, 0.0));
  let fo = sd * sx * Wd * 0.5;
  let lean = sd * (fract(r1 * 5.9) - 0.5) * select(0.4, 0.6, swIsM(ty)) * H;
  let w = foot + fo + vec3f(0.0, clamp(dot(R.d.xy, fo.xz), -H, H) * (1.0 - 0.5 * up), 0.0) + (vec3f(R.e.x * 0.8, 1.0, R.e.y * 0.8) * H + back * H * max(V.y, 0.0) * 0.8 + lean) * up;
  let L = gSunDir(); let cs = dot(V, L);
  let rough = select(select(1.0, 0.5, ty == 0u), 0.75, swIsM(ty));
  let tint = T6.rgb * R.c.y * T8.y * (1.0 + (fract(r2 * 5.3) - 0.5) * 0.24 * rough) * swLawnK(ty, swM3(foot.xz).w);
  let age = R.c.x + T8.x * 0.7 + ((fract(r1 * 9.1) - 0.5) * 0.16 + (F.w - 0.5) * 0.1 * bu.p4.x) * rough;
  let r = swMute(swR(age) * tint, ty); let tr = swMute(swT(age) * tint * bu.p0.y, ty);
  let cal = swCal(ty, max(V.y, 0.0)); let wg = swAggW(cs);
  let nb = mix(1.0, mix(0.4, 1.0, smoothstep(R.e.w - 0.08, R.e.w + 0.06, H * (0.2 + 0.5 * up))), min(1.0, bu.p0.z) * step(0.01, R.e.w));
  let g = bu.p0.x * T1.w * su.k2.x;
  let flank = 1.0 + 0.25 * rough * dot(sd, L) * sx * min(bu.p0.z, 1.3);
  let fsh = mix(1.0, mix(0.8, 1.12, smoothstep(F.y - 0.2, F.y + 0.25, F.x * 0.85)), saturate(su.c.x * 1.5) * min(bu.p3.y, 1.3));
  let tallK = smoothstep(0.24, 0.4, swTy(ty, 0u).y * R.d.z);
  var dep = mix(1.0, mix(mix(0.75, 0.6, tallK), mix(1.12, 1.45, tallK), up), min(bu.p1.y, 1.5) * rough);
  if (swIsM(ty)) {
    dep = mix(1.0, mix(select(0.7, 0.82, ty == ${TY.heath}u), select(1.15, 1.08, ty == ${TY.heath}u), up), min(bu.p1.y * su.m0.y, 1.5));
  }
  let d = ((r * wg.x + tr * wg.y) * mix(1.0, T2.z, saturate(bu.p0.z)) + swBounce(r, tr, T6.w)) * cal.rgb * gSunE() * R.b.w * nb * g * flank * fsh * dep;
  let s = swSky(r, tr, T2.w) * cal.a * R.b.rgb * g * dep;
  let layer = f32(ty * ${KV}u + (h >> 3u) % ${KV}u);
  let u = select(sx, -sx, (h & 2u) != 0u) * 0.5 + 0.5;
  let lod = clamp(log2(R.d.w * ${KC}.0 / max(H, 0.05)) - 0.7, 0.0, 5.0);
  let hue = clamp((swR(age + 0.2) - swR(age - 0.2)) / max(swR(age) * 0.4, vec3f(1e-3)), vec3f(-2.0), vec3f(4.0));
  let a = 1.0 - smoothstep(0.6, 0.9, V.y);
  return KV(gViewProj() * vec4f(w, 1.0), w, vec4f(u, 1.0 - up, layer, lod), vec4f(d, a), vec4f(s, su.k2.y * bu.p1.y * mix(0.6, 1.0, rough * 2.0 - 1.0)), hue);
}
@fragment fn fs(i: KV) -> GOut {
  let T = textureSampleLevel(swCards, swCS, i.uv.xy, i32(i.uv.z + 0.5), i.uv.w);
  let a = saturate((T.a - 0.22) * 2.8) * i.d.w;
  let k = i.s.w;
  let hue = clamp(1.0 + i.t * ((T.g - 0.5) * 1.6 * 0.7), vec3f(0.6), vec3f(1.5));
  let d = i.d.rgb * max(0.0, 1.0 + (T.r * 2.5 - 1.0) * k);
  let s = i.s.rgb * max(0.0, 1.0 + (T.b * 2.5 - 1.0) * k);
  return ${C.lit ? 'gOutAL((d + s) * hue, a, i.w, i.w, d.y / max(d.y + s.y, 1e-5))' : 'gOutA((d + s) * hue, a, i.w, i.w)'};
}`
  );
}

export function swardDraw(C) {
  let o = 0;
  const offs = LODS.map((l) => {
    const r = o;
    o += l[2];
    return r;
  });
  return (
    UNI +
    COMMON(C) +
    REC +
    /*wgsl*/ `
@group(1) @binding(22) var<storage, read> swF: array<vec4u>;
@group(1) @binding(23) var<storage, read> swC: array<SC>;
@group(1) @binding(24) var<storage, read> swK: array<vec4u>;
@group(1) @binding(25) var<storage, read> swL: array<u32>;
${C.vout ? 'struct SV { @builtin(position) pos: vec4f, @location(0) m: vec4f, @location(1) c: vec4f };' : 'struct SV { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) pw: vec3f, @location(2) c: vec4f, @location(3) uv: vec3f };'}
fn swOff(w: u32) -> vec3f { return (vec3f(f32(w & 1023u), f32((w >> 10u) & 1023u), f32((w >> 20u) & 1023u)) / 1023.0 * 2.0 - 1.0) * ${f(OFF)}; }
fn swS8(w: u32) -> f32 { return f32(i32(w << 24u) >> 24u) / 127.0; }
fn swU8(w: u32) -> f32 { return f32(w & 255u) / 255.0; }
fn swProf(m: u32, t: f32) -> f32 {
  if (m == 0u) { return (0.75 + 0.25 * min(1.0, t * 4.0)) * (1.0 - 0.85 * t * t * t); }
  if (m == 1u || m == 7u) { return 1.0 - 0.4 * t; }
  if (m == 3u) { return 1.0 - 0.7 * t * t; }
  if (m == 4u) { return 1.0 - 0.5 * t * t; }
  if (m == 5u) { return 1.0 - 0.6 * t; }
  if (m == 10u) { return 1.0 - 0.75 * t; }
  if (m == 13u) { return (0.6 + 0.4 * min(1.0, t * 3.0)) * (1.0 - 0.92 * t * t * t); }
  if (m == 11u) { return (0.7 + 0.3 * min(1.0, t * 3.0)) * (1.0 - 0.9 * t * t); }
  return 0.35 + 0.65 * sin(3.14159 * min(0.97, 0.15 + t * 0.8));
}
fn swAlong(v: vec3f, t: f32) -> f32 { return mix(mix(v.x, v.y, saturate((t - ${f(LT[0])}) / ${f(LT[1] - LT[0])})), v.z, saturate((t - ${f(LT[1])}) / ${f(LT[2] - LT[1])})); }
fn swBi(v: vec4f, u: vec2f) -> f32 { return mix(mix(v.x, v.y, u.x), mix(v.z, v.w, u.x), u.y); }

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SV {
  var none: SV; none.pos = vec4f(0.0, 0.0, -2.0, 1.0);
  let lod = vi >> 16u; let fi = (vi >> 4u) & 0xfffu; let fv = vi & 15u;
  var segs = ${LODS[0][0]}.0; var base = ${offs[0]}u;
  ${LODS.slice(1)
    .map((l, i) => `if (lod == ${i + 1}u) { segs = ${l[0]}.0; base = ${offs[i + 1]}u; }`)
    .join('\n  ')}
  let K = swK[base + ii];
  if (fi >= (K.z & 255u)) { return none; }
  let R = swC[K.x];
  let id = K.y + fi;
  let rank = (f32((K.z >> 8u) + fi) + 0.5) / f32(K.w & 0xffffffu);
  let ev = saturate((R.e.z - rank) / (0.3 * R.e.z));
  if (ev <= 0.0) { return none; }
  let A = swF[id * 2u]; let B = swF[id * 2u + 1u];
  let ty = u32(R.g.z); let T0 = swTy(ty, 0u); let T1 = swTy(ty, 1u);
  let root = vec3f(f32(A.x & 0xffffu) / 65535.0 * ${f(TILE)}, f32(i32(A.y << 16u) >> 16u) / 32767.0 * 0.5, f32(A.x >> 16u) / 65535.0 * ${f(TILE)});
  let cu = (root.xz - R.g.xy) / ${f(CELL)};
  let under = R.h.w >= 32.0;
  let hw_ = R.h.w - select(0.0, 32.0, under);
  let mg = floor(hw_ * 0.5) / 15.0;
  let rnd = blR(blHash(id * 2654435761u + u32((hw_ - floor(hw_ * 0.5) * 2.0) * 65535.0)));
  //
  var grow = ev;
  if (R.f.x < 3.9) {
    var e = swBi(R.f, cu) + (rnd - 0.5) * 0.35;
    if (R.i.w > 0.5) { let rn = blN((R.a.xz + root.xz) / 5.0 + 0.17); e += (rn.y - 0.5) * 0.7 + (rn.w - 0.5) * 0.4; if (e < -0.12) { return none; } grow *= mix(0.55, 1.0, smoothstep(-0.12, 0.6, e)); }
    else { if (e < -0.08) { return none; } grow *= mix(0.6, 1.0, smoothstep(-0.08, 0.35, e)); }
  }
  let hw0 = f32((A.y >> 16u) & 255u) / 20000.0; let mat = (A.y >> 24u) & 15u;
  let glume = mat == 8u || mat == 9u || mat == 12u;
  let isHead = mat == 2u || mat == 6u || glume;
  let stem = isHead || mat == 1u || mat == 10u;
  let hero = R.j.y > 0.5; let mead = swIsM(ty); let mw = R.i.w;
  //
  let tstem = mead && !hero && (stem || root.y > 0.05);
  if (tstem) {
    let g_ = fract(swU8(B.w >> 8u) * 7.31 + fract(R.a.x * 0.37 + R.a.z * 0.61));
    let dm = distance(R.a.xyz + root, bu.cam.xyz);
    let nearS = select(0.0, 0.6, ty == ${TY.heath}u || ty == ${TY.rough}u);
    if (R.k.w > 0.5 || g_ > mix(nearS, 1.0, smoothstep(11.0, 18.0, dm)) * su.m1.z + (1.0 - su.m1.z)) { return none; }
  }
  //
  var t0 = f32(fv >> 1u) / segs;
  if (segs > 2.5) { t0 = 1.0 - pow(1.0 - t0, 1.35); }
  let t = mix(select(0.2 * smoothstep(0.006, 0.012, R.e.w), 0.0, stem), 1.0, t0);
  let pointed = segs > 2.5;
  let side = select(f32(fv & 1u) * 2.0 - 1.0, 0.0, pointed && t > 0.999);
  //
  let clumpy = select(0.0, mg, ty > 1u && ty != 5u);
  var sxz = (1.0 + 0.35 * max(R.a.w - 1.5, 0.0)) * (1.0 - select(0.25 * clumpy, 0.0, stem || mat == 4u));
  if (mead) { sxz = mix(1.0, R.a.w, 0.8); if (!stem && mat != 4u && root.y < 0.05) { sxz *= mix(1.0, mix(1.0, 0.65, R.k.x), saturate(su.m2.z) * mw); } }
  var sy = R.a.w;
  if (tstem) { sy = min(sy, 1.1); sxz = min(sxz, 1.0); }
  let sc = select(vec3f(sxz, sy, sxz) * mix(0.4, 1.0, grow), vec3f(${f(HERO_SCALE)}), hero);
  var p1 = swOff(A.z) * sc; var p2 = swOff(A.w) * sc; var p3 = swOff(B.x) * sc;
  let flex = swU8(B.z >> 8u);
  var ry = root.y * sy * select(1.0, ${f(HERO_SCALE)}, hero); var ro = vec2f(0.0);
  //
  var grp = rnd;
  if (hero) { grp = swU8(B.w >> 8u); }
  if (mead && !hero && mw > 0.0) {
    let lk = fract(swU8(B.w >> 8u) * 3.17 + fract(R.a.x * 0.37 + R.a.z * 0.61));
    var fl = R.i.xy;
    //
    if (!stem && root.y < 0.05 && lod < 2u) { let M3v = swM3(R.a.xz + root.xz); fl = (M3v.xy - 0.5) * 2.0 * mw; }
    let fll = length(fl); let fd = fl / max(fll, 1e-3);
    //
    let th = blH2(vec2i(floor((R.a.xz + root.xz) / 0.28)), 71u);
    let t1 = blR(th); let t2 = blR(blHash(th)); let t3 = fract(t1 * 13.7 + t2 * 3.1);
    let ta = t1 * 6.2832 + (lk - 0.5) * 1.2;
    let upright = t3 < 0.15 + 0.4 * R.k.x;
    let own = vec2f(cos(ta), sin(ta)) * select(0.15 + 0.3 * t2, 0.06 * t2, upright);
    let k = (0.8 + 0.4 * select(rnd, 0.5, stem)) * su.m0.x;
    let lg = R.i.z * (0.5 + 0.5 * lk);
    let rigid = stem || root.y > 0.05;
    var sh = (fl * 0.45 + own * mw) * k;
    sh *= min(1.0, 0.55 / max(length(sh), 1e-3));
    sh = select(sh, fl * 0.2 * su.m0.x, rigid) + fd * lg * select(0.6, 0.3, rigid);
    let sl_ = min(length(sh), 1.0);
    let ys = (1.0 - 0.25 * sl_ * sl_) * (1.0 - 0.35 * min(lg, 1.0)) * select(0.88 + 0.24 * fract(lk * 5.3), 1.0, rigid);
    if (upright && !rigid) { let q_ = mix(1.0, 0.6, saturate(su.m2.z) * mw); p1 = vec3f(p1.x * q_, p1.y, p1.z * q_); p2 = vec3f(p2.x * q_, p2.y, p2.z * q_); p3 = vec3f(p3.x * q_, p3.y, p3.z * q_); }
    ry *= ys;
    //
    let o1 = sh * max(ry, 0.0);
    let H_ = max(max(p3.y, p2.y), 0.05);
    var b1 = sh * H_ * 0.18; var b2 = sh * H_ * 0.55; var b3 = sh * H_ * 1.05;
    if (rigid) { b1 = sh * max(p1.y, 0.0) + o1; b2 = sh * max(p2.y, 0.0) + o1; b3 = sh * max(p3.y, 0.0) + o1; }
    p1 = vec3f(p1.x + b1.x, p1.y * ys, p1.z + b1.y);
    p2 = vec3f(p2.x + b2.x, p2.y * ys, p2.z + b2.y);
    p3 = vec3f(p3.x + b3.x, p3.y * ys, p3.z + b3.y);
    ro = o1;
  }
  let u = 1.0 - t;
  let q = p1 * (3.0 * u * u * t) + p2 * (3.0 * u * t * t) + p3 * (t * t * t);
  var T = normalize(p1 * (u * u) + (p2 - p1) * (2.0 * u * t) + (p3 - p2) * (t * t) + vec3f(0.0, 1e-5, 0.0));
  let gy = swBi(R.b, clamp(cu, vec2f(0.0), vec2f(1.0)));
  let foot = R.a.xyz + vec3f(root.x + ro.x, ry + gy, root.z + ro.y);
  //
  let hy = max(ry + q.y, 0.0);
  var fr_ = rnd;
  if (stem) { fr_ = blR(blH2(vec2i(floor(foot.xz / 0.25)), 5u)); }
  if (hero) { fr_ = grp; }
  let wl = length(R.d.xy);
  let amp = (0.2 * wl + 0.015 * step(1e-4, wl)) * flex;
  let fq = 5.0 + 4.0 * fr_;
  let p0_ = fr_ * 6.283 + bu.tm.x * fq; let p1_ = fr_ * 6.283 + bu.tm.y * fq;
  var kk = hy * flex * select(0.6 + 0.4 * t, 1.0, stem) * (0.8 + 0.4 * fract(fr_ * 7.3));
  //
  if (hero) { kk = hy * flex * (0.5 + 0.5 * saturate(hy / 0.9)) * (0.7 + 0.6 * fract(fr_ * 7.3)); }
  var n0 = vec2f(sin(p0_), cos(p0_ * 0.8)) * amp; var n1 = vec2f(sin(p1_), cos(p1_ * 0.8)) * amp;
  if (mead && lod > 1u) { n0 *= 0.5; n1 *= 0.5; }
  else if (mead) {
    //
    let on = step(1e-4, wl) * flex * su.m2.y;
    let na = select(0.012 + 0.05 * R.k.y, 0.035 + 0.05 * R.k.y, stem || hero) * on;
    let ns = select(fract(fr_ + swU8(B.w >> 8u)), fr_, hero || stem);
    n0 = swNod(ns, bu.tm.x) * na; n1 = swNod(ns, bu.tm.y) * na;
  }
  let b0 = (R.d.xy + n0) * kk; let b1 = (R.d.zw + n1) * kk;
  let ih = 0.5 / max(hy, 0.05);
  let w0 = foot + q + vec3f(b0.x, -dot(b0, b0) * ih, b0.y);
  let w1 = foot + q + vec3f(b1.x, -dot(b1, b1) * ih, b1.y);
  T = normalize(T + vec3f(R.d.x, 0.0, R.d.y) * flex * 0.8);
  let V = normalize(bu.cam.xyz - w0); let L = gSunDir();

  //
  let roll = swU8(B.y >> 16u); let twist = swS8(B.y >> 24u) * 4.0;
  var lean = p3.xz; if (dot(lean, lean) < 1e-6) { lean = vec2f(roll - 0.5, 0.3); }
  lean = normalize(lean);
  var S0 = vec3f(-lean.y, 0.0, lean.x); S0 = normalize(S0 - T * dot(S0, T) + vec3f(1e-5, 0.0, 0.0));
  let ang = (roll - 0.5) * 2.2 + twist * t;
  let S = S0 * cos(ang) + cross(S0, T) * sin(ang);
  var N = cross(S, T);
  if (dot(N, V) < 0.0) { N = -N; }

  let M0 = swTab[mat * 3u]; let M1 = swTab[mat * 3u + 1u]; let lo = swTab[mat * 3u + 2u].x;
  let lawn = ty == 0u;
  let lam = T1.z * M1.y * select(1.0, mix(1.0, 0.7, smoothstep(0.002, 0.006, R.e.w)), lawn);
  //
  let px = R.e.w;
  let pr = select(max(swProf(mat, t), 0.7), swProf(mat, t), pointed);
  let comp = select(0.95, segs / (segs - 0.5) * 1.1, pointed);
  var hw = hw0 * pr * select(R.g.w, min(R.g.w, 1.8), isHead) * ev * comp;
  if (mead && !hero && !stem) { hw *= mix(1.0, clamp(R.a.w, 0.7, 1.3), 0.3); }
  hw = max(hw, min(px * su.b.w * (0.5 + 0.5 * pr) * ev * comp, hw0 * R.g.w * 6.0 + px * 0.4));
  if (hero && glume) { hw = max(hw, px * 0.75); }
  //
  let farH = select(0.0, smoothstep(0.004, 0.012, px), stem && !hero);
  hw *= 1.0 - select(0.15, 0.3, isHead) * farH;
  //
  var Sv = normalize(cross(T, V) + vec3f(1e-5, 0.0, 0.0));
  if (dot(Sv, S) < 0.0) { Sv = -Sv; }
  let face = mix(1.0, 0.35, lam * (1.0 - smoothstep(1.0, 3.0, px / max(hw0 * 2.0, 1e-5))));
  let off = normalize(mix(S, Sv, face)) * (hw * side);

  // colour. Coarse ribbons are lit from the part of the fibre that shows.
  var tl_ = mix(t, 0.2 + 0.7 * t, smoothstep(0.007, 0.014, px));
  tl_ = select(mix(tl_, 0.5, 0.1), mix(tl_, 1.0, select(0.25, 0.35, segs > 3.5) * t0), pointed);
  let T8 = swTy(ty, 8u);
  let ck = select(0.0, 0.2 * mg * select(1.0, 0.0, ty == 1u), !stem);
  let ao = mix(swS8(B.y) * 0.8, T8.x, ck);
  var age = swAge(M1, lo, R.e.x, ao, tl_, swU8(B.z) * (1.0 - 0.7 * ck));
  //
  if (mat == 11u || mat == 13u) { age += (tl_ - 0.65) * 0.18; }
  let tn = max(0.2, 1.0 + (mix(swU8(B.y >> 8u) * 2.0, T8.y, ck) - 1.0) * bu.p1.y) * R.e.y;
  let tint = M0.rgb * swTy(ty, 6u).rgb * tn * swLawnK(ty, mw);
  var r = swR(age) * tint; var tr = swT(age) * tint * M0.w * bu.p0.y;
  if (!glume && mat != 10u && !isHead) { r = swMute(r, ty); }
  if (mat >= 8u) {
    tr = swT(age) * tint * mix(1.0, M0.w, su.m0.z) * bu.p0.y;
    if (!glume && mat != 10u) { tr = swMute(tr, ty); }
    //
    let tot = r + tr; let lim = min(vec3f(1.0), vec3f(0.85) / max(tot, vec3f(1e-4)));
    r *= lim; tr *= lim;
  }
  let lw = swL[id];
  var tau = swAlong(vec3f(swU8(lw), swU8(lw >> 8u), swU8(lw >> 16u)) * ${f(TAUMAX)}, tl_);
  if (lawn) { tau = mix(tau, 0.8, 0.15 * smoothstep(0.002, 0.006, R.e.w)); }
  if (ck > 0.0) { tau = mix(tau, mix(1.6, 0.5, tl_), 0.6 * ck); }
  var sky = swAlong(vec3f(swU8(B.z >> 16u), swU8(B.z >> 24u), swU8(B.w)), tl_);
  //
  var nb = mix(1.0, mix(0.4, 1.0, smoothstep(R.h.x - 0.08, R.h.x + 0.06, hy)), min(1.0, bu.p0.z) * step(0.01, R.h.x));
  var sunv = R.c.w * nb * (1.0 + 0.2 * R.h.y * bu.p0.z) * R.h.z;
  var tallK = smoothstep(0.26, 0.42, T0.y * R.a.w);
  if (mw > 0.0) {
    let sk = su.m1.y * min(1.0, bu.p0.z);
    let nb2 = select(mix(1.0, mix(0.4, 1.0, smoothstep(R.h.x - 0.12, R.h.x + 0.08, hy)), saturate(sk) * step(0.01, R.h.x)), 1.0, hero);
    let up = saturate((hy - 0.25) / select(0.5, 0.7, hero));
    let sv2 = mix(R.c.w, R.j.z, up) * nb2 * max(0.4, 1.0 + 0.4 * R.h.y * sk * (1.0 - 0.6 * up)) * R.h.z;
    sunv = mix(sunv, sv2, mw);
    sky *= mix(1.0, R.j.x, saturate(sk) * (1.0 - 0.7 * up));
    //
    if (!hero) { tau *= 1.0 - 0.2 * R.i.z; }
    if (R.k.w > 0.5) { tau += 0.8; sky *= 0.8; }
  }
  if (mead) { tallK = 0.0; }
  let E0 = gSunE() * sunv;
  let E = E0 * swVis(tau) * max(0.2, 1.0 + (swU8(lw >> 24u) * 2.0 - 1.0) * bu.p0.z * select(1.0, 1.5, lawn) * (1.0 - ck)) * mix(1.0, mix(0.8, 1.35, smoothstep(0.3, 1.0, t)), tallK);
  let sp = T0.w * M1.z * bu.p1.w * mix(1.0, 0.6, saturate(age)) * (1.0 - 0.6 * ck);
  let nearK = 1.0 - smoothstep(0.004, 0.012, px);
  //
  let n = normalize(N - S * (side * T1.x * M1.y * nearK));
  let rough = M1.w + 0.15 * smoothstep(0.003, 0.02, px);
  let ndl = dot(n, L); let cs = dot(V, L); let tl = dot(T, L);
  var wgt = swFibW(ndl, tl, cs, lam);
  //
  if (glume || mat == 10u) { let fw = saturate(-cs); wgt.y *= mix(1.0, 0.95 + 0.35 * fw * fw, saturate(su.m0.z)); }
  //
  let H = normalize(L + V);
  let th = dot(T, H); let r2 = rough * rough;
  let ex = 0.5 / (r2 * r2 + 0.02);
  let vh = 1.0 - saturate(dot(V, H)); let vh2 = vh * vh;
  let fr = 0.04 + 0.3 * vh2 * vh2 * vh;
  let lobe = mix(pow(sqrt(max(0.0, 1.0 - th * th)), ex * 2.0) * 0.6, pow(saturate(dot(n, H)), ex) * saturate(ndl * 4.0), lam);
  let d = (r * wgt.x + tr * wgt.y + lobe * fr * (ex + 2.0) * 0.125 * sp) * E + swBounce(r, tr, swMS(tau)) * E0;
  let nv = 1.0 - saturate(dot(n, V)); let nv2 = nv * nv;
  let s = (swSky(r, tr, sky) * (0.8 + 0.3 * n.y) + sky * sky * (0.02 + 0.12 * nv2 * nv2) * sp * 0.5) * R.c.rgb;
  //
  var deep = mix(1.0, mix(0.75, 1.12, smoothstep(0.1, 0.8, select(t, 0.4 + 0.6 * t, isHead))), mg * min(bu.p0.z, 1.0));
  //
  if (mead) { let rel = hy / max(R.j.w, 0.12); deep = max(0.3, 1.0 + (mix(0.55, 1.1, smoothstep(0.15, 1.3, rel)) - 1.0) * su.m0.y * min(bu.p0.z, 1.2) * select(select(1.0, 0.6, ty == ${TY.heath}u), select(0.6, 0.0, glume), hero)); }
  var c = (d + s) * bu.p0.x * T1.w * (1.0 - 0.1 * farH) * deep;
  if (bu.p2.x > 0.5) {
    if (bu.p2.x < 1.5) { c = vec3f(f32(lod == 0u), f32(lod == 1u), f32(lod >= 2u)); }
    else if (bu.p2.x < 2.5) { c = vec3f(swVis(tau)); }
    else { c = vec3f(f32(ty & 1u), f32((ty >> 1u) & 1u), f32((ty >> 2u) & 1u)) * 0.6 + 0.1; }
  }
  let w = w0 + off;
${
  C.vout
    ? `  //
  let hs_ = round(nearK * select(1.0, 0.5, hero && glume) * 31.0);
  let pat = select(nearK * M1.y, select(0.0, -(1.0 + t * select(7.0, 2.0, hero && glume) + rnd * 3.0 + 16.0 * hs_), hs_ > 0.0), isHead);
  return SV(gViewProj() * vec4f(w, 1.0), vec4f(gVertMotion(w, w1 + off), side, pat), vec4f(gVertColor(c, w), saturate(d.y / max(d.y + s.y, 1e-5))));
}
@fragment fn fs(i: SV) -> GOut {
  let q = -i.m.w; let hs_ = floor(q / 16.0);
  let kh = (0.5 * fract(q - 1.0 - hs_ * 16.0 + select(0.0, 0.5, i.m.z > 0.0)) - 0.3) * (hs_ / 31.0);
  let km = 0.1 * (1.0 - smoothstep(0.0, 0.3, abs(i.m.z))) * i.m.w;
  let k = 1.0 + select(km, kh, q > 0.0);
  return gOutV(i.c.rgb * k, i.m.xy, i.c.a, i.pos);
}`
    : `  //
  let uv = select(vec3f(side, t, nearK * M1.y), vec3f(side, t * select(7.0, 2.0, hero && glume) + rnd * 3.0 + 2.0, -nearK * select(1.0, 0.5, hero && glume)), isHead);
  return SV(gViewProj() * vec4f(w, 1.0), w, w1 + off, vec4f(c, d.y / max(d.y + s.y, 1e-5)), uv);
}
@fragment fn fs(i: SV) -> GOut {
  var k = 1.0;
  if (i.uv.z < 0.0) { k = 1.0 + (0.5 * fract(i.uv.y + select(0.0, 0.5, i.uv.x > 0.0)) - 0.3) * -i.uv.z; } //
  else { k = 1.0 + 0.1 * (1.0 - smoothstep(0.0, 0.3, abs(i.uv.x))) * i.uv.z; } //
  return ${C.lit ? 'gOutL(i.c.rgb * k, i.w, i.pw, i.c.a)' : 'gOut(i.c.rgb * k, i.w, i.pw)'};
}`
}`
  );
}
export const chunkTotal = () => LODS.reduce((a, l) => a + l[2], 0);

export function swardDrape(C, cut) {
  return (
    UNI +
    COMMON(C) +
    /*wgsl*/ `
@group(1) @binding(7) var<storage, read> bRing: array<vec4f>;
@group(1) @binding(22) var swMap: texture_2d_array<f32>;
@group(1) @binding(23) var swFloor: texture_2d_array<f32>;
@group(1) @binding(24) var swLow: texture_2d_array<f32>;
struct DV {
  @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) l: vec4f, @location(3) g: vec4f
};
fn swFar(d: f32) -> f32 { let k = swKeep(d); return 1.0 - smoothstep(0.0, su.w2.x, k); }
fn swTop(xz: vec2f) -> vec2f {
  let p0 = vec3f(xz.x, gHeight(xz), xz.y); let dist = distance(p0, bu.cam.xyz);
  let d = distance(p0, blEye(xz)) * bu.cam.w;
  let fm = swFar(d);
  var lift = min(0.006 + dist * mix(0.0006, 0.0012, fm), 0.3);
  if (fm > 0.0) {
    let S0 = swS0(xz); let S1 = blE(xz, 6);
    lift += swTy(S0.x, 0u).y * S1.x * 4.0 * 0.3 * fm * smoothstep(0.0, 1.0, swEdge(xz));
  }
  return vec2f(p0.y + lift, fm);
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> DV {
  let R = bRing[ii]; let M = ${C.tileN + 1}u; let E = ${C.tileN}u;
  let gi = vi % M; let gj = vi / M; let bits = u32(R.w);
  let xz = R.xy + vec2f(f32(gi), f32(gj)) * R.z;
  var T = swTop(xz);
  var st = vec2f(0.0);
  if ((gi & 1u) == 1u && ((gj == 0u && (bits & 1u) != 0u) || (gj == E && (bits & 2u) != 0u))) { st = vec2f(R.z, 0.0); }
  if ((gj & 1u) == 1u && ((gi == 0u && (bits & 4u) != 0u) || (gi == E && (bits & 8u) != 0u))) { st = vec2f(0.0, R.z); }
  if (dot(st, st) > 0.0) { T.x = 0.5 * (swTop(xz - st).x + swTop(xz + st).x); }
  let w = vec3f(xz.x, T.x, xz.y); let dist = distance(w, bu.cam.xyz); let d = distance(w, blEye(xz)) * bu.cam.w;
  let s = max(R.z, 0.7); let y = gHeight(xz);
  let n = normalize(vec3f(y - gHeight(xz + vec2f(s, 0.0)), s, y - gHeight(xz + vec2f(0.0, s))));
  var gust = 0.5; if (d < 250.0) { gust = bwGust(xz, bu.tm.x); }
  let clip = gPullClip(w, min(0.01 + dist * mix(0.0012, 0.004, smoothstep(40.0, 120.0, d)), 0.7));
  let lp = w + vec3f(0.0, 0.25 + dist * 0.002, 0.0);
  return DV(clip, w, n, vec4f(gAmbient(lp, vec3f(0.0, 8.0, 0.0)), gSunVis(lp)), vec4f(T.y, gust, d, 0.0));
}
@group(1) @binding(25) var swSmp: sampler;
var<private> swD: vec3f; var<private> swS: vec3f;
fn swCanopy(ty: u32, A: vec4f, dry: f32, wg: vec2f, vy: f32, calm: f32) {
  let T1 = swTy(ty, 1u); let T2 = swTy(ty, 2u); let T6 = swTy(ty, 6u); let T8 = swTy(ty, 8u);
  let k = bu.p1.y * calm;
  let age = dry + mix(T8.x, (A.x - 0.5) * 1.6, mix(0.5, 1.0, calm));
  let tint = T6.rgb * max(0.2, 1.0 + (A.w * 2.0 - 1.0) * k);
  let r = swMute(swR(age) * tint, ty); let tr = swMute(swT(age) * tint * bu.p0.y, ty);
  let vis = max(0.0, mix(T2.z, A.y * 1.5, k)); let sky = max(0.0, mix(T2.w, A.z, k));
  let cal = swCal(ty, vy);
  let ms = T6.w * clamp(1.0 - 0.8 * (vis - T2.z), 0.5, 1.4);
  swD = ((r * wg.x + tr * wg.y) * mix(1.0, vis, saturate(bu.p0.z)) + swBounce(r, tr, ms)) * cal.rgb * T1.w;
  swS = swSky(r, tr, sky) * cal.a * T1.w;
}
@fragment fn fs(i: DV) -> GOut {
  let xz = i.w.xz;
  let dx0 = dpdx(xz); let dy0 = dpdy(xz);
  let lx = length(dx0); let ly = length(dy0);
  let fpm = sqrt(lx * ly);
  var edge = 4.0;
  ${cut ? 'edge = swEdge(xz); if (edge < -0.4) { discard; }' : ''}
  let V = normalize(bu.cam.xyz - i.w); let L = gSunDir(); let wg = swAggW(dot(V, L)); let vy = max(V.y, 0.0);
  let fm = i.g.x;
  let wn = blN(xz / 7.0);
  var S0 = swS0(xz + (wn.zw - 0.5) * 0.9);
  var S1 = blE(xz, 6); let D = blE(xz, 3);
  if (su.w2.y > 0.5) {
    let q = u32(clamp(floor((xz.y - su.w2.z) / 1.5), 0.0, 7.0)); S0 = vec4u(q, q, 0u, 255u);
    S1 = vec4f(0.25, swTy(q, 0u).x, 0.5, 1.0);
  }
  let m = f32(S0.z) / 255.0;
  let bl = smoothstep(0.15, 0.6, fpm);
  let pickB = select((blN(xz / 3.1 + 0.37).x < m), (m > 0.5), (bl > 0.5));
  let ty = select(S0.x, S0.y, pickB);
  let T0 = swTy(ty, 0u); let T2 = swTy(ty, 2u); let T7 = swTy(ty, 7u);
  let flod = clamp(log2(fpm / ${f(24 / 512)}), 0.0, 8.0);
  let F = blF(xz, flod);
  var mo = vec2f(0.0, 1.0); if (fpm < 0.3) { mo = swMottle(xz, ty); }
  let S2 = blE(xz, 7);
  let air = swAir(xz, i.w);
  let mw = swM3(xz).w;
  let fk = swFK(ty) * (1.0 - 0.3 * S2.y) * (1.0 - 0.55 * mw);
  let pa = swPatch(xz, S2.w * (1.0 - 0.6 * S2.x) * (1.0 - air.x));
  let dry = swAirDry(S1.y, air, S2.z, ty) + bu.p4.z + (F.w - 0.5) * su.d.y * fk + mo.x + pa.x;
  let tone = swAirTone(S1.z * 2.0, air, S2.z) * (1.0 + (F.z - 0.5) * su.d.z * fk) * mo.y * pa.y;
  var off = vec2f(0.0); if (su.c.w > 0.5 && fpm < 0.25) { off = vec2f(swRegion(xz)) * ${f(CELL)}; }
  var uv = (xz + off) / ${f(TILE)};
  let gn = normalize(i.n); let ndv = max(dot(V, gn), 0.0);
  let graze = 1.0 - smoothstep(0.1, 0.4, ndv);
  let nb0 = mix(1.0, mix(0.4, 1.0, smoothstep(D.x - 0.08, D.x + 0.06, 0.02)), min(1.0, bu.p0.z) * step(0.01, D.x));
  let face = max(0.3, 1.0 + (0.2 + 0.35 * mw * su.m1.y) * (D.y * 2.0 - 1.0) * bu.p0.z);
  let E = gSunE() * i.l.w * face;
  let relief = T0.z * S1.x * 4.0 * bu.p3.z * fm * (1.0 - smoothstep(0.03, 0.12, fpm)) * smoothstep(0.1, 0.3, ndv);
  let clod = max(0.0, log2(fpm / ${f(TILE / CN)}));
  if (relief > 0.01) {
    let lodm = min(clod + 1.0, 8.0);
    let stepv = -V.xz / max(V.y, 0.2) * relief / 3.0 / ${f(TILE)};
    var hit = uv; var hp = 1.0; var fp = textureSampleLevel(swMap, swSmp, uv, i32(ty), lodm).z;
    for (var s = 1; s <= 3; s++) {
      let hr = 1.0 - f32(s) / 3.0; let q = uv + stepv * f32(s);
      let G = textureSampleLevel(swMap, swSmp, q, i32(ty), lodm).z;
      if (G >= hr) {
        let t = saturate((hp - fp) / max(1e-3, (hp - fp) + (G - hr))); hit = q - stepv * (1.0 - t); break;
      }
      hp = hr; fp = G; hit = q;
    }
    uv = hit;
  }
  let lim = max(lx, ly) * 0.25;
  let ax = dx0 * max(1.0, lim / max(lx, 1e-6)); let ay = dy0 * max(1.0, lim / max(ly, 1e-6));
  let A = textureSampleGrad(swMap, swSmp, uv, i32(ty), ax / ${f(TILE)}, ay / ${f(TILE)});
  let hide = max(S2.w * (1.0 - smoothstep(10.0, 18.0, i.g.z)), mw * (1.0 - smoothstep(14.0, 24.0, i.g.z)));
  swCanopy(ty, A, dry, wg, vy, (1.0 - 0.6 * graze * fm) * (1.0 - 0.4 * hide));
  var cd = swD * swLawnK(ty, mw); var csk = swS * swLawnK(ty, mw);
  var dl = vec3f(0.0); var sl = vec3f(0.0); var hgt = A.z;
  if (fm < 0.999) {
    let low = textureSampleLevel(swLow, bRep, uv, i32(ty), 0.0);
    let fu = xz / 1.2; let gx2 = ax / 1.2; let gy2 = ay / 1.2;
    let th = textureSampleGrad(swFloor, swSmp, fu, 0, gx2, gy2);
    var fl = th; var isM = 0.0;
    if (low.x > 0.1) {
      let mo = textureSampleGrad(swFloor, swSmp, fu.yx + 0.31, 1, gx2.yx, gy2.yx);
      isM = smoothstep(0.35, 0.7, low.x + (mo.z - 0.45) * 0.9 - 0.15) * 0.6;
      fl = mix(th, mo, isM);
    }
    let lodf = max(0.0, log2(fpm * 1024.0 / 1.2));
    var lamf = 0.3 + 0.85 * L.y;
    if (lodf < 4.0) {
      let sd2 = normalize(L.xz + vec2f(1e-4)) * (1.5 / 1024.0) * exp2(lodf);
      let dh = textureSampleLevel(swFloor, swSmp, fu + sd2, 0, lodf).z - th.z;
      lamf = 0.3 + 0.85 * saturate(L.y - dh * 5.0 / exp2(lodf * 0.5) * (1.0 - smoothstep(2.5, 4.0, lodf)));
    }
    let fa = max(dry + T2.x, T7.x) + (fl.y - 0.5) * 0.35;
    var r = swR(fa) * T2.y * fl.x * 2.0;
    let mr = mix(vec3f(0.12, 0.125, 0.045), vec3f(0.21, 0.18, 0.085), saturate(fl.y * 0.6 + dry * 0.5)) * (0.5 + fl.x);
    r = mix(r, mr, isM) * tone;
    let cav = fl.w;
    var fd = r * lamf * mix(1.0, low.z, saturate(bu.p0.z)) * (0.4 + 0.75 * cav) + swBounce(r, r * 0.5, low.w * 0.5);
    var fs_ = swSky(r, r * 0.3, low.y * (0.35 + 0.8 * cav));
    let und = mix(T7.y * (1.0 - isM), 1.0, hide);
    let sh = mix((0.55 + 0.5 * fl.x) * (0.6 + 0.5 * cav), 0.55 * (0.8 + 0.4 * fl.x), hide);
    fd = mix(fd, cd * tone * 0.75 * sh, und); fs_ = mix(fs_, csk * tone * 0.8 * sh, und);
    dl = fd * E * nb0 * su.c.z; sl = fs_ * i.l.rgb * su.c.z;
    hgt = mix(fl.z, A.z, fm);
  }
  if (fm > 0.001) {
    if (bl > 0.0 && m > 0.02 && S0.x != S0.y) {
      let ot = select(S0.y, S0.x, pickB); let O2 = swTy(ot, 2u); let O8 = swTy(ot, 8u);
      swCanopy(ot, vec4f(0.5 + O8.x / 1.6, O2.z / 1.5, O2.w, O8.y * 0.5), dry, wg, vy, 1.0);
      let wo = select(m, 1.0 - m, pickB) * bl;
      cd = mix(cd, swD * swLawnK(ot, mw), wo); csk = mix(csk, swS * swLawnK(ot, mw), wo);
    }
    let hh = T0.y * S1.x * 4.0;
    let nb = mix(1.0, mix(0.4, 1.0, smoothstep(D.x - 0.08, D.x + 0.06, hh * 0.7)), min(1.0, bu.p0.z) * step(0.01, D.x));
    let slope = clamp(0.7 + 0.35 * dot(gn, L) / max(L.y, 0.3), 0.7, 1.25);
    var gust = 1.0 + (i.g.y - 0.5) * 0.3 * su.w2.w * bu.p0.w * (1.0 - smoothstep(0.1, 0.4, fpm));
    if (mw > 0.0) {
      gust = mix(gust, 1.0 + (swRoll(xz, bu.tm.x) - 0.25) * 0.2 * su.w2.w * su.m0.w * min(bu.p0.w, 1.5), mw);
    }
    let fsh = mix(1.0, mix(0.75, 1.15, smoothstep(F.y - 0.2, F.y + 0.25, F.x * 0.85)), saturate(su.c.x * 1.5) * min(bu.p3.y, 1.3) * (1.0 - 0.6 * graze));
    let above = smoothstep(0.35, 0.9, V.y) * smoothstep(25.0, 60.0, distance(i.w, bu.cam.xyz)) * su.k2.w;
    let k = tone * su.c.y * mix(1.0, mix(0.85, 0.62, saturate(dry * 1.3)), above) * (1.0 + 0.1 * air.x * (1.0 - above));
    dl = mix(dl, cd * E * nb * slope * gust * fsh * k, fm);
    sl = mix(sl, csk * i.l.rgb * k * mix(1.0, 0.85 + 0.3 * F.x, saturate(su.c.x * 1.5) * (1.0 - 0.6 * graze)), fm);
  }
  ${cut ? `if (edge + ((hgt - 0.4) * 0.5 + (wn.y - 0.5) * 0.4) * (1.0 - smoothstep(0.03, 0.15, fpm)) - 0.08 * (1.0 - fm) < 0.0) { discard; }` : ''}
  if (mw > 0.0) { sl *= mix(1.0, blE(xz, 9).x, saturate(0.8 * su.m1.y)); }
  var c = (dl + sl) * bu.p0.x;
  let mute = 0.22 * smoothstep(0.35, 0.9, V.y) * smoothstep(25.0, 60.0, distance(i.w, bu.cam.xyz)) * su.k2.w;
  c = mix(c, vec3f(dot(c, vec3f(0.2126, 0.7152, 0.0722))), mute);
  if (bu.p2.x > 2.5 && bu.p2.x < 3.5) {
    c = vec3f(f32(ty & 1u), f32((ty >> 1u) & 1u), f32((ty >> 2u) & 1u)) * 0.4 + 0.05;
  }
  return ${C.lit ? 'gOutL(c, i.w, i.w, dl.y / max(dl.y + sl.y, 1e-5))' : 'gOut(c, i.w, i.w)'};
}`
  );
}
