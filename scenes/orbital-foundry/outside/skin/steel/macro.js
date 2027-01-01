export const macroOf = (cfg) => {
  const v = cfg?.macro === undefined ? 1 : +cfg.macro;
  return Number.isFinite(v) ? Math.min(2, Math.max(0, v)) : 1;
};
export const WL = 1.024,
  WW = 0.064,
  NW = 3;
export const GT = [1.024, 0.512];
export const TEXEL = 0.000125;

const VAR = [
  [0.0059, 270],
  [0.0069, 230],
  [0.0052, 300],
];
const LIB = /* wgsl */ `
fn hm_steel_h(x: u32) -> u32 { let s = x * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn hm_steel_r(i: i32, j: i32, s: u32) -> f32 { return f32(hm_steel_h((bitcast<u32>(i) * 1597334677u) ^ hm_steel_h((bitcast<u32>(j) * 3812015801u) ^ (s * 2654435761u))) >> 8u) / 16777216.0; }
fn hm_steel_r4(i: i32, j: i32, s: u32) -> vec4f { let h = hm_steel_h((bitcast<u32>(i) * 1597334677u) ^ hm_steel_h((bitcast<u32>(j) * 3812015801u) ^ (s * 2654435761u))); let g = hm_steel_h(h);
  return vec4f(vec4u(h & 65535u, h >> 16u, g & 65535u, g >> 16u)) / 65536.0; }
fn hm_steel_w(i: i32, n: i32) -> i32 { return ((i % n) + n) % n; }
fn hm_steel_ss(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn hm_steel_fade(size: f32, tx: f32) -> f32 { return 1.0 - hm_steel_ss(0.25, 0.6, tx / size); }
fn hm_steel_n1(x: f32, n: i32, s: u32) -> f32 { let i = floor(x); let t = x - i; let k = i32(i);
  return mix(hm_steel_r(hm_steel_w(k, n), 0, s), hm_steel_r(hm_steel_w(k + 1, n), 0, s), t * t * (3.0 - 2.0 * t)); }
fn hm_steel_n2(p: vec2f, n: vec2i, s: u32) -> f32 { let i = floor(p); var t = p - i; t = t * t * (3.0 - 2.0 * t); let k = vec2i(i);
  let a = hm_steel_w(k.x, n.x); let b = hm_steel_w(k.x + 1, n.x); let c = hm_steel_w(k.y, n.y); let d = hm_steel_w(k.y + 1, n.y);
  return mix(mix(hm_steel_r(a, c, s), hm_steel_r(b, c, s), t.x), mix(hm_steel_r(a, d, s), hm_steel_r(b, d, s), t.x), t.y); }
//                                                           
fn hm_steel_g(x: f32) -> f32 { return exp(-x * x); }
fn hm_steel_ln(d: f32, w: f32, tx: f32) -> f32 { let e = max(w, tx * 0.6); return (1.0 - hm_steel_ss(e - tx * 0.5, e + tx * 0.5, abs(d))) * (w / e); }
`;

