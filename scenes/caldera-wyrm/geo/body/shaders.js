import { ENC as ENC0, RES, SMAX } from './bake.js';
import { ROOMW } from './clear.js';
const ENC = ENC0 + 'fn gb_covOf(w: f32) -> f32 { return sat((w - 0.04) / 0.46); }\n';

export const UNI = /* wgsl */ `
struct gb_U {
  a: vec4f, b: vec4f, c: vec4f, d: vec4f, n: vec4u, e: vec4f, f: vec4f, eye: vec4f, fw: vec4f, rt: vec4f, up: vec4f, cap: vec4u, g: vec4f, h: vec4f, j: vec4f };
@in uniform gb_u: gb_U;
`;

const ROT = `fn gb_rot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }\n`;

const KER = /* wgsl */ `
fn kh(i: f32, s: f32) -> f32 { return h21(vec2i(i32(floor(i)) + 4096, i32(s * 9973.0))); }
fn kn(x: f32, s: f32) -> f32 {
  let i = floor(x); let f = x - i; return mix(kh(i, s), kh(i + 1.0, s), f * f * (3.0 - 2.0 * f));
}
fn ks(a: f32, b: f32, x: f32) -> f32 { let t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn kwrap(a: f32) -> f32 { return a - TAU * floor(a / TAU + 0.5); }
fn kerH(kind: f32, a0: vec4f, a1: vec4f, a2: vec4f, len: f32, fineK: f32) -> f32 {
  let t = sat(a1.x); let s = a1.z; let L = len - 10.0 * step(9.0, len);
  let h1 = kh(1.0, s); let h2 = kh(2.0, s); let h3 = kh(3.0, s); let h4 = kh(4.0, s);
  if (kind > 17.5) {
    let e = a1.yw; let rr = length(e * vec2f(0.8, 1.0));
    let ph = rr * 4.5 + 0.4; let f = fract(ph);
    let band = (ks(0.1, 0.8, f) * (1.0 - ks(0.85, 1.0, f)) - 0.4) * 0.05 * fineK;
    let keel = ks(0.5, 0.0, abs(e.y)) * ks(0.2, 0.7, t) * (0.7 + 0.5 * sat(e.x * 0.5 + 0.5));
    return (0.12 * keel + band * ks(0.1, 0.5, t)) * L * ks(0.0, 0.25, t);
  }
  let u = a0.x; let a = atan2(a1.w, a1.y); let rad = a2.w / TAU; let expo = cos(a);
  let pitch = clamp(L * 0.13, 0.06, 0.12);
  let wob = 0.35 * sin(a + s * 20.0) + 0.2 * sin(2.0 * a + u * 4.0 + s * 7.0) + 0.1 * sin(3.0 * a - u * 7.0);
  let x = (u + 0.06) / pitch; let ph = x + 2.4 * kn(x * 0.2, s) + 0.9 * kn(x * 0.55, s + 0.11) + wob;
  let id = floor(ph); let f = ph - id;
  let r1 = kh(id, s + 0.2); let r3 = kh(id, s + 0.7);
  let arc = 0.1 + 0.9 * ks(0.0, 0.95, cos(a - (r3 - 0.5) * 3.6));
  let ring = (ks(0.0, 0.75, f) * (1.0 - ks(0.78, 1.0, f)) - 0.4) * (0.4 + 1.0 * r1) * arc * ks(0.9, 0.4, t);

  let fa = abs(a) + 0.15 * (kn(u * 6.0 + s * 40.0, s) - 0.5);
  let flute = exp(-pow((fa - 1.25) / 0.28, 2.0)) + 0.7 * exp(-pow((fa - 2.1) / 0.25, 2.0));
  let keel = exp(-pow(fa / 0.4, 2.0));

  let nb = u / (0.09 + 0.05 * h2) + h1 * 7.0; let ni = floor(nb); let nf = fract(nb);
  let bite = step(0.55, kh(ni, s + 3.0)) * (1.0 - abs(nf * 2.0 - 1.0)) * ks(-0.5, -0.95, expo) * ks(0.2, 0.4, t);
  let k = clamp(rad, 0.01, 0.12);
  let h = (0.07 * ring * mix(0.5, 1.0, fineK) - 0.14 * flute * ks(0.95, 0.6, t) + 0.14 * keel * ks(1.0, 0.7, t) - 0.2 * bite) * k;
  return h * ks(0.05, 0.25, t) * ks(1.0, 0.85, t);
}
`;

const COMMON =
  UNI +
  ROT +
  /* wgsl */ `
@in ro c_out: array<vec4f>;
@in ro gb_w: array<vec4u>; @in ro gb_t: array<vec4u>;
fn vcount(N: u32) -> u32 { return (N + 1u) * (N + 2u) / 2u; }
fn per(L: u32) -> u32 { return select(select(select(1u, 4u, L == 2u), 8u, L == 1u), 16u, L == 0u); }
`;

