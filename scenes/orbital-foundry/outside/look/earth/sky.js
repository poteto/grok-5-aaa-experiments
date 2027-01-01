//
import { CUBE } from '../shader.js';

export const SSLOTS = [
  'right',
  'up',
  'fwd',
  'res',
  'bx',
  'by',
  'bz',
  'sun',
  'sunT',
  'geo',
  'c0',
  'c1',
  'c2',
  'drift',
  'sunc',
  'ambc',
  'sea',
  'sea2',
  'air',
  'airc',
  'limb',
  'tone',
  'dusk',
  'misc',
  'haze2',
  'veil',
  'veil2',
  'anchor',
  'dusk2',
  'dusk3',
  'dusk4',
  'dusk5',
];
//
//
//
//
//
//
//

const BODY = /* wgsl */ `
struct U { ${SSLOTS.map((s) => s + ': vec4f').join(', ')} };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var A0: texture_2d<f32>;
@group(0) @binding(3) var A1: texture_2d<f32>;
@group(0) @binding(4) var A2: texture_2d<f32>;
@group(0) @binding(5) var B0: texture_2d<f32>;
@group(0) @binding(6) var B1: texture_2d<f32>;
@group(0) @binding(7) var B2: texture_2d<f32>;
const PI = 3.14159265;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn toE(d: vec3f) -> vec3f { return vec3f(dot(d, u.bx.xyz), dot(d, u.by.xyz), dot(d, u.bz.xyz)); }
fn toW(d: vec3f) -> vec3f { return u.bx.xyz * d.x + u.by.xyz * d.y + u.bz.xyz * d.z; }
fn hg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }

fn edgeW(uv: vec2f) -> f32 { let m = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)); return smoothstep(0.0, 0.08, m); }
fn tapA(p: vec2f, gx: vec2f, gy: vec2f) -> vec4f {
  let a = (p - u.c0.xy) * u.c0.z; let w0 = edgeW(a);
  var r = vec4f(0.0);
  if (w0 > 0.0) { r = textureSampleGrad(A0, smp, a, gx * u.c0.z, gy * u.c0.z); if (w0 >= 1.0) { return r; } }
  let b = (p - u.c1.xy) * u.c1.z; let w1 = edgeW(b);
  var s = vec4f(0.0);
  if (w1 > 0.0) { s = textureSampleGrad(A1, smp, b, gx * u.c1.z, gy * u.c1.z); }
  if (w1 < 1.0) { s = mix(textureSampleGrad(A2, smp, (p - u.c2.xy) * u.c2.z, gx * u.c2.z, gy * u.c2.z), s, w1); }
  return mix(s, r, w0);
}
fn tapB(p: vec2f, gx: vec2f, gy: vec2f) -> vec4f {
  let a = (p - u.c0.xy) * u.c0.z; let w0 = edgeW(a);
  var r = vec4f(0.0);
  if (w0 > 0.0) { r = textureSampleGrad(B0, smp, a, gx * u.c0.z, gy * u.c0.z); if (w0 >= 1.0) { return r; } }
  let b = (p - u.c1.xy) * u.c1.z; let w1 = edgeW(b);
  var s = vec4f(0.0);
  if (w1 > 0.0) { s = textureSampleGrad(B1, smp, b, gx * u.c1.z, gy * u.c1.z); }
  if (w1 < 1.0) { s = mix(textureSampleGrad(B2, smp, (p - u.c2.xy) * u.c2.z, gx * u.c2.z, gy * u.c2.z), s, w1); }
  return mix(s, r, w0);
}
//                            
fn hgt(p: vec2f, lk: f32) -> f32 {
  let a = (p - u.c0.xy) * u.c0.z;
  if (edgeW(a) > 0.5) { return textureSampleLevel(A0, smp, a, max(lk + u.c0.w, 0.0)).a * 16.0; }
  let b = (p - u.c1.xy) * u.c1.z;
  if (edgeW(b) > 0.5) { return textureSampleLevel(A1, smp, b, max(lk + u.c1.w, 0.0)).a * 16.0; }
  return textureSampleLevel(A2, smp, (p - u.c2.xy) * u.c2.z, max(lk + u.c2.w, 0.0)).a * 16.0;
}

//                                                                                                
//                                                                       
fn toV(d: vec3f) -> vec3f {
  let th = max(-asin(clamp(d.y, -1.0, 1.0)) - u.sun.w, 0.0);
  let md = PI * 0.5 - u.sun.w; let mv = PI * 0.5 - u.geo.y;
  let tv = mv * (1.0 - pow(max(1.0 - th / md, 0.0), u.geo.z));
  let e = u.geo.y + max(tv, 2e-4);
  let hz = normalize(d.xz + vec2f(1e-7, 0.0));
  return vec3f(hz.x * cos(e), -sin(e), hz.y * cos(e));
}
fn hitV(d: vec3f) -> f32 {
  let R = u.geo.x; let D = R + u.bx.w; let b = D * d.y; let c = u.bx.w * (2.0 * R + u.bx.w);
  let q = b * b - c; if (q < 0.0) { return -b; }
  return c / (-b + sqrt(q));
}
fn gnd(d: vec3f, t: f32) -> vec2f {
  let R = u.geo.x; let p = vec3f(0, R + u.bx.w, 0) + d * t; let s = length(p.xz);
  return p.xz * (atan2(s, p.y) * R / max(s, 1e-6));
}

const BR = vec3f(0.046, 0.108, 0.265);
fn airmass(m: f32) -> f32 { let x = max(m, 0.0); return 1.0 / (x + 0.025 * exp(-11.0 * x) + 0.01); }

//                                                                                          
//                                           
fn duskMu(n: vec3f) -> f32 {
  let L = u.sun.xyz;
  let g = (dot(n, L) - u.anchor.x) * u.anchor.y;
  //                                                                                         
  return (L.y - 0.05) * u.dusk2.z + 0.02 + u.dusk5.x + clamp(g, -0.3, u.dusk2.w) * u.dusk.z;
}

//                                                                                  
fn sunTint(mu: f32) -> vec3f {
  let t = exp(-(BR * 0.6 + vec3f(0.012, 0.02, 0.012)) * min(airmass(mu), 30.0));
  return t / max(lum(t), 1e-4);
}

//                                                                   
fn limbAir(km: f32, mu: f32, toward: f32, cs: f32) -> vec3f {
  let dk = u.dusk.x;
  //                                                                                      
  let lo = exp(-km / 7.0); let mid = exp(-km / 15.0); let hi = exp(-km / 30.0);
  var c = vec3f(0.62, 0.80, 1.0) * lo * 0.62 + vec3f(0.06, 0.40, 1.0) * mid * 0.75 + vec3f(0.02, 0.14, 0.8) * hi * 0.16;
  let lit = smoothstep(-0.25, 0.3, mu);
  c *= u.limb.rgb * (0.35 + 0.65 * lit) * (1.0 + 1.2 * pow(max(cs, 0.0), 10.0));
  if (dk > 0.0) {
    //                                                                                                                     
    let tw = pow(saturate(toward * 0.5 + 0.5), 3.0);
    let side = 0.25 + 0.75 * smoothstep(-0.25, 0.15, mu);
    let warm = mix(vec3f(1.0, 0.36, 0.12), vec3f(1.0, 0.7, 0.45), smoothstep(0.0, 8.0, km));
    let cool = mix(vec3f(0.45, 0.68, 1.0), vec3f(0.05, 0.25, 1.0), smoothstep(3.0, 20.0, km));
    let band = warm * exp(-km / 3.5) * (0.03 + 1.2 * tw * tw) + cool * (exp(-km / 14.0) * 0.9 + exp(-km / 32.0) * 0.15) * (0.35 + 1.1 * tw) * mix(0.7, 1.0, smoothstep(0.0, 8.0, km));
    c = mix(c, band * side * u.limb.w, dk);
  }
  return c * u.air.z;
}

fn earth(dw: vec3f, dxw: vec3f, dyw: vec3f, env: bool) -> vec3f {
  let d = toE(dw); let dx = toE(dxw); let dy = toE(dyw);
  let pa = max(length(dx), 1e-5);
  let L = u.sun.xyz; let dk = u.dusk.x;
  let h = asin(clamp(d.y, -1.0, 1.0)) + u.sun.w;
  let cov = 1.0 - smoothstep(-pa * 0.75, pa * 0.75, h);
  let cs = dot(d, L);
  let hzd = normalize(d.xz + vec2f(1e-7, 0.0)); let hzl = normalize(L.xz + vec2f(1e-7, 0.0));
  let toward = dot(hzd, hzl);
  let Rv = u.geo.x; let Dv = Rv + u.bx.w;
  let nl = vec3f(hzd.x * cos(u.geo.y), sin(u.geo.y), hzd.y * cos(u.geo.y));
  let mul_ = select(dot(nl, L), duskMu(nl), dk > 0.0);
  var col = vec3f(0.0);
  if (cov > 0.0) {
    let v = toV(d); let vx = toV(normalize(d + dx)); let vy = toV(normalize(d + dy));
    let t = hitV(v);
    let n = normalize(vec3f(0, Dv, 0) + v * t);
    let mv = max(dot(n, -v), 0.01);
    let g0 = gnd(v, t);
    var gx = gnd(vx, hitV(vx)) - g0; var gy = gnd(vy, hitV(vy)) - g0;
    let lim = t * pa * 40.0;
    gx *= min(1.0, lim / max(length(gx), 1e-6)); gy *= min(1.0, lim / max(length(gy), 1e-6));
    let g = g0 + u.drift.xy;
    let mu = select(mix(L.y, dot(n, L), 0.3), duskMu(n), dk > 0.0);

    //                                                
    let back0 = -normalize(g0 + vec2f(1e-5, 0.0)) * min(sqrt(max(1.0 - mv * mv, 0.0)) / max(mv, 0.08), 8.0);
    let back = back0 * u.geo.w;
    var gc = g + back * 1.5;
    if (!env && u.misc.w > 0.5 && mv > 0.12) {
      //                                                       
      let lk = log2(max(max(length(gx), length(gy)), 0.5)) + 3.0;
      var hh = hgt(g + back * 3.0, lk + 0.5);
      hh = mix(hh, hgt(g + back * hh, lk), 0.7);
      hh = mix(hh, hgt(g + back * hh, lk - 0.5), 0.6);
      gc = g + back * max(mix(1.5, hh, smoothstep(0.12, 0.25, mv)), 1.0);
    }
    let A = tapA(gc, gx, gy);
    let B = tapB(g, gx, gy);
    let a = A.r; let ia = 1.0 / max(a, 0.004);
    let dirl = A.g * 2.0 * ia; let ambl = A.b * 1.25 * ia;

    var sc = u.sunc.rgb; var am = u.ambc.rgb; var seaL = u.sunc.w; var day = 1.0; var scH = sc; var scS = sc;
    if (dk > 0.0) {
      //                                                                  
      let top = saturate(A.a * 1.6);
      //                                                                             
      let away = (1.0 - u.dusk4.w * smoothstep(u.dusk4.z, u.dusk4.z * 2.0, length(g0 - u.dusk4.xy))) * u.dusk5.y;
      let mh = mu + (top - 0.75) * u.dusk2.x;
      let on = smoothstep(-0.02, 0.08, mh);
      let tint = mix(vec3f(1.0), sunTint(min(mh, 0.08) * 0.4), u.dusk.y);
      let lvl = on * (0.7 + 0.3 * smoothstep(0.02, 0.15, mh)) * away;
      let base = lum(u.sunc.rgb);
      sc = mix(sc, tint * base * lvl, dk);
      let mc = mu + 0.2 * u.dusk2.x;
      scH = mix(scH, mix(vec3f(1.0), sunTint(mc * 0.7 + 0.02), u.dusk.y * 0.7) * base * smoothstep(-0.02, 0.12, mc) * 0.45 * away, dk);
      scS = mix(scS, tint * base * smoothstep(0.0, 0.12, mu) * away, dk);
      day = mix(1.0, u.veil2.w + (1.0 - u.veil2.w) * smoothstep(-0.15, 0.2, mu), dk);
      let cg = mix(1.0, u.dusk5.z, dk);
      am *= day * cg;
      let tintC = mix(tint, vec3f(1.0), saturate((u.dusk5.z - 1.0) * 0.5));
      sc = mix(u.sunc.rgb, tintC * base * lvl, dk);
      seaL *= mix(1.0, smoothstep(0.0, 0.2, mu), dk);
    }
    let fwd = 1.0 + u.dusk.w * hg(cs, 0.6) * (1.0 - 0.6 * a) * (1.0 - 0.5 * dk);
    let cool = mix(vec3f(1.0), vec3f(0.92, 0.99, 1.1), u.veil2.y * (1.0 - dk) * (1.2 - 0.6 * saturate(dirl)));
    let cloud = (sc * dirl * fwd + am * ambl) * cool;

    //    
    let sh = mix(1.0, B.r, u.drift.z);
    var water = mix(u.sea.rgb, u.sea2.rgb, saturate((B.b - 0.5) * 2.0 * u.sea2.w + 0.5));
    water = mix(water, vec3f(lum(water)) * vec3f(0.75, 1.02, 1.4), dk * 0.5);
    let wind = B.a;
    var sea = water * (seaL * (0.12 + 0.88 * sh) * mix(vec3f(1.0), scS / max(lum(scS), 1e-3), 0.3) + am * (0.6 - 0.25 * (1.0 - sh)));
    let Fv = min(0.02 + 0.98 * pow(1.0 - mv, 5.0), 0.35);
    sea += mix(vec3f(0.4, 0.62, 1.0), vec3f(0.5, 0.68, 1.0), dk) * Fv * u.ambc.w * (0.7 + 0.6 * wind) * (0.55 + 0.45 * sh) * day;
    let H = normalize(L - v); let nh = max(dot(n, H), 0.0); let c2 = max(nh * nh, 0.05);
    let sg = u.misc.y * (0.6 + 0.8 * wind);
    let F = 0.02 + 0.98 * pow(1.0 - max(dot(-v, H), 0.0), 5.0);
    let gl = exp(-(1.0 - c2) / (c2 * sg)) / (sg * c2 * c2) * F / (4.0 * max(mv, 0.1));
    sea += scS * min(gl, 3.0) * u.sea.w * sh;

    let s = mix(sea, cloud, a);

    //                                                  
    let am_ = airmass(mv);
    let aer = u.haze2.x * (0.5 + wind);
    let kH = u.air.x * mix(u.haze2.y, 1.0, smoothstep(0.7, 0.15, mv));
    let above = 1.0 - u.misc.z * a * (0.4 + 0.6 * saturate(A.a * 2.0));
    let tau = (BR + vec3f(aer)) * am_ * kH * above;
    let T = exp(-tau * u.air.y);
    let ph = 0.75 * (1.0 + cs * cs);
    var ins = (vec3f(1.0) - exp(-tau)) * u.airc.rgb * ph;
    ins = mix(ins, vec3f(lum(ins)), u.airc.w);
    ins += vec3f(1.0, 0.98, 0.95) * (1.0 - exp(-aer * am_ * kH)) * (0.15 + 0.6 * hg(cs, 0.7)) * u.airc.g;
    ins *= mix(1.0, 0.75 + 0.25 * sh, 1.0 - a);
    let tw = pow(saturate(toward * 0.5 + 0.5), 2.0);
    if (dk > 0.0) {
      //                                               
      let fs = hg(cs, 0.65) * u.dusk2.y * smoothstep(-0.1, 0.15, mu);
      let lowc = u.dusk3.rgb;
      let dl = (vec3f(1.0) - exp(-tau)) * (lowc * u.airc.g * u.veil2.z * day * u.dusk5.z + vec3f(0.75, 0.85, 1.0) * fs);
      ins = mix(ins, dl, dk);
    }
    var c = s * T + ins;

    //                        
    if (u.drift.w > 0.0) {
      let ci = tapB(g + back0 * 9.0, gx * 1.5, gy * 1.5).g * u.drift.w;
      if (ci > 0.003) {
        let ca = saturate(ci * (0.55 + 0.12 * min(am_, 4.0)));
        let cc = (scH * (0.9 + 1.2 * u.dusk.w * hg(cs, 0.7)) + am) * 0.95;
        c = mix(c, cc * mix(T, vec3f(1.0), 0.7) + ins * 0.3, ca);
      }
    }
    //                                                
    let vl = u.veil.w * exp(min(h, 0.0) / u.veil2.x);
    c = mix(c, u.veil.rgb * day * mix(1.0, 0.6 + 1.4 * tw, dk), vl);
    let edge = exp(min(h, 0.0) / u.haze2.z);
    c = mix(c, limbAir(0.0, mul_, toward, cs) + c * 0.25, edge * u.haze2.w);
    col = c * cov;
  }
  if (cov < 1.0) {
    let km = max(h, 0.0) * 2290.0 / u.air.w;
    var sk = vec3f(0.0);
    if (km < 160.0) { sk = limbAir(km, mul_, toward, cs) * (1.0 - smoothstep(90.0, 160.0, km)); }
    if (!env && u.sunT.w > 0.0) {
      let r = length(d - u.sunT.xyz);
      if (r < 0.5) {
        let disc = 1.0 - smoothstep(0.0047 - pa, 0.0047 + pa, r);
        let T = exp(-BR * 35.0 * exp(-km / 8.0));
        sk += T * vec3f(1.0, 0.97, 0.92) * (disc * 400.0 + 0.6 * exp(-r / 0.012) + 0.04 * exp(-r / 0.06)) * u.sunT.w / u.tone.x;
      }
    }
    col += sk * (1.0 - cov);
  }
  col *= u.tone.x;
  let y = lum(col);
  col = max(y + (col - y) * u.tone.y, vec3f(0));
  let kn = u.tone.z; let y2 = lum(col);
  if (y2 > kn && y2 < 50.0) { let e = y2 - kn; col *= (kn + e / (1.0 + e / kn)) / y2; }
  return col;
}
`;