const WELD = /* wgsl */ `
const hm_steel_WL = ${WL};
const hm_steel_WW = ${WW};
//                                                                                  
fn hm_steel_cell(x: f32, n: i32, j: f32, s: u32) -> vec3f {
  var i = floor(x);
  var lo = i + (hm_steel_r(hm_steel_w(i32(i), n), 3, s) - 0.5) * j;
  var hi = i + 1.0 + (hm_steel_r(hm_steel_w(i32(i) + 1, n), 3, s) - 0.5) * j;
  if (x < lo) { hi = lo; i -= 1.0; lo = i + (hm_steel_r(hm_steel_w(i32(i), n), 3, s) - 0.5) * j; }
  else if (x >= hi) { lo = hi; i += 1.0; hi = i + 1.0 + (hm_steel_r(hm_steel_w(i32(i) + 1, n), 3, s) - 0.5) * j; }
  return vec3f(f32(hm_steel_w(i32(i), n)), (x - lo) / (hi - lo), hi - lo);
}
// one bundle of grinding strokes: (tone, mask)
fn hm_steel_grind(o0: vec2f, tilt: f32, hl: f32, wid: f32, bend: f32, tx: f32, k: i32, s: u32) -> vec2f {
  var o = vec2f(o0.x * cos(tilt) - o0.y * sin(tilt), o0.x * sin(tilt) + o0.y * cos(tilt));
  o.y += bend * o.x * o.x;
  let m = hm_steel_ss(hl * 1.2, hl * 0.6, abs(o.x)) * hm_steel_ss(wid * 1.1, wid * 0.6, abs(o.y));
  if (m <= 0.0) { return vec2f(0.0); }
  var g = 0.0;
  //                                                            
  let sp = 0.0016; let c = floor(o.y / sp);
  for (var j = -1; j <= 1; j++) {
    let S = hm_steel_r4(i32(c) + j, k + 40, s);
    let y = (c + f32(j) + S.w) * sp;
    let st = (S.y - 0.5) * hl * 0.8; let sl = hl * (0.3 + 0.6 * S.z);
    let on = hm_steel_ss(sl, sl * 0.5, abs(o.x - st)) * step(0.15, fract(S.w * 7.7));
    let w = 0.0007 + 0.0008 * fract(S.z * 5.3); let e = max(w, tx * 0.7);
    g += select(1.0, -1.0, S.x < 0.5) * (0.1 + 0.12 * fract(S.x * 9.1)) * hm_steel_g((o.y - y) / e) * (w / e) * on;
  }
  //                             
  let f = o.y / 0.0004; let F = hm_steel_r4(i32(floor(f)), k + 80, s);
  let fon = hm_steel_ss(hl * (0.3 + 0.6 * F.z), 0.0, abs(o.x - (F.y - 0.5) * hl)) * step(0.4, F.w);
  g += (F.x - 0.55) * 0.3 * hm_steel_ln((fract(f) - 0.5) * 0.0004, 0.0001, tx) * fon * hm_steel_fade(0.0008, tx);
  return vec2f(g * m, m);
}
fn hm_steel_weld(uv: vec2f, tx: f32, v: u32) -> vec4f {
  var hw0 = ${VAR[0][0]}; var nr = ${VAR[0][1]}.0;
  if (v == 1u) { hw0 = ${VAR[1][0]}; nr = ${VAR[1][1]}.0; }
  if (v == 2u) { hw0 = ${VAR[2][0]}; nr = ${VAR[2][1]}.0; }
  let s = v * 37u + 11u;
  let t = fract(uv.x / hm_steel_WL);
  let a = t * hm_steel_WL;
  let n1 = hm_steel_n1(t * 4.0, 4, s); let n2 = hm_steel_n1(t * 24.0, 24, s + 1u); let n3 = hm_steel_n1(t * 90.0, 90, s + 2u);
  let d = uv.y - (n1 - 0.5) * 0.0009 - (n2 - 0.5) * 0.0004;

  //                                             
  let ta = (0.15 + 0.2 * hm_steel_r(1, 0, s)) * hm_steel_WL;
  var dt = a - ta; dt -= round(dt / hm_steel_WL) * hm_steel_WL;
  let tie = hm_steel_g(dt / 0.012);
  let ga = (0.62 + 0.16 * hm_steel_r(2, 0, s)) * hm_steel_WL;
  var dg = a - ga; dg -= round(dg / hm_steel_WL) * hm_steel_WL;
  let gl = 0.1 + 0.05 * hm_steel_r(3, 0, s);
  let gside = select(-1.0, 1.0, (v & 1u) == 0u);

  //                                                                               
  var G2 = vec2f(0.0);
  if (abs(dg) < gl + 0.06) {
    let A0 = gside * (0.14 + 0.18 * hm_steel_r(4, 0, s)); let bend = (hm_steel_r(5, 0, s) - 0.5) * 5.0;
    let nb = 7; let gap = 2.0 * gl / f32(nb);
    let ci = i32(floor((dg + gl) / gap));
    for (var i = ci - 1; i <= ci + 1; i++) {
      if (i < 0 || i >= nb) { continue; }
      let G = hm_steel_r4(i, 17, s);
      let c = vec2f((f32(i) + 0.5) * gap - gl, (G.y - 0.5) * 0.008);
      let r = hm_steel_grind(vec2f(dg, d) - c, A0 + (G.x - 0.5) * 0.12, 0.024 + 0.01 * G.z, 0.014 + 0.005 * G.w, bend, tx, i, s);
      G2 = vec2f(G2.x + r.x, max(G2.y, r.y));
    }
    G2.x = clamp(G2.x, -0.24, 0.24);
  }
  let keep = 1.0 - 0.4 * G2.y;

  let hw = hw0 * (0.93 + 0.14 * n2) * (1.0 + 0.15 * tie);
  let sideN = mix(hm_steel_n1(t * 60.0, 60, s + 5u), hm_steel_n1(t * 60.0, 60, s + 6u), hm_steel_ss(-0.6, 0.6, d / hw));
  let e = abs(d) / (hw * (0.95 + 0.1 * sideN)); let eq = min(e, 1.0);
  let bow = sqrt(1.0 - eq * eq * 0.97);

  //                                                        
  let pitch = hm_steel_WL / nr;
  let inTie = hm_steel_ss(-0.006, 0.0, dt) * hm_steel_ss(0.035, 0.01, dt);
  let ph = a / pitch + 1.9 * bow * (0.9 + 0.2 * n3) + 2.0 * (n2 - 0.5) + inTie;
  let C = hm_steel_cell(ph, i32(nr), 0.7, s + 7u);
  let R = hm_steel_r4(i32(C.x), 5, s);
  let fr = hm_steel_fade(pitch, tx);
  let grp = 0.6 + 0.85 * hm_steel_n1(t * 40.0, 40, s + 3u);
  let amp = (0.35 + 1.4 * R.x * R.x + 0.25) * grp * keep * (1.0 + 0.3 * inTie);
  let rise = 0.18 + 0.2 * R.y;
  let q = C.y;
  let rip = select(1.0 - hm_steel_ss(rise, 1.0, q), hm_steel_ss(0.0, rise, q), q < rise) - 0.5;
  let drip = select(-6.0 * (q - rise) * (1.0 - q) / pow(1.0 - rise, 3.0), 6.0 * q * (rise - q) / (rise * rise * rise), q < rise) / C.z;

  //                                                                           
  let nf = 3.0 + floor(R.z * 3.0);
  let pf = pitch * C.z / nf;
  let ff = hm_steel_fade(pf, tx);
  var fine = 0.0; var dfine = 0.0;
  if (ff > 0.0 && e < 1.2) {
    let F = hm_steel_cell(q * nf + 0.5 * sin(d / hw * 2.5 + R.w * 6.0), 64, 0.85, s + u32(C.x) * 3u + 200u);
    let Q = hm_steel_r4(i32(F.x), i32(C.x) + 100, s);
    //                                                
    let part = hm_steel_ss(0.9, 0.2, abs(d / hw - (Q.y * 1.6 - 0.8)) / (0.6 + Q.z));
    let k = (0.3 + 1.4 * Q.x) * ff * (0.25 + 1.1 * part);
    let cw = clamp(tx / pf, 0.16, 0.5);
    let cr = 1.0 - hm_steel_ss(0.0, cw, min(F.y, 1.0 - F.y));
    let tr = hm_steel_g((F.y - 0.5) / max(0.15, cw * 0.6)) - max(0.15, cw * 0.6) * 1.77;
    fine = ((F.y - 0.5) * 0.6 + (cr - cw) * 1.1 - tr * 0.6) * k;
    dfine = (cr - cw) * k;
  }

  //                                      
  let scal = (sin(q * 3.1416) - 0.637) * (0.06 + 0.08 * R.w) * fr * keep;
  let ee = e - scal;
  let ew = max(0.0005, tx) / hw;
  let cov = 1.0 - hm_steel_ss(1.0 - ew, 1.0 + ew, ee);
  let body = cov * (1.0 - 0.3 * eq * eq);

  var tone = -0.1 * (0.9 + 0.2 * n1) * cov - 0.04 * tie * cov;
  tone += rip * mix(0.32, 0.2, ff) * amp * fr * cov;
  tone += fine * 0.24 * body * keep;
  var sa = clamp(drip * mix(0.04, 0.022, ff) * amp * fr, -0.4, 0.4) * body + dfine * 0.16 * body * keep;
  var sc = -clamp(d / hw, -1.0, 1.0) * 0.22 * cov * keep;

  //    
  let od = (e - scal * 0.5 - 1.0) * hw;
  let tw = max(0.0011, tx * 0.7);
  let toe = hm_steel_g((od - 0.0006) / tw) * (0.0011 / tw);
  tone -= 0.14 * toe * keep;

  //                                                                   
  let reach = (0.007 + 0.004 * n2 + 0.003 * hm_steel_g((dt - 0.05) / 0.04));
  let hx = max((e - 1.0) * hw, 0.0) / reach;
  let ox = (0.6 + 0.6 * hm_steel_ss(0.3, 0.75, 0.4 * n1 + 0.6 * n2) + 0.4 * hm_steel_g(dt / 0.03));
  let hb = (1.0 - hm_steel_ss(0.0, 1.15, hx)) * (1.0 - cov) * min(ox, 1.2) * keep;
  let soot = hm_steel_g((hx - 0.6) / 0.25) * (1.0 - cov) * keep * (0.6 + 0.6 * n2);
  tone -= 0.13 * hb + 0.1 * soot;

  //                                    
  let spc = 0.0128; let si = floor(a / spc);
  if (tx < 0.002 && e > 1.0) {
    let P = hm_steel_r4(hm_steel_w(i32(si), 80), 21, s);
    let rad = 0.0005 + 0.0008 * P.z * P.z;
    let o = vec2f(a - (si + 0.2 + 0.6 * P.x) * spc, d - select(-1.0, 1.0, P.y > 0.5) * (hw0 + 0.0015 + 0.01 * fract(P.y * 2.0)));
    let rr = max(rad, tx);
    let m = (1.0 - hm_steel_ss(rr - tx * 0.5, rr + tx * 0.5, length(o))) * (rad * rad) / (rr * rr) * keep * (1.0 - cov) * step(P.w, 0.45);
    tone += m * (-0.2 + 0.4 * clamp(o.y / rr, -1.0, 1.0));
    sc += m * o.y / rr * 0.3;
  }

  tone += G2.x + 0.04 * G2.y;
  sc += G2.x * 0.4;
  let edge = 1.0 - hm_steel_ss(hm_steel_WW * 0.38, hm_steel_WW * 0.47, abs(uv.y));
  return vec4f(sa, sc, tone, max(cov * (0.4 + 0.6 * keep), G2.y * 0.6) + hb * 0.3) * edge;
}
fn hm_steel_wpack(w: vec4f) -> vec4f { return vec4f(saturate(w.xy / 0.4 * 0.5 + 0.5), saturate(w.z / 0.8 * 0.5 + 0.5), saturate(w.w)); }
`;

