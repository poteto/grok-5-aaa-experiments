export const NLIVE = 4,
  NCAPS = 12,
  NPROBE = 4,
  NEXTRA = 8,
  NMAP = 8,
  NZONE = 8,
  NADD = 6,
  NGRP = 8;

const COMMON = /* wgsl */ `
const PI = 3.14159265;
struct Light { p: vec4f, I: vec4f, d: vec4f, x: vec4f, ax: vec4f }; //
struct U {
  vp: mat4x4f, eye: vec4f, res: vec4f, //
  k0: vec4f, //
  k1: vec4f, //
  k2: vec4f, //
  k3: vec4f, //
  k4: vec4f, //
  k5: vec4f, //
  k6: vec4f, //
  k7: vec4f, //
  sh: mat4x4f,
  L: array<Light, ${NLIVE}>,
  X: array<Light, ${NEXTRA}>,
  pr: array<vec4f, ${NPROBE * 3}>, //
  caps: array<vec4f, ${NCAPS * 2}>,
  k8: vec4f, //
  k9: vec4f, //
  k10: vec4f, //
  spare: array<vec4f, 2>,
  k11: vec4f, //
  k12: vec4f, //
  k13: vec4f, //
  k14: vec4f, //
  k15: vec4f, //
  k16: vec4f, //
  maps: array<vec4f, ${NMAP * 2}>, //
  zone: array<vec4f, ${NZONE * 4}>, //
  grp: array<vec4f, ${NGRP}>,
  ADD: array<Light, ${NADD}>,
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> VB: array<u32>;
const GW = 14u;
fn octD(e: vec2f) -> vec3f { var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
fn vpos(i: u32) -> vec3f { let o = i * GW; return vec3f(bitcast<f32>(VB[o]), bitcast<f32>(VB[o + 1u]), bitcast<f32>(VB[o + 2u])); }
fn sway(p: vec3f, w: f32, seed: f32) -> vec3f {
  if (w <= 0.0) { return p; }
  let t = u.eye.w; let ph = seed * 40.0 + p.x * 1.7 + p.z * 1.3;
  let gust = 0.55 + 0.45 * sin(t * 0.9 + p.z * 0.4) * sin(t * 0.37 + 1.3);
  let a = sin(t * 2.3 + ph) * 0.6 + sin(t * 3.9 + ph * 1.7 + p.y * 3.0) * 0.3 + sin(t * 6.1 + p.y * 7.0 + ph) * 0.12;
  let b = sin(t * 1.9 + ph * 0.7 + 2.0) * 0.5 + sin(t * 4.7 + ph) * 0.2;
  let amp = u.k1.x * w * w * (0.5 + gust);
  return p + (u.k5.xyz * (a + 0.6 * gust) + vec3f(-u.k5.z, 0.15, u.k5.x) * b) * amp;
}
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
`;

