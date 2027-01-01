import { layout, bg } from '../station/surface/util.js';
import { commonWGSL, PAGE, BORDER, CELL, APRON, GEN, SLOTS, ATLAS, LEVELS, TAB, HDR } from './common.js';
import { DETAIL_WGSL } from './detail.js';
import { BHASH, BCELL } from './blocks.js';
import { DMAP, DCELL } from './field.js';

export const QCOST = {
  opening: [
    [-1, -0.2],
    [-0.5, -0.11],
    [0, 0],
  ],
  crag: [
    [-1, -0.2],
    [-0.5, -0.11],
    [0, 0],
  ],
  pier: [
    [-1, -0.16],
    [-0.5, -0.04],
    [0, 0],
  ],
  cove: [
    [-1, -0.16],
    [-0.5, -0.06],
    [0, 0],
  ],
  close: [
    [-1, -0.44],
    [-0.5, -0.38],
    [0, 0],
  ],
  default: [
    [-1, -0.18],
    [-0.5, -0.07],
    [0, 0],
  ],
};
const REQ = 16384,
  BATCH = 96,
  CLASSES = 4,
  NB = Math.ceil(SLOTS / BATCH);
const O = {};
let at = 0;
const reg = (n, c) => {
  O[n] = at;
  at += c;
};
reg('cnt', 32);
reg('rk', REQ);
reg('rx', REQ);
reg('ry', REQ);
reg('rd', REQ);
reg('rh', REQ);
reg('list', REQ * CLASSES);
reg('free', SLOTS);
reg('sk', SLOTS);
reg('sx', SLOTS);
reg('sy', SLOTS);
reg('sd', SLOTS);
reg('su', SLOTS);
reg('sb', SLOTS);
reg('job', SLOTS);
const AHEAD = 3072,
  SHOTS = 6;
reg('ah', AHEAD * 3 * SHOTS);
reg('ahn', 8);
const WORDS = at;

const HEAD = `// #include globals
// #include math
// #include view
`;