export const LEVELS =
  COMMON +
  /* wgsl */ `
@in rw gb_l: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let w = g.x; if (w >= gb_u.n.y) { return; }
  let W = gb_w[w * 2u]; let el = bitcast<f32>(gb_w[w * 2u + 1u].x);
  let p = c_out[W.x * 4u].xyz - gb_u.eye.xyz;
  let n = gb_rot(c_out[W.x * 4u + 1u], unpack4x8snorm(W.y).xyz);
  let dist = max(length(p), 0.5); let d = max(dot(p, gb_u.fw.xyz), 0.5);
  let ppm = gb_u.eye.w / d;
  let ker = (W.z >> 16u) != 0u; let k = f32(W.z & 0xffffu) / 65535.0;
  let facing = abs(dot(n, p / dist));
  let err = select(gb_u.e.y * (0.4 + 0.6 * k) * (1.0 + gb_u.f.x * (1.0 - smoothstep(0.1, 0.6, facing))), gb_u.e.z, ker);
  var s = log2(max(err * ppm / gb_u.e.x, 1e-4));

  s = 0.6 + (s - 0.6) * 0.75;
  s = min(s, log2(max(el * ppm / gb_u.e.w, 1e-4)) + 0.5);
  s -= 3.0 * smoothstep(gb_u.f.y, gb_u.f.z, 1.0 / ppm);
  if (gb_u.d.y > -8.0) { s = gb_u.d.y; }
  gb_l[w] = clamp(s, -1.0, 4.0);
}`;

const PICK = /* wgsl */ `
fn pick(t: u32) -> vec2f {
  let T = gb_t[t * 4u + 1u];
  let a = c_out[gb_w[T.x * 2u].x * 4u].xyz - gb_u.eye.xyz; let b = c_out[gb_w[T.y * 2u].x * 4u].xyz - gb_u.eye.xyz;
  let c = c_out[gb_w[T.z * 2u].x * 4u].xyz - gb_u.eye.xyz;
  let m = (a + b + c) / 3.0; let r = max(max(distance(a, m), distance(b, m)), distance(c, m)) + 0.2;
  let d = dot(m, gb_u.fw.xyz);
  var vis = d > -r && abs(dot(m, gb_u.rt.xyz)) < d * gb_u.fw.w + r * 1.3 && abs(dot(m, gb_u.up.xyz)) < d * gb_u.rt.w + r * 1.3;
  if (gb_u.f.w < 0.0) { vis = gb_c.w.w <= 0.0 || distance(m + gb_u.eye.xyz, gb_c.w.xyz) < gb_c.w.w + r; }
  if (vis && (T.w & 8u) == 0u && gb_u.f.w > 0.0) {
    let fn0 = cross(b - a, c - a); let l = length(fn0);
    if (l > 1e-10 && dot(fn0 / l, normalize(m)) > gb_u.f.w) { vis = false; }
  }
  let s = max(max(gb_l[T.x], gb_l[T.y]), gb_l[T.z]);
  return vec2f(s, select(0.0, 1.0, vis));
}
fn lvOf(s: f32) -> u32 { return u32(clamp(ceil(s - 1e-3), 0.0, 3.0)); }
`;

export const CLEAR = /* wgsl */ `
@in rw gb_s: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { gb_s[g.x] = 0u; }`;

export const HIST =
  COMMON +
  ROOMW +
  `@in ro gb_l: array<f32>;\n` +
  PICK +
  /* wgsl */ `
@in rw gb_h: array<atomic<u32>>; @in rw gb_p: array<vec2f>;
var<workgroup> H: array<atomic<u32>, 32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  if (li < 32u) { atomicStore(&H[li], 0u); }
  workgroupBarrier();
  if (g.x < gb_u.n.x) { let r = pick(g.x); gb_p[g.x] = r;
    if (r.y > 0.0) { atomicAdd(&H[u32(clamp((r.x + 1.0) * 6.0, 0.0, 31.0))], 1u); } }
  workgroupBarrier();
  if (li < 32u) { let v = atomicLoad(&H[li]); if (v > 0u) { atomicAdd(&gb_h[li], v); } }
}`;

