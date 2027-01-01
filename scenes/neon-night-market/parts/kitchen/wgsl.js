import { STEEL } from './surf-steel.js';
import { FOOD } from './surf-food.js';
import { DISH } from './dish.js';
export const NL = 14,
  NSH = 3;

const COMMON = /* wgsl */ `
const PI = 3.14159265;
struct Light { p: vec4f, I: vec4f, d: vec4f, x: vec4f }; //
struct U {
  vp: mat4x4f, eye: vec4f, res: vec4f, //
  sh: array<mat4x4f, ${NSH}>,
  wok: array<vec4f, 3>, //
  vox: vec4f, voxs: vec4f, //
  amb: vec4f, amb2: vec4f, //
  burn: vec4f, //
  k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f, k4: vec4f, k5: vec4f, k6: vec4f, k7: vec4f, k8: vec4f, k9: vec4f, k10: vec4f, k11: vec4f, k12: vec4f, k13: vec4f, k14: vec4f, k15: vec4f, k16: vec4f, k17: vec4f, k18: vec4f, k19: vec4f,
  L: array<Light, ${NL}>,
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> V: array<vec4f>;
@group(0) @binding(2) var<storage, read> FR: array<vec4f>;

struct VOut { p: vec3f, n: vec3f, t: vec3f };
fn xf(f: u32, p: vec3f) -> vec3f { let q = vec4f(p, 1); return vec3f(dot(FR[f*3u], q), dot(FR[f*3u+1u], q), dot(FR[f*3u+2u], q)); }
fn xd(f: u32, p: vec3f) -> vec3f { return vec3f(dot(FR[f*3u].xyz, p), dot(FR[f*3u+1u].xyz, p), dot(FR[f*3u+2u].xyz, p)); }
//
fn toLadle(p: vec3f) -> vec3f { let d = p - vec3f(FR[6].w, FR[7].w, FR[8].w); return FR[6].xyz*d.x + FR[7].xyz*d.y + FR[8].xyz*d.z; }
fn ladleGuard(p: vec3f, cw: vec3f) -> vec3f {
  var l = toLadle(p);
  if (l.z < 0.05 || l.z > 0.44 || abs(l.x) > 0.07 || abs(l.y) > 0.05) { return p; }
  let c = toLadle(cw); let th = 0.0015; let top = 0.00600; let z1 = 0.308;
  if (l.z > 0.06 && l.z < z1 + 0.004) {
    let s = min(1.0, (l.z - 0.06)/(z1 - 0.06)); let sy = (top + 0.002)*s + 0.006*sin(s*PI); let fl = max(0.0, (s - 0.8)/0.2); let sr = 0.0065 + 0.004*fl*fl + th;
    let e = vec2f(l.x, l.y - sy);
    if (dot(e,e) < sr*sr) { var d = vec2f(c.x, c.y - sy); if (length(d) < 1e-4) { d = vec2f(0,-1); } d = normalize(d); let a = dot(e,d); let q = e + d*(sqrt(max(0.0, sr*sr - (dot(e,e) - a*a))) - a); l = vec3f(q.x, sy + q.y, l.z); }
  }
  let cc = vec3f(0.0, 0.03702, 0.36); let q = l - cc; let R = 0.06582 + th;
  if (l.y < top + th && length(q.xz) < 0.0578 + th) { let d = max(length(q), 1e-6); if (d < R && d > 0.04402) { l = cc + q*(R/d); } }
  return xf(2u, l);
}
fn place(i: u32) -> VOut {
  let A = V[i*5u]; let B = V[i*5u+1u]; let C = V[i*5u+2u];
  let fa = u32(A.w); let fb = u32(B.w); var o: VOut;
  if ((C.w < 7.5 || C.w > 39.5) && fa != fb) {
    let a0 = FR[fa*3u]; let a1 = FR[fa*3u+1u]; let a2 = FR[fa*3u+2u]; let b0 = FR[fb*3u]; let b1 = FR[fb*3u+1u]; let b2 = FR[fb*3u+2u];
    let pa = vec3f(a0.w, a1.w, a2.w); let pb = vec3f(b0.w, b1.w, b2.w); let ta = vec3f(a0.z, a1.z, a2.z); let tb = vec3f(b0.z, b1.z, b2.z);
    let s = C.z; let s2 = s*s; let s3 = s2*s;
    let c = (2*s3-3*s2+1)*pa + (s3-2*s2+s)*ta + (-2*s3+3*s2)*pb + (s3-s2)*tb;
    let t = normalize((6*s2-6*s)*pa + (3*s2-4*s+1)*ta + (-6*s2+6*s)*pb + (3*s2-2*s)*tb + 1e-9);
    var sd = mix(vec3f(a0.x,a1.x,a2.x), vec3f(b0.x,b1.x,b2.x), s); sd = normalize(sd - t*dot(sd,t) + 1e-9);
    let up = cross(t, sd);
    o.p = c + sd*A.x + up*A.y + t*A.z; o.n = normalize(sd*B.x + up*B.y + t*B.z + 1e-9); o.t = t;
    o.p = ladleGuard(o.p, mix(pa, pb, s));
    //
    let q = vec4f(o.p, 1); let l = vec3f(dot(u.wok[0],q), dot(u.wok[1],q), dot(u.wok[2],q)); let r2 = dot(l.xz,l.xz);
    let gap = l.y - 2.6077*r2;
    if (r2 < 0.05 && gap < 0.003 && gap > -0.1 && (r2 < 0.0441 || l.y > 0.06)) { o.p += vec3f(u.wok[1].x, u.wok[1].y, u.wok[1].z) * (0.003 - gap); }
  } else { o.p = xf(fa, A.xyz); o.n = normalize(xd(fa, B.xyz) + 1e-9); o.t = normalize(xd(fa, vec3f(0,0,1)) + 1e-9);
    if (C.w > 39.5 && fa > 2u) { //
      o.p = ladleGuard(o.p, vec3f(FR[fa*3u].w, FR[fa*3u+1u].w, FR[fa*3u+2u].w));
      let q = vec4f(o.p, 1); let l = vec3f(dot(u.wok[0],q), dot(u.wok[1],q), dot(u.wok[2],q)); let r2 = dot(l.xz,l.xz); let gap = l.y - 2.6077*r2;
      if (r2 < 0.05 && gap < 0.003 && gap > -0.1 && (r2 < 0.0441 || l.y > 0.06)) { o.p += vec3f(u.wok[1].x, u.wok[1].y, u.wok[1].z) * (0.003 - gap); } } }
  return o;
}
`;

