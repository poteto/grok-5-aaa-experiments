//
export default `
struct U { bw: u32, bh: u32, stride: u32, mode: u32, w: u32, h: u32, ch: u32, pad: u32 };
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<uniform> u: U;
var<private> P: array<vec4f, 16>;
var<private> V: array<f32, 16>;
var<private> K: array<u32, 16>;
var<private> KB: array<u32, 16>;
fn fit1(a: f32, b: f32) -> f32 {
  var e = 0.0; let eight = a > b; let n = select(5.0, 7.0, eight);
  let k = n / select(b - a, 1.0, a == b);
  for (var i = 0; i < 16; i++) {
    let v = V[i]; let t = clamp(round((v - a) * k), 0.0, n);
    let q = u32(t);
    var d = (a + (b - a) * t / n) - v; d *= d;
    var c = select(select(q + 1u, 1u, q == u32(n)), 0u, q == 0u);
    if (!eight) {
      if (v * v < d) { d = v * v; c = 6u; }
      let w = (255.0 - v) * (255.0 - v); if (w < d) { d = w; c = 7u; }
    }
    K[i] = c; e += d;
  }
  return e;
}
fn bc4(c: u32) -> vec2u {
  var lo = 255.0; var hi = 0.0; var l2 = 255.0; var h2 = 0.0;
  for (var i = 0; i < 16; i++) { let v = P[i][c]; V[i] = v; lo = min(lo, v); hi = max(hi, v); if (v > 0.0 && v < 255.0) { l2 = min(l2, v); h2 = max(h2, v); } }
  var A = hi; var B = lo;
  if (lo == hi) { return vec2u(u32(lo) | (u32(lo) << 8u), 0u); }
  var best = fit1(A, B); KB = K;
  var a = A; var b = B;
  for (var it = 0; it < 2; it++) {
    if (best < 2.0) { break; }
    var aa = 0.0; var bb = 0.0; var ab = 0.0; var ax = 0.0; var bx = 0.0;
    for (var i = 0; i < 16; i++) { let t = clamp(round((V[i] - a) / (b - a) * 7.0), 0.0, 7.0) / 7.0; let s = 1.0 - t; aa += s * s; bb += t * t; ab += s * t; ax += s * V[i]; bx += t * V[i]; }
    let det = aa * bb - ab * ab; if (det < 1e-4) { break; }
    a = clamp(round((ax * bb - bx * ab) / det), 0.0, 255.0); b = clamp(round((bx * aa - ax * ab) / det), 0.0, 255.0);
    if (a <= b) { break; }
    let e = fit1(a, b); if (e < best) { best = e; A = a; B = b; KB = K; } else { break; }
  }
  if ((lo == 0.0 || hi == 255.0) && best > 4.0) {
    if (l2 > h2) { l2 = 0.0; h2 = 0.0; }
    let e = fit1(l2, h2); if (e < best) { best = e; A = l2; B = h2; KB = K; }
  }
  var r = vec2u(u32(A) | (u32(B) << 8u), 0u);
  for (var i = 0u; i < 16u; i++) { let s = 16u + 3u * i; if (s < 32u) { r.x |= KB[i] << s; if (s > 29u) { r.y |= KB[i] >> (32u - s); } } else { r.y |= KB[i] << (s - 32u); } }
  return r;
}
fn q565(v: vec3f) -> vec3u { return vec3u(round(clamp(v, vec3f(), vec3f(255.0)) / 255.0 * vec3f(31.0, 63.0, 31.0))); }
fn e565(q: vec3u) -> vec3f { return vec3f(vec3u((q.x << 3u) | (q.x >> 2u), (q.y << 2u) | (q.y >> 4u), (q.z << 3u) | (q.z >> 2u))); }
fn p565(q: vec3u) -> u32 { return (q.x << 11u) | (q.y << 5u) | q.z; }
fn bc1() -> vec2u {
  var m = vec3f(); for (var i = 0; i < 16; i++) { m += P[i].xyz; } m /= 16.0;
  var c0 = vec3f(); var c1 = vec3f(); var c2 = vec3f();
  for (var i = 0; i < 16; i++) { let d = P[i].xyz - m; c0 += d * d.x; c1 += d * d.y; c2 += d * d.z; }
  var ax = select(select(c2, c1, c1.y >= c2.z), c0, c0.x >= max(c1.y, c2.z));
  for (var k = 0; k < 5; k++) { let l = length(ax); if (l < 1e-5) { ax = vec3f(); break; } ax /= l; ax = vec3f(dot(c0, ax), dot(c1, ax), dot(c2, ax)); }
  let l = length(ax);
  if (l < 1e-5) { let q = p565(q565(m)); return vec2u(q | (q << 16u), 0u); }
  ax /= l;
  var lo = 1e9; var hi = -1e9;
  for (var i = 0; i < 16; i++) { let t = dot(P[i].xyz - m, ax); lo = min(lo, t); hi = max(hi, t); }
  var a = m + ax * lo; var b = m + ax * hi;
  for (var it = 0; it < 2; it++) {
    let d = b - a; let l2 = max(dot(d, d), 1e-3);
    var aa = 0.0; var bb = 0.0; var ab = 0.0; var x = vec3f(); var y = vec3f();
    for (var i = 0; i < 16; i++) { let t = clamp(round(dot(P[i].xyz - a, d) / l2 * 3.0), 0.0, 3.0) / 3.0; let s = 1.0 - t; aa += s * s; bb += t * t; ab += s * t; x += s * P[i].xyz; y += t * P[i].xyz; }
    let det = aa * bb - ab * ab; if (det < 1e-3) { break; }
    a = (x * bb - y * ab) / det; b = (y * aa - x * ab) / det;
  }
  var qa = q565(a); var qb = q565(b);
  var ca = p565(qa); var cb = p565(qb);
  if (ca == cb) { return vec2u(ca | (cb << 16u), 0u); }
  if (ca < cb) { let t = qa; qa = qb; qb = t; let s = ca; ca = cb; cb = s; }
  let A = e565(qa); let d = e565(qb) - A; let l2 = dot(d, d);
  var bits = 0u;
  for (var i = 0u; i < 16u; i++) { let t = u32(clamp(round(dot(P[i].xyz - A, d) / l2 * 3.0), 0.0, 3.0)); bits |= select(select(t + 1u, 1u, t == 3u), 0u, t == 0u) << (2u * i); }
  return vec2u(ca | (cb << 16u), bits);
}
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.bw || g.y >= u.bh) { return; }
  let pair = u.mode == 2u;
  let z = select(g.z, g.z >> 1u, pair);
  for (var i = 0u; i < 16u; i++) {
    let c = min(vec2u(g.x * 4u + (i & 3u), g.y * 4u + (i >> 2u)), vec2u(u.w - 1u, u.h - 1u));
    P[i] = round(textureLoad(src, c, z, 0) * 255.0);
  }
  let o = (g.z * u.bh + g.y) * u.stride + g.x;
  if (u.mode == 3u) { let r = bc1(); dst[o * 2u] = r.x; dst[o * 2u + 1u] = r.y; return; }
  if (u.mode == 0u) {
    for (var i = 0u; i < 16u; i++) { let c = vec2u(g.x * 4u + (i & 3u), g.y * 4u + (i >> 2u)); if (c.x < u.w && c.y < u.h) { dst[(g.z * u.h + c.y) * u.stride + c.x] = pack4x8unorm(P[i] / 255.0); } }
    return;
  }
  let c = select(u.ch, (g.z & 1u) * 2u, pair);
  let r = bc4(c); let s = bc4(c + 1u);
  dst[o * 4u] = r.x; dst[o * 4u + 1u] = r.y; dst[o * 4u + 2u] = s.x; dst[o * 4u + 3u] = s.y;
}
`;
