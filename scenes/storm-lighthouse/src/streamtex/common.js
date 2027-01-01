export const PAGE = 64,
  BORDER = 2,
  CELL = PAGE + 2 * BORDER,
  APRON = 6,
  GEN = CELL + 2 * APRON;
export const GRID = 60;
export const SLOTS = GRID * GRID;
export const ATLAS = GRID * CELL;
export const TEXEL0 = 1 / 512;
export const LEVELS = 9;
export const TAB = 16384,
  HDR = 8;

const f = (v) => (+v).toFixed(5);
const v3 = (a) => `vec3f(${a.map(f).join(',')})`;

export function commonWGSL(site) {
  const Fm = site.form || { o: [0, 0], D: [0, 0], off: 0 };
  const T = site.tower,
    G = site.facing || { o: [0, 0, 0], cell: 1, D: [0, 0, 0] };
  return /* wgsl */ `
const SX_ROFF = ${site.roff || 0}u;
const SX_T0 = ${f(TEXEL0)};
const SX_TOP = ${LEVELS - 1}.0;
const SX_PAGE = ${PAGE}.0;
const SX_CELL = ${CELL}.0;
const SX_BORD = ${BORDER}.0;
const SX_GRID = ${GRID}u;
const SX_INV = ${(1 / ATLAS).toPrecision(10)};
const SX_TAB = ${TAB}u;
const SX_HDR = ${HDR}u;
const SX_TOWER = vec4f(${f(T[0])}, ${f(T[1])}, ${f(T[2])}, ${f(T[3])});
const SX_BEAR = ${f(site.bearing)};
const SX_CIRC = 48.0;
fn sxRU(pr: u32) -> vec3f { if (pr == 0u) { return vec3f(1, 0, 0); } let a = f32(select(pr - 1u, pr - 5u, pr > 4u)) * 0.7853982; return vec3f(cos(a), 0.0, sin(a)); }
fn sxRV(pr: u32) -> vec3f {
  if (pr == 0u) { return vec3f(0, 0, 1); }
  if (pr < 5u) { return vec3f(0, 1, 0); }
  let a = f32(pr - 5u) * 0.7853982;
  return vec3f(-sin(a), 1.0, cos(a)) * 0.70710678;
}

fn sxHash(k: u32) -> u32 { var h = k * 0x9e3779b1u; h ^= h >> 15u; h *= 0x85ebca6bu; h ^= h >> 13u; h *= 0xc2b2ae35u; h ^= h >> 16u; return h; }
fn sxId(chart: u32, l: u32, c: vec2i, slab: i32) -> vec2u { return vec2u((bitcast<u32>(c.x) & 0xffffu) | (bitcast<u32>(c.y) << 16u), chart | (l << 8u) | ((bitcast<u32>(slab) & 0xfffffu) << 12u)); }
fn sxKey(id: vec2u) -> u32 { return sxHash(id.x ^ sxHash(id.y + 0x51u)) | 1u; }
fn sxIdC(id: vec2u) -> vec2i { return vec2i(bitcast<i32>(id.x << 16u) >> 16u, bitcast<i32>(id.x) >> 16u); }
fn sxIdChart(id: vec2u) -> u32 { return id.y & 255u; }
fn sxIdL(id: vec2u) -> u32 { return (id.y >> 8u) & 15u; }
fn sxIdSlab(id: vec2u) -> i32 { return bitcast<i32>(id.y) >> 12u; }
fn sxTexel(l: u32) -> f32 { return SX_T0 * f32(1u << l); }

fn sxFam(m: u32) -> u32 {
  if (m == 0u) { return 0u; }
  if (m <= 2u) { return 2u; }
  if (m == 4u || m == 5u) { return 3u; }
  return 9u;
}
fn sxAxis(pr: u32) -> vec3f {
  if (pr == 0u) { return vec3f(1, 0, 0); }
  let a = f32(pr - 1u) * 0.7853982 + SX_BEAR;
  return vec3f(cos(a), 0.0, sin(a));
}
struct SxMap { fit: f32, lb: f32, nv: f32, depth: f32, chart: u32, chart2: u32, w2: f32, slab: i32, slab2: i32, base: vec3f, p: vec2f, p2: vec2f, u: vec3f, v: vec3f, u2: vec3f, v2: vec3f };

const SX_FO = ${v3(G.o)}; const SX_FC = ${f(1 / G.cell)}; const SX_FD = vec3i(${G.D.join(',')});
fn sxFacing(P: vec3f) -> vec3f {
  let q = (P - SX_FO) * SX_FC - 0.5; let i = vec3i(floor(q)); let t = fract(q);
  if (any(i < vec3i(0)) || any(i + 1 >= SX_FD)) { return vec3f(0.0); }
  let b = u32((i.z * SX_FD.y + i.y) * SX_FD.x + i.x); let sy = u32(SX_FD.x); let sz = u32(SX_FD.x * SX_FD.y);
  let x0 = mix(unpack4x8snorm(sxCell(b)).xyz, unpack4x8snorm(sxCell(b + 1u)).xyz, t.x);
  let x1 = mix(unpack4x8snorm(sxCell(b + sy)).xyz, unpack4x8snorm(sxCell(b + sy + 1u)).xyz, t.x);
  let x2 = mix(unpack4x8snorm(sxCell(b + sz)).xyz, unpack4x8snorm(sxCell(b + sz + 1u)).xyz, t.x);
  let x3 = mix(unpack4x8snorm(sxCell(b + sz + sy)).xyz, unpack4x8snorm(sxCell(b + sz + sy + 1u)).xyz, t.x);
  return mix(mix(x0, x1, t.y), mix(x2, x3, t.y), t.z);
}
const SX_MO = vec2f(${f(Fm.o[0])}, ${f(Fm.o[1])}); const SX_MD = vec2i(${Fm.D.join(',')});
fn sxFrameN(pr: u32) -> vec3f { return cross(sxRU(pr), sxRV(pr)); }
fn sxFrameOf(a: u32, e: u32) -> u32 { if (e == 0u) { return (a & 3u) + 1u; } if (e == 1u) { return (a & 7u) + 5u; } return 0u; }
fn sxPick(N: vec3f) -> u32 { return sxFrameOf(u32(round(atan2(N.x, -N.z) / 0.7853982 + 16.0)), u32(clamp(round(asin(clamp(N.y, -1.0, 1.0)) / 0.7853982), 0.0, 2.0))); }
fn sxMap(fam: u32, P: vec3f, N: vec3f, V: vec3f, fpx: f32) -> SxMap {
  var o: SxMap; o.w2 = 0.0; o.lb = 0.0; o.nv = dot(N, V); o.slab = 0; o.slab2 = 0; o.base = N; o.fit = 1.0; o.depth = 0.0;
  let base = fam * 16u;
  if (fam == 0u && SX_MD.x > 0) {
    let M = sxFacing(P); let ml = length(M);
    let Nf = select(N, M / max(ml, 1e-3), ml > 0.05);
    o.base = Nf; o.nv = max(abs(dot(Nf, V)), 0.4);
    let mc = clamp(vec2i(floor((P.xz - SX_MO) / 2.5)), vec2i(0), SX_MD - 1);
    let c = sxCell(SX_ROFF + u32(mc.y * SX_MD.x + mc.x));
    var pa = (c & 3u) + 1u; var sd = i32((c >> 2u) & 1u);
    let fit0 = abs(dot(Nf, sxFrameN(pa)));
    if (Nf.y > 0.72 || (fit0 < 0.3 && Nf.y > 0.5)) { pa = 0u; sd = 0; }
    else if (fit0 < 0.3) { pa = ((pa + 1u) & 3u) + 1u; sd = select(0, 1, dot(Nf, sxFrameN(pa)) < 0.0); }
    o.chart = pa; o.u = sxRU(pa); o.v = sxRV(pa); o.p = vec2f(dot(P, o.u), dot(P, o.v));
    o.chart2 = pa; o.u2 = o.u; o.v2 = o.v; o.p2 = o.p; o.slab = sd; o.slab2 = sd;
    o.fit = abs(dot(N, sxFrameN(pa)));
    return o;
  }
  if (fam < 2u) {
    var M = sxFacing(P); let ml = length(M);
    var Nf = N;
    if (ml > 0.05) {
      M /= ml;
      let own = abs(dot(N, sxFrameN(sxPick(M))));
      o.nv = max(abs(dot(M, V)), 0.3);
      if (own < 0.5) { Nf = N; o.lb = 1.0; } else { Nf = M; o.base = M; }
    }
    let a = atan2(Nf.x, -Nf.z) / 0.7853982 + 16.0;
    let ia = floor(a); let fa = a - ia;
    let el = asin(clamp(Nf.y, -1.0, 1.0)) / 0.7853982;
    let ie = clamp(floor(el), 0.0, 1.0); let fe = saturate(el - ie);
    var wa = smoothstep(0.47, 0.53, fa); var we = smoothstep(0.47, 0.53, fe);
    var ca = u32(ia); var cb = ca + 1u; var ea = u32(ie); var eb = ea + 1u;
    if (wa > 0.5) { let t = ca; ca = cb; cb = t; wa = 1.0 - wa; }
    if (we > 0.5) { let t = ea; ea = eb; eb = t; we = 1.0 - we; }
    let pa = sxFrameOf(ca, ea); var pb = pa; var w = 0.0;
    if (we > wa) { pb = sxFrameOf(ca, eb); w = we; } else if (wa > 0.0) { pb = sxFrameOf(cb, ea); w = select(wa, 0.0, pb == pa); }
    o.w2 = w;
    o.chart = base + pa; o.u = sxRU(pa); o.v = sxRV(pa); o.p = vec2f(dot(P, o.u), dot(P, o.v));
    o.chart2 = base + pb; o.u2 = sxRU(pb); o.v2 = sxRV(pb); o.p2 = vec2f(dot(P, o.u2), dot(P, o.v2));
    o.slab = select(0, 1, pa != 0u && dot(Nf, cross(o.u, o.v)) < 0.0);
    o.slab2 = select(0, 1, pb != 0u && dot(Nf, cross(o.u2, o.v2)) < 0.0);
    o.fit = abs(dot(N, cross(o.u, o.v)));
    if (fam == 1u) { o.lb -= 0.7 * (1.0 - smoothstep(0.015, 0.04, fpx)); }
    return o;
  }
  var depth = P.y;
  if (abs(N.y) < 0.75) {
    let d = P.xz - SX_TOWER.xy; let rr = length(d);
    let n = d / max(rr, 1e-3);
    if (rr < SX_TOWER.z && P.y > SX_TOWER.w && dot(n, normalize(N.xz + 1e-5)) > 0.6) {
      o.chart = base + 5u; o.u = vec3f(-n.y, 0.0, n.x); o.v = vec3f(0, 1, 0);
      o.p = vec2f(fract(atan2(d.y, d.x) / 6.2831853 + 1.0) * SX_CIRC, P.y); depth = rr;
    } else {
      let pr = (u32(round((atan2(N.x, -N.z) - SX_BEAR) / 0.7853982 + 16.0)) & 3u) + 1u;
      o.chart = base + pr; o.u = sxAxis(pr); o.v = vec3f(0, 1, 0); o.p = vec2f(dot(P, o.u), P.y);
      depth = -P.x * o.u.z + P.z * o.u.x;
    }
  } else { o.chart = base; o.u = vec3f(1, 0, 0); o.v = vec3f(0, 0, 1); o.p = P.xz; }
  o.depth = depth;
  o.chart2 = o.chart; o.p2 = o.p; o.u2 = o.u; o.v2 = o.v;
  return o;
}
fn sxLevel(fpx: f32, nv: f32, bias: f32) -> f32 {
  let far = smoothstep(0.03, 0.1, fpx);
  let fp = fpx / pow(max(abs(nv), 0.2), mix(0.5, 0.25, far));
  return max(log2(fp / SX_T0) + mix(0.2, -0.1, far) + bias, 0.0);
}
fn sxBlend(lf: f32, q: f32) -> f32 { return select(smoothstep(0.5 + 0.2 * saturate(-q), 1.0, fract(lf)), 0.0, lf >= SX_TOP); }
fn sxSeen(fam: u32, P: vec3f) -> f32 { return select(1.0, smoothstep(-3.0, -1.5, P.y), fam < 2u); }
fn sxRockFar(fpx: f32, q: vec4f) -> f32 { let r = 0.09 * select(q.y, 1.0, q.w == 0.0); return 1.0 - smoothstep(r * 0.85, r, fpx); }
fn sxReach(fam: u32, fpx: f32, q: vec4f) -> f32 {
  if (fam == 0u) { return sxRockFar(fpx, q); }
  if (q.x >= 0.0 || fam == 2u) { return 1.0; }
  let r = exp2(mix(0.0, select(-5.0, -6.0, fam == 3u), -q.x));
  return 1.0 - smoothstep(r * 0.6, r, fpx);
}
fn sxUp(l: u32) -> u32 { return select(select(select(8u, 7u, l < 7u), 5u, l < 5u), 3u, l < 3u); }
fn sxSlot(s: u32) -> vec2f { return vec2f(f32(s % SX_GRID), f32(s / SX_GRID)) * SX_CELL + SX_BORD; }
`;
}
