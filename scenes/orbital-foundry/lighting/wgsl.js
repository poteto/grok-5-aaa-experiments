//
export const LT_MATH = /* wgsl */ `
const LT_PI = 3.14159265;
fn ltPcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
var<private> ltRs: u32;
fn ltRnd() -> f32 { ltRs = ltPcg(ltRs); return f32(ltRs >> 8u) / 16777216.0; }
fn ltLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn ltMax(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)); }
fn ltRot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn ltOnb(n: vec3f) -> mat3x3f { let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x*n.y*a; return mat3x3f(vec3f(1.0+s*n.x*n.x*a, s*b, -s*n.x), vec3f(b, s+n.y*n.y*a, -n.y), n); }
fn ltCos(n: vec3f, u: vec2f) -> vec3f { let r = sqrt(u.x); let p = 2.0*LT_PI*u.y; return ltOnb(n) * vec3f(r*cos(p), r*sin(p), sqrt(max(0.0, 1.0-u.x))); }
fn ltPack(c0: vec3f) -> u32 { //                   
  let c = clamp(c0, vec3f(0.0), vec3f(30000.0)); let m = ltMax(c);
  if (m < 1e-6) { return 1u << 9u; }
  var e = clamp(i32(floor(log2(m))) + 1, -15, 16);
  var s = exp2(f32(9 - e)); if (i32(round(m*s)) >= 512) { e += 1; s *= 0.5; }
  let q = min(vec3u(round(c*s)), vec3u(511u));
  return max(q.x | (q.y << 9u) | (q.z << 18u) | (u32(e + 15) << 27u), 512u);
}
fn ltUnpack(v: u32) -> vec3f { return vec3f(f32(v & 511u), f32((v >> 9u) & 511u), f32((v >> 18u) & 511u)) * exp2(f32(i32(v >> 27u) - 24)); }
//                               
fn ltOct(d: vec3f) -> vec2f {
  var p = d.xz / (abs(d.x) + abs(d.y) + abs(d.z));
  if (d.y < 0.0) { p = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)); }
  return p * 0.5 + 0.5;
}
fn ltUnoct(uv: vec2f) -> vec3f {
  let f = uv * 2.0 - 1.0; var d = vec3f(f.x, 1.0 - abs(f.x) - abs(f.y), f.y);
  let t = max(-d.y, 0.0); d.x += select(t, -t, d.x >= 0.0); d.z += select(t, -t, d.z >= 0.0);
  return normalize(d);
}
`;

