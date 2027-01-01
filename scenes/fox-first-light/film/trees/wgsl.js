import { LOD_WGSL } from '../lod/wgsl.js';
import * as SB_ from './dense/shade.js';
import * as CW_ from './crownwgsl.js';
export const IMP = { NA: 8, NE: 3, W: 192, H: 256, EL: [0, 0.6, 1.2] };

export const GEO = /* wgsl */ `
struct Strand { a: vec4f, b: vec4f, c: vec4u };
struct Arch { c: vec4f, e: vec4f, f: vec4f, g: vec4f };   // c: centre, half width   e: half height, layer, conifer, crown radius   f: crown centre, snow   g: bole top (share of height), bole half width, bole centre x, z
const NA = ${IMP.NA}.0; const NE = ${IMP.NE}.0;
fn impEl(j: f32) -> f32 { return j * 0.6; }
fn impDir(i: f32, j: f32) -> vec3f { let a = i / NA * 6.2831853; let e = impEl(j); return vec3f(cos(a) * cos(e), sin(e), sin(a) * cos(e)); }
fn impRight(i: f32) -> vec3f { let a = i / NA * 6.2831853; return vec3f(sin(a), 0.0, -cos(a)); }
fn impHalf(A: Arch, j: f32) -> vec2f { let e = impEl(j); return vec2f(A.c.w, A.e.x * cos(e) + A.c.w * sin(e)); }
fn tileUV(t: u32, uv: vec2f) -> vec2f { let k = t - 1u; return (vec2f(f32(k % 8u), f32(k / 8u)) + clamp(uv, vec2f(0.004), vec2f(0.996))) / vec2f(8.0, 3.0); }
fn sMode(g: Strand) -> u32 { return (g.c.w >> 24u) & 255u; }
fn sSide(g: Strand, T: vec3f, V: vec3f) -> vec3f {
  let m = sMode(g);
  var S = cross(T, V); let l = length(S);
  S = select(vec3f(1, 0, 0), S / max(l, 1e-5), l > 1e-3);
  if (m >= 2u) {
    let F = unpack4x8snorm(g.c.w).xyz;
    return F;
  }
  return S;
}
fn sUV(g: Strand, q: vec2f) -> vec2f { let m = sMode(g); let u = select(q.y, -q.y, (m & 1u) == 1u); return vec2f(u * 0.5 + 0.5, q.x); }
`;

export const BAKE =
  GEO +
  /* wgsl */ `
@group(0) @binding(0) var<storage, read> strands: array<Strand>;
@group(0) @binding(1) var<uniform> A: Arch;
@group(0) @binding(2) var atlas: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
struct BO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) col: vec4f, @location(2) @interpolate(flat) vis: vec4f, @location(3) @interpolate(flat) k: vec4f, @location(4) cell: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BO {
  let g = strands[vi >> 2u]; let q = vec2f(f32((vi >> 1u) & 1u), f32(vi & 1u) * 2.0 - 1.0);
  let i = f32(ii % ${IMP.NA}u); let j = f32(ii / ${IMP.NA}u);
  let D = impDir(i, j); let Rt = impRight(i); let Up = cross(D, Rt); let hf = impHalf(A, j);
  let tpl = g.c.y & 255u; let gain = f32(g.c.y >> 24u) / 255.0 * 4.0;
  let d = g.b.xyz - g.a.xyz; let T = normalize(d + vec3f(0, 1e-6, 0));
  let S = sSide(g, T, D);
  let texel = 2.0 * hf.x / ${IMP.W}.0;
  var r = mix(g.a.w, g.b.w, q.x); var w = gain;
  let bole = (g.c.z >> 24u) == 255u || (g.c.z >> 24u) == 254u;
  if (tpl == 0u) { let rr = max(r, texel * select(0.7, 1.0, bole)); w = select(min(r / rr * select(1.5, 2.4, A.f.w < 0.0), 1.0), max(r / rr * 1.6, 0.55), bole); r = rr; }
  let P = mix(g.a.xyz, g.b.xyz, q.x) + S * q.y * r - A.c.xyz;
  let n = vec2f(dot(P, Rt), dot(P, Up)) / hf;
  var o: BO; o.cell = n;
  let cell = vec2f(i, j) + vec2f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5);
  o.pos = vec4f(cell.x / NA * 2.0 - 1.0, 1.0 - cell.y / NE * 2.0, 0.5, 1.0);
  o.uv = sUV(g, q);
  let ca = unpack4x8unorm(g.c.x);
  o.col = vec4f(ca.rgb * ca.rgb, ca.a); o.vis = unpack4x8unorm(g.c.z);
  if (A.f.w < 0.0 && !bole) {
    // crown models: bake the shell mask into the sun channels
    let hr = unpack4x8snorm(g.c.w).z; let sh = o.vis.w;
    let m = saturate(smoothstep(0.45, 1.0, sh) * 0.75 + smoothstep(0.55, 1.0, hr) * 0.6);
    o.vis = vec4f(saturate(o.vis.xyz * 1.4) * m, 0.0);
    o.col.a = saturate(mix(0.25, 1.0, sh * 0.6 + hr * 0.4));
    if (tpl == 0u) { o.col = vec4f(o.col.rgb * 0.8, o.col.a); }
  }
  let lod = log2(max(1.0, 256.0 * texel / max(2.0 * g.a.w, 1e-3)));
  o.k = vec4f(f32(tpl), w, max(lod - 0.6, 0.0), select(0.0, 1.0, bole));
  return o;
}
struct BT { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: BO) -> BT {
  if (any(abs(i.cell) > vec2f(0.995))) { discard; }
  var w = 0.0; var col = i.col.rgb;
  let tpl = u32(i.k.x + 0.5);
  if (tpl == 0u) { w = -log(1.0 - min(i.k.y, 0.97)); }
  else {
    let t = textureSampleLevel(atlas, smp, tileUV(tpl, i.uv), i.k.z);
    if (t.a < 0.002) { discard; }
    let inv = 1.0 / t.a;
    w = -log(1.0 - min(t.a, 0.97)) * i.k.y;
    col = mix(col * t.r * inv * 2.0 * mix(0.8, 1.2, t.b * inv), vec3f(0.85, 0.88, 0.92), t.g * inv * A.f.w * A.e.z);
  }
  return BT(vec4f(col * w, w), vec4f(i.vis.xyz, i.col.a) * w);
}
`;

export const RESOLVE = /* wgsl */ `
@group(0) @binding(0) var ta: texture_2d<f32>;
@group(0) @binding(1) var tb: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
struct BT { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(@builtin(position) p: vec4f) -> BT {
  let a = textureLoad(ta, vec2i(p.xy), 0); let b = textureLoad(tb, vec2i(p.xy), 0);
  if (a.w < 1e-4) { return BT(vec4f(0), vec4f(0)); }
  let al0 = 1.0 - exp(-a.w);
  // firm up the body and thin the haze around it
  let al = mix(al0, smoothstep(0.04, 0.8, al0), 0.4);
  return BT(vec4f(a.rgb / a.w * al, al), b / a.w * al);
}
`;

const RIG = {
  on: `fn tRigSun(p: vec3f) -> vec3f { let g = flCrownSun(p) / max(flSunColor(), vec3f(1e-4)); let l = max(dot(g, vec3f(0.2126, 0.7152, 0.0722)), 1e-3); let k = pow(l, 0.7) * mix(0.62, 1.1, smoothstep(100.0, 700.0, length(p.xz))); return g / l * min(k, 1.4); }
fn tCalm(p: vec3f) -> f32 { return 1.0 - 0.5 * flCalm(p); }
fn tRigAmb(p: vec3f, n: vec3f) -> vec3f { return flCrownAmb(p, n); }
fn tRigOpen(p: vec3f, v: f32) -> f32 { return flCrownOpen(p, v); }
fn tRigAlb(c: vec3f, con: f32) -> vec3f { return mix(flCrownAlb(c), c, con); }
fn tAirLT(p: vec3f) -> vec4f { let v = p - frame.camPos.xyz; let d = max(length(v), 1e-3); let a = flAirAt(frame.camPos.xyz, v / d, d); return vec4f(a.L, a.T.g); }`,
  off: `fn tRigSun(p: vec3f) -> vec3f { return vec3f(1.0); }
fn tRigAmb(p: vec3f, n: vec3f) -> vec3f { return flAmbient(p, n, 1.0); }
fn tRigOpen(p: vec3f, v: f32) -> f32 { return v; }
fn tCalm(p: vec3f) -> f32 { return 1.0; }
fn tRigAlb(c: vec3f, con: f32) -> vec3f { return c; }
fn tAirLT(p: vec3f) -> vec4f { let a = tAir(vec3f(0.0), p); return vec4f(a, (tAir(vec3f(1.0), p) - a).g); }`,
};

