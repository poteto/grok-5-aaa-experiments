import { CH } from './format.js';

const COMMON = /* wgsl */ `
const CH = ${CH}u;
struct Tree {
  org: vec4f,
  lo: vec4f,
  ext: vec4f,
  ctr: vec4f,
  shp: vec4f,
  R: vec4f,
  T: vec4f,
  Rb: vec4f,
  Y: vec4f,
  twig: vec4f,
  wind: vec4f,
  wind2: vec4f,
  look: vec4f,
  look2: vec4f,
  sm0: vec4f, sm1: vec4f, sm2: vec4f,
  tile: vec4f,
  ids: vec4u,
  bark: vec4f,
  k4: vec4f,
  k5: vec4f,
};
struct Chunk { c: vec4f, k: vec4u };
struct Limb { p: vec4f, q: vec4f };
struct Wood { a: vec3f, bx: f32, by: f32, bz: f32, k: u32, m: u32 };

fn hu(x: u32) -> f32 {
  var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; v = (v >> 22u) ^ v;
  return f32(v) / 4294967296.0;
}
fn unoct(e: vec2f) -> vec3f {
  var f = e * 2.0 - 1.0; let y = 1.0 - abs(f.x) - abs(f.y);
  if (y < 0.0) { f = (1.0 - abs(f.yx)) * select(vec2f(-1.0), vec2f(1.0), f >= vec2f(0.0)); }
  return normalize(vec3f(f.x, y, f.y));
}
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

struct Leaf {
  p: vec3f, d: vec3f, n: vec3f, s: vec3f, len: f32, wid: f32, tone: f32, shape: u32, h: f32, sky: vec3f, occ: f32
};
fn getLeaf(q: vec4u, T: Tree) -> Leaf {
  var L: Leaf;
  let u = vec3f(f32(q.x & 0xffffu), f32(q.x >> 16u), f32(q.y & 0xffffu)) / 65535.0;
  L.p = T.lo.xyz + u * T.ext.xyz;
  L.len = f32((q.y >> 16u) & 255u) / 255.0 * T.lo.w;
  L.tone = f32(q.y >> 24u) / 255.0;
  let e = unpack4x8unorm(q.z);
  L.d = unoct(e.xy);
  let up = select(vec3f(1, 0, 0), vec3f(0, 1, 0), abs(L.d.y) < 0.99);
  let s0 = normalize(cross(L.d, up)); let n0 = cross(s0, L.d);
  let a = (e.z - 0.5) * 6.2831853;
  L.n = n0 * cos(a) + s0 * sin(a);
  L.s = cross(L.d, L.n);
  let b = q.z >> 24u; L.shape = b & 3u; L.h = f32(b >> 2u) / 63.0;
  let k = unpack4x8unorm(q.w);
  L.sky = k.xyz; L.occ = k.w; L.wid = L.len * T.ext.w * (0.92 + 0.16 * fract(L.h * 13.7));
  return L;
}
fn toW(T: Tree, l: vec3f) -> vec3f { return T.org.xyz + l * T.org.w; }
fn smap(T: Tree, l: vec3f) -> vec3f {
  let q = vec4f(l, 1.0); return vec3f(dot(T.sm0, q), dot(T.sm1, q), dot(T.sm2, q));
}
fn corner(i: u32) -> vec2f {
  var k = array<vec2f, 6>(vec2f(-1, 0), vec2f(1, 0), vec2f(1, 1), vec2f(-1, 0), vec2f(1, 1), vec2f(-1, 1));
  return k[i % 6u];
}
fn kite(i: u32, sp: f32) -> vec2f {
  var b = array<vec2f, 12>(vec2f(0, 0), vec2f(1, 0.3), vec2f(0.62, 0.68), vec2f(0, 0), vec2f(0.62, 0.68), vec2f(0, 1), vec2f(0, 0), vec2f(0, 1), vec2f(-0.62, 0.68), vec2f(0, 0), vec2f(-0.62, 0.68), vec2f(-1, 0.3));
  var a = array<vec2f, 12>(vec2f(0, 0), vec2f(0.8, 0.3), vec2f(1, 0.68), vec2f(0, 0), vec2f(1, 0.68), vec2f(0, 0.97), vec2f(0, 0), vec2f(0, 0.97), vec2f(-1, 0.68), vec2f(0, 0), vec2f(-1, 0.68), vec2f(-0.8, 0.3));
  if (sp > 0.5) { return a[i % 12u]; } return b[i % 12u];
}
`;

const BIND = /* wgsl */ `
@in ro trees: array<Tree>;
@in ro leaves: array<vec4u>;
@in ro chunks: array<Chunk>;
`;

