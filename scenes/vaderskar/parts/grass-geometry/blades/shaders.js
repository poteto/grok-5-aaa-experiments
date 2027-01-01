import { RAMP, K, KINDS } from './plants.js';
const KINDS_N = KINDS.length * 4;
import { gustWGSL } from './wind.js';
import { FIELD } from './tiles.js';
import { CMAX } from './ecology.js';

const f = (x) => (+x).toFixed(5);
const v3 = (c) => `vec3f(${c.map(f).join(',')})`;

export const KS = 13;
export const REC = 10;

const RECDEF = /*wgsl*/ `
struct BO { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, i: vec4f, j: vec4f };
`;

export function commonWGSL(C) {
  let ramp = `fn blRamp(t0: f32) -> vec3f { let t = saturate(t0); var c = ${v3(RAMP[0][1])};\n`;
  for (let i = 1; i < RAMP.length; i++)
    ramp += `  c = mix(c, ${v3(RAMP[i][1])}, saturate((t - ${f(RAMP[i - 1][0])}) / ${f(RAMP[i][0] - RAMP[i - 1][0])}));\n`;
  ramp += '  return c; }\n';
  return /*wgsl*/ `
struct BU {
  pl: array<vec4f, 6>, cam: vec4f, tm: vec4f, gnd: vec4f, lod: vec4f, lod2: vec4f, p0: vec4f, p1: vec4f, p2: vec4f, p3: vec4f, win: array<vec4f, 4>, ins: vec4f, p4: vec4f, p5: vec4f, p6: vec4f, p7: vec4f, win2: array<vec4f, 4>, p8: vec4f
};
@group(1) @binding(0) var<uniform> bu: BU;
@group(1) @binding(1) var<storage, read> bK: array<vec4f>;
@group(1) @binding(2) var bEco: texture_2d_array<f32>;
@group(1) @binding(3) var bSmp: sampler;
@group(1) @binding(4) var bTile: texture_2d_array<f32>;
@group(1) @binding(5) var bRep: sampler;
@group(1) @binding(11) var bIns: texture_2d_array<f32>;
@group(1) @binding(13) var bFine: texture_2d<f32>;
${gustWGSL(6)}
${ramp}
fn blUV(xz: vec2f) -> vec2f { return (xz - bu.gnd.xy) * bu.gnd.z; }
fn blIn(xz: vec2f) -> bool { let u = (xz - bu.ins.xy) * bu.ins.z; return all(u > vec2f(0.02)) && all(u < vec2f(0.98)); }
fn blE(xz: vec2f, l: i32) -> vec4f {
  if (blIn(xz)) { return textureSampleLevel(bIns, bSmp, (xz - bu.ins.xy) * bu.ins.z, l, 0.0); }
  return textureSampleLevel(bEco, bSmp, blUV(xz), l, 0.0);
}
fn blB(xz: vec2f, jit: vec2f) -> vec4u {
  if (blIn(xz)) {
    let tc = vec2i(clamp((xz - bu.ins.xy) * bu.ins.z * bu.ins.w + jit, vec2f(0.0), vec2f(bu.ins.w - 1.0)));
    return vec4u(textureLoad(bIns, tc, 1, 0) * 255.0 + 0.5);
  }
  let tc = vec2i(clamp(blUV(xz) * bu.gnd.w + jit, vec2f(0.0), vec2f(bu.gnd.w - 1.0)));
  return vec4u(textureLoad(bEco, tc, 1, 0) * 255.0 + 0.5);
}
fn blN(xz: vec2f) -> vec4f { return textureSampleLevel(bTile, bRep, xz, 0, 0.0); }
fn blF(xz: vec2f, lod: f32) -> vec4f { return textureSampleLevel(bTile, bRep, xz / ${f(FIELD)}, 1, lod); }
fn blHash(x: u32) -> u32 {
  var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h;
}
fn blH2(c: vec2i, s: u32) -> u32 { return blHash((u32(c.x) * 1597334677u) ^ blHash(u32(c.y) * 3812015801u + s)); }
fn blR(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }

fn blMaskUV(xz: vec2f) -> vec2f { return vec2f(xz.x * 0.8 + xz.y * 0.6, xz.y * 0.8 - xz.x * 0.6) / 36.0; }
fn blEdgeM(cov: f32, m: f32) -> f32 { return cov - (0.08 + 0.84 * m); }
fn blEdge(xz: vec2f, cov: f32) -> f32 { return blEdgeM(cov, blN(blMaskUV(xz)).x); }
fn blEdgeAt(xz: vec2f) -> f32 { return blEdge(xz, blE(xz, 0).x); }
fn blFine(xz: vec2f) -> vec2f {
  let m = textureSampleLevel(bFine, bSmp, blUV(xz), 0.0).xy;
  let d = (m.y - 0.5) * 8.0;
  let near = (m.x - 0.5) * 0.7;
  return vec2f(m.x, select(d, near, abs(d) < 0.6 && m.x > 0.02 && m.x < 0.98));
}
fn blMixK(D: vec4f) -> f32 { return select(0.6, saturate((D.w - 0.8) / 0.2), D.w > 0.75); }
fn blEdgeD(xz: vec2f, e: f32) -> vec3f {
  let s = 0.35; let g = vec2f(blEdgeAt(xz + vec2f(s, 0.0)) - e, blEdgeAt(xz + vec2f(0.0, s)) - e) / s;
  let l = max(length(g), 0.15);
  return vec3f(clamp(e / l, -4.0, 4.0), g / l);
}
fn blFieldH(F: vec4f) -> f32 { return max(0.3, 1.0 + (F.x - 0.5) * 1.2 * bu.p3.y); }
fn blFieldT(F: vec4f) -> f32 { return (F.z - 0.5) * 0.28 * bu.p4.x; }
fn blFieldD(F: vec4f, dry: f32, k: f32) -> f32 {
  let o = F.w - 0.5; let s = o * (1.35 - 0.7 * abs(o));
  let d = (s + (0.62 - dry) * 0.3) * bu.p5.x * bu.p4.x * mix(0.3, 1.15, k) * mix(0.5, 1.0, smoothstep(0.15, 0.35, dry));
  return select(d, max(d, 0.27 - dry), dry > 0.27);
}
fn blFieldS(F: vec4f, rel: f32) -> f32 {
  return max(0.1, mix(1.0, mix(0.5, 1.25, smoothstep(F.y - 0.2, F.y + 0.25, rel)), min(1.4, bu.p0.z * bu.p3.w)));
}
fn blGap(F: vec4f) -> vec3f {
  return mix(vec3f(1.0), mix(bu.p5.y * vec3f(0.92, 1.0, 0.95), vec3f(1.08), smoothstep(0.02, 0.45, F.x)), min(bu.p3.y, 1.3));
}

fn blEye(xz: vec2f) -> vec3f {
  let s = bu.lod2.xw; let l2 = dot(s, s); if (l2 < 0.01) { return bu.pl[5].xyz; }
  let t = clamp(dot(xz - bu.pl[5].xz, s) / l2, -1.0, 1.0); return bu.pl[5].xyz + vec3f(s.x, 0.0, s.y) * t;
}
fn blLam2(d: f32) -> f32 {
  return min(1.0, pow(bu.p6.y / max(d, 0.1), 1.35)) * min(bu.p4.w, 1.0) * (1.0 - smoothstep(bu.p6.z * 0.6, bu.p6.z, d));
}
fn blLam(d: f32) -> f32 {
  let l = min(1.6, pow(bu.lod.x / max(d, 0.1), ${f(C.lamPow)}));
  return l * min(bu.p4.w, 1.0) * (1.0 - smoothstep(bu.lod.z * 0.6, bu.lod.z, d));
}
fn blKeep(d: f32) -> f32 {
  let tot = pow(bu.lod.y / max(d, 0.1), ${f(C.keepPow)});
  let lam = clamp(pow(bu.lod.x / max(d, 0.1), ${f(C.lamPow)}), 0.05, 1.0);
  return clamp(tot * max(bu.p4.w, 1.0) / lam, ${f(C.keepMin)}, 1.5);
}

fn blK(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x) * (1.0 - 0.23 * (1.0 - x)); }
fn blTrans(alb: vec3f, dry: f32) -> vec3f {
  return alb * mix(vec3f(1.0, 0.95, 0.4), vec3f(0.75, 0.62, 0.4), dry) * bu.p0.y;
}
var<private> blShare: f32;
var<private> blCrisp: f32;
fn blLight(alb: vec3f, tr: vec3f, n: vec3f, V: vec3f, amb: vec3f, sun: f32, depth: f32, form: f32, agg: f32, dry: f32) -> vec3f {
  let L = gSunDir(); let E = gSunE() * sun;
  let ndl = dot(n, L); let cs = dot(V, L);
  let hot = 0.97 + 0.1 / (1.0 + sqrt(max(2.0 - 2.0 * cs, 0.0)) / 0.25);
  let mass = alb * mix(0.62, blK(cs) * 1.9, 0.55) * hot + tr * (blK(-cs) * 1.9 + 0.08);
  let w = saturate((ndl + 0.45) / 1.45);
  let body = alb * w * w * 1.75 + tr * saturate(0.25 - ndl) * 0.9;
  var dir = mix(body, mass, agg);
  dir += tr * pow(saturate(-cs), 4.0) * 0.55 * depth;
  let con = bu.p1.y;
  let vis = max(0.0, mix(1.0, mix(0.45 - 0.25 * blCrisp, 1.22 + 0.4 * blCrisp, depth), con * mix(0.6, 1.0, saturate(bu.p0.z))));
  let flank = mix(1.0, mix(0.55, 1.25, saturate(0.5 + 0.8 * ndl)), form * con);
  let above = smoothstep(0.45, 0.98, V.y);
  let top = mix(1.0, mix(bu.p2.z * 0.47, bu.p2.z * 1.15, dry), above);
  let ao = max(0.05, mix(1.0, mix(0.35 - 0.15 * blCrisp, 1.1, depth), bu.p1.z));
  let bounce = alb * alb * 1.8 * E * 0.35 * (1.0 - depth * 0.5) * (1.0 - 0.5 * blCrisp);
  let sky = (alb + tr * 0.35) * amb * ao * 0.85; let dl = E * dir * vis * flank * ${f(C.sunK)} + bounce;
  blShare = dl.y / max(dl.y + sky.y, 1e-5);
  let c = (sky + dl) * top * bu.p0.x;
  return mix(c, vec3f(dot(c, vec3f(0.2126, 0.7152, 0.0722))), 0.2 * above);
}
`;
}