const GRAIN = /* wgsl */ `
const hm_steel_GT = vec2f(${GT[0]}, ${GT[1]});
const hm_steel_FT = vec2f(0.512, 0.128);
//                                                                             
fn hm_steel_strokes(uv: vec2f, tile: vec2f, n: vec2i, w: f32, dens: f32, tx: f32, s: u32) -> f32 {
  let cs = tile / vec2f(n);
  let p = uv / cs; let ci = vec2i(floor(p));
  var acc = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = ci + vec2i(i, j); let k = vec2i(hm_steel_w(c.x, n.x), hm_steel_w(c.y, n.y));
    let h = hm_steel_h((bitcast<u32>(k.x) * 1597334677u) ^ (bitcast<u32>(k.y) * 3812015801u) ^ (s * 2654435761u));
    let R = vec4f(f32(h & 255u), f32((h >> 8u) & 255u), f32((h >> 16u) & 255u), f32(h >> 24u)) / 255.0;
    if (R.w > dens) { continue; }
    let o = (p - vec2f(c) - R.xy) * cs;
    let len = cs.x * (0.35 + 0.6 * R.z);
    let along = 1.0 - hm_steel_ss(len * 0.3, len, abs(o.x));
    let ww = w * (0.6 + 0.8 * fract(R.w * 7.13));
    let e = max(ww, tx * 0.6);
    let sg = fract(R.z * 13.7 + R.x * 3.1) * 2.0 - 1.0;
    acc += sg * along * exp(-o.y * o.y / (e * e)) * (ww / e);
  } }
  return acc;
}
fn hm_steel_gmid(uv: vec2f, tx: f32) -> vec4f {
  let T = hm_steel_GT; let q = uv / T;
  //                                                 
  let band = hm_steel_n2(q * vec2f(2.0, 24.0), vec2i(2, 24), 71u) - 0.5;
  let zone = hm_steel_ss(0.35, 0.7, hm_steel_n2(q * vec2f(3.0, 8.0), vec2i(3, 8), 72u));
  let tr = hm_steel_strokes(uv, T, vec2i(3, 64), 0.003, 0.95, tx, 73u);
  let tr4 = hm_steel_strokes(uv, T, vec2i(6, 256), 0.0009, 0.9, tx, 77u);
  let tr2 = hm_steel_strokes(uv, T, vec2i(10, 128), 0.0016, 0.8, tx, 74u);
  //                                          
  let tr3 = hm_steel_strokes(uv, T, vec2i(24, 48), 0.004, 0.6, tx, 75u) * (0.3 + 0.7 * zone);
  //                                                                            
  let hn = vec2i(8, 6); let hp = q * vec2f(hn); let hc = vec2i(floor(hp)); let hf = hp - floor(hp);
  let Hh = hm_steel_r4(hm_steel_w(hc.x, hn.x), hm_steel_w(hc.y, hn.y), 76u);
  let ho = (hf - 0.35 - 0.3 * Hh.yz) * T / vec2f(hn);
  let hr = vec2f(0.02 + 0.02 * Hh.w, 0.008 + 0.008 * Hh.y);
  let win = hm_steel_ss(0.0, 0.2, min(min(hf.x, 1.0 - hf.x), min(hf.y, 1.0 - hf.y)));
  let smudge = step(0.6, Hh.x) * exp(-dot(ho / hr, ho / hr)) * win * select(-1.0, 1.0, fract(Hh.x * 7.3) > 0.5);
  //                           
  let tr5 = hm_steel_strokes(uv, T, vec2i(4, 32), 0.006, 0.8, tx, 78u);
  let tone = band * 0.45 + tr * 0.6 * (0.6 + 0.7 * zone) + tr5 * 0.45 + tr2 * 0.4 + tr4 * 0.3 + tr3 * 0.8 + smudge * (0.5 + 0.6 * tr2) + 0.03;
  return vec4f(0.0, (tr + tr2) * 0.3, tone, -(tr * 0.6 + tr2 * 0.4 + band * 0.45) - smudge * 0.6 - 0.036);
}
fn hm_steel_gfine(uv: vec2f, tx: f32) -> vec4f {
  let T = hm_steel_FT; let q = uv / T;
  let zone = 0.5 + hm_steel_n2(q * vec2f(4.0, 6.0), vec2i(4, 6), 81u);
  let a = hm_steel_strokes(uv, T, vec2i(12, 128), 0.00045, 0.95, tx, 82u);
  let b = hm_steel_strokes(uv, T, vec2i(32, 256), 0.00022, 0.95, tx, 83u);
  let c = hm_steel_strokes(uv, T, vec2i(6, 48), 0.0011, 0.7, tx, 84u);
  let tone = (a * 0.4 + b * 0.35 + c * 0.3) * zone * 1.5 + 0.008;
  return vec4f(0.0, (a + b) * 0.4, tone, a * 0.4 + c * 0.3);
}
fn hm_steel_grain(uv: vec2f, tx: f32) -> vec4f { var g = hm_steel_gmid(uv, tx); let k = 1.0 - hm_steel_ss(0.0006, 0.0012, tx); if (k > 0.0) { g += hm_steel_gfine(uv, tx) * k; } return g; }
//                                                                 
fn hm_steel_gpack(g: vec4f) -> vec4f { return saturate(vec4f(g.x * 0.05, g.y * 0.05, g.w * 0.25, g.z * 0.5) * 0.5 + 0.5); }
`;

