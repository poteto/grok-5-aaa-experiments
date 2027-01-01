export const LIB = /* wgsl */ `
struct LQ {
  p: vec3f,      //
  n: vec3f,      //
  sn: vec3f,     //
  uv: vec2f,     //
  col: vec3f,    //
  m: vec4f,      //
  ex: vec2f,     //
  ao: f32, seed: f32, aux: f32,
  mat: u32,      //
  kind: u32,     //
  g0: vec4f, g1: vec4f, //
  lo: vec3f, hi: vec3f, //
  edgeD: f32,    //
  convex: f32,   //
  seam: f32,     //
  open: f32,     //
  sp: f32,       //
  T: vec3f, B: vec3f, //
  tag: f32,      //
};
struct LR {
  h: f32,        //
  off: vec3f,    //
  cav: f32,      //
  alb: f32,      //
  rough: f32,    //
  coat: f32,     //
  keep: f32,     //
  lit: f32,      //
};
fn lr0() -> LR {
  var r: LR; r.h = 0.0; r.off = vec3f(0); r.cav = 1.0; r.alb = 1.0; r.rough = 0.0; r.coat = 0.0; r.keep = 1.0;
  r.lit = 1.0; return r;
}

fn lsat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn lss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
//
fn lband(s: f32, sp: f32) -> f32 { return lss(1.5 * sp, 3.5 * sp, s); }
fn lhu(x: u32) -> u32 {
  var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v;
}
fn lh2(c: vec2i) -> f32 {
  return f32(lhu((bitcast<u32>(c.x) * 1597334677u) ^ lhu(bitcast<u32>(c.y))) & 0xffffffu) / 16777216.0;
}
fn lh3(c: vec3i) -> f32 {
  return f32(lhu((bitcast<u32>(c.x) * 1597334677u) ^ lhu((bitcast<u32>(c.y) * 3812015801u) ^ lhu(bitcast<u32>(c.z)))) & 0xffffffu) / 16777216.0;
}
fn lh22(c: vec2i) -> vec2f {
  let a = lhu((bitcast<u32>(c.x) * 1597334677u) ^ lhu(bitcast<u32>(c.y))); let b = lhu(a);
  return vec2f(f32(a & 0xffffu), f32(b & 0xffffu)) / 65536.0;
}
fn lh33(c: vec3i) -> vec3f {
  let a = lhu((bitcast<u32>(c.x) * 1597334677u) ^ lhu((bitcast<u32>(c.y) * 3812015801u) ^ lhu(bitcast<u32>(c.z))));
  let b = lhu(a); let d = lhu(b); return vec3f(f32(a & 0xffffu), f32(b & 0xffffu), f32(d & 0xffffu)) / 65536.0;
}
//
fn ln2(p: vec2f) -> f32 { let i = vec2i(floor(p)); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(lh2(i), lh2(i + vec2i(1, 0)), w.x), mix(lh2(i + vec2i(0, 1)), lh2(i + vec2i(1, 1)), w.x), w.y);
}
fn ln3(p: vec3f) -> f32 { let i = vec3i(floor(p)); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lh3(i), lh3(i + vec3i(1, 0, 0)), w.x), mix(lh3(i + vec3i(0, 1, 0)), lh3(i + vec3i(1, 1, 0)), w.x), w.y),
    mix(mix(lh3(i + vec3i(0, 0, 1)), lh3(i + vec3i(1, 0, 1)), w.x), mix(lh3(i + vec3i(0, 1, 1)), lh3(i + vec3i(1, 1, 1)), w.x), w.y), w.z);
}
fn lfbm2(p: vec2f, o: i32) -> f32 {
  var a = 0.5; var s = 0.0; var t = 0.0; var q = p;
  for (var k = 0; k < min(o, 6); k++) {
    s += a * ln2(q); t += a; a *= 0.5; q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 17.3;
  }
  return s / t;
}
fn lfbm3(p: vec3f, o: i32) -> f32 {
  var a = 0.5; var s = 0.0; var t = 0.0; var q = p;
  for (var k = 0; k < min(o, 6); k++) {
    s += a * ln3(q); t += a; a *= 0.5; q = q * 2.03 + vec3f(17.1, 9.7, 3.3);
  }
  return s / t;
}
//
fn lvor2(p: vec2f) -> vec3f { let i = vec2i(floor(p)); let f = fract(p); var r = vec3f(9.0, 9.0, 0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let o = vec2i(x, y); let d = length(vec2f(o) + lh22(i + o) - f);
      if (d < r.x) { r = vec3f(d, r.x, lh2(i + o + vec2i(71, 13))); } else if (d < r.y) { r.y = d; } } } return r; }
fn lvor3(p: vec3f) -> vec3f { let i = vec3i(floor(p)); let f = fract(p); var r = vec3f(9.0, 9.0, 0.0);
  for (var z = -1; z <= 1; z++) {
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let o = vec3i(x, y, z); let d = length(vec3f(o) + lh33(i + o) - f);
        if (d < r.x) { r = vec3f(d, r.x, lh3(i + o + vec3i(71, 13, 5))); } else if (d < r.y) { r.y = d; } } } } return r; }
//
fn lsh(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z);
}
fn lsh2(p: vec2f) -> vec2f {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
fn lsoff(seed: f32) -> vec2f { return fract(vec2f(seed * 7.31 + 0.13, seed * 3.17 + 0.71) * vec2f(1.0, 1.618)); }
fn lgrav(wp: vec3f, wn: vec3f) -> vec2f {
  let a = vec2f(0.9659, 0.2588); let b = vec2f(-0.2588, 0.9659);
  return vec2f(select(dot(wp.xz, a), dot(wp.xz, b), abs(dot(wn.xz, a)) > abs(dot(wn.xz, b))), wp.y);
}
//
fn lmip(sp: f32, tile: f32) -> f32 { return clamp(log2(max(sp / tile * 1024.0, 1.0)), 0.0, 9.0); }
`;
