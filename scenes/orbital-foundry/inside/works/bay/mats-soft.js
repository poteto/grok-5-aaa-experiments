export const SOFT_FN = /* wgsl */ `
@group(0) @binding(11) var sdT: texture_2d_array<f32>;
var<private> sdL: vec2f;   //                                             
const SD_K = 1.0;          //                                     
//                                                                                                      
fn sdD(l: i32, p: vec2f, tile: f32) -> vec4f { let s = 1.0 / tile; return (textureSampleGrad(sdT, sm, p * s, l, gdx * s, gdy * s) - 128.0 / 255.0) / 0.16; }
fn sdD2(l: i32, p: vec2f, tile: vec2f) -> vec4f { let s = 1.0 / tile; return (textureSampleGrad(sdT, sm, p * s, l, gdx * s, gdy * s) - 128.0 / 255.0) / 0.16; }
//                                                  
fn sdVis(s: f32, tx: f32) -> f32 { return 1.0 - smoothstep(s * 0.3, s * 0.9, tx); }
fn sdBox(d: f32, w: f32, tx: f32) -> f32 { let a = max(tx, 1e-6); return saturate((min(d + a * 0.5, w) - max(d - a * 0.5, -w)) / a); }
//                                                      
fn sdFill(b: vec2f, k: f32) -> f32 { let v = -dot(b, sdL) * k; return 1.0 + 0.36 * v / sqrt(0.13 + v * v); }

struct SdSt { cov: f32, hole: f32, g: vec2f, groove: f32 };
//                                                                                                    
//                                                                              
fn sdStitch(along: f32, d: f32, pitch: f32, w: f32, tx: f32, seed: f32) -> SdSt {
  var o: SdSt;
  let i = floor(along / pitch); let f = fract(along / pitch);
  let r = h1(i + seed * 311.0);
  let dd = d + (r - 0.5) * w * 0.5;
  let k = sdVis(pitch * 0.6, tx);
  let half = pitch * (0.36 + 0.06 * r);
  let x = (f - 0.5) * pitch;
  let body = sdBox(x, half, tx);
  let across = sdBox(dd, w, tx);
  o.cov = across * mix(0.78, body, k);
  let hx = (fract(along / pitch + 0.5) - 0.5) * pitch;
  let hr = w * 1.25; let hd = length(vec2f(hx, d));
  o.hole = (1.0 - smoothstep(hr - tx * 0.5, hr + tx * 0.5, hd)) * min(1.0, hr * hr * 3.0 / (tx * tx + 1e-12)) ;
  let gw = max(w * 2.6, tx * 0.8);
  let ge = d / gw; let gk = min(1.0, w * 4.0 / gw);
  o.groove = exp(-ge * ge) * gk;
  var g = vec2f(0.0, 2.0 * ge * o.groove * 0.55);
  let tk = sdVis(w * 2.5, tx) * body;
  let tw = sin((x * 1.6 + dd * 1.4) / w * 3.14159);
  g += vec2f(-x / half * 0.5 + tw * 0.25, -clamp(dd / w, -1.0, 1.0) * 0.9) * tk * across;
  o.g = g;
  return o;
}
//                                                                                               
//                                                 
fn sdPucker(along: f32, d: f32, pitch: f32, reach: f32, tx: f32, seed: f32) -> vec2f {
  let k = sdVis(pitch * 0.7, tx);
  if (k <= 0.0 || d < 0.0 || d > reach) { return vec2f(0.0); }
  let c = floor(along / pitch); var o = vec2f(0.0);
  for (var j = -1; j <= sdN(1); j++) {
    let i = c + f32(j);
    let a = h1(i * 3.0 + seed * 977.0); let b = fract(a * 17.31); let e = fract(a * 71.7);
    let L = reach * (0.35 + 0.65 * b);
    let t = d / L; if (t >= 1.0) { continue; }
    let ctr = (i + 0.2 + 0.6 * a) * pitch + (e - 0.5) * d * 0.6;
    let w = max(pitch * (0.16 + 0.14 * e) * (0.7 + 0.8 * t), tx * 0.7);
    let x = (along - ctr) / w;
    let env = (1.0 - t) * (1.0 - t) * smoothstep(0.0, 0.08, t) * (0.4 + 0.6 * fract(a * 5.3));
    let g = exp(-x * x) * env;
    o += vec2f(-2.0 * x * g, g);
  }
  return o * k;
}
//                                                                                                       
fn sdCorner(c: vec2f, reach: f32, tx: f32, seed: f32) -> vec2f {
  let k = sdVis(0.02, tx);
  if (k <= 0.0 || max(c.x, c.y) > reach) { return vec2f(0.0); }
  var o = vec2f(0.0);
  for (var j = 0; j < sdN(3); j++) {
    let a = h1(seed * 131.0 + f32(j) * 17.0); let b = fract(a * 23.7);
    if (b < 0.2) { continue; }
    let an = 0.4 + 0.38 * f32(j) + (a - 0.5) * 0.3;
    let dir = vec2f(cos(an), sin(an)); let nn = vec2f(-dir.y, dir.x);
    let L = reach * (0.5 + 0.5 * b);
    let t = dot(c, dir) / L; if (t <= 0.0 || t >= 1.0) { continue; }
    let w = max(0.012 + 0.02 * t, tx * 1.5);
    let x = (dot(c, nn) - (a - 0.5) * 0.3 * t * t * L) / w;
    let g = exp(-x * x) * (1.0 - t) * smoothstep(0.0, 0.15, t);
    o += nn * (-2.0 * x * g) * select(1.0, -1.0, a > 0.5);
  }
  return o * k;
}
// runtime loop bound, so the compiler keeps one copy of each loop body
fn sdN(n: i32) -> i32 { return n + i32(min(u.k2.w, 0.0)); }
//                                                                                           
fn sdSpan(uv: vec2f, ext: vec2f, tx: f32, seed: f32) -> vec2f {
  let k = sdVis(0.03, tx); if (k <= 0.0) { return vec2f(0.0); }
  var o = vec2f(0.0);
  for (var gI = 0; gI < sdN(2); gI++) {
    let a = h1(seed * 71.0 + f32(gI) * 29.0); let b = fract(a * 13.1); let c = fract(a * 57.3);
    let flip = select(1.0, -1.0, c > 0.5);
    let ctr = ext * vec2f(0.25 + 0.5 * b, select(0.3, 0.7, gI == 1) + (a - 0.5) * 0.2);
    let an = (0.45 + 0.5 * a) * flip;
    let dir = vec2f(cos(an), sin(an)); let nn = vec2f(-dir.y, dir.x);
    let q = uv - ctr; let L = min(ext.x, ext.y) * 0.4;
    let t0 = dot(q, dir) / L; let y0 = dot(q, nn);
    if (abs(t0) > 1.3 || abs(y0) > 0.2) { continue; }
    for (var j = 0; j < sdN(3); j++) {
      let r = fract(a * (91.7 + f32(j) * 31.3) + f32(j) * 0.37);
      let t = (t0 - (r - 0.5) * 0.5) / (0.55 + 0.3 * r);
      if (abs(t) >= 1.0) { continue; }
      let w = max(0.018 + 0.012 * r, tx * 1.4);
      let x = (y0 - (f32(j) - 1.0) * 0.062 * (1.0 + 0.4 * t0) - (b - 0.5) * 0.05 * t * t) / w;
      let g = exp(-x * x) * (1.0 - t * t) * (1.0 - smoothstep(0.14, 0.2, abs(y0)));
      o += nn * (-2.0 * x * g) * select(1.0, -0.8, j == 1);
    }
  }
  return o * k;
}
fn sdEdge(uv: vec2f, ext: vec2f, ed: vec2f) -> vec2f { return select(vec2f(0.0, sign(uv.y - ext.y * 0.5)), vec2f(sign(uv.x - ext.x * 0.5), 0.0), ed.x < ed.y); }
//                                    
fn sdMap(g: vec2f, dirE: vec2f) -> vec2f { return vec2f(abs(dirE.y), abs(dirE.x)) * g.x - dirE * g.y; }
//                                                 
fn sdBartack(p: vec2f, hs: vec2f, tx: f32, seed: f32) -> f32 {
  let q = abs(p) - hs;
  if (max(q.x, q.y) > 0.004) { return 0.0; }
  let inside = step(max(q.x, q.y), 0.001);
  let edge = select(sdStitch(p.x, q.y, 0.0045, 0.0009, tx, seed).cov, sdStitch(p.y, q.x, 0.0045, 0.0009, tx, seed).cov, q.x > q.y);
  let n = normalize(vec2f(hs.y, hs.x)); let t = vec2f(n.y, -n.x);
  let d1 = dot(p, n); let d2 = dot(p, vec2f(n.x, -n.y));
  let x1 = sdStitch(dot(p, t), d1, 0.0045, 0.0009, tx, seed).cov; let x2 = sdStitch(dot(p, vec2f(t.x, -t.y)), d2, 0.0045, 0.0009, tx, seed).cov;
  return max(edge, max(x1, x2)) * inside;
}
//                                
fn sdThread(c: vec3f) -> vec3f { let l = dot(c, vec3f(0.3, 0.6, 0.1)); return select(c * vec3f(0.66, 0.6, 0.52), c * 1.35 + 0.012, l < 0.15); }
//                               
fn sdThreadW(c: vec3f) -> vec3f { let l = dot(c, vec3f(0.3, 0.6, 0.1)); return select(c * vec3f(0.6, 0.57, 0.52), c * 1.4 + 0.06, l < 0.3); }
`;
import { cases as l2sCases } from './l2-soft.js';
export { softWgsl, bakes } from './l2-soft.js';
export const SOFT_CASES = l2sCases(/* wgsl */ `
    case 2u, 10u: { // fabric
      let cl = T(2, q, 1.3); let cl2 = T(2, q.yx + 0.4, 3.1);
      //                                                     
      let cr = sdD(0, q, 0.9);
      var wv = vec4f(0.0); if (fp < 0.004) { wv = sdD(1, q, 0.1); }
      let zone = 0.5 + 0.9 * smoothstep(0.38, 0.62, cl.w);
      var fine = cr.xy * 0.12 * zone * SD_K;
      if (kind == 2u) { let bf = sdD(8, q + 0.21, 1.2); fine += bf.xy * 0.2 * (0.7 + 0.3 * zone); }
      let yarn = wv.xy * 0.16 * SD_K;
      var b = g2(cl) * 0.5 + g2(cl2).yx * 0.22;
      var alb = c0 * (0.96 + 0.07 * sd) * (0.96 + 0.08 * cl.w) * 0.974;
      alb *= 1.0 + wv.z * 0.09 + wv.w * 0.02;
      alb *= 1.0 + clamp(cr.z, -2.5, 2.5) * 0.02 * zone;
      var cav = saturate(0.5 - cl.z) * 1.5;
      alb *= 1.0 - cav * 0.1;
      var rgh = r0 + wv.z * 0.03;
      let ao = 1.0 - saturate(-cr.z - 0.5) * 0.04 * zone;
      let dirt = smoothstep(0.48, 0.8, mac.w * 0.6 + mid.w * 0.4) * wear * (0.6 + 0.8 * wk);
      alb = mix(alb, alb * vec3f(0.76, 0.745, 0.72), saturate(dirt) * 0.5) * 0.997;
      //                                                     
      let soil = (1.0 - smoothstep(0.0, 0.12, e)) * smoothstep(0.35, 0.7, mid.y) * wear * wk;
      alb = mix(alb, alb * vec3f(0.72, 0.71, 0.69), saturate(soil) * 0.6);
      alb *= 1.0 - (fract(sd * 7.7) - 0.5) * 0.16 * wk;
      let dirE = sdEdge(uv, ext, ed);
      let along = select(uv.x, uv.y, ed.x < ed.y);
      if (kind == 10u) { //                                                                              
        let p = vec2f(uv.x + uv.y, uv.x - uv.y) / 0.2; let f = fract(p) - 0.5;
        let d = (0.5 - max(abs(f.x), abs(f.y))) * 0.2;
        let cellv = h2(floor(p) + floor(sd * 100.0));
        //                                                                       
        let g = f * 2.0; let g3 = g * g * g; let pp = max(1.0 - g3 * g, vec2f(0.0));
        let pr = pp.x * pp.y; let dome = sqrt(pr) * 0.4 + sqrt(max((1.0 - g.x * g.x) * (1.0 - g.y * g.y), 0.0)) * 0.6;
        let fill = 0.8 + 0.4 * cellv;
        let sl = -(vec2f(g3.x * pp.y, g3.y * pp.x) * 0.8 + vec2f(g.x * (1.0 - g.y * g.y), g.y * (1.0 - g.x * g.x)) * 0.9) / max(dome, 0.45) * 0.5;
        let kq = sdVis(0.05, fp);
        let pil = sl * 0.42 * fill * kq;
        b = b * 0.25;
        alb *= 0.975 + (dome - 0.676) * 0.22 * mix(0.6, 1.0, kq);
        s.ao = 0.93 + (dome - 0.676) * 0.2;
        //                                                                            
        let val = exp(-d / 0.008);
        let grv = ln(d, 0.0018);
        alb *= 1.03 - grv * 0.26 - val * 0.12; s.ao -= grv * 0.15 + val * 0.1;
        let qo = floor(vec2f(sd * 37.0, fract(sd * 9.1) * 4.0));
        let gs = 5.0 * 0.25;
        let qd = (textureSampleGrad(sdT, sm, (p + qo) * 0.25, 7, vec2f(gdx.x + gdx.y, gdx.x - gdx.y) * gs, vec2f(gdy.x + gdy.y, gdy.x - gdy.y) * gs) - 128.0 / 255.0) / 0.16;
        //                                                 
        let sx = (fract(p.x + 0.5) - 0.5) * 0.14142; let sy = (fract(p.y + 0.5) - 0.5) * 0.14142;
        var gq2 = qd.xy * 0.16 + pil; var thr = 0.0; var hole = 0.0;
        if (abs(sx) < 0.006) {
          let st = sdStitch(p.y * 0.14142, sx, 0.005, 0.0007, fp, floor(p.x + 0.5));
          gq2 += vec2f(st.g.y, st.g.x); thr = max(thr, st.cov); hole = max(hole, st.hole);
        }
        if (abs(sy) < 0.006) {
          let st = sdStitch(p.x * 0.14142, sy, 0.005, 0.0007, fp, floor(p.y + 0.5) + 7.0);
          gq2 += vec2f(st.g.x, st.g.y); thr = max(thr, st.cov); hole = max(hole, st.hole);
        }
        fine = fine * 0.15 + vec2f(gq2.x + gq2.y, gq2.x - gq2.y) * 0.7071;
        alb *= 1.0 + clamp(qd.w, -2.5, 2.5) * 0.035;
        alb = mix(alb, sdThread(c0) * 1.25, thr * 0.8 * sdVis(0.004, fp)) * (1.0 - hole * 0.5);
        alb *= 1.0 + (cellv - 0.5) * 0.03;
      } else if (ex > 1.5 && ex < 2.5) { //                                              
        let cc = T(5, q, 1.2); b = b * 0.9 + g2(cc) * 0.35;
        fine = fine * 0.8 + wv.xy * -0.08;
        if (hasE) {
          let cs = select(vec2f(1.0), vec2f(-1.0), uv > ext * 0.5);
          fine += sdCorner(ed - min(0.04, minsz * 0.08), min(0.3, minsz * 0.5), fp, floor(sd * 500.0) + dot(cs, vec2f(1.0, 3.0))) * cs * 0.6;
          fine += sdSpan(uv, ext, fp, floor(sd * 700.0) + floor(ext.x * 97.0)) * 0.4;
        }
      } else if ((ex < 0.5 || ex > 2.5) && hasE) {
        //                         
        let bind = 1.0 - smoothstep(0.016, 0.018 + fp, e);
        alb = mix(alb, c0 * vec3f(0.86, 0.84, 0.8), bind * 0.8);
        b = b * (1.0 - bind * 0.6) + dirE * ln(e - 0.019, 0.003) * 0.6;
        let pk = (1.0 - smoothstep(0.02, 0.09, e)) * (1.0 - bind);
        let tang = vec2f(dirE.y, dirE.x);
        b += abs(tang) * sin(along * 160.0 + mid.z * 12.0) * pk * 0.12 * fade(0.03);
        s.ao -= ln(e - 0.019, 0.003) * 0.3;
        fine *= 1.0 - bind * 0.8;
        let cs = select(vec2f(1.0), vec2f(-1.0), uv > ext * 0.5);
        fine += sdCorner(ed - min(0.04, minsz * 0.08), min(0.3, minsz * 0.5), fp, floor(sd * 500.0) + dot(cs, vec2f(1.0, 3.0))) * cs * 0.7 * (1.0 - bind);
        fine += sdSpan(uv, ext, fp, floor(sd * 700.0) + floor(ext.x * 97.0)) * 0.48 * (1.0 - bind);
        //                                                                                       
        let rb = sdD(5, q, 0.85);
        let hp = (uv / ext - vec2f(0.5, 0.7)) * vec2f(3.0, 4.0);
        let grip = exp(-dot(hp, hp));
        let lowc = 1.0 - smoothstep(0.03, 0.2, length(ed));
        let hz = saturate(0.4 + grip + lowc + aux * 2.5) * saturate(wear * 2.5) * (0.7 + 0.3 * wk) * (1.0 - bind);
        let mark = clamp(rb.w, -1.0, 2.5) * 1.2;
        let lum = dot(c0, vec3f(0.3, 0.6, 0.1));
        //                                            
        let tint = select(vec3f(-0.06, -0.063, -0.068), vec3f(0.18), lum < 0.2);
        alb *= 1.0 + tint * mark * hz;
        fine += rb.xy * 0.04 * hz;
        rgh += mark * 0.03 * hz;
        if (e < 0.1) {
          let es = sd + select(0.0, 0.5, ed.x < ed.y) + dot(dirE, vec2f(0.13, 0.29));
          let pu = sdPucker(along, e - 0.018, 0.04, 0.08, fp, es) * smoothstep(0.35, 0.6, mid.z + 0.05);
          var g = vec2f(pu.x * 0.6, 0.0);
          if (e < 0.03) {
            let s1 = sdStitch(along, e - 0.011, 0.005, 0.0007, fp, es);
            let s2 = sdStitch(along + 0.002, e - 0.0055, 0.005, 0.0006, fp, es + 1.0);
            g += s1.g + s2.g * 0.8;
            //                               
            let lip = (e - 0.0165) / max(0.0022, fp);
            g.y -= exp(-lip * lip) * 0.6 * min(1.0, 0.004 / max(fp, 1e-5));
            let thr = max(s1.cov, s2.cov * 0.8);
            alb *= 1.0 - ln(e - 0.011, 0.0008) * 0.27 * (1.0 - sdVis(0.003, fp)) - (s1.groove + s2.groove) * 0.08;
            alb = mix(alb, sdThread(c0), thr * 0.8) * (1.0 - max(s1.hole, s2.hole) * 0.5);
            if (bind > 0.0) { let tp = sdD(2, vec2f(along, e), 0.1); g += tp.xy * 0.1 * bind; alb *= 1.0 + tp.z * 0.06 * bind; }
          }
          fine += sdMap(g, dirE);
        }
      }
      if (kind == 2u && ex > 0.5 && ex < 1.5 && hasE) { //                                                                                   
        let cs = select(vec2f(1.0), vec2f(-1.0), uv > ext * 0.5);
        fine = fine * 0.35 + sdCorner(ed, min(0.3, minsz * 0.6), fp, floor(sd * 500.0) + dot(cs, vec2f(1.0, 3.0))) * cs * 0.5;
        if (e < 0.03) {
          let st = sdStitch(along, e - 0.012, 0.005, 0.0007, fp, sd);
          fine += sdMap(st.g, dirE);
          alb = mix(alb * (1.0 - ln(e - 0.012, 0.0012) * 0.15), sdThread(c0), st.cov * 0.7);
        }
      }
      if (kind == 2u && ex > 2.5 && ex < 3.5) { //                                  
        let gp = (fract(uv / 0.008 + 0.5) - 0.5) * 0.008; let k = sdVis(0.005, fp);
        let rx = sdBox(gp.x, 0.0006, fp); let ry = sdBox(gp.y, 0.0006, fp);
        fine += -clamp(gp / 0.0007, vec2f(-1.0), vec2f(1.0)) * vec2f(rx, ry) * 0.5 * k;
        alb *= 1.0 + (max(rx, ry) - 0.28) * 0.16 * k;
      }
      if (kind == 2u && ex > 3.5 && ex < 4.5) { //                  
        let cx = (fract(uv.x / 0.1 + 0.5) - 0.5) * 0.1; let ch = fract(uv.x / 0.1);
        let kc = sdVis(0.05, fp);
        fine.x += cos(ch * 3.14159) * 0.5 * kc;
        alb *= 1.0 + (sqrt(max(sin(ch * 3.14159), 0.0)) - 0.763) * 0.2 * kc;
        if (abs(cx) < 0.03) {
          let st = sdStitch(uv.y, cx, 0.005, 0.0006, fp, floor(uv.x / 0.1 + 0.5));
          let pu = sdPucker(uv.y, abs(cx), 0.018, 0.03, fp, floor(uv.x / 0.1 + 0.5));
          fine += vec2f(st.g.y, st.g.x + pu.x * 0.35);
          alb = mix(alb * (1.0 - st.groove * 0.12 - st.hole * 0.5), sdThread(c0), st.cov * 0.8);
        }
      }
      if (kind == 2u && ex > 4.5) { fine *= 0.6; } //                        
      //                                         
      fine *= 1.0 + aux * 0.5;
      alb *= sdFill(fine, select(1.0, 0.7, kind == 10u));
      s.bump = b + fine + yarn; s.alb = alb * (1.0 - aux * 0.3); s.ao *= (1.0 - aux * 0.4) * ao;
      s.rough = rgh; s.sheen = select(0.6, 0.2, ex > 1.5 && ex < 2.5) * (1.0 + wv.w * 0.1);
    }
    case 3u: { //        
      let w = select(0.04, ext.y, hasE); let v = uv.y / w;
      let wb = sdD(2, vec2f(uv.x + off.x, uv.y), 0.065); let wb2 = sdD(2, vec2f(uv.x + off.x, uv.y + off.y), 0.15);
      let rb = sdD(5, q, 0.4);
      var alb = c0 * (0.9 + 0.15 * mid.y) * 0.974;
      alb *= 1.0 + wb.z * 0.09 + wb.w * 0.04 + wb2.w * 0.04 + wb2.z * 0.05 + clamp(rb.z, -1.0, 3.0) * 0.03;
      let edge = 1.0 - smoothstep(0.0, 0.12, min(v, 1.0 - v));
      alb *= 1.0 - edge * 0.25;
      var b = vec2f(0.0, (v - 0.5) * 0.5 * edge) + wb.xy * 0.18 + wb2.xy * 0.05;
      if (hasE && w > 0.012) {
        //                                   
        let vc = clamp(v, 0.0, 1.0) * 2.0 - 1.0;
        b.y -= vc * 0.2;
        alb *= 1.04 - 0.12 * vc * vc;
        //                 
        let nc = max(3.0, round(w / 0.007)); let ph = v * nc * 6.2832; let kc = sdVis(w / nc, max(length(vec2f(gdx.y, gdy.y)), fp));
        b.y += sin(ph) * 0.05 * kc;
        alb *= 1.0 - cos(ph) * 0.02 * kc;
        //                                                                                                              
        let fu = max(length(vec2f(gdx.x, gdy.x)), fp);
        let lv = clamp(log2(fu * 5.0 / 0.004), 0.0, 2.0);
        let l0 = min(floor(lv), 1.0); let lt = smoothstep(0.0, 1.0, lv - l0);
        let p0 = 0.004 * exp2(l0);
        let xr = uv.x + vc * vc * 0.0015;
        let r1 = xr / p0 * 6.2832; let r2 = r1 * 0.5;
        let kr = (1.0 - smoothstep(0.004, 0.009, fu)) * mix(0.6, 0.75, lv * 0.5);
        let rc = mix(vec2f(cos(r1), sin(r1)), vec2f(cos(r2), sin(r2)), lt) * kr;
        b.x += rc.x * 0.26;
        alb *= 1.0 + rc.y * 0.11;
        //                                               
        let tr = ln(abs(vc) * w * 0.5 - w * 0.34, 0.0016);
        alb *= 1.0 + 0.18 * min(0.0064 / w, 0.5) - tr * 0.18;
        //                                         
        let seg = floor(uv.x / 0.25); let sr = h1(seg + floor(sd * 300.0));
        let sf = fract(uv.x / 0.25); let env = sin(sf * 3.14159) * step(0.6, sr) * sdVis(0.04, fp);
        b.x += sin(uv.x / 0.05 * 6.2832 + v * 1.5) * 0.2 * env;
      }
      let dirt = smoothstep(0.45, 0.75, mid.w * 0.6 + mac.w * 0.4) * (wear + 0.5 * wk); alb = mix(alb, alb * grimeC, saturate(dirt) * 0.7);
      var rgh = r0 + wb.z * 0.04;
      let isZip = ex > 0.5 && ex < 1.5;
      if (isZip && hasE) { //            
        let dz = uv.y - w * 0.5; let zw = min(0.0035, w * 0.2); let pitch = 0.0032;
        let band_ = sdBox(dz, zw, fp); let k = sdVis(pitch, fp);
        let ph = fract(uv.x / pitch + select(0.0, 0.5, dz > 0.0)) - 0.5;
        let tooth = (1.0 - smoothstep(0.25, 0.45, abs(ph))) * (1.0 - smoothstep(zw * 0.7, zw, abs(dz)));
        let tz = mix(0.6, tooth, k);
        let zc = mix(c0, vec3f(0.4), 0.5);
        alb = mix(alb, zc * (0.45 + 0.95 * tz), band_);
        b = mix(b, vec2f(-ph * 2.0, -dz / zw * 0.6) * k, band_);
        rgh = mix(rgh, 0.45, band_);
        let st = sdStitch(uv.x, abs(dz) - (zw + w * 0.5) * 0.5, 0.004, 0.0005, fp, sd);
        alb = mix(alb, sdThread(c0), st.cov * 0.7); b += vec2f(st.g.x, st.g.y * sign(dz));
      } else if (hasE && w > 0.012) {
        let ev = min(uv.y, w - uv.y); let sg = sign(v - 0.5);
        if (ex > 1.5 && ex < 2.5) {
          let st = sdStitch(uv.x, ev - min(0.005, w * 0.15), 0.005, 0.0009, fp, sd);
          alb = mix(alb * (1.0 - st.hole * 0.5 - st.groove * 0.2), sdThreadW(c0), st.cov * 0.9); b += vec2f(st.g.x, -st.g.y * sg);
        }
        //                                
        let sv = ev / max(0.0015, fp); b.y += sg * -exp(-sv * sv) * 0.4 * sdVis(0.004, fp);
        if (ex > 2.5) {
          //                                                                                           
          let ex_ = min(uv.x, ext.x - uv.x);
          let hs = vec2f(min(w * 0.4, ext.x * 0.5 - 0.005), w * 0.5 - 0.005);
          let ctr = select(hs.x + 0.006, ext.x * 0.5, ext.x < w * 1.8);
          if (ex_ < ctr + hs.x + 0.005) {
            let bt = sdBartack(vec2f(ex_ - ctr, uv.y - w * 0.5), hs, fp, sd);
            alb = mix(alb, sdThreadW(c0), bt * 0.95); b = mix(b, vec2f(0.3, 0.3), bt);
          }
          { let gx = (uv.x / ext.x - 0.5) * 4.0; let gm = exp(-gx * gx); alb *= 1.04 - gm * (0.12 + 0.04 * clamp(rb.w, -1.0, 3.0)) * wk; }
        }
      }
      alb *= sdFill(b, 0.8);
      s.alb = alb; s.bump = b; s.rough = rgh; s.sheen = 0.5;
    }
    case 21u: { //              
      let n = T(0, q, 30.0); let fz = sdD(6, q, 0.04); let fz2 = sdD(6, q + 0.3, 0.1);
      var alb = c0 * (0.8 + 0.4 * n.z) * (1.0 + fz.z * 0.1 + fz2.w * 0.05);
      var b = (n.yz - 0.5) * 0.8 + fz.xy * 0.25 + fz2.xy * 0.08;
      var rgh = 0.95;
      if (ex > 0.5) { //                               
        let hp = uv / vec2f(0.0012, 0.001); let hf = fract(hp) - 0.5; let k = sdVis(0.0015, fp);
        let hk = 1.0 - smoothstep(0.15, 0.4, length(hf));
        alb = c0 * (0.9 + 0.2 * n.z) * (1.0 + (hk - 0.3) * 0.4 * k + fz2.w * 0.04);
        b = -hf * hk * 1.5 * k + fz2.xy * 0.05; rgh = r0;
      }
      if (hasE && minsz > 0.015 && e < 0.008) {
        let dirE = sdEdge(uv, ext, ed); let along = select(uv.x, uv.y, ed.x < ed.y);
        let st = sdStitch(along, e - 0.003, 0.004, 0.0006, fp, sd);
        alb = mix(alb * (1.0 - st.groove * 0.15), sdThread(c0), st.cov * 0.5);
        b += sdMap(st.g, dirE);
      }
      s.alb = alb; s.bump = b; s.rough = rgh; s.sheen = 0.4;
    }
    case 4u: { //                            
      let f = T(3, q, 5.0); let wr = T(4, q, 2.0);
      var alb = c0 * (0.9 + 0.2 * mid.y);
      var r = r0 + (mid.y - 0.5) * 0.15 + (mac.x - 0.5) * 0.1;
      let dust = smoothstep(0.5, 0.8, wr.z) * wear;
      alb = mix(alb, vec3f(0.2, 0.19, 0.18), dust * (0.12 + 0.15 * wk)); r += dust * 0.15 + wr.y * 0.1;
      alb = mix(alb, alb * grimeC, smoothstep(0.5, 0.75, mac.w) * 0.5 * wk * step(0.2, c0.x));
      let rb = sdD(5, q, 0.35);
      s.bump = (vec2f(f.w, mid.z) - 0.5) * 0.06;
      if (ex > 2.5) { //                                                                      
        let ex1 = sdD2(2, q, vec2f(1.0, 0.04));
        let circ = select(0.05, ext.y, hasE);
        let lay = sin((uv.x / 0.12 + uv.y / circ * 2.0) * 6.283) * sdVis(0.02, fp);
        s.bump = vec2f(cos((uv.x / 0.12 + uv.y / circ * 2.0) * 6.283) * 0.04 * sdVis(0.02, fp), ex1.y * 0.03);
        alb *= 1.0 + lay * 0.03 + ex1.w * 0.03;
        r += rb.z * 0.04 + ex1.z * 0.02;
        if (hasE && circ > 0.04) {
          let seg = floor(uv.x / 0.25); let lx = fract(uv.x / 0.25) * 0.25;
          let ly = uv.y - circ * 0.3;
          if (lx < 0.09 && abs(ly) < 0.002 && h1(seg + sd * 50.0) < 0.8) {
            let ci = floor(lx / 0.003); let cf = vec2f(fract(lx / 0.003), ly / 0.003 + 0.5);
            let word = step(0.2, h1(floor(ci / 5.0) + seg * 13.0 + sd * 9.0));
            let gl = step(0.45, h2(vec2f(ci * 4.0 + floor(cf.x * 4.0), floor(cf.y * 5.0) + seg))) * step(cf.x, 0.75) * step(abs(ly), 0.0015);
            let ink = mix(0.3 * sdBox(ly, 0.0015, fp), gl, sdVis(0.0015, fp)) * word;
            let l = dot(c0, vec3f(0.33));
            alb = mix(alb, select(c0 * 0.45, vec3f(0.3), l < 0.1), ink * 0.7);
          }
        }
      } else if (ex > 1.5) { //                  
        let ph = uv.x / 0.005 * 6.283; let k = sdVis(0.005, fp); let sp = sdD(4, q, 0.05);
        s.bump = vec2f(cos(ph) * 0.6 * k, 0.0) + sp.xy * 0.08;
        alb *= 1.0 + sin(ph) * 0.2 * k; r += sp.z * 0.04;
      } else if (ex > 0.5) { //               
        let n = T(0, q, 25.0); let fz = sdD(6, q, 0.075);
        s.bump = (n.yz - 0.5) * 1.2 + fz.xy * 0.3; alb *= (0.8 + 0.4 * n.z) * (1.0 + fz.z * 0.12);
      } else { //                                          
        let sp = sdD(4, q, 0.06);
        s.bump += sp.xy * 0.07 + rb.xy * 0.03;
        alb *= 1.0 + sp.z * 0.06 + sp.w * 0.04 + rb.z * 0.04;
        r += sp.z * 0.04 - rb.z * 0.04;
      }
      s.alb = alb; s.rough = r;
    }
    case 18u: { //                                     
      let u_ = uv.x / 0.025;
      let ph = u_ * 6.283; let k = fade(0.02);
      let h = sin(ph) * 0.5 + 0.5;
      let cr = sdD2(0, q, vec2f(0.25, 0.5)); let wv = sdD(1, q, 0.1); let rb = sdD(5, q, 0.7);
      //                                                                           
      let dw = (fract(u_ + 0.25) - 0.5) * 0.025; //               
      let kw = sdVis(0.006, fp);
      let wire = exp(-dw * dw / 2.5e-6) * kw;
      let pu = sdPucker(uv.y, abs(dw) - 0.001, 0.016, 0.0125, fp, floor(u_ + 0.25) + sign(dw));
      //                                                              
      let bunch = sin(uv.x * 9.0 + sd * 20.0) * sin(uv.x * 3.7 + sd * 7.0);
      s.bump = vec2f(cos(ph) * (0.75 + 0.25 * bunch) * k - dw / 0.0016 * wire * 0.8, pu.x * 0.5) + g2(T(2, q, 2.0)) * 0.2 + cr.xy * 0.1 + wv.xy * 0.08;
      s.alb = c0 * mix(0.85, 0.85 + (h - 0.5) * (0.46 + 0.12 * bunch), k) * (0.9 + 0.2 * mac.y) * (1.0 + clamp(cr.z, -2.5, 2.5) * 0.05 + wv.z * 0.06 + clamp(rb.w, -1.0, 3.0) * 0.04 + (wire - 0.11 * kw) * 0.4 + (pu.y - 0.05 * sdVis(0.011, fp)) * 0.3);
      s.ao = mix(1.0, 0.7 + 0.3 * h, k);
      s.rough = r0 + (mid.y - 0.5) * 0.2 + wv.z * 0.04 - wire * 0.1;
    }
    case 22u: { //      
      let circ = select(0.096, ext.y, hasE);
      if (ex > 1.5) { //                  
        let nw = max(5.0, round(circ / 0.005)); let vv = uv.y / circ * nw + sin(uv.x * 8.0 + sd * 6.0) * 0.5;
        let wi = floor(vv); let wf = fract(vv) - 0.5; let kw = sdVis(circ / nw, fp);
        let wr_ = h1(wi - nw * floor(wi / nw) + floor(sd * 100.0));
        let prof = sqrt(max(1.0 - wf * wf * 4.0, 0.0));
        var alb = c0 * mix(0.85, (0.5 + 0.45 * prof) * (0.85 + 0.3 * wr_), kw);
        var b = vec2f(0.0, -wf * 1.4 * kw);
        let pitch = clamp(circ * 0.6, 0.03, 0.08); let tf = (fract(uv.x / pitch + sd) - 0.5) * pitch;
        let tie = sdBox(tf, 0.0022, fp);
        alb = mix(alb * (1.0 - exp(-tf * tf / 1e-4) * 0.1), mix(vec3f(0.5, 0.45, 0.36), c0 * 0.6, 0.3), tie);
        s.alb = alb; s.bump = mix(b, vec2f(-tf / 0.002 * 0.5, 0.0), tie); s.rough = mix(r0, 0.8, tie); s.ao = 1.0 - (1.0 - prof) * 0.3 * kw;
        break;
      }
      //                                                                                 
      let want = select(0.096, 0.048, ex > 0.5);
      let tile = select(want, circ / max(1.0, round(circ / want)), hasE);
      let br = sdD(3, uv + vec2f(off.x, 0.0), tile);
      let rb = sdD(5, q, 0.4);
      let metal_ = m0 > 0.5;
      s.alb = c0 * 0.85 * (1.0 + br.z * select(0.16, 0.2, metal_) + br.w * 0.05 + rb.w * 0.03);
      s.bump = br.xy * select(0.22, 0.18, metal_);
      s.rough = r0 - br.z * 0.04 + rb.z * 0.03;
      s.ao = 1.0 - saturate(-br.z) * 0.12;
      if (!metal_) { s.sheen = 0.3; }
    }
`);
