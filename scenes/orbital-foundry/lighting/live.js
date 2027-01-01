//
//
import { LT_MATH, LT_TRACE, LT_UNIF, LT_ENV, LT_CACHE, LT_LIGHTFN } from './wgsl.js';
import { CLEAN_COMMON, CLEAN_TRACE } from './clean.js';
import { RISE_COMMON } from './rise.js';
import { NGLOW, GLOW_CODE } from './work.js';
import { YARD_DECL, YARD_COMMON, YARD_TRACE, YARD_SHADE } from './yardlight.js';
export const MAXLIVE = 40;
export const COMMONLIVE =
  LT_MATH +
  LT_UNIF +
  LT_LIGHTFN +
  /* wgsl */ `
struct LtF { cam: vec4f, right: vec4f, up: vec4f, fwd: vec4f, res: vec4f, jit: vec4f, k0: vec4f, k1: vec4f, k2: vec4f, rig: array<vec4f, 14>, lights: array<LtLight, ${MAXLIVE}>, k6: array<vec4f, 10>, tier: array<vec4f, ${MAXLIVE}>, glow: array<vec4f, ${NGLOW * 4}>${YARD_DECL} }
//                                                                                             
//                                                                                                                                                                        
struct LtG { d: f32, n: vec3f, rough: f32, alb: vec3f, metal: f32, emi: vec3f, ao: f32, sunK: f32, moving: bool }
@group(0) @binding(0) var<uniform> ltU: LtU;
@group(0) @binding(1) var<uniform> ltF: LtF;
//                                                                      
//                                                                       
//                                                                    
//                                                   
//                                                                         
//                                                                                    
fn ltK(i: i32) -> vec4f { return ltU.grpC[8 + i]; }
//                                                                                                    
fn ltK5() -> vec4f { return ltU.grpC[5]; }
//                                    
fn ltGlow() -> vec3f { return ltU.grpC[6].rgb; }
fn ltCool(c: vec3f) -> vec3f { let k = ltK5().z; return c * vec3f(1.0 - k, 1.0 + k * 0.1, 1.0 + k * 1.6); }
fn ltSat(c: vec3f, s: f32) -> vec3f { let l = ltLum(c); return max(l + (c - l) * s, vec3f(0)); }
fn ltIndLook(E0: vec3f) -> vec3f { let k = ltK(0); let E = ltSat(E0 * k.x, k.y); return E * clamp(pow(max(ltLum(E), 1e-6) / ltK(1).x, k.w - 1.0), 0.5, 2.2); }
fn ltSkyRefl(c: vec3f) -> vec3f { return ltSat(ltCool(c), ltK(0).y) * (ltU.g0.x * ltK(2).x); }
fn ltSunC() -> vec3f { return ltU.sunC.rgb * ltK(2).y; }
fn ltView(px: vec2f) -> vec3f { let q = vec2f(px.x * ltF.res.z * 2.0 - 1.0, 1.0 - px.y * ltF.res.w * 2.0) - ltF.jit.xy; return ltF.fwd.xyz + ltF.right.xyz * q.x * ltF.right.w + ltF.up.xyz * q.y * ltF.up.w; }
fn ltProj(p: vec3f) -> vec3f { let z = dot(p, ltF.fwd.xyz); let q = vec2f(dot(p, ltF.right.xyz) / ltF.right.w, dot(p, ltF.up.xyz) / ltF.up.w) / max(z, 1e-4) + ltF.jit.xy; return vec3f((q.x * 0.5 + 0.5) * ltF.res.x, (0.5 - q.y * 0.5) * ltF.res.y, z); }
fn ltFoot(d: f32) -> f32 { return d * 2.0 * ltF.up.w * ltF.res.w; }
fn ltIgn(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn ltGgx(nh: f32, a: f32) -> f32 { let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (LT_PI * d * d); }
fn ltSmith(nv: f32, nl: f32, a: f32) -> f32 { let a2 = a * a; return 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4); }
fn ltFres(f0: vec3f, c: f32) -> vec3f { return f0 + (1.0 - f0) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
//                                                  
fn ltEnvBrdf(f0: vec3f, r: f32, nv: f32) -> vec3f {
  let q = r * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y; return f0 * (a * -1.04 + q.z) + (a * 1.04 + q.w);
}
fn ltBrdf(n: vec3f, v: vec3f, l: vec3f, dif: vec3f, metal: f32, f0: vec3f, a: f32) -> vec3f {
  let nl = dot(n, l); if (nl <= 0.0) { return vec3f(0); }
  let nv = max(dot(n, v), 1e-3); let h = normalize(l + v); let vh = dot(h, v);
  let fr = ltFres(f0, vh); let fd = ltFres(vec3f(0.04), vh).x;
  return (dif * ((1.0 - fd) / LT_PI) + min(ltGgx(max(dot(n, h), 0.0), a) * ltSmith(nv, nl, a), 60.0) * fr) * nl;
}
fn ltRough(g: LtG) -> f32 { return clamp(g.rough * ltF.k1.z, 0.06, 1.0); }
fn ltReflW(g: LtG, v: vec3f) -> f32 {
  let r = ltRough(g); let e = ltMax(ltEnvBrdf(mix(vec3f(0.04), g.alb, g.metal), r, max(dot(g.n, v), 1e-3)));
  return (1.0 - smoothstep(ltF.k0.x * 0.6, ltF.k0.x, r)) * smoothstep(0.04, 0.1, e) * ltF.k0.y;
}
//                                                                                                                                     
fn ltIsMelt(L: LtLight) -> bool { return L.d.w < -2.5 && L.d.w > -3.5; }
fn ltLive(L: LtLight, x: vec3f, n: vec3f) -> LtLs {
  var o: LtLs;
  if (L.d.w < -1.5 && L.d.z == 0.0) { //            
    let a = L.a.xyz - x; let d2 = dot(a, a); o.dist = sqrt(d2); o.l = a / max(o.dist, 1e-4);
    var x4 = d2 / (L.a.w * L.a.w); x4 *= x4; let w = clamp(1.0 - x4, 0.0, 1.0); o.E = L.c.rgb * (w * w / (d2 + L.b.w * L.b.w));
  } else { o = ltSample(L, x, n); if (o.dist == 0.0) { return o; } }
  if (L.d.w < -3.5 && ltK(4).w > 0.0) { o.E *= exp(-ltK(4).w * o.dist / L.a.w); }
  //                             
  if (L.d.w < -3.5 && L.d.z == 0.0 && L.d.x > 0.0) { let q = o.dist / L.d.x; o.E /= 1.0 + q * q; }
  if (ltIsMelt(L) && ltK5().y > 0.0) { let q = o.dist * ltK5().y / L.a.w; o.E /= 1.0 + q * q; }
  let cap = ltK(1).z; if (cap > 0.0) { o.E /= 1.0 + ltLum(o.E) / cap; }
  return o;
}
//                                                                    
//                                                                                                  
//                                                                                                            
//                                                                                                                         
//                                                                      
fn ltRigOn() -> bool { return ltF.rig[13].w > 0.5; }
${RISE_COMMON}
fn ltRigLocal(p: vec3f) -> vec3f { let q = p - vec3f(ltF.rig[0].w, ltF.rig[1].w, ltF.rig[2].w); return vec3f(dot(q, ltF.rig[0].xyz), dot(q, ltF.rig[1].xyz), dot(q, ltF.rig[2].xyz)); }
fn ltRigMask(p: vec3f, inst: u32) -> f32 {
  let want = u32(ltF.rig[3].x); if (want != 0u) { return select(0.0, 1.0, inst == want); }
  let q = abs(ltRigLocal(p)); return 1.0 - smoothstep(0.95, 1.2, max(length(q.xz) * 0.92, q.y));
}
fn ltRigInd(E: vec3f, p: vec3f, m: f32) -> vec3f {
  let k = ltF.rig[3]; let c = ltF.rig[5].w * (1.0 - m);
  let s = mix(mix(k.z, k.y * 0.8 + k.z * 0.2, smoothstep(1.9, 1.1, length(ltRigLocal(p)))), k.y, m);
  return E * s * vec3f(1.0 - c, 1.0, 1.0 + c * 1.4);
}
//                                              
fn ltRigE(i: i32, p: vec3f, m: f32) -> LtLs {
  var o: LtLs; let A = ltF.rig[6 + i * 2]; let B = ltF.rig[7 + i * 2]; let dv = A.xyz - p; o.dist = max(length(dv), 1.0); o.l = dv / o.dist;
  let sp = ltF.rig[5].x; let x = o.dist / A.w; o.E = B.rgb * (min((1.0 + sp) / (x * x + sp), 1.8) * m); return o;
}
//                                                                
fn ltOctN(n: vec3f) -> f32 { let q = floor(ltOct(n) * 31.99); return q.x * 32.0 + q.y; }
fn ltUnOctN(f: f32) -> vec3f { let x = floor(f / 32.0); return ltUnoct((vec2f(x, f - x * 32.0) + 0.5) / 32.0); }
//                                                            
fn ltSpill(L: LtLight, x: vec3f, n: vec3f) -> LtLs {
  var o: LtLs; o.E = vec3f(0); o.l = vec3f(0, 1, 0); o.dist = 0.0;
  let seg = L.b.xyz - L.a.xyz; let sl2 = max(dot(seg, seg), 1e-6); let R = L.d.y; let r0 = L.d.x;
  let q0 = L.a.xyz + seg * clamp(dot(x - L.a.xyz, seg) / sl2, 0.0, 1.0) - x; let rr = dot(q0, q0);
  if (rr >= R * R) { return o; }
  let r = sqrt(rr);
  let t = mix(clamp(dot(x + n * r - L.a.xyz, seg) / sl2, 0.0, 1.0), 0.5, 0.2);
  let q = L.a.xyz + seg * t - x + n * 1e-3; o.dist = length(q); o.l = q / o.dist;
  let u = r / R; let w = clamp(1.0 - u * u * u, 0.0, 1.0);
  o.E = L.c.rgb * (ltK(3).x * w * w / (rr + r0 * r0));
  return o;
}
` +
  CLEAN_COMMON +
  YARD_COMMON;