export const VIS = { open: '' };
export const head = (...a) => CW_.patchHead(head0(...a));
const head0 = (air, key, airO = 'c', rig = false) =>
  GEO +
  /* wgsl */ `
struct Inst { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f };
// a pos, scale | b cos, sin, shear | c seed, tint, girth, arch | d stand vis at 3 heights, snow/frost | e height, crown r, calm, 0
struct Draw { i: u32, fade: f32, keep: f32, x: f32 };
struct TU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, i: vec4f, j: vec4f, k: vec4f, l: vec4f, m: vec4f, n: vec4f, o: vec4f, p: vec4f, q: vec4f, s: vec4f, t: vec4f, u: vec4f, v: vec4f, w: vec4f, lx: vec4f, ly: vec4f };
// p fine twigs on, density, filter, forward scatter | q limb weight, limb tone, transport share, pick | s sun, opening, shade, level | t inner keep, grow, edge, peel | u peel white, dark, form
// m crown gold, shade, density, limb | n reach of gold, limb tone, air, contrast | o depth lift, rim, firmness, inner sun
// a pxAngle, wind, amb, sun | b twig, glow, frost, dens | c bark, relief, selfShadow, standShadow | d snow, shadowK, warm, crownSun | e barkAmb, farDens, barkSun, calm | f, g, h stand-in air
@group(2) @binding(0) var<uniform> U: TU;
@group(2) @binding(1) var<storage, read> insts: array<Inst>;
@group(2) @binding(2) var<storage, read> draws: array<Draw>;
@group(2) @binding(3) var<storage, read> strands: array<Strand>;
@group(2) @binding(4) var atlas: texture_2d<f32>;
@group(2) @binding(5) var barkA: texture_2d_array<f32>;
@group(2) @binding(6) var barkN: texture_2d_array<f32>;
@group(2) @binding(7) var<storage, read> archs: array<Arch>;
@group(2) @binding(8) var impA: texture_2d_array<f32>;
@group(2) @binding(9) var impB: texture_2d_array<f32>;
@group(2) @binding(10) var<storage, read> twigs: array<vec4u>;

// stand-in for the host's landscape air when no shared light is installed
fn tHostAir(c: vec3f, p: vec3f) -> vec3f {
  let v = p - frame.camPos.xyz; let dist = max(length(v), 1e-3); let rd = v / dist;
  let cosF = max(dot(rd, frame.camFwd.xyz), 0.05);
  let t0 = min(dist, U.h.x / cosF); let len = min(dist, 12000.0) - t0;
  var T = exp(-U.h.y * min(dist, t0)); var L = U.h.z * skyIrradiance(vec3f(0, 1, 0)) * (1.0 - T);
  if (len > 0.0) {
    let k = U.f.y; let h0 = clamp(frame.camPos.y + rd.y * t0 - U.f.z, -300.0, 6000.0);
    let kdy = clamp(k * rd.y * len, -20.0, 40.0); var integ = 1.0 - 0.5 * kdy; if (abs(kdy) > 1e-3) { integ = (1.0 - exp(-kdy)) / kdy; }
    let tt = exp(-U.f.x * exp(clamp(-k * h0, -40.0, 1.5)) * integ * len);
    let cs = dot(rd, frame.sunDir.xyz);
    let lit = frame.sunColor.rgb * 0.8 * mix(phaseHG(cs, U.g.w), 1.0 / (4.0 * PI), 0.3) * U.f.w + skyIrradiance(vec3f(0, 1, 0)) * 0.9;
    let skyR = skyRadianceLod(normalize(vec3f(rd.x, max(rd.y, 0.0) * 0.5 + 0.02, rd.z)), 2.0);
    L += T * (1.0 - tt) * mix(lit, skyR, U.h.w) * U.g.rgb; T *= tt;
  }
  return c * T + L;
}
fn tAir(c: vec3f, p: vec3f) -> vec3f { return ${air}; }
fn tKey(p: vec3f) -> f32 { return ${key}; }
fn tAirO(c: vec3f, p: vec3f) -> vec3f { return ${airO}; }
${rig ? RIG.on : RIG.off}
fn nz(p: vec2f) -> vec4f { return textureSampleLevel(noiseTex, repeatSmp, p, 0.0); }
fn irot(I: Inst, p: vec3f) -> vec3f { return vec3f(I.b.x * p.x - I.b.y * p.z, p.y, I.b.y * p.x + I.b.x * p.z); }
fn iinv(I: Inst, p: vec3f) -> vec3f { return vec3f(I.b.x * p.x + I.b.y * p.z, p.y, -I.b.y * p.x + I.b.x * p.z); }
fn ipos(I: Inst, p: vec3f) -> vec3f {
  let q = irot(I, vec3f(p.x * I.c.z, p.y, p.z * I.c.z)) * I.a.w; let h = max(q.y, 0.0);
  return vec3f(q.x + I.b.z * h, q.y, q.z + I.b.w * h) + I.a.xyz;
}
fn sway(p: vec3f, w: f32, t: f32, ph: f32) -> vec3f {
  let wd = vec3f(frame.wind.x, 0.0, frame.wind.y);
  let g = 0.55 + 0.45 * sin(dot(p.xz, wd.xz) * 0.07 - t * 0.6);
  let s = sin(t * 2.1 + ph * 6.28 + p.x * 0.6 + p.z * 0.4);
  let s2 = sin(t * 3.3 + ph * 9.0 + p.y * 1.1 + p.x);
  // motion vectors do not carry sway, so it eases off where it is only a pixel or two
  let pxm = max(length(p - frame.camPos.xyz) * U.a.x, 1e-4);
  let calm = mix(1.0, 1.0 - smoothstep(0.006, 0.03, pxm), U.l.w);
  let quick = 1.0 - 0.5 * U.l.w;
  return (wd * (0.04 * g + 0.035 * s * g * quick) + vec3f(-wd.z, 0.25, wd.x) * 0.02 * s2 * quick) * w * U.a.y * frame.wind.z * calm;
}
// weights of the three baked sun directions for this instance
fn visW(I: Inst) -> vec3f {
  let l = iinv(I, frame.sunDir.xyz); let a = atan2(l.z, l.x) / 6.2831853 * 3.0;
  let f = a - floor(a / 3.0) * 3.0;
  let w = max(vec3f(0.0), 1.0 - abs(vec3f(f, f, f) - vec3f(0.0, 1.0, 2.0)));
  return vec3f(max(w.x, f - 2.0), w.y, w.z);
}
fn tStandVis(I: Inst, h: f32) -> f32 {
  let u = h / max(I.e.x, 1.0);
  return select(mix(I.d.y, I.d.z, saturate((u - 0.55) / 0.3)), mix(I.d.x, I.d.y, saturate((u - 0.15) / 0.4)), u < 0.55);
}
// Depth used to choose shadow detail: from the shot's fixed eye when there is one.
fn tDepth(p: vec3f) -> f32 { if (U.k.w > 0.5) { return max(dot(p - U.k.xyz, U.l.xyz), length(p - U.k.xyz) * 0.7); } return viewDepth(p); }
fn beyond(p: vec3f) -> f32 { let s = frame.cascadeSplits.w; return smoothstep(s * 0.8, s, tDepth(p)); }
${
  VIS.open
    ? `fn tTaps(ci: i32, sp: vec3f, rad: f32, wide: bool) -> f32 {
  let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
  let o = max(rad / (frame.cascadeTexel[ci] * f32(textureDimensions(shadowMap).x)), 1.2 / f32(textureDimensions(shadowMap).x));
  var s = textureSampleCompareLevel(shadowMap, shadowSmp, uv + vec2f(o, 0.5 * o), ci, sp.z) + textureSampleCompareLevel(shadowMap, shadowSmp, uv - vec2f(o, 0.5 * o), ci, sp.z);
  if (!wide) { return s * 0.5; }
  s += textureSampleCompareLevel(shadowMap, shadowSmp, uv + vec2f(-0.5 * o, o), ci, sp.z) + textureSampleCompareLevel(shadowMap, shadowSmp, uv + vec2f(0.5 * o, -o), ci, sp.z);
  return s * 0.25;
}
// Sun through the cascades, eased across splits and cascade edges so that light on a crown never jumps.
fn tSunVis(p: vec3f, rad: f32, wide: bool) -> f32 {
  let k = flKey(p);
  if (k <= 0.001) { return 0.0; }
  let vd = tDepth(p);
  var acc = 0.0; var rem = 1.0;
  for (var ci = 0; ci < 4; ci++) {
    let split = frame.cascadeSplits[ci];
    var w = select(1.0 - smoothstep(split * 0.8, split, vd), 1.0, ci == 3);
    if (w <= 0.0) { continue; }
    let sp = (frame.shadowMat[ci] * vec4f(p, 1.0)).xyz;
    w *= smoothstep(0.03, 0.25, 1.0 - max(abs(sp.x), abs(sp.y))) * smoothstep(0.0, 0.03, sp.z);
    if (w <= 0.0) { continue; }
    acc += rem * w * tTaps(ci, sp, rad, wide);
    rem *= 1.0 - w;
    if (rem < 0.01) { break; }
  }
  let s = acc + rem;
  let f = frame.cascadeSplits.w;
  return k * mix(${VIS.open}, 1.0, smoothstep(f * 0.85, f, vd));
}`
    : `fn tSunVis(p: vec3f, rad: f32, wide: bool) -> f32 { return flSunVisCheap(p); }`
}
// Low sun grazes the upper crowns past the stand around them.
fn tTop(p: vec3f, v: f32, u: f32) -> f32 {
  let w = smoothstep(0.6, 0.95, u) * smoothstep(20.0, 50.0, length(p.xz)) * ${rig ? '0.6' : '0.0'};
  if (w <= 0.0 || v >= w) { return v; }
  return max(v, w * tKey(p + vec3f(0.0, 4.0, 0.0)));
}
// Sun reaching a point inside a crown. Near: cascades, read a little toward the sun. Far: baked stand light.
fn tCrownVis(I: Inst, p: vec3f, selfV: f32) -> f32 {
  let L = frame.sunDir.xyz; let b = beyond(p);
  let sv = mix(1.0, selfV, U.c.z);
  let far = mix(1.0, tStandVis(I, p.y - I.a.y), U.c.w);
  var v = 0.0;
  if (b < 1.0) { v = tTop(p, tSunVis(p + L * (0.2 + I.e.y * 0.2), 0.25, true) * mix(1.0, far, 0.55 * smoothstep(25.0, 60.0, length(p.xz))), (p.y - I.a.y) / max(I.e.x, 1.0)); }
  if (b > 0.0) { v = mix(v, tKey(p) * tRigOpen(p, far), b); }
  return v * sv;
}
// Light per unit albedo leaving a mass of twigs or needles, before visibility.
// c = cos between view and sun (1 = sun behind the viewer); lam = phase of diffuse cylinders.
fn crownK(c: f32, lam: f32, side: f32, con: f32) -> vec3f {
  let back = pow(saturate(-c), 8.0);
  var k = (0.2 + 0.6 * lam) * mix(0.35, 1.3, saturate(side * 1.2));
  k = mix(k, (0.14 + 0.75 * saturate(side * 1.3 - 0.3)) * (0.7 + 0.5 * lam), con);
  let glow = U.b.y * (0.15 * saturate(-c) + 0.8 * back) * mix(1.0, 0.4, con);
  // gold on lit birch crowns; needles keep a plainer key
  return mix(vec3f(1.1, 1.0, 0.78) * ((k + glow) / PI), vec3f(0.85, 0.9, 1.05) * ((k * 0.8 + glow) / PI), con);
}
fn crownSheen(c: f32, con: f32) -> f32 { return 0.004 * pow(saturate(-c), 12.0) * (1.0 - con * 0.7) * U.b.y * 2.0; }
// hoar frost: ice crystals scatter forward and take the sky
const FROST = vec3f(0.80, 0.83, 0.88);
fn frostK(c: f32, lam: f32) -> vec3f { return vec3f(1.08, 1.0, 0.82) * ((0.22 + 0.45 * lam + 0.9 * pow(saturate(-c), 6.0)) / PI); }
fn frostOf(I: Inst, ao: f32, con: f32) -> f32 { return saturate(U.b.z * I.d.w * (1.0 - con) * mix(0.35, 1.0, smoothstep(0.4, 1.0, ao))); }
// First light: push the key toward gold and the fill toward blue, keeping luminance.
fn tWarm() -> vec3f { return mix(vec3f(1.0), vec3f(1.08, 1.0, 0.8), U.d.z); }
fn tCool() -> vec3f { return mix(vec3f(1.0), vec3f(0.92, 1.0, 1.14), U.d.z); }
// Twig masses scatter light many times, which softens the hue of a deep gold key.
fn tSun() -> vec3f { let E = flSunColor() * tWarm(); let l = dot(E, vec3f(0.2126, 0.7152, 0.0722)); return mix(E, vec3f(l), 0.15) * U.a.w * U.d.w; }
fn crownAmb(p: vec3f, n: vec3f) -> vec3f { return tRigAmb(p, n) * U.a.z * tCool(); }
// ---- readable crowns (crown.js)
// How much low sun a point of the crown takes: only its top and outer shell, and only where the tree clears its neighbours.
fn cwGold(I: Inst, h: f32, hr: f32, sh: f32, side: f32, selfV: f32) -> f32 {
  let reach = U.n.x;
  let top = smoothstep(1.0 - 0.55 * reach, 1.0, hr);
  let edge = smoothstep(1.0 - 0.6 * reach, 1.05, sh);
  let face = smoothstep(0.35, 0.85, side);
  let m = saturate(max(top * mix(0.4, 1.0, edge), edge * mix(0.15, 0.9, face) * smoothstep(0.1, 0.6, hr + 0.15)));
  let ex = tStandVis(I, h);
  return saturate(m * m * (3.0 - 2.0 * m)) * ex * mix(0.45, 1.0, smoothstep(0.2, 0.9, selfV));
}
fn cwSun(P: vec3f, c: f32) -> vec3f {
  let E = tSun() * tRigSun(P) * tCalm(P);
  return E * vec3f(1.15, 0.97, 0.66) * ((0.42 + 0.25 * saturate(-c)) / PI) * U.m.x;
}
fn cwAmb(P: vec3f, n: vec3f) -> vec3f {
  let a = crownAmb(P, n); let l = dot(a, vec3f(0.3, 0.6, 0.1));
  return mix(a, vec3f(l) * vec3f(1.0, 0.96, 1.08), 0.5) * U.m.y;
}
fn tintOf(I: Inst, con: f32) -> vec3f {
  let t = I.c.y - 0.5;
  return mix(vec3f(1.0 + t * 0.16, 1.0 + t * 0.03, 1.0 - t * 0.08) * (0.7 + 0.6 * fract(I.c.x * 7.3)), vec3f(0.7 + 0.6 * I.c.y), con) * mix(U.b.x, 1.0, con);
}
`;

export const SOLID = /* wgsl */ `
struct VIn { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) m0: vec4f, @location(4) m1: vec4f };
struct VO {
  @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) m0: vec4f,
  @location(4) @interpolate(flat) m1: vec4f, @location(5) @interpolate(flat) c: vec4f, @location(6) lp: vec4f, @location(7) @interpolate(flat) lv: f32,
};
fn reps(r0: f32) -> f32 { return max(1.0, round(r0 * TAU / 0.6)); }
fn roughUV(uv: vec2f, r0: f32, sd: f32, kind: u32) -> vec2f {
  let rp = reps(r0);
  if (kind >= 4u) { return vec2f(uv.x * rp + sd * 3.0, uv.y / 1.1 + sd); }
  return vec2f(uv.x * rp + sd * 3.0, uv.y / 1.2 + sd * 2.0);
}
// how much fissured crust covers this spot
fn crustMask(cr: f32, uv: vec2f, sd: f32, ridge: f32, h: f32) -> f32 {
  if (cr <= 0.001) { return 0.0; }
  let big = nz(vec2f(uv.x + sd * 3.0, uv.y * 0.11 + sd)).r;
  let fl = 0.5 + 0.5 * cos(uv.x * TAU + sd * 40.0);
  return cr * 1.35 - 0.65 + (big - 0.5) * 1.4 + (fl - 0.5) * 0.4 + (ridge - 0.5) * 0.6 + (0.5 - h) * 0.6;
}
fn relief(v: VIn, I: Inst) -> vec3f {
  let w = v.m1.w * U.c.y;
  if (w <= 0.0) { return v.p; }
  let kind = u32(v.m1.x * 8.0 + 0.5); let r0 = v.m1.z * 0.5; let sd = fract(I.c.x + v.m1.y * 3.7);
  let ruv = roughUV(v.uv, r0, sd, kind);
  let h = textureSampleLevel(barkA, repeatSmp, ruv, 1, 3.0).a;
  let ridge = textureSampleLevel(barkN, repeatSmp, ruv, 1, 3.0).z;
  var m = 1.0; var amp = min(r0 * 0.16, 0.03);
  if (kind < 4u) { m = smoothstep(-0.1, 0.25, crustMask(v.m0.z, v.uv, sd, ridge, h)); m = max(m, v.m0.w * 0.6); if (kind == 1u) { m = max(m, 0.5); } }
  else { amp *= 0.4 + 0.6 * v.m0.z; }
  let rad = normalize(vec3f(v.n.x, v.n.y * 0.3, v.n.z) + vec3f(1e-5, 0, 0));
  return v.p + rad * ((h - 0.55) * amp * m * w);
}
@vertex fn vs(v: VIn, @builtin(instance_index) ii: u32) -> VO {
  let I = insts[draws[ii].i]; var o: VO;
  let p = relief(v, I);
  let w0 = ipos(I, p);
  let wp = w0 + sway(w0, v.n.w, frame.camPos.w, I.c.x);
  o.wp = wp; o.n = irot(I, v.n.xyz); o.uv = v.uv; o.m0 = v.m0; o.m1 = v.m1; o.c = I.c;
  o.lp = vec4f(v.p.y * I.a.w, v.m1.w, tStandVis(I, v.p.y * I.a.w), I.e.z);
  o.pos = frame.viewProj * vec4f(wp, 1.0); o.lv = draws[ii].x;
  return o;
}
`;
export const SOLID_SH = `@vertex fn vsS(v: VIn, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let I = insts[draws[ii].i];
  return shadowPass.viewProj * vec4f(ipos(I, relief(v, I)), 1.0);
}
`;

