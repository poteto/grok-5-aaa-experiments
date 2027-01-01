import { L } from './hook.js';
export const DIRS = Array.from({ length: L.ND }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / L.ND,
    r = Math.sqrt(1 - y * y),
    a = i * 2.39996323;
  return [r * Math.cos(a), y, r * Math.sin(a)];
});
export const UROWS = 24 + L.ND;
export function traceWgsl(env) {
  return /* wgsl */ `
struct GcU { v: array<vec4f, ${UROWS}> }
@group(1) @binding(0) var<uniform> gcU: GcU;
@group(1) @binding(1) var<storage, read_write> giCrewData: array<vec4f>;
@group(1) @binding(2) var<storage, read> giData: array<vec4f>;
${env}
fn giCrewNear(ao: vec3f, d: vec3f, ab: vec4f) -> vec3f {
  let bb = dot(d, ab.xyz); let dd = dot(d, ao); let e = dot(ab.xyz, ao);
  let den = max(1.0 / ab.w - bb * bb, 1e-6);
  let t = max(bb * saturate((e - bb * dd) / den) - dd, 0.0);
  let s = saturate((e + bb * t) * ab.w);
  return vec3f(t, length(ab.xyz * s - ao - d * t), s);
}
fn giCrewSeg(p: vec3f, a: vec3f, ab: vec4f) -> vec3f { return a + ab.xyz * saturate(dot(p - a, ab.xyz) * ab.w); }
fn giCrewCover(g: f32, r: f32, w: f32, hl: f32) -> f32 {
  return saturate((min(g + w, r) - max(g - w, -r)) / (2.0 * w)) * min(1.0, (r + hl) / w);
}
fn giCrewCube(b: i32, n: vec3f) -> vec3f { let w = n * n;
  return giCrewData[b + select(1, 0, n.x > 0.0)].rgb * w.x + giCrewData[b + select(3, 2, n.y > 0.0)].rgb * w.y + giCrewData[b + select(5, 4, n.z > 0.0)].rgb * w.z; }
fn giCrewOut(j: i32, v: vec3f, nr: f32, lv: f32) -> vec3f {
  let AB = giCrewData[j + 1]; let ax = AB.xyz * inverseSqrt(AB.w); let mu = clamp(dot(normalize(v - ax * (dot(v, ax) * 0.6)), giSunDir()), -1.0, 1.0);
  let ph = (sqrt(max(1.0 - mu * mu, 0.0)) + (3.14159 - acos(mu)) * mu) * 0.14;
  return giCrewData[j + 2].rgb * (giCrewCube(j + 5, v) + mix(ph, max(mu, 0.0), nr) * giCrewData[j + 11].y * lv);
}
fn gu(i: i32) -> vec4f { return gcU.v[i]; }
fn gcY(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn gcD(i: i32) -> vec3f { return gcU.v[24 + i].xyz; }
const REACH = 1.8;
const TW = ${Math.sqrt(4 / L.ND).toFixed(4)};
fn gcL(b: i32, d: vec3f) -> vec3f { return vec3f(dot(d, gu(b + 1).xyz), dot(d, gu(b + 2).xyz), dot(d, gu(b + 3).xyz)); }
fn gcRoom(p: vec3f) -> i32 {
  for (var b = 8; b < 20; b += 6) { if (gu(b).w < 0.5) { continue; }
    let q = gcL(b, p - gu(b).xyz); let hi = gu(b + 5).xyz;
    if (q.y < 0.0 && all(q > gu(b + 4).xyz - 0.1) && q.x < hi.x + 0.1 && q.z < hi.z + 0.1) { return b; } }
  return -1;
}
fn gcRad3(p: vec3f) -> vec3f { let q = p - gu(2).xyz; return q - gu(3).xyz * dot(q, gu(3).xyz); }
fn gcShade(p: vec3f, d: vec3f, skip: i32, tw: f32) -> f32 {
  var v = 1.0;
  for (var k = 0; k < min(i32(gu(6).x), ${L.NCL}); k++) {
    let B = giCrewData[${L.CL} + k * 4]; let oc = B.xyz - p; let tc = dot(oc, d);
    if (tc < -B.w || tc > 5.0 || length(oc - d * max(tc, 0.0)) > B.w + 0.3) { continue; }
    let I = giCrewData[${L.CL} + k * 4 + 2];
    for (var i = 0; i < min(i32(I.z), 40); i++) {
      let j = ${L.PRIM} + (i32(I.x) + i) * ${L.PW};
      if (j == skip) { continue; }
      let A = giCrewData[j]; let h = giCrewNear(p - A.xyz, d, giCrewData[j + 1]);
      if (h.x > 0.005) { let w = 0.01 + h.x * tw; v = min(v, smoothstep(A.w - w, A.w + w, h.y)); }
    }
  }
  return v;
}
//                                                                                    
fn gcIrr(p: vec3f, n: vec3f) -> vec3f { return max(giAField(p, n).rgb, vec3f(0)); }
fn gcBW() -> f32 { return clamp(giBounceW(giCrewData[16].xyz), 0.3, 2.5) * giSunW().x; }
fn gcAx(k: i32) -> vec3f { var n = vec3f(0); n[k >> 1u] = select(1.0, -1.0, (k & 1) == 1); return n; }
//                             
fn gcSide(A: vec4f, AB: vec4f, n: vec3f) -> vec3f { return A.xyz + AB.xyz * (0.5 + 0.5 * dot(n, AB.xyz) * inverseSqrt(AB.w)) + n * A.w; }

struct GcF { c: vec3f, t: vec3f, r: f32 }
fn gcFoot(k: i32) -> GcF { let B = giCrewData[${L.CL} + k * 4]; let A = gu(3).xyz; let q = B.xyz - gu(2).xyz; let x = dot(q, A); let u = normalize(q - A * x);
  let hgt = max(length(q - A * x) - gu(2).w, 0.0); let S = giSunDir(); let sl = S - u * dot(S, u);
  let c = gu(2).xyz + A * x + u * gu(2).w - sl * min(hgt / max(dot(S, u), 0.3), 2.0) * 0.6;
  return GcF(c, cross(A, u), 3.0); }
fn gcFootVis(k: i32, F: GcF, p: vec3f) -> f32 {
  let v = p - F.c; let uv = vec2f(dot(v, F.t), dot(v, gu(3).xyz)) / F.r;
  let edge = max(abs(uv.x), abs(uv.y)); if (edge >= 0.98) { return 1.0; }
  let g = clamp((uv * 0.5 + 0.5) * ${L.SM}.0 - 0.5, vec2f(0), vec2f(${L.SM - 1}.001)); let c = vec2i(g); let t = g - vec2f(c);
  let i = c.y * ${L.SM} + c.x; let b = ${L.SH} + k * ${(L.SM * L.SM) / 4};
  let a = giCrewData[b + i / 4][i % 4]; let a1 = giCrewData[b + (i + 1) / 4][(i + 1) % 4]; let j = i + ${L.SM};
  let a2 = giCrewData[b + j / 4][j % 4]; let a3 = giCrewData[b + (j + 1) / 4][(j + 1) % 4];
  return mix(mix(mix(a, a1, t.x), mix(a2, a3, t.x), t.y), 1.0, smoothstep(0.75, 0.98, edge));
}
//                                                                           
@compute @workgroup_size(64) fn gcPrep(@builtin(global_invocation_id) g: vec3u) {
  let id = i32(g.x); let S = giSunDir();
  if (id < ${L.NPRIM * 6}) {
    let i = id / 6; if (i >= min(i32(gu(5).w), ${L.NPRIM})) { return; }
    let j = ${L.PRIM} + i * ${L.PW}; let A = giCrewData[j]; let AB = giCrewData[j + 1]; let n = gcAx(id % 6);
    let ax = AB.xyz * inverseSqrt(AB.w); let along = abs(dot(n, ax));
    var sun = 0.0;
    //                                                
    let cs = dot(n, S); let lam = max(cs, 0.0) * 0.85 + 0.15 * saturate(cs * 0.5 + 0.25);
    let c = gcSide(A, AB, n);
    if (lam > 0.01) {
      for (var s = -1; s <= 1; s += 2) {
        let q = c + AB.xyz * (0.25 * f32(s) * (1.0 - along)) + normalize(n + S * 0.5) * 0.01;
        let v = giSunVis(q); if (v > 0.0) { sun += 0.5 * v * gcShade(q, S, j, 0.05); }
      }
    }
    let e = gcIrr(c + n * 0.03, n);
    giCrewData[${L.TMP2} + id] = vec4f(vec3f(lam * sun * gcBW()), sun);
    giCrewData[${L.TMP} + id] = vec4f(e, 0);
    return;
  }
  var e = id - ${L.NPRIM * 6}; let per = ${L.NE * L.ND};
  if (e >= ${L.NCL} * per + ${(L.NCL * L.SM * L.SM) / 4}) {
    //                                                                                  
    e -= ${L.NCL} * per + ${(L.NCL * L.SM * L.SM) / 4}; let k = e / ${L.NP}; let q = e % ${L.NP}; if (k >= i32(gu(6).x)) { return; }
    let o = ${L.PT} + e * 2; giCrewData[o] = vec4f(0);
    let b = gcRoom(giCrewData[${L.CL} + k * 4 + 1].xyz); if (b < 0) { return; }
    let l = -gcL(b, S); if (l.y > -0.05) { return; }
    let dr = vec2f(gu(b + 1).w, gu(b + 2).w); let hi = gu(b + 5).xyz; let lo = gu(b + 4).xyz;
    let st = vec3f(((f32(q % 4) + 0.5) / 2.0 - 1.0) * dr.x, 0.0, (f32(q / 4) - 0.5) * dr.y);
    let inv = 1.0 / select(l, vec3f(1e-5), abs(l) < vec3f(1e-5));
    let tt = max((vec3f(-dr.x, hi.y, -dr.y) - st) * inv, (vec3f(dr.x, 1.0, dr.y) - st) * inv);
    var t = min(tt.x, min(tt.y, tt.z)); var nn = select(vec3f(0, 0, -sign(l.z)), vec3f(-sign(l.x), 0, 0), tt.x < tt.z);
    if (tt.y < min(tt.x, tt.z)) { let t2 = max((lo - st) * inv, (vec3f(hi.x, 1.0, hi.z) - st) * inv); t = min(t2.x, min(t2.y, t2.z));
      nn = select(select(vec3f(0, 0, -sign(l.z)), vec3f(0, 1, 0), t2.y <= t2.z), vec3f(-sign(l.x), 0, 0), t2.x <= min(t2.y, t2.z)); }
    let X = gu(b + 1).xyz; let Y = gu(b + 2).xyz; let Z = gu(b + 3).xyz; let c = st + l * t + nn * 0.05;
    let p = gu(b).xyz + X * c.x + Y * c.y + Z * c.z;
    let flux = 4.0 * dr.x * dr.y / ${L.NP}.0 * -l.y * gu(b + 3).w * gcBW() * 2.0;
    giCrewData[o] = vec4f(p, flux); let wn = X * nn.x + Y * nn.y + Z * nn.z; var vs = 0.0;
    for (var u = 0; u < 9; u++) { let off = (X * (f32(u % 3) - 1.0) * dr.x / 6.0 + Z * (f32(u / 3) - 1.0) * dr.y / 3.0); vs += gcShade(p + off - wn * dot(off, wn), S, -1, 0.05); }
    giCrewData[o + 1] = vec4f(wn, vs / 9.0);
    return;
  }
  if (e >= ${L.NCL} * per) {
    e -= ${L.NCL} * per; let k = e / ${(L.SM * L.SM) / 4}; if (k >= i32(gu(6).x)) { return; }
    var o = vec4f(1);
    for (var q = 0; q < 4; q++) { let c = (e % ${(L.SM * L.SM) / 4}) * 4 + q; let uv = (vec2f(f32(c % ${L.SM}), f32(c / ${L.SM})) + 0.5) / ${L.SM}.0 * 2.0 - 1.0;
      let F = gcFoot(k); let p = F.c + (F.t * uv.x + gu(3).xyz * uv.y) * F.r; let hp = gu(2).xyz + gu(3).xyz * dot(p - gu(2).xyz, gu(3).xyz) + normalize(gcRad3(p)) * (gu(2).w + 0.02);
      o[q] = gcShade(hp, S, -1, 0.06); }
    giCrewData[${L.SH} + e] = o; return;
  }
  let k = e / per;
  if (k >= i32(gu(6).x)) { return; }
  let pr = (e % per) / ${L.ND}; let O = giCrewData[${L.CL} + k * 4 + 1]; let Ax = giCrewData[${L.CL} + k * 4 + 3].xyz;
  let p = O.xyz + Ax * (f32(pr) * O.w); let d = gcD(e % ${L.ND});
  giCrewData[${L.ENV} + e] = vec4f(gcY(max(giRad(p, d), vec3f(0))));
}
//                                   
@compute @workgroup_size(64) fn gcBounce(@builtin(global_invocation_id) g: vec3u) {
  let id = i32(g.x); let i = id / 6; if (i >= min(i32(gu(5).w), ${L.NPRIM})) { return; }
  let j = ${L.PRIM} + i * ${L.PW}; let A = giCrewData[j]; let AB = giCrewData[j + 1]; let n = gcAx(id % 6);
  let p = gcSide(A, AB, n); let I = giCrewData[${L.CL} + i32(giCrewData[j + 11].x) * 4 + 2];
  var keep = 1.0; var add = vec3f(0); var cw = 0.0;
  for (var q = 0; q < min(i32(I.z), 40); q++) {
    let o = i32(I.x) + q; let jj = ${L.PRIM} + o * ${L.PW}; if (jj == j) { continue; }
    let B = giCrewData[jj]; let BB = giCrewData[jj + 1];
    let v = mix(giCrewSeg(p, B.xyz, BB), B.xyz + BB.xyz * 0.5, 0.4) - p; let d = max(length(v), B.w * 0.7); let l = v / max(length(v), 1e-4);
    let s = min(B.w / d, 0.95); let ff = min(s * s * (1.0 + min(inverseSqrt(BB.w) / d, 3.0) * 0.5), 0.9) * saturate((dot(n, l) + s * 0.5) / (1.0 + s * 0.5));
    if (ff < 0.003) { continue; }
    keep *= 1.0 - ff; cw += ff;
    add += giCrewData[jj + 2].rgb * (giCrewCube(${L.TMP2} + o * 6, -l) + giCrewCube(${L.TMP} + o * 6, -l) * 0.8) * ff;
  }
  giCrewData[j + 5 + id % 6] = vec4f((giCrewData[${L.TMP} + id].rgb * keep + add * ((1.0 - keep) / max(cw, 1e-4))) * gu(20).y, 0);
  if (id % 6 == 0) { var sv = 0.0; var sw = 1e-3; let S = giSunDir();
    for (var f = 0; f < 6; f++) { let w = max(dot(gcAx(f), S), 0.0); sv += giCrewData[${L.TMP2} + id + f].w * w; sw += w; }
    sv /= sw; giCrewData[j + 11] = vec4f(giCrewData[j + 11].x, sv * gcBW() * gu(20).x, 1.0 / max(sv, 0.05), 0); }
}

fn gcClip(hq: vec3f, d: vec3f) -> f32 {
  let dq = d - gu(3).xyz * dot(d, gu(3).xyz); let bb = dot(hq, dq); if (bb >= 0.0) { return 9.0; }
  let a = max(dot(dq, dq), 1e-6); let R = gu(2).w; let c = max(dot(hq, hq) - R * R, 0.0); let disc = bb * bb - a * c;
  if (disc < 0.0) { return 9.0; }
  return (-bb - sqrt(disc)) / a;
}
//                                                                                        
fn gcGloss(k: i32, F: GcF, ro: vec3f, hq: vec3f, t: f32, d: vec3f, S: vec3f) -> vec2f {
  let dq = d - gu(3).xyz * dot(d, gu(3).xyz); let hn = normalize(hq + dq * t); let nl = max(dot(hn, S), 0.0);
  if (nl <= 0.0) { return vec2f(0); }
  let h = normalize(S - d); let nh = max(dot(hn, h), 0.0); let dd = nh * nh * -0.96 + 1.0; let D = 0.04 / (dd * dd);
  let g = 0.8 * nl * (0.08 + D * 0.225 / max(dot(hn, -d), 0.25));
  let hp = ro + d * t; var v = gcFootVis(k, F, hp);
  if (gu(6).x > 1.5) { let k2 = 1 - min(k, 1); v = min(v, gcFootVis(k2, gcFoot(k2), hp)); }
  return vec2f(g, g * (1.0 - v));
}
@compute @workgroup_size(8, 8) fn gcGather(@builtin(global_invocation_id) g: vec3u) {
  let G = gu(5); let sz = vec2i(G.xy); let c = vec2i(g.xy);
  if (any(c >= sz)) { return; }
  let o = ${L.GRID} + (c.y * sz.x + c.x) * 2; let st = i32(G.z); 
  let px = min(c * st + st / 2, vec2i(OF.res.xy) - 1); let z = g_depth(px);
  giCrewData[o] = vec4f(0, 0, 0, 1);
  let ot = ${L.TINT} + c.y * sz.x + c.x; if (gu(20).z > 0.0) { giCrewData[ot] = vec4f(0); }
  if (z > 1e8) { giCrewData[o + 1] = vec4f(0); return; }
  let p = g_pos(px) + OF.cam.xyz; let nc = min(i32(gu(6).x), ${L.NCL});
  var best = 1e9; var ck = 0;
  for (var k = 0; k < nc; k++) { let B = giCrewData[${L.CL} + k * 4]; let d = distance(p, B.xyz) - B.w; if (d < best) { best = d; ck = k; } }
  let n = normalize(textureLoad(gt_normal, px, 0).xyz + vec3f(0, 1e-6, 0));
  giCrewData[o + 1] = vec4f(n, z);
  if (best > REACH) { return; }
  let gid = textureLoad(gt_id, px, 0).x; let mover = (gid & 255u) > 32u || (gid >> 16u) != 0u;
  var own = -1.0; var od = 0.15; var od2 = 0.15; var lift = vec3f(0);
  if (mover) { let I = giCrewData[${L.CL} + ck * 4 + 2];
    for (var i = 0; i < min(i32(I.z), 40); i++) { let j = ${L.PRIM} + (i32(I.x) + i) * ${L.PW}; let A = giCrewData[j];
      let v = p - giCrewSeg(p, A.xyz, giCrewData[j + 1]); let l = max(length(v), 1e-4); let d = l - A.w;
      let pc = giCrewData[j + 2].w; if (d < od) { if (pc != own) { od2 = od; } od = d; own = pc; lift = v / l * max(-d, 0.0); } else if (pc != own) { od2 = min(od2, d); } }
}
  let ro = p + lift + n * 0.02;
  let O = giCrewData[${L.CL} + ck * 4 + 1];
  let f = clamp(dot(ro - O.xyz, giCrewData[${L.CL} + ck * 4 + 3].xyz) / O.w, 0.0, ${L.NE - 1}.0 - 0.001);
  let e0 = ${L.ENV} + (ck * ${L.NE} + i32(f)) * ${L.ND}; let ft = fract(f);
  var W: array<f32, ${L.ND}>; var Kp: array<f32, ${L.ND}>; var Tm: array<f32, ${L.ND}>;
  var add = vec3f(0); var Cn: array<vec4f, ${L.ND}>; var Hm: array<f32, ${L.ND}>;
  //                      
  let rb = gcRoom(ro); let hq = gcRad3(ro); let hr = length(hq); let hoff = hr - gu(2).w;
  for (var c2 = 0; c2 < ${L.ND}; c2++) { let dc = gcD(c2); let w = saturate((dot(n, dc) + 0.25) / 1.25); W[c2] = w; Kp[c2] = 1.0; Tm[c2] = 9.0; Cn[c2] = vec4f(0); if (w > 0.0 && rb < 0 && hoff >= -0.2) { Tm[c2] = gcClip(hq, dc); } }
  var near = 0.0;
  for (var k = 0; k < nc; k++) {
    let B = giCrewData[${L.CL} + k * 4]; if (distance(ro, B.xyz) > B.w + REACH) { continue; }
    let I = giCrewData[${L.CL} + k * 4 + 2];
    for (var i = 0; i < min(i32(I.y), 40); i++) {
      let j = ${L.PRIM} + (i32(I.x) + i) * ${L.PW}; let A = giCrewData[j]; let AB = giCrewData[j + 1];
      let m = giCrewSeg(ro, A.xyz, AB); let v = m - ro; let d = max(length(v), 1e-4); let gap = d - A.w;
      let rr = min(REACH, A.w * 10.0 + 0.25); if (gap > rr) { continue; }
      let hl = 0.5 * inverseSqrt(AB.w); let mc = A.xyz + AB.xyz * 0.5 - ro;
      if (dot(mc, n) < -(hl + A.w)) { continue; }
      var wt = 1.0 - smoothstep(rr * 0.6, rr, gap);
      //                                                     
      if (mover && own >= 0.0) { let same = giCrewData[j + 2].w == own; wt *= select(0.5 + 0.5 * smoothstep(0.0, 0.05, gap + max(dot(lift, v / d), 0.0) * 0.7 - od), 0.5 - 0.5 * smoothstep(0.0, 0.05, od2 - od), same) * smoothstep(-A.w, 0.0, gap); }
      else { wt *= smoothstep(-A.w * 0.6, 0.0, gap); }
      if (wt <= 0.01) { continue; }
      let ao = ro - A.xyz; var hitm = 0u;
      near = max(near, (0.4 + 0.6 * wt) * select(1.0, 0.0, giCrewData[j + 2].w == own) * saturate(dot(n, v / d) * 0.8 + 0.3) * (1.0 - smoothstep(0.03, 0.14 + A.w * 1.6, gap)));
      for (var c2 = 0; c2 < ${L.ND}; c2++) { if (W[c2] > 0.0) { let h = giCrewNear(ao, gcD(c2), AB); let cw = max(h.x * TW, 0.01); if (h.x > 0.0 && h.x < Tm[c2] + A.w && h.y < A.w + cw) {
        let cv = giCrewCover(h.y, A.w, cw, hl) * wt; Kp[c2] *= 1.0 - cv; Hm[c2] = cv / (0.15 + max(h.x - A.w, 0.0)); hitm |= 1u << u32(c2); } } }
      if (hitm != 0u) { let q = mix(m, A.xyz + AB.xyz * 0.5, 0.1); let l = normalize(ro - q); var lv = 1.0; let S0 = giSunDir();
        //                                               
        if (gap < 0.4 && dot(l, S0) > 0.0 && giCrewData[j + 11].y > 0.01) { lv = mix(min(gcShade(q + l * (A.w + 0.01), S0, j, 0.1) * giCrewData[j + 11].z, 1.3), 1.0, smoothstep(0.1, 0.4, gap)); }
        let cc = vec4f(giCrewOut(j, l, saturate(A.w / d * 0.8), lv), 1.0);
        //                                            
        while (hitm != 0u) { let c2 = i32(firstTrailingBit(hitm)); hitm &= hitm - 1u; Cn[c2] += cc * Hm[c2]; } }
    }
  }
  var tot = 0.0; var thr = 0.0; var ws = 0.0;
  let F = gcFoot(ck); let S = giSunDir(); let outside = rb < 0 && hoff > -0.05 && hoff < 3.0;
  for (var c2 = 0; c2 < ${L.ND}; c2++) { let w = W[c2]; if (w > 0.0) { let E = mix(giCrewData[e0 + c2], giCrewData[e0 + ${L.ND} + c2], ft); let y0 = E.x + 0.002; var y = y0; var kp = 1.0;
    if (outside) { var g2 = vec2f(0); if (Tm[c2] < 8.0) { g2 = gcGloss(ck, F, ro, hq, Tm[c2], gcD(c2), S); } y = y0 * 0.16 + g2.x; kp = 1.0 - g2.y / max(y, 1e-5); }
    y *= w; tot += y; thr += y * Kp[c2] * kp; ws += w; add += Cn[c2].rgb / max(Cn[c2].w, 1e-6) * (w * (1.0 - Kp[c2])); } }
  let fade = 1.0 - smoothstep(REACH * 0.6, REACH, best); let iw = 1.0 / max(ws, 1e-4);
  var th = thr / max(tot, 1e-6);
  if (rb >= 0 && giCrewData[${L.PT} + ck * ${L.NP * 2}].w > 0.0) {
    var e0p = 0.0; var e1p = 0.0;
    for (var q = 0; q < ${L.NP}; q++) { let o2 = ${L.PT} + (ck * ${L.NP} + q) * 2; let P = giCrewData[o2]; let Q = giCrewData[o2 + 1];
      let v = P.xyz - ro; let d2 = dot(v, v); let l = v * inverseSqrt(d2 + 1e-6);
      let e = P.w * saturate(dot(n, l)) * saturate(-dot(Q.xyz, l)) / (d2 + 0.15);
      e0p += e; e1p += e * Q.w; }
    let all_ = max(tot * iw, e0p / 0.8);
    th = (th * (all_ - e0p) + e1p * th) / max(all_, 1e-5);
  }
  add *= iw * gu(0).w;
  if (gu(20).z > 0.0) {
    // strong variant only: deeper contact, and warm spill from gold fittings and orange straps
    let up = gu(20).z; near *= up;
    th = pow(max(th, 1e-3), gu(20).w) * (1.0 - 0.7 * near); add *= 1.0 - 0.5 * near * near;
    var sp = vec3f(0);
    if (mover) { for (var i = 0; i < min(i32(gu(6).y), ${L.NSP}); i++) { let b = ${L.SP} + i * 3; let A = giCrewData[b];
      let q = giCrewSeg(p, A.xyz, giCrewData[b + 1]); let v = q - p; let d = max(length(v), 0.03);
      if (d > A.w) { continue; }
      let e = (1.0 - smoothstep(0.05, A.w, d)) * saturate(dot(n, v / d));
      sp += giCrewData[b + 2].rgb * (e * (0.6 + 0.4 * giSunVis(q + giSunDir() * 0.3))); } }
    //                                                      
    let k = 0.4 * saturate(sp.r) * up; let hue = sp / max(sp.r, 1e-4); let tint = hue / max(gcY(hue), 0.45) - 1.0;
    giCrewData[ot] = vec4f(tint * (k * fade), 0);
    add = add * (1.0 + tint * k) + hue * (0.015 * k * (1.0 - near));
  }
  var res = vec4f(add * fade, mix(1.0, th, fade));
  giCrewData[o] = clamp(res, vec4f(0), vec4f(8, 8, 8, 1));
}
`;
}
