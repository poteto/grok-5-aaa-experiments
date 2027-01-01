export const OCC_WGSL = `
struct O { vp: mat4x4f };
@group(0) @binding(0) var<uniform> o: O;
@vertex fn vs(@location(0) p: vec3f) -> @builtin(position) vec4f { return o.vp * vec4f(p, 1.0); }`;

export const HIZ0_WGSL = `
struct Z { a: f32, b: f32, n: u32, pad: u32, lv: array<vec4u, 12> };
@group(0) @binding(0) var<uniform> z: Z;
@group(0) @binding(1) var dep: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> hz: array<f32>;
var<workgroup> t: array<f32, 256>;
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_id) li: vec3u, @builtin(local_invocation_index) k: u32) {
  let L = z.lv[0];
  var v = 0.0;
  if (g.x < L.x && g.y < L.y) {
    let d = textureLoad(dep, vec2i(g.xy), 0);
    v = select(z.b / max(z.a - d, 1e-9), 1e9, d >= 1.0);
    hz[g.y * L.x + g.x] = v;
  }
  t[k] = v;
  workgroupBarrier();
  for (var l = 1u; l <= 4u; l++) {
    let s = 1u << l; let h = s >> 1u;
    var m = 0.0;
    let own = (li.x & (s - 1u)) == 0u && (li.y & (s - 1u)) == 0u;
    if (own) {
      m = max(max(t[k], t[k + h]), max(t[k + h * 16u], t[k + h * 17u]));
      let M = z.lv[l]; let x = g.x >> l; let y = g.y >> l;
      if (x < M.x && y < M.y) { hz[M.z + y * M.x + x] = m; }
    }
    workgroupBarrier();
    if (own) { t[k] = m; }
    workgroupBarrier();
  }
}`;

export const HIZ1_WGSL = `
struct Z { a: f32, b: f32, n: u32, pad: u32, lv: array<vec4u, 12> };
@group(0) @binding(0) var<uniform> z: Z;
@group(0) @binding(1) var<storage, read_write> hz: array<f32>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) k: u32) {
  for (var l = 5u; l < z.n; l++) {
    let A = z.lv[l - 1u]; let B = z.lv[l];
    for (var i = k; i < B.x * B.y; i += 256u) {
      let x = (i % B.x) * 2u; let y = (i / B.x) * 2u;
      let x1 = min(x + 1u, A.x - 1u); let y1 = min(y + 1u, A.y - 1u);
      hz[B.z + i] = max(max(hz[A.z + y * A.x + x], hz[A.z + y * A.x + x1]), max(hz[A.z + y1 * A.x + x], hz[A.z + y1 * A.x + x1]));
    }
    storageBarrier();
  }
}`;

export const BUILD_WGSL = `
@group(0) @binding(0) var<storage, read> vb: array<vec4u>;
@group(0) @binding(1) var<storage, read> ib: array<u32>;
@group(0) @binding(2) var<storage, read_write> blk: array<vec4u>;
fn P(v: u32) -> vec3f { return bitcast<vec3f>(vb[v * 2u].xyz); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let b = g.x + g.y * nw.x * 64u; let nt = arrayLength(&ib) / 3u;
  if (b * 64u >= nt) { return; }
  let n = min(64u, nt - b * 64u);
  var lo = vec3f(1e9); var hi = vec3f(-1e9);
  for (var i = 0u; i < n * 3u; i++) { let a = P(ib[b * 192u + i]); lo = min(lo, a); hi = max(hi, a); }
  let c = (lo + hi) * 0.5;
  let cxy = pack2x16float(c.xy); let cz = unpack2x16float(pack2x16float(vec2f(c.z, 0.0))).x;
  let q = vec3f(unpack2x16float(cxy), cz);
  let h = max(hi - q, q - lo) * 1.002 + 0.002;
  blk[b] = vec4u(cxy, pack2x16float(vec2f(c.z, h.x)), pack2x16float(h.yz), 0u);
}`;

