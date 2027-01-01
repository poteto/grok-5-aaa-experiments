const SCAN = `
var<workgroup> sc4: array<vec4u, 256>;
// exclusive prefix sum over the workgroup
fn scanPre(i: u32, v: vec4u) -> vec4u {
  sc4[i] = v; workgroupBarrier();
  for (var d = 1u; d < 256u; d <<= 1u) {
    var t = sc4[i]; if (i >= d) { t += sc4[i - d]; }
    workgroupBarrier(); sc4[i] = t; workgroupBarrier();
  }
  let r = sc4[i] - v; workgroupBarrier(); return r;
}
`;
export const ALLOC = (N, REC, CAPS, CH, HID = false) => `
@group(0) @binding(0) var<storage, read_write> chunks: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> cnt: array<u32>;
${SCAN}
const TOT = ${CAPS[0] + CAPS[1] + CAPS[2]}u;
const PER = ${Math.ceil(N / 256)}u;
fn capOf(t: u32) -> u32 { return select(select(${CAPS[2]}u, ${CAPS[1]}u, t == 1u), ${CAPS[0]}u, t == 0u); }
fn baseOf(t: u32) -> u32 { return select(select(${CAPS[0] + CAPS[1]}u, ${CAPS[0]}u, t == 1u), 0u, t == 0u); }
fn chOf(n: u32) -> u32 { return (n + 63u) / 64u; }
fn wants(R: vec4u) -> vec4u {
  let t = R.z & 3u; let a = chOf(R.y & 0xffffu); let b = chOf(R.y >> 16u);
  var w = vec4u(b, 0u, 0u, 0u);
  w[t] += a;
  return w;
}
fn emit(t: u32, i: u32, first: u32, n: u32, c0: u32) {
  for (var k = 0u; k * 64u < n; k++) { let c = baseOf(t) + c0 + k; chunks[c] = vec4u(i, first + k * 64u, min(64u, n - k * 64u), c * 64u); }
}
fn recAt(i: u32) -> vec4u {
${HID ? `  if (((chunks[${REC + N}u + (i >> 7u)][(i >> 5u) & 3u] >> (i & 31u)) & 1u) != 0u) { return vec4u(0u); }\n` : ''}  return chunks[${REC}u + i];
}
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
  let i0 = li * PER; let i1 = min(i0 + PER, ${N}u);
  var sum = vec4u(0u); var ts = vec4u(0u);
  for (var i = i0; i < i1; i++) { let R = recAt(i); sum += wants(R); ts[(R.w >> 8u) & 1u] += R.w & 7u; }
  var at = scanPre(li, sum); var tat = scanPre(li, ts);
  if (li == 255u) {
    let s = at + sum; let u = tat + ts;
    for (var t = 0u; t < 3u; t++) { cnt[t] = min(s[t], capOf(t)); }
    cnt[4] = u.x; cnt[5] = u.y;
  }
  for (var i = i0; i < i1; i++) {
    let R = recAt(i);
    if ((R.y | R.w) == 0u) { continue; }
    let nf = R.y & 0xffffu; let nw = R.y >> 16u; let t = R.z & 3u; let w = wants(R);
    if (at[t] + chOf(nf) <= capOf(t)) { emit(t, i, R.x, nf, at[t]); }
    let c0 = at.x + select(0u, chOf(nf), t == 0u);
    if (c0 + chOf(nw) <= capOf(0u)) { emit(0u, i, R.x + nf, nw, c0); }
    at += w;
    let far = (R.w >> 8u) & 1u;
    for (var k = 0u; k < (R.w & 7u); k++) {
      if (tat[far] < ${CH}u) { chunks[TOT + far * ${CH}u + tat[far]] = vec4u(i, (R.z >> 4u) + k, 0u, 0u); }
      tat[far]++;
    }
  }
}
`;
export const EXPAND_TAIL = (S) => `
@group(1) @binding(8) var<storage, read_write> scr: array<u32>;
var<private> outN: u32;
var<workgroup> ws: array<u32, 64>;
const SCR_E = ${S.E}u;
fn outNeed(O: Lit) -> u32 { return select(1u, u32(ceil(clamp(O.v.w, 1.0, f32(tierU.w)))), tierU.y > 0u); }
fn inView(c: vec3f, r: f32) -> bool {
  for (var k = 0; k < 4; k++) { if (dot(tu.pl[k].xyz, c) + tu.pl[k].w < -r) { return false; } }
  return true;
}
`;
export const EXPAND_MAIN = `
@compute @workgroup_size(64) fn expand(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let ci = min(tierU.x + wg.x + wg.y * 32768u, arrayLength(&chunks) - 1u);
  let C = chunks[ci];
  trPrep(trees[C.x], tfs[C.x], li);
  workgroupBarrier();
  outN = 0u;
  if (li < C.z) { expand1(C, li); }
  ws[li] = outN; workgroupBarrier();
  for (var d = 1u; d < 64u; d <<= 1u) {
    var t = ws[li]; if (li >= d) { t += ws[li - d]; }
    workgroupBarrier(); ws[li] = t; workgroupBarrier();
  }
  scr[SCR_E + ci * 64u + li] = ((ws[li] - outN) << 8u) | outN;
  if (li == 63u) { scr[ci] = ws[63]; }
}
`;
export const SCAN_PASS = (S) => `
@group(0) @binding(0) var<storage, read_write> scr: array<u32>;
@group(0) @binding(1) var<storage, read> cnt: array<u32>;
@group(0) @binding(2) var<storage, read_write> args: array<u32>;
${SCAN}
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
${[0, 1, 2]
  .map(
    (t) => `  {
    let n = min(cnt[${t}], ${S.caps[t]}u); let per = (n + 255u) / 256u; let i0 = li * per; let i1 = min(i0 + per, n); let b = ${S.bases[t]}u;
    var s = 0u; for (var i = i0; i < i1; i++) { s += scr[b + i]; }
    var o = scanPre(li, vec4u(s)).x;
    if (li == 255u) { args[${t * 8}u] = (o + s) * ${t ? 3 : 6}u; args[${t * 8 + 1}u] = 1u; args[${110 + t}u] = o + s; }
    for (var i = i0; i < i1; i++) { scr[${S.O}u + b + i] = o; o += scr[b + i]; }
  }`,
  )
  .join('\n')}
  if (li == 0u) { args[48] = ${S.strip}u; args[49] = min(cnt[5], ${S.tr}u); }
}
`;
export const SCATTER = (S) => `
@group(0) @binding(0) var<storage, read> scr: array<u32>;
@group(0) @binding(1) var<storage, read_write> list: array<u32>;
@group(0) @binding(2) var<uniform> tierU: vec4u;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let ci = tierU.x + wg.x + wg.y * 32768u; let e = ci * 64u + li;
  let v = scr[${S.E}u + e]; let n = v & 255u; let o = scr[${S.O}u + ci] + (v >> 8u);
  for (var j = 0u; j < n; j++) { list[o + j] = (e << 5u) | j; }
}
`;
export const SHADOW_EXPAND = `
@group(1) @binding(1) var<storage, read> trees: array<Tree>;
@group(1) @binding(2) var<storage, read> elems: array<Elem>;
@group(1) @binding(4) var<storage, read> chunks: array<vec4u>;
@group(1) @binding(5) var<storage, read_write> lits: array<Lit>;
@group(1) @binding(6) var<uniform> tierU: vec4u;
@compute @workgroup_size(64) fn expand(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let ci = tierU.x + wg.x + wg.y * 32768u; let C = chunks[min(ci, arrayLength(&chunks) - 1u)];
  var O = Lit(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4u(0u));
  if (li < C.z) {
    let T = trees[C.x]; let E = elems[C.y + li]; let kind = E.l.w & 15u; let wood = kind >= 4u;
    let shp = trShape(T, E.c.xyz);
    O.c = vec4f(T.p.xyz + trXS(T, E.c.xyz, shp), E.c.w * select(T.col.w, 1.0, wood) * T.p.w);
    O.a = vec4f(trXS(T, E.a.xyz, select(mix(1.0, shp, 0.5), shp, wood)), select(E.a.w * T.p.w, 0.0, wood));
    O.k.w = kind;
  }
  lits[ci * 64u + li] = O;
}
`;
