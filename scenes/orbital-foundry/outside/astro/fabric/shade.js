const f4 = (v) => (+v).toFixed(4);
import { sewCode, sewOn, SEW_READ, SEW_APPLY, SEW_POST } from './x13fabric-sew.js';
import { x13texsuitCode, x13texsuitTrim, x13texsuitUnrip } from './x13texsuit-suit.js';
export function wgsl(S, L, DIM, baked = false, lay = '', fade = [0.003, 0.006], FM = null) {
  const M = {
    norm: 1,
    cav: 1,
    cast: 0.7,
    reach: 1.3,
    soft: 1,
    crease: 0.6,
    seam: 0.5,
    shade: 0.6,
    dir: 0.15,
    lift: 0.02,
    alb: 0.12,
    cap: 1.3,
    ...(FM || {}),
  };
  const fm = (a, b = '') => (FM && baked ? a : b);
  const xw = (a) => (FM && baked && sewOn() ? a : '');
  const k = S.strength,
    A = L.arm,
    G = L.leg,
    T = L.torso,
    sh = DIM.shoulder || [0.215, 0.445, 0],
    w = S.albedo;
  const src = /* wgsl */ `
const FAB_FADE = vec2f(${f4(fade[0])}, ${f4(fade[1])});
const FAB_RELIEF = ${f4(S.relief ?? 1.25)};
const FAB_SHADE = ${f4(S.shade ?? 1)};
const FAB_CAST = ${f4(S.cast ?? 0.55)};
const FAB_PATCHK = ${f4(k * (S.patch ?? 1))};
const FAB_K = ${f4(k)};
const FAB_CREASE = ${f4(k * S.crease)};
const FAB_SEAM = ${f4(k * S.seam)};
const FAB_PUCK = ${f4(k * S.pucker)};
const FAB_WEAVE = ${f4(k * S.weave)};
const FAB_WEAR = ${f4(k * S.wear)};
const FAB_DEBUG = ${S.debug | 0};
const FAB_WHITE = vec3f(${f4(w * 1.01)}, ${f4(w)}, ${f4(w * 0.965)});
//                                
const FAB_ARM = vec4f(${f4(A.joint)}, ${f4(A.end)}, ${f4(A.bearing)}, ${f4(A.patch)});
const FAB_PATCH = vec3f(${f4(A.patchHalf[0])}, ${f4(A.patchHalf[1])}, ${f4(A.patchR)});
const FAB_ACROOK = ${f4(A.crook)};
//                                           
const FAB_LEG = vec4f(${f4(G.joint)}, ${f4(G.hem)}, ${f4(G.stripe[0])}, ${f4(G.stripe[1])});
const FAB_LCROOK = ${f4(G.crook)};
const FAB_SH = vec3f(${f4(sh[0])}, ${f4(sh[1])}, ${f4(sh[2])});
const FAB_TU = ${f4(T.u0)};
const FAB_TDIR = ${f4(T.dir)};
${fm(`//                                             
const FAB_FM = vec4f(${f4(2 * (M.slope || 2) * M.norm)}, ${f4(2 * (M.range || 0.016))}, ${f4(M.cav)}, ${f4(M.cast)});
//                                                              
const FAB_FM2 = vec4f(${f4(M.reach)}, ${f4(M.soft)}, ${f4(M.crease)}, ${f4(M.seam)});
//                                                                    
const FAB_FM3 = vec4f(${f4(M.shade)}, ${f4(M.dir)}, ${f4(M.lift)}, ${f4(M.alb)});
const FAB_FMCAP = ${f4(M.cap)};`)}

fn fab_u(x: u32) -> u32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h; }
fn fab_hc(c: vec2f, s: u32) -> u32 { let q = vec2i(c); return fab_u((bitcast<u32>(q.x) * 1597334677u) ^ fab_u(bitcast<u32>(q.y) + s * 2654435761u)); }
fn fab_r(h: u32, n: u32) -> f32 { return f32(fab_u(h + n * 0x9E3779B9u) >> 8u) / 16777216.0; }
fn fab_h(c: vec2f) -> f32 { return f32(fab_hc(c, 7u) >> 8u) / 16777216.0; }
//                                                 
fn fab_nd(p: vec2f) -> vec3f {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  let a = fab_h(i); let b = fab_h(i + vec2f(1, 0)); let c = fab_h(i + vec2f(0, 1)); let d = fab_h(i + vec2f(1, 1));
  let kk = a - b - c + d;
  return vec3f(a + (b - a) * u.x + (c - a) * u.y + kk * u.x * u.y, du * vec2f(b - a + kk * u.y, c - a + kk * u.x));
}
fn fab_n(p: vec2f) -> f32 { return fab_nd(p).x; }
//                                    
fn fab_nw(p: vec2f, n: f32) -> f32 {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f);
  let x0 = i.x - n * floor(i.x / n); let x1 = select(x0 + 1.0, 0.0, x0 + 1.0 >= n);
  return mix(mix(fab_h(vec2f(x0, i.y)), fab_h(vec2f(x1, i.y)), u.x), mix(fab_h(vec2f(x0, i.y + 1.0)), fab_h(vec2f(x1, i.y + 1.0)), u.x), u.y);
}
//                                   
fn fab_nwd(p: vec2f, n: f32, s: u32) -> vec3f {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  var x0 = i.x; var x1 = i.x + 1.0;
  if (n > 0.0) { x0 = i.x - n * floor(i.x / n); x1 = select(x0 + 1.0, 0.0, x0 + 1.0 >= n); }
  let a = fab_r(fab_hc(vec2f(x0, i.y), s), 0u); let b = fab_r(fab_hc(vec2f(x1, i.y), s), 0u);
  let c = fab_r(fab_hc(vec2f(x0, i.y + 1.0), s), 0u); let d = fab_r(fab_hc(vec2f(x1, i.y + 1.0), s), 0u);
  let kk = a - b - c + d;
  return vec3f(a + (b - a) * u.x + (c - a) * u.y + kk * u.x * u.y, du * vec2f(b - a + kk * u.y, c - a + kk * u.x));
}
fn fab_fbm(p: vec2f) -> f32 { return 0.55 * fab_n(p) + 0.3 * fab_n(mat2x2f(1.6, 1.2, -1.2, 1.6) * p + 5.3) + 0.15 * fab_n(p * 4.1 + 1.7); }
fn fab_vis(size: f32, f: f32) -> f32 { return 1.0 - smoothstep(size * 0.3, size * 1.1, f); }
//                                                                       
fn fab_line(d: f32, w: f32, f: f32) -> f32 {
  let ff = max(f, 1e-5); let a = max(d - 0.5 * ff, -w); let b = min(d + 0.5 * ff, w);
  return saturate((b - a) / ff);
}
fn fab_step(d: f32, f: f32) -> f32 { return saturate(0.5 + d / max(f, 1e-5)); }
fn fab_bell(x: f32) -> f32 { return exp(-x * x); }
fn fab_wrap(a: f32) -> f32 { return a - 6.2831853 * round(a / 6.2831853); }
//                                                            
fn fab_g(x: f32, w: f32) -> vec2f { let q = x / w; let g = exp(-q * q); return vec2f(g, -2.0 * q / w * g); }
//                                          
fn fab_ramp(x: f32, w: f32) -> vec2f { let t = saturate(x / w); return vec2f(t * t * (3.0 - 2.0 * t), 6.0 * t * (1.0 - t) / w); }

struct FabS {
  g: vec2f,     //                                        
  h: f32,       //               
  cav: f32,     //                                     
  thr: f32,     //                
  hole: f32,    //             
  stiff: f32,   //                                     
  crest: f32,   //                                   
  vel: f32,     //              
  band: f32,    //                                   
};
fn lod_level() -> f32 { return -1.0; }
//                                                                                                                  
var<private> fab_pose: vec4f;
//                                                                                            
fn fab_sun(i: MkIn, V: vec3f, x: MkExtra) -> vec4f {
  if (fab_pose.w > 0.0) { return fab_pose; }
  if (dot(normalize(-x.pos * x.toWorld), V) < 0.9995) { return vec4f(0); }
  let L = normalize(OF.sun.xyz * x.toWorld);
  return vec4f(dot(L, i.tangent), dot(L, i.btan), dot(L, i.ng), 1.0);
}
fn fab_zero() -> FabS { var s: FabS; s.g = vec2f(0); s.h = 0.0; s.cav = 0.0; s.thr = 0.0; s.hole = 0.0; s.stiff = 0.0; s.crest = 0.0; s.vel = 0.0; s.band = 0.0; return s; }

fn fab_cell(C: f32, l: f32) -> vec2f { if (C > 0.0) { let n = max(round(C / l), 2.0); return vec2f(C / n, n); } return vec2f(l, 0.0); }
//                                                                    
fn fab_nm(p: vec2f, C: f32, l: vec2f, s: u32) -> vec3f {
  let c = fab_cell(C, l.x); let k = vec2f(1.0 / c.x, 1.0 / l.y); let n = fab_nwd(p * k, c.y, s);
  return vec3f(n.x, n.yz * k);
}
fn fab_n1(x: f32, r: f32, n: f32, seed: u32) -> vec2f {
  let i = floor(x); let t = x - i; let u = t * t * (3.0 - 2.0 * t);
  var i0 = i; var i1 = i + 1.0;
  if (n > 0.0) { i0 = i - n * floor(i / n); i1 = select(i0 + 1.0, 0.0, i0 + 1.0 >= n); }
  let a = f32(fab_hc(vec2f(i0, r), seed) >> 8u) / 16777216.0; let b = f32(fab_hc(vec2f(i1, r), seed) >> 8u) / 16777216.0;
  return vec2f(a + (b - a) * u, (b - a) * 6.0 * t * (1.0 - t));
}

//                                                                         
//                                                                                                                
//                                                                           
fn fab_train(ph: vec3f, lean: f32, sharp: f32) -> vec4f {
  let t = fract(ph.x);
  //                                                
  let sk = t + lean * sin(t * 6.2831853) / 6.2831853; let dsk = 1.0 + lean * cos(t * 6.2831853);
  let sn = sin(sk * 3.14159265); let cs = cos(sk * 3.14159265);
  let e = 0.03; let b = sn * sn + e; let pw = pow(b, sharp * 0.5); let lo = pow(e, sharp * 0.5);
  let nrm = 1.0 / (pow(1.0 + e, sharp * 0.5) - lo);
  let h = (pw - lo) * nrm;
  let dh = sharp * pw / b * sn * cs * 3.14159265 * dsk * nrm;
  let z = min(sk, 1.0 - sk);
  return vec4f(h, dh * ph.yz, exp(-z * z / 0.01));
}
//                                                                                                
//                                                                                  
fn fab_folds(p: vec2f, C: f32, len: f32, ch: f32, dens: f32, amp: f32, wander: f32, f: f32, seed: u32) -> vec4f {
  let w1 = fab_nm(p, C, vec2f(len * 1.3, ch * 5.0), seed + 1u);
  let w2 = fab_nm(p, C, vec2f(len * 0.6, ch * 3.0), seed + 2u);
  let w3 = fab_nm(p, C, vec2f(len * 1.1, ch * 4.5), seed + 3u);
  //                                 
  let w4 = fab_n1(p.y / (ch * 1.7), 3.0, 0.0, seed + 7u);
  let base = vec3f(p.y / ch + w4.x * 0.8, 0.0, 1.0 / ch + w4.y * 0.8 / (ch * 1.7));
  let pa = base + (w1 * 1.8 + w2 * 0.5) * wander;
  let pb = base + (w3 * 1.8 + w2 * 0.5) * wander + vec3f(0.5, 0, 0);
  let sharp = mix(2.0, 1.4, fab_vis(ch * 0.3, f));
  //               
  let c1 = fab_cell(C, len * 0.8);
  let ka = floor(pa.x); let kb = floor(pb.x);
  let ra = fab_r(fab_hc(vec2f(ka, 1.0), seed), 0u); let rb = fab_r(fab_hc(vec2f(kb, 2.0), seed), 0u);
  let ea = fab_n1(p.x / c1.x + ra * 9.0, ka, c1.y, seed + 5u); let eb = fab_n1(p.x / c1.x + rb * 9.0, kb, c1.y, seed + 6u);
  let th = 0.9 - dens * 0.95;
  let ta_ = fab_ramp(ea.x - th, 0.6); let tb_ = fab_ramp(eb.x - th, 0.6);
  let ga = (0.25 + 1.4 * ra * ra); let gb = (0.25 + 1.4 * rb * rb);
  let A = fab_train(pa, 0.55 * (ra - 0.3), sharp); let B = fab_train(pb, -0.55 * (rb - 0.3), sharp);
  let ha = A.x * ta_.x * ga; let hb = B.x * tb_.x * gb;
  let da = A.yz * ta_.x * ga + vec2f(A.x * ta_.y * ea.y / c1.x * ga, 0.0);
  let db = B.yz * tb_.x * gb + vec2f(B.x * tb_.y * eb.y / c1.x * gb, 0.0);
  let m0 = fab_nm(p, C, vec2f(len * 1.6, ch * 6.0), seed + 4u);
  let mr = fab_ramp(m0.x - 0.35, 0.3);
  let h = mix(ha, hb, mr.x);
  let g = mix(da, db, mr.x) + (hb - ha) * mr.y * m0.yz;
  let val = mix(A.w * ta_.x * ga, B.w * tb_.x * gb, mr.x);
  return vec4f(amp * h, amp * g, saturate(val));
}
//                                                                                    
fn fab_crumple(p: vec2f, C: f32, l: vec2f, amp: f32, seed: u32) -> vec3f {
  let n = fab_nm(p, C, l, seed);
  //                                       
  let z = (n.x - 0.5) * 4.0; let r = sqrt(z * z + 0.08);
  return vec3f(amp * (r - 0.6), amp * (z / r) * 4.0 * n.yz);
}
fn fab_field(s: ptr<function, FabS>, p: vec2f, C: f32, len: f32, ch: f32, dens: f32, amp: f32, wander: f32, f: f32, seed: u32, m: f32) {
  let vis = fab_vis(ch * 0.7, f) * m * mix(1.0, 0.55, smoothstep(0.0012, 0.0035, f));
  if (vis <= 0.001 || dens <= 0.01) { return; }
  let r = fab_folds(p, C, len, ch, dens, amp * FAB_CREASE, wander, f, seed);
  (*s).h += r.x * vis; (*s).g += r.yz * vis;
  (*s).cav = max((*s).cav, r.w * 0.6 * vis * min(FAB_CREASE, 1.4));
  (*s).crest = max((*s).crest, saturate(r.x / (amp * 0.9)) * vis);
}

//                                                                           
//                                                                                                              
fn fab_stitch(d: f32, t: f32, f: f32, seed: u32) -> vec4f {
  let pitch = 0.004;
  if (abs(d) > 0.004 + f) { return vec4f(0); }
  let vis = fab_vis(pitch * 0.5, f);
  //                                                                                                     
  let fw = max(0.0006, f * 0.5);
  var o = vec4f(fab_line(d, fw, f) * 0.85 * mix(1.0, 0.6, smoothstep(0.001, 0.004, f)), fab_line(d, 0.0008, f) * 0.2, 0.0, 0.0);
  //                                                  
  let cw = max(0.0018, f);
  o.z = -fab_g(d, cw).y * 0.0005 * (0.0018 / cw);
  if (vis > 0.0) {
    let s = t / pitch; let n = floor(s); let hh = fab_hc(vec2f(n, 3.0), seed);
    let u = fract(s) - 0.5 + (fab_r(hh, 0u) - 0.5) * 0.08;
    let dd = d - (fab_r(hh, 1u) - 0.5) * 0.0003 - u * 0.00035;
    let len = 0.42 + 0.05 * fab_r(hh, 2u);
    let body = 1.0 - smoothstep(len - 0.12, len + 0.04, abs(u));
    let th = fab_line(dd, 0.0005, f) * body;
    let hole = fab_line(dd, 0.0006, f) * smoothstep(len - 0.1, 0.5, abs(u));
    let bump = fab_g(dd, 0.00055);
    o.x = mix(o.x, th, vis); o.y = mix(o.y, hole, vis);
    o.z += bump.y * 0.0002 * body * vis;
    o.w = -sin(u * 3.14159) * 0.18 * bump.x * vis;
  }
  return o;
}
//                                                                                           
fn fab_pucker(d: f32, t: f32, reach: f32, amp: f32, f: f32, seed: u32) -> vec4f {
  if (d > reach * 1.5 || d < -0.002) { return vec4f(0); }
  let vis = fab_vis(0.012, f);
  if (vis <= 0.0) { return vec4f(0); }
  let o = f32(seed % 97u) * 3.7;
  let grp = smoothstep(0.4, 0.82, fab_n(vec2f(t * 9.0, o + 0.5)));
  if (grp <= 0.0) { return vec4f(0); }
  let l = 0.022;
  let n = fab_nd(vec2f(t / l + d * 12.0, d / (reach * 1.2) + o));
  let rise = fab_ramp(d + 0.001, 0.005);
  let fall = 1.0 - smoothstep(0.0, reach * 1.5, d);
  let A = amp * 2.3 * grp * vis;
  let env = rise.x * fall;
  return vec4f(A * (n.x - 0.5) * env, A * n.z / (reach * 1.2) * env, A * n.y / l * env, saturate(0.5 - n.x) * env * grp * vis);
}
fn fab_add(s: ptr<function, FabS>, ax: vec2f, al: vec2f, h: f32, ga: f32, gl: f32) { (*s).h += h; (*s).g += ax * ga + al * gl; }
fn fab_row(s: ptr<function, FabS>, d: f32, t: f32, ax: vec2f, al: vec2f, f: f32, seed: u32, m: f32) { x13texsuit_row(d, t, ax, al, m);
  let r = fab_stitch(d, t, f, seed) * m * (1.0 - 0.85 * x13texsuit_old(f));
  (*s).thr = max((*s).thr, r.x); (*s).hole = max((*s).hole, r.y);
  (*s).cav = max((*s).cav, max(r.x * 0.35, fab_line(d, 0.0012, f) * 0.3 * m * (1.0 - 0.7 * x13texsuit_old(f))));
  fab_add(s, ax, al, 0.0, r.z * FAB_SEAM, r.w * FAB_SEAM);
}
fn fab_puck(s: ptr<function, FabS>, d: f32, t: f32, ax: vec2f, al: vec2f, reach: f32, amp: f32, f: f32, seed: u32) {
  let r = fab_pucker(d, t, reach, amp * FAB_PUCK, f, seed);
  fab_add(s, ax, al, r.x, r.y, r.z); (*s).cav = max((*s).cav, r.w * 0.25 * min(FAB_PUCK, 1.5));
}
//                                                                                   
fn fab_along(t: f32, seed: u32) -> f32 { return 0.45 + 0.75 * fab_n(vec2f(t * 14.0, f32(seed % 89u) + 0.5)); }
fn fab_groove(s: ptr<function, FabS>, d: f32, depth: f32, ax: vec2f, f: f32, m: f32) {
  let gw = max(0.0028, f * 1.2);
  let gr = fab_g(d, gw);
  fab_add(s, ax, vec2f(0), -depth * gr.x, -depth * FAB_SEAM * m * gr.y * (0.0028 / gw), 0.0);
  (*s).cav = max((*s).cav, gr.x * 0.35 * m * min(FAB_SEAM, 1.3) * (1.0 - smoothstep(0.004, 0.012, f)));
}
//                                                                         
fn fab_tufts(s: ptr<function, FabS>, p: vec2f, C: f32, f: f32, seed: u32, m: f32) {
  let vis = fab_vis(0.009, f) * m;
  if (vis <= 0.0) { return; }
  let cc = fab_cell(C, 0.03); let pitch = cc.x;
  let r = floor(p.y / pitch); let off = 0.5 * (r - 2.0 * floor(r / 2.0));
  let c = floor(p.x / pitch + off);
  var ci = c; if (cc.y > 0.0) { ci = c - cc.y * floor(c / cc.y); }
  let hh = fab_hc(vec2f(ci, r), seed);
  let ctr = vec2f((c - off + 0.5 + (fab_r(hh, 0u) - 0.5) * 0.25) * pitch, (r + 0.5 + (fab_r(hh, 1u) - 0.5) * 0.25) * pitch);
  let q = p - ctr; let l = length(q) + 1e-6;
  let w = max(0.004, f); let g = fab_g(l, w);
  let A = -0.0004 * FAB_CREASE * vis * (0.4 + 0.8 * fab_r(hh, 2u)) * (0.004 / w);
  (*s).h += A * g.x; (*s).g += A * g.y * q / l;
  (*s).cav = max((*s).cav, g.x * 0.08 * vis);
}
//                                                                                              
fn fab_box(q: vec2f, h: vec2f, r: f32) -> vec4f {
  let e = abs(q) - h + r; let sg = select(vec2f(-1), vec2f(1), q > vec2f(0));
  let o = max(e, vec2f(0)); let l = length(o);
  var n = select(vec2f(0, 1), vec2f(1, 0), e.x > e.y);
  if (l > 1e-6) { n = o / l; }
  let d = l + min(max(e.x, e.y), 0.0) - r;
  return vec4f(d, n * sg, atan2(q.y / h.y, q.x / h.x) * (h.x + h.y) * 0.6);
}
//                                                                       
//                                                                             
fn fab_weave(p: vec2f, f: f32) -> vec4f {
  var o = vec4f(0.0, 0.0, 0.0, 0.5);
  //                                                                                        
  let v0 = fab_vis(0.008, f);
  if (v0 > 0.0) {
    let a = fab_nd(vec2f(p.x / 0.007, p.y / 0.09) + 41.0); let b = fab_nd(vec2f(p.x / 0.1, p.y / 0.006) + 23.0);
    o.x += ((a.x - 0.5) + (b.x - 0.5)) * 0.02 * v0;
  }
  let v1 = fab_vis(0.0035, f);
  if (v1 > 0.0) {
    let a = fab_nd(vec2f(p.x / 0.003, p.y / 0.04)); let b = fab_nd(vec2f(p.x / 0.05, p.y / 0.0026) + 17.0);
    o.x += ((a.x - 0.5) * 0.028 + (b.x - 0.5) * 0.032) * v1;
    o.y += a.y * 0.012 * v1; o.z += b.z * 0.015 * v1;
  }
  let v2 = fab_vis(0.0016, f);
  if (v2 > 0.0) {
    let a = fab_nd(vec2f(p.x / 0.0013, p.y / 0.016) + 3.0); let b = fab_nd(vec2f(p.x / 0.018, p.y / 0.0012) + 9.0);
    o.x += ((a.x - 0.5) + (b.x - 0.5)) * 0.045 * v2;
    o.y += a.y * 0.025 * v2; o.z += b.z * 0.025 * v2;
  }
  let P = 0.0009;
  let v3 = fab_vis(P * 1.3, f);
  if (v3 > 0.0) {
    let q = p / P + 0.8 * vec2f(fab_n(p * 120.0), fab_n(p * 120.0 + 7.0)) + 0.25 * vec2f(fab_n(p * 400.0), fab_n(p * 400.0 + 3.0)); let c = floor(q); let u = q - c - 0.5;
    let warp = ((i32(c.x) + i32(c.y)) & 1) == 0;
    let across = select(u.y, u.x, warp); let along = select(u.x, u.y, warp);
    let yr = fab_h(select(vec2f(c.y, 91.0), vec2f(c.x, 17.0), warp)); let cr = fab_h(c + 31.0);
    let thick = 0.8 + 0.4 * yr;
    let pr = cos(across * 3.14159); let dpr = -sin(across * 3.14159) * 3.14159;
    let twin = 0.85 - 0.15 * cos(across * 12.566);
    let pa = cos(along * 2.4); let dpa = -sin(along * 2.4) * 2.4;
    let top = pr * (0.55 + 0.45 * pa) * twin;
    let ga = dpr * (0.55 + 0.45 * pa) * 0.07 * thick; let gl = pr * dpa * 0.45 * 0.08 * thick;
    let gg = select(vec2f(gl, ga), vec2f(ga, gl), warp) * v3 * 0.8;
    o.y += gg.x; o.z += gg.y;
    o.x += ((top - 0.45) * 0.11 + (yr - 0.5) * 0.06 + (cr - 0.5) * 0.07) * v3;
    o.w = mix(0.5, top, v3);
  }
  return o;
}

// ---------------------------------------------------------------- wear
//                                                                                           
fn fab_smudge(p: vec2f, cs: vec2f, dens: f32, f: f32, seed: u32) -> f32 {
  var o = 0.0; let c0 = floor(p / cs);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = c0 + vec2f(f32(i), f32(j)); let hh = fab_hc(c, seed);
    let r0 = fab_r(hh, 0u); if (r0 > dens) { continue; }
    let r1 = fab_r(hh, 1u); let r2 = fab_r(hh, 2u); let r3 = fab_r(hh, 3u); let r4 = fab_r(hh, 4u);
    var q = p - (c + vec2f(r1, r2)) * cs;
    let an = (r4 - 0.5) * 0.9; let ca = cos(an); let sa = sin(an);
    q = vec2f(ca * q.x + sa * q.y, -sa * q.x + ca * q.y);
    let L = cs.x * (0.2 + 0.7 * r3 * r3); let Wd = min(cs.y * 0.8, L * (0.18 + 0.3 * r1));
    let e = length(q / vec2f(L, Wd));
    if (e > 1.6) { continue; }
    //                              
    let rag = fab_n(q / vec2f(L * 0.5, Wd * 0.35) + r0 * 40.0) - 0.5;
    let rag2 = (fab_n(q / 0.0025 + r1 * 30.0) - 0.5) * fab_vis(0.004, f);
    let m = 1.0 - smoothstep(0.35, 1.05, e + rag * 0.7 + rag2 * 0.4);
    //                                
    let lead = 0.55 + 0.45 * smoothstep(-1.0, 0.8, q.x / L * select(-1.0, 1.0, r2 > 0.5));
    o = max(o, m * lead * (0.45 + 0.55 * r4));
  } }
  return o;
}
fn fab_specks(p: vec2f, dens: f32, f: f32, seed: u32) -> f32 {
  let cs = 0.016; let vis = fab_vis(0.004, f);
  if (vis <= 0.0) { return 0.0; }
  let c = floor(p / cs); let hh = fab_hc(c, seed);
  if (fab_r(hh, 0u) > dens) { return 0.0; }
  let ctr = (c + 0.25 + 0.5 * vec2f(fab_r(hh, 1u), fab_r(hh, 2u))) * cs;
  let rad = 0.0006 + 0.0014 * pow(fab_r(hh, 3u), 3.0);
  let q = (p - ctr) * vec2f(1.0, 1.0 + fab_r(hh, 4u));
  let cov = saturate((rad - length(q)) / max(f, 0.0004) + 0.5) * min(1.0, (rad * rad * 3.0) / (f * f));
  return cov * vis * (0.4 + 0.6 * fab_r(hh, 5u));
}
//                                                                                     
//                                                   
fn fab_star(p0: vec2f, r: f32) -> f32 {
  let k1 = vec2f(0.809017, -0.587785); let k2 = vec2f(-0.809017, -0.587785);
  var p = vec2f(abs(p0.x), p0.y);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x); p.y -= r;
  let ba = 0.45 * vec2f(-k1.y, k1.x) - vec2f(0, 1);
  let h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
struct FabE { c: vec3f, h: f32, g: vec2f, dir: vec2f, edge: f32 };
//                                                                                                  
fn fab_fill(p: vec2f, dir: vec2f, pitch: f32, len: f32, f: f32) -> vec3f {
  let ac = vec2f(-dir.y, dir.x);
  let a = dot(p, ac) / pitch; let row = floor(a); let u = fract(a) - 0.5;
  let rr = fab_h(vec2f(row, 5.0));
  let b = dot(p, dir) / len + rr * 7.0 + row * 0.37; let col = floor(b); let w = fract(b) - 0.5;
  let cr = fab_h(vec2f(row, col) + 13.0);
  let vis = fab_vis(pitch * 1.1, f) * 0.2;
  let vis2 = fab_vis(pitch * 3.0, f);
  let prof = cos(u * 3.14159); let dprof = -sin(u * 3.14159) * 3.14159;
  let ends = smoothstep(0.5, 0.36, abs(w));
  //                                                                      
  let grp = fab_nd(vec2f(dot(p, ac) / (pitch * 3.0), dot(p, dir) / (len * 1.5)));
  let tone = ((prof * (0.6 + 0.4 * ends) - 0.55) * 0.3 + (cr - 0.5) * 0.16) * vis + (grp.x - 0.5) * 0.16 * vis2;
  return vec3f(tone, dprof * 0.16 * vis + grp.y * 0.08 * vis2, -w * 0.5 * vis * (1.0 - ends));
}
fn fab_embroider(e: ptr<function, FabE>, p: vec2f, c: vec3f, dir: vec2f, pitch: f32, len: f32, h: f32, m: f32, f: f32) {
  if (m <= 0.0) { return; }
  let t = fab_fill(p, dir, pitch, len, f);
  let ac = vec2f(-dir.y, dir.x);
  (*e).c = mix((*e).c, c * (1.0 + t.x * FAB_PATCHK), m);
  (*e).g = mix((*e).g, (ac * t.y + dir * t.z) * FAB_PATCHK, m);
  (*e).h = mix((*e).h, h, m); (*e).dir = select((*e).dir, dir, m > 0.5);
}
//                                                              
fn fab_rim(d: f32, n: vec2f, H: f32, w0: f32, f: f32) -> vec2f {
  let w = max(w0, f * 1.2);
  return -n * fab_ramp(-d + w * 0.5, w).y * H * (w0 / w) * FAB_PATCHK;
}

fn fab_patch(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  var o: MkOut; var s = mk_default_surf(i.ng);
  let kind = (x.user.x >> 8u) & 3u;
  let sz = max(x.extra.xy, vec2f(0.01));
  let uv = i.uv; let p = uv * sz;
  let fx = length(i.duvx * sz); let fy = length(i.duvy * sz);
  let f = clamp(max(sqrt(fx * fy), 0.5 * max(fx, fy)), 2e-5, 0.5);
  var e: FabE; e.c = vec3f(0.5); e.h = 0.0; e.g = vec2f(0); e.dir = vec2f(1, 0); e.edge = 0.0;
  var rim = vec2f(0);
  var border = 0.0; var bd = 0.0; var bn = vec2f(0, 1); var bt = 0.0; var bw = 0.003; var bc = vec3f(0.55, 0.33, 0.05);
  let white = vec3f(0.76, 0.74, 0.71);
  if (kind == 0u) {
    //                                                                     
    let sh = sz.y / 13.0; let sy = p.y / sh; let si = floor(sy); let su = sy - si;
    let red = vec3f(0.36, 0.012, 0.02);
    let isred = (i32(si) & 1) == 0;
    fab_embroider(&e, p, select(white, red, isred), normalize(vec2f(0.25, 1.0)), 0.0007, sh, 0.0004, 1.0, f);
    //                             
    let cv = fab_vis(sh, f);
    rim.y += cos(su * 3.14159) * 0.22 * cv * FAB_PATCHK;
    e.edge = fab_bell(min(su, 1.0 - su) * sh / max(0.0004, f * 0.7)) * 0.6 * cv;
    let cw = sz.x * 0.42; let chh = sh * 7.0; let cy0 = sz.y - chh;
    let q = p - vec2f(0, cy0);
    let dc = max(q.x - cw, -q.y);
    let mc = fab_step(-dc, f);
    if (mc > 0.0) {
      fab_embroider(&e, p, vec3f(0.015, 0.025, 0.11), normalize(vec2f(1.0, 0.6)), 0.0008, 0.004, 0.0005, mc, f);
      e.edge *= 1.0 - mc; rim *= 1.0 - mc;
      //                                 
      let gx = cw / 12.0; let gy = chh / 10.0;
      let row = clamp(round(q.y / gy), 1.0, 9.0);
      let odd = (i32(row) & 1) == 1;
      let col = select(clamp(round(q.x / gx / 2.0), 1.0, 5.0) * 2.0, clamp(round((q.x / gx - 1.0) / 2.0), 0.0, 5.0) * 2.0 + 1.0, odd);
      let sp = q - vec2f(col * gx, row * gy);
      let sr = gy * 0.58;
      let ds = fab_star(sp, sr);
      let ms = fab_step(-ds, f);
      let avg = 0.14; let sv = fab_vis(sr * 1.5, f);
      let m2 = mix(avg, ms, sv) * mc;
      fab_embroider(&e, p, white, normalize(vec2f(0.6, 1.0)), 0.0006, 0.003, 0.0009, m2, f);
      rim += fab_rim(ds, normalize(sp + 1e-6), 0.0004, 0.0006, f) * sv * mc;
    }
    rim += fab_rim(dc, select(vec2f(0, -1), vec2f(1, 0), q.x - cw > -q.y), 0.0004, 0.0008, f);
    let b = fab_box(p - sz * 0.5, sz * 0.5, 0.004);
    bd = -b.x; bn = b.yz; bw = 0.0028;
    bt = select(p.x, p.y, abs(bn.x) > abs(bn.y));
  } else {
    //                                                  
    let R = sz.x * 0.5; let q = (uv * 2.0 - 1.0); let r = length(q);
    let bg = select(vec3f(0.04, 0.065, 0.15), vec3f(0.06, 0.06, 0.07), kind == 2u);
    fab_embroider(&e, p, bg, normalize(vec2f(1.0, 0.5)), 0.0008, 0.0045, 0.0004, 1.0, f);
    let hq = q - vec2f(0.0, -1.25); let hz = length(hq); let hn = hq / hz;
    let dh = (hz - 1.0) * R;
    //                                              
    fab_embroider(&e, p, vec3f(0.15, 0.28, 0.47), normalize(vec2f(1.0, -0.35)), 0.0008, 0.004, 0.0005, fab_step(-dh, f), f);
    let dl = (abs(hz - 1.0) - 0.03) * R;
    fab_embroider(&e, p, white, hn, 0.0007, 0.003, 0.0008, fab_step(-dl, f), f);
    rim += fab_rim(dl, hn * sign(hz - 1.0), 0.0004, 0.0007, f);
    let sx = sign(q.x + 1e-6);
    let cy = q.y - 0.35 + abs(q.x) * 1.1;
    let cn = normalize(vec2f(1.1 * sx, 1.0));
    let dch = max((abs(cy) - 0.07) / 1.487, abs(q.x) - 0.38) * R;
    let mch = fab_step(-dch, f);
    fab_embroider(&e, p, white, cn, 0.0007, 0.004, 0.0009, mch, f);
    rim += fab_rim(dch, select(cn * sign(cy), vec2f(sx, 0), abs(q.x) - 0.38 > (abs(cy) - 0.07) / 1.487), 0.0005, 0.0008, f);
    //                             
    let cs = 0.011; let cell = floor(p / cs); let hh = fab_hc(cell, 77u);
    if (fab_r(hh, 0u) < 0.45 && r < 0.76 && hz > 1.12 && dch > 0.006) {
      let sp = p - (cell + 0.3 + 0.4 * vec2f(fab_r(hh, 1u), fab_r(hh, 2u))) * cs;
      let sr = 0.0012 + 0.0012 * fab_r(hh, 3u);
      let ds = fab_star(sp, sr); let sv = fab_vis(sr * 2.0, f);
      fab_embroider(&e, p, white, vec2f(0, 1), 0.0006, 0.002, 0.0008, fab_step(-ds, f) * sv, f);
      rim += fab_rim(ds, normalize(sp + 1e-6), 0.0003, 0.0005, f) * sv;
    }
    bd = (1.0 - r) * R; bn = q / max(r, 1e-4); bw = R * 0.15;
    bt = atan2(q.y, q.x) * R * 0.92;
    bc = select(vec3f(0.55, 0.33, 0.05), vec3f(0.55, 0.55, 0.55), kind == 2u);
  }
  //                                                           
  border = fab_step(bw - bd, f);
  let tdir = vec2f(-bn.y, bn.x);
  if (border > 0.0) {
    let bdir = normalize(bn + tdir * 0.35);
    let t = fab_fill(vec2f(bt, bd), normalize(vec2f(0.35, 1.0)), 0.0008, bw * 1.3, f);
    let u = saturate(bd / bw);
    let cush = sin(u * 3.14159);
    let k = min(1.0, bw / (f * 2.0)) * FAB_PATCHK;
    let slope = cos(u * 3.14159) * 0.7 * k;
    e.c = mix(e.c, bc * (1.0 + t.x * FAB_PATCHK) * (1.0 - 0.12 * (1.0 - cush) * k), border);
    e.g = mix(e.g, -bn * slope + (tdir * t.y) * FAB_PATCHK, border);
    rim *= 1.0 - border; e.edge *= 1.0 - border;
    if (border > 0.5) { e.dir = bdir; }
  }
  //                                                 
  let w1 = fab_nd(p / 0.03 + 3.0); let w2 = fab_nd(p / vec2f(0.05, 0.016) + 9.0);
  var g = e.g + rim + (w1.yz * 0.07 + w2.yz * vec2f(0.03, 0.09)) * FAB_PATCHK;
  let fade = fab_n(p / 0.02 + 5.0) - 0.5;
  var c = e.c * (1.0 + fade * 0.08) * (1.0 - 0.2 * e.edge * min(FAB_PATCHK, 1.2));
  c *= 1.0 - 0.15 * fab_bell((bd - bw - 0.0004) / max(0.0006, f)) * min(FAB_PATCHK, 1.2);
  let gl = length(g); if (gl > 1.2) { g *= 1.2 / gl; }
  s.n = normalize(i.ng - i.tangent * g.x - i.btan * g.y);
  s.anisoDir = normalize(i.tangent * e.dir.x + i.btan * e.dir.y);
  s.aniso = 0.35 * min(FAB_PATCHK, 1.0);
  s.rough = clamp(0.7 + fade * 0.1 - 0.08 * border, 0.4, 1.0);
  s.sheen = 0.2; s.f0 = 0.03; s.metal = 0.0;
  s.albedo = c * i.tint; s.cavity = 1.0 - 0.3 * e.edge;
  if (FAB_DEBUG == 4) { s.albedo = vec3f(0.5); s.n = i.ng; s.cavity = 1.0; s.aniso = 0.0; }
  o.s = s; o.emit = vec3f(0); o.occl = s.cavity * i.ao; o.selfShadow = 0.0;
  o = x13texsuit_patch(o, i, V, x, p, e.dir, f);
  return o;
}

${lay}
${xw(sewCode())}
${x13texsuitCode(!!(FM && baked && sewOn()))}
//                                                                             
fn fab_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  if ((x.user.x & 15u) == 10u) { return fab_patch(i, V, x); } ${x13texsuitTrim(!!(FM && baked && sewOn()))}
  ${xw('if (i.edge > 1100.0) { return x13fabric_trim(i, x); }')}
  var o: MkOut; var s = mk_default_surf(i.ng);
  let tg = x.user.x; let role = tg & 15u; let side = (tg >> 4u) & 1u; let who = (tg >> 5u) & 1u; let red = ((tg >> 6u) & 1u) == 1u;
  let pk = unpack4x8unorm(x.user.y);
  let was = pk.rgb * pk.rgb;
  //                                                                               
  let base = select(FAB_WHITE * (was / 0.64), was * 1.1, red);
  let E = x.extra; let uv = i.uv;
  let fx = length(i.duvx); let fy = length(i.duvy);
  let f = clamp(max(sqrt(fx * fy), 0.5 * max(fx, fy)), 2e-5, 0.5);
  let seed = role * 1009u + side * 337u + who * 6131u;
  let so = vec2f(f32(side) * 3.1 + f32(who) * 7.7, f32(role) * 1.3 + f32(who));
  var S = fab_zero();
  var work = 0.5; var C = 0.0; var shear = vec3f(0); var scale = 1.0; var tuft = 0.0;
  var loop_ = 0.0;      //              
  var tan_ = 0.3;       //                                         
  var panel = 0.0;
  var along = false;    //                    
  let marked = i.edge > 3.5 && i.edge < 5.5;
${fm(
  `  //                                                                                              
  var lf = 0.0; var lslot = 0u; var lwear = -1.0;
  if (i.edge > 199.5 && i.edge < 999.0 && role <= 4u) { let q = i.edge - 199.5; let c = u32(q * 0.5); lwear = saturate(q - 0.5 - 2.0 * f32(c)); lf = f32(c % 33u) / 32.0; lslot = ${M.at || 16}u + c / 33u; }
  fab_leg = lf;
  let wear = select(select(saturate(select(i.edge, i.edge - 4.0, marked)), 0.0, i.edge > 50.0), lwear, lwear >= 0.0);`,
  `  let wear = select(saturate(select(i.edge, i.edge - 4.0, marked)), 0.0, i.edge > 50.0);`,
)}

  //                                                     
  let lid = ((tg >> 7u) & 15u) | (((tg >> 19u) & 31u) << 4u);
  let cl = (tg >> 11u) & 7u;
  var geo = 0.0;
  if (cl != 0u) {
    let ho = (tg >> 17u) & 3u;
    let lv = lod_level();
    if (ho == 0u) { geo = 1.0; }
    else if (ho == 1u) { geo = select(0.0, 1.0, lv >= 0.0); }
    else if (ho == 2u) { geo = select(1.0 - smoothstep(FAB_FADE.x, FAB_FADE.y, f), 1.0, lv >= 0.0); }
    else { geo = select(0.0, 1.0, marked); }
    geo *= 1.0 - f32((tg >> 14u) & 7u) / 7.0;
  }
  //                                                                     
  fab_form = select(0.0, 1.0, geo > 0.99 && role == 1u);
  let gf = select(1.0, 1.0 - geo, (cl & 1u) != 0u);
${fm(
  `  let lkeep = mix(1.0, FAB_FM2.w, lf);
  let gs = select(1.0, 1.0 - geo, (cl & 2u) != 0u) * lkeep;
  let gt = select(1.0, 1.0 - geo, (cl & 4u) != 0u) * lkeep;`,
  `  let gs = select(1.0, 1.0 - geo, (cl & 2u) != 0u);
  let gt = select(1.0, 1.0 - geo, (cl & 4u) != 0u);`,
)}
  //                                                                                        
  var np = 0u; var pw = 0.01; var p0 = vec4f(0); var p1 = vec4f(0); var p2 = vec4f(0);

  if (role <= 3u) {
    C = max(E.x, 0.1);
    let a = uv.x / C * 6.2831853; let R = C / 6.2831853;
    let sg = select(1.0, -1.0, side == 1u); let outA = sg * 1.5707963;
    let v = uv.y;
//PROC{
    let sh = fab_nm(uv, C, vec2f(0.25, 0.2), seed + 702u);
    shear = (sh - vec3f(0.5, 0, 0)) * 0.05;
//PROC}
    if (role == 1u) {
      let J = E.w; let cr = FAB_ACROOK;
      let inside = 0.5 + 0.5 * cos(a - cr);
      let jz = fab_bell((v - J) / 0.12);
      work = 0.42 + 0.55 * jz * (0.35 + 0.65 * inside);
      work += 0.3 * fab_bell((v - FAB_ARM.z) / 0.05) + 0.3 * fab_bell((v - FAB_ARM.y + 0.04) / 0.04);
      work += 0.3 * fab_bell((v - 0.04) / 0.06) * (0.5 - 0.5 * cos(a - outA));
      let b0 = select(J - 0.1, E.y, E.y > -1.0); let b1 = select(J + 0.11, E.z, E.z > -1.0 && E.z < 2.0);
      let tm = smoothstep(b0 - 0.03, b0 + 0.02, v) * (1.0 - smoothstep(b1 - 0.02, b1 + 0.03, v));
      tuft = (1.0 - tm) * step(FAB_ARM.z, v) * 0.5;
      panel = step(b0, v) + step(b1, v) + step(FAB_ARM.z, v);
    } else if (role == 2u) {
      let J = E.w; let cr = FAB_LCROOK; let hem = FAB_LEG.y;
      let inside = 0.5 + 0.5 * cos(a - cr);
      let jz = fab_bell((v - J) / 0.15);
      scale = 1.15;
      work = 0.4 + 0.5 * jz * (0.5 + 0.5 * inside);
      work += 0.3 * fab_bell((v - 0.12) / 0.08) + 0.3 * fab_bell((v - hem + 0.07) / 0.06);
      work *= 1.0 - 0.8 * smoothstep(hem - 0.03, hem - 0.015, v);
      //                                                                
      let hipz = fab_bell((v - 0.1) / 0.12); let ai = a + outA;
      shear += vec3f(0.05 * hipz * cos(ai), -0.05 * hipz * sin(ai) / R, 0.0);
      let b0 = select(J - 0.13, E.y, E.y > -1.0); let b1 = select(J + 0.15, E.z, E.z > -1.0 && E.z < 2.0);
      let tm = smoothstep(b0 - 0.03, b0 + 0.02, v) * (1.0 - smoothstep(b1 - 0.02, b1 + 0.03, v));
      tuft = (1.0 - tm) * smoothstep(0.05, 0.12, v) * (1.0 - smoothstep(hem - 0.05, hem - 0.03, v));
      tan_ = 0.25 + 0.6 * (1.0 - smoothstep(0.15, 0.3, v));
      panel = step(0.16, v) + step(b0, v) + step(b1, v);
    } else {
      work = 0.55 + 0.3 * smoothstep(0.05, 0.2, v);
      let fan = smoothstep(0.06, 0.25, v);
      shear += vec3f(0.06 * fan * cos(a * 2.0), -0.12 * fan * sin(a * 2.0) / R, 0.0);
      scale = 1.2;
      tan_ = 0.8;
    }
  } else if (role == 4u) {
    //                          
    C = max(E.x, 0.3); let R = C / 6.2831853;
    let a = fab_wrap(uv.x / C * 6.2831853 * FAB_TDIR + FAB_TU);
    let y = uv.y;
    work = 0.3 + 0.3 * (1.0 - smoothstep(E.y + 0.05, E.y + 0.22, y));
    scale = 1.4;
//PROC{
    shear = (fab_nm(uv, C, vec2f(0.3, 0.2), seed + 702u) - vec3f(0.5, 0, 0)) * 0.12;
//PROC}
    let sg = select(-1.0, 1.0, a > 0.0);
    let q = vec2f((abs(a) - 1.5707963) * R, y - FAB_SH.y + 0.01);
    let l = length(q) + 1e-5;
    tuft = 0.6; tan_ = 0.6;
    panel = step(l, 0.17) + step(0.0, a) * 2.0;
  } else if (role == 5u || role == 6u) {
    let P = i.pos;
    if (role == 5u) {
      let gaiter = abs(uv.y - P.z) > 0.003;
      work = 0.4; scale = 0.8;
      if (gaiter) {
        work = 0.8;
        np = 1u; p0 = vec4f(P.y - 0.05, atan2(P.x, P.z) * 0.088, 71.0, 1.0);
      } else {
        let across = uv.x - 0.225;
        work += 0.5 * fab_bell((P.z - 0.05) / 0.04);
        np = 3u; p0 = vec4f(P.z - 0.03, across, 134.0, 1.0);
        p1 = vec4f(P.z - 0.155, across, 215.0, 0.8); p2 = vec4f(P.z - 0.065, across, 263.0, 0.8);
      }
    } else {
      work = 0.15; scale = 0.7;
      let d = select(E.y - P.z, P.z - E.x, P.z > 0.05);
      np = 1u; p0 = vec4f(d - 0.012, uv.x, 72.0, 1.0);
    }
    tan_ = 0.4;
  } else {
    work = clamp(E.w * 1.5, 0.2, 0.7);
    if (role == 8u) {
      let g = max(E.xy, vec2f(0.05));
      let q = (fract(uv / g + 0.5) - 0.5) * g;
      np = 2u; pw = 0.012; p0 = vec4f(q.x, uv.y, 102.0, 1.0); p1 = vec4f(q.y, uv.x, 134.0, 1.0);
      panel = dot(floor(uv / g), vec2f(1.0, 7.0));
    }
    if (role == 9u) { work = 0.6; np = 1u; p0 = vec4f(uv.y - 0.1, uv.x, 71.0, 1.0); }
  }

  fab_sew(&S, select(0xffffu, lid, role <= 4u), uv, f, gs * FAB_SEAM, gt * FAB_SEAM, seed, np, pw, p0, p1, p2);
  loop_ = S.vel;

  //             
  let free = select(1.0 - 0.6 * S.stiff, 1.0 - S.stiff, role <= 4u);
  let cp = select(uv + so, uv, C > 0.0);
  var K = fab_zero();
  var bmark = -1.0; var selfS = 0.0;${fm(' var ltone = 0.0; var lcap = 1.3;')}
//BAKED{
  {
    var q = (uv + so) / 0.6; var sc = vec2f(1.0 / 0.6); var lay = 5u; var amt = saturate(work * 1.3); var cl0 = 0u;
    let lset = who * 6u;
    if (role == 1u) { sc = vec2f(1.0 / C, 1.0 / 0.6); q = vec2f(uv.x, uv.y - (E.w - 0.3) + 0.1) * sc; lay = side + lset; }
    else if (role == 2u) { sc = vec2f(1.0 / C, 1.0); q = vec2f(uv.x, uv.y - (E.w - 0.43) + 0.12) * sc; lay = 2u + side + lset; }
    else if (role == 3u) { sc = vec2f(1.0 / C, 2.5); q = vec2f(uv.x, uv.y + 0.04) * sc; lay = 4u + lset; }
    else if (role == 4u) { sc = vec2f(1.0 / C, 1.0 / 0.48); q = vec2f(uv.x, uv.y - 0.11) * sc; lay = 11u; }
    if (lay != 5u) { q.y = clamp(q.y, 0.004, 0.996); cl0 = lid + 1u; amt = 1.0; }
    var t = tx_layer(TX_fabric_folds, q, lay, i.duvx * sc, i.duvy * sc);
    if (fab_form > 0.5) {
      //                                                                                                
      let R2 = mat2x2f(0.866, 0.5, -0.5, 0.866) * 1.6;
      let t2 = tx_layer(TX_fabric_folds, R2 * uv, 5u, R2 * i.duvx, R2 * i.duvy);
      let g2 = transpose(R2) * (t2.xy - 128.0 / 255.0) / 1.6;
      let mw = smoothstep(0.15, 0.2, uv.y);
      t = vec4f(mix(t.xy, g2 + 128.0 / 255.0, mw), mix(t.z, t2.z, mw), t.w);
    }
    //                                                                                                     
${fm(
  `    let lon = lf > 0.5;
    var c0 = tx_layer(TX_fabric_coarse, q, select(cl0, lslot, lon), i.duvx * sc, i.duvy * sc);
    var c1 = c0;
    if (lf > 0.0 && lf < 1.0) { let c2 = tx_layer(TX_fabric_coarse, q, select(lslot, cl0, lon), i.duvx * sc, i.duvy * sc); if (lon) { c0 = c2; } else { c1 = c2; } }
    var kf = select(max(free, 0.0) * amt, select(c0.w, 0.8, lon), lay != 5u) * FAB_CREASE * FAB_RELIEF * (1.0 - 0.3 * fab_form);
    let Ls = fab_sun(i, V, x);
    let nl = Ls.z;
    //                                                                                 
    let lit = select(1.0, smoothstep(-0.15, 0.3, nl), Ls.w > 0.0);
    if (lf > 0.0) {
      //                                                                                    
      let R2 = mat2x2f(0.866, 0.5, -0.5, 0.866) * 1.6;
      let t2 = tx_layer(TX_fabric_folds, R2 * uv, 5u, R2 * i.duvx, R2 * i.duvy);
      let g2 = transpose(R2) * (t2.xy - 128.0 / 255.0) / 1.6;
      t = vec4f(mix(t.xy, g2 + 128.0 / 255.0, lf), mix(t.z, t2.z, lf), t.w);
      kf = mix(kf, FAB_FM2.z * FAB_CREASE * FAB_RELIEF * (1.0 - 0.5 * S.stiff), lf);
    }
    let hh = (t.z - 128.0 / 255.0) * 0.008 * kf;
    let hr = select(0.016 * amt, FAB_FM.y, lon);
    let h0 = (select(c0.z, c1.z, lon) - 0.5) * hr;
    let g0 = (c0.xy - 0.5) * 3.0 * amt; let g1 = (t.xy - 128.0 / 255.0) * 1.6 * kf;
    K.g = g0 * gf + g1;
    K.h = hh;
    K.cav = mix(saturate((0.0002 - hh) / 0.0026) * 0.85, select(0.12, 0.07, lay == 11u || lay == 5u) * kf, smoothstep(0.004, 0.03, f));
    K.crest = saturate(hh / 0.0012);
    if (lf > 0.0) {
      let keep = mix(FAB_FM3.x, 1.0, lit);
      let kv = clamp(1.0 / max(Ls.w, 0.3), 0.8, 1.5);
      let gl0 = (c1.xy - 0.5) * FAB_FM.x * vec2f(1.0, select(1.0, kv, Ls.w > 0.0)) * keep;
      let lc = saturate(c1.w * FAB_FM.z) * keep;
      K.g = mix(g0 * gf, gl0, lf) + g1;
      K.cav = max(K.cav, lc * lf);
      K.crest = max(K.crest, saturate((c1.z - 0.5) * 6.0) * lf);
      ltone = lf * (FAB_FM3.y * clamp(-dot(gl0, Ls.xy), -0.6, 0.6) * lit + FAB_FM3.z - FAB_FM3.w * lc);
      lcap = mix(1.3, FAB_FMCAP, lf);
    }
    if (Ls.w > 0.0 && nl > 0.02 && f < 0.006 && FAB_SHADE > 0.0 && fab_form < 0.5) {
      let far = 1.0 - smoothstep(0.003, 0.006, f);
      var occ = 0.0;
      if (nl < 0.85) {
        let ll = max(length(Ls.xy), 1e-3);
        let dir = Ls.xy / ll; let rise = nl / ll;
        let ml = select(cl0, lslot, lon); let mr = select(1.0, FAB_FM2.x, lon); let ms = select(1.0, FAB_FM2.y, lon);
        for (var k = 1; k <= 6; k++) {
          let dist = 0.0016 * f32(k) * (0.7 + 0.25 * f32(k)) * mr;
          var qs = q + dir * dist * sc;
          if (lay != 5u) { qs.y = clamp(qs.y, 0.004, 0.996); }
          let hs = (tx_layer(TX_fabric_coarse, qs, ml, i.duvx * sc, i.duvy * sc).z - 0.5) * hr;
          occ = max(occ, saturate(((hs - h0) - rise * dist - 0.0002) / ((0.0006 + dist * 0.12) * ms)));
        }
      }
      selfS = occ * select(FAB_CAST * (1.0 - 2.0 * lf), FAB_FM.w * (2.0 * lf - 1.0), lon) * far;
    }`,
  `    let c0 = tx_layer(TX_fabric_coarse, q, cl0, i.duvx * sc, i.duvy * sc);
    let kf = select(max(free, 0.0) * amt, c0.w, lay != 5u) * FAB_CREASE * FAB_RELIEF * (1.0 - 0.3 * fab_form);
    let hh = (t.z - 128.0 / 255.0) * 0.008 * kf;
    let h0 = (c0.z - 0.5) * 0.016 * amt;
    //                                                                                                    
    let g0 = (c0.xy - 0.5) * 3.0 * amt; let g1 = (t.xy - 128.0 / 255.0) * 1.6 * kf;
    K.g = g0 * gf + g1;
    K.h = hh;
    //                                                                                             
    K.cav = mix(saturate((0.0002 - hh) / 0.0026) * 0.85, select(0.12, 0.07, lay == 11u || lay == 5u) * kf, smoothstep(0.004, 0.03, f));
    K.crest = saturate(hh / 0.0012);
    //                                                                      
    let Ls = fab_sun(i, V, x);
    let nl = Ls.z;
    if (Ls.w > 0.0 && nl > 0.02 && f < 0.006 && FAB_SHADE > 0.0 && fab_form < 0.5) {
      let far = 1.0 - smoothstep(0.003, 0.006, f);
      var occ = 0.0;
      if (nl < 0.85) {
        let ll = max(length(Ls.xy), 1e-3);
        let dir = Ls.xy / ll; let rise = nl / ll;
        for (var k = 1; k <= 6; k++) {
          let dist = 0.0016 * f32(k) * (0.7 + 0.25 * f32(k));
          var qs = q + dir * dist * sc;
          if (lay != 5u) { qs.y = clamp(qs.y, 0.004, 0.996); }
          let hs = (tx_layer(TX_fabric_coarse, qs, cl0, i.duvx * sc, i.duvy * sc).z - 0.5) * 0.016 * amt;
          occ = max(occ, saturate(((hs - h0) - rise * dist - 0.0002) / (0.0006 + dist * 0.12)));
        }
      }
      selfS = occ * FAB_CAST * far;
    }`,
)}
    bmark = select(t.w * smoothstep(0.05, 0.5, wear), t.w, lay < 5u || (lay > 5u && lay < 11u));
    ${xw(SEW_READ)}
    shear = vec3f(0);
  }
//BAKED}
//PROC{
  let grp = fab_nm(cp, C, vec2f(0.15, 0.12), seed + 800u).x;
  let dens = saturate(work * (0.2 + 1.4 * grp));
  let cq = vec2f(cp.x, cp.y + shear.x);
  fab_field(&K, cq, C, 0.16 * scale, 0.04 * scale, dens * 0.7, 0.005 * scale, 1.4, f, seed + 300u, free);
  fab_field(&K, cq + vec2f(0.0, 0.37), C, 0.09 * scale, 0.02 * scale, dens * 0.4, 0.0012 * scale, 1.4, f, seed + 320u, free);
  K.g *= gf;
  let cv = fab_vis(0.012, f) * free;
  if (cv > 0.0) { let r = fab_crumple(cp, C, vec2f(0.03, 0.018), 0.0004 * FAB_CREASE * cv, seed + 340u); K.h += r.x; K.g += r.yz; }
//PROC}
  S.g += vec2f(K.g.x + K.g.y * shear.y, K.g.y * (1.0 + shear.z)); S.h += K.h;
  S.cav *= 1.0 - 0.3 * fab_form; S.cav = max(S.cav, K.cav); S.crest = max(S.crest, K.crest);
  if (tuft > 0.0) { fab_tufts(&S, cp, C, f, seed + 360u, tuft * free); }

  //                                                                                              
  let pr = fab_r(fab_hc(vec2f(panel, 3.0), seed), 0u) - 0.5;
  let broad = fab_nm(cp, C, vec2f(0.25, 0.25), seed + 810u).x - 0.5;
  let mid = fab_nm(cp, C, vec2f(0.05, 0.05), seed + 811u).x - 0.5;
  let kt = min(FAB_K, 1.5);
  let tone = (pr * 0.03 + broad * 0.05 + mid * 0.025) * kt;

  //                                                                                                  
  let wp = uv + so;
  var grime = 0.0; var mark = 0.0; var fuzz = 0.0;
  if (FAB_WEAR > 0.0) {
    mark = fab_specks(wp, 0.025 + 0.25 * wear, f, seed + 400u) * 0.8;
    if (bmark >= 0.0) { mark = max(mark, bmark); }
    if (wear > 0.02) {
      let n1 = fab_fbm(wp * 11.0 + 3.0);
      let n2 = mix(0.5, fab_n(wp * 90.0), fab_vis(0.01, f));
      grime = smoothstep(0.4, 0.7, wear * 0.85 + (n1 - 0.5) * 1.1) * (0.5 + 0.5 * n2) * 0.8;
      fuzz = smoothstep(0.3, 0.8, wear + (n1 - 0.5) * 0.8);
      let sv = fab_vis(0.03, f);
      var sm = select(wear * 0.12, 0.0, bmark >= 0.0);
      if (sv > 0.0 && bmark < 0.0) {
        let big = fab_smudge(wp, vec2f(0.07, 0.045), wear * 0.8, f, seed + 410u);
        var small = 0.0;
        if (f < 0.004) { small = fab_smudge(wp + 1.7, vec2f(0.03, 0.02), wear * 0.5, f, seed + 420u) * fab_vis(0.012, f); }
        sm = mix(sm, max(big, small * 0.8), sv);
      }
      //                                         
      mark = max(mark, sm * smoothstep(0.05, 0.4, wear) * (0.75 + 0.5 * S.crest) * (1.0 - 0.5 * S.cav));
    }
  }
  grime = saturate(grime * FAB_WEAR); mark = saturate(mark * FAB_WEAR); fuzz = saturate(fuzz * FAB_WEAR);

  ${globalThis.__x13texsuit?.on && globalThis.__cfg?.weaveSkip !== false ? 'var wv = vec4f(0.0, 0.0, 0.0, 0.5); let wvn = 1.0 - x13texsuit_old(f); if (wvn > 0.0) { wv = mix(wv, fab_weave(uv + so * 0.01, f), wvn); }' : 'let wv = fab_weave(uv + so * 0.01, f);'}
  let wk = FAB_WEAVE * (1.0 - 0.5 * fuzz) * (1.0 - loop_) * (1.0 - 0.8 * x13texsuit_old(f));
  S.g += wv.yz * wk;
  var fz = 0.0;
  if (loop_ > 0.0) {
    let lv = fab_vis(0.003, f); let n = fab_nd(uv / 0.0018);
    fz = (n.x - 0.5) * lv; S.g += n.yz * 0.12 * lv * loop_;
  }

  //             
  var c = base * (1.0 + tone + wv.x * wk);
  c = mix(c, FAB_WHITE * vec3f(1.12, 1.1, 1.2) * (1.0 + fz * 0.15), loop_);
  //                                                                                      
  let thc = select(base * vec3f(0.84, 0.78, 0.69), base * 0.85, red);
  let sk = min(FAB_SEAM, 1.3);
  c *= 1.0 - 0.03 * S.band * sk;
  c = mix(c, thc, saturate(S.thr * sk));
  c *= 1.0 - 0.15 * S.hole * sk;
  let gcol = mix(vec3f(0.84, 0.83, 0.82), vec3f(0.90, 0.80, 0.66), tan_);
  c *= mix(vec3f(1), gcol, grime * (0.7 + 0.5 * S.cav));
  let mcol = mix(vec3f(0.60, 0.59, 0.58), vec3f(0.70, 0.61, 0.50), tan_ * 0.7);
  c *= mix(vec3f(1), select(mcol, vec3f(0.8, 1.3, 1.3), red), mark * (0.8 + 0.4 * wv.w));
  //                                                                                                            
  c *= 1.015 - 0.1 * S.cav * min(FAB_SHADE, 1.5);

  ${xw(SEW_APPLY)}${xw(x13texsuitUnrip(SEW_APPLY))}
${fm(
  `  c *= max(0.3, 1.0 + ltone);
  var g = S.g; let gl = length(g); if (gl > lcap) { g *= lcap / gl; }`,
  `  var g = S.g; let gl = length(g); if (gl > 1.3) { g *= 1.3 / gl; }`,
)}
  s.n = normalize(i.ng - i.tangent * g.x - i.btan * g.y);
  s.anisoDir = i.tangent;
  //                                                        
  var r = 0.86 + pr * 0.06 + broad * 0.08 + mid * 0.06 + (0.5 - wv.w) * 0.08;
  r += 0.06 * fuzz + 0.03 * grime - 0.04 * mark * (1.0 - tan_) - 0.05 * S.thr;
  r = mix(r, 0.97, loop_);
  if (role == 6u) { r -= 0.12; }
  s.rough = clamp(r, 0.6, 1.0);
  s.sheen = clamp(select(0.32, 0.22, red) + 0.1 * fuzz - 0.08 * mark + mid * 0.1, 0.0, 1.0);
  s.f0 = 0.035; s.metal = 0.0;
  if (FAB_DEBUG == 1) { c = vec3f(wear, mark, grime); }
  if (FAB_DEBUG == 3) { c = vec3f(1.0 - gf, 1.0 - gs, 1.0 - gt) * 0.8 + 0.05; }
  if (FAB_DEBUG == 2) { c = vec3f(fract(uv.x * 10.0), fract(uv.y * 10.0), 0.2); }
  if (FAB_DEBUG == 5) { let L = fab_sun(i, V, x); c = vec3f(0); o.emit = vec3f(saturate(L.z), select(0.0, 0.3, L.w > 0.0), saturate(L.w - 1.0)) * 1.0; }
  if (FAB_DEBUG == 6) { c = vec3f(1.0 - S.cav, 1.0 - selfS, 1.0); }
  s.albedo = c * i.tint; s.cavity = 1.0 - 0.7 * saturate(S.cav * FAB_SHADE);
  if (FAB_DEBUG == 4) { s.albedo = vec3f(0.5); s.n = i.ng; s.cavity = 1.0; s.rough = 0.8; s.sheen = 0.0; }
  o.s = s; if (FAB_DEBUG != 5) { o.emit = vec3f(0); } o.occl = s.cavity * i.ao;
  //                                                                            
  o.selfShadow = select(saturate(max(selfS * FAB_SHADE, 0.22 * saturate(S.cav) * FAB_SHADE)), 0.0, FAB_DEBUG == 4);
  ${xw(SEW_POST)}
  o = x13texsuit_apply(o, i, V, x, f, so * 0.013, loop_, fuzz, vec3f(K.g, K.crest - K.cav));
  return o;
}
`;
  return baked ? src.replace(/\/\/PROC\{[\s\S]*?\/\/PROC\}/g, '') : src.replace(/\/\/BAKED\{[\s\S]*?\/\/BAKED\}/g, '');
}