const COMMON = `
struct U { vp: mat4x4f, eye: vec4f, scr: vec4f, k: vec4f, n: vec4u, lv: array<vec4u, 12> }; //
fn hidden(lo: vec2f, hi: vec2f, w: f32) -> bool {
  let S = vec2f(u.lv[0].xy);
  let a = clamp(vec2f(lo.x * 0.5 + 0.5, 0.5 - hi.y * 0.5) * S - u.k.y, vec2f(0.0), S - 1.0);
  let b = clamp(vec2f(hi.x * 0.5 + 0.5, 0.5 - lo.y * 0.5) * S + u.k.y, vec2f(0.0), S - 1.0);
  let ext = max(b.x - a.x, b.y - a.y);
  let l = min(u32(max(ceil(log2(max(ext, 1.0) * 0.5)), 0.0)), u.n.z - 1u);
  let L = u.lv[l];
  let i0 = min(vec2u(a) >> vec2u(l), L.xy - 1u); let i1 = min(min(vec2u(b) >> vec2u(l), L.xy - 1u), i0 + 3u);
  var m = 0.0;
  for (var y = i0.y; y <= i1.y; y++) { for (var x = i0.x; x <= i1.x; x++) { m = max(m, hz[L.z + y * L.x + x]); } }
  return w > m * u.k.x + u.k.z;
}
fn boxSeen(c: vec3f, h: vec3f) -> bool {
  let o = u.vp * vec4f(c, 1.0);
  let ex = u.vp[0] * h.x; let ey = u.vp[1] * h.y; let ez = u.vp[2] * h.z;
  let ew = abs(ex.w) + abs(ey.w) + abs(ez.w);
  //
  let rx = abs(ex.x + ex.w) + abs(ey.x + ey.w) + abs(ez.x + ez.w); if (o.x + o.w + rx < 0.0) { return false; }
  let lx = abs(ex.w - ex.x) + abs(ey.w - ey.x) + abs(ez.w - ez.x); if (o.w - o.x + lx < 0.0) { return false; }
  let ry = abs(ex.y + ex.w) + abs(ey.y + ey.w) + abs(ez.y + ez.w); if (o.y + o.w + ry < 0.0) { return false; }
  let ly = abs(ex.w - ex.y) + abs(ey.w - ey.y) + abs(ez.w - ez.y); if (o.w - o.y + ly < 0.0) { return false; }
  if (o.w + ew < 0.05) { return false; }
  let w = o.w - ew;
  if (w < 0.06 || (u.n.w & 4u) == 0u) { return true; }
  var lo = vec2f(1e9); var hi = vec2f(-1e9);
  for (var i = 0u; i < 8u; i++) {
    let s = vec3f(f32(i & 1u), f32((i >> 1u) & 1u), f32((i >> 2u) & 1u)) * 2.0 - 1.0;
    let p = o + ex * s.x + ey * s.y + ez * s.z; let q = p.xy / p.w;
    lo = min(lo, q); hi = max(hi, q);
  }
  return !hidden(lo, hi, w);
}
fn triSeen(p0: vec3f, p1: vec3f, p2: vec3f) -> bool {
  let fl = u.n.w;
  if ((fl & 1u) != 0u) {
    let n = cross(p1 - p0, p2 - p0); let e = u.eye.xyz - p0;
    let dn = dot(n, e);
    if (dn < 0.0 && dn * dn > u.scr.z * dot(n, n) * dot(e, e)) { return false; }
  }
  let c0 = u.vp * vec4f(p0, 1.0); let c1 = u.vp * vec4f(p1, 1.0); let c2 = u.vp * vec4f(p2, 1.0);
  let w = min(c0.w, min(c1.w, c2.w));
  if (w < 0.06) { return max(c0.w, max(c1.w, c2.w)) > 0.0; }
  let q0 = c0.xy / c0.w; let q1 = c1.xy / c1.w; let q2 = c2.xy / c2.w;
  let lo = min(q0, min(q1, q2)); let hi = max(q0, max(q1, q2));
  if (any(hi < vec2f(-1.002)) || any(lo > vec2f(1.002))) { return false; }
  if ((fl & 4u) != 0u && hidden(lo, hi, w)) { return false; }
  return true;
}`;

