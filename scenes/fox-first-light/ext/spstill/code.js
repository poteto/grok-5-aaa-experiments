const CODEC = `
// q: x = log2 of the nearest depth kept, y = steps per octave, z = lowest exponent
fn skEnc(c0: vec3f, q: vec4f, dz: f32) -> u32 {
  let c = clamp(select(c0, vec3f(0.0), c0 != c0), vec3f(0.0), vec3f(exp2(q.z + 15.99)));
  let m = max(max(c.r, c.g), max(c.b, 1e-9));
  var e = clamp(floor(log2(m)) - q.z, 0.0, 15.0);
  var d = exp2(e + q.z - 7.0);
  if (floor(m / d + 0.5) >= 256.0 && e < 15.0) { d *= 2.0; e += 1.0; }
  let v = min(floor(c / d + dz), vec3f(255.0));
  let b = min(floor(c.b / d * 0.5 + dz), 127.0);
  return u32(v.x) | (u32(v.y) << 8u) | (u32(b) << 16u) | (u32(e) << 23u);
}
fn skDec(u: u32, q: vec4f) -> vec3f {
  return vec3f(f32(u & 255u), f32((u >> 8u) & 255u), f32((u >> 16u) & 127u) * 2.0) * exp2(f32((u >> 23u) & 15u) + q.z - 7.0);
}
fn skZEnc(d: f32, q: vec4f) -> u32 { return u32(clamp(round((log2(d) - q.x) * q.y) + 1.0, 1.0, 2047.0)); }
fn skZDec(u: u32, q: vec4f) -> f32 { let k = u & 2047u; return select(exp2(q.x + (f32(k) - 1.0) / q.y), 0.0, k == 0u); }
fn skZ4(u: vec4u, q: vec4f) -> vec4f { let k = u & vec4u(2047u); return select(exp2(q.x + (vec4f(k) - 1.0) / q.y), vec4f(0.0), k == vec4u(0u)); }
`;

export const PROBE = `
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var z: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> res: array<vec4f>;
@group(0) @binding(3) var<uniform> P: vec4f;   // near, exposure, blocks x, blocks y
fn tone(x: vec3f) -> vec3f { let v = max(select(x, vec3f(0.0), x != x), vec3f(0.0)) * P.y; return pow(v / (1.0 + v), vec3f(1.0 / 2.2)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= P.z || f32(g.y) >= P.w) { return; }
  let dim = vec2i(textureDimensions(z));
  var s = vec4f(0.0); var zn = 1e9; var zf = 0.0; var zs = 0.0;
  for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) {
    let q = min(vec2i(g.xy) * 4 + vec2i(i, j), dim - 1);
    let d = textureLoad(z, q, 0);
    if (d > 0.0) { let w = P.x / d; s += vec4f(tone(textureLoad(c, q, 0).rgb), 1.0); zn = min(zn, w); zf = max(zf, w); zs += log2(w); }
  } }
  let k = (g.y * u32(P.z) + g.x) * 2u;
  res[k] = s / 16.0;
  res[k + 1u] = vec4f(select(0.0, zn, s.w > 0.0), zf, select(0.0, exp2(zs / max(s.w, 1.0)), s.w > 0.0), 0.0);
}`;