//
// fn hostG(px: vec2i) -> LtG ; fn hostD(px: vec2i) -> f32 ( >1e8 sky ) ; fn hostSun(wp, n) -> f32 ; fn hostSun1(wp, n) -> f32
//
export const traceCode = (host) =>
  COMMONLIVE +
  LT_TRACE(0, 2) +
  LT_CACHE(0, 4) +
  LT_ENV(0, 6) +
  host +
  /* wgsl */ `
@group(0) @binding(8) var o0: texture_storage_2d<rgba16float, write>;
@group(0) @binding(9) var o1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(10) var o2: texture_storage_2d<rgba16float, write>;
@group(0) @binding(11) var<storage, read> ltEmit: array<vec4f>;
${CLEAN_TRACE}
fn hitRad(h: LtRay, o: vec3f, d: vec3f) -> vec3f {
  let pr = ltPrims[h.id]; let q = o + d * h.t; let al = unpack4x8unorm(pr.alb).rgb;
  var E = ltSat(ltIndLook(ltIrr1(q + (fract(q * 0.37 + d.yzx) - 0.5) * ltF.k2.w, h.n)), 0.6); let c = dot(h.n, ltU.sun.xyz);
  if (c > 0.0) { E += ltSunC() * (c * hostSun1(q, h.n) / LT_PI); }
  var L = ltSat(al, 0.6) * E; if (pr.em > 0u) { let e = ltEmit[pr.em - 1u].rgb; L += e / (1.0 + ltLum(e) / max(ltK5().x, 1e-3)); }
  return L;
}
fn ltRigRest() -> f32 { return mix(1.0, ltF.rig[3].z, 0.7); }
//                                                                                                  
//                                                                                     
fn pickB(a: f32, b: f32, ia: i32, ib: i32, u: f32) -> bool {
  if (b <= 0.0) { return false; }
  let first = ltF.tier[ia].w > ltF.tier[ib].w || (ltF.tier[ia].w == ltF.tier[ib].w && ia < ib);
  let s = select(b, a, first) / (a + b); return (u < s) != first;
}
fn visTo(o: vec3f, v: vec3f, stop: f32) -> f32 { let vl = length(v); if (vl <= stop) { return 1.0; } return ltVisL(o, v / vl, vl - stop); }
${YARD_TRACE}
@compute @workgroup_size(8, 8) fn trace_(@builtin(global_invocation_id) gid: vec3u) {
  let dim = textureDimensions(o0); if (any(gid.xy >= dim)) { return; }
  let div = i32(ltF.jit.w); let mx = vec2i(ltF.res.xy) - 1; let px = min(vec2i(gid.xy) * div + div / 2, mx);
  let d = hostD(px);
  if (d > 1e8) { textureStore(o0, gid.xy, vec4f(0)); textureStore(o1, gid.xy, vec4f(0, 0, 0, 60000.0)); textureStore(o2, gid.xy, vec4f(1, 1, 1, 0)); return; }
  let g = hostG(px); let ray = ltView(vec2f(px) + 0.5); let p = ray * d; let wp = p + ltF.cam.xyz; let rd = normalize(ray); let n = g.n;
  let fw = ltFoot(d);
  //                                                                                             
  let tf = select(ltF.fwd.w, 0.0, ltClean() || ltF.yd[2].w > 0.5);
  let jit = fract(ltIgn(vec2f(gid.xy)) + tf * 0.618034);
  let jit2 = fract(ltIgn(vec2f(gid.yx) + 23.0) + tf * 0.754877);
  var E: vec3f; var open = 1.0; let clean = ltClean(); let R0 = normalize(reflect(rd, n) + n * 0.03);
  var lobe = vec4f(0);
  if (clean) {
    let c0 = ltK6(0); let cell = ltF.k2.w;
    //                                                                   
    let Fd = ltField(wp + n * cell * 1.5, n, R0);
    var Es0 = Fd.en; var Rs0 = Fd.rn; open = Fd.on;
    if (!g.moving) { let I = ltIrradiance(wp, n); let mk = mix(1.0, c0.y, I.w);
      Es0 = mix(I.E * ltK6(6).w, Fd.en, mk); Rs0 = mix(I.resp, Fd.rn, mk * 0.5); open = mix(I.open, Fd.on, mk); }
    E = Es0 + Rs0;
    let c1 = ltK6(1); let skyR = ltEnvIrr(R0) * ltU.g0.x * Fd.orr;
    let lf = clamp((open + 0.1) / (Fd.on + 0.1), 0.4, 1.5); let vis = max(clamp(pow(max(Fd.orr * lf, 1e-4), ltK6(4).w) * c1.z, 0.0, 1.0), c1.w);
    let bnc = ltSat(ltIndLook(max(Fd.er - skyR, vec3f(0))), c0.w) / max(1.0 - Fd.orr, 0.4);
    lobe = vec4f(bnc * (1.0 - vis) * ltK(4).y + E * 0.15 * ltK(4).y, vis);
  } else if (g.moving) { E = ltProbe(wp, n); } else {
    let an = jit2 * 6.2832; let I = ltIrradiance(wp + ltOnb(n) * vec3f(cos(an), sin(an), 0.0) * (ltF.k2.w * 0.25 * sqrt(jit)), n); E = I.E + I.resp; open = I.open;
    if (i32(ltF.k1.y) == 8) { E = ltDbg * 0.3; } }
  // leave from the geometric surface where bump normals disagree with it
  let pxr = min(px + vec2i(1, 0), mx); let pxl = max(px - vec2i(1, 0), vec2i(0)); let pxd = min(px + vec2i(0, 1), mx); let pxu = max(px - vec2i(0, 1), vec2i(0));
  let dr = hostD(pxr); let dl = hostD(pxl); let ddn = hostD(pxd); let du = hostD(pxu);
  let ex = select(p - ltView(vec2f(pxl) + 0.5) * dl, ltView(vec2f(pxr) + 0.5) * dr - p, abs(dr - d) < abs(dl - d));
  let ey = select(p - ltView(vec2f(pxu) + 0.5) * du, ltView(vec2f(pxd) + 0.5) * ddn - p, abs(ddn - d) < abs(du - d));
  var ng = cross(ey, ex); let ngl = length(ng); ng = select(n, ng / max(ngl, 1e-30), ngl > 1e-12 && max(length(ex), length(ey)) < fw * 20.0);
  if (dot(ng, rd) > 0.0) { ng = -ng; }
  if (dot(ng, n) < 0.5) { ng = n; }
  let lift = max(fw * 1.5, ltF.k2.x); let o = wp + ng * lift;
  let rigOn = ltRigOn(); var rm = 0.0; var rb = 0; if (rigOn) { rm = ltRigMask(p, hostInst(px)); rb = min(i32(ltF.rig[4].w), 2); }
  let nl = min(i32(ltF.cam.w), ${MAXLIVE});
  let k0 = ltK(0); let k2 = ltK(2); let k3 = ltK(3); let k4 = ltK(4);
  let rays = ltF.k0.z; let cut = ltU.g1.w * 25.0;
  //                                                                                                     
  //                                                                  
  var w0 = 0.0; var w1 = 0.0; var w2 = 0.0; var i0 = -1i; var i1 = -1i;
  var m0 = 0.0; var m1 = 0.0; var m2 = 0.0; var j0 = -1i; var j1 = -1i;
  if (rays > 0.0) { for (var i = 0; i < nl; i++) {
    let L = ltF.lights[i];
    if (ltIsMelt(L)) {
      var w = ltLum(ltSample(L, p, n).E); if (k3.x > 0.0) { w += ltLum(ltSpill(L, p, n).E); }
      if (w > m0) { m2 = m1; m1 = m0; j1 = j0; m0 = w; j0 = i; } else if (w > m1) { m2 = m1; m1 = w; j1 = i; } else if (w > m2) { m2 = w; }
      continue; }
    let dv = L.a.xyz - p; if (all(L.a.xyz == L.b.xyz) && dot(dv, dv) >= L.a.w * L.a.w) { continue; }
    let s = ltSample(L, p, n); let w = ltLum(s.E) * max(dot(n, s.l), 0.0);
    if (w > w0) { w2 = w1; w1 = w0; i1 = i0; w0 = w; i0 = i; } else if (w > w1) { w2 = w1; w1 = w; i1 = i; } else if (w > w2) { w2 = w; }
  } }
  var V = vec3f(1); let ph = jit2 * 6.2832; let disk = vec3f(cos(ph), sin(ph), 0.0);
  let pick = fract(ltIgn(vec2f(f32(gid.x), f32(gid.y) * 1.37) + vec2f(57.0, 113.0)) + tf * 0.414214);
  if (w0 > cut && !(rb > 0 && rm > 0.05)) {
    let fl = select(1e30, max(max(w2, cut), w0 * 0.2), rays > 1.0); var acc = 0.0; var ws = 0.0;
    {
      let sb = pickB(max(w0 - fl, w0 * 0.05), select(w1 - fl, 0.0, i1 < 0), i0, max(i1, 0), pick);
      let ww = 1.0; let L = ltF.lights[select(i0, i1, sb)]; let s = ltSample(L, p, n); var tgt = s.l * s.dist; let seg = L.b.xyz - L.a.xyz;
      if (dot(seg, seg) > 1e-6) { tgt = mix(tgt, L.a.xyz + seg * jit - p, 0.6); } else { tgt += ltOnb(s.l) * disk * L.b.w * 0.5 * sqrt(jit); }
      acc += visTo(o, tgt, max(L.c.w, fw * 2.0)) * ww; ws += ww;
    }
    if (ws > 0.0) { V.x = mix(1.0, acc / ws, smoothstep(cut, cut * 3.0, w0)); }
  }
  if (rb > 0 && rm > 0.05 && rays > 0.0) {
    //                                                     
    let reachR = ltF.rig[3].w * 1.2; V = vec3f(1);
    let a0 = ltRigE(0, p, rm); if (dot(n, a0.l) > -ltF.rig[7].w) { V.x = visTo(o + ng * lift * 2.0, (normalize(a0.l + ltOnb(a0.l) * disk * 0.12 * sqrt(jit))) * reachR, 0.0); }
    if (rb > 1) { let a1 = ltRigE(1, p, rm); if (dot(n, a1.l) > -ltF.rig[9].w) { V.y = visTo(o + ng * lift * 2.0, normalize(a1.l + ltOnb(a1.l) * disk * 0.15 * sqrt(jit2)) * reachR, 0.0); } }
    m0 = 0.0;
  }
  if (m0 > cut * 2.0) {
    let fl = max(max(m2, cut * 2.0), m0 * 0.15); var acc = vec2f(0); var ws = 0.0;
    //                                                                               
    let side = i32(gid.x + gid.y) & 1;
    {
      let wt = 1.0; let sb = pickB(max(m0 - fl, m0 * 0.05), select(m1 - fl, 0.0, j1 < 0), j0, max(j1, 0), pick);
      let L = ltF.lights[select(j0, j1, sb)]; let seg = L.b.xyz - L.a.xyz; let s = ltSample(L, p, n);
      var v = vec2f(1);
      if (k3.x <= 0.0) {
        if (s.dist > 0.0) { let r = visTo(o, mix(s.l * s.dist, L.a.xyz + seg * jit - p, 0.6), max(L.c.w, fw * 2.0)); v = vec2f(r); }
      } else {
        let sp = ltSpill(L, p, n);
        var tg = select(L.a.xyz - p, sp.l * sp.dist, sp.dist > 0.0);
        let stopS = max(L.c.w * 1.5, length(tg) * k3.z); let stopD = max(L.c.w, fw * 2.0);
        var td = tg; var us = 1.0;
        if (s.dist > 0.0) { td = mix(s.l * s.dist, L.a.xyz + seg * jit - p, 0.6); us = 1.0 - smoothstep(cut, cut * 4.0, ltLum(s.E)); }
        let ts = mix(tg, L.a.xyz + seg * jit2 - p, 0.6) + ltOnb(normalize(tg + vec3f(1e-4))) * disk * L.d.x * 0.3;
        if (us >= 1.0) { v = vec2f(visTo(o + ng * lift, ts, stopS)); }
        else if (side == 0) { v = vec2f(visTo(o, mix(td, ts, us), mix(stopD, stopS, us))); }
        else { let r = visTo(o + ng * lift, ts, stopS); v = vec2f(r); }
      }
      acc += v * wt; ws += wt;
    }
    if (ws > 1e-6) { let r = mix(vec2f(1), acc / ws, smoothstep(cut * 2.0, cut * 6.0, m0)); V.y = r.x; V.z = r.y; }
  }
  let held = rb > 0 && rm > 0.05; if (ydOn()) { V = ydVis(V, o, p, n, disk, jit, cut, w0, held); }
  if (rsOn() && !held) { V.x = 1.0; if (rays > 0.0 && rsC(n) > 0.0 && rsAt(p) > 0.0) { let L0 = ltF.k6[2].xyz; V.x = visTo(o + ng * (lift * 2.0 + 1.5), normalize(L0 + ltOnb(L0) * disk * 0.04 * sqrt(jit)), ltF.k6[7].y); } }
  //                                                           
  var Es = E; let skyI = ltEnvIrr(n) * ltU.g0.x; let skyPart = min(Es, skyI) * 0.8;
  if (k0.z > 0.0) { Es = max(Es + k0.z * (skyPart / max(skyI, vec3f(1e-5)) * ltEnvL(n, 4) * ltU.g0.x - skyPart), vec3f(0)); }
  Es = max(Es - skyPart + ltCool(skyPart), vec3f(0));
  var Ei = ltIndLook(Es) * ltPlanet(); var skyL = ltIndLook(skyPart);
  if (clean) { Ei = ltSat(Ei / ltPlanet(), ltK6(0).w) * ltPlanet(); lobe *= vec4f(mix(vec3f(1), ltPlanet(), 0.5), 1.0);
    let oc = ltK6(6);
    if (oc.x > 0.0) {
      //                                                                        
      let Rr_ = max(oc.y * ltF.k2.w, fw * 30.0); let ax = normalize(ng + ltK6(2).xyz * 0.6); var hid = 0.0; let Bo = ltOnb(ng);
      for (var i = 0; i < 4; i++) {
        let an = (f32(i) + jit2) * 1.5708 + 0.3; let rr = 0.35 + 0.15 * f32((i * 3 + i32(gid.x)) & 3);
        let dir = normalize(Bo * vec3f(cos(an) * rr, sin(an) * rr, sqrt(1.0 - rr * rr)) + (ax - ng));
        for (var j = 0; j < 2; j++) {
          let ln = Rr_ * (0.25 + 0.55 * f32(j) + 0.3 * fract(jit + f32(i) * 0.37)); let q = ltProj(p + ng * fw * 3.0 + dir * ln);
          if (q.z > 0.0 && all(q.xy >= vec2f(0)) && all(q.xy < ltF.res.xy)) { let dz = q.z - hostD(vec2i(q.xy)); if (dz > fw * 2.0) { hid += (1.0 - smoothstep(Rr_ * 0.7, Rr_ * 1.6, dz)) * 0.125; } }
        }
      }
      let kee = max(1.0 - oc.x * hid * 1.6, 0.25); Ei *= kee; lobe *= mix(1.0, kee, 0.7);
    }
  }
  if (rigOn) { Ei = ltRigInd(Ei, p, rm); skyL = ltRigInd(skyL, p, rm);
    let dm = ltF.rig[10]; if (ltF.rig[11].w > 0.0) { let c = clamp(dot(n, dm.xyz) * 0.75 + 0.25, 0.0, 1.0);
      let add = ltF.rig[11].rgb * (select(1.0, mix(0.5, 1.0, rsAt(p)), rsOn()) * c * c * mix(dm.w, 1.0, rm) * mix(0.55, 1.0, clamp(open * 2.0, 0.0, 1.0))); Ei += add; skyL += add; } } if (i32(ltF.k1.y) == 8) { Ei = E; }
  if (clean) { textureStore(o0, gid.xy, vec4f(min(lobe.rgb, vec3f(50.0)), lobe.w)); } else {
  let R = R0; let rough = ltRough(g); let a = rough * rough;
  var other = (max(Ei - skyL, vec3f(0)) + Ei * 0.15) * k4.y;
  var ov = clamp(open * 1.4, 0.0, 1.0);
  let rw = ltReflW(g, -rd);
  let spread = select(min(a, 0.4) * 0.7, a * 0.5, rw > 0.0) * sqrt(jit);
  let r2 = normalize(R + ltOnb(R) * disk * spread); let Rr = select(normalize(R + n * 0.1), r2, dot(r2, n) > 0.02);
  var sky = ltSkyRefl(ltEnv(R, rough)); if (rigOn) { sky *= mix(ltRigRest(), ltF.rig[3].y, rm); }
  let e0 = ltMax(ltEnvBrdf(mix(vec3f(0.04), g.alb, g.metal), rough, max(dot(n, -rd), 0.05)));
  let open2 = rw <= 0.0 && ltF.k2.z > 0.0 && ltLum(sky) * e0 > 0.03;
  if (rw > 0.0 || open2) {
    let ro = select(o + ng * lift, o, rw > 0.0);
    let h = ltTraceL(ro, Rr, select(ltF.k0.w * 0.4, ltF.k0.w, rw > 0.0), rw <= 0.0);
    let miss = h.id == 0xffffffffu;
    if (rw <= 0.0) { ov = select(0.0, 1.0, miss); } else if (miss) { ov = mix(ov, 1.0, rw); } else { let hr = min(hitRad(h, ro, Rr), vec3f(24.0)); ov *= 1.0 - rw; other = mix(other, hr / (1.0 + ltLum(hr) * 0.6), rw * mix(1.0, 0.6, smoothstep(0.2, 0.45, rough))); }
  }
  //                                               
  let fine = smoothstep(0.2, 0.6, rw);
  textureStore(o0, gid.xy, vec4f(other * (1.0 - ov) + sky * ov * (1.0 - fine), ov * fine)); }
  //                                                             
  for (var i = 0; i < nl; i++) {
    let left = 1.0 - ltF.tier[i].x; if (left <= 0.0) { continue; }
    let Lt = ltF.lights[i]; let dv = Lt.a.xyz - p; let Rg = Lt.a.w + Lt.d.z; if (Lt.d.w < -1.5 && dot(dv, dv) >= Rg * Rg) { continue; }
    let s = ltLive(Lt, p, n); let c = dot(n, s.l); if (c <= 0.0) { continue; }
    Ei += s.E * (left * c / LT_PI * mix(ltK(1).y, 1.0, select(select(V.x, 0.6, rsOn()), V.y, ltIsMelt(Lt))));
  }
  if (ydOn()) { Ei += ydLow(p, n, V, held); }
  textureStore(o1, gid.xy, vec4f(min(Ei, vec3f(2000.0)), min(d, 59000.0)));
  textureStore(o2, gid.xy, vec4f(V, ltOctN(n)));
}`;