export const SHADOW =
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> SM: mat4x4f;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return SM * vec4f(place(i).p, 1); }
`;
export const SURF =
  'diagnostic(off, derivative_uniformity);\n' +
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var nz: texture_3d<f32>;
@group(1) @binding(1) var rep: sampler;
@group(1) @binding(2) var lin: sampler;
@group(1) @binding(3) var shT: texture_depth_2d_array;
@group(1) @binding(4) var cmp: sampler_comparison;
@group(1) @binding(5) var envT: texture_cube<f32>;
@group(1) @binding(6) var voxT: texture_3d<f32>;
@group(1) @binding(7) var wearT: texture_2d<f32>;
@group(1) @binding(8) var wokT: texture_2d<f32>;
@group(1) @binding(9) var detT: texture_2d<f32>;
@group(1) @binding(10) var aoT: texture_2d<f32>;
@group(1) @binding(11) var xT: texture_2d<f32>;

struct VO { @builtin(position) @invariant pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) l: vec3f, @location(3) uv: vec2f,
  @location(4) c: vec4f, @location(5) q: vec4f, @location(6) @interpolate(flat) m: u32, @location(7) t: vec3f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  let P = place(i); var o: VO; o.pos = u.vp * vec4f(P.p, 1); o.w = P.p; o.n = P.n; o.t = P.t; o.l = V[i*5u].xyz; o.uv = V[i*5u+2u].xy;
  o.c = V[i*5u+3u]; o.q = V[i*5u+4u]; o.m = u32(V[i*5u+2u].w + 0.5); return o;
}
@vertex fn vpre(@builtin(vertex_index) i: u32) -> @builtin(position) @invariant vec4f { return u.vp * vec4f(place(i).p, 1); }

fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn N(p: vec3f) -> vec4f { return textureSampleLevel(nz, rep, p, 0.0); }
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x-a)/(b-a), 0.0, 1.0); return t*t*(3.0-2.0*t); }
fn h1(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p + u.res.z * 5.588238, vec2f(0.06711056, 0.00583715)))); }

struct S { alb: vec3f, n: vec3f, rough: f32, metal: f32, f0: vec3f, coat: f32, crough: f32, sss: vec3f, trans: vec3f, ao: f32, emit: vec3f, aniso: f32, tang: vec3f, cn: vec3f, wet: f32 };

fn vox(p: vec3f) -> f32 { let q = (p - u.vox.xyz) * u.vox.w; if (any(q < vec3f(0)) || any(q > vec3f(1))) { return 0.0; } return textureSampleLevel(voxT, lin, q, 0.0).r; }
fn voxOD(p: vec3f, d: vec3f, L: f32) -> f32 { var od = 0.0; var t = 0.005; var st = 0.005; for (var i = 0; i < 8; i++) { od += vox(p + d*t) * st; t += st; st *= 1.35; if (t > L) { break; } } return od * u.voxs.x; }

fn shadowAt(k: i32, p: vec3f, n: vec3f, j: f32, soft: f32) -> f32 {
  let c = u.sh[k] * vec4f(p + n * 0.0012, 1); let s = c.xyz / c.w; let uv = vec2f(s.x*0.5+0.5, 0.5-s.y*0.5);
  if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998)) || s.z > 1.0) { return 1.0; }
  var a = 0.0; let R = soft / 2048.0;
  for (var i = 0; i < 8; i++) { let r = sqrt((f32(i)+0.5)/8.0)*R; let an = f32(i)*2.39996 + j*6.283; a += textureSampleCompareLevel(shT, cmp, uv + vec2f(cos(an), sin(an))*r, k, s.z - 0.0004); }
  return a / 8.0;
}
fn ggx(nh: f32, a: f32) -> f32 { let a2 = a*a; let d = nh*nh*(a2-1.0)+1.0; return a2 / (PI*d*d); }
fn vis(nv: f32, nl: f32, a: f32) -> f32 { let a2 = a*a; return 0.5 / max(nl*sqrt(nv*nv*(1-a2)+a2) + nv*sqrt(nl*nl*(1-a2)+a2), 1e-4); }
fn fres(f0: vec3f, c: f32) -> vec3f { return f0 + (1.0-f0)*pow(1.0-sat(c), 5.0); }
fn envB(f0: vec3f, r: f32, nv: f32) -> vec3f { let c0 = vec4f(-1, -0.0275, -0.572, 0.022); let c1 = vec4f(1, 0.0425, 1.04, -0.04); let q = r*c0+c1; let a = min(q.x*q.x, exp2(-9.28*nv))*q.x+q.y; let ab = vec2f(-1.04,1.04)*a+q.zw; return f0*ab.x+ab.y; }
fn env(d: vec3f, r: f32) -> vec3f { return textureSampleLevel(envT, lin, d, r*5.5).rgb * u.amb.w * u.k7.rgb; }
//
fn cards(p: vec3f, d: vec3f, r: f32) -> vec3f {
  var c = vec3f(0); let w = r*r*1.5 + 0.02;
  for (var k = 0u; k < min(u32(u.res.w), ${NL}u); k++) { let L = u.L[k]; if (L.x.z > 0.5) { continue; }
    let dv = L.p.xyz - p; let d2 = dot(dv,dv); let l = dv*inverseSqrt(d2); let s = max(L.p.w*L.p.w/d2*2.0, 0.004); let s2 = s + w*w;
    let cs = 1.0 - dot(d, l); c += L.I.rgb/d2 * exp(-cs/s2) / (PI*s2) * 0.5;
}
  return c * u.k1.w;
}
fn ambient(n: vec3f) -> vec3f { return mix(u.amb2.rgb, u.amb.rgb, n.y*0.5+0.5) + env(n, 1.0) * u.k0.w; }
fn toWok(p: vec3f) -> vec3f { let q = vec4f(p,1); return vec3f(dot(u.wok[0],q), dot(u.wok[1],q), dot(u.wok[2],q)); }
fn dirWok(p: vec3f) -> vec3f { return vec3f(dot(u.wok[0].xyz,p), dot(u.wok[1].xyz,p), dot(u.wok[2].xyz,p)); }
fn fromWok(p: vec3f) -> vec3f { return u.wok[0].xyz*p.x + u.wok[1].xyz*p.y + u.wok[2].xyz*p.z; }
//
fn wokVis(p: vec3f, l: vec3f, dist: f32) -> f32 {
  let a = toWok(p); let d = dirWok(l); let K = 2.6077; var v = 1.0;
  //
  let A = -K*(d.x*d.x+d.z*d.z); let B = d.y - 2*K*(a.x*d.x+a.z*d.z); let C = a.y - K*(a.x*a.x+a.z*a.z);
  let disc = B*B - 4*A*C; if (disc < 0.0 || abs(A) < 1e-5) { return 1.0; }
  let sq = sqrt(disc);
  for (var i = 0; i < 2; i++) { let t = (-B + select(sq, -sq, i==0)) / (2*A); if (t > 0.004 && t < dist) { let h = a + d*t; let r = length(h.xz); v = min(v, ss(0.205, 0.225, r)); } }
  return v;
}
fn bumpN(n: vec3f, g: vec3f, k: f32) -> vec3f { return normalize(n + (g - n*dot(g,n))*k); }
fn grad3(p: vec3f, ch: i32) -> vec3f { let e = 0.02; let c = N(p)[ch]; return vec3f(N(p+vec3f(e,0,0))[ch]-c, N(p+vec3f(0,e,0))[ch]-c, N(p+vec3f(0,0,e))[ch]-c) / e * 0.05; }
` +
  STEEL +
  FOOD +
  DISH +
  /* wgsl */ `
fn material(i: VO, n0: vec3f, v: vec3f, fw: f32) -> S {
  var s: S; s.alb = i.c.rgb; s.n = n0; s.rough = 0.5; s.metal = 0; s.f0 = vec3f(0.04); s.coat = 0; s.crough = 0.1; s.sss = vec3f(0); s.trans = vec3f(0); s.ao = 1; s.emit = vec3f(0); s.aniso = 0; s.tang = i.t; s.cn = vec3f(0); s.wet = 0;
  let m = i.m; let det = 1.0 - ss(0.0015, 0.006, fw);
  if (m < 8u || m >= 40u) {
    if (m >= 40u) { return dishMat(s, i, n0, v, fw, det); }
    return foodMat(s, i, n0, v, fw, det);
  }
  let P = i.l; let wear = i.c.a; let wet = i.q.x; let aux = i.q.y; s.ao = i.q.w;
  switch m {
    case 8u: { s.alb = vec3f(0.08,0.045,0.02); s.rough = 0.08; s.coat = 1; s.crough = 0.06; s.trans = vec3f(0.25,0.14,0.05); s.sss = vec3f(0.4); s.ao = 1; }
    case 10u: { s = steelIn(s, i, n0, v, fw, det); }
    case 11u: { s = steelOut(s, i, n0, v, fw, det); }
    case 28u: { s = steelRim(s, i, n0, v, fw, det); }
    case 12u: { let a = N(P*12.0); let b = N(P*50.0); s.alb = i.c.rgb*(0.6+0.8*a.r); s.metal = 0.7; s.f0 = i.c.rgb*1.6*(0.6+0.8*a.r); s.rough = 0.4+0.25*b.g;
      let g = ss(0.5,0.8,a.a)*wear; s.metal *= 1-g; s.f0 = mix(s.f0, vec3f(0.04), g); s.alb = mix(s.alb, vec3f(0.03,0.025,0.02), g); s.n = bumpN(n0, grad3(P*40.0,1), 0.3); }
    case 27u: { s = steelLadle(s, i, n0, v, fw, det); }
    case 13u: { //
      let a = N(P*8.0); let br = N(vec3f(P.x*4.0, P.y*300.0, P.z*4.0)).g; let sm = ss(0.4,0.8,N(P*14.0).a*0.6 + N(vec3f(P.x*40.0, P.y*4.0, P.z*40.0)).r*0.5)*wear;
      s.metal = 1; s.f0 = i.c.rgb*(0.85+0.2*a.r); s.alb = vec3f(0); s.rough = 0.22 + 0.12*br + 0.2*sm + aux*0.0;
      s.f0 = mix(s.f0, s.f0*vec3f(0.62,0.5,0.38), sm); if (aux > 0.0) { s.rough = aux + 0.08*br + 0.2*sm; } s.n = bumpN(n0, grad3(P*6.0,0), 0.05*wear);
      s.aniso = 0.4; s.tang = normalize(cross(n0, vec3f(0.01,1,0.02))); }
    case 14u: { //
      let d = length(P.xz - u.burn.xz); let flat = abs(n0.y) > 0.6; let q2 = select(vec2f(P.x+P.z, P.y), P.xz, flat); let uv = q2*1.6;
      let T = textureSampleLevel(detT, rep, uv, 0.0); let T2 = textureSampleLevel(detT, rep, uv*0.37+0.3, 0.0);
      let a = N(P*2.5); let b = N(P*9.0);
      let heat = exp(-max(d-0.2,0.0)*5.0);
      //
      let rel = P.xz - u.burn.xz; let ang = atan2(rel.y, rel.x);
      let streak = N(vec3f(cos(ang)*0.9, sin(ang)*0.9, d*0.8)).r;
      let fine = N(P*45.0); let wipe = N(vec3f(P.x*5.0, P.y*5.0+P.z*2.0, P.z*8.0)).g;
      let grime = sat(0.35 + heat*0.6 + (a.r-0.5)*0.7 + (T2.r-0.5)*0.5 + (streak-0.5)*heat*0.8 + (wear-0.3)*0.5 + u.k9.y);
      let soot = sat(heat*1.4 - 0.5 + (b.r-0.5)*0.5 + (streak-0.5)*0.6);
      let tint = mix(vec3f(1), mix(vec3f(1.0,0.86,0.68), vec3f(0.8,0.76,0.8), ss(0.3,0.7,heat)), ss(0.1,0.5,heat));
      let steel = i.c.rgb*tint*mix(vec3f(1), vec3f(0.55,0.45,0.35), grime);
      let scr = T.a*det;
      let sp = T.b * (0.4 + 0.6*ss(0.35, 0.65, a.g));
      s.metal = sat(1.0 - grime*0.75 - soot); s.metal = max(s.metal, scr*0.5*(1-soot));
      let stain = ss(0.5, 0.68, N(P*4.0+3.1).r*0.7 + b.g*0.3);
      s.alb = mix(vec3f(0.045,0.036,0.028), vec3f(0.018,0.016,0.015), soot)*(0.75+0.5*fine.g)*(1.0-0.5*sp); s.alb = mix(s.alb, vec3f(0.06,0.035,0.015), stain*0.6*(1-soot)); s.metal *= 1.0-0.5*stain;
      s.f0 = mix(vec3f(0.04), steel, s.metal);
      s.rough = mix(0.5, 0.34+0.08*wipe+0.04*T.g+0.1*grime, s.metal) - scr*0.05;
      let pool = ss(0.62, 0.8, T2.r*0.5 + a.a*0.5 + wet*0.3 - 0.05) * (1-soot) * select(0.0,1.0,flat);
      s.coat = sat(pool*0.8 + sp*0.5 + grime*0.35*(1-soot*0.6)); s.crough = mix(0.32, 0.1, max(pool, sp));
      s.n = bumpN(n0, vec3f(T.g-0.5, 0, fine.r-0.5)*0.02 + grad3(P*3.0,0)*0.03, 1.0 - pool*0.8);
      s.aniso = 0.25*s.metal; s.tang = vec3f(0,0,1); }
    case 15u: { let a = N(P*8.0); let b = N(P*40.0); let c = N(P*110.0);
      let rust = ss(0.5,0.85,a.r+wear*0.1); s.alb = mix(vec3f(0.035,0.033,0.031), vec3f(0.08,0.048,0.03), rust*0.6)*(0.7+0.6*b.g)*(0.8+0.4*c.r);
      let ash = ss(0.6,0.85,a.a*0.7+b.a*0.3)*sat(n0.y); s.alb = mix(s.alb, vec3f(0.1,0.095,0.09), ash*0.4);
      let worn = 0.5*ss(-0.006, -0.001, P.y - u.burn.y) * sat(n0.y) * step(length(P.xz-u.burn.xz), 0.22) * ss(0.45,0.75,b.r);
      s.rough = mix(0.65, 0.35, worn); s.metal = max(0.3*(1-rust), worn); s.f0 = mix(vec3f(0.04), vec3f(0.2,0.19,0.18), s.metal); s.n = bumpN(n0, grad3(P*30.0,1)*0.6+grad3(P*10.0,0)*0.5+grad3(P*90.0,0)*0.5*det, 0.3*(1-worn*0.7));
      let crust2 = ss(0.55,0.7,N(P*14.0).a*0.6+b.r*0.4); s.alb = mix(s.alb, vec3f(0.07,0.045,0.025), crust2*0.6);
      s.emit = vec3f(1.0,0.3,0.08)*aux*u.burn.w*(0.5+a.r)*0.3; }
    case 16u: { let a = N(P*20.0); s.metal = 1; s.alb = vec3f(0); s.f0 = mix(vec3f(0.85,0.62,0.32), vec3f(0.3,0.22,0.12), ss(0.4,0.7,a.r)*wear); s.rough = 0.3+0.2*a.g;
      s.emit = vec3f(1.0,0.3,0.06)*aux*u.burn.w*0.5; }
    case 17u: { let g = N(vec3f(P.x*60.0, P.y*60.0, P.z*4.0)+i.q.z).r; let ring = 0.5+0.5*sin(g*30.0); s.alb = i.c.rgb*(0.65+0.5*ring)*(1-0.4*wear*N(P*8.0).a); s.rough = 0.55; s.coat = wet; s.crough = 0.25;
      if (aux > 0.5) { //
        let gr = N(vec3f(P.x*220.0, P.y*220.0, P.z*12.0)); let gr2 = N(vec3f(P.x*90.0, P.y*90.0, P.z*5.0)); let m2 = N(P*25.0);
        let base = vec3f(0.16,0.085,0.042)*(0.75+0.35*gr.r)*(0.85+0.3*gr2.g);
        s.alb = mix(base, base*vec3f(0.45,0.4,0.38), ss(0.35,0.75,m2.r)); s.rough = 0.42+0.2*gr.g; s.coat = 0.25*ss(0.4,0.7,m2.a); s.crough = 0.3;
        s.n = bumpN(n0, grad3(vec3f(P.x*150.0, P.y*150.0, P.z*15.0),0), 0.15); } }
    case 18u: { let a = N(P*15.0); s.alb = i.c.rgb*(0.9+0.15*a.r); s.rough = 0.3; s.coat = 1; s.crough = 0.06+0.1*ss(0.5,0.8,a.a)*wear; s.sss = vec3f(0.1); }
    case 19u: { let a = N(P*12.0); s.alb = i.c.rgb*0.25; s.rough = 0.08; s.coat = 1; s.crough = 0.03+0.15*ss(0.55,0.8,a.r)*wear; s.f0 = vec3f(0.045); s.trans = i.c.rgb*1.5; s.sss = vec3f(0.3); }
    case 20u: { let a = N(P*20.0+vec3f(0,u.eye.w*0.05,0)); s.alb = i.c.rgb*(0.7+0.5*a.r); s.rough = 0.2; s.coat = 1; s.crough = 0.03; s.sss = i.c.rgb; s.trans = i.c.rgb*0.3; s.n = bumpN(n0, grad3(P*25.0,0), 0.15+aux); }
    case 21u: { let a = N(P*15.0); s.alb = i.c.rgb*(1-0.35*wear*a.r); s.rough = 0.35+0.2*a.g; s.sss = vec3f(0.15); s.coat = wet; s.crough = 0.15; }
    case 22u: { let w = sin(P.x*2500.0)*sin(P.z*2500.0+P.y*2500.0); let a = N(P*10.0); s.alb = i.c.rgb*(0.85+0.15*w*det)*(1-0.5*wear*ss(0.4,0.7,a.r)); s.rough = 0.9; s.f0 = vec3f(0.02); s.sss = vec3f(0.2); }
    case 23u: { s.emit = i.c.rgb*aux; s.alb = vec3f(0); s.rough = 1; }
    case 24u: { let a = N(P*40.0); let b = N(P*120.0); s.alb = i.c.rgb*(0.75+0.5*a.r)*(0.9+0.2*b.g); s.rough = 0.4; s.coat = 0.3+wet*0.7; s.crough = 0.12+0.15*a.g; s.sss = i.c.rgb*0.8; s.trans = i.c.rgb*0.35; s.n = bumpN(n0, grad3(P*60.0,0), 0.5); }
    case 25u: { let a = N(P*20.0); s.alb = i.c.rgb*(0.85+0.2*a.r)*(1-0.4*wear*ss(0.5,0.7,a.a)); s.rough = 0.7; }
    default: { s.rough = 0.6; s.alb = i.c.rgb; }
  }
  if (m == 10u || m == 11u || m == 28u) { s.f0 = min(s.f0*u.k6.x, vec3f(1)); s.alb *= u.k6.x; s.coat *= min(1.0, u.k6.x); }
  else if (m == 13u || m == 27u || m == 12u) { s.f0 = min(s.f0*u.k6.y, vec3f(1)); }
  else if (m == 14u || m == 15u) { s.f0 = min(s.f0*u.k6.z, vec3f(1)); s.alb *= u.k6.z; s.coat *= min(1.0, u.k6.z); }
  return s;
}

//
//
fn ladleUp(p: vec3f) -> f32 { let q = toWok(p); return ss(0.14, 0.36, q.y + 0.5*max(0.0, length(q.xz)-0.2)); }
fn ladleSheen(s: S, i: VO, n: vec3f, v: vec3f, nv: f32, occ: f32) -> vec3f {
  let k = u.voxs.w; if (k <= 0.0) { return vec3f(0); }
  let up = ladleUp(i.w); if (up <= 0.0) { return vec3f(0); }
  let r = reflect(-v, n);
  let side = normalize(cross(vec3f(0,1,0), v) + vec3f(1e-4,0,0));
  //
  let d1 = normalize(vec3f(0,1.0,0) + v*0.55 + side*0.25);
  let d2 = normalize(vec3f(0,0.8,0) - v*0.6 - side*0.3);
  let b1 = exp(-(1.0-dot(r,d1))*7.0); let b2 = exp(-(1.0-dot(r,d2))*6.0);
  let sky = ss(-0.2, 0.9, r.y)*0.12;
  let edge = pow(1.0-nv, 3.0)*0.35*ss(-0.6, 0.4, n.y);
  let refl = clamp(lum(s.f0)*2.0 + 0.16, 0.18, 0.75);
  let shaft = select(select(0.5, 1.0, i.q.x > 0.5), 1.0, i.c.a > 0.6);
  let c = vec3f(1.0,0.9,0.78)*(b1*1.0 + sky + edge) + vec3f(0.85,0.9,1.0)*b2*0.5;
  return c*refl*shaft*up*k*(0.5+0.5*occ)*(1.0 - u.voxs.z*0.6);
}
@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let v = normalize(u.eye.xyz - i.w); var n0 = normalize(i.n);
  let fw = length(fwidth(i.w));
  let gn = normalize(cross(dpdx(i.w), dpdy(i.w)));
  let food = i.m < 8u || i.m >= 40u;
  if (dot(n0, v) < 0.0 && !food) { if (dot(n0, gn) * dot(gn, v) < 0.0) { n0 = -n0; } }
  if (food && dot(n0, v) < 0.0) { n0 = normalize(n0 - v*dot(n0,v)*1.1); }
  var s = material(i, n0, v, fw);
  let n = s.n; let nv = max(dot(n, v), 1e-3); let j = ign(i.pos.xy);
  let cn = select(n, s.cn, dot(s.cn, s.cn) > 0.5); let cnv = max(dot(cn, v), 1e-3);
  //
  var ao = sat(s.ao * mix(1.0, textureLoad(aoT, vec2i(i.pos.xy), 0).r, u.k2.x));
  var vao = 1.0;
  if (i.m <= 11u || i.m == 27u || food) {
    let od = voxOD(i.w + n0*0.002, n0, 0.08)*0.5 + voxOD(i.w + n0*0.002, normalize(n0+vec3f(0,1.5,0)), 0.1)*0.5;
    vao = exp(-od); ao *= mix(1.0, vao, u.k2.y);
  }
  if (food || i.m == 10u) { let q = toWok(i.w); ao *= mix(0.75, 1.0, ss(0.0, 0.14, q.y)); }
  let a = max(s.rough*s.rough, 0.003); let ca = max(s.crough*s.crough, 0.002);
  //
  let dn = fwidth(n0); let kv = min(u.k3.w*(dot(dn,dn)), 0.1); let a2 = sqrt(min(1.0, a*a+kv)); let ca2 = sqrt(min(1.0, ca*ca+kv));
  var dif = s.alb * (1.0 - s.metal);
  //
  let Kc = select(0.55, u.k8.y, food)*min(s.coat,1.0); dif = dif*(1.0-Kc)/(1.0-dif*Kc);
  let Fc = s.coat * (0.036 + 0.964*pow(1.0-nv,5.0));
  var col = vec3f(0); var spec = vec3f(0); var wspec = vec3f(0);
  let nl_ = u32(u.res.w);
  for (var k = 0u; k < min(nl_, ${NL}u); k++) {
    let L = u.L[k]; let dv = L.p.xyz - i.w; let d2 = dot(dv,dv); let d = sqrt(d2); let l = dv/d;
    var att = 1.0/(d2 + L.p.w*L.p.w);
    if (L.d.w > -1.5) { var cone = ss(L.d.w, L.x.x, dot(-l, L.d.xyz)); if (i.m == 27u && u.voxs.w > 0.0 && L.x.y <= 0.0) { cone = max(cone, 0.8000*min(u.voxs.w, 1.0)); } att *= cone; }
    if (L.x.y > 0.0) { let x = d2/(L.x.y*L.x.y); att /= 1.0+x*x; }
    var E = L.I.rgb*att; if (lum(E) < 1e-4) { continue; }
    if (L.x.z < 0.5) { E *= 1.0 - u.voxs.z*0.6; }
    if (L.x.z > 0.5 && L.x.z < 2.5) { E = E / (1.0 + lum(E)/u.k3.z); }
    let ndl = dot(n, l); let fire = L.x.z > 0.5;
    var sh = 1.0; var tsh = 1.0;
    if (L.I.w > 0.5) { sh = shadowAt(i32(L.I.w)-1, i.w, n0, j, L.x.w); tsh = sh; if (food && sh < 1.0) { tsh = max(sh, shadowAt(i32(L.I.w)-1, i.w + l*0.006, n0, j, L.x.w)); } }
    else if (L.x.z > 2.5) { if (food || i.m == 10u || i.m == 27u) { sh = u.k11.x; } else if (i.m == 15u) { sh = 0.4*s.ao; } else if (i.m == 11u) { sh = 0.5; } tsh = sh; }
    else if (fire) { let wv = wokVis(i.w + n0*0.003, l, d); sh = mix(1.0, wv, 0.85); tsh = sh; }
    if (L.x.z > 1.5) { let q = toWok(i.w); let inside = 1.0 - ss(0.2, 0.3, length(q.xz)); if (q.y > 2.6077*min(dot(q.xz,q.xz),0.0441) - 0.001) { sh *= 1.0 - inside; tsh *= 1.0 - inside; } if (food) { sh *= 0.1; tsh *= 0.1; } }
    if (food || (fire && i.m == 10u && L.x.z < 2.5)) { let od = voxOD(i.w + n0*0.003, l, 0.15); let tv = exp(-od*u.k2.z); if (L.I.w < 0.5) { sh *= tv; } else { sh *= mix(1.0, tv, 0.5); } tsh *= exp(-od*u.k2.z*u.k8.w); }
    sh *= mix(1.0, ao, u.k3.y);
    // diffuse with wrap for scattering
    let w = s.sss; let dl = max((vec3f(ndl)+w)/((1.0+w)*(1.0+w)), vec3f(0));
    let shc = mix(vec3f(sh), vec3f(max(sh, tsh)), clamp(w*1.5, vec3f(0), vec3f(1))*0.6);
    col += dif/PI * dl * E * shc * (1.0-Fc);
    //
    if (s.trans.x + s.trans.y > 0.0) { let back = sat(-ndl*0.7+0.3); let fwd = pow(sat(dot(v, -l)), 4.0); col += s.trans/PI * (back*0.6 + fwd*1.5) * E * tsh * u.k2.w; }
    if (ndl > 0.0) {
      let h = normalize(v+l); let nh = sat(dot(n,h)); let vh = sat(dot(v,h)); let wid = L.p.w/d*u.k7.w;
      let aa = min(1.0, a2+wid); let F = fres(s.f0, vh);
      var D = ggx(nh, aa);
      if (s.aniso > 0.0) { let T = normalize(s.tang - n*dot(s.tang,n) + 1e-6); let B = cross(n,T); let at = min(1.0, aa*(1+s.aniso*2)); let ab = aa*(1-s.aniso*0.6);
        let th = dot(T,h)/ab; let bh = dot(B,h)/at; let q = th*th+bh*bh+nh*nh; D = 1.0/(PI*at*ab*q*q); }
      spec += D*vis(nv,ndl,aa)*F*ndl*E*sh*(1.0-s.coat*0.7);
      if (s.coat > 0.0) { let c2 = min(1.0, ca2+wid*0.5); let F1 = 0.036+0.964*pow(1.0-vh,5.0); let c3 = min(1.0, c2*2.5+0.08); let cnh = sat(dot(cn,h)); let cnl = max(dot(cn,l), 1e-3);
        let lobe = mix(ggx(cnh,c2)*vis(cnv,cnl,c2), ggx(nh,c3)*vis(nv,ndl,c3), select(0.0, u.k8.z, food));
        let cs = vec3f(lobe*F1*cnl*s.coat)*E*sh*select(1.0, u.k5.w, food)*select(1.0, u.k6.w, fire);
        if (s.wet > 0.0) { wspec += cs*s.wet; spec += cs*(1.0-s.wet); } else { spec += cs; } }
    }
  }
  let amb = ambient(n) * (1.0 - u.voxs.z*0.7);
  let mbao = ao / (1.0 - dif*(1.0-ao)); //
  col += dif*amb*mbao*(1.0-Fc);
  if (food) { col += dif*dif*vec3f(1.0,0.8,0.6)*u.k11.z*(0.4+0.6*ao); }
  let r = reflect(-v, n); let so = sat(ao*1.2 - 0.1 + (1-s.rough)*0.0);
  var rr = r; var occ = so;
  if (i.m == 10u || food) { occ *= mix(0.25, 1.0, wokVis(i.w+n0*0.004, r, 1.0)); } if (i.m == 10u) { occ *= 0.65; }
  spec += (env(rr, s.rough)+cards(i.w, rr, s.rough))*envB(s.f0, s.rough, nv)*occ*(1.0-s.coat*0.7);
  if (s.coat > 0.0) { let rc = reflect(-v, cn); let ce = (env(rc, s.crough)+cards(i.w, rc, s.crough))*envB(vec3f(0.036), s.crough, cnv)*s.coat*occ*select(1.0, u.k10.y, food);
    if (s.wet > 0.0) {
      //
      wspec += ce*u.k12.z*s.wet; spec += ce*(1.0-s.wet);
    } else { spec += ce; }
    if (food) { spec += select(foodGlint(s, i, rc, cnv, occ), dishGlint(s, i, rc, cnv, occ), i.m >= 40u); }
    if (i.m == 10u) { wspec += steelGlint(s, i, rc, cnv, occ); } if (i.m == 27u) { wspec += steelGlint(s, i, rc, cnv, occ)*0.4; } }
  var pool = 1.0; if (i.m >= 12u && !food && i.m != 27u && i.m != 28u && u.k9.w > 0.0) { let dd = length(i.w.xz - u.burn.xz); pool = mix(1.0, 0.25, ss(0.3, 1.1, dd)*u.k9.w); pool = mix(pool, 1.0, 0.5*sat(u.voxs.y)*(1.0-sat(u.voxs.z*3.0))); }
  if (u.voxs.z > 0.0 && i.m >= 12u && !food && i.m != 27u && i.m != 28u && i.w.y < u.burn.y + 0.6) { let dd = length(i.w.xz - u.burn.xz); pool *= (1.0 - u.voxs.z*ss(0.2, 0.6, dd)) * (1.0 - u.voxs.z*0.35*select(0.0, 1.0, i.m == 14u)); }
  if (i.m == 10u) { spec = steelSpec(s, spec, wspec); } if (i.m == 27u) { spec += ladleSheen(s, i, n, v, nv, so); }
  col = (col + min(spec, vec3f(60.0))) * u.amb2.w * pool + s.emit;
  if (u.k3.x > 0.5) { if (u.k3.x < 1.5) { return vec4f(s.alb+s.f0*s.metal, 1)*0.4; } if (u.k3.x < 2.5) { return vec4f(vec3f(ao*ao)*0.2,1); } return vec4f((n*0.5+0.5)*0.3,1); }
  return vec4f(col, 1);
}
`;