export const MARK =
  CODEC +
  `
struct V { m: mat4x4f, s: vec4f };   // this view's clip -> other view's clip; other size, table offset, tiles across
struct U { a: V, b: V, p: vec4f, q: vec4f };   // p: tiles across, tiles down, views before, tolerance
@group(0) @binding(0) var z: texture_depth_2d;
@group(0) @binding(1) var<uniform> u: U;
@group(0) @binding(2) var<storage, read> tab: array<u32>;
@group(0) @binding(3) var<storage, read> store: array<vec2u>;
@group(0) @binding(4) var<storage, read_write> res: array<u32>;
fn known(v: V, cl: vec4f, tol: f32) -> bool {
  let c = v.m * cl; if (c.w <= 0.0) { return false; }
  let uv = c.xy / c.w * vec2f(0.5, -0.5) + 0.5; let zz = c.z / c.w;
  if (any(uv < vec2f(0.0)) || any(uv >= vec2f(1.0))) { return false; }
  let q = vec2i(floor(uv * v.s.xy - 0.5));
  var hit = 0;
  for (var k = 0; k < 4; k++) {
    let t = clamp(q + vec2i(k & 1, k >> 1), vec2i(0), vec2i(v.s.xy) - 1);
    let s = tab[u32(v.s.z) + u32(t.y >> 3) * u32(v.s.w) + u32(t.x >> 3)];
    if (s == 0u) { continue; }
    let d = skZDec(store[(s - 1u) * 64u + u32((t.y & 7) * 8 + (t.x & 7))].y, u.q);
    if (d > 0.0 && abs(d - zz) / zz < tol) { hit++; }
  }
  return hit >= 2;
}
var<workgroup> cnt: atomic<u32>;
var<workgroup> any_: atomic<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  let dim = vec2i(textureDimensions(z));
  let q = vec2i(w.xy * 8u + l.xy);
  if (all(q < dim)) {
    let d = textureLoad(z, q, 0);
    if (d > 0.0) {
      atomicAdd(&any_, 1u);
      if (u.p.z > 0.5) {
        let cl = vec4f((f32(q.x) + 0.5) / f32(dim.x) * 2.0 - 1.0, 1.0 - (f32(q.y) + 0.5) / f32(dim.y) * 2.0, d, 1.0);
        let dx = textureLoad(z, min(q + vec2i(1, 0), dim - 1), 0); let dy = textureLoad(z, min(q + vec2i(0, 1), dim - 1), 0);
        let sl = min((abs(dx - d) + abs(dy - d)) / d, 0.05) * 1.5;
        if (!known(u.a, cl, u.p.w + sl) && (u.p.z < 1.5 || !known(u.b, cl, u.p.w + sl))) { atomicAdd(&cnt, 1u); }
      } else { atomicAdd(&cnt, 1u); }
    }
  }
  workgroupBarrier();
  if (li == 0u) { res[w.y * u32(u.p.x) + w.x] = atomicLoad(&cnt) | (atomicLoad(&any_) << 8u); }
}`;

export const CENSUS = `
@group(0) @binding(0) var n: texture_2d<f32>;
@group(0) @binding(1) var z: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> res: array<atomic<u32>>;
@group(0) @binding(3) var col: texture_2d<f32>;
// values well outside 0..1 carry packed data; a little overshoot is only clamped
fn packed(v: f32) -> bool { return v < -0.5 || v > 1.5; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(z); let q = g.xy * 3u + vec2u(g.y % 3u, g.x % 3u);
  if (any(q >= dim)) { return; }
  let d = textureLoad(z, q, 0); if (d <= 0.0) { return; }
  let N = textureLoad(n, q, 0); let c = N.w; let K = textureLoad(col, q, 0);
  atomicAdd(&res[u32(clamp(round(c * 20.0), 0.0, 1020.0))], 1u);
  // side channels that carry more than the compact texel holds
  if (packed(N.z) || packed(K.a) || c < -0.5 || c > 51.0) { atomicAdd(&res[1021], 1u); }
  let k = K.rgb; let m = max(max(k.r, k.g), k.b);
  if (m > 0.0 && m < 1e9) { atomicAdd(&res[1024u + u32(clamp(floor(log2(m)) + 32.0, 0.0, 63.0))], 1u); }
  atomicMax(&res[1022], bitcast<u32>(d));
  atomicMax(&res[1023], ~bitcast<u32>(d));
}`;