export const FIT =
  UNI +
  /* wgsl */ `
@in rw gb_s: array<u32>;
fn fitCost(bias: f32) -> f32 {
  var tot = 0.0;
  for (var i = 0u; i < 32u; i++) {
    let n = f32(gb_s[i]); if (n == 0.0) { continue; }

    let hi = (f32(i) + 1.0) / 6.0 - 1.0 - bias;
    var w = 1.0; var add = 3.0;
    for (var l = 0; l < 3; l++) { w += add * sat((hi - f32(l)) * 6.0); add *= 4.0; }
    tot += n * w;
  }
  return tot;
}
@compute @workgroup_size(1) fn main() {
  let cap = f32(gb_u.cap.x) * 0.97; var bias = 0.0;
  if (fitCost(0.0) > cap) {
    var lo = 0.0; var hi = 4.0;
    for (var it = 0; it < 14; it++) { let m = 0.5 * (lo + hi); if (fitCost(m) > cap) { lo = m; } else { hi = m; } }
    bias = hi;
  }
  gb_s[32] = bitcast<u32>(bias);
}`;

export const COUNT =
  COMMON +
  /* wgsl */ `
@in rw gb_s: array<u32>; @in ro gb_p: array<vec2f>; @in rw gb_r: array<u32>;
var<workgroup> C: array<u32, 64>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  var L = 4u;
  if (g.x < gb_u.n.x) {
    let r = gb_p[g.x];
    if (r.y > 0.0) {
      L = u32(clamp(ceil(max(r.x - bitcast<f32>(gb_s[32]), -1.0) - 1e-3), 0.0, 3.0));
    }
  }
  C[li] = L;
  workgroupBarrier();
  var rank = 0u; for (var i = 0u; i < li; i++) { if (C[i] == L) { rank++; } }
  if (g.x < gb_u.n.x) { gb_r[g.x] = L | (rank << 8u); }
  if (li < 4u) {
    var c = 0u; for (var i = 0u; i < 64u; i++) { if (C[i] == li) { c++; } } gb_s[128u + wg.x * 4u + li] = c;
  }
}`;

export const SCAN =
  COMMON +
  /* wgsl */ `
@in rw gb_s: array<u32>;
var<workgroup> A: array<vec4u, 256>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
  let G = gb_u.n.z; let per_ = (G + 255u) / 256u; let g0 = li * per_; let g1 = min(g0 + per_, G);
  var acc = vec4u(0);
  for (var g = g0; g < g1; g++) {
    let o = 128u + g * 4u; acc += vec4u(gb_s[o], gb_s[o + 1u], gb_s[o + 2u], gb_s[o + 3u]);
  }
  A[li] = acc; workgroupBarrier();
  if (li == 0u) { var run = vec4u(0); for (var i = 0u; i < 256u; i++) { let v = A[i]; A[i] = run; run += v; }
    var vb = 0u; var ib = 0u; var jb = 0u; var lb = 0u;
    for (var L = 0u; L < 4u; L++) { let N = 1u << L; let c = run[L];
      gb_s[33u + L] = c; gb_s[37u + L] = vb; gb_s[41u + L] = ib; gb_s[45u + L] = jb; gb_s[50u + L] = lb;
      vb += c * vcount(N); ib += c * N * N * 3u; jb += (c + per(L) - 1u) / per(L); lb += c; }
    gb_s[49] = jb;
    gb_s[56] = ib; gb_s[57] = 1u; gb_s[58] = 0u; gb_s[59] = 0u; gb_s[60] = 0u;
    let x = clamp(jb, 1u, 32768u); gb_s[64] = x; gb_s[65] = max((jb + x - 1u) / x, 1u); gb_s[66] = 1u; }
  workgroupBarrier();
  var run = A[li];
  for (var g = g0; g < g1; g++) {
    let o = 128u + g * 4u; let v = vec4u(gb_s[o], gb_s[o + 1u], gb_s[o + 2u], gb_s[o + 3u]);
    gb_s[o] = run.x; gb_s[o + 1u] = run.y; gb_s[o + 2u] = run.z; gb_s[o + 3u] = run.w; run += v; }
}`;

export const FILLJ =
  COMMON +
  /* wgsl */ `
@in ro gb_s: array<u32>; @in ro gb_r: array<u32>; @in rw gb_j: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= gb_u.n.x) { return; }
  let r = gb_r[g.x]; let L = r & 255u; if (L > 3u) { return; }
  gb_j[gb_s[50u + L] + gb_s[128u + (g.x / 64u) * 4u + L] + (r >> 8u)] = g.x;
}`;

