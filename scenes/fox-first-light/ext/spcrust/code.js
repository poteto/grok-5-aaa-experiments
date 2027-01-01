export const MAXV = 2;
export const BOARD = 24;

export const TW = 136;
export const SIDE = [0, 16, 32, 64];

export const sideWords = (m) => ((m & 3) === 2 && m >> 2 ? (m >> 2) * 2 : SIDE[m & 3]);

const CODEC = `
fn crEnc(c0: vec3f) -> u32 {
  let c = clamp(select(c0, vec3f(0.0), c0 != c0), vec3f(0.0), vec3f(65000.0));
  let m = max(max(c.r, c.g), max(c.b, 1e-8));
  var e = max(-16.0, floor(log2(m))) + 16.0;
  var d = exp2(e - 24.0);
  if (floor(m / d + 0.5) >= 512.0) { d *= 2.0; e += 1.0; }
  let q = vec3u(floor(c / d + 0.5));
  return q.x | (q.y << 9u) | (q.z << 18u) | (u32(e) << 27u);
}
fn crDec(u: u32) -> vec3f { return vec3f(vec3u(u, u >> 9u, u >> 18u) & vec3u(511u)) * exp2(f32(u >> 27u) - 24.0); }
fn crH(v: f32) -> u32 { return pack2x16float(vec2f(v, 0.0)) & 0xffffu; }
fn crU16(u: u32) -> f32 { return unpack2x16float(u & 0xffffu).x; }
`;

const TONE = `fn crTone(x: vec3f, ex: f32) -> vec3f { let v = max(select(x, vec3f(0.0), x != x), vec3f(0.0)) * ex; return pow(v / (1.0 + v), vec3f(1.0 / 2.2)); }`;

export const PROBE =
  TONE +
  `
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var z: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> res: array<vec4f>;
@group(0) @binding(3) var<uniform> PP: array<vec4f, 2>;   // near, exposure, blocks x, blocks y; first block
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let P = PP[0];
  if (f32(g.x) >= P.z || f32(g.y) >= P.w) { return; }
  let dim = vec2i(textureDimensions(z));
  var s = vec4f(0.0); var zn = 1e9; var zf = 0.0; var zs = 0.0;
  for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) {
    let q = min(vec2i(g.xy) * 4 + vec2i(i, j), dim - 1);
    let d = textureLoad(z, q, 0);
    if (d > 0.0) { let w = P.x / d; s += vec4f(crTone(textureLoad(c, q, 0).rgb, P.y), 1.0); zn = min(zn, w); zf = max(zf, w); zs += log2(w); }
  } }
  let k = (u32(PP[1].x) + g.y * u32(P.z) + g.x) * 2u;
  res[k] = s / 16.0;
  res[k + 1u] = vec4f(select(0.0, zn, s.w > 0.0), zf, select(0.0, exp2(zs / max(s.w, 1.0)), s.w > 0.0), 0.0);
}`;

const SIDED = `fn crOdd(v: f32) -> bool { return v < 0.0 || v > 1.0; }
fn crGap(a: f32, b: f32) -> f32 { return (b - a) / max(1.0, 0.1 * max(abs(a), abs(b))); }`;

export const SNAP =
  TONE +
  `
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var z: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> res: array<u32>;
struct U { a: vec4u, b: vec4f, c: vec4u };   // a: tiles listed, jobs across, first word, first word of side data. c: first word of depths
@group(0) @binding(3) var<uniform> u: U;
@group(0) @binding(4) var<storage, read> list: array<u32>;
@group(0) @binding(5) var nrm: texture_2d<f32>;
@compute @workgroup_size(4, 4) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  let j = w.y * u.a.y + w.x; if (j >= u.a.x) { return; }
  let t = list[j];
  let q = vec2i(vec2u(t & 0xffffu, t >> 16u) * 4u + l.xy);
  let d = textureLoad(z, q, 0);
  let k = u.a.z + j * 16u + li;
  if ((l.x & 1u) == 0u && (l.y & 1u) == 0u) {
    var a = vec3f(0.0); var dz = 0.0;
    for (var i = 0; i < 4; i++) {
      let p = q + vec2i(i & 1, i >> 1); let e = textureLoad(z, p, 0);
      if (e > 0.0) { let N = textureLoad(nrm, p, 0).zw; a += vec3f(select(N, vec2f(0.0), N != N), 1.0); if (dz == 0.0) { dz = e; } }
    }
    let o = j * 4u + (l.x >> 1u) + l.y;
    res[u.a.w + o] = pack2x16float(clamp(a.xy / max(a.z, 1.0), vec2f(-60000.0), vec2f(60000.0)));
    res[u.c.x + o] = bitcast<u32>(dz);
  }
  if (d <= 0.0) { res[k] = 0u; return; }
  let v = vec3u(clamp(crTone(textureLoad(c, q, 0).rgb, u.b.x), vec3f(0.0), vec3f(1.0)) * 255.0 + 0.5);
  let zq = u32(clamp((log2(max(d, 1e-9)) + 30.0) * 8.0, 1.0, 255.0));
  res[k] = v.x | (v.y << 8u) | (v.z << 16u) | (zq << 24u);
}`;

