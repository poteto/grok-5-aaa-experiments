import { NODE } from './sheets.wgsl.js';

export const GRIDB = /* wgsl */ `
fn vidx(c: vec3i) -> i32 { return ((c.z * VN.y + c.y) * VN.x + c.x); }
`;
export const VSCATTER =
  NODE +
  GRIDB +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: Uni;
@group(1) @binding(1) var<storage, read> N_: array<vec4f>;
@group(1) @binding(2) var<storage, read> IX: array<i32>;
@group(1) @binding(3) var<storage, read> COL: array<vec4f>;
@group(1) @binding(4) var<storage, read> seg: array<u32>;
@group(1) @binding(5) var<storage, read_write> acc: array<atomic<i32>>;
fn dep(p: vec3f, v: vec3f, w: f32) { //
  let q = (p - VO) / VS - 0.5; let i = vec3i(floor(q)); let f = fract(q);
  let W = w * 128.0;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); let c = i + o;
    if (any(c < vec3i(0)) || any(c >= VN)) { continue; }
    let t = mix(1.0 - f, f, vec3f(o)); let ww = W * t.x * t.y * t.z;
    if (ww < 1.0) { continue; }
    let b = vidx(c);
    atomicAdd(&acc[b], i32(ww));
  }
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let si = g.x / 4u; let sub = g.x % 4u;
  if (si >= u32(u.a.z)) { return; }
  let sg = seg[si]; let id = sg >> 8u; let s = sg & 255u; let s1 = (s + NS - 1u) % NS;
  let A = node(id, s); let B = node(id + 1u, s); let C = node(id, s1); let D = node(id + 1u, s1);
  if (max(max(A.amt, B.amt), max(C.amt, D.amt)) < 0.02) { return; }
  let c0 = COL[id * 2u]; let c1 = COL[id * 2u + 2u];
  let kindT = c0.w < 0.5;
  let l1 = max(distance(A.p, B.p), distance(C.p, D.p)); let l2 = max(distance(A.p, C.p), distance(B.p, D.p));
  if (l1 > 4.0 || l2 > 6.0) { return; }
  let dn = vec3f(c0.x, 0.0, c0.y);
  var n = normalize(cross(B.p - A.p + D.p - C.p + vec3f(1e-3, 0, 2e-3), C.p - A.p + D.p - B.p + vec3f(0, -0.05, 0)));
  if (dot(n, dn + vec3f(0, 0.5, 0)) < 0.0) { n = -n; }
  let area = clamp(0.5 * (distance(A.p, B.p) + distance(C.p, D.p)) * 0.5 * (distance(A.p, C.p) + distance(B.p, D.p)) / (VS * VS), 0.15, 12.0) + 0.1;
  let vc = VS / 0.7;
  for (var m = 0u; m < 6u; m++) {
    let r = vec3f(pcg3(vec3u(sg, m * 4u + sub, 77u))) / 4294967295.0;
    let q = vec2f((f32(sub & 1u) + r.x) * 0.5, (f32(sub >> 1u) + r.y) * 0.5);
    var p = mix(mix(A.p, B.p, q.x), mix(C.p, D.p, q.x), q.y);
    let v = mix(mix(A.v, B.v, q.x), mix(C.v, D.v, q.x), q.y);
    let amt = mix(mix(A.amt, B.amt, q.x), mix(C.amt, D.amt, q.x), q.y);
    let th = mix(mix(A.th, B.th, q.x), mix(C.th, D.th, q.x), q.y);
    let age = mix(A.age, C.age, q.y);
    let along = mix(c0.z, c1.z, q.x); let te = (f32(s) - q.y) / 10.0;
    let nz = volNoise(vec3f(along / 11.0, te / 24.0 * 4.0, 0.3));
    let nz2 = volNoise(vec3f(along / 5.0, te / 24.0 * 9.0, 0.7));
    let lump = (nz.g - 0.5) * 2.2 + (nz.a - 0.5) * 2.0;
    let swell = mix(0.9, select(1.4, 1.15, kindT), saturate(age / 1.4));
    let T = th * swell;
    let lat = (r.z - 0.5) * T * 1.3 + lump * (0.1 + T * 0.45) * smoothstep(0.0, 0.5, age);
    p += n * lat;
    let loose = mix(1.0, select(0.8, 0.6, kindT), saturate((age - 0.5) / 1.6));
    let body = amt * saturate(0.75 + lump * 0.8 + (nz2.r - 0.5) * 1.5) * loose;
    let tr = te - (u.a.w); let trr = (fract(tr / 24.0 + 0.5) - 0.5) * 24.0;
    dep(p, vec3f(along * 32.0, trr * 256.0, select(-1.0, 1.0, kindT) * clamp(th * 4.0, 0.5, 8.0)), body * area * max(T * 1.4, VS) / VS * 3.2 / 24.0);
  }
}`;

export const VRESOLVE =
  GRIDB +
  /* wgsl */ `
