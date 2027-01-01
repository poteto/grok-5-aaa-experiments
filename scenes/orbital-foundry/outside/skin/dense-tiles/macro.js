const f = (v) => (+v).toFixed(6);
export const SPAN = 0.3,
  NV = 7,
  NV_CHIP = 3,
  TEXEL = SPAN / 2048,
  SLOPE = 0.5,
  FSLOPE = 1.5;
export const MACRO = /* wgsl */ `
const hm_tile_SPAN = ${f(SPAN)};
const hm_tile_AP = 0.1225;
fn hm_tile_h(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn hm_tile_hc(c: vec2i, s: u32) -> u32 { return hm_tile_h((bitcast<u32>(c.x) * 1597334677u) ^ hm_tile_h((bitcast<u32>(c.y) * 3812015801u) ^ (s * 2654435761u))); }
fn hm_tile_r(h: u32) -> vec4f { let g = hm_tile_h(h ^ 0x9e3779b9u); return vec4f(f32(h & 65535u), f32(h >> 16u), f32(g & 65535u), f32(g >> 16u)) / 65535.0; }
fn hm_tile_k(i: i32, s: u32) -> vec4f { return hm_tile_r(hm_tile_hc(vec2i(i, 77), s)); }
fn hm_tile_fade(size: f32, tx: f32) -> f32 { return 1.0 - smoothstep(0.35, 1.1, tx / size); }
fn hm_tile_g(x: f32) -> f32 { return exp(-x * x); }
fn hm_tile_cov(d: f32, tx: f32) -> f32 { return saturate(d / max(tx, 2e-5) + 0.5); }
fn hm_tile_rot(p: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }
fn hm_tile_wrap(c: vec2i, n: vec2i) -> vec2i { if (n.x == 0) { return c; } return ((c % n) + n) % n; }
fn hm_tile_n(p: vec2f, s: u32, n: vec2i) -> f32 {
  let i = vec2i(floor(p)); let q = fract(p); let u = q * q * (3.0 - 2.0 * q);
  let a = f32(hm_tile_hc(hm_tile_wrap(i, n), s) >> 8u); let b = f32(hm_tile_hc(hm_tile_wrap(i + vec2i(1, 0), n), s) >> 8u);
  let c = f32(hm_tile_hc(hm_tile_wrap(i + vec2i(0, 1), n), s) >> 8u); let d = f32(hm_tile_hc(hm_tile_wrap(i + vec2i(1, 1), n), s) >> 8u);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) / 16777216.0 - 0.5;
}
//                                            
fn hm_tile_j(x: f32, s: u32) -> f32 { let i = i32(floor(x)); return mix(f32(hm_tile_hc(vec2i(i, 5), s) >> 8u), f32(hm_tile_hc(vec2i(i + 1, 5), s) >> 8u), fract(x)) / 16777216.0 - 0.5; }

//                                                      
fn hm_tile_edge(o: vec2f) -> vec3f {
  let a = abs(o); var p = a;
  if (p.y > p.x * 0.57735) { p = vec2f(p.x * 0.5 + p.y * 0.8660254, abs(p.x * 0.8660254 - p.y * 0.5)); }
  let r = 0.024; let n = vec2f(0.8660254, 0.5); let q = p - vec2f((hm_tile_AP - r) / 0.8660254, 0.0);
  var d = hm_tile_AP - dot(p, n); var m = n;
  if (q.x > 0.0 && q.y < q.x * 0.57735) { let l = max(length(q), 1e-6); d = r - l; m = q / l; }
  if (a.y > a.x * 0.57735) { let mm = vec2f(m.x, m.y * select(-1.0, 1.0, a.x * 0.8660254 - a.y * 0.5 >= 0.0)); m = vec2f(mm.x * 0.5 + mm.y * 0.8660254, mm.x * 0.8660254 - mm.y * 0.5); }
  return vec3f(d, m * select(vec2f(-1.0), vec2f(1.0), o >= vec2f(0.0)));
}

//                                                                                                              
fn hm_tile_peel(p: vec2f, cell: f32, s: u32) -> f32 {
  let g = p / cell; let i = vec2i(floor(g)); var h = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = i + vec2i(x, y); let r = hm_tile_r(hm_tile_hc(c, s));
    let d = g - (vec2f(c) + 0.15 + 0.7 * r.xy); let rad = 0.55 + 0.4 * r.z;
    let w = max(1.0 - dot(d, d) / (rad * rad), 0.0);
    h += w * w * w * (0.3 + 1.2 * r.w);
  } }
  return h - 0.4;
}
//                                                                                                 
fn hm_tile_domes(p: vec2f, cell: f32, s: u32) -> vec2f {
  let g = p / cell; let i = vec2i(floor(g)); var o = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = i + vec2i(x, y); let r = hm_tile_r(hm_tile_hc(c, s));
    let d = g - (vec2f(c) + 0.1 + 0.8 * r.xy); let rad = 0.3 + 0.4 * r.z;
    let w = max(1.0 - dot(d, d) / (rad * rad), 0.0);
    let v = sqrt(w) * w * (0.5 + 0.7 * r.w);
    if (v > o.x) { o = vec2f(v, r.w); }
  } }
  return o;
}
//                                                                                  
fn hm_tile_pits(p: vec2f, cell: f32, dens: f32, r0: f32, r1: f32, tx: f32, s: u32, n: vec2i) -> vec3f {
  let g = p / cell; let i = vec2i(floor(g)); let r = hm_tile_r(hm_tile_hc(hm_tile_wrap(i, n), s));
  if (r.w > dens) { return vec3f(0.0); }
  let rad = mix(r0, r1, r.z * r.z);
  let d = (g - vec2f(i) - 0.5 - (r.xy - 0.5) * (1.0 - 2.6 * rad)) / rad;
  let l = length(d * vec2f(1.0, 0.8 + 0.4 * r.x));
  let cv = hm_tile_cov((1.0 - l) * rad * cell, tx);
  let rim = hm_tile_g((l - 1.15) / 0.22);
  return vec3f(cv, -cv * sqrt(max(1.0 - l * l * 0.8, 0.0)), rim);
}
//                                                                                             
fn hm_tile_fib(p: vec2f, cell: f32, ang: f32, spread: f32, wid: f32, tx: f32, s: u32, n: i32) -> vec2f {
  let g = p / cell; let i = vec2i(floor(g)); var o = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = i + vec2i(x, y); let r = hm_tile_r(hm_tile_hc(hm_tile_wrap(c, vec2i(n)), s));
    let a = ang + (r.z - 0.5) * spread; let dir = vec2f(cos(a), sin(a));
    let q = g - (vec2f(c) + r.xy);
    var l = vec2f(dot(q, dir), dot(q, vec2f(-dir.y, dir.x)));
    l.y += (r.w - 0.5) * 0.5 * l.x * l.x;
    let len = 0.6 + 0.4 * fract(r.z * 7.3);
    let t = clamp(l.x, -len, len);
    let w = wid / cell * (0.6 + 0.8 * r.w) * (1.0 - 0.6 * (t / len) * (t / len));
    let d = length(vec2f(l.x - t, l.y));
    let ww = max(w, tx / cell * 0.5);
    let cv = saturate((ww - d) / (tx / cell) + 0.5) * (w / ww);
    let hh = cv * (0.5 + 0.5 * fract(r.w * 5.1)) * (1.0 - 0.5 * saturate(d / ww));
    if (hh > o.x) { o = vec2f(hh, fract(r.x * 9.7) - 0.5); }
  } }
  return o;
}
//                                                                        
fn hm_tile_flake(q: vec2f, rad: f32, st: f32, ang: f32, s: u32) -> f32 {
  let l = hm_tile_rot(q, -ang) / vec2f(st, 1.0);
  let a = atan2(l.y, l.x);
  // a polygon of uneven sides, so the break runs in straight facets
  let n = 7.0; let t = (a / 6.2832 + 0.5) * n; let i = floor(t); let fr = t - i;
  let r0 = 0.6 + 0.7 * hm_tile_k(i32(i) % 7, s).x; let r1 = 0.6 + 0.7 * hm_tile_k((i32(i) + 1) % 7, s).x;
  let seg = 6.2832 / n; let th = fr * seg;
  let e = rad * (r0 * r1 * sin(seg)) / (r0 * sin(th) + r1 * sin(seg - th));
  let jag = min(rad * 0.15, 0.0018) * (hm_tile_j(a * rad / 0.003 + 50.0, s + 1u) + 0.4 * hm_tile_j(a * rad / 0.001 + 150.0, s + 2u));
  return e - length(l) + jag;
}

//                                   
fn hm_tile_face(p: vec2f, tx: f32, layer: u32) -> vec4f {
  let s = layer * 131u + 17u;
  let E = hm_tile_edge(p); let d = E.x;
  if (d < -0.012) { return vec4f(0.0); }
  let T = hm_tile_k(0, s); let T2 = hm_tile_k(1, s);
  let chipped = layer >= ${NV - NV_CHIP}u;
  let Z = vec2i(0);
  var h = 0.0; var tone = 0.0; var chip = 0.0;

  //                                                               
  let ra = T.x * 6.2832; let rc = vec2f(cos(ra), sin(ra)) * (0.03 + 0.05 * T.y);
  let pc = vec2f(cos(ra + 2.0 + T.z), sin(ra + 2.0 + T.z)) * (0.04 + 0.05 * T.w);

  // slight waviness of the fired body
  h += 0.00025 * hm_tile_n(p / 0.07, s + 3u, Z);

  //                                          
  let pk = (0.42 + 0.35 * T2.x) * (0.8 + 0.8 * hm_tile_n(p / 0.05, s + 4u, Z));
  let f1 = hm_tile_fade(0.006, tx); let f2 = hm_tile_fade(0.003, tx); let f3 = hm_tile_fade(0.0009, tx);
  let f0 = hm_tile_fade(0.012, tx);
  if (f0 > 0.0) { let v = hm_tile_peel(hm_tile_rot(p, 1.1), 0.013, s + 8u) * f0; h += 0.00012 * v * pk; tone += 0.12 * v; }
  //                                                                    
  let fa0 = T.z * 6.2832; let fq = hm_tile_rot(p, fa0);
  let fl = floor(fq.y / 0.03); let fr = hm_tile_k(i32(fl), s + 9u);
  if (fr.x < 0.45) {
    let fx = fq.x - (fr.y - 0.5) * 0.14; let hl = 0.012 + 0.014 * fr.z;
    let fy = (fract(fq.y / 0.03) - 0.5) * 0.03 + 0.004 * sin(fx * 60.0 + fr.w * 6.0);
    let env = 1.0 - smoothstep(hl * 0.3, hl, abs(fx));
    let ridge = hm_tile_g(fy / max(0.0025 + 0.002 * fr.w, tx)) * env;
    h += 0.00015 * ridge; tone += 0.22 * ridge;
  }
  if (f1 > 0.0) { let v = hm_tile_peel(p, 0.0065, s + 5u) * f1; h += 0.00016 * v * pk; tone += 0.08 * v; }
  if (f2 > 0.0) { let v = hm_tile_domes(hm_tile_rot(p, 0.6), 0.0036, s + 6u); h += 0.00018 * v.x * f2 * (0.7 + 0.6 * pk); tone += (v.x - 0.3) * 0.3 * f2; }
  if (f3 > 0.0) { let v = hm_tile_domes(p + 0.3, 0.0014, s + 7u); h += 0.00005 * v.x * f3; tone += (v.x - 0.3) * 0.15 * f3; }

  //                                                                                  
  let W = hm_tile_k(2, s);
  let wq = hm_tile_rot(p, W.x * 6.2832);
  let wn = hm_tile_n(wq / vec2f(0.07, 0.045), s + 110u, Z) + 0.55 * hm_tile_n(wq / 0.02, s + 111u, Z) + 0.3 * hm_tile_n(wq / 0.007, s + 112u, Z) * hm_tile_fade(0.004, tx) + 0.15 * hm_tile_n(wq / 0.0025, s + 113u, Z) * hm_tile_fade(0.0015, tx);
  let wth = 0.12 + 0.12 * W.y;
  let wsoft = 0.04 + tx * 40.0;
  let wm = smoothstep(wth - wsoft, wth + wsoft, wn);
  let wfl = hm_tile_pits(p + 0.21, 0.007, 0.5 * smoothstep(wth - 0.2, wth, wn), 0.15, 0.36, tx, s + 114u, Z).x;
  let wcov = max(wm, wfl * 0.8);
  tone += (wcov - 0.3) * (0.42 + 0.2 * W.z) * (0.75 + 0.6 * hm_tile_n(p / 0.012, s + 115u, Z));
  h += 0.00012 * wcov;
  //                                                                   
  let pa = round(atan2(p.y, p.x) / 2.0943951) * 2.0943951;
  let pr = hm_tile_k(10 + i32(round(pa)), s);
  let pq = p - vec2f(cos(pa), sin(pa)) * 0.068;
  let pv = select(0.5 + 0.7 * T2.y, 1.1, layer == ${NV - 1}u) * (0.7 + 0.4 * pr.x);
  let R = 0.008 + 0.002 * pr.y; let pl = length(pq) / R;
  //                                        
  let tq = hm_tile_rot(pq, -W.w * 6.2832); let tl = 0.03 + 0.03 * pr.z;
  let tt = saturate(tq.x / tl);
  let tw = R * (0.7 - 0.45 * tt) * (1.0 + 0.5 * hm_tile_n(tq / 0.006, s + 116u, Z));
  let trail = (1.0 - smoothstep(tw * 0.4, tw + tx, abs(tq.y))) * smoothstep(0.0, R, tq.x) * (1.0 - tt) * step(0.35, pr.w);
  tone -= 0.55 * trail * pv;
  if (pl < 1.8) {
    let rw = max(0.0011, tx);
    let dish = hm_tile_cov((1.0 - pl) * R, rw * 2.0);
    h -= 0.0005 * dish * pv * (1.0 - 0.4 * pl * pl);
    let ring = hm_tile_g((pl - 1.0) * R / rw) * min(1.0, 0.0012 / rw);
    tone += (0.75 * ring - 0.4 * dish + 0.5 * hm_tile_cov((0.3 - pl) * R, rw)) * pv;
  }

  //                                                                                 
  if (T2.z > 0.25 || layer == ${NV - 1}u) {
    let hero = layer == ${NV - 1}u;
    let ang = select(T2.w * 6.2832, 1.2, hero); let q = hm_tile_rot(p - select(rc, vec2f(-0.03, 0.03), hero), -ang);
    let len = 0.03 + 0.02 * T.z; let wid = 0.011 + 0.008 * T.w;
    let e = length(q / vec2f(len, wid)) + 0.35 * hm_tile_n(q / 0.012, s + 20u, Z);
    if (e < 1.3) {
      let env = 1.0 - smoothstep(0.35, 1.15, e);
      let lane = floor(q.y / 0.0016); let lr = hm_tile_k(i32(lane), s + 21u);
      let ly = abs(fract(q.y / 0.0016) - 0.3 - 0.4 * fract(lr.x * 7.0)) * 0.0016;
      let x0 = (lr.x - 0.5) * len; let hl = len * (0.25 + 0.6 * lr.y);
      let along = 1.0 - smoothstep(hl * 0.5, hl, abs(q.x - x0));
      let fs = hm_tile_fade(0.0006, tx);
      let stroke = hm_tile_cov((0.00015 + 0.0002 * lr.z) * along - ly, tx) * along * step(0.5, lr.w);
      let l2 = floor(q.y / 0.006); let r2 = hm_tile_k(i32(l2), s + 23u);
      let a2 = 1.0 - smoothstep(hl * 0.4, hl * 1.1, abs(q.x - (r2.x - 0.5) * len));
      let w2s = (0.0008 + 0.0012 * r2.y) * a2; let y2 = abs(fract(q.y / 0.006) - 0.5) * 0.006;
      let broad = hm_tile_cov(w2s - y2, tx) * step(0.35, r2.z) * step(0.01, a2);
      tone += (0.2 + mix(0.1, stroke * 0.8, fs) + 0.7 * broad) * env;
      h -= 0.00003 * stroke * fs * env;
    }
  }
  //                                                                 
  let ge = length((p - select(pc, vec2f(-0.02, -0.07), layer == ${NV - 1}u)) / vec2f(0.032, 0.022));
  let grp = 1.0 - smoothstep(0.4, 1.2, ge);
  let fp = hm_tile_fade(0.0008, tx);
  let dens = 0.012 + 0.75 * grp;
  if (fp > 0.0) {
    let a = hm_tile_pits(p, 0.004, dens, 0.1, 0.34, tx, s + 30u, Z);
    let b = hm_tile_pits(p + 0.37, 0.0016, dens * 0.8, 0.1, 0.28, tx, s + 31u, Z);
    h += (a.y * 0.00025 + a.z * 0.00004 + b.y * 0.00012) * fp;
    tone += (-1.0 * a.x + 0.8 * a.z - 0.7 * b.x) * fp;
  }
  let gp = hm_tile_pits(p + 0.9, 0.011, 0.85 * grp, 0.18, 0.36, tx, s + 32u, Z);
  h += gp.y * 0.0007; tone += -1.0 * gp.x + 0.8 * gp.z;
  tone -= 0.3 * grp * (1.0 - 0.6 * fp);

  //                                                    
  let sa = T.w * 6.2832 + 1.0; let sc = vec2f(cos(sa), sin(sa)) * 0.095;
  let sg = (1.0 - smoothstep(0.3, 1.0, length(p - sc) / 0.025)) * step(0.3, T.x);
  if (sg > 0.0) {
    let fk = hm_tile_fade(0.0012, tx);
    var v = 0.0;
    if (fk > 0.0) { v = hm_tile_pits(p, 0.005, 0.4 * sg, 0.12, 0.36, tx, s + 40u, Z).x; }
    let v2 = hm_tile_pits(p + 0.5, 0.011, 0.6 * sg, 0.15, 0.36, tx, s + 41u, Z);
    h += v2.y * 0.0003;
    tone += mix(0.1 * sg, v * 0.9, fk) + v2.x * 0.8;
  }

  //                                                                
  if (d < 0.02) {
    let th = atan2(p.y, p.x) * 0.13;
    let w1 = hm_tile_n(vec2f(th / 0.02, 1.0), s + 50u, Z); let w2 = hm_tile_n(vec2f(th / 0.005, 3.0), s + 51u, Z);
    let w3 = hm_tile_j(th / 0.0015, s + 52u) * hm_tile_fade(0.0015, tx);
    let bw = 0.003 + 0.006 * (w1 + 0.5) + 0.002 * w2;
    let bead = hm_tile_g((d - bw) / (0.003 + 0.0015 * w2)) * smoothstep(-0.1, 0.35, w1);
    h += 0.0001 * bead * (0.6 + w2);
    let lipw = 0.0015 + 0.003 * (w1 + 0.5) + 0.002 * (w2 + 0.5) + 0.001 * w3;
    let lip = 1.0 - smoothstep(0.0, lipw + tx, d);
    h -= 0.0006 * lip * lip;
    let crest = hm_tile_g((d - lipw) / max(0.0006, tx)) * min(1.0, 0.0008 / tx);
    tone += 0.15 * bead * (w1 + 0.5) + 0.4 * w2 * (1.0 - smoothstep(0.0, 0.012, d)) - 0.3 * lip + 0.2 * crest * saturate(w2 * 2.0 + 0.3);
    //                           
    let nk = floor(th / 0.03); let nr = hm_tile_k(i32(nk), s + 53u);
    if (nr.x < 0.16) {
      let nd = hm_tile_flake(vec2f(th - (nk + 0.25 + 0.5 * nr.z) * 0.03, d + 0.0005), 0.002 + 0.0035 * nr.y * nr.y, 2.2, 0.0, s + u32(nk + 100.0));
      let nc = hm_tile_cov(nd, tx) * hm_tile_fade(0.0015, tx);
      chip = max(chip, nc * 0.7); h -= 0.0004 * nc;
    }
  }

  //                                                              
  if (chipped) {
    let hero = layer == ${NV - 1}u;
    let ca = select(4.18879 + 0.5236 * step(0.5, T.w), 3.6652, hero); let cn = vec2f(cos(ca), sin(ca));
    let cc = cn * (hm_tile_AP + select(-0.003, -0.008, hero) + hm_tile_edge(cn * hm_tile_AP).x);
    let q = p - cc;
    if (dot(q, q) < 0.008) {
      let big = select(0.012 + 0.005 * T.y, 0.021, hero);
      var cd = hm_tile_flake(q, big, select(1.2, 1.0, hero), ca + 1.5708 + (T.x - 0.5) * 0.4, s + 60u);
      cd = max(cd, hm_tile_flake(q - vec2f(-cn.y, cn.x) * big * 0.9, big * 0.5, 1.4, ca + 1.5708, s + 64u));
      let ct2 = vec2f(-cn.y, cn.x);
      for (var k = 0; k < 2; k++) {
        let r = hm_tile_k(70 + k, s); let sg2 = select(-1.0, 1.0, k < 2);
        var at = cc + ct2 * sg2 * (big * 1.4 + 0.006 + 0.015 * r.x); let e2 = hm_tile_edge(at); at += e2.yz * (e2.x + 0.001);
        cd = max(cd, hm_tile_flake(p - at, 0.0025 + 0.002 * r.y, 1.6, atan2(e2.z, e2.y) + 1.5708, s + 80u + u32(k) * 3u));
      }
      let cv = hm_tile_cov(cd, tx);
      // hairline cracks running out of the break
      if (cd < 0.0 && cd > -0.02) {
        for (var k = 0; k < 2; k++) {
          let r = hm_tile_k(90 + k, s); let a = ca + 3.14159 + (r.x - 0.5) * 1.8;
          let l = hm_tile_rot(q, -a); let len = big + 0.003 + 0.004 * r.y;
          let off = abs(l.y - 0.0015 * hm_tile_j(l.x / 0.005, s + 95u + u32(k)));
          let cr = hm_tile_cov(0.00012 * (1.0 - l.x / len) - off, tx) * step(0.0, l.x) * step(l.x, len);
          tone -= 0.6 * cr; h -= 0.00005 * cr;
        }
      }
      if (cd > -0.003) {
        //                                                                                  
        let lw = max(0.0007, tx);
        let outer = hm_tile_g((cd + lw * 0.6) / lw) * (1.0 - cv);
        let wall = hm_tile_cov(0.0022 - cd, tx);
        let under = max(wall, 0.6 * (1.0 - smoothstep(0.001, 0.0045 + tx, cd))) * cv;
        var body = 0.0; var bh = 0.0;
        let fb = hm_tile_fade(0.0005, tx);
        let lump = hm_tile_n(p / 0.009, s + 100u, Z) + 0.6 * hm_tile_n(p / 0.003, s + 101u, Z);
        bh = lump * 0.001; body = lump * 0.7 - 0.2 * smoothstep(0.002, 0.01, cd);
        if (fb > 0.0 && cv > 0.0) {
          let fa = hm_tile_fib(p, 0.002, 0.3, 3.14, 0.00016, tx, s + 102u, 0);
          let fc = hm_tile_fib(p + 0.11, 0.0013, 1.9, 3.14, 0.00012, tx, s + 103u, 0);
          let po = hm_tile_pits(p, 0.0016, 0.55, 0.12, 0.36, tx, s + 104u, Z);
          let pb = hm_tile_pits(p + 0.2, 0.0035, 0.5, 0.12, 0.34, tx, s + 105u, Z);
          let fib = max(fa.x, fc.x);
          bh += (fib * 0.00015 + po.y * 0.0004 + pb.y * 0.0008) * fb;
          body += ((fib - 0.25) * 0.8 - po.x * 0.9 - pb.x * 0.9 + 0.15) * fb;
        }
        let depth = 0.0015 * smoothstep(0.0, 0.0022, cd) + 0.002 * smoothstep(0.001, 0.01, cd);
        h = mix(h, h - depth + bh, cv);
        tone = mix(tone + 0.9 * outer, mix(body, -1.0, under), cv);
        chip = max(chip, cv);
      }
    }
  }
  return vec4f(h, tone, chip, 0.0);
}

//                                                         
fn hm_tile_felt(p: vec2f, tx: f32) -> vec4f {
  let u = p / hm_tile_SPAN;
  let tuft = hm_tile_n(u * vec2f(24.0, 48.0), 201u, vec2i(24, 48)) + 0.6 * hm_tile_n(u * vec2f(60.0, 120.0), 202u, vec2i(60, 120)) * hm_tile_fade(0.003, tx);
  let swell = hm_tile_n(u * vec2f(6.0, 12.0), 203u, vec2i(6, 12));
  var h = tuft * 0.0006; var tone = tuft * 0.8;
  let ff = hm_tile_fade(0.0006, tx);
  if (ff > 0.0) {
    let a = hm_tile_fib(p, hm_tile_SPAN / 60.0, 0.0, 1.3, 0.00018, tx, 204u, 60);
    let b = hm_tile_fib(p + vec2f(0.013, 0.007), hm_tile_SPAN / 100.0, 0.4, 1.6, 0.00016, tx, 205u, 100);
    let c = hm_tile_fib(p + vec2f(0.021, 0.003), hm_tile_SPAN / 150.0, -0.5, 2.4, 0.00012, tx, 206u, 150);
    var m = a; if (b.x > m.x) { m = b; } if (c.x * 0.8 > m.x) { m = c * vec2f(0.8, 1.0); }
    h += m.x * 0.0003 * ff;
    tone += ((m.x - 0.162) * 1.6 + m.y * 0.8 * m.x) * ff;
  }
  return vec4f(h, tone, swell, 1.0);
}

fn hm_tile_eval(uv: vec2f, tx: f32, layer: u32) -> vec4f {
  if (layer >= ${NV}u) { return hm_tile_felt(uv, tx); }
  return hm_tile_face(uv - hm_tile_SPAN * 0.5, tx, layer);
}
fn hm_tile_detail(uv: vec2f, texel: f32, layer: u32) -> vec4f {
  let e = max(texel, 0.00008);
  var A = vec4f(0.0); var g = vec2f(0.0);
  for (var i = 0; i < 3; i++) {
    let o = select(select(vec2f(0.0, e), vec2f(e, 0.0), i == 1), vec2f(0.0), i == 0);
    let v = hm_tile_eval(uv + o, texel, layer);
    if (i == 0) { A = v; } else if (i == 1) { g.x = v.x - A.x; } else { g.y = v.x - A.x; }
  }
  let felt = layer >= ${NV}u;
  g = clamp(g / e / select(${f(SLOPE)}, ${f(FSLOPE)}, felt), vec2f(-1.0), vec2f(1.0));
  return vec4f(g * 0.5 + 0.5, saturate(A.y * 0.5 + 0.5), select(saturate(A.z), saturate(A.z + 0.5), felt));
}
`;