export const PACK =
  CODEC +
  `
struct U { p: vec4u, q: vec4f, pal: array<vec4f, 2> };   // p: first slot, count, jobs across, classes
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var n: texture_2d<f32>;
@group(0) @binding(2) var z: texture_depth_2d;
@group(0) @binding(3) var<storage, read> jobs: array<u32>;   // tile x | tile y << 16
@group(0) @binding(4) var<storage, read_write> store: array<vec2u>;
@group(0) @binding(5) var<uniform> U_: U;
fn qn(v: f32, m: f32, dz: f32) -> u32 { return u32(clamp(floor(saturate(v) * m + dz), 0.0, m)); }
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  let j = w.y * U_.p.z + w.x; if (j >= U_.p.y) { return; }
  let t = jobs[j]; let q = vec2i(vec2u(t & 0xffffu, t >> 16u) * 8u + l.xy);
  let wide = U_.q.w > 0.5;
  let o = (U_.p.x + select(j, j * 2u, wide)) * 64u + li;
  let dim = vec2i(textureDimensions(z));
  var d = 0.0; if (all(q < dim)) { d = textureLoad(z, q, 0); }
  if (d <= 0.0) { store[o] = vec2u(0u); return; }
  let C = textureLoad(c, q, 0); let N = textureLoad(n, q, 0);
  if (wide) { store[o + 64u] = vec2u(pack2x16float(vec2f(C.a, N.z)), pack2x16float(vec2f(N.w, 0.0))); }
  let col = C.rgb;
  let dz = 0.25 + 0.5 * fract(52.9829189 * fract(dot(vec2f(q), vec2f(0.06711056, 0.00583715))));
  var ci = 0u; var bd = 1e9;
  for (var i = 0u; i < U_.p.w; i++) { let e = abs(U_.pal[i >> 2u][i & 3u] - N.w); if (e < bd) { bd = e; ci = i; } }
  let A = skEnc(col, U_.q, dz) | (qn(C.a, 31.0, dz) << 27u);
  let B = skZEnc(d, U_.q) | (qn(N.x * 0.5 + 0.5, 127.0, dz) << 11u) | (qn(N.y * 0.5 + 0.5, 127.0, dz) << 18u) | (qn(N.z, 15.0, dz) << 25u) | (ci << 29u);
  store[o] = vec2u(A, B);
}`;