export const DIFF =
  SIDED +
  `
@group(0) @binding(0) var<storage, read> snaps: array<u32>;
@group(0) @binding(1) var<storage, read_write> res: array<u32>;
struct U { a: vec4u, b: vec4f, c: vec4u };   // a: tiles, reference offset, first snapshot offset, result offset. b: far-off threshold, side threshold, shape threshold, gain on differences. c: side data offset, depth offset, report
@group(0) @binding(2) var<uniform> u: U;
fn rgb(v: u32) -> vec3f { return vec3f(vec3u(v, v >> 8u, v >> 16u) & vec3u(255u)); }
fn lum(v: vec3f) -> f32 { return dot(v, vec3f(0.25, 0.5, 0.25)); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = u.a.x; if (g.x >= n) { return; }
  let r0 = u.a.y + g.x * 16u; let s0 = u.a.z + (g.y * n + g.x) * 16u;
  let oi = u.a.w + g.y * n + g.x;
  if (u.c.z == 1u) {
    // fine contrast: how far neighbouring texels differ
    var s = 0.0; var k = 0.0;
    for (var i = 0u; i < 16u; i++) {
      let a = snaps[r0 + i]; if (a == 0u) { continue; }
      if ((i & 3u) < 3u) { let b = snaps[r0 + i + 1u]; if (b != 0u) { s += min(abs(lum(rgb(a)) - lum(rgb(b))), 40.0); k += 1.0; } }
      if (i < 12u) { let b = snaps[r0 + i + 4u]; if (b != 0u) { s += min(abs(lum(rgb(a)) - lum(rgb(b))), 40.0); k += 1.0; } }
    }
    res[oi] = select(0u, u32(s / max(k, 1.0) * 4.0) + 1u, k > 4.0);
    return;
  }
  var dz = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let a = bitcast<f32>(snaps[u.c.y + r0 / 4u + i]); let b = bitcast<f32>(snaps[u.c.y + s0 / 4u + i]);
    if (a > 0.0 && b > 0.0) { dz = max(dz, abs(a - b) / max(a, b)); }
  }
  if (u.c.z == 2u) { res[oi] = u32(min(dz, 1.0) * 1e6); return; }
  var sg = vec3f(0.0); var ab = 0.0; var big = 0u; var cnt = 0u;
  for (var i = 0u; i < 16u; i++) {
    let a = snaps[r0 + i]; let b = snaps[s0 + i];
    if (a == 0u && b == 0u) { continue; }
    cnt++;
    if (a == 0u || b == 0u) { big++; ab += 24.0; continue; }
    let d = (rgb(b) - rgb(a)) * u.b.w; sg += d;
    let m = (abs(d.x) + abs(d.y) + abs(d.z)) / 3.0; ab += m;
    if (m > u.b.x || abs(i32(a >> 24u) - i32(b >> 24u)) > 1) { big++; }
  }
  var o = 0u;
  if (cnt > 0u) {
    let k = 1.0 / f32(cnt); let s = abs(sg) * k;
    o = u32(min(max(max(s.x, s.y), s.z) * 4.0, 1023.0)) | (u32(min(ab * k * 4.0, 1023.0)) << 10u) | (cnt << 25u) | (big << 20u);
    let x0 = u.c.x + r0 / 4u; let x1 = u.c.x + s0 / 4u;
    var sg2 = 0.0; var worst = 0.0; var cls = 0.0;
    for (var i = 0u; i < 4u; i++) {
      let a = unpack2x16float(snaps[x0 + i]); let b = unpack2x16float(snaps[x1 + i]);
      let gp = crGap(a.x, b.x); sg2 += gp; worst = max(worst, abs(gp));
      cls = max(cls, abs(a.y - b.y));
    }
    if (abs(sg2) * 0.25 > u.b.y || worst > u.b.y * 3.0 || cls > 0.2) { o |= 1u << 30u; }
    if (dz > u.b.z) { o |= 1u << 31u; }
  }
  res[oi] = o;
}`;

export const ACC = `
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> acc: array<vec4f>;
@group(0) @binding(2) var<uniform> P: vec4f;   // weight, 1 on the first, rows
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(c); if (any(g.xy >= dim) || f32(g.y) >= P.z) { return; }
  let k = g.y * dim.x + g.x; var v = textureLoad(c, vec2i(g.xy), 0); v = select(v, vec4f(0.0), v != v) * P.x;
  if (P.y > 0.5) { acc[k] = v; } else { acc[k] += v; }
}`;

