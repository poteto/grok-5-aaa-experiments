import { ZONES, WELDS } from './zones.js';
import { strength as midStrength } from './mid.js';
export const RECT = [5.0, 2.6, 15.8, 6.2];
export const TEXEL = 0.00012;
const CELL = 0.2,
  GW = 54,
  GH = 18;
const NEUT = 128 / 255;
export const NEUTRAL = [NEUT, NEUT, NEUT, 0];
const SLOPE = 0.5,
  TONE = 0.8;

export const FOCUS = [
  [10.28, 5.3, 0.36],
  [12.16, 2.74, 0.36],
];
const f = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
};
/*                                                                       */
export function table() {
  const n = ZONES.length / 9,
    cells = Array.from({ length: GW * GH }, () => []);
  for (let i = 0; i < n; i++) {
    const [x, y, a, hl, hw, k, , bend] = ZONES.slice(i * 9, i * 9 + 9);
    const w = (k === 1 ? hw * 9 + 0.005 : hw * 1.3) + Math.abs(k === 3 ? 0 : bend) * hl * 2 + (k === 3 ? 0.02 : 0.004),
      l = hl * 1.15 + 0.004;
    const c = Math.abs(Math.cos(a)),
      s = Math.abs(Math.sin(a)),
      ex = c * l + s * w + 0.01,
      ey = s * l + c * w + 0.01;
    for (
      let j = Math.max(0, Math.floor((y - ey - RECT[1]) / CELL));
      j <= Math.min(GH - 1, Math.floor((y + ey - RECT[1]) / CELL));
      j++
    )
      for (
        let q = Math.max(0, Math.floor((x - ex - RECT[0]) / CELL));
        q <= Math.min(GW - 1, Math.floor((x + ex - RECT[0]) / CELL));
        q++
      )
        cells[j * GW + q].push(i);
  }
  const idx = [],
    head = [];
  for (const c of cells) {
    head.push([idx.length, c.length, 0, 0]);
    idx.push(...c);
  }
  while (idx.length % 4) idx.push(0);
  const i0 = GW * GH,
    e0 = i0 + idx.length / 4,
    T = [...head];
  for (let i = 0; i < idx.length; i += 4) T.push(idx.slice(i, i + 4));
  for (let i = 0; i < n; i++) {
    const [x, y, a, hl, hw, k, st, bend, sd] = ZONES.slice(i * 9, i * 9 + 9);
    T.push([x, y, Math.cos(a), Math.sin(a)], [hl, hw, k, st], [bend, sd, 0, 0]);
  }
  const w0 = T.length;
  for (let i = 0; i < WELDS.length; i += 5) T.push(WELDS.slice(i, i + 4), [WELDS[i + 4], 0, 0, 0]);
  return { T, i0, e0, w0, nw: WELDS.length / 5 };
}
const CORE = /* wgsl */ `
fn hm_wear_h(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn hm_wear_r(i: i32, j: i32, s: u32) -> f32 { return f32(hm_wear_h((bitcast<u32>(i) * 1597334677u) ^ hm_wear_h((bitcast<u32>(j) * 3812015801u) ^ s)) >> 8u) / 16777216.0; }
fn hm_wear_r4(i: i32, j: i32, s: u32) -> vec4f { let h = hm_wear_h((bitcast<u32>(i) * 1597334677u) ^ hm_wear_h((bitcast<u32>(j) * 3812015801u) ^ s)); return unpack4x8unorm(hm_wear_h(h)); }
fn hm_wear_n(x: f32, s: u32) -> f32 { let i = floor(x); let t = x - i; return mix(hm_wear_r(i32(i), 7, s), hm_wear_r(i32(i) + 1, 7, s), t * t * (3.0 - 2.0 * t)); }
fn hm_wear_ss(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
//                                           
fn hm_wear_fade(size: f32, tx: f32) -> f32 { return saturate((size / tx - 1.0) * 0.5); }
//                                                
fn hm_wear_line(d: f32, w: f32, tx: f32) -> f32 { let h = max(tx, 1e-6) * 0.5; return max(min(d + h, w) - max(d - h, -w), 0.0) / (2.0 * h); }

//                                                                                                                          
fn hm_wear_hair(q: vec2f, p: f32, len: f32, dens: f32, tx: f32, s: u32) -> vec2f {
  let mean = dens * 0.16;
  let k = hm_wear_fade(p, tx);
  if (k <= 0.0) { return vec2f(mean, 0.0); }
  let row = floor(q.y / p); let ri = i32(row);
  let sh = hm_wear_r(ri, 3, s) * 7.0;
  let u = q.x / len + sh; let col = floor(u);
  let h = hm_wear_r4(ri, i32(col), s);
  var o = vec2f(0.0);
  if (h.x < dens) {
    let L = 0.35 + 0.65 * h.y; let t = (u - col - (1.0 - L) * h.z) / L;
    if (t > 0.0 && t < 1.0) {
      let e = sin(3.14159 * t);
      let d = (q.y / p - row - 0.5 - (h.w - 0.5) * 0.4) * p;
      let w = p * (0.12 + 0.2 * h.z) * (0.4 + 0.6 * e);
      o = vec2f(hm_wear_line(d, w, tx) * (0.45 + 0.75 * h.y) * sqrt(e), clamp(d / w, -1.0, 1.0) * hm_wear_line(d, w, tx));
    }
  }
  return vec2f(mix(mean, o.x, k), o.y * k);
}

//                                                                                            
fn hm_wear_scat(q: vec2f, cs: vec2f, w: f32, dens: f32, spread: f32, tx: f32, s: u32) -> vec2f {
  let mean = dens * 1.05 * w / cs.y;
  let k = hm_wear_fade(w * 4.0, tx);
  if (k <= 0.0) { return vec2f(mean, 0.0); }
  let g = q / cs; let c0 = floor(g - 0.5);
  var o = vec2f(0.0);
  for (var j = 0; j < 4; j++) {
    let c = c0 + vec2f(f32(j & 1), f32(j >> 1));
    let h = hm_wear_r4(i32(c.x), i32(c.y), s);
    if (h.x < dens) {
      let h2 = hm_wear_r4(i32(c.x), i32(c.y), s + 101u);
      let r = q - (c + 0.25 + 0.5 * h.yz) * cs;
      let L = cs.x * (0.3 + 0.45 * h2.x);
      let t = r.x / L;
      if (abs(t) < 1.0) {
        let e = 1.0 - t * t;
        let d = r.y - r.x * (h.w - 0.5) * spread - (h2.y - 0.5) * 0.25 * cs.y * e;
        let ww = w * (0.6 + 0.8 * h2.z) * (0.35 + 0.65 * e);
        let cv = hm_wear_line(d, ww, tx) * (0.3 + 0.9 * h2.w) * sqrt(e);
        o = vec2f(max(o.x, cv), o.y + clamp(d / ww, -1.0, 1.0) * cv);
      }
    }
  }
  return vec2f(mix(mean, o.x, k), o.y * k);
}

struct hm_wear_A { sl: vec2f, tone: f32, ab: f32 };

//                                                                             
fn hm_wear_groove(d: f32, w: f32, tx: f32) -> vec3f {
  let cov = hm_wear_line(d, w, tx);
  let k = hm_wear_fade(w * 2.5, tx);
  let x = d / max(w, 1e-6);
  //                                                  
  let g = select(0.0, x * 1.6, abs(x) < 1.0);
  let b = (abs(x) - 1.45) / 0.45;
  let burr = exp(-b * b * 1.5);
  let sl = (g * (1.0 - 0.3 * abs(x)) + sign(x) * b * burr * 0.9) * k;
  return vec3f(cov, sl, burr * k);
}

fn hm_wear_el(a0: hm_wear_A, p: vec2f, tx: f32, e: u32) -> hm_wear_A {
  var a = a0;
  let A = hm_wear_at(e); let B = hm_wear_at(e + 1u); let C = hm_wear_at(e + 2u);
  let dir = A.zw; let nrm = vec2f(-dir.y, dir.x);
  let rel = p - A.xy; let hl = B.x; let hw = B.y; let kind = i32(B.z + 0.5); let st = B.w; let sd = u32(C.y) * 31u + 5u;
  let u = dot(rel, dir);
  if (abs(u) > hl * 1.15 + tx) { return a; }
  let t = u / hl;                       //              
  let t01 = saturate(t * 0.5 + 0.5);
  var v = dot(rel, nrm);
  if (kind != 3) { v -= C.x * hl * (t * t - 0.3); }
  let reach = select(hw * 1.3, hw * 9.0 + 0.004, kind == 1) + tx;
  if (abs(v) > reach) { return a; }
  var sl = vec2f(0.0);

  if (kind == 0) {
    //                                                                                        
    let q = v / hw;
    let lane = hm_wear_n(v / 0.012, sd) * 0.5 + hm_wear_n(v / 0.03 + u / 0.2, sd + 1u) * 0.5;
    let tc = (hm_wear_n(v / 0.025, sd + 11u) - 0.5) * 0.4;
    let tl = (t - tc) / (0.75 + 0.3 * hm_wear_n(v / 0.02, sd + 12u));
    let env = exp(-2.3 * (tl * tl * abs(tl) + q * q * 1.3)) * hm_wear_ss(1.15, 0.75, max(abs(t), abs(q)));
    let blot = 0.6 + 0.8 * hm_wear_n(u / 0.03 + v / 0.05, sd + 14u);
    let pr = env * (0.3 + 1.5 * hm_wear_ss(0.25, 0.75, lane)) * blot * min(st, 1.0);
    let h1 = hm_wear_scat(vec2f(u, v), vec2f(0.016, 0.0018), 0.00016, 0.75, 0.12, tx, sd + 2u);
    let h2 = hm_wear_scat(vec2f(u, v - u * 0.07) + vec2f(0.3, 0.1), vec2f(0.03, 0.0034), 0.00026, 0.6, 0.14, tx, sd + 3u);
    let h3 = hm_wear_scat(vec2f(u, v + u * 0.1) + vec2f(0.7, 0.2), vec2f(0.045, 0.006), 0.00036, 0.45, 0.16, tx, sd + 4u);
    let h4 = hm_wear_scat(vec2f(u, v - u * 0.2) + vec2f(1.3, 0.4), vec2f(0.02, 0.005), 0.0002, 0.4, 0.25, tx, sd + 13u);
    //                                                                
    let h5 = hm_wear_scat(vec2f(u, v + u * 0.04) + vec2f(2.1, 0.9), vec2f(0.07, 0.016), 0.0028, 0.6, 0.12, tx, sd + 23u);
    let h6 = hm_wear_scat(vec2f(u, v - u * 0.12) + vec2f(0.4, 1.7), vec2f(0.06, 0.014), 0.002, 0.6, 0.2, tx, sd + 24u);
    let hair = h1.x * 1.2 + h2.x * 1.3 + h3.x * 0.8 + h6.x * 0.45;
    let m = pr * (0.3 + 2.2 * hair) * (1.0 - 0.5 * saturate(h5.x));
    a.ab = max(a.ab, saturate(m));
    a.tone += pr * (0.02 + 0.3 * hair - 0.5 * h4.x - 0.42 * h5.x * (0.6 + 2.0 * h1.x));
    sl.y = (h1.y + h2.y + h3.y * 0.6) * 0.08 * saturate(pr);
  } else if (kind == 1) {
    //                                                                                 
    let pk = 0.12 + 0.3 * hm_wear_r(1, 1, sd);
    let env = select(pow(saturate(1.0 - (t01 - pk) / (1.0 - pk)), 0.8), sqrt(saturate(t01 / pk)), t01 < pk);
    let ch = hm_wear_n(u / 0.005, sd + 5u);
    let brk = mix(0.85, hm_wear_ss(0.36, 0.52, hm_wear_n(u / 0.013, sd + 6u) + 0.32 * env - 0.04), hm_wear_fade(0.008, tx));
    let wob = (hm_wear_n(u / 0.04, sd + 7u) - 0.5) * hw * 1.5;
    let ch2 = mix(0.5, hm_wear_n(u / 0.0012, sd + 15u), hm_wear_fade(0.001, tx));
    let w = hw * (0.25 + 0.8 * env) * (0.75 + 0.45 * ch) * (0.9 + 0.2 * ch2) * (0.5 + 0.5 * brk);
    let G = hm_wear_groove(v - wob, w, tx);
    let k = st * brk * saturate(env * 2.0);
    //                                         
    let mg = exp(-(v - wob) * (v - wob) / (hw * hw * 14.0)) * k * (0.4 + 0.8 * ch);
    let mh = hm_wear_hair(vec2f(u, v - wob), 0.00035, 0.01, 0.7, tx, sd + 16u);
    a.ab = max(a.ab, saturate(mg * (0.2 + 1.5 * mh.x)));
    a.tone += mg * (0.12 * mh.x - 0.14);
    //                                        
    let stri = mix(0.5, hm_wear_n((v - wob) / 0.00022, sd + 8u), hm_wear_fade(0.0003, tx));
    let lip = G.z * (0.5 + hm_wear_n(u / 0.0015, sd + 9u));
    a.tone = mix(a.tone, 0.0, G.x * 0.6 * saturate(k));
    a.tone += (-0.75 * min(1.0, G.x * (1.0 + 1.2 * saturate(tx / (hw * 6.0)))) * (0.7 + 0.6 * stri) + 0.15 * lip) * k;
    a.ab = max(a.ab, G.x * 0.6 * saturate(k));
    sl.y = G.y * 0.35 * k;
  } else if (kind == 2) {
    //                                                                                              
    let q = v / hw;
    let body = hm_wear_ss(1.1, 0.5, abs(q) / (1.0 - 0.4 * t01) + (hm_wear_n(v / 0.006, sd) - 0.5) * 0.5);
    //                                              
    let lp = v / 0.011 + hm_wear_r(2, 2, sd) * 5.0 + 0.6 * hm_wear_n(v / 0.02, sd + 21u); let li = i32(floor(lp));
    let lh = hm_wear_r4(li, 5, sd);
    let lw = 0.55 + 0.45 * lh.z;
    let lug = mix(0.55, hm_wear_ss(0.0, 0.2, fract(lp)) * hm_wear_ss(lw + 0.1, lw - 0.25, fract(lp)) * (0.3 + 0.7 * lh.x), hm_wear_fade(0.006, tx));
    let start = 0.02 + 0.1 * lh.w + 0.12 * q * q + 0.06 * hm_wear_n(v / 0.004, sd + 22u);
    let end = (0.3 + 0.35 * lh.y + 0.45 * hm_wear_n(v / 0.0016, sd + 2u)) * (1.0 - 0.35 * abs(q));
    let along = hm_wear_ss(start, start + 0.06, t01) * hm_wear_ss(end, end - 0.3, t01);
    //                                   
    let sk = hm_wear_n(u / 0.007 + q * 0.8, sd + 3u);
    let sk2 = hm_wear_n(u / 0.005 + lug * 5.0 + q, sd + 3u);
    let skip = mix(0.8, 0.25 + 0.75 * hm_wear_ss(0.2, 0.5, mix(sk, sk2, 0.6) + 0.4 * (1.0 - t01)), hm_wear_fade(0.006, tx));
    let f1 = hm_wear_hair(vec2f(u, v), 0.0006, 0.025, 0.9, tx, sd + 4u);
    let f2 = hm_wear_hair(vec2f(u, v + 0.05), 0.0018, 0.05, 0.85, tx, sd + 5u);
    let lugs = 0.4 + 0.75 * lug;
    let m = saturate(body * along * skip * lugs * (0.22 + 2.6 * (f1.x + f2.x)) * (1.25 - 0.6 * t01) * st);
    a.tone = mix(a.tone, -0.6, m);
    a.ab = mix(a.ab, 0.15, m);
    sl.y = f2.y * 0.08 * m;
  } else if (kind == 3) {
    //                                                                                           
    let rad = 0.057; let side = C.x;
    let env = hm_wear_ss(1.0, 0.6, abs(t)) * hm_wear_ss(hw, hw * 0.6, abs(v));
    let stp = 0.026; let ci = floor(u / stp);
    var acc = 0.0; var gs = vec2f(0.0);
    for (var j = -1; j <= 3; j++) {
      if (hm_wear_r(i32(ci) + j, 12, sd) < 0.1) { continue; }
      let c = ci + f32(j); let h = hm_wear_r4(i32(c), 11, sd);
      let ctr = vec2f((c + h.x) * stp - 0.035, -side * (0.005 + 0.025 * h.y));
      var d = vec2f(u, v) - ctr; d.x *= 0.95 + 0.3 * h.y; d.y *= 1.0 + 0.2 * h.w;
      let ang = atan2(d.y * side, d.x);
      let r = length(d) * (1.0 + 0.06 * sin(ang * 2.3 + h.x * 9.0) + 0.025 * sin(ang * 4.1 + h.z * 7.0));
      let band = hm_wear_ss(rad * 0.45, rad * 0.75, r) * hm_wear_ss(rad * 1.1, rad * 0.98, r);
      let sect = hm_wear_ss(1.1, 0.35, abs(ang - 0.6 + (h.z - 0.5) * 0.8));
      let m = band * sect * (0.5 + 0.5 * h.w);
      if (m > 0.01) {
        let P = vec2f(ang * rad, r);
        let s1 = hm_wear_hair(P, 0.0005, 0.03, 0.9, tx, sd + u32(i32(c) + 64));
        let s2 = hm_wear_hair(P, 0.0016, 0.05, 0.7, tx, sd + u32(i32(c) + 164));
        let val = m * (0.25 + 2.4 * (s1.x + s2.x));
        if (val > acc) { acc = val; gs = d / max(r, 1e-5) * (s1.y + s2.y) * m; }
      }
    }
    let m = saturate(acc * env * st);
    a.ab = max(a.ab, m);
    a.tone += 0.16 * m;
    sl = gs * 0.15 * env * st;
  } else if (kind == 4) {
    //                                                                              
    let cs = 0.007; let P = vec2f(u, v) / cs; let c0 = floor(P - 0.5);
    let env = hm_wear_ss(1.0, 0.4, abs(t)) * hm_wear_ss(1.0, 0.3, abs(v / hw));
    for (var j = 0; j < 4; j++) {
      let c = c0 + vec2f(f32(j & 1), f32(j >> 1));
      let h = hm_wear_r4(i32(c.x), i32(c.y), sd);
      let ctr = (c + 0.2 + 0.6 * h.yz) * cs;
      let dens = hm_wear_ss(1.0, 0.3, abs(ctr.x / hl)) * hm_wear_ss(1.0, -0.6, ctr.y / hw) * 0.55;
      if (h.x > dens) { continue; }
      let r = 0.0004 + 0.0014 * h.w * h.w * h.w;
      let d = (vec2f(u, v) - ctr) / vec2f(r * 2.2, r * 0.8);
      let an = atan2(d.y, d.x) + h.y * 6.0;
      let l = length(d) / (1.0 + 0.18 * sin(an * 3.0) + 0.1 * sin(an * 5.0 + 1.0));
      let cov = saturate((1.0 - l) * r / max(tx, 1e-6) + 0.5) * min(1.0, 2.0 * r / tx);
      let k = hm_wear_fade(r * 2.0, tx);
      let lip = exp(-(l - 1.2) * (l - 1.2) * 12.0) * k * saturate(d.x / max(length(d), 1e-3) + 0.2);
      a.tone = mix(a.tone, -0.55, cov * saturate(st)) + 0.08 * lip * st;
      sl += d / max(length(d), 1e-3) * (cov * min(l, 1.0) * 0.35 - lip * 0.1) * k * st;
    }
  } else {
    //                                                                     
    let w = hw * (0.45 + 0.55 * t01); let q = v / w;
    let env = hm_wear_ss(1.0, 0.2, abs(q)) * hm_wear_ss(0.0, 0.12, t01);
    let s1 = hm_wear_n(q * 9.0, sd); let s2 = hm_wear_n(q * 31.0, sd + 1u);
    let fall = pow(saturate(1.0 - t01 / (0.4 + 0.6 * s1)), 1.4);
    let fl = hm_wear_hair(vec2f(u, q * hw), 0.0012, 0.02, 0.6, tx, sd + 2u);
    let m = saturate(env * fall * (0.3 + 0.9 * s1 * (0.5 + s2)) * (0.7 + 2.0 * fl.x) * st);
    a.tone -= 0.35 * m;
  }
  a.sl += dir * sl.x + nrm * sl.y;
  return a;
}

//                                
fn hm_wear_clear(p: vec2f, tx: f32) -> f32 {
  var k = 1.0;
  for (var i = 0u; i < hm_wear_NW; i++) {
    let W = hm_wear_at(hm_wear_W0 + i * 2u); let hw = hm_wear_at(hm_wear_W0 + i * 2u + 1u).x;
    let e = W.zw - W.xy; let r = p - W.xy;
    let d = length(r - e * saturate(dot(r, e) / dot(e, e)));
    k = min(k, hm_wear_ss(hw * 1.1, hw * 1.8 + tx, d));
  }
  return k;
}
fn hm_wear_eval(p: vec2f, tx: f32) -> hm_wear_A {
  var a = hm_wear_A(vec2f(0.0), 0.0, 0.0);
  let g = vec2i(floor((p - vec2f(${f(RECT[0])}, ${f(RECT[1])})) / ${f(CELL)}));
  if (g.x < 0 || g.y < 0 || g.x >= ${GW} || g.y >= ${GH}) { return a; }
  let c = hm_wear_at(u32(g.y * ${GW} + g.x));
  let s0 = u32(c.x); let n = u32(c.y);
  for (var i = 0u; i < n; i++) {
    let k = s0 + i;
    let id = u32(hm_wear_at(hm_wear_I0 + k / 4u)[k % 4u]);
    a = hm_wear_el(a, p, tx, hm_wear_E0 + id * 3u);
  }
  if (a.ab > 0.0 || a.tone != 0.0) {
    let k = hm_wear_clear(p, tx);
    a = hm_wear_A(a.sl * k, a.tone * k, a.ab * k);
  }
  return a;
}
fn hm_wear_detail(uv: vec2f, texel: f32) -> vec4f {
  let a = hm_wear_eval(uv, max(texel, 2e-5));
  let n = ${f(NEUT)};
  return vec4f(clamp(a.sl / ${f(SLOPE)}, vec2f(-1.0), vec2f(1.0)) * 0.49 + n, clamp(a.tone / ${f(TONE)}, -1.0, 1.0) * 0.49 + n, saturate(a.ab));
}
`;
function core(tab, reader) {
  return `const hm_wear_I0 = ${tab.i0}u; const hm_wear_E0 = ${tab.e0}u; const hm_wear_W0 = ${tab.w0}u; const hm_wear_NW = ${tab.nw}u;\n${reader}\n${CORE}`;
}
/*                              */
export function streamSpec() {
  const tab = table(),
    [x, y, s] = FOCUS[0];
  return {
    rect: RECT,
    texel: TEXEL,
    pack: 'raw',
    entry: 'hm_wear_detail',
    layout: new Float32Array(tab.T.flat()),
    focus: [x, y, x + 2 * s, y + s],
    fallback: { raw: NEUTRAL },
    detail: core(tab, 'fn hm_wear_at(i: u32) -> vec4f { return tx_layout(i); }'),
  };
}
/*                                                                                                                  */
export function inline() {
  const tab = table(),
    N = 1024,
    parts = [];
  for (let i = 0; i < tab.T.length; i += N) parts.push(tab.T.slice(i, i + N));
  const decl = parts
    .map(
      (P, k) =>
        `const hm_wear_T${k} = array<vec4f, ${P.length}>(${P.map((v) => `vec4f(${v.map(f).join(',')})`).join(',')});`,
    )
    .join('\n');
  const last = parts.length - 1;
  const pick = parts
    .slice(0, -1)
    .map((_, k) => `if (i < ${(k + 1) * N}u) { return hm_wear_T${k}[i - ${k * N}u]; }`)
    .join(' ');
  return core(
    tab,
    `${decl}\nfn hm_wear_at(i: u32) -> vec4f { ${pick} return hm_wear_T${last}[min(i - ${last * N}u, ${parts[last].length - 1}u)]; }`,
  );
}
export const PACK = { NEUT, SLOPE, TONE };

