import { FRACTAL, SOFT } from './fractal.js';
import { FARW, FARSURF, SYS_SLOTS } from './earth/far.js';
export const SLOTS = [
  'right',
  'up',
  'fwd',
  'res',
  'bx',
  'by',
  'bz',
  'sun',
  'sunT',
  'map',
  'cl',
  'cl2',
  'sea',
  'air',
  'air2',
  'misc',
  'misc2',
  'drift',
  'cl3',
  'tone',
  'cl4',
  'sea2',
  'limb',
  'limb2',
  'cl5',
  'cl6',
  'envk',
  'air3',
  'fr',
  'fr2',
  'fr3',
  'air4',
  'air5',
  'air6',
  'far0',
  'far1',
  'far2',
  'far3',
  'far4',
  'far5',
  ...SYS_SLOTS,
];

const HEAD = /* wgsl */ `
struct U { ${SLOTS.map((s) => s + ': vec4f').join(', ')} };
@group(0) @binding(0) var<uniform> u: U;
const PI = 3.14159265;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn sq(x: f32) -> f32 { return x * x; }
fn toE(d: vec3f) -> vec3f { return vec3f(dot(d, u.bx.xyz), dot(d, u.by.xyz), dot(d, u.bz.xyz)); }
fn hg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }

//                                                                                                 
const LUT_LO = 1.3; const LUT_HI = 0.06;
fn lutV(h: f32) -> f32 {
  if (h < 0.0) { return 0.6 * (1.0 - sqrt(clamp(-h / LUT_LO, 0.0, 1.0))); }
  return 0.6 + 0.4 * sqrt(clamp(h / LUT_HI, 0.0, 1.0));
}
fn lutH(v: f32) -> f32 {
  if (v < 0.6) { let t = 1.0 - v / 0.6; return -t * t * LUT_LO; }
  let t = (v - 0.6) / 0.4; return t * t * LUT_HI;
}
const BR = vec3f(5.802e-3, 13.558e-3, 33.1e-3);
const BO = vec3f(0.650e-3, 1.881e-3, 0.085e-3);
const BM = 3.996e-3;
const TOP = 90.0;
`;

