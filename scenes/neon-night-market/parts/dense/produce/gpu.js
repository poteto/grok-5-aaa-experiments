import { FORM } from './form.js';

export const MAP = /* wgsl */ `
struct M { layer: u32, tile: u32, fine: f32, wide: f32, gain: f32, aspect: f32, p0: f32, p1: f32 };
@group(0) @binding(0) var<uniform> m: M;
@group(0) @binding(1) var tC: texture_2d_array<f32>;
@group(0) @binding(2) var sm: sampler;
@group(0) @binding(3) var o: texture_storage_2d<rgba16float, write>;
fn L(uv: vec2f, l: f32) -> f32 { let c = textureSampleLevel(tC, sm, uv, m.layer, l).rgb; return dot(c, vec3f(0.3, 0.59, 0.11)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / 512.0;
  let a = L(uv, m.fine); let b = L(uv, m.wide); let c = L(uv, m.fine + 1.5);
  let h = clamp((a / max(b, 0.004) - 1.0) * m.gain, -1.0, 1.0);
  let cav = clamp((c - a) / max(c, 0.004) * m.gain * 1.5, 0.0, 1.0);
  textureStore(o, id.xy, vec4f(h, cav, 0.0, 1.0));
}`;

export const TESS = /* wgsl */ `
struct J { first: u32, count: u32, L: u32, mode: u32, gain: f32, shade: f32, comp: f32, pad: f32, key: vec4f };
@group(0) @binding(0) var<uniform> j: J;
@group(0) @binding(1) var<storage, read> SV: array<u32>;
@group(0) @binding(2) var<storage, read> TR: array<vec4u>;
@group(0) @binding(3) var<storage, read> JB: array<vec4u>;
//
@group(0) @binding(4) var<storage, read> SF: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> OV: array<u32>;
@group(0) @binding(6) var<storage, read_write> OI: array<u32>;
@group(0) @binding(7) var HM: texture_2d_array<f32>;
@group(0) @binding(8) var sm: sampler;
const SW = 26u; const GW = 14u;
${FORM}
fn octD(e: vec2f) -> vec3f { var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
fn octE(n: vec3f) -> vec2f { var p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z)); if (n.z < 0.0) { p = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)); } return p; }
fn f(i: u32) -> f32 { return bitcast<f32>(SV[i]); }
fn rgb9(v: u32) -> vec3f { let e = exp2(f32(i32(v >> 27u) - 24)); return vec3f(f32(v & 511u), f32((v >> 9u) & 511u), f32((v >> 18u) & 511u)) * e; }
fn enc9(c0: vec3f) -> u32 { let c = clamp(c0, vec3f(0.0), vec3f(65000.0)); let m = max(c.r, max(c.g, c.b)); var e = max(-16.0, floor(log2(max(m, 1e-9)))) + 16.0; var d = exp2(e - 24.0);
  if (floor(m / d + 0.5) >= 512.0) { d *= 2.0; e += 1.0; } let q = vec3u(floor(c / d + 0.5)); return q.x | (q.y << 9u) | (q.z << 18u) | (u32(e) << 27u); }

struct C { p: vec3f, q: vec3f, d: vec3f, uv: vec2f, st: vec2f, wt: f32, rd: f32, R: f32 };
fn corner(i: u32) -> C { let o = i * SW; var c: C; c.q = vec3f(f(o), f(o + 1u), f(o + 2u)); c.p = c.q + vec3f(f(o + 20u), f(o + 21u), f(o + 22u)) * BR; c.uv = vec2f(f(o + 4u), f(o + 5u));
  c.d = octD(unpack2x16snorm(SV[o + 14u])); let w = unpack2x16float(SV[o + 15u]); c.wt = w.x; c.rd = w.y; c.st = vec2f(f(o + 16u), f(o + 17u)); c.R = unpack2x16float(SV[o + 18u]).x; return c; }
var<private> BR: f32; var<private> A: C; var<private> B: C; var<private> Cc: C;
var<private> S0: vec4f; var<private> S1: vec4f; var<private> S2: vec4f;
var<private> MODE: u32; var<private> SEED: u32; var<private> EXT: vec2f; var<private> LV: f32; var<private> BAND: f32; var<private> POD: f32; var<private> SEAMW: f32; var<private> cuv2: f32;

fn hm(uv: vec2f) -> vec2f { return textureSampleLevel(HM, sm, uv, i32(S0.z), 0.0).xy; }
//
fn form(b: vec3f) -> vec2f {
  let p = (A.q * b.x + B.q * b.y + Cc.q * b.z) * 1000.0;
  let uv = A.uv * b.x + B.uv * b.y + Cc.uv * b.z; let st = A.st * b.x + B.st * b.y + Cc.st * b.z;
  let wt = clamp(A.wt * b.x + B.wt * b.y + Cc.wt * b.z, 0.0, 1.5); let R = A.R * b.x + B.R * b.y + Cc.R * b.z;
  var r = vec2f(0.0);
  switch MODE {
    case 1u: { r = chilli(st.x, uv.y, R, SEED, S0.w); }
    case 2u: { r = stem(st.x, select(max(uv.y, 0.301), min(uv.y, 0.3), cuv2 < 0.3), SEED); }
    case 3u: { r = egg(p, st.y, SEED); }
    case 4u: {
      if (BAND < 5.5) { let s = clamp((uv.y * 10.0 - BAND - 0.04) / 0.92, 0.0, 1.0); let kind = select(select(0u, 1u, BAND == 4.0), 2u, BAND == 5.0);
        let sd = 3.0 + BAND; let ph = uv.x * 9.0 + sd * 0.31;
        r = cane(uv.x * 170.0 - (sd * 0.23 - fr3(u32(sd) + 21u).y) * 85.0, s, select(select(10.0, 15.0, kind == 1u), 3.0, kind == 2u), kind, ph, u32(sd)); }
      else { let m = hm(uv); r = vec2f(m.x * 1.6 / max(S0.x, 0.05), m.y); } }
    default: {}
  }
  let rim = MODE == 4u && BAND == 4.0;
  r.x *= S0.x;
  if (S0.y > 0.001 && !(MODE == 4u && BAND > 5.5)) { var m = hm(uv);
    if (MODE == 1u) { //
      let x = fract(st.x); let w = 0.08;
      let u0 = uv.x - st.x * SEAMW; let e = min(x, 1.0 - x);
      if (e < w) { let other = hm(vec2f(u0 + (1.0 - x) * SEAMW, uv.y)); m = mix(0.5 * (m + other), m, smoothstep(0.0, w, e)); } }
    r.x += m.x * S0.y * select(1.0, clamp(R / 6.5, 0.3, 1.3), MODE == 1u); r.y = max(r.y * select(0.6, 1.3, rim), m.y); }
  return vec2f((r.x + S2.z) * wt * j.gain, r.y * min(wt, 1.0));
}
fn base(b: vec3f) -> vec3f {
  let p = A.p * b.x + B.p * b.y + Cc.p * b.z;
  let rd = clamp(A.rd * b.x + B.rd * b.y + Cc.rd * b.z, 0.0, 1.0);
  return p - (A.d * (dot(p - A.p, A.d) * b.x) + B.d * (dot(p - B.p, B.d) * b.y) + Cc.d * (dot(p - Cc.p, Cc.d) * b.z)) * rd;
}
fn dirAt(b: vec3f) -> vec3f { return normalize(A.d * b.x + B.d * b.y + Cc.d * b.z + 1e-9); }
fn full(b: vec3f) -> vec3f { return base(b) + dirAt(b) * (form(b).x * 0.001); }
fn bary(i: i32, jj: i32, N: i32) -> vec3f { let b1 = f32(i) / f32(N); let b2 = f32(jj) / f32(N); return vec3f(1.0 - b1 - b2, b1, b2); }
fn levOf(i: i32, jj: i32, N: i32) -> vec2i { var s = N; var l = 0; for (var q = 0; q < 4; q++) { if (s > 1 && ((i % s) != 0 || (jj % s) != 0)) { s = s / 2; l++; } } return vec2i(l, s); }
fn par(i: i32, jj: i32, s: i32, w: i32) -> vec2i { let oi = (i / s) & 1; let oj = (jj / s) & 1; let g = select(s, -s, w == 1);
  if (oi == 1 && oj == 0) { return vec2i(i - g, jj); } if (oi == 0) { return vec2i(i, jj - g); } return vec2i(i + g, jj - g); }
fn flat0(b: vec3f) -> vec3f { return A.p * b.x + B.p * b.y + Cc.p * b.z; }
fn at0(g: vec2i, N: i32) -> vec3f {
  let b = bary(g.x, g.y, N); let ls = levOf(g.x, g.y, N); let P = full(b);
  if (ls.x == 0) { return mix(flat0(b), P, clamp(LV, 0.0, 1.0)); }
  let m = clamp(LV - f32(ls.x - 1), 0.0, 1.0); if (m >= 1.0) { return P; }
  let q0 = par(g.x, g.y, ls.y, 0); let q1 = par(g.x, g.y, ls.y, 1);
  return mix(0.5 * (full(bary(q0.x, q0.y, N)) + full(bary(q1.x, q1.y, N))), P, m); }
fn at(g: vec2i, N: i32) -> vec3f {
  let b = bary(g.x, g.y, N); let ls = levOf(g.x, g.y, N);
  if (ls.x == 0) { return at0(g, N); }
  let m = clamp(LV - f32(ls.x - 1), 0.0, 1.0); if (m >= 1.0) { return full(b); }
  let mid = 0.5 * (at0(par(g.x, g.y, ls.y, 0), N) + at0(par(g.x, g.y, ls.y, 1), N));
  if (m <= 0.0) { return mid; } return mix(mid, full(b), m); }
fn vid(i: i32, jj: i32, N: i32) -> u32 { return u32(jj * (N + 1) - (jj * (jj - 1)) / 2 + i); }
fn u8(o: u32) -> vec4f { return unpack4x8unorm(SV[o]); }

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u, @builtin(num_workgroups) nw_: vec3u) {
  let N = 1 << j.L; let nvT = u32(((N + 1) * (N + 2)) / 2);
  let id = gid.x + gid.y * nw_.x * 64u; let jb = id / nvT; if (jb >= j.count) { return; }
  let k = i32(id % nvT); let job = JB[j.first + jb];
  if ((job.x & 0x80000000u) != 0u) { //
    let nt = u32(N * N); for (var i = u32(k); i < nt * 3u; i += nvT) { OI[job.z + i] = 0u; } return; }
  let t = TR[job.x & 0xffffffu]; LV = bitcast<f32>(job.w); BR = j.pad * f32((job.x >> 24u) & 127u) / 127.0;
  A = corner(t.x); B = corner(t.y); Cc = corner(t.z);
  let slot = t.w & 255u; MODE = (t.w >> 12u) & 15u; S0 = SF[slot * 3u]; S1 = SF[slot * 3u + 1u]; S2 = SF[slot * 3u + 2u];
  let oa = t.x * SW; let ob = t.y * SW; let oc = t.z * SW;
  SEED = u32(unpack2x16float(SV[oa + 18u]).y * 4096.0); PH = f(oa + 25u); EXT = unpack2x16float(SV[oa + 19u]);
  let cuv = (A.uv + B.uv + Cc.uv) / 3.0; BAND = floor(cuv.y * 10.0); cuv2 = cuv.y; { let ds = vec2f(B.st.x - A.st.x, Cc.st.x - A.st.x); let du = vec2f(B.uv.x - A.uv.x, Cc.uv.x - A.uv.x); SEAMW = select(du.y / (ds.y + 1e-9), du.x / (ds.x + 1e-9), abs(ds.x) > abs(ds.y)); } POD = clamp(floor(cuv.x * 4.0), 0.0, 3.0) * 0.25;
  var row = 0; var rem = k; for (var q = 0; q < 9; q++) { if (rem > N - row) { rem -= N - row + 1; row++; } }
  let g = vec2i(rem, row); let b = bary(g.x, g.y, N);
  let F0 = form(b);
  let d = dirAt(b);
  let P = at(g, N);
  let o = (job.y + u32(k)) * GW;
  OV[o] = bitcast<u32>(P.x); OV[o + 1u] = bitcast<u32>(P.y); OV[o + 2u] = bitcast<u32>(P.z);
  let on = clamp(LV, 0.0, 1.0);
  let nb = normalize(octD(unpack2x16snorm(SV[oa + 3u])) * b.x + octD(unpack2x16snorm(SV[ob + 3u])) * b.y + octD(unpack2x16snorm(SV[oc + 3u])) * b.z + 1e-9);
  let n0 = normalize(mix(nb, normalize(octD(unpack2x16snorm(SV[oa + 23u])) * b.x + octD(unpack2x16snorm(SV[ob + 23u])) * b.y + octD(unpack2x16snorm(SV[oc + 23u])) * b.z + 1e-9), BR) + 1e-9);

  //
  let e1 = B.p - A.p; let e2 = Cc.p - A.p;
  let g1 = cross(e1, e2); let a2 = dot(g1, g1);
  var tilt = vec3f(0.0);
  if (a2 > 1e-16 && on > 0.01) {
    let J1 = cross(e2, g1) / a2; let J2 = cross(g1, e1) / a2; //
    let t1 = normalize(e1 - d * dot(e1, d) + 1e-9); let t2 = cross(d, t1);
    let h = clamp(sqrt(sqrt(a2)) / f32(N) * 0.6, 0.0004, 0.002);
    let s1 = vec2f(dot(J1, t1), dot(J2, t1)) * h; let s2 = vec2f(dot(J1, t2), dot(J2, t2)) * h;
    let d1 = vec3f(-s1.x - s1.y, s1); let d2 = vec3f(-s2.x - s2.y, s2);
    let gx = (form(b + d1).x - F0.x) / (1000.0 * h); let gy = (form(b + d2).x - F0.x) / (1000.0 * h);
    tilt = -(t1 * gx + t2 * gy) * S1.w; var cap = 0.8;
    //
    if (MODE == 4u) { let up = smoothstep(-0.6, 0.3, d.y); tilt *= select(0.6, mix(0.6, 1.0, up), BAND == 4.0); cap = select(0.6, mix(0.6, 1.1, up), BAND == 4.0); }
    let tl = length(tilt); if (tl > cap) { tilt *= cap / tl; }
  }
  tilt *= on;
  let n = normalize(n0 + tilt);
  OV[o + 3u] = pack2x16snorm(octE(n));
  let uv = A.uv * b.x + B.uv * b.y + Cc.uv * b.z;
  OV[o + 4u] = bitcast<u32>(uv.x); OV[o + 5u] = bitcast<u32>(uv.y);
  //
  let ca = SV[oa + 6u]; let cb = SV[ob + 6u]; let cc = SV[oc + 6u];
  if (ca == cb && ca == cc) { OV[o + 6u] = ca; } else { OV[o + 6u] = (pack4x8unorm(u8(oa + 6u) * b.x + u8(ob + 6u) * b.y + u8(oc + 6u) * b.z) & 0xffffffu) | (ca & 0xff000000u); }
  OV[o + 7u] = pack4x8unorm(u8(oa + 7u) * b.x + u8(ob + 7u) * b.y + u8(oc + 7u) * b.z);
  var q8 = u8(oa + 8u) * b.x + u8(ob + 8u) * b.y + u8(oc + 8u) * b.z;
  OV[o + 9u] = SV[oa + 9u];
  var irr = rgb9(SV[oa + 10u]) * b.x + rgb9(SV[ob + 10u]) * b.y + rgb9(SV[oc + 10u]) * b.z;
  let da = u8(oa + 11u); let db = u8(ob + 11u); let dc = u8(oc + 11u);
  let dl = normalize(octD(da.xy * 2.0 - 1.0) * b.x + octD(db.xy * 2.0 - 1.0) * b.y + octD(dc.xy * 2.0 - 1.0) * b.z + 1e-6);
  var vis = u8(oa + 12u) * b.x + u8(ob + 12u) * b.y + u8(oc + 12u) * b.z;

  //
  var cav = clamp(F0.y * S1.y, 0.0, 0.6) * on * j.shade;
  if (MODE == 4u) { cav *= select(0.7, mix(0.7, 1.0, smoothstep(-0.6, 0.3, d.y)), BAND == 4.0); }
  let dw = da.z * b.x + db.z * b.y + dc.z * b.z;
  let rel = clamp(1.0 + (dot(n, dl) - dot(n0, dl)) * S1.x * j.shade * (0.4 + dw), 0.7, 1.3);
  let comp = mix(1.0, S2.w * j.comp, on * j.shade);
  irr *= rel * (1.0 - cav) * comp;
  vis = vec4f(vis.xy * (1.0 - cav * S2.y), vis.zw);
  OV[o + 8u] = (pack4x8unorm(q8) & 0xff00ffffu) | (SV[oa + 8u] & 0xff0000u);
  OV[o + 10u] = enc9(irr);
  OV[o + 11u] = (pack4x8unorm(vec4f(octE(dl) * 0.5 + 0.5, dw, 0.0)) & 0xffffffu) | (SV[oa + 11u] & 0xff000000u);
  OV[o + 12u] = pack4x8unorm(vis); OV[o + 13u] = SV[oa + 13u];
  if (g.x + g.y < N) { let cell = g.y * N - (g.y * (g.y - 1)) / 2 + g.x;
    var w = job.z + u32(cell) * 3u; let v0 = job.y;
    OI[w] = v0 + vid(g.x, g.y, N); OI[w + 1u] = v0 + vid(g.x + 1, g.y, N); OI[w + 2u] = v0 + vid(g.x, g.y + 1, N);
    if (g.x + g.y < N - 1) { let M = N - 1; let c2 = (N * (N + 1)) / 2 + g.y * M - (g.y * (g.y - 1)) / 2 + g.x; w = job.z + u32(c2) * 3u;
      OI[w] = v0 + vid(g.x + 1, g.y, N); OI[w + 1u] = v0 + vid(g.x + 1, g.y + 1, N); OI[w + 2u] = v0 + vid(g.x, g.y + 1, N); } }
}`;
