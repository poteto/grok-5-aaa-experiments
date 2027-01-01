//
import { NS, HDR, PROW, STRIDE, RAMP_MIN, RAMP_MAX, RAMP_N } from './melt_model.js';
import { hasHot, hotLook, hotGlowCode, hotRay, SPL } from './melt_hot.js';
import { splashCode, SPLASH_ROWS } from './melt_splash.js';
import { isIron, ironLook, ironRay, ironSplash } from './melt_iron.js';

export const COMMON = /* wgsl */ `
struct G {
  vp: mat4x4f,
  right: vec4f, up: vec4f,
  fwd: vec4f,     //                      
  res: vec4f,
  ir0: vec4f, ir1: vec4f, ir2: vec4f,
  sun: vec4f,     //         
  sunc: vec4f,    //                                 
};
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var depthT: texture_2d<f32>;
@group(0) @binding(2) var envT: texture_2d<f32>;
@group(0) @binding(3) var envS: sampler;
@group(0) @binding(4) var noiseT: texture_3d<f32>;
@group(0) @binding(5) var repS: sampler;
@group(0) @binding(6) var<storage, read> rampT: array<vec4f>;
@group(0) @binding(7) var<storage, read> D: array<vec4f>;
@group(0) @binding(8) var cellT: texture_3d<f32>;

const PI = 3.14159265;
fn rayAt(px: vec2f) -> vec3f {
  let n = vec3f(px.x * g.res.z * 2.0 - 1.0, 1.0 - px.y * g.res.w * 2.0, 1.0);
  let v = vec3f(dot(g.ir0.xyz, n), dot(g.ir1.xyz, n), dot(g.ir2.xyz, n));
  return normalize(g.right.xyz * v.x + g.up.xyz * v.y + g.fwd.xyz * v.z);
}
fn sceneZ(px: vec2f) -> f32 { return textureLoad(depthT, clamp(vec2i(px), vec2i(0), vec2i(textureDimensions(depthT)) - 1), 0).r; }
fn glow(T: f32) -> vec3f {
  let x = clamp((T - ${RAMP_MIN}.0) * ${((RAMP_N - 1) / (RAMP_MAX - RAMP_MIN)).toFixed(8)}, 0.0, ${(RAMP_N - 1.01).toFixed(2)});
  let i = u32(x);
  return mix(rampT[i].rgb, rampT[i + 1u].rgb, x - f32(i));
}
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn env(d: vec3f) -> vec3f {
  let uv = vec2f(atan2(d.x, -d.z + 1e-6) / (2.0 * PI) + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI);
  return clamp(textureSampleLevel(envT, envS, uv, 0.0).rgb, vec3f(0.0), vec3f(400.0));
}
fn nz(p: vec3f, l: f32) -> vec4f { return textureSampleLevel(noiseT, repS, p, l); }
fn cz(p: vec3f, l: f32) -> vec4f { return textureSampleLevel(cellT, repS, p, l); }
fn safe(c: vec3f) -> vec3f {
  let bad = (bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u);
  return clamp(select(c, vec3f(0.0), bad), vec3f(0.0), vec3f(4000.0));
}
fn nsafe(v: vec3f, fb: vec3f) -> vec3f { let l = dot(v, v); return select(fb, v * inverseSqrt(max(l, 1e-20)), l > 1e-16); }

struct SurfIn {
  q: vec3f,      //                                                         
  el: f32,       //                                   
  toW: mat3x3f,  //                       
  n: vec3f, v: vec3f,
  T: f32, crust: f32, strain: f32,
  fp: f32,       //                         
  clk: f32, agit: f32, gain: f32,
  limb: f32,     //                                       
};
struct Shaded { emit: vec3f, refl: vec3f, n: vec3f, rough: f32, alb: vec3f, metal: f32 };

//                                                    
fn keep(fp: f32, s: f32) -> f32 { return 1.0 - smoothstep(s * 0.18, s * 0.7, fp); }
fn lodOf(fp: f32, scale: f32) -> f32 { return log2(max(fp * scale * 128.0, 1.0)); }
//                                                 
fn sn(p: vec3f, l: f32) -> vec4f { return (nz(p, l) - 0.5) * 3.6; }

//                                                                                                   
// structure and the warm surroundings of a casting hall, so the gloss reads from any side.
fn src(R: vec3f, c: vec3f, ext: vec2f, w: f32) -> f32 {
  let k = dot(R, c); if (k < 0.1) { return 0.0; }
  let t = normalize(cross(vec3f(0.0, 1.0, 0.1), c));
  let q = vec2f(dot(R, t), dot(R, cross(c, t))) / k / ext;
  let e = 1.0 + w * 3.0;
  return exp(-dot(q, q) * (2.0 / e)) ;
}
fn mirror(R: vec3f, rough: f32, T: f32, amount: f32) -> vec3f {
  let U = g.sun.w;
  var e = env(R) * 0.5;
  e = e / (1.0 + lum(e) / (0.35 * U));
  // an arc of lit structure overhead all around, broken into bays, plus two warm bays
  let az = atan2(R.x, R.z + 1e-6);
  let bays = 0.35 + 0.65 * smoothstep(0.1, 0.7, sin(az * 5.0 + 0.7) * 0.8 + sin(az * 3.0) * 0.4);
  let el = R.y - 0.55 - 0.08 * sin(az * 2.0);
  let arc = exp(-el * el / (0.012 + rough * 0.05)) * bays;
  let k = src(R, vec3f(0.70, 0.30, 0.648), vec2f(0.25, 0.5), rough) + src(R, vec3f(-0.80, 0.20, -0.566), vec2f(0.25, 0.5), rough);
  let h = src(R, vec3f(-0.5, -0.5, 0.707), vec2f(0.7, 0.3), rough) + src(R, vec3f(0.5, -0.6, -0.624), vec2f(0.7, 0.3), rough);
  let amb = vec3f(1.0, 0.8, 0.6) * (arc * 0.8 + k * 0.9);
  let warm = glow(T + 250.0) * h * 0.35;
  let sd = max(dot(R, g.sun.xyz), 0.0);
  let glint = g.sunc.rgb * (pow(sd, mix(90.0, 25.0, saturate(rough * 2.5))) * 0.6);
  return e + (amb + warm) * U * amount + glint;
}
fn bend(n: vec3f, pert: vec3f) -> vec3f { return nsafe(n + pert - n * dot(pert, n), n); }
fn outR(rd: vec3f, n: vec3f, ng: vec3f) -> vec3f {
  let R = reflect(rd, n); let k = dot(R, ng);
  return nsafe(R + ng * max(0.05 - k, 0.0), ng);
}
`;