function manageWGSL(site) {
  return (
    HEAD +
    `fn sxCell(i: u32) -> u32 { return tab[SX_TAB + SX_HDR + (i >> 2u)][i & 3u]; }
` +
    commonWGSL(site) +
    Object.entries(O)
      .map(([k, v]) => `const O_${k} = ${v}u;`)
      .join('\n') +
    /* wgsl */ `
const SLOTS = ${SLOTS}u; const REQ = ${REQ}u; const BATCH = ${BATCH}u;
//
struct SU { a: vec4u, b: vec4f, c: vec4u, k: array<vec4f, 6>, e: vec4u, q: vec4f };
@group(1) @binding(0) var<uniform> U: SU;
@group(1) @binding(1) var<storage, read_write> S: array<atomic<u32>>;
@group(1) @binding(2) var<storage, read_write> tab: array<vec4u>;
@group(1) @binding(3) var<storage, read_write> ind: array<u32>;
@group(1) @binding(4) var g0: texture_2d<f32>;
@group(1) @binding(5) var gD: texture_depth_2d;
@group(1) @binding(6) var g3: texture_2d<f32>;
fn ld(i: u32) -> u32 { return atomicLoad(&S[i]); }
fn st(i: u32, v: u32) { atomicStore(&S[i], v); }
fn sxAuto() -> f32 { return bitcast<f32>(ld(O_cnt + 11u)); }

@compute @workgroup_size(64) fn clear(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i < REQ) { st(O_rk + i, 0u); st(O_rh + i, 0u); st(O_rd + i, 0xffffffffu); }
  if (i < 32u && i != 9u && (i != 11u || U.a.z != 0u)) { st(O_cnt + i, 0u); }
  if (i < SLOTS && U.a.z != 0u) { st(O_sk + i, 0u); }
  if (i < SX_TAB + SX_HDR) { tab[i] = vec4u(0u); }
}

var<private> wDepth: u32;
fn want(chart: u32, slab: i32, l: u32, p: vec2f, cls: u32) { wantId(sxId(chart, l, vec2i(floor(p / (sxTexel(l) * SX_PAGE))), slab), cls); }
fn wantId(id: vec2u, cls: u32) {
  let k = sxKey(id);
  var h = k & (REQ - 1u);
  for (var n = 0; n < 32; n++) {
    var cur = ld(O_rk + h);
    if (cur == 0u) {
      let r = atomicCompareExchangeWeak(&S[O_rk + h], 0u, k);
      if (r.exchanged) {
        st(O_rx + h, id.x); st(O_ry + h, id.y); atomicMin(&S[O_rd + h], wDepth);
        let j = atomicAdd(&S[O_cnt + cls], 1u);
        st(O_list + cls * REQ + j, h);
        return;
      }
      cur = r.old_value;
      if (cur == 0u) { continue; }
    }
    if (cur == k) { if (ld(O_rd + h) > wDepth) { atomicMin(&S[O_rd + h], wDepth); } return; }
    h = (h + 1u) & (REQ - 1u);
  }
}
fn wantAll(chart: u32, slab: i32, p: vec2f, lf: f32, reach: f32) {
  let top = u32(SX_TOP);
  let l = min(u32(lf), top);
  //
  want(chart, slab, sxUp(l), p, 0u);
  if (sxBlend(lf, U.q.x) > 0.0) { want(chart, slab, min(l + 1u, top), p, 1u); }
  want(chart, slab, l, p, 2u);
  let e = vec2f(reach, -reach);
  if (sxAuto() < 0.01 && U.q.x > -0.5) { want(chart, slab, l, p + e, 3u); }
}
fn wantMap(fam: u32, P: vec3f, N: vec3f, V: vec3f, fpx: f32, reach: f32) {
  if (sxSeen(fam, P) <= 0.0 || sxReach(fam, fpx, U.q) <= 0.0) { return; }
  let M = sxMap(fam, P, N, V, fpx);
  let lf = sxLevel(fpx, M.nv, U.b.z + sxAuto() + M.lb);
  if (lf >= SX_TOP + 1.0) { return; }
  //
  let near = u32(clamp(distance(P, frame.camPos.xyz) * 4.0, 0.0, 65535.0)) << 16u;
  wDepth = select(0u, near | u32(clamp((M.depth + 1000.0) * 32.0, 0.0, 65535.0)), fam >= 2u);
  wantAll(M.chart, M.slab, M.p, lf, reach);
  if (M.w2 > 0.0 && U.q.x > -0.5) { wantAll(M.chart2, M.slab2, M.p2, lf, reach); }
}

@compute @workgroup_size(8, 8) fn feedback(@builtin(global_invocation_id) g: vec3u) {
  let stp = U.a.w;
  let j = vec2u((U.c.x * 3u) % stp, (U.c.x * 5u) % stp);
  let qi = g.xy * stp + j;
  if (any(qi >= vec2u(frame.resolution.xy))) { return; }
  let q = vec2i(qi);
  let d0 = textureLoad(gD, q, 0); if (d0 <= 0.0) { return; }
  let a = textureLoad(g0, q, 0); let m = u32(a.w) & 31u;
  let fam = sxFam(m); if (fam > 3u) { return; }
  let z = linearDepth(d0);
  let uv = (vec2f(q) + 0.5) * frame.resolution.zw; let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) - frame.jitter.xy;
  let s = ndc * vec2f(frame.camRight.w * frame.camUp.w, frame.camRight.w);
  let rel = (frame.camFwd.xyz + frame.camRight.xyz * s.x + frame.camUp.xyz * s.y) * z;
  let P = frame.camPos.xyz + rel; let V = -normalize(rel);
  var N = normalize(a.xyz); let code = u32(a.w);
  if ((code & 128u) != 0u) { if (dot(N, V) < -0.3) { N = -N; } } else if ((code & 64u) != 0u && dot(N, V) < 0.0) { N = -N; }
  let fpx = (2.0 * frame.camRight.w) / frame.resolution.y * z;
  let reach = fpx * f32(stp) * 0.75;
  var turf = 0.0;
  if (fam == 0u) { turf = textureLoad(g3, q, 0).b; }
  if (turf < 0.7) { wantMap(fam, P, N, V, fpx, reach); }
  if (turf > 0.01) { wantMap(1u, P, N, V, fpx, reach); }
}

//
const AHEAD = ${AHEAD}u;
@compute @workgroup_size(64) fn learn(@builtin(global_invocation_id) g: vec3u) {
  let s = U.e.x - 1u; let i = g.x;
  let n0 = ld(O_cnt); let n1 = ld(O_cnt + 1u); let n2 = ld(O_cnt + 2u);
  if (i == 0u) { st(O_ahn + s, min(n0 + n1 + n2, AHEAD)); }
  if (i >= min(n0 + n1 + n2, AHEAD)) { return; }
  var h: u32;
  if (i < n0) { h = ld(O_list + i); } else if (i < n0 + n1) { h = ld(O_list + REQ + i - n0); } else { h = ld(O_list + 2u * REQ + i - n0 - n1); }
  let o = O_ah + (s * AHEAD + i) * 3u;
  st(o, ld(O_rx + h)); st(o + 1u, ld(O_ry + h)); st(o + 2u, ld(O_rd + h));
}
@compute @workgroup_size(64) fn ahead(@builtin(global_invocation_id) g: vec3u) {
  let s = U.e.y - 1u; let i = g.x;
  if (i >= min(ld(O_ahn + s), U.e.z)) { return; }
  let o = O_ah + (s * AHEAD + i) * 3u;
  wDepth = ld(o + 2u);
  wantId(vec2u(ld(o), ld(o + 1u)), 3u);
}

//
@compute @workgroup_size(1) fn govern() {
  let need = f32(ld(O_cnt) + ld(O_cnt + 1u) + ld(O_cnt + 2u)) / f32(SLOTS);
  var b = sxAuto();
  if (U.c.w == 1u) {
    //
    if (need > 0.8) { b = min(b + log2(need / 0.8) * 0.9 + 0.1, 3.0); }
  } else if (U.c.w == 0u) {
    if (need > 0.75) { b = min(b + 0.04 + (need - 0.75) * 0.6, 3.0); } else if (need < 0.5) { b = max(b - 0.02, 0.0); }
  }
  st(O_cnt + 11u, bitcast<u32>(b));
}

@compute @workgroup_size(64) fn touch(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= SLOTS) { return; }
  let k = ld(O_sk + i); if (k == 0u) { return; }
  var h = k & (REQ - 1u);
  for (var n = 0; n < 32; n++) {
    let cur = ld(O_rk + h);
    if (cur == 0u) { return; }
    if (cur == k) {
      if (ld(O_rx + h) == ld(O_sx + i) && ld(O_ry + h) == ld(O_sy + i)) { st(O_rh + h, 1u); st(O_su + i, U.a.x); atomicAdd(&S[O_cnt + 7u], 1u); }
      else { st(O_rh + h, 1u); }
      return;
    }
    h = (h + 1u) & (REQ - 1u);
  }
}

var<workgroup> wsum: array<u32, 256>;
var<workgroup> wn: u32;
fn scan(t: u32, v: u32) -> vec2u {
  wsum[t] = v; workgroupBarrier();
  for (var o = 1u; o < 256u; o <<= 1u) {
    var x = wsum[t]; if (t >= o) { x += wsum[t - o]; }
    workgroupBarrier(); wsum[t] = x; workgroupBarrier();
  }
  let r = vec2u(wsum[t] - v, wsum[255]); workgroupBarrier();
  return r;
}

fn give(at: u32, h: u32, now: u32) {
  let s = ld(O_free + at);
  st(O_sk + s, ld(O_rk + h)); st(O_sx + s, ld(O_rx + h)); st(O_sy + s, ld(O_ry + h)); st(O_sd + s, ld(O_rd + h)); st(O_su + s, now);
  st(O_sb + s, bitcast<u32>(select(U.b.x, U.b.x - 100.0, U.b.w > 0.5)));
  st(O_job + at, s);
}
@compute @workgroup_size(256) fn alloc(@builtin(local_invocation_index) t: u32) {
  let now = U.a.x;
  //
  var nf = 0u;
  let per = (SLOTS + 255u) / 256u;
  var cls: array<u32, ${Math.ceil(SLOTS / 256)}>;
  for (var j = 0u; j < per; j++) {
    let i = t * per + j; var c = 9u;
    if (i < SLOTS) {
      let k = ld(O_sk + i); let age = now - ld(O_su + i);
      if (k == 0u) { c = 0u; } else if (age > 120u) { c = 1u; } else if (age > 30u) { c = 2u; } else if (age > U.c.y) { c = 3u; }
    }
    cls[j] = c;
  }
  for (var pass_ = 0u; pass_ < 4u; pass_++) {
    if (t == 0u) { wn = nf; }
    if (workgroupUniformLoad(&wn) >= U.a.y) { break; }
    workgroupBarrier();
    var cnt = 0u;
    for (var j = 0u; j < per; j++) { cnt += select(0u, 1u, cls[j] == pass_); }
    let r = scan(t, cnt);
    var at = nf + r.x;
    for (var j = 0u; j < per; j++) { if (cls[j] == pass_) { st(O_free + at, t * per + j); at++; } }
    nf += r.y;
  }
  //
  var cap = min(nf, U.a.y);
  if (U.c.w == 0u && U.c.y > 0u) {
    var miss = 0u;
    for (var c = 0u; c < 3u; c++) { let n = min(ld(O_cnt + c), REQ); for (var q = t; q < n; q += 256u) { if (ld(O_rh + ld(O_list + c * REQ + q)) == 0u) { miss++; } } }
    let m = scan(t, miss).y;
    cap = min(nf, clamp(m / 6u, U.a.y, max(U.a.y, select(${BATCH}u, U.a.y, U.q.x < 0.0 || U.e.w != 0u))));
  }
  var ng = 0u; var nw = 0u;
  if (U.c.w != 0u) {
    //
    let run = REQ / 256u; var cnt = 0u;
    for (var j = 0u; j < run; j++) { let h = t * run + j; if (ld(O_rk + h) != 0u && ld(O_rh + h) == 0u) { cnt++; } }
    let r = scan(t, cnt);
    var at = r.x;
    if (cnt > 0u) {
      for (var j = 0u; j < run; j++) {
        let h = t * run + j;
        if (at >= cap) { break; }
        if (ld(O_rk + h) == 0u || ld(O_rh + h) != 0u) { continue; }
        give(at, h, now); at++;
      }
    }
    ng = r.y; nw = r.y;
  }
  for (var c = 0u; c < select(${CLASSES}u, 0u, U.c.w != 0u); c++) {
    if (t == 0u) { wn = min(ld(O_cnt + c), REQ); }
    workgroupBarrier();
    let n = workgroupUniformLoad(&wn);
    workgroupBarrier();
    let run = (n + 255u) / 256u;
    var cnt = 0u;
    for (var j = 0u; j < run; j++) { let q = t * run + j; if (q < n && ld(O_rh + ld(O_list + c * REQ + q)) == 0u) { cnt++; } }
    let r = scan(t, cnt);
    var at = ng + r.x;
    if (cnt > 0u && at < cap) {
      for (var j = 0u; j < run; j++) {
        let q = t * run + j;
        if (q >= n || at >= cap) { break; }
        let h = ld(O_list + c * REQ + q);
        if (ld(O_rh + h) != 0u) { continue; }
        give(at, h, now);
        at++;
      }
    }
    ng += r.y;
    if (c < 3u) { nw += r.y; }
  }
  if (t == 0u) {
    let made = min(ng, cap);
    st(O_cnt + 4u, nf); st(O_cnt + 5u, made); st(O_cnt + 8u, nw); st(O_cnt + 10u, ng - made);
    atomicAdd(&S[O_cnt + 9u], made);
    for (var b = 0u; b < min(${NB}u, (max(U.a.y, BATCH) + BATCH - 1u) / BATCH); b++) {
      let n = min(u32(max(i32(made) - i32(b * BATCH), 0)), BATCH);
      ind[b * 8u] = ${GEN / 8}u; ind[b * 8u + 1u] = ${GEN / 8}u; ind[b * 8u + 2u] = n;
      ind[b * 8u + 4u] = ${Math.ceil(CELL / 8)}u; ind[b * 8u + 5u] = ${Math.ceil(CELL / 8)}u; ind[b * 8u + 6u] = n;
    }
  }
}

@compute @workgroup_size(64) fn clear2(@builtin(global_invocation_id) g: vec3u) { if (g.x < SX_TAB) { st(O_rh + g.x, 0u); } }
@compute @workgroup_size(64) fn publish(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i == 0u) { tab[0] = vec4u(U.c.z, bitcast<u32>(U.b.z + sxAuto()), bitcast<u32>(1.0), U.c.w); for (var j = 0u; j < 6u; j++) { tab[1u + j] = bitcast<vec4u>(U.k[j]); } tab[7] = bitcast<vec4u>(U.q); }
  if (i >= SLOTS) { return; }
  let k = ld(O_sk + i); if (k == 0u) { return; }
  let id = vec2u(ld(O_sx + i), ld(O_sy + i));
  atomicAdd(&S[O_cnt + 6u], 1u); atomicAdd(&S[O_cnt + 16u + sxIdL(id)], 1u);
  var fade = saturate((U.b.x - bitcast<f32>(ld(O_sb + i))) / U.b.y);
  if (U.b.w > 0.5) { fade = 1.0; st(O_sb + i, bitcast<u32>(U.b.x - 100.0)); }
  var h = k & (SX_TAB - 1u);
  for (var n = 0; n < 64; n++) {
    let r = atomicCompareExchangeWeak(&S[O_rh + h], 0u, 7u);
    if (r.exchanged) { tab[h + SX_HDR] = vec4u(k, i | (u32(fade * 255.0 + 0.5) << 16u), id.x, id.y); return; }
    if (r.old_value != 0u) { h = (h + 1u) & (SX_TAB - 1u); }
  }
}
`
  );
}