//
export const filterCode =
  COMMONLIVE +
  /* wgsl */ `
@group(0) @binding(8) var i0: texture_2d<f32>;
@group(0) @binding(9) var i1: texture_2d<f32>;
@group(0) @binding(10) var i2: texture_2d<f32>;
@group(0) @binding(11) var f0_: texture_storage_2d<rgba16float, write>;
@group(0) @binding(12) var f1_: texture_storage_2d<rgba16float, write>;
@group(0) @binding(13) var f2_: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn filter_(@builtin(global_invocation_id) gid: vec3u) {
  let dim = textureDimensions(f0_); if (any(gid.xy >= dim)) { return; }
  let c = vec2i(gid.xy); let c1 = textureLoad(i1, c, 0); let c2 = textureLoad(i2, c, 0);
  if (c1.w >= 59500.0) { textureStore(f0_, c, vec4f(0)); textureStore(f1_, c, c1); textureStore(f2_, c, c2); return; }
  let n = ltUnOctN(c2.w); let tol = 1.0 / (c1.w * 0.025 + ltFoot(c1.w) * 3.0);
  var A = vec4f(0); var B = vec3f(0); var C = vec3f(0); var wa = 0.0; var wb = 0.0; var wc = 0.0;
  for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) {
    if (abs(i) == 2 && abs(j) == 2) { continue; }
    let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(dim) - 1);
    let s1 = textureLoad(i1, q, 0); if (s1.w >= 59500.0) { continue; }
    let s2 = textureLoad(i2, q, 0); let dd = (s1.w - c1.w) * tol; let r2 = f32(i * i + j * j);
    let nlw = ltUnOctN(s2.w); let nd = max(dot(nlw, n), 0.0); let n2 = nd * nd; let e = (exp(-dd * dd) + 1e-6) * (0.03 + n2 * n2) + select(0.0, 1e-4, r2 == 0.0);
    var w = e * exp(-r2 * 0.45); let w2 = e * exp(-r2 * 0.8); var w3 = w2 * (n2 + 0.05);
    if (ltClean()) { let sp = ltK6(3).y; w = (exp(-dd * dd / (1.0 + sp)) + 1e-6) * (0.1 + n2 * n2) * exp(-r2 * 0.45 / sp); w3 = (exp(-dd * dd * 0.3) + 1e-6) * (0.2 + n2) * exp(-r2 * 0.3); }
    B += s1.rgb * w; wb += w; C += s2.xyz * w2; wc += w2; A += textureLoad(i0, q, 0) * w3; wa += w3;
  } }
  textureStore(f0_, c, A / wa); textureStore(f1_, c, vec4f(B / wb, c1.w)); textureStore(f2_, c, vec4f(C / wc, c2.w));
}`;