//
//
const SLAG = /* wgsl */ `
fn plateH(e: f32) -> f32 { return smoothstep(-0.03, 0.2, e); }
//                                                                                              
fn plateE(edge: f32, id: f32, local: f32, open: f32) -> f32 {
  let alive = saturate((local - id) * 6.0 + 0.5);
  return edge - mix(1.1, open, alive);
}
fn shadeMelt(s: SurfIn) -> Shaded {
  var o: Shaded;
  let sc = vec3f(0.4 / s.el, 0.4, 0.4);
  let p = s.q * sc;
  let a1 = keep(s.fp, 0.5); let a2 = keep(s.fp, 0.2); let a3 = keep(s.fp, 0.08);
  let l1 = lodOf(s.fp, 0.4);
  let n0 = sn(p * 0.5, max(l1 - 1.0, 0.0));
  let drift = vec3f(0.0, s.clk * 0.012, -s.clk * 0.009);
  let p1 = p + vec3f(n0.x, n0.y, 0.7 * n0.y - 0.7 * n0.x) * 0.03;
  let c1 = nz(p1, l1); let k1 = cz(p1, l1);
  let n1 = (c1 - 0.5) * 3.6;
  let p2 = p1 * 2.0 + vec3f(0.37, 0.11, 0.71) + vec3f(n1.y, n1.x, -n1.y) * 0.02;
  let c2 = nz(p2, l1 + 1.0); let k2 = cz(p2, l1 + 1.0);
  let n2 = (c2 - 0.5) * 3.6;
  let fine = sn(p * 5.0 + 0.21, l1 + 2.3);
  let life = (cz(p * 0.5 + drift + 0.53, max(l1 - 1.0, 0.0)).w - 0.5) * 3.6;
  let clus = life * 0.8 + n0.y * 0.6;
  let cov = saturate(s.crust);
  let on = smoothstep(0.0, 0.08, s.crust);
  let local = clamp(cov * 1.35 + clus * 0.16, -0.3, 1.4);
  let open = clamp(0.1 + 0.2 * (1.0 - cov) + 0.3 * (s.strain - 1.0) + 0.06 * n1.x, 0.06, 0.6);
  let rag = n2.x * 0.05 * a2 + fine.w * 0.04 * a3 + n1.w * 0.04;
  let e = plateE(c1.z, k1.x, local, open) + rag - (1.0 - on) * 1.5;
  let aa = clamp(s.fp * 3.0, 0.012, 0.5);
  //                                        
  let frag = plateE(k1.y, k1.z, (cov - 0.1) * 0.7 + clus * 0.2, 0.45) + rag;
  var plate = max(smoothstep(0.0, aa + 0.02, e), smoothstep(0.0, aa * 1.6 + 0.03, frag - (1.0 - on) * 1.5) * a2 * 0.9);
  let frac = (1.0 - smoothstep(0.0, 0.05 + aa * 2.0, k2.y + n2.y * 0.06)) * step(0.45, fract(k1.x * 7.31) + (s.strain - 1.0)) * a2 * smoothstep(-0.2, 0.6, n2.x);
  let th0 = smoothstep(0.0, 0.35, max(e, frag) + n2.y * 0.06) * (1.0 - 0.8 * frac);
  plate *= 1.0 - 0.9 * frac;
  let meanCov = saturate(cov * 1.3) * (1.0 - open * 1.2);
  let near = smoothstep(0.1, 0.9, a1);
  plate = mix(meanCov, plate, near);
  let th = mix(0.8, th0, near);
  var pert = vec3f(0.0);
  let hh = max(e, frag * 0.6);
  if (a2 > 0.01 && hh > -0.1 && hh < 0.4) {
    let eps = max(0.05, s.fp * 1.5);
    let ea = plateE(nz(p1 + g_tA * sc * eps, l1).z, k1.x, local, open) + rag;
    let eb = plateE(nz(p1 + g_tB * sc * eps, l1).z, k1.x, local, open) + rag;
    let h0 = plateH(e);
    let dh = vec2f(plateH(ea) - h0, plateH(eb) - h0) * (0.05 / eps);
    pert = -(g_wA * dh.x + g_wB * dh.y);
    pert /= 1.0 + length(pert);
  }
  pert = (pert + s.toW * (vec3f(n2.x, n2.y, fine.w) * 0.18 * plate + vec3f(n1.y, n1.x, -n1.x) * 0.14 * (1.0 - plate))) * a2;
  let n = bend(s.n, pert);
  let face = saturate(s.limb);
  let ndv = saturate(dot(n, s.v));
  let T0 = s.T + 320.0 * (pow(face, 0.7) - 0.7) * near;
  let seam = (1.0 - smoothstep(0.0, 0.25, -e));
  let Tl = T0 - clus * 80.0 + n0.x * 70.0 + n1.y * 100.0 + (n2.x * 60.0 + (k2.y - 0.46) * 80.0) * a2 + (fine.x * 30.0 + fine.w * 30.0) * a3 + seam * 40.0;
  let age = fract(k1.x * 3.77);
  let pores = smoothstep(0.8, 1.7, fine.w + n2.w * 0.9) * a3;
  let Ts = T0 - mix(240.0, 430.0 + 280.0 * age, th) - clus * 60.0 + n1.x * 70.0 + n2.y * 90.0 * a2 + fine.w * 80.0 * a3 + pores * 140.0;
  let E = mix(glow(T0 + 25.0) * (1.0 - 0.78 * meanCov), mix(glow(Tl), glow(Ts) * 0.9, plate), near) * s.gain;
  let R = outR(-s.v, n, s.n);
  let F = 0.5 + 0.45 * pow(1.0 - ndv, 5.0);
  let U = g.sun.w;
  let rl = mirror(R, 0.15, s.T, 0.6) * F * smoothstep(0.0, 0.3, dot(s.n, s.v)) * vec3f(1.0, 0.88, 0.76);
  let alb = vec3f(0.09, 0.075, 0.065) * clamp(0.9 + 0.4 * n2.x + 0.3 * fine.w, 0.4, 1.6);
  let tilt = saturate((1.0 - dot(n, s.n)) * 5.0);
  let dif = alb * (g.sunc.rgb * max(dot(n, g.sun.xyz), 0.0) / PI * 0.5 + env(n) + glow(s.T - 100.0) * U * s.gain * tilt * 1.5);
  o.emit = E * U;
  o.refl = mix(rl, dif, plate) * mix(0.25, 1.0, near);
  o.n = n; o.rough = mix(0.16, 0.75, plate); o.alb = mix(vec3f(0.55, 0.47, 0.4), alb, plate); o.metal = 1.0 - 0.85 * plate;
  return o;
}
`;