export const PLACE =
  COMMON +
  ENC +
  KER +
  ROOMW +
  /* wgsl */ `
@in ro c_att: array<vec4f>;
@in ro gb_l: array<f32>; @in ro gb_s: array<u32>; @in ro gb_j: array<u32>;
@in rw gb_o: array<vec4u>; @in rw gb_i: array<u32>;
@in tex gb_H; @in smp sLin;
var<workgroup> D: array<f32, 64>;
fn vid(i: u32, j: u32, N: u32) -> u32 { return j * (N + 1u) - (j * (j + 1u)) / 2u + j + i; }
fn ij(v: u32, N: u32) -> vec2u {
  var j = 0u; var r = v; loop { let w = N + 1u - j; if (r < w) { break; } r -= w; j++; } return vec2u(r, j);
}
fn hgt(uv: u32) -> vec2f { return unpack2x16unorm(uv); }
fn bands(s: f32) -> vec3f { return vec3f(1.0, smoothstep(-0.2, 1.2, s), smoothstep(1.6, 2.8, s)); }
struct Tri { a: vec3u, w: vec3u, bits: u32, t: u32 };
fn tri(t: u32) -> Tri { let x = gb_t[t * 4u]; let y = gb_t[t * 4u + 1u]; return Tri(x.xyz, y.xyz, y.w, t); }

fn hideH(T: Tri, p: vec2u, N: u32, bw: vec3f, s: f32, comp: f32, farK: f32) -> f32 {
  let i = p.x; let j = p.y;
  var uv = c_att[T.a.x * 5u + 2u].xy * bw.x + c_att[T.a.y * 5u + 2u].xy * bw.y + c_att[T.a.z * 5u + 2u].xy * bw.z;

  if (i == 0u && j == 0u) { uv = hgt(gb_w[T.w.x * 2u].w); }
  else if (i == N && j == 0u) { uv = hgt(gb_w[T.w.y * 2u].w); }
  else if (i == 0u && j == N) { uv = hgt(gb_w[T.w.z * 2u].w); }
  else if ((T.bits & 7u) != 0u) {
    let e0 = gb_t[T.t * 4u + 2u]; let e1 = gb_t[T.t * 4u + 3u]; let nf = f32(N);
    if (j == 0u && (T.bits & 1u) != 0u) { uv = mix(hgt(e0.x), hgt(e0.y), f32(i) / nf); }
    else if (i + j == N && (T.bits & 2u) != 0u) { uv = mix(hgt(e0.z), hgt(e0.w), f32(j) / nf); }
    else if (i == 0u && (T.bits & 4u) != 0u) { uv = mix(hgt(e1.x), hgt(e1.y), 1.0 - f32(j) / nf); }
  }
  let H = textureSampleLevel(gb_H, sLin, uv, clamp(3.2 - s, 0.4, 3.5));
  let B = bands(s);

  let sq = clamp(1.0 + comp * gb_u.j.w, 0.4, 1.7);
  let h = gb_dec(H.x) * farK * gb_u.c.x * sq + gb_dec(H.y) * B.y * gb_u.c.y;

  return select(h, h * 0.5, h < 0.0);
}

@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) li: u32) {
  let jid = wg.x + wg.y * nw.x;
  let ok = jid < gb_s[49];
  var L = 0u; for (var l = 1u; l < 4u; l++) { if (jid >= gb_s[45u + l]) { L = l; } }
  let N = 1u << L; let nv = vcount(N); let nt = N * N; let K = per(L);
  let k = li / nv; let v = li % nv;
  let slot = (jid - min(jid, gb_s[45u + L])) * K + k;
  let live = ok && k < K && slot < gb_s[33u + L];
  let T = tri(select(0u, gb_j[select(0u, gb_s[50u + L] + slot, live)], live));
  let bias = bitcast<f32>(gb_s[32]);
  let p = ij(v, N);
  let b = f32(p.x) / f32(N); let c = f32(p.y) / f32(N); let bw = vec3f(1.0 - b - c, b, c);
  let W0 = gb_w[T.w.x * 2u]; let W1 = gb_w[T.w.y * 2u]; let W2 = gb_w[T.w.z * 2u];
  let P0 = c_out[W0.x * 4u]; let P1 = c_out[W1.x * 4u]; let P2 = c_out[W2.x * 4u];
  let P = P0 * bw.x + P1 * bw.y + P2 * bw.z;
  let q0 = c_out[W0.x * 4u + 1u]; var q1 = c_out[W1.x * 4u + 1u]; var q2 = c_out[W2.x * 4u + 1u];
  if (dot(q0, q1) < 0.0) { q1 = -q1; } if (dot(q0, q2) < 0.0) { q2 = -q2; }
  let q = normalize(q0 * bw.x + q1 * bw.y + q2 * bw.z);
  let n = normalize(unpack4x8snorm(W0.y).xyz * bw.x + unpack4x8snorm(W1.y).xyz * bw.y + unpack4x8snorm(W2.y).xyz * bw.z);
  let sv = clamp(vec3f(gb_l[T.w.x], gb_l[T.w.y], gb_l[T.w.z]) - bias, vec3f(-1), vec3f(3));
  let s = dot(sv, bw);
  let fade = dot(vec3f(f32(W0.z & 0xffffu), f32(W1.z & 0xffffu), f32(W2.z & 0xffffu)) / 65535.0, bw);
  let ker = (T.bits & 8u) != 0u;
  var h = 0.0; var ex = vec4f(0);
  let farK = 1.0 - smoothstep(gb_u.f.y, gb_u.f.z, max(dot(P.xyz - gb_u.eye.xyz, gb_u.fw.xyz), 0.5) / gb_u.eye.w);
  let gain = gb_u.a.x * gb_u.a.y;
  if (live) {
    if (ker) {
      let A = W0.x * 5u; let B = W1.x * 5u; let C = W2.x * 5u;
      let a0 = c_att[A + 2u] * bw.x + c_att[B + 2u] * bw.y + c_att[C + 2u] * bw.z;
      let a1 = c_att[A + 3u] * bw.x + c_att[B + 3u] * bw.y + c_att[C + 3u] * bw.z;
      let a2 = c_att[A + 4u] * bw.x + c_att[B + 4u] * bw.y + c_att[C + 4u] * bw.z;
      let len = c_att[A + 1u].w; let kind = c_att[A + 2u].w;
      let fk = smoothstep(0.5, 2.0, s); let kk = smoothstep(-0.5, 0.5, s) * gb_u.c.w;
      if (kk > 0.0) {
      let h0 = kerH(kind, a0, a1, a2, len, fk);
      h = h0 * kk;
      var Tg = a2.xyz - n * dot(a2.xyz, n); Tg = Tg / max(length(Tg), 0.2); let Bt = cross(Tg, n);
      var du = 0.0; var dv = 0.0; let e = 0.012;
      if (kind > 17.5) {
        let L2 = max(len, 0.05); let Wd = max(a2.w, 0.03);
        du = kerH(kind, a0, a1 + vec4f(0, e / L2, 0, 0), a2, len, fk);
        dv = kerH(kind, a0, a1 + vec4f(0, 0, 0, e / Wd), a2, len, fk);
      } else {
        let rad = max(a2.w / TAU, 0.01); let an = atan2(a1.w, a1.y) + e / rad;
        du = kerH(kind, a0 + vec4f(e, 0, 0, 0), a1, a2, len, fk);
        dv = kerH(kind, a0, vec4f(a1.x, cos(an), a1.z, sin(an)), a2, len, fk);
      }
      var sl = -(Tg * (du - h0) + Bt * (dv - h0)) / e * kk;
      sl *= 0.6; let l = length(sl); if (l > 0.7) { sl *= 0.7 / l; }
      ex = vec4f(sl * gain, clamp(h0 * 25.0, -1.0, 1.0) * kk * gain);
      }
    } else {
      let edge = sat(fade * 4.0);
      let mpp = max(dot(P.xyz - gb_u.eye.xyz, gb_u.fw.xyz), 0.5) / gb_u.eye.w;
      h = hideH(T, p, N, bw, s, P.w, farK * (1.0 + gb_u.j.z * smoothstep(0.015, 0.04, mpp))) * edge;
      ex = vec4f(0, 0, 0, s);
    }
  }
  if (live && h > 0.0) {
    let room = dot(bw, vec3f(gb_room(gb_w[T.w.x * 2u + 1u].yzw), gb_room(gb_w[T.w.y * 2u + 1u].yzw), gb_room(gb_w[T.w.z * 2u + 1u].yzw)));
    h = gb_hold(h * gain, room) / max(gain, 1e-4);
    h *= gb_above(P.xyz, gb_rot(q, n * h * gain));
  }
  D[li] = h * gain;
  workgroupBarrier();

  for (var l = 1u; l <= L; l++) {
    let st = N >> l; let gi = p.x / st; let gj = p.y / st;
    var nh = D[li];
    if (live && p.x % st == 0u && p.y % st == 0u && ((gi | gj) & 1u) == 1u) {
      var o = vec2i(i32(st), -i32(st));
      if ((gj & 1u) == 0u) { o = vec2i(i32(st), 0); } else if ((gi & 1u) == 0u) { o = vec2i(0, i32(st)); }
      let base = k * nv; let pi = vec2i(p);
      let u0 = vec2u(pi - o); let u1 = vec2u(pi + o);
      let lo = 0.5 * (D[base + vid(u0.x, u0.y, N)] + D[base + vid(u1.x, u1.y, N)]);
      nh = mix(lo, nh, sat(s - f32(l - 1u)));
    }
    workgroupBarrier();
    D[li] = nh;
    workgroupBarrier();
  }
  if (!live) { return; }
  let d = gb_rot(q, n * D[li]);
  let pp = c_out[W0.x * 4u + 2u].xyz * bw.x + c_out[W1.x * 4u + 2u].xyz * bw.y + c_out[W2.x * 4u + 2u].xyz * bw.z;
  let vb = gb_s[37u + L] + slot * nv; let o = (vb + v) * 3u;
  gb_o[o] = vec4u(bitcast<vec3u>(P.xyz + d), T.t);
  gb_o[o + 1u] = vec4u(bitcast<vec3u>(pp + d), p.x | (p.y << 4u) | (L << 8u));
  gb_o[o + 2u] = bitcast<vec4u>(ex);
  if (p.x + p.y < N) {
    let i = p.x; let j = p.y;
    let ib = gb_s[41u + L] + (slot * nt + j * (2u * N - j) + 2u * i) * 3u;
    gb_i[ib] = vb + v; gb_i[ib + 1u] = vb + v + 1u; gb_i[ib + 2u] = vb + vid(i, j + 1u, N);
    if (i + j + 1u < N) {
      gb_i[ib + 3u] = vb + v + 1u; gb_i[ib + 4u] = vb + vid(i + 1u, j + 1u, N); gb_i[ib + 5u] = vb + vid(i, j + 1u, N);
    }
  }
}`;