export const AO = /* wgsl */ `
struct A { p: vec4f, q: vec4f }; //
@group(0) @binding(0) var<uniform> a: A;
@group(0) @binding(1) var dep: texture_depth_2d;
@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p*2.0-1.0, 0, 1); }
fn P(px: vec2i) -> vec3f { let c = clamp(px, vec2i(0), vec2i(a.p.zw)-1); let z = 0.05/max(textureLoad(dep, c, 0), 1e-6); let s = (vec2f(c)+0.5)/a.p.zw*2.0-1.0; return vec3f(s.x*a.p.x*a.p.y*z, -s.y*a.p.x*z, z); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let c = vec2i(fc.xy); if (textureLoad(dep, c, 0) <= 0.0) { return vec4f(1); }
  let p = P(c); let r = P(c+vec2i(1,0))-p; let l = p-P(c-vec2i(1,0)); let d = P(c+vec2i(0,1))-p; let t = p-P(c-vec2i(0,1));
  let dx = select(l, r, abs(r.z) < abs(l.z)); let dy = select(t, d, abs(d.z) < abs(t.z)); let n = normalize(cross(dy, dx));
  let j = fract(52.9829189*fract(dot(fc.xy + a.q.z*5.588, vec2f(0.06711056,0.00583715))));
  var occ = 0.0;
  for (var s = 0; s < 2; s++) {
    let R = a.q.x * select(1.0, 5.0, s == 1); let px = min(R/(p.z*a.p.x)*a.p.w*0.5, 80.0); var o = 0.0;
    for (var i = 0; i < 10; i++) { let f = (f32(i)+0.5)/10.0; let an = f32(i)*2.39996+j*6.283; let q = P(c+vec2i(vec2f(cos(an),sin(an))*px*f*f+0.5*sign(vec2f(cos(an),sin(an))))) - p;
      let dd = dot(q,q); o += max(dot(q,n)-0.0004, 0.0)/(dd+1e-6)*R*0.25*clamp(1.0-dd/(R*R*2.0),0.0,1.0)*min(1.0, sqrt(dd)/R*4.0+0.3); }
    occ += o/10.0*select(0.6,0.4,s==1);
  }
  return vec4f(clamp(1.0-occ*a.q.y, 0.0, 1.0));
}
`;