//
const STEEL = /* wgsl */ `
fn marble(p: vec3f, l: f32, w: vec4f) -> vec3f {
  let a = sn(p + vec3f(w.x, w.y, w.x * 0.6 - w.y * 0.6) * 0.05, l);
  let q = (p + vec3f(a.y, a.x, -a.y) * 0.035) * vec3f(1.25, 2.0, 2.0) + 0.31;
  let b = sn(q, l + 1.3);
  let c = (cz(p * vec3f(1.0, 1.5, 1.5) + vec3f(a.x, b.y, a.y) * 0.04 + 0.2, l).w - 0.5) * 3.6;
  //                             
  let x = (c + b.y * 0.4) * 1.6;
  let band = exp(-x * x) - 0.45;
  return vec3f(a.y * 0.7 + b.x * 0.55, band * 1.4, b.w);
}
fn panel(R: vec3f, c: vec3f, o: f32) -> f32 {
  let k = dot(R, c); if (k < 0.5) { return 0.0; }
  let t = normalize(cross(vec3f(0.1, 0.3, 1.0), c));
  let q = vec2f(dot(R, t), dot(R, cross(c, t))) / k;
  let bars = smoothstep(-0.2, 0.9, sin(q.x * 9.0 + o));
  return bars * (1.0 - smoothstep(0.3, 0.7, abs(q.x))) * (1.0 - smoothstep(0.15, 0.45, abs(q.y)));
}
fn shadeMelt(s: SurfIn) -> Shaded {
  var o: Shaded;
  let a1 = keep(s.fp, 0.7); let a2 = keep(s.fp, 0.25); let a3 = keep(s.fp, 0.1);
  let sc = vec3f(0.25 / s.el, 0.3, 0.3);
  let l = lodOf(s.fp, 0.3);
  let p = s.q * sc;
  let n0 = sn(p * 0.5 + vec3f(0.0, 0.0, s.clk * 0.008), max(l - 1.0, 0.0));
  //                                                                                                
  let fl = vec3f(n0.y, n0.x, n0.x * 0.6 - n0.y * 0.6) * 0.14;
  let cc = s.clk * 0.3;
  let ph0 = fract(cc); let ph1 = fract(cc + 0.5);
  let w0 = 1.0 - abs(2.0 * ph0 - 1.0);
  let m0 = marble(p - fl * (ph0 - 0.5) + vec3f(0.0, fract(floor(cc) * 0.3719), fract(floor(cc) * 0.713)), l, n0);
  let m1 = marble(p - fl * (ph1 - 0.5) + vec3f(0.5, fract(floor(cc + 0.5) * 0.6181 + 0.3), 0.4), l, n0);
  let m = (m0 * w0 + m1 * (1.0 - w0)) / sqrt(w0 * w0 + (1.0 - w0) * (1.0 - w0));
  let r1 = sn(s.q * 0.5 + vec3f(s.clk * 0.02, 0.2, s.clk * 0.03), l + 2.0);
  let r2 = sn(s.q * 0.25 + vec3f(-s.clk * 0.015, s.clk * 0.02, 0.6), l + 2.5);
  let film = smoothstep(1.1, 1.8, -m.x * 1.1 - n0.x * 0.5 + (s.crust - 0.12) * 4.0) * saturate(s.crust * 8.0) * a1;
  let pert = s.toW * (vec3f(r2.x, r2.y, (r2.x - r2.y) * 0.7) * 0.2 + vec3f(r1.y, -r1.x, r1.x) * 0.04 * a2) * (0.6 + 0.3 * s.agit) * a1;
  let n = bend(s.n, pert);
  let ndv = saturate(dot(n, s.v));
  let face = saturate(mix(s.limb, dot(n, s.v), 0.35));
  let T0 = s.T + 440.0 * (pow(face, 0.8) - 0.62) * a1;
  let T = T0 + n0.x * 60.0 + (clamp(m.x, -1.6, 1.6) * 130.0 + m.y * 60.0) * a1 + m.z * 35.0 * a3;
  //                                                                        
  var E = glow(T + 35.0 * (1.0 - a1)) * mix(0.88, mix(0.42, 0.8, smoothstep(0.05, 0.75, ndv)), a1);
  E = mix(E, glow(T - 420.0), film * 0.8) * s.gain;
  let R = outR(-s.v, n, s.n);
  let F = 0.65 + 0.33 * pow(1.0 - ndv, 3.0);
  // crisp mirrored bays of lit structure in three directions, so some gloss shows from any side
  let bay = max(max(panel(R, vec3f(0.8, 0.6, 0.0), 1.3), panel(R, vec3f(-0.48, 0.36, 0.8), 0.4)), panel(R, vec3f(-0.4, -0.3, -0.866), 2.2));
  let rl = (mirror(R, 0.06, s.T + 100.0, mix(1.2, 0.9, saturate(s.el - 1.0))) + vec3f(0.95, 0.9, 0.88) * bay * g.sun.w * mix(1.3, 0.6, saturate(s.el - 1.0))) * F * smoothstep(0.0, 0.25, dot(s.n, s.v)) * vec3f(1.0, 0.92, 0.84);
  o.emit = E * g.sun.w;
  o.refl = rl * (1.0 - 0.7 * film) * mix(0.25, 1.0, a1);
  o.n = n; o.rough = mix(0.12, 0.5, film) + (1.0 - a1) * 0.2; o.alb = mix(vec3f(0.62, 0.58, 0.54), vec3f(0.12, 0.1, 0.09), film); o.metal = 1.0 - 0.8 * film;
  return o;
}
`;