export const SMAP =
  COMMON +
  BIND +
  /* wgsl */ `
@in ro wood: array<Wood>; @in ro wtree: array<u32>;
@in arr leafTex; @in samp smp;
struct SO { @builtin(position) pos: vec4f, @location(0) uv: vec3f };
fn clipOf(T: Tree, l: vec3f) -> vec4f {
  let m = smap(T, l); let uv = T.tile.xy + m.xy * T.tile.z; return vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, m.z, 1.0);
}
@vertex fn vs(@builtin(vertex_index) vid: u32, @builtin(instance_index) ii: u32) -> SO {
  var o: SO; o.pos = vec4f(2, 2, 2, 1);
  let vi = vid & 0xffffffu; let c = corner(vi);
  if (vid >= 0x1000000u) {
    let w = vi / 6u; let W = wood[w]; let T = trees[wtree[w]]; let b = vec3f(W.bx, W.by, W.bz);
    let sd = normalize(cross(b - W.a, -normalize(T.sm2.xyz)) + vec3f(1e-5, 0, 0));
    let r = f32(select(W.k & 4095u, (W.k >> 12u) & 4095u, c.y > 0.5)) * 0.0002;
    o.pos = clipOf(T, mix(W.a, b, c.y) + sd * c.x * r); o.uv = vec3f(0, 0, -1);
    return o;
  }
  let C = chunks[ii]; let k = vi / 6u; if (k >= (C.k.y & 255u)) { return o; }
  let T = trees[C.k.y >> 24u]; let L = getLeaf(leaves[C.k.x + k], T);
  o.pos = clipOf(T, L.p + L.d * c.y * L.len + L.s * c.x * L.wid * 0.5);
  o.uv = vec3f(c.x * 0.5 + 0.5, c.y, T.Rb.w + f32(L.shape));
  return o;
}
@fragment fn fs(i: SO) {
  if (i.uv.z > -0.5 && textureSampleLevel(leafTex, smp, i.uv.xy, i32(i.uv.z + 0.5), 1.0).a < 0.5) { discard; }
}
`;

const SHADOW = /* wgsl */ `
@in depth smTex; @in csamp smCmp;
fn sunTap(T: Tree, l: vec3f, bias: f32) -> f32 {
  let m = smap(T, l); let uv = T.tile.xy + clamp(m.xy, vec2f(0.002), vec2f(0.998)) * T.tile.z;
  return textureSampleCompareLevel(smTex, smCmp, uv, m.z - bias * length(T.sm2.xyz));
}
fn sunDepth(T: Tree, l: vec3f) -> f32 {
  let m = smap(T, l); let uv = T.tile.xy + clamp(m.xy, vec2f(0.002), vec2f(0.998)) * T.tile.z;
  let dim = vec2f(textureDimensions(smTex));
  return (m.z - textureLoad(smTex, vec2i(uv * dim), 0)) / length(T.sm2.xyz);
}
`;

export const SUNVIS =
  COMMON +
  BIND +
  SHADOW +
  /* wgsl */ `
@in rw sunv: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ci = id.x / CH; let k = id.x % CH;
  if (ci >= arrayLength(&chunks)) { return; }
  let C = chunks[ci]; if (k >= (C.k.y & 255u)) { return; }
  let T = trees[C.k.y >> 24u]; let li = C.k.x + k; let L = getLeaf(leaves[li], T);
  let bias = max(T.tile.w * 2.0, 0.012) + L.len * 0.12;
  let hw = L.wid * 0.25;
  let a = L.p + L.d * L.len * 0.3; let b = L.p + L.d * L.len * 0.7;
  var vv = vec2f(0);
  for (var j = 0; j < 4; j++) {
    let q = select(a, b, j > 1) + L.s * select(hw, -hw, (j & 1) == 1); let tp = 0.5 * sunTap(T, q, bias);
    if (j > 1) { vv.y += tp; } else { vv.x += tp; }
  }
  let v0 = vv.x; let v1 = vv.y;
  let c = L.p + L.d * L.len * 0.5;
  var soft = 0.0; let R = T.look2.y;
  let ax = normalize(T.sm0.xyz); let ay = normalize(T.sm1.xyz);
  for (var i = 0; i < 8; i++) {
    let an = f32(i) * 2.4 + L.h * 6.28; let rr = R * sqrt((f32(i) + 0.5) / 8.0);
    let dz = sunDepth(T, c + (ax * cos(an) + ay * sin(an)) * rr);
    soft += exp(-max(dz - 0.05, 0.0) / (R * 2.5));
  }
  sunv[li] = pack4x8unorm(vec4f(v0 * L.occ, v1 * L.occ, soft / 8.0 * L.occ, 0.0));
}`;