export const look = (G) =>
  CODEC +
  `
struct SkV { toC: mat4x4f, s: vec4f };   // s: size, table offset, tiles across
// k: tolerance, slope, views, reach. x: sharpness, main view, lobe, overshoot. q: codec.
struct SkU { v: array<SkV, 4>, toV: mat4x4f, toP: mat4x4f, scr: vec4f, k: vec4f, m: vec4f, x: vec4f, q: vec4f, pal: array<vec4f, 2> };
@group(${G}) @binding(0) var<uniform> skU: SkU;
@group(${G}) @binding(1) var<storage, read> skTab: array<u32>;
@group(${G}) @binding(2) var<storage, read> skSt: array<vec2u>;
struct SkO { @location(0) c: vec4f, @location(1) v: vec2f, @location(2) n: vec4f };
fn skAt(s: vec4f, t0: vec2i) -> i32 {
  let t = clamp(t0, vec2i(0), vec2i(s.xy) - 1);
  let e = skTab[u32(s.z) + u32(t.y >> 3) * u32(s.w) + u32(t.x >> 3)];
  if (e == 0u) { return -1; }
  return i32((e - 1u) * 64u + u32((t.y & 7) * 8 + (t.x & 7)));
}
fn skT(i: i32) -> vec2u { if (i < 0) { return vec2u(0u); } return skSt[i]; }
fn skC(t: vec2u) -> vec3f { return skDec(t.x, skU.q); }
fn skN(t: vec2u) -> vec4f { return vec4f(f32((t.y >> 11u) & 127u) / 127.0, f32((t.y >> 18u) & 127u) / 127.0, f32((t.y >> 25u) & 15u) / 15.0, f32(t.x >> 27u) / 31.0); }
// wide texels keep ambient share, roughness and class as the host wrote them, one tile further on
fn skX(i: i32, t: vec2u) -> vec3f {
  if (skU.q.w > 0.5 && i >= 0) { let x = skSt[u32(i) + 64u]; return vec3f(unpack2x16float(x.x), unpack2x16float(x.y).x); }
  let n = skN(t); let c = t.y >> 29u; return vec3f(n.w, n.z, skU.pal[c >> 2u][c & 3u]);
}
fn skTap(s: vec4f, t: vec2i, z: f32, tol: f32, alt: vec3f) -> vec3f {
  let v = skT(skAt(s, t));
  let d = skZDec(v.y, skU.q);
  if (d <= 0.0 || abs(d - z) / z > tol) { return alt; }
  return skC(v);
}
@fragment fn skFs(@builtin(position) p: vec4f) -> SkO {
  let cl = vec4f(p.x * skU.scr.z * 2.0 - 1.0, 1.0 - p.y * skU.scr.w * 2.0, p.z, 1.0);
  let slope = min(fwidth(p.z) / max(p.z, 1e-12), 0.05) * skU.k.y;
  let tol = skU.k.x + slope;
  var o: SkO;
  let a = skU.toV * cl; let b = skU.toP * cl;
  o.v = (a.xy / a.w - b.xy / b.w) * vec2f(0.5, -0.5);
  var col = vec3f(0.0); var nn = vec4f(0.0); var cls = 0u; var found = false; var xw = 0.0;
  let nv = i32(skU.k.z);
  for (var vi = 0; vi < nv; vi++) {
    let s = skU.v[vi].s;
    let c = skU.v[vi].toC * cl;
    let iw = 1.0 / max(c.w, 1e-12);
    let z = max(c.z * iw, 1e-12);
    let uv = c.xy * iw * vec2f(0.5, -0.5) + 0.5;
    if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { continue; }
    let hp = uv * s.xy - 0.5; let fl = floor(hp); let f = hp - fl; let b0 = vec2i(fl);
    var i0: i32; var i1: i32; var i2: i32; var i3: i32;
    let l0 = b0 & vec2i(7);
    if (l0.x < 7 && l0.y < 7 && b0.x >= 0 && b0.y >= 0 && b0.x + 1 < i32(s.x) && b0.y + 1 < i32(s.y)) {
      i0 = skAt(s, b0); if (i0 < 0) { continue; }
      i1 = i0 + 1; i2 = i0 + 8; i3 = i0 + 9;
    } else { i0 = skAt(s, b0); i1 = skAt(s, b0 + vec2i(1, 0)); i2 = skAt(s, b0 + vec2i(0, 1)); i3 = skAt(s, b0 + vec2i(1, 1)); }
    let t0 = skT(i0); let t1 = skT(i1); let t2 = skT(i2); let t3 = skT(i3);
    let g = skZ4(vec4u(t0.y, t1.y, t2.y, t3.y), skU.q);
    let e = select(abs(g - z) / z, vec4f(1e9), g <= vec4f(0.0));
    let bw = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) + 0.02;
    let w = select(vec4f(0.0), bw, e < vec4f(tol));
    let ws = w.x + w.y + w.z + w.w;
    if (ws <= 0.0) { continue; }
    var best = t0; var bt = w.x; var bi = i0;
    if (w.y > bt) { best = t1; bt = w.y; bi = i1; }
    if (w.z > bt) { best = t2; bt = w.z; bi = i2; }
    if (w.w > bt) { best = t3; bi = i3; }
    cls = best.y >> 29u;
    if (min(min(w.x, w.y), min(w.z, w.w)) > 0.0) {
      let c0 = skC(t0); let c1 = skC(t1); let c2 = skC(t2); let c3 = skC(t3);
      col = (c0 * w.x + c1 * w.y + c2 * w.z + c3 * w.w) / ws;
      if (skU.x.x > 0.0) {
        // a cubic lookup without its corners keeps fine detail in sharp views
        let kk = skU.x.z; let g1 = 1.0 - f;
        let w0 = kk * f * (-1.0 + f * (2.0 - f)); let w1 = 1.0 + f * f * ((kk - 3.0) + (2.0 - kk) * f);
        let w2 = 1.0 + g1 * g1 * ((kk - 3.0) + (2.0 - kk) * g1); let w3 = kk * g1 * (-1.0 + g1 * (2.0 - g1));
        var acc = c0 * (w1.x * w1.y) + c1 * (w2.x * w1.y) + c2 * (w1.x * w2.y) + c3 * (w2.x * w2.y);
        acc += skTap(s, b0 + vec2i(0, -1), z, tol, c0) * (w1.x * w0.y) + skTap(s, b0 + vec2i(1, -1), z, tol, c1) * (w2.x * w0.y);
        acc += skTap(s, b0 + vec2i(-1, 0), z, tol, c0) * (w0.x * w1.y) + skTap(s, b0 + vec2i(2, 0), z, tol, c1) * (w3.x * w1.y);
        acc += skTap(s, b0 + vec2i(-1, 1), z, tol, c2) * (w0.x * w2.y) + skTap(s, b0 + vec2i(2, 1), z, tol, c3) * (w3.x * w2.y);
        acc += skTap(s, b0 + vec2i(0, 2), z, tol, c2) * (w1.x * w3.y) + skTap(s, b0 + vec2i(1, 2), z, tol, c3) * (w2.x * w3.y);
        let sum = (w1.x + w2.x) * (w1.y + w2.y) + (w1.x + w2.x) * (w0.y + w3.y) + (w0.x + w3.x) * (w1.y + w2.y);
        let lo = min(min(c0, c1), min(c2, c3)); let hi = max(max(c0, c1), max(c2, c3)); let ex = (hi - lo) * skU.x.w;
        col = mix(col, clamp(acc / sum, max(lo - ex, vec3f(0.0)), hi + ex), skU.x.x);
      }
      nn = (skN(t0) * w.x + skN(t1) * w.y + skN(t2) * w.z + skN(t3) * w.w) / ws;
    } else {
      if (w.x > 0.0) { col += skC(t0) * w.x; } if (w.y > 0.0) { col += skC(t1) * w.y; }
      if (w.z > 0.0) { col += skC(t2) * w.z; } if (w.w > 0.0) { col += skC(t3) * w.w; }
      col /= ws; nn = skN(best);
    }
    if (skU.q.w > 0.5) { let x = skX(bi, best); nn = vec4f(nn.xy, x.y, x.x); xw = x.z; }
    found = true; break;
  }
  if (!found) {
    // hidden from every fixed eye: the texel nearest in depth around it
    let m0 = i32(skU.x.y);
    let s = skU.v[m0].s;
    let c = skU.v[m0].toC * cl; let iw = 1.0 / max(c.w, 1e-12); let z = max(c.z * iw, 1e-12);
    let qn = vec2i(floor(clamp(c.xy * iw * vec2f(0.5, -0.5) + 0.5, vec2f(0.0), vec2f(1.0)) * s.xy));
    var bd = 1e9; var bt = vec2u(0u); var bj = -1;
    for (var k = 0; k < 12; k++) {
      let an = f32(k) * 2.4; let rr = (f32(k) * 1.4) * abs(skU.k.w);
      let ti = skAt(s, qn + vec2i(round(vec2f(cos(an), sin(an)) * rr))); let t = skT(ti);
      let d = skZDec(t.y, skU.q);
      let er = abs(d - z) / z + 0.003 * rr;
      if (d > 0.0 && er < bd) { bd = er; bt = t; bj = ti; }
    }
    if (bd > 1e8) { o.c = vec4f(skU.m.xyz, 0.9); o.n = vec4f(0.0, 1.0, 0.7, skU.m.w); return o; }
    col = skC(bt); nn = skN(bt); cls = bt.y >> 29u;
    if (skU.q.w > 0.5) { let x = skX(bj, bt); nn = vec4f(nn.xy, x.y, x.x); xw = x.z; }
    if (skU.k.w < 0.0) { col = vec3f(8.0, 0.0, 8.0); }
  }
  o.c = vec4f(col, nn.w);
  o.n = vec4f(nn.xy * 2.0 - 1.0, nn.z, select(skU.pal[cls >> 2u][cls & 3u], xw, skU.q.w > 0.5));
  return o;
}`;