//
const CHURN = /* wgsl */ `
fn shadeMelt(s: SurfIn) -> Shaded {
  var o: Shaded;
  let a1 = keep(s.fp, 0.55); let a2 = keep(s.fp, 0.2) * mix(1.0, 0.6, saturate((s.strain - 1.0) * 4.0)); let a3 = keep(s.fp, 0.08);
  let p = s.q * vec3f(0.2, 0.38, 0.38);
  let l = lodOf(s.fp, 0.45);
  let dr = vec3f(0.0, s.clk * 0.014, s.clk * 0.01);
  let n0 = sn(p * 0.5 + dr, max(l - 1.0, 0.0));
  //                                                                           
  let ch = vec3f(0.0, sin(p.z * 8.0 - s.clk * 0.6 + 1.0), sin(p.x * 6.2831853 * 1.5 + s.clk * 0.55));
  let p1 = p + vec3f(n0.x, n0.y, n0.y * 0.6 - n0.x * 0.6) * 0.05 + vec3f(0.0, ch.yz) * 0.012;
  let q1 = nz(p1 * 1.0 + dr.xzy * 0.5, l);
  let k1 = cz(p1 * 1.0 + dr.xzy * 0.5, l);
  let n1 = (q1 - 0.5) * 3.6;
  let p2 = p1 + vec3f(n1.y, n1.x, -n1.x * 0.8) * 0.015;
  let k2 = cz(p2 * 2.0 + 0.4 - dr, l + 1.5);
  let n2 = sn(p2 * 2.5 + 0.4, l + 1.3);
  let fine = sn(p2 * 5.0 + 0.13, l + 2.3);
  let cell = q1.z;
  let cell2 = k2.y;
  let broad = n0.y * 0.8 + (k1.w - 0.5) * 1.5;
  let face = saturate(s.limb);
  let T0 = s.T + 300.0 * (pow(face, 0.7) - 0.7) * a1;
  let pulse = (k1.x - 0.5) + 0.3 * sin(s.clk * 0.8 + k1.x * 40.0);
  let T = T0 + broad * 90.0 + (n1.x * 50.0 + (cell - 0.46) * 320.0 + pulse * 70.0 * smoothstep(0.2, 0.6, cell)) * a1 + ((cell2 - 0.46) * 110.0 + n2.y * 40.0) * a2 + fine.w * 40.0 * a3;
  //                                                                         
  let cov = saturate(s.crust / (0.5 + 0.5 * s.strain));
  let reg = saturate(cov * 1.5 - broad * 0.32 - n1.x * 0.22);
  let lane = q1.z + n2.x * 0.1 * a2 + fine.x * 0.04 * a3;
  let wdt = 0.06 + s.fp * 4.0 + 0.03 * saturate(s.el - 1.0) + 0.12 * saturate((s.strain - 1.1) * 5.0) * (1.0 - saturate(s.el - 1.0));
  let lw = reg * 0.5 - 0.08;
  let ox1 = (1.0 - smoothstep(lw - wdt, lw + wdt, lane)) * smoothstep(0.02, 0.15, reg);
  let depth = saturate((lw - lane) / 0.35);
  let lw2 = reg * 0.36 - 0.05;
  let ox2 = (1.0 - smoothstep(lw2 - wdt * 2.0, lw2 + wdt * 2.0, k2.y + n2.w * 0.1)) * a2 * 0.6 * smoothstep(0.0, 0.1, lw2);
  let ox = max(ox1, ox2) * smoothstep(0.0, 0.1, s.crust);
  let near = smoothstep(0.1, 0.9, a1);
  let Tox = mix(T, T0 + broad * 80.0 - 230.0 - 300.0 * depth, ox) + fine.w * 50.0 * a3;
  let E = mix(glow(T0 + 45.0) * (1.0 - 0.5 * cov), glow(Tox), near) * s.gain;
  let pert = s.toW * (vec3f(n1.x, n1.y, n0.x) * 0.15 + vec3f(n2.y, n2.x, -n2.y) * 0.06 * a2) * a1;
  let n = bend(s.n, pert);
  let ndv = saturate(dot(n, s.v));
  let R = outR(-s.v, n, s.n);
  let F = 0.55 + 0.4 * pow(1.0 - ndv, 5.0);
  let rl = mirror(R, 0.1, s.T, 0.9) * F * smoothstep(0.0, 0.3, dot(s.n, s.v)) * vec3f(1.0, 0.88, 0.76);
  let om = mix(cov * 0.4, ox, near);
  o.emit = E * g.sun.w;
  o.refl = rl * (1.0 - 0.8 * om) * mix(0.25, 1.0, near);
  o.n = n; o.rough = mix(0.14, 0.65, om); o.alb = mix(vec3f(0.55, 0.5, 0.45), vec3f(0.08, 0.065, 0.055), om); o.metal = 1.0 - 0.9 * om;
  return o;
}
`;

