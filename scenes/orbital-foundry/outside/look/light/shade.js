import { mad, mul, norm, sub, dot, cross, len, clamp, lum, perp, merge } from '../util.js';
import { PRESETS } from './settings.js';
import { capsules, sunPatches, toLocal, inRoom } from './scene.js';
import * as GIA from '../../gi/out-a/index.js';
export const SCALE = 3;
const NF = 4,
  NS = 12,
  NROOM = 2,
  NP = 4,
  NL = 8;

const R_EDGE = 16,
  R_FIG = R_EDGE + 16,
  R_CAP = R_FIG + NF * 2,
  R_ROOM = R_CAP + NF * NS * 3,
  ROOMW = 8 + NP * 2,
  R_LAMP = R_ROOM + NROOM * ROOMW;
const R_X = R_LAMP + NL * 4;
export const ROWS = R_X + 16;

const G_DIR = 8,
  NA = 24,
  NB = 8,
  G_IRR = G_DIR + NA * NB,
  G_ROOM = G_IRR + NA * NB;
export const GROWS = G_ROOM + NROOM * 4;
export const code = (K0) => /* wgsl */ `${GIA.code({ fig: R_FIG, cap: R_CAP, ns: NS })}
@group(1) @binding(10) var<storage, read_write> lkG: array<vec4f>;
const K0 = ${K0};
fn K(i: i32) -> vec4f { return olU.v[K0 + i]; }
//                                                                                                         
// K3 fill tint.rgb, true env gain   K4 hull scatter, gloss, gloss power, earth return   K5 bounce tint.rgb, bounce gain
// K6 tile albedo, body occlusion, body bounce, ao   K7 reflection gain, shade gain, shade floor, multi-bounce ao
//                                                                                                                                    
// K11 spec limit, sheen gain, deep interior, rim metal   K12 earth contrast, body shadow on bounce, bounce level, throat scatter
//                                                                                                                                                      
//                                                                                                               
// X+3 side dir.xyz, side share   X+4 side tint.rgb, side focus   X+5 shape, relief, shoulder detail, body shadow on side
// X+6 tile sun, tile glint, tile fill, tile sheen   X+7 tile env, tiles known, body interreflection, lift direction
// X+8 sun on body bounce, rim gain, side saturation, backlit gain   X+9 warm side colour, warmth
//                                                        
//                                                                       
//                                                                                                                
//                                                                                                                                   
//                                                                                                                                                    
//                                                                                                                                                 

fn lkEdge(x: f32) -> f32 {
  let H = V(8); let f = clamp((x - H.x) / (H.y - H.x), 0.0, 1.0) * 63.0; let i = min(i32(f), 62);
  let a = K(${R_EDGE} + i / 4)[i % 4]; let b = K(${R_EDGE} + (i + 1) / 4)[(i + 1) % 4];
  return mix(a, b, f - f32(i));
}
fn lkTile(x: f32, n: vec3f) -> f32 { return 1.0 - smoothstep(-0.06, 0.06, dot(n, V(9).xyz) - lkEdge(x)); }
fn lkAz(d: vec3f) -> f32 { return atan2(dot(d, K(10).xyz), dot(d, V(9).xyz)); }
//                                                                                   
fn lkTab(o: i32, ph: f32, b: f32) -> vec3f {
  let fa = fract(ph / 6.2831853) * ${NA}.0 - 0.5; let fb = clamp((b * 0.5 + 0.5) * ${NB}.0 - 0.5, 0.0, ${NB - 1}.0);
  let fl = floor(fa); let ia = i32(fl); let ib = min(i32(fb), ${NB - 2}); let ta = fa - fl; let tb = fb - f32(ib);
  let a0 = (ia + ${NA}) % ${NA}; let a1 = (a0 + 1) % ${NA}; let r0 = o + ib * ${NA}; let r1 = r0 + ${NA};
  return mix(mix(lkG[r0 + a0].rgb, lkG[r0 + a1].rgb, ta), mix(lkG[r1 + a0].rgb, lkG[r1 + a1].rgb, ta), tb);
}
fn lkG_y(ph: f32, b: f32) -> f32 {
  let fa = fract(ph / 6.2831853) * ${NA}.0 - 0.5; let fb = clamp((b * 0.5 + 0.5) * ${NB}.0 - 0.5, 0.0, ${NB - 1}.0);
  let fl = floor(fa); let ia = i32(fl); let ib = min(i32(fb), ${NB - 2}); let ta = fa - fl;
  let a0 = (ia + ${NA}) % ${NA}; let a1 = (a0 + 1) % ${NA}; let r0 = ${G_DIR} + ib * ${NA}; let r1 = r0 + ${NA};
  return mix(mix(lkG[r0 + a0].w, lkG[r0 + a1].w, ta), mix(lkG[r1 + a0].w, lkG[r1 + a1].w, ta), fb - f32(ib));
}
fn lkIrrAz(ph: f32, b: f32) -> vec3f { return lkTab(${G_IRR}, ph, b); }
fn lkIrr(n: vec3f) -> vec3f { return lkIrrAz(lkAz(n), dot(n, V(7).xyz)); }

//                                                                
fn lkBack(hn: vec3f, ph: f32, d: vec3f, tile: f32, sunV: f32) -> vec3f {
  let L = V(10).xyz; let nl = max(dot(hn, L), 0.0); let P = K(4);
  let c = max(dot(reflect(d, hn), L), 0.0);
  //                                                                           
  let steel = P.x + P.y * (P.z + 2.0) * 0.5 * pow(c, P.z);
  let sun = K(1).rgb * (nl * sunV * mix(steel, K(6).x, tile));
  let ea = lkIrrAz(ph, 0.0) * mix(P.w, K(6).x, tile);
  return (sun + ea) * K(5).rgb * K(5).w;
}

struct LkF { earth: vec3f, back: vec3f, cover: f32 }

//                                                                                                                  
fn lkField(p: vec3f, n: vec3f, sunV: f32, fine: bool) -> LkF {
  var o: LkF; let A = V(7).xyz; let H = V(8);
  let na = dot(n, A); let open = lkIrrAz(lkAz(n), na);
  o.earth = open; o.back = vec3f(0); o.cover = 0.0;
  let q = p - V(6).xyz; let x = dot(q, A);
  if (V(7).w <= 0.0 || x < H.x - 6.0 || x > H.y + 6.0) { return o; }
  let rq = q - A * x; let D0 = max(length(rq), 1e-3); let U = rq / D0;
  let r = hullR(clamp(x, H.x, H.y)); if (r < 0.3) { return o; }
  let D = max(D0, r + 0.01); let s = r / D; let th = asin(min(s, 0.9999));
  let nu = dot(n, U);
  if (-nu < -s - 0.02) { return o; }
  let T = cross(A, U); let nt = dot(n, T);
  let ph0 = lkAz(U);
  let edge = lkEdge(x); let upU = dot(U, V(9).xyz); let upT = dot(T, V(9).xyz);
  var wb = 0.0; var eb = 0.0; var eo = 0.0; var wo = 0.0; var bk = vec3f(0);
  let nI = select(3, 4, fine); let wI = 2.0 * th / f32(nI);
  for (var i = 0; i < nI; i++) {
    let ph = (((f32(i) + 0.5) / f32(nI)) * 2.0 - 1.0) * th * 0.96; let cf = cos(ph); let sf = sin(ph);
    let ci = -nu * cf + nt * sf;
    if (ci * 0.8 + abs(na) * 0.62 <= 0.0 && ci <= 0.0) { continue; }
    let g = asin(clamp(sf / s, -1.0, 1.0)); let ps = g - ph;
    let hu = cos(ps); let ht = sin(ps); let hn = U * hu + T * ht;
    let dist = max(D * cf - r * cos(g), 0.0);
    let tile = 1.0 - smoothstep(-0.08, 0.08, hu * upU + ht * upT - edge);
    let di = U * -cf + T * sf;
    for (var j = 0; j < 3; j++) {
      let b = (f32(j) - 1.0) * 0.62; let cb = sqrt(1.0 - b * b);
      let w = max(ci * cb + na * b, 0.0) * wI;
      if (w <= 0.0) { continue; }
      let xh = x + dist * b / cb;
      let e = lkG_y(ph0 + 3.14159265 - ph, b) * w;
      if (xh > H.x && xh < H.y) { eb += e; wb += w; bk += lkBack(hn, ph0 + ps, di * cb + A * b, tile, sunV) * w; }
      else { eo += e; wo += w; }
    }
  }
  if (wb <= 0.0) { return o; }
  let nO = select(4, 6, fine); let wO = (6.2831853 - 2.0 * th) / f32(nO);
  for (var i = 0; i < nO; i++) {
    let ph = th + (f32(i) + 0.5) * wO; let ci = -nu * cos(ph) + nt * sin(ph);
    for (var j = 0; j < 3; j++) {
      let b = (f32(j) - 1.0) * 0.62; let cb = sqrt(1.0 - b * b);
      let w = max(ci * cb + na * b, 0.0) * wO;
      if (w <= 0.0) { continue; }
      eo += lkG_y(ph0 + 3.14159265 - ph, b) * w; wo += w;
    }
  }
  let tot = wb + wo;
  let k = (2.0 / 3.0) / OPI; let nrm = k / max(tot * k, 0.7);
  o.cover = saturate(wb * nrm);
  o.earth = open * select(1.0 - o.cover, eo / max(eo + eb, 1e-8), eo + eb > 1e-7);
  o.back = bk * nrm;
  return o;
}

// ---- bodies
fn lkNear(p: vec3f, a: vec3f, b: vec3f) -> vec3f { let ba = b - a; return a + ba * saturate(dot(p - a, ba) / max(dot(ba, ba), 1e-6)); }

struct LkB { vis: f32, back: vec3f, dir: vec3f }
//                                                                                      
fn lkBodies(p: vec3f, n: vec3f, amb: vec3f) -> LkB {
  var o: LkB; o.vis = 1.0; o.back = vec3f(0); o.dir = vec3f(0);
  let nf = i32(K(8).x); let L = V(10).xyz; let W = K(1).rgb; let multi = K(${R_X + 7}).z;
  for (var k = 0; k < nf; k++) {
    let B = K(${R_FIG} + k * 2); let C = K(${R_FIG + 1} + k * 2);
    if (distance(p, B.xyz) > B.w + 1.0) { continue; }
    var occ = 0.0; var cov = 0.0; var bk = vec3f(0); var dr = vec3f(0);
    for (var i = 0; i < i32(C.x); i++) {
      let j = ${R_CAP} + (k * ${NS} + i) * 3; let a = K(j); let b = K(j + 1);
      let c = lkNear(p, a.xyz, b.xyz); let dv = c - p; let d = max(length(dv), 1e-3); let l = dv / d; let r = a.w;
      let own = smoothstep(r * 0.95, r * 1.5, d);
      let near = smoothstep(r * 0.8, r * 1.25, d);
      if (near <= 0.0) { continue; }
      let cs = dot(n, l); let sr = min(r / d, 1.0);
      let cosw = saturate((cs + sr) / (1.0 + sr));
      //                                                           
      let ext = 1.0 + min(b.w / max(d, r), 3.0) * 0.45;
      let f0 = min(sr * sr * ext, 0.9) * cosw * cosw * (1.0 - smoothstep(0.7, 1.2, d));
      if (f0 < 0.002) { continue; }
      let alb = K(j + 2).rgb;
      //                                                                          
      let lam = saturate(0.25 - 0.75 * dot(l, L)) * C.y * K(${R_X + 8}).x;
      let fb = f0 * near;
      let e = alb * (W * lam + amb * multi) * fb;
      bk += e; dr += l * Y(e); cov += fb;
      occ += f0 * own;
    }
    let lim = min(occ, 0.85) / max(occ, 1e-4); let lc = min(cov, 0.85) / max(cov, 1e-4);
    o.back += bk * lc * o.vis; o.dir += dr * lc * o.vis; o.vis *= 1.0 - occ * lim;
  }
  return o;
}
//                                                                                             
fn lkBodyShadow(p: vec3f, l: vec3f, reach: f32, size: f32, skip: f32) -> f32 {
  var v = 1.0; let nf = i32(K(8).x);
  for (var k = 0; k < nf; k++) {
    let B = K(${R_FIG} + k * 2); let C = K(${R_FIG + 1} + k * 2);
    let oc = B.xyz - p; let al = clamp(dot(oc, l), 0.0, reach);
    if (length(oc - l * al) > B.w + size * reach + 0.2) { continue; }
    for (var i = 0; i < i32(C.x); i++) {
      let j = ${R_CAP} + (k * ${NS} + i) * 3; let a = K(j); let b = K(j + 1);
      let q = segNear(p, l, a.xyz, b.xyz);
      if (q.y <= skip || q.y > reach) { continue; }
      let w = 0.03 + q.y * size;
      let c = (1.0 - smoothstep(a.w - w, a.w + w, q.x)) * min(1.0, (a.w * a.w) / (w * w + a.w * a.w) * 1.6);
      v = min(v, 1.0 - c * smoothstep(skip, skip + 0.15, q.y));
    }
  }
  return v;
}
//                                                       
fn lkBodyMirror(p: vec3f, R: vec3f, rough: f32, amb: vec3f) -> vec4f {
  var acc = vec4f(0); var best = 1e9; let nf = i32(K(8).x); let L = V(10).xyz;
  for (var k = 0; k < nf; k++) {
    let B = K(${R_FIG} + k * 2); let C = K(${R_FIG + 1} + k * 2);
    let oc = B.xyz - p; let al = dot(oc, R);
    if (al < -B.w || al > 8.0 || length(oc - R * max(al, 0.0)) > B.w + 0.3) { continue; }
    for (var i = 0; i < i32(C.x); i++) {
      let j = ${R_CAP} + (k * ${NS} + i) * 3; let a = K(j); let b = K(j + 1);
      let q = segNear(p, R, a.xyz, b.xyz);
      if (q.y <= a.w * 1.2 || q.y > best) { continue; }
      let w = 0.02 + q.y * (0.03 + rough * rough);
      let c = (1.0 - smoothstep(a.w - w, a.w + w, q.x)) * min(1.0, a.w * 1.5 / (a.w + w));
      if (c < 0.02) { continue; }
      let cp = mix(a.xyz, b.xyz, q.z); let off = p + R * q.y - cp;
      let nn = normalize(off / a.w - R * sqrt(max(1.0 - dot(off, off) / (a.w * a.w), 0.05)));
      let col = K(j + 2).rgb * (K(1).rgb * saturate(dot(nn, L)) * C.y + amb);
      acc = vec4f(mix(acc.rgb, col, select(c, 1.0, acc.a < 0.01)), max(acc.a, c));
      if (c > 0.5) { best = q.y; }
    }
  }
  return acc;
}

//           
fn lkRoom(i: i32) -> i32 { return ${R_ROOM} + i * ${ROOMW}; }
fn lkLoc(i: i32, p: vec3f) -> vec3f { let b = lkRoom(i); let q = p - K(b).xyz; return vec3f(dot(q, K(b + 1).xyz), dot(q, K(b + 2).xyz), dot(q, K(b + 3).xyz)); }
fn lkLocD(i: i32, d: vec3f) -> vec3f { let b = lkRoom(i); return vec3f(dot(d, K(b + 1).xyz), dot(d, K(b + 2).xyz), dot(d, K(b + 3).xyz)); }
fn lkWorD(i: i32, d: vec3f) -> vec3f { let b = lkRoom(i); return K(b + 1).xyz * d.x + K(b + 2).xyz * d.y + K(b + 3).xyz * d.z; }
//                                  
fn lkIn(i: i32, q: vec3f) -> f32 {
  let b = lkRoom(i); let lo = K(b + 4).xyz; let hi = K(b + 5).xyz; let dr = vec2f(K(b + 1).w, K(b + 2).w);
  if (q.y > 0.0) { return 0.0; }
  let e = min(q - lo, vec3f(hi.x, 1.0, hi.z) - q);
  let inBox = smoothstep(-0.25, -0.1, min(min(e.x, e.y), e.z));
  //                                                      
  let tq = abs(q.xz) - dr; let inThroat = 1.0 - smoothstep(0.1, 0.25, max(tq.x, tq.y));
  let m = mix(inBox, inThroat, smoothstep(hi.y + 0.02, hi.y + 0.1, q.y) * step(hi.y, -0.05));
  return m * smoothstep(0.0, 0.06, -q.y);
}
//                                                                          
fn lkDoorF(q: vec3f, n: vec3f, dr: vec2f, y: f32) -> f32 {
  let o = vec3f(q.x, min(q.y, y - 0.02), q.z);
  let a = normalize(vec3f(-dr.x, y, -dr.y) - o); let b = normalize(vec3f(dr.x, y, -dr.y) - o);
  let c = normalize(vec3f(dr.x, y, dr.y) - o); let d = normalize(vec3f(-dr.x, y, dr.y) - o);
  //                              
  var f = vec3f(0);
  f += lkEdgeV(a, b); f += lkEdgeV(b, c); f += lkEdgeV(c, d); f += lkEdgeV(d, a);
  f /= 6.2831853;
  let m = length(f); if (m < 1e-5) { return 0.0; }
  var u = f / m; if (u.y < 0.0) { u = -u; }
  //                                              
  let cs = dot(n, u); let s2 = min(m, 0.999); let sr = sqrt(s2);
  if (cs >= sr) { return m * cs; }
  let t = saturate((cs + sr) / (2.0 * sr)); return m * sr * t * t;
}
fn lkEdgeV(a: vec3f, b: vec3f) -> vec3f {
  let c = cross(a, b); let l = length(c); if (l < 1e-6) { return vec3f(0); }
  return c / l * acos(clamp(dot(a, b), -1.0, 1.0));
}

//                                                                                              
fn lkSide(n: vec3f) -> f32 { let c = dot(n, K(${R_X + 3}).xyz); let w = K(${R_X + 4}).w; let t = saturate((c + w) / (1.0 + w)); return t * t * (1.5 - 0.5 * t); }

//                                                                                                                
var<workgroup> lkSum: array<vec4f, 64>;
fn lkCell(i: i32, oa: f32, ob: f32) -> vec3f {
  let ph = (f32(i % ${NA}) + oa) / ${NA}.0 * 6.2831853; let b = ((f32(i / ${NA}) + ob) / ${NB}.0) * 2.0 - 1.0;
  return (V(9).xyz * cos(ph) + K(10).xyz * sin(ph)) * sqrt(max(1.0 - b * b, 0.0)) + V(7).xyz * b;
}
fn lkReduce(li: u32, v: vec4f) -> vec4f {
  lkSum[li] = v; workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) { if (li < s) { lkSum[li] += lkSum[li + s]; } workgroupBarrier(); }
  let r = lkSum[0]; workgroupBarrier(); return r;
}
@compute @workgroup_size(64) fn lkPrep(@builtin(local_invocation_index) li: u32) {
  let up = V(1).xyz; let A = V(7).xyz; let W0 = K(15).y;
  let lod = max(V(1).w - 5.0, 0.0);
  let dip = -V(14).y;
  var acc = vec4f(0);
  for (var i = i32(li); i < ${NA * NB}; i += 64) {
    var c = vec3f(0); var m = 0.0;
    for (var s = 0; s < 6; s++) {
      let d = lkCell(i, (f32(s % 3) + 0.5) / 3.0, (f32(s / 3) + 0.5) / 2.0);
      c += textureSampleLevel(olEnvT, olS, d, lod).rgb; m += step(dot(d, up), dip);
    }
    c = c / 6.0 * K(3).w; m /= 6.0;
    lkG[${G_DIR} + i] = vec4f(c, m);
    acc += vec4f(c, m);
  }
  let tot = lkReduce(li, acc);
  let mean = tot.rgb / max(tot.w, 1.0); let my = max(Y(mean), 1e-5);
  //                                                                                                  
  for (var i = i32(li); i < ${NA * NB}; i += 64) {
    let c = lkG[${G_DIR} + i]; let m = c.w;
    var e = vec3f(0);
    if (m > 0.0) {
      let inner = c.rgb / m; let y = max(Y(inner), 1e-6);
      let y2 = pow(clamp(y / my, 0.05, 8.0), K(12).x);
      let hue = mix(mean / my, inner / y, 0.5);
      e = sat(hue, K(2).w) * K(3).rgb * (y2 * m);
    }
    lkG[${G_DIR} + i] = vec4f(e, Y(e));
  }
  storageBarrier(); workgroupBarrier();
  for (var i = i32(li); i < ${NA * NB}; i += 64) {
    let n = lkCell(i, 0.5, 0.5); var c = vec3f(0);
    let fp = K(${R_X + 11}).x;
    for (var j = 0; j < ${NA * NB}; j++) { let w = dot(n, lkCell(j, 0.5, 0.5)); if (w > 0.0) { c += lkG[${G_DIR} + j].rgb * select(w, pow(w, fp), fp > 1.001); } }
    lkG[${G_IRR} + i] = vec4f(c * (2.0 * (fp + 1.0) / ${NA * NB}.0), 0.0);
  }
  storageBarrier(); workgroupBarrier();
  //                                                                                 
  let p = K(13).xyz; let q = p - V(6).xyz; let U = normalize(q - A * dot(q, A)); let T = cross(A, U);
  let z = 1.0 - (f32(li) + 0.5) / 32.0; let a = f32(li) * 2.39996; let rz = sqrt(max(1.0 - z * z, 0.0));
  let n = (T * cos(a) + A * sin(a)) * rz + U * z;
  let seen = mix(1.0, 0.08 + max(dot(n, K(${R_X + 2}).xyz), 0.0), K(${R_X + 2}).w);
  let wgt = seen * (0.05 + 0.95 * (1.0 - smoothstep(-0.15, 0.15, dot(n, V(10).xyz))));
  let f = lkField(p, n, 1.0, true);
  //                          
  let sunOnly = f.back - lkIrrAz(lkAz(U), 0.0) * K(4).w * f.cover * K(5).rgb * K(5).w;
  let g0 = lkReduce(li, vec4f(Y(f.earth), max(Y(sunOnly), 0.0), Y(f.back), 1.0) * wgt);
  let gs = g0 / max(g0.w, 1e-4);
  let g1 = lkReduce(li, vec4f(lkSide(n) * wgt, wgt, (0.05 + 0.95 * (1.0 - smoothstep(-0.15, 0.15, dot(n, V(10).xyz)))) * seen, seen));
  let sm = g1.x / max(g1.y, 1e-4);
  //                                                                    
  let raw = Y(irr(-up)) * K(3).w * min(0.975 / max(1.0 - dip * dip, 0.1), 4.0);
  //                                                                                                                
  let want = K(2).x * W0;
  let openN = max(Y(lkIrr(-up)), 1e-4);
  let follow = pow(clamp(raw / 0.1, 0.25, 4.0), K(2).y);
  var ge = min(want / max(gs.x, 1e-4), K(14).z * W0 / openN) * follow;
  //                                              
  var gb = mix(1.0, clamp(K(12).z * W0 / max(gs.y, 1e-4), 0.5, 2.0), K(14).x);
  //                                                                                            
  let hb = max(K(5).w, 1e-3);
  let sum = gs.x * ge + (gs.y * gb) / hb;
  let farK = K(${R_X + 10}).w;
  let lvl = select(sum * farK, K(15).w * W0 * K(${R_X + 8}).w * farK, K(15).w > 0.0);
  let share = K(${R_X + 3}).w;
  let gj = select(farK, clamp(pow(lvl * (1.0 - share) / max(sum, 1e-4), 0.95), 0.05, 3.0), K(15).w > 0.0);
  ge *= gj * K(2).z; gb *= gj;
  let sideK = lvl * share * follow * K(2).z / max(sm, 0.08);
  let gr = K(7).x * pow(clamp(0.12 / max(raw, 1e-3), 0.5, 3.0), K(14).y);
  for (var i = i32(li); i < ${2 * NA * NB}; i += 64) { let c = lkG[${G_DIR} + i]; lkG[${G_DIR} + i] = vec4f(c.rgb * ge, c.w); }
  storageBarrier(); workgroupBarrier();
  if (li == 0u) {
    lkG[0] = vec4f(gs.xyz, raw); lkG[1] = vec4f(lkIrr(-up), 1.0); lkG[2] = vec4f(gb, gr, ge, gj);
    let hue = lkG[1].rgb / max(Y(lkG[1].rgb), 1e-5);
    //                                                                                                                              
    let vis = saturate(gs.x / openN); let hid = K(${R_X + 9}).w;
    let sc = mix(sat(hue, K(${R_X + 8}).z), K(${R_X + 9}).xyz, hid) * K(${R_X + 4}).rgb; let side = sc / max(Y(sc), 1e-5) * sideK;
    lkG[3] = vec4f(hue * gs.x * ge + K(5).rgb * gs.y * gb + side * sm, 1.0);
    let m3 = lkG[3].rgb + K(3).rgb * 1e-4; lkG[4] = vec4f(m3 / Y(m3), 1.0);
    lkG[5] = vec4f(side, max(Y(lkG[3].rgb), 1e-4)); lkG[6] = vec4f(vis, hid, g1.z / max(g1.w, 1e-4), 0.0);
    lkG[7] = vec4f(mean / max(K(3).w, 1e-5), 1.0);
  }
}
//                                                                                 
@compute @workgroup_size(1) fn lkRooms() {
    for (var i = 0; i < i32(K(8).y); i++) {
      let b = lkRoom(i); let od = K(b + 2).xyz; let dr = vec2f(K(b + 1).w, K(b + 2).w);
      let lo = K(b + 4).xyz; let hi = K(b + 5).xyz; let sz = hi - lo;
      let wall = K(b + 3).w;
      let doorA = 4.0 * dr.x * dr.y; let area = 2.0 * (sz.x * sz.y + sz.y * sz.z + sz.x * sz.z);
      let L = V(10).xyz; let W = K(1).rgb;
      //                                                                                                     
      let sky = lkIrr(od) * (K(9).x * K(${R_X + 10}).w);
      let throat = W * (max(dot(od, L), 0.0) * K(12).w * K(b + 4).w);
      var flux = (sky + throat) * doorA;
      for (var j = 0; j < ${NP}; j++) { flux += W * K(b + 8 + j * 2).w * K(9).y; }
      for (var j = 0; j < i32(K(8).z); j++) { let l0 = K(${R_LAMP} + j * 4); if (i32(l0.w) == i) { flux += K(${R_LAMP + 2} + j * 4).rgb * 4.0; } }
      let amb = flux / area * wall / (1.0 - wall * 0.8) * K(9).z * K(b + 5).w * K(${R_X + 1}).rgb;
      lkG[${G_ROOM} + i * 4] = vec4f(sky, 1.0);
      lkG[${G_ROOM} + i * 4 + 1] = vec4f(throat, 1.0);
      lkG[${G_ROOM} + i * 4 + 2] = vec4f(amb, 1.0);
    }
}

//                      
fn lkF(f0: vec3f, c: f32) -> vec3f { let x = 1.0 - saturate(c); let x2 = x * x; return f0 + (1.0 - f0) * (x2 * x2 * x); }
fn lkDfg(f0: vec3f, r: f32, nv: f32) -> vec3f { return max(envBrdf(f0, r, nv), vec3f(0)); }
//                                           
fn lkBrdf(g: G, n: vec3f, v: vec3f, l: vec3f, lr: f32) -> vec3f {
  let nl = dot(n, l); if (nl <= 0.0) { return vec3f(0); }
  let nv = max(dot(n, v), 1e-3); let h = normalize(l + v); let vh = max(dot(v, h), 0.0);
  let r = clamp(g.rough, 0.03, 1.0); let a0 = max(r * r, 0.002); let a = min(sqrt(a0 * a0 + lr * lr * 0.25), 1.0);
  let f0 = mix(vec3f(g.f0), g.albedo, g.metal);
  var sp: f32;
  if (g.aniso > 0.01) {
    var T = g.anisoDir - n * dot(g.anisoDir, n);
    if (dot(T, T) < 1e-6) { T = cross(n, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n.y) > 0.9)); }
    T = normalize(T); let asp = sqrt(1.0 - 0.9 * clamp(g.aniso, 0.0, 0.95));
    sp = ggxA(n, T, cross(n, T), v, l, max(a * asp, 0.002), min(a / asp, 1.0));
  } else { sp = ggx(n, v, l, a); }
  var o = lkF(f0, vh) * sp * (1.0 + f0 * r * 0.6);
  if (g.metal < 1.0) {
    //                                                                           
    let sv = dot(l, v) - nl * nv; let t = select(1.0, max(nl, nv), sv > 0.0); let q = r * K(10).w; let A = 1.0 / (1.0 + 0.287793 * q);
    let E = lkDfg(vec3f(g.f0), r, nv).x;
    o += g.albedo * ((A + (1.0 - A) * g.albedo + A * q * sv / max(t, 0.05)) * (nl / OPI) * (1.0 - E) * (1.0 - g.metal));
    if (g.sheen > 0.0) {
      let nh = max(dot(n, h), 0.0); let sh = max(1.0 - nh * nh, 0.0078); let D = 4.5 * sh * sqrt(sqrt(sh)) / 6.2831853;
      o += g.sheen * K(11).y * g.albedo * (D / (8.0 * (nl + nv - nl * nv)) * nl);
    }
  }
  if (g.coat > 0.0) { let ca = max(g.coatRough * g.coatRough, 0.003); let Fc = lkF(vec3f(0.04), vh).x * g.coat; o = o * (1.0 - Fc) + Fc * ggx(n, v, l, sqrt(ca * ca + lr * lr * 0.25)); }
  return max(o, vec3f(0));
}

//                                                                                       
fn lkHit(o: vec3f, d: vec3f) -> f32 {
  let A = V(7).xyz; let q = o - V(6).xyz; let H = V(8);
  let ox = dot(q, A); let dx = dot(d, A); let oq = q - A * ox; let dq = d - A * dx;
  let r = hullR(clamp(ox, H.x, H.y));
  let a = dot(dq, dq); let b = dot(oq, dq); if (a < 1e-6 || b >= 0.0) { return -1.0; }
  let disc = b * b - a * (dot(oq, oq) - r * r); if (disc < 0.0) { return -1.0; }
  let t = max((-b - sqrt(disc)) / a, 0.0); let x = ox + dx * t;
  if (x < H.x || x > H.y - 1.0) { return -1.0; }
  return t;
}
//                                                                                            
fn lkCover(o: vec3f, d: vec3f, w: f32) -> vec2f {
  let A = V(7).xyz; let q = o - V(6).xyz; let H = V(8);
  let ox = dot(q, A); let dx = dot(d, A); let oq = q - A * ox; let dq = d - A * dx;
  let r = hullR(clamp(ox, H.x, H.y));
  let a = dot(dq, dq); let b = dot(oq, dq);
  let ev = K(${R_X + 15}).z;
  if (ev > 0.0) {
    //                                                                                  
    let D = max(length(oq), r + 0.01); let hz = -sqrt(max(1.0 - r * r / (D * D), 0.0));
    let el = b / max(length(oq), 1e-4); let sw = 0.15 + 0.6 * ev;
    let cv = 1.0 - smoothstep(hz - sw, hz + sw, el);
    let t2 = clamp((D - r) / max(-el, 0.15), 0.0, 12.0); let x2 = ox + dx * t2;
    return vec2f(t2, cv * smoothstep(H.x - 2.0, H.x + 2.0, x2) * (1.0 - smoothstep(H.y - 3.0, H.y + 1.0, x2)));
  }
  if (a < 1e-4 || b >= 0.0) { return vec2f(0); }
  let tc = -b / a; let m = length(oq + dq * tc); let s = max(tc * w, 0.05);
  let c = 1.0 - smoothstep(r - s, r + s, m);
  if (c <= 0.0) { return vec2f(0); }
  let t = max(tc - sqrt(max(r * r - min(m, r) * min(m, r), 0.0) / a), 0.0); let x = ox + dx * t;
  let e = smoothstep(H.x - s, H.x + s, x) * (1.0 - smoothstep(H.y - 1.0 - s, H.y - 1.0 + s, x));
  return vec2f(t, c * e);
}
//                                                                                                   
fn lkCalm(d: vec3f) -> vec3f {
  let w = K(${R_X + 15}).x; let c = -dot(d, V(1).xyz) - V(14).y;
  return mix(lkG[7].rgb * smoothstep(-w, w, c), env0(d, 1.0), 0.4);
}
//                                         
fn lkHullMirror(p: vec3f, d: vec3f, r: f32) -> vec3f {
  let A = V(7).xyz; let q = p - V(6).xyz; let x = dot(q, A);
  let rad = normalize(q - A * x + vec3f(1e-6));
  let n = rad;
  let L = V(10).xyz; let nl = max(dot(n, L), 0.0); let W = K(1).rgb;
  var tile = lkTile(x, rad);
  let ev = K(${R_X + 15}).z;
  if (ev > 0.0) { let tw = 0.06 + 0.4 * ev; tile = 1.0 - smoothstep(-tw, tw, dot(rad, V(9).xyz) - lkEdge(x)); }
  let along = (x - V(8).x) / V(21).z; let ri = floor(along); let fr = fract(along);
  let ph = lkAz(rad);
  let tg = normalize(cross(A, rad)); let arc = ph * V(6).w;
  let seg = floor(arc / 4.7 + ri * 0.37);
  let hv = vec2f(hash(vec2f(ri, seg)), hash(vec2f(seg, ri + 7.0))) - 0.5;
  let dt = K(${R_X + 14}).y; let cm = K(${R_X + 12}).z;
  let nb = normalize(n + (A * (hv.x * 0.05 + (fr - 0.5) * 0.05) + tg * hv.y * 0.03) * dt);
  let seam = 1.0 - 0.3 * dt * (1.0 - smoothstep(0.0, 0.04, min(fr, 1.0 - fr)));
  let R2 = reflect(d, nb);
  var sharp = env0(R2, max(r, 0.25));
  if (cm > 0.0) { sharp = mix(sharp, lkCalm(R2), cm); }
  sharp *= lkG[2].y;
  let broad = lkBack(n, ph, d, 0.0, 1.0) * lkG[2].x;
  let steel = (mix(sharp * 0.6 + W * nl * K(4).x, broad, K(15).x) + K(0).rgb * min(ggx(nb, -d, L, mix(0.45, 0.25, dt)), 2.0) * 0.2 * mix(0.6, 1.0, dt)) * seam * (1.0 + 0.16 * dt * (hash(vec2f(ri, 3.0)) - 0.5));
  let dark = vec3f(K(6).x) * (W * nl + lkIrr(n)) + sharp * 0.04;
  return mix(steel, dark, tile) * V(12).y;
}

//                                                                          
struct LkL { d: vec3f, l: vec3f }
fn lkLampAt(j: i32, p: vec3f) -> vec4f {
  let b = ${R_LAMP} + j * 4; let a = K(b); let e = K(b + 1); let c = K(b + 2); let dr = K(b + 3);
  //                                                            
  let cp = mix(lkNear(p, a.xyz, e.xyz), (a.xyz + e.xyz) * 0.5, 0.5); let dv = cp - p; let d2 = dot(dv, dv); let d = sqrt(d2); let l = dv / max(d, 1e-4);
  var k = 1.0 / (d2 + e.w * e.w);
  let x = d / c.w; k *= saturate(1.0 - x * x * x * x);
  if (dr.w > 0.0) { k *= saturate(dot(-l, dr.xyz) * 0.85 + 0.15); }
  return vec4f(l, k);
}
fn lkLamps(p: vec3f, n: vec3f, room: i32, shadow: bool) -> LkL {
  var o: LkL; o.d = vec3f(0); o.l = vec3f(0);
  var best = 0.0; var bl = vec3f(0, 1, 0); var bd = 1.0;
  if (shadow) {
    //                                              
    for (var j = 0; j < i32(K(8).z); j++) {
      let b = ${R_LAMP} + j * 4; if (i32(K(b).w) != room) { continue; }
      let q = lkLampAt(j, p); let w = q.w * Y(K(b + 2).rgb) * saturate(dot(n, q.xyz) + 0.15);
      if (w > best) { best = w; bl = q.xyz; bd = distance(p, (K(b).xyz + K(b + 1).xyz) * 0.5); }
    }
  }
  var sv = 1.0; if (best > 1e-4) { sv = mix(0.35, 1.0, lkBodyShadow(p, bl, bd, 0.25, 0.15)); }
  for (var j = 0; j < i32(K(8).z); j++) {
    let b = ${R_LAMP} + j * 4; if (i32(K(b).w) != room) { continue; }
    let q = lkLampAt(j, p); let nl = dot(n, q.xyz);
    if (nl <= -0.15 || q.w <= 0.0) { continue; }
    let E = K(b + 2).rgb * (q.w * saturate((nl + 0.15) / 1.15) * mix(1.0, sv, saturate(dot(q.xyz, bl))));
    o.d += E; o.l += q.xyz * Y(E);
  }
  return o;
}
fn lkLampSpec(p: vec3f, n: vec3f, v: vec3f, f0: vec3f, r: f32, room: i32) -> vec3f {
  var o = vec3f(0);
  for (var j = 0; j < i32(K(8).z); j++) {
    let b = ${R_LAMP} + j * 4; if (i32(K(b).w) != room) { continue; }
    let q = lkLampAt(j, p); if (dot(n, q.xyz) <= 0.0 || q.w <= 0.0) { continue; }
    let s = 0.12 * sqrt(q.w); let al = clamp(sqrt(r * r * r * r + s * s), 0.06, 1.0);
    o += lkF(f0, max(dot(v, normalize(q.xyz + v)), 0.0)) * (min(ggx(n, v, q.xyz, al), 20.0) * OPI * q.w) * K(b + 2).rgb;
  }
  return o;
}

struct LkR { i: i32, k: f32, q: vec3f }
fn lkWhere(p: vec3f) -> LkR {
  var o: LkR; o.i = -1; o.k = 0.0; o.q = vec3f(0);
  for (var i = 0; i < i32(K(8).y); i++) { let lq = lkLoc(i, p); let m = lkIn(i, lq); if (m > o.k) { o.k = m; o.i = i; o.q = lq; } }
  return o;
}

// ---- gathered light, at reduced resolution
struct LkI { e: vec3f, vis: f32, dir: vec3f, open: f32, ins: f32 }
${
  GIA.ON
    ? `fn lkGather(pc: vec3f, n: vec3f, depth: f32) -> LkI { return giAGather(pc, n); }