const FRAME = /* wgsl */ `
struct FU {
  eye: vec4f,
  leye: vec4f,
  tint: vec4f,
  k: vec4f,
  k2: vec4f,
  k3: vec4f,
};
@in uniform U: FU;
@in ro limbs: array<Limb>;

fn wn(x: f32, s: u32) -> f32 {
  let i = floor(x); let f = x - i; let k = u32(i32(i) + 100000) * 7919u + s * 104729u;
  let a = hu(k); let b = hu(k + 7919u);
  return mix(a, b, f * f * (3.0 - 2.0 * f)) * 2.0 - 1.0;
}
fn gust(p: vec2f, t: f32) -> f32 {
  let s = dot(p, frame.windDir); let c = dot(p, vec2f(-frame.windDir.y, frame.windDir.x));
  let x = (t - s / 6.0) + c * 0.04;
  let w = wn(x * 0.6, 1u) * 0.75 + wn(x * 1.45 + 3.1, 2u) * 0.4;
  return saturate(0.55 + 0.9 * w) * 0.8 + 0.2 * saturate((windGust(p, t) - 0.55) / 0.9);
}
fn ring(t: f32, hz: f32, s: u32) -> f32 {
  let ph = f32(s % 97u) * 0.37;
  let drift = wn(t * 0.35, s + 11u) * 2.2;
  let w = 6.2832 * hz * t + ph + drift;
  let e1 = saturate(0.55 + 0.9 * wn(t * 0.3, s + 23u));
  let e2 = saturate(0.45 + 1.0 * wn(t * 0.41 + 7.0, s + 37u));
  return sin(w) * e1 + 0.55 * sin(w * 1.31 + 1.3 + drift) * e2 + 0.35 * wn(t * hz * 2.6, s + 51u);
}
fn sway(T: Tree, li: u32, l: vec3f, reach: f32, ph2: f32, t: f32) -> vec3f {
  let amp = U.k.x; if (amp <= 0.0) { return vec3f(0); }
  let M = limbs[li];
  let wp = toW(T, M.p.xyz);
  var gg: array<f32, 2>;
  for (var j = 0; j < 2; j++) { gg[j] = gust(select(wp.xz, T.org.xz, j == 1), t - 0.5 * f32(j)); }
  let g = gg[0]; let g0 = gg[1];
  let wd = frame.windDir; let sd = vec2f(-wd.y, wd.x);
  let ts = u32(T.wind2.z * 1000.0) + 100u;
  let y = saturate(l.y / T.twig.w); let bend = y * y * (1.5 - 0.5 * y);
  let ph = M.p.w; let ls = li * 131u + 17u;
  let hz = T.wind.x * (0.94 + 0.12 * ph);
  var fq = array<f32, 4>(T.wind.x, T.wind.x * 0.93, hz, hz * 0.87); var sq = array<u32, 4>(ts, ts + 7u, ls, ls + 5u);
  var rg: array<f32, 4>;
  for (var j = 0; j < 4; j++) { rg[j] = ring(t, fq[j], sq[j]); }
  let tr = (wd * (0.9 * (g0 - 0.45) + 0.6 * rg[0] * (0.5 + g0)) + sd * 0.6 * rg[1] * (0.5 + g0)) * T.wind2.y * bend;
  let arm = min(reach / (reach + 0.5) * 1.25, 1.2) * (0.6 + 0.4 * min(reach, 1.5)) * M.q.z;
  let a = arm * T.wind.y * (0.75 + 0.8 * g);
  let an = ph * 6.2832; let ax = normalize(wd * 0.6 + vec2f(cos(an), sin(an)));
  let s1 = rg[2]; let s2 = 0.6 * rg[3];
  let h = ax * s1 + vec2f(-ax.y, ax.x) * s2 + wd * (g - 0.5) * 1.3;
  var o = vec3f(tr.x, 0, tr.y) + vec3f(h.x, T.wind.z * wn(t * hz * 2.2, ls + 9u) * 1.5 - 0.15 * g, h.y) * a;
  if (ph2 > 0.001) {
    let q = u32(ph2 * 4096.0) + ls;
    let tw = vec2f(wn(t * hz * 4.3, q), wn(t * hz * 3.7, q + 3u)) * 0.45;
    o += vec3f(tw.x, 0.3 * tw.y, tw.y) * a;
  }
  return o * amp;
}
fn otherShadow(T: Tree, p: vec3f) -> f32 {
  let L = frame.sunDir; let c = toW(T, T.ctr.xyz);
  let R = T.ctr.w * T.org.w;
  let rel = p - c; let b = dot(rel, L); let ex = -b + sqrt(max(b * b - dot(rel, rel) + R * R, 0.0));
  return sunShadowFast(p + L * (max(ex, 0.0) + 0.5));
}
fn treeClip(p: vec3f) -> vec4f {
  let toE = frame.camPos - p; let de = max(length(toE), 1e-3); let r = toE / de;
  let k = smoothstep(0.55, 0.85, r.y) * smoothstep(200.0, 500.0, de);
  return toClip(p + r * min(1.2 * k, de * 0.5));
}
`;

const LIGHT = /* wgsl */ `
struct HLit { d: vec3f, i: vec3f };
fn leafAlb(T: Tree, tone: f32, h: f32) -> vec3f {
  let a = mix(T.R.rgb * vec3f(0.78, 0.82, 0.9), T.R.rgb, saturate(tone * 2.0));
  let v = (h - 0.5) * 0.24;
  return mix(a, T.Y.rgb, saturate(tone * 2.0 - 1.0) * 0.8) * (1.0 + v * vec3f(1.0, 0.85, 0.3));
}
fn skyK(v: f32) -> f32 { return pow(saturate(v), 1.1 * U.k.y + 1e-3); }
var<private> heroRel: vec3f;
fn shadeLeaf(T: Tree, alb: vec3f, tr: vec3f, n: vec3f, m: vec3f, v: vec3f, sv: f32, soft: f32, vf: f32, vb: f32, amb: vec4f, ms: f32, osh: f32, rough: f32, spec: f32) -> HLit {
  let L = frame.sunDir; let E = frame.sunColor * (saturate(sv) * osh * 1.080);
  let nl = dot(n, L); let ml = dot(m, L);
  let bl = T.look2.x;
  let rr = mix(saturate(nl), saturate((ml + 0.3) / 1.3) * 0.8, bl);
  let rt = mix(saturate(-nl), saturate((0.2 - ml) / 1.2) * 0.7, bl);
  let Tt = tr * U.tint.w * T.T.w;
  var o: HLit;
  o.d = E * (alb * rr + Tt * rt);
  let ph = vk_cvPhase(v);
  if (ph > 0.0) { o.d += frame.sunColor * vk_cvThru(Tt) * (ph * osh * vk_cvHeroT(heroRel, v, sv, soft, vb)); }
  o.d += E * min(ggxSpecular(n, v, L, rough, vec3f(0.035)), vec3f(2.0)) * spec * T.look.w;
  let af = vk_cvDeep(skyK(vf), 1.000); let ab = vk_cvDeep(skyK(vb), 1.000);
  let w = alb + Tt;
  let fa = amb.rgb * mix(1.0, amb.w, m.y * 0.5); let ba = amb.rgb * mix(1.0, amb.w, -m.y * 0.5);
  o.i = alb * fa * vk_cvAmb(af, w) + Tt * ba * vk_cvAmb(ab, w);
  o.i += vk_cvMS(w, ms * (0.35 + 0.65 * soft) * mix(0.25, 1.0, osh) * 0.35);
  o.i += fa * envBRDF(vec3f(0.035), rough, max(dot(n, v), 0.05)) * af * af * spec * T.look.w;
  return o;
}
fn finish(o: HLit, p: vec3f) -> vec4f {
  let air = airLight(p); let c = (o.d + o.i) * air.transmittance + air.inscatter;
  return vec4f(c, lum(o.d * air.transmittance) / max(lum(c), 1e-5));
}
`;