//
//
const FLOWLOOK = (P) => /* wgsl */ `
var<private> g_pert: vec2f; var<private> g_dir: vec3f; var<private> g_loc: vec3f; var<private> g_off: vec3f;
// c: direction in material space from the body's centre
fn bodyFlow(c: vec3f, m: vec3f, o: vec3f) { g_dir = nsafe(c, vec3f(0.0, 1.0, 0.0)); g_loc = m; g_off = o; }
//                                                                          
fn edgeF(x: f32, at: f32, g: f32) -> f32 { return smoothstep(at - g, at + g, x); }
//                                                                                                  
fn fibre(x: f32, w: f32, g: f32) -> f32 {
  let ww = max(w, g * 0.8);
  return (1.0 - smoothstep(ww - g, ww + g, abs(x))) * clamp(w / ww, 0.0, 1.0);
}

//                                                                            
fn skin(q: vec3f, along: f32, cr: f32, s: SurfIn, a1: f32, a2: f32) -> vec4f {
  let p = q * vec3f(along, cr, cr);
  let l = lodOf(s.fp, cr * 0.7);
  //                                                                   
  let g = clamp(s.fp * cr * 18.0, 0.03, 2.0);
  let a3 = keep(s.fp, 0.07);
  let b0 = sn(vec3f(p.x * 0.5, p.yz * 0.45 + vec2f(s.clk * 0.006, 0.13)), max(l - 1.0, 0.0));
  let pw = p + vec3f(0.0, b0.y, b0.x) * ${P.warp};
  g_pert = vec2f(b0.x, b0.w * 0.3 - b0.y * 0.6) * 1.2;
  //                                                                          
  let m1 = sn(pw + vec3f(0.21, s.clk * 0.016, 0.4), l);
  let m2 = sn(vec3f(pw.x * 1.5, pw.yz * 2.2) + vec3f(0.61, 0.2, -s.clk * 0.028), l + 1.1);
  let f3 = sn(vec3f(pw.x * 0.75, pw.yz * 4.5) + vec3f(0.37, 0.71 + s.clk * 0.03, 0.05), l + 2.1);
  let gf = g * 4.5;
  let fib = ((edgeF(f3.y, 0.2, gf) - edgeF(-f3.y, 0.5, gf) + 0.1) * 0.8 + 0.35 * clamp(f3.y, -2.0, 2.0) + 1.3 * (fibre(f3.x - 0.3, 0.2, gf) - fibre(f3.x + 0.6, 0.2, gf)) * smoothstep(-0.5, 0.5, m1.x - f3.y * 0.5)) * a3;
  let g2 = g * 2.2;
  var dT = b0.x * ${P.tBroad} * (0.5 + 0.5 * a1);
  let g1 = g * 1.2;
  dT += (0.5 * clamp(m1.y, -2.0, 2.0) + 0.7 * (edgeF(m1.y, 0.2, g1 * 1.5) - edgeF(-m1.y, 0.6, g1 * 1.5))) * ${P.t1};
  dT += (0.5 * clamp(m2.y, -2.0, 2.0) + 0.7 * (edgeF(m2.y, 0.3, g2) - edgeF(-m2.y, 0.5, g2))) * ${P.t2} * a2 + fib * ${P.t3};
  let gate = smoothstep(-0.6 + ${P.g0}, 0.5 + ${P.g0}, b0.y + 0.5 * m1.y);
  let cool = fibre(m1.x - ${P.c0} + f3.x * 0.08 * a3 + m2.x * 0.12 * a2, ${P.cw} * gate, g1 * 1.3) * min(gate * 2.0, 1.0);
  let gate2 = smoothstep(-0.3, 0.7, m1.x * 0.6 - b0.x * 0.7 + m2.y * 0.4);
  let cool2 = fibre(m2.x + 0.4, ${P.cw} * 1.3 * gate2, g2 * 1.3) * min(gate2 * 2.0, 1.0);
  dT -= cool * ${P.tc} + cool2 * ${P.tc} * 0.6 * a2;
  dT += fibre(m2.y + 0.9 + f3.x * 0.1, 0.18, g2) * ${P.th} * a2;
  dT *= a1;
  //                                                                     
  let d0 = sn(vec3f(pw.x * 2.5, pw.yz * 1.3) + vec3f(0.83, 0.37 - s.clk * 0.008, 0.55), l);
  let on = smoothstep(0.0, 0.06, s.crust) * a1;
  let thr = ${P.thr} - min(s.crust, 0.3) * 2.0 - max(s.crust - 0.3, 0.0) * 0.8;
  //                                                                                             
  let seg = smoothstep(thr, thr + 0.6, d0.x * 0.9 + d0.y * 0.4 + b0.y * 0.5 - (s.strain - 1.0) * 0.2);
  let xx = abs(m2.x * 0.8 + m1.x * 0.9 - 0.8) + (f3.x * 0.1 + f3.w * 0.08) * a2;
  let wdt = ${P.dw} * seg;
  let dross = edgeF(-xx, -wdt, g * 1.8 + 0.02) * smoothstep(0.02, 0.2, seg) * on;
  dT -= (1.0 - smoothstep(wdt, wdt + 0.4, xx)) * seg * on * 40.0;
  return vec4f(dT, dross, saturate(1.0 - xx / max(wdt, 0.05)) * seg - fib * 0.4, b0.y);
}

// Reflections of lit structure: long arcs broken into bays, wrapping the body so a clean highlight
//                                                                                         
fn arcR(h: f32, bays: f32, at: f32, soft: f32) -> vec2f {
  let e = abs(h - at);
  let w = ${P.wid};
  let bay = smoothstep(0.15, 0.8, bays);
  let core = (1.0 - smoothstep(w * 0.3 - soft, w + soft, e)) * (1.0 - 0.45 * saturate(e / w)) * (w / (w + soft * 0.5));
  ${P.lip ? 'let lip = (1.0 - smoothstep(w * 0.1 - soft, w * 0.3 + soft, abs(e - 0.13))) * ' + P.lip + ';' : 'let lip = 0.0;'}
  return vec2f((core + lip) * bay, saturate(1.0 - e * e * 7.0) * (0.4 + 0.6 * bay));
}
fn incand(T: f32) -> vec3f { return glow(T) * vec3f(${P.sat}); }

fn shadeMelt(s: SurfIn) -> Shaded {
  var o: Shaded;
  let a1 = keep(s.fp, 0.5); let a2 = keep(s.fp, 0.22);
  var sk: vec4f;
  var pert: vec3f;
  var calm = 1.0; var q = s.q; var along = ${P.along}; var cr = ${P.across};
  if (s.el < 1.1) {
    //                                                                                          
    // curves continuously around the whole body without seams.
    let d = g_loc;
    let slack = 1.0 - smoothstep(1.0, 1.3, s.strain);
    let w = ${P.fold};
    let ck = s.clk * 0.6;
    let phi = d.z * 0.9 + d.y * 0.45 + 0.25 * d.x * d.y + w * (sin(d.x * 1.8 + d.y * 1.3 + ck) * 0.9 + 0.45 * sin(d.y * 2.4 - d.x * 1.7 - ck * 0.8 + 1.0));
    let swirl = vec3f(d.x * 0.8 + 0.6 * d.y + 0.3 * d.y * d.z - 0.3 * d.z, phi, (d.y - 0.5 * d.z - 0.8 * d.x) * 0.25);
    //                                              
    let rr_ = mix(1.0, inverseSqrt(max(dot(g_dir.yz, g_dir.yz), 0.1)), 0.4);
    let flight = vec3f(d.x, (d.z + 0.06 * sin(d.x * 2.0 + ck)) * rr_, d.y * rr_);
    q = mix(flight, swirl, slack) + g_off;
    calm = mix(0.9 - 0.6 * smoothstep(0.55, 0.95, abs(g_dir.x)), 1.0 - 0.45 * smoothstep(0.85, 0.99, abs(g_dir.z * 0.9 + g_dir.y * 0.45)), slack);
    along = ${P.alongB}; cr = ${P.across} * 1.35;
  } else if (s.el < 1.9) {
    //                                                          
    along = along * (4.4 - 1.6 * s.el); cr *= 0.75; calm = 0.8;
  }
  sk = skin(q, along, cr, s, a1 * calm, a2 * calm);
  pert = vec3f(sk.w, g_pert.x, g_pert.y);
  let face = saturate(s.limb);
  let T0 = s.T + (pow(face, ${P.formP}) - ${P.formC}) * ${P.form} * (0.4 + 0.6 * a1);
  let dross = sk.y;
  var E = mix(incand(T0 + sk.x), incand(T0 - ${P.dDrop} - sk.z * 140.0), dross * 0.92) * ${P.gain};
  let n = bend(s.n, s.toW * pert * ${P.und} * a1);
  let ndv = saturate(dot(n, s.v));
  let graze = 1.0 - ndv;
  let R = outR(-s.v, n, s.n);
  let soft = 0.02 + s.fp * 3.0;
  let hz = R.xz * inverseSqrt(max(dot(R.xz, R.xz), 0.05));
  //                                                        
  let c2 = hz.x * hz.x - hz.y * hz.y; let s2 = 2.0 * hz.x * hz.y;
  let c3 = c2 * hz.x - s2 * hz.y; let s3 = s2 * hz.x + c2 * hz.y;
  let g1 = max(arcR(R.y + 0.12 * s2, 0.88 * s2 + 0.48 * c2 + 0.5 * (c2 * c2 - s2 * s2), 0.45, soft), arcR(R.y + 0.1 * s3, 0.9 * s3 - 0.4 * c3 + 0.4 * s2, -0.4, soft) * 0.75);
  ${P.emit}
  let F = 0.6 + 0.38 * pow(graze, 4.0);
  var e = env(R); e = e / (1.0 + lum(e) / g.sun.w);
  let sun = g.sunc.rgb * pow(max(dot(R, g.sun.xyz), 0.0), 200.0) * 0.8;
  o.emit = E * s.gain * g.sun.w;
  o.refl = (e * ${P.env} + sun + vec3f(${P.tint}) * g1.x * ${P.glint} * g.sun.w * mix(1.0, 0.7, saturate(s.el - 1.0))) * F * smoothstep(0.05, 0.4, dot(s.n, s.v)) * (1.0 - 0.85 * dross) * (0.2 + 0.8 * a1);
  o.n = n;
  o.rough = mix(${P.rough} + saturate(-sk.x / 250.0) * 0.06, 0.6, dross) + (1.0 - a1) * 0.2;
  o.alb = mix(vec3f(${P.alb}), vec3f(0.14, 0.11, 0.09), dross);
  o.metal = 1.0 - 0.85 * dross;
  return o;
}
`;
const POUR = FLOWLOOK({
  along: '0.05',
  alongB: '0.09',
  across: '0.36',
  fold: '0.2',
  warp: '0.01',
  dw: '0.24',
  formP: '0.6',
  formC: '0.8',
  form: '650.0',
  tBroad: '30.0',
  t1: '34.0',
  t2: '45.0',
  t3: '70.0',
  c0: '0.6',
  cw: '0.25',
  tc: '150.0',
  th: '70.0',
  thr: '1.0',
  g0: '0.2',
  dDrop: '400.0',
  gain: '1.0',
  sat: '1.1, 0.98, 0.6',
  und: '0.035',
  emit: '',
  wid: '0.035',
  env: '0.3',
  tint: '1.0, 0.78, 0.55',
  glint: '0.6',
  rough: '0.2',
  alb: '0.6, 0.52, 0.45',
});
const FORGE = FLOWLOOK({
  along: '0.07',
  alongB: '0.1',
  across: '0.34',
  fold: '0.26',
  warp: '0.02',
  dw: '0.24',
  formP: '0.8',
  formC: '0.72',
  form: '460.0',
  tBroad: '55.0',
  t1: '70.0',
  t2: '60.0',
  t3: '65.0',
  c0: '0.3',
  cw: '0.32',
  tc: '300.0',
  th: '100.0',
  thr: '1.25',
  g0: '0.0',
  dDrop: '420.0',
  gain: '1.1',
  sat: '1.06, 0.99, 0.8',
  und: '0.05',
  emit: 'E *= mix(1.0, mix(0.65, 1.0, smoothstep(0.05, 0.7, ndv)) * (1.0 - 0.45 * g1.y * (1.0 - saturate(g1.x))), a1);',
  wid: '0.06',
  lip: '0.35',
  env: '0.6',
  tint: '1.0, 0.87, 0.74',
  glint: '1.8',
  rough: '0.08',
  alb: '0.66, 0.62, 0.58',
});