fn giAWas(pc: vec3f, n: vec3f, depth: f32) -> LkI {`
    : `fn lkGather(pc: vec3f, n: vec3f, depth: f32) -> LkI {`
}
  let p = pc + OF.cam.xyz; let L = V(10).xyz; let W = K(1).rgb;
  let rm = lkWhere(p); let ins = rm.k; let room = rm.i; let q = rm.q;
  let A = V(7).xyz; let hq = p - V(6).xyz; let hx = dot(hq, A); let hr = hq - A * hx; let hd = max(length(hr), 1e-3); let rad = hr / hd;
  let off = hd - hullR(clamp(hx, V(8).x, V(8).y));
  let X5 = K(${R_X + 5}); let sd = K(${R_X + 3}).xyz;
  var earth = vec3f(0); var back = vec3f(0); var body = vec3f(0); var lamp = vec3f(0); var bvis = 1.0; var lead = vec3f(0); var opn = 1.0;
  if (ins < 0.999) {
    //                                               
    let deep = select(0.0, 1.0 - smoothstep(-0.6, -0.15, off), V(7).w > 0.0 && hx > V(8).x + 1.0 && hx < V(8).y - 1.0);
    let keepD = (1.0 - deep * K(11).z) * (1.0 - ins);
    var sunV = 1.0;
    if (off < 5.0 && off > 0.05 && V(7).w > 0.0 && K(12).y > 0.0 && K(8).x > 0.5 && dot(n, rad) < 0.8) {
      //                                                                   
      let sp = 0.3 + off * 0.6; let hp = p - rad * off + (n - rad * dot(n, rad)) * sp;
      sunV = mix(1.0, lkBodyShadow(hp, L, 3.0, 0.4 + off * 0.5, 0.0), K(12).y);
    }
    var fl = lkField(p, n, sunV, depth < 6.0);
    fl.back *= lkG[2].x;
    var side = lkG[5].rgb * lkSide(n);
    if (X5.w > 0.0 && K(8).x > 0.5 && off < 6.0 && Y(side) > 0.004) { side *= mix(1.0, lkBodyShadow(p, sd, 1.4, K(${R_X + 11}).z, 0.22), X5.w); }
    let bo = lkBodies(p, n, fl.earth + fl.back + lkG[3].rgb * 0.5);
    bvis = mix(1.0, bo.vis, K(6).y);
    let bb = bo.back * K(6).z;
    var e1 = fl.earth * bvis + side * mix(1.0, bvis, 0.5); var e2 = fl.back * bvis;
    //                                                                                       
    let y = Y(e1 + e2); let m = lkG[5].w;
    let k = clamp(pow(max(y, m * 0.05) / m, X5.x - 1.0), 0.35, 2.5);
    e1 *= k; e2 *= k;
    earth += e1 * keepD; back += e2 * keepD; body += bb * keepD;
    let ld = normalize(-V(1).xyz + rad * 0.6);
    lead += (ld * Y(fl.earth * bvis) + sd * Y(side) * 1.3 - rad * Y(fl.back * bvis)) * k * keepD + bo.dir * K(6).z * keepD;
    opn = keepD / max(1.0 - ins, 1e-3);
    if (K(15).z > 0.5) { let lm = lkLamps(p, n, -1, false); lamp += lm.d * (1.0 - ins); lead += lm.l; }
  }
  if (ins > 0.001) {
    let b = lkRoom(room); let dr = vec2f(K(b + 1).w, K(b + 2).w); let lo = K(b + 4).xyz; let hi = K(b + 5).xyz;
    let nq = lkLocD(room, n);
    let sky = lkG[${G_ROOM} + room * 4].rgb; let throat = lkG[${G_ROOM} + room * 4 + 1].rgb; let amb = lkG[${G_ROOM} + room * 4 + 2].rgb;
    let ff = lkDoorF(q, nq, dr, 0.0);
    let tgt = vec3f(clamp(q.x, -dr.x * 0.5, dr.x * 0.5), 0.0, clamp(q.z, -dr.y * 0.5, dr.y * 0.5));
    let tq = tgt - q; let td = max(length(tq), 1e-3); let tw = lkWorD(room, tq / td);
    let open = lkBodyShadow(p, tw, td + 0.3, clamp(0.5 * (dr.x + dr.y) / max(td, 0.3), 0.1, 1.0), 0.2);
    let door = (sky + throat) * ff * mix(0.25, 1.0, open);
    var lr = tw * (Y(door) + 1e-5);
    var pb = vec3f(0);
    for (var j = 0; j < ${NP}; j++) {
      let P0 = K(b + 8 + j * 2); let P1 = K(b + 9 + j * 2);
      if (P0.w <= 0.0) { continue; }
      let dv = P0.xyz - p; let d2 = dot(dv, dv); let l = dv / sqrt(max(d2, 1e-6));
      let r2 = P1.w * P1.w;
      let c = W * (P0.w * saturate(dot(P1.xyz, -l) * 0.75 + 0.25) * saturate(dot(n, l) * 0.9 + 0.1) / (d2 + r2) / OPI) * K(9).y;
      pb += c * K(${R_X + 1}).rgb; lr += l * Y(c);
    }
    let lm = lkLamps(p, n, room, false);
    lr += lm.l;
    //                                                                                                    
    let ctr = (lo + hi) * 0.5; let hs = (hi - lo) * 0.5;
    let rel = (q - ctr) / hs;
    let tow = saturate(0.5 - 0.5 * dot(nq, rel / max(length(rel), 0.3)));
    let ed = max(min(q - lo, hi - q), vec3f(0));
    let mid = ed.x + ed.y + ed.z - min(ed.x, min(ed.y, ed.z)) - max(ed.x, max(ed.y, ed.z));
    let corner = mix(0.5, 1.0, smoothstep(0.0, 0.5, mid));
    let fall = mix(1.0, K(9).w, saturate(-q.y / max(-lo.y, 0.1)));
    let am = amb * (0.4 + 1.2 * tow) * corner * fall * (1.0 - ff * 0.7);
    let bo = lkBodies(p, n, door + pb + am);
    let bv = mix(1.0, bo.vis, K(6).y);
    bvis = mix(bvis, bv, ins); opn = mix(opn, open, ins);
    earth += door * ins; back += (pb + am * bv) * ins; body += bo.back * K(6).z * ins; lamp += lm.d * ins;
    lead += lr * ins;
  }
  var o: LkI;
  o.e = (earth + back + body);
  //                                                        
  let ceil = K(${R_X}).w * K(15).y;
  if (ceil > 0.0 && ins < 1.0) { let y = Y(o.e); let k = mix(1.0 / sqrt(1.0 + (y * y) / (ceil * ceil)), 1.0, ins); o.e *= k; lead *= k; }
  o.e *= K(7).y; lead *= K(7).y;
  //                                                                                  
  let lift = K(14).w * K(15).y * K(${R_X + 11}).w * mix(0.6, 1.0, bvis) * mix(1.0, 0.4 + 1.2 * lkSide(n), K(${R_X + 7}).w);
  if (lift > 0.0) { let y = Y(o.e); let y2 = sqrt(y * y + lift * lift * (1.0 - 0.6 * ins)); o.e = o.e + lkG[4].rgb * (y2 - y); lead += sd * (y2 - y) * 0.7; }
  if (K(7).z > 0.0) {
    //                                                                                 
    let fl2 = K(7).z * K(15).y * (0.35 + 0.9 * lkSide(n)) * bvis;
    o.e += K(3).rgb * fl2; lead += sd * fl2 * 0.8;
  }
  o.e += lamp;
  let dbg = i32(K(1).w);
  if (dbg == 11) { o.e = earth; } else if (dbg == 12) { o.e = back; } else if (dbg == 13) { o.e = body; } else if (dbg == 14) { o.e = lamp; }
  let tot = Y(o.e) + 1e-5;
  o.dir = lead / max(max(length(lead), tot), 1e-5);
  o.vis = bvis; o.open = opn; o.ins = ins;
  return o;
}

const LKS = ${SCALE};
@group(1) @binding(11) var<storage, read_write> lkLo: array<vec4u>;
fn lkLoSize() -> vec2i { return (vec2i(OF.res.xy) + LKS - 1) / LKS; }
fn lkLoPx(c: vec2i) -> vec2i { return min(c * LKS + LKS / 2, vec2i(OF.res.xy) - 1); }
//                                                                                    
fn lkTag(inst: u32, part: u32) -> u32 {
  if (inst == 0u || part == 0u || inst > olOwn[0]) { return 0u; }
  let b = 1u + (inst - 1u) * 3u; let first = olOwn[b]; let n = olOwn[b + 1u];
  if (n == 0u || part < first || part >= first + n) { return 0u; }
  return olOwn[olOwn[b + 2u] + part - first];
}
//                                                               
fn lkSkip(px: vec2i, p: vec3f, n: vec3f) -> bool {
  if (V(33).z > 0.0) { let S = textureLoad(gt_source, px, 0); if (owned(S.a, S.r)) { return true; } }
  if (K(11).w > 0.5) { return false; }
  let al = textureLoad(gt_albedo, px, 0);
  if (al.a < 0.7 || (textureLoad(gt_id, px, 0).x & 255u) > 32u || V(7).w <= 0.0) { return false; }
  let A = V(7).xyz; let hq = p - V(6).xyz; let hx = dot(hq, A); let hr = hq - A * hx; let hd = length(hr);
  if (abs(hd - hullR(clamp(hx, V(8).x, V(8).y))) > 0.1 || dot(n, hr / hd) < 0.86) { return false; }
  let alb = al.rgb * al.rgb; let mx = max(alb.r, max(alb.g, alb.b)); let mn = min(alb.r, min(alb.g, alb.b));
  return (mx - mn) / max(mx, 1e-3) < 0.25;
}
@compute @workgroup_size(8, 8) fn lkLow(@builtin(global_invocation_id) gid: vec3u) {
  let sz = lkLoSize(); let c = vec2i(gid.xy); if (any(c >= sz)) { return; }
  let i = (c.y * sz.x + c.x) * 2; let px = lkLoPx(c); let d = g_depth(px);
  if (d > 1e8) { lkLo[i + 1] = vec4u(0u); return; }
  let pc = g_pos(px); let n = normalize(textureLoad(gt_normal, px, 0).xyz + vec3f(0, 1e-9, 0));
  if (lkSkip(px, pc + OF.cam.xyz, n)) { lkLo[i + 1] = vec4u(0u); return; }
${GIA.ON ? '{ let giI = textureLoad(gt_id, px, 0).x; giAMover = select(0.0, 1.0, (giI & 255u) > 32u || (giI >> 16u) != 0u); }' : ''}
  let o = lkGather(pc, n, d);
  let e = clamp(o.e, vec3f(0), vec3f(100));
  lkLo[i] = vec4u(pack2x16float(e.rg), pack2x16float(vec2f(e.b, o.vis)), pack4x8snorm(vec4f(o.dir, o.open)), bitcast<u32>(o.ins));
  ${GIA.ON ? `lkLo[i + 1] = vec4u(bitcast<u32>(d), pack4x8snorm(vec4f(n, 0.0)), giAOut.x, giAOut.y);` : `lkLo[i + 1] = vec4u(bitcast<u32>(d), pack4x8snorm(vec4f(n, 0.0)), 0u, 0u);`}
}
fn lkUp(px: vec2i, pc: vec3f, n: vec3f, d: f32) -> LkI {
  let sz = lkLoSize(); let f = (vec2f(px) - f32(LKS / 2)) / f32(LKS); let c0 = vec2i(floor(f)); let t = f - floor(f);
  var o: LkI; o.e = vec3f(0); o.vis = 0.0; o.dir = vec3f(0); o.open = 0.0; o.ins = 0.0;
  var ws = 0.0; let itol = 1.0 / (0.02 + d * 0.03); ${GIA.ON ? `let rk = 1.0; var giCl = 0u; var giCw = 0.0; var giNq = vec3f(0);` : `let rk = K(${R_X + 5}).y;`}
  for (var k = 0; k < 4; k++) {
    let oc = vec2i(k & 1, k >> 1u); let c = clamp(c0 + oc, vec2i(0), sz - 1);
    let i = (c.y * sz.x + c.x) * 2;
    let g = lkLo[i + 1]; if (g.x == 0u) { continue; }
    let s = lkLo[i];
    let dq = bitcast<f32>(g.x); let nq = unpack4x8snorm(g.y).xyz;
    let pl = (dq - d) * itol;
    let bw = mix(1.0 - t.x, t.x, f32(oc.x)) * mix(1.0 - t.y, t.y, f32(oc.y)) + 0.03;
    let cs = saturate(dot(n, nq));
    let w = bw / (1.0 + pl * pl * pl * pl + 1e-4) * (0.15 + cs * cs) + 1e-12;
    let a = unpack2x16float(s.x); let b = unpack2x16float(s.y); let m = unpack4x8snorm(s.z);
    //                                                                                            
    let g0 = max(1.0 + dot(nq, m.xyz) * rk, 0.25); let g1 = max(1.0 + dot(n, m.xyz) * rk, 0.25);
    ${GIA.ON ? `if (g.z != 0u) { o.e += vec3f(a, b.x) * w; giCl = g.z; giCw += bitcast<f32>(g.w) * w; giNq += nq * w; } else { o.e += vec3f(a, b.x) * w; }` : `o.e += vec3f(a, b.x) * (w * clamp(g1 / g0, 0.4, 2.2));`}
    o.vis += b.y * w; o.open += m.w * w; o.ins += bitcast<f32>(s.w) * w; ws += w;
  }
  ${GIA.ON ? `if (ws <= 0.0) { let gf = giAField(pc + OF.cam.xyz, n); o.e = gf.rgb; o.vis = 1.0; o.open = gf.w; return o; }` : `if (ws <= 0.0) { o.e = lkG[3].rgb * K(7).y; o.vis = 1.0; o.open = 1.0; return o; }`}
  let iw = 1.0 / ws; o.e *= iw;${GIA.ON ? ' if (giCl != 0u) { let cl = i32(giCl) - 1; o.e = max(o.e + (giAGrid(cl, n).rgb - giAGrid(cl, normalize(giNq)).rgb) * (giCw * iw), o.e * 0.3); }' : ''} o.vis *= iw; o.open *= iw; o.ins *= iw;
  return o;
}

//                                                                                                                 
//                                                                                                    
fn lkTileShade(g: G, px: vec2i, sa: vec4f) -> vec3f {
  let n = g.n; let v = g.V; let L = V(10).xyz; let T6 = K(${R_X + 6}); let T7 = K(${R_X + 7});
  let nv = max(dot(n, v), 1e-3); let r = clamp(g.rough, 0.03, 1.0); let q5 = 1.0 - nv;
  let I = lkUp(px, g.pos, n, g.depth);
  ${GIA.ON ? `let ao = saturate(g.occl);` : `let ao = saturate(sa.y);`}
  var col = vec3f(0);
  let nl = dot(n, L);
  if (sa.x > 0.0 && nl > 0.0) {
    let h = normalize(L + v); let nh = max(dot(n, h), 0.0); let a = max(r * r, 0.002); let a2 = a * a;
    let dd = nh * nh * (a2 - 1.0) + 1.0; let D = a2 / (OPI * dd * dd);
    let G2 = 0.5 / (mix(2.0 * nl * nv, nl + nv, a) + 1e-5);
    let E = K(0).rgb * (T6.x * sa.x * nl);
    let sp = lkF(vec3f(g.f0), max(dot(v, h), 0.0)) * (D * G2) * E;
    col = g.albedo / OPI * E + hold(sp, T6.y, T6.y);
  }
  //                                                                     
  let fd = normalize(mix(n, V(3).xyz, 0.25));
  let fill = sat(irr(fd) * T6.z, 0.8) * K(3).rgb;
  ${GIA.ON ? `col += g.albedo * giData[21].x * I.e * g.occl;` : `col += g.albedo * (fill + I.e * 0.5) * ao;`}
  let A = V(7).xyz; let hq = g.wpos - V(6).xyz; let hx = dot(hq, A); let hr = hq - A * hx; let hd = length(hr);
  var shell = 0.0;
  if (abs(hd - hullR(clamp(hx, V(8).x, V(8).y))) < 0.15) { shell = smoothstep(0.6, 0.85, dot(n, hr / max(hd, 1e-4))); }
  let mx = max(g.albedo.r, max(g.albedo.g, g.albedo.b));
  let sk = shell * (1.0 - smoothstep(0.09, 0.12, mx));
  let rr = mix(r, min(r, 0.4), sk);
  var F = lkDfg(vec3f(max(g.f0, 0.02)), rr, nv).x * 0.6 + g.coat * (0.04 + 0.96 * q5 * q5 * q5 * q5 * q5) * 0.8;
  ${GIA.ON ? `F = (F + T6.w * sk * (0.3 + 0.7 * q5 * q5)) * giData[21].y;` : `F += T6.w * sk * (0.3 + 0.7 * q5 * q5);`}
  var R = reflect(-v, n); let rn = dot(R, n); if (rn < 0.02) { R = normalize(R + n * (0.02 - rn)); }
  col += (env0(R, rr) * T7.x + vec3f(V(5).w)) * F * mix(ao, 1.0, 0.3);
  return col + g.emit;
}

fn lkShade(g: G, px: vec2i, sa: vec4f, lit: vec3f) -> vec3f {
  let n = g.n; let v = g.V; let p = g.wpos; let L = V(10).xyz;
  let nv = max(dot(n, v), 1e-3); let r0 = clamp(g.rough, 0.03, 1.0);
  let f0 = mix(vec3f(g.f0), g.albedo, g.metal);
  let dif = g.albedo * (1.0 - g.metal);
  let dbg = i32(K(1).w);
  //                                                                                                                            
  let M2 = K(${R_X + 12}); let M3 = K(${R_X + 13}); let M4 = K(${R_X + 14});
  var fin = M2.x * smoothstep(0.2, 0.6, g.metal);
  if (fin > 0.0 && r0 < 0.2 && g.kind > 32u) {
    //                                             
    for (var i = 15; i < 19; i++) { let h = V(i); if (h.w > 0.0) { fin *= smoothstep(h.w * 0.8, h.w, distance(p, h.xyz)); } }
  }
  var r = r0;
  if (fin > 0.0) { let a2 = r0 * r0; let b2 = M2.y * M2.y; r = mix(r0, min(sqrt(sqrt(a2 * a2 + b2 * b2)), 1.0), fin); }

  if (K(${R_X + 7}).y > 0.5 && g.kind < 33u && lkTag(g.inst, g.part) == 2u && dbg < 11) { return lkTileShade(g, px, sa); }
  var sun = vec3f(0); var sunD = vec3f(0);
  let Fd = lkDfg(vec3f(g.f0), r0, nv).x;
  //                                                                                                     
  var trim = 0.0; let X10 = K(${R_X + 10});
  if (K(11).w > 0.5 && g.kind < 33u && g.metal > 0.3) { trim = (1.0 - smoothstep(0.12, 0.2, abs(offHull(p)))) * smoothstep(0.3, 0.7, g.metal); }
  if (sa.x > 0.0) {
    ${GIA.ON ? `let E = K(0).rgb * (sa.x * mix(1.0, g.occl, K(8).w) * giData[8].w);` : `let E = K(0).rgb * (sa.x * mix(1.0, g.occl, K(8).w));`}
    var gs = g; gs.rough = mix(r, max(r, X10.z), trim); gs.aniso = g.aniso * mix(1.0, M3.w, fin);
    let all = lkBrdf(gs, n, v, L, 0.0047) * E;
    sunD = min(dif * ((1.0 - Fd) * max(dot(n, L), 0.0) / OPI) * E, all);
    sun = hold(all - sunD, K(11).x, K(11).x);
    if (fin > 0.0) {
      //                                                             
      let sc = f0 * E * (max(dot(n, L), 0.0) / OPI * M3.z * g.metal);
      sun = mix(sun, hold(sun * K(${R_X + 15}).y + sc, M3.x, M3.y), fin);
    }
    if (trim > 0.0) { sun = mix(sun, hold(sun, X10.x, X10.y), trim); }
  }

  let I = lkUp(px, g.pos, n, g.depth);
  var ind = I.e;
  //                                                                                                      
  ${GIA.ON ? `` : `if (I.ins > 0.0) { ind *= mix(1.0, K(${R_X + 1}).w, I.ins * smoothstep(-0.1, 0.3, dot(n, L))); }`}
  let F = lkDfg(f0, r, nv);
  ${GIA.ON ? `let ao0 = select(saturate(g.occl), saturate(sa.y), g.kind > 32u || g.mover != 0u);` : `let ao0 = pow(saturate(sa.y), K(6).w);`}
  //                                                                    
  let alb1 = dif + f0 * g.metal;
  let ma = 2.0404 * alb1 - 0.3324; let mb = -4.7951 * alb1 + 0.6417; let mc = 2.7552 * alb1 + 0.6903;
  ${GIA.ON ? `let ao = vec3f(ao0);` : `let ao = mix(vec3f(ao0), max(vec3f(ao0), ((ao0 * ma + mb) * ao0 + mc) * ao0), K(7).w);`}

  var env = ind; var spec = vec3f(0); var ins = 0.0;
  let glossy = g.metal > 0.2 || g.coat > 0.05 || (r0 < 0.5 && Fd > 0.03);
  if (glossy) {
    var R = reflect(-v, n); let rn = dot(R, n); if (rn < 0.02) { R = normalize(R + n * (0.02 - rn)); }
    let envG = lkG[2].y;
    let rm = lkWhere(p); ins = rm.k;
    env = vec3f(0);
    if (ins < 0.999) {
      let off = offHull(p);
      let Rd = normalize(mix(R, n, r * r * r * 0.6));
      let rb = min(r + M2.w * fin, 1.0); let cm = M2.z * fin;
      var e = env0(Rd, rb);
      if (g.aniso > 0.01) { let k = g.aniso * mix(1.0, M3.w, fin) * (0.1 + r * 0.6); let T = g.anisoDir; e = e * 0.4 + (env0(normalize(Rd + T * k), rb) + env0(normalize(Rd - T * k), rb)) * 0.3; }
      if (cm > 0.0) { e = mix(e, lkCalm(Rd), cm); }
      e *= envG;
      if (V(7).w > 0.0 && off > 0.06 && (g.metal > 0.2 || r < 0.3)) {
        var hc = vec2f(0);
        if (fin > 0.0) { hc = lkCover(p + n * 0.02, Rd, 0.05 + rb * rb * 1.2); }
        else { let t = lkHit(p + n * 0.02, Rd); hc = vec2f(t, select(0.0, 1.0, t >= 0.0)); }
        if (hc.y > 0.0) { e = mix(e, lkHullMirror(p + Rd * hc.x, Rd, rb), V(7).w * hc.y); }
      }
      let bmk = mix(1.0, M4.x, fin);
      if (g.metal > 0.5 && r < 0.4 + 0.2 * fin && bmk > 0.01 && g.depth < 8.0) { let bm = lkBodyMirror(p, Rd, r, lkG[3].rgb); e = mix(e, bm.rgb, bm.a * bmk); }
      if (fin > 0.0) { e = sat(e, mix(1.0, M4.z, fin)) * mix(1.0, M4.w, fin); }
      //                                                                                      
      ${GIA.ON ? `e = mix(e, ind, smoothstep(0.15, 0.6, r) * g.metal * K(${R_X}).z);` : `e = mix(e, max(e, ind * 1.5), smoothstep(0.15, 0.6, r) * g.metal * K(${R_X}).z);`}
      //                                                                
      if (K(11).w > 0.5 && off < 0.12 && g.kind < 33u) { e = max(e, (ind * 2.0 + K(1).rgb * (0.12 * max(dot(n, L), 0.0) * sa.x)) * g.metal * K(${R_X + 8}).y); }
      let ev = K(${R_X + 15}).z * fin;
      if (ev > 0.0) {
        //                                                                                                       
        let pv = K(${R_X + 15}).w * K(15).y; let y = Y(e);
        let y2 = pv * pow(max(y, 0.02 * pv) / pv, 1.0 - ev);
        let tint = mix(lkG[4].rgb, e / max(y, 1e-5), smoothstep(0.05 * pv, 0.6 * pv, y));
        e = tint * y2;
      }
      ${GIA.ON ? `env += e * (1.0 - ins) * mix(I.open, 1.0, 0.35);` : `env += e * (1.0 - ins) * select(I.open, 1.0, ins > 0.0);`}
      ${GIA.ON ? `` : `if (K(15).z > 0.5) { spec += lkLampSpec(p, n, v, f0, r, -1); }`}
    }
    if (ins > 0.001) {
      let b = lkRoom(rm.i); let dr = vec2f(K(b + 1).w, K(b + 2).w); let lo = K(b + 4).xyz; let q = rm.q;
      let rq = lkLocD(rm.i, R);
      let fall = mix(1.0, K(9).w, saturate(-q.y / max(-lo.y, 0.1)));
      ${GIA.ON ? `var e = ind;` : `var e = lkG[${G_ROOM} + rm.i * 4 + 2].rgb * (K(b + 3).w * 1.2 * fall) + ind * 0.25;`}
      if (rq.y > 0.01) {
        let t = -q.y / rq.y; let hp = abs((q + rq * t).xz) - dr; let w = 0.05 + t * r * r * (1.0 + fin);
        let thru = 1.0 - smoothstep(-w, w, max(hp.x, hp.y));
        if (thru > 0.0) {
          var o = env0(R, r); if (fin > 0.0) { o = mix(o, lkCalm(R), M2.z * fin); }
          ${GIA.ON ? `e = mix(e, o * envG, thru * I.open);` : `e = mix(e, o * envG + lkG[${G_ROOM} + rm.i * 4 + 1].rgb, thru * mix(0.3, 1.0, I.open));`}
        }
      }
      let ev2 = K(${R_X + 15}).z * fin;
      if (ev2 > 0.0) { let pv = max(Y(lkG[${G_ROOM} + rm.i * 4 + 2].rgb * (K(b + 3).w * 1.2) + lkG[3].rgb * 0.25), 1e-4) * 1.5; let y = max(Y(e), 0.02 * pv); e = mix(lkG[4].rgb, e / max(Y(e), 1e-5), smoothstep(0.05 * pv, 0.6 * pv, Y(e))) * (pv * pow(y / pv, 1.0 - ev2)); }
      env += e * ins;
      ${GIA.ON ? `` : `if (g.metal > 0.5 && r0 < 0.5) { spec += lkLampSpec(p, n, v, f0, r, rm.i) * ins; }`}
    }
  }
  //                                                                                                                              
  ${GIA.ON ? `let sh = select(K(${R_X}), vec4f(giData[6].w, giData[7].w, K(${R_X}).zw), giData[6].w > 0.0);` : `let sh = K(${R_X});`}
  let dc = sunD + dif * (1.0 - Fd) * ind * ao;
  let dy = Y(dc); var dk = 1.0;
  if (dy > sh.x * 0.5) {
    let rf = mix(dy, dy * 0.7 / clamp(Y(dif), 0.3, 1.0), K(${R_X + 5}).z);
    if (rf > sh.x) { let x = rf - sh.x; dk = (sh.x + x / (1.0 + x / sh.y)) / rf; }
  }
  var col = sun + spec * ao + dc * dk;
  let sv = mix(ao, vec3f(1), 0.25 * (1.0 - r)) * select(1.0, mix(1.0, I.vis, 0.6), glossy);
  col += F * env * sv;
  let q5 = 1.0 - nv;
  col += dif * ind * ao * (g.sheen * K(11).y * 0.25 * q5 * q5 * q5);
  if (g.coat > 0.01) { let Fc = lkF(vec3f(0.04), nv).x * g.coat; col = col * (1.0 - Fc) + Fc * env * sv; }
  col += g.emit;
${GIA.ON ? 'col = giATone(col) * giData[2].rgb;' : ''}
  if (dbg == 10) { col = sun + hold(sunD, sh.x, sh.y); }
  if (dbg >= 11) {
    if (dbg <= 14) { col = ind; } else if (dbg == 15) { col = env; } else if (dbg == 16) { col = vec3f(I.vis, ao0, I.open) * 0.1; }
    else if (dbg == 17) { col = ind * ao; } else if (dbg == 18) { col = g.albedo * 0.2; } else if (dbg == 19) { col = vec3f(g.metal, g.rough, g.occl) * 0.2; } else if (dbg == 20) { col = (n * 0.5 + 0.5) * 0.2; } else if (dbg == 22) { col = F * env * sv; } else if (dbg == 23) { col = sun; } else { col = lit; }
  }
  return col;
}
`;
/*                                                 */
/*                                                                                                                    */
function sideOf(h, p, L, eye, seen, up) {
  const q = sub(p, h.o),
    U = norm(mad(q, h.x, -dot(q, h.x))),
    T = cross(h.x, U);
  let best = null,
    bs = -1e9;
  for (let i = 0; i < 32; i++)
    for (const el of [-0.25, 0.1, 0.4]) {
      const a = (i / 32) * 2 * Math.PI,
        c = Math.cos(el);
      const d = mad(mad(mul(T, Math.cos(a) * c), h.x, Math.sin(a) * c), U, Math.sin(el));
      const away = -dot(d, L),
        view = dot(d, eye),
        earth = -dot(d, up);
      const across = 1 - Math.abs(view - 0.35) * 1.6;
      const sc = 1.0 * away + (seen ? 1.3 * across : 0) + 0.5 * earth - 0.3 * Math.max(0, el);
      if (sc > bs) {
        bs = sc;
        best = d;
      }
    }
  return best;
}
/*
 */
export function farOf(E, rec, F = {}) {
  const alt = E.K?.altitude ?? rec.altitude ?? 400,
    R = 6371;
  if (!(alt > 401) || F.on === false) return { f: 0, size: 1, alt };
  const tan = (a) => Math.sqrt((R + a) ** 2 - R * R) / R,
    area = (t) => 1 / (1 + t * t),
    t0 = tan(400);
  const grow = tan(alt) / t0;
  let drawn = 1;
  const H = rec.hostEarth;
  if (rec.globe && H?.radius)
    drawn = Math.max(1, Math.tan(rec.globe.dip) / Math.tan(Math.acos(H.radius / (H.radius + (H.alt ?? 400)))));
  let size = area(t0 * Math.max(Math.pow(grow, F.follow ?? 0.5), drawn)) / area(t0);
  size = Math.min(size, Math.min(1, Math.cos(E.G.dip) ** 2 / 0.9));
  return { f: clamp(-Math.log(size) / 0.177, 0, F.most ?? 2), size, alt };
}
const unit = (c) => {
  const y = lum(c) || 1;
  return c.map((v) => v / y);
};
export function pack(U, K0, f, E, S0, rec, sc, claimed = false) {
  let S = S0.preset && PRESETS[S0.preset] ? merge(S0, PRESETS[S0.preset]) : S0;
  if (sc.finish && PRESETS[sc.finish]) S = merge(S, PRESETS[sc.finish]);
  const Wf = S.withFolds,
    Sh = rec.S?.shadow;
  const fk = Wf && Sh && Sh !== false && Sh.on !== 0 && Sh.folds > 0 ? clamp(Sh.folds / (Wf.at || 1.8)) : 0;
  if (fk > 0) {
    const k = (v) => 1 + ((v ?? 1) - 1) * fk,
      R0 = S.room || {},
      B0 = S.bodies || {};
    S = {
      ...S,
      shadeLevel: S.shadeLevel * k(Wf.level),
      shadeLift: S.shadeLift * k(Wf.lift),
      aoBounce: Math.min(1, S.aoBounce + (Wf.aoBounce || 0) * fk),
      bodies: { ...B0, bounce: B0.bounce * k(Wf.bounce) },
      room: { ...R0, ambient: R0.ambient * k(Wf.room), bounce: R0.bounce * k(Wf.roomBounce) },
    };
  }
  const put = (i, a, b = 0, c = 0, d = 0) => {
    const o = (K0 + i) * 4;
    if (typeof a === 'number') {
      U[o] = a;
      U[o + 1] = b;
      U[o + 2] = c;
      U[o + 3] = d;
    } else {
      U[o] = a[0];
      U[o + 1] = a[1];
      U[o + 2] = a[2];
      U[o + 3] = b;
    }
  };
  const h = rec.hull,
    t = f.local ?? 0;
  const sunC = Array.from(f.sun?.irradiance || [1, 1, 1]),
    L = norm(Array.from(f.sun?.dir || E.G.L0));
  const lvl = S.sunLevel ?? 1,
    gain = lvl * (S.sunGain ?? 1),
    tint = S.sunTint || [1, 1, 1];
  const sun = sunC.map((c, i) => c * gain * tint[i]),
    W = mul(sun, 1 / Math.PI);
  const W0 = (Math.max(lum(sunC), 0.1) / Math.PI) * lvl;
  const envG = E.gain / (E.K?.envGain || 1);
  const B = S.bounce || {},
    Rm = S.room || {},
    Bd = S.bodies || {};
  put(0, sun, 1);
  put(1, W, S.debug || 0);
  put(2, S.earthLevel, S.earthFollow, S.fill, S.fillSat);
  put(3, S.fillTint, envG);
  put(4, B.scatter, B.gloss, B.power, B.earth);
  put(5, unit(B.tint), S.hullBounce);
  put(6, B.tile, Bd.occlusion, Bd.bounce, S.ao);
  put(7, envG * S.reflect, S.shadeGain, S.shadeFloor, S.aoBounce);
  put(9, Rm.door, Rm.bounce, Rm.ambient, Rm.fall);
  put(10, norm(cross(h.x, h.y)), S.diffuseRough);
  put(11, S.specLimit * W0, S.clothSheen, S.interior, claimed && S.rim !== false ? 1 : 0);
  put(12, S.earthContrast, B.shadow, B.level, Rm.throat);
  put(14, B.steady, S.reflectSteady, S.earthMax, S.shadeLift);
  put(R_X, S.shoulder[0] * W0, S.shoulder[1] * W0, S.satin, S.shadeCeil);
  put(R_X + 1, Rm.tint, Rm.inSun ?? 1);
  const Sd = S.side || {},
    Tl = S.tiles || {},
    full = Math.max(lum(sunC), 0.1) / Math.PI;
  const own = (S.fillTint || [1, 1, 1]).some((v) => Math.abs(v - 1) > 0.01);
  const Fr = S.far || {},
    far = farOf(E, rec, Fr),
    ff = far.f;
  const farK = Math.max(Fr.least ?? 0.8, 1 - (Fr.dim ?? 0) * ff),
    focus = (Fr.focus ?? 0) * ff;
  const wrap = (Sd.wrap ?? 0.3) - 0.15 * focus,
    share = Math.min(0.9, (Sd.share ?? 0) + ((Sd.share ?? 0) > 0 ? 0.08 * focus : 0));
  put(R_X + 11, 1 + 0.6 * focus, ff, Math.max(0.25, 0.45 - 0.08 * focus), 1);
  put(R_X + 4, own ? [1, 1, 1] : unit(Sd.tint || [1, 1, 1]), wrap);
  put(
    R_X + 5,
    (S.shadeShape ?? 1) + 0.1 * focus,
    S.relief ?? 1,
    S.shoulderKeep ?? 0,
    Math.min(1, (Sd.shadow ?? 0) * (1 + 0.1 * focus)),
  );
  const Mt = S.metal || {},
    mOn = Mt.on === false ? 0 : (Mt.amount ?? 0);
  put(R_X + 12, mOn, Mt.rough ?? 0.45, (Mt.calm ?? 0) * (mOn > 0 ? 1 : 0), Mt.blur ?? 0);
  put(R_X + 13, (Mt.glint?.[0] ?? 0.3) * W0, (Mt.glint?.[1] ?? 0.4) * W0, Mt.scatter ?? 0, Mt.aniso ?? 1);
  put(R_X + 14, Mt.bodies ?? 1, mOn > 0 ? (Mt.detail ?? 1) : 1, Mt.sat ?? 1, Mt.gain ?? 1);
  put(R_X + 15, Mt.limb ?? 0.35, Mt.sun ?? 1, mOn > 0 ? clamp(Mt.even ?? 0, 0, 0.95) : 0, Mt.pivot ?? 0.25);
  const tf = (full / Math.max(E.meter, 1)) * 2.2;
  put(R_X + 6, (Tl.sun ?? 1) / lvl, (Tl.glint ?? 0.3) * full, tf * (Tl.fill ?? 1) * (S.fill ?? 1), Tl.sheen ?? 0.03);
  put(R_X + 7, E.gain * 1.4 * (Tl.env ?? 1), sc.tiles && Tl.on !== false ? 1 : 0, Bd.multi ?? 1, S.liftLean ?? 0);
  U.set(sc.edge, (K0 + R_EDGE) * 4);
  const cam = f.camera?.position ? Array.from(f.camera.position) : E.B.p;
  const bAlb = Bd.albedo.map((v, i) => v * unit(Bd.tint || [1, 1, 1])[i]);
  const figs = sc.bodies(t).map((J) => ({
    caps: capsules(J)
      .filter((c) => Bd.pack !== false || !c[3])
      .map((c) => [c[0], c[1], c[2], bAlb]),
    mid: mad(J.pelvis, sub(J.head, J.pelvis), 0.3),
    R: 1.3,
  }));
  const props = sc.props(t).slice(0, 4);
  const groups = figs.sort((a, b) => len(sub(a.mid, cam)) - len(sub(b.mid, cam))).slice(0, props.length ? NF - 1 : NF);
  if (props.length) {
    const near = props.sort((a, b) => len(sub(a[0], cam)) - len(sub(b[0], cam)));
    const keep = near.filter((c) => len(sub(c[0], near[0][0])) < 3);
    groups.push({
      caps: keep,
      mid: mul(mad(keep[0][0], keep[0][1]), 0.5),
      R: 0.6 + Math.max(...keep.map((c) => len(sub(c[0], keep[0][0])))),
    });
  }
  const sunOn = (p) => {
    const q = sub(p, h.o),
      x = dot(q, h.x),
      oq = mad(q, h.x, -x),
      dq = mad(L, h.x, -dot(L, h.x)),
      a = dot(dq, dq),
      b = dot(oq, dq),
      c = dot(oq, oq) - h.r * h.r;
    if (c < 0) return 0.6;
    if (b >= 0 || a < 1e-6) return 1;
    const m = Math.sqrt(Math.max(0, dot(oq, oq) - (b * b) / a));
    return clamp((m - h.r + 0.3) / 0.6);
  };
  groups.forEach((G, k) => {
    put(R_FIG + k * 2, G.mid, G.R);
    put(R_FIG + k * 2 + 1, Math.min(G.caps.length, NS), sunOn(G.mid), 0, 0);
    G.caps.slice(0, NS).forEach(([a, b, r, alb], i) => {
      const j = R_CAP + (k * NS + i) * 3;
      put(j, a, r);
      put(j + 1, b, len(sub(b, a)));
      put(j + 2, alb, 0);
    });
  });
  if (sc.subject === undefined) {
    const mid = (rec.ctx?.duration || 5) / 2;
    let c = null;
    try {
      c = rec.ctx?.cam?.(mid);
    } catch {}
    const W_ = (p) => (rec.frame ? Array.from(rec.frame.point(p)) : Array.from(p));
    const aim = c?.target ? W_(c.target) : mad(E.B.p, E.B.f, 5),
      eye = c?.position ? W_(c.position) : E.B.p;
    const rank = (p) => len(sub(p, aim)) + 0.5 * len(sub(p, eye));
    const od = sc
      .bodies(mid)
      .map((J) => J.chest)
      .filter((p) => {
        const q = sub(p, h.o);
        return len(mad(q, h.x, -dot(q, h.x))) > h.r;
      })
      .sort((a, b) => rank(a) - rank(b));
    let s = od[0];
    if (!s) {
      const q = sub(aim, h.o),
        x = clamp(dot(q, h.x), h.x0 + 2, h.x1 - 8);
      s = mad(mad(h.o, h.x, x), norm(mad(q, h.x, -dot(q, h.x))), h.at(x) + 0.7);
    }
    sc.subject = s;
    sc.eye = norm(sub(eye, s));
    sc.seen = od[0] && len(sub(eye, s)) < 40 ? 1 : 0;
  }
  put(13, sc.subject, 1);
  put(R_X + 2, sc.eye, sc.seen);
  const lean = (Fr.lean ?? 0) * ff,
    sk = L.join() + E.G.by.join() + lean;
  if (sc.sideKey !== sk) {
    sc.sideKey = sk;
    sc.side = sideOf(h, sc.subject, L, sc.eye, sc.seen, E.G.by);
    if (lean > 0) {
      const d = mad(sc.side, E.G.by, -lean);
      if (len(d) > 0.2) sc.side = norm(d);
    }
  }
  put(R_X + 3, sc.side, share);
  const backlit = sc.seen ? clamp((0.2 - dot(sc.eye, L)) / 0.8) : 0,
    open = 1 + (S.backlit ?? 0) * backlit;
  const Rh = S.rimSun || [0.05, 0.12, 0.45];
  put(R_X + 10, Rh[0] * W0, Rh[1] * W0, Rh[2], farK);
  put(R_X + 9, unit(Sd.warm || [1, 1, 1]), (Sd.warmth ?? 0) * (1 - backlit));
  put(
    R_X + 8,
    clamp((((S.shadeLevel || 0.045) / (1 + ((Wf?.level ?? 1) - 1) * fk)) * open * farK) / 0.045, 0.4, 1.5) * 0.7,
    S.rimGain ?? 1,
    Sd.sat ?? 1,
    open,
  );
  const all = groups.flatMap((G) => G.caps);
  const rooms = sc.rooms.slice(0, NROOM);
  rooms.forEach((R, i) => {
    const b = R_ROOM + i * ROOMW,
      O = Rm[R.id] || {};
    put(b, R.o, 1);
    put(b + 1, R.x, R.door[0]);
    put(b + 2, R.y, R.door[1]);
    put(b + 3, R.z, O.wall ?? R.wall);
    put(b + 4, R.min, O.throat ?? 1);
    put(b + 5, R.max, O.ambient ?? 1);
    const nearC = all.filter((c) => len(sub(c[0], R.o)) < 4);
    sunPatches(O.wall != null ? { ...R, wall: O.wall } : R, L, nearC).forEach((P, j) => {
      put(b + 8 + j * 2, P.p, P.flux * (O.bounce ?? 1));
      put(b + 9 + j * 2, P.n, P.r);
    });
  });
  const lamps = sc.lamps.filter((l) => l.room < NROOM).slice(0, NL);
  lamps.forEach((l, j) => {
    const b = R_LAMP + j * 4,
      O = (l.room >= 0 && Rm[rooms[l.room].id]) || {};
    const k = l.k * Rm.lamps * (O.lamps ?? 1) * W0;
    const off = l.dir.some((v) => v) ? mul(l.dir, 0.06) : [0, 0, 0];
    put(b, mad(l.a, off), l.room);
    put(b + 1, mad(l.b, off), Math.max(l.r, 0.25));
    put(
      b + 2,
      l.col.map((c, i) => c * k * Rm.lampTint[i]),
      l.range ? Math.max(l.range, 3) : 5,
    );
    put(b + 3, l.dir, l.dir.some((v) => v) ? 1 : 0);
  });
  put(8, groups.length, rooms.length, lamps.length, S.sunCavity);
  put(15, S.hullMirror, W0, lamps.some((l) => l.room < 0) ? 1 : 0, S.shadeLevel || 0);
  return [
    L,
    E.G.by,
    E.G.dip,
    E.gain,
    E.meter,
    sun,
    S.earthLevel,
    S.earthFollow,
    S.earthContrast,
    S.earthMax,
    S.fill,
    S.fillSat,
    S.fillTint,
    S.hullBounce,
    S.reflect,
    S.reflectSteady,
    S.hull,
    S.shadeLevel,
    W0,
    Sd.share,
    Sd.wrap,
    Sd.tint,
    Sd.sat,
    Sd.warm,
    Sd.warmth,
    open,
    ff,
    farK,
    focus,
    lean,
    Object.values(B),
  ].join();
}