export const COPYZ = /* wgsl */ `
@group(0) @binding(0) var dep: texture_depth_2d;
@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p*2.0-1.0, 0, 1); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @builtin(frag_depth) f32 { return textureLoad(dep, vec2i(fc.xy), 0); }
`;

export const ACC = /* wgsl */ `
struct F { a: vec4f, b: vec4f, c: vec4f, d: vec4f }; //
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> f: F;
@group(0) @binding(2) var bl: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p*2.0-1.0, 0, 1); }
@fragment fn facc(@builtin(position) fc: vec4f) -> @location(0) vec4f { var c = textureLoad(src, vec2i(fc.xy), 0); c = select(c, vec4f(0), c != c);
  //
  if (f.a.z > 0.0) { let fl = smoothstep(0.6, 0.85, 1.0 - c.b / max(c.r, 1e-4)) * smoothstep(0.45, 0.7, c.g / max(c.r, 1e-4)); let e = max(c.r - f.a.w, 0.0); c = vec4f(c.rgb * (1.0 + f.a.z * fl * e * e / (0.3 + e)), c.a); }
  return vec4f(min(c.rgb, vec3f(80.0)), clamp(c.a*f.a.y, -12.0, 12.0)) * f.a.x; }
fn tm(x0: vec3f, satn: f32) -> vec3f {
  let x = 0.06 * pow(max(x0 * f.c.rgb, vec3f(0)) / 0.06, vec3f(f.c.w));
  let m1 = mat3x3f(0.842479, 0.0423282, 0.0423756, 0.0784336, 0.878468, 0.0784336, 0.0792237, 0.0791661, 0.879142);
  let m2 = mat3x3f(1.19688, -0.0528968, -0.0529716, -0.0980209, 1.15190, -0.0980435, -0.0990297, -0.0989612, 1.15107);
  var v = clamp((log2(max(m1 * max(x, vec3f(0)), vec3f(1e-10))) + 12.47393) / 16.5, vec3f(0), vec3f(1));
  let x2 = v * v; let x4 = x2 * x2;
  v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
  v = pow(max(v, vec3f(0)), vec3f(1.25));
  v = v + 0.4 * v * v * (1.0 - v);
  let l = dot(v, vec3f(0.2126, 0.7152, 0.0722));
  let o = clamp(m2 * (l + (v - l) * satn * 1.25), vec3f(0), vec3f(1));
  //
  let hot = smoothstep(0.8, 3.0, x0.r) * smoothstep(0.55, 0.85, 1.0 - x0.b / max(x0.r, 1e-4)) * f.a.x;
  let pc = pow(1.0 - exp(-max(x0, vec3f(0)) * 1.1), vec3f(1.0 / 2.2));
  //
  let fl = smoothstep(0.6, 0.85, 1.0 - x0.b / max(x0.r, 1e-4)) * smoothstep(1.0, 3.5, x0.r) * f.d.y;
  let sc = pow(clamp(max(x0, vec3f(0)) * vec3f(0.65, 0.45, 0.7), vec3f(0), vec3f(1)), vec3f(1.0 / 2.2));
  return mix(mix(o, pc, hot), sc, fl);
}
fn hs(p: vec3u) -> f32 { var h = p.x*1664525u + p.y*1013904223u + p.z*747796405u; h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u; return f32(h >> 8u)/16777216.0; }
@fragment fn ffin(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let dim = vec2f(textureDimensions(src)); let uv = fc.xy/dim; let o = uv-0.5;
  var c = textureLoad(src, vec2i(fc.xy), 0).rgb;
  if (f.b.w > 0.0) { c.r = textureSampleLevel(src, smp, 0.5+o*(1.0+f.b.w), 0.0).r; c.b = textureSampleLevel(src, smp, 0.5+o*(1.0-f.b.w), 0.0).b; }
  let b = textureSampleLevel(bl, smp, uv, 0.0).rgb;
  let r = o*vec2f(1.2,1.0); let vig = 1.0 - f.a.w*min(1.0, dot(r,r)*2.2);
  var hdr = mix(c, b, f.a.z);
  if (f.d.x > 0.0) { let warm = smoothstep(0.5, 0.8, 1.0 - b.b / max(b.r, 1e-4)); hdr += max(b - vec3f(0.08), vec3f(0)) * vec3f(1.0, 0.62, 0.4) * f.d.x * warm; }
  var g = tm(hdr*f.a.y*vig, f.b.x);
  let q = vec3u(vec2u(fc.xy), u32(f.b.z)); let n = (hs(q)+hs(q+vec3u(0,0,7919u))+hs(q+vec3u(0,0,104729u))-1.5);
  let l = dot(g, vec3f(0.3,0.6,0.1)); g += n*f.b.y*(0.4+1.6*l*(1.0-l));
  return vec4f(clamp(g, vec3f(0), vec3f(1)), 1);
}
`;