export const COVER = `
@group(0) @binding(0) var z: texture_depth_2d;
@group(0) @binding(1) var<storage, read_write> res: array<vec4f>;
@group(0) @binding(2) var<uniform> P: vec4u;   // tiles across
@group(0) @binding(3) var nrm: texture_2d<f32>;
var<workgroup> cnt: atomic<u32>;
var<workgroup> odd: atomic<u32>;
var<workgroup> lo: atomic<u32>;
var<workgroup> hi: atomic<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  if (li == 0u) { atomicStore(&cnt, 0u); atomicStore(&lo, 0xffffffffu); atomicStore(&hi, 0u); atomicStore(&odd, 0u); }
  workgroupBarrier();
  let d = textureLoad(z, vec2i(w.xy * 8u + l.xy), 0);
  if (d > 0.0) { atomicAdd(&cnt, 1u); atomicMin(&lo, bitcast<u32>(d)); atomicMax(&hi, bitcast<u32>(d)); let x = textureLoad(nrm, vec2i(w.xy * 8u + l.xy), 0).z; if (x < 0.0 || x > 1.0) { atomicStore(&odd, 1u); } }
  workgroupBarrier();
  if (li == 0u) { let n = atomicLoad(&cnt); res[w.y * P.x + w.x] = vec4f(f32(n), select(0.0, bitcast<f32>(atomicLoad(&lo)), n > 0u), bitcast<f32>(atomicLoad(&hi)), f32(atomicLoad(&odd))); }
}`;

const MODE = `
fn crKey(v: f32) -> u32 { let b = bitcast<u32>(v); return b ^ select(0x80000000u, 0xffffffffu, (b & 0x80000000u) != 0u); }
fn crUnkey(k: u32) -> f32 { return bitcast<f32>(k ^ select(0xffffffffu, 0x80000000u, (k & 0x80000000u) != 0u)); }
fn crMode(zl: f32, zh: f32, wl: f32, wh: f32) -> u32 {
  if (wl != wh) { return 3u; }
  if (zl == zh) { return 0u; }
  if (zl >= 0.0 && zh <= 1.0) { return 1u; }
  let a = crH(zl); let b = crH(zh);
  if ((a >> 15u) == (b >> 15u) && max(a, b) - min(a, b) <= 255u) { return 1u; }
  return 2u;
}
// bits a texel of mode 2 takes
fn crBits(zl: f32, zh: f32) -> u32 {
  let a = crH(zl); let b = crH(zh);
  if ((a >> 15u) != (b >> 15u)) { return 16u; }
  let n = firstLeadingBit(max(a, b) - min(a, b)) + 1u;
  return select(16u, max(n, 9u), n <= 14u);
}
`;

const REDUCE = `
var<workgroup> rLo: array<atomic<u32>, 6>;
var<workgroup> rHi: array<atomic<u32>, 6>;
fn rClear(li: u32) { if (li < 6u) { atomicStore(&rLo[li], 0xffffffffu); atomicStore(&rHi[li], 0u); } }
fn rAdd(i: u32, v: f32) { let k = crKey(v); atomicMin(&rLo[i], k); atomicMax(&rHi[i], k); }
fn rL(i: u32) -> f32 { return crUnkey(atomicLoad(&rLo[i])); }
fn rH(i: u32) -> f32 { return crUnkey(atomicLoad(&rHi[i])); }
fn crClean(v: vec4f) -> vec4f { return select(v, vec4f(0.0), v != v); }
`;

export const MODES =
  CODEC +
  MODE +
  REDUCE +
  `
@group(0) @binding(0) var n: texture_2d<f32>;
@group(0) @binding(1) var z: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> res: array<u32>;
@group(0) @binding(3) var<uniform> P: vec4u;   // tiles across, first word
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  rClear(li); workgroupBarrier();
  let q = vec2i(w.xy * 8u + l.xy);
  if (textureLoad(z, q, 0) > 0.0) { let N = crClean(textureLoad(n, q, 0)); rAdd(0u, N.z); rAdd(1u, N.w); }
  workgroupBarrier();
  if (li == 0u) { var m = 0u; if (atomicLoad(&rLo[0]) != 0xffffffffu) { m = crMode(rL(0u), rH(0u), rL(1u), rH(1u)); if (m == 2u) { m |= crBits(rL(0u), rH(0u)) << 2u; } } res[P.y + w.y * P.x + w.x] = m; }
}`;