export const PREP =
  COMMON +
  BIND +
  FRAME +
  /* wgsl */ `
struct CF { m0: vec4f, m1: vec4f, amb: vec4f, avg: vec4f };
@in rw cf: array<CF>;
@in ro sunv: array<u32>;
@in ro jobs: array<vec4u>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u, @builtin(workgroup_id) wg: vec3u) {
  let J = jobs[wg.y]; if (id.x >= J.y) { return; }
  let ci = J.x + id.x; let C = chunks[ci]; let T = trees[C.k.y >> 24u];
  let k = unpack4x8unorm(C.k.z); let li = (C.k.y >> 8u) & 0xffffu;
  let reach = k.x * T.shp.w;
  var o: CF;
  let p = toW(T, C.c.xyz);
  var mv: array<vec3f, 2>; var gs = 0.0;
  if (J.w == 0u) {
    for (var j = 0; j < 2; j++) { mv[j] = sway(T, li, C.c.xyz, reach, k.y + 0.01, select(U.eye.w, U.leye.w, j == 1)); }
    gs = gust(p.xz, U.eye.w);
  }
  o.m0 = vec4f(mv[0], otherShadow(T, p));
  o.m1 = vec4f(mv[1], gs);
  let od = unoct(unpack4x8unorm(C.k.w).xy);
  let CV = vk_cvFetch(p);
  let nn = normalize(od + vec3f(0, 0.5, 0));
  let q = toW(T, T.ctr.xyz) + normalize(vec3f(od.x, abs(od.y) + 0.3, od.z)) * T.ctr.w * T.org.w;
  o.amb = vec4f(vk_cvLight(CV, q, nn), clamp(lum(vk_cvBal(1.0)) / max(lum(vk_cvBal(nn.y)), 1e-3), 0.5, 2.0));
  if (J.w == 1u) {
    var s = vec3f(0); let n = C.k.y & 255u;
    for (var i = 0u; i < n; i += 4u) { let v = unpack4x8unorm(sunv[C.k.x + i]); s += vec3f(v.x + v.y, v.z, 1.0); }
    o.avg = vec4f(s.x * 0.5 / s.z, s.y / s.z, 0, 0);
  }
  o.avg.z = CV.ms + 0.08;
  cf[ci] = o;
}`;

const CFB = /* wgsl */ `
struct CF { m0: vec4f, m1: vec4f, amb: vec4f, avg: vec4f };
@in ro cf: array<CF>;
@in ro sunv: array<u32>;
`;

const LEAFV = /* wgsl */ `
struct LV { p: vec3f, n: vec3f, s: vec3f, d: vec3f, fl: f32 };
fn leafFrame(T: Tree, L: Leaf, g: f32, t: f32, li: u32) -> LV {
  var o: LV; o.d = L.d; o.n = L.n; o.s = L.s; o.fl = 0.0;
  let h = hu(li * 3u + 1u);
  let gate = saturate((wn(t * 0.7 + h * 80.0, li) * 1.3 + g * 1.6 - 0.9) * 2.0) * step(0.4, fract(h * 7.31));
  if (gate > 0.0 && U.k.x > 0.0) {
    let w = 6.2832 * T.wind2.x * (0.7 + 0.6 * h) * t + h * 100.0 + 2.0 * sin(t * 1.7 + h * 30.0);
    let a = sin(w) * gate * T.wind.w * min(U.k.x, 1.5);
    o.fl = a;
    let tw = a * 0.7;
    o.n = normalize(L.n * cos(tw) + L.s * sin(tw)); o.s = cross(L.d, o.n);
    o.d = normalize(L.d + o.n * a * 0.18); o.n = cross(o.s, o.d);
  }
  return o;
}
`;

const DBG = /* wgsl */ `
fn dbg(sv: f32, vf: f32, soft: f32, n: vec3f) -> vec3f {
  let m = u32(U.k2.x); var c = vec3f(sv);
  if (m == 2u) { c = vec3f(vf); } if (m == 3u) { c = vec3f(soft); } if (m == 4u) { c = n * 0.5 + 0.5; }
  return c * 0.5;
}`;

