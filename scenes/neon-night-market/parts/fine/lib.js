export const LIB = /* wgsl */ `
const TAU = 6.2831853;
const PI = 3.14159265;

fn hu(x: u32) -> u32 { var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }
fn h2u(c: vec2i, s: u32) -> u32 { return hu((bitcast<u32>(c.x) * 1597334677u) ^ hu(bitcast<u32>(c.y) * 3812015801u + s * 2654435761u)); }
fn hf(c: vec2i, s: u32) -> f32 { return f32(h2u(c, s) >> 8u) / 16777216.0; }
fn hv(c: vec2i, s: u32) -> vec4f {
  let a = h2u(c, s); let b = hu(a ^ 0x9e3779b9u);
  return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0;
}
fn wr(c: vec2i, n: vec2i) -> vec2i { return ((c % n) + n) % n; }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn sq(x: f32) -> f32 { return x * x; }
fn rot(a: f32) -> mat2x2f { let c = cos(a); let s = sin(a); return mat2x2f(c, s, -s, c); }

//
fn fade(size: f32, tx: f32) -> f32 { return ss(1.0, 3.0, size / tx); }
//
fn line(d: f32, w: f32, tx: f32) -> f32 { let W = max(w, tx); return sat((W * 0.5 + tx * 0.5 - abs(d)) / tx) * (w / W); }

var<private> PER: f32 = 0.0; //
fn cellId(c: vec2i, n: vec2i) -> vec2i { if (PER > 0.0) { return wr(c, n); } return c; }
fn cells(size: vec2f) -> vec2i { if (PER > 0.0) { return max(vec2i(round(vec2f(PER) / size)), vec2i(1)); } return vec2i(1); }
fn cellSz(size: vec2f) -> vec2f { if (PER > 0.0) { return vec2f(PER) / vec2f(cells(size)); } return size; }

fn grad(c: vec2i, n: vec2i, s: u32) -> vec2f { let a = hf(wr(c, n), s) * TAU; return vec2f(cos(a), sin(a)); }
fn gn(p: vec2f, n: vec2i, s: u32) -> f32 {
  let q = p * vec2f(n); let i = vec2i(floor(q)); let f = q - floor(q);
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(grad(i, n, s), f);
  let b = dot(grad(i + vec2i(1, 0), n, s), f - vec2f(1, 0));
  let c = dot(grad(i + vec2i(0, 1), n, s), f - vec2f(0, 1));
  let d = dot(grad(i + vec2i(1, 1), n, s), f - vec2f(1, 1));
  return 1.6 * mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}
fn fbm2(p: vec2f, n: vec2i, oct: i32, s: u32) -> f32 {
  var a = 0.5; var t = 0.0; var m = n; var nn = 0.0;
  for (var i = 0; i < 7; i++) { if (i >= oct) { break; } t += a * gn(p + f32(i) * 0.137, m, s + u32(i) * 17u); nn += a * a; a *= 0.5; m *= 2; }
  return t / sqrt(nn);
}
fn g0(c: vec2i, s: u32) -> vec2f { let a = hf(c, s) * TAU; return vec2f(cos(a), sin(a)); }
//
fn nz(p: vec2f, size: vec2f, s: u32) -> f32 {
  if (PER > 0.0) { return gn(p / PER, cells(size), s); }
  let q = p / size; let i = vec2i(floor(q)); let f = q - floor(q);
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(g0(i, s), f); let b = dot(g0(i + vec2i(1, 0), s), f - vec2f(1, 0));
  let c = dot(g0(i + vec2i(0, 1), s), f - vec2f(0, 1)); let d = dot(g0(i + vec2i(1, 1), s), f - vec2f(1, 1));
  return 1.6 * mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}
//
fn fb(p: vec2f, size: vec2f, oct: i32, tx: f32, s: u32) -> f32 {
  var a = 0.6; var t = 0.0; var m = size;
  for (var i = 0; i < 6; i++) { if (i >= oct) { break; }
    let k = fade(min(m.x, m.y), tx); if (k <= 0.0) { break; }
    t += a * k * nz(p + f32(i) * 17.3, m, s + u32(i) * 17u); a *= 0.55; m *= 0.5; }
  return t;
}

`;
