import { OPEN, formCode } from './form.js';
export const ZONE = { pack: 1, safer: 2, helmet: 3, dcm: 4, tool: 5, mws: 6 };
const q12 = (v) => Math.max(0, Math.min(4095, Math.round(v)));
const pk = (a, b) => q12(a) * 4096 + q12(b);
/*                                                                                                                     */
export function frameWord(m, zone, variant = 0) {
  const ax = [m[0], m[1], m[2]],
    ay = [m[3], m[4], m[5]],
    az = [m[6], m[7], m[8]];
  const sx = Math.hypot(...ax),
    sy = Math.hypot(...ay),
    sz = Math.hypot(...az);
  if (ax[0] / sx < 0.999 || Math.abs(m[9]) > 1.9 || Math.abs(m[10]) > 1.9 || Math.abs(m[11]) > 1.9) return null;
  const tilt = (Math.atan2(ay[2], ay[1]) * 180) / Math.PI;
  return [
    pk(m[9] * 1000 + 2048, m[10] * 1000 + 2048),
    pk(m[11] * 1000 + 2048, (tilt + 180) * 10),
    pk(sx * 1000, sy * 1000),
    pk(sz * 1000, zone * 256 + (variant & 255)),
  ];
}

export const FACE0 = 64;

export const DENSE_V = -512;
const f1 = (a) => (+a).toFixed(4);
const v3 = (v) => `vec3f(${v.map(f1).join(', ')})`;
const TOUCH = {};
/* 
                                                                                                
                                                                                                                              
 */
export function touches(zone, list, o = {}) {
  TOUCH[ZONE[zone]] = { list, ...o };
}
function touchCode() {
  return Object.entries(TOUCH)
    .map(
      ([z, { list, base = 0, dir = 0, dirs = [] }]) => `    case ${z}u: {
      k = ${f1(base)}; a = ${f1(dir)};
${list
  .map((t) => {
    const P = t.both ? 'm' : 'p';
    const d = t.from
      ? `gw_seg(${P}, ${v3(t.from)}, ${v3(t.to)})`
      : t.half
        ? `gw_b3(${P}, ${v3(t.at)}, ${v3(t.half)})`
        : `length(${P} - ${v3(t.at)})`;
    return `      k = max(k, ${f1(t.k ?? 1)} * gw_near(${d}${t.r0 ? ` - ${f1(t.r0)}` : ''}, ${f1(t.r)}));`;
  })
  .join('\n')}
${dirs.map(([c, d]) => `      if (${c}) { a = ${f1(d)}; }`).join('\n')}
    }`,
    )
    .join('\n');
}