export const LT_TRACE = (g, b) => /* wgsl */ `
struct LtNode { lo: vec3f, first: u32, hi: vec3f, cnt: u32 }
struct LtPrim { c: vec3f, info: u32, q: vec4f, h: vec3f, alb: u32, tx: f32, tz: f32, aux: u32, em: u32 }
struct LtHit { t: f32, n: vec3f }
struct LtRay { t: f32, id: u32, n: vec3f, back: bool }
@group(${g}) @binding(${b}) var<storage, read> ltNodes: array<LtNode>;
@group(${g}) @binding(${b + 1}) var<storage, read> ltPrims: array<LtPrim>;
//                                                     
fn ltClip(ro: vec3f, rd: vec3f, n: vec3f, d: f32, tt: ptr<function, vec2f>, nn: ptr<function, vec3f>) {
  let den = dot(n, rd); let num = d - dot(n, ro);
  if (abs(den) < 1e-12) { if (num < 0.0) { (*tt).y = -1e30; } return; }
  let t = num / den;
  if (den < 0.0) { if (t > (*tt).x) { (*tt).x = t; *nn = n; } } else { (*tt).y = min((*tt).y, t); }
}
fn ltHitSolid(s: LtPrim, ro: vec3f, rd: vec3f) -> LtHit {
  let k = (s.info & 7u); let h = s.h;
  var o: LtHit; o.t = -1.0; o.n = vec3f(0, 1, 0);
  if (k == 0u && (s.info & (1u << 29u)) != 0u) { //                                       
    var tt = vec2f(-1e30, 1e30); var nn = vec3f(0, 1, 0); let kx = s.tx * h.x;
    ltClip(ro, rd, vec3f(0, 1, 0), h.y, &tt, &nn); ltClip(ro, rd, vec3f(0, -1, 0), h.y, &tt, &nn);
    ltClip(ro, rd, vec3f(0, 0, 1), h.z, &tt, &nn); ltClip(ro, rd, vec3f(0, 0, -1), h.z, &tt, &nn);
    ltClip(ro, rd, vec3f(1, 0, -kx), h.x, &tt, &nn); ltClip(ro, rd, vec3f(-1, 0, -kx), h.x, &tt, &nn);
    if (tt.x > tt.y || tt.y < 0.0) { return o; }
    o.t = tt.x; o.n = normalize(nn); return o;
  }
  if (k == 0u) {
    let inv = 1.0 / select(rd, vec3f(1e-12), abs(rd) < vec3f(1e-12));
    let t0 = (-h - ro) * inv; let t1 = (h - ro) * inv;
    let tn = min(t0, t1); let tf = max(t0, t1);
    let a = max(max(tn.x, tn.y), tn.z); let b = min(min(tf.x, tf.y), tf.z);
    if (a > b || b < 0.0) { return o; }
    o.t = a;
    if (tn.x >= tn.y && tn.x >= tn.z) { o.n = vec3f(-sign(rd.x), 0, 0); } else if (tn.y >= tn.z) { o.n = vec3f(0, -sign(rd.y), 0); } else { o.n = vec3f(0, 0, -sign(rd.z)); }
    return o;
  }
  if (k == 1u) {
    var tt = vec2f(-1e30, 1e30); var nn = vec3f(0, 1, 0);
    ltClip(ro, rd, vec3f(0, 1, 0), h.y, &tt, &nn);
    ltClip(ro, rd, vec3f(0, -1, 0), h.y, &tt, &nn);
    let kx = (1.0 - s.tx) * h.x / (2.0 * h.y); let dx = 0.5 * (1.0 + s.tx) * h.x;
    let kz = (1.0 - s.tz) * h.z / (2.0 * h.y); let dz = 0.5 * (1.0 + s.tz) * h.z;
    ltClip(ro, rd, vec3f(1, kx, 0), dx, &tt, &nn);
    ltClip(ro, rd, vec3f(-1, kx, 0), dx, &tt, &nn);
    ltClip(ro, rd, vec3f(0, kz, 1), dz, &tt, &nn);
    ltClip(ro, rd, vec3f(0, kz, -1), dz, &tt, &nn);
    if (tt.x > tt.y || tt.y < 0.0) { return o; }
    o.t = tt.x; o.n = normalize(nn); return o;
  }
  if (k == 4u) { //                                                 
    var tt = vec2f(-1e30, 1e30); var nn = vec3f(0, 1, 0);
    ltClip(ro, rd, vec3f(0, 1, 0), h.y, &tt, &nn);
    ltClip(ro, rd, vec3f(0, -1, 0), h.y, &tt, &nn);
    let m = 0.5 * (1.0 + s.tx); let sl = 0.5 * (1.0 - s.tx) / h.y;
    ltClip(ro, rd, vec3f(1.0 / h.x, sl, 0), m, &tt, &nn);
    ltClip(ro, rd, vec3f(-1.0 / h.x, sl, 0), m, &tt, &nn);
    ltClip(ro, rd, vec3f(0, sl, 1.0 / h.z), m, &tt, &nn);
    ltClip(ro, rd, vec3f(0, sl, -1.0 / h.z), m, &tt, &nn);
    let c = 2.0 - s.tz;
    ltClip(ro, rd, vec3f(1.0 / h.x, sl * c, 1.0 / h.z), m * c, &tt, &nn);
    ltClip(ro, rd, vec3f(-1.0 / h.x, sl * c, 1.0 / h.z), m * c, &tt, &nn);
    ltClip(ro, rd, vec3f(1.0 / h.x, sl * c, -1.0 / h.z), m * c, &tt, &nn);
    ltClip(ro, rd, vec3f(-1.0 / h.x, sl * c, -1.0 / h.z), m * c, &tt, &nn);
    if (tt.x > tt.y || tt.y < 0.0) { return o; }
    o.t = tt.x; o.n = normalize(nn); return o;
  }
  //                                                    
  var p = ro / h; let d = rd / h;
  let dd = dot(d, d);
  let tc = -dot(p, d) / dd;
  p = p + d * tc;
  if (k == 3u) {
    let B = dot(p, d); let C = dot(p, p) - 1.0; let disc = B * B - dd * C;
    if (disc < 0.0) { return o; }
    let sq = sqrt(disc); let t = (-B - sq) / dd;
    if ((-B + sq) / dd + tc < 0.0) { return o; }
    o.t = t + tc; o.n = normalize((p + d * t) / h); return o;
  }
  // k == 2 cone: r(y) = m + sl*y
  let m = 0.5 * (1.0 + s.tx); let sl = 0.5 * (s.tx - 1.0);
  let r0 = m + sl * p.y; let rdl = sl * d.y;
  let A = dot(d.xz, d.xz) - rdl * rdl;
  let B = dot(p.xz, d.xz) - r0 * rdl;
  let C = dot(p.xz, p.xz) - r0 * r0;
  var ya = -1e30; var yb = 1e30;
  if (abs(d.y) > 1e-12) { let t0 = (-1.0 - p.y) / d.y; let t1 = (1.0 - p.y) / d.y; ya = min(t0, t1); yb = max(t0, t1); } else if (abs(p.y) > 1.0) { return o; }
  var best = 1e30; var cap = false;
  if (abs(A) < 1e-14) {
    if (C <= 0.0) { best = ya; cap = true; }
  } else {
    let disc = B * B - A * C;
    if (A > 0.0) {
      if (disc < 0.0) { return o; }
      let sq = sqrt(disc); let a = (-B - sq) / A; let b = (-B + sq) / A;
      if (max(a, ya) > min(b, yb)) { return o; }
      if (ya > a) { best = ya; cap = true; } else { best = a; }
    } else {
      if (m + sl * (p.y + d.y * ya) > 0.0 && length((p + d * ya).xz) <= m + sl * (p.y + d.y * ya)) { best = ya; cap = true; }
      else if (disc >= 0.0) {
        let sq = sqrt(disc); let b = max((-B - sq) / A, (-B + sq) / A);
        if (b >= ya && b <= yb && (p.y + d.y * b) * sl + m >= 0.0) { best = b; } else { return o; }
      } else { return o; }
    }
  }
  if (best + tc < 0.0 || best > 1e29) { return o; }
  let hp = p + d * best;
  o.t = best + tc;
  if (cap) { o.n = vec3f(0, -sign(d.y), 0); }
  else { let l = max(length(hp.xz), 1e-6); let nn = vec3f(hp.x / l, -sl, hp.z / l); o.n = normalize(nn / h); }
  return o;
}
fn ltBox(n: LtNode, o: vec3f, inv: vec3f, tm: f32) -> f32 {
  let a = (n.lo - o) * inv; let b = (n.hi - o) * inv; let l = min(a, b); let h = max(a, b);
  let t0 = max(max(l.x, l.y), max(l.z, 0.0)); let t1 = min(min(h.x, h.y), min(h.z, tm));
  return select(1e30, t0, t0 <= t1);
}
//                                                                                                                   
fn ltTrace(o: vec3f, d: vec3f, tmax: f32, anyHit: bool) -> LtRay {
  var r = LtRay(tmax, 0xffffffffu, vec3f(0, 1, 0), false);
  let inv = 1.0 / select(d, vec3f(1e-8), abs(d) < vec3f(1e-8));
  var stk: array<u32, 32>; var sp = 0; var ni = 0u;
  if (ltBox(ltNodes[0], o, inv, r.t) > 1e29) { return r; }
  for (var it = 0; it < 400; it++) {
    let n = ltNodes[ni];
    if (n.cnt > 0u) {
      for (var k = 0u; k < min(n.cnt, 16u); k++) {
        let id = n.first + k; let s = ltPrims[id];
        if ((s.info & 7u) == 7u) {
          let e1 = s.q.xyz; let e2 = s.h; let p = cross(d, e2); let det = dot(e1, p);
          if (abs(det) < 1e-12) { continue; }
          let idt = 1.0 / det; let tv = o - s.c; let uu = dot(tv, p) * idt; if (uu < 0.0 || uu > 1.0) { continue; }
          let qv = cross(tv, e1); let vv = dot(d, qv) * idt; if (vv < 0.0 || uu + vv > 1.0) { continue; }
          let t = dot(e2, qv) * idt;
          if (t > 0.0 && t < r.t) { let nn = normalize(cross(e1, e2)); let bk = det < 0.0; r = LtRay(t, id, select(nn, -nn, bk), bk && s.aux == 0u); if (anyHit) { return r; } }
        } else {
          let iq = vec4f(-s.q.xyz, s.q.w);
          let h = ltHitSolid(s, ltRot(iq, o - s.c), ltRot(iq, d));
          if (h.t > 0.0 && h.t < r.t) { r = LtRay(h.t, id, normalize(ltRot(s.q, h.n)), false); if (anyHit) { return r; } }
        }
      }
    } else {
      var a = n.first; var b = a + 1u;
      var ta = ltBox(ltNodes[a], o, inv, r.t); var tb = ltBox(ltNodes[b], o, inv, r.t);
      if (ta > tb) { let ti = a; a = b; b = ti; let tf = ta; ta = tb; tb = tf; }
      if (ta < 1e29) { if (tb < 1e29 && sp < 32) { stk[sp] = b; sp++; } ni = a; continue; }
    }
    if (sp == 0) { break; }
    sp--; ni = stk[sp];
  }
  return r;
}

//                                                                                                  
fn ltFastSolid(s: LtPrim, ro: vec3f, rd: vec3f) -> LtHit {
  let k = s.info & 7u; let h = s.h;
  if (k == 2u || k == 3u) { return ltHitSolid(s, ro, rd); }
  var o: LtHit; o.t = -1.0;
  //                                                       
  var ka = 0.0; var kb = 0.0; var wa = h.x; var wb = h.z; var A = vec3f(ro.x, ro.z, ro.y); var D = vec3f(rd.x, rd.z, rd.y); var cap = h.y; var skin = false;
  if (k == 1u) { ka = (1.0 - s.tx) * h.x / (2.0 * h.y); wa = 0.5 * (1.0 + s.tx) * h.x; kb = (1.0 - s.tz) * h.z / (2.0 * h.y); wb = 0.5 * (1.0 + s.tz) * h.z; }
  else if (k == 4u) { let m = 0.5 * (1.0 + s.tx); let sl = 0.5 * (s.tx - 1.0) / h.y; ka = sl * h.x; kb = sl * h.z; wa = m * h.x; wb = m * h.z; }
  else if ((s.info & (1u << 29u)) != 0u) { skin = true; ka = -s.tx * h.x; A = vec3f(ro.x, ro.y, ro.z); D = rd; cap = h.z; wb = h.y; }
  let sg = vec4f(1, -1, 1, -1); let K = vec4f(ka, ka, kb, kb);
  var den = sg * D.xxyy + K * D.z; let num = vec4f(wa, wa, wb, wb) - (sg * A.xxyy + K * A.z);
  let par = abs(den) < vec4f(1e-10); if (any(par & (num < vec4f(0)))) { return o; }
  den = select(den, vec4f(1e-10), par);
  let t = num / den; let inn = den < vec4f(0);
  let tn = select(select(vec4f(-1e30), t, inn), vec4f(-1e30), par); let tf = select(select(t, vec4f(1e30), inn), vec4f(1e30), par);
  let ic = 1.0 / select(D.z, 1e-10, abs(D.z) < 1e-10); let c0 = (-cap - A.z) * ic; let c1 = (cap - A.z) * ic;
  let side = max(max(tn.x, tn.y), max(tn.z, tn.w));
  let a = max(side, min(c0, c1)); let b = min(min(min(tf.x, tf.y), min(tf.z, tf.w)), max(c0, c1));
  if (a > b || b < 0.0) { return o; }
  var m = vec3f(0, 0, -sign(D.z));
  if (side >= a) { if (side == tn.x) { m = vec3f(1, 0, ka); } else if (side == tn.y) { m = vec3f(-1, 0, ka); } else if (side == tn.z) { m = vec3f(0, 1, kb); } else { m = vec3f(0, -1, kb); } }
  o.t = a; o.n = normalize(select(m.xzy, m, skin));
  return o;
}
//                                                                                                                   
fn ltTraceL(o: vec3f, d: vec3f, tmax: f32, anyHit: bool) -> LtRay {
  var r = LtRay(tmax, 0xffffffffu, vec3f(0, 1, 0), false);
  let inv = 1.0 / select(d, vec3f(1e-8), abs(d) < vec3f(1e-8));
  var stk: array<u32, 32>; var sp = 0; var ni = 0u;
  if (ltBox(ltNodes[0], o, inv, r.t) > 1e29) { return r; }
  for (var it = 0; it < 128; it++) {
    let n = ltNodes[ni];
    if (n.cnt > 0u) {
      for (var k = 0u; k < min(n.cnt, 16u); k++) {
        let id = n.first + k; let s = ltPrims[id];
        if ((s.info & 7u) == 7u) {
          let e1 = s.q.xyz; let e2 = s.h; let p = cross(d, e2); let det = dot(e1, p);
          if (abs(det) < 1e-12) { continue; }
          let idt = 1.0 / det; let tv = o - s.c; let uu = dot(tv, p) * idt; if (uu < 0.0 || uu > 1.0) { continue; }
          let qv = cross(tv, e1); let vv = dot(d, qv) * idt; if (vv < 0.0 || uu + vv > 1.0) { continue; }
          let t = dot(e2, qv) * idt;
          if (t > 0.0 && t < r.t) { let nn = normalize(cross(e1, e2)); let bk = det < 0.0; r = LtRay(t, id, select(nn, -nn, bk), bk && s.aux == 0u); if (anyHit) { return r; } }
        } else {
          let iq = vec4f(-s.q.xyz, s.q.w);
          let h = ltFastSolid(s, ltRot(iq, o - s.c), ltRot(iq, d));
          if (h.t > 0.0 && h.t < r.t) { r = LtRay(h.t, id, normalize(ltRot(s.q, h.n)), false); if (anyHit) { return r; } }
        }
      }
    } else {
      var a = n.first; var b = a + 1u;
      var ta = ltBox(ltNodes[a], o, inv, r.t); var tb = ltBox(ltNodes[b], o, inv, r.t);
      if (ta > tb) { let ti = a; a = b; b = ti; let tf = ta; ta = tb; tb = tf; }
      if (ta < 1e29) { if (tb < 1e29 && sp < 32) { stk[sp] = b; sp++; } ni = a; continue; }
    }
    if (sp == 0) { break; }
    sp--; ni = stk[sp];
  }
  return r;
}
fn ltVisL(o: vec3f, d: vec3f, t: f32) -> f32 { return select(0.0, 1.0, ltTraceL(o, d, t, true).id == 0xffffffffu); }
fn ltVis(o: vec3f, d: vec3f, t: f32) -> f32 { return select(0.0, 1.0, ltTrace(o, d, t, true).id == 0xffffffffu); }
//                                    
fn ltInside(o: vec3f) -> bool {
  var stk: array<u32, 32>; var sp = 1; stk[0] = 0u;
  for (var it = 0; it < 200; it++) {
    if (sp == 0) { break; }
    sp--; let n = ltNodes[stk[sp]];
    if (any(o < n.lo) || any(o > n.hi)) { continue; }
    if (n.cnt > 0u) {
      for (var k = 0u; k < min(n.cnt, 16u); k++) {
        let s = ltPrims[n.first + k]; if ((s.info & 7u) == 7u) { continue; }
        let iq = vec4f(-s.q.xyz, s.q.w);
        let lo = ltRot(iq, o - s.c); let t1 = ltHitSolid(s, lo, vec3f(0.36, 0.48, 0.8)).t;
        if (t1 < 0.0 && (t1 != -1.0 || ltHitSolid(s, lo, vec3f(-0.8, 0.36, -0.48)).t != -1.0) && (t1 != -1.0 || ltHitSolid(s, lo, vec3f(-0.8, 0.36, -0.48)).t < 0.0)) { return true; }
      }
    } else if (sp < 30) { stk[sp] = n.first; stk[sp + 1] = n.first + 1u; sp += 2; }
  }
  return false;
}
`;