export const STOCK_WGSL = `
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> jobs: array<vec4u>;
@group(0) @binding(2) var<storage, read> blk: array<vec4u>;
@group(0) @binding(3) var<storage, read> hz: array<f32>;
@group(0) @binding(4) var<storage, read_write> res: array<vec4u>;
@group(0) @binding(5) var<storage, read_write> vis: array<vec4u>;
@group(0) @binding(6) var<storage, read_write> ind: array<atomic<u32>>;
${COMMON}
fn span(a: u32, e: u32) -> u32 {
  if (e <= a) { return 0u; }
  let hi = select((1u << (e & 31u)) - 1u, 0xffffffffu, e >= 32u);
  return hi & (0xffffffffu << (a & 31u));
}
var<workgroup> sa: array<u32, 64>;
var<workgroup> at: u32;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) l: u32) {
  let R = jobs[wg.x];
  let b0 = R.x >> 6u; let nb = ((R.x + R.y - 1u) >> 6u) - b0 + 1u;
  let all = (u.n.w & 64u) != 0u;
  for (var base = 0u; base < nb; base += 64u) {
    let i = base + l; var c = 0u; var rec = vec4u(0u);
    if (i < nb) {
      let b = b0 + i; let t0 = b * 64u;
      var v = all;
      if (!all) { let B = blk[b]; let m = unpack2x16float(B.y); v = boxSeen(vec3f(unpack2x16float(B.x), m.x), vec3f(m.y, unpack2x16float(B.z))); }
      res[(R.w + i) * 2u] = vec4u(0u);
      if (v) {
        let a = max(R.x, t0) - t0; let e = min(R.x + R.y, t0 + 64u) - t0;
        rec = vec4u(b, span(min(a, 32u), min(e, 32u)), span(max(a, 32u) - 32u, max(e, 32u) - 32u), R.w + i);
        c = 1u;
      }
    }
    sa[l] = c; workgroupBarrier();
    for (var s = 1u; s < 64u; s <<= 1u) { var v = sa[l]; if (l >= s) { v += sa[l - s]; } workgroupBarrier(); sa[l] = v; workgroupBarrier(); }
    if (l == 63u) { at = atomicAdd(&ind[3], sa[63]); }
    workgroupBarrier();
    if (c == 1u) { vis[at + sa[l] - 1u] = rec; }
    workgroupBarrier();
  }
}`;

export const IND_WGSL = `
@group(0) @binding(0) var<storage, read_write> ind: array<u32>;
@compute @workgroup_size(1) fn main() { let n = ind[3]; ind[0] = min(n, 32768u); ind[1] = (n + 32767u) / 32768u; ind[2] = 1u; }`;

export const REFINE_WGSL = `
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> vb: array<vec4u>;
@group(0) @binding(2) var<storage, read> ib: array<u32>;
@group(0) @binding(3) var<storage, read> vis: array<vec4u>;
@group(0) @binding(4) var<storage, read_write> res: array<vec4u>;
@group(0) @binding(5) var<storage, read> hz: array<f32>;
@group(0) @binding(6) var<storage, read> ind: array<u32>;
${COMMON}
var<workgroup> bits: array<atomic<u32>, 4>;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) l: u32) {
  let k = wg.x + wg.y * nw.x;
  if (l < 4u) { atomicStore(&bits[l], 0u); }
  workgroupBarrier();
  let ok = k < ind[3];
  var V = vec4u(0u);
  if (ok) { V = vis[k]; }
  let hi = l >= 32u; let bit = 1u << (l & 31u);
  if (ok && (select(V.y, V.z, hi) & bit) != 0u) {
    let s = (V.x * 64u + l) * 3u; let i0 = ib[s]; let q = vb[i0 * 2u];
    let id = vb[i0 * 2u + 1u].w & 0xffffu;
    if (((ind[4u + (id >> 5u)] >> (id & 31u)) & 1u) == 0u) {
      var keep = true;
      if ((u.n.w & 64u) == 0u) { keep = triSeen(bitcast<vec3f>(q.xyz), bitcast<vec3f>(vb[ib[s + 1u] * 2u].xyz), bitcast<vec3f>(vb[ib[s + 2u] * 2u].xyz)); }
      if (keep) { let lb = q.w >> 24u; atomicOr(&bits[select(2u, 0u, lb > 0u && lb < 128u) + (l >> 5u)], bit); }
    }
  }
  workgroupBarrier();
  if (ok && l == 0u) { res[V.w * 2u] = vec4u(atomicLoad(&bits[0]), atomicLoad(&bits[1]), atomicLoad(&bits[2]), atomicLoad(&bits[3])); }
}`;

