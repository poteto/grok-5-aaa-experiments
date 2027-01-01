import { scratch } from '../scratch.js';

import { mirrorRead } from './mirror.js';
import * as LK from './light/shade.js';
import * as GIMETAL from '../gi/metal/index.js';
import { describe } from './light/scene.js';
import { claimParts } from './shared.js';
import * as GIA from '../gi/out-a/index.js';
import { mad, mul, norm, sub, lum, dot, cross, clamp, len, perp, rot, D2R } from './util.js';
const SEG = 10,
  NC = 3 * SEG,
  NR = 10,
  X = 56 + 2 * (NC + NR),
  K0 = X + 20,
  NV = K0 + LK.ROWS;

export const CODE =
  /* wgsl */ `
struct OlU { v: array<vec4f, ${NV}> }
@group(1) @binding(0) var<uniform> olU: OlU;
@group(1) @binding(1) var olEnvT: texture_cube<f32>;
@group(1) @binding(2) var olIrrT: texture_cube<f32>;
@group(1) @binding(3) var olS: sampler;
@group(1) @binding(4) var olLit: texture_2d<f32>;
@group(1) @binding(5) var olSh: texture_2d<f32>;
@group(1) @binding(6) var olOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(7) var olMirT: texture_cube<f32>;
@group(1) @binding(8) var<storage, read> olOwn: array<u32>;
@group(1) @binding(9) var olVisT: texture_cube<f32>;
//                                                                                                    
fn owned(inst: u32, part: u32) -> bool {
  if (inst == 0u || part == 0u || inst > olOwn[0]) { return false; }
  let b = 1u + (inst - 1u) * 3u; let first = olOwn[b]; let n = olOwn[b + 1u];
  if (n == 0u || part < first || part >= first + n) { return false; }
  return olOwn[olOwn[b + 2u] + part - first] == 1u;
}
` +
  mirrorRead('olU.v[X + 6 + i]') +
  /* wgsl */ `
fn mirAt(d: vec3f, l: f32) -> vec3f { return textureSampleLevel(olMirT, olS, d, clamp(l, 0.0, V(32).z - 1.0)).rgb; }
fn mir0(d: vec3f, r: f32) -> vec3f {
  let a = max(r * r, 1e-3); let n = f32(textureDimensions(olMirT).x);
  let l = clamp(log2(max(a * n * 0.9, 1.0)), 0.0, V(32).z - 1.0);
  return textureSampleLevel(olMirT, olS, d, l).rgb;
}
fn mirEnv(R: vec3f, T: vec3f, r: f32) -> vec3f {
  return mrMix(mir0(R, max(r, 0.4)), mrRun(R) - mrP(0).w, 0.08, mrP(5).rgb) * V(32).y;
}
const OPI = 3.14159265;
const X = ${X};
fn V(i: i32) -> vec4f { return olU.v[i]; }
fn Y(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn sat(c: vec3f, s: f32) -> vec3f { let l = Y(c); return max(l + (c - l) * s, vec3f(0)); }
fn env0(d: vec3f, r: f32) -> vec3f {
  let a = max(r * r, 1e-3); let n = f32(textureDimensions(olEnvT).x);
  let l = clamp(log2(max(a * n * 0.9, 1.0)), 0.0, V(1).w - 1.0);
  return textureSampleLevel(olEnvT, olS, d, l).rgb;
}
fn env(d: vec3f, r: f32) -> vec3f { return env0(d, r) * V(0).y + vec3f(V(5).w); }
fn irr(n: vec3f) -> vec3f { return textureSampleLevel(olIrrT, olS, n, 0.0).rgb; }
fn envBrdf(f0: vec3f, r: f32, nv: f32) -> vec3f {
  let q = r * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y; return f0 * (a * -1.04 + q.z) + (a * 1.04 + q.w);
}
fn ggx(n: vec3f, v: vec3f, l: vec3f, a: f32) -> f32 {
  let nl = dot(n, l); if (nl <= 0.0) { return 0.0; }
  let h = normalize(l + v); let nh = max(dot(n, h), 0.0); let nv = max(dot(n, v), 1e-3); let a2 = a * a;
  let d = nh * nh * (a2 - 1.0) + 1.0; let D = a2 / (OPI * d * d);
  let vis = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4);
  return D * vis * nl;
}
fn ggxA(n: vec3f, t: vec3f, b: vec3f, v: vec3f, l: vec3f, at: f32, ab: f32) -> f32 {
  let nl = dot(n, l); if (nl <= 0.0) { return 0.0; }
  let h = normalize(l + v); let nv = max(dot(n, v), 1e-3);
  let q = vec3f(dot(h, t) / at, dot(h, b) / ab, dot(h, n)); let s = dot(q, q);
  let D = 1.0 / (OPI * at * ab * s * s);
  let a2 = at * ab;
  let vis = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4);
  return D * vis * nl;
}
fn hash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn vnoise(p: vec2f) -> f32 { let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2f(1, 0)), u.x), mix(hash(i + vec2f(0, 1)), hash(i + vec2f(1, 1)), u.x), u.y); }
fn bell(x: f32) -> f32 { return exp(-x * x); }
fn hold(c: vec3f, kn: f32, room: f32) -> vec3f { let y = Y(c); if (y <= kn) { return c; } let x = y - kn; return c * ((kn + x / (1.0 + x / room)) / y); }

//                                                          
fn hullR(x: f32) -> f32 {
  let H = V(8); let r = V(6).w; let P = V(22);
  if (x <= H.z) { return r; }
  if (x <= P.w) { let d = x - H.z; return max(sqrt(max(P.x * P.x - d * d, 0.0)) + r - P.x, 0.0); }
  let d = min(P.y, x - (H.z + P.z)); return sqrt(max(P.y * P.y - d * d, 0.0));
}
fn tileEdge(x: f32) -> f32 {
  let H = V(8); if (x <= H.z) { return V(9).w; }
  let f = clamp((x - H.z) / (H.y - H.z), 0.0, 1.0) * 15.0; let i = min(i32(f), 14);
  let a = V(26 + i / 4)[i % 4]; let b = V(26 + (i + 1) / 4)[(i + 1) % 4];
  return mix(a, b, f - f32(i));
}
fn hullHit(o: vec3f, d: vec3f) -> f32 {
  let A = V(7).xyz; let q = o - V(6).xyz; let r = V(6).w; let H = V(8);
  let ox = dot(q, A); let dx = dot(d, A); let oq = q - A * ox; let dq = d - A * dx;
  let a = dot(dq, dq); let b = dot(oq, dq); let c = dot(oq, oq) - r * r;
  if (a < 1e-6 || c < -1.0) { return -1.0; }
  let disc = b * b - a * c; if (disc < 0.0) { return -1.0; }
  let sq = sqrt(disc);
  var t = (-b - sq) / a; let t1 = (-b + sq) / a;
  if (t < 0.0) { if (c < 0.0 && b < 0.0) { t = 0.0; } else { return -1.0; } }
  let x = ox + dx * t;
  if (x < H.x || x > H.y) { return -1.0; }
  if (x > H.z) {
    var s = t; var prev = t; let span = t1 - t; var hit = false;
    for (var i = 0; i < 16; i++) {
      if (length(oq + dq * s) <= hullR(ox + dx * s) + 0.01) { hit = true; break; }
      prev = s; s += span / 16.0;
    }
    if (!hit) { return -1.0; }
    for (var i = 0; i < 5; i++) { let m = 0.5 * (prev + s); if (length(oq + dq * m) <= hullR(ox + dx * m)) { s = m; } else { prev = m; } }
    t = s;
  }
  return t;
}
//                                                                                                          
fn hullEnv(R: vec3f, T: vec3f, r: f32) -> vec3f {
  let k = V(23).z; var e = env0(R, r);
  if (k > 0.0) {
    e = e * 0.3 + (env0(normalize(R + T * k * 0.5), r) + env0(normalize(R - T * k * 0.5), r)) * 0.22
      + (env0(normalize(R + T * k), r + 0.05) + env0(normalize(R - T * k), r + 0.05)) * 0.13;
  }
  e = sat(e, V(30).z);
  let y = max(Y(e), 1e-5);
  e *= pow(y / 0.25, V(24).z - 1.0);
  return hold(e * V(0).y * V(23).y, V(31).x, V(31).y) + vec3f(V(5).w);
}
fn hullRad(p: vec3f, d: vec3f, r: f32) -> vec3f {
  let A = V(7).xyz; let q = p - V(6).xyz; let x = dot(q, A);
  let rad = normalize(q - A * x + vec3f(1e-6));
  let n = normalize(rad - A * ((hullR(x + 0.2) - hullR(min(x + 0.2, V(8).y) - 0.4)) / 0.4));
  let L = V(10).xyz; let sc = V(11).rgb; let nl = max(dot(n, L), 0.0);
  let E = irr(n) * V(0).z;
  let ring = V(21).z; let along = (x - V(8).x) / ring;
  let tg = normalize(cross(A, rad)); let arc = atan2(dot(rad, cross(A, V(9).xyz)), dot(rad, V(9).xyz)) * V(6).w;
  if (dot(rad, V(9).xyz) < tileEdge(x)) {
    let tc = hash(floor(vec2f(x, arc) / 0.25));
    return vec3f(0.03 + 0.02 * tc) * (sc * nl / OPI + E) + env(reflect(d, n), 0.5) * 0.05;
  }
  let ri = floor(along); let fr = fract(along);
  let seg = floor(arc / 4.7 + ri * 0.37);
  let hv = vec2f(hash(vec2f(ri, seg)), hash(vec2f(seg, ri + 7.0))) - 0.5;
  let nb = normalize(n + A * (hv.x * 0.06 + (fr - 0.5) * 0.06) + tg * hv.y * 0.04);
  let R2 = reflect(d, nb);
  let seam = 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.03, min(fr, 1.0 - fr)));
  let tone = 0.9 + 0.2 * hash(vec2f(ri, 3.0));
  let spec = mix(env(R2, max(r, 0.2)) * 1.5, env(normalize(mix(R2, n, 0.3)), 0.6) * 1.3, V(13).x) * 0.62;
  return (spec + min(ggx(nb, -d, L, 0.2), 3.0) * 0.3 * sc + vec3f(0.16) * (sc * nl / OPI + E * 1.5)) * seam * tone * V(12).y;
}
fn hullOcc(p: vec3f, n: vec3f) -> f32 {
  let A = V(7).xyz; let q = p - V(6).xyz; let x = dot(q, A); let H = V(8);
  if (x < H.x - 2.0 || x > H.y + 2.0) { return 1.0; }
  let rad = q - A * x; let dist = length(rad); let r = hullR(clamp(x, H.x, H.y));
  if (dist < r + 0.08) { return 1.0; }
  let s = clamp(r / dist, 0.0, 1.0);
  return clamp(1.0 - s * s * clamp(dot(n, -rad / dist) * 0.8 + 0.35 + s * 0.3, 0.0, 1.0), 0.15, 1.0);
}
//                                                                                           
fn visorEarth(R: vec3f, up: vec3f, r: f32) -> vec3f {
  let U = vec3f(0, 1, 0); let ax = cross(up, U); let sn = length(ax); let cs = dot(up, U);
  var d = R;
  if (sn > 1e-4) { let k = ax / sn; d = R * cs + cross(k, R) * sn + k * dot(k, R) * (1.0 - cs); }
  else if (cs < 0.0) { d = vec3f(R.x, -R.y, -R.z); }
  return textureSampleLevel(olVisT, olS, d, r).rgb * V(39).x * V(21).y + vec3f(V(5).w);
}
//                                                               
fn visorHull(p: vec3f, d: vec3f, up: vec3f) -> vec4f {
  let A = V(7).xyz; let q = p - V(6).xyz; let ox = dot(q, A); let oq = q - A * ox; let dist = length(oq);
  let r0 = hullR(clamp(ox, V(8).x, V(8).y));
  if (dist < r0 * 0.9 || ox < V(8).x - 5.0 || ox > V(8).y + 5.0) { return vec4f(0); }
  //                                                         
  let k = V(38).x; let soft = V(38).y;
  let o2 = oq / dist * (max(dist, r0 + 0.4) * k);
  let dx = dot(d, A); let dq = d - A * dx; let a = max(dot(dq, dq), 1e-6);
  let b = dot(o2, dq); if (b > 0.0) { return vec4f(0); }
  let tc = -b / a;
  let cd = length(o2 + dq * tc);
  let xc = ox + dx * tc;
  let rc = hullR(clamp(xc, V(8).x, V(8).y));
  let w = soft * rc * 0.5;
  var cov = 1.0 - smoothstep(rc - w, rc + w * 0.5, cd);
  cov *= smoothstep(V(8).x - 2.0, V(8).x + 2.0, xc) * (1.0 - smoothstep(V(8).y - 3.0, V(8).y, xc));
  if (cov <= 0.001) { return vec4f(0); }
  let disc = max(b * b - a * (dot(o2, o2) - rc * rc), 0.0);
  let t = max((-b - sqrt(disc)) / a, 0.0);
  let n = normalize(o2 + dq * t + vec3f(1e-6)); let x = ox + dx * t;
  let full = V(21).y; let nl = max(dot(n, V(10).xyz), 0.0);
  let R2 = reflect(d, n);
  let along = (x - V(8).x) / (V(21).z * 1.5);
  let fr = abs(fract(along) - 0.5);
  let seam = 1.0 - 0.35 * smoothstep(0.38, 0.5, fr);
  let tone = 0.8 + 0.4 * hash(vec2f(floor(along), 3.0));
  //                                                                       
  let band = smoothstep(-0.1, 0.5, -dot(R2, up) - max(V(14).y - 0.2, 0.0));
  var s = mix(vec3f(0.05, 0.055, 0.065), vec3f(0.42, 0.5, 0.62), band) * full;
  s += vec3f(0.9, 0.95, 1.0) * full * 0.12 * nl;
  s += V(11).rgb * min(ggx(n, -d, V(10).xyz, 0.3), 1.5) * 0.08;
  s *= seam * tone;
  let tile = 1.0 - smoothstep(-0.1, 0.1, dot(n, V(9).xyz) - tileEdge(x));
  s = mix(s, vec3f(0.04, 0.045, 0.05) * full * (0.6 + 1.2 * nl), tile);
  return vec4f(sat(s, V(39).z) * V(38).w, cov * V(38).z);
}
//                                                                                                    
fn segNear(o: vec3f, d: vec3f, a: vec3f, b: vec3f) -> vec3f {
  let ba = b - a; let oa = o - a; let bb = max(dot(ba, ba), 1e-6); let bd = dot(ba, d); let bo = dot(ba, oa); let dd = dot(d, oa);
  let den = max(bb - bd * bd, 1e-6); var t = max((bd * bo - dd * bb) / den, 0.0);
  let s = clamp((bo + t * bd) / bb, 0.0, 1.0); t = max(dot(a + ba * s - o, d), 0.0);
  return vec3f(length(o + d * t - (a + ba * s)), t, s);
}
//                                                                                       
fn nearMirror(o: vec3f, d: vec3f, rad: vec3f) -> vec4f {
  let full = V(21).y; let L = V(10).xyz; let soft = V(50).z;
  var acc = vec3f(0); var cov = 0.0; var best = 1e9;
  let nc = i32(V(49).y); let nr = i32(V(49).z);
  for (var k = 0; k < select(nc, 0, V(50).w <= 0.0); k++) {
    let B = V(52 + k); let oc = B.xyz - o; let al = dot(oc, d);
    if (al < -B.w || length(oc - d * max(al, 0.0)) > B.w + 0.3) { continue; }
    for (var i = 0; i < ${SEG}; i++) {
      let j = 56 + (k * ${SEG} + i) * 2; let a = V(j); let b = V(j + 1);
      let q = segNear(o, d, a.xyz, b.xyz);
      if (q.y <= 0.02 || q.y > best + 0.3) { continue; }
      let w = 0.015 + q.y * soft; let r = a.w;
      let c = (1.0 - smoothstep(r - w, r + w, q.x)) * min(1.0, (r + 0.02) / (r + w * 0.6));
      if (c <= 0.01) { continue; }
      let cp = mix(a.xyz, b.xyz, q.z); let off = o + d * q.y - cp;
      let nn = normalize(off / max(r, 1e-3) - d * sqrt(max(1.0 - dot(off, off) / (r * r), 0.05)));
      let lam = saturate(dot(nn, L) * 0.9 + 0.1);
      let back = saturate(dot(nn, -rad) * 0.6 + 0.4);
      let col = vec3f(0.7) * full * (vec3f(lam * 1.3) + vec3f(0.6, 0.75, 1.1) * (0.2 + 0.3 * back)) * V(50).x;
      if (q.y < best) { acc = mix(acc, col, select(c, 1.0, cov < 0.01)); if (c > 0.5) { best = q.y; } } else { acc = mix(acc, col, c * (1.0 - cov)); }
      cov = max(cov, c);
    }
  }
  cov *= V(50).w;
  for (var i = 0; i < nr; i++) {
    let j = ${56 + 2 * NC} + i * 2; let a = V(j); let b = V(j + 1);
    let q = segNear(o, d, a.xyz, b.xyz);
    if (q.y <= 0.01 || q.y > 4.0) { continue; }
    let w = 0.005 + q.y * soft * 0.4; let r = a.w;
    let c = (1.0 - smoothstep(r - w * 0.5, r + w, q.x)) * min(1.0, r * 2.0 / (r + w));
    if (c > 0.01) {
      let off = o + d * q.y - mix(a.xyz, b.xyz, q.z);
      let nn = normalize(off / r - d * 0.6);
      let col = vec3f(0.9, 0.75, 0.55) * full * (0.25 + 0.9 * saturate(dot(nn, L) * 0.7 + 0.3)) * V(50).y;
      acc = mix(acc, col, c / max(c + cov * (1.0 - c), 1e-3)); cov = c + cov * (1.0 - c);
    }
  }
  return vec4f(acc, cov * V(49).x);
}
fn onScreen(q: vec2f) -> bool { return all(q >= vec2f(0)) && all(q < OF.res.xy); }
//                                                                                                                
//                                                                                                 
fn figMirror(p: vec3f, R: vec3f, soft: f32, rot: f32) -> vec4f {
  var acc = vec3f(0); var cov = 0.0; var best = 1e9;
  let nc = i32(V(49).y); let lim = vec2i(OF.res.xy) - 1; let full = V(21).y;
  for (var k = 0; k < nc; k++) {
    let B = V(52 + k); let c = B.xyz - OF.cam.xyz; let oc = c - p;
    let tc = dot(oc, R);
    if (tc < -0.5 || tc > 6.0 || tc > best) { continue; }
    if (length(oc - R * max(tc, 0.0)) > 1.6) { continue; }
    // depth along the ray of the part of the body it passes nearest
    var tw = 0.0; var ts = 0.0;
    for (var i = 0; i < ${SEG}; i++) {
      let j = 56 + (k * ${SEG} + i) * 2; let a = V(j); let b = V(j + 1);
      let n = segNear(p + OF.cam.xyz, R, a.xyz, b.xyz);
      let g = max(n.x - a.w, 0.0) / 0.12; let w = exp(-g * g) + 1e-4 * exp(-n.x);
      tw += w; ts += w * n.y;
    }
    if (tw < 0.01) { continue; }
    let t = max(ts / tw, 0.05);
    let s = p + R * t; let q = g_project(s);
    if (q.z <= 0.0) { continue; }
    let uv = q.xy * OF.res.zw; let e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    if (e < -0.02) { continue; }
    let rad = max((0.012 + t * soft) / (2.0 * OF.up.w * max(q.z, 0.1)) * OF.res.y, 1.0);
    var sum = vec3f(0); var hit = 0.0;
    for (var i = 0; i < 10; i++) {
      let fi = f32(i); let a = fi * 2.39996 + rot; let r = sqrt((fi + 0.5) / 10.0) * rad;
      let px = clamp(vec2i(q.xy + vec2f(cos(a), sin(a)) * r), vec2i(0), lim);
      if ((textureLoad(gt_id, px, 0).x & 255u) <= 32u) { continue; }
      if (distance(g_pos(px), c) > 1.5) { continue; }
      let al = textureLoad(gt_albedo, px, 0); let nn = normalize(textureLoad(gt_normal, px, 0).xyz);
      let alb = al.rgb * al.rgb;
      var col = min(textureLoad(olLit, px, 0).rgb, vec3f(3.0));
      if (V(45).x > 0.0 && al.a < 0.5) {
        //                                                                           
        let lam = saturate(dot(nn, V(48).xyz) * 0.85 + 0.15) * mix(0.4, 1.0, textureLoad(olSh, px, 0).x);
        col = alb * (V(11).rgb / OPI * lam * V(45).y * 0.8 + V(46).rgb * full * V(45).w * 1.0);
      }
      sum += col; hit += 1.0;
    }
    if (hit > 0.0) {
      let far = V(X + 18).w; let w = hit / 10.0 * smoothstep(-0.02, 0.05, e) * (1.0 - smoothstep(far * 0.4, far, t));
      if (w > 0.01) { acc = mix(acc, sum / hit, w / max(w + cov * (1.0 - w), 1e-3)); cov = w + cov * (1.0 - w); if (w > 0.5) { best = t; } }
    }
  }
  return vec4f(acc, cov);
}

//                                            
fn offHull(wp: vec3f) -> f32 {
  let A = V(7).xyz; let q = wp - V(6).xyz; let x = dot(q, A);
  return length(q - A * x) - hullR(clamp(x, V(8).x, V(8).y));
}
//                                                                                        
fn hullSsr(p: vec3f, n: vec3f, R: vec3f, reach: f32, jit: f32) -> vec4f {
  let o = p + n * (0.015 + length(p) * 0.002);
  let steps = 28; let t1 = 0.02;
  let grow = pow(reach / t1, 1.0 / f32(steps));
  var t0 = 0.0; var t = t1 * mix(1.0, grow, jit);
  let lim = vec2i(OF.res.xy) - 1;
  for (var i = 0; i < steps; i++) {
    let s = o + R * t; let q = g_project(s);
    if (q.z <= 0.0 || !onScreen(q.xy)) { break; }
    let px = vec2i(q.xy); let dz = length(s) - g_depth(px);
    if (dz > 0.0 && dz < max(0.25, (t - t0) * 1.6)) {
      var a = t0; var b = t;
      for (var k = 0; k < 5; k++) { let m = 0.5 * (a + b); let sm = o + R * m; let qm = g_project(sm);
        if (length(sm) > g_depth(clamp(vec2i(qm.xy), vec2i(0), lim))) { b = m; } else { a = m; } }
      let qb = g_project(o + R * b); let pb = clamp(vec2i(qb.xy), vec2i(0), lim);
      let hp = g_pos(pb);
      let id = textureLoad(gt_id, pb, 0).x & 255u;
      let mover = id > 32u;
      let thick = abs(length(hp) - length(o + R * b));
      if (thick < select(0.06, 0.4, mover) && (mover || offHull(hp + OF.cam.xyz) > 0.05)) {
        let uv = qb.xy * OF.res.zw; let e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
        let w = smoothstep(0.0, 0.06, e) * (1.0 - smoothstep(reach * 0.6, reach, b)) * select(0.6 * (1.0 - smoothstep(0.8, 1.8, b)), 1.0, mover);
        var c = min(textureLoad(olLit, pb, 0).rgb, vec3f(4.0));
        if (mover) {
          //                                                                           
          let g = g_load(pb); let full = V(21).y;
          if (V(45).x > 0.0 && g.metal < 0.5) {
            //                                                                             
            let lam = saturate(dot(g.n, V(48).xyz) * 0.7 + 0.3) * mix(0.5, 1.0, textureLoad(olSh, pb, 0).x);
            c = g.albedo * (V(11).rgb / OPI * lam * V(45).y * 0.75 + V(46).rgb * full * V(45).w * 1.4) * mix(0.6, 1.0, g.occl);
          }
        }
        return vec4f(c, w);
      }
    }
    t0 = t; t *= grow;
  }
  return vec4f(0);
}

//                                                             
fn ssr(p: vec3f, n: vec3f, R: vec3f, reach: f32, jit: f32, steps: i32) -> vec4f {
  let o = p + n * (0.01 + length(p) * 0.002);
  var t0 = 0.0; var t = 0.03;
  let grow = pow(reach / 0.03, 1.0 / f32(steps));
  t *= mix(1.0, grow, jit);
  for (var i = 0; i < steps; i++) {
    let s = o + R * t; let q = g_project(s);
    if (q.z <= 0.0 || !onScreen(q.xy)) { break; }
    let px = vec2i(q.xy); let dz = length(s) - g_depth(px);
    if (dz > 0.0 && dz < max(0.12, (t - t0) * 1.5)) {
      var a = t0; var b = t;
      for (var k = 0; k < 4; k++) { let m = 0.5 * (a + b); let sm = o + R * m; let qm = g_project(sm);
        if (length(sm) > g_depth(clamp(vec2i(qm.xy), vec2i(0), vec2i(OF.res.xy) - 1))) { b = m; } else { a = m; } }
      let qb = g_project(o + R * b); let pb = clamp(vec2i(qb.xy), vec2i(0), vec2i(OF.res.xy) - 1);
      let hn = textureLoad(gt_normal, pb, 0).xyz;
      if (dot(hn, R) > 0.2) { return vec4f(0); }
      let uv = qb.xy * OF.res.zw; let e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
      let w = smoothstep(0.0, 0.08, e) * (1.0 - smoothstep(reach * 0.6, reach, b));
      return vec4f(min(textureLoad(olLit, pb, 0).rgb, vec3f(6.0)), w);
    }
    t0 = t; t *= grow;
  }
  return vec4f(0);
}

` +
  LK.code(K0) +
  /* wgsl */ `
//                                                                                                    
//                                                            
@compute @workgroup_size(8, 8) fn lightLean(@builtin(global_invocation_id) gid: vec3u) {
  if (any(vec2f(gid.xy) >= OF.res.xy)) { return; }
  let px = vec2i(gid.xy); let d = g_depth(px);
  if (d > 1e8) { return; }
  let S = textureLoad(gt_source, px, 0);
  if (owned(S.a, S.r)) { return; }
  let g = g_load(px); let sa = textureLoad(olSh, px, 0);
  let alb = g.albedo; let mx = max(alb.r, max(alb.g, alb.b));
  if (mx < 0.004 && g.metal < 0.01 && g.f0 < 0.005 && g.rough > 0.8) { return; }
  if (g.rough < 0.3) {
    var near = 0.0;
    for (var i = 15; i < 19; i++) { let h = V(i); if (h.w > 0.0) { near = max(near, 1.0 - smoothstep(h.w * 0.8, h.w, distance(g.wpos, h.xyz))); } }
    if (near > 0.0) {
      let gold = smoothstep(0.5, 0.8, g.metal) * smoothstep(1.25, 1.5, alb.r / max(alb.b, 0.02)) * step(alb.b, alb.g) * step(0.25, mx) * (1.0 - smoothstep(0.2, 0.3, g.rough));
      let glassy = near * (1.0 - smoothstep(0.12, 0.2, g.rough)) * max(step(0.5, g.metal), 1.0 - step(0.08, mx)) * V(19).w;
      let em = max(g.emit.r, max(g.emit.g, g.emit.b));
      let carried = near * step(0.5, g.metal) * (1.0 - smoothstep(0.12, 0.2, g.rough)) * step(1e-4, em) * step(alb.b * 1.15, alb.r);
      if (carried > 0.5 || max(gold * near, glassy) > 0.5) { return; }
    }
  }
  textureStore(olOut, px, vec4f(clamp(lkShade(g, px, sa, vec3f(0)), vec3f(0), vec3f(4000)), 1.0));
}
@compute @workgroup_size(8, 8) fn light(@builtin(global_invocation_id) gid: vec3u) {
  if (any(vec2f(gid.xy) >= OF.res.xy)) { return; }
  let px = vec2i(gid.xy); let d = g_depth(px);
  if (d > 1e8) { return; }
  let g = g_load(px); let lit = textureLoad(olLit, px, 0); let sa = textureLoad(olSh, px, 0);
  if (V(33).z > 0.0 && owned(g.inst, g.part)) { textureStore(olOut, px, lit); return; }
  let v = g.V; let rd = -v; var n = g.n; let wp = g.wpos;
  let alb = g.albedo; let mx = max(alb.r, max(alb.g, alb.b)); let mn = min(alb.r, min(alb.g, alb.b));
  let full = V(21).y;

  //                                                                                 
  if (mx < 0.004 && g.metal < 0.01 && g.f0 < 0.005 && g.rough > 0.8) { textureStore(olOut, px, lit); return; }

  //                                                                          
  var near = 0.0; var hi = 0;
  for (var i = 15; i < 19; i++) { let h = V(i); if (h.w > 0.0) { let k = 1.0 - smoothstep(h.w * 0.8, h.w, distance(wp, h.xyz)); if (k > near) { near = k; hi = i - 15; } } }
  let gold = smoothstep(0.5, 0.8, g.metal) * smoothstep(1.25, 1.5, alb.r / max(alb.b, 0.02)) * step(alb.b, alb.g) * step(0.25, mx) * (1.0 - smoothstep(0.2, 0.3, g.rough));
  let glassy = near * (1.0 - smoothstep(0.12, 0.2, g.rough)) * max(step(0.5, g.metal), 1.0 - step(0.08, mx)) * V(19).w;
  //                                                                                      
  let em = max(g.emit.r, max(g.emit.g, g.emit.b));
  let carried = near * step(0.5, g.metal) * (1.0 - smoothstep(0.12, 0.2, g.rough)) * step(1e-4, em) * step(alb.b * 1.15, alb.r);
  if (carried > 0.5 && V(30).w < 0.5) { textureStore(olOut, px, lit); return; }
  if (V(21).w > 0.5 && max(gold * near, glassy) > 0.5) { textureStore(olOut, px, lit); return; }
  let vis = max(max(gold * select(1.0, near, V(19).z > 0.5), glassy), carried) * step(0.001, V(4).w);
  let met = smoothstep(0.3, 0.7, g.metal);

  //                  
  let A = V(7).xyz; let hq = wp - V(6).xyz; let hx = dot(hq, A); let hr = hq - A * hx; let hd = length(hr);
  let hullOn = V(7).w > 0.0;
  let skinR = hullR(clamp(hx, V(8).x, V(8).y));
  let inSpan = hullOn && hx > V(8).x - 0.1 && hx < V(8).y;
  let inside = select(0.0, 1.0 - smoothstep(skinR - 0.5, skinR - 0.15, hd), hullOn && hx > V(8).x + 1.0 && hx < V(8).y - 1.0);
  let outside = 1.0 - inside * V(19).x;
  let rad = hr / max(hd, 1e-4);
  let tg = normalize(cross(A, rad) + vec3f(1e-6));
  let isStatic = g.kind < 33u;
  //                       
  var shell = 0.0;
  if (inSpan && isStatic && abs(hd - skinR) < 0.12) { shell = smoothstep(0.6, 0.85, dot(n, rad)); }
  let steel = shell * met * (1.0 - vis) * (1.0 - smoothstep(0.25, 0.45, (mx - mn) / max(mx, 1e-3)));
  if (V(33).w > 0.5 && steel > 0.5) { textureStore(olOut, px, lit); return; }
  if (V(33).w > 1.5 && isStatic && (shell > 0.5 || (met > 0.5 && hd > skinR + 0.25 && g.aniso > 0.2))) { textureStore(olOut, px, lit); return; }

  //                                                                                                 
  var mine = vec3f(0); var old = 1.0;
  if (K(0).w > 0.5) {
    let flap0 = select(0.0, V(40).w * met * (1.0 - vis) * (1.0 - smoothstep(0.25, 0.45, (mx - mn) / max(mx, 1e-3))), V(32).x > 0.5 && isStatic && hd > skinR + 0.25 && g.aniso > 0.2);
    old = max(max(steel, flap0), vis);
    //                                                                          
    if (K(11).w > 0.5) { old = vis; }
    if (old < 0.999) { mine = lkShade(g, px, sa, lit.rgb); }
    if (old < 0.001 || K(1).w >= 10.0) { textureStore(olOut, px, vec4f(clamp(mine, vec3f(0), vec3f(4000)), lit.a)); return; }
  }

  if (V(14).x > 0.0 && steel > 0.5) {
    let ang = atan2(dot(hr, cross(A, V(9).xyz)), dot(hr, V(9).xyz)) * V(6).w;
    let q = vec2f(hx - V(8).x, ang); let ring = floor(q.x / V(21).z); let fx = fract(q.x / V(21).z);
    let w1 = vnoise(q * vec2f(1.3, 0.7) + ring * 3.7) - 0.5; let w2 = vnoise(q * vec2f(0.9, 1.6) + 11.0) - 0.5;
    let bulge = (fx - 0.5) * 0.5 + (hash(vec2f(ring, 1.0)) - 0.5) * 0.6;
    n = normalize(n + (A * (bulge + w1) + tg * w2) * 0.05 * V(14).x);
  }
  let nv = max(dot(n, v), 1e-3);
  var rr = mix(g.rough, clamp(g.rough, V(5).x, V(5).y), met);
  rr = mix(rr, V(5).z, vis);
  var R = reflect(rd, n);
  let rn = dot(R, n); if (rn < 0.02) { R = normalize(R + n * (0.02 - rn)); }
  let ao = mix(1.0, sa.y, V(2).w);

  //           
  let fd = normalize(mix(n, V(3).xyz, V(3).w));
  var occH = 1.0; if (hullOn) { occH = hullOcc(wp, n); }
  var fillE = sat(irr(fd) * V(0).z * V(2).rgb, V(12).z) + V(2).rgb * V(11).w;
  var back = vec3f(0);
  if (occH < 0.999) {
    back = (V(11).rgb * max(dot(rad, V(10).xyz), 0.0) / OPI * 0.18 + irr(rad) * V(0).z * 0.4) * (1.0 - occH) * V(19).y; }
  let E = (fillE * occH + back) * ao * outside;
  let dif = alb * (1.0 - g.metal) * select(1.0, 0.0, V(32).x > 0.5 && steel > 0.5);
  var add = dif * E;
  let q5 = 1.0 - nv; add += alb * E * (g.sheen * 0.5 + 0.15 * (1.0 - g.metal)) * q5 * q5 * q5;

  //           
  let f0 = mix(vec3f(max(g.f0, 0.02)), alb, g.metal);
  var F = envBrdf(f0, rr, nv) * mix(V(14).z, 1.0, met);
  F += vec3f(g.coat * (0.04 + 0.96 * pow(q5, 5.0)) * 0.8);
  //                                     
  if (shell > 0.0 && met < 0.5 && mx < 0.1) { F += vec3f(V(25).w) * shell * (0.3 + 0.7 * q5 * q5); rr = mix(rr, min(rr, 0.4), shell); }
  var e = vec3f(0);
  var mirR = R; var mirLit = 0.0; var mirDull = 0.0;
  let sm = met * (1.0 - vis);
  let jit = fract(52.9829189 * fract(dot(vec2f(gid.xy), vec2f(0.06711056, 0.00583715))) + OF.jit.z * 0.618034);
  if (max(F.r, max(F.g, F.b)) > 0.01 || vis > 0.0) {
    if (steel < 0.999) {
      e = env(R, rr);
      let an = V(8).w * sm * max(g.aniso, 0.3);
      if (an > 0.0) { let k = an * (0.1 + rr * 0.6); let T = g.anisoDir;
        e = e * 0.4 + (env(normalize(R + T * k), rr) + env(normalize(R - T * k), rr)) * 0.3; }
      let shn = V(13).x * sm;
      if (shn > 0.0) {
        //                               
        let wd = normalize(mix(R, n, 0.3) - V(1).xyz * V(20).z);
        e = mix(e, env(wd, V(13).y) * 1.3, shn) + irr(normalize(n - V(1).xyz * V(20).z)) * V(0).y * V(20).z * 0.5;
      }
      //                                                                                           
      if (V(24).w > 0.0 && sm > 0.0) {
        let ph = hash(vec2f(f32(g.part % 251u), f32(g.inst % 97u)));
        let T = normalize(g.anisoDir - n * dot(g.anisoDir, n) + vec3f(1e-5, 2e-5, 0));
        let ax = select(T, cross(n, T), ph > 0.5);
        let s = dot(R, ax) + (ph - 0.5) * 0.5;
        let key = 0.5 + 0.5 * dot(R, V(10).xyz);
        let strip = bell((s - 0.25) / 0.12) + 0.5 * bell((s + 0.45) / 0.2);
        let flag = 1.0 - 0.8 * bell((s + 0.05) / 0.15);
        let arr = vec3f(1.0, 0.98, 0.95) * strip * (0.3 + 0.7 * key) * full * 0.9 * (0.3 + 0.7 * sa.x);
        e = mix(e, e * flag + arr, V(24).w * sm * (1.0 - steel));
      }
      if (vis > 0.5 && V(39).w > 0.5) {
        var up = V(34 + hi).xyz; if (V(34 + hi).w < 0.5) { up = V(1).xyz; }
        //                                                                                              
        var Rv = R;
        if (V(34 + hi).w > 0.5) { let c = normalize(OF.cam.xyz - V(15 + hi).xyz); Rv = normalize(mix(c, R, V(40).y) + c * 1e-3); }
        e = visorEarth(Rv, up, V(39).y);
        if (hullOn && hd > skinR + 0.1 && V(38).z > 0.0) { let hv = visorHull(wp, Rv, up); e = mix(e, hv.rgb, hv.a); }
      } else {
        let flap = select(0.0, V(40).w * sm * (1.0 - smoothstep(0.25, 0.45, (mx - mn) / max(mx, 1e-3))), V(32).x > 0.5 && isStatic && hd > skinR + 0.25 && g.aniso > 0.2);
        if (flap > 0.0) {
          //                                                                                                           
          let sp = clamp((hd - skinR) / 3.0, 0.0, 1.0);
          let Rf = normalize(R + rad * (sp - 0.5) * 0.9 + A * (vnoise(vec2f(hx, hd) * 1.5) - 0.5) * 0.15);
          var ef = mirEnv(Rf, tg, 0.3);
          ef = hold(ef, full * 0.5, full * 0.6) * mix(0.55, 1.1, sp);
          e = mix(e, max(ef, vec3f(0.8, 0.9, 1.1) * full * (0.12 + 0.25 * sp)), flap);
        }
        if (hullOn && hd > skinR + 0.1) {
          let t = hullHit(wp + n * 0.03, R);
          if (t >= 0.0) { e = mix(e, hullRad(wp + R * t, R, rr), V(7).w); }
        }
      }
    }
    if (steel > 0.0) {
      var rh = clamp(V(24).x + (g.rough - 0.25) * 0.6, 0.08, 0.5);
      var eh: vec3f;
      if (V(32).x > 0.5) {
        let X0 = V(X); let X1 = V(X + 1); let X2 = V(X + 2); let X3 = V(X + 3);
        //                                                                
        let sl = (hullR(hx + 0.1) - hullR(hx - 0.1)) / 0.2;
        let n0 = normalize(rad - A * sl);
        var dev = n - n0; dev -= n0 * dot(dev, n0);
        let dl = length(dev);
        //                                                                         
        let X4 = V(X + 4); let X5 = V(X + 5);
        let relief = mix(X2.x, 1.0, smoothstep(0.1, 0.25, dl));
        //                                                                 
        var dv = dev * relief;
        let lim = X5.z; if (lim > 0.0 && dl < 0.2) { let l2 = length(dv); dv *= lim / sqrt(lim * lim + l2 * l2); }
        let nm = normalize(n0 + dv);
        var Rm = reflect(rd, nm);
        //                                                                                                    
        let nose = hx > V(8).z;
        let pitch = select(V(21).z, X2.z, nose); let al = (hx - select(X2.y, V(8).z, nose)) / pitch;
        let ri = floor(al) + select(0.0, 100.0, nose); let fr = fract(al);
        let arc = atan2(dot(hr, cross(A, V(9).xyz)), dot(hr, V(9).xyz)) * V(6).w;
        let hv = hash(vec2f(ri, 1.7)) - 0.5; let hv2 = hash(vec2f(ri, 9.1)) - 0.5;
        let dw = (fr - round(fr)) * pitch;   //                             
        let pw = dw / 0.12;
        let pull = pw * exp(-pw * pw) * 2.3;
        let wv = vnoise(vec2f(hx * 0.8, arc * 0.45) + ri * 3.1) - 0.5;
        let bend = hv * V(49).w + (fr - 0.5) * X1.w + wv * X1.w + pull * X3.w;
        let side = normalize(cross(X0.xyz, Rm) + vec3f(1e-5));
        Rm = normalize(Rm + X0.xyz * bend * X0.w + side * (hv2 * V(49).w * 0.5 + pull * X3.w) * X0.w);
        let kr = dot(Rm, n0); if (kr < 0.02) { Rm = normalize(Rm + n0 * (0.02 - kr)); }
        //                                                                                  
        let foot = 2.0 * OF.up.w * OF.res.w * (1.0 + 1.2 * d / (V(6).w * max(nv, 0.25)));
        let tex = 1.5708 / f32(textureDimensions(olMirT).x);
        rh = 0.05;
        let rate = mrRate();
        //                                                                                                       
        //                                                                      
        let rough = max(g.rough - 0.3, 0.0);
        let lod = log2(max(max(foot, X2.w / rate + rough * 0.3) / tex, 1.0));
        let below = mrRun(Rm) - mrP(0).w;
        var gr = mirAt(Rm, lod);
        if (V(33).x > 0.0) {
          //                                                                      
          let k = V(33).x / rate;
          gr = gr * 0.4 + (mirAt(normalize(Rm + side * k), lod) + mirAt(normalize(Rm - side * k), lod)) * 0.3;
        }
        //                                                                     
        let key = normalize(V(10).xyz - V(1).xyz * 0.5 + vec3f(1e-4));
        let form = 0.7 + 0.6 * saturate(dot(nm, key) * 0.5 + 0.5) + clamp(dot(dv, key) * 20.0, -0.3, 0.4) * X4.w;
        let X19 = V(X + 19);
        var em0: vec3f;
        if (X19.x > 0.0) {
          //                                                                                                           
          mirDull = saturate(max(g.rough - 0.29, 0.0) * 5.0 * X19.x);
          em0 = mrMixD(gr, below, max(foot * rate, X5.x), mrP(5).rgb * form, mirDull);
          let grain = clamp((min(g.rough, 0.29) - 0.25) / 0.04, -1.0, 1.0);
          em0 *= 1.0 - grain * X19.y + clamp(dot(dv, key) * 12.0, -0.25, 0.25) * X19.z;
          em0 *= mix(1.0, g.occl, 0.5);
        } else { em0 = mrMix(gr, below, max(foot * rate, X5.x + rough * 0.3), mrP(5).rgb * form); }
        //                                             
        let step0 = (hash(vec2f(ri, 4.3)) - 0.5) * 2.0 * X5.w * select(1.0, 0.0, nose);
        em0 = sat(em0, X5.y) * (1.0 + step0);
        //                                         
        let lit0 = smoothstep(0.0, 0.2, dot(n0, V(10).xyz));
        let sh = mix(1.0, sa.x, V(32).w * lit0);
        eh = em0 * V(32).y; if (V(X + 17).w > 0.0) { eh = hold(eh, full * V(X + 17).w, full * 1.2); } eh *= sh;
        mirR = Rm; mirLit = lit0;
        let fade = 1.0 - smoothstep(10.0, 16.0, d);
        if (fade > 0.0) {
          //                                   
          var Rn = normalize(mix(reflect(rd, n0), R, 0.25));
          var hitc = vec4f(0);
          if (X3.y < 0.0) {
            //                                       
            Rn = normalize(mix(reflect(rd, n0), R, 0.5));
            if (X3.x > 0.0) { hitc = hullSsr(g.pos, n0, Rn, 5.0, fract(jit * 3.7)); hitc = vec4f(hold(sat(hitc.rgb, 0.5) * X3.z, full * 0.8, full * 0.7), hitc.a * X3.x * fade); }
          } else if (X3.x > 0.0 && V(49).y > 0.5) {
            //                                                                                     
            let Rf = reflect(rd, normalize(mix(normalize(mix(n0, nm, 0.15)), V(X + 17).xyz, X3.y)));
            hitc = figMirror(g.pos, Rf, X4.x, jit * 6.283);
            let fc = hold(sat(hitc.rgb, 0.5) * X3.z, full * 0.8, full * 0.7);
            //                                                                    
            let X18 = V(X + 18); let ye = max(Y(eh), 1e-4); let yf = max(Y(fc), 1e-4);
            let yt = ye * pow(clamp(yf / ye, 0.6, 3.0), X18.z) * X18.y;
            hitc = vec4f(fc * (yt / yf), hitc.a * X3.x * fade); }
          if (V(49).x > 0.0 && hitc.a < 0.95) {
            let nm2 = nearMirror(wp + rad * 0.01, Rn, rad);
            eh = mix(eh, nm2.rgb * mix(1.0, sh, 0.3), nm2.a * fade);
          }
          eh = mix(eh, hitc.rgb * mix(1.0, sh, 0.3), hitc.a);
        }
      } else { eh = hullEnv(R, tg, rh); }
      e = mix(e, eh, steel);
      F = mix(F, select(envBrdf(alb, rh, nv), (sat(alb, V(X + 4).y) + (1.0 - sat(alb, V(X + 4).y)) * pow(q5, 5.0) * 0.5) * V(40).z, V(32).x > 0.5), steel);
    }
    let sw = V(12).w * max(vis * V(40).x, sm * (1.0 - smoothstep(0.3, 0.5, rr)) * mix(1.0, select(V(25).z, 0.0, V(32).x > 0.5), steel));
    if (sw > 0.02 && V(10).w > 0.0 && (vis > 0.5 || d < 8.0)) {
      let s = ssr(g.pos, n, R, V(10).w, select(jit, 0.5, vis > 0.5), select(10, 20, vis > 0.5));
      e = mix(e, s.rgb, s.a * sw);
    }
    e *= mix(ao, 1.0, mix(0.3, 0.75, steel)) * outside;
  }
  add += e * F;
  //                                        
  if (V(14).w > 0.0 && met > 0.0) { add += alb * met * V(11).rgb * min(ggx(n, v, V(10).xyz, 0.35), 2.0) * sa.x * V(14).w * (1.0 - vis); }

  //                                                                              
  var base = lit.rgb * mix(1.0, V(0).w, met);
  base = hold(base, mix(V(20).w, V(20).x, met), mix(V(21).x, V(20).y, met));
  if (steel > 0.0) {
    let L = V(10).xyz; let T = normalize(tg - n * dot(tg, n)); let Bt = cross(n, T);
    let w = V(30).x * (0.6 + g.rough * 1.4);
    let s1 = ggxA(n, T, Bt, v, L, w * 1.8, w * 0.8);
    let s2 = ggxA(n, T, Bt, v, L, V(31).z, V(31).w);
    let nl = max(dot(n, L), 0.0);
    let sun = alb * V(11).rgb * sa.x * (min(s1, 30.0) * V(23).w + min(s2, 3.0) * V(30).y + nl / OPI * V(24).y);
    var own = hold(sun + lit.rgb * V(23).x, V(20).x, V(20).y);
    if (V(32).x > 0.5) {
      //                                                                                      
      let G = V(51); let X1 = V(X + 1);
      let df = normalize(mix(R, mirR, 0.4)) - G.xyz; let ga = dot(df, T); let gb = length(df - T * ga);
      let w0 = X1.x * (1.0 + 1.5 * max(g.rough - 0.3, 0.0));
      let q = (ga * ga) / (w0 * w0 * 9.0 * V(X + 18).x) + (gb * gb) / (w0 * w0);
      let core = exp(-q) * G.w * (1.0 - 0.7 * mirDull);
      let halo = exp(-sqrt(q) / 2.5) * X1.y;
      let sc = V(11).rgb / OPI;
      own = alb * sc * (core + halo) * sa.x * mirLit;
      own += alb * sc * (X1.z + mirDull * V(X + 19).w) * nl * sa.x * mirLit;
      //                                           
      let bs = V(X + 4).z;
      if (bs > 0.0) { own += alb * sc * bs * exp(-(ga * ga) / 0.8 - (gb * gb) / 0.12) * sa.x * mirLit; }
      own += hold(lit.rgb * V(23).x, V(20).x, V(20).y) + g.emit * (1.0 - V(23).x);
    }
    base = mix(base, own, steel);
  }
  var col = base + add;
  if (K(0).w > 0.5) { col = mix(mine, col, max(steel, select(0.0, old, vis <= 0.0))); }
  if (vis > 0.0) {
    var ev = sat(e, V(13).z) * V(4).w;
    ev = ev / (1.0 + Y(ev) / max(full, 1e-3) * V(25).y);
    let Fv = V(4).rgb + (1.0 - V(4).rgb) * pow(q5, 5.0) * 0.6;
    let glint = min(ggx(n, v, V(10).xyz, 0.01), 25.0);
    let vc = (ev + V(13).w * (0.4 + 0.6 * q5)) * Fv + V(11).rgb * Fv * glint * sa.x;
    col = mix(col, vc * mix(1.0, g.occl, 0.3 * (1.0 - carried)), vis);
  }
  let dbg = i32(V(12).x);
  if (dbg == 1) { col = e; } else if (dbg == 2) { col = (R * 0.5 + 0.5) * 0.2; } else if (dbg == 3) { col = vec3f(vis, inside, steel) * 0.2; }
  else if (dbg == 4) { col = alb * 0.2; } else if (dbg == 5) { col = vec3f(g.metal, g.rough, sa.y) * 0.2; } else if (dbg == 6) { col = E; } else if (dbg == 7) { col = vec3f(sa.x, sa.y, 0) * 0.2; }
  else if (dbg == 8) { col = vec3f(f32(g.kind % 8u) / 8.0, f32(g.kind) / 64.0, select(0.0, 1.0, g.mover > 0u)) * 0.2; }
  else if (dbg == 9) { col = vec3f(g.f0 * 5.0, g.coat, g.aniso) * 0.2; }
  textureStore(olOut, px, vec4f(clamp(col, vec3f(0), vec3f(4000)), lit.a));
}`;
/*                                                                                  */
function joinTags(a, t) {
  if (!t) return a;
  const N = Math.max(a ? a[0] : 0, t[0]),
    rows = [];
  let n = 0;
  const row = (T, k) => (T && k < T[0] && T[2 + k * 3] ? [T[1 + k * 3], T[2 + k * 3], T[3 + k * 3]] : null);
  for (let k = 0; k < N; k++) {
    const A = row(a, k),
      B = row(t, k);
    if (!A && !B) continue;
    const first = Math.min(A ? A[0] : Infinity, B ? B[0] : Infinity),
      end = Math.max(A ? A[0] + A[1] : 0, B ? B[0] + B[1] : 0);
    rows.push({ k, A, B, first, cnt: end - first, at: 1 + N * 3 + n });
    n += end - first;
  }
  const T = new Uint32Array(1 + N * 3 + n);
  T[0] = N;
  for (const r of rows) {
    T.set([r.first, r.cnt, r.at], 1 + r.k * 3);
    if (r.B) for (let j = 0; j < r.B[1]; j++) if (t[r.B[2] + j]) T[r.at + r.B[0] - r.first + j] = 2;
    if (r.A) for (let j = 0; j < r.A[1]; j++) if (a[r.A[2] + j]) T[r.at + r.A[0] - r.first + j] = 1;
  }
  return T;
}
const PIPES = new WeakMap();
/*                                                                                                                            */
function leanAhead(rec) {
  const S = rec?.S?.light;
  if (!S || S.rim === false || S.lean === false || S.debug > 0 || !rec.leaveVisor || rec.takeCarried) return false;
  const m = globalThis.__skinMods?.mods?.mirror;
  return !!(rec.claim || (m && m !== 'off' && m !== 'fallback'));
}
/*                                                                                                                               */
export async function prepareLight(device, ctx, first = 'light') {
  if (!PIPES.has(device)) {
    const p = makePipes(device, ctx, first);
    PIPES.set(device, p);
    p.catch(() => PIPES.delete(device));
  }
  const P = await PIPES.get(device);
  await P.need(first);
  return P;
}
function makePipes(device, ctx, first) {
  const omit = ['motion'];
  return (async () => {
    const ent = (binding, x) => ({ binding, visibility: 4, ...x });
    const layout = device.createBindGroupLayout({
      entries: [
        ent(0, { buffer: {} }),
        ent(1, { texture: { viewDimension: 'cube' } }),
        ent(2, { texture: { viewDimension: 'cube' } }),
        ent(3, { sampler: {} }),
        ent(4, { texture: { sampleType: 'unfilterable-float' } }),
        ent(5, { texture: { sampleType: 'unfilterable-float' } }),
        ent(6, { storageTexture: { format: 'rgba16float' } }),
        ent(7, { texture: { viewDimension: 'cube' } }),
        ent(8, { buffer: { type: 'read-only-storage' } }),
        ent(9, { texture: { viewDimension: 'cube' } }),
        ent(10, { buffer: { type: 'storage' } }),
        ent(11, { buffer: { type: 'storage' } }),
        ...(GIA.ON
          ? [ent(12, { buffer: { type: 'read-only-storage' } }), ent(13, { buffer: { type: 'read-only-storage' } })]
          : []),
      ],
    });
    const code = ctx.wgsl(0, { omit }) + CODE;
    const module = device.createShaderModule({ code, label: 'outside-light' });
    const err = (await module.getCompilationInfo()).messages.filter((x) => x.type === 'error');
    if (err.length) {
      const L = code.split('\n');
      throw new Error(
        'outside light: ' +
          err
            .slice(0, 5)
            .map((x) => `${x.message} | ${L[x.lineNum - 1]}`)
            .join('\n'),
      );
    }
    const pl = device.createPipelineLayout({ bindGroupLayouts: [ctx.layout(omit), layout] });
    const desc = (entryPoint) => ({
      label: 'outside-light' + (entryPoint === 'light' ? '' : '-' + entryPoint),
      layout: pl,
      compute: { module, entryPoint },
    });
    const [one, prep, rooms, low] = await Promise.all(
      [first, 'lkPrep', 'lkRooms', 'lkLow'].map((e) => device.createComputePipelineAsync(desc(e))),
    );
    const made = { [first]: one },
      asked = {};
    return {
      prep,
      rooms,
      low,
      layout,
      omit,
      smp: device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }),
      need: (e) =>
        made[e] ? null : (asked[e] ||= device.createComputePipelineAsync(desc(e)).then((q) => (made[e] ||= q))),
      get: (e) => (made[e] ||= device.createComputePipeline(desc(e))),
    };
  })();
}
export async function createLight(device, ctx, rec) {
  const giMetal = GIMETAL.create(device, ctx, rec);
  __gcLight.warm(device, ctx);
  const P = await prepareLight(device, ctx, leanAhead(rec) ? 'lightLean' : 'light');
  const U = new Float32Array(NV * 4),
    ub = device.createBuffer({ size: U.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const put = (i, a, b = 0, c = 0, d = 0) => {
    if (typeof a === 'number') U.set([a, b, c, d], i * 4);
    else U.set([a[0], a[1], a[2], b], i * 4);
  };
  let C = null,
    ownN = 0,
    ownAll = false,
    shV = null;
  const table = (a) => {
    const b = device.createBuffer({
      size: Math.max(16, a.byteLength),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(b, 0, a);
    return b;
  };
  const scene = rec.lightScene || (rec.lightScene = describe(rec.ctx || {}, rec, rec.S?.light || {}));
  let tiles = null;
  try {
    const i = ctx.film?.shots?.findIndex((s) => s.id === rec.id);
    if (i >= 0)
      tiles = claimParts(ctx, i, {
        test: (p) => /Tile$/.test(p.shipSkin || '') || (!p.shipSkin && (p.skin === 'tiles' || p.skin === 'tile')),
      });
  } catch {
    tiles = null;
  }
  scene.tiles = !!tiles;
  let own = table(joinTags(null, tiles) || new Uint32Array(4));
  const giFrame = await GIA.attach(device, rec);
  let prepKey = '',
    prepE = null;
  await __gcLight.attach(device, ctx, rec, scene);
  await giMetal.ready;
  const gb = device.createBuffer({ size: LK.GROWS * 16, usage: GPUBufferUsage.STORAGE });
  return {
    /*                                                                                                            */
    leave(a, all = false) {
      own.destroy();
      own = table(joinTags(a, tiles) || new Uint32Array(4));
      ownN = a ? a[0] : 0;
      ownAll = all;
      if (C) C.E = null;
      if (!ownN) P.need('light')?.catch(() => {});
    },
    /*                                                                                    */
    setShadow(v) {
      shV = v;
      if (C) C.E = null;
    },
    encode(enc, f, E, S) {
      const T = f.targets;
      if (!C || C.T !== T || C.E !== E) {
        let copy = C?.T === T ? C.copy : null;
        let lo = C?.T === T ? C.lo : null;
        if (!copy) {
          C?.copy.destroy();
          C?.lo.destroy();
          copy = scratch(device, T, 'lit', () =>
            device.createTexture({
              size: [T.width, T.height],
              format: 'rgba16float',
              usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
            }),
          );
          lo = scratch(device, T, 'lo', () =>
            device.createBuffer({
              size: Math.ceil(T.width / LK.SCALE) * Math.ceil(T.height / LK.SCALE) * 32,
              usage: GPUBufferUsage.STORAGE,
            }),
          );
        }
        C = {
          T,
          E,
          copy,
          lo,
          g0: ctx.bind(T, P.omit),
          g1: device.createBindGroup({
            layout: P.layout,
            entries: [
              { buffer: ub },
              E.envV,
              E.irrV,
              P.smp,
              copy.createView(),
              shV || T.views.shadow,
              T.views.hdr,
              E.mir ? E.mir.view : E.envV,
              { buffer: own },
              E.vis ? E.vis.view : E.envV,
              { buffer: gb },
              { buffer: lo.o },
            ]
              .map((resource, binding) => ({ binding, resource }))
              .concat(
                GIA.ON
                  ? [
                      { binding: 12, resource: { buffer: globalThis.__gi.data(device) } },
                      { binding: 13, resource: { buffer: globalThis.__gi.crewData(device) } },
                    ]
                  : [],
              ),
          }),
        };
      }
      const sunC = Array.from(f.sun?.irradiance || [1, 1, 1]),
        full = Math.max(lum(sunC), 0.1) / Math.PI;
      U.fill(0);
      const h = rec.hull,
        H = S.steel;
      const Mr = E.mir?.calm && H.mirror?.close ? { ...H.mirror, ...H.mirror.close } : H.mirror || {};
      put(
        32,
        E.mir ? 1 : 0,
        ((Mr.gain ?? 1) * full) / (E.mir?.full || full),
        E.mir ? E.mir.mips : E.mips,
        Mr.shadow ?? 0.5,
      );
      put(33, Mr.stretch ?? 0, 0, ownN, +ownAll || 0);
      put(0, 1, E.gain * S.env, (full / Math.max(E.meter, 1)) * S.fillK, S.keep);
      put(1, E.G.by, E.mips);
      put(2, [0.85, 0.95, 1.1], S.occ);
      put(3, norm(mad(mul(E.G.by, -1), E.B.f, -0.8)), S.fillLean);
      put(4, S.visorTint, S.visor);
      put(5, S.steelRough[0], S.steelRough[1], S.visorRough, S.space * full);
      put(6, h.o, h.r);
      put(7, h.x, S.hull);
      put(8, h.x0, h.x1, h.noseX, S.aniso);
      put(9, h.y, Math.cos((h.tile * Math.PI) / 180));
      put(10, Array.from(f.sun?.dir || E.G.L0), S.ssrReach);
      put(11, sunC, S.fillFloor * full);
      put(12, S.debug || 0, S.hullGain, 0.8, S.ssr);
      put(13, S.sheen, S.sheenRough, S.visorSat, S.visorFloor * full);
      put(14, S.wave ?? rec.wave ?? 0, Math.sin(E.G.dip), S.dielectric, S.sunSheen);
      let heads = 0;
      const t = f.local ?? 0;
      const Vw = E.vis ? S.visorView || {} : {};
      if (rec.heads)
        for (const p of rec.heads(t)) {
          if (!p || heads >= 4) continue;
          if (Vw.on)
            put(
              34 + heads,
              visorUp(
                { by: E.G.by, dip: E.vis.dip },
                h,
                p,
                f.camera?.position || E.B.p,
                Vw,
                f.camera?.up ? Array.from(f.camera.up) : E.B.u,
              ),
              1,
            );
          put(15 + heads++, p, S.headR);
        }
      put(38, Vw.shrink ?? 2, Vw.soft ?? 0.6, Vw.hull ?? 0.6, Vw.hullGain ?? 1);
      put(39, Vw.earth ?? 1, Vw.blur ?? 0.5, Vw.hullSat ?? 0.5, Vw.on ? 1 : 0);
      put(40, Vw.on ? (Vw.ssr ?? 0.4) : 1, Vw.spread ?? 1, Mr.f0 ?? 1, Mr.flap ?? 0);
      put(19, 0.8, 1.0, heads && S.visorByHead ? 1 : 0, S.visorGlassy ?? 1);
      put(20, S.hold[0] * full, S.hold[1] * full, S.wrap, S.holdWhite[0] * full);
      put(21, S.holdWhite[1] * full, full, h.ring || 1.83, rec.leaveVisor ? 1 : 0);
      const cy = h.r - h.rho,
        dc = Math.sqrt(Math.max(0, (h.rho - h.tip) ** 2 - cy ** 2));
      put(22, h.rho, h.tip, dc, h.noseX + (dc * h.rho) / (h.rho - h.tip));
      put(23, E.mir ? Mr.keep : H.keep, H.env, H.stretch, H.sun);
      put(24, H.rough, H.floor, H.contrast, S.fittings);
      put(25, 0, S.visorCompress, H.ssr, S.tileSheen);
      U.set(h.edge, 26 * 4);
      put(31, H.hold[0] * full, H.hold[1] * full, H.wide[0], H.wide[1]);
      {
        const L = Array.from(f.sun?.dir || E.G.L0),
          k = (S.sunLevel ?? 1) * (S.sunGain ?? 1);
        put(45, 1, k, 0, 0.12 * k * (S.shadeGain ?? 1));
        put(46, [0.97, 0.98, 1.0], 0);
        put(48, L, 0);
      }
      const key = LK.pack(U, K0, f, E, S, rec, scene, ownN > 0);
      if (E.mir) {
        let nc = 0;
        const cam = f.camera?.position ? Array.from(f.camera.position) : E.B.p;
        if (Mr.near > 0 && rec.limbs) {
          const figs = rec
            .limbs(t)
            .filter(Boolean)
            .map((J) => ({ J, mid: mad(J.pelvis, sub(J.head, J.pelvis), 0.3) }))
            .sort((a, b) => len(sub(a.mid, cam)) - len(sub(b.mid, cam)));
          for (const { J, mid } of figs.slice(0, 3)) {
            put(52 + nc, mid, 1.6);
            const half = (a, b) => (a && b ? mad(a, sub(b, a), 0.5) : mid);
            const limb = (a, k, b, r) => {
              k ||= half(a, b);
              return [
                [a, k, r],
                [k, b, r * 0.85],
              ];
            };
            const sL = J.shoulderL || J.chest,
              sR = J.shoulderR || J.chest,
              hL = J.hipL || J.pelvis,
              hR = J.hipR || J.pelvis;
            const seg = [
              [J.pelvis, J.chest, 0.2],
              [mad(J.chest, sub(J.head, J.chest), 0.6), J.head, 0.16],
              ...limb(sL, J.elbowL, J.handL, 0.075),
              ...limb(sR, J.elbowR, J.handR, 0.075),
              ...limb(hL, J.kneeL, J.footL, 0.11),
              ...limb(hR, J.kneeR, J.footR, 0.11),
            ];
            seg.forEach(([a, b, r], i) => {
              put(56 + (nc * SEG + i) * 2, a || mid, r);
              put(57 + (nc * SEG + i) * 2, b || mid, 0);
            });
            nc++;
          }
        }
        const rails =
          Mr.near > 0
            ? (E.rails ||= (rec.rails || [])
                .map((r) => ({ ...r, d: len(sub(mad(r.a, sub(r.b, r.a), 0.5), E.B.p)) }))
                .filter((r) => r.d < 30)
                .sort((a, b) => a.d - b.d)
                .slice(0, NR))
            : [];
        rails.forEach((r, i) => {
          put(56 + 2 * NC + i * 2, r.a, 0.018);
          put(57 + 2 * NC + i * 2, r.b, 0);
        });
        put(49, Mr.near || 0, nc, rails.length, 0);
        put(50, Mr.crewGain ?? 1, Mr.railGain ?? 0.8, Mr.nearSoft ?? 0.05, Mr.crewCover ?? 0.7);
        const F = E.mir.F,
          span = clamp(F.span, 0.4, 1.6);
        const own = rec.wave > 0 ? 1 : (Mr.extra ?? 0);
        put(51, F.glint || Array.from(f.sun?.dir || E.G.L0), Mr.glint ?? 20);
        U[49 * 4 + 3] = (Mr.tilt || 0) * own;
        put(X, F.A, span);
        put(
          X + 1,
          (Mr.glintWidth ?? 0.012) * (1 + 0.8 * clamp((F.dist - 6) / 8)),
          Mr.halo ?? 0.3,
          Mr.scatter ?? 0.03,
          (Mr.bow ?? 0) * own,
        );
        put(X + 2, Mr.relief ?? 1, h.weld0 ?? h.x0, (h.x1 - h.noseX) / 3, Mr.blur ?? 0.004);
        put(X + 17, F.N0 || [0, 1, 0], Mr.hold ?? 0);
        put(X + 18, Mr.glintLong ?? 1, Mr.ssrLift ?? 1, Mr.ssrCon ?? 1, Mr.ssrFar ?? 3);
        if (E.mir.calm) put(X + 19, Mr.dull ?? 0, Mr.grain ?? 0, Mr.fine ?? 0, Mr.dullSun ?? 0);
        put(X + 3, Mr.ssr ?? 0, Mr.march ? -1 : F.N0 ? (Mr.ssrFlat ?? 0) : 0, Mr.ssrGain ?? 0.8, (Mr.pull ?? 0) * own);
        put(X + 4, Mr.ssrSoft ?? 0.05, Mr.skinTint ?? 1, Mr.sunSheen ?? 0, Mr.form ?? 1);
        put(X + 5, Mr.edgeSoft ?? 0.002, Mr.sat ?? 1, Mr.reliefMax ?? 0, Mr.ringStep ?? 0);
        U.set(E.mir.frame, (X + 6) * 4);
      }
      put(30, H.sunWidth, H.sunWide, H.sat, rec.takeCarried ? 1 : 0);
      device.queue.writeBuffer(ub, 0, U);
      const lean =
        ownN > 0 && S.rim !== false && S.lean !== false && rec.leaveVisor && !rec.takeCarried && !(S.debug > 0);
      if (!lean) enc.copyTextureToTexture({ texture: T.hdr }, { texture: C.copy.o }, [T.width, T.height]);
      if (giFrame) giFrame(enc, f, E);
      rec.__giCrew?.frame(enc, f);
      giMetal.encode(enc, f, E);
      const c = enc.beginComputePass({ label: 'outside-light' });
      c.setBindGroup(0, C.g0);
      c.setBindGroup(1, C.g1);
      if (key !== prepKey || prepE !== E) {
        c.setPipeline(P.prep);
        c.dispatchWorkgroups(1);
        prepKey = key;
        prepE = E;
      }
      if (!giFrame) {
        c.setPipeline(P.rooms);
        c.dispatchWorkgroups(1);
      }
      c.setPipeline(P.low);
      c.dispatchWorkgroups(Math.ceil(T.width / LK.SCALE / 8), Math.ceil(T.height / LK.SCALE / 8));
      c.setPipeline(P.get(lean ? 'lightLean' : 'light'));
      c.dispatchWorkgroups(Math.ceil(T.width / 8), Math.ceil(T.height / 8));
      c.end();
    },
    dispose() {
      ub.destroy();
      gb.destroy();
      own.destroy();
      C?.copy.destroy();
      C?.lo.destroy();
    },
  };
}
/*
 */
export function visorUp(G, h, p, eye, O, top = [0, 1, 0]) {
  const c = norm(sub(eye, p));
  const q = sub(p, h.o),
    off = norm(mad(q, h.x, -dot(q, h.x)));
  const flat = (v) => {
    const w = mad(v, c, -dot(v, c));
    return w;
  };
  const [kt, ko, kc] = O.lean || [0.4, 0.3, 1];
  let lean = mad(mad(mul(flat(G.by), kt), flat(off), ko), flat(top), kc);
  if (len(lean) < 0.05) lean = top;
  const side = perp(norm(lean), c);
  const a = Math.PI / 2 + G.dip + (O.above ?? 15) * D2R;
  const want = norm(mad(mul(c, Math.cos(a)), side, Math.sin(a)));
  const k = O.turn ?? 1;
  if (k >= 1) return want;
  const ax = cross(G.by, want);
  if (len(ax) < 1e-5) return want;
  return norm(rot(G.by, norm(ax), Math.acos(clamp(dot(G.by, want), -1, 1)) * k));
}
import * as __gcLight from '../gi/crew/index.js';