const dOff = (site) =>
  Math.ceil(
    ((site.facing ? site.facing.D[0] * site.facing.D[1] * site.facing.D[2] : 4) +
      (site.form
        ? site.form.off -
          site.facing.D[0] * site.facing.D[1] * site.facing.D[2] +
          site.form.D[0] * site.form.D[1] * 2 +
          (site.extraN || 0)
        : 0)) /
      4,
  ) * 4;
export const siteWGSL = (site) => /* wgsl */ `
@group(1) @binding(4) var sxSite: texture_2d_array<f32>;
@group(1) @binding(5) var<storage, read> sxBlk: array<u32>;
const SX_SITE = vec4f(${(site.rect || [0, 0, 1, 0]).map((v) => (+v).toFixed(5)).join(',')});
@group(1) @binding(6) var<storage, read> sxFace: array<u32>;
fn sxCell(i: u32) -> u32 { return sxFace[i]; }
var<private> gWorld: vec3f; var<private> gDepth: f32; var<private> gTol: f32; var<private> gPr: u32;
var<private> gU: vec3f; var<private> gV: vec3f;
//
const SX_DOFF = ${dOff(site)}u;
var<private> gSide: u32;
fn sxDOrg(pr: u32) -> vec2f { var o = array<vec2f, 13>(${(site.depths?.org || Array(13).fill([0, 0])).map((o) => `vec2f(${o[0].toFixed(3)}, ${o[1].toFixed(3)})`).join(', ')}); return o[pr]; }
fn sxDm(b: u32, c: vec2i) -> f32 { let q = clamp(c, vec2i(0), vec2i(${DMAP - 1})); return bitcast<f32>(sxFace[b + u32(q.y * ${DMAP} + q.x)]); }
fn sxPlace(p: vec2f) -> vec3f {
  let n = cross(gU, gV); let o = gU * p.x + gV * p.y;
  let q = (p - sxDOrg(gPr)) / ${DCELL.toFixed(2)} - 0.5; let i = vec2i(floor(q)); let t = fract(q);
  let b = SX_DOFF + (gPr * 2u + gSide) * ${DMAP * DMAP}u;
  let d = mix(mix(sxDm(b, i), sxDm(b, i + vec2i(1, 0)), t.x), mix(sxDm(b, i + vec2i(0, 1)), sxDm(b, i + vec2i(1, 1)), t.x), t.y);
  let P = o + n * d;
  if (gPr == 0u) { let h = siteAt(P.xz, 0).x; return vec3f(P.x, select(P.y, h, h > -5.0), P.z); }
  return P;
}
fn siteAt(xz: vec2f, l: i32) -> vec4f {
  let q = (xz - SX_SITE.xy) * SX_SITE.z - 0.5; let D = vec2i(textureDimensions(sxSite)) - 1;
  let i = vec2i(floor(q)); let f = fract(q);
  let a = textureLoad(sxSite, clamp(i, vec2i(0), D), l, 0); let b = textureLoad(sxSite, clamp(i + vec2i(1, 0), vec2i(0), D), l, 0);
  let c = textureLoad(sxSite, clamp(i + vec2i(0, 1), vec2i(0), D), l, 0); let d = textureLoad(sxSite, clamp(i + vec2i(1, 1), vec2i(0), D), l, 0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
fn bf(i: u32) -> f32 { return bitcast<f32>(sxBlk[i]); }
fn bHash(pr: u32, c: vec2i, s: i32) -> u32 {
  var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (bitcast<u32>(s * 8 + i32(pr)) * 0xcb1ab31fu);
  h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; return h & ${BHASH - 1}u;
}
struct Blk { id: u32, q: vec2f, hs: vec2f, ax: vec2f, kind: u32, c: vec2f };
//
fn blockAt(p: vec2f) -> Blk {
  var o = Blk(0u, vec2f(0), vec2f(1), vec2f(1, 0), 0u, p);
  var c = vec2i(floor(p / ${BCELL.toFixed(1)}));
  if (gPr == 5u) { c.x = ((c.x % 48) + 48) % 48; }
  let h = bHash(gPr, c, 0); let a = sxBlk[h * 2u]; let n = min(sxBlk[h * 2u + 1u], 128u);
  var best = 1e9;
  for (var i = 0u; i < n; i++) {
    let b = sxBlk[a + i]; let fl = sxBlk[b + 7u];
    if ((fl & 15u) != gPr) { continue; }
    let dz = abs(bf(b + 6u) - gDepth);
    if (dz > gTol) { continue; }
    var d = p - vec2f(bf(b), bf(b + 1u));
    if (gPr == 5u) { d.x -= 48.0 * round(d.x / 48.0); }
    let ax = vec2f(bf(b + 4u), bf(b + 5u)); let hs = vec2f(bf(b + 2u), bf(b + 3u));
    let q = vec2f(dot(d, ax), dot(d, vec2f(-ax.y, ax.x)));
    let e = abs(q) - hs; let od = max(e.x, e.y);
    if (od > 0.03) { continue; }
    let rk = dz + max(od, 0.0) * 20.0 + hs.x * hs.y * 0.05;
    if (rk < best) { best = rk; o = Blk(sxBlk[b + 8u], q, hs, ax, fl >> 8u, p - d); }
  }
  return o;
}
`;