export const LEAF =
  COMMON +
  BIND +
  FRAME +
  LIGHT +
  DBG +
  CFB +
  LEAFV +
  /* wgsl */ `
@in arr leafTex;
struct MO {
  @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) p: vec3f, @location(2) @interpolate(flat) mv: vec3f, @location(3) uv: vec3f
};
@vertex fn vs(@builtin(vertex_index) vid: u32, @builtin(instance_index) ii: u32) -> MO {
  var o: MO; o.pos = vec4f(2, 2, 0, 1);
  let mode = vid >> 12u; let vi = vid & 4095u;
  let C = chunks[ii]; let T = trees[C.k.y >> 24u]; let F = cf[ii];
  let ck = unpack4x8unorm(C.k.z); let e = unpack4x8unorm(C.k.w); let od = unoct(e.xy);
  let Ld = frame.sunDir;
  var lit: HLit; var p: vec3f; var wc: vec3f; var dg = vec3f(0);
  {
    let fine = mode == 4u; let far = mode == 2u || fine; let stp = select(8u, 2u, fine);
    let nv = select(6u, 12u, mode == 0u);
    let k = select(vi / nv, (vi / nv) * stp + (ii & (stp - 1u)) % max(C.k.y & 255u, 1u), far);
    if (k >= (C.k.y & 255u)) { return o; }
    let li = C.k.x + k; let L = getLeaf(leaves[li], T);
    var V: LV; V.d = L.d; V.n = L.n; V.s = L.s; V.fl = 0.0;
    if (!far) { V = leafFrame(T, L, F.m1.w, U.eye.w, li); }
    var c = kite(vi, T.Y.w); var sc = sqrt(T.shp.x / select(0.56, 0.62, T.Y.w > 0.5));
    o.uv = vec3f(0, 0, -1);
    if (mode == 1u) { c = corner(vi); sc = 1.0; o.uv = vec3f(c.x * 0.5 + 0.5, c.y, T.Rb.w + f32(L.shape)); }
    if (mode == 3u) {
      let q = corner(vi); let cc = vec2f(q.x, q.y * 2.0 - 1.0);
      let w = (cc.x - cc.y) * 0.5; let a = (cc.x + cc.y) * 0.5;
      c = vec2f(w, 0.5 + a * 0.5 + (1.0 - abs(a)) * select(-0.12, 0.1, T.Y.w > 0.5)); sc = T.shp.x / 0.5;
    }
    let ctr = L.p + V.d * L.len * 0.5;
    wc = toW(T, ctr);
    let v = normalize(frame.camPos - wc);
    if (far) {
      let q = corner(vi); let cc = vec2f(q.x, q.y * 2.0 - 1.0); c = vec2f(0, 0.5);
      let rt = normalize(cross(vec3f(0, 1, 0.001), v)); let up = cross(v, rt);
      let an = L.h * 6.2832; let ax = rt * cos(an) + up * sin(an); let ay = cross(v, ax);
      let mpp = distance(frame.camPos, wc) * frame.pixelAngle;
      let rad = max(sqrt(L.len * L.wid * T.shp.x * f32(stp) * 0.5 / 2.0) * T.org.w * T.k4.y * U.k.w * U.k3.x * select(1.0, 1.05, fine), mpp * 0.6);
      p = wc + (ax * (cc.x - cc.y) + ay * (cc.x + cc.y) * 0.8) * 0.75 * rad + F.m0.xyz;
    } else {
      let l = ctr + (V.d * (c.y - 0.5) * L.len + V.s * c.x * L.wid * 0.5 * sc) * U.k.w * T.k4.y;
      p = toW(T, l) + F.m0.xyz;
    }
    let front = far || dot(V.n, normalize(U.leye.xyz - wc)) > 0.0;
    var n = select(-V.n, V.n, front);
    var alb = leafAlb(T, L.tone, L.h);
    if (far) {
      n = normalize(mix(n, od, select(0.65, 0.4, fine)));
      alb = leafAlb(T, mix(L.tone, ck.w, 0.7), select(0.5, L.h, fine));
    }
    if (!front) { alb = T.Rb.rgb * (alb / T.R.rgb); }
    alb *= U.tint.rgb;
    let tr = pow(T.T.rgb, vec3f(0.88 + 0.3 * fract(L.h * 7.7))) * U.tint.rgb;
    let s = unpack4x8unorm(sunv[li]);
    var sv = mix(s.x, s.y, smoothstep(0.2, 0.8, c.y));
    var vf = select(L.sky.y, L.sky.x, front); var vb = select(L.sky.x, L.sky.y, front);
    var soft = s.z;
    if (far) {
      sv = saturate(max(mix(sv, F.avg.x, select(0.75, 0.35, fine)) * U.k3.y, F.avg.y * 0.4));
      vf = mix(vf, ck.z, 0.7) * 1.2 + 0.08; vb = mix(vb, ck.z, 0.7) * 1.2 + 0.08; soft = max(soft, F.avg.y);
    }
    let m = normalize(mix(n, od, 0.35 + 0.4 * T.k4.x));
    heroRel = (ctr - T.ctr.xyz) / max(T.ext.xyz * 0.5, vec3f(0.5));
    lit = shadeLeaf(T, alb, tr, n, m, v, sv, soft, vf, vb, F.amb, F.avg.z, F.m0.w, max(T.R.w, 0.6) + select(0.15, 0.0, front), select(0.6, 0.15, far));
    lit.d *= mix(1.0, 0.45 + 0.85 * smoothstep(-0.7, 0.8, dot(od, Ld)), T.k4.x);
    if (far) {
      let gn = mix(0.9, 0.7, smoothstep(0.4, 0.9, v.y)) * U.k3.z;
      let rel = normalize((C.c.xyz - T.ctr.xyz) / max(T.ext.xyz * 0.5, vec3f(0.5)) + vec3f(0, 0.25, 0));
      lit.d *= gn * vk_cvForm(saturate(dot(rel, Ld) * 0.8 + 0.45), 1.0);
      lit.i *= gn * mix(0.7, 1.15, saturate(rel.y * 0.5 + 0.5));
    }
    dg = dbg(sv, vf, soft, n);
  }
  o.c = finish(lit, wc);
  if (U.k2.x > 0.5) { o.c = vec4f(dg, 0.0); }
  o.pos = treeClip(p); o.p = p; o.mv = F.m1.xyz - F.m0.xyz;
  return o;
}
@fragment fn fs(i: MO) -> SurfaceOut {
  let a = textureSample(leafTex, sLinear, i.uv.xy, i32(max(i.uv.z, 0.0) + 0.5));
  var k = 1.0;
  if (i.uv.z > -0.5) {
    if (a.a < 0.5) { discard; }
    let tl = a.gb * 2.0 - 1.0;
    k = clamp(0.95 + 1.5 * tl.x + 1.1 * tl.y + (a.r - 0.62) * 1.2, 0.45, 1.6);
  }
  return makeOutputLit(i.c.rgb * k, 1.0, i.p, i.p + i.mv, 0.0, i.c.a);
}`;