let WELLS = [];
export function wells(list) {
  WELLS = list;
}
function wellsCode() {
  return `fn gw_wells(p: vec3f, n: vec3f) -> f32 {
  var o = 0.0;
${WELLS.map(
  (w) => `  { let d = gw_b3(p, ${v3(w.c)}, ${v3(w.h)}); let dep = dot(${v3(w.c)} - p, ${v3(w.n)});
    if (d < 0.0015 && dep > 0.001) { o = max(o, ${f1(w.k ?? 1)} * (0.3 + 0.5 * smoothstep(0.0, ${f1(w.d || 0.015)}, dep))); } }`,
).join('\n')}
  return o;
}`;
}
export function wearCode(R) {
  return /* wgsl */ `
const gw_relief = ${f1((R.relief ?? 1) * (R.strength ?? 1))};
const gw_wear = ${f1((R.wear ?? 1) * (R.strength ?? 1))};
const gw_white = ${f1((R.white ?? 0.75) / 0.75)};

struct GwFrame { p: vec3f, n: vec3f, zone: u32, vr: u32, cs: vec2f, sc: vec3f };
fn gw_un(v: f32) -> vec2f { let a = floor(v / 4096.0); return vec2f(a, v - a * 4096.0); }
fn gw_frame(w: vec4f, pos: vec3f, n: vec3f) -> GwFrame {
  var F: GwFrame; F.p = pos; F.n = n; F.zone = 0u; F.vr = 0u; F.cs = vec2f(1.0, 0.0); F.sc = vec3f(1.0);
  if (w.w < 1.0) { return F; }
  let a = gw_un(w.x); let b = gw_un(w.y); let c = gw_un(w.z); let d = gw_un(w.w);
  let o = (vec3f(a, b.x) - 2048.0) * 0.001;
  let t = radians(b.y * 0.1 - 180.0);
  F.cs = vec2f(cos(t), sin(t)); F.sc = vec3f(c, d.x) * 0.001;
  let z = u32(d.y + 0.5); F.zone = z >> 8u; F.vr = z & 255u;
  F.p = gw_in(F.cs, pos - o) / F.sc; F.n = normalize(gw_in(F.cs, n));
  return F;
}
fn gw_in(cs: vec2f, v: vec3f) -> vec3f { return vec3f(v.x, v.y * cs.x + v.z * cs.y, -v.y * cs.y + v.z * cs.x); }
fn gw_out(cs: vec2f, v: vec3f) -> vec3f { return vec3f(v.x, v.y * cs.x - v.z * cs.y, v.y * cs.y + v.z * cs.x); }

fn gw_h4(c: vec2i, s: u32) -> vec4f { return vec4f(mk_h2v(c, s), mk_h2v(c, s + 101u)); }
fn gw_rot(a: f32) -> mat2x2f { let c = cos(a); let s = sin(a); return mat2x2f(c, s, -s, c); }

//                                                                                                      
fn gw_fold(t: f32) -> vec2f {
  let a = exp(-t * t);
  let u = (t - 1.4) * 1.3; let b = exp(-u * u) * 0.6;
  return vec2f(a - b, -2.0 * t * a + 2.6 * u * b);
}
//                                                                                                            
//                                                           
fn gw_creases(p: vec2f, L: f32, G: f32, dens: f32, s: u32) -> vec3f {
  var o = vec3f(0.0);
  let r0 = floor(p.y / G);
  for (var j = -1; j <= 1; j++) {
    let row = r0 + f32(j);
    let off = mk_h2(vec2i(i32(row), 7), s) * 5.0;
    let cx = p.x / L + off; let c0 = floor(cx);
    let side = select(-1.0, 1.0, fract(cx) > 0.5);
    for (var k = 0; k < 2; k++) {
      let col = c0 + f32(k) * side;
      let h = gw_h4(vec2i(i32(col), i32(row)), s);
      if (h.x > dens) { continue; }
      let len = L * (0.3 + 0.3 * h.y);
      let dx = (cx - col - 0.4 - 0.2 * h.z) * L;
      let e = dx / len;
      if (abs(e) >= 1.0) { continue; }
      let lean = (h.w - 0.5) * G * 2.2 / L;
      let bow = (fract(h.x * 13.7) - 0.5) * G * 0.8;
      let yc = (row + 0.2 + 0.6 * fract(h.y * 7.3)) * G + lean * dx + bow * e * e;
      let w = G * (0.2 + 0.14 * fract(h.z * 5.1));
      let t = (p.y - yc) / w * select(-1.0, 1.0, h.w > 0.3);
      if (abs(t) > 3.2) { continue; }
      let env = (1.0 - e * e); let amp = env * (0.5 + 0.5 * fract(h.w * 9.1));
      let fo = gw_fold(t);
      let sg = select(-1.0, 1.0, h.w > 0.3);
      let gy = fo.y / w * sg * amp;
      o += vec3f(fo.x * amp, -gy * (lean + 2.0 * bow * e / len), gy);
    }
  }
  return o;
}
//                                                                                                                   
//                                       
fn gw_pull(d: f32, s: f32, G: f32, reach: f32, seed: u32) -> vec3f {
  var o = vec3f(0.0);
  let c0 = floor(s / G);
  for (var j = -2; j <= 2; j++) {
    let c = c0 + f32(j);
    let h = gw_h4(vec2i(i32(c), 11), seed);
    let len = reach * (0.4 + 1.0 * h.y);
    let e = d / len;
    if (e >= 1.0 || h.w < 0.45) { continue; }
    let lean = (h.z - 0.5) * 1.5;
    let x = s - (c + 0.15 + 0.7 * h.x) * G - lean * d - (fract(h.y * 5.3) - 0.5) * G * e * e;
    let w = G * (0.16 + 0.2 * fract(h.x * 7.7)) * (0.7 + 0.6 * e);
    let sg = select(-1.0, 1.0, h.z > 0.45);
    let t = x / w * sg;
    if (abs(t) > 3.2) { continue; }
    let amp = smoothstep(0.0, 0.12, e) * (1.0 - smoothstep(0.4, 1.0, e)) * (0.5 + 0.5 * h.w);
    let fo = gw_fold(t);
    let g = fo.y / w * sg * amp;
    o += vec3f(fo.x * amp, -g * lean, g);
  }
  return o;
}
//                                                                 
fn gw_tacks(p: vec2f, G: f32, s: u32) -> vec3f {
  var q = p / G; let row = floor(q.y); q.x += 0.5 * fract(row * 0.5) * 2.0;
  let c = floor(q); let h = mk_h2v(vec2i(c), s);
  let d = (q - c - 0.5 - (h - 0.5) * 0.3) * G;
  let w = G * (0.11 + 0.05 * h.x);
  let r2 = dot(d, d) / (w * w);
  let a = exp(-r2) * (0.3 + 0.7 * h.y) * step(0.2, fract(h.x * 7.1 + h.y * 3.3));
  return vec3f(-a, d * (2.0 * a / (w * w)));
}
//                                              
fn gw_stitch(d: f32, s: f32, f: f32) -> vec2f {
  let pitch = 0.005;
  return vec2f(mk_line(d, 0.0008, f) * mk_pulses(s / pitch, 0.72, f / pitch), mk_line(d, 0.0014, f) * mk_pulses(s / pitch - 0.72, 0.28, f / pitch));
}

//                                                                                   
fn gw_scratch(p: vec2f, C: f32, a: f32, spread: f32, w: f32, dens: f32, f: f32, s: u32) -> f32 { return gw_scr(p, C, a, spread, w, dens, f, s).x; }
//                                                       
fn gw_scr(p: vec2f, C: f32, a: f32, spread: f32, w: f32, dens: f32, f: f32, s: u32) -> vec3f {
  let q = gw_rot(a) * p;
  let cell = vec2f(C, C * 0.35);
  let ci = floor(q / cell); var o = vec3f(0.0);
  let h = gw_h4(vec2i(ci), s);
  if (h.x < dens) {
    var d = (q / cell - ci - 0.5) * cell;
    d.y -= (h.y - 0.5) * cell.y * 0.4;
    let an = (h.z - 0.5) * spread; let dir = vec2f(cos(an), sin(an));
    let len = C * (0.12 + 0.36 * h.w * h.w);
    let al = dot(d, dir); let ac = dot(d, vec2f(-dir.y, dir.x)) + al * al / C * (h.y - 0.5) * 0.6;
    let e = saturate(1.0 - abs(al) / len);
    let ww = w * (0.6 + 0.8 * fract(h.x * 17.0)) * (0.3 + 0.7 * sqrt(e));
    let cov = mk_line(ac, ww, f) * smoothstep(0.0, 0.3, e);
    let nrm = vec2f(-dir.y, dir.x);
    o = vec3f(cov, transpose(gw_rot(a)) * nrm * clamp(ac / max(ww, f * 0.5), -1.0, 1.0) * cov);
  }
  return o;
}
//                                                                                                          
//                                         
fn gw_pucker(s: f32, d: f32, G: f32, reach: f32, seed: u32) -> vec2f {
  var o = vec2f(0.0);
  let c0 = floor(s / G);
  for (var j = -1; j <= 1; j++) {
    let c = c0 + f32(j);
    let h = gw_h4(vec2i(i32(c), 3), seed);
    let len = reach * (0.35 + 0.9 * h.y);
    if (d > len || h.w < 0.2) { continue; }
    let x = s - (c + 0.2 + 0.6 * h.x) * G - (h.z - 0.5) * 0.5 * d;
    let w = G * (0.22 + 0.14 * h.z);
    let t = x / w;
    let e = d / len;
    let amp = (1.0 - e) * (1.0 - e) * smoothstep(0.0, 0.15, e + 0.05) * (0.4 + 0.6 * h.w);
    let a = exp(-t * t) * amp;
    o += vec2f(a, -2.0 * t / w * a);
  }
  return o;
}
// Roughness variation at three scales, about zero: broad drift, handling-sized patches, fine grain.
fn gw_rough(p: vec2f, S: f32, f: f32, s: u32) -> f32 {
  let a = mk_vn(p / S, s) - 0.5;
  let b = (mk_vn(p / (S * 0.28) + 7.1, s + 1u) - 0.5) * (1.0 - mk_ss(0.3, 1.0, f / (S * 0.28)));
  let c = (mk_vn(p / (S * 0.08) + 3.3, s + 2u) - 0.5) * (1.0 - mk_ss(0.3, 1.0, f / (S * 0.08)));
  return a * 1.0 + b * 0.7 + c * 0.5;
}
//                                                                           
fn gw_smudge(p: vec2f, a: f32, k: f32, f: f32) -> f32 {
  if (k <= 0.01) { return 0.0; }
  let q = gw_rot(a) * p;
  let big = gr_fbm(q * vec2f(16.0, 30.0) + 4.1, 3);
  let fine = mk_vn(q * vec2f(60.0, 260.0), 91u) * (1.0 - mk_ss(0.002, 0.006, f));
  let v = big + (fine - 0.5) * 0.18 * (1.0 - mk_ss(0.002, 0.006, f));
  let th = 0.72 - 0.32 * k;
  return smoothstep(th, th + 0.1, v) * (0.55 + 0.45 * smoothstep(th, th + 0.25, v));
}

fn gw_near(d: f32, r: f32) -> f32 { return 1.0 - smoothstep(0.0, r, d); }
fn gw_seg(p: vec3f, a: vec3f, b: vec3f) -> f32 { let pa = p - a; let ba = b - a; return length(pa - ba * saturate(dot(pa, ba) / dot(ba, ba))); }
fn gw_b3(p: vec3f, c: vec3f, h: vec3f) -> f32 { let d = abs(p - c) - h; return length(max(d, vec3f(0.0))) + min(max(d.x, max(d.y, d.z)), 0.0); }

//                                                                                               
//                                                          
fn gw_touch(F: GwFrame) -> vec2f {
  let p = F.p; let m = vec3f(abs(p.x), p.y, p.z);
  var k = 0.0; var a = 0.0;
  switch F.zone {
${touchCode()}
    default: {}
  }
  return vec2f(k, a);
}

//                                       
struct GwCloth {
  q: vec2f,      //                            
  tu: vec3f, tv: vec3f, //                                     
  sd: f32,       //                             
  sn: vec2f,     //                       
  along: f32,    //             
  tape: f32,     //                            
  loose: f32,    //                                  
  dir: f32,      //                            
  tack: f32,     //                                 
  tone: f32,     //            
  size: f32,     //                     
  lip: f32,      //                                          
  hem: f32,      //                                                
  ridge: f32,    //                               
  pull: vec3f,   //                                                                             
  pullD: vec2f,  //                              
  flat_: f32,    //                                                 
  cg: vec3f,     //                                                    
  ch: f32,       //                       
  occ: f32,      //                                            
  fw: f32,
};
fn gw_put(C: ptr<function, GwCloth>, v: vec3f, u: vec3f, w: vec3f, k: f32) { (*C).ch += v.x * k; (*C).cg += (u * v.y + w * v.z) * k; }
fn gw_seam(C: ptr<function, GwCloth>, d: f32, n: vec2f, along: f32, tape: f32) {
  if (abs(d) < (*C).sd) { (*C).sd = abs(d); (*C).sn = n * select(-1.0, 1.0, d >= 0.0); (*C).along = along; (*C).tape = tape; (*C).lip = 0.0; (*C).hem = 0.0; }
}
fn gw_rect(C: ptr<function, GwCloth>, p: vec2f, c: vec2f, h: vec2f, tape: f32) -> f32 {
  let d = p - c; let e = abs(d) - h; let sg = select(vec2f(-1.0), vec2f(1.0), d >= vec2f(0.0));
  if (e.x > e.y) { gw_seam(C, e.x, vec2f(sg.x, 0.0), p.y, tape); } else { gw_seam(C, e.y, vec2f(0.0, sg.y), p.x, tape); }
  return max(e.x, e.y);
}

${formCode()}
${wellsCode()}
//                                                
fn gw_layout(F: GwFrame, C: ptr<function, GwCloth>) {
  let p = F.p; let an = abs(F.n); let ax = abs(p.x); let sx = select(-1.0, 1.0, p.x >= 0.0);
  switch F.zone {
    case 1u: {
      (*C).size = 1.25; (*C).ridge = 1.0; (*C).loose = 0.0;
      (*C).flat_ = smoothstep(0.1, 0.4, abs(an.x - max(an.z, an.y * 0.8)));
      let bq = p.xy + p.z * 1.7; let bw = (vec2f(mk_vn(bq * 14.0, 91u), mk_vn(bq * 14.0, 92u)) - 0.5) * 0.016;
      let X3 = vec3f(1.0, 0.0, 0.0); let Y3 = vec3f(0.0, 1.0, 0.0); let Z3 = vec3f(0.0, 0.0, 1.0);
      if (an.x > an.z && an.x > an.y * 0.8) {
        //                                                                    
        (*C).q = vec2f(p.z, p.y) + sx * 3.0; (*C).tu = Z3; (*C).tv = Y3;
        (*C).dir = select(1.25 * sx, 0.6 * sx, p.y > 0.13);
        (*C).loose = 0.45; (*C).size = 1.4;
        (*C).tone = 4.0 + sx;
        if (p.x > 0.0) { gw_put(C, gw_sideL(p.zy + bw, (*C).fw), Z3, Y3, 0.8); } else { gw_put(C, gw_sideR(p.zy + bw, (*C).fw), Z3, Y3, 0.8); }
        gw_seam(C, p.y - 0.13, vec2f(0.0, 1.0), p.z, 0.008);
        gw_seam(C, p.y + 0.35, vec2f(0.0, 1.0), p.z, 0.008);
                //                                                
        (*C).occ = max((*C).occ, 0.5 * gw_near(length(vec2f(p.z + 0.105, p.y - 0.2)) - 0.044, 0.012));
      } else if (p.z < -0.11 || (an.y > an.z && p.y > 0.3)) {
        let top = an.y > an.z;
        var q = vec2f(p.x, p.y);
        if (top) { q = vec2f(p.x, 0.4 + (p.z + 0.2)); (*C).tv = Z3; } else { (*C).tv = Y3; gw_put(C, gw_pback(p.xy + bw, (*C).fw), X3, Y3, 0.8); }
        (*C).q = q + 11.0; (*C).tu = X3;
        let yf = -0.23;
        if (q.y > yf) {
          gw_seam(C, ax - 0.15, vec2f(sx, 0.0), q.y, 0.011);
          if (ax < 0.15) { (*C).loose = 0.08; (*C).dir = 0.1; (*C).tone = 0.0; }
          else { (*C).loose = 0.45; (*C).tone = 2.0 + sx * 0.5; (*C).dir = 0.55 * sx; }
        } else {
          (*C).loose = 0.2; (*C).dir = -0.5 * sx + 0.2; (*C).tone = select(6.0, 7.0, p.x > 0.03);
          gw_seam(C, p.x - 0.03, vec2f(1.0, 0.0), q.y, 0.008);
        }
        let before = (*C).sd;
        gw_seam(C, q.y - yf, vec2f(0.0, 1.0), p.x, 0.009);
        if ((*C).sd < before) { (*C).lip = select(0.0, 1.0, q.y < yf); }
        gw_seam(C, q.y + 0.355, vec2f(0.0, 1.0), p.x, 0.007);
      } else {
        (*C).q = vec2f(p.x, p.y) + 21.0; (*C).tu = X3; (*C).tv = Y3;
        (*C).loose = 0.25; (*C).dir = 0.6 * sx; (*C).tone = 8.0;
        gw_put(C, gw_pfront(p.xy + bw, (*C).fw), X3, Y3, 0.8);
        gw_seam(C, p.y - 0.13, vec2f(0.0, 1.0), p.x, 0.008);
        gw_seam(C, ax - 0.17, vec2f(sx, 0.0), p.y, 0.007);
      }
    }
    case 2u: {
      (*C).size = 0.9; (*C).loose = 0.5; (*C).dir = 0.3;
      if (p.y > -0.4) { (*C).dir = 0.4; (*C).size = 0.6; (*C).loose = 0.55; }
      else if (an.z > 0.6) { (*C).dir = 0.1; (*C).loose = 0.35 + 0.35 * smoothstep(0.15, 0.28, ax); }
      else if (an.x > 0.6) { (*C).dir = 1.3; (*C).loose = 0.6; }
    }
    case 3u: {
      if ((*C).tone > 50.0) { (*C).loose = 0.3; (*C).dir = 0.2; (*C).size = 0.6; (*C).tone = 4.0; return; }
      let c = vec3f(0.0, 0.145, 0.01);
      let r = p - c;
      (*C).size = 1.2; (*C).ridge = 1.0;
      //                                                                            
      let arc = atan2(-r.z, r.y) * 0.18;
      let tg = normalize(vec3f(0.0, r.z, -r.y) + vec3f(0.0, 1e-5, 0.0));
      let d = normalize(r / vec3f(0.1545, 0.1675, 0.1645));
      let hd = gw_open(d) - gw_bind;
      (*C).q = vec2f(p.x, arc) + 5.0; (*C).tu = vec3f(1.0, 0.0, 0.0); (*C).tv = tg;
      (*C).flat_ = 1.0 - smoothstep(0.12, 0.15, ax);
      let top = 1.0 - smoothstep(0.115, 0.135, ax);
      let free = smoothstep(-0.002, 0.012, hd);
      if (top > 0.0) {
        gw_seam(C, ax - ${f1(OPEN.seam)}, vec2f(sx, 0.0), arc, 0.008);
        gw_seam(C, arc - ${f1(OPEN.cross)}, vec2f(0.0, 1.0), p.x, 0.008);
        let open = smoothstep(0.006, 0.016, min(abs(ax - ${f1(OPEN.seam + 0.004)}), abs(arc - ${f1(OPEN.cross + 0.004)})));
        gw_put(C, gw_crown(vec2f(r.x, arc), (*C).fw), (*C).tu, tg, top * free * open);
      }
      if (top < 1.0) {
        var fl: vec3f; if (p.x > 0.0) { fl = gw_flankL(r.zy, (*C).fw); } else { fl = gw_flankR(r.zy, (*C).fw); }
        gw_put(C, fl, vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), (1.0 - top) * free);
      }
      if (ax < ${f1(OPEN.seam)}) { (*C).tack = smoothstep(0.01, 0.022, ${f1(OPEN.seam)} - ax) * smoothstep(0.004, 0.02, hd); (*C).loose = 0.12; (*C).dir = 0.0; (*C).tone = 1.0; (*C).tack *= 0.3; }
      else { (*C).loose = 0.15; (*C).dir = 0.3 * sx; (*C).tone = 2.0; }
      //                                                          
      (*C).occ = 0.5 * (1.0 - smoothstep(0.0, 0.006, hd));
      if (hd < 0.006) { (*C).sd = 1.0; }
      //                             
      let pv = vec3f(sx * ${f1(Math.sin((OPEN.pivot[0] * Math.PI) / 180) * Math.cos((OPEN.pivot[1] * Math.PI) / 180))}, ${f1(Math.sin((OPEN.pivot[1] * Math.PI) / 180))}, ${f1(Math.cos((OPEN.pivot[0] * Math.PI) / 180) * Math.cos((OPEN.pivot[1] * Math.PI) / 180))});
      (*C).occ = max((*C).occ, 0.6 * gw_near(length(d - pv) * 0.165 - 0.033, 0.01));
    }
    case 4u: {
      (*C).size = 0.6; (*C).loose = 0.12; (*C).dir = 0.4; (*C).ridge = 0.8;
      if (F.n.z > 0.7) { gw_put(C, gw_chest(p.xy, (*C).fw), vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), 1.0); }
      else if (an.x > 0.7) { gw_put(C, gw_chestS(p.zy, (*C).fw), vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), 1.0); }
      (*C).occ = gw_wells(p, F.n);
    }
    default: {}
  }
}
`;
}