export function genWGSL(site, detail = DETAIL_WGSL) {
  return (
    commonWGSL(site) +
    siteWGSL(site) +
    detail +
    /* wgsl */ `
@group(0) @binding(0) var<storage, read> S: array<u32>;
@group(0) @binding(1) var<storage, read_write> G: array<vec4u>;
@group(0) @binding(2) var<uniform> B: vec4u;
@group(0) @binding(3) var outA: texture_storage_2d_array<rgba8unorm, write>;
const GEN = ${GEN}u; const CELL = ${CELL}u;
fn pk(a: f32, b: f32) -> u32 { return pack2x16float(vec2f(a, b)); }

@compute @workgroup_size(8, 8) fn gen(@builtin(global_invocation_id) g: vec3u) {
  let s = S[${O.job}u + B.x + g.z]; let id = vec2u(S[${O.sx}u + s], S[${O.sy}u + s]);
  let chart = sxIdChart(id); let l = sxIdL(id); let tx = sxTexel(l);
  let ij = sxIdC(id) * ${PAGE} + vec2i(g.xy) - ${BORDER + APRON};
  let p = (vec2f(ij) + 0.5) * tx;
  gPr = chart & 15u; gDepth = f32(S[${O.sd}u + s] & 0xffffu) / 32.0 - 1000.0; gTol = 0.8 + tx * SX_PAGE * 0.8; gSide = u32(sxIdSlab(id));
  if (chart < 32u) { gU = sxRU(gPr); gV = sxRV(gPr); gWorld = sxPlace(p); }
  var D = detail(p, tx, chart);
  if ((bitcast<u32>(D.height) & 0x7f800000u) == 0x7f800000u) { D = detailInit(); }
  let gi = ((g.z * GEN + g.y) * GEN + g.x) * 2u;
  G[gi] = vec4u(bitcast<u32>(D.height), pk(D.color.r, D.color.g), pk(D.color.b, D.rough), pack4x8unorm(vec4f(D.cavity, D.metal, sqrt(D.variance), 0.0)));
  G[gi + 1u] = vec4u(pk(D.tilt.x, D.tilt.y), 0u, 0u, 0u);
}
fn H(i: i32) -> f32 { return bitcast<f32>(G[i * 2].x); }
@compute @workgroup_size(8, 8) fn derive(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= CELL || g.y >= CELL) { return; }
  let s = S[${O.job}u + B.x + g.z]; let id = vec2u(S[${O.sx}u + s], S[${O.sy}u + s]); let tx = sxTexel(sxIdL(id));
  let i = i32((g.z * GEN + g.y + ${APRON}u) * GEN + g.x + ${APRON}u); let W = i32(GEN);
  let h = H(i);
  //
  let sx = (H(i + 1 - W) + 2.0 * H(i + 1) + H(i + 1 + W) - H(i - 1 - W) - 2.0 * H(i - 1) - H(i - 1 + W)) / (8.0 * tx);
  let sy = (H(i - 1 + W) + 2.0 * H(i + W) + H(i + 1 + W) - H(i - 1 - W) - 2.0 * H(i - W) - H(i + 1 - W)) / (8.0 * tx);
  //
  var occ = 0.0;
  var d = array<vec2i, 8>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1), vec2i(1, 1), vec2i(-1, 1), vec2i(1, -1), vec2i(-1, -1));
  for (var k = 0; k < 8; k++) {
    let o = d[k].x + d[k].y * W; let sc = select(1.0, 1.414, k > 3) * tx;
    let r2 = select(6, 4, k > 3);
    occ += saturate(max((H(i + o * 2) - h) / (2.0 * sc), (H(i + o * r2) - h) / (f32(r2) * sc)) - 0.08);
  }
  let e = G[i * 2]; let c0 = unpack2x16float(e.y); let c1 = unpack2x16float(e.z); let c2 = unpack4x8unorm(e.w);
  let o = vec2i(sxSlot(s) - SX_BORD) + vec2i(g.xy);
  let n = clamp(vec2f(sx, sy) + unpack2x16float(G[i * 2 + 1].x), vec2f(-2.0), vec2f(2.0));
  let enc = sign(n) * sqrt(abs(n) * 0.5);
  let ch = sxIdChart(id); let ao = select(select(0.45, 0.6, ch >= 16u), 0.35, ch >= 32u);
  textureStore(outA, o, 0, vec4f(vec3f(c0, c1.x) * 0.4, c1.y + c2.z * c2.z * 0.6 + 0.5));
  textureStore(outA, o, 1, vec4f(enc * 0.5 + 0.5, c2.x * (1.0 - ao * saturate(occ / 8.0 * 1.6)), c2.y));
}
`
  );
}

