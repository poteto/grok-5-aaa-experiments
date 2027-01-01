export const COMMON = /* wgsl */ `
diagnostic(off, derivative_uniformity);
struct Solid { c: vec3f, info: u32, q: vec4f, h: vec3f, seed: u32, tx: f32, tz: f32, aux: u32, pitch: f32 }
struct Mat { col: vec4f, emi: vec4f } //                         
struct Light { p: vec4f, col: vec4f, e: vec4f } //                                                
struct Frame {
  vp: mat4x4f,
  pvp: mat4x4f,     //                                               
  right: vec4f,     //       
  up: vec4f,        //       
  fwd: vec4f,       //       
  cam: vec4f,       //                     
  camDelta: vec4f,  //                            
  res: vec4f,       //            
  jit: vec4f,       //                                     
  sun: vec4f,       //               
  sunCol: vec4f,
  planet: vec4f,
  misc: vec4f,      //                                                        
  lod: vec4f,       //                                               
  sh0: mat4x4f, sh1: mat4x4f, sh2: mat4x4f,
  shInfo: vec4f,
  volMin: vec4f, volInv: vec4f,
  vol2Min: vec4f, vol2Inv: vec4f,
  grp: array<vec4f, 64>,   //                                                     
  lights: array<Light, 32>,
  mats: array<Mat, 32>,
  sh3: mat4x4f,    //                                   
  fill: vec4f,     //                                       
};

fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn hsh(a: u32, b: u32) -> u32 { return pcg(a ^ pcg(b + 0x9E3779B9u)); }
fn rnd(a: u32, b: u32) -> f32 { return f32(hsh(a, b) >> 8u) / 16777216.0; }
fn qrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn qinv(q: vec4f) -> vec4f { return vec4f(-q.xyz, q.w); }
fn qmul(a: vec4f, b: vec4f) -> vec4f { return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
fn qFromBasis(x: vec3f, y: vec3f, z: vec3f) -> vec4f {
  let tr = x.x + y.y + z.z;
  if (tr > 0.0) { let s = sqrt(tr + 1.0) * 2.0; return vec4f((y.z - z.y) / s, (z.x - x.z) / s, (x.y - y.x) / s, 0.25 * s); }
  if (x.x > y.y && x.x > z.z) { let s = sqrt(max(1.0 + x.x - y.y - z.z, 1e-8)) * 2.0; return vec4f(0.25 * s, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s); }
  if (y.y > z.z) { let s = sqrt(max(1.0 + y.y - x.x - z.z, 1e-8)) * 2.0; return vec4f((y.x + x.y) / s, 0.25 * s, (z.y + y.z) / s, (z.x - x.z) / s); }
  let s = sqrt(max(1.0 + z.z - x.x - y.y, 1e-8)) * 2.0; return vec4f((z.x + x.z) / s, (z.y + y.z) / s, 0.25 * s, (x.y - y.x) / s);
}
fn sKind(s: Solid) -> u32 { return s.info & 7u; }
fn sMat(s: Solid) -> u32 { return (s.info >> 3u) & 63u; }
fn sGrp(s: Solid) -> u32 { return (s.info >> 9u) & 63u; }
fn sRec(s: Solid) -> u32 { return (s.info >> 15u) & 31u; }
fn sFaces(s: Solid) -> u32 { return (s.info >> 20u) & 63u; }

struct Hit { t: f32, n: vec3f }

//                                                     
fn clipPlane(ro: vec3f, rd: vec3f, n: vec3f, d: f32, tt: ptr<function, vec2f>, nn: ptr<function, vec3f>) {
  let den = dot(n, rd); let num = d - dot(n, ro);
  if (abs(den) < 1e-12) { if (num < 0.0) { (*tt).y = -1e30; } return; }
  let t = num / den;
  if (den < 0.0) { if (t > (*tt).x) { (*tt).x = t; *nn = n; } } else { (*tt).y = min((*tt).y, t); }
}
fn hitSolid(s: Solid, ro: vec3f, rd: vec3f) -> Hit {
  let k = sKind(s); let h = s.h;
  var o: Hit; o.t = -1.0; o.n = vec3f(0, 1, 0);
  if (k == 0u && (s.info & (1u << 29u)) != 0u) { //                                       
    var tt = vec2f(-1e30, 1e30); var nn = vec3f(0, 1, 0); let kx = s.tx * h.x;
    clipPlane(ro, rd, vec3f(0, 1, 0), h.y, &tt, &nn); clipPlane(ro, rd, vec3f(0, -1, 0), h.y, &tt, &nn);
    clipPlane(ro, rd, vec3f(0, 0, 1), h.z, &tt, &nn); clipPlane(ro, rd, vec3f(0, 0, -1), h.z, &tt, &nn);
    clipPlane(ro, rd, vec3f(1, 0, -kx), h.x, &tt, &nn); clipPlane(ro, rd, vec3f(-1, 0, -kx), h.x, &tt, &nn);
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
    clipPlane(ro, rd, vec3f(0, 1, 0), h.y, &tt, &nn);
    clipPlane(ro, rd, vec3f(0, -1, 0), h.y, &tt, &nn);
    let kx = (1.0 - s.tx) * h.x / (2.0 * h.y); let dx = 0.5 * (1.0 + s.tx) * h.x;
    let kz = (1.0 - s.tz) * h.z / (2.0 * h.y); let dz = 0.5 * (1.0 + s.tz) * h.z;
    clipPlane(ro, rd, vec3f(1, kx, 0), dx, &tt, &nn);
    clipPlane(ro, rd, vec3f(-1, kx, 0), dx, &tt, &nn);
    clipPlane(ro, rd, vec3f(0, kz, 1), dz, &tt, &nn);
    clipPlane(ro, rd, vec3f(0, kz, -1), dz, &tt, &nn);
    if (tt.x > tt.y || tt.y < 0.0) { return o; }
    o.t = tt.x; o.n = normalize(nn); return o;
  }
  if (k == 4u) { //                                                 
    var tt = vec2f(-1e30, 1e30); var nn = vec3f(0, 1, 0);
    clipPlane(ro, rd, vec3f(0, 1, 0), h.y, &tt, &nn);
    clipPlane(ro, rd, vec3f(0, -1, 0), h.y, &tt, &nn);
    let m = 0.5 * (1.0 + s.tx); let sl = 0.5 * (1.0 - s.tx) / h.y;
    clipPlane(ro, rd, vec3f(1.0 / h.x, sl, 0), m, &tt, &nn);
    clipPlane(ro, rd, vec3f(-1.0 / h.x, sl, 0), m, &tt, &nn);
    clipPlane(ro, rd, vec3f(0, sl, 1.0 / h.z), m, &tt, &nn);
    clipPlane(ro, rd, vec3f(0, sl, -1.0 / h.z), m, &tt, &nn);
    let c = 2.0 - s.tz;
    clipPlane(ro, rd, vec3f(1.0 / h.x, sl * c, 1.0 / h.z), m * c, &tt, &nn);
    clipPlane(ro, rd, vec3f(-1.0 / h.x, sl * c, 1.0 / h.z), m * c, &tt, &nn);
    clipPlane(ro, rd, vec3f(1.0 / h.x, sl * c, -1.0 / h.z), m * c, &tt, &nn);
    clipPlane(ro, rd, vec3f(-1.0 / h.x, sl * c, -1.0 / h.z), m * c, &tt, &nn);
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
// Order-independent tie break for coplanar solids: a few low bits of the stored depth come from the solid's content.
fn tieDepth(s: Solid, z: f32) -> u32 {
  let k = pcg(s.seed ^ (s.info * 2654435761u) ^ bitcast<u32>(s.h.x) ^ (bitcast<u32>(s.h.y * s.h.z) * 31u));
  return (bitcast<u32>(z) & 0xffffff00u) | (k & 255u);
}
fn solidRadius(s: Solid) -> f32 { if (sKind(s) == 3u) { return max(s.h.x, max(s.h.y, s.h.z)); } return length(extOf(s)); }
fn solidExt(s: Solid) -> vec3f { return extOf(s); }
fn extOf(s: Solid) -> vec3f { let k = sKind(s); if ((s.info & (1u << 29u)) != 0u) { return s.h * vec3f(1.0 + abs(s.tx) * s.h.z, 1.0, 1.0); } if (k == 1u) { return s.h * vec3f(max(1.0, s.tx), 1.0, max(1.0, s.tz)); } if (k == 2u || k == 4u) { let e = max(1.0, s.tx); return s.h * vec3f(e, 1.0, e); } return s.h; }
//                                                                       
struct Chain { on: bool, arc: f32, refx: f32, refz: f32, seed: u32, y0: f32, y1: f32, idx: f32, has0: bool, has1: bool, e0: vec4f, e1: vec4f, tp: f32, total: f32, sm: f32 }
fn chainOf(a: Solid, b: Solid) -> Chain {
  var c: Chain; c.on = true; c.arc = a.c.x; c.refx = a.c.y; c.refz = a.c.z; c.seed = a.info;
  c.y0 = a.h.x; c.y1 = a.h.y; c.idx = a.h.z; c.has0 = (a.seed & 1u) != 0u; c.has1 = (a.seed & 2u) != 0u;
  c.e0 = vec4f(a.tx, a.tz, a.q.xy); c.e1 = vec4f(b.c.xy, a.q.zw); c.sm = f32((a.seed >> 2u) & 1u); c.tp = a.pitch; c.total = b.c.z; return c;
}
fn chainY(c: Chain, xz: vec2f, hi: bool) -> f32 { if (hi) { return c.y1 - dot(c.e1.xy, xz); } return c.y0 - dot(c.e0.xy, xz); }
fn chainT(c: Chain, p: vec3f) -> f32 { let a = chainY(c, p.xz, false); let b = chainY(c, p.xz, true); return clamp((p.y - a) / max(b - a, 1e-3), 0.0, 1.0); }
//                                                            
fn bendN(c: Chain, p: vec3f, n: vec3f) -> vec3f {
  let e = mix(c.e0, c.e1, chainT(c, p)) * c.sm; let l = max(length(n.xz), 1e-4);
  let dy = -dot(e.xy, n.xz) - (e.z * n.x * n.x + e.w * n.z * n.z) / l;
  return normalize(vec3f(n.x + n.y * e.x, n.y + dy, n.z + n.y * e.y));
}
`;