export function cullWGSL(C) {
  return (
    commonWGSL(C) +
    RECDEF +
    /*wgsl*/ `
@group(1) @binding(7) var<storage, read> bT: array<vec4f>;   //
@group(1) @binding(8) var<storage, read_write> bO: array<BO>;
@group(1) @binding(9) var<storage, read_write> bA: array<atomic<u32>>;
@group(1) @binding(10) var<storage, read> bI: array<vec4f>;

fn blInView(c: vec3f, r: f32) -> bool { for (var i = 0; i < 5; i++) { if (dot(bu.pl[i].xyz, c) + bu.pl[i].w < -r) { return false; } } return true; }

//
fn blRep(b: vec2i, l: u32) -> vec2i {
  var c = b;
  for (var i = l; i > 0u; i--) { let h = blH2(c, 100u + i); c = c * 2 + vec2i(i32(h & 1u), i32((h >> 1u) & 1u)); }
  return c;
}

struct BP { p: vec3f, kv: u32, sxz: f32, sy: f32, yaw: f32, dry: f32, tone: f32, thr: f32, ceil: f32, face: f32, seed: f32, lodge: vec2f, spread: f32, dist: f32, farmix: f32, foot: f32, wide: f32, tall: f32, fw: f32, mk: f32, ok: bool };

fn blEmit(I: BP) {
  let k = I.kv / 4u; let kb = k * ${KS}u;
  let K8 = bK[kb + 8u]; let K9 = bK[kb + 9u]; let K10 = bK[kb + 10u]; //
  let t0 = I.kv * 3u;
  var l = 0u; let thr = I.thr;
  if (thr <= K10.y) { l = 1u; } if (thr <= K10.z) { l = 2u; }
  let b = t0 + l; let T = bT[b];
  let slot = atomicAdd(&bA[b * 5u + 1u], 1u);
  if (f32(slot) >= T.y) { atomicMin(&bA[b * 5u + 1u], u32(T.y)); return; }
  var o: BO; let p = I.p;
  let L = gSunDir();
  //
  let bin = (atan2(L.z, L.x) - I.yaw) / 6.2831853 * 8.0;
  o.a = vec4f(p, I.sxz); o.b = vec4f(cos(I.yaw), sin(I.yaw), I.sy, f32(k)); o.c = vec4f(I.dry, I.tone, I.spread, bin);
  let hh = K8.w * I.sy;
  var s0 = vec3f(0.0, 0.0, 0.5); var s1 = s0;
  let wk = K8.x * bu.p0.w * (1.0 - smoothstep(50.0, 110.0, I.dist * bu.cam.w));
  if (wk > 0.001) {
    //
    let fr = clamp(0.75 / sqrt(max(hh, 0.12)), 0.8, 1.5) * (0.8 + 0.4 * fract(I.seed * 7.77));
    s0 = bwSway(p.xz, I.seed, u32(K8.z), fr, bu.tm.x); s1 = bwSway(p.xz, I.seed, u32(K8.z), fr, bu.tm.y);
  }
  o.d = vec4f(s0.xy, s1.xy) * wk;
  let lp = p + vec3f(0.0, max(hh, 0.15) * 0.8 + 0.1, 0.0);
  //
  var q0 = lp; var q1 = lp; var two = false;
  if (K9.w > 0.2 && hh > 0.8) { q0 = p + vec3f(0.0, hh * 1.1 + 0.3, 0.0) + L * (K10.w * I.sxz); q1 = p + vec3f(0.0, hh * 0.5, 0.0) + L * (K10.w * I.sxz * 1.3); two = true; }
  else if (I.foot > 0.45) { let o2 = vec3f(0.7, 0.0, 0.7) * I.foot; q0 = lp - o2; q1 = lp + o2; two = true; }
  var sv = 1.0; var sv2 = 1.0;
  for (var si = 0; si < select(1, 2, two); si++) { let v = ${C.vis1}(select(q0, q1, si == 1)); if (si == 0) { sv = v; sv2 = v; } else { sv2 = v; } }
  o.e = vec4f(gAmbient(lp, vec3f(0.0, 1.0, 0.0)), sv);
  o.f = vec4f(min(thr, T.z + select(0.0, 1.0, l == 0u)), I.ceil, I.face, I.seed);
  //
  let mean = bwG[0].w * wk; let toE = normalize(bu.cam.xz - p.xz + vec2f(1e-4));
  let sheen = 1.0 + clamp(bu.p1.w * (1.5 * (length(s0.xy * wk) - mean) + 0.4 * dot(s0.xy * wk - bwG[0].xy * mean, toE)), -0.25, 0.4);
  let r = I.foot;
  o.g = vec4f(I.lodge, r, sheen);
  o.h = vec4f(I.dist * bu.tm.z, I.wide, I.farmix, f32(l));
  //
  let lim = vec4f(r * 1.5 + 0.1);
  o.i = clamp(vec4f(gHeight(p.xz + vec2f(-r, -r)), gHeight(p.xz + vec2f(r, -r)), gHeight(p.xz + vec2f(-r, r)), gHeight(p.xz + vec2f(r, r))) - p.y, -lim, lim);
  o.j = vec4f(I.tall, I.fw, sv2, I.mk);
  bO[u32(T.x) + slot] = o;
}
//
fn blPlace(c: vec2i, rank: f32, layer: u32) -> BP {
  var none: BP;
  let sp = bu.lod.w;
  let h0 = blH2(c, 7u + layer * 31u + u32(bu.tm.w)); let h1 = blHash(h0); let h2 = blHash(h1); let h3 = blHash(h2); let h4 = blHash(h3);
  let r0 = blR(h0); let r1 = blR(h1); let r2 = blR(h2); let r3 = blR(h3); let r4 = blR(h4);
  let xz = (vec2f(c) + vec2f(r0, r1) * 1.3 - 0.15) * sp;
  let uv = blUV(xz); if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return none; }
  //
  let eye = blEye(xz); let dh = length(xz - eye.xz) * bu.cam.w;
  if (rank > blLam(dh) + 0.01 && dh < bu.lod.z) { return none; }
  if (dh > bu.lod.z) { return none; }
  let A = blE(xz, 0);
  var Cm = vec4f(0.0);
  var FM = vec2f(1.0, 4.0);
  ${C.refined ? 'FM = blFine(xz); if (FM.y < -0.5) { return none; }' : ''}
  var D = vec4f(0.0);
  if (layer == 1u) { Cm = blE(xz, 2); D = blE(xz, 3); if (A.w < 0.03 && Cm.w < 0.1${C.refined ? ' && D.z < 0.05' : ''}) { return none; } }
  else if (A.x < 0.05) { return none; }
  let y = gHeight(xz); let p = vec3f(xz.x, y, xz.y);
  let dist = distance(p, bu.cam.xyz); let d = distance(p, eye) * bu.cam.w;
  let lam = blLam(d);
  let vis = saturate((lam - rank) / (0.45 * lam + 1e-4));
  if (vis <= 0.0) { return none; }
  let grow = clamp(inverseSqrt(clamp(lam, 0.02, 1.0)), 1.0, ${f(C.growMax)});
  if (!blInView(p + vec3f(0.0, 0.3, 0.0), 0.8 + 0.4 * grow)) { return none; }
  //
  let B = blB(xz, (vec2f(r2, r3) - 0.5) * 1.6);
  let ft = B.w & 3u; let cq = B.w >> 2u;
  let cap = select(9.0, f32(cq) / 60.0 * ${f(CMAX)}, cq > 0u);
  if (layer == 0u) { D = blE(xz, 3); Cm = blE(xz, 2); }
  let E = blE(xz, 4);
  ${
    C.refined
      ? `var ED = vec3f(FM.y, 0.0, 0.0);
  if (layer == 1u && abs(FM.y) < 0.5) { let g = vec2f(blFine(xz + vec2f(0.4, 0.0)).y - blFine(xz - vec2f(0.4, 0.0)).y, blFine(xz + vec2f(0.0, 0.4)).y - blFine(xz - vec2f(0.0, 0.4)).y); ED = vec3f(FM.y, g / max(length(g), 0.1)); }`
      : `let e0 = blEdge(xz, A.x);
  var ED = vec3f(e0 * 4.0, 0.0, 0.0);
  if (abs(e0) < 0.6) { ED = blEdgeD(xz, e0); }`
  }
  let edge = ED.x; //
  var kind = select(B.x, B.y, r4 < f32(B.z) / 255.0);
  var tall = A.z * ${f(C.hmax)};
  var comb = Cm.xy * 2.0 - 1.0;
  var scale = 1.0;
  var fw = 1.0;
  let q = blR(blHash(h4)); let q2 = blR(blHash(h4 + 99u));
  ${C.herbsOnly ? 'if ((layer == 0u && kind <= ' + K.litter + 'u) || (layer == 0u && kind == ' + K.moss + 'u)) { return none; }' : ''}
  if (layer == 1u) {
    //
    let onRim = edge > -0.4 && edge < 0.15;
    let cracky = ${C.refined ? 'false' : 'D.z > 0.2'};
    let weedK = ${C.refined ? 'D.z' : '0.0'};
    if (edge > 0.3 && q2 < weedK * 0.04 && !(ft == 1u && q < A.w * 0.8)) {
      kind = ${K.weed}u; tall = min(tall + 0.03 + 0.04 * r2, cap); scale = 0.8 + 0.3 * r3; fw = 0.2;
    } else if (${C.refined ? 'Cm.w > 2.0 && ' : ''}Cm.w > 0.15 && (onRim || (cracky && edge < 0.0)) && q < Cm.w * select(${C.refined ? '0.12' : '0.6'}, 1.0, cracky)) {
      kind = select(${K.stonecrop}u, select(${K.fescue}u, ${K.moss}u, q2 < 0.1), (cracky || edge > -0.1) && q2 < select(0.45, 0.35, cracky));
      if (kind == ${K.fescue}u) { scale = 0.7; tall = 0.13; }
      fw = 0.3;
      //
      if (!cracky && dot(ED.yz, ED.yz) > 0.1) { comb = normalize(vec2f(-ED.z, ED.y)); }
    } else {
      if (edge < 0.1 || q > A.w * select(select(1.1, 1.0, ft == 1u), 0.25, ft == 0u)) { return none; }
      ${C.herbsOnly ? 'if (ft == 0u) { return none; }' : ''}
      kind = ${K.heads}u; if (ft == 1u) { kind = ${K.white}u; } else if (ft == 2u) { kind = ${K.yellow}u; } else if (ft == 3u) { kind = ${K.pink}u; }
      tall = tall + select(select(0.1, 0.09, ft == 1u), 0.12, ft == 0u);
      if (ft >= 2u) { tall = max(tall, 0.22); }
      if (cap < 9.0) { if (tall > cap * select(1.6, 1.25, cap < 0.25)) { return none; } tall = min(tall, cap); }
    }
  } else {
    if (edge < (q - 0.5) * ${C.refined ? '0.2 - Cm.w * 0.15' : '0.3'}) {
      //
      ${C.refined ? 'return none;' : `if (edge > -0.6 && q2 < 0.08) { kind = ${K.fescue}u; scale = 0.6; tall = 0.12; } else { return none; }`}
    }
    scale *= mix(0.85, 1.0, smoothstep(-0.1, 0.8, edge));
    ${C.refined ? `if (kind != ${K.herb}u) { tall *= mix(mix(0.7, 1.0, Cm.w), 1.0, smoothstep(0.0, 1.0, edge)); }` : ''}
  }
  let F0 = blF(xz, 1.0);
  //
  let even = select(select(select(1.0, 0.6, kind == ${K.lush}u), 0.5, kind == ${K.turf}u), 0.15, kind == ${K.herb}u) * mix(0.7, 1.2, blMixK(D));
  let kb = kind * ${KS}u; let K8 = bK[kb + 8u]; let K11 = bK[kb + 11u]; let K12 = bK[kb + 12u]; //
  //
  let hands = ${C.locks ? `kind <= ${K.fescue}u || kind == ${K.heads}u` : 'false'};
  let far = select(bu.lod.z * K11.z, bu.p7.z * select(select(1.0, 0.9, kind == ${K.lush}u), 1.25, kind == ${K.heads}u), hands) * (0.8 + 0.4 * r2);
  let fade = vis * saturate((far - d) / (far * select(0.3, 0.45, hands)));
  if (fade <= 0.01) { return none; }
  var I: BP;
  let v = min(u32(q2 * K11.x), u32(K11.x) - 1u);
  //
  let spread = mix(1.0, min(grow, 1.0 + max(edge, 0.0) * ${C.refined ? '2.6' : '3.0'}), K12.x);
  let swell = mix(min(pow(grow, 0.6), 1.8), 1.0 + (grow - 1.0) * 0.15, K12.x * saturate(edge * 1.5));
  let rnd = 0.85 + 0.3 * fract(r3 * 7.13);
  var sy = clamp(tall / K8.w, 0.5, 2.0) * (0.9 + 0.2 * fract(r1 * 5.31)) * bu.p4.y;
  if (K8.w < 0.06) { sy = 0.8 + 0.4 * r3; }
  let sxz = scale * rnd * swell * mix(0.6, 1.0, fade);
  sy *= mix(1.0, swell, 0.3) * fade * mix(0.7, 1.0, scale);
  if (cap < 9.0) { sy = min(sy, select(cap, max(cap, tall), kind == ${K.herb}u) / K8.w); }
  let ca = atan2(comb.y, comb.x);
  I.yaw = select(r0 * 6.2832 + r4 * 3.0, ca + (fract(r4 * 3.7) - 0.5) * (3.0 - 2.4 * K11.y), K11.y > 0.05);
  I.p = p - vec3f(0.0, 0.02, 0.0); I.kv = kind * 4u + v; I.sxz = sxz; I.sy = sy; I.spread = spread;
  //
  let la = fract(r2 * 5.7 + r1) * 6.2832;
  I.lodge = (vec2f(cos(la), sin(la)) * 0.22 * fract(r4 * 7.7) + comb * (Cm.z - 0.35) * K11.y) * step(0.09, K8.w) * select(1.0, 0.3, K12.w <= 0.0);
  I.thr = blKeep(d * (0.9 + 0.2 * r1) * select(1.0, 0.65, kind == ${K.herb}u || kind == ${K.weed}u));
  if (layer == 0u) { I.thr *= mix(1.0, mix(bu.p5.z, 1.1, smoothstep(0.0, 0.45, F0.x)), min(1.0, bu.p3.y * even) * smoothstep(0.2, 1.0, edge)); }
  //
  I.wide = min(2.0, pow(max(1.0, inverseSqrt(clamp(lam, 0.02, 1.0)) / (spread * swell)), 0.7));
  I.tone = (E.w - 0.5) * 0.5 + (fract(r2 * 9.1) - 0.5) * 0.08;
  I.dry = A.y + bu.p4.z + (fract(r0 * 3.3) - 0.5) * 0.06; I.mk = blMixK(D);
  I.ceil = D.x * ${f(C.hmax)}; I.face = D.y * 2.0 - 1.0; I.seed = fract(r3 * 1.7 + r0);
  I.dist = dist; I.farmix = smoothstep(bu.lod.z * 0.25, bu.lod.z, d);
  I.foot = 0.3 * sxz * spread; I.tall = tall; I.fw = fw * even * select(1.0, 0.5, layer == 1u);
  I.ok = true;
  return I;
}

@compute @workgroup_size(8, 8) fn cullGround(@builtin(global_invocation_id) id: vec3u) {
  let l = id.z % 4u; let layer = id.z / 4u;
  let W = bu.win[l];
  if (f32(id.x) >= W.z || f32(id.y) >= W.w) { return; }
  let b = vec2i(W.xy) + vec2i(id.xy);
  let c = blRep(b, l);
  let last = l == ${C.levels - 1}u;
  if (!last) { let pc = blRep(b >> vec2u(1u), l + 1u); if (all(pc == c)) { return; } }
  let u = blR(blH2(c, 55u));
  let hi = pow(0.25, f32(l)); let lo = select(hi * 0.25, 0.0, last);
  let I = blPlace(c, mix(lo, hi, u), layer);
  if (I.ok) { blEmit(I); }
}

@compute @workgroup_size(64) fn cullShrubs(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${C.nShrub}u) { return; }
  let a = bI[id.x * 3u]; let b = bI[id.x * 3u + 1u]; let c = bI[id.x * 3u + 2u];
  let s = max(a.w, b.y); let r = 1.8 * s;
  if (!blInView(a.xyz + vec3f(0.0, r * 0.4, 0.0), r)) { return; }
  var I: BP;
  I.dist = distance(a.xyz, bu.cam.xyz); let d = distance(a.xyz, blEye(a.xz)) * bu.cam.w / sqrt(max(s, 0.3));
  I.thr = clamp(pow(bu.lod2.y / max(d, 0.1), 1.3), 0.1, 1.5);
  I.p = a.xyz; I.kv = u32(b.w); I.sxz = a.w; I.sy = b.y; I.yaw = b.x; I.dry = c.z; I.tone = (b.z - 0.5) * 0.25; I.seed = b.z;
  I.spread = 1.0; I.wide = 1.0; I.foot = clamp(0.8 * a.w, 0.4, 2.0); I.tall = 1.0; I.fw = 0.0;
  if (I.kv < ${KINDS_N}u) {
    let fade = saturate((60.0 - d) / 20.0); if (fade <= 0.0) { return; }
    I.thr = max(blKeep(d), 0.5); I.tone = 0.0; I.foot = 0.3 * a.w; I.sxz *= fade; I.sy *= fade * bu.p4.y; I.dry += bu.p4.z;
  }
  blEmit(I);
}
`
  );
}