export const PACK =
  CODEC +
  MODE +
  REDUCE +
  `
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var n: texture_2d<f32>;
@group(0) @binding(2) var z: texture_depth_2d;
@group(0) @binding(3) var<storage, read> jobs: array<vec4u>;   // tile x | tile y << 16, slot, side offset << 2 | mode, bits of mode 2
@group(0) @binding(4) var<storage, read_write> store: array<u32>;
@group(0) @binding(5) var<uniform> P: vec4u;   // count, jobs across, sharpening in 1/1000 | 1<<16 to keep what sharpening needs, gathered
@group(0) @binding(6) var<storage, read> acc: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> raw: array<vec4u>;
var<workgroup> side: array<u32, 64>;
fn src(q: vec2i) -> vec4f { if (P.w > 0u) { return acc[u32(q.y) * textureDimensions(c).x + u32(q.x)]; } return crClean(textureLoad(c, q, 0)); }
fn qz(v: f32, lo: f32, st: f32, top: f32) -> u32 { return u32(clamp(floor((v - lo) / st + 0.5), 0.0, top)); }
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  rClear(li); workgroupBarrier();
  let j = min(w.y * P.y + w.x, P.x - 1u); let live = w.y * P.y + w.x < P.x;
  let J = jobs[j]; let t = J.x; let q = vec2i(vec2u(t & 0xffffu, (t >> 16u)) * 8u + l.xy);
  let o = J.y * ${TW}u; let mode = J.z & 3u; let so = J.z >> 2u; let nb = select(16u, J.w, J.w >= 9u && J.w < 16u);
  let d = textureLoad(z, q, 0); let has = d > 0.0;
  var C = crClean(src(q)); let N = crClean(textureLoad(n, q, 0));
  if (has) { rAdd(0u, d); rAdd(1u, N.x); rAdd(2u, N.y); rAdd(3u, C.a); rAdd(4u, N.z); rAdd(5u, N.w); }
  workgroupBarrier();
  let any_ = atomicLoad(&rLo[0]) != 0xffffffffu;
  let dl = select(0.0, rL(0u), any_); let dh = select(0.0, rH(0u), any_);
  let ds = max((dh - dl) / 1022.0, 1e-30);
  // ranges of normal and ambient share, held as half floats
  let nl = unpack2x16float(pack2x16float(vec2f(rL(1u), rL(2u))));
  let nsP = pack2x16float(max((vec2f(rH(1u), rH(2u)) - nl) / 255.0, vec2f(1e-4)));
  let ns = unpack2x16float(nsP);
  let aP = pack2x16float(vec2f(rL(3u), max((rH(3u) - rL(3u)) / 63.0, 1e-4)));
  let ar = unpack2x16float(aP);
  let zl = rL(4u); let zh = rH(4u);
  let lin = zl >= 0.0 && zh <= 1.0;
  let zb = min(crH(zl), crH(zh));
  let zs = max((zh - zl) / 255.0, 1e-12);
  if (li == 0u && live) {
    store[o] = bitcast<u32>(dl); store[o + 1u] = bitcast<u32>(ds);
    store[o + 2u] = pack2x16float(nl); store[o + 3u] = nsP;
    store[o + 4u] = pack2x16float(vec2f(zl, rL(5u))); store[o + 5u] = J.z;
    store[o + 6u] = aP; store[o + 7u] = select(select(zb | 0x80000000u, bitcast<u32>(zs), lin), zb | (nb << 16u), mode == 2u);
  }
  var sd = 0u;
  if (live) {
    if (!has) { store[o + 8u + li] = 0u; store[o + 72u + li] = 0u; if ((P.z >> 16u) != 0u) { raw[J.y * 64u + li] = vec4u(0u); } }
    else {
      var R = vec4u(crEnc(C.rgb), 0u, 0u, 0u);
      if (P.z > 0u) {
        // crisp the kept texels so that a plain bilinear read gives back the detail it takes away
        let dim = vec2i(textureDimensions(c)) - 1; var s = vec3f(0.0); var lo = C.rgb; var hi = C.rgb; var k = 0.0;
        for (var i = 0; i < 4; i++) {
          let oo = select(vec2i(1 - 2 * (i & 1), 0), vec2i(0, 1 - 2 * (i & 1)), i > 1);
          let u = clamp(q + oo, vec2i(0), dim); let e = textureLoad(z, u, 0);
          if (e > 0.0 && abs(e - d) < 0.05 * d) { let v = src(u).rgb; s += v; lo = min(lo, v); hi = max(hi, v); k += 1.0; }
        }
        if (k > 1.5) {
          let ex = (hi - lo) * 0.25; let a = f32(P.z & 0xffffu) / 1000.0;
          let l2 = max(lo - ex, vec3f(0.0)); let h2 = hi + ex;
          R = vec4u(R.x, crEnc(s / k), crEnc(l2), max(crEnc(h2), 1u));
          if (a > 0.0) { C = vec4f(clamp(C.rgb + (C.rgb - s / k) * a, l2, h2), C.a); }
        }
      }
      if ((P.z >> 16u) != 0u) { raw[J.y * 64u + li] = R; }
      store[o + 8u + li] = crEnc(C.rgb);
      store[o + 72u + li] = qz(N.x, nl.x, ns.x, 255.0) | (qz(N.y, nl.y, ns.y, 255.0) << 8u) | (qz(C.a, ar.x, ar.y, 63.0) << 16u) | ((qz(d, dl, ds, 1022.0) + 1u) << 22u);
      if (mode == 1u) { let hz = crH(N.z); sd = select(min(max(hz, zb) - zb, 255u), qz(N.z, zl, zs, 255.0), lin); }
      else if (mode == 2u) { sd = select(min(max(crH(N.z), zb) - zb, (1u << nb) - 1u), crH(N.z), nb == 16u); }
      else if (mode == 3u) { sd = pack2x16float(N.zw); }
    }
  }
  side[li] = sd;
  workgroupBarrier();
  if (!live) { return; }
  if (mode == 1u && li < 16u) { let b = li * 4u; store[so + li] = side[b] | (side[b + 1u] << 8u) | (side[b + 2u] << 16u) | (side[b + 3u] << 24u); }
  if (mode == 2u && li < nb * 2u) {
    // the values that reach into this word
    let b0 = li * 32u; var o2 = 0u;
    for (var i = b0 / nb; i <= (b0 + 31u) / nb; i++) {
      let at = i * nb;
      if (at >= b0) { o2 |= side[i] << (at - b0); } else { o2 |= side[i] >> (b0 - at); }
    }
    store[so + li] = o2;
  }
  if (mode == 3u) { store[so + li] = sd; }
}`;