export const FALL = /* wgsl */ `
struct F { a: vec4f, b: vec4f }; //
@group(0) @binding(0) var<uniform> f: F;
@group(0) @binding(1) var dep: texture_depth_2d;
@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p*2.0-1.0, 0, 1); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let z = 0.05/max(textureLoad(dep, vec2i(fc.xy), 0), 1e-6);
  let k = smoothstep(f.a.x, f.a.x + f.a.y, z);
  return vec4f(mix(vec3f(1), f.b.rgb*f.a.z, k), 1);
}`;

const swap = (src, a, b) => {
  if (!src.includes(a)) throw new Error('kitchen shader variant: missing ' + a);
  return src.replace(a, () => b);
};
const cut = (src, from, to, b) => {
  const i = src.indexOf(from),
    j = src.indexOf(to, i);
  if (i < 0 || j < 0) throw new Error('kitchen shader variant: missing ' + from);
  return src.slice(0, i) + b + src.slice(j);
};
const fl = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(+x.toFixed(5)));

export function surfLive(o = {}) {
  const i0 = SURF.indexOf(STEEL + FOOD + DISH),
    i1 = i0 + (STEEL + FOOD + DISH).length;
  let A = SURF.slice(0, i0),
    Z = SURF.slice(i1);
  const nv = Math.max(1, Math.min(8, o.vox ?? 4)),
    np = Math.max(1, Math.min(8, o.pcf ?? 4));
  let tot = 0,
    st = 0.005;
  for (let i = 0; i < 8; i++) {
    tot += st;
    st *= 1.35;
  }
  const g = Math.pow(1.35, 8 / nv),
    s0 = (tot * (g - 1)) / (Math.pow(g, nv) - 1);
  A = cut(
    A,
    'fn voxOD(',
    'fn shadowAt(',
    `fn voxOD(p: vec3f, d: vec3f, L: f32) -> f32 { var od = 0.0; var st = ${fl(s0)}; var t = 0.005 + 0.5 * (st - 0.005); for (var i = 0; i < ${nv}; i++) { od += vox(p + d*t) * st; t += st * ${fl((1 + g) / 2)}; st *= ${fl(g)}; if (t > L) { break; } } return od * u.voxs.x; }\n\n`,
  );
  A = swap(
    A,
    'for (var i = 0; i < 8; i++) { let r = sqrt((f32(i)+0.5)/8.0)*R;',
    `for (var i = 0; i < ${np}; i++) { let r = sqrt((f32(i)+0.5)/${fl(np)})*R;`,
  );
  A = swap(
    A,
    'return a / 8.0;\n}',
    `return a / ${fl(np)};\n}
fn lv_shadow1(k: i32, p: vec3f, n: vec3f) -> f32 {
  let c = u.sh[k] * vec4f(p + n * 0.0012, 1); let s = c.xyz / c.w; let uv = vec2f(s.x*0.5+0.5, 0.5-s.y*0.5);
  if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998)) || s.z > 1.0) { return 1.0; }
  return textureSampleCompareLevel(shT, cmp, uv, k, s.z - 0.0004);
}`,
  );
  if (o.cards)
    A = swap(
      A,
      'for (var k = 0u; k < min(u32(u.res.w), ',
      `for (var k = 0u; k < min(min(u32(u.res.w), ${o.cards | 0}u), `,
    );
  if (o.aoHalf)
    Z = swap(Z, 'textureLoad(aoT, vec2i(i.pos.xy), 0).r', 'textureSampleLevel(aoT, lin, i.pos.xy / u.res.xy, 0.0).r');
  if (o.tsh !== 2)
    Z = swap(
      Z,
      'tsh = max(sh, shadowAt(i32(L.I.w)-1, i.w + l*0.006, n0, j, L.x.w));',
      'tsh = max(sh, mix(sh, lv_shadow1(i32(L.I.w)-1, i.w + l*0.006, n0), 0.8));',
    );
  if (o.minE) Z = swap(Z, 'if (lum(E) < 1e-4) { continue; }', `if (lum(E) < ${fl(o.minE)}) { continue; }`);
  if (o.part === 'food')
    Z = swap(
      Z,
      'let m = i.m; let det = 1.0 - ss(0.0015, 0.006, fw);',
      'let m = i.m; let det = 1.0 - ss(0.0015, 0.006, fw);\n  if (m < 40u) { return foodMat(s, i, n0, v, fw, det); } return dishMat(s, i, n0, v, fw, det);',
    );
  if (o.part === 'hard') Z = swap(Z, 'if (m < 8u || m >= 40u) {', 'if (false) {');
  return A + SURF.slice(i0, i1) + Z;
}