export const ATMO =
  HEAD +
  /* wgsl */ `
@group(0) @binding(1) var oS: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var oT: texture_storage_2d<rgba16float, write>;
fn dens(h: f32) -> vec3f { return vec3f(exp(-h / 8.0), exp(-h / 1.2), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
fn ext(d: vec3f) -> vec3f { return BR * u.air.z * d.x + vec3f(BM * 1.11 * u.air.w) * d.y + BO * d.z; }
fn sph(o: vec3f, d: vec3f, r: f32) -> vec2f {
  let b = dot(o, d); let p = o - d * b; let q = r * r - dot(p, p);
  if (q < 0.0) { return vec2f(1e9, -1e9); }
  let s = sqrt(q); return vec2f(-b - s, -b + s);
}
//                             
fn sunT(p: vec3f, L: vec3f, R: f32) -> vec3f {
  let g = sph(p, L, R); if (g.y > 0.0 && g.x < g.y) { return vec3f(0); }
  let t1 = sph(p, L, R + TOP).y; var od = vec3f(0); let N = 10;
  for (var i = 0; i < N; i++) { let a = sq(f32(i) / f32(N)); let b = sq(f32(i + 1) / f32(N)); let q = p + L * (0.5 * (a + b) * t1);
    od += ext(dens(max(length(q) - R, 0.0))) * ((b - a) * t1); }
  return exp(-od);
}
@compute @workgroup_size(8, 8) fn atmo(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(oS); if (g.x >= dim.x || g.y >= dim.y) { return; }
  let R = u.by.w; let D = R + u.bx.w; let o = vec3f(0, D, 0);
  let uv = (vec2f(g.xy) + 0.5) / vec2f(dim);
  var h = lutH(uv.y);
  //                                                        
  if (uv.y < 0.6) { h = min(h, -2e-5); } else { h = max(h, 2e-5); }
  let el = h - u.sun.w; let az = uv.x * PI;
  let mu = clamp(u.sun.y, -1.0, 1.0); let L = vec3f(sqrt(max(1.0 - mu * mu, 0.0)), mu, 0);
  let d = vec3f(cos(el) * cos(az), sin(el), cos(el) * sin(az));
  let A = sph(o, d, R + TOP);
  if (A.y < 0.0) { textureStore(oS, g.xy, vec4f(0, 0, 0, 1)); textureStore(oT, g.xy, vec4f(1)); return; }
  var t0 = max(A.x, 0.0); var t1 = A.y;
  let G = sph(o, d, R); let hit = G.x < G.y && G.y > 0.0; if (hit) { t1 = G.x; }
  let cs = dot(d, L); let pr = 3.0 / (16.0 * PI) * (1.0 + cs * cs); let pm = hg(cs, 0.76);
  var T = vec3f(1); var S = vec3f(0); let N = 40;
  let tm = clamp(-dot(o, d), t0, t1);
  for (var i = 0; i < N; i++) {
    var a: f32; var b: f32;
    if (hit) { a = t1 - (t1 - t0) * sq(1.0 - f32(i) / f32(N)); b = t1 - (t1 - t0) * sq(1.0 - f32(i + 1) / f32(N)); }
    else { let x0 = f32(i) / f32(N) * 2.0 - 1.0; let x1 = f32(i + 1) / f32(N) * 2.0 - 1.0;
      a = tm + select(t1 - tm, tm - t0, x0 < 0.0) * x0 * abs(x0); b = tm + select(t1 - tm, tm - t0, x1 < 0.0) * x1 * abs(x1); }
    let dt = b - a; let p = o + d * (0.5 * (a + b)); let r = length(p); let dn = dens(max(r - R, 0.0));
    let e = ext(dn); let sr = BR * u.air.z * dn.x; let sm = vec3f(BM * u.air.w * dn.y);
    let ts = sunT(p, L, R);
    let m = dot(p / r, L);
    let ms = (sr + sm) * (u.air2.w * 0.08 * smoothstep(-0.15, 0.4, m)) * vec3f(0.75, 0.9, 1.15);
    let ins = (sr * pr + sm * pm) * ts + ms;
    let st = exp(-e * dt);
    S += T * (ins - ins * st) / max(e, vec3f(1e-7));
    T *= st;
  }
  textureStore(oS, g.xy, vec4f(S * PI, 1));
  textureStore(oT, g.xy, vec4f(T, 1));
}`;
export const EARTH =
  HEAD +
  /* wgsl */ `
@group(0) @binding(1) var lin: sampler;
@group(0) @binding(2) var rep: sampler;
@group(0) @binding(3) var wT: texture_2d<f32>;
@group(0) @binding(4) var dT: texture_2d<f32>;
@group(0) @binding(5) var aS: texture_2d<f32>;
@group(0) @binding(6) var aT: texture_2d<f32>;
@group(0) @binding(7) var nT: texture_2d<f32>;
` +
  FRACTAL +
  SOFT +
  /* wgsl */ `

fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn h3(p: vec3i) -> vec3f { let i = bitcast<vec3u>(p); let a = pcg(i.x ^ pcg(i.y ^ pcg(i.z))); let b = pcg(a); let c = pcg(b); return vec3f(f32(a), f32(b), f32(c)) * (1.0 / 4294967295.0); }

//                                                                  
fn hitR(d: vec3f, r: f32) -> f32 {
  let D = u.by.w + u.bx.w; let b = D * d.y;
  let c = (D - r) * (D + r); let q = b * b - c;
  if (q < 0.0 || b > 0.0) { return -1.0; }
  return c / (-b + sqrt(q));
}
//                                                                      
fn ground(n: vec3f) -> vec2f {
  let s = length(n.xz); let a = atan2(s, n.y);
  let g = n.xz * (a * u.by.w / max(s, 1e-6));
  return vec2f(g.x * u.drift.z - g.y * u.drift.w, g.x * u.drift.w + g.y * u.drift.z) + u.map.xy + u.drift.xy;
}
fn grot(v: vec2f) -> vec2f { return vec2f(v.x * u.drift.z - v.y * u.drift.w, v.x * u.drift.w + v.y * u.drift.z); }
const M1 = mat2x2f(0.8, 0.6, -0.6, 0.8);
const M2 = mat2x2f(0.28, -0.96, 0.96, 0.28);

struct Fp { x: vec2f, y: vec2f }
fn wS(g: vec2f, f: Fp) -> vec4f { let k = 1.0 / u.map.z; return textureSampleGrad(wT, rep, g * k + 0.5, f.x * k, f.y * k); }
fn dS(g: vec2f, k: f32, f: Fp) -> vec4f { return textureSampleGrad(dT, rep, g * k, f.x * k, f.y * k); }
fn dL(g: vec2f, k: f32, l: f32) -> vec4f { return textureSampleLevel(dT, rep, g * k, l); }

//                                                                                                            
//                                                                                                
fn shape(w: vec4f, m: vec4f, c: vec4f, f: vec4f, blur: f32) -> vec2f {
  let c0 = clamp(w.r + u.cl.x * smoothstep(0.0, 0.25, w.r), 0.0, 1.0);
  let envl = smoothstep(0.0, 0.3, c0) * (1.0 - 0.5 * smoothstep(0.75, 1.0, c0));
  let cover = clamp(c0 + (m.a - 0.5) * u.cl3.y * envl, 0.0, 1.0);
  let kind = smoothstep(0.2, 0.8, w.g);
  let mw = u.cl5.x; let fw = u.cl3.z;
  let nrm = inverseSqrt(1.0 + mw * mw + fw * fw) * 1.1;
  let cu = 0.5 + ((c.r - 0.5) + (m.r - 0.5) * mw + (f.r - 0.5) * fw) * nrm;
  let sc = 0.5 + ((c.g - 0.5) + (m.g - 0.5) * mw * 1.3 + (f.g - 0.5) * fw + (m.b - 0.5) * u.cl5.w) * nrm * 0.95;
  let v = mix(cu, sc, kind);
  let x = v - (1.0 - cover * 1.1);
  let soft = u.cl3.x * mix(1.0, 3.0, kind) + blur;
  let a = smoothstep(-soft, soft, x) * smoothstep(0.0, 0.05, c0);
  // thickness follows the elements themselves, so closed decks keep their structure
  let inner = clamp(0.5 + (v - 0.5) * 1.3 + (w.a - 0.3) * 0.6 * u.cl3.w, 0.0, 1.0);
  let rim = clamp(x / mix(0.3, 0.5, kind), 0.0, 1.0);
  let hgt = rim * mix(0.25, 1.0, inner);
  let edge = mix(u.cl5.y, u.cl5.y * 0.55, kind);
  let body = mix(1.0, 0.55 + 0.45 * smoothstep(0.1, 0.6, inner + 0.25 * (cover - 0.7)), u.cl6.y);
  return vec2f(a * mix(edge, 1.0, smoothstep(0.0, 0.8, rim)) * body, hgt * a);
}

fn sunTrans(mu: f32) -> vec3f {
  //                                                                            
  let z = degrees(acos(clamp(mu, -1.0, 1.0)));
  let am = 1.0 / (max(mu, 0.0) + 0.50572 * pow(max(96.07995 - min(z, 95.0), 0.5), -1.6364));
  let t = exp(-(BR * u.air.z * 8.0 * 0.75 + vec3f(BM * 1.2 * u.air.w)) * min(am, 38.0));
  //                                                                          
  let y = lum(t); return mix(vec3f(y), t, mix(1.0, u.cl4.x, smoothstep(0.05, 0.3, mu)));
}

fn atmoUV(d: vec3f, h: f32) -> vec2f {
  let a = d.xz; let b = u.sun.xz; let la = length(a); let lb = length(b);
  var c = 1.0; if (la > 1e-5 && lb > 1e-5) { c = dot(a, b) / (la * lb); }
  let x = acos(clamp(c, -1.0, 1.0)) / PI;
  var v = lutV(h);
  let px = 0.5 / f32(textureDimensions(aS).y);
  if (h < 0.0) { v = min(v, 0.6 - px * 1.5); } else { v = max(v, 0.6 + px * 1.5); }
  return vec2f(x, v);
}

fn stars(d: vec3f, pa: f32) -> vec3f {
  if (u.misc.x <= 0.0) { return vec3f(0); }
  let k = 180.0; let q = d * k; let c = vec3i(floor(q)); let r = h3(c);
  if (r.x < 0.93) { return vec3f(0); }
  let r2 = h3(c + vec3i(17, 31, 7));
  let s = normalize((vec3f(c) + 0.25 + 0.5 * r2) / k);
  let a = length(s - d) / max(pa, 1e-5);
  let m = pow(r.y, 6.0) * 0.05 + 0.002;
  return mix(vec3f(1.0, 0.85, 0.7), vec3f(0.75, 0.85, 1.0), r.z) * m * exp(-a * a * 1.5) * u.misc.x;
}

fn surface(d: vec3f, dx: vec3f, dy: vec3f, cheap: bool) -> vec3f {
  let R = u.by.w; let D = R + u.bx.w; let o = vec3f(0, D, 0); let L = u.sun.xyz;
  let hc = u.cl2.w;
  var t = hitR(d, R + hc); if (t < 0.0) { t = -dot(o, d); }
  let p = o + d * t; let n = normalize(p);
  let mu = dot(n, L); let mv = max(dot(n, -d), 0.02);
  let g = ground(n);
  //                        
  let kx = t / mv;
  let fx = (dx - n * dot(dx, n)) * t + (d - n * dot(d, n)) * (-dot(dx, n) * kx);
  let fy = (dy - n * dot(dy, n)) * t + (d - n * dot(d, n)) * (-dot(dy, n) * kx);
  var f: Fp; f.x = grot(fx.xz); f.y = grot(fy.xz);
  let fl = max(length(f.x), length(f.y)); let fs = max(min(length(f.x), length(f.y)), fl / 12.0);
  let w = wS(g, f);
  let kc = 1.0 / u.map.w; let km = kc / u.cl.y; let kf = kc * u.cl.z;
  let gm = M1 * g; var fm: Fp; fm.x = M1 * f.x; fm.y = M1 * f.y;
  let gf = M2 * g; var ff: Fp; ff.x = M2 * f.x; ff.y = M2 * f.y;
  var m = vec4f(0.5); var c = vec4f(0.5); var fn_ = vec4f(0.5);
  if (u.fr.x < 1.0) {
    m = dS(gm, km, fm); c = dS(g, kc, f);
    if (!cheap) { fn_ = dS(gf, kf, ff); }
  }
  let tex = f32(textureDimensions(dT).x);
  let lod = log2(max(fs * kc * tex, 1.0));
  let bl = u.cl6.x * clamp(lod / 8.0, 0.0, 1.0);
  var ww = w; if (cheap) { ww.r = clamp(w.r * u.envk.z + u.envk.x, 0.0, 1.0); }
  var cl = vec2f(0); if (u.fr.x < 1.0) { cl = shape(ww, m, c, fn_, bl); }
  var fc = 0.0; var frl = vec2f(0); var sc4 = vec4f(0);
  if (u.fr.x > 0.0) {
    //                                                      
    let wl = log2(max(u.cl6.z / u.map.z * f32(textureDimensions(wT).x), 1.0));
    var wb = textureSampleLevel(wT, rep, g / u.map.z + 0.5, wl).r;
    if (cheap) { wb = clamp(wb * u.envk.z + u.envk.x, 0.0, 1.0); }
    fc = clamp(wb * u.cl6.w + u.cl.x, 0.0, 1.0);
    if (u.fr2.x > 0.5) { sc4 = softCloud(g, f.x, f.y, fc, cheap); frl = sc4.xy; } else { frl = fractal(g, f.x, f.y, fc, cheap); }
    cl = mix(cl, frl, u.fr.x);
  }

  let day = smoothstep(-0.08, 0.12, mu);
  let st = sunTrans(mu) * day;
  let E = max(mu, 0.0);
  //                                                                            
  let Ec = mix(E, sqrt(E) * 0.75, 0.45) ;
  let amb = vec3f(0.55, 0.72, 1.0) * u.misc2.y * smoothstep(-0.1, 0.5, mu);

  //                                    
  let lt = L - n * mu; let ll = max(length(lt), 1e-4);
  let sd = grot(normalize(lt.xz + vec2f(1e-6, 0)));
  let slope = clamp(E / ll, 0.12, 3.0);

  //                                                           
  var shade = 1.0; var cast_ = 0.0; var cav = 1.0;
  let thick = u.cl2.x * (0.6 + 2.2 * w.a * u.cl3.w + 0.6 * w.r);
  let mean = vec4f(0.5);
  let lm = max(lod - log2(u.cl.y), 0.0);
  if (cl.x > 0.01 && u.fr.x > 0.5 && u.fr2.x > 0.5) {
    shade = 0.92;
    if (!cheap) {
      //                                                                   
      let H = u.fr3.w; let d1 = max(3.0, fs * 2.0); let d2 = d1 * 3.0; let d3 = d1 * 8.0;
      let h0 = softCloud(g, f.x * 1.5, f.y * 1.5, fc, true).y;
      let h1 = softCloud(g + sd * d1, f.x * 1.5, f.y * 1.5, fc, true).y;
      let h2 = softCloud(g + sd * d2, f.x * 3.0, f.y * 3.0, fc, true).y;
      let h3 = softCloud(g + sd * d3, f.x * 6.0, f.y * 6.0, fc, true).y;
      let occ = max(max((h1 - h0) * H / d1, (h2 - h0) * H / d2), (h3 - h0) * H / d3 * 0.8);
      shade = clamp(1.0 - occ / min(slope, 1.2) * u.fr3.z, 0.5, 1.25) * (0.88 + 0.2 * saturate(cl.y * 1.6));
    }
  } else if (cl.x > 0.01 && u.fr.x > 0.5) {
    if (!cheap) {
      let s1 = max(6.0, fs * 3.0); let s2 = max(2.0, fs * 1.5);
      let c1 = fractal(g, f.x * 2.0, f.y * 2.0, fc, true); let c2 = fractal(g + sd * s1, f.x * 2.0, f.y * 2.0, fc, true);
      let c3 = fractal(g + sd * s2, f.x * 1.5, f.y * 1.5, fc, true);
      let k = u.cl2.x * (0.8 + 0.6 * w.a) / (0.6 + 0.4 * slope);
      shade = clamp(1.0 + ((c1.x - c2.x) * 1.4 + (c1.y - c3.y) * 1.6) * k, 0.55, 1.35);
    }
    cav = mix(1.0, 0.7 + 0.3 * smoothstep(0.0, 0.8, cl.y), u.cl4.z);
  } else if (cl.x > 0.01) {
    let s1 = max(0.8, fs * 1.5); let s2 = max(3.0, fs * 4.0); let s3 = max(12.0, fs * 10.0);
    let g1 = g + sd * s1; let g2 = g + sd * s2; let g3 = g + sd * s3;
    var f1 = mean; if (!cheap) { f1 = dL(M2 * g1, kf, lod + log2(u.cl.z) + 0.5); }
    let c1 = shape(ww, m, dL(g1, kc, lod + 0.3), f1, bl);
    let c2 = shape(ww, dL(M1 * g2, km, lm + 0.5), dL(g2, kc, lod + 1.5), mean, bl);
    let c3 = shape(ww, dL(M1 * g3, km, lm + 1.5), dL(g3, kc, lod + 3.0), mean, bl);
    let k = thick / (0.35 + slope);
    let r1 = (cl.y - c1.y) / s1 * k; let r2 = (cl.y - c2.y) / s2 * k * 1.5; let r3 = (cl.y - c3.y) / s3 * k * 3.0;
    let sl = r1 * 0.9 + r2 * 1.0 + r3 * 0.8;
    shade = clamp(1.0 + sl * 1.6, 0.4, 1.5);
    let occ = max(c2.y - cl.y - 0.05, 0.0) + max(c3.y - cl.y - 0.1, 0.0) * 0.7;
    shade *= 1.0 - u.cl4.y * clamp(occ * 2.5, 0.0, 1.0);
    cav = mix(1.0, 0.6 + 0.4 * smoothstep(0.0, 0.8, cl.y), u.cl4.z);
  }
  if (cl.x < 0.99 && (ww.r > 0.01 || u.fr.x > 0.5)) {
    if (!cheap && u.fr.x > 0.5) {
      if (u.fr2.x > 0.5) { cast_ = softCloud(g + sd * clamp(6.0 / slope, 3.0, 25.0), f.x * 2.0, f.y * 2.0, fc, true).x * u.cl2.y; }
      else { cast_ = fractal(g + sd * min(hc * 2.5 / slope, 14.0), f.x * 2.0, f.y * 2.0, fc, true).x * u.cl2.y; }
    } else if (!cheap) {
      let off = min(hc * 1.3 / slope, 12.0); let g4 = g + sd * off;
      let c4 = shape(ww, dL(M1 * g4, km, lm + 0.7), dL(g4, kc, lod + 1.0), mean, bl);
      cast_ = c4.x * u.cl2.y;
    } else { cast_ = ww.r * u.cl2.y; }
  }
  let cs = dot(d, L);
  let tau = (0.3 + cl.y * 1.3 + w.a * u.cl3.w * 0.5 + w.r * 0.2) * u.cl.w;
  var alb = u.misc2.x * (tau * 2.0) / (1.0 + tau * 2.0) * 1.25;
  alb *= 1.0 + u.cl5.z * ((m.b - 0.5) * 0.5 + (m.a - 0.5) * 0.4);
  alb = mix(alb, u.misc2.x * (0.85 + 0.2 * cl.y + 0.1 * w.a), u.fr.x * 0.7);
  let fwdS = 1.0 + u.misc2.z * hg(cs, 0.6) * 4.0 * (1.0 - cl.y * 0.7);
  var cloud = (st * Ec * shade * fwdS + amb * (0.6 + 0.4 * cl.y)) * min(alb, 1.05) * cav * vec3f(0.98, 1.0, 1.03);
  if (u.fr2.x > 0.5) { cloud = (st * Ec * shade * mix(1.0, fwdS, 0.5) + amb * 1.2) * u.misc2.x * (u.fr3.x + u.fr3.y * sc4.z) * mix(vec3f(0.98, 1.0, 1.03), vec3f(0.9, 0.98, 1.12), u.air6.w * (1.2 - 0.8 * sc4.z)); }

  //      
  let H = normalize(L - d); let nh = max(dot(n, H), 0.0); let vh = max(dot(-d, H), 0.0);
  let wind = 0.75 + 0.5 * m.a;
  let s2g = u.misc.y * wind; let c2n = max(nh * nh, 0.05);
  let beck = exp(-(1.0 - c2n) / (c2n * s2g)) / (PI * s2g * c2n * c2n);
  let F = 0.02 + 0.98 * pow(1.0 - vh, 5.0);
  let glint = min(beck * F / (4.0 * max(mv, 0.08)), 6.0) * u.sea.w * smoothstep(0.0, 0.1, mu);
  let Fv = 0.02 + 0.98 * pow(1.0 - mv, 5.0);
  let wv = textureSampleLevel(wT, rep, (M1 * g) / (u.map.z * 0.7) + 0.31, 5.0);
  let water = mix(u.sea.rgb, u.sea2.rgb, smoothstep(0.2, 0.8, wv.g + wv.b) * u.sea2.w) * (0.85 + 0.3 * wv.r);
  let body = water * (st * E * (1.0 - cast_ * 0.85) + amb * (1.0 - cast_ * 0.4));
  let refl = vec3f(0.35, 0.55, 1.0) * min(Fv, 0.5) * u.misc2.w * (0.15 + E) * day;
  let sea = body + refl + st * glint * (1.0 - cast_);

  var col = mix(sea, cloud, cl.x);
  if (sc4.w > 0.0) { col = mix(col, (st * Ec + amb) * u.misc2.x * 0.95, sc4.w); }

  //                                  
  if (u.cl2.z > 0.0) {
    let th = hitR(d, R + 9.0);
    if (th > 0.0) {
      let gh = ground(normalize(o + d * th));
      let wh = textureSampleGrad(wT, rep, gh / u.map.z + 0.5, f.x / u.map.z, f.y / u.map.z).b;
      if (wh > 0.01) {
        let ci = dS(gh, kc * 0.3, f).b;
        let ci2 = dS(gh + 37.0, kc * 0.9, f).b;
        let a = smoothstep(0.1, 1.1, wh * 1.3 + (ci - 0.5) * 0.8 + (ci2 - 0.5) * 0.35) * smoothstep(0.0, 0.2, wh) * u.cl2.z;
        let cc = (st * Ec * (1.0 + u.misc2.z * hg(cs, 0.7) * 3.0) + amb) * 0.85;
        col = mix(col, cc, a * 0.7);
      }
    }
  }
  return col + vec3f(u.tone.w);
}

fn limbCol(d: vec3f, km: f32) -> vec3f {
  let R = u.by.w; let D = R + u.bx.w; let o = vec3f(0, D, 0);
  let pc = normalize(o - d * min(dot(o, d), 0.0));
  let mu = dot(pc, u.sun.xyz);
  let lit = smoothstep(-0.2, 0.35, mu) * (0.55 + 0.45 * clamp(mu * 1.5, 0.0, 1.0));
  let cs = max(dot(d, u.sun.xyz), 0.0);
  var c = mix(mix(u.limb2.rgb, vec3f(1), 0.45), u.limb2.rgb * vec3f(0.6, 0.8, 1.2), smoothstep(0.0, 18.0, km));
  if (u.air4.x > 0.5) {
    //                                                                    
    let z = km / max(u.limb.y, 1e-3);
    c = mix(mix(u.limb2.rgb, vec3f(1), u.air5.w), u.limb2.rgb, smoothstep(0.0, 1.2, z));
    c = mix(c, u.air6.rgb, smoothstep(1.0, 4.0, z));
  }
  let warm = mix(vec3f(1.0, 0.6, 0.4), vec3f(1), smoothstep(-0.05, 0.2, mu));
  return c * warm * lit * u.limb.z * (1.0 + 1.5 * pow(cs, 12.0));
}
fn earth(dw: vec3f, dxw: vec3f, dyw: vec3f, cheap: bool) -> vec3f {
  let d = toE(dw); let dx = toE(dxw); let dy = toE(dyw);
  let pa = max(length(dx), 1e-5);
  let R = u.by.w; let D = R + u.bx.w; let o_ = vec3f(0, D, 0);
  let h = asin(clamp(d.y, -1.0, 1.0)) + u.sun.w;
  let cov = 1.0 - smoothstep(-pa * 0.75, pa * 0.75, h);
  var col = vec3f(0);
  let top = asin(min((R + TOP) / D, 1.0)) - asin(R / D);
  if (cov > 0.0) {
    var dd = d;
    if (h > -1e-4) { let hz = normalize(vec3f(d.x, 0, d.z) + vec3f(1e-7, 0, 0)); let e = -u.sun.w - 1e-4; dd = hz * cos(e) + vec3f(0, sin(e), 0); }
    let uv = atmoUV(dd, min(h, -1e-5));
    let S = textureSampleLevel(aS, lin, uv, 0.0).rgb; let T = textureSampleLevel(aT, lin, uv, 0.0).rgb;
    let s = surface(dd, dx, dy, cheap);
    let k = u.air.x * mix(1.0, u.air3.x, smoothstep(0.0, u.air3.y, -h));
    var hz = S * u.air2.rgb * k; hz = mix(hz, vec3f(lum(hz)), u.limb2.w);
    var Tk = mix(vec3f(1), T, min(k * u.air3.z, 1.0)); Tk = mix(Tk, vec3f(lum(Tk)), u.limb2.w);
    col = s * Tk + hz;
    if (u.air4.x > 0.5) {
      //                                                                       
      let lit = smoothstep(-0.2, 0.35, dot(normalize(o_ + d * max(hitR(dd, R), 0.0)), u.sun.xyz));
      let v = u.air4.y * exp(min(h, 0.0) / u.air4.z);
      col = mix(col, u.air5.rgb * (0.35 + 0.65 * lit) * u.limb.z, v);
    }
    //                                     
    let inner = exp(min(h, 0.0) / max(u.limb.w, 1e-4));
    col = mix(col, limbCol(d, 0.0) * 0.9 + col * 0.35, inner * u.limb.x);
    col *= cov;
  }
  if (cov < 1.0) {
    var sk = vec3f(0); var T = vec3f(1);
    if (u.air4.x > 0.5) {
      let tl = sqrt(D * D - R * R); let km = max(h, 0.0) * tl; let H = max(u.limb.y, pa * tl * 1.2);
      let z = km / H;
      sk = limbCol(d, z * u.limb.y) * (exp(-z) * 0.9 + u.air4.w * exp(-z / 3.0));
      if (h < min(top, LUT_HI)) { T = textureSampleLevel(aT, lin, atmoUV(d, max(h, 1e-5)), 0.0).rgb; }
    } else if (h < min(top, LUT_HI)) {
      let uv = atmoUV(d, max(h, 1e-5));
      sk = textureSampleLevel(aS, lin, uv, 0.0).rgb * u.air2.rgb * u.air.y * (1.0 - smoothstep(LUT_HI * 0.6, LUT_HI, h));
      let tl = sqrt(D * D - R * R); let km = max(h, 0.0) * tl;
      let shaped = limbCol(d, km) * exp(-km / max(u.limb.y, pa * tl * 1.2)) ;
      sk = mix(sk, shaped + sk * 0.15, u.limb.x);
      T = textureSampleLevel(aT, lin, uv, 0.0).rgb;
    }
    if (!cheap) {
      sk += stars(dw, pa) * T;
      if (u.sunT.w > 0.0) {
        let a = length(d - u.sunT.xyz);
        let disc = 1.0 - smoothstep(0.0047 - pa, 0.0047 + pa, a);
        sk += T * vec3f(1.0, 0.97, 0.92) * (disc * 400.0 + 0.6 * exp(-a / 0.012) + 0.04 * exp(-a / 0.06)) * u.sunT.w;
      }
    }
    col += sk * (1.0 - cov);
  }
  col *= u.misc.z;
  let y = lum(col);
  col = max(y + (col - y) * u.tone.x, vec3f(0));
  if (u.tone.y != 1.0) { col *= pow(max(y, 1e-4) / 0.18, u.tone.y - 1.0); }
  let kn = u.tone.z; let y2 = lum(col);
  if (y2 > kn && y2 < 50.0) { let e = y2 - kn; col *= (kn + e / (1.0 + e / kn)) / y2; }
  return col;
}
`;
const MAINB = /* wgsl */ `
@group(0) @binding(8) var depthT: texture_2d<f32>;
@group(0) @binding(9) var oSky: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn sky(@builtin(global_invocation_id) gid: vec3u) {
  let dim = textureDimensions(oSky); if (gid.x >= dim.x || gid.y >= dim.y) { return; }
  if (textureLoad(depthT, vec2i(gid.xy), 0).x < 1e8 && u.misc.w < 0.5) { return; }
  let fc = vec2f(gid.xy) + 0.5;
  let ndc = vec2f(fc.x / u.res.x * 2.0 - 1.0, 1.0 - fc.y / u.res.y * 2.0) - u.res.zw;
  let d = normalize(u.fwd.xyz + u.right.xyz * ndc.x * u.right.w + u.up.xyz * ndc.y * u.up.w);
  let kk = 2.0 * u.up.w / u.res.y * dot(d, u.fwd.xyz);
  let dx = (u.right.xyz - d * dot(d, u.right.xyz)) * kk; let dy = (u.up.xyz - d * dot(d, u.up.xyz)) * kk;
  textureStore(oSky, gid.xy, vec4f(min(max(earth(d, dx, dy, false) * u.bz.w, vec3f(0)), vec3f(4000)), 0.0));
}`;
export const CUBE = /* wgsl */ `
fn cubeDir(f: u32, uv: vec2f) -> vec3f {
  let a = uv * 2.0 - 1.0;
  switch f {
    case 0u: { return normalize(vec3f(1, -a.y, -a.x)); }
    case 1u: { return normalize(vec3f(-1, -a.y, a.x)); }
    case 2u: { return normalize(vec3f(a.x, 1, a.y)); }
    case 3u: { return normalize(vec3f(a.x, -1, -a.y)); }
    case 4u: { return normalize(vec3f(a.x, -a.y, 1)); }
    default: { return normalize(vec3f(-a.x, -a.y, -1)); }
  }
}`;
const BAKEB = /* wgsl */ `
@group(0) @binding(8) var oC: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn bake(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(oC).x; if (g.x >= n || g.y >= n) { return; }
  let uv = (vec2f(g.xy) + 0.5) / f32(n); let e = 1.0 / f32(n);
  let d = cubeDir(g.z, uv); let dx = cubeDir(g.z, uv + vec2f(e, 0)) - d; let dy = cubeDir(g.z, uv + vec2f(0, e)) - d;
  textureStore(oC, g.xy, g.z, vec4f(min(earth(d, dx, dy, true) * u.envk.y, vec3f(8.0)), 1));
}`;
export const MAIN = EARTH + MAINB,
  BAKE = EARTH + CUBE + BAKEB;