export const OCC = `
@group(0) @binding(0) var z: texture_depth_2d;
@group(0) @binding(1) var<storage, read_write> res: array<vec4f>;
@group(0) @binding(2) var<uniform> P: vec4f;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= P.z || f32(g.y) >= P.w) { return; }
  let dim = vec2f(textureDimensions(z));
  var n = 0.0; var zn = 1e9; var zf = 0.0;
  for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) {
    let uv = (vec2f(g.xy) * 4.0 + vec2f(f32(i), f32(j)) + 0.5) / (P.zw * 4.0);
    let d = textureLoad(z, vec2i(uv * dim), 0);
    if (d > 0.0) { let w = P.x / d; n += 1.0; zn = min(zn, w); zf = max(zf, w); }
  } }
  let k = (g.y * u32(P.z) + g.x) * 2u;
  res[k] = vec4f(0.0, 0.0, 0.0, n / 16.0);
  res[k + 1u] = vec4f(select(0.0, zn, n > 0.0), zf, 0.0, 0.0);
}`;

export const DIFF =
  CODEC +
  `
struct U { u: vec4f, q: vec4f };   // u: tiles across, table offset, exposure, threshold
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var z: texture_depth_2d;
@group(0) @binding(2) var<uniform> U_: U;
@group(0) @binding(3) var<storage, read> tab: array<u32>;
@group(0) @binding(4) var<storage, read> store: array<vec2u>;
@group(0) @binding(5) var<storage, read_write> res: array<u32>;
fn tone(x: vec3f) -> vec3f { let v = max(select(x, vec3f(0.0), x != x), vec3f(0.0)) * U_.u.z; return pow(v / (1.0 + v), vec3f(1.0 / 2.2)); }
var<workgroup> cnt: atomic<u32>;
var<workgroup> sum: atomic<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  let k = w.y * u32(U_.u.x) + w.x;
  let e = tab[u32(U_.u.y) + k];
  if (e != 0u) {
    let q = vec2i(w.xy * 8u + l.xy);
    let t = store[(e - 1u) * 64u + li];
    let d0 = skZDec(t.y, U_.q); let d1 = textureLoad(z, q, 0);
    if (d0 > 0.0 && d1 > 0.0 && abs(d0 - d1) / d0 < 0.01) {
      let df = abs(tone(skDec(t.x, U_.q)) - tone(textureLoad(c, q, 0).rgb));
      let m = (df.x + df.y + df.z) / 3.0;
      atomicAdd(&sum, u32(m * 255.0));
      if (m > U_.u.w) { atomicAdd(&cnt, 1u); }
    }
  }
  workgroupBarrier();
  if (li == 0u) { res[k] = atomicLoad(&cnt) | (min(atomicLoad(&sum), 65535u) << 8u); }
}`;