export function aoLive(taps = 6, half = 1) {
  let s = AO;
  taps = Math.max(1, Math.min(10, taps | 0));
  if (half) s = swap(s, 'let c = vec2i(fc.xy);', 'let c = min(vec2i(fc.xy) * 2, vec2i(a.p.zw) - 1);');
  s = swap(
    s,
    'for (var i = 0; i < 10; i++) { let f = (f32(i)+0.5)/10.0;',
    `for (var i = 0; i < ${taps}; i++) { let f = (f32(i)+0.5)/${fl(taps)};`,
  );
  return swap(s, 'occ += o/10.0*', `occ += o/${fl(taps)}*`);
}

export const ACC_LIVE = swap(
  swap(
    ACC,
    'var c = textureLoad(src, vec2i(fc.xy), 0).rgb;',
    `var c = textureLoad(src, vec2i(fc.xy), 0).rgb;
  if (f.d.z > 0.0) { c = lv_aa(c, uv, 1.0 / dim, f.d.z); }`,
  ),
  '@fragment fn ffin(',
  `
fn lv_l(c: vec3f) -> f32 { let l = dot(c, vec3f(0.3, 0.6, 0.1)) * f.a.y; return l / (1.0 + l); }
fn lv_aa(c: vec3f, uv: vec2f, e: vec2f, k: f32) -> vec3f {
  let m0 = lv_l(c);
  let m1 = lv_l(textureSampleLevel(src, smp, uv + e * vec2f(-1, -1), 0.0).rgb);
  let m2 = lv_l(textureSampleLevel(src, smp, uv + e * vec2f(1, -1), 0.0).rgb);
  let m3 = lv_l(textureSampleLevel(src, smp, uv + e * vec2f(-1, 1), 0.0).rgb);
  let m4 = lv_l(textureSampleLevel(src, smp, uv + e * vec2f(1, 1), 0.0).rgb);
  let mn = min(m0, min(min(m1, m2), min(m3, m4))); let mx = max(m0, max(max(m1, m2), max(m3, m4)));
  if (mx - mn <= max(0.04, mx * 0.12)) { return c; }
  var dir = vec2f(-((m1 + m2) - (m3 + m4)), (m1 + m3) - (m2 + m4));
  let red = max((m1 + m2 + m3 + m4) * 0.03, 0.008);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), vec2f(-6), vec2f(6)) * e;
  let A = 0.5 * (textureSampleLevel(src, smp, uv - dir / 6.0, 0.0).rgb + textureSampleLevel(src, smp, uv + dir / 6.0, 0.0).rgb);
  let B = A * 0.5 + 0.25 * (textureSampleLevel(src, smp, uv - dir * 0.5, 0.0).rgb + textureSampleLevel(src, smp, uv + dir * 0.5, 0.0).rgb);
  let mb = lv_l(B);
  return mix(c, select(B, A, mb < mn || mb > mx), k);
}
@fragment fn ffin(`,
);

export const COMMON_WGSL = COMMON;