export const DOT = /* wgsl */ `
fn hm_steel_dot(l: vec2f, r: f32, len: f32, tx: f32, seed: f32, fin: f32, lg: f32) -> vec4f {
  let v1 = fract(seed * 7.31); let v2 = fract(seed * 3.77 + 0.3); let v3 = fract(seed * 13.1 + 0.6);
  let dir = vec2f(cos(seed * 40.0), sin(seed * 40.0));
  //                                                                  
  let ov = l / vec2f(r, r + len);
  let el = vec2f(l.x, l.y - clamp(l.y, -len, len)) / r;
  let q = mix(ov, el, lg);
  let ang = atan2(q.y, q.x);
  let dist = length(q);
  //                                                                                     
  let wob = (0.1 * dot(q / max(dist, 1e-3), dir) * v1 + sin(ang * 2.0 + seed * 6.3) * (0.05 + 0.06 * v2) + sin(ang * 3.0 + seed * 17.0) * (0.03 + 0.04 * v3)
    + sin(ang * 7.0 + seed * 41.0) * 0.022) * (1.0 - lg * 0.8);
  let e = dist / (0.95 + 0.08 * v2 + wob);
  let px = max(tx / r, 0.015);
  let soft = 0.04 + 0.06 * v3;
  let cov = 1.0 - smoothstep(1.0 - soft - px, 1.0 + soft * 0.6 + px, e);
  //                                                                                            
  let core = ov - dir * (0.45 + 0.35 * v1);
  let rc = length(core);
  let pitch = 0.0024 + 0.001 * v2;
  let vis = 1.0 - smoothstep(0.3, 0.7, tx / pitch);
  let ph = mix(rc * r / pitch + 0.5 * sin(ang * 2.0 + seed * 3.0), (l.y + sqrt(max(1.0 - el.x * el.x, 0.0)) * r * 0.7) / (pitch * 1.3), lg) + seed * 5.0;
  let f = fract(ph + 0.3 * sin(ph * 1.7));
  let sideK = mix(smoothstep(-0.6, 0.6, -dot(core / max(rc, 1e-3), dir)) * (0.7 + 0.5 * v3), 1.0, lg);
  let rip = (f - 0.5) * vis * sideK;
  let lean = dot(ov, dir) * (1.0 - lg);
  let mottle = sin(l.x / r * 3.5 + seed * 20.0) * sin(l.y / r * 3.0 + seed * 31.0);
  let inner = 0.04 + 0.28 * rip + 0.16 * lean * (0.4 + v2) + 0.08 * mottle;
  //          
  let hx = max(e - 1.0, 0.0) / (0.7 + 0.4 * fin);
  let halo = (1.0 - smoothstep(0.0, 1.0, hx)) * (1.0 - cov);
  return vec4f(cov * (1.05 + 0.1 * v1), inner * cov - (0.1 + 0.06 * v3) * halo * halo, 0.0, 0.0);
}
`;
export const CODE = LIB + WELD + GRAIN;