export const NEAR =
  COMMON +
  BIND +
  FRAME +
  LIGHT +
  DBG +
  CFB +
  LEAFV +
  SHADOW +
  /* wgsl */ `
@in arr leafTex;
struct NO {
  @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) p: vec3f, @location(2) n: vec3f, @location(3) s: vec3f, @location(4) l: vec3f,
  @location(5) @interpolate(flat) id: vec4u, @location(6) @interpolate(flat) alb: vec4f, @location(7) @interpolate(flat) tr: vec4f, @location(8) @interpolate(flat) sky: vec4f, @location(9) @interpolate(flat) mv: vec3f
  };
const SEG = 3u; const NV = 36u;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> NO {
  var o: NO; o.pos = vec4f(2, 2, 0, 1);
  let C = chunks[ii]; let k = vi / NV; if (k >= (C.k.y & 255u)) { return o; }
  let ti = C.k.y >> 24u; let T = trees[ti]; let li = C.k.x + k; let L = getLeaf(leaves[li], T); let F = cf[ii];
  let V = leafFrame(T, L, F.m1.w, U.eye.w, li);
  let q = (vi % NV) / 6u; let c = corner(vi);
  let along = (f32(q / 2u) + c.y) / f32(SEG);
  let across = f32(q % 2u) - 1.0 + c.x * 0.5 + 0.5;
  let h2 = hu(li + 77u); let h3 = hu(li + 991u);
  let curl = T.shp.y * (0.4 + 1.3 * h2); let fold = T.shp.z * (0.4 + 1.3 * h3);
  let len = L.len * U.k.w; let hw = L.wid * 0.5 * U.k.w;
  let bend = curl * along * along * len;
  let tw = (h3 - 0.5) * 0.5 * along;
  let sd = normalize(V.s + V.n * tw); let nn = cross(sd, V.d);
  let l = L.p + V.d * along * len + nn * bend + sd * across * hw + nn * abs(across) * hw * fold;
  let p = toW(T, l) + F.m0.xyz;
  o.pos = toClip(p); o.p = p; o.l = l; o.mv = F.m1.xyz - F.m0.xyz;
  o.n = normalize(nn - V.d * curl * 2.0 * along - sd * across * fold * 1.5); o.s = sd;
  o.uv = vec2f(across * 0.5 + 0.5, along);
  o.id = vec4u(ti, ii, u32(T.Rb.w) + L.shape, li);
  let s = unpack4x8unorm(sunv[li]);
  o.alb = vec4f(leafAlb(T, L.tone, L.h), s.z);
  o.tr = vec4f(pow(T.T.rgb, vec3f(0.88 + 0.3 * fract(L.h * 7.7))) * U.tint.rgb, L.occ);
  o.sky = vec4f(L.sky, L.len);
  return o;
}
@fragment fn fs(i: NO) -> SurfaceOut {
  let tx = textureSample(leafTex, sLinear, i.uv, i32(i.id.z));
  if (tx.a < 0.5) { discard; }
  let T = trees[i.id.x]; let F = cf[i.id.y]; let C = chunks[i.id.y];
  let v = normalize(frame.camPos - i.p);
  var n = normalize(i.n); let s = normalize(i.s); let d = cross(n, s);
  let front = dot(n, v) > 0.0;
  let tn = tx.gb * 2.0 - 1.0;
  let dmg = 1.0 - smoothstep(0.2, 0.27, tx.r);
  let tone = saturate((tx.r - 0.25) / 0.75);
  let vein = smoothstep(0.62, 0.8, tone);
  var alb = i.alb.rgb; var rough = T.R.w + (hu(i.id.w + 77u) - 0.5) * 0.2;
  if (!front) { alb = T.Rb.rgb * (alb / T.R.rgb); rough = min(rough + 0.18, 1.0); }
  alb *= (0.72 + 0.62 * tone) * U.tint.rgb;
  alb = mix(alb, vec3f(0.16, 0.09, 0.035), dmg * 0.8);
  let tr = i.tr.rgb * (1.15 - 0.5 * vein) * (1.0 - 0.8 * dmg) * (1.2 - 0.4 * tone);
  rough = clamp(rough + vein * 0.15 + dmg * 0.3, 0.3, 1.0);
  var pn = normalize(n + (s * tn.x + d * tn.y) * 0.9);
  if (!front) { pn = -pn; n = -n; }
  let bias = max(T.tile.w * 2.5, 0.01) + i.sky.w * 0.25;
  let sv = sunTap(T, i.l, bias) * i.tr.w;
  let od = unoct(unpack4x8unorm(C.k.w).xy);
  let vf = select(i.sky.y, i.sky.x, front); let vb = select(i.sky.x, i.sky.y, front);
  heroRel = (i.l - T.ctr.xyz) / max(T.ext.xyz * 0.5, vec3f(0.5));
  let lit = shadeLeaf(T, alb, tr, pn, normalize(mix(pn, od, 0.25)), v, sv, i.alb.w, vf, vb, F.amb, F.avg.z, F.m0.w, rough, 1.0);
  var c = finish(lit, i.p);
  if (U.k2.x > 0.5) { c = vec4f(dbg(sv, vf, i.alb.w, pn), 0.0); }
  return makeOutputLit(c.rgb, 1.0, i.p, i.p + i.mv, 0.0, c.a);
}`;