export const CRISP =
  CODEC +
  `
@group(0) @binding(0) var<storage, read> raw: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> store: array<u32>;
@group(0) @binding(2) var<uniform> P: vec4u;   // tiles, tiles across, strength in 1/1000, strength on the other squares
@group(0) @binding(3) var<storage, read> where_: array<u32>;   // tile x | tile y << 16
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let j = w.y * P.y + w.x; if (j >= P.x) { return; }
  let t = where_[j]; let q = (vec2u(t & 0xffffu, t >> 16u) * 8u + vec2u(li & 7u, li >> 3u)) / ${BOARD}u;
  let a = select(P.z, P.w, ((q.x + q.y) & 1u) == 1u);
  let R = raw[j * 64u + li]; var o = R.x;
  if (R.w != 0u && a > 0u) { let c = crDec(R.x); o = crEnc(clamp(c + (c - crDec(R.y)) * (f32(a) / 1000.0), crDec(R.z), crDec(R.w))); }
  store[j * ${TW}u + 8u + li] = o;
}`;

export const SEEN = `
@group(0) @binding(0) var A: texture_2d<f32>;
@group(0) @binding(1) var B: texture_2d<f32>;
@group(0) @binding(2) var own: texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> res: array<atomic<u32>>;
var<workgroup> acc: array<atomic<u32>, 9>;
const LW = vec3f(0.2126, 0.7152, 0.0722);
fn lap(t: texture_2d<f32>, q: vec2i, c: f32) -> f32 {
  return abs(4.0 * c - textureLoad(t, q + vec2i(1, 0), 0).g - textureLoad(t, q - vec2i(1, 0), 0).g - textureLoad(t, q + vec2i(0, 1), 0).g - textureLoad(t, q - vec2i(0, 1), 0).g);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  if (li < 9u) { atomicStore(&acc[li], 0u); }
  workgroupBarrier();
  let dim = vec2i(textureDimensions(A)); let od = vec2i(textureDimensions(own));
  let q = vec2i(g.xy) * 2 + 1;
  if (all(q < dim - 1)) {
    let oq = clamp(vec2i((vec2f(q) + 0.5) / vec2f(dim) * vec2f(od)), vec2i(1), od - 2);
    let hit = min(min(textureLoad(own, oq + vec2i(1, 0), 0).z, textureLoad(own, oq - vec2i(1, 0), 0).z), min(textureLoad(own, oq + vec2i(0, 1), 0).z, textureLoad(own, oq - vec2i(0, 1), 0).z));
    if (hit > 0.5) {
      let a = textureLoad(A, q, 0).rgb; let b = textureLoad(B, q, 0).rgb; let d = (b - a) * 255.0;
      let la = u32(min(lap(A, q, a.g) * 255.0, 400.0) * 8.0 + 0.5); let lb = u32(min(lap(B, q, b.g) * 255.0, 400.0) * 8.0 + 0.5);
      atomicAdd(&acc[0], 1u);
      atomicAdd(&acc[1], u32((abs(d.x) + abs(d.y) + abs(d.z)) / 3.0 * 16.0 + 0.5));
      atomicAdd(&acc[2], la); atomicAdd(&acc[3], lb);
      atomicAdd(&acc[4], u32(clamp(dot(d, LW), -120.0, 120.0) * 16.0 + 2048.0));
      let m = max(textureLoad(own, oq, 0).xy, vec2f(0.0)) / ${BOARD}.0; let c = vec2u(m); let f = fract(m);
      if (all(f > vec2f(0.15)) && all(f < vec2f(0.85))) { let k = 5u + ((c.x + c.y) & 1u) * 2u; atomicAdd(&acc[k], la); atomicAdd(&acc[k + 1u], lb); }
    }
  }
  workgroupBarrier();
  if (li == 0u) {
    let n = atomicLoad(&acc[0]);
    if (n > 0u) {
      for (var i = 0u; i < 4u; i++) { atomicAdd(&res[i], atomicLoad(&acc[i])); }
      for (var i = 0u; i < 4u; i++) { atomicAdd(&res[8u + i], atomicLoad(&acc[5u + i])); }
      if (n >= 16u) {
        let dr = u32(abs(f32(atomicLoad(&acc[4])) - 2048.0 * f32(n)) / f32(n));
        atomicAdd(&res[4], dr * n); atomicMax(&res[5], dr); atomicAdd(&res[6], n);
        // a faint step shows most where the surface is smooth
        if (atomicLoad(&acc[2]) < n * 40u) { atomicAdd(&res[12], 1u); if (dr > 56u) { atomicAdd(&res[13], 1u); } }
        if (dr > 96u) { atomicAdd(&res[14], 1u); }
        atomicAdd(&res[15], 1u);
      }
    }
  }
}`;