export const shadeCode = (host, hooks) =>
  COMMONLIVE +
  LT_ENV(0, 6) +
  host +
  /* wgsl */ `
@group(0) @binding(8) var t0: texture_2d<f32>;
@group(0) @binding(9) var t1: texture_2d<f32>;
@group(0) @binding(10) var t2: texture_2d<f32>;
@group(0) @binding(11) var out_: texture_storage_2d<rgba16float, write>;
${hooks.decl}
fn dAt(q: vec2f) -> f32 { return hostD(clamp(vec2i(q), vec2i(0), vec2i(ltF.res.xy) - 1)); }
fn contact(p: vec3f, n: vec3f, L: vec3f, fw: f32, cl: f32, jit: f32, N: i32) -> f32 {
  for (var i = 0; i < min(N, 12); i++) { let tt = cl * (f32(i) + jit) / f32(N) + fw; let q = ltProj(p + n * fw + L * tt);
    if (q.z <= 0.0 || any(q.xy < vec2f(0)) || any(q.xy >= ltF.res.xy)) { break; }
    let dz = q.z - dAt(q.xy); if (dz > fw * 0.8 && dz < cl * 0.35) { return smoothstep(0.3, 1.0, tt / cl); } }
  return 1.0;
}
${GLOW_CODE}
${YARD_SHADE}
@compute @workgroup_size(8, 8) fn shade_(@builtin(global_invocation_id) gid: vec3u) {
  if (any(vec2f(gid.xy) >= ltF.res.xy)) { return; }
  let px = vec2i(gid.xy); let fc = vec2f(gid.xy) + 0.5; let d = hostD(px); let ray = ltView(fc); let rd = normalize(ray);
  if (d > 1e8) { HOST_SKY return; }
  let g = hostG(px); hkBegin(px); let n = g.n; let rough = ltRough(g); let a = rough * rough;
  let dif = g.alb * (1.0 - g.metal); let f0 = mix(vec3f(0.04), g.alb, g.metal);
  let v = -rd; let p = ray * d; let wp = p + ltF.cam.xyz; let fw = ltFoot(d); let nv = max(dot(n, v), 1e-3);
  let jit = fract(ltIgn(fc) + ltF.fwd.w * 0.618034);
  let k1 = ltK(1); let k2 = ltK(2); let k3 = ltK(3); let k4 = ltK(4);
  //                                               
  let div = ltF.jit.w; let hp = (fc - 0.5 - floor(div / 2.0)) / div; let hb = floor(hp); let hf = hp - hb; let lim = vec2i(textureDimensions(t1)) - 1;
  var nLow = vec3f(0); var Ei = vec3f(0); var ws = 0.0; var V = vec3f(0); var Rc = vec4f(0); var best = 1e9; var bf = vec3f(0); var bv = vec3f(1); var br = vec4f(0);
  let tol = 1.0 / (d * 0.02 + fw * 2.0);
  for (var j = 0; j < 4; j++) {
    let o = vec2i(j & 1, j >> 1); let cc = clamp(vec2i(hb) + o, vec2i(0), lim);
    let s1 = textureLoad(t1, cc, 0); if (s1.w >= 59500.0) { continue; }
    let s2 = textureLoad(t2, cc, 0); let s0 = textureLoad(t0, cc, 0);
    let dd = abs(s1.w - d) * tol; if (dd < best) { best = dd; bf = s1.rgb; bv = s2.xyz; br = s0; }
    let b2 = select(1.0 - hf, hf, o == vec2i(1)); let nlw = ltUnOctN(s2.w); let nd = max(dot(nlw, n), 0.0);
    let w = (b2.x * b2.y + 0.02) * (exp(-dd * dd) + 1e-3) * (0.1 + nd * nd);
    nLow += nlw * w; Ei += s1.rgb * w; V += s2.xyz * w; Rc += s0 * w; ws += w;
  }
  nLow = select(n, normalize(nLow + n * 1e-5), ws > 1e-4); let clean = ltClean();
  if (ws > 1e-4) { Ei /= ws; V /= ws; Rc /= ws; } else if (best < 1e8) { Ei = bf; V = bv; Rc = br; } else { Ei = ltIndLook(ltEnvIrr(n) * ltU.g0.x * 0.6); V = vec3f(1); Rc = vec4f(Ei, 0); }
  //                                                     
  var occ = 0.0; let B = ltOnb(n); let aoR = select(min(fw * k1.w, ltF.k2.w * 8.0), clamp(fw * k1.w, 0.4, 160.0), clean);
  let aoN = select(4, clamp(i32(ltK6(3).z), 1, 12), clean);
  for (var i = 0; i < aoN; i++) {
    let fi = (f32(i) + 0.5) / f32(aoN); let an = f32(i) * 2.39996 + jit * 6.2832; let rr = sqrt(fi) * 0.9;
    let dir = B * vec3f(cos(an) * rr, sin(an) * rr, sqrt(1.0 - rr * rr));
    let uq = fract(f32(i) * 0.37 + jit * 1.7); let len = aoR * (0.03 + 0.97 * uq * uq * sqrt(uq));
    let q = ltProj(p + n * fw * 1.5 + dir * len);
    let dz = q.z - dAt(q.xy); if (dz > fw * 0.5) { occ += 1.0 - smoothstep(aoR * 0.6, aoR * 1.5, dz); }
  }
  let ao = clamp(1.0 - occ / f32(aoN) * ltF.k1.x, 0.0, 1.0) * g.ao;
  let rigOn = ltRigOn(); var rm = 0.0; var sg = 1.0;
  if (rigOn) { rm = ltRigMask(p, hostInst(px)); sg = mix(ltF.rig[4].y, ltF.rig[4].x, rm); }
  var ig = vec3f(1);
  if (clean && ltK6(8).w > 0.5) { let hk = ltK6(7); let hero = ltHero(hostInst(px)); let cc = ltK6(6).z; sg = select(hk.w, hk.x, hero); ig = select(vec3f(1.0 - cc, 1.0, 1.0 + cc * 1.5) * hk.z, vec3f(hk.y), hero); }
  //    
  let L = ltU.sun.xyz; var sh = 0.0; let nl0 = dot(n, L); let dbg = i32(ltF.k1.y); var col = vec3f(0);
  let sc = ltSunC() * sg;
  if (dbg == 10 || (nl0 > 0.0 && ltMax(sc) > 1e-3)) {
    sh = hostSun(wp, n) * g.sunK;
    if (sh > 0.0) { sh *= contact(p, n, L, fw, fw * 24.0, jit, select(4, i32(ltK6(3).w), clean)); }
    if (sh > 0.0 && nl0 > 0.0) { let rake = mix(1.0, min(inverseSqrt(max(nl0, 0.1)), 1.8), k2.z * smoothstep(0.0, 0.12, nl0)); col = hkDirect(n, v, L, a, 0.0047) * sc * (sh * rake); }
  }
  if (rsOn()) { let c = rsC(n) ; let on = rsAt(p); if (c * on > 0.0) { let q = ltF.k6[7]; let L0 = ltF.k6[2].xyz;
    let f = dif * (c / LT_PI) + g.alb * g.metal * (q.w * c / LT_PI);
    var e = f; if (dot(n, L0) > 0.02) { e = mix(f, ltBrdf(n, v, L0, dif, g.metal, f0, max(a, 0.2)) + g.alb * g.metal * (q.w * 0.6 * c / LT_PI), smoothstep(0.02, 0.25, dot(n, L0))); }
    col += e * ltF.k6[5].rgb * (on * mix(q.x, 1.0, V.x) * mix(0.5, 1.0, ao)); } }
  //                                                                                                  
  let gl = ltGlow(); let fwdS = dot(rd, L);
  if (gl.y > 0.0 && fwdS > 0.2) {
    let face = clamp(dot(n, L) * 1.2 + 0.55, 0.0, 1.0); let e1 = 1.0 - nv; let edge = e1 * e1 * mix(e1, 1.0, 0.3);
    let w = face * edge * smoothstep(0.2, 0.8, fwdS);
    if (w > 0.01) { let vs = hostSun1(wp + n * fw * 4.0, n); col += gl * (w * vs * ao) * (0.35 + 0.65 * g.alb); }
  }
  if (rigOn) {
    let rk = ltF.rig[12]; let k5r = ltF.rig[5]; let nb = min(i32(ltF.rig[4].w), 2);
    if (nb > 0 && rm > 0.0) {
      for (var i = 0; i < nb; i++) {
        let s = ltRigE(i, p, rm); let wr = ltF.rig[7 + i * 2].w; let c0 = dot(n, s.l); let c = clamp((c0 + wr) / (1.0 + wr), 0.0, 1.0); if (c <= 0.0) { continue; }
        var vis = select(1.0, mix(k5r.z, 1.0, V.y), i == 1);
        if (i == 0) { vis = mix(k5r.y, 1.0, V.x); if (vis > 0.3) { vis *= mix(0.5, 1.0, contact(p, n, s.l, fw, fw * 16.0, jit, 4)); } }
        var f = (dif + g.alb * g.metal * 0.45) * (c / LT_PI);
        if (i == 0 && c0 > 0.05) { f = mix(f, hkDirect(n, v, s.l, max(a, 0.2), 0.25) + g.alb * g.metal * (0.25 * c / LT_PI), smoothstep(0.05, 0.3, c0)); }
        col += f * s.E * (vis * mix(0.4, 1.0, ao));
      }
    } else if (nb > 0 && ltF.rig[4].z > 0.0) {
      //                                                          
      let q = vec3f(ltF.rig[0].w, ltF.rig[1].w, ltF.rig[2].w) - p; let q2 = dot(q, q) / (ltF.rig[3].w * ltF.rig[3].w);
      if (q2 < 9.0) { let c = clamp(dot(n, normalize(q)) * 0.7 + 0.3, 0.0, 1.0); col += (dif + f0 * 0.5) * (ltF.rig[7].rgb + ltF.rig[9].rgb) * (ltF.rig[4].z * c / (0.6 + q2 * q2 * 0.4) / LT_PI * ao); }
    }
    //                                                           
    let rw = mix(ltF.rig[13].x, 1.0, rm) * mix(1.0, smoothstep(0.55, 0.95, fwdS), ltF.rig[13].y);
    if (rk.x > 0.0 && rw > 0.0 && fwdS > 0.0) {
      //                                                                                      
      var sd = vec2f(dot(L, ltF.right.xyz), -dot(L, ltF.up.xyz)); sd /= max(length(sd), 1e-3);
      var nd = vec2f(dot(n, ltF.right.xyz), -dot(n, ltF.up.xyz)); let nl2 = length(nd); nd /= max(nl2, 1e-3);
      let face = smoothstep(0.1, 0.5, nl2) * smoothstep(-0.1, 0.7, dot(nd, sd));
      if (face > 0.02) {
        let W = rk.w * ltF.res.y / 1080.0; var e = 0.0; let dir = normalize(nd + sd * 0.5);
        for (var i = 0; i < 3; i++) { e += smoothstep(fw * 40.0, fw * 100.0, dAt(fc + dir * W * (0.5 + 0.8 * f32(i) + jit * 0.6)) - d); }
        col += rk.rgb * (e / 3.0 * face * rw * smoothstep(0.0, 0.6, fwdS) * smoothstep(0.1, 0.6, 1.0 - nv)) * (0.3 + g.alb);
      }
    }
  }
  var env = Rc.rgb;
  if (clean) {
    let c0 = ltK6(0); let c1 = ltK6(1); let dm = ltK6(2); let c5 = ltK6(5);
    //                                                                                      
    let nd = dot(n, dm.xyz);
    Ei *= clamp((1.0 + c0.z * nd) / max(1.0 + c0.z * dot(nLow, dm.xyz), 0.3), 0.55, 1.6) * max(1.0 + dm.w * nd, 0.2) * ig;
    let R = normalize(reflect(rd, n) + n * 0.03);
    env = (Rc.rgb * ao + ltSkyRefl(ltEnv(R, rough)) * Rc.w * mix(ao, 1.0, 0.3)) * ig;
    //                                                                           
    let sur = mix(vec3f(ltLum(Ei)), Ei, 0.5); let rd2 = dot(R, dm.xyz); let lc = 0.5 + 0.5 * rd2;
    env += sur * (ltK6(3).x * mix(0.15, 1.6, lc * lc * lc) * mix(1.0, ao, 0.7));
    if (c5.w > 0.0) { env += sur * (c5.w * pow(clamp(rd2, 0.0, 1.0), mix(24.0, 4.0, rough)) * (1.5 - rough) * mix(0.4, 1.0, Rc.w) * ao); }
    Ei *= c5.x;
  } else if (Rc.w > 0.01) { env += ltSkyRefl(ltEnv(normalize(reflect(rd, n) + n * 0.03), rough)) * Rc.w * select(1.0, mix(mix(1.0, ltF.rig[3].z, 0.7), ltF.rig[3].y, rm), rigOn); }
  env *= mix(1.0, k3.w, smoothstep(0.3, 0.9, 1.0 - nv) * (1.0 - g.metal * 0.6));
  col += hkIndirect(Ei, env, ao);
  //              
  //                                                                                                           
  let nl = min(i32(ltF.cam.w), i32(ltK5().w)); var live = vec3f(0); let mdif = g.alb * g.metal * k4.x;
  for (var i = 0; i < nl; i++) {
    let La = ltF.lights[i].a; let Kd = ltF.lights[i].d; let kw = Kd.w; let melt = kw < -2.5 && kw > -3.5;
    if (kw < -1.5) { let dv = La.xyz - p; let Rg = select(La.w, max(La.w, Kd.y), melt && k3.x > 0.0) + Kd.z; let D2 = dot(dv, dv); if (D2 >= Rg * Rg) { continue; } if (!melt && Kd.z == 0.0 && dot(n, dv) <= 0.0) { continue; } }
    let Lt = ltF.lights[i]; let mt = ltF.tier[i].xy;
    if (melt && k3.x > 0.0) {
      let q = ltSpill(Lt, p, n);
      if (q.dist > 0.0) { let wr = clamp((dot(n, q.l) + k2.w) / (1.0 + k2.w), 0.0, 1.0);
        live += (dif + mdif) * q.E * (mt.x * wr * wr / LT_PI * mix(k4.z, 1.0, ydSpillVis(V)) * mix(0.3, 1.0, ao)); }
    }
    let s = ltLive(Lt, p, n); let c = dot(n, s.l);
    let lw = ltLum(s.E) * c; if (c <= 0.0 || lw <= 4e-3) { continue; }
    var vis = mix(k1.y, 1.0, select(select(V.x, 0.6, rsOn()), V.y, melt));
    if (!melt && mt.y > 0.0 && lw > 0.2 && vis > 0.05) { vis *= mix(1.0, mix(0.25, 1.0, contact(p, n, s.l, fw, min(fw * 20.0, s.dist * 0.7), jit, 4)), mt.y * smoothstep(0.2, 0.5, lw)); }
    let lr = clamp(Lt.b.w / (s.dist * 2.0 + 1e-3), 0.01, 0.8);
    var f = (dif + f0 * 0.8) * (c / LT_PI);
    let fs = select(0.06, 0.015, clean); let fine = smoothstep(fs, fs * 2.0, lw);
    if (fine > 0.0) {
      var fb = ltBrdf(n, v, s.l, dif, g.metal, f0, clamp(a + lr * 0.3, 0.02, 1.0));
      let lead = mt.y * smoothstep(0.06, 0.14, lw);
      if (lead > 0.0) { fb = mix(fb, hkDirect(n, v, s.l, a, lr), lead); }
      f = mix(f, fb, fine);
    }
    live += (f + mdif * (c / LT_PI)) * s.E * (mt.x * smoothstep(4e-3, 1e-2, lw) * vis * mix(0.55, 1.0, ao));
  }
  if (ydOn()) { live += ydShade(p, n, v, g, dif, f0, a, V, ao, rigOn && ltF.rig[4].w > 0.0 && rm > 0.05); }
  col += live;
  if (dbg == 1 || dbg == 8) { col = Ei; } else if (dbg == 2) { col = V; } else if (dbg == 3) { col = vec3f(sh); } else if (dbg == 4) { col = env; } else if (dbg == 5) { col = live; } else if (dbg == 6) { col = vec3f(rm); }
  if (dbg == 0 || dbg == 10) { col += g.emi; if (ltF.glow[1].w > 0.0) { col += ltGlowAt(p, n, ltHero(hostInst(px))); } }
  hkOut(px, col, sh, ao);
}`;