//
export const LT_UNIF = /* wgsl */ `
struct LtLevel { mn: vec4f, dim: vec4u }   // mn.w = cell; dim.w = probe grid offset
struct LtLight { a: vec4f, b: vec4f, c: vec4f, d: vec4f } //                                                                                                         
struct LtU {
  lv: array<LtLevel, 8>,
  cnt: vec4u,     //                                          
  sun: vec4f,     //               
  sunC: vec4f,    //                         
  job: vec4u,     //                         
  g0: vec4f,      //                                          
  g1: vec4f,      //                                                       
  grid: vec4f,    //                      
  gridD: vec4u,   //                       
  grpC: array<vec4f, 16>, //                               
  pr: array<LtLevel, 2>,  //                     
};
`;

//
export const LT_ENV = (g, b) => /* wgsl */ `
@group(${g}) @binding(${b}) var ltEnvT: texture_2d_array<f32>;
@group(${g}) @binding(${b + 1}) var ltEnvS: sampler;
fn ltEnvL(d: vec3f, l: i32) -> vec3f { return textureSampleLevel(ltEnvT, ltEnvS, ltOct(d), i32(ltU.sun.w) * 6 + l, 0.0).rgb * ltU.sunC.w; }
fn ltEnv(d: vec3f, rough: f32) -> vec3f { let x = clamp(rough, 0.0, 1.0) * 4.0; let i = min(i32(x), 3); return mix(ltEnvL(d, i), ltEnvL(d, i + 1), x - f32(i)); }
fn ltEnvIrr(n: vec3f) -> vec3f { return ltEnvL(n, 5); }
`;