const cut = (s, a, b, mid) => {
  const i = s.indexOf(a),
    j = s.indexOf(b);
  return s.slice(0, i) + mid + s.slice(j);
};

const FAREARTH = cut(
  cut(cut(cut(EARTH, 'fn tap(', 'fn pcg(', ''), 'fn ground(', 'fn grot(', ''), 'struct Fp', 'fn sunTrans(', ''),
  'fn surface(',
  'fn limbCol(',
  FARW +
    FARSURF +
    'fn surface(d: vec3f, dx: vec3f, dy: vec3f, cheap: bool) -> vec3f { return farSurface(d, dx, dy, cheap); }\n',
);
export const MAIN_FAR = FAREARTH + MAINB;
export const BAKE_FAR =
  FAREARTH +
  CUBE +
  '@group(0) @binding(9) var<storage, read> lvl: vec4f;\n' +
  BAKEB.replace('* u.envk.y,', '* u.envk.y * lvl.x,');

export const FILTER =
  CUBE +
  /* wgsl */ `
@group(0) @binding(0) var src: texture_cube<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d_array<rgba16float, write>;
fn onb(n: vec3f) -> mat3x3f { let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a; return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n); }
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst).x; if (g.x >= n || g.y >= n) { return; }
  let uv = (vec2f(g.xy) + 0.5) / f32(n); let e = 0.5 / f32(n); var c = vec3f(0);
  for (var i = 0; i < 4; i++) { let o = vec2f(f32(i & 1) - 0.5, f32(i >> 1u) - 0.5) * e * 1.5; c += textureSampleLevel(src, smp, cubeDir(g.z, uv + o), 0.0).rgb; }
  textureStore(dst, g.xy, g.z, vec4f(c * 0.25, 1));
}
@compute @workgroup_size(8, 8) fn irr(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst).x; if (g.x >= n || g.y >= n) { return; }
  let N = cubeDir(g.z, (vec2f(g.xy) + 0.5) / f32(n)); let B = onb(N); var c = vec3f(0); let K = 256;
  let l = max(f32(textureNumLevels(src)) - 5.0, 0.0);
  for (var i = 0; i < K; i++) { let r = (f32(i) + 0.5) / f32(K); let ph = f32(i) * 2.399963; let s = sqrt(r);
    c += textureSampleLevel(src, smp, B * vec3f(s * cos(ph), s * sin(ph), sqrt(1.0 - r)), l).rgb; }
  textureStore(dst, g.xy, g.z, vec4f(c / f32(K), 1));
}`;
export const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn mip(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (g.x >= d.x || g.y >= d.y) { return; }
  let i = vec2i(g.xy) * 2;
  textureStore(dst, g.xy, 0.25 * (textureLoad(src, i, 0) + textureLoad(src, i + vec2i(1, 0), 0) + textureLoad(src, i + vec2i(0, 1), 0) + textureLoad(src, i + vec2i(1, 1), 0)));
}`;
