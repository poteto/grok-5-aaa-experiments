import { PACK, BUF, B } from './derive.js';

export const TYPES = [
  'read-only-storage',
  'read-only-storage',
  'storage',
  'uniform',
  'storage',
  'read-only-storage',
  'storage',
  'storage',
];
export const USES = { gather: [0, 1, 2, 3, 5, 6, 7], finish: [2, 3, 5, 7], blend: [2, 3, 4, 5] };

export const learnWGSL = /* wgsl */ `
${BUF.replace('atomic<u32>', 'u32')}
struct Job {
  a: vec4u,   // count, strands, table, clusters
  n: vec4u,   // tables, first record, points per record, offset in info of each strand's top leader
  o: vec4u,   // offset of entries in tab; first job in lst; offsets in info of the leaders of this frame's groups, of the directory
  sel: vec4u, // tables drawn toward
  w: vec4f,   // their weights
  b: vec4f,   // eps, clamp, spread, strength of the local tables
  c: vec4f,   // lift, spread kept under local tables, 1 = leader is not the reference, snow threshold
  e: vec4f,   // weight of this moment, range of deviations, lift under local tables, chroma kept
};
@group(0) @binding(0) var<storage, read> bk: array<vec4u>;
@group(0) @binding(1) var<storage, read> lst: array<vec4u>;   // per job: first strand, strands, record and entry of its cluster's first strand
@group(0) @binding(2) var<storage, read_write> tab: array<u32>;
@group(0) @binding(3) var<uniform> J: Job;
@group(0) @binding(4) var<storage, read_write> dst: SpsBuf;
@group(0) @binding(5) var<storage, read> info: array<u32>;    // per strand: leader, cluster | index << 12; then directory (offset, count)
@group(0) @binding(6) var<storage, read_write> aux: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> acc: array<vec4f>;
const B = ${B}u;
const NONE = 0xffffffffu;
${PACK}
fn lum(v: vec3f) -> f32 { return dot(v, vec3f(0.3, 0.5, 0.2)); }
// warmth of a deviation
fn warm(v: vec3f) -> f32 { return (v.x - v.z) * 0.5; }
fn warmV(c: f32) -> vec3f { let v = vec3f(c, 0.0, -c); return v - lum(v); }
fn rec(k: u32, i: u32) -> vec4u { return bk[J.n.y + k * J.n.z + i]; }
fn cntB(k: u32) -> u32 { return clamp(rec(k, 0u).w >> 24u, 2u, J.n.z); }
fn tB(k: u32, i: u32) -> f32 { return unpack2x16float(rec(k, i).z).x; }
fn sampB(k: u32, u: f32) -> vec3f {
  let n = cntB(k); var j = 0u;
  for (var q = 1u; q + 1u < n && q < 32u; q++) { if (tB(k, q) < u) { j = q; } }
  let t0 = tB(k, j); let t1 = tB(k, j + 1u);
  return mix(spsU(rec(k, j).xy).xyz, spsU(rec(k, j + 1u).xy).xyz, saturate((u - t0) / max(t1 - t0, 1e-3)));
}
// the factor each strand has of its own, when it is learned with the ratios
fn sampG(k: u32, u: f32) -> vec3f {
  let n = cntB(k); var j = 0u;
  for (var q = 1u; q + 1u < n && q < 32u; q++) { if (tB(k, q) < u) { j = q; } }
  let t0 = tB(k, j); let t1 = tB(k, j + 1u);
  let a = spsU(bk[k * J.n.z + j].xy).xyz; let b = spsU(bk[k * J.n.z + j + 1u].xy).xyz;
  return mix(a, b, saturate((u - t0) / max(t1 - t0, 1e-3)));
}
fn ent(m: u32, s: u32) -> u32 {
  let c = info[J.a.y + s]; if (c == NONE) { return NONE; }
  let d = J.o.w + (m * J.a.w + (c & 4095u)) * 2u; let i = c >> 12u;
  if (i >= info[d + 1u]) { return NONE; }
  return J.o.x + (info[d] + i) * 2u;
}
fn ratio(a: vec3f, l: vec3f) -> vec3f { return clamp(log2((a + J.b.x) / (l + J.b.x)), vec3f(-J.b.y), vec3f(J.b.y)); }
fn q8(v: f32, r: f32) -> f32 { return clamp(v / r, -1.0, 1.0); }

var<private> V: array<vec3f, ${B}>;
var<private> D: array<f32, 8>;

@compute @workgroup_size(64) fn gather(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let jb = lst[J.o.y + wg.x];
  if (li >= jb.y) { return; }
  let s = jb.x + li; let L = info[s];
  if (L == NONE) { return; }
  let i = info[J.a.y + s] >> 12u;
  let to = select(L, info[J.n.w + s], L == s);
  // strand, its record, the record it is measured against, entry
  let e = vec4u(s, jb.z + i, jb.z + (to - s + i), jb.w + i);
  let m = cntB(e.y); var sn = 0.0;
  for (var q = 0u; q < m && q < 32u; q++) { sn = max(sn, unpack2x16float(rec(e.y, q).z).y); }
  if (sn > J.c.w) { atomicOr(&aux[J.a.z * ((J.a.y + 31u) / 32u) + (e.x >> 5u)], 1u << (e.x & 31u)); }
  if (e.z == e.y) { return; }
  let o = e.x * 8u; let k = J.e.x;
  var ch = 0.0;
  for (var j = 0u; j < B; j++) {
    let u = spsAt(j); var r = ratio(sampB(e.y, u), sampB(e.z, u));
    if (J.c.z > 1.5) { r = clamp(r + log2(max(sampG(e.y, u), vec3f(0.02))), vec3f(-3.9), vec3f(3.9)); }
    let l = lum(r);
    acc[o + j] += vec4f(r, l * l) * k;
    D[j] = l; ch += warm(r);
  }
  ch /= f32(B);
  let a7 = acc[o + 7u];
  // kept against the first moment seen, so that eight bits reach far enough
  var r0 = a7.zw; if (a7.x == 0.0) { r0 = vec2f(D[4], ch); }
  acc[o + 7u] = vec4f(a7.x + k, a7.y + ch * k, r0);
  let R = 3.0;
  let t = J.o.x + e.w * 2u;
  tab[t] = pack4x8snorm(vec4f(q8(D[0] - r0.x, R), q8(D[1] - r0.x, R), q8(D[2] - r0.x, R), q8(D[3] - r0.x, R)));
  tab[t + 1u] = pack4x8snorm(vec4f(q8(D[4] - r0.x, R), q8(D[5] - r0.x, R), q8(D[6] - r0.x, R), q8(ch - r0.y, R)));
}

@compute @workgroup_size(64) fn finish(@builtin(global_invocation_id) id: vec3u) {
  let s = id.x; if (s >= J.a.y) { return; }
  let o = s * 8u; let a7 = acc[o + 7u]; let w = a7.x;
  var M: array<f32, 8>;
  for (var j = 0u; j < B; j++) {
    var r = vec3f(0.0); var sd = 0.0;
    if (w > 1e-5) { let a = acc[o + j] / w; r = a.xyz; M[j] = lum(r); sd = sqrt(max(a.w - M[j] * M[j], 0.0)); }
    tab[o + j] = spsQ(r);
    D[j] = sd;
  }
  tab[o + 7u] = pack2x16float(vec2f((D[1] + D[2] + D[3]) / 3.0, (D[4] + D[5] + D[6]) / 3.0));
  if (w <= 1e-5) { return; }
  M[7] = a7.y / w;
  let R = J.e.y;
  for (var m = 0u; m < J.n.x && m < 256u; m++) {
    let e = ent(m, s); if (e == NONE) { continue; }
    let x = unpack4x8snorm(tab[e]) * 3.0 + a7.z; let y = unpack4x8snorm(tab[e + 1u]) * 3.0 + vec4f(a7.zzz, a7.w);
    tab[e] = pack4x8snorm((x - vec4f(M[0], M[1], M[2], M[3])) / R);
    tab[e + 1u] = pack4x8snorm((y - vec4f(M[4], M[5], M[6], M[7])) / R);
  }
}

var<private> KL: f32;
fn est(s: u32) {
  let o = s * 8u; let sp = unpack2x16float(tab[o + 7u]);
  for (var j = 0u; j < 8u; j++) { D[j] = 0.0; }
  var w = 0.0;
  if (J.b.w > 0.0) {
    for (var k = 0u; k < 4u; k++) {
      let wk = J.w[k]; if (wk <= 0.0) { continue; }
      let e = ent(J.sel[k], s); if (e == NONE) { continue; }
      w += wk;
      let x = unpack4x8snorm(tab[e]) * wk; let y = unpack4x8snorm(tab[e + 1u]) * wk;
      for (var j = 0u; j < 4u; j++) { D[j] += x[j]; D[j + 4u] += y[j]; }
    }
  }
  let k = select(0.0, J.b.w * min(w, 1.0), w > 1e-4);
  let sc = J.e.y * k / max(w, 1e-4);
  let up = 0.3466 * mix(J.b.z, J.c.y, k);
  KL = k;
  let ch = warmV(D[7] * sc * J.e.w);
  for (var j = 0u; j < B; j++) {
    let sd = select(sp.x, sp.y, j >= 4u);
    V[j] = spsD(tab[o + j]) + vec3f(up * sd * sd + D[j] * sc) + ch;
  }
}

var<private> U: array<vec3f, ${B}>;
// chain of strand s up to the top leader, added into U
fn chain(s: u32, sg: f32) {
  let L = info[s]; if (L == NONE) { return; }
  est(L); for (var j = 0u; j < B; j++) { U[j] += V[j] * sg; }
  if (L != s) { est(s); for (var j = 0u; j < B; j++) { U[j] += V[j] * sg; } }
}
@compute @workgroup_size(64) fn blend(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let jb = dst.d[dst.d[1].x + wg.x * 2u];
  if (li >= jb.y) { return; }
  var s = jb.x + li;
  if ((jb.x & 0x80000000u) != 0u) { s = dst.d[dst.d[1].x + (jb.x & 0x7fffffffu) + (li >> 1u)][(li & 1u) * 2u]; }
  if (s >= J.a.y) { return; }
  let L = info[s];
  let o = dst.d[2].x + s * 2u;
  if (L == NONE) { return; }
  if (J.c.z == 0.0) {
    if (L == s) { return; }
    est(s);
    for (var j = 0u; j < B; j++) { U[j] = V[j]; }
  } else {
    let mp = dst.d[1].z; let slot = dst.d[mp + (s >> 2u)][s & 3u];
    let lead = info[J.o.z + slot];
    if (lead == s) { return; }
    for (var j = 0u; j < B; j++) { U[j] = vec3f(0.0); }
    if (lead == L) { est(s); for (var j = 0u; j < B; j++) { U[j] = V[j]; } }
    else { chain(lead, -1.0); chain(s, 1.0); }
  }
  let lift = vec3f(mix(J.c.x, J.e.z, KL));
  for (var j = 0u; j < B; j++) { U[j] += lift; }
  dst.d[o] = vec4u(spsQ(U[0]), spsQ(U[1]), spsQ(U[2]), spsQ(U[3]));
  dst.d[o + 1u] = vec4u(spsQ(U[4]), spsQ(U[5]), spsQ(U[6]), 0u);
}
`;