const SOLID_FS0 =
  LOD_WGSL +
  SB_.FN +
  /* wgsl */ `
var<private> dp1: vec3f; var<private> dp2: vec3f; var<private> du1: vec2f; var<private> du2: vec2f;
fn pert(n: vec3f, t: vec2f) -> vec3f {
  let a = cross(dp2, n); let b = cross(n, dp1);
  let T = a * du1.x + b * du2.x; let B = a * du1.y + b * du2.y;
  let k = inverseSqrt(max(dot(T, T), dot(B, B)) + 1e-20);
  return normalize(T * k * t.x + B * k * t.y + n);
}
// dark lenticel bars and chevrons, unique along each stem
fn marks(uv: vec2f, circ: f32, sd: f32, px: f32) -> f32 {
  let cols = max(2.0, round(circ / 0.22)); let q = vec2f(uv.x * cols, uv.y / 0.16);
  var m = 0.0;
  let ci = floor(q);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = ci + vec2f(f32(i), f32(j)); let cw = vec2f(c.x - cols * floor(c.x / cols), c.y) + sd * 91.0;
    let h = hash22(cw); let h2 = hash22(cw + 17.3);
    if (h.x > 0.42) { continue; }
    let d = (q - c - h2) * vec2f(circ / cols, 0.16);
    let big = step(0.86, fract(h.y * 7.0));
    let len = mix(0.02 + 0.07 * h.y * h.y, 0.10 + 0.06 * h2.x, big);
    let ax = abs(d.x) / len;
    var dy = d.y + (vnoise(vec2f(d.x * 60.0, cw.y)) - 0.5) * 0.008;
    dy += big * ax * ax * 0.07 * len / 0.12 + big * d.x * d.x * 2.0;
    let th = mix(0.004 + 0.008 * fract(h2.y * 13.0), 0.03, big) * max(1.0 - ax * ax, 0.0) * (0.6 + 0.8 * vnoise(vec2f(d.x * 90.0 + cw.x, d.y * 40.0)));
    let e = max(px, 0.0015);
    m = max(m, (1.0 - smoothstep(th - e, th + e, abs(dy))) * step(ax, 1.0) * saturate(th / e + 0.3));
  } }
  return m;
}
// Birch bark from individual elements (trees.peel): sheets of papery bark wrapped round the stem, each with its own
// tone, a lifted lower lip and the shadow under it; strips where a sheet has come away and the warm inner bark
// shows; and bold lenticel bars and branch scars. Sized to read through the soft focus of the long lens.
struct Peel { col: vec3f, dark: f32, tilt: vec2f, occ: f32 };
fn peelH(c: vec2f, cols: f32, s: f32) -> vec3f { return hash33(vec3f(c.x - cols * floor(c.x / cols), c.y, s)); }
fn peelBark(uv: vec2f, circ: f32, sd: f32, px: f32, age: f32) -> Peel {
  var o: Peel; o.col = vec3f(1.0); o.dark = 0.0; o.tilt = vec2f(0.0); o.occ = 1.0;
  let e = max(px, 0.002);
  let s = floor(sd * 997.0);
  // sheets
  let cols = max(2.0, round(circ / 0.28)); let cw = circ / cols; let ch = 0.11;
  let rag = (nz(vec2f(uv.x * 3.0 + sd, uv.y * 1.7)).r - 0.5) * 0.03 + (nz(vec2f(uv.x * 9.0, uv.y * 6.0 + sd)).g - 0.5) * 0.012;
  let q = vec2f(uv.x * cols, uv.y / ch);
  let ci = floor(q);
  var top = -1.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = ci + vec2f(f32(i), f32(j));
    let h = peelH(c, cols, s); let h2 = peelH(c, cols, s + 31.0);
    let d = (q - c - 0.15 - 0.7 * h.xy) * vec2f(cw, ch);
    let hw = cw * (0.45 + 0.5 * h.z); let hh = ch * (0.3 + 0.45 * h2.x);
    let ax = d.x / hw;
    let taper = sqrt(max(1.0 - ax * ax, 0.0));
    let dy = d.y + rag + d.x * (h2.y - 0.5) * 0.25;
    let inside = hh * (0.35 + 0.65 * taper) - abs(dy);
    let m = smoothstep(-e, e, min(inside, (1.0 - abs(ax)) * hw));
    // shadow cast just under the lifted lip
    let under = -dy - hh * (0.35 + 0.65 * taper);
    let shd = (1.0 - smoothstep(0.0, 0.02 + e, under)) * step(-e, under) * taper * step(0.45, h2.z);
    o.occ = min(o.occ, 1.0 - 0.35 * shd);
    if (m > 0.0 && h2.y > top) {
      top = h2.y;
      var col = vec3f(1.0) * (0.86 + 0.28 * h.z);
      if (h2.z > 0.75) { col = mix(vec3f(1.05, 0.74, 0.56), vec3f(0.98, 0.82, 0.70), h.x); }       // inner bark laid bare
      else if (h2.z < 0.22) { col = vec3f(0.72, 0.72, 0.75); }                                     // weathered outer sheet
      let lip = (1.0 - smoothstep(0.0, 0.018 + e, inside)) * step(dy, 0.0) * step(0.45, h2.z);
      o.col = mix(o.col, col * (1.0 + 0.15 * lip), m);
      o.tilt = mix(o.tilt, vec2f((h.x - 0.5) * 0.25, -0.6 * lip + (h.y - 0.5) * 0.2), m);
    }
  } }
  // lenticel bars
  let c2 = max(3.0, round(circ / 0.16)); let w2 = circ / c2; let k2 = 0.07;
  let q2 = vec2f(uv.x * c2, uv.y / k2); let b2 = floor(q2);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = b2 + vec2f(f32(i), f32(j));
    let h = peelH(c, c2, s + 7.0);
    if (h.z > 0.55 + 0.3 * age) { continue; }
    let d = (q2 - c - h.xy) * vec2f(w2, k2);
    let len = 0.035 + 0.09 * fract(h.z * 13.7);
    let ax = abs(d.x) / len;
    if (ax > 1.0) { continue; }
    let th = (0.007 + 0.013 * fract(h.x * 17.3)) * (1.0 - ax * ax);
    let dy = d.y + rag * 0.3;
    let w = max(th, e * 0.7);
    o.dark = max(o.dark, (1.0 - smoothstep(w - e, w + e, abs(dy))) * saturate(th / w) * (0.55 + 0.45 * fract(h.y * 7.1)));
  } }
  // branch scars: dark chevrons
  let c3 = max(1.0, round(circ / 0.45)); let w3 = circ / c3; let k3 = 0.55;
  let q3 = vec2f(uv.x * c3, uv.y / k3); let b3 = floor(q3);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = b3 + vec2f(f32(i), f32(j));
    let h = peelH(c, c3, s + 19.0);
    if (h.z > 0.5 + 0.4 * age) { continue; }
    let d = (q3 - c - 0.2 - 0.6 * h.xy) * vec2f(w3, k3);
    let sz = min(0.12 + 0.12 * fract(h.z * 9.3), w3 * 0.7);
    let ax = abs(d.x) / sz;
    if (ax > 1.0) { continue; }
    let dy = d.y + sz * 0.75 * ax + rag * 1.5;
    let th = sz * 0.4 * (1.0 - ax) * (1.0 - 0.3 * ax);
    let w = max(th, e * 0.7);
    o.dark = max(o.dark, (1.0 - smoothstep(w - e, w + e, abs(dy))) * saturate(th / w + 0.2));
  } }
  return o;
}
// Dark fissured crust stays at the foot of the stem; above it single fissures climb into the pale bark.
fn peelCrust(uv: vec2f, circ: f32, sd: f32, px: f32, r0: f32, hgt: f32, keep: f32) -> f32 {
  let e = max(px, 0.003);
  let s = floor(sd * 997.0) + 53.0;
  let cols = max(5.0, round(circ / 0.07)); let cw = circ / cols;
  // older, thicker stems carry a taller dark foot
  let H = clamp((r0 - 0.03) * 12.0, 0.25, 1.8) * (0.6 + 0.8 * fract(sd * 11.3)) * keep;
  if (hgt > H * 1.9) { return 0.0; }
  let wob = (nz(vec2f(uv.x * 2.0 + sd, uv.y * 0.8)).g - 0.5) * 0.5;
  let u = uv.x * cols + wob;
  let c0 = floor(u);
  var m = 1.0 - smoothstep(H * 0.3 - 0.05, H * 0.3 + 0.05 + e, hgt + wob * 0.3);
  for (var i = -1; i <= 1; i++) {
    let c = c0 + f32(i);
    let h = peelH(vec2f(c, 3.0), cols, s);
    let len = H * (0.5 + 1.1 * h.x * h.x + 0.2);
    let t = hgt / len;
    if (t >= 1.0) { continue; }
    let dx = (u - c - 0.5 - (h.y - 0.5) * 0.5) * cw;
    let w = cw * (0.35 + 0.45 * h.z) * pow(1.0 - t, 0.8) * (0.75 + 0.5 * nz(vec2f(c * 0.37, hgt * 3.0)).r);
    m = max(m, 1.0 - smoothstep(w - e, w + e, abs(dx)));
  }
  return m;
}
@fragment fn fs(i: VO) -> GOut {
  let kind = u32(i.m1.x * 8.0 + 0.5); let r0 = max(i.m1.z * 0.5, 0.01); let sd = fract(i.c.x + i.m1.y * 3.7);
  let rp = reps(r0); let circ = r0 * TAU;
  let tuv = vec2f(i.uv.x * rp + sd * 5.3, i.uv.y / 0.6 + sd * 3.1);
  let ruv = roughUV(i.uv, r0, sd, kind);
  dp1 = dpdx(i.wp); dp2 = dpdy(i.wp); du1 = dpdx(tuv); du2 = dpdy(tuv);
  let g1 = dpdx(ruv); let g2 = dpdy(ruv);
  let px = max(length(dp2), 1e-4);
  let V = normalize(frame.camPos.xyz - i.wp);
  var n = normalize(i.n); let ng = n;
  var ao = i.m0.x; let hgt = i.lp.x;
  var alb = vec3f(0.5); var rough = 0.7; var snow = 0.0; var lift = vec3f(1.0);
  let big = nz(vec2f(i.uv.x + sd * 3.0, i.uv.y * 0.13 + sd));
  let mid = nz(vec2f(i.uv.x * 2.0 + sd * 1.7, i.uv.y * 0.9 + sd * 2.0));
  let aa = 0.04 + 0.3 * smoothstep(0.002, 0.02, px);
  if (kind == 3u) {
    let g = nz(i.uv * 1.3 + sd).r; alb = mix(vec3f(0.13, 0.10, 0.08), vec3f(0.30, 0.24, 0.18), g) * (0.7 + 0.5 * nz(i.uv * 7.0).g); rough = 0.9; ao = 0.8;
  } else if (kind >= 4u) {
    let rA = textureSampleGrad(barkA, repeatSmp, ruv, 1, g1, g2); let rN = textureSampleGrad(barkN, repeatSmp, ruv, 1, g1, g2);
    let h = rA.a;
    if (kind == 4u) { alb = mix(vec3f(0.05, 0.04, 0.035), vec3f(0.17, 0.13, 0.11), smoothstep(0.1, 0.9, h)) * (0.8 + 0.4 * big.r); }
    else {
      let low = mix(vec3f(0.045, 0.038, 0.034), vec3f(0.20, 0.16, 0.135), smoothstep(0.1, 0.9, h));
      let fl = textureSampleGrad(barkA, repeatSmp, tuv * vec2f(1.0, 0.5), 3, du1, du2);
      let up = mix(vec3f(0.36, 0.17, 0.085), vec3f(0.46, 0.25, 0.13), rN.z) * (0.65 + 0.5 * h) * (0.75 + 0.4 * fl.g);
      alb = mix(up, low, smoothstep(0.3, 0.7, i.m0.z + (big.r - 0.5) * 0.6 + (rN.z - 0.5) * 0.3));
    }
    n = pert(n, (rN.xy * 2.0 - 1.0) * 0.9); ao *= mix(0.55, 1.0, rN.w); rough = 0.9;
  } else {
    let dead = kind == 1u; let white = i.m0.y;
    let age = clamp((r0 - 0.03) / 0.12 + (fract(sd * 7.31) - 0.5) * 0.4, 0.0, 1.0);
    let layer = select(select(0, 3, age > 0.8), 2, age < 0.5);
    let A = textureSampleGrad(barkA, repeatSmp, tuv, layer, du1, du2);
    let Nn = textureSampleGrad(barkN, repeatSmp, tuv, layer, du1, du2);
    let tint = i.c.y;
    let tone = mix(mix(vec3f(1.04, 0.99, 0.92), vec3f(0.98, 0.9, 0.84), smoothstep(0.0, 0.5, tint)), vec3f(0.72, 0.72, 0.74), smoothstep(0.5, 1.0, tint));
    var w = min(A.rgb, vec3f(0.66, 0.645, 0.61)) * tone * (0.80 + 0.3 * big.r) * 0.92;
    let band = nz(vec2f(i.uv.x + sd * 11.0, i.uv.y * 2.2 + sd * 3.0)).r + (mid.g - 0.5) * 0.5;
    w *= mix(vec3f(1.0), vec3f(0.80, 0.77, 0.73), smoothstep(0.5, 0.7, band) * 0.5);
    let flank = 0.5 + 0.5 * cos(i.uv.x * TAU + sd * 40.0);
    w *= 1.0 - 0.18 * flank * smoothstep(0.35, 0.75, big.g);
    var tn = (Nn.xy * 2.0 - 1.0) * 0.6;
    rough = max(Nn.z, 0.55); ao *= mix(1.0, Nn.w, 0.6 * white);
    let lent = 1.0 - smoothstep(0.25, 0.45, A.g);
    var young = mix(vec3f(0.12, 0.08, 0.068), vec3f(0.21, 0.165, 0.145), clamp(A.a + (tint - 0.5) * 0.6, 0.0, 1.0));
    young = mix(young, vec3f(0.38, 0.34, 0.30), lent * 0.4) * (0.7 + 0.6 * mid.r);
    let wm = smoothstep(0.35, 0.65, white + (mid.r - 0.5) * 0.6 * (1.0 - abs(white * 2.0 - 1.0)));
    alb = mix(young, w, wm); rough = mix(0.55, rough, wm);
    // marks
    var mk = 0.0;
    let near = 1.0 - smoothstep(0.012, 0.03, px);
    let pk = saturate(U.t.w) * select(1.0, 0.0, dead);
    if (near > 0.0 && wm > 0.1 && pk < 1.0) { mk = marks(i.uv, circ, sd, px) * near; }
    mk = mix((0.10 + 0.12 * age) * (0.4 + 1.1 * smoothstep(0.35, 0.65, mid.g)), mk, near) * (0.6 + 0.7 * age) * (0.7 + 0.6 * fract(sd * 3.1));
    let lich = smoothstep(0.58, 0.72, mid.g + (flank - 0.5) * 0.25 + (1.0 - smoothstep(0.0, 2.5, hgt)) * 0.1) * fract(sd * 5.3);
    alb = mix(alb, vec3f(0.30, 0.32, 0.26), lich * 0.5 * wm * (1.0 - 0.6 * pk));
    if (pk > 0.0 && wm > 0.05) {
      let pn = 1.0 - smoothstep(0.02, 0.05, px);
      var pm = 0.16 * U.u.w;
      var pc = vec3f(0.97, 0.95, 0.94);
      if (pn > 0.0) {
        let pl = peelBark(i.uv, circ, sd, px, age);
        pm = mix(pm, pl.dark, pn); pc = mix(pc, pl.col * pl.occ, pn);
        tn += pl.tilt * pn * pk * wm;
      }
      let clean = min(mix(w, vec3f(0.62, 0.61, 0.59) * mix(tone, vec3f(1.0), 0.5), 0.5) * U.u.x, vec3f(0.9)) * pc;
      alb = mix(alb, clean, pk * wm);
      mk = mix(mk, pm * U.u.y, pk);
    }
    alb *= mix(vec3f(0.84, 0.81, 0.77), vec3f(1.0), max(smoothstep(0.0, 1.6, hgt), 0.7 * pk));
    let needR = i.m0.z > 0.001 || i.m0.w > 0.05 || dead || mk > 0.01;
    var rA = vec4f(0.08, 0.075, 0.07, 0.5); var rN = vec4f(0.5, 0.5, 0.5, 0.8);
    if (needR) { rA = textureSampleGrad(barkA, repeatSmp, ruv, 1, g1, g2); rN = textureSampleGrad(barkN, repeatSmp, ruv, 1, g1, g2); }
    let crustC = mix(vec3f(0.06, 0.054, 0.05), vec3f(0.30, 0.28, 0.265), smoothstep(0.05, 0.95, rA.a)) * (0.75 + 0.5 * mid.r);
    alb = mix(alb, crustC * mix(0.8, 0.5, pk), saturate(mk) * wm * 0.92); rough = mix(rough, 0.92, mk * wm);
    var cm = smoothstep(-aa, aa, crustMask(i.m0.z, i.uv, sd, rN.z, rA.a)) * step(0.001, i.m0.z);
    if (pk > 0.0) { cm = mix(cm, peelCrust(i.uv, circ, sd, px, r0, hgt, U.v.y) * step(0.001, i.m0.z) * smoothstep(0.0, 0.15, i.m0.z), pk); }
    cm = max(cm, smoothstep(0.35 - aa, 0.55 + aa, i.m0.w + (rA.a - 0.5) * 0.5 + (mid.r - 0.5) * 0.4) * step(0.05, i.m0.w));
    // grey weathering above the crust
    alb = mix(alb, alb * vec3f(0.78, 0.76, 0.74), saturate(i.m0.z * 1.5) * 0.5 * wm * (1.0 - 0.7 * pk));
    if (dead) {
      let zone = mid.g * 0.5 + big.g * 0.5;
      let wood = mix(vec3f(0.16, 0.13, 0.105), vec3f(0.32, 0.28, 0.24), rA.a);
      alb = mix(alb * vec3f(0.82, 0.79, 0.75), wood, smoothstep(0.52, 0.6, zone + (rA.a - 0.5) * 0.2));
    }
    alb = mix(alb, crustC, cm);
    tn = mix(tn, (rN.xy * 2.0 - 1.0) * 1.1, cm); rough = mix(rough, 0.95, cm); ao *= mix(1.0, mix(0.5, 1.0, rN.w), cm);
    n = pert(n, tn);
    // roundness of the stem in open shade: the flanks see less sky than the face toward the eye
    ao *= mix(1.0, 0.55 + 0.6 * sqrt(saturate(dot(ng, V))), saturate(U.t.w * U.u.z) * (1.0 - smoothstep(0.03, 0.08, px)));
    // pale bark gathers the light that the snowfield around it throws back
    ao = mix(ao, 0.45 + 0.6 * ao, pk);
    let lk = pk * wm * (1.0 - 0.7 * cm) * (1.0 - 0.6 * saturate(mk)) * mix(1.0, 0.45, smoothstep(35.0, 110.0, length(frame.camPos.xyz - i.wp))) * mix(1.0, 0.25, smoothstep(3.0, 8.0, hgt)) * (0.7 + 0.5 * fract(i.c.x * 5.7));
    lift = mix(vec3f(1.0), U.v.x * vec3f(1.06, 1.0, 0.93), lk);
  }
  // snow caught on the upper side of limbs
  let hold = smoothstep(0.55, 0.85, ng.y + (mid.r - 0.5) * 0.5) * step(0.8, hgt) * U.d.x;
  snow = saturate(hold * smoothstep(0.35, 0.6, big.g + 0.1));
  alb = mix(alb * U.c.x, vec3f(0.9, 0.92, 0.95), snow);
  var lxVis = 1.0;
  ${SB_.BODY}
  var s = flSurf(i.wp, n, alb); s.ng = ng; s.rough = rough; s.ao = ao; s.snow = snow; s.wrap = 0.25 + 0.25 * saturate(U.d.z);
  s.vis = mix(1.0, i.lp.z, beyond(i.wp) * U.c.w) * lxVis;
  let o = flLight(s, i.pos.xy);
  let am = o.ambient * U.e.x * tCool() * lift; // Papery bark and light bounced off sunlit snow carry the low sun around the flank of a stem.
  let Ls = frame.sunDir.xyz;
  let fl = saturate(dot(normalize(vec3f(ng.x, 0.0, ng.z) + 1e-5), normalize(vec3f(Ls.x, 0.0, Ls.z) + 1e-5)) * 0.75 + 0.6);
  var kick = vec3f(0.0);
  if (fl > 0.0 && U.d.z > 0.0) { kick = alb * flSunColor() / PI * (fl * fl * 0.8 * saturate(U.d.z)) * tSunVis(i.wp + Ls * 0.6 + vec3f(0, 0.1, 0), 0.05, false) * s.vis * ao; }
  let c = (o.direct + kick) * U.a.w * U.e.z * mix(vec3f(1.0), vec3f(1.15, 1.0, 0.7), U.d.z) * (1.0 - i.lp.w * U.e.w) + am;
  setAmbientFraction(am, c);
  if (U.lx.x > 0.5) { setAmbientFraction(vec3f(0.0), vec3f(1.0)); return flOut(lodShade(U.lx.x, i.lv, i.wp, ng, i.m0.x, c), staticVelocity(i.wp), ng, 0.8, FL_BARK); }
  return flOut(tAirO(c, i.wp), staticVelocity(i.wp), n, rough, FL_BARK);
}
`;
export const SOLID_FS = SB_.patch(SOLID_FS0);