export const WOOD =
  COMMON +
  FRAME +
  LIGHT +
  SHADOW +
  /* wgsl */ `
@in ro trees: array<Tree>; @in ro wood: array<Wood>; @in ro wtree: array<u32>;
@in arr barkTex;
struct WO {
  @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) l: vec3f, @location(3) uv: vec4f, @location(4) @interpolate(flat) id: vec2u, @location(5) @interpolate(flat) mv: vec3f, @location(6) @interpolate(flat) c: vec4f
};
fn woodCol(T: Tree, r: f32) -> vec3f {
  var b = vec3f(0.5, 0.48, 0.44);
  if (T.Y.w > 2.5 && T.Y.w < 3.5) { b = vec3f(0.3, 0.15, 0.09); } else if (T.Y.w > 1.5) { b = vec3f(0.18, 0.16, 0.13); } else if (T.Y.w > 0.5) { b = vec3f(0.094, 0.08, 0.066); }
  return mix(T.twig.rgb, b, smoothstep(T.look2.w * 0.6, T.look2.w * 1.4, r));
}
@vertex fn vs(@builtin(vertex_index) vid: u32, @builtin(instance_index) ii: u32) -> WO {
  var o: WO;
  let tube = vid < 0x1000000u; let vi = vid & 0xffffffu;
  let w = ii + vi / select(6u, 48u, tube); let W = wood[w]; let ti = wtree[w]; let T = trees[ti];
  let b = vec3f(W.bx, W.by, W.bz); let c = corner(vi);
  let ra = f32(W.k & 4095u) * 0.0002; let rb = f32((W.k >> 12u) & 4095u) * 0.0002; let sky = f32(W.k >> 24u) / 255.0;
  let li = W.m & 0xffffu; let reach = mix(f32((W.m >> 16u) & 255u), f32(W.m >> 24u), c.y) / 255.0 * T.shp.w;
  let ax = normalize(b - W.a + vec3f(0, 1e-6, 0)); let l = mix(W.a, b, c.y); let r = mix(ra, rb, c.y);
  var mv: array<vec3f, 2>;
  for (var j = 0; j < 2; j++) { mv[j] = sway(T, li, l, reach, 0.0, select(U.eye.w, U.leye.w, j == 1)); }
  let m0 = mv[0];
  let wp = toW(T, l);
  o.mv = mv[1] - m0; o.id = vec2u(ti, select(0u, 1u, tube));
  let osh = otherShadow(T, wp);
  if (tube) {
    let q = (vi % 48u) / 6u; let u = (f32(q) + c.x * 0.5 + 0.5) / 8.0;
    let s0 = normalize(cross(ax, vec3f(0.31, 0.1, 0.95))); let s1 = cross(ax, s0);
    let an = u * 6.2832; let n = s0 * cos(an) + s1 * sin(an);
    o.l = l + n * r; o.n = n; o.p = toW(T, o.l) + m0;
    let around = max(1.0, round(6.2832 * ra / T.bark.x));
    o.uv = vec4f(u * around, dot(l, ax) / T.bark.y, sky, r);
    o.c = vec4f(vk_cvLight(vk_cvOpen(), wp, n) * max(skyK(sky), 0.12), osh);
  } else {
    let v = normalize(frame.camPos - wp); let sd = normalize(cross(ax, v) + vec3f(1e-5));
    let mpp = distance(frame.camPos, wp) * frame.pixelAngle;
    let rw = r * T.org.w; let hw = max(rw, mpp * 0.6);
    o.l = l; o.n = v; o.p = wp + m0 + sd * c.x * hw;
    let sv = sunTap(T, (W.a + b) * 0.5, 0.03 + r * 2.0) * osh;
    let alb = woodCol(T, r);
    var lit: HLit; lit.d = frame.sunColor * sv * alb * (0.25 + 0.45 * saturate(dot(v, frame.sunDir) * 0.5 + 0.5));
    lit.i = alb * vk_cvLight(vk_cvOpen(), wp, normalize(v + vec3f(0, 0.6, 0))) * skyK(sky);
    o.c = finish(lit, wp); o.uv = vec4f(c.x, c.y, saturate(rw / hw), hu(w));
  }
  o.pos = treeClip(o.p);
  return o;
}
@fragment fn fs(i: WO) -> SurfaceOut {
  let T = trees[i.id.x];
  let layer = i32(T.look2.z) * 2;
  var A = textureSample(barkTex, sAniso, i.uv.xy, layer); let N = textureSample(barkTex, sAniso, i.uv.xy, layer + 1);
  let A2 = textureSample(barkTex, sAniso, i.uv.xy * vec2f(1, 2), i32(T.bark.z) * 2);
  let dpx = dpdx(i.p); let dpy = dpdy(i.p); let dux = dpdx(i.uv.xy); let duy = dpdy(i.uv.xy);
  var c = i.c;
  if (i.id.y == 1u) {
    let low = 1.0 - smoothstep(T.bark.w * 0.5, T.bark.w * 1.5 + 0.01, i.l.y + (N.a - 0.5) * 0.4);
    A = mix(A, A2, low);
    var alb = A.rgb * A.rgb;
    if (T.Y.w < 0.5) { alb *= 0.8; }
    let thin = 1.0 - smoothstep(T.look2.w * 0.6, T.look2.w * 1.4, i.uv.w + (N.a - 0.5) * T.look2.w * 0.5);
    alb = mix(alb, T.twig.rgb * (0.6 + 0.8 * N.a), thin);
    let ng = normalize(i.n);
    let r1 = cross(dpy, ng); let r2 = cross(ng, dpx);
    let Tt = r1 * dux.x + r2 * duy.x; let Bt = r1 * dux.y + r2 * duy.y;
    let im = inverseSqrt(max(max(dot(Tt, Tt), dot(Bt, Bt)), 1e-20));
    let t2 = N.xy * 2.0 - 1.0; let n = normalize(ng + (Tt * t2.x + Bt * t2.y) * im);
    let L = frame.sunDir; let v = normalize(frame.camPos - i.p);
    let sv = sunTap(T, i.l + ng * 0.01, 0.02 + T.tile.w * 3.0) * i.c.w;
    var lit: HLit;
    lit.d = frame.sunColor * sv * (alb * saturate(dot(n, L)) * saturate(dot(ng, L) * 3.0 + 0.2) + ggxSpecular(n, v, L, max(N.z, 0.45), vec3f(0.03)) * A.a);
    lit.i = alb * i.c.rgb * A.a;
    c = finish(lit, i.p);
  } else if (i.uv.z < 1.0 && fract(frameNoise(i.pos.xy) + i.uv.w) > i.uv.z) { discard; }
  return makeOutputLit(c.rgb, 1.0, i.p, i.p + i.mv, 0.0, c.a);
}`;

