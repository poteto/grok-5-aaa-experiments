import { creaseWgsl } from './creases.js';
import { padsWgsl } from './pads.js';
import { rng } from './math.js';
import { quiltWgsl, SEAM_Q, CUFF_SEAM } from './relief.js';
import { rippleWgsl, RIPPLE } from './ripples.js';
import { cuffWgsl } from './cuff.js';
import { x13glovesWgsl } from './x13gloves-detail.js';
import { x13texsuitGlove } from './x13texsuit-glove.js';
export const GATE = 0x6d;
const f = (v) => (+v).toFixed(4);
const f5 = (v) => (+v).toFixed(5);
const v3 = (c) => `vec3f(${f(c[0])}, ${f(c[1])}, ${f(c[2])})`;

const BACK_FOLDS = [
  [0.05, 0.052, 60, 0.016, 0.9, 0.002, 0.003],
  [0.04, 0.044, 45, 0.012, 0.6, -0.002, 0.0026],
  [0.056, 0.068, 72, 0.01, 0.6, 0.001, 0.0024],
  [0.012, 0.05, 10, 0.011, 0.6, 0.002, 0.0028],
  [0.01, 0.068, -8, 0.009, 0.45, -0.001, 0.0024],
  [-0.012, 0.048, -10, 0.012, 0.7, 0.002, 0.0028],
  [-0.014, 0.066, 6, 0.01, 0.5, 0.001, 0.0024],
  [-0.036, 0.052, -16, 0.01, 0.7, -0.002, 0.0028],
  [-0.04, 0.066, 10, 0.008, 0.5, 0.001, 0.0024],
  [0.034, 0.066, -6, 0.01, 0.5, 0.002, 0.0026],
];

const PALM_FOLDS = [
  [0.03, 0.082, 100, 0.012, 0.8, 0.002, 0.0022],
  [0.02, 0.068, 125, 0.013, 0.9, -0.002, 0.0022],
  [0.016, 0.052, 150, 0.011, 0.7, 0.002, 0.002],
  [0.04, 0.058, 60, 0.012, 0.7, 0.003, 0.0022],
  [0.034, 0.042, 75, 0.01, 0.6, 0.002, 0.002],
];

const BACK_MARKS = [
  [0.04, 0.098, 70, 0.007, 0.0016, 1.0],
  [0.046, 0.093, 80, 0.004, 0.001, 0.7],
  [-0.014, 0.097, 100, 0.006, 0.0014, 0.8],
  [-0.062, 0.06, 85, 0.012, 0.0022, 0.9],
  [-0.058, 0.074, 95, 0.006, 0.0012, 0.6],
  [0.02, 0.06, 30, 0.003, 0.0012, 0.5],
];
const PALM_MARKS = [
  [-0.01, 0.078, 80, 0.01, 0.0014, 1.0],
  [-0.004, 0.074, 84, 0.007, 0.0009, 0.8],
  [-0.03, 0.07, 95, 0.009, 0.0016, 0.9],
  [0.02, 0.086, 60, 0.008, 0.0013, 0.9],
  [-0.028, 0.044, 20, 0.008, 0.002, 0.7],
  [0.03, 0.06, 130, 0.007, 0.0012, 0.8],
];
const CUFF_MARKS = [
  [0.02, 0.022, 10, 0.012, 0.002, 0.9],
  [0.035, 0.027, 18, 0.006, 0.0011, 0.6],
  [0.1, 0.065, 75, 0.016, 0.0026, 1.0],
  [0.108, 0.07, 80, 0.01, 0.0012, 0.7],
  [-0.06, 0.028, -8, 0.009, 0.0018, 0.7],
  [0.19, 0.065, 100, 0.014, 0.0024, 0.8],
  [-0.17, 0.075, 60, 0.01, 0.0018, 0.7],
];
const rad = (d) => (d * Math.PI) / 180;
const folds = (name, L) =>
  `fn ${name}(p: vec2f) -> f32 { var h = 0.0;\n${L.map(([x, y, a, l, d, b, w]) => `  h += glv_fold(p, vec4f(${f5(x)}, ${f5(y)}, ${f(Math.cos(rad(a)))}, ${f(Math.sin(rad(a)))}), vec4f(${f5(l)}, ${f(d)}, ${f5(b)}, ${f5(w)}));`).join('\n')}\n  return h; }`;
const marks = (name, L) =>
  `fn ${name}(p: vec2f, fp: f32) -> f32 { var h = 0.0;\n${L.map(([x, y, a, l, w, s]) => `  h = max(h, ${f(s)} * glv_stroke(p, vec4f(${f5(x)}, ${f5(y)}, ${f(Math.cos(rad(a)))}, ${f(Math.sin(rad(a)))}), ${f5(l)}, ${f5(w)}, fp));`).join('\n')}\n  return h; }`;