//
const FRAME = /* wgsl */ `
var<private> g_tA: vec3f; var<private> g_tB: vec3f; var<private> g_wA: vec3f; var<private> g_wB: vec3f;
fn setFrame(s: SurfIn) {
  let nq = nsafe(s.n * s.toW, vec3f(0.0, 1.0, 0.0));
  let ref_ = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(nq.x) > 0.9);
  g_tA = nsafe(cross(nq, ref_), vec3f(0.0, 1.0, 0.0)); g_tB = cross(nq, g_tA);
  g_wA = s.toW * g_tA; g_wB = s.toW * g_tB;
}
struct GOut { @location(0) c: vec4f, @location(1) n: vec4f, @location(2) m: vec4f };
fn gbuf(o: Shaded) -> GOut { var r: GOut; r.c = vec4f(safe(o.emit), 1.0); r.n = vec4f(o.n, clamp(o.rough, 0.03, 1.0)); r.m = vec4f(clamp(o.alb, vec3f(0.0), vec3f(1.0)), saturate(o.metal)); return r; }
`;

export const shadeCode = (style) =>
  isIron(style)
    ? COMMON + FRAME + ironLook(style)
    : hasHot(style)
      ? COMMON + FRAME + hotLook(style)
      : COMMON +
        FRAME +
        (style === 'pour' || style === 'forge' ? '' : 'fn bodyFlow(c: vec3f, m: vec3f, o: vec3f) {}\n') +
        ({ slag: SLAG, steel: STEEL, churn: CHURN, pour: POUR, forge: FORGE }[style] || SLAG);