const READ = (G) =>
  CODEC +
  `
struct CrU { toC: mat4x4f, toV: mat4x4f, toP: mat4x4f, scr: vec4f, s: vec4f, k: vec4f, x: vec4f, m: vec4u, f: vec4f };
// scr: target size and inverse. s: kept size, tiles across, tiles down. k: tolerance, slope share, -, gain.
// x: least weight, debug, spare third channel, versions. m: slice bit lo, hi, mode. f: spare colour and class.
@group(${G}) @binding(0) var<uniform> crU: CrU;
@group(${G}) @binding(1) var<storage, read> crTab: array<vec4u>;
@group(${G}) @binding(2) var<storage, read> crSt: array<u32>;
fn crSlot(t: vec2i) -> u32 {
  if (any(t < vec2i(0)) || t.x >= i32(crU.s.z) || t.y >= i32(crU.s.w)) { return 0u; }
  let e = crTab[u32(t.y * i32(crU.s.z) + t.x) + crU.m.y];
  if ((e.y & crU.m.x) != 0u) { return e.x; } if ((e.w & crU.m.x) != 0u) { return e.z; }
  return 0u;
}
// a texel is named by slot * 64 + place in the tile
fn crIn(sl: u32, t: vec2i) -> i32 { return i32((sl - 1u) * 64u + u32((t.y & 7) * 8 + (t.x & 7))); }
fn crAt(t: vec2i) -> i32 { let sl = crSlot(t >> vec2u(3u)); if (sl == 0u) { return -1; } return crIn(sl, t); }
fn crHd(i: i32) -> u32 { return u32(i >> 6u) * ${TW}u; }
fn crF(o: u32) -> f32 { return bitcast<f32>(crSt[o]); }
fn crZ(i: i32) -> f32 {
  if (i < 0) { return 0.0; }
  let h = crHd(i); let q = crSt[h + 72u + u32(i & 63)] >> 22u;
  return select(0.0, crF(h) + f32(q) * crF(h + 1u) - crF(h + 1u), q > 0u);
}
fn crC(i: i32) -> vec3f { return crDec(crSt[crHd(i) + 8u + u32(i & 63)]); }
// normal xy and ambient share
fn crN(i: i32) -> vec3f {
  let h = crHd(i); let a = crSt[h + 72u + u32(i & 63)];
  let nl = unpack2x16float(crSt[h + 2u]); let ns = unpack2x16float(crSt[h + 3u]); let ar = unpack2x16float(crSt[h + 6u]);
  return vec3f(nl + vec2f(vec2u(a, a >> 8u) & vec2u(255u)) * ns, ar.x + f32((a >> 16u) & 63u) * ar.y);
}
// third and fourth channel of the normal target
fn crX(i: i32) -> vec2f {
  let h = crHd(i); let li = u32(i & 63); let x = unpack2x16float(crSt[h + 4u]); let s = crSt[h + 5u];
  let mode = s & 3u; let so = s >> 2u;
  if (mode == 0u) { return x; }
  if (mode == 1u) {
    let v = (crSt[so + (li >> 2u)] >> ((li & 3u) * 8u)) & 255u; let e = crSt[h + 7u];
    if ((e & 0x80000000u) != 0u) { return vec2f(crU16((e & 0xffffu) + v), x.y); }
    return vec2f(x.x + f32(v) * bitcast<f32>(e), x.y);
  }
  if (mode == 2u) {
    let e = crSt[h + 7u]; let nb = e >> 16u; let at = li * nb; let w = so + (at >> 5u); let s2 = at & 31u;
    var v = crSt[w] >> s2;
    if (s2 + nb > 32u) { v |= crSt[w + 1u] << (32u - s2); }
    v &= (1u << nb) - 1u;
    return vec2f(crU16(select((e & 0xffffu) + v, v, nb == 16u)), x.y);
  }
  return unpack2x16float(crSt[so + li]);
}
fn crClip(p: vec4f) -> vec4f { return vec4f(p.x * crU.scr.z * 2.0 - 1.0, 1.0 - p.y * crU.scr.w * 2.0, p.z, 1.0); }
// texel position and depth in the kept view
fn crMap(cl: vec4f) -> vec3f {
  let c = crU.toC * cl; let iw = 1.0 / max(c.w, 1e-12);
  return vec3f((c.xy * iw * vec2f(0.5, -0.5) + 0.5) * crU.s.xy, select(-1.0, c.z * iw, c.w > 0.0));
}
`;