@group(1) @binding(0) var<storage, read> acc: array<i32>;
@group(1) @binding(1) var oD: texture_storage_3d<rgba16float, write>;
fn dn3(c: vec3i) -> f32 { if (any(c < vec3i(0)) || any(c >= VN)) { return 0.0; } return min(f32(acc[vidx(c)]) / 128.0, 3.0); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec3i(g); if (any(c >= VN)) { return; }
  let b = vidx(c); let w = f32(acc[b]);
  var nb = 0.0;
  var offs = array<vec3i, 6>(vec3i(1, 0, 0), vec3i(-1, 0, 0), vec3i(0, 1, 0), vec3i(0, -1, 0), vec3i(0, 0, 1), vec3i(0, 0, -1));
  for (var k = 0; k < 6; k++) { let q = c + offs[k]; if (any(q < vec3i(0)) || any(q >= VN)) { continue; } let i = vidx(q); let a = f32(acc[i]); nb += min(a / 128.0, 3.0); }
  let d = min(w / 128.0, 3.0) * 0.4 + nb * 0.1;
  if (d <= 0.0) { textureStore(oD, c, vec4f(0, 1, 1, 0)); return; }
  let L = normalize(frame.keyDir.xyz + vec3f(0, 0.45, 0));
  var t1 = 0.0; var t2 = 0.0; var t3 = 0.0;
  for (var k = 1; k <= 8; k++) {
    let s = f32(k) * (1.0 + 0.25 * f32(k));
    t1 += dn3(c + vec3i(round(L * s))); t2 += dn3(c + vec3i(0, i32(s), 0));
    t3 += dn3(c + vec3i(round(vec3f(-L.x, 0.5, -L.z) * s)));
  }
  let sc = VS / 0.7;
  textureStore(oD, c, vec4f(d, exp(-t1 * 0.3 * sc), exp(-t2 * 0.28 * sc), exp(-t3 * 0.15 * sc)));
}`;

export const NN = 96;

export const FLOWTEX = /* wgsl */ `
@group(1) @binding(0) var outT: texture_storage_2d<rgba16float, write>;
fn hh2(i: vec2i, per: vec2i, s: u32) -> vec3f { let w = ((i % per) + per) % per; return vec3f(pcg3(vec3u(vec2u(w), s))) / 4294967295.0; }
fn g2(p: vec2f, per: vec2i, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = array<f32, 4>();
  for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1); r[k] = dot(normalize(hh2(i + o, per, s).xy - 0.5 + 1e-3), f - vec2f(o)); }
  return mix(mix(r[0], r[1], w.x), mix(r[2], r[3], w.x), w.y);
}
fn f2(uv: vec2f, per: vec2i, oct: i32, s: u32) -> f32 { var a = 0.5; var r = 0.0; var q = per; for (var i = 0; i < 6; i++) { if (i >= oct) { break; } r += a * g2(uv * vec2f(q), q, s + u32(i)); q *= 2; a *= 0.55; } return r; }
fn c2(p: vec2f, per: vec2i, s: u32) -> vec2f {
  let i = vec2i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec2i(x, y); let c = vec2f(o) + hh2(i + o, per, s).xy - f; let d = length(c); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; } } }
  return vec2f(d1, d2);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / 1024.0;
  let w = vec2f(f2(uv, vec2i(5), 4, 3u), f2(uv, vec2i(5), 4, 13u)); let q = uv + w * 0.16;
  let a = c2(q * 8.0, vec2i(8), 5u); let b = c2(q * 19.0, vec2i(19), 6u); let c = c2(q * 43.0, vec2i(43), 7u);
  let clump = f2(q, vec2i(6), 5, 9u);
  let web = 0.5 * exp(-(a.y - a.x) * 3.0) + 0.35 * exp(-(b.y - b.x) * 3.5) + 0.25 * exp(-(c.y - c.x) * 4.0);
  let sq = uv + w * vec2f(0.05, 0.1);
  let s1 = f2(sq, vec2i(14, 3), 5, 21u); let s2 = f2(sq + 0.3, vec2i(40, 6), 4, 31u);
  let e = c2(sq * vec2f(16.0, 5.0), vec2i(16, 5), 8u);
  let streak = 0.5 + s1 * 1.5 + s2 * 0.8 + (exp(-(e.y - e.x) * 4.0) - 0.3) * 0.25;
  let boil = 0.5 + (0.55 - a.x) * 0.5 + (0.55 - b.x) * 0.4 + clump * 0.8;
  textureStore(outT, g.xy, clamp(vec4f(0.5 + (web - 0.45) * 0.8 + clump * 1.1, streak, boil, 0.5 + f2(uv + w * 0.2, vec2i(3), 4, 51u) * 1.7), vec4f(0.0), vec4f(1.0)));
}`;
export const VNOISE = /* wgsl */ `
@group(1) @binding(0) var oN: texture_storage_3d<rgba16float, write>;
fn h3(i: vec3i, per: i32, s: u32) -> vec3f { return vec3f(pcg3(vec3u((i + per * 8) % per) + vec3u(s * 131u, s * 17u, 0u))) / 4294967295.0; }
fn gn(p: vec3f, per: i32, s: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = array<f32, 8>();
  for (var k = 0; k < 8; k++) { let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); r[k] = dot(h3(i + o, per, s) * 2.0 - 1.0, f - vec3f(o)); }
  return mix(mix(mix(r[0], r[1], w.x), mix(r[2], r[3], w.x), w.y), mix(mix(r[4], r[5], w.x), mix(r[6], r[7], w.x), w.y), w.z);
}
fn wn(p: vec3f, per: i32, s: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); var d = 9.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec3i(x, y, z); let c = vec3f(o) + h3(i + o, per, s) - f; d = min(d, dot(c, c)); } } }
  return saturate(1.0 - sqrt(d));
}
fn fb(q: vec3f, per: i32, s: u32) -> f32 { var a = 0.5; var r = 0.0; var k = per; for (var i = 0; i < 4; i++) { r += a * gn(q * f32(k), k, s + u32(i)); k *= 2; a *= 0.55; } return r; }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let q = (vec3f(id) + 0.5) / ${NN}.0;
  let wp = vec3f(gn(q * 4.0, 4, 1u), gn(q * 4.0, 4, 2u), gn(q * 4.0, 4, 3u)) * 0.12;
  let p = q + wp;
  let f = fb(p, 4, 10u) * 1.5 + 0.5;
  let w1 = wn(p * 5.0, 5, 20u) * 0.6 + wn(p * 10.0, 10, 21u) * 0.4;
  let w2 = wn(p * 12.0, 12, 30u) * 0.55 + wn(p * 24.0, 24, 31u) * 0.45;
  let s0 = gn(q * 3.0, 3, 40u) * 1.3 + 0.5;
  textureStore(oN, id, clamp(vec4f(f, (w1 - 0.45) * 1.6 + 0.5, (w2 - 0.45) * 1.6 + 0.5, s0), vec4f(0.0), vec4f(1.0)));
}`;