export const COUNT_WGSL = `
@group(0) @binding(0) var<storage, read> jobs: array<vec4u>;
@group(0) @binding(1) var<storage, read> res: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> tot: array<vec4u>;
var<workgroup> sa: array<vec2u, 64>;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) l: u32) {
  let R = jobs[wg.x];
  let nb = ((R.x + R.y - 1u) >> 6u) - (R.x >> 6u) + 1u;
  var c = vec2u(0u);
  for (var i = l; i < nb; i += 64u) { let m = countOneBits(res[(R.w + i) * 2u]); c += m.xz + m.yw; }
  sa[l] = c; workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) { if (l < s) { sa[l] += sa[l + s]; } workgroupBarrier(); }
  if (l == 0u) { tot[wg.x] = vec4u(sa[0], 0u, 0u); }
}`;

export const PLACE_WGSL = `
struct U { vp: mat4x4f, eye: vec4f, scr: vec4f, k: vec4f, n: vec4u, lv: array<vec4u, 12> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> tot: array<vec4u>;
var<workgroup> sa: array<u32, 256>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) l: u32) {
  let n = u32(u.eye.w); let room = u32(u.k.w);
  let per = (n + 255u) / 256u; let a = min(l * per, n); let e = min(a + per, n);
  var c = 0u;
  for (var i = a; i < e; i++) { c += (tot[i].x + tot[i].y) * 3u; }
  sa[l] = c; workgroupBarrier();
  for (var s = 1u; s < 256u; s <<= 1u) { var v = sa[l]; if (l >= s) { v += sa[l - s]; } workgroupBarrier(); sa[l] = v; workgroupBarrier(); }
  var o = sa[l] - c;
  for (var i = a; i < e; i++) { let t = tot[i]; let m = (t.x + t.y) * 3u; tot[i] = vec4u(t.xy, o, select(0u, 1u, o + m > room)); o += m; }
  if (l == 255u) { tot[n] = vec4u(sa[255], 0u, 0u, 0u); }
}`;

export const SSCAN_WGSL = `
@group(0) @binding(0) var<storage, read> jobs: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> res: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> args: array<u32>;
@group(0) @binding(3) var<storage, read> tot: array<vec4u>;
var<workgroup> sa: array<vec2u, 64>;
fn arg(i: u32, n: u32, at: u32) { let o = i * 5u; args[o] = n * 3u; args[o + 1u] = 1u; args[o + 2u] = at; args[o + 3u] = 0u; args[o + 4u] = 0u; }
fn cnt(i: u32) -> vec2u { let m = countOneBits(res[i * 2u]); return m.xz + m.yw; }
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) l: u32) {
  let R = jobs[wg.x]; let T = tot[wg.x];
  let b0 = R.x >> 6u; let nb = ((R.x + R.y - 1u) >> 6u) - b0 + 1u;
  let over = T.w != 0u;
  if (l == 0u) {
    let q = wg.x * 6u; let k = select(1u, 0u, over); let f = select(0u, 1u, over);
    arg(q, (T.x + T.y) * k, select(T.z, 0u, over)); arg(q + 1u, T.x * k, select(T.z, 0u, over)); arg(q + 2u, T.y * k, select(T.z + T.x * 3u, 0u, over));
    let sl = select(R.y, R.z, R.z != 0xffffffffu);
    arg(q + 3u, R.y * f, R.x * 3u); arg(q + 4u, sl * f, R.x * 3u); arg(q + 5u, (R.y - sl) * f, (R.x + sl) * 3u);
  }
  if (over) { for (var i = l; i < nb; i += 64u) { res[(R.w + i) * 2u] = vec4u(0u); } return; }
  let per = (nb + 63u) / 64u; let a = min(l * per, nb); let e = min(a + per, nb);
  var c = vec2u(0u);
  for (var i = a; i < e; i++) { c += cnt(R.w + i); }
  sa[l] = c; workgroupBarrier();
  for (var s = 1u; s < 64u; s <<= 1u) { var v = sa[l]; if (l >= s) { v += sa[l - s]; } workgroupBarrier(); sa[l] = v; workgroupBarrier(); }
  let pre = sa[l] - c;
  var o = vec2u(T.z + pre.x * 3u, T.z + (T.x + pre.y) * 3u);
  for (var i = a; i < e; i++) { res[(R.w + i) * 2u + 1u] = vec4u(o, (b0 + i) * 64u, 0u); o += cnt(R.w + i) * 3u; }
}`;