const STRAND0 = /* wgsl */ `
fn keepW(g: Strand, keep: f32) -> vec2f {
  let rank = f32((g.c.y >> 16u) & 255u) / 255.0;
  if (keep >= 0.999) { return vec2f(1.0, 1.0); }
  let band = 0.25 * keep + 0.02;
  let w = saturate((keep - rank) / band + 0.5);
  return vec2f(w, 1.0 / max(keep, 0.05));
}
struct SO { @builtin(position) pos: vec4f, @location(0) uv: vec4f, @location(1) d: vec3f, @location(3) @interpolate(flat) k: vec4f, @location(4) air: vec3f, @location(5) sn: vec4f, @location(6) fx: vec4f };
// ---- Fine twigs as individual elements (trees.fine). See twigs.js.
// Every twig of a bundle is its own curved, tapered filament. Coverage is the exact overlap of that filament with
// the pixel's filter, so a twig keeps its energy at any size and does not dissolve into a filtered haze.
fn fnH(s: u32) -> vec4f { return unpack4x8unorm(hashU(s)); }
fn fnCov(d: f32, r: f32, f: f32) -> f32 { return max(min(d + 0.5 * f, r) - max(d - 0.5 * f, -r), 0.0) / f; }
fn fnRec(i: u32) -> vec4f { return bitcast<vec4f>(twigs[i]); }
const FN_STRIDE = 231u;
// returns coverage, mean direct response, mean tone
fn fnBundle(p: vec2f, px: f32, base: u32, rad: f32, core: f32, Ls: vec3f, spread: f32, filt: f32) -> vec3f {
  let gx = u32(clamp((p.x / 0.6 + 0.5) * 16.0, 0.0, 15.0)); let gy = u32(clamp(p.y * 32.0, 0.0, 31.0));
  let ci = gy * 16u + gx;
  let cell = twigs[base + 103u + (ci >> 2u)][ci & 3u];
  let f = filt * px;
  var T = 1.0; var acc = 0.0; var lit = 0.0; var tone = 0.0;
  if (core > 0.0) {
    // the finest twigs of each tassel, too small to draw one by one
    for (var k = 0u; k < 3u; k++) {
      let A = fnRec(base + 1u + k * 2u);
      let t = (p.y - A.x) * A.y;
      if (t <= 0.0 || t >= 1.0) { continue; }
      let B = fnRec(base + 2u + k * 2u);
      let X = A.z + A.w * (t + B.x * t * (1.0 - t));
      let u = min(abs(p.x - X) / B.y, 1.0); let q = 1.0 - u * u;
      // combed along the tassel, so the core reads as fine strands
      let comb = 0.55 + 0.9 * abs(fract((p.x - X) / B.y * 2.5 + B.z * 7.0 + t * 0.7) * 2.0 - 1.0);
      let cov = min(core * q * q * 4.0 * t * (1.0 - t) * comb, 0.8);
      T *= 1.0 - cov; acc += cov; lit += cov * mix(1.0, B.z, spread) * (0.85 + 0.4 * t); tone += cov;
    }
  }
  for (var h = 0u; h < 4u; h++) {
    let id = (cell >> (h * 8u)) & 255u;
    if (id == 255u) { break; }
    let o = base + 7u + id * 3u;
    let A = fnRec(o); let B = fnRec(o + 1u); let C = fnRec(o + 2u);
    let t = (p.y - A.x) * A.y; let tc = saturate(t);
    var wv = C.x * sin(tc * 5.0265 + C.y);
    if (C.x < 0.0) { wv = -C.x * (abs(2.0 * fract(tc * 1.7 + C.y) - 1.0) * 2.0 - 1.0); }
    let X = A.z + A.w * (tc + B.x * tc * (1.0 - tc)) + wv * min(1.0, tc * 4.0);
    let sl = A.w * (1.0 + B.x * (1.0 - 2.0 * tc)) * A.y;
    let r = rad * B.y * (1.0 - 0.6 * tc);
    let ef = f * A.y;
    let cov = min(fnCov((p.x - X) * inverseSqrt(1.0 + sl * sl), r, f) * saturate(t / ef + 0.5) * saturate((1.0 - t) / ef + 0.5), 0.97);
    if (cov > 0.0) {
      // light caught by this twig as a cylinder lying in its own direction
      let tl = dot(vec3f(sl, 1.0, B.w), Ls) * inverseSqrt(1.0 + sl * sl + B.w * B.w);
      let cyl = sqrt(max(1.0 - tl * tl, 0.04));
      let resp = mix(1.0, B.z * (0.8 + 0.5 * tc), spread) * (0.5 + 0.62 * cyl);
      T *= 1.0 - cov; acc += cov; lit += cov * resp;
      tone += cov * (1.0 + 0.22 * B.w) * (0.9 + 0.25 * tc);
    }
  }
  let ia = 1.0 / max(acc, 1e-5);
  return vec3f(1.0 - T, lit * ia, tone * ia);
}



@vertex fn vs(vi_in: VSIn) -> SO { return strandV(vi_in.vi, vi_in.ii); }
struct VSIn { @builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32 };

fn strandV(vi: u32, ii: u32) -> SO {
  var o: SO;
  let g = strands[vi >> 2u]; let D = draws[ii]; let I = insts[D.i];
  let q = vec2f(f32((vi >> 1u) & 1u), f32(vi & 1u) * 2.0 - 1.0);
  let tpl = g.c.y & 255u; let sw = f32((g.c.y >> 8u) & 255u) / 255.0; var gain = f32(g.c.y >> 24u) / 255.0 * 4.0;
  var kw = vec2f(1.0); if ((u32(D.x + 0.5) & 1u) == 1u) { kw = keepW(g, D.keep); }
  if (kw.x <= 0.0) { o.pos = vec4f(0, 0, -2, 1); return o; }
  let A = archs[u32(I.c.w)]; let con = A.e.z;
  let wA = select(sw, sw * 0.6, tpl > 0u); let wB = select(sw, min(1.0, sw * 1.3), tpl > 0u);
  let a0 = ipos(I, g.a.xyz); let b0 = ipos(I, g.b.xyz);
  let pa = a0 + sway(a0, wA, frame.camPos.w, I.c.x); let pb = b0 + sway(b0, wB, frame.camPos.w, I.c.x);
  let d = pb - pa; let T = d / max(length(d), 1e-5);
  let P = mix(pa, pb, q.x);
  let tc = frame.camPos.xyz - P; let dist = length(tc); let V = tc / dist;
  let vz = max(dot(-tc, frame.camFwd.xyz), 0.1); let pxW = vz * U.a.x;
  let m = sMode(g);
  var S = cross(T, V); let sl = length(S); S = select(vec3f(1, 0, 0), S / max(sl, 1e-5), sl > 1e-3);
  if (m >= 2u) { let F = irot(I, unpack4x8snorm(g.c.w).xyz); S = F; }
  var r = mix(g.a.w, g.b.w, q.x) * I.a.w;
  var X: vec3f;
  let fade = D.fade * kw.x;
  if (A.f.w < 0.0 && U.p.x > 0.0) {
    let ca = unpack4x8unorm(g.c.x); let vv = unpack4x8unorm(g.c.z); let ex = unpack4x8snorm(g.c.w);
    let bole = (g.c.z >> 24u) == 255u;
    let sh = select(vv.w, 0.3, bole); let hr = ex.z; let lw = max(ex.x, 0.0); let whip = ex.x < -0.5;
    let fk = saturate(U.p.x);
    let sid = hashU((vi >> 2u) * 2654435761u + u32(I.c.x * 16777216.0));
    let rnd = fnH(sid ^ 0x9e3779b9u);
    let L = frame.sunDir.xyz; let c = dot(V, L);
    let len0 = max(length(d), 1e-3);
    var wid = 0.0; var area = 0.0; var clump = 0.5;
    // Sprays gather into loose groups a few metres across, fixed in the tree, with open gaps between them.
    var lv0 = u32(D.x + 0.5) >> 13u;
    let gk = saturate(U.v.w * fk) * select(1.0, 0.55, lv0 >= 4u) * mix(0.5, 1.0, smoothstep(0.1, 0.4, hr));
    var grp = 0.5; var inG = 1.0;
    if (tpl > 0u || whip) {
      let gp = (g.a.xyz + g.b.xyz) * 0.5 * vec3f(0.42, 0.3, 0.42) + I.c.x * 37.0;
      grp = saturate((vnoise3(gp) - 0.5) * 2.6 + 0.5 + (ex.y - 0.5) * 0.5);
      inG = smoothstep(0.25, 0.6, grp);
    }
    if (tpl == 0u) {
      wid = 2.0 * r / pxW * mix(1.0, U.m.w, 0.5);
      let wd = max(wid, 1.25);
      let hold0 = 2.2 * U.m.w * mix(0.6, 1.4, lw);
      let hold = hold0 * mix(1.0, select(mix(1.0, U.q.x, saturate(lw * 1.5)), 1.25, whip), fk);
      var op = 1.0 - pow(1.0 - min(wid / wd, 0.999), hold);
      if (whip) { op *= mix(1.0, inG * 0.6, gk); if (op < 0.01) { o.pos = vec4f(0, 0, -2, 1); return o; } }
      let hq = 0.5 * (wd + 1.8);
      X = P + S * q.y * hq * pxW;
      o.uv = vec4f(q.y * hq, 0.5 * wd, op * fade, select(-1.0, 1.0, dot(S, L) > 0.0));
      o.k = vec4f(0.0, 0.0, 0.0, -11.0);
    } else {
      var hang = tpl <= 20u;
      // detail fixed for this tree over the whole shot
      var lvl = u32(D.x + 0.5) >> 13u;
      if (lvl == 0u) { let bp = len0 / pxW; lvl = select(select(select(1u, 2u, bp > 26.0), 3u, bp > 50.0), 4u, bp > 120.0); }
      lvl = u32(clamp(f32(lvl) + U.s.w, 1.0, 4.0));
      // Sprays gather into loose groups a few metres across, fixed in the tree, with open gaps between them.
      // fewer bundles deep inside the crown and in the gaps; the rest carry their area
      let keepB = mix(U.t.x, 1.0, smoothstep(0.3, 0.85, sh)) * mix(1.0, mix(0.05, 1.0, inG), saturate(gk));
      if (rnd.z > keepB) { o.pos = vec4f(0, 0, -2, 1); return o; }
      clump = mix(0.5, grp, saturate(gk));
      // mature birches let most of their sprays hang
      var Td = T; var ln = len0;
      let mature = smoothstep(7.0, 12.0, I.e.x);
      let jit = (fnH(sid * 7u + 3u).xyz - 0.5);
      if (!hang && rnd.w < U.w.y * mature * (1.0 - 0.6 * smoothstep(0.7, 1.0, hr))) {
        hang = true;
        Td = normalize(vec3f(T.x * 0.8, -1.0, T.z * 0.8) + jit * 0.5);
        ln = len0 * 1.1;
      } else {
        // no two neighbours leave at quite the same angle
        Td = normalize(T + jit * select(0.9, 0.5, hang) * U.w.z * select(1.0, 1.5, lvl == 4u) - vec3f(0, select(0.25, 0.0, hang) * U.w.y * mature, 0));
      }
      let base = ((select(4u, 0u, hang) + lvl - 1u) * 8u + (sid & 7u)) * FN_STRIDE;
      let grow = min(pow(kw.y, 0.2), 1.35) * U.t.y * mix(1.0, mix(0.85, 1.15, inG), saturate(gk)) * mix(0.9, 1.1, jit.x + 0.5);
      let comp = min(pow(kw.y / (grow * grow), 0.7), 2.0) * min(mix(1.0, 1.0 / keepB, 0.5), 1.6) * mix(1.0, mix(0.8, 1.5, inG), saturate(gk));
      // share of the bundle's box the twigs cover
      area = select(0.13, 0.18, hang) * select(1.0, U.w.w, lvl == 4u) * gain * comp * U.m.z * U.p.y * (1.0 - I.e.w);
      let Vm = normalize(frame.camPos.xyz - pa);
      var Sb = cross(Td, Vm); let slb = length(Sb); Sb = select(vec3f(1, 0, 0), Sb / max(slb, 1e-5), slb > 1e-3);
      let Lb = ln * grow;
      let rr = 0.3 * Lb;
      // seen end on, the bundle opens out across the view so its twigs keep their length
      let open = max(0.5 - slb, 0.0) * Lb;
      let Q = pa + Td * (q.x * Lb) - cross(Sb, Vm) * (q.x * open);
      X = Q + Sb * q.y * rr;
      let fl = select(1.0, -1.0, (sid & 8u) != 0u);
      o.uv = vec4f(q.y * 0.3 * fl, q.x, pxW / Lb, 0.0);
      // sun in the bundle's frame: across, along, toward the eye
      o.fx = vec4f(dot(L, Sb) * fl, dot(L, Td), dot(L, Vm), fade);
      o.k = vec4f(f32(base), 0.0, select(select(select(1.0, 0.8, lvl == 2u), 0.5, lvl == 3u), 0.15, lvl == 4u), -10.0);
    }
    o.pos = frame.viewProj * vec4f(X, 1.0);
    var alb = ca.rgb * ca.rgb;
    let cc = ipos(I, A.f.xyz);
    let rel = P - cc;
    let n = normalize(rel / vec3f(1.0, 1.8, 1.0) + vec3f(0, 0.25, 0));
    let side = saturate(dot(n, L) * 0.5 + 0.5);
    let selfV = dot(vv.xyz, visW(I));
    let h = P.y - I.a.y;
    let along = select(0.0, q.x - 0.5, tpl > 0u);
    let hr2 = saturate(hr + along * (g.b.y - g.a.y) * I.a.w / max(I.e.x * 0.6, 1.0));
    let sh2 = saturate(sh + along * 0.35);
    var gold = cwGold(I, h, hr2, sh2, side, selfV) * mix(0.8, 1.2, ex.y);
    // a thin rim where the outline of the crown turns away from the eye
    let rim = smoothstep(0.7, 1.0, sh) * (1.0 - abs(dot(n, V))) * U.o.y * tStandVis(I, max(h, I.e.x * 0.8));
    gold = min(gold + rim * 0.5, 1.5);
    let code = (u32(D.x + 0.5) & 8191u) >> 1u;
    if (code > 0u) {
      // this shot's skyline: gold where the crown tops the wood around it or flanks open sky
      let cc3 = code - 1u;
      let line = f32(cc3 & 31u) / 31.0 * 1.2; let el = f32((cc3 >> 5u) & 7u) / 7.0; let er = f32((cc3 >> 8u) & 7u) / 7.0;
      let u = h / max(I.e.x, 1.0);
      let reach = U.n.x;
      let ln = clamp(line, 0.62, 0.97);
      let above = smoothstep(ln - 0.22 * reach, ln + 0.08, u + (ex.y - 0.5) * 0.08);
      let cap = smoothstep(1.0 - 0.3 * reach, 0.98, hr2) * smoothstep(1.25, 0.95, line);
      let rt = normalize(cross(vec3f(0, 1, 0), V));
      let sx = dot(rel, rt) / max(I.e.y, 1.0);
      let flank = max(el * smoothstep(0.1, 0.9, -sx), er * smoothstep(0.1, 0.9, sx)) * smoothstep(0.25, 0.75, hr2);
      let shellK = mix(0.25, 1.0, smoothstep(0.35, 0.95, sh2));
      let face = mix(0.7, 1.15, smoothstep(0.3, 0.8, side));
      let m = saturate(max(max(above, cap * 0.8), flank * 0.75));
      let inner = smoothstep(0.75, 1.0, sh2) * smoothstep(0.6, 1.0, hr2) * U.o.y * 0.5;
      gold = min((m * shellK * face + inner) * mix(0.8, 1.2, ex.y) * mix(0.7, 1.0, tStandVis(I, h)), 1.4);
    }
    let sizeK = mix(0.6, 1.0, smoothstep(6.0, 13.0, I.e.x));
    gold *= sizeK;
    let sv = tStandVis(I, h);
    let warm = U.o.w * sv * sizeK;
    let isW = smoothstep(0.2, 0.4, alb.g);
    alb = tRigAlb(alb * mix(tintOf(I, con), vec3f(1.0), isW), 0.0);
    let amb = cwAmb(P, normalize(n + vec3f(0, 0.6, 0)));
    let front = saturate(dot(rel, V) / max(I.e.y, 1.0) * 0.5 + 0.5);
    var occ = mix(0.45, 1.35, saturate(sh * 0.55 + hr * 0.35 + (ca.a - 0.5) * 0.6)) * mix(0.75, 1.2, front) * mix(0.85, 1.15, ex.y) * (1.0 + along * 0.3);
    occ = mix(1.0, occ, U.n.w);
    let deep = saturate(I.e.z * U.o.x);
    var am = alb * amb * occ * mix(vec3f(1.0), vec3f(1.5, 1.6, 1.9), deep);
    // the red-brown of winter birch twigs in shade
    am *= mix(vec3f(1.0), vec3f(1.22, 0.98, 0.86), U.v.z * fk);

    // Light transport through the crown: the length of crown the sun crosses to reach this point, through an
    // ellipsoid fitted to the crown, gives the transmittance. The baked sun path adds the clumps inside it.
    let rad3 = vec3f(max(I.e.y * I.c.z, 0.8) * 1.05, max(I.e.x - (cc.y - I.a.y), 1.0), max(I.e.y * I.c.z, 0.8) * 1.05);
    let pe = rel / rad3; let le = L / rad3;
    let qa = dot(le, le); let qb = dot(pe, le); let qc = dot(pe, pe) - 1.0;
    let disc = qb * qb - qa * qc;
    let chord = select(0.0, max((-qb + sqrt(max(disc, 0.0))) / qa, 0.0), disc > 0.0);
    let trans = exp(-chord / max(rad3.x, 0.8) * 1.3) * mix(0.45, 1.15, smoothstep(0.1, 0.9, selfV));
    // scattering of fine twigs: a diffuse cylinder lobe and a forward lobe for light passing through them
    let mu = -c; let gg = 0.45;
    let hg = (1.0 - gg * gg) / pow(1.0 + gg * gg - 2.0 * gg * mu, 1.5);
    let tlB = dot(T, L); let cylB = sqrt(max(1.0 - tlB * tlB, 0.0));
    let phase = 0.7 + 0.3 * min(hg, 3.0) * U.p.w;
    // the stand decides where sun arrives at all; transport decides how it falls off inside the crown
    let arrive = mix(sv, max(sv, saturate(gold * 1.5)), 0.6);
    let phys = trans * arrive * sizeK * 1.25;
    var gsum = mix(gold, mix(gold, phys, 0.55) * 0.6 + phys * saturate(gold * 2.0 + 0.25) * 0.55, saturate(U.q.z) * fk);
    gsum *= mix(1.0, phase * (0.75 + 0.3 * cylB), fk);
    let sunC = alb * cwSun(P, c);
    let al = max(dot(am, vec3f(0.3, 0.6, 0.1)), 1e-5);
    let gtot = (gsum + warm) * U.s.x;
    var cd = sunC * gtot;
    let cl = dot(cd, vec3f(0.3, 0.6, 0.1));
    cd *= 1.0 / (1.0 + cl / (al * 22.0));
    // light that crossed more of the crown, and light seen through the twigs, runs deeper amber
    cd *= mix(vec3f(1.0), vec3f(1.1, 0.95, 0.82), saturate((1.0 - trans) * 0.6 + saturate(mu) * 0.4) * fk * saturate(U.p.w));

    let aq = tAirLT(P);
    let ak = mix(1.0, U.n.z, 1.0 - smoothstep(120.0, 400.0, dist));
    o.air = aq.rgb * ak;
    let tr = mix(1.0, aq.w, ak);
    if (whip) {
      let pick = mix(1.0, select(0.45, 1.0, fract(ex.y * 7.3 + I.c.x) > 0.55), fk * saturate(U.q.w));
      o.d = (cd * 0.9 * pick + am * 1.1) * tr; o.sn = vec4f(0.0);
    } else if (tpl == 0u) {
      let lt = mix(vec3f(1.0), vec3f(1.0, 1.05, 1.15) * U.n.y, lw * (1.0 - isW));
      let la = alb * amb * mix(0.8, 1.1, hr) * lt * mix(vec3f(1.0), vec3f(1.3, 1.4, 1.6), deep);
      let ld = cd * mix(0.45, 0.3, isW) * mix(1.0, 0.6, lw);
      if (bole) { o.d = (ld + la * mix(1.0, U.v.x, saturate(U.t.w) * isW * 0.6 * mix(1.0, 0.45, smoothstep(35.0, 110.0, dist)) * mix(1.0, 0.5, smoothstep(4.0, 10.0, h)))) * tr; o.sn = vec4f(0.0); }
      else {
        // limbs: a darker body that reads through the lit twigs, and the sun on the edge that faces it
        let body = mix(1.0, U.q.y, fk);
        let edgeK = smoothstep(0.8, 3.0, wid) * fk;
        let across = saturate(abs(dot(S, L)) * 1.5);
        o.d = (la * body + ld * mix(0.8, 0.4, edgeK)) * tr;
        o.sn = vec4f(ld * U.t.z * edgeK * across * tr, 0.0);
      }
    } else {
      let gl = saturate(gsum);
      // lit fringes open a little so single twigs stand apart
      let ar = min(area * mix(1.0, 1.0 - U.s.y, gl), 0.45);
      let hd = fnRec(u32(o.k.x + 0.5));
      // lit groups keep a fuller body of unresolved fine twigs
      let body = saturate(U.w.x * o.k.z * mix(0.6, 1.3, gl));
      o.k.y = min(ar * (1.0 - body) * 0.6 / (2.0 * hd.x), max(0.0045, 0.75 * o.uv.z));
      o.k.z = ar * body * 0.6 / max(hd.z, 1e-3);
      let pick = mix(1.0, mix(0.85, 1.15, rnd.y), fk) * mix(0.7, 1.3, clump);
      o.d = am * 0.92 * U.s.z * mix(0.8, 1.15, clump) * tr;
      o.sn = vec4f(cd * 0.75 * pick * mix(vec3f(1.0), vec3f(1.04, 0.98, 0.88), fk) * tr, U.q.w * fk);
    }
    return o;
  }
  if (A.f.w < 0.0) {
    let ca = unpack4x8unorm(g.c.x); let vv = unpack4x8unorm(g.c.z); let ex = unpack4x8snorm(g.c.w);
    let bole = (g.c.z >> 24u) == 255u;
    let sh = select(vv.w, 0.3, bole); let hr = ex.z; let lw = max(ex.x, 0.0); let whip = ex.x < -0.5;
    if (tpl == 0u) {
      let wid = 2.0 * r / pxW * mix(1.0, U.m.w, 0.5);
      let wd = max(wid, 1.25);
      let op = 1.0 - pow(1.0 - min(wid / wd, 0.999), 2.2 * U.m.w * mix(0.6, 1.4, lw));
      let hq = 0.5 * (wd + 1.8);
      X = P + S * q.y * hq * pxW;
      o.uv = vec4f(q.y * hq, 0.5 * wd, op * fade, 0.0);
      o.k = vec4f(0.0, 0.0, 0.0, 0.0);
    } else {
      let grow = min(pow(kw.y, 0.2), 1.35);
      r *= grow;
      let ext = (1.0 - sl) * 0.5;
      var Q = P + d * ((q.x - 0.5) * (grow - 1.0));
      Q += cross(S, V) * (q.x * 2.0 - 1.0) * r * ext;
      X = Q + S * q.y * r;
      o.uv = vec4f(sUV(g, q), smoothstep(0.02, 0.06, pxW), 0.0);
      let gk = gain * min(pow(kw.y / (grow * grow), 0.8), 2.6) * U.m.z * (1.0 - I.e.w) * fade;
      o.k = vec4f(f32(tpl), gk, 0.0, -1.0 - U.o.z);
    }
    o.pos = frame.viewProj * vec4f(X, 1.0);
    var alb = ca.rgb * ca.rgb;
    let cc = ipos(I, A.f.xyz);
    let rel = P - cc;
    let n = normalize(rel / vec3f(1.0, 1.8, 1.0) + vec3f(0, 0.25, 0));
    let L = frame.sunDir.xyz; let c = dot(V, L);
    let side = saturate(dot(n, L) * 0.5 + 0.5);
    let selfV = dot(vv.xyz, visW(I));
    let h = P.y - I.a.y;
    let along = select(0.0, q.x - 0.5, tpl > 0u);
    let hr2 = saturate(hr + along * (g.b.y - g.a.y) * I.a.w / max(I.e.x * 0.6, 1.0));
    let sh2 = saturate(sh + along * 0.35);
    var gold = cwGold(I, h, hr2, sh2, side, selfV) * mix(0.8, 1.2, ex.y);
    // a thin rim where the outline of the crown turns away from the eye
    let rim = smoothstep(0.7, 1.0, sh) * (1.0 - abs(dot(n, V))) * U.o.y * tStandVis(I, max(h, I.e.x * 0.8));
    gold = min(gold + rim * 0.5 + U.o.w * tStandVis(I, h), 1.5);
    let code = (u32(D.x + 0.5) & 8191u) >> 1u;
    if (code > 0u) {
      // this shot's skyline: gold where the crown tops the wood around it or flanks open sky
      let cc3 = code - 1u;
      let line = f32(cc3 & 31u) / 31.0 * 1.2; let el = f32((cc3 >> 5u) & 7u) / 7.0; let er = f32((cc3 >> 8u) & 7u) / 7.0;
      let u = h / max(I.e.x, 1.0);
      let reach = U.n.x;
      let ln = clamp(line, 0.62, 0.97);
      let above = smoothstep(ln - 0.22 * reach, ln + 0.08, u + (ex.y - 0.5) * 0.08);
      let cap = smoothstep(1.0 - 0.3 * reach, 0.98, hr2) * smoothstep(1.25, 0.95, line);
      let rt = normalize(cross(vec3f(0, 1, 0), V));
      let sx = dot(rel, rt) / max(I.e.y, 1.0);
      let flank = max(el * smoothstep(0.1, 0.9, -sx), er * smoothstep(0.1, 0.9, sx)) * smoothstep(0.25, 0.75, hr2);
      let shellK = mix(0.25, 1.0, smoothstep(0.35, 0.95, sh2));
      let face = mix(0.7, 1.15, smoothstep(0.3, 0.8, side));
      let m = saturate(max(max(above, cap * 0.8), flank * 0.75));
      let inner = smoothstep(0.75, 1.0, sh2) * smoothstep(0.6, 1.0, hr2) * U.o.y * 0.5;
      gold = min((m * shellK * face + inner) * mix(0.8, 1.2, ex.y) * mix(0.7, 1.0, tStandVis(I, h)) + U.o.w * tStandVis(I, h), 1.4);
    }
    gold *= mix(0.6, 1.0, smoothstep(6.0, 13.0, I.e.x));
    let isW = smoothstep(0.2, 0.4, alb.g);
    alb = tRigAlb(alb * mix(tintOf(I, con), vec3f(1.0), isW), 0.0);
    let amb = cwAmb(P, normalize(n + vec3f(0, 0.6, 0)));
    // form: the outer shell and the side facing the eye sit lighter than the heart
    let front = saturate(dot(rel, V) / max(I.e.y, 1.0) * 0.5 + 0.5);
    var occ = mix(0.45, 1.35, saturate(sh * 0.55 + hr * 0.35 + (ca.a - 0.5) * 0.6)) * mix(0.75, 1.2, front) * mix(0.85, 1.15, ex.y) * (1.0 + along * 0.3);
    occ = mix(1.0, occ, U.n.w);
    // deeper ranks of the wood sit a touch lighter and cooler, so near limbs stand off them
    let deep = I.e.z;
    var am = alb * amb * occ * mix(vec3f(1.0), vec3f(1.5, 1.6, 1.9), saturate(deep * U.o.x));
    var cd = alb * cwSun(P, c) * gold;
    // roll off so lit twigs keep their lines
    let cl = dot(cd, vec3f(0.3, 0.6, 0.1)); let al = max(dot(am, vec3f(0.3, 0.6, 0.1)), 1e-5);
    cd *= 1.0 / (1.0 + cl / (al * 22.0));
    if (whip) {
      cd = cd * 1.1; am = am * 1.1;
    } else if (tpl == 0u) {
      // limbs: paler grey wood that reads against the dark heart, held back in the gold
      let lt = mix(vec3f(1.0), vec3f(1.0, 1.05, 1.15) * U.n.y, lw * (1.0 - isW));
      am = alb * amb * mix(0.8, 1.1, hr) * lt * mix(vec3f(1.0), vec3f(1.3, 1.4, 1.6), saturate(deep * U.o.x));
      cd = cd * mix(0.45, 0.3, isW) * mix(1.0, 0.6, lw);
    }
    let aq = tAirLT(P);
    let ak = mix(1.0, U.n.z, 1.0 - smoothstep(120.0, 400.0, dist));
    o.air = aq.rgb * ak;
    let tr = mix(1.0, aq.w, ak);
    if (tpl > 0u) { o.k.y *= mix(1.0, 0.75, saturate(gold)); }
    if (tpl == 0u) { o.d = (cd + am) * tr; o.sn = vec4f(0.0); }
    else { o.d = am * tr; o.sn = vec4f(cd * tr, 1.0); }
    return o;
  }
  if (tpl == 0u) {
    let wid = 2.0 * r / pxW * mix(min(pow(kw.y, 0.7), 2.0), 1.0, smoothstep(1.0, 3.0, 2.0 * r / pxW));
    let wd = max(wid, 1.1); let fw = 1.8; let hq = 0.5 * (wd + fw);
    // fixed skeleton limbs stay readable below a pixel
    let op = 1.0 - pow(1.0 - min(wid / wd, 0.999), select(1.8, sqrt(kw.y) * 1.3, D.x > 0.5) * (1.0 - 0.6 * I.e.w * step(0.5, D.x)));
    X = P + S * q.y * hq * pxW;
    var opf = op; if (fade < 0.999) { opf = 1.0 - pow(1.0 - min(op, 0.98), fade); }
    o.uv = vec4f(q.y * hq, 0.5 * wd, opf, 0.0);
    o.k = vec4f(0.0, 0.0, 0.0, con);
  } else {
    // survivors of thinning widen a little and thicken
    let grow = min(pow(kw.y, 0.24), 1.3);
    r *= grow;
    var ext = 0.0;
    if (m < 2u) { ext = (1.0 - sl) * 0.6; }   // seen end on, keep some body
    let along = (q.x - 0.5) * (grow - 1.0);
    var Q = P + d * along;
    if (ext > 0.0) { let U2 = cross(S, V); Q += U2 * (q.x * 2.0 - 1.0) * r * ext; }
    X = Q + S * q.y * r;
    o.uv = vec4f(sUV(g, q), smoothstep(20.0, 60.0, dist), smoothstep(0.008, 0.04, pxW) * saturate(U.l.w));
    o.k = vec4f(f32(tpl), gain * min(kw.y / (grow * grow), 1.2) * mix(U.b.w * mix(1.0, 0.85, smoothstep(25.0, 70.0, dist)), 1.0, con) * (1.0 - I.e.w) * (1.0 + 0.3 * U.b.z * (1.0 - con)) * fade, select(kw.x, 0.6 * saturate(fade) * (1.0 - smoothstep(0.01, 0.04, pxW)), con > 0.5), con);
  }
  o.pos = frame.viewProj * vec4f(X, 1.0);
  let ca = unpack4x8unorm(g.c.x); let ao = ca.a;
  var alb = ca.rgb * ca.rgb;
  let cc = ipos(I, A.f.xyz);
  var n = normalize((P - cc) / vec3f(1.0, 1.6, 1.0) + vec3f(0, 0.3, 0));
  let selfV = dot(unpack4x8unorm(g.c.z).xyz, visW(I));
  let vis = tCrownVis(I, P, selfV);
  let isW = smoothstep(0.2, 0.4, alb.g);
  alb = tRigAlb(alb * mix(tintOf(I, con), vec3f(1.0), isW), con);
  let amb = crownAmb(P, normalize(n + vec3f(0, 0.5, 0)));
  let L = frame.sunDir.xyz; let c = dot(V, L); let ph = acos(clamp(c, -1.0, 1.0));
  let lam = (sin(ph) + (PI - ph) * c) / PI;
  let side = saturate(dot(n, L) * 0.5 + 0.5);
  // pale bark takes the plain sun; only the twig mass takes the crown gain
  let E0 = tSun() * (1.0 - I.e.z * U.e.w) * tCalm(P);
  let E = E0 * mix(tRigSun(P), min(tRigSun(P), vec3f(1.0)), isW);
  var cd = alb * E * crownK(c, lam, side, con) * mix(1.0, 0.45, isW) + E * crownSheen(c, con);
  if (tpl == 0u && r > pxW * 1.5) {
    // thicker limbs read as round
    let nc = normalize(V - T * dot(V, T) + S * q.y * 1.3);
    let k = smoothstep(1.5, 4.0, r / pxW);
    cd = mix(cd, alb / PI * max(dot(nc, L), 0.0) * E0 * min(tRigSun(P), vec3f(1.0)), k);
  }
  let occ = mix(0.5, 1.25, ao * ao);
  o.d = cd * vis; var am = alb * amb * occ;
  o.sn = vec4f(0.0);
  if (con > 0.5) {
    let up = normalize(vec3f(n.x, 1.2, n.z));
    o.sn = vec4f(vec3f(0.88, 0.9, 0.94) * (E0 * min(tRigSun(P), vec3f(1.0)) * vis * (0.08 + 0.4 * saturate(dot(up, L) + 0.25)) / PI + crownAmb(P, up) * mix(0.4, 1.0, ao)), U.d.x);
  } else if (U.b.z > 0.0) {
    let fr = frostOf(I, ao, con);
    o.sn = vec4f(FROST * (E * vis * frostK(c, lam) * mix(0.6, 1.1, side) + amb * occ), fr);
    if (tpl == 0u) { let w = fr * 0.5 * (1.0 - smoothstep(0.003, 0.015, r)); o.d = mix(o.d, o.sn.rgb, w); am *= 1.0 - w; }
  }
  // air as an affine map, applied per fragment
  let aq = tAirLT(P);
  o.air = aq.rgb;
  o.d = (o.d + am) * aq.w; o.sn = vec4f(o.sn.rgb * aq.w, o.sn.w);
  return o;
}
fn sAlpha(i: SO, t: vec4f) -> f32 {
  if (i.k.x < 0.5) { let f = 0.9; return max(min(i.uv.x + f, i.uv.y) - max(i.uv.x - f, -i.uv.y), 0.0) / 1.8 * i.uv.z; }
  let a = 1.0 - pow(1.0 - min(t.a, 0.995), i.k.y);
  if (i.k.w < -0.5) { return mix(a, smoothstep(0.06, 0.75, a), (-i.k.w - 1.0) * (1.0 - 0.6 * i.uv.z)); }
  // hold the line of each twig and clear the haze between
  if (i.k.w > 0.5) { return mix(a, smoothstep(0.12, 0.8, a), i.k.z); }
  return mix(a, saturate((a - 0.05) * 1.5), 0.5 * (1.0 - i.uv.w));
}
@fragment fn fs(i: SO) -> @location(0) vec4f {
  let tpl = u32(i.k.x + 0.5);
  let t = textureSampleBias(atlas, linearSmp, tileUV(max(tpl, 1u), i.uv.xy), select(mix(-1.2, -0.5 * (1.0 - i.uv.z), U.l.w), -0.4, i.k.w < -0.5));
  let fdx = length(vec2f(dpdx(i.uv.x), dpdy(i.uv.x)));
  if (i.k.w < -9.5) {
    if (i.k.w < -10.5) {
      let a1 = max(min(i.uv.x + 0.9, i.uv.y) - max(i.uv.x - 0.9, -i.uv.y), 0.0) / 1.8 * i.uv.z;
      if (a1 < 0.006) { discard; }
      let e1 = smoothstep(-0.2, 0.9, i.uv.x * i.uv.w / max(i.uv.y, 0.5));
      return vec4f((i.d + i.sn.rgb * e1 + i.air) * a1, a1);
    }
    let px = clamp(fdx, i.uv.z * 0.5, i.uv.z * 3.0);
    let b = fnBundle(i.uv.xy, px, u32(i.k.x + 0.5), i.k.y, i.k.z, i.fx.xyz, i.sn.w, U.p.z);
    let a2 = b.x * i.fx.w;
    if (a2 < 0.006) { discard; }
    return vec4f((i.d * b.z + i.sn.rgb * b.y + i.air) * a2, a2);
  }
  let a = sAlpha(i, t);
  if (a < 0.006) { discard; }
  var c = i.d;
  if (tpl > 0u) {
    let inv = 1.0 / max(t.a, 1e-3);
    if (i.k.w < -0.5) {
      // gold picks out single twigs and their tips
      let w = t.g * inv;
      c = c * mix(1.0, t.r * inv * 2.0 * mix(0.75, 1.25, t.b * inv), 1.3) + i.sn.rgb * (0.4 + 2.8 * w * w);
    }
    else {
    c *= t.r * inv * 2.0 * mix(0.7, 1.3, t.b * inv);
    let g = t.g * inv; c = mix(c, i.sn.rgb, saturate(select(g * 1.6, g, i.k.w > 0.5) * i.sn.w));
    }
  }
  c += i.air;
  return vec4f(c * a, a);
}
`;