export const DETAIL = `
struct U { p: vec4f, b: array<vec4f, 2> };
@group(0) @binding(0) var A: texture_2d<f32>;
@group(0) @binding(1) var B: texture_2d<f32>;
@group(0) @binding(2) var own: texture_2d<f32>;
@group(0) @binding(3) var<uniform> u: U;
@group(0) @binding(4) var<storage, read_write> res: array<atomic<u32>>;
fn lum(t: texture_2d<f32>, q: vec2i) -> f32 {
  let c = textureLoad(t, clamp(q, vec2i(0), vec2i(textureDimensions(t)) - 1), 0).rgb;
  if (u.p.z > 0.5) { return dot(c, vec3f(0.2, 0.7, 0.1)); }
  let v = max(dot(select(c, vec3f(0.0), c != c), vec3f(0.3, 0.6, 0.1)), 0.0) * u.p.x;
  return pow(v / (1.0 + v), 1.0 / 2.2);
}
fn soft(t: texture_2d<f32>, q: vec2i, r: i32) -> f32 {
  if (r == 0) { return lum(t, q); }
  return (lum(t, q) * 2.0 + lum(t, q + vec2i(r, 0)) + lum(t, q - vec2i(r, 0)) + lum(t, q + vec2i(0, r)) + lum(t, q - vec2i(0, r))) / 6.0;
}
fn lap(t: texture_2d<f32>, q: vec2i, r: i32) -> vec2f {
  let s = max(r, 1); let c = soft(t, q, r);
  return vec2f(c, abs(4.0 * c - soft(t, q + vec2i(s, 0), r) - soft(t, q - vec2i(s, 0), r) - soft(t, q + vec2i(0, s), r) - soft(t, q - vec2i(0, s), r)));
}
var<workgroup> acc: array<atomic<u32>, 32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  if (li < 32u) { atomicStore(&acc[li], 0u); }
  workgroupBarrier();
  let dim = vec2i(textureDimensions(A)); let od = vec2f(textureDimensions(own));
  let q = vec2i(g.xy) * 2 + 1;
  if (all(q < dim - 1)) {
    let oq = vec2i((vec2f(q) + 0.5) / vec2f(dim) * od);
    let id = i32(round(textureLoad(own, oq, 0).r));
    if (id > 0 && id <= 8) {
      let k = u32(id - 1);
      let r = i32(round(u.b[k >> 2u][k & 3u]));
      let nb = i32(i32(round(textureLoad(own, oq + vec2i(1, 0), 0).r)) == id) + i32(i32(round(textureLoad(own, oq - vec2i(1, 0), 0).r)) == id) + i32(i32(round(textureLoad(own, oq + vec2i(0, 1), 0).r)) == id) + i32(i32(round(textureLoad(own, oq - vec2i(0, 1), 0).r)) == id);
      if (nb >= 2) {
        let a = lap(A, q, r); let b = lap(B, q, r);
        atomicAdd(&acc[k * 4u], u32(min(a.y, 2.0) * 2048.0 + 0.5));
        atomicAdd(&acc[k * 4u + 1u], u32(min(b.y, 2.0) * 2048.0 + 0.5));
        atomicAdd(&acc[k * 4u + 2u], u32(min(abs(a.x - b.x), 1.0) * 4096.0 + 0.5));
        atomicAdd(&acc[k * 4u + 3u], 1u);
      }
    }
  }
  workgroupBarrier();
  if (li < 32u) { let v = atomicLoad(&acc[li]); if (v > 0u) { atomicAdd(&res[li], v); } }
}`;