export const DRAW =
  BODY +
  /* wgsl */ `
@group(0) @binding(8) var depthT: texture_2d<f32>;
@group(0) @binding(9) var oSky: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn sky(@builtin(global_invocation_id) gid: vec3u) {
  let dim = textureDimensions(oSky); if (gid.x >= dim.x || gid.y >= dim.y) { return; }
  if (textureLoad(depthT, vec2i(gid.xy), 0).x < 1e8 && u.tone.w < 0.5) { return; }
  let fc = vec2f(gid.xy) + 0.5;
  let ndc = vec2f(fc.x / u.res.x * 2.0 - 1.0, 1.0 - fc.y / u.res.y * 2.0) - u.res.zw;
  let d = normalize(u.fwd.xyz + u.right.xyz * ndc.x * u.right.w + u.up.xyz * ndc.y * u.up.w);
  let kk = 2.0 * u.up.w / u.res.y * dot(d, u.fwd.xyz);
  let dx = (u.right.xyz - d * dot(d, u.right.xyz)) * kk; let dy = (u.up.xyz - d * dot(d, u.up.xyz)) * kk;
  textureStore(oSky, gid.xy, vec4f(min(max(earth(d, dx, dy, false) * u.bz.w, vec3f(0)), vec3f(4000)), 0.0));
}`;