export const STRAND = CW_.patchStrand(STRAND0);

export const STRAND_SH = /* wgsl */ `
struct HO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) k: vec4f };
@vertex fn vsH(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> HO {
  var o: HO; let id = vi >> 2u; let g = strands[id]; let D = draws[ii]; let I = insts[D.i];
  let q = vec2f(f32((vi >> 1u) & 1u), f32(vi & 1u) * 2.0 - 1.0);
  let tpl = g.c.y & 255u; let gain = f32(g.c.y >> 24u) / 255.0 * 4.0;
  let A = archs[u32(I.c.w)]; let con = A.e.z;
  let pa = ipos(I, g.a.xyz); let pb = ipos(I, g.b.xyz); let T = normalize(pb - pa + vec3f(0, 1e-6, 0));
  let L = frame.sunDir.xyz; let m = sMode(g);
  var S = cross(T, L); S = S / max(length(S), 1e-5);
  if (m >= 2u) { S = irot(I, unpack4x8snorm(g.c.w).xyz); }
  var r = mix(g.a.w, g.b.w, q.x) * I.a.w; let tx = shadowPass.cascade.y;
  let comp = select(1.0, 1.0 / max(D.keep, 0.1), D.x > 0.5);
  let h = hashUf(id * 7919u + u32(I.c.x * 65536.0));
  if (tpl == 0u) {
    r *= min(comp, 2.0);
    if (r < tx * 0.6) { if (h * tx * 0.6 > r) { o.pos = vec4f(0, 0, -2, 1); return o; } r = tx * 0.6; }
    o.k = vec4f(0.0);
  } else {
    let k = gain * comp * mix(U.d.y * U.b.w, 1.0, con);
    let lod = log2(max(1.0, 256.0 * tx / (2.0 * r)));
    o.k = vec4f(f32(tpl), k, max(lod, 1.5), h * 64.0);
  }
  o.uv = sUV(g, q);
  o.pos = shadowPass.viewProj * vec4f(mix(pa, pb, q.x) + S * q.y * r, 1.0);
  return o;
}
@fragment fn fsH(i: HO) {
  if (i.k.x > 0.5) {
    let t = textureSampleLevel(atlas, linearSmp, tileUV(u32(i.k.x + 0.5), i.uv), i.k.z).a;
    let a = 1.0 - pow(1.0 - min(t, 0.99), i.k.y);
    // threshold fixed to the spray, in cells about a shadow texel wide
    let cells = 256.0 / exp2(i.k.z);
    let c = floor(i.uv * vec2f(cells, cells * 2.0)) + i.k.w;
    if (a < hash12(c) * 0.98 + 0.01) { discard; }
  }
}
`;