export const owner = (G) => `
@group(${G}) @binding(0) var<uniform> id: vec4f;
struct O { @location(0) c: vec4f, @location(1) v: vec2f, @location(2) n: vec4f };
@fragment fn fs() -> O { return O(vec4f(id.x, 0.0, 0.0, 1.0), vec2f(0.0), vec4f(0.0)); }`;

export const SAME = `
@group(0) @binding(0) var a: texture_depth_2d;
@group(0) @binding(1) var b: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> res: array<atomic<u32>>;
var<workgroup> cnt: array<atomic<u32>, 2>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  if (li < 2u) { atomicStore(&cnt[li], 0u); }
  workgroupBarrier();
  if (all(g.xy < textureDimensions(a))) {
    let x = textureLoad(a, g.xy, 0); let y = textureLoad(b, g.xy, 0);
    if (x > 0.0 || y > 0.0) {
      atomicAdd(&cnt[0], 1u);
      if (x <= 0.0 || y <= 0.0 || abs(x - y) > 2e-5 * max(x, y)) { atomicAdd(&cnt[1], 1u); }
    }
  }
  workgroupBarrier();
  if (li < 2u) { let v = atomicLoad(&cnt[li]); if (v > 0u) { atomicAdd(&res[li], v); } }
}`;

export const lay = `
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var v: texture_2d<f32>;
@group(0) @binding(2) var n: texture_2d<f32>;
@group(0) @binding(3) var z: texture_depth_2d;
struct O { @location(0) c: vec4f, @location(1) v: vec2f, @location(2) n: vec4f, @builtin(frag_depth) z: f32 };
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> O {
  let q = vec2i(p.xy); let d = textureLoad(z, q, 0);
  if (d <= 0.0) { discard; }
  return O(textureLoad(c, q, 0), textureLoad(v, q, 0).xy, textureLoad(n, q, 0), d);
}`;

const swapIn = (src, a, b, rep) => {
  const i = src.indexOf(a),
    j = src.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error('lookup layout');
  return src.slice(0, i) + rep + src.slice(j);
};

export const PROBE_GAP = PROBE.replace('var zs = 0.0;', 'var zs = 0.0; var gap = 0.0;')
  .replace(
    's += vec4f(tone(textureLoad(c, q, 0).rgb), 1.0);',
    'let k = textureLoad(c, q, 0); s += vec4f(tone(k.rgb), 1.0); if (k.a < -30000.0) { gap += select(1.0, 32.0, k.a < -40000.0); }',
  )
  .replace('s.w > 0.0), 0.0);', 's.w > 0.0), gap);');

