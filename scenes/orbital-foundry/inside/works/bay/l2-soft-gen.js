import { CELL, GN, PER } from './l2-soft-atlas.js';
const SLOPE = 2,
  FT = 0.4,
  FINE = 8,
  f = (v) => (+v).toFixed(5),
  GEN = `
const SG_TAU = 6.2831853;
const SG_T = ${f(FT)};
fn sgH(c: vec2i, s: u32) -> u32 {
  var v = (bitcast<u32>(c.x) * 1597334677u) ^ (bitcast<u32>(c.y) * 3812015801u) ^ (s * 2654435769u);
  v = (v ^ (v >> 16u)) * 2246822519u; v = (v ^ (v >> 13u)) * 3266489917u; return v ^ (v >> 16u);
}
fn fsH(x: f32, y: f32, s: u32) -> f32 {
  var h = (u32(i32(x) + 4096) * 0x8da6b343u) ^ (u32(i32(y) + 4096) * 0xd8163841u) ^ (s * 0xcb1ab31fu);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) >> 8u) / 16777216.0;
}
fn sgR(c: vec2i, s: u32) -> vec2f { let v = sgH(c, s); return vec2f(f32(v & 0xffffu), f32(v >> 16u)) / 65535.0; }
fn sgWr(c: vec2i, n: vec2i) -> vec2i { return ((c % n) + n) % n; }
fn sgN(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let q = fract(p); let u = q * q * (3.0 - 2.0 * q);
  return mix(mix(sgR(i, s).x, sgR(i + vec2i(1, 0), s).x, u.x), mix(sgR(i + vec2i(0, 1), s).x, sgR(i + vec2i(1, 1), s).x, u.x), u.y);
}
//                                                    
fn sgT(p: vec2f, n: vec2f, s: u32) -> f32 {
  let q = p / SG_T * n; let i = vec2i(floor(q)); let m = vec2i(n); let r = fract(q); let u = r * r * (3.0 - 2.0 * r);
  return mix(mix(sgR(sgWr(i, m), s).x, sgR(sgWr(i + vec2i(1, 0), m), s).x, u.x), mix(sgR(sgWr(i + vec2i(0, 1), m), s).x, sgR(sgWr(i + vec2i(1, 1), m), s).x, u.x), u.y);
}
fn sgK(p: f32, t: f32) -> f32 { return 1.0 - smoothstep(0.2, 0.45, t / p); }
fn sgLn(d: f32, w: f32, t: f32) -> f32 { let h = t * 0.5; return max(min(d + h, w) - max(d - h, -w), 0.0) / t; }
fn sgCov(d: f32, t: f32) -> f32 { return saturate(0.5 - d / t); }
fn sgBox(q: vec2f, h: vec2f, r: f32) -> f32 { let d = abs(q) - h + r; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0) - r; }
fn sgRot(v: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * v.x - s * v.y, s * v.x + c * v.y); }

//                                                                                                
fn sgWeave(p: vec2f, n: f32, rep: f32, up: f32, A: f32, t: f32, s: u32) -> vec3f {
  let w = SG_T / n;
  let k = sgK(w * 1.5, t); if (k <= 0.0) { return vec3f(0.0); }
  let q = p / w; let ci = floor(q);
  let ph = (q.y + ci.x) - rep * floor((q.y + ci.x) / rep);
  let top = ph < up;
  var a = fract(q.x) * 2.0 - 1.0; var b = ph / up * 2.0 - 1.0; var run = up; var id = ci.x; var al = p.y;
  if (!top) {
    let t2 = q.x - ci.y + rep - 1.0;
    a = fract(q.y) * 2.0 - 1.0; run = rep - up; id = ci.y; al = p.x;
    b = clamp(fract(t2 / rep) * rep / run, 0.0, 1.0) * 2.0 - 1.0;
    if (rep < 3.0) { b = fract(q.x) * 2.0 - 1.0; }
  }
  let yt = (sgR(sgWr(vec2i(i32(id), select(1, 2, top)), vec2i(i32(n), 4)), s).x - 0.5) * sin(al / SG_T * SG_TAU * 7.0 + id * 2.4);
  let ca = 1.0 - a * a; let cb = 1.0 - 0.6 * b * b;
  var g = vec2f(-2.0 * a * cb, -1.2 * b * ca / run) * (2.0 * A / w);
  let fib = sin(a * 9.0 + yt * 8.0 + al / w * 3.0) * sgK(w * 0.45, t);
  g.x += fib * 0.12;
  if (!top) { g = g.yx; }
  return vec3f(g * k, k * ((ca * cb - 0.53) * 0.42 + yt * 0.08 + select(-0.03, 0.03, top) + fib * 0.04));
}

//                                                                             
fn sgStitch(al: f32, d: f32, P: f32, R: f32, t: f32) -> vec4f {
  if (abs(d) > 0.005 + t) { return vec4f(0.0); }
  let n = floor(al / P); let u = (al / P - n - 0.5) * P;
  let A = sgR(vec2i(i32(n), 5), 61u);
  let dd = d - (A.x - 0.5) * R * 0.4;
  let k = sgK(P * 0.8, t);
  let hl = P * 0.5 - R * 1.1; let cx = u - clamp(u, -hl, hl);
  let e = abs(u) / (P * 0.5); let rr = R * (1.0 - 0.45 * e * e * e);
  let cov = sgCov(length(vec2f(cx, dd)) - rr, t);
  let hu = u - sign(u) * P * 0.5; let hd = length(vec2f(hu * 0.8, d));
  let hole = sgCov(hd - R * 0.95, t) * k;
  let dim = exp(-hd * hd / (R * R * 7.0)); let ch = exp(-d * d / (R * R * 8.0));
  let sh = mix(0.12 * sgLn(d, R * 3.0, t), 0.3 * dim + 0.14 * ch, k) + hole * 0.55;
  let ins = cov * k;
  let tw = sin((u + dd * 1.5) / R * 4.2) * sgK(R * 1.5, t);
  var g = (-vec2f(cx, dd) / rr * 0.9 + vec2f(-u / hl * 0.25 + tw * 0.45, tw * 0.3)) * ins;
  g += (vec2f(hu, d) * 0.25 * dim + vec2f(0.0, d * 0.1 * ch)) / R * (1.0 - ins) * k;
  return vec4f(mix(sgLn(d, R * 0.9, t) * 0.8, cov * (0.85 + 0.15 * tw), k), sh, g);
}

//                                                                       
fn sgRidge(v: f32, W: f32, H: f32) -> vec2f {
  let x1 = v / W; let h1 = exp(-x1 * x1); let x2 = (v - W * 1.7) / (W * 1.2); let h2 = exp(-x2 * x2);
  return H * vec2f(-2.0 * x1 * h1 / W + 0.9 * x2 * h2 / (W * 1.2), h1 - 0.45 * h2);
}
//                                                                                                      
fn sgGather(al: f32, d: f32, P: f32, reach: f32, H: f32, t: f32, s: u32, per: i32) -> vec3f {
  if (d < 0.0 || d > reach) { return vec3f(0.0); }
  let nn = select(4096, max(per / 5, 1), per > 0);
  let gx = al / (P * 5.0) * select(1.0, f32(nn) * 5.0 / f32(max(per, 1)), per > 0);
  let gi = i32(floor(gx)); let gu = smoothstep(0.0, 1.0, fract(gx));
  let grp = smoothstep(0.35, 0.65, mix(sgR(sgWr(vec2i(gi, 1), vec2i(nn, 9)), s).x, sgR(sgWr(vec2i(gi + 1, 1), vec2i(nn, 9)), s).x, gu));
  if (grp <= 0.0) { return vec3f(0.0); }
  let c0 = floor(al / P); var o = vec3f(0.0); let pn = vec2i(select(65536, per, per > 0), 64);
  for (var j = -1; j <= 1; j++) {
    let c = c0 + f32(j); let A = sgR(sgWr(vec2i(i32(c), 11), pn), s); let B = sgR(sgWr(vec2i(i32(c), 12), pn), s);
    let x = d / (reach * (0.3 + 0.7 * A.y)); if (x >= 1.0 || fract(A.x * 9.1 + B.x * 3.3) < 0.25) { continue; }
    let lean = (B.x - 0.5) * 0.8;
    let v = al - (c + 0.2 + 0.6 * A.x) * P - lean * d;
    let W0 = P * (0.2 + 0.1 * B.y) * (0.75 + 0.6 * x); let W = max(W0, t * 0.8);
    let env = (1.0 - x) * (1.0 - x * 0.5) * smoothstep(0.0, 0.12, x) * (1.0 - smoothstep(P * 0.9, P * 1.3, abs(v)));
    let r = sgRidge(v, W, H * 0.8 * env * sqrt(W0 / W) * select(1.0, -0.8, B.y > 0.6));
    o += vec3f(r.x, -r.x * lean, r.y);
  }
  return o * grp;
}
//                                                                          
fn sgFold(p: vec2f, a: vec2f, dir: vec2f, L: f32, w: f32, H: f32, bend: f32, t: f32) -> vec3f {
  let q = p - a; let x = dot(q, dir) / L;
  if (x <= 0.0 || x >= 1.0) { return vec3f(0.0); }
  let nr = vec2f(-dir.y, dir.x);
  let w0 = w * (0.7 + 0.8 * x); let W = max(w0, t * 0.8);
  let v = dot(q, nr) - bend * x * x * L;
  if (abs(v) > 5.0 * W) { return vec3f(0.0); }
  let env = smoothstep(0.0, 0.15, x) * (1.0 - smoothstep(0.3, 1.0, x)) * 0.8 * H * sqrt(w0 / W);
  let r = sgRidge(v, W, env);
  return vec3f((nr - dir * (2.0 * bend * x)) * r.x, r.y);
}
//                                                                                                                         
fn sgPillow(f: vec2f, ci: vec2i, t: f32, s: u32) -> vec3f {
  let S = 0.14142; let tt = t / S; var o = vec3f(0.0);
  for (var k = 0; k < 4; k++) {
    let B = sgR(ci * 4 + k, s + 1u); let C = sgR(ci * 4 + k, s + 2u);
    var a = vec2f(f32(k & 1), f32(k >> 1)); var d: vec2f; var L = 0.35 + 0.3 * C.x; var H = -1.0;
    if (B.x > 0.4) {
      let an = 0.4 + 0.77 * B.y; d = vec2f(cos(an), sin(an)) * (1.0 - 2.0 * a); a += d * 0.02;
    } else if (B.x < 0.3) {
      a = vec2f(0.3 + 0.4 * C.y, 0.0); d = normalize(vec2f((B.y - 0.5) * 0.6, 1.0)); L *= 0.75; H = -0.8;
      if ((k & 1) == 1) { a.y = 1.0; d.y = -d.y; }
      if (k >= 2) { a = a.yx; d = d.yx; }
    } else { continue; }
    o += sgFold(f, a, d, L, 0.04 + 0.02 * C.y, H, (B.y - 0.5) * 0.4, tt);
  }
  let dd = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  return vec3f(o.xy / S, o.z) * 0.011 * smoothstep(0.0, 0.05, dd);
}
struct SgP { ext: vec2f, su: vec4f, sv: vec4f, s: u32, quilt: bool, dark: bool, ex: f32 };

fn sgNear(x: f32, S: vec4f) -> vec2f {
  var b = vec2f(9.0, 0.0);
  for (var i = 0; i < 4; i++) { let d = x - S[i]; if (S[i] > -5.0 && abs(d) < abs(b.x)) { b = vec2f(d, f32(i)); } }
  return b;
}
fn sgSpan(x: f32, S: vec4f, lo: f32, hi: f32) -> vec3f {
  var a = lo; var b = hi; var n = 0.0;
  for (var i = 0; i < 4; i++) { let c = S[i]; if (c > -5.0) { if (c <= x) { a = c; n += 1.0; } else if (c < b) { b = c; } } }
  return vec3f(saturate((x - a) / max(b - a, 0.01)), b - a, n);
}

// mid-scale structure of one face
fn sgCloth(uv: vec2f, t: f32, P: SgP) -> vec4f {
  let quilt = P.quilt; let coat = P.ex == 2.0; let plain = P.ex == 1.0 || P.ex == 5.0;
  let s = P.s * 7u + u32(P.ext.x * 997.0);
  let nu = sgNear(uv.x, P.su); let nv = sgNear(uv.y, P.sv);
  let hw = 0.02; let dst = min(abs(nu.x), abs(nv.x));
  let ed = min(uv, P.ext - uv); let edge = max(min(ed.x, ed.y), 0.0);
  let vert = ed.x < ed.y;
  let inw = select(vec2f(0.0, sign(P.ext.y * 0.5 - uv.y)), vec2f(sign(P.ext.x * 0.5 - uv.x), 0.0), vert);
  var g = vec2f(0.0); var tone = 1.0;
  let calm = select(1.0, 0.75, plain);

  //                                                                          
  var wr = vec3f(0.0);
  for (var j = 0; j < select(3, 0, quilt); j++) {
    let n = select(nu, nv, j == 1);
    var al = select(uv.y, uv.x, j == 1); var d = abs(n.x) - hw + 0.004; var o = select(vec2f(sign(n.x), 0.0), vec2f(0.0, sign(n.x)), j == 1);
    var q = vec3f(0.08, 0.16, 0.012); var gs = s + u32(n.y) * 31u + u32(j) * 200u + select(0u, 7u, n.x > 0.0); var k = 1.0;
    if (j == 2) {
      if (coat) { break; }
      al = select(uv.x, uv.y, vert); d = edge - 0.018; o = inw; q = vec3f(0.07, 0.14, 0.011);
      gs = s + 80u + u32(dot(inw, vec2f(1.0, 2.0)) + 3.0); k = smoothstep(0.0, 0.06, abs(ed.x - ed.y));
    }
    let G = sgGather(al, d, q.x, q.y, q.z, t, gs, 0);
    wr += vec3f(abs(o.yx) * G.x + o * G.y, G.z) * k;
  }
  tone *= 1.0 - 0.22 * exp(-max(dst - hw, 0.0) / 0.018) + select(0.0, 0.04, dst < 5.0);
  if (quilt) {
    //                                                                                                   
    let p = vec2f(uv.x + uv.y, uv.x - uv.y) / 0.2;
    let Q = sgPillow(fract(p), vec2i(floor(p)), t, s + 500u);
    g += vec2f(Q.x + Q.y, Q.x - Q.y) * 0.7071;
    let qv = clamp(Q.z / 0.0025, -1.0, 1.0);
    return vec4f(g, tone * (1.02 + qv * 0.14 - 0.1 * saturate(-qv) + (fsH(floor(p).x, floor(p).y, P.s) - 0.5) * 0.14), Q.z);
  }
  //                               
  let a = sgSpan(uv.x, P.su, 0.0, P.ext.x); let b = sgSpan(uv.y, P.sv, 0.0, P.ext.y);
  let C = sgR(vec2i(i32(a.z), i32(b.z)), s + 40u);
  let ab = vec2f(a.x, b.x); let q = ab * 2.0 - 1.0; let q2 = q + (C - 0.5) * 0.7 * (1.0 - q * q);
  let pr = max(1.0 - q2 * q2, vec2f(0.0));
  let L = max(vec2f(a.y, b.y), vec2f(0.05)); let lm = min(L.x, L.y);
  let win = smoothstep(0.0, 0.3, min(min(a.x, 1.0 - a.x), min(b.x, 1.0 - b.x)));
  let amp = select(0.06, 0.04, plain) * min(1.0, lm / 0.3) * (0.5 + 0.9 * fract(C.x * 7.7 + C.y * 3.1));
  g += -4.0 * q2 * pr.yx / L * amp * win;
  tone *= 1.0 + (pr.x * pr.y - 0.44) * amp * 6.0 * win;
  //                                                                 
  let m = ab * L; let diag = length(L); let w0 = clamp(lm * 0.075, 0.014, 0.034);
  let win2 = smoothstep(0.0, 0.03, min(min(m.x, L.x - m.x), min(m.y, L.y - m.y)));
  for (var k = 0; k < 6; k++) {
    let cn = k / 2 + select(0, 1, k >= 4); let R = sgR(vec2i(i32(a.z) * 8 + k, i32(b.z)), s + 41u); let R2 = sgR(vec2i(i32(a.z) * 8 + k, i32(b.z)), s + 42u);
    let ci = select(cn, 3 - cn, C.x > 0.5); let sec = (k & 1) == 1;
    if (R2.x > select(select(1.0, 0.7, k >= 2), 0.45, k >= 4)) { continue; }
    let hi = vec2f(f32(ci & 1), f32(ci >> 1)); let sg = 1.0 - 2.0 * hi;
    let an = atan2(L.y, L.x) + select(0.0, select(-0.4, 0.4, R.y > 0.5), sec) + (R.x - 0.5) * 0.5;
    let len = diag * select(0.5 + 0.35 * R2.y, 0.35 + 0.2 * R2.y, sec);
    wr += sgFold(m, hi * L + sg * 0.01, vec2f(cos(an), sin(an)) * sg, len, w0 * (0.8 + 0.4 * R.y), w0 * select(1.0, -0.8, sec) * (0.85 + 0.5 * R2.y), (R2.x - 0.5) * 0.5, t) * win2;
  }
  let fine = wr * calm;
  let fv = clamp(fine.z / 0.01, -1.0, 1.0);
  g += fine.xy;
  tone *= 1.03 + 0.14 * fv - 0.16 * saturate(-fv);
  //                                                                     
  let rub = smoothstep(0.45, 0.8, sgN(uv * vec2f(6.0, 14.0), s + 300u));
  tone *= select(1.02 - rub * 0.08, 0.94 + (saturate(fv) + rub * 0.5) * 0.2, P.dark);
  return vec4f(g, tone, fine.z);
}

//                                                                                   
fn sgFine(L: u32, p: vec2f, t: f32) -> vec4f {
  var g = vec2f(0.0); var c = 1.0; var m = 0.0;
  //                                                          
  var wp = p; var wn = 256.0; var wrep = 2.0; var wup = 1.0; var wa = 0.00018; var wk = 0.9; var wsw = false;
  var gq = vec4f(0.0, 9.0, 0.02, 0.04); var gh = 0.0; var gs = 0u; var gper = 20; var gax = vec2f(1.0, 0.0); var gnr = vec2f(0.0, 1.0);
  var sq = vec3f(p.x, 9.0, 0.00075); var sp = 0.005; var sax = vec2f(1.0, 0.0); var snr = vec2f(0.0, 1.0);
  var post = 0u; var y = 0.0;
  let seg = sgT(p, vec2f(4.0, 4.0), 91u);
  if (L < 2u) {
    if (L == 1u) {
      wn = 320.0; wa = 0.00015;
      let gp = (fract(wp / 0.008 + 0.5) - 0.5) * 0.008; let kr = sgK(0.006, t);
      let rx = sgLn(gp.x, 0.0006, t); let ry = sgLn(gp.y, 0.0006, t);
      g += -clamp(gp / 0.0007, vec2f(-1.0), vec2f(1.0)) * vec2f(rx, ry) * 0.3 * kr; c *= 1.0 + (max(rx, ry) - 0.28) * 0.06 * kr;
    }
  } else if (L == 2u) {
    wn = 360.0; wrep = 4.0; wup = 2.0; wa = 0.0001; wk = 0.6;
    let q = vec2f(p.x + p.y, p.x - p.y) / 0.2; let S = 0.14142;
    let sx = (fract(q + 0.5) - 0.5) * S; let nx = abs(sx.x) < abs(sx.y);
    let d = select(sx.y, sx.x, nx); let al = select(q.x, q.y, nx);
    let ax = select(vec2f(0.7071, 0.7071), vec2f(0.7071, -0.7071), nx); let nr = select(vec2f(0.7071, -0.7071), vec2f(0.7071, 0.7071), nx);
    let li = u32(sgWr(vec2i(i32(floor(select(q.y, q.x, nx) + 0.5)), 0), vec2i(2, 1)).x);
    gq = vec4f(al * S, abs(d), S / 6.0, 0.04); gh = 0.0018 * smoothstep(0.0, 0.012, abs(select(sx.x, sx.y, nx))); gs = 70u + li * 4u + select(0u, 1u, d > 0.0) + select(0u, 2u, nx); gper = 12;
    gax = ax; gnr = nr * sign(d);
    sq = vec3f(al * S, d, 0.00075); sp = S / 28.0; sax = ax; snr = nr;
  } else if (L == 4u) {
    //                                           
    let i = i32(p.y / 0.1); y = p.y - (f32(i) + 0.5) * 0.1; post = 1u + u32(i);
    wp = p.yx; wn = 320.0; wrep = 4.0; wup = 2.0; wa = 0.00016; wk = 0.7; wsw = true;
    let hw = 0.02; let v = clamp(y / hw, -1.0, 1.0);
    let k1 = sgK(0.004, t); let k2 = sgK(0.016, t) * (1.0 - 0.7 * k1);
    let x = p.x + v * v * 0.002; let r1 = x / 0.004 * SG_TAU; let r2 = x / 0.016 * SG_TAU;
    g.x += cos(r1) * 0.35 * k1 + cos(r2) * 0.32 * k2; c *= 1.0 + sin(r1) * 0.13 * k1 + sin(r2) * 0.15 * k2;
    let kc = sgK(0.005, t); let cp = y / 0.008 * SG_TAU;
    g.y += sin(cp) * 0.08 * kc; c *= 1.02 - cos(cp) * 0.04 * kc - 0.16 * sgLn(abs(y) - 0.0136, 0.0014, t);
    let ev = hw - abs(y); let sv = ev / max(0.0018, t);
    g.y -= sign(y) * exp(-sv * sv) * 0.5 * sgK(0.005, t);
    c *= 1.03 - smoothstep(0.55, 0.8, seg) * 0.16 * (0.6 + 0.8 * v * v);
    if (i == 1) { sq = vec3f(p.x, ev - 0.0055, 0.001); snr = vec2f(0.0, -sign(y)); }
    if (i == 2) { sq = vec3f(p.x, abs(y) - 0.0072, 0.0006); sp = 0.004; snr = vec2f(0.0, sign(y)); }
  } else if (L == 7u) {
    //                                                        
    wn = 320.0; wa = 0.0001; wk = 0.8;
    let u = p.x / 0.025; let ph = u * SG_TAU; let k = sgK(0.025, t); let h = sin(ph) * 0.5 + 0.5;
    let dw = (fract(u + 0.25) - 0.5) * 0.025; let kw = sgK(0.006, t); let wire = exp(-dw * dw / 2.5e-6) * kw;
    let bunch = sin(p.x / SG_T * SG_TAU);
    g = vec2f(cos(ph) * (0.75 + 0.2 * bunch) * k - dw / 0.0016 * wire * 0.8, 0.0);
    gq = vec4f(p.y, abs(dw) - 0.001, 0.02, 0.0125); gh = 0.002; gs = 900u + u32(i32(floor(u + 0.25)) % 16) * 2u + select(0u, 1u, dw > 0.0); gax = vec2f(0.0, 1.0); gnr = vec2f(sign(dw), 0.0);
    c = (1.0 + (h - 0.5) * (0.55 + 0.12 * bunch) * k + (wire - 0.11 * kw) * 0.45) * (1.03 - smoothstep(0.5, 0.8, seg) * 0.14 * (1.3 - h));
    m = mix(1.0, h, k);
  } else if (L == 3u) { wn = 256.0; wrep = 4.0; wup = 2.0; wa = 0.00016; wk = 1.2; }
  else { wn = 0.0; }

  if (wn > 0.0) { var W = sgWeave(wp, wn, wrep, wup, wa, t, 7u + L); if (wsw) { W = W.yxz; } g += W.xy; c *= 1.0 + W.z * wk; }
  if (gh > 0.0) { let G = sgGather(gq.x, gq.y, gq.z, gq.w, gh, t, gs, gper); g += gax * G.x + gnr * G.y; c *= 1.0 + G.z / max(gh, 0.001) * 0.1; }

  if (post == 3u) {
    let Pz = 0.004; let zw = 0.0035; let k = sgK(Pz, t);
    var best = 1.0; var zg = vec2f(0.0); var zs = 1.0;
    for (var j = 0; j < 2; j++) {
      let sg = f32(j) * 2.0 - 1.0; let yy = y * sg; let u = (fract(p.x / Pz + 0.5 * f32(j)) - 0.5) * Pz;
      let d = min(sgBox(vec2f(u, yy + zw * 0.15), vec2f(Pz * 0.27, zw * 0.26), Pz * 0.15),
        sgBox(vec2f(u, yy - zw * 0.45), vec2f(Pz * mix(0.18, 0.27, smoothstep(0.1 * zw, 0.5 * zw, yy)), zw * 0.52), Pz * 0.08));
      if (d < best) { best = d; let rim = 1.0 - smoothstep(0.0, Pz * 0.15, -d);
        zg = vec2f(-u / (Pz * 0.28) * (0.5 + rim), -(yy - zw * 0.25) / zw * (0.4 + rim) * sg);
        zs = 1.2 - 0.3 * (1.0 - smoothstep(0.0, zw * 0.16, abs(yy - zw * 0.12))) - 0.6 * abs(u) / Pz; }
    }
    let band = sgCov(abs(y) - zw, t); let tooth = sgCov(best, t);
    m = mix(band * 0.6, tooth, k);
    c = mix(c, mix(1.0, mix(0.45, zs * 1.3, tooth), k), max(band, m)); g = mix(g, zg * tooth * k, max(band, m));
  }
  if (L == 5u) {
    //                                          
    let hook = p.y > 0.2 && p.x < 0.2; let foam = p.y > 0.2 && p.x >= 0.2;
    let n = select(select(250.0, 320.0, hook), 128.0, foam); let w = SG_T / n; let k = sgK(w * 1.5, t);
    c = 1.0 + (sgT(p, vec2f(36.0), 52u) - 0.5) * 0.3 * sgK(0.01, t) + (sgT(p, vec2f(10.0), 53u) - 0.5) * 0.2;
    if (k > 0.0) {
      let q = p / w; let c0 = floor(q); var best = 0.0; var gg = vec2f(0.0);
      for (var j = 0; j < 9; j++) {
        let cc = c0 + vec2f(f32(j % 3 - 1), f32(j / 3 - 1)); let A = sgR(sgWr(vec2i(cc), vec2i(i32(n))), 51u);
        let l = q - cc - 0.5 - (A - 0.5) * select(0.7, 0.15, hook);
        if (foam) { let v = saturate(1.0 - length(l) / (0.35 + 0.3 * A.x)); if (v > best) { best = v; gg = l * 1.5; } }
        else {
          let an = select(A.x * SG_TAU, (A.x - 0.5) * 0.6, hook); let mm = sgRot(l, -an) * vec2f(1.0, 1.6); let rr = length(mm);
          let v = saturate(1.0 - abs(rr - 0.4) / 0.22) * smoothstep(-0.4, 0.1, mm.x) * (0.6 + 0.6 * A.y);
          if (v > best) { best = v; gg = -sgRot(mm / max(rr, 0.01), an) * sign(rr - 0.4) * 1.1; }
        }
      }
      g = gg * k; c *= 1.0 + select((best - 0.25) * 1.1, (0.2 - best) * 1.2, foam) * k;
    }
  }
  if (L == 6u) {
    //             
    let vv = p.y / 0.005 + sin(p.x / SG_T * SG_TAU) * 0.4; let wf = fract(vv) - 0.5; let k = sgK(0.005, t);
    let prof = sqrt(max(1.0 - wf * wf * 4.0, 0.0)); let r = sgR(sgWr(vec2i(i32(floor(vv)), 3), vec2i(80, 9)), 81u).x - 0.5;
    c = mix(1.0, (0.6 + 0.52 * prof) * (1.0 + 0.3 * r), k); g = vec2f(0.0, -wf * 1.4 * k);
    let tf = (fract(p.x / 0.05) - 0.5) * 0.05; m = sgLn(tf, 0.0022, t);
    c *= 1.035 - exp(-tf * tf / 1e-4) * 0.1; g = mix(g, vec2f(-tf / 0.002 * 0.5, 0.0), m);
  }
  if (sq.y < 1.0) {
    let S = sgStitch(sq.x, sq.y, sp, sq.z, t);
    c *= 1.0 - S.y * 0.8; g = g * (1.0 - S.x) + sax * S.z + snr * S.w;
    if (post == 3u) { c = mix(c, 1.5, S.x); } else { m = S.x; }
  }
  return vec4f(g, c, m);
}

fn detail(a: vec2f, texel: f32, layer: u32) -> vec4f {
  let t = max(texel, 1e-4);
  let hd = tx_layout(0u);
  var o = vec4f(0.0, 0.0, 1.0, 0.0); var w = 0.5;
  if (hd.w < 0.5) { o = sgFine(layer, a, t); w = o.w; }
  else {
    let cell = vec2u(clamp(a / ${f(CELL)}, vec2f(0.0), vec2f(${f(GN - 1)})));
    let ci = cell.y * ${GN}u + cell.x;
    let id = u32(tx_layout(u32(hd.y) + ci / 4u)[ci % 4u]);
    if (id > 0u) {
      let b = u32(hd.z) + (id - 1u) * ${PER}u;
      let r0 = tx_layout(b); let r1 = tx_layout(b + 1u); let r2 = tx_layout(b + 2u);
      let code = r2.z % 20.0;
      o = sgCloth(a - r0.xy, t, SgP(r0.zw, vec4f(r1.xyz, -9.0), vec4f(r2.xy, -9.0, -9.0), u32(r1.w), code == 10.0, r2.z >= 20.0, code % 10.0));
      w = 0.5 + o.w * 50.0;
    }
  }
  return vec4f(0.5 + 0.5 * clamp(o.xy / ${f(SLOPE)}, vec2f(-1.0), vec2f(1.0)), o.z * 0.5, w);
}
`;
export { FINE, FT, GEN, SLOPE };