let MODE = null,
  SYM = '';

const CW = 4096,
  CH = 1024;
export const gain = (c) => {
  const v = +(c?.macro ?? 1);
  return Number.isFinite(v) ? Math.min(2, Math.max(0, v)) : 1;
};
export function register(kit, env) {
  if (gain(env.cfg) <= 0) return false;
  try {
    if (kit.streamSurface && env.cfg?.macroStream !== false) {
      SYM = kit.streamSurface('hull.wear', streamSpec());
      MODE = 'stream';
    } else {
      const [x0, y0, x1, y1] = RECT,
        n = FOCUS.length,
        fw = CW / n;
      const body = `const hm_wear_F = array<vec3f, ${n}>(${FOCUS.map((v) => `vec3f(${v.map(f).join(', ')})`).join(', ')});
fn bake(uv: vec2f, px: vec2f, layer: u32) -> vec4f {
  var p = vec2f(${f(x0)}, ${f(y0)}) + uv * vec2f(${f(x1 - x0)}, ${f(y1 - y0)}); var tx = ${f((y1 - y0) / CH)};
  if (layer > 0u) { let i = min(u32(px.x / ${f(fw)}), ${n - 1}u); let w = hm_wear_F[i]; tx = w.z / ${f(CH)}; p = w.xy + vec2f(px.x - f32(i) * ${f(fw)}, px.y) * tx; }
  return hm_wear_detail(p, tx);
}`;
      kit.textures('skin_weathering', {
        mfine: {
          width: CW,
          height: CH,
          layers: 2,
          format: 'rgba8',
          kind: 'data',
          wrap: 'clamp',
          compress: false,
          fallback: NEUTRAL,
          bake: inline() + body,
        },
      });
      MODE = 'bake';
    }
  } catch (e) {
    console.warn('weathering: no fine wear', e);
    MODE = null;
  }
  globalThis.__wearMacro = MODE;
  return !!MODE;
}
/*                                                              */
export function code(k, m) {
  const [x0, y0, x1, y1] = RECT,
    N = `vec4f(${NEUTRAL.map(f).join(', ')})`,
    n = FOCUS.length;
  const read =
    MODE === 'stream'
      ? `return tx_sample(${SYM}, p, dx, dy);`
      : `
  var sc = vec2f(${f(1 / (x1 - x0))}, ${f(1 / (y1 - y0))}); var uv = (p - vec2f(${f(x0)}, ${f(y0)})) * sc; var l = 0u;
  ${FOCUS.map(
    ([x, y, s], i) => `{ let k = vec2f(${f(CH / CW / s)}, ${f(1 / s)}); let q = (p - vec2f(${f(x)}, ${f(y)})) * k;
    if (all(q > vec2f(0.001, 0.004)) && all(q < vec2f(${f(1 / n - 0.001)}, 0.996))) { sc = k; uv = q + vec2f(${f(i / n)}, 0.0); l = 1u; } }`,
  ).join('\n  ')}
  return tx_layer(TX_skin_weathering_mfine, uv, l, dx * sc, dy * sc);`;
  const g = f(Math.min(1.6, (k / 1.5) * m));
  return {
    head: `const hm_wear_N0 = ${N};
fn hm_wear_get(p: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  if (any(p <= vec2f(${f(x0)}, ${f(y0)})) || any(p >= vec2f(${f(x1)}, ${f(y1)}))) { return hm_wear_N0; }
  ${read}
}
`,
    site: `    ${
      midStrength() > 0
        ? `//                                                             
    var MW = vec4f(0.0);
    if (c.fp < 0.0011) { MW = (hm_wear_get(c.h, c.hgx, c.hgy) - hm_wear_N0) * (1.0 - smoothstep(0.0008, 0.0011, c.fp)); }`
        : 'let MW = hm_wear_get(c.h, c.hgx, c.hgy) - hm_wear_N0;'
    }
    let G = vec2f(MW.a, abs(MW.b));
    var OX = vec4f(0.0);
`,
    heat: `      var fb: f32;
      if (H > 0.06 && c.fp < 0.05) {
        // sharper strands drawn along the body
        let d = vec2f(-0.985, select(-0.17, 0.17, c.h.y < 0.0));
        let D = wx_fib(c, c.h, d, vec2f(0.22, 0.45), 1.0) * min(wx_RK, 1.6);
        fb = D.a * 0.8 + D.g * 0.7 + D.r * 0.5;
        H = max(H + fb * 0.11 * body, 0.0); grain += fb;
        //                                                                   
        let near2 = 1.0 - saturate((c.fp - 0.0005) / 0.0005);
        if (near2 > 0.0 && H > 0.1) {
          OX = wx_fib(c, c.h + vec2f(0.37, 0.11), d, vec2f(2.6, 6.0), 1.0) * near2 * min(${g}, 1.5) * (0.6 + saturate(D.a * 2.0 + D.g));
          let fo = OX.a * 0.7 + OX.g * 0.8 + OX.r * 0.6;
          H = max(H + fo * 0.08 * body, 0.0); grain += fo;
        }
      }`,
    apply: `    if (F.b > 0.012) { let q = F.b * wx_RK * max(1.0 + 1.5 * (OX.g + OX.b), 0.3); s.albedo *= 1.0 - 0.3 * q; s.rough += 0.06 * q; }
    if (OX.b != 0.0) { s.albedo *= 1.0 - (0.12 * OX.b + 0.05 * OX.r) * saturate(H * 2.5) * saturate((s.metal - 0.5) * 2.5); }
    if (G.x + G.y > 0.006) {
      //                                                    
      let bare = saturate((s.metal - 0.5) * 2.5) * (1.0 - saturate(s.aux.z * 2.5)) * (1.0 - 0.3 * saturate(s.aux.w)) * ${g};
      let far = saturate((c.fp - 0.0007) / 0.0015);
      let t0 = MW.b * ${f(TONE / 0.49)} * bare;
      let tn = select(min(t0, 0.6) * 0.55 * (1.0 + 0.3 * far), max(t0, -0.75) * 0.6 * (1.0 + 0.7 * far), t0 < 0.0);
      let ab = saturate(MW.a * bare * (1.0 + 0.3 * far));
      let sl = MW.rg * ${f((SLOPE / 0.49) * 0.7)} * bare;
      let tg = vec3f(0.0, -c.hn.z, c.hn.y);
      let g3 = vec3f(sl.x, 0.0, 0.0) + tg * sl.y;
      s.n = normalize(s.n - (g3 - s.n * dot(g3, s.n)));
      s.albedo = mix(s.albedo, s0.albedo, 0.28 * saturate(ab + abs(tn) * 2.0)) * (1.0 + tn);
      s.rough += 0.066 * ab + 0.15 * saturate(-tn);
      s.sheen = max(s.sheen, min(0.35, s.sheen + 0.14 * ab));
    }
`,
  };
}