export const lookLod = (G, lean = 1) => {
  let s = look(G);
  if (!lean) {
    s = s
      .replace(
        'var bd = 1e9; var bt = vec2u(0u); var bj = -1;',
        'var bd = 1e9; var bt = vec2u(0u); var bj = -1;\n    let mark = skU.k.w > 50.0; let reach = select(abs(skU.k.w), skU.k.w - 100.0, mark);',
      )
      .replace('let rr = (f32(k) * 1.4) * abs(skU.k.w);', 'let rr = (f32(k) * 1.4) * reach;')
      .replace('o.c = vec4f(skU.m.xyz, 0.9);', 'o.c = vec4f(skU.m.xyz, select(0.9, -50000.0, mark));')
      .replace(
        'if (skU.k.w < 0.0) { col = vec3f(8.0, 0.0, 8.0); }',
        'if (skU.k.w < 0.0) { col = vec3f(8.0, 0.0, 8.0); }\n    if (mark) { nn.w = select(-35000.0, -50000.0, bd > 0.25); }',
      );
    return s;
  }
  const sharp =
    lean > 1
      ? `if (skU.x.x > 0.0) {
        let bx = f.x > 0.5; let by = f.y > 0.5;
        let nx = select(0, 1, bx); let ny = select(0, 1, by);
        let cn = select(select(c0, c1, bx), select(c2, c3, bx), by);
        let ox = skTap(s, b0 + vec2i(select(-1, 2, bx), ny), z, tol, cn); let oy = skTap(s, b0 + vec2i(nx, select(-1, 2, by)), z, tol, cn);
        let lo = min(min(c0, c1), min(c2, c3)); let hi = max(max(c0, c1), max(c2, c3)); let ex = (hi - lo) * skU.x.w;
        let avg = (c0 + c1 + c2 + c3 + ox + oy) / 6.0;
        col = clamp(col + (col - avg) * (skU.x.z * 1.4 * skU.x.x), max(lo - ex, vec3f(0.0)), hi + ex);
      }
      `
      : `if (skU.x.x > 0.0) {
        let kk = skU.x.z; let g1 = 1.0 - f;
        let w0 = kk * f * (-1.0 + f * (2.0 - f)); let w1 = 1.0 + f * f * ((kk - 3.0) + (2.0 - kk) * f);
        let w2 = 1.0 + g1 * g1 * ((kk - 3.0) + (2.0 - kk) * g1); let w3 = kk * g1 * (-1.0 + g1 * (2.0 - g1));
        var acc = c0 * (w1.x * w1.y) + c1 * (w2.x * w1.y) + c2 * (w1.x * w2.y) + c3 * (w2.x * w2.y);
        let nx = select(0, 1, f.x > 0.5); let ny = select(0, 1, f.y > 0.5);
        let wy = w1.y + w2.y; let wx = w1.x + w2.x;
        acc += skTap(s, b0 + vec2i(-1, ny), z, tol, mix(c0, c2, f.y)) * (w0.x * wy) + skTap(s, b0 + vec2i(2, ny), z, tol, mix(c1, c3, f.y)) * (w3.x * wy);
        acc += skTap(s, b0 + vec2i(nx, -1), z, tol, mix(c0, c1, f.x)) * (w0.y * wx) + skTap(s, b0 + vec2i(nx, 2), z, tol, mix(c2, c3, f.x)) * (w3.y * wx);
        let sum = wx * wy + (w0.x + w3.x) * wy + (w0.y + w3.y) * wx;
        let lo = min(min(c0, c1), min(c2, c3)); let hi = max(max(c0, c1), max(c2, c3)); let ex = (hi - lo) * skU.x.w;
        col = mix(col, clamp(acc / sum, max(lo - ex, vec3f(0.0)), hi + ex), skU.x.x);
      }
      `;
  s = swapIn(s, 'if (skU.x.x > 0.0) {', 'nn = (skN(t0)', sharp);
  s = s
    .replace('let nv = i32(skU.k.z);', 'let nv = i32(skU.k.z); var ft = vec2u(0u); var fe = 1e9; var fi = -1;')
    .replace(
      'if (ws <= 0.0) { continue; }',
      `if (ws <= 0.0) {
      var q = t0; var qe = e.x; var qi = i0;
      if (e.y < qe) { q = t1; qe = e.y; qi = i1; } if (e.z < qe) { q = t2; qe = e.z; qi = i2; } if (e.w < qe) { q = t3; qe = e.w; qi = i3; }
      if (qe < fe) { fe = qe; ft = q; fi = qi; }
      continue;
    }`,
    );
  return swapIn(
    s,
    'if (!found) {',
    'o.c = vec4f(col, nn.w);',
    `if (!found) {
    let mark = skU.k.w > 50.0;
    if (fi < 0) { o.c = vec4f(skU.m.xyz, select(0.9, -50000.0, mark)); o.n = vec4f(0.0, 1.0, 0.7, skU.m.w); return o; }
    col = skC(ft); nn = skN(ft); cls = ft.y >> 29u;
    if (skU.q.w > 0.5) { let x = skX(fi, ft); nn = vec4f(nn.xy, x.y, x.x); xw = x.z; }
    if (skU.k.w < 0.0) { col = vec3f(8.0, 0.0, 8.0); }
    if (mark) { nn.w = select(-35000.0, -50000.0, fe > 0.25); }
  }
  `,
  );
};