const CUFF_FOLDS = (() => {
  const r = rng(91),
    L = [];
  for (let i = 0; i < 22; i++) {
    const grp = Math.floor(i / 3);
    const R2 = rng(300 + grp);
    const cx = (R2() - 0.5) * 0.4,
      cy = 0.38 + R2() * 0.45,
      ca = (R2() - 0.5) * 50;
    L.push([
      cx + (r() - 0.5) * 0.03,
      cy + ((i % 3) - 1) * 0.09 + (r() - 0.5) * 0.04,
      ca + (r() - 0.5) * 25,
      0.014 + r() * 0.024,
      0.4 + r() * 0.6,
      (r() - 0.5) * 0.008,
      0.003 + r() * 0.002,
    ]);
  }
  return L;
})();
const cuffFolds = `fn glv_cuffFolds(p: vec2f, L: f32) -> f32 { var h = 0.0;\n${CUFF_FOLDS.map(([x, y, a, l, d, b, w]) => `  h += glv_fold(p, vec4f(${f5(x)}, ${f(y)} * L, ${f(Math.cos(rad(a)))}, ${f(Math.sin(rad(a)))}), vec4f(${f5(l)}, ${f(d)}, ${f5(b)}, ${f5(w)}));`).join('\n')}\n  return h; }`;
export function gloveWgsl(look) {
  return /* wgsl */ `
var<private> glv_seed: u32;
var<private> glv_touch: f32;
var<private> glv_wear: f32;
var<private> glv_full: bool;
//                                                                                                               
//                                                                                                        
var<private> glv_dense: bool;
var<private> glv_keep: f32;
var<private> glv_ripk: f32;
//                                                                                     
var<private> glv_true: f32;

fn glv_n(p: vec2f, s: u32) -> f32 { return ofm_noise(p, s); }
fn glv_h(c: vec2i, s: u32) -> f32 { return ofm_h2(c, s); }
fn glv_fbm(p: vec2f, s: u32) -> f32 { return ofm_noise(p, s) * 0.6 + ofm_noise(p * 2.17 + 7.1, s + 1u) * 0.4; }
//                                                     
fn glv_vis(w: f32, fp: f32) -> f32 { return 1.0 - smoothstep(0.3, 0.9, fp / w); }
fn glv_line(d: f32, w: f32, fp: f32) -> f32 { let e = max(w, fp * 0.75); return (1.0 - smoothstep(e * 0.4, e * 1.2, abs(d))) * min(1.0, w / e * 1.3); }
fn glv_g(x: f32, w: f32) -> f32 { let t = x / w; return exp(-t * t); }

//                                                                                                               
//                                                                                                               
struct GlvH { h: f32, rub: f32, cav: f32, stitch: f32, liner: f32, rib: f32, tone: f32, rgh: f32, dep: f32, scr: f32, lost: f32, edge: f32, soil: f32, pol: f32, web: f32, grime: f32, pad: f32, met: f32 };

//                                                                                                                                        
fn glv_fold(p: vec2f, A: vec4f, B: vec4f) -> f32 {
  let d = p - A.xy; let u = dot(d, A.zw) / B.x;
  if (abs(u) >= 1.0) { return 0.0; }
  let x = dot(d, vec2f(-A.w, A.z)) - B.z * (1.0 - u * u);
  let w = B.w;
  if (abs(x) > 6.0 * w) { return 0.0; }
  let e = (1.0 - u * u) * (1.0 - u * u);
  return B.y * e * (0.6 * glv_g(x - 2.0 * w, 1.8 * w) + 0.25 * glv_g(x + 2.2 * w, 1.8 * w) - glv_g(x, w));
}
//                                          
fn glv_stroke(p: vec2f, A: vec4f, l: f32, w: f32, fp: f32) -> f32 {
  let d = p - A.xy; let u = dot(d, A.zw) / l;
  if (abs(u) >= 1.0) { return 0.0; }
  let x = dot(d, vec2f(-A.w, A.z));
  let t = u * 0.5 + 0.5;
  let ww = w * smoothstep(0.0, 0.25, t) * (1.0 - t * t * t) * (1.0 - 0.5 * t);
  let e = max(ww, fp * 0.7);
  if (abs(x) > e * 1.3) { return 0.0; }
  return (1.0 - smoothstep(e * 0.5, e * 1.2, abs(x))) * min(1.0, ww / e * 1.2) * (1.0 - 0.6 * t);
}
//                                                                                                                    
//                                                            
fn glv_rows(x: f32, y: f32, pitch: f32, span: f32, s: u32) -> f32 {
  let c = i32(floor(y / pitch)); var h = 0.0;
  for (var k = -1; k <= 1; k++) {
    let i = c + k; let id = vec2i(i, 7);
    let r0 = glv_h(id, s); let r1 = glv_h(id, s + 1u); let r2 = glv_h(id, s + 2u); let r3 = glv_h(id, s + 3u);
    let cy = (f32(i) + 0.3 + 0.4 * r0) * pitch;
    let cx = (r1 - 0.5) * span * 0.9; let l = span * (0.6 + 0.8 * r2);
    let sl = (r3 - 0.5) * 0.3;
    let u = (x - cx) / l;
    if (abs(u) < 1.0) {
      let w = pitch * (0.26 + 0.08 * r1);
      let d = y - cy - sl * (x - cx) - (r0 - 0.5) * pitch * 0.7 * (1.0 - u * u);
      let e = (1.0 - u * u) * (0.5 + 0.7 * r2 * r3 + 0.2 * r0);
      h += e * (0.55 * glv_g(d - 1.6 * w, 1.3 * w) - glv_g(d, w)) * (1.0 - smoothstep(0.8, 1.2, abs(d) / pitch));
      //                  
      if (r3 > 0.8 && u > 0.0) { h -= 0.5 * e * smoothstep(0.0, 0.3, u) * glv_g(d - u * pitch * 0.8, w * 0.8); }
    }
  }
  return h;
}
//                                                                                             
fn glv_strokes(p: vec2f, cell: f32, dir: f32, spread: f32, dens: f32, w: f32, fp: f32, s: u32) -> f32 {
  if (dens <= 0.01) { return 0.0; }
  let g = p / cell; let c = vec2i(floor(g)); var m = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let id = c + vec2i(i, j); let r0 = glv_h(id, s);
    if (r0 < dens) {
      let r1 = glv_h(id, s + 1u); let r2 = glv_h(id, s + 2u); let r3 = glv_h(id, s + 3u);
      let a = dir + (r3 - 0.5) * spread;
      let o = (vec2f(id) + vec2f(r1, r2)) * cell;
      //                     
      let l = cell * (0.25 + 0.7 * r2 * r2 * r1 + 0.1 * r3);
      m = max(m, (0.5 + 0.5 * r1) * glv_stroke(p, vec4f(o, cos(a), sin(a)), l, w * (0.6 + 0.9 * r3), fp));
    }
  } }
  return m;
}
//                      
fn glv_specks(p: vec2f, cell: f32, dens: f32, r: f32, fp: f32, s: u32) -> f32 {
  let g = p / cell; let c = vec2i(floor(g));
  if (glv_h(c, s) > dens) { return 0.0; }
  let o = (vec2f(c) + 0.25 + 0.5 * vec2f(glv_h(c, s + 1u), glv_h(c, s + 2u))) * cell;
  let k = glv_h(c, s + 3u); let rr = r * (0.5 + 1.3 * k * k);
  let d = (p - o) * vec2f(1.0, 0.7 + 0.6 * glv_h(c, s + 4u));
  let e = max(rr, fp * 0.6);
  return (1.0 - smoothstep(e * 0.6, e * 1.1, length(d))) * min(1.0, rr / e * 1.3);
}

fn glv_seam(d: f32, a: f32, fp: f32, o: ptr<function, GlvH>) { x13texsuit_grow(abs(d) - 0.0034, a, 0.8); x13gloves_seam(d, a, fp, 0.45 + 0.55 * x13gloves_k(fp), o); }
fn glv_weave(p: vec2f, fp: f32, o: ptr<function, GlvH>) { x13gloves_weave(p, fp, o); (*o).lost += 0.02; }
//                                                           
fn glv_ribs(c: f32, along: f32, pitch: f32, mask: f32, fp: f32, o: ptr<function, GlvH>) {
  let ph = c / pitch; let i = i32(floor(ph)); let t = fract(ph) * 2.0 - 1.0;
  let k = glv_h(vec2i(i, 3), 41u + glv_seed);
  let crown = x13gloves_crown(t);
  let vis = glv_vis(pitch, fp);
  let worn = glv_touch * glv_wear;
  let amp = (0.85 + 0.3 * k) * (1.0 - 0.4 * worn);
  let rv = vis * mix(0.5, 1.0, glv_true);
  (*o).h += (crown - 0.7) * 0.0009 * amp * rv * mask;
  (*o).cav *= 1.0 - (1.0 - crown) * 0.45 * rv * mask;
  (*o).pol += crown * mask * (0.3 + 0.7 * glv_touch);
  (*o).rib = crown * mask * mix(0.5, 1.0, vis);
  (*o).lost += 0.08 * (1.0 - vis) * mask;
  //                           
  if (glv_full) { (*o).dep += (1.0 - crown) * (1.0 - crown) * vis * mask * 0.6 * worn * smoothstep(0.5, 0.75, glv_n(vec2f(along / 0.008, f32(i) * 3.7), 43u + glv_seed)); }
}
//                                  
fn glv_pad(sd: f32, c: f32, along: f32, ribbed: f32, pitch: f32, p: vec2f, fp: f32, o: ptr<function, GlvH>) {
  let aa = fp * 0.7 + 0.0002;
  let m = smoothstep(-aa, aa, sd);
  (*o).edge = sd;
  let xk = 0.5 + 0.5 * x13gloves_k(fp);
  (*o).cav *= 1.0 - 0.4 * xk * glv_g(sd + 0.0012, 0.002);
  (*o).soil += 0.15 * glv_g(sd + 0.0015, 0.0015);
  if (m > 0.0) {
    var r: GlvH; r.cav = 1.0;
    let dome = smoothstep(0.0, 0.005, sd);
    r.h = dome * 0.0006 * glv_keep + 0.0009 * smoothstep(0.0, 0.002, sd) * xk + 0.0003 * glv_g(sd - 0.002, 0.0012) * xk;
    r.cav = 1.0 - 0.1 * xk * glv_g(sd - 0.0042, max(0.0018, fp * 0.7));
    //                                                        
    r.h += (glv_n(p / 0.014, 47u + glv_seed) - 0.5) * 0.0004 * dome;
    if (ribbed > 0.0) { glv_ribs(c, along, pitch, ribbed * smoothstep(0.0028, 0.0045, sd), fp, &r); }
    (*o).h = mix((*o).h, r.h, m); (*o).cav = mix((*o).cav, r.cav, m); (*o).stitch *= 1.0 - m; (*o).rib = r.rib * m;
    (*o).dep = mix((*o).dep, r.dep, m); (*o).lost = mix((*o).lost, r.lost, m); (*o).tone *= 1.0 - m; (*o).rgh *= 1.0 - m; (*o).pol = mix((*o).pol, r.pol, m); (*o).soil *= 1.0 - 0.7 * m;
  }
  (*o).rub = m;
}
fn glv_cloth(h0: f32, amp: f32, o: ptr<function, GlvH>) { let h = h0 * glv_keep; (*o).h += h * amp; (*o).cav *= 1.0 - 0.3 * clamp(-h, 0.0, 1.0); }

${padsWgsl()}
${x13glovesWgsl()}
${quiltWgsl()}
${rippleWgsl()}
${cuffWgsl()}
${creaseWgsl()}
${folds('glv_backFolds', BACK_FOLDS)}
${folds('glv_palmFolds', PALM_FOLDS)}
${cuffFolds}
${marks('glv_backMarks', BACK_MARKS)}
${marks('glv_palmMarks', PALM_MARKS)}
${marks('glv_cuffMarks', CUFF_MARKS)}

//                                                                                                             
//                                                              
fn glv_backWeave(p: vec2f) -> vec2f {
  let kz = 0.103 - 6.0 * (p.x - 0.012) * (p.x - 0.012);
  let e = (p.y - (kz - 0.004)) / 0.016;
  return vec2f(p.x, p.y + 0.0055 * tanh(clamp(e, -8.0, 8.0)));
}

fn glv_eval(reg: u32, uv: vec2f, ex: vec4f, fp: f32) -> GlvH {
  var o: GlvH; o.cav = 1.0; o.edge = -1.0;
  let vs = glv_seed * 101u;
  let touch = glv_touch * glv_wear;
  if (reg < 5u) {
    let circ = ex.w; let L = ex.z; let s = uv.y;
    let x = uv.x - circ * round(uv.x / circ);            //                         
    let px0 = x - circ * 0.5; let px = px0 - circ * round(px0 / circ); //                         
    let v = abs(px); let q = abs(x) / (circ * 0.5);
    let thumb = reg == 0u;
    let seed = reg * 17u + 3u + vs;
    let sx = glv_stripX(thumb, px, circ);
    let pd = glv_digitPad(thumb, v, sx, s, ex); x13texsuit_gcap = smoothstep(-0.002, 0.002, pd.x);
    //                                                                             
    let xj = s - ex.x - 0.004 + 6.0 * sx * sx;
    //                                                                                        
    let xwrap = pd.y + select(0.007 * smoothstep(0.02, 0.034, s), 0.005, thumb);
    let xstrip = glv_smin(glv_smin(xwrap, -pd.x - 0.0022, 0.004), abs(xj) - 0.0018, 0.004);
    let sd = max(pd.x, xstrip);
    let s0 = select(0.017, 0.022, thumb);
    let root = smoothstep(s0, s0 + 0.012, s);
    if (sd < 0.002) {
      //                                                             
      let j = max(glv_g(s - ex.x, 0.016), glv_g(s - ex.y, 0.012));
      let sq = (q - ${f(SEAM_Q - 0.03)}) * circ * 0.5;
      let strip = (1.0 - smoothstep(-0.011, -0.002, sq)) * (1.0 - smoothstep(-0.008, -0.001, pd.x));
      let vis = glv_vis(GLV_RP, fp);
      if (vis > 0.0 && strip > 0.0) {
        let w = clamp(glv_ripple(reg, x, s, circ * 0.5 * ${f(SEAM_Q)}, max(1.0, fp / 0.0014)), -1.3, 1.0) * (0.85 + 0.3 * j) * strip * vis;
        o.h += w * ${f5(RIPPLE.depth * 1.1)} * glv_ripk;
        o.cav *= 1.0 - 0.2 * clamp(-w * 1.3, 0.0, 1.0);
      }
      o.lost += 0.02 * (1.0 - vis) * strip;
      //                                                  
      let gus = max(smoothstep(-0.0005, 0.0015, sq) * root, x13gloves_in(xwrap, fp));
      o.liner = gus;
      glv_weave(select(vec2f(x, s), vec2f(x + s, s - x) * 0.7071, sq > 0.0) + f32(reg) * 0.013, fp, &o);
      //                                                                                                     
      var t = o;
      let sw = max(0.0011, fp * 0.7);
      let groove = glv_g(sq, sw) * min(1.0, 0.0016 / sw);
      let lip = glv_g(sq + 0.003, 0.0022);
      let kk = 0.5 + 0.4 * glv_keep;
      t.h += ((1.0 - smoothstep(-0.008, 0.002, sq)) * 0.0006 + lip * 0.0003 - glv_g(sq, max(0.0018, fp * 0.7)) * 0.0007) * kk * (0.4 + 0.6 * glv_vis(0.006, fp));
      let xk = 0.45 + 0.55 * x13gloves_k(fp);
      t.cav *= 1.0 - 0.15 * xk * glv_g(sq, 0.003);
      t.h += (glv_g(sq + 0.004, 0.003) * 0.0005 - glv_g(sq, 0.0022) * 0.0006) * xk;
      x13gloves_stitch(sq + 0.006, s, fp, xk * 0.6, &t); x13texsuit_grow(sq + 0.006, s, xk * smoothstep(0.018, 0.021, s));
      let run = select(smoothstep(0.018, 0.021, s), root * 0.8, thumb);
      o.h = mix(o.h, t.h, run); o.cav = mix(o.cav, t.cav, run); o.stitch = t.stitch * run; o.soil = mix(o.soil, t.soil, run);
      //                                                                                   
      {
        let xw = circ * 0.5 * 0.32 + 0.0015 - select(0.002 * (1.0 - smoothstep(0.017, 0.03, s)), 0.0, thumb);
        let xmid = ex.x + 0.002 + 8.0 * x * x;
        let xa = select(0.0, 0.04, thumb);
        let along = min(min(s - xa, -pd.x - 0.004), abs(s - xmid) - 0.0012);
        let xsd = glv_smin(xw - abs(x), along, 0.01) - 0.001;
        let xp = xk * (1.0 - smoothstep(0.004, 0.012, -xsd)) * select(1.0, root, thumb);
        x13gloves_pillow(xsd, 0.0065, 0.0031, fp, xp, &o);
      }

      //                                   
      if (!thumb) { o.cav *= 1.0 - select(0.4, 0.3, glv_dense) * glv_g(q - 0.52, 0.12) * mix(0.6, 1.0, smoothstep(0.017, 0.03, s)); }
      o.tone += (glv_h(vec2i(i32(reg), 1), 51u) - 0.5) * 0.025;
      if (glv_full) {
        o.dep = glv_strokes(vec2f(x, s), 0.012, 1.5708, 0.9, touch * 0.7, 0.0013, fp, seed + 60u) * 0.8;
        o.dep = max(o.dep, glv_specks(vec2f(x, s), 0.014, 0.12 + 0.3 * touch, 0.0007, fp, seed + 70u) * glv_wear);
        //                                                                                                                      
        let lead = select(select(select(0.8, 0.85, reg == 3u), 1.0, reg == 2u), 1.0, reg <= 1u);
        let r1 = glv_h(vec2i(i32(reg), 4), 311u + vs); let r2 = glv_h(vec2i(i32(reg), 5), 311u + vs);
        let dr = normalize(vec2f(0.5 + r1 * 0.8, 1.0 - r2 * 0.6));
        o.grime += lead * x13gloves_smudge(vec2f(x, s), vec2f((r2 - 0.5) * 0.008, ex.x - 0.004 + (r1 - 0.5) * 0.008), dr, vec2f(0.022, 0.016), fp, 320u + seed) * smoothstep(0.018, 0.03, s);
        o.grime += lead * x13gloves_smudge(vec2f(x, s), vec2f((r1 - 0.5) * 0.01, L - 0.032), vec2f(0.96, 0.28), vec2f(0.024, 0.017), fp, 325u + seed);
        o.pol += lead * 0.6 * glv_g(s - ex.x, 0.01) * smoothstep(0.4, 0.0, q);
      }
    }
    //                                                                             
    let jc = s - ex.x - 0.004;
    let under = smoothstep(-0.002, 0.004, pd.y);
    let ribbed = (1.0 - step(0.0, pd.x)) * select(1.0, smoothstep(0.02, 0.03, s), thumb);
    //                                                                               
    let mp = select(vec2f(px, s), vec2f(x * (1.0 - 0.7 * smoothstep(L - 0.016, L, s)), s), pd.x > pd.y && q < 0.75);
    glv_pad(sd, s + 9.0 * sx * sx, sx, ribbed, 0.005, mp + f32(reg), fp, &o);
    if (o.rub > 0.0) {
      let cr = glv_g(jc + 6.0 * sx * sx, 0.0016) * o.rub * under;
      o.h -= cr * 0.0007 * mix(0.6, 1.0, glv_keep); o.cav *= 1.0 - 0.25 * cr;
      //                                
      o.pol = max(o.pol, smoothstep(0.0, 0.006, pd.x) * (0.6 + 0.4 * smoothstep(L - 0.024, L - 0.006, s)));
    }
    if (glv_full && o.rub > 0.0) {
      //                                                      
      let sc = glv_strokes(mp, 0.009, 1.5708, 1.1, 0.05 * glv_wear + touch * 0.5, 0.0011, fp, seed + 80u);
      o.scr = sc;
      {
        let lead = select(select(select(0.8, 0.85, reg == 3u), 1.0, reg == 2u), 1.0, reg <= 1u);
        let r1 = glv_h(vec2i(i32(reg), 6), 331u + vs);
        let dr = normalize(vec2f(0.4 + r1, 1.0));
        let tip = x13gloves_drag(vec2f(x, s), vec2f((r1 - 0.5) * 0.02, L - 0.014), dr, vec2f(0.011, 0.007), fp, 340u + seed);
        let pad = x13gloves_drag(vec2f(sx, s), vec2f((r1 - 0.5) * 0.01, L - 0.016), dr, vec2f(0.012, 0.008), fp, 350u + seed);
        let mid = x13gloves_drag(vec2f(sx, s), vec2f(0.004 - r1 * 0.008, (ex.x + ex.y) * 0.5), dr.yx, vec2f(0.014, 0.008), fp, 360u + seed);
        o.soil += lead * (0.4 + glv_wear) * max(max(tip * 0.6, pad * 0.8), mid * 0.6);
        o.grime += lead * max(x13gloves_smudge(vec2f(x, s), vec2f((r1 - 0.5) * 0.012, L - 0.01), dr, vec2f(0.02, 0.018), fp, 345u + seed),
          x13gloves_smudge(vec2f(sx, s), vec2f((r1 - 0.5) * 0.01, L - 0.015), dr, vec2f(0.016, 0.013), fp, 355u + seed));
      }
      o.dep = max(o.dep, glv_specks(mp, 0.008, 0.04 * glv_wear + 0.2 * touch, 0.0009, fp, seed + 90u));
      //                                        
      if (thumb) {
        let sm = (vec2f(sx, s) - vec2f(-0.004 + f32(glv_seed % 3u) * 0.003, L - 0.022)) / vec2f(0.005, 0.008);
        o.dep = max(o.dep, smoothstep(1.0, 0.6, length(sm) + (glv_n(vec2f(sx, s) / 0.003, 95u) - 0.5) * 0.7) * clamp(glv_wear * 1.2, 0.0, 1.0));
      }
    }
    return o;
  }
  if (reg == 8u && glv_dense) { //                                        
    let x = uv.x; let z = uv.y;
    let Q = glv_quilt(uv);
    let pid = vec2i(i32(Q.w), 5);
    let r0 = glv_h(pid, 61u);
    let inside = smoothstep(0.026, 0.036, z) * (1.0 - smoothstep(0.056, 0.068, abs(x / mix(0.72, 1.0, clamp((z - 0.02) / 0.08, 0.0, 1.0)))));
    o.tone = (r0 - 0.5) * 0.02 * inside; o.rgh = (glv_h(pid, 62u) - 0.5) * 0.06;
    glv_weave(glv_backWeave(uv) + vec2f(r0 * 0.01, r0 * 0.02), fp, &o);
    let inQ = inside * (1.0 - smoothstep(-0.004, 0.0, Q.z));
    var t = o;
    x13texsuit_gm = inQ * 0.6; glv_seam(Q.x, z, fp, &t); x13texsuit_gm = 1.0;
    
    //                                              
    let deep = mix(0.75, 1.0, smoothstep(0.065, 0.09, z));
    let gw = max(glv_g(Q.x, 0.0035) * deep, 0.4 * glv_g(Q.y, 0.003));
    t.h -= gw * 0.001 * (0.5 + glv_keep);
    t.cav *= (1.0 - 0.28 * gw) * (1.0 - 0.08 * exp(-Q.x / 0.009) * deep);
    o.h = mix(o.h, t.h, inQ); o.cav = mix(o.cav, t.cav, inQ); o.stitch = t.stitch * inQ * 0.5;
    {
      //                                            
      let xsd = glv_smin(x13gloves_cell(uv), -Q.z - 0.002, 0.006);
      let xp = (0.6 + 0.4 * x13gloves_k(fp)) * smoothstep(0.026, 0.034, z) * (1.0 - smoothstep(0.004, 0.012, -xsd));
      x13gloves_pillow(xsd, 0.007, 0.0036, fp, xp, &o);
    }
    //                                                                       
    let col = floor(Q.w / 3.0); let kz2 = 0.103 - 6.0 * (x - 0.012) * (x - 0.012);
    let kn = smoothstep(kz2 - 0.02, kz2 - 0.004, z) * inQ * glv_vis(GLV_RP, fp);
    if (kn > 0.0 && col >= 0.0 && col < 4.0) {
      let lx = x - (col - 1.5) * 0.0303;
      let w = clamp(glv_ripple(u32(4.0 - col), lx, z - kz2, 0.017, max(1.0, fp / 0.0014)), -1.3, 1.0) * kn * smoothstep(0.002, 0.007, Q.x) * 0.8;
      o.h += w * ${f5(RIPPLE.depth)}; o.cav *= 1.0 - 0.2 * clamp(-w * 1.2, 0.0, 1.0);
    }
    if (x > 0.025) { var t4 = o; x13texsuit_gm = 0.5 * (1.0 - smoothstep(0.06, 0.075, x)); glv_seam(Q.z, x + z, fp, &t4); x13texsuit_gm = 1.0; let dk = 0.5 * (1.0 - smoothstep(0.06, 0.075, x)); o.h = mix(o.h, t4.h, dk); o.cav = mix(o.cav, t4.cav, dk); o.stitch = max(o.stitch, t4.stitch * dk); }
    if (glv_full) {
      let mp = vec2f(x * select(1.0, 0.93, (glv_seed & 1u) == 1u), z + f32(glv_seed % 3u) * 0.002);
      o.dep = glv_backMarks(mp, fp) * clamp(glv_wear * 1.6, 0.0, 1.0);
      o.dep = max(o.dep, glv_strokes(uv, 0.014, 1.4, 1.2, touch * 0.8, 0.0013, fp, 81u + vs) * 0.7);
      o.dep = max(o.dep, glv_specks(uv, 0.016, 0.1 + 0.3 * touch, 0.0007, fp, 91u + vs) * glv_wear);
      let xo = f32(glv_seed % 3u) * 0.006;
      o.soil += (0.4 + glv_wear) * max(x13gloves_drag(uv, vec2f(0.036 - xo, 0.094), vec2f(0.6, 0.8), vec2f(0.014, 0.009), fp, 371u + vs),
        0.7 * x13gloves_drag(uv, vec2f(-0.016 + xo, 0.097), vec2f(0.8, 0.6), vec2f(0.012, 0.008), fp, 373u + vs));
      //                                                             
      let xkn = 0.103 - 6.0 * (x - 0.012) * (x - 0.012) - 0.008;
      let xk1 = x13gloves_smudge(uv, vec2f(0.044 - xo * 0.4, 0.09), vec2f(0.6, 0.8), vec2f(0.02, 0.016), fp, 375u + vs);
      let xk3 = x13gloves_smudge(uv, vec2f(0.014 + xo * 0.5, xkn + 0.002), vec2f(0.8, 0.6), vec2f(0.021, 0.016), fp, 377u + vs);
      let xk4 = x13gloves_smudge(uv, vec2f(-0.016, 0.09 + xo * 0.4), vec2f(-0.6, 0.8), vec2f(0.02, 0.015), fp, 379u + vs);
      let xk5 = x13gloves_smudge(uv, vec2f(-0.046, 0.08), vec2f(0.28, 0.96), vec2f(0.021, 0.015), fp, 378u + vs);
      o.grime += max(max(xk1, xk3), max(0.85 * xk4, 0.8 * xk5)) * (1.0 - smoothstep(0.006, 0.014, z - xkn - 0.008));
      o.pol += 0.5 * glv_g(z - 0.1, 0.012);
    }
    return o;
  }
  if (reg == 8u) { //                                                                                     
    let x = uv.x; let z = uv.y;
    let kz = 0.103 - 6.0 * (x - 0.012) * (x - 0.012);
    let fan = mix(0.72, 1.0, clamp((z - 0.02) / 0.08, 0.0, 1.0));
    let cx = x / fan;
    let piece = floor((cx + 0.0606) / 0.0303);
    let cross1 = kz - 0.024;
    let row = select(0.0, 1.0, z > cross1);
    let inside = smoothstep(0.030, 0.04, z) * (1.0 - smoothstep(0.056, 0.066, abs(cx)));
    let pid = vec2i(i32(piece), i32(row));
    let r0 = glv_h(pid, 61u);
    //                                             
    let lx = (fract((cx + 0.0606) / 0.0303) - 0.5) * 2.0;
    let z0 = select(0.030, cross1, row > 0.5); let z1 = select(cross1, kz + 0.03, row > 0.5);
    let lz = clamp((z - z0) / (z1 - z0), 0.0, 1.0) * 2.0 - 1.0;
    //                                                                                                      
    let deep = mix(0.6, 1.0, smoothstep(cross1 - 0.012, cross1 + 0.012, z));
    o.h = 0.004 * deep * (1.0 - lx * lx) * (1.0 - lz * lz * 0.5) * inside * (0.9 + 0.2 * r0);
    o.tone = (r0 - 0.5) * 0.025 * inside; o.rgh = (glv_h(pid, 62u) - 0.5) * 0.06;
    glv_weave(glv_backWeave(uv) + vec2f(r0 * 0.01, r0 * 0.02), fp, &o);
    let fv = 0.4 + 0.6 * glv_vis(0.008, fp);
    glv_cloth(glv_backFolds(uv) * fv * 0.7, 0.0007, &o);
    // fine wrinkles over the knuckles continue those of the fingers
    let kn = smoothstep(cross1, cross1 + 0.012, z) * inside;
    if (kn > 0.0) { let w = glv_rows(lx * 0.015, z, 0.0055, 0.016, 70u + u32(piece + 4.0) * 7u + vs) * kn * (1.0 - lx * lx) * glv_vis(0.0055, fp); o.h += w * 0.0003; o.cav *= 1.0 - 0.14 * clamp(-w, 0.0, 1.0); }
    if (inside > 0.0) {
      var t = o;
      let sx = (fract((cx + 0.0303 * 0.5) / 0.0303) - 0.5) * 0.0303 * fan;
      if (abs(cx) < 0.045) { glv_seam(sx, z, fp, &t); let gw = glv_g(sx, 0.004) * deep; t.h -= gw * 0.0008; t.cav *= 1.0 - 0.3 * gw; }
      var t2 = t; glv_seam(z - cross1, x, fp, &t2);
      t.h = mix(t.h, t2.h, 0.9) - 0.0006 * glv_g(z - cross1, 0.004); t.cav = mix(t.cav, t2.cav, 0.9) * (1.0 - 0.15 * glv_g(z - cross1, 0.004)); t.stitch = max(t.stitch, t2.stitch * 0.9);
      o.h = mix(o.h, t.h, inside); o.cav = mix(o.cav, t.cav, inside); o.stitch = t.stitch * inside;
    }
    { let xsd = x13gloves_cell(uv); x13gloves_pillow(xsd, 0.0075, 0.0026, fp, (0.6 + 0.4 * x13gloves_k(fp)) * smoothstep(0.026, 0.034, z) * (1.0 - smoothstep(0.004, 0.012, -xsd)), &o); }
    //                                 
    let bt = glv_box(vec2f((fract((cx + 0.01515) / 0.0303) - 0.5) * 0.0303, z - 0.037), vec2f(0.0012, 0.003), 0.001);
    if (abs(cx) < 0.045) { o.stitch = max(o.stitch, smoothstep(-fp, fp + 0.0003, bt)); }
    if (glv_full) {
      let mp = vec2f(x * select(1.0, 0.93, (glv_seed & 1u) == 1u), z + f32(glv_seed % 3u) * 0.002);
      o.dep = glv_backMarks(mp, fp) * clamp(glv_wear * 1.6, 0.0, 1.0);
      o.dep = max(o.dep, glv_strokes(uv, 0.014, 1.4, 1.2, touch * 0.8, 0.0013, fp, 81u + vs) * 0.7);
      o.dep = max(o.dep, glv_specks(uv, 0.016, 0.1 + 0.3 * touch, 0.0007, fp, 91u + vs) * glv_wear);
      let xo = f32(glv_seed % 3u) * 0.006;
      o.soil += (0.4 + glv_wear) * max(x13gloves_drag(uv, vec2f(0.036 - xo, 0.094), vec2f(0.6, 0.8), vec2f(0.014, 0.009), fp, 371u + vs),
        0.7 * x13gloves_drag(uv, vec2f(-0.016 + xo, 0.097), vec2f(0.8, 0.6), vec2f(0.012, 0.008), fp, 373u + vs));
      //                                                             
      let xkn = 0.103 - 6.0 * (x - 0.012) * (x - 0.012) - 0.008;
      let xk1 = x13gloves_smudge(uv, vec2f(0.044 - xo * 0.4, 0.09), vec2f(0.6, 0.8), vec2f(0.02, 0.016), fp, 375u + vs);
      let xk3 = x13gloves_smudge(uv, vec2f(0.014 + xo * 0.5, xkn + 0.002), vec2f(0.8, 0.6), vec2f(0.021, 0.016), fp, 377u + vs);
      let xk4 = x13gloves_smudge(uv, vec2f(-0.016, 0.09 + xo * 0.4), vec2f(-0.6, 0.8), vec2f(0.02, 0.015), fp, 379u + vs);
      let xk5 = x13gloves_smudge(uv, vec2f(-0.046, 0.08), vec2f(0.28, 0.96), vec2f(0.021, 0.015), fp, 378u + vs);
      o.grime += max(max(xk1, xk3), max(0.85 * xk4, 0.8 * xk5)) * (1.0 - smoothstep(0.006, 0.014, z - xkn - 0.008));
      o.pol += 0.5 * glv_g(z - 0.1, 0.012);
    }
    return o;
  }
  if (reg == 9u) { //     
    let x = uv.x; let z = uv.y;
    let pd = glv_palmPad(x, z);
    if (pd.x < 0.002) {
      glv_cloth(glv_rows(x, z, 0.009, 0.07, 51u) * 0.6 * glv_vis(0.009, fp), 0.0005, &o);
      glv_weave(uv, fp, &o);
      if (glv_full) { o.dep = glv_strokes(uv, 0.012, 1.5708, 1.0, touch, 0.0015, fp, 101u + vs); }
    }
    let c1 = z - (0.086 - 0.12 * x + 2.0 * x * x);
    let c1m = smoothstep(0.0, 0.01, pd.z);
    let gaps = smoothstep(0.001, 0.005, abs(pd.z)) * mix(1.0, smoothstep(0.0005, 0.004, abs(c1)), c1m);
    let xgap = min(abs(pd.z) - 0.0016, mix(1.0, abs(c1) - 0.0014, c1m));
    let xpd = glv_smin(pd.x, xgap, 0.004);
    o.liner = x13gloves_in(pd.x + 0.004, fp);
    glv_pad(xpd, pd.y, select(x, z, pd.z < 0.0), 1.0, 0.005, uv, fp, &o);
    //                                                                                                
    let main = max(glv_g(pd.z, 0.0024), 0.6 * c1m * glv_g(c1, 0.0018));
    let cr = glv_palmFolds(uv) * (0.4 + 0.6 * glv_vis(0.006, fp)) - main;
    o.h += cr * 0.0014 * o.rub * glv_keep; o.cav *= 1.0 - 0.45 * clamp(-cr, 0.0, 1.0) * o.rub;
    o.rgh += select(0.0, 0.03, pd.z < 0.0);
    if (glv_full && o.rub > 0.0) {
      o.scr = max(glv_palmMarks(uv + vec2f(f32(glv_seed % 4u) * 0.004, 0.0), fp) * clamp(glv_wear * 1.5, 0.0, 1.0), glv_strokes(uv, 0.011, 1.5708, 1.0, 0.04 * glv_wear + touch * 0.45, 0.0012, fp, 111u + vs));
      o.dep = max(o.dep, glv_specks(uv, 0.01, 0.04 * glv_wear + 0.18 * touch, 0.001, fp, 121u + vs));
      let xo = f32(glv_seed % 3u) * 0.005;
      o.soil += (0.4 + glv_wear) * max(max(x13gloves_drag(uv, vec2f(-0.012 + xo, 0.094), vec2f(0.28, 0.96), vec2f(0.012, 0.02), fp, 381u + vs),
        x13gloves_drag(uv, vec2f(-0.03, 0.05 + xo), vec2f(0.6, 0.8), vec2f(0.014, 0.01), fp, 383u + vs)),
        0.8 * x13gloves_drag(uv, vec2f(0.045, 0.05), vec2f(0.8, -0.6), vec2f(0.012, 0.009), fp, 385u + vs));
      o.grime += 0.5 * max(x13gloves_smudge(uv, vec2f(0.0 + xo, 0.098), vec2f(0.96, 0.28), vec2f(0.03, 0.012), fp, 387u + vs), x13gloves_smudge(uv, vec2f(-0.03, 0.048), vec2f(0.6, 0.8), vec2f(0.018, 0.013), fp, 389u + vs));
    }
    return o;
  }
  if (reg == 10u) { //         
    let L = ex.x; let C = ex.y; let s = uv.y; let a = uv.x / C * 6.2831853;
    let hd = s - glv_hem(a); //                           
    let env = smoothstep(0.2, 0.36, s / L) * (1.0 - smoothstep(0.88, 1.0, s / L));
    //                                                     
    var cr = 0.0; if (!glv_dense) { cr = glv_creases(a, s, L) * env; }
    o.h = cr * 0.0016 * ex.z;
    o.cav = 1.0 - 0.4 * clamp(-cr, 0.0, 1.0);
    let cp = vec2f(uv.x / C * 0.42, s);
    glv_cloth(glv_cuffFolds(cp, L) * env * (0.4 + 0.6 * glv_vis(0.008, fp)), 0.0007, &o);
    //                                            
    let sd = uv.x - C * 0.2;
    let gore = sd > 0.0;
    glv_weave(select(uv, vec2f(uv.x * 0.94 - uv.y * 0.34, uv.x * 0.34 + uv.y * 0.94), gore), fp, &o);
    o.tone += select(0.0, -0.015, gore);
    glv_seam(sd, s, fp, &o);
    glv_seam(uv.x + C * 0.3, s, fp, &o);
    //                                
    let cs = s - L * ${f(CUFF_SEAM)};
    x13texsuit_ga = 1.0; glv_seam(cs, uv.x, fp, &o);
    o.h += 0.0006 * glv_keep * smoothstep(0.0, 0.004, cs) * (1.0 - smoothstep(0.008, 0.014, cs));
    //                               
    let sl = glv_box(vec2f(uv.x + 0.035, s - L * 0.79), vec2f(0.014, 0.0022), 0.002);
    let bind = smoothstep(-0.004, -0.003, sl);
    o.h += bind * 0.0005 - smoothstep(-0.0005, 0.0008, sl) * 0.0015;
    o.cav *= 1.0 - 0.6 * smoothstep(-fp * 0.5, fp * 0.5 + 0.0008, sl);
    o.stitch = max(o.stitch, glv_line(sl + 0.0025, 0.0005, fp) * 0.8);
    //                                
    let band = 1.0 - smoothstep(0.010, 0.012, hd);
    o.h += 0.0008 * glv_keep * band * smoothstep(-0.002, 0.003, hd);
    o.cav *= 1.0 - 0.3 * glv_g(hd - 0.0125, 0.0018);
    glv_seam(hd - 0.0105, uv.x, fp, &o);
    o.web = band * 0.4;
    if (glv_full) {
      let mp = vec2f(cp.x + (f32(glv_seed % 5u) - 2.0) * 0.012, cp.y);
      o.dep = glv_cuffMarks(mp, fp) * clamp(glv_wear * 1.6, 0.0, 1.0);
      o.dep = max(o.dep, glv_strokes(uv, 0.02, 0.3, 1.4, touch * 0.6, 0.0018, fp, 131u + vs) * 0.7);
      o.dep = max(o.dep, glv_specks(uv, 0.02, 0.08 + 0.25 * touch, 0.0009, fp, 141u + vs) * glv_wear);
      //                                    
      o.scr = glv_strokes(uv, 0.016, 1.2, 0.8, touch * 0.7, 0.002, fp, 151u + vs);
      o.soil += (0.4 + glv_wear) * 0.8 * x13gloves_drag(vec2f(uv.x, hd), vec2f(0.05 - f32(glv_seed % 3u) * 0.04, 0.008), vec2f(0.96, 0.28), vec2f(0.02, 0.008), fp, 391u + vs);
    }
    x13gloves_strap(uv.x - 0.006, s - (L * 0.40 + 0.006 * (1.0 - cos(a)) + 0.002), fp, &o);
    return o;
  }
  if (reg == 11u) { //                                                                       
    let row = uv.y / 0.0065; let ri = i32(floor(row));
    let ch = abs(fract(row) - 0.5);
    let puff = cos(ch * 3.14159);
    let gx = uv.x / 0.0042 + glv_n(vec2f(uv.x / 0.01, f32(ri) * 5.0), 71u) * 1.5 + f32(ri) * 0.37;
    let gi = i32(floor(gx)); let gt = fract(gx) * 2.0 - 1.0;
    let k = glv_h(vec2i(gi, ri), 72u);
    let vis = glv_vis(0.0042, fp); let vr = glv_vis(0.0065, fp);
    let gath = (sqrt(max(0.0, 1.0 - gt * gt)) - 0.6) * (0.5 + k);
    o.h = (puff * 0.0007 * vr + gath * 0.0004 * puff * vis) * glv_keep;
    o.cav = 1.0 - (0.25 * smoothstep(0.3, 0.5, ch) * vr + 0.15 * max(-gath, 0.0) * vis);
    o.stitch = glv_line((0.5 - ch) * 0.0065, 0.0005, fp) * 0.7;
    o.tone = (k - 0.5) * 0.03 * vis;
    o.lost = 0.04 * (1.0 - vis);
    return o;
  }
  if (reg == 18u) { //                            
    glv_weave(uv.yx, fp, &o);
    x13texsuit_ga = 1.0; glv_seam(uv.y - 0.0035, uv.x, fp, &o);
    o.cav *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.0015, uv.y));
    return o;
  }
  if (reg == 15u) { //                           
    glv_weave(uv, fp, &o);
    glv_seam(glv_box(uv, vec2f(0.0075, 0.0055), 0.003), uv.x + uv.y, fp, &o);
    o.web = 0.6;
    return o;
  }
  glv_weave(uv, fp, &o);
  return o;
}

${x13texsuitGlove()}
fn glv_finish(b: MkOut, i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  let reg = x.user.x & 31u;
  let wear = f32((x.user.x >> 8u) & 255u) / 255.0;
  let tone = unpack4x8unorm(x.user.y);
  var s = mk_default_surf(i.ng);
  let la = length(i.dpx); let lb = length(i.dpy);
  let fp = clamp(sqrt(la * lb), 2e-5, 0.05);
  var o = b; o.emit = vec3f(0.0); o.selfShadow = 0.0;
  let uv = i.uv;
  if (reg == 12u || reg == 16u || reg == 13u) {
    let br = glv_n(vec2f(uv.x * 40.0, uv.y * 3000.0), 5u);
    let sc = glv_fbm(uv * 120.0, 6u);
    //                                    
    if (reg == 12u) { s.albedo = vec3f(0.60, 0.61, 0.63) * (0.95 + 0.08 * sc); s.metal = 1.0; s.rough = 0.50 + 0.08 * br; }
    else if (reg == 16u) { s.albedo = tone.rgb; s.metal = 1.0; s.rough = 0.52 + 0.06 * br; }
    else { s.albedo = vec3f(0.035, 0.035, 0.037); s.rough = 0.55; }
    o.s = s; o.occl = i.ao; return o;
  }
  let bits = u32(tone.a * 255.0 + 0.5);
  glv_seed = bits & 15u;
  if ((bits & 64u) != 0u) { //                                
    s.albedo = vec3f(0.5); s.rough = 0.75; s.metal = 0.0; s.n = i.ng;
    o.s = s; o.occl = 1.0; return o;
  }
  //                                                               
  let code = select(floor((i.edge + 1.0) / 4.0), 0.0, i.edge > 50.0);
  glv_dense = code > 0.5;
  //                                                                                                      
  glv_keep = select(1.0, select(select(0.8, 0.6, code < 2.5), 0.35, code < 1.5), glv_dense);
  glv_ripk = select(1.0, select(1.0, 0.9, code < 1.5), glv_dense);
  //                                                                       
  let det = i.duvx.x * i.duvy.y - i.duvy.x * i.duvx.y;
  var st = 1.0;
  if ((i.flags & 1u) != 0u) { st = 9.0; }
  else if (abs(det) > 1e-16) {
    let T = (i.dpx * i.duvy.y - i.dpy * i.duvx.y) / det; let B = (i.dpy * i.duvx.x - i.dpx * i.duvy.x) / det;
    let aa = dot(T, T); let cc = dot(B, B); let mm = dot(T, B);
    let mid = 0.5 * (aa + cc); let rr = length(vec2f(0.5 * (aa - cc), mm));
    let hi = sqrt(mid + rr); let lo = sqrt(max(mid - rr, 1e-4));
    st = max(hi / lo, max(hi, 1.0 / lo) * 0.9);
  }
  glv_true = 1.0 - smoothstep(1.35, 2.6, st);
  glv_touch = select(0.0, saturate(i.edge - code * 4.0), i.edge < 50.0);
  glv_wear = wear;
  let lvl = (x.user.x >> 5u) & 7u;
  let relief = select(1.0, f32(lvl) * 0.4, lvl > 0u);
  let e = max(fp, 0.0005);
  glv_full = fp < 0.006;
  x13texsuit_gm = 1.0; x13texsuit_ga = 0.0; x13texsuit_gs = vec4f(0); x13texsuit_gcap = 0.0;
  let h0 = glv_eval(reg, uv, x.extra, fp);
  glv_full = false;
  let hx = glv_eval(reg, uv + vec2f(e, 0.0), x.extra, fp).h;
  let hy = glv_eval(reg, uv + vec2f(0.0, e), x.extra, fp).h;
  //                                                                                                    
  let facing = mix(0.25, 1.0, smoothstep(0.1, 0.6, dot(i.ng, V)));
  var g0 = vec2f(hx - h0.h, hy - h0.h) / e * relief * facing;
  g0 = g0 / (1.0 + mix(0.6, 0.3, h0.pad) * length(g0));
  let g = g0 * select(1.0, 0.0, ((x.user.x >> 16u) & 1u) == 1u);
  s.n = normalize(i.ng - i.tangent * g.x - i.btan * g.y);
  let nv = dot(s.n, V); if (nv < 0.05) { s.n = normalize(s.n + V * (0.05 - nv)); }

  let gain = 1.0 + (f32((x.user.x >> 17u) & 127u) - 64.0) / 128.0 * select(0.0, 1.0, ((x.user.x >> 17u) & 127u) != 0u);
  // roughness varies over a hand's breadth, over a finger joint and over the weave
  let rp = uv + vec2f(f32(reg) * 0.37 + f32(glv_seed) * 0.11, 0.0);
  let r1 = glv_n(rp / 0.06, 201u) - 0.5; let r2 = (glv_n(rp / 0.014, 202u) - 0.5) * glv_vis(0.014, fp); let r3 = (glv_n(rp / 0.003, 203u) - 0.5) * glv_vis(0.004, fp);
  let touch = glv_touch * wear;
  //                                                                  
  let soil = touch * smoothstep(0.3, 0.75, glv_fbm(rp / 0.02, 204u));

  //                                                                                  
  var fab = ${v3(look.fabric)} * gain * (1.0 + h0.tone);
  fab = mix(fab, fab * vec3f(0.84, 0.83, 0.81), h0.liner);
  fab = mix(fab, fab * vec3f(0.82, 0.82, 0.81), saturate(h0.web));
  fab = mix(fab, fab * vec3f(1.08, 1.08, 1.08), saturate((h0.web - 1.0) * 2.5));
  if (reg == 11u) { fab *= vec3f(0.97, 0.96, 0.93); }
  if (reg == 18u) { fab *= vec3f(0.95, 0.94, 0.92); }
  fab = mix(fab, fab * vec3f(1.0, 0.99, 0.97), wear * (0.5 + r1));            //                              
  fab = mix(fab, fab * vec3f(0.9, 0.89, 0.86), saturate(h0.stitch));     //             
  let xsoil = 0.7 * saturate(h0.soil) * saturate(wear * 2.0 + 0.2);
  fab = mix(fab, fab * vec3f(0.66, 0.655, 0.65), xsoil * 0.5);
  let xgr = 0.6 * saturate(h0.grime) * saturate(0.4 + wear * 1.2);
  fab = mix(fab, fab * vec3f(0.55, 0.55, 0.545), xgr);
  fab = mix(fab, fab * vec3f(0.80, 0.78, 0.75), soil * 0.45);
  fab = mix(fab, fab * 1.04, h0.scr * 0.6);                                      //              
  fab = mix(fab, vec3f(0.20, 0.19, 0.18), clamp(h0.dep, 0.0, 1.0) * 0.6);       //                                 
  let fr = 0.86 + h0.rgh + r1 * 0.08 + r2 * 0.08 + r3 * 0.06 - soil * 0.08 + h0.scr * 0.06 - h0.stitch * 0.15 - h0.pol * 0.18;

  //              
  var rub = tone.rgb * (1.0 + r1 * 0.06);
  rub = mix(rub, rub * vec3f(0.78, 0.77, 0.76), soil * 0.5);
  rub = mix(rub, rub * 0.55, clamp(h0.dep, 0.0, 1.0) * 0.7);
  rub = mix(rub, rub * vec3f(0.62, 0.60, 0.58), xsoil * 0.6);
  rub = mix(rub, rub * vec3f(0.5, 0.5, 0.5), xgr);
  rub *= 1.0 - 0.06 * saturate(h0.pol);
  rub = mix(rub, min(rub * 1.2 + 0.015, vec3f(0.8)), h0.scr * 0.6);             //                            
  //                                                                          
  let rr = ${f(look.rubberRough)} + h0.rgh + r1 * 0.10 + r2 * 0.10 + r3 * 0.08 + (0.5 - h0.rib) * 0.08 * step(0.001, h0.rib) - touch * h0.rib * 0.1 + soil * 0.12 + h0.scr * 0.25 + h0.lost - 0.24 * saturate(h0.pol) + 0.1 * xsoil + 0.2 * xgr + 0.1 + 0.3 * x13texsuit_gcap;

  s.albedo = mix(fab, rub, h0.rub);
  s.rough = clamp(mix(fr, rr, h0.rub), 0.15, 1.0);
  s.sheen = mix(0.4 + 0.15 * h0.scr, 0.0, h0.rub);
  s.f0 = mix(0.03, 0.024, h0.rub);
  s.coat = h0.rub * (0.04 - 0.03 * x13texsuit_gcap) * (1.0 - h0.scr) * (1.0 - 0.7 * xgr); s.coatRough = 0.45 - 0.15 * saturate(h0.pol);
  s.metal = 0.0;
  s.sheen *= (1.0 - 0.5 * saturate(h0.web)) * (1.0 - 0.6 * xgr);
  //                                                                                                         
  let xl = normalize(i.ng + i.btan * 0.9 + i.tangent * 0.5);
  let xg = x13gloves_fill(s.n, i.ng, xl, 0.9 + 1.0 * h0.pad);
  let xcv = 1.0 - clamp(h0.cav, 0.3, 1.0);
  s.albedo = min(s.albedo * exp2(xg) * (1.0 - mix(0.4, 0.65, h0.pad) * xcv), vec3f(0.95));
  if (h0.met > 0.0) {
    s.albedo = mix(s.albedo, vec3f(0.66, 0.67, 0.69) * exp2(xg) * (1.0 - 0.8 * xcv), h0.met);
    s.metal = h0.met; s.rough = mix(s.rough, 0.42, h0.met); s.sheen *= 1.0 - h0.met;
  }
  let xsun = 1.0 - (1.0 - xgr * mix(0.25, 0.2, h0.rub)) * (1.0 - h0.pad * saturate(-xg * 0.7 + xcv * 0.4));
  s.height = h0.h;
  s.cavity = clamp(h0.cav, 0.3, 1.0);
  if (glv_dense) {
    //                                                  
    let hollow = saturate((0.98 - i.ao) * 2.0) * mix(0.5, 1.0, saturate(dot(i.ng, V) * 2.0));
    s.cavity = clamp(s.cavity * (1.0 - 0.3 * hollow), 0.3, 1.0);
    s.rough = clamp(s.rough + 0.03 * min(code - 1.0, 2.0), 0.15, 1.0);
    o.s = s; o.occl = mix(1.0, i.ao, 0.8) * s.cavity;
    o.selfShadow = 1.0 - (1.0 - (1.0 - s.cavity) * 0.6) * (1.0 - xsun);
  } else {
  o.s = s; o.occl = mix(1.0, i.ao, 0.7) * s.cavity;
  //                                                     
  o.selfShadow = 1.0 - (1.0 - (1.0 - s.cavity) * 0.45) * (1.0 - xsun); }
  o = x13texsuit_gapply(o, i, V, h0, reg, x.extra, fp);
  return o;
}
`;
}
const wrap = (prev, mine) => {
  let wgsl,
    roles = false;
  if (prev && prev.wgsl) {
    wgsl =
      prev.wgsl.replace(/fn\s+sf_finish\s*\(/, 'fn glv_prev(') +
      mine +
      `\nfn sf_finish(o: MkOut, i: MkIn, V: vec3f, x: MkExtra) -> MkOut { if ((x.user.x >> 24u) == ${GATE}u) { return glv_finish(o, i, V, x); } return glv_prev(o, i, V, x); }\n`;
    roles = !!prev.roles;
  } else {
    wgsl =
      mine +
      `\nfn sf_finish(o: MkOut, i: MkIn, V: vec3f, x: MkExtra) -> MkOut { if ((x.user.x >> 24u) == ${GATE}u) { return glv_finish(o, i, V, x); } return o; }\n`;
  }
  const pp = prev?.prepare;
  const prepare = (m, base) => {
    const b = pp ? pp(m, base) : base;
    if (!m.parts?.some((p) => p.glove)) return b;
    return m.parts.map((p, i) => (p.glove ? { user: p.user, extra: p.extra, flags: p.flags } : b ? b[i] : null));
  };
  return { ...(prev || {}), wgsl, roles, prepare, __glove: true };
};
let BAKED = null;
/*                                                                                      */
export function fabricBits(fabric) {
  if (!BAKED) return 0;
  const k = (fabric[0] + fabric[1] + fabric[2]) / (BAKED[0] + BAKED[1] + BAKED[2]);
  const q = Math.max(1, Math.min(127, Math.round(64 + (k - 1) * 128)));
  return q === 64 ? 0 : q << 17;
}
export function installSurface(look) {
  const prev = globalThis.__surfFinish;
  if (prev && prev.wgsl && String(prev.wgsl).includes('fn glv_finish(')) return true;
  BAKED = look.fabric;
  const mine = gloveWgsl(look);
  if (prev && 'prev' in prev && prev.wgsl) {
    const re = /fn\s+sf_finish\s*\(/,
      at = prev.wgsl.lastIndexOf('fn sf_finish'),
      tail = prev.wgsl.slice(at);
    const call = tail.match(/return\s+(\w+)\(o, i, V, x\)/),
      inner = prev.prev?.wgsl;
    const nm = call ? call[1] : 'glv_under';
    const head = inner && call ? inner.replace(re, `fn ${nm}(`) : '';
    if (at >= 0 && prev.wgsl.startsWith(head) && (call || (!inner && /return o;/.test(tail)))) {
      const under = wrap(prev.prev, mine),
        tp = prev.prepare;
      const wgsl =
        under.wgsl.replace(re, `fn ${nm}(`) +
        '\n' +
        prev.wgsl.slice(head.length, at) +
        (call ? tail : tail.replace('return o;', `return ${nm}(o, i, V, x);`));
      globalThis.__surfFinish = {
        ...prev,
        prev: under,
        wgsl,
        prepare: (m, base) => (m.parts?.some((p) => p.glove) || !tp ? under.prepare(m, base) : tp(m, base)),
      };
      return true;
    }
  }
  globalThis.__surfFinish = wrap(prev, mine);
  return true;
}