export const IMPOSTOR = /* wgsl */ `
struct IO {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec4f,                      // two views, atlas space
  @location(1) @interpolate(flat) k: vec4f,    // layer, gain, lod, blend
  @location(2) @interpolate(flat) vw: vec4f,   // self-vis weights, frost
  @location(3) dl: vec4f,                      // direct per unit albedo at this height, ext vis
  @location(4) @interpolate(flat) am: vec4f,   // ambient per unit albedo, conifer
  @location(5) @interpolate(flat) air: vec4f,
  @location(6) @interpolate(flat) fr: vec4f,   // frost direct per unit vis, self share
  @location(7) vel: vec2f,
};
fn impUV(A: Arch, lp: vec3f, i: f32, j: f32) -> vec2f {
  let D = impDir(i, j); let Rt = impRight(i); let Up = cross(D, Rt); let hf = impHalf(A, j);
  let n = vec2f(dot(lp, Rt), dot(lp, Up)) / hf;
  return (vec2f(i, j) + clamp(vec2f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5), vec2f(0.003), vec2f(0.997))) / vec2f(NA, NE);
}
fn impV(vi: u32, ii: u32, lit: bool) -> IO {
  var o: IO; let Dr = draws[ii]; let I = insts[Dr.i]; let A = archs[u32(I.c.w)];
  var q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  let C = ipos(I, A.c.xyz);
  let toC = frame.camPos.xyz - C; let dist = length(toC); let V = toC / dist;
  let lv = iinv(I, V);
  var az = atan2(lv.z, lv.x) / 6.2831853 * NA; az = az - floor(az / NA) * NA;
  var j = clamp(round(asin(clamp(lv.y, -1.0, 1.0)) / 0.6), 0.0, NE - 1.0);
  var i0 = floor(az); var i1 = (i0 + 1.0) % NA;
  let pxW = max(mix(dot(-toC, frame.camFwd.xyz), dist, 0.5), 0.1) * U.a.x;
  let hw = A.c.w * I.a.w * I.c.z;
  let lod = log2(max(pxW / (2.0 * hw / ${IMP.W}.0), 0.25));
  var sa = smoothstep(0.4, 0.6, az - i0);
  var side = abs(V.y) < 0.3;
  if (Dr.keep > 8.0) {
    // one view held for the whole shot
    let code = Dr.keep - 16.0; side = code < 60.0; let cj = code - select(64.0, 0.0, side);
    j = floor(cj / 16.0 + 0.01); i0 = floor(cj - j * 16.0 + 0.5); i1 = i0; sa = 0.0;
  } else if (sa > 0.5) { let t = i0; i0 = i1; i1 = t; sa = 1.0 - sa; }
  var Rt = cross(vec3f(0, 1, 0), V); let rl = length(Rt); Rt = select(vec3f(1, 0, 0), Rt / max(rl, 1e-4), rl > 1e-3);
  let Up = cross(V, Rt);
  let ce = sqrt(max(1.0 - V.y * V.y, 0.0));
  let hh = A.e.x * I.a.w * ce + hw * abs(V.y);
  // seen from the side, the lower part of the quad hugs the bole; parts sunk behind the land are cut
  let cut = select(0.0, Dr.x, side);
  let split = max(select(0.0, A.g.x, side), cut);
  if (vi >= 4u) {
    q.y = mix(cut, split, q.y * 0.5 + 0.5) * 2.0 - 1.0;
    let bc = irot(I, vec3f(A.g.z - A.c.x, 0.0, A.g.w - A.c.z)) * I.a.w * I.c.z;
    q.x = (dot(bc, Rt) + q.x * (A.g.y * I.a.w * I.c.z + 0.1)) / hw;
  } else { q.y = mix(split, 1.0, q.y * 0.5 + 0.5) * 2.0 - 1.0; }
  let off = Rt * q.x * hw + Up * q.y * hh;
  let W = C + off;
  let lo = iinv(I, off - vec3f(I.b.z, 0.0, I.b.w) * off.y) / (I.a.w * vec3f(I.c.z, 1.0, I.c.z));
  o.uv = vec4f(impUV(A, lo, i0, j), impUV(A, lo, i1, j));
  let con = A.e.z;
  o.k = vec4f(A.e.y, mix(U.b.w * (1.0 - I.e.w) * (1.0 + 0.3 * U.b.z) * U.e.y * mix(0.9, 1.1, smoothstep(120.0, 500.0, dist)), 1.0 + 0.5 * (U.e.y - 1.0), con) * Dr.fade * (1.0 - I.e.w), clamp(lod, -4.0, 4.0), sa);
  o.pos = frame.viewProj * vec4f(W + V * min(hw * 0.5, dist * 0.5), 1.0);
  if (!lit) { o.vel = staticVelocity(W); return o; }
  let cc = ipos(I, A.f.xyz);
  let b = beyond(cc);
  let L = frame.sunDir.xyz;
  let u = (W.y - I.a.y) / max(I.e.x, 1.0);
  var e = 1.0;
  if (b < 1.0) { e = tSunVis(I.a.xyz + vec3f(0, I.e.x * clamp(u, 0.15, 0.85), 0) + L * (0.2 + I.e.y * 0.2), clamp(I.e.y * 0.5, 0.3, 2.0), true) * mix(1.0, mix(1.0, tStandVis(I, u * I.e.x), U.c.w), 0.55 * smoothstep(25.0, 60.0, length(cc.xz))); e = tTop(I.a.xyz + vec3f(0, I.e.x * 0.8, 0), e, u); }
  if (b > 0.0) { e = mix(e, tRigOpen(cc, mix(1.0, tStandVis(I, u * I.e.x), U.c.w)) * tKey(cc), b); }
  let ambS = crownAmb(cc, normalize(vec3f(V.x, 0.6, V.z)));
  let c = dot(V, L); let ph = acos(clamp(c, -1.0, 1.0));
  let lam = (sin(ph) + (PI - ph) * c) / PI;
  let E = tSun() * tRigSun(cc) * tCalm(cc);
  // Depth layers: the nearer ranks sit darker and clearer, and the air gathers with distance.
  let lay = smoothstep(100.0, 1200.0, dist);
  let pa = mix(cc, frame.camPos.xyz, 0.2 * (1.0 - lay) * smoothstep(60.0, 200.0, dist));
  let aq = tAirLT(pa); let a1 = aq.rgb * mix(0.9, 1.1, lay); let T = aq.w;
  let tint = tintOf(I, con);
  o.dl = vec4f(E * crownK(c, lam, 0.68, con) * tint * T, e * (1.0 - I.e.z * U.e.w));
  o.am = vec4f(ambS * tint * T * mix(0.85, 1.05, lay), con);
  o.air = vec4f(a1 + E * crownSheen(c, con) * e * 0.6 * T, T);
  o.vw = vec4f(visW(I), saturate(U.b.z * I.d.w * (1.0 - con) * 0.85));
  o.fr = vec4f(FROST * E * frostK(c, lam) * 0.95 * T, U.c.z);
  if (A.f.w < 0.0) {
    let ak = mix(1.0, U.n.z, 1.0 - smoothstep(120.0, 400.0, dist)); let T2 = mix(1.0, T, ak);
    o.dl = vec4f(cwSun(cc, c) * tint * T2 * 1.3, tStandVis(I, u * I.e.x));
    o.am = vec4f(cwAmb(cc, normalize(vec3f(V.x, 0.6, V.z))) * tint * T2 * mix(vec3f(1.0), vec3f(1.5, 1.6, 1.9), saturate(I.e.z * U.o.x)), -1.0);
    o.air = vec4f(a1 * ak, T2);
    o.vw = vec4f(o.vw.xyz, 0.0);
    o.fr = vec4f(0.0, 0.0, 0.0, U.o.z);
    o.k.y = U.m.z * (1.0 - I.e.w) * (1.0 - I.e.w) * Dr.fade * 1.3;
  }
  return o;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IO { return impV(vi, ii, true); }
@vertex fn vsD(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IO { return impV(vi, ii, false); }
fn impAlpha(a: f32, g: f32) -> f32 { return 1.0 - pow(1.0 - min(a, 0.99), g); }
@fragment fn fs(i: IO) -> @location(0) vec4f {
  let ly = i32(i.k.x);
  let lv = max(i.k.z + 0.25 * U.l.w, 0.0);
  var uv = i.uv.xy; var grain = 1.0;
  var shade = 1.0;
  if (i.k.z < -0.5) {
    // magnified through a long lens: break up texel edges with soft hanging streaks several pixels wide
    let m = 1.0 - smoothstep(-1.5, -0.5, i.k.z);
    let n = textureSampleLevel(noiseTex, repeatSmp, uv * vec2f(12.0, 2.0), 0.0);
    let n2 = textureSampleLevel(noiseTex, repeatSmp, vec2f(uv.x * 22.0 + uv.y * 4.0, uv.y * 4.0), 0.0);
    uv += (n.rg - 0.5) * vec2f(1.2 / ${IMP.NA * IMP.W}.0, 1.2 / ${IMP.NE * IMP.H}.0) * m;
    grain = mix(1.0, 0.7 + 0.7 * smoothstep(0.35, 0.65, n.g * 0.5 + n2.r * 0.5), m);
    shade = mix(1.0, 0.85 + 0.3 * n2.g, m);
  }
  var ta = textureSampleLevel(impA, linearSmp, uv, ly, lv); let ta0 = ta.a;
  if (i.k.w > 0.02) { ta = mix(ta, textureSampleLevel(impA, linearSmp, i.uv.zw, ly, lv), i.k.w); }
  if (ta.a < 0.006) { discard; }
  let tb0 = textureSampleLevel(impB, linearSmp, uv, ly, lv);
  let tb = min(tb0 / max(ta0, 1e-3), vec4f(1.0));
  if (i.am.w < -0.5) {
    let ab = tRigAlb(ta.rgb / ta.a, 0.0);
    let g = dot(tb.xyz, i.vw.xyz);
    let w = smoothstep(0.16, 0.4, ab.g);
    let col2 = ab * i.dl.rgb * i.dl.w * smoothstep(0.1, 0.8, g) * mix(1.0, 0.3, w) + ab * i.am.rgb * mix(0.5, 1.3, tb.a) + i.air.rgb;
    let a0 = impAlpha(ta.a, i.k.y * grain);
    let a2 = mix(a0, smoothstep(0.08, 0.7, a0), i.fr.w * 0.7);
    return vec4f(col2 * a2, a2);
  }
  let alb = tRigAlb(ta.rgb / ta.a, i.am.w);
  let selfV = dot(tb.xyz, i.vw.xyz);
  let sv2 = smoothstep(0.05, 0.9, selfV);
  let vis = i.dl.w * mix(1.0, sv2, i.fr.w) * mix(0.7, 1.2, sv2) * shade;
  let occ = mix(0.48, 1.3, tb.a * tb.a) * shade;
  let am = alb * i.am.rgb * occ;
  var col = alb * i.dl.rgb * vis * mix(1.0, 0.4, smoothstep(0.16, 0.4, alb.g)) + am;
  if (i.vw.w > 0.0) {
    let fr = i.vw.w * mix(0.35, 1.0, smoothstep(0.4, 1.0, tb.a)) * (1.0 - smoothstep(0.25, 0.45, alb.g));
    col = mix(col, i.fr.rgb * vis + FROST * i.am.rgb * occ, fr);
  }
  col += i.air.rgb;
  let a = impAlpha(ta.a, i.k.y * grain);
  return vec4f(col * a, a);
}
@fragment fn fsD(i: IO) -> @location(0) vec2f {
  var ta = textureSampleLevel(impA, linearSmp, i.uv.xy, i32(i.k.x), max(i.k.z, 0.0)).a;
  if (i.k.w > 0.02) { ta = mix(ta, textureSampleLevel(impA, linearSmp, i.uv.zw, i32(i.k.x), max(i.k.z, 0.0)).a, i.k.w); }
  if (impAlpha(ta, i.k.y) < 0.4) { discard; }
  return i.vel;
}
`;