export const ENV =
  BODY +
  CUBE +
  /* wgsl */ `
@group(0) @binding(8) var oC: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn env(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(oC).x; if (g.x >= n || g.y >= n) { return; }
  let uv = (vec2f(g.xy) + 0.5) / f32(n); let e = 1.0 / f32(n);
  let d = cubeDir(g.z, uv); let dx = cubeDir(g.z, uv + vec2f(e, 0)) - d; let dy = cubeDir(g.z, uv + vec2f(0, e)) - d;
  textureStore(oC, g.xy, g.z, vec4f(min(max(earth(d, dx, dy, true), vec3f(0)) * u.misc.x, vec3f(8.0)), 1));
}`;

//
//
export const PROBE =
  BODY +
  /* wgsl */ `
@group(0) @binding(8) var<storage, read_write> CAL: vec4f;
var<workgroup> acc: array<f32, 64>;
@compute @workgroup_size(8, 8) fn probe(@builtin(local_invocation_index) li: u32) {
  var sum = 0.0;
  for (var k = 0u; k < 8u; k++) {
    let i = f32(li * 8u + k); let r = (i + 0.5) / 512.0; let ph = i * 2.399963; let s = sqrt(r);
    let d = vec3f(s * cos(ph), -sqrt(1.0 - r), s * sin(ph));
    let t1 = normalize(cross(d, vec3f(0.3, 0.1, 0.9))); let t2 = cross(d, t1);
    sum += lum(earth(toW(d), toW(t1) * 0.03, toW(t2) * 0.03, true));
  }
  acc[li] = sum / 8.0;
  workgroupBarrier();
  if (li == 0u) {
    var m = 0.0; for (var i = 0; i < 64; i++) { m += acc[i]; } m /= 64.0;
    let c = CAL; let goal = u.anchor.z;
    var slope = 0.12;
    if (abs(c.x - c.z) > 0.02 && c.w > 0.0) { slope = clamp((m - c.w) / (c.x - c.z), 0.04, 0.5); }
    let nx = clamp(c.x + clamp((goal - m) / slope, -1.2, 1.2) * u.anchor.w, -2.5, 2.5);
    CAL = vec4f(nx, m, c.x, m);
  }
}`;