export function drawWGSL(C) {
  return (
    commonWGSL(C) +
    RECDEF +
    /*wgsl*/ `
@group(1) @binding(8) var<storage, read> bO: array<BO>;
struct BVi { @location(0) p: vec4f, @location(1) o: vec4f, @location(2) n: vec4f, @location(3) r: vec4f, @location(4) x: vec4f, @location(5) s0: vec4f, @location(6) s1: vec4f };
struct BVo { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) pw: vec3f, @location(2) c: vec4f };
fn blRot(O: BO, v: vec3f) -> vec3f { return vec3f(v.x * O.b.x - v.z * O.b.y, v.y, v.x * O.b.y + v.z * O.b.x); }

//
fn blBend(q: vec3f, root: vec2f, sw: vec2f, flex: f32, rnd: f32, t: f32) -> vec3f {
  if (flex <= 0.0) { return q; }
  let r2 = fract(rnd * 31.17); let ph = t * (7.0 + 5.0 * r2) + rnd * 40.0;
  var b = sw * (0.75 + 0.5 * fract(rnd * 117.3)) + vec2f(sin(ph), cos(ph * 0.77 + rnd * 9.0)) * (0.25 * length(sw) + 0.02);
  let l2 = dot(b, b); b /= sqrt(sqrt(1.0 + l2 * l2 / 0.4));
  let m = length(b); if (m < 1e-5) { return q; }
  let dir = b / m; let r = q - vec3f(root.x, 0.0, root.y);
  let a = asin(min(m, 0.95)) * (0.5 + 0.6 * min(flex, 1.2)) * smoothstep(0.0, 0.3, flex);
  let al = dot(r.xz, dir); let up = max(r.y, 0.0);
  let kk = clamp(1.0 - al / max(length(r), 1e-3), 0.35, 1.0);
  let c = cos(a * kk); let s = sin(a * kk);
  let na = al * c + up * s; let nu = up * c - al * s;
  return vec3f(q.x + dir.x * (na - al), q.y + (nu - up), q.z + dir.y * (na - al));
}

@vertex fn vs(v: BVi, @builtin(instance_index) ii: u32) -> BVo {
  let O = bO[u32(v.x.x) + ii]; let kb = u32(O.b.w) * ${KS}u;
  let K8 = bK[kb + 8u]; let K9 = bK[kb + 9u]; let K11 = bK[kb + 11u]; let K12 = bK[kb + 12u];
  let part = u32(v.n.w); let rnd = fract(v.n.w);
  //
  let thr = O.f.x; let ev = saturate((thr - v.r.z) / (0.3 * thr));
  let wide = pow(1.0 / clamp(thr, 0.08, 1.0), K9.z) * select(O.h.y, 1.0, part == 4u);
  var lp = v.p.xyz;
  let isCore = v.x.y > 0.5;
  //
  let crisp = K12.w * bu.p5.w * (1.0 - smoothstep(0.004, 0.014, O.h.x));
  if (!isCore) { let rt = vec3f(v.r.x, select(0.0, lp.y, v.x.z > 0.5), v.r.y); lp = mix(select(rt, lp, v.x.z > 0.5), lp, mix(0.3, 1.0, ev)); }
  let root = blRot(O, vec3f(v.r.x, 0.0, v.r.y) * (O.a.w * O.c.z)).xz;
  //
  var F = vec4f(0.5, 0.0, 0.5, 0.5);
  let fw = O.j.y;
  if (fw > 0.0) { F = mix(F, blF(O.a.xz + root, clamp(log2(O.h.x / ${f(FIELD / 512)}), 0.0, 5.0)), fw); }
  let sc = vec3f(O.a.w, O.b.z * blFieldH(F), O.a.w);
  let rel0 = vec3f(lp.x - v.r.x, lp.y, lp.z - v.r.y);
  var q = blRot(O, rel0 * sc) + vec3f(root.x, 0.0, root.y);
  //
  let up0 = max(q.y, 0.0);
  q = vec3f(q.x + O.g.x * up0, q.y - up0 * 0.25 * length(O.g.xy), q.z + O.g.y * up0);
  var o = blRot(O, v.o.xyz * vec3f(O.a.w, mix(O.a.w, O.b.z, 0.5), O.a.w));
  let ol = length(o);
  if (ol > 0.0) {
    o *= wide * ev;
    if (v.x.z < 0.5) {
      //
      let mn = O.h.x * mix(0.3, 0.5, smoothstep(0.006, 0.02, O.h.x)); o *= clamp(mn / max(ol * wide, 1e-6), 1.0, 3.5);
      o *= min(1.0, max(O.h.x * 1.0, ol * 1.5) / max(length(o), 1e-6));
      let toE = normalize(O.a.xyz - bu.cam.xyz); let sd = normalize(cross(vec3f(0.0, 1.0, 0.0), toE) + vec3f(1e-4, 0.0, 0.0));
      o += sd * dot(o, sd) * 0.5;
    }
  }
  q += o;
  let hy = q.y;
  //
  let gu = clamp(select(root, q.xz, isCore || K12.y > 0.5) / O.g.z * 0.5 + 0.5, vec2f(-0.5), vec2f(1.5));
  q.y += mix(mix(O.i.x, O.i.y, gu.x), mix(O.i.z, O.i.w, gu.x), gu.y) * K8.y;
  let sr = fract(rnd + O.f.w + v.r.z);
  var w = O.a.xyz + q; var pw = w;
  if (dot(O.d, O.d) > 0.0) {
    let cheap = smoothstep(0.012, 0.02, O.h.x);
    let k = max(q.y, 0.0) * (0.5 + 0.6 * min(v.p.w, 1.2)) * smoothstep(0.0, 0.3, v.p.w) * 0.85;
    let l0 = vec3f(O.d.x * k, -0.5 * dot(O.d.xy, O.d.xy) * k, O.d.y * k); let l1 = vec3f(O.d.z * k, -0.5 * dot(O.d.zw, O.d.zw) * k, O.d.w * k);
    if (cheap >= 1.0) {
      //
      w += l0; pw += l1;
    } else {
      w = O.a.xyz + mix(blBend(q, root, O.d.xy, v.p.w, sr, bu.tm.x), q + l0, cheap);
      pw = O.a.xyz + mix(blBend(q, root, O.d.zw, v.p.w, sr, bu.tm.y), q + l1, cheap);
    }
  }

  // colour
  let along = v.r.w; let jit = fract(rnd * 13.37 + v.r.z * 7.1);
  var alb: vec3f; var dry = saturate(O.c.x + blFieldD(F, O.c.x, O.j.w) * min(fw, 1.0));
  let vr = 1.0 - 0.5 * O.h.z; //
  if (part == 0u || part == 4u) {
    //
    let fresh = smoothstep(0.15, 0.4, O.c.x);
    let off = (rnd - 0.5) * (0.8 + 0.3 * crisp * fresh) * mix(0.25, 1.0, fresh);
    dry = saturate(dry + off * vr + (along - 0.6) * 0.3 * vr * mix(0.4, 1.0, fresh));
    if (O.c.x > 0.27) { dry = max(dry, 0.24 + 0.3 * dry); }
    alb = blRamp(dry);
    if (part == 4u) { alb = mix(alb, blRamp(dry + 0.2) * mix(vec3f(1.0, 0.95, 0.95), vec3f(0.9), O.h.z), 0.6); }
  } else if (part == 1u) { alb = mix(bK[kb].rgb, bK[kb + 1u].rgb, saturate(rnd * 0.7 + O.c.x * 0.3 * K11.w + (fract(O.f.w * 3.1) - 0.3) * 0.5)); dry = 0.1; }
  else if (part == 2u) { alb = mix(bK[kb + 2u].rgb, bK[kb + 3u].rgb, rnd); dry = 0.4; }
  else if (part == 3u) { alb = bK[kb + 4u].rgb; }
  else if (part == 5u) { alb = bK[kb + 5u].rgb; }
  else if (part == 7u) { alb = bK[kb + 6u].rgb; }
  else { alb = bK[kb + 7u].rgb; }
  let bloom = (part == 5u || part == 7u) && K12.y < 0.5;
  alb *= (1.0 + (jit - 0.5) * select(0.3 + 0.45 * crisp, 0.15, bloom) * vr) * (1.0 + (O.c.y + blFieldT(F)) * select(1.0, 0.3, bloom));

  let V = normalize(bu.cam.xyz - w);
  var n = normalize(blRot(O, v.n.xyz) + vec3f(O.d.x, 0.0, O.d.y) * v.p.w);
  var depth = mix(v.o.w, bu.p2.w, 0.4 * O.h.z);
  //
  let cs = O.f.y;
  let shade = mix(1.0, mix(0.45, 1.0, smoothstep(cs - 0.1, cs + 0.08, hy + 0.05)), min(1.3, bu.p0.z) * step(0.001, cs));
  let face = 1.0 + 0.3 * O.f.z * bu.p0.z;
  //
  var sv8 = array<f32, 8>(v.s0.x, v.s0.y, v.s0.z, v.s0.w, v.s1.x, v.s1.y, v.s1.z, v.s1.w);
  let bf = fract(O.c.w / 8.0) * 8.0; let b0 = u32(bf) & 7u;
  let selfv = mix(1.0, mix(sv8[b0], sv8[(b0 + 1u) & 7u], fract(bf)) * 2.0, min(1.3, bu.p0.z * K12.z) * (1.0 - 0.3 * O.h.z));
  //
  let fsh = mix(1.0, blFieldS(F, hy / max(O.j.x * bu.p4.y, 0.1) * 0.62), min(fw, 1.0));
  let gap = mix(vec3f(1.0), blGap(F), fw * (1.0 - 0.4 * saturate(along - 0.3)));
  var tr = blTrans(alb, dry) * K9.x;
  if (part == 3u || part == 6u) { tr = vec3f(0.0); }
  if (bloom) { tr = alb * 0.5 * bu.p0.y; }
  if (part == 4u) { tr *= mix(1.25, 0.8, O.h.z); }
  let agg = mix(0.4, 0.85, saturate(O.h.x * 60.0)) * (1.0 - K9.w * 0.7) * select(1.0, 0.6, part == 1u) * (1.0 - 0.5 * crisp);
  let sv = mix(O.e.w, O.j.z, select(saturate(0.5 + (root.x + root.y) / (2.8 * O.g.z)), saturate(1.0 - hy / max(K8.w * O.b.z, 0.1)), K12.y > 0.5));
  let sunv = sv * shade * face * selfv * fsh * mix(1.0, O.g.w, saturate(v.p.w * 1.5));
  blCrisp = crisp;
  var c = blLight(alb, tr, n, V, O.e.rgb, sunv, depth, K9.y, select(agg, 0.6, bloom), dry) * gap;
  let gloss = bK[kb].w;
  if (gloss > 0.0 && (part == 1u || part == 2u)) {
    //
    let L = gSunDir(); let fn_ = select(n, -n, dot(n, V) < 0.0);
    let sp = pow(saturate(dot(fn_, normalize(L + V))), 12.0) * 0.12 * gloss * saturate(depth * 1.6 - 0.4) * step(0.4, jit);
    c += gSunE() * sunv * sp;
  }
  if (crisp > 0.0 && part != 3u) {
    //
    let L = gSunDir(); let fn_ = select(n, -n, dot(n, V) < 0.0); let H = normalize(L + V);
    let sp = pow(saturate(dot(fn_, H)), 32.0) * 0.02 * crisp * saturate(depth * 1.5 - 0.3);
    c += gSunE() * sunv * sp * (0.5 + jit);
  }
  if (bu.p2.x > 0.5) { if (bu.p2.x < 1.5) { c = vec3f(f32(O.h.w == 0.0), f32(O.h.w == 1.0), f32(O.h.w == 2.0)) * (0.3 + depth); } else if (bu.p2.x < 2.5) { c = vec3f(depth); } else { c = vec3f(0.4) * selfv * fsh * shade; } }
  return BVo(gViewProj() * vec4f(w, 1.0), w, pw, vec4f(c, blShare));
}
@fragment fn fs(i: BVo) -> GOut { return ${C.lit ? 'gOutL(i.c.rgb, i.w, i.pw, i.c.a)' : 'gOut(i.c.rgb, i.w, i.pw)'}; }
`
  );
}

export function shadowWGSL() {
  return /*wgsl*/ `
@group(1) @binding(0) var<storage, read> bSh: array<vec4f>;
@vertex fn vs() -> @builtin(position) vec4f { return vec4f(0.0, 0.0, -1.0, 1.0); }
@fragment fn fs() -> GOut { return gOut(vec3f(0.0), vec3f(0.0), vec3f(0.0)); }
@vertex fn vsShadow(@location(0) p: vec4f, @location(1) o: vec4f, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let a = bSh[ii * 3u]; let b = bSh[ii * 3u + 1u]; let g = bSh[ii * 3u + 2u];
  let l = (p.xyz * vec3f(0.9, 0.92, 0.9) + o.xyz * 1.6) * vec3f(a.w, b.y, a.w);
  let c = cos(b.x); let s = sin(b.x);
  let r = vec3f(l.x * c - l.z * s, l.y, l.x * s + l.z * c);
  return gShadowClip(a.xyz + r + vec3f(0.0, dot(g.xy, r.xz) * 0.6, 0.0));
}`;
}