export const IMP_SH = /* wgsl */ `
struct IH { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) k: vec4f };
@vertex fn vsH(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IH {
  var o: IH; let I = insts[draws[ii].i]; let A = archs[u32(I.c.w)];
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u));
  let lv = iinv(I, frame.sunDir.xyz);
  var az = round(atan2(lv.z, lv.x) / 6.2831853 * NA); az = az - floor(az / NA) * NA;
  let D = impDir(az, 0.0); let Rt = impRight(az); let hf = impHalf(A, 0.0);
  let lp = A.c.xyz + Rt * (q.x * 2.0 - 1.0) * hf.x + vec3f(0, (q.y * 2.0 - 1.0) * hf.y, 0);
  o.pos = shadowPass.viewProj * vec4f(ipos(I, lp), 1.0);
  o.uv = vec2f((az + q.x) / NA, (1.0 - q.y) / NE);
  o.k = vec4f(A.e.y, mix(U.d.y * U.b.w * 1.5, 1.0, A.e.z), I.c.x * 50.0, 0.0);
  return o;
}
@fragment fn fsH(i: IH) {
  let t = textureSampleLevel(impA, linearSmp, i.uv, i32(i.k.x), 1.0).a;
  let a = 1.0 - pow(1.0 - min(t, 0.99), i.k.y);
  if (a < hash12(floor(i.uv * vec2f(512.0, 288.0)) + i.k.z) * 0.98 + 0.01) { discard; }
}
`;