export const LT_LIGHTFN = /* wgsl */ `
struct LtLs { l: vec3f, dist: f32, E: vec3f }   //                                  
//                                                                                                                                  
fn ltSample(L: LtLight, x: vec3f, n: vec3f) -> LtLs {
  let a = L.a.xyz - x; let r2 = L.b.w * L.b.w; let seg = L.b.xyz - L.a.xyz; let sl = length(seg);
  var o: LtLs; o.E = vec3f(0); o.l = vec3f(0, 1, 0); o.dist = 0.0;
  var q = a; var k = 0.0;
  if (sl > 1e-3) {
    let s0 = clamp(-dot(a, seg) / (sl * sl), 0.0, 1.0); let near = a + seg * s0;
    if (dot(near, near) > L.a.w * L.a.w) { return o; }
    let ax = seg / sl; let t0 = -dot(a, ax); let pp = a + ax * t0; let hh = max(length(pp), max(L.b.w, 0.05));
    let th0 = atan(-t0 / hh); let th1 = atan((sl - t0) / hh);
    k = (th1 - th0) / (hh * sl);
    //                                                                
    let tm = t0 + hh * tan(0.5 * (th0 + th1));
    q = pp + ax * (clamp(tm + dot(n, ax) * hh * 0.5, 0.0, sl) - t0);
    o.dist = length(q); k = min(k, 1.0 / max(r2, 1e-4));
  } else {
    let d2 = dot(a, a); if (d2 > L.a.w * L.a.w) { return o; }
    o.dist = sqrt(d2); k = 1.0 / (d2 + r2);
  }
  o.l = q / max(o.dist, 1e-4);
  var x4 = o.dist / L.a.w; x4 *= x4; let w = clamp(1.0 - x4 * x4, 0.0, 1.0); k *= w * w;
  if (L.d.w > -1.5) { k *= smoothstep(L.d.w, mix(L.d.w, 1.0, 0.5), -dot(o.l, L.d.xyz)); }
  o.E = L.c.rgb * k;
  return o;
}
`;
//
//
export const LT_CACHE = (g, b) => /* wgsl */ `
@group(${g}) @binding(${b}) var<storage, read> ltTab: array<u32>;
@group(${g}) @binding(${b + 1}) var<storage, read> ltCells: array<vec4u>;
fn ltFind(l: u32, c: vec3i) -> u32 {
  if (any(c < vec3i(0)) || any(c >= vec3i(ltU.lv[l].dim.xyz))) { return 0xffffffffu; }
  let key = ((l << 27u) | (u32(c.x) << 18u) | (u32(c.y) << 9u) | u32(c.z)) + 1u;
  var h = ltPcg(key) & ltU.cnt.y;
  for (var i = 0; i < 24; i++) { let k = ltTab[h * 2u]; if (k == key) { return ltTab[h * 2u + 1u]; } if (k == 0u) { break; } h = (h + 1u) & ltU.cnt.y; }
  return 0xffffffffu;
}
fn ltWord(c: vec4u, d: vec4u, i: u32) -> u32 { if (i < 4u) { return c[i]; } return d[i - 4u]; }
//                                                                          
fn ltCube(ci: u32, n: vec3f) -> vec4f {
  let c = ltCells[ci * 3u]; let d = ltCells[ci * 3u + 1u]; let e = ltCells[ci * 3u + 2u];
  let w = n * n; var acc = vec4f(0); var bounce = vec2f(0);
  for (var a = 0u; a < 3u; a++) {
    let i = a * 2u + select(0u, 1u, n[a] < 0.0);
    let v = ltWord(c, d, i);
    if (v != 0u) {
      acc += vec4f(ltUnpack(v), 1.0) * w[a];
      let r4 = unpack4x8unorm(e[i >> 1u]); let rr = select(r4.xy, r4.zw, (i & 1u) == 1u); bounce += rr * rr * w[a];
    }
  }
  ltLastResp = bounce * unpack2x16float(d.z); ltLastOpen = unpack4x8unorm(d.w).x * acc.w;
  return acc;
}
var<private> ltLastResp: vec2f;
var<private> ltLastOpen: f32;
var<private> ltOpenAcc: f32;
fn ltResp() -> vec3f { return ltU.grpC[0].rgb * ltLastResp.x + ltU.grpC[1].rgb * ltLastResp.y; }
struct LtIrr { E: vec3f, resp: vec3f, w: f32, open: f32 }
fn ltFetch(ci: u32, n: vec3f, wt: f32, acc: ptr<function, vec4f>, rs: ptr<function, vec3f>) {
  let v = ltCube(ci, n); *acc += v * wt;
  *rs += ltResp() * wt; ltOpenAcc += ltLastOpen * wt;
}
fn ltLevelIrr(l: u32, p: vec3f, n: vec3f, acc: ptr<function, vec4f>, rs: ptr<function, vec3f>) {
  let L = ltU.lv[l]; let g = (p - L.mn.xyz) / L.mn.w - 0.5; let b = vec3i(floor(g)); let f = g - floor(g);
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); let t = select(1.0 - f, f, o == vec3i(1));
    let wt = t.x * t.y * t.z; if (wt < 0.01) { continue; }
    let ci = ltFind(l, b + o); if (ci != 0xffffffffu) { ltFetch(ci, n, wt, acc, rs); }
  }
}
fn ltEdge(L: LtLevel, p: vec3f) -> f32 { let g = (p - L.mn.xyz) / L.mn.w; let e = min(g, vec3f(L.dim.xyz) - g); return min(e.x, min(e.y, e.z)); }
//                                                                         
fn ltProbe(p: vec3f, n: vec3f) -> vec3f {
  var out = ltEnvIrr(n) * ltU.g0.x;
  for (var j = 1; j >= 0; j--) {
    let L = ltU.pr[j]; if (L.dim.x == 0u) { continue; }
    let e = smoothstep(0.0, min(3.0, 0.2 * f32(L.dim.x)), ltEdge(L, p)); if (e <= 0.0) { continue; }
    let g = clamp((p - L.mn.xyz) / L.mn.w - 0.5, vec3f(0), vec3f(L.dim.xyz) - 1.001); let b = vec3u(g); let f = fract(g);
    var acc = vec4f(0); var rs = vec3f(0);
    for (var k = 0u; k < 8u; k++) { let o = vec3u(k & 1u, (k >> 1u) & 1u, (k >> 2u) & 1u); let t = select(1.0 - f, f, o == vec3u(1u)); let c = b + o;
      ltFetch(L.dim.w + (c.z * L.dim.y + c.y) * L.dim.x + c.x, n, t.x * t.y * t.z, &acc, &rs); }
    if (acc.w > 0.05) { out = mix(out, (acc.rgb + rs) / acc.w, e * min(1.0, acc.w * 4.0)); }
  }
  return out;
}
//                                                                                                         
var<private> ltDbg: vec3f;
fn ltIrradiance(p: vec3f, n: vec3f) -> LtIrr { ltDbg = vec3f(0);
  var acc = vec4f(0); var rs = vec3f(0); var left = 1.0; var E = vec3f(0); var R = vec3f(0); var op = 0.0;
  for (var l = 0u; l < ltU.cnt.x; l++) {
    let L = ltU.lv[l]; let e = smoothstep(0.5, 4.0, ltEdge(L, p)); if (e <= 0.0) { continue; }
    acc = vec4f(0); rs = vec3f(0); ltOpenAcc = 0.0;
    ltLevelIrr(l, p + n * L.mn.w * 0.1, n, &acc, &rs);
    //                                                                                 
    if (acc.w < 0.1 && l == 0u) { ltLevelIrr(l, p - n * L.mn.w * 0.9, n, &acc, &rs); }
    let take = left * e * smoothstep(0.0, 0.12, acc.w);
    ltDbg[min(l, 2u)] += take; if (take > 0.0) { E += acc.rgb / acc.w * take; R += rs / acc.w * take; op += ltOpenAcc / acc.w * take; left -= take; }
    if (left < 0.01) { break; }
  }
  if (left >= 0.01) { E += ltProbe(p, n) * left; }
  return LtIrr(E, R, 1.0 - left, op + left * 0.8);
}
//                                           
fn ltIrr1(p: vec3f, n: vec3f) -> vec3f {
  for (var l = 0u; l < ltU.cnt.x; l++) {
    let L = ltU.lv[l]; let ci = ltFind(l, vec3i(floor((p + n * L.mn.w * 0.08 - L.mn.xyz) / L.mn.w)));
    if (ci != 0xffffffffu) { let v = ltCube(ci, n); if (v.w > 0.2) { return (v.rgb + ltResp()) / v.w; } }
  }
  return ltEnvIrr(n) * ltU.g0.x * 0.5;
}
`;