export const CAST =
  COMMON +
  BIND +
  /* wgsl */ `
@in ro wood: array<Wood>; @in ro wtree: array<u32>;
@vertex fn vs(@builtin(vertex_index) vid: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let mode = vid >> 24u; let vi = vid & 0xffffffu;
  let Ld = frame.sunDir; let c = corner(vi);
  if (mode == 2u) {
    let w = ii + vi / 6u; let W = wood[w]; let T = trees[wtree[w]]; let b = vec3f(W.bx, W.by, W.bz);
    let sd = normalize(cross(b - W.a, Ld) + vec3f(1e-5));
    let r = max(f32(select(W.k & 4095u, (W.k >> 12u) & 4095u, c.y > 0.5)) * 0.0002, frame.texelSize * 0.6);
    return toClip(toW(T, mix(W.a, b, c.y) + sd * c.x * r));
  }
  let C = chunks[ii]; let T = trees[C.k.y >> 24u];
  let cc = vec2f(c.x, c.y * 2.0 - 1.0);
  if (mode == 1u) {
    let rt = normalize(cross(vec3f(0, 1, 0.001), Ld)); let up = cross(Ld, rt);
    let e = unpack4x8unorm(C.k.w);
    let rad = max(C.c.w * T.org.w * sqrt(max(e.z, 0.3)) * 1.6, frame.texelSize * 1.2);
    return toClip(toW(T, C.c.xyz) + (rt * (cc.x - cc.y) + up * (cc.x + cc.y)) * 0.8 * rad);
  }
  let k = vi / 6u; if (k >= (C.k.y & 255u)) { return vec4f(2, 2, 0, 1); }
  let L = getLeaf(leaves[C.k.x + k], T);
  let g = 1.25 * sqrt(T.shp.x) * T.k4.y;
  let ctr = L.p + L.d * L.len * 0.5;
  return toClip(toW(T, ctr + (L.d * cc.y * L.len * 0.5 + L.s * cc.x * L.wid * 0.5) * g));
}`;

export const MIPS = /* wgsl */ `
@in arr src; @in outa dst: rgba8unorm; @in uniform K: vec4f;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = textureDimensions(dst); if (id.x >= d.x || id.y >= d.y) { return; }
  let p = vec2i(id.xy) * 2; var a = vec4f(0); var ws = 0.0; var al = 0.0;
  for (var k = 0; k < 4; k++) {
    let s = textureLoad(src, p + vec2i(k & 1, k >> 1), i32(id.z), 0); let w = mix(1.0, s.a + 0.02, K.y); a += s * w;
    ws += w; al += s.a * 0.25;
  }
  a /= ws;
  if (K.y > 0.5) { a.a = saturate(al * select(K.x, K.z, id.z >= 8u)); }
  textureStore(dst, vec2i(id.xy), i32(id.z), a);
}`;