export const VS = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32) -> c_VO {
  var o: c_VO; let O = vi * 3u;
  let r0 = gb_o[O]; let r1 = gb_o[O + 1u]; let r2 = bitcast<vec4f>(gb_o[O + 2u]);
  let p = bitcast<vec3f>(r0.xyz); let pp = bitcast<vec3f>(r1.xyz);
  let t = gb_t[r0.w * 4u].xyz;
  let N = f32(1u << ((r1.w >> 8u) & 3u));
  let b = f32(r1.w & 15u) / N; let c = f32((r1.w >> 4u) & 15u) / N; let w = vec3f(1.0 - b - c, b, c);
  let A = t.x * 5u; let B = t.y * 5u; let C = t.z * 5u;
  let qa = c_out[t.x * 4u + 1u]; var qb = c_out[t.y * 4u + 1u]; var qc = c_out[t.z * 4u + 1u];
  if (dot(qa, qb) < 0.0) { qb = -qb; } if (dot(qa, qc) < 0.0) { qc = -qc; }
  let q = normalize(qa * w.x + qb * w.y + qc * w.z);
  let comp = c_out[t.x * 4u].w * w.x + c_out[t.y * 4u].w * w.y + c_out[t.z * 4u].w * w.z;
  let x = c_out[t.x * 4u + 3u].xy * w.x + c_out[t.y * 4u + 3u].xy * w.y + c_out[t.z * 4u + 3u].xy * w.z;
  let t0 = c_att[A] * w.x + c_att[B] * w.y + c_att[C] * w.z; let t1 = c_att[A + 1u] * w.x + c_att[B + 1u] * w.y + c_att[C + 1u] * w.z;
  o.pos = toClip(p); o.p = p; o.c0 = o.pos; o.c1 = F.pvp * vec4f(pp - F.eye.xyz, 1.0);
  o.rr = vec4f(t0.xyz, comp); o.rn = t1.xyz; o.kind = c_att[A + 2u].w;
  o.a3 = vec4f(t0.w, t1.w, x);
  o.a0 = c_att[A + 2u] * w.x + c_att[B + 2u] * w.y + c_att[C + 2u] * w.z;
  o.a1 = c_att[A + 3u] * w.x + c_att[B + 3u] * w.y + c_att[C + 3u] * w.z;
  o.a2 = c_att[A + 4u] * w.x + c_att[B + 4u] * w.y + c_att[C + 4u] * w.z;
  if (o.kind < 0.5) { o.a2.z = c_att[A + 4u].z; }
  o.ex = c_rot(q, vec3f(1, 0, 0)); o.ey = c_rot(q, vec3f(0, 1, 0)); o.ez = c_rot(q, vec3f(0, 0, 1));
  o.gb = r2;
  return o;
}`;

function edit(src, list) {
  for (const [a, b] of list) {
    if (src.split(a).length !== 2) throw new Error('geo body: shader anchor missing: ' + a.slice(0, 50));
    src = src.replace(a, () => b);
  }
  return src;
}

function soft(src, list) {
  for (const [a, b] of list) if (src.split(a).length === 2) src = src.replace(a, () => b);
  return src;
}

const APPLY = /* wgsl */ `
  var gb_tl = 1.0; var gb_cov = 0.0; var gb_k = gb_u.a.y; var gb_far = 0.0;
  if (i.kind < 0.5) {
    let ci = u32(i.a2.z + 0.5) * 2u; let U = c_ax[ci]; let V = c_ax[ci + 1u].xyz;
    let lod = clamp(log2(max(sqrt(length(du) * length(dv)) * ${RES}.0, 1e-3)) - 0.5, 0.0, 4.5);
    let S = (textureSampleLevel(gb_S, sLin, i.a0.xy, lod) * 2.0 - 1.0) * ${SMAX.toFixed(2)};
    let Hm = textureSampleLevel(gb_H, sLin, i.a0.xy, lod);

    let nearK = mix(gb_u.up.w, 1.0, smoothstep(0.006, 0.016, fp));
    gb_far = smoothstep(0.012, 0.035, fp);
    let sq = clamp(1.0 + i.rr.w * gb_u.j.w, 0.5, 1.3);
    gb_k *= 1.0 - smoothstep(gb_u.f.y, gb_u.f.z, fp);
    gb_cov = gb_covOf(Hm.w) * gb_u.g.y;
    let sl = S.xy * sq * gb_u.c.x * (0.8 + 0.6 * gb_far) + S.zw * mix(nearK, 1.0, gb_cov) * (1.0 + gb_u.g.z * gb_far);
    gb_sl = (U.xyz * sl.x + V * sl.y) * gb_k * gb_u.a.z;
    gb_sl -= rn * dot(gb_sl, rn);
    gb_sl /= 1.0 + 0.25 * length(gb_sl);
    gb_cv = (Hm.z * 2.0 - 1.0) * gb_k;

    gb_tl = 1.0 + gb_k * (1.0 - 0.6 * gb_far) * (0.12 * smoothstep(2.0, 4.0, i.rr.z) + 0.08 * gb_cov);
  }
  let gb_hol = sat(-gb_cv);`;
const POST = /* wgsl */ `
  let gb_calm = (1.0 - gb_u.d.x * sat(gb_k) * gb_far * select(0.0, 1.0, i.kind < 0.5)) * (1.0 - gb_cov * sat(gb_k));
  k.dn = k.dn * gb_calm + gb_sl; k.rk *= gb_calm; g_dn = g_dn * gb_calm + gb_sl;
  k.occ *= 1.0 - gb_u.b.x * gb_hol;
  k.crown = mix(k.crown, 0.7, gb_cov * sat(gb_k));
  let g = normalize(q * rn);
  let gb_g1 = normalize(q * normalize(rn + gb_sl));
  let gb_L = normalize(SUN + vec3f(0, 0.6, 0));
  let gb_dl = 0.6 * (dot(gb_g1, gb_L) - dot(g, gb_L)) + 0.4 * (gb_g1.y - g.y);
  let gb_fk = 1.0 + gb_u.j.y * gb_far;
  let gb_gain = gb_tl * (1.0 - sat(gb_k) * (0.01 + 0.05 * smoothstep(0.008, 0.02, fp) * (1.0 - 0.6 * gb_far))) * clamp(1.0 + gb_u.b.z * gb_fk * gb_dl, 0.8 - 0.15 * gb_cov, 1.35 + 0.15 * gb_cov) * (1.0 + gb_u.d.z * (1.0 + 0.5 * gb_far * gb_cov) * gb_cv) * mix(1.0, gb_u.b.w, sat(gb_k)) * (1.0 + gb_u.g.x * (1.0 - 0.6 * gb_far) * min(length(gb_sl), 1.0) * smoothstep(-0.2, 0.5, dot(g, SUN)));`;

export function bodyShader(code, { dense = true, debug = false } = {}) {
  let s = code;
  if (dense) {
    const vs = /@vertex fn vs\(@builtin\(vertex_index\) vi: u32\) -> c_VO \{[^]*?return o;\n\}/.exec(code);
    if (!vs) throw new Error('geo body: vertex shader not found');
    s = edit(
      code.replace(vs[0], () => VS.trim()),
      [
        ['@location(12) a3: vec4f };', '@location(12) a3: vec4f, @location(13) gb: vec4f };'],
        [
          '@in ro c_att: array<vec4f>;',
          '@in ro c_att: array<vec4f>; @in ro gb_o: array<vec4u>; @in ro gb_t: array<vec4u>;',
        ],
      ],
    );
  }
  const own = s.includes('return surfaceOut(c, m.ao, clipMotion(i.c0, i.c1), w.id, m.n, m.albedo, res.a);');
  const dbg =
    debug && dense
      ? `if (gb_u.a.w > 0.5) { let gn = normalize(q * rn); let vv = normalize(F.eye.xyz - i.p);
    let gc = normalize(q * normalize(rn + gb_sl));
    var cc = vec3f(0.5, 0.48, 0.46) * ((0.12 + 0.1 * gc.y) * (1.0 - 0.6 * gb_hol) + 0.9 * sat(dot(gc, SUN)));
    if (gb_u.a.w > 1.5) {
      cc = mix(vec3f(0.1, 0.3, 1.0), vec3f(1.0, 0.2, 0.1), sat(i.gb.w / 3.0)) * (0.3 + 0.5 * sat(dot(gn, vv)));
    }
    if (gb_u.a.w > 2.5) { cc = vec3f(0.0, 1.0, 0.0); }
    return surfaceOut(cc, 1.0, clipMotion(i.c0, i.c1), 3.0, gn, vec3f(0.5), 1.0); }`
      : '';
  s = edit(s, [
    [
      '@in ro c_att: array<vec4f>;',
      '@in ro c_att: array<vec4f>;\n' + UNI + '@in tex gb_S; @in tex gb_H; @in smp sLin;\n' + ENC,
    ],
    ['let k = hideMat(i.rr.xyz, rn,', 'var k = hideMat(i.rr.xyz, rn,'],
    [
      'let g = normalize(q * rn);',
      (dense ? 'var gb_sl = i.gb.xyz; var gb_cv = i.gb.w;' : 'var gb_sl = vec3f(0); var gb_cv = 0.0;') +
        APPLY +
        dbg +
        POST,
    ],
  ]);
  s = soft(s, [['} else { c *= st_post; }', '} else { c *= mix(st_post, 1.0, 0.7 * gb_cov * sat(gb_k)); }']]);
  if (own) s = edit(s, [['return surfaceOut(c, m.ao,', 'c *= gb_gain;\n  return surfaceOut(c, m.ao,']]);
  else
    s = edit(s, [
      [
        'return shadeSurface(w, m, clipMotion(i.c0, i.c1));',
        'm.albedo *= gb_gain; return shadeSurface(w, m, clipMotion(i.c0, i.c1));',
      ],
    ]);
  return s;
}

export function patchShader(code) {
  return edit(code, [
    ['@in ro c_att: array<vec4f>;', '@in ro c_att: array<vec4f>;\n' + UNI + '@in tex gb_S; @in tex gb_H;\n'],
    [
      'if (dl_lk > 0.5) { k = dl_look(',
      `var gb_gain = 1.0;
  if (dl_lk > 1.5 && dl_lk < 2.5 && gb_u.a.y > 0.0) {
    let ci = u32(i.a2.z + 0.5) * 2u; let U = c_ax[ci]; let V = c_ax[ci + 1u].xyz;
    let lod = clamp(log2(max(sqrt(length(du) * length(dv)) * ${RES}.0, 1e-3)) - 0.5, 0.0, 4.5);
    let S = (textureSampleLevel(gb_S, sLin, i.a0.xy, lod) * 2.0 - 1.0) * ${SMAX.toFixed(2)};
    let Hm = textureSampleLevel(gb_H, sLin, i.a0.xy, lod);
    let nearK = mix(gb_u.up.w, 1.0, smoothstep(0.006, 0.016, fp));
    let farK = smoothstep(0.012, 0.035, fp);
    let sl = S.xy * clamp(1.0 + i.rr.w * gb_u.j.w, 0.5, 1.3) * gb_u.c.x * 0.8 + S.zw * nearK * (1.0 + gb_u.g.z * farK); let w = gb_u.a.y * 0.8;
    var add = (U.xyz * sl.x + V * sl.y) * w * gb_u.a.z; add -= dl_r0 * dot(add, dl_r0); add /= 1.0 + 0.4 * length(add);
    let cv = (Hm.z * 2.0 - 1.0) * w;
    let calm = 1.0 - gb_u.d.x * w * farK;
    k.dn = k.dn * calm + add; k.rk *= calm; g_dn = g_dn * calm + add;
    k.occ *= 1.0 - gb_u.b.x * sat(-cv);
    let g0 = normalize(q * dl_r0); let g1 = normalize(q * normalize(dl_r0 + add)); let Lg = normalize(SUN + vec3f(0, 0.6, 0));
    let fk = 1.0 + gb_u.j.y * farK;
    gb_gain = clamp(1.0 + gb_u.b.z * fk * (0.6 * (dot(g1, Lg) - dot(g0, Lg)) + 0.4 * (g1.y - g0.y)), 0.7, 1.4) * (1.0 + gb_u.d.z * cv) * mix(1.0, gb_u.b.w, w) * (1.0 + gb_u.g.x * (1.0 - 0.6 * farK) * min(length(add), 1.0) * smoothstep(-0.2, 0.5, dot(g0, SUN)));
  }
  if (dl_lk > 0.5) { k = dl_look(`,
    ],
    ['c *= dl_gain;', 'c *= dl_gain * gb_gain;'],
  ]);
}