export const DEPTH =
  COMMON +
  /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @invariant @builtin(position) vec4f {
  let q = unpack4x8unorm(VB[i * GW + 8u]); return u.vp * vec4f(sway(vpos(i), q.y, q.z), 1.0);
}`;

export const CASTER = /* wgsl */ `
@group(0) @binding(0) var<uniform> SM: mat4x4f;
@group(0) @binding(1) var<storage, read> D: array<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let k = i * 6u; return SM * vec4f(D[k], D[k + 1u], D[k + 2u], 1); }`;

const PROPS = (code) => /* wgsl */ `
@group(1) @binding(12) var tPC: texture_2d_array<f32>;
@group(1) @binding(13) var tPD: texture_2d_array<f32>;
struct PropsIn { mat: u32, uv: vec2f, col: vec3f, a: vec4f, b: vec2f, aux: f32, seed: f32, ao: f32, wp: vec3f, wn: vec3f, v: vec3f, duv: f32, dx: vec2f, dy: vec2f, back: bool };
var<private> g_in: PropsIn;
fn propsTex(l: u32, uv: vec2f) -> vec4f { return textureSampleGrad(tPC, sRep, uv, l, g_in.dx, g_in.dy); }
fn propsData(l: u32, uv: vec2f) -> vec4f { return textureSampleGrad(tPD, sRep, uv, l, g_in.dx, g_in.dy); }
fn propsTexLod(l: u32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(tPC, sRep, uv, l, lod); }
fn propsDataLod(l: u32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(tPD, sRep, uv, l, lod); }
fn propsNew(alb: vec3f, rough: f32) -> Surf { var s: Surf; s.alb = alb; s.f0 = vec3f(0.04); s.rough = rough; s.nts = vec3f(0, 0, 1); s.cav = 1.0; s.coatRough = 0.1; s.alpha = 1.0; return s; }
fn propsSSS(k: f32) { g_sss = clamp(k, 0.0, 1.0); }
var<private> g_base: SurfIn;
var<private> g_wn: vec3f;
fn propsWorldN(n: vec3f) { g_wn = n; } //
fn propsBase() -> Surf { return surfEval(g_base); } //
fn propsPlain(i: PropsIn, layer: f32, metal: f32) -> Surf {
  var s = propsNew(i.col, i.a.x); s.trans = i.a.y; g_sss = i.a.z; s.coat = i.a.w; s.coatRough = max(i.b.x, 0.03); s.sheen = i.b.y;
  if (layer > 0.5) { let l = u32(layer - 0.5); let c = propsTex(l, i.uv); s.alb *= c.rgb; s.alpha = c.a;
    let d = propsData(l, i.uv); let n = d.xy * 2.0 - 1.0; s.nts = normalize(vec3f(n, sqrt(max(1.0 - dot(n, n), 0.05)))); s.rough *= d.z; s.cav = d.w; }
  if (metal > 0.5) { s.f0 = s.alb; s.alb = vec3f(0); s.metal = 1.0; }
  return s;
}
${code || ''}
${/fn\s+propsSurf\s*\(/.test(code || '') ? '' : 'fn propsSurf(i: PropsIn) -> Surf { return propsPlain(i, i.aux, 0.0); }'}
${/fn\s+propsLight\s*\(/.test(code || '') ? '' : 'fn propsLight(s: Surf, n: vec3f, v: vec3f, l: vec3f, E: vec3f) -> vec3f { return vec3f(0); }'}
${/fn\s+propsFinish\s*\(/.test(code || '') ? '' : 'fn propsFinish(c: vec3f, s: Surf, n: vec3f, v: vec3f) -> vec3f { return c; }'}
`;

export const foldable = (code) =>
  !!code &&
  /fn\s+propsSurf\s*\(/.test(code) &&
  !/fn\s+props(Light|Finish)\s*\(|propsSSS|propsBase|g_sss/.test(code) &&
  !/\b(dpdx|dpdy|fwidth|discard|textureSample)\b/.test(code.replace(/\bdpd[xy]\(\s*i\.wp\s*\)/g, ''));
const FOLD = (code) => /* wgsl */ `
@group(1) @binding(12) var tPC: texture_2d_array<f32>;
@group(1) @binding(13) var tPD: texture_2d_array<f32>;
struct PropsIn { mat: u32, uv: vec2f, col: vec3f, a: vec4f, b: vec2f, aux: f32, seed: f32, ao: f32, wp: vec3f, wn: vec3f, v: vec3f, duv: f32, dx: vec2f, dy: vec2f, back: bool };
var<private> g_in: PropsIn;
var<private> g_wn: vec3f; var<private> g_wx: vec3f; var<private> g_wy: vec3f; var<private> g_fa: vec4f; var<private> g_fb: vec2f;
fn propsTex(l: u32, uv: vec2f) -> vec4f { return textureSampleGrad(tPC, sRep, uv, l, g_in.dx, g_in.dy); }
fn propsData(l: u32, uv: vec2f) -> vec4f { return textureSampleGrad(tPD, sRep, uv, l, g_in.dx, g_in.dy); }
fn propsTexLod(l: u32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(tPC, sRep, uv, l, lod); }
fn propsDataLod(l: u32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(tPD, sRep, uv, l, lod); }
fn propsNew(alb: vec3f, rough: f32) -> Surf { var s: Surf; s.alb = alb; s.f0 = vec3f(0.04); s.rough = rough; s.nts = vec3f(0, 0, 1); s.cav = 1.0; s.coatRough = 0.1; s.alpha = 1.0; return s; }
fn propsWorldN(n: vec3f) { g_wn = n; }
${code
  .replace(
    /s\.alb \+= s\.f0 \* s\.metal \* select\(0\.15, 0\.2, onX\);/,
    's.alb += s.f0 * s.metal * select(0.15, 0.12, onX); s.alb = mix(s.alb, vec3f(0.03, 0.026, 0.022) * (1.0 - s.metal), 0.45); s.f0 *= 0.8;',
  )
  .replace(/\bdpdx\(\s*i\.wp\s*\)/g, 'g_wx')
  .replace(/\bdpdy\(\s*i\.wp\s*\)/g, 'g_wy')}
fn surfAll(si: SurfIn) -> Surf {
  if (si.mat < 66u) { return surfEval(si); }
  var q: PropsIn; q.mat = si.mat - 66u; q.uv = si.uv; q.col = si.col; q.a = g_fa; q.b = g_fb; q.aux = si.aux; q.seed = si.seed; q.ao = si.ao; q.wp = si.wp; q.wn = si.wn; q.duv = si.duv; q.dx = g_adx; q.dy = g_ady;
  g_in = q; g_wn = vec3f(0);
  var s = propsSurf(q);
  s.nts = select(si.wn, normalize(g_wn), dot(g_wn, g_wn) > 0.1);
  return s;
}
`;

export const main = (SURF, o = {}) =>
  'diagnostic(off, derivative_uniformity);\n' +
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var tA: texture_2d_array<f32>;
@group(1) @binding(1) var tB: texture_2d_array<f32>;
@group(1) @binding(2) var tM: texture_2d_array<f32>;
@group(1) @binding(3) var tAtlas: texture_2d<f32>;
@group(1) @binding(4) var sRep: sampler;
@group(1) @binding(5) var sClamp: sampler;
@group(1) @binding(6) var tEnv: texture_cube_array<f32>;
@group(1) @binding(7) var tSh: texture_depth_2d;
@group(1) @binding(8) var sCmp: sampler_comparison;
@group(1) @binding(9) var tRefl: texture_2d<f32>;
var<private> g_dx: vec2f; var<private> g_dy: vec2f;
fn texA(l: u32, uv: vec2f) -> vec4f { return textureSampleGrad(tA, sRep, uv, l, g_dx, g_dy); }
fn texB(l: u32, uv: vec2f) -> vec4f { return textureSampleGrad(tB, sRep, uv, l, g_dx, g_dy); }
fn texM(l: u32, uv: vec2f) -> vec4f { return textureSampleGrad(tM, sRep, uv, l, g_dx, g_dy); }
fn texAtlas(uv: vec2f) -> vec4f { return textureSampleGrad(tAtlas, sClamp, uv, g_adx, g_ady); }
var<private> g_adx: vec2f; var<private> g_ady: vec2f;
var<private> g_sss: f32;
@group(1) @binding(10) var tMapA: texture_2d_array<f32>;
@group(1) @binding(11) var tMapB: texture_2d_array<f32>;
` +
  SURF +
  (o.props !== undefined ? PROPS(o.props) : o.fold ? FOLD(o.fold) : '') +
  /* wgsl */ `
struct VO {
  @invariant @builtin(position) pos: vec4f,
  @location(0) w: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) c: vec3f,
  @location(4) m: vec4f, @location(5) q: vec4f, @location(6) irr: vec3f, @location(7) dir: vec3f, @location(8) vis: vec4f,
  @location(9) @interpolate(flat) mi: vec4f, @location(10) ex: vec2f,
};
struct ZM { c: vec3f, live: f32, emit: f32, fill: f32, baked: f32, fire: f32 };
//
fn zones(p: vec3f) -> ZM {
  var z: ZM; z.c = vec3f(1); z.live = 1.0; z.emit = 1.0; z.fill = 0.0; z.baked = 1.0; z.fire = 1.0;
  let n = i32(u.k11.y);
  for (var k = 0; k < n; k++) { let A = u.zone[k * 4]; let B = u.zone[k * 4 + 1]; let C = u.zone[k * 4 + 2]; let D = u.zone[k * 4 + 3];
    let q = abs(p - A.xyz) / B.xyz; let d = select(length(q), max(q.x, max(q.y, q.z)), fract(B.w * 0.5) > 0.25);
    var w = 1.0 - smoothstep(1.0 - A.w, 1.0, d); if (B.w > 1.5) { w = 1.0 - w; }
    z.c *= mix(vec3f(1), C.rgb, w); z.fire *= mix(1.0, C.w, w); z.live *= mix(1.0, D.x, w); z.emit *= mix(1.0, D.y, w); z.fill += D.z * w; z.baked *= mix(1.0, D.w, w); }
  return z;
}
fn rgb9e5(v: u32) -> vec3f { let e = exp2(f32(i32(v >> 27u) - 24)); return vec3f(f32(v & 511u), f32((v >> 9u) & 511u), f32((v >> 18u) & 511u)) * e; }
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  let o = i * GW; var r: VO;
  let q = unpack4x8unorm(VB[o + 8u]);
  r.w = sway(vpos(i), q.y, q.z); r.pos = u.vp * vec4f(r.w, 1.0);
  r.n = octD(unpack2x16snorm(VB[o + 3u]));
  r.uv = vec2f(bitcast<f32>(VB[o + 4u]), bitcast<f32>(VB[o + 5u]));
  let cw = VB[o + 6u]; let c = unpack4x8unorm(cw).rgb; r.c = c * c;
  r.m = unpack4x8unorm(VB[o + 7u]); r.q = q; r.irr = rgb9e5(VB[o + 10u]);
  let dw = unpack4x8unorm(VB[o + 11u]); r.dir = octD(dw.xy * 2.0 - 1.0); r.ex = dw.zw;
  r.vis = unpack4x8unorm(VB[o + 12u]);
  if (u.k11.w > 0.5 && f32(i) < u.k15.z) { let b = u32(u.k15.x) * 65536u + u32(u.k15.y) + i * 2u; let s0 = unpack4x8unorm(VB[b]); let s1 = unpack4x8unorm(VB[b + 1u]);
    var m = vec3f(1);
    for (var k = 0; k < 4; k++) { m += s0[k] * (u.grp[k].rgb - 1.0) + s1[k] * (u.grp[k + 4].rgb - 1.0); }
    r.irr *= max(m, vec3f(0)); }
  r.mi = vec4f(f32(cw >> 24u), bitcast<f32>(VB[o + 9u]), q.z, bitcast<f32>(VB[o + 13u]));
  return r;
}
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn ggx(nh: f32, a: f32) -> f32 { let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
fn visJ(nv: f32, nl: f32, a: f32) -> f32 { let a2 = a * a; let gv = nl * sqrt(nv * nv * (1.0 - a2) + a2); let gl = nv * sqrt(nl * nl * (1.0 - a2) + a2); return 0.5 / max(gv + gl, 1e-5); }
fn fres(f0: vec3f, c: f32) -> vec3f { return f0 + (1.0 - f0) * pow(1.0 - c, 5.0); }
fn envB(f0: vec3f, r: f32, nv: f32) -> vec3f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022); let c1 = vec4f(1.0, 0.0425, 1.04, -0.04); let q = r * c0 + c1;
  let a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y; let ab = vec2f(-1.04, 1.04) * a + q.zw; return f0 * ab.x + ab.y * sat(50.0 * f0.g);
}
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p + u.res.z * 5.588238, vec2f(0.06711056, 0.00583715)))); }

//
fn occVis(w: vec3f, l: vec3f, dl: f32, rad: f32) -> f32 {
  var v = 1.0;
  for (var k = 0; k < ${NCAPS}; k++) { let A = u.caps[k * 2]; if (A.w <= 0.0) { break; } let B = u.caps[k * 2 + 1];
    let ab = B.xyz - A.xyz; let aw = w - A.xyz; let bb = max(dot(ab, ab), 1e-6); let bl = dot(ab, l);
    let den = max(bb - bl * bl, 1e-6);
    var s = clamp((dot(ab, aw) - bl * dot(l, aw)) / den, 0.0, 1.0);
    let t = clamp(dot(A.xyz + ab * s - w, l), 0.0, dl);
    s = clamp(dot(w + l * t - A.xyz, ab) / bb, 0.0, 1.0);
    let d = length(w + l * t - (A.xyz + ab * s));
    let pen = 0.01 + rad * t / max(dl - t, 0.2);
    v = min(v, smoothstep(A.w - pen, A.w + pen, d) + (1.0 - smoothstep(0.0, 0.08, t))); }
  return min(v, 1.0);
}
fn dynVis(w: vec3f, n: vec3f, j: f32) -> f32 {
  let c = u.sh * vec4f(w + n * 0.01, 1.0); let p = c.xyz / c.w; let uv = p.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || p.z > 1.0) { return 1.0; }
  var s = 0.0; let a = j * 6.283;
  for (var k = 0; k < ${o.taps || 6}; k++) { let r = sqrt((f32(k) + 0.5) / ${o.taps || 6}.0) * 0.006; let t = a + f32(k) * 2.4;
    s += textureSampleCompareLevel(tSh, sCmp, uv + vec2f(cos(t), sin(t)) * r, p.z - 0.0015); }
  return s / ${o.taps || 6}.0;
}
fn envAt(w: vec3f, r: vec3f, rough: f32) -> vec3f {
  let n = i32(u.k3.w); if (n == 0) { return vec3f(0.02); }
  //
  var best = 0; var bd = 1e9; var second = 0; var sd = 1e9;
  for (var k = 0; k < ${NPROBE}; k++) { if (k >= n) { break; } let d = distance(w, u.pr[k * 3].xyz) / u.pr[k * 3].w; if (d < bd) { second = best; sd = bd; bd = d; best = k; } else if (d < sd) { sd = d; second = k; } }
  let lod = rough * 6.0;
  let a = probeTap(best, w, r, lod, rough);
  let wgt = sat((sd - bd) * 2.0 + 0.5);
  if (wgt > 0.98 || n == 1) { return a; }
  return mix(probeTap(second, w, r, lod, rough), a, wgt);
}
fn probeTap(k: i32, w: vec3f, r: vec3f, lod: f32, rough: f32) -> vec3f {
  let c = u.pr[k * 3].xyz; let lo = u.pr[k * 3 + 1].xyz; let hi = u.pr[k * 3 + 2].xyz;
  let p = clamp(w, lo + 0.05, hi - 0.05); let inv = 1.0 / select(r, vec3f(1e-4), abs(r) < vec3f(1e-4));
  let t3 = max((hi - p) * inv, (lo - p) * inv); let t = max(min(min(t3.x, t3.y), t3.z), 0.0);
  let d = normalize(mix(p + r * t - c, r * 4.0, rough * 0.7));
  return textureSampleLevel(tEnv, sClamp, d, k, lod).rgb;
}
//
fn ink(c: vec3f, k: f32) -> vec3f {
  let l0 = lum(c); let mx = max(c.r, max(c.g, c.b)); let mn = min(c.r, min(c.g, c.b)); if (mx <= 1e-5) { return c; }
  let ch = (mx - mn) / mx;
  let odd = sat((min(c.r, c.b) - c.g) / mx * 3.0) + sat((min(c.g, c.b) - c.r) / mx * 2.0) * 0.6;
  let f = k * mix(1.0, 0.75, smoothstep(0.5, 1.0, ch)) * (1.0 - 0.5 * sat(odd));
  return max(mix(vec3f(l0), c, f), vec3f(0));
}
struct Acc { d: vec3f, s: vec3f };
var<private> g_props: bool;
fn shade1(acc: ptr<function, Acc>, s: Surf, n: vec3f, v: vec3f, l: vec3f, E: vec3f, a: f32, ca: f32, T: vec3f, nv: f32, wid: f32) {
  let nl = dot(n, l);
  let fc = s.coat * (0.04 + 0.96 * pow(1.0 - nv, 5.0));
  if (s.trans > 0.0) { let back = sat(-nl * 0.8 + 0.2); let fw = pow(sat(dot(v, -l)), 6.0); (*acc).d += s.alb * s.trans / PI * (back * 0.7 + fw * 1.2) * E; }
  if (s.sheen > 0.0) { let w = sat((nl + 0.4) / 1.4); (*acc).d += (s.alb * 0.5 + 0.1) * s.sheen * pow(1.0 - nv, 3.0) * w * E * 0.5; }
${
  o.props !== undefined
    ? `  if (g_props) { (*acc).d += propsLight(s, n, v, l, E); }
  if (g_sss > 0.0) { //
    let w = g_sss * 0.7; let wr = sat((nl + w) / ((1.0 + w) * (1.0 + w * 0.5))); let lam = max(nl, 0.0);
    let hue = s.alb / max(max(s.alb.r, max(s.alb.g, s.alb.b)), 0.03);
    let deep = s.alb * mix(vec3f(1), hue * hue, 0.75);
    (*acc).d += (s.alb * min(lam, wr) + deep * max(wr - lam, 0.0) * 1.3 + mix(s.alb, deep, 0.5) * max(lam - wr, 0.0) * 0.6) / PI * E * (1.0 - fc);
    if (nl <= 0.0) { return; }
  } else`
    : ''
}
  if (nl <= 0.0) { return; }
  (*acc).d += s.alb / PI * nl * E * (1.0 - fc) ${o.props !== undefined ? '* select(1.0, 0.0, g_sss > 0.0)' : ''};
  let h = normalize(v + l); let nh = sat(dot(n, h)); let vh = sat(dot(v, h));
  let aa = min(1.0, a + wid);
  var D = ggx(nh, aa);
  if (s.aniso > 0.01) { let B = cross(n, T); let ab = min(1.0, aa * (1.0 + s.aniso * 1.5)); let at = max(0.02, aa * (1.0 - s.aniso * 0.6));
    let th = dot(T, h) / ab; let bh = dot(B, h) / at; let q = th * th + bh * bh + nh * nh; D = 1.0 / (PI * at * ab * q * q); }
  (*acc).s += D * visJ(nv, nl, aa) * fres(s.f0, vh) * nl * E * (1.0 - fc);
  if (s.coat > 0.01) { let c2 = min(1.0, ca + wid * 0.7); (*acc).s += vec3f(ggx(nh, c2) * visJ(nv, nl, c2) * (0.03 + 0.97 * pow(1.0 - vh, 5.0)) * nl * s.coat) * E; }
}
fn lightAt(L: Light, w: vec3f, r: vec3f, l: ptr<function, vec3f>, ls: ptr<function, vec3f>, dist: ptr<function, f32>) -> vec3f {
  var p = L.p.xyz; var ps = p;
  if (L.ax.w > 0.0) {
    p = L.p.xyz + L.ax.xyz * clamp(dot(w - L.p.xyz, L.ax.xyz), -L.ax.w, L.ax.w);
    //
    let a0 = L.p.xyz - L.ax.xyz * L.ax.w - w; let ld = L.ax.xyz * 2.0 * L.ax.w; let rl = dot(r, ld);
    let t = sat((dot(r, a0) * rl - dot(a0, ld)) / max(dot(ld, ld) - rl * rl, 1e-5)); ps = w + a0 + ld * t;
  }
  let dv = p - w; let d2 = dot(dv, dv); let d = sqrt(d2); *l = dv / d; *dist = d;
  //
  let c2r = (ps - w); let cr = dot(c2r, r) * r - c2r; *ls = normalize(c2r + cr * sat(L.p.w / max(length(cr), 1e-5)));
  var att = 1.0 / (d2 + L.p.w * L.p.w);
  if (L.d.w > -1.5) { att *= smoothstep(L.d.w, L.x.x, dot(-*l, L.d.xyz)); } else if (L.d.w < -2.5) { att *= max(0.0, dot(-*l, L.d.xyz)); }
  if (L.x.y > 0.0) { let x = d2 / (L.x.y * L.x.y); att /= 1.0 + x * x; }
  return L.I.rgb * att;
}

//
fn wetGlint(w: vec3f, r: vec3f, p: vec3f, wd: f32) -> f32 {
  let l = normalize(p - w); let h = normalize(vec3f(r.x, 0.0, r.z) + 1e-5); let side = vec3f(-h.z, 0.0, h.x);
  let e = l - r; let a = dot(e, side) / wd; let b = e.y / (wd * 3.0);
  return exp(-(a * a + b * b));
}
@fragment fn fs(i0: VO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  var i = i0;
  ${
    o.props !== undefined
      ? ''
      : `//
  let nmap = i32(u.k11.x);
  if (nmap > 0 && i.w.y > 0.75 && i.w.y < 0.9 && i.n.y > 0.6) {
    var bw = 0.0; var A = vec4f(0); var Bm = vec4f(0);
    for (var k = 0; k < nmap; k++) {
      let M = u.maps[k * 2]; let S = u.maps[k * 2 + 1]; let d = i.w - M.xyz; if (abs(d.y) > 0.015) { continue; }
      let cs = cos(M.w); let sn = sin(M.w); let q = vec2f(d.x * cs - d.z * sn, d.x * sn + d.z * cs);
      let e = S.xy - abs(q); let w = smoothstep(0.0, 0.05, min(e.x, e.y));
      if (w > bw) {
        bw = w; let uv = q / S.xy * 0.5 + 0.5; A = textureSampleLevel(tMapA, sClamp, uv, k, 0.0);
        Bm = textureSampleLevel(tMapB, sClamp, uv, k, 0.0);
      }
      }
    if (bw > 0.0) { i.irr = mix(i.irr, A.rgb, bw); i.q.x = mix(i.q.x, A.a, bw); i.vis = mix(i.vis, Bm, bw); }
  }
`
  }
  let v = normalize(u.eye.xyz - i.w);
  let dpx = dpdx(i.w); let dpy = dpdy(i.w); let dux = dpdx(i.uv); let duy = dpdy(i.uv);
  var n0 = normalize(i.n);
  let gn = normalize(cross(dpx, dpy) + 1e-12);
  var flipped = false;
  if (dot(n0, v) < 0.0 && dot(n0, gn) * dot(gn, v) < 0.0) { n0 = -n0; flipped = true; }
  let mat = u32(i.mi.x + 0.5);
  //
  let fp = max(length(dpx), length(dpy));
  let mb = u.k8.y;
  g_adx = dux * mb; g_ady = duy * mb;
  let tile = TILE[min(mat, ${o.tiles.length - 1}u)];
  g_dx = dux / tile * mb; g_dy = duy / tile * mb;
  if (CLS[min(mat, ${o.tiles.length - 1}u)] == 4u) { g_dx *= 8.0; g_dy *= 8.0; }
  if (u.k3.z > 0.5) { g_dx *= 2.0; g_dy *= 2.0; }
  var si: SurfIn; si.mat = mat; si.uv = i.uv; si.col = i.c; let cls = CLS[min(mat, ${o.tiles.length - 1}u)];
  si.wear = i.m.x * u.k6.x; si.grime = i.m.y * u.k6.y * select(1.0, u.k9.z, cls == 4u || cls == 1u || cls == 5u || cls == 6u); si.soot = i.m.z * u.k6.z; si.wet = i.m.w * u.k6.w; si.ao = i.q.x; si.aux = i.mi.y; si.seed = i.mi.z; si.wp = i.w; si.wn = n0; si.duv = fp;
  //
  var wetM = -1.0;
  var wetN = vec4f(0.5);
  if (mat == 15u && i.mi.y > 1.5) { wetM = i.m.w; si.aux = 0.0; si.wet = 0.1;
    if (u.k10.z > 0.0) {
      let gx = dpx.xz; let gy = dpy.xz;
      let M1 = textureSampleGrad(tM, sRep, i.w.xz / 1.3 + 0.31, 3, gx / 1.3, gy / 1.3);
      wetN = textureSampleGrad(tM, sRep, i.w.zx / 0.45 + 0.7, 3, gx.yx / 0.45, gy.yx / 0.45);
      let tear = ((M1.x - 0.5) * 0.35 + (wetN.y - 0.5) * 0.3) * smoothstep(0.2, 0.6, wetM);
      si.wet = clamp(wetM * 0.9 + tear + 0.06 * smoothstep(0.2, 0.5, wetM) + 0.12 * (min(u.k10.z, 2.0) - 1.0) * smoothstep(0.2, 0.5, wetM), 0.08, 1.0) * u.k6.w; } }
  ${
    o.props !== undefined
      ? `
var s: Surf;
if (mat >= 64u) {
  g_props = true;
  g_in = PropsIn(select(0u, mat - 66u, mat >= 66u), i.uv, i.c, i.m, i.ex, i.mi.y, i.mi.z, i.q.x, i.w, n0, v, fp, dux * mb, duy * mb, flipped);
  g_base = si;
  if (mat >= 66u && i.mi.y > 99999.0) {
    let bm = u32(i.mi.y - 100000.0 + 0.5); g_in.aux = f32(bm); g_base.mat = bm; g_base.aux = i.mi.w;
    let bt = TILE[min(bm, ${o.tiles.length - 1}u)]; g_dx = dux / bt * mb; g_dy = duy / bt * mb;
  }
  if (mat >= 66u) { s = propsSurf(g_in); } else { s = propsPlain(g_in, i.mi.y, select(0.0, 1.0, mat == 65u)); } }
else { s = surfEval(si); }
`
      : o.fold
        ? 'g_wx = dpx; g_wy = dpy; g_fa = i.m; g_fb = i.ex;\n  var s = surfAll(si);'
        : 'var s = surfEval(si);'
  }
  ${o.cut ? 'if (s.alpha < 0.5) { discard; }' : ''}
  let pool = select(0.0, smoothstep(0.14, 0.07, s.coatRough) * s.coat, wetM >= 0.0);
  if (pool > 0.0) { s.nts = normalize(s.nts + vec3f((wetN.zw - 0.5) * 0.07 * pool, 0.0)); s.f0 = mix(s.f0, vec3f(0.04), pool); }
  if (cls == 4u) { //
    let pk = u.k2.w; s.alb = ink(s.alb, pk); s.emit = ink(s.emit, pk); }
  else if (abs(u.k7.w - 1.0) > 0.001 && cls != 0u) { let l0 = lum(s.alb); s.alb = max(mix(vec3f(l0), s.alb, u.k7.w), vec3f(0)); }
  let isGlass = cls == 5u;
  if (isGlass && u.k8.z > 0.0) {
    //
    let keep = mix(1.0, 0.5 + 0.5 * sat(lum(s.alb) / max(lum(i.c), 1e-3)), 0.5);
    s.alb = mix(s.alb, i.c * keep * mix(0.3, 0.7, sat(i.mi.y)), 0.7 * sat(u.k8.z));
    s.coat = max(s.coat, 0.85); s.coatRough = min(s.coatRough, 0.06); s.f0 = max(s.f0, vec3f(0.05)); s.rough = min(s.rough, 0.12);
  }
  if (u.k9.w != 1.0 && cls != 3u && cls != 2u) { s.rough = clamp(s.rough * u.k9.w, 0.04, 1.0); }
  //
  let p2 = cross(dpy, n0); let p1 = cross(n0, dpx);
  var T = p2 * dux.x + p1 * duy.x; var B = p2 * dux.y + p1 * duy.y;
  let im = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-30)); T *= im; B *= im;
  if (dot(T, T) < 1e-6) { T = normalize(cross(n0, vec3f(0.3, 1.0, 0.2))); B = cross(n0, T); }
  var n = normalize((T * s.nts.x + B * s.nts.y) * select(u.k8.x, 1.0, g_props) + n0 * s.nts.z);
  ${o.props !== undefined ? 'if (dot(g_wn, g_wn) > 0.1) { n = normalize(g_wn); }' : o.fold ? 'if (mat >= 66u) { n = normalize(s.nts); }' : ''}
  let nv = max(dot(n, v), 1e-3);
  let dn = fwidth(n0); let kv = min(u.k1.z * dot(dn, dn), 0.18);
  let a = sqrt(min(1.0, pow(max(s.rough, 0.04), 4.0) + kv)); let ca = sqrt(min(1.0, pow(max(s.coatRough, 0.03), 4.0) + kv));
  let ao = pow(max(i.q.x, 0.02), u.k9.y); let cav = s.cav;
  var fao = 1.0;
  let j = ign(i.pos.xy);
  let r = reflect(-v, n);
  var acc: Acc; acc.d = vec3f(0); acc.s = vec3f(0);
  let Z = zones(i.w);
  let near = distance(i.w, u.k2.xyz) < 4.0;
  let Tn = normalize(T - n * dot(T, n) + 1e-6);
  for (var k = 0; k < ${NLIVE}; k++) {
    let L = u.L[k]; if (L.I.w < 0.5) { continue; }
    var vis = i.vis[k];
    if (L.x.w > 0.0) { vis = mix(vis, ao * ao, L.x.w); }
    if (k == 3) { vis = max(vis, u.k13.w * ao); }
    if (k == 3 && u.k10.y > 0.0 && near) {
      //
      let fd = L.p.xyz + vec3f(0.0, 0.5, 0.0) - i.w; let f2 = dot(fd, fd);
      let fr = u.k14.x * u.k14.x;
      let fb = L.I.rgb / (f2 + 1.0) * u.k10.y * Z.fire * (0.55 + 0.45 * dot(n, fd * inverseSqrt(f2))) * (1.0 - smoothstep(6.0 * fr, 16.0 * fr, f2));
      acc.d += s.alb / PI * fb * ao * cav * fao;
    }
    if (vis <= 0.003) { continue; }
    vis *= fao;
    var l: vec3f; var ls: vec3f; var d: f32; var E = lightAt(L, i.w, r, &l, &ls, &d);
    if (k == 3) { E = E / (1.0 + lum(E) / u.k1.w); }
    if (k == 3) { E *= Z.fire; } else { E *= Z.c * Z.live; }
    if (near && u.k3.z < 0.5) {
      if (L.x.z > 0.5) { vis *= dynVis(i.w, n0, j); } else if (L.x.z < -0.5 || k == 3) { vis *= mix(1.0, occVis(i.w, l, d, max(L.p.w, 0.08)), 0.85); }
    }
    let micro = mix(1.0, ao, u.k5.w) * mix(1.0, sat(dot(n, l) / max(sqrt(1.0 - cav), 0.05) + 0.3), 0.7);
    let wid = min(0.25, L.p.w / d * 0.5);
    //
    var t1: Acc; t1.d = vec3f(0); t1.s = vec3f(0);
    shade1(&t1, s, n, v, l, E * vis * micro, a, ca, Tn, nv, wid);
    acc.d += t1.d;
    if (L.ax.w > 0.0 || L.p.w > 0.04) { var t2: Acc; t2.d = vec3f(0); t2.s = vec3f(0); shade1(&t2, s, n, v, ls, E * vis * micro, a, ca, Tn, nv, wid * 0.5); acc.s += t2.s * mix(1.0, 0.6, sat(L.ax.w)); } else { acc.s += t1.s; }
  }
  // lights added at run time, without baked shadows
  let nadd = i32(u.k11.z);
  for (var k = 0; k < nadd; k++) { let L = u.ADD[k];
    var l: vec3f; var ls: vec3f; var d: f32; var E = lightAt(L, i.w, r, &l, &ls, &d) * Z.c * Z.live;
    if (lum(E) < 1e-4) { continue; }
    var vis = mix(1.0, ao * ao, L.x.w) * fao;
    if (L.x.z < -0.5 && near && u.k3.z < 0.5) { vis *= mix(1.0, occVis(i.w, l, d, max(L.p.w, 0.08)), 0.85); }
    shade1(&acc, s, n, v, l, E * vis, a, ca, Tn, nv, min(0.25, L.p.w / d * 0.5)); }
  //
  var irr = i.irr * u.k0.y * fao * u.k12.rgb * Z.c * Z.baked; let dw = i.q.w; let dl = normalize(i.dir + 1e-5);
  irr = max(mix(vec3f(lum(irr)), irr, u.k9.x), vec3f(0));
  if (u.k12.w != 1.0) { let l0 = max(lum(irr), 1e-4); irr *= min(pow(l0 / u.k14.z, u.k12.w - 1.0), 4.0); }
  acc.d += s.alb / PI * (u.k13.rgb * Z.c + vec3f(Z.fill) * Z.c) * ao * ao * cav * fao * (0.75 + 0.25 * n.y);
  let nd0 = max(dot(n0, dl), 0.25);
  let rel = clamp((dot(n, dl) + 0.1) / (nd0 + 0.1), 0.25, 2.0);
  let fc = s.coat * (0.04 + 0.96 * pow(1.0 - nv, 5.0));
  let cavA = cav / (1.0 - s.alb * (1.0 - cav));
  var dif = irr * mix(1.0, rel, max(dw, 0.35)) * cavA * mix(1.0, ao / max(i.q.x, 0.02), 0.6);
  if (flipped && s.trans <= 0.0) { dif *= 0.6; }
  acc.d += s.alb / PI * dif * (1.0 - fc);
  if (dw > 0.05) { var t3: Acc; t3.d = vec3f(0); t3.s = vec3f(0); var s3 = s; s3.alb = vec3f(0); s3.trans = 0.0;
    shade1(&t3, s3, n, v, dl, irr * dw / nd0, max(a, 0.12), max(ca, 0.1), Tn, nv, 0.05); acc.s += t3.s * 0.7 * cav; }
  //
  if (u.k7.x > 0.0 && i.w.y < 0.06 && distance(i.w, u.k2.xyz) > 5.0 && (s.coat > 0.05 || s.rough < 0.4)) {
    for (var k = 0; k < ${NEXTRA}; k++) { let L = u.X[k]; if (L.I.w < 0.5) { break; }
      var l: vec3f; var ls: vec3f; var d: f32; let E = lightAt(L, i.w, r, &l, &ls, &d);
      var t4: Acc; t4.d = vec3f(0); t4.s = vec3f(0); var s4 = s; s4.alb = vec3f(0); s4.trans = 0.0; s4.sheen = 0.0;
      shade1(&t4, s4, n, v, ls, E * ao, a, ca, Tn, nv, min(0.2, L.p.w / d * 0.5)); acc.s += t4.s * u.k7.x; }
  }
  //
  if (u.k8.w > 0.0 && near && u.k3.z < 0.5 && i.w.y > 0.3 && (s.coat > 0.2 || s.rough < 0.35)) {
    for (var k = 0; k < 4; k++) { let L = u.X[k]; if (L.I.w < 0.5) { break; }
      if (dot(n, L.p.xyz - i.w) <= 0.0) { continue; }
      var l: vec3f; var ls: vec3f; var d: f32; let E = lightAt(L, i.w, r, &l, &ls, &d);
      let lit = sat(lum(irr) / max(lum(E) * max(dot(n0, l), 0.2), 1e-4));
      var t5: Acc; t5.d = vec3f(0); t5.s = vec3f(0); var s5 = s; s5.alb = vec3f(0); s5.trans = 0.0; s5.sheen = 0.0;
      shade1(&t5, s5, n, v, ls, E * lit, a, ca, Tn, nv, min(0.08, L.p.w / d * 0.4)); acc.s += t5.s * u.k8.w * cav; }
  }
  // environment
  let so = sat(pow(nv + ao, exp2(-16.0 * s.rough - 1.0)) - 1.0 + ao) * mix(1.0, cav, 0.7) * fao;
  let rr = mix(r, n, a * a * 0.5);
  let ek = u.k0.z * u.k16.rgb * Z.c;
  var env = envAt(i.w, rr, s.rough) * ek;
  var envC = env;
  if (u.k4.w > 0.5 && i.w.y < 0.06 && n0.y > 0.8) {
    let suv = i.pos.xy / u.res.xy + (n.xz - n0.xz) * 0.08;
    let lodR = clamp(select(s.rough, s.coatRough, s.coat > 0.05) * 9.0, 0.0, 5.0);
    let rf = textureSampleLevel(tRefl, sClamp, suv, lodR).rgb; let rf2 = textureSampleLevel(tRefl, sClamp, suv, clamp(s.rough * 9.0, 0.0, 5.0)).rgb;
    env = rf2 * u.k7.y; envC = rf * u.k7.y;
  } else if (s.coat > 0.01) { envC = envAt(i.w, r, s.coatRough) * ek; }
  //
  let eb = envB(s.f0, s.rough, nv);
  let horizon = sat(1.0 + 1.2 * dot(r, n0));
  acc.s += env * eb * so * horizon * horizon * (1.0 - fc);
  if (s.coat > 0.01) { acc.s += envC * envB(vec3f(0.03), s.coatRough, nv) * s.coat * so; }
  if (wetM >= 0.0 && s.coat > 0.05 && u.k10.z > 0.0 && u.k3.z < 0.5) {
    //
    let wk = min(u.k10.z, 1.5) * s.coat * mix(0.3, 1.0, pool) * fao * mix(1.0, ao, 0.5);
    let rw = normalize(vec3f(r.x, abs(r.y), r.z));
    let wd = mix(0.04, 0.022, pool);
    var gl = vec3f(1.0, 0.72, 0.45) * wetGlint(i.w, rw, vec3f(-1.50, 2.2, -7.46), wd) + vec3f(0.7, 0.85, 1.0) * wetGlint(i.w, rw, vec3f(-2.91, 2.2, -7.59), wd)
      + vec3f(1.0, 0.8, 0.6) * wetGlint(i.w, rw, vec3f(-1.40, 2.2, -9.64), wd) + vec3f(0.75, 0.9, 1.0) * wetGlint(i.w, rw, vec3f(-3.04, 2.2, -9.00), wd)
      + vec3f(1.0, 0.75, 0.5) * wetGlint(i.w, rw, vec3f(-2.27, 2.2, -8.61), wd);
    var wc = min(envC, vec3f(1.0)) * (0.04 + 0.3 * pow(1.0 - nv, 3.0)) + gl * 0.08;
    let FL = u.L[3];
    if (FL.I.w > 0.5) { let fd = FL.p.xyz - i.w; let fe = FL.I.rgb / (dot(fd, fd) + 0.6);
      wc += min(fe, vec3f(6.0)) * (0.004 + 0.02 * wetGlint(i.w, rw, FL.p.xyz + vec3f(0.0, 0.6, -1.2), 0.12)) * u.k10.w * (0.3 + 0.7 * i.vis.w); }
    acc.s += wc * wk;
  }
  if (isGlass && u.k8.z > 0.0 && u.k3.z < 0.5) {
    //
    let op = sat(i.mi.y);
    let tint = i.c / max(max(i.c.r, max(i.c.g, i.c.b)), 0.02);
    let deep = mix(tint, tint * tint, 0.8 * op) * mix(1.0, 0.35 + 0.65 * sat(lum(i.c) * 3.0), op);
    let rd = normalize(refract(-v, n, 0.7) + n * vec3f(-1.2, 0.0, -1.2) * 0.8);
    let thru = envAt(i.w, rd, 0.25) * u.k0.z;
    let body = smoothstep(0.15, 0.85, nv);
    let clear = 1.0 - smoothstep(0.75, 0.95, op);
    let back = irr / PI;
    let glow = (thru * 1.0 + back * mix(0.3, 0.12, clear)) * deep * (0.2 + 0.8 * body);
    let amt = mix(0.3, 1.0, clear) * u.k8.z;
    acc.d = mix(acc.d, glow * mix(0.4, 1.0, ao), sat(amt * clear)) + glow * amt * (1.0 - clear) * 0.5;
    acc.d *= mix(0.55, 1.0, body);
    //
    let side = sat(dot(normalize(vec3f(-n.x, 0.0, -n.z) + 1e-4), normalize(vec3f(dl.x, 0.0, dl.z) + 1e-4)));
    acc.d += back * deep * side * body * 0.2 * u.k8.z * (1.0 - clear * 0.5);
    acc.s += envC * (0.03 + 0.35 * pow(1.0 - nv, 4.0)) * so * u.k8.z;
  }
  s.emit *= Z.emit;
  if (u.k15.w != 1.0 && distance(i.w.xz, u.k2.xz) > 2.6) { s.emit *= u.k15.w; }
  //
  var col = (acc.d + min(acc.s, vec3f(40.0))) * u.k0.x + s.emit * u.k0.w;
  ${o.props !== undefined ? 'if (g_props) { col = propsFinish(col, s, n, v); }' : ''}
  let dbg = i32(u.k1.y);
  if (dbg == 1) { col = (s.alb + s.f0 * s.metal) * 0.3; } else if (dbg == 2) { col = vec3f(ao * 0.3); } else if (dbg == 3) { col = (n * 0.5 + 0.5) * 0.3; } else if (dbg == 4) { col = i.m.xyz * 0.3 + i.m.w * 0.2; } else if (dbg == 5) { col = irr / PI * 0.5; } else if (dbg == 6) { col = i.vis.xyz * 0.3; }
  //
  let dist = distance(u.eye.xyz, i.w);
  let hz = 1.0 - exp(-max(dist - u.k3.y, 0.0) * u.k3.x);
  var hc = u.k4.rgb;
  if (u.k14.y > 0.0 && u.L[3].I.w > 0.5) { //
    let rd = -v; let fp3 = u.L[3].p.xyz - u.eye.xyz; let t = clamp(dot(fp3, rd), 0.0, dist); let h = max(length(fp3 - rd * t), 0.25);
    let sc = (atan((dist - t) / h) + atan(t / h)) / h; col += u.L[3].I.rgb * sc * u.k14.y * 0.01; }
  col = mix(col, hc, hz);
  return vec4f(col, 1.0);
}`.replace(
    'struct VO {',
    `var<private> CLS: array<u32, ${o.tiles.length}> = array<u32, ${o.tiles.length}>(${(o.cls || o.tiles.map(() => 1)).map((t) => t + 'u').join(',')});\nvar<private> TILE: array<f32, ${o.tiles.length}> = array<f32, ${o.tiles.length}>(${o.tiles.map((t) => t.toFixed(3)).join(',')});\nstruct VO {`,
  );

export const BLUR = /* wgsl */ `
@group(0) @binding(0) var src: texture_cube<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> P: vec4f;
@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0, 1); }
fn dirOf(f: i32, uv: vec2f) -> vec3f {
  let a = uv * 2.0 - 1.0;
  switch f { case 0: { return vec3f(1, -a.y, -a.x); } case 1: { return vec3f(-1, -a.y, a.x); } case 2: { return vec3f(a.x, 1, a.y); }
    case 3: { return vec3f(a.x, -1, -a.y); } case 4: { return vec3f(a.x, -a.y, 1); } default: { return vec3f(-a.x, -a.y, -1); } }
}
@fragment fn fb(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let d = normalize(dirOf(i32(P.x), fc.xy / P.y));
  let up = select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(d.y) > 0.9); let x = normalize(cross(up, d)); let y = cross(d, x);
  var acc = vec3f(0); var ws = 0.0;
  for (var k = 0; k < 32; k++) { let r = sqrt((f32(k) + 0.5) / 32.0); let a = f32(k) * 2.39996; let w = exp(-2.0 * r * r);
    acc += min(textureSampleLevel(src, smp, d + (x * cos(a) + y * sin(a)) * r * P.z, 0.0).rgb, vec3f(P.w)) * w; ws += w; }
  return vec4f(acc / ws, 1);
}`;

export const DOWN = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
struct Q { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vq(@builtin(vertex_index) i: u32) -> Q { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); var o: Q; o.p = vec4f(p * 2.0 - 1.0, 0, 1); o.uv = vec2f(p.x, 1.0 - p.y); return o; }
@fragment fn fd(q: Q) -> @location(0) vec4f { let e = 1.0 / vec2f(textureDimensions(src));
  //
  var c = textureSampleLevel(src, smp, q.uv, 0.0).rgb * 0.3;
  c += textureSampleLevel(src, smp, q.uv + vec2f(e.x, e.y * 1.5), 0.0).rgb * 0.175; c += textureSampleLevel(src, smp, q.uv + vec2f(-e.x, e.y * 1.5), 0.0).rgb * 0.175;
  c += textureSampleLevel(src, smp, q.uv + vec2f(e.x, -e.y * 1.5), 0.0).rgb * 0.175; c += textureSampleLevel(src, smp, q.uv + vec2f(-e.x, -e.y * 1.5), 0.0).rgb * 0.175;
  return vec4f(min(c, vec3f(30.0)), 1);
}
@fragment fn fm(q: Q) -> @location(0) vec4f { return textureSampleLevel(src, smp, q.uv, 0.0); }`;