export const FIELD = /* wgsl */ `
const STRIDE = ${STRIDE}u;
struct QV { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) id: u32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> QV {
  var c = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(0, 1), vec2f(0, 1), vec2f(1, 0), vec2f(1, 1));
  let r = D[ii * STRIDE + 4u];
  var o: QV; o.pos = vec4f(mix(r.xy, r.zw, c[vi]), 0.5, 1.0); o.id = ii * STRIDE; return o;
}
var<private> B0: u32; var<private> X: vec4f;   //                             
var<private> H7: vec4f; var<private> H8: vec4f; var<private> H9: vec4f; var<private> H10: vec4f; var<private> H11: vec4f;

fn rho(c: vec3f) -> f32 {
  let x = c.x; let y = c.y; let z = c.z; let x2 = x * x;
  return 1.0 + H8.x * (1.5 * x2 - 0.5) + H8.y * x * (2.5 * x2 - 1.5) + H8.z * (4.375 * x2 * x2 - 3.75 * x2 + 0.375)
    + H9.x * (y * y - z * z) + H9.y * 2.0 * y * z + H9.z * 2.0 * x * z + H9.w * 2.0 * x * y
    + H10.x * y * (y * y - 3.0 * z * z) + H10.y * z * (3.0 * y * y - z * z)
    + (H10.z * y + H10.w * z) * (5.0 * x2 - 1.0) * 1.2;
}
fn bodyC(p: vec3f) -> vec3f {
  let q = p.yz + H7.zw * p.x * p.x;
  return vec3f(p.x / H7.x, q / H7.y);
}
fn station(x: f32) -> vec2f { let f = clamp((x - X.x) * X.y, 0.0, ${(NS - 1.001).toFixed(3)}); return vec2f(floor(f), fract(f)); }

fn field(p: vec3f) -> f32 {
  if (X.w < 0.5) {
    let c = bodyC(p);
    let l = max(length(c), 1e-4);
    let dir = c / l;
    let gm = length(dir / vec3f(H7.x, H7.y, H7.y));
    return (l - rho(dir)) / gm - X.z;
  }
  let f = clamp((p.x - X.x) * X.y, 0.0, ${(NS - 1.001).toFixed(3)});
  let i = u32(f); let w = f - f32(i); let k = B0 + ${HDR}u + i * ${PROW}u;
  let a = D[k]; let b = D[k + ${PROW}u]; let h = 1.0 / X.y;
  let o = a.xy + (b.xy - a.xy) * w;
  //                                         
  let m0 = a.w * h; let m1 = b.w * h; let w2 = w * w; let w3 = w2 * w;
  let S = (2.0 * w3 - 3.0 * w2 + 1.0) * a.z + (w3 - 2.0 * w2 + w) * m0 + (3.0 * w2 - 2.0 * w3) * b.z + (w3 - w2) * m1;
  let dS = ((6.0 * w2 - 6.0 * w) * (a.z - b.z) + (3.0 * w2 - 4.0 * w + 1.0) * m0 + (3.0 * w2 - 2.0 * w) * m1) * X.y;
  let e2 = mix(D[k + 1u].xy, D[k + ${PROW + 1}u].xy, w);
  let e3 = mix(D[k + 2u].xy, D[k + ${PROW + 2}u].xy, w);
  var q = p.yz - o;
  //                                                     
  q = vec2f(q.x * (1.0 + e2.x) + q.y * e2.y, q.y * (1.0 - e2.x) + q.x * e2.y) * inverseSqrt(1.0 - dot(e2, e2));
  let r2 = dot(q, q);
  let dd = q * inverseSqrt(max(r2, 1e-8));
  let l3 = 1.0 + e3.x * dd.x * (dd.x * dd.x - 3.0 * dd.y * dd.y) + e3.y * dd.y * (3.0 * dd.x * dd.x - dd.y * dd.y);
  let rr = r2 / (l3 * l3);
  let F = rr - S;
  let gy = dS * 0.5;
  let G2 = rr + gy * gy;
  //                                         
  let G1 = sqrt(G2) + 1e-4;
  let inner = G2 - F;
  var d = select(F / (2.0 * G1 + 0.6), G1 - sqrt(max(inner, 0.0)), inner > 0.0);
  d = min(d, 2.5);
  let out_ = max(max(X.x - p.x, p.x - (X.x + ${NS - 1}.0 * h)), 0.0);
  return select(d, length(vec2f(max(d, 0.0), out_)), out_ > 0.0) - X.z;
}
fn fnorm(p: vec3f, e: f32) -> vec3f {
  let k = vec2f(1.0, -1.0);
  return k.xyy * field(p + k.xyy * e) + k.yyx * field(p + k.yyx * e) + k.yxy * field(p + k.yxy * e) + k.xxx * field(p + k.xxx * e);
}

struct Traced { cov: f32, z: f32, s: Shaded };

fn trace(px: vec2f, id: u32, geo: bool) -> Traced {
  var tr: Traced; tr.cov = 0.0;
  B0 = id;
  let h0 = D[id]; let h1 = D[id + 1u]; let h2 = D[id + 2u]; let h3 = D[id + 3u]; let h5 = D[id + 5u]; let h6 = D[id + 6u];
  H7 = D[id + 7u]; H8 = D[id + 8u]; H9 = D[id + 9u]; H10 = D[id + 10u]; H11 = D[id + 11u];
  let R = h0.w;
  X = vec4f(h1.w, ${NS - 1}.0 / (h2.w - h1.w), h5.z, h5.x);
  let rdW = rayAt(px);
  let M = mat3x3f(h1.xyz, h2.xyz, h3.xyz); let Mt = transpose(M);
  let ro = (Mt * (-h0.xyz)) / R; let rd = Mt * rdW;
  let Rb = h3.w + X.z;
  var t0 = 0.0; var t1 = 1e9;
  let xa = h1.w - X.z; let xb = h2.w + X.z;
  if (abs(rd.x) > 1e-6) { let ta = (xa - ro.x) / rd.x; let tb = (xb - ro.x) / rd.x; t0 = max(min(ta, tb), 0.0); t1 = max(ta, tb); }
  else if (ro.x < xa || ro.x > xb) { return tr; }
  let A2 = dot(rd.yz, rd.yz); let B2 = dot(ro.yz, rd.yz);
  //                                                       
  if (A2 > 1e-10) {
    let tc = -B2 / A2; let pc = ro.yz + rd.yz * tc; let c2 = Rb * Rb - dot(pc, pc);
    if (c2 <= 0.0) { return tr; }
    let hw = sqrt(c2 / A2); t0 = max(t0, tc - hw); t1 = min(t1, tc + hw);
  } else if (dot(ro.yz, ro.yz) > Rb * Rb) { return tr; }
  let cz = max(dot(rdW, g.fwd.xyz), 1e-3);
  var tS = 1e12;
  if (!geo) { tS = sceneZ(px) / cz / R; }
  let tE = min(t1, tS);
  if (t0 >= tE) { return tr; }
  let pa = g.fwd.w;
  var t = t0; var hit = false; var best = 1e9; var bestT = t0; var d = 0.0;
  let stp = select(0.85, 0.8, X.w > 0.5);
  for (var i = 0; i < 72; i++) {
    d = field(ro + rd * t);
    let fp = max(t * pa, 5e-4);
    if (d < fp * 0.15) { hit = true; t += d; d = field(ro + rd * t); t += clamp(d, -0.05, 0.05); break; }
    let r_ = d / fp;
    if (r_ < best) { best = r_; bestT = t; }
    t += max(d * stp, fp * 0.3);
    if (t > tE) { break; }
  }
  var cov = 1.0;
  if (!hit) {
    if (geo || best > 1.2) { return tr; }
    cov = 1.0 - smoothstep(0.0, 1.2, best); t = bestT;
  }
  if (t > tS) { return tr; }
  cov *= h5.w;
  let p = ro + rd * t;
  let fp = max(t * pa, 1e-4);
  var s: SurfIn;
  let eps = clamp(max(fp, select(0.01, min(0.6 / X.y, 0.3), X.w > 0.5)), 0.01, 0.3);
  var nl = nsafe(fnorm(p, eps), nsafe(vec3f(0.0, p.yz), -rd));
  s.v = -rdW;
  s.fp = fp / max(sqrt(saturate(dot(nl, -rd))), 0.45);
  s.clk = h6.x; s.gain = h5.y;
  let h15 = D[id + 15u];
  if (X.w < 0.5) {
    let c = bodyC(p);
    let Rm = transpose(mat3x3f(D[id + 12u].xyz, D[id + 13u].xyz, D[id + 14u].xyz)); //                        
    let ms = vec3f(H11.w, 1.0, 1.0) * D[id + 12u].w;
    //                                                                                            
    var m3 = Rm * (c * ms);
    let ck = h6.x * 0.8; let ca = 0.16 * min(H11.z, 1.5);
    m3.x += ca * sin(m3.y * 1.9 + ck); m3.y += ca * sin(m3.z * 1.7 - ck * 0.8 + 1.3); m3.z += ca * sin(m3.x * 2.1 + ck * 0.9 + 2.1);
    s.q = m3 + h15.xyz;
    s.toW = M * transpose(Rm);
    s.el = 1.0; s.T = H8.w; bodyFlow(Rm * c, Rm * (c * ms), h15.xyz); s.crust = H11.x; s.strain = H11.y; s.agit = H11.z;
    s.limb = dot(nl, -rd);
  } else {
    let st = station(p.x); let k = id + ${HDR}u + u32(st.x) * ${PROW}u;
    let a = mix(D[k], D[k + ${PROW}u], st.y); let b = mix(D[k + 1u], D[k + ${PROW + 1}u], st.y); let c = mix(D[k + 2u], D[k + ${PROW + 2}u], st.y);
    let rel = p.yz - a.xy; let rl = max(length(rel), 1e-4);
    let rr = mix(rel / rl, rel, 0.5);
    //                                                            
    let sw = h6.y * sin(b.z * ${((2 * Math.PI * 16) / 400).toFixed(8)}) ;
    let cs = cos(sw); let ss_ = sin(sw);
    s.q = vec3f(b.z, rr.x * cs - rr.y * ss_, rr.x * ss_ + rr.y * cs) + vec3f(0.0, h15.yz);
    s.toW = M * mat3x3f(vec3f(1, 0, 0), vec3f(0, cs, -ss_), vec3f(0, ss_, cs));
    s.el = h15.w; s.T = b.w; s.crust = c.z; s.strain = c.w; s.agit = h6.z;
    let nc = nsafe(vec3f(nl.x * 0.6, rel), nl);
    s.limb = max(dot(nc, -rd), dot(nl, -rd) * smoothstep(0.6, 1.0, abs(nl.x)));
  }
  s.n = M * nl;
  //                                                                                  
  if (X.w > 0.5) { s.limb = saturate(s.limb / max(sqrt(1.0 - rd.x * rd.x * 0.8), 0.3)); }
  setFrame(s);
  tr.s = shadeMelt(s);
  tr.cov = cov;
  let cp = g.vp * vec4f(rdW * t * R, 1.0);
  tr.z = clamp(cp.z / max(cp.w, 1e-6), 0.0, 1.0);
  return tr;
}
`;

export const RAY =
  FIELD +
  /* wgsl */ `
@fragment fn fs(in: QV) -> @location(0) vec4f {
  let tr = trace(in.pos.xy, in.id, false);
  if (tr.cov <= 0.0) { discard; }
  return vec4f(safe(tr.s.emit + tr.s.refl) * tr.cov, tr.cov);
}
struct GOutZ { @location(0) c: vec4f, @location(1) n: vec4f, @location(2) m: vec4f, @builtin(frag_depth) z: f32 };
@fragment fn gs(in: QV) -> GOutZ {
  let tr = trace(in.pos.xy, in.id, true);
  if (tr.cov <= 0.0) { discard; }
  let o = gbuf(tr.s); var r: GOutZ; r.c = vec4f(o.c.rgb, f32(in.id / STRIDE + 2u)); r.n = o.n; r.m = o.m; r.z = tr.z; return r;
}`;

export const rayCode = (style) => (isIron(style) ? ironRay(RAY, style) : hasHot(style) ? hotRay(RAY) : RAY);
export const splashShader = (style) =>
  isIron(style)
    ? COMMON + FRAME + ironSplash(style, SPL, SPLASH_ROWS)
    : COMMON + FRAME + hotGlowCode(style) + splashCode(SPL);