export const look = (G, mode) =>
  READ(G) +
  `
struct CrO { @location(0) c: vec4f, @location(1) v: vec2f, @location(2) n: vec4f };
@fragment fn crFs(@builtin(position) p: vec4f) -> CrO {
  let cl = crClip(p);
  let m = crMap(cl);
  let slope = min(fwidth(m.z) / max(m.z, 1e-12), 0.08);
  let tol = crU.k.x + slope * crU.k.y;
  let z = max(m.z, 1e-12);
  let inside = m.z > 0.0 && all(m.xy >= vec2f(0.0)) && all(m.xy < crU.s.xy);
  let own = vec2i(max(m.xy, vec2f(0.0))) >> vec2u(3u);
  var sl = 0u; if (inside) { sl = crSlot(own); }
  var o: CrO;
  let a = crU.toV * cl; let b = crU.toP * cl;
  o.v = (a.xy / a.w - b.xy / b.w) * vec2f(0.5, -0.5);
  ${mode === 2 ? 'if (sl == 0u) { o.c = vec4f(0.0); o.n = vec4f(m.xy, 0.0, 0.0); return o; }' : ''}
  let hp = m.xy - 0.5; let fl = floor(hp); let f = hp - fl; let b0 = vec2i(fl);
  var i0 = -1; var i1 = -1; var i2 = -1; var i3 = -1;
  let l0 = b0 & vec2i(7);
  let one = sl != 0u && all((b0 >> vec2u(3u)) == own) && l0.x < 7 && l0.y < 7;
  var g = vec4f(0.0);
  if (one) {
    i0 = crIn(sl, b0); i1 = i0 + 1; i2 = i0 + 8; i3 = i0 + 9;
    let h = crHd(i0); let e = h + 72u + u32(i0 & 63);
    let q = vec4u(crSt[e], crSt[e + 1u], crSt[e + 8u], crSt[e + 9u]) >> vec4u(22u);
    let ds = crF(h + 1u);
    g = select(vec4f(0.0), crF(h) + (vec4f(q) - 1.0) * ds, q > vec4u(0u));
  } else if (inside) {
    i0 = crAt(b0); i1 = crAt(b0 + vec2i(1, 0)); i2 = crAt(b0 + vec2i(0, 1)); i3 = crAt(b0 + vec2i(1, 1));
    g = vec4f(crZ(i0), crZ(i1), crZ(i2), crZ(i3));
  }
  let e = select(abs(g - z) / z, vec4f(1e9), g <= vec4f(0.0));
  let bw = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) + 0.001;
  // ground seen at a grazing angle: a point between the depths of its four texels lies on that ground
  let gmin = min(min(g.x, g.y), min(g.z, g.w)); let gmax = max(max(g.x, g.y), max(g.z, g.w));
  let span = gmin > 0.0 && z > gmin * (1.0 - tol) && z < gmax * (1.0 + tol) && gmax < gmin * (1.0 + 4.0 * tol + 0.02);
  var w = select(vec4f(0.0), bw, e < vec4f(tol));
  if (span) { w = bw; }
  let ws = w.x + w.y + w.z + w.w;
  var col = vec3f(0.0); var nn = vec3f(0.0); var xx = vec2f(0.0); var q = 1.0;
  if (ws >= crU.x.x) {
    var best = i0; var bt = w.x;
    if (w.y > bt) { best = i1; bt = w.y; } if (w.z > bt) { best = i2; bt = w.z; } if (w.w > bt) { best = i3; }
    xx = crX(best);
    if (min(min(w.x, w.y), min(w.z, w.w)) > 0.0) {
      col = (crC(i0) * w.x + crC(i1) * w.y + crC(i2) * w.z + crC(i3) * w.w) / ws;
      let n0 = crN(i0); let n3 = crN(i3);
      nn = mix(n0, n3, (f.x + f.y) * 0.5);
      if (any(abs(n0.xy - n3.xy) > vec2f(0.5))) { nn = crN(best); }
    } else {
      if (w.x > 0.0) { col += crC(i0) * w.x; } if (w.y > 0.0) { col += crC(i1) * w.y; }
      if (w.z > 0.0) { col += crC(i2) * w.z; } if (w.w > 0.0) { col += crC(i3) * w.w; }
      col /= ws; nn = crN(best); q = 0.75;
    }
  } else {
    ${mode === 2 ? 'o.c = vec4f(0.0); o.n = vec4f(m.xy, 0.25, 0.0); return o;' : ''}
    // hidden from the fixed eye: the texel nearest in depth close by
    let qn = vec2i(clamp(m.xy, vec2f(0.0), crU.s.xy - 1.0));
    var bd = 1e9; var bi = -1;
    for (var k = 0; k < 4; k++) { if (g[k] > 0.0 && e[k] < bd) { bd = e[k]; bi = select(select(i0, i1, k == 1), select(i2, i3, k == 3), k > 1); } }
    if (bi < 0) { for (var k = 0; k < 8; k++) {
      let an = f32(k) * 2.4; let rr = 1.5 + f32(k) * 1.2;
      let t = crAt(qn + vec2i(round(vec2f(cos(an), sin(an)) * rr)));
      let d = crZ(t); let er = abs(d - z) / z + 0.002 * rr;
      if (d > 0.0 && er < bd) { bd = er; bi = t; }
    } }
    if (bi < 0) { o.c = vec4f(crU.f.rgb, 0.5); o.n = vec4f(0.0, 1.0, crU.x.z, crU.f.w); return o; }
    col = crC(bi); nn = crN(bi); xx = crX(bi); q = 0.5;
    if (crU.x.y > 0.5) { col = vec3f(8.0, 0.0, 8.0); }
  }
  col *= crU.k.w;
  if (crU.x.y > 0.5) { col *= vec3f(0.6, 1.0, 0.6); }
  o.c = vec4f(col, nn.z);
  ${mode === 2 ? 'o.n = vec4f(m.xy, q, 0.0); o.v = xx;' : 'o.n = vec4f(nn.xy, xx);'}
  return o;
}`;