export const emitWGSL = (listed) => `
struct U { vp: mat4x4f, eye: vec4f, scr: vec4f, k: vec4f, n: vec4u, lv: array<vec4u, 12> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> ib: array<u32>;
@group(0) @binding(2) var<storage, read> res: array<vec4u>;
@group(0) @binding(3) var<storage, read_write> dst: array<u32>;
${
  listed
    ? `@group(0) @binding(4) var<storage, read> vis: array<vec4u>;
@group(0) @binding(5) var<storage, read> ind: array<u32>;`
    : ''
}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) l: u32) {
  var b = wg.x + wg.y * nw.x;
  ${listed ? 'if (b >= ind[3]) { return; } b = vis[b].w;' : 'if (b >= u.n.x) { return; }'}
  let m = res[b * 2u];
  let hi = l >= 32u; let bit = 1u << (l & 31u); let below = bit - 1u;
  let ml = select(m.x, m.y, hi); let ms = select(m.z, m.w, hi);
  if (((ml | ms) & bit) == 0u) { return; }
  let o = res[b * 2u + 1u];
  var d: u32;
  if ((ml & bit) != 0u) { d = o.x + 3u * (countOneBits(ml & below) + select(0u, countOneBits(m.x), hi)); }
  else { d = o.y + 3u * (countOneBits(ms & below) + select(0u, countOneBits(m.z), hi)); }
  let s = (o.z + l) * 3u;
  dst[d] = ib[s]; dst[d + 1u] = ib[s + 1u]; dst[d + 2u] = ib[s + 2u];
}`;

const SLACK = `
fn triNear(p0: vec3f, p1: vec3f, p2: vec3f) -> bool {
  let e0 = u.eye.xyz - p0; let e1 = u.eye.xyz - p1; let e2 = u.eye.xyz - p2;
  let far = u.scr.y;
  if (min(dot(e0, e0), min(dot(e1, e1), dot(e2, e2))) >= far * far) { return triSeen(p0, p1, p2); }
  let fl = u.n.w; let s = u.scr.x;
  if ((fl & 1u) != 0u) {
    let n = cross(p1 - p0, p2 - p0);
    let dn = dot(n, e0);
    if (dn < 0.0 && dn * dn >= 0.36 * dot(n, n) * dot(e0, e0)) { return false; }
  }
  let c0 = u.vp * vec4f(p0, 1.0); let c1 = u.vp * vec4f(p1, 1.0); let c2 = u.vp * vec4f(p2, 1.0);
  let rx = vec3f(u.vp[0].x, u.vp[1].x, u.vp[2].x); let ry = vec3f(u.vp[0].y, u.vp[1].y, u.vp[2].y); let rw = vec3f(u.vp[0].w, u.vp[1].w, u.vp[2].w);
  let hiC = max(c0, max(c1, c2));
  if (hiC.w + s <= 0.0) { return false; }
  //
  let a = vec4f(c0.w + c0.x, c0.w - c0.x, c0.w + c0.y, c0.w - c0.y);
  let b = vec4f(c1.w + c1.x, c1.w - c1.x, c1.w + c1.y, c1.w - c1.y);
  let c = vec4f(c2.w + c2.x, c2.w - c2.x, c2.w + c2.y, c2.w - c2.y);
  let m = s * vec4f(length(rw + rx), length(rw - rx), length(rw + ry), length(rw - ry)) + 0.002 * hiC.w;
  if (any(max(a, max(b, c)) < -m)) { return false; }
  let w = min(c0.w, min(c1.w, c2.w)) - s;
  if (w < 0.06 || (fl & 4u) == 0u) { return true; }
  let q0 = c0.xy / c0.w; let q1 = c1.xy / c1.w; let q2 = c2.xy / c2.w;
  var lo = min(q0, min(q1, q2)); var hi = max(q0, max(q1, q2));
  //
  let g = s * vec2f(length(rx), length(ry)) / w + max(abs(lo), abs(hi)) * (s / w);
  lo -= g; hi += g;
  return !hidden(lo, hi, w);
}`;