export const MIDGEN = {
  weather: 0.18,
  trail: 0.3,
  pin: 1.3,
  pinTone: 0.45,
  chip: 1.5,
  rub: 0.4,
  pores: 0.35,
  wmean: 0.25,
};
function midMacro(mid) {
  if (!(mid > 0)) return MACRO;
  const k = Math.min(1, mid),
    G = { ...MIDGEN },
    m = (v) => f(1 + (v - 1) * k);
  let code = MACRO;
  const rep = (x, y) => {
    if (!code.includes(x)) throw new Error('mid: ' + x);
    code = code.replace(x, y);
  };
  rep('let wsoft = 0.04 + tx * 40.0;', `let wsoft = ${f(0.04 + 0.1 * k)} + tx * 40.0;`);
  rep(
    'tone += (wcov - 0.3) * (0.42 + 0.2 * W.z)',
    `tone += ${f((G.wmean - 0.3) * 0.52 * (1 - (1 + (G.weather - 1) * k)))} + ${m(G.weather)} * (wcov - 0.3) * (0.42 + 0.2 * W.z)`,
  );
  rep('h += 0.00012 * wcov;', `h += 0.00012 * ${m(G.weather)} * wcov;`);
  rep('tone -= 0.55 * trail * pv;', `tone -= 0.55 * ${m(G.trail)} * trail * pv;`);
  rep('let R = 0.008 + 0.002 * pr.y;', `let R = (0.008 + 0.002 * pr.y) * ${m(G.pin)};`);
  rep(
    'tone += (0.75 * ring - 0.4 * dish + 0.5 * hm_tile_cov((0.3 - pl) * R, rw)) * pv;',
    `tone += mix(0.75 * ring - 0.4 * dish + 0.5 * hm_tile_cov((0.3 - pl) * R, rw), ${f(G.pinTone)} * (0.6 * dish + 0.3 * ring - 0.6 * hm_tile_cov((0.3 - pl) * R, rw)), ${f(k)}) * pv;`,
  );
  rep(
    'tone += (0.2 + mix(0.1, stroke * 0.8, fs) + 0.7 * broad) * env;',
    `tone += (${m(G.rub)} * (0.2 + 0.7 * broad) + mix(0.1, stroke * 0.8, fs)) * env;`,
  );
  rep(
    'let big = select(0.012 + 0.005 * T.y, 0.021, hero);',
    `let big = select((0.012 + 0.005 * T.y) * ${m(G.chip)}, 0.021 * ${m(1 + (G.chip - 1) * 0.3)}, hero);`,
  );
  rep(
    'h += gp.y * 0.0007; tone += -1.0 * gp.x + 0.8 * gp.z;',
    `h += gp.y * 0.0007 * ${m(G.pores)}; tone += (-1.0 * gp.x + 0.8 * gp.z) * ${m(G.pores)};`,
  );
  rep('tone -= 0.3 * grp * (1.0 - 0.6 * fp);', `tone -= 0.3 * ${m(G.pores)} * grp * (1.0 - 0.6 * fp);`);
  rep('if (dot(q, q) < 0.008) {', 'if (dot(q, q) < 0.014) {');
  return code;
}
/*                                                                      */
export function macroMaps(streamed, mid = 0) {
  const layers = NV + 1,
    MACRO = midMacro(mid);
  if (streamed)
    return {
      macro: {
        tile: SPAN,
        texel: TEXEL,
        layers,
        pack: 'raw',
        ...(mid > 0 ? { resident: true } : {}),
        entry: 'hm_tile_detail',
        detail: MACRO,
        fallback: { raw: [0.5, 0.5, 0.5, 0] },
      },
    };
  const N = Math.round(SPAN / TEXEL);
  return {
    macro: {
      width: N,
      height: N,
      layers,
      wrap: 'repeat',
      format: 'rgba8',
      kind: 'data',
      compress: true,
      fallback: [0.5, 0.5, 0.5, 0],
      bake:
        MACRO +
        `fn bake(uv: vec2f, px: vec2f, layer: u32) -> vec4f { return hm_tile_detail(uv * hm_tile_SPAN, ${f(TEXEL)}, layer); }`,
    },
  };
}
export const MTUNE = { slope: 1.5, tone: 3.2, chip: 0.2, body: 1.8, bias: -0.1, felt: 1.6, glint: 2.6, each: 1.1 };

export const PLACED = [[154, -29, NV - 1, 0]];
/*                                                                                 */
export function macroWrap(streamed) {
  const k = streamed ? '1.0' : f(1 / SPAN);
  return `fn hm_tile_read(uv: vec2f, layer: u32, dx: vec2f, dy: vec2f) -> vec4f { return tx_layer(TX_skin_dense_tiles_macro, uv * ${k}, layer, dx * ${k}, dy * ${k}); }\n`;
}