//
export const PROBE2 =
  BODY +
  /* wgsl */ `
@group(0) @binding(8) var<storage, read_write> CAL: vec4f;
var<workgroup> acc: array<vec3f, 64>;
@compute @workgroup_size(8, 8) fn probe2(@builtin(local_invocation_index) li: u32) {
  var sum = vec3f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let i = f32(li * 8u + k); let r = (i + 0.5) / 512.0; let ph = i * 2.399963; let s = sqrt(r);
    let d = vec3f(s * cos(ph), -sqrt(1.0 - r), s * sin(ph));
    let t1 = normalize(cross(d, vec3f(0.3, 0.1, 0.9))); let t2 = cross(d, t1);
    sum += earth(toW(d), toW(t1) * 0.03, toW(t2) * 0.03, true);
  }
  acc[li] = sum / 8.0;
  workgroupBarrier();
  if (li == 0u) {
    var m = vec3f(0.0); for (var i = 0; i < 64; i++) { m += acc[i]; } m /= 64.0;
    //                                                             
    let c = CAL; let ratio = m.b / max(m.r, 1e-5); let goal = u.anchor.z;
    var o = c;
    if (ratio < 1.15) { let e = clamp(1.15 - ratio, 0.0, 0.5); o.x = max(c.x - e * 0.06, -0.03); o.y = max(c.y * (1.0 - e * 0.3), 0.8); o.z = min(c.z * (1.0 + e * 0.8), 1.7); }
    let y = lum(m);
    if (y < goal) { o.z = min(o.z * clamp(goal / max(y, 1e-4), 1.0, 1.2), 1.7); }
    o.w = y;
    CAL = o;
  }
}`;