const f5 = (v) => (+v).toFixed(6);
let streamed = null;
export const isStreamed = () => !!streamed;
/*                                                                                                          */
export function register(K, cfg) {
  streamed = null;
  if (
    K?.streamSurface &&
    cfg?.stream !== false &&
    (cfg?.stream === true || +(globalThis.__stream?.version ?? 1) >= 1)
  ) {
    const w = K.streamSurface('hull.steelweld', {
      tile: [WL, WW],
      texel: TEXEL,
      pack: 'raw',
      layers: NW,
      derive: false,
      fallback: { raw: [0.5, 0.5, 0.5, 0] },
      entry: 'hm_steel_wentry',
      detail:
        LIB +
        WELD +
        `fn hm_steel_wentry(uv: vec2f, texel: f32, layer: u32) -> vec4f { return hm_steel_wpack(hm_steel_weld(vec2f(uv.x, uv.y - ${f5(WW / 2)}), texel, layer)); }`,
    });
    const g = K.streamSurface('hull.steelgrain', {
      tile: GT,
      texel: TEXEL,
      pack: 'raw',
      derive: false,
      fallback: { raw: [0.5, 0.5, 0.5, 0.5] },
      entry: 'hm_steel_gentry',
      detail:
        LIB +
        GRAIN +
        `fn hm_steel_gentry(uv: vec2f, texel: f32) -> vec4f { return hm_steel_gpack(hm_steel_grain(uv, texel)); }`,
    });
    streamed = {
      w: typeof w === 'string' ? w : 'TX_hull_steelweld',
      g: typeof g === 'string' ? g : 'TX_hull_steelgrain',
    };
    return {};
  }
  const B = (width, height, layers, fallback, body) => ({
    width,
    height,
    layers,
    wrap: 'repeat',
    fallback,
    format: 'rgba8',
    kind: 'data',
    compress: false,
    bake: CODE + `fn bake(uv: vec2f, px: vec2f, layer: u32) -> vec4f { ${body} }`,
  });
  return {
    welds: B(
      4096,
      1024,
      NW,
      [0.5, 0.5, 0.5, 0],
      `let h = step(0.5, uv.y); let x = (uv.x * 4096.0 - 48.0) / 4000.0 * ${f5(WL / 2)} + h * ${f5(WL / 2)};
      return hm_steel_wpack(hm_steel_weld(vec2f(x, (uv.y * 2.0 - h - 0.5) * ${f5(WW)}), 0.000125, layer));`,
    ),
    grain: B(
      2048,
      1024,
      2,
      [0.5, 0.5, 0.5, 0.5],
      `if (layer == 0u) { return hm_steel_gpack(hm_steel_gmid(uv * hm_steel_GT, ${f5(GT[0] / 2048)})); }
      return hm_steel_gpack(hm_steel_gfine(uv * hm_steel_FT, 0.000125));`,
    ),
  };
}
/*                                         */
function samplers() {
  if (streamed)
    return `
fn hm_steel_sw(uv: vec2f, v: u32, dx: vec2f, dy: vec2f) -> vec4f { return tx_layer(${streamed.w}, uv + vec2f(0.0, ${f5(WW / 2)}), v, dx, dy); }
fn hm_steel_sg(uv: vec2f, dx: vec2f, dy: vec2f, fp: f32) -> vec4f { return tx_sample(${streamed.g}, uv, dx, dy) * 2.0 - 1.0; }`;
  return `
fn hm_steel_sw(uv: vec2f, v: u32, dx: vec2f, dy: vec2f) -> vec4f {
  let T = vec2f(${f5(((WL / 2) * 4096) / 4000)}, ${f5(WW * 2)}); let x = fract(uv.x / ${f5(WL)}) * 2.0; let h = step(1.0, x);
  let lim = vec2f(0.012, 0.006);
  return tx_layer(TX_skin_steel_welds, vec2f((x - h) * ${f5(4000 / 4096)} + ${f5(48 / 4096)}, (uv.y / ${f5(WW)} + 0.5 + h) * 0.5), v, clamp(dx, -lim, lim) / T, clamp(dy, -lim, lim) / T); }
fn hm_steel_sg(uv: vec2f, dx: vec2f, dy: vec2f, fp: f32) -> vec4f {
  let T = vec2f(${f5(GT[0])}, ${f5(GT[1])}); let F = vec2f(0.512, 0.128);
  var g = tx_layer(TX_skin_steel_grain, uv / T, 0u, dx / T, dy / T) * 2.0 - 1.0;
  let k = 1.0 - smoothstep(0.0008, 0.0016, fp);
  if (k > 0.0) { g += (tx_layer(TX_skin_steel_grain, uv / F, 1u, dx / F, dy / F) * 2.0 - 1.0) * k; }
  return g; }`;
}
/*                                                           */
export function apply(src, k, f, rich = 1.5) {
  const rep = (a, b) => {
    if (!src.includes(a)) throw new Error('macro: missing ' + a.slice(0, 50));
    src = src.replace(a, () => b);
  };
  const cut = (a, b, body) => {
    const i = src.indexOf(a),
      j = src.indexOf(b, i);
    if (i < 0 || j < 0) throw new Error('macro: missing ' + a.slice(0, 50));
    src = src.slice(0, i) + body + src.slice(j);
  };
  const K = f(k),
    K1 = f(Math.min(1, k));
  src = DOT + samplers() + src;
  cut(
    '    let si = select(',
    '    heat = mix(heat, t.w * 0.6, near);',
    `    let si = select(select(0u, 1u, strip >= 8), 2u, strip >= 12);
    let wd = clamp(d, ${f(-WW * 0.49)}, ${f(WW * 0.49)});
    let t = hm_steel_sw(vec2f(a, wd), si, vec2f(ga.x, gd.x), vec2f(ga.y, gd.y));
    let s = (t.xy * 2.0 - 1.0) * 0.4;
    let sw = near * ${f(Math.min(1, 2 * rich))};
    let amp = near * mix(k, 1.0, 0.6) * ${f(1.3 * rich * k)} * select(1.0, 0.75, strip >= 12 || seed == 911u);
    //                                                                  
    let side = select(-1.0, 1.0, key >= 0.0) * (0.7 + 0.3 * abs(key));
    let prof = clamp(u * 1.6, -1.0, 1.0) * (1.0 - 0.4 * u * u) * inside * (0.55 + 0.45 * res) * side;
    let rip = clamp(-s.x * 2.0, -1.0, 1.0) * (1.0 - mk_ss(0.0012, 0.003, fa));
    let tn = ((t.z * 2.0 - 1.0) * 0.8 + select(0.42, 0.28, prof > 0.0) * prof + rip * 0.12) * amp;
    o.tone = tn / (1.0 + 0.5 * abs(tn));
    o.sl += s * 0.08 * amp;
`,
  );
  cut(
    '    let rk = (1.0 - mk_ss(0.003, 0.007, max(fl.x, fl.y)))',
    '  }\n  let d = length(e);\n  let fm',
    `    let rk = (1.0 - mk_ss(0.003, 0.007, max(fl.x, fl.y)));
    if (rk > 0.0) {
      let de = length(el) / r;
      let ft = max(min(fl.x, fl.y), max(fl.x, fl.y) * 0.4) * 0.6;
      let mk = (1.0 - mk_ss(0.001, 0.0022, ft)) * ${K1};
      var c0 = cv * mix(1.0, 1.12 - 0.3 * mk_ss(0.4, 1.2, de), rk);
      var t0 = -0.16 * (1.0 - mk_ss(0.8, 2.0, de)) * (1.0 - saturate(cv)) * rk * s * (0.5 + 0.7 * B.w) * ${f(Math.max(1, rich))};
      if (mk > 0.0 && de < 2.3) {
        let D = hm_steel_dot(l, r, len, ft, fract(ph * 0.137), B.w, select(0.0, 1.0, long));
        c0 = mix(c0, D.x / max(s, 0.45) * mix(0.8, 1.0, saturate(s)), mk);
        t0 = mix(t0, D.y * min(s, 1.0) * ${f(1.2 * k)}, mk);
      }
      cv = c0; m.tone = t0;
    }
`,
  );
  rep(
    'let G = tx_sample(TX_skin_steel_grain, (gq * flip).yx / gs + g.xy, (gx * flip).yx / gs, (gy * flip).yx / gs);',
    'let G = hm_steel_sg(gq * flip + g.xy * 3.0, gx * flip, gy * flip, min(la, lb));',
  );
  src = src.replace(
    /var gsl = st_s\(G\.xy\) \* [\d.]+ \* flip \* gk;/,
    () => `var gsl = G.xy * ${f(0.008 * k)} * flip * gk;`,
  );
  rep('let gr = st_s1(G.z) * gk;', 'let gr = G.z * 2.6 * gk;');
  rep('let gt = st_s1(G.w) * gk;', 'let gt = G.w * 2.0 * gk;');
  src = src.replace(
    /gt \* [\d.]+ \* \(1\.0 - 0\.7/,
    () => `gt * ${f(((0.165 * (0.045 + 0.045 * rich) * 1.1) / 0.28) * k)} * (1.0 - 0.7`,
  );
  return src;
}