export const DENSE_WGSL = `
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> vb: array<vec4u>;
@group(0) @binding(2) var<storage, read> ib: array<u32>;
@group(0) @binding(3) var<storage, read> jobs: array<vec4u>;
@group(0) @binding(4) var<storage, read_write> res: array<vec4u>;
@group(0) @binding(5) var<storage, read> hz: array<f32>;
@group(0) @binding(6) var<storage, read> mb: array<vec4u>;
@group(0) @binding(7) var<storage, read> mw: array<f32>;
${COMMON}
${SLACK}
fn pos(v: u32, g0: u32) -> vec3f {
  var p = bitcast<vec3f>(vb[v * 2u].xyz);
  let m0 = mb[v * 2u].xy; let g = m0.y >> 16u;
  if (g != 0xffffu) { let w = mw[g0 + g]; if (w > 0.0) { p += vec3f(unpack2x16float(m0.x), unpack2x16float(m0.y).x) * w; } }
  return p;
}
var<workgroup> bits: array<atomic<u32>, 2>;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) l: u32) {
  let b = wg.x + wg.y * nw.x;
  if (l < 2u) { atomicStore(&bits[l], 0u); }
  workgroupBarrier();
  var t0 = 0u;
  if (b < u.n.x) {
    let J = jobs[u.n.y + b]; t0 = J.x / 3u;
    if (l < J.y) {
      let s = J.x + l * 3u;
      if (triNear(pos(ib[s], J.w), pos(ib[s + 1u], J.w), pos(ib[s + 2u], J.w))) { atomicOr(&bits[l >> 5u], 1u << (l & 31u)); }
    }
  }
  workgroupBarrier();
  if (b < u.n.x && l == 0u) { res[b * 2u] = vec4u(atomicLoad(&bits[0]), atomicLoad(&bits[1]), 0u, 0u); res[b * 2u + 1u] = vec4u(0u, 0u, t0, 0u); }
}`;

export const SCAN_WGSL = `
@group(0) @binding(0) var<storage, read> jobs: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> res: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> args: array<u32>;
var<workgroup> sa: array<u32, 256>;
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) l: u32) {
  let R = jobs[wg.x];
  let per = (R.y + 255u) / 256u; let a = min(l * per, R.y); let e = min(a + per, R.y);
  var c = 0u;
  for (var i = a; i < e; i++) { let m = countOneBits(res[(R.x + i) * 2u].xy); c += m.x + m.y; }
  sa[l] = c; workgroupBarrier();
  for (var s = 1u; s < 256u; s <<= 1u) { var v = sa[l]; if (l >= s) { v += sa[l - s]; } workgroupBarrier(); sa[l] = v; workgroupBarrier(); }
  var o = R.z + (sa[l] - c) * 3u;
  for (var i = a; i < e; i++) { let m = countOneBits(res[(R.x + i) * 2u].xy); res[(R.x + i) * 2u + 1u].x = o; o += (m.x + m.y) * 3u; }
  if (l == 0u) { let q = wg.x * 5u; args[q] = sa[255] * 3u; args[q + 1u] = 1u; args[q + 2u] = R.z; args[q + 3u] = 0u; args[q + 4u] = 0u; }
}`;