export const CHECK =
  TONE +
  SIDED +
  `
@group(0) @binding(0) var hc: texture_2d<f32>;
@group(0) @binding(1) var hz: texture_depth_2d;
@group(0) @binding(2) var lc: texture_2d<f32>;
@group(0) @binding(3) var ln: texture_2d<f32>;
@group(0) @binding(4) var<storage, read_write> res: array<atomic<u32>>;
@group(0) @binding(5) var<uniform> P: vec4f;   // tiles across, tiles down, exposure, far-off threshold
@group(0) @binding(6) var hn: texture_2d<f32>;
@group(0) @binding(7) var lx: texture_2d<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = vec2i(textureDimensions(hz)); let o = vec2i(g.xy) * 4;
  if (any(o >= dim)) { return; }
  var sg = vec3f(0.0); var ab = 0.0; var xs = 0.0; var xc = 0.0; var n = 0u; var miss = 0u; var off = 0u; var at = vec2f(0.0); var na = 0.0;
  for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) {
    let q = min(o + vec2i(i, j), dim - 1);
    if (textureLoad(hz, q, 0) <= 0.0) { continue; }
    let N = textureLoad(ln, q, 0);
    at += N.xy; na += 1.0;
    if (N.z < 0.1) { off++; continue; }
    if (N.z < 0.5) { miss++; continue; }
    let d = (crTone(textureLoad(lc, q, 0).rgb, P.z) - crTone(textureLoad(hc, q, 0).rgb, P.z)) * 255.0;
    sg += d; ab += (abs(d.x) + abs(d.y) + abs(d.z)) / 3.0; n++;
    let ha = textureLoad(hn, q, 0).zw; let la = textureLoad(lx, q, 0).xy;
    xs += crGap(ha.x, la.x);
    if (abs(ha.y - la.y) > 0.05) { xc += 1.0; }
  } }
  if (na == 0.0) { return; }
  let t = vec2i(floor(at / na / 8.0)); let tx = i32(P.x); let ty = i32(P.y);
  let tot = u32(tx * ty) * 8u;
  var big = 0u;
  if (n > 0u) { let s = abs(sg) / f32(n); if (max(max(s.x, s.y), s.z) > P.w) { big = n; } }
  atomicAdd(&res[tot], n); atomicAdd(&res[tot + 1u], miss); atomicAdd(&res[tot + 2u], off); atomicAdd(&res[tot + 3u], big);
  atomicAdd(&res[tot + 4u], u32((abs(sg.x) + abs(sg.y) + abs(sg.z)) / 3.0));
  atomicAdd(&res[tot + 5u], u32(ab));
  if (t.x < 0 || t.y < 0 || t.x >= tx || t.y >= ty) { return; }
  let k = u32(t.y * tx + t.x) * 8u;
  let s = vec3u(clamp(sg, vec3f(-2000.0), vec3f(2000.0)) + 2048.0);
  atomicAdd(&res[k], n);
  atomicAdd(&res[k + 1u], s.x); atomicAdd(&res[k + 2u], s.y); atomicAdd(&res[k + 3u], s.z);
  atomicAdd(&res[k + 4u], u32(ab)); atomicAdd(&res[k + 5u], miss); atomicAdd(&res[k + 6u], u32(min(abs(xs) + xc, 4000.0) * 100.0)); atomicAdd(&res[k + 7u], 1u);
}`;

export const PEEK = `
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> res: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = arrayLength(&src); let m = arrayLength(&res);
  if (g.x < m && g.x < n) { res[g.x] = src[g.x]; }
}`;

export const SPOT = `
@group(0) @binding(0) var z: texture_depth_2d;
@group(0) @binding(1) var ln: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> spot: array<vec2u>;
@group(0) @binding(3) var<uniform> P: vec4f;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = vec2i(textureDimensions(z)); let o = vec2i(g.xy) * 4;
  if (any(o >= dim)) { return; }
  var pz = 0.0; var pw = 0u; var pr = -1.0;
  for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) {
    let q = min(o + vec2i(i, j), dim - 1);
    let d = textureLoad(z, q, 0);
    if (d <= 0.0) { continue; }
    let N = textureLoad(ln, q, 0);
    let rk = d + select(0.0, 2.0, N.z < 0.1);
    if (rk > pr) {
      pr = rk; pz = d;
      let t1 = vec2i(floor(N.xy / 8.0));
      let ins = t1.x >= 0 && t1.y >= 0 && t1.x < i32(P.x) && t1.y < i32(P.y);
      pw = select(0xfffffu, u32(t1.y * i32(P.x) + t1.x), ins) | (u32(j * 4 + i) << 20u);
    }
  } }
  let bw = u32(dim.x + 3) / 4u;
  spot[g.y * bw + g.x] = vec2u(bitcast<u32>(pz), select(0u, pw | 0x80000000u, pr >= 0.0));
}`;