const genLayouts = (d) => [
  layout(d, ['s', 'w', 'u', 'Wa:rgba8unorm']),
  d.createBindGroupLayout({
    entries: [
      {
        binding: 4,
        visibility: GPUShaderStage.COMPUTE,
        texture: { sampleType: 'unfilterable-float', viewDimension: '2d-array' },
      },
      { binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
    ],
  }),
];
const compile = (d, E, code, L, names, label) => {
  const module = d.createShaderModule({ code: E.lib.resolve(code), label }),
    pl = d.createPipelineLayout({ bindGroupLayouts: L });
  return Promise.all(
    names.map((entryPoint) =>
      d.createComputePipelineAsync({ label: label + '.' + entryPoint, layout: pl, compute: { module, entryPoint } }),
    ),
  );
};
const GN = ['gen', 'derive'];

const KNOWN_SITE = {
  tower: [16, -14, 12.5, 16],
  bearing: 0.15938987304781807,
  rect: [-105.20500183105469, -92.23999786376953, 1.3333333333333333, 0],
  roff: 353400,
  extraN: 4500,
  facing: { o: [-107.30000305175781, -8.5, -93.93000030517578], cell: 1.5, D: [150, 28, 82] },
  form: { o: [-107.30000305175781, -93.93000030517578], D: [90, 50], off: 344400 },
  depths: {
    org: [
      [-154.8000030517578, -192.43000030517578],
      [-154.8000030517578, -147.5],
      [-179.2545200254202, -147.5],
      [-192.43000030517578, -147.5],
      [-186.608426233923, -147.5],
      [-154.8000030517578, -174.09263836483976],
      [-179.2545200254202, -169.97616386187715],
      [-192.43000030517578, -154.83811833941957],
      [-186.608426233923, -137.54616355670134],
      [-165.1999969482422, -128.22969210549655],
      [-140.7454799745798, -132.34616660845916],
      [-127.56999969482422, -147.48421213091675],
      [-133.391573766077, -164.77616691363494],
    ],
  },
};
let early = null;
export function compileEarly(E) {
  try {
    const d = E.device;
    if (!d || E.options?.streamTex === false) return;
    const code = genWGSL(KNOWN_SITE),
      job = compile(d, E, code, genLayouts(d), GN, 'sxGen');
    job.catch(() => {});
    early = { d, code, job };
  } catch {
    early = null;
  }
}

export function createStream(ctx, site, opts = {}) {
  const d = ctx.device,
    E = ctx.engine;
  const cfg = {
    perFrame: opts.perFrame ?? 32,
    every: 2,
    cutCap: 384,
    fade: 0.25,
    bias: opts.bias ?? 0,
    step: 8,
    debug: 0,
    ahead: 1.6,
    aheadCap: 48,
    k: new Array(24).fill(1),
    q: 0,
    spare: null,
  };
  const own = [];
  const buf = (size, usage, label) => {
    const b = d.createBuffer({ size, usage, label });
    own.push(b);
    return b;
  };
  const atlas = d.createTexture({
    label: 'sxAtlas',
    size: [ATLAS, ATLAS, 2],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
  });
  own.push(atlas, site.tex);
  const view = atlas.createView({ dimension: '2d-array' });
  const U_ = GPUBufferUsage;
  let fd = site.facing?.data || new Uint32Array(4);
  site.extraN = site.extra ? site.extra.length : 0;
  if (site.form) {
    const a = new Uint32Array(site.form.off + site.form.data.length + site.extraN);
    a.set(fd);
    a.set(site.form.data, site.form.off);
    if (site.extra) a.set(site.extra, site.roff);
    fd = a;
  }
  const fb = Math.ceil(fd.length / 4) * 16;
  const tab = buf((TAB + HDR) * 16 + fb, U_.STORAGE | U_.COPY_DST, 'sxTab');
  d.queue.writeBuffer(tab, (TAB + HDR) * 16, fd);
  const dd = site.depths?.data || new Float32Array(26 * DMAP * DMAP);
  const fbuf = buf(fb + dd.byteLength, U_.STORAGE | U_.COPY_DST, 'sxFace');
  d.queue.writeBuffer(fbuf, 0, fd);
  d.queue.writeBuffer(fbuf, fb, dd);
  const S = buf(WORDS * 4, U_.STORAGE | U_.COPY_SRC | U_.COPY_DST, 'sxState');
  const ind = buf(NB * 32, U_.STORAGE | U_.INDIRECT, 'sxInd');
  const gbytes = BATCH * GEN * GEN * 32;
  const G = buf(gbytes, U_.STORAGE, 'sxScratch');
  const ub = buf(512, U_.UNIFORM | U_.COPY_DST | U_.COPY_SRC, 'sxU');
  const bb = buf(NB * 256, U_.UNIFORM | U_.COPY_DST, 'sxB');
  const rb = buf(128, U_.MAP_READ | U_.COPY_DST, 'sxRead');
  const blk = buf(site.blocks.byteLength, U_.STORAGE | U_.COPY_DST, 'sxBlocks');
  d.queue.writeBuffer(blk, 0, site.blocks);
  {
    const a = new Uint32Array(NB * 64);
    for (let i = 0; i < NB; i++) a[i * 64] = i * BATCH;
    d.queue.writeBuffer(bb, 0, a);
  }
  const mL = layout(d, ['u', 'w', 'w', 'w', 't', 'd', 't']);
  const [gL, siteL] = genLayouts(d);
  const siteG = d.createBindGroup({
    layout: siteL,
    entries: [
      { binding: 4, resource: site.tex.createView({ dimension: '2d-array' }) },
      { binding: 5, resource: { buffer: blk } },
      { binding: 6, resource: { buffer: fbuf } },
    ],
  });
  const api = {
    cfg,
    view,
    tab,
    site,
    siteG,
    bytes: ATLAS * ATLAS * 8 + WORDS * 4 + gbytes + (TAB + HDR) * 16 + fb * 2 + dd.byteLength + site.blocks.byteLength,
    stats: {},
    on: true,
    ready: null,
    error: null,
    force: 0,
  };
  let qSent = 0,
    dirty = false,
    P = null,
    reset = true,
    frame = 1,
    now = 0,
    T0 = null,
    mbg = null;
  const comp = (code, L, names, label) => compile(d, E, code, L, names, label);
  const compGen = (code) => {
    const pre = early;
    early = null;
    const now = () => comp(code, [gL, siteL], GN, 'sxGen');
    if (pre && pre.d === d && pre.code === code) {
      api.early = true;
      return pre.job.catch(now);
    }
    return now();
  };
  const MN = ['clear', 'feedback', 'govern', 'touch', 'alloc', 'clear2', 'publish', 'learn', 'ahead'];
  const gbg = Array.from({ length: NB }, (_, i) => bg(d, gL, [S, G, { buffer: bb, offset: i * 256, size: 16 }, view]));
  const build = (detail) =>
    Promise.all([comp(manageWGSL(site), [ctx.globalLayout, mL], MN, 'sxMan'), compGen(genWGSL(site, detail))]).then(
      ([m, g]) => {
        if (api.gone) return;
        P = Object.fromEntries([...MN.map((n, i) => [n, m[i]]), ['gen', g[0]], ['derive', g[1]]]);
        reset = true;
      },
    );
  api.ready = build(DETAIL_WGSL).catch((e) => {
    api.error = String(e.message || e);
    console.warn('[streamtex] off:', api.error);
  });
  api.rebuild = (detail) => build(detail);
  api.reset = () => {
    reset = true;
  };
  const setQ = (v) => {
    const q = Math.max(-1, Math.min(0, +v || 0));
    if (q !== cfg.q) {
      cfg.q = q;
      dirty = true;
    }
    cfg.ahead = 1.6 + 0.8 * q;
    globalThis.STREAMTEX_FAR?.apply(q);
  };
  api.apply = setQ;
  api.spare = (ms) => {
    cfg.spare = ms == null ? null : Math.max(0, +ms);
  };
  const pause = (on) => api.spare(on ? 0 : null);
  const stats = async () => {
    const s = await api.read();
    return { pages: s.resident, pending: s.pending, generated: s.total };
  };
  api.consumer = {
    name: 'textures',
    kind: 'texture',
    weight: 1.5,
    min: -1,
    max: 0,
    cost: QCOST,
    apply: api.apply,
    pause,
    stats,
    setOn: (b) => {
      api.on = !!b;
      qSent = 9;
    },
  };
  {
    const uq = opts.q ?? (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('q') : null);
    if (uq != null && uq !== '') api.apply(uq);
  }
  let learnS = 0,
    aheadS = 0,
    aheadN = 0;
  const known = new Set();
  api.learn = (i, key) => {
    if (!P || i >= SHOTS || known.has(i + ':' + key)) return;
    known.add(i + ':' + key);
    learnS = i + 1;
  };
  api.ahead = (i, share = 1) => {
    aheadS = i >= 0 && i < SHOTS ? i + 1 : 0;
    aheadN = Math.ceil(AHEAD * share);
  };
  const u = new ArrayBuffer(176),
    uu = new Uint32Array(u),
    uf = new Float32Array(u);
  api.update = (enc, fr, T, fill) => {
    if (!P) return false;
    if (T0 !== T) {
      T0 = T;
      mbg = [0, 256].map((offset) =>
        bg(d, mL, [{ buffer: ub, offset, size: 176 }, S, tab, ind, T.g[0], T.dep, T.g[3]]),
      );
    }
    const full = fill === 2 || fill === true || reset,
      cut = !full && fill === 1;
    now += Math.min(Math.max(fr.dt || 0, 1 / 120), 0.1);
    frame++;
    const q = cfg.q,
      m = (a, b) => b + (b - a) * q;
    const every = q < -0.5 ? cfg.every + 2 : q < -0.15 ? cfg.every + 1 : cfg.every;
    const reach = 1 + 0.5 * q;
    if (!full && !cut && !learnS && frame % every && Math.abs(q - qSent) < 0.05) {
      if (dirty) {
        uf[40] = qSent;
        uf[41] = reach;
        uf[42] = q;
        uf[43] = 1;
        d.queue.writeBuffer(ub, 160, u, 160, 16);
        enc.copyBufferToBuffer(ub, 160, tab, 112, 16);
        dirty = false;
      }
      return true;
    }
    dirty = false;
    qSent = q;
    const step = full ? 4 : cut || learnS ? 6 : q < -0.5 ? cfg.step + 4 : cfg.step;
    let cap = full ? SLOTS : cut ? cfg.cutCap : Math.round((aheadS ? cfg.aheadCap : cfg.perFrame) * m(0.4, 1));
    const held = !full && !cut && cfg.spare != null;
    if (held) cap = Math.max(2, Math.min(cap, Math.floor(cfg.spare / 0.02)));
    uu.set([frame, cap, reset ? 1 : 0, step], 0);
    uf.set([now, cfg.fade, cfg.bias + m(1.0, 0), full || cut ? 1 : 0], 4);
    uu.set([full ? 0 : frame, full || cut ? 0 : 8, cfg.debug | (api.on ? 0 : 256), full ? 1 : 0], 8);
    uf.set(cfg.k, 12);
    uu[36] = learnS;
    uu[37] = full || cut ? 0 : aheadS;
    uu[38] = aheadN;
    uu[39] = held ? 1 : 0;
    learnS = 0;
    uf[40] = q;
    uf[41] = reach;
    uf[42] = q;
    uf[43] = 1;
    d.queue.writeBuffer(ub, 0, u);
    if (full) {
      uu[2] = 0;
      uu[11] = 2;
      uu[36] = 0;
      d.queue.writeBuffer(ub, 256, u);
    }
    reset = false;
    const p = enc.beginComputePass({ label: 'sxStream' });
    p.setBindGroup(0, E.globalBG);
    p.setBindGroup(1, mbg[0]);
    const run = (k, x, y = 1) => {
      p.setPipeline(P[k]);
      p.dispatchWorkgroups(x, y);
    };
    const fb = () => run('feedback', Math.ceil(fr.width / step / 8), Math.ceil(fr.height / step / 8));
    run('clear', Math.ceil(REQ / 64));
    fb();
    run('govern', 1);
    if (uu[36]) run('learn', AHEAD / 64);
    if (uu[37]) run('ahead', AHEAD / 64);
    if (full) {
      p.setBindGroup(1, mbg[1]);
      run('clear', Math.ceil(REQ / 64));
      fb();
    }
    run('touch', Math.ceil(SLOTS / 64));
    run('alloc', 1);
    const nb = Math.min(NB, Math.ceil(cap / BATCH));
    p.setBindGroup(1, siteG);
    for (let b = 0; b < nb; b++) {
      p.setBindGroup(0, gbg[b]);
      p.setPipeline(P.gen);
      p.dispatchWorkgroupsIndirect(ind, b * 32);
      p.setPipeline(P.derive);
      p.dispatchWorkgroupsIndirect(ind, b * 32 + 16);
    }
    p.setBindGroup(0, E.globalBG);
    p.setBindGroup(1, mbg[0]);
    run('clear2', TAB / 64);
    run('publish', Math.ceil(SLOTS / 64));
    p.end();
    api.lastFull = full;
    return true;
  };
  const parse = (a) =>
    (api.stats = {
      capacity: SLOTS,
      resident: a[6],
      used: a[7],
      generated: a[5],
      pending: a[8],
      dropped: a[10],
      total: a[9],
      free: a[4],
      poolMB: +(api.bytes / 1e6).toFixed(1),
      usedMB: +((a[6] * CELL * CELL * 8) / 1e6).toFixed(1),
      levels: Array.from(a.slice(16, 16 + LEVELS)),
      bias: cfg.bias + new Float32Array(a.buffer, a.byteOffset, 32)[11],
      wanted: a[0] + a[1] + a[2],
    });
  api.read = async () => {
    const b = d.createBuffer({ size: 128, usage: U_.MAP_READ | U_.COPY_DST }),
      e = d.createCommandEncoder();
    e.copyBufferToBuffer(S, 0, b, 0, 128);
    d.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const s = parse(new Uint32Array(b.getMappedRange().slice(0)));
    b.destroy();
    return s;
  };
  api.dispose = () => {
    api.gone = true;
    P = null;
    own.forEach((x) => x.destroy());
  };
  return api;
}
