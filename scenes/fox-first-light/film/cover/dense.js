import { storageBuffer, uniformBuffer, shader, indexBuffer, texture } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE, HDR_FORMAT } from '../../engine/renderer.js';
import { lodOf } from '../lod/core.js';
import { footprint, viewOf } from '../lod/build.js';
import { buildDense, VW, HWB, hwBin } from './dense-gen.js';

export const DENSE_LOOK = {
  dense: 1,
  denseDensity: 1.15,
  denseReach: 1,
  denseWide: 1,
  denseLight: 1,
  denseGain: 1,
  denseGlow: 1,
  denseWood: 1,
  denseAir: 1,
  denseFrost: 1,
  denseBody: 0.85,
  denseWarm: 1,
  denseTufts: 1,
  denseFoot: 1,
  denseClear: 1,
  denseFore: 1,
  denseGrow: 1,
  denseShade: 1,
  denseZ: 1,
};

const MINPX = 0.5;
const BUDGET = 290000;

const FIT = 1.15;
const MAXSEG = 98304,
  MAXDRAW = 1024,
  MAXWORK = 4096,
  DW = 24,
  SEGB = 80;
const SKIP = new Set(['debris', 'juniper', 'branch', 'twigs', 'litter', 'hummock']);

const APPROACH = [
  [-6.97, 6.6, 44.57, -0.7, 1.6, -15.1],
  [-4.97, 5.42, 30.66, -0.7, 1.6, -15.1],
  [-3.56, 4.52, 19.99, -0.7, 1.6, -15.1],
  [-2.58, 3.82, 11.8, -0.7, 1.6, -15.1],
  [-1.89, 3.27, 5.52, -0.69, 1.58, -15.1],
  [-1.4, 2.82, 0.71, -0.67, 1.53, -15.1],
  [-1.06, 2.43, -2.98, -0.63, 1.45, -15.1],
  [-0.81, 2.09, -5.81, -0.59, 1.36, -15.09],
  [-0.62, 1.81, -7.98, -0.54, 1.25, -15.09],
  [-0.49, 1.56, -9.64, -0.49, 1.15, -15.09],
  [-0.4, 1.35, -10.91, -0.45, 1.04, -15.09],
  [-0.33, 1.18, -11.89, -0.41, 0.96, -15.08],
  [-0.29, 1.05, -12.63, -0.38, 0.89, -15.08],
  [-0.28, 0.97, -13.21, -0.36, 0.85, -15.08],
  [-0.28, 0.93, -13.65, -0.36, 0.85, -15.08],
  [-0.28, 0.9, -13.98, -0.36, 0.85, -15.08],
];
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function errorsOf(A) {
  const w = A.levels[0].wid,
    wood = A.under === 1 || (!A.fine && A.top > 0.6 && w > 0.0028);
  const f = wood ? Math.min(0.0045, Math.max(0.003, w * 0.65)) : Math.min(0.003, Math.max(0.0022, w * 1.1));
  const tall = Math.min(1.6, 0.8 + A.top * 0.8);
  const g = A.form || A.group === 'mat' ? 1 : wood ? 0.8 : 0.7;
  return { e1: f * g * (wood ? 0.45 : 0.6), e2: f * (wood ? 0.85 : 1.0), eh: Math.max(f * 2.6, 0.0065) * tall };
}

const SHARED = /* wgsl */ `
struct CvSeg { a: vec4f, b: vec4f, c: vec4f, d: vec4u, e: vec4u };
// a: A, depth push   b: B, glow r   c: colour, glow g   d: vel, amb+direct, frost rg, frost b+sun   e: glow b + height, flags, 0, 0
`;

const EMIT_PRE =
  SHARED +
  /* wgsl */ `
@group(2) @binding(4) var<storage, read_write> cvOut: array<CvSeg>;
@group(2) @binding(5) var<storage, read> cvMap: array<u32>;
var<private> cvSlot: u32;
fn cvDrop(I: CInst, g: CSeg, id: u32, seg: u32) -> bool {
  var q = g; let m = cvMap[seg];
  if (m != 0u) { q.d.w = (m & 0xffffu) << 16u; }
  return cDrop(I, q, id, seg, false);
}
`;
const EMIT_POST = /* wgsl */ `
  {
    var o: CvSeg;
    let col = clamp(s.col, vec3f(0.0), vec3f(24.0));
    // foreground plants that their ribbons keep out of the depth buffer sit just in front of what lies behind
    var push = 0.0;
    if ((W.a.z & 0x100u) != 0u && cc.w > 0.1) {
      let pm = toPx(cc);
      let zb = min(sceneDepthAt(pm), min(min(sceneDepthAt(pm + vec2f(6.0, 0.0)), sceneDepthAt(pm - vec2f(6.0, 0.0))), min(sceneDepthAt(pm + vec2f(0.0, 6.0)), sceneDepthAt(pm - vec2f(0.0, 6.0)))));
      let want = min(zb - 0.08 - 0.01 * zb, max(cc.w, cu2.k.z));
      push = max(want - cc.w, 0.0);
    }
    let dsh = saturate(sLum(dir) / max(sLum(am + dir), 1e-5));
    let sunv = saturate(sh * mix(T1, 1.0, 0.45));
    let fc = clamp(vec3f(0.88, 0.91, 0.96) * (amb * mix(ao, 1.0, 0.5) * 1.25 + sun * mix(T1, 1.0, 0.3) * (0.16 + 0.2 * pow(saturate(ct), 4.0))), vec3f(0.0), vec3f(24.0));
    // warm light carried through thin straw, in proportion to the light the strand already has
    let hue = col / max(sLum(col), 1e-4);
    let sh0 = sunC / max(sLum(sunC), 1e-4);
    let gw = mix(mix(hue, vec3f(1.0), 0.3), vec3f(1.18, 1.0, 0.76) * mix(vec3f(1.0), sh0, 0.4), 0.55);
    let back = 0.3 + 0.7 * pow(saturate(ct * 0.7 + 0.45), 2.0);
    let glow = clamp(gw / max(sLum(gw), 1e-4) * min(sLum(col) * 1.6, litSnow * 0.6) * (0.25 + 0.75 * sunv) * back * mix(0.4, 1.0, hgt), vec3f(0.0), vec3f(24.0));
    o.a = vec4f(A, push); o.b = vec4f(B, glow.r); o.c = vec4f(col, glow.g);
    o.d = vec4u(pack2x16float(s.vel), pack2x16float(vec2f(s.amb, dsh)), pack2x16float(fc.rg), pack2x16float(vec2f(fc.b, sunv)));
    o.e = vec4u(pack2x16float(vec2f(glow.b, hgt)), 1u | select(0u, 2u, isSnow) | select(0u, 4u, under) | select(0u, 8u, isWood), pack2x16float(vec2f(1.0 - exp(-max(s.tau, 0.0)), (1.0 - exp(-max(s.tau, 0.0))) / max(min(cm.w, 1.0), 0.05))), pack2x16float(vec2f(min(litSnow, 60.0), sh)));
    cvOut[cvSlot] = o;
  }
`;
function emitVariant(src) {
  const rep = (a, b) => {
    if (!src.includes(a)) throw new Error('dense cover: missing ' + a);
    src = src.replace(a, b);
  };
  rep('let n64 = u32(cu2.a.x); let n8 = u32(cu2.a.y);', 'let n64 = u32(cu2.n.z); let n8 = 0u;');
  rep('let agg = (W.a.z & 0x100u) != 0u;', 'let agg = false;');
  rep(
    'ribSlot = ((W.a.z >> 9u) & 0x3fffffu) + lane; if (ribSlot >= u32(cu.res.w)) { return; }',
    'cvSlot = ((W.a.z >> 9u) & 0x3fffffu) + lane;',
  );
  rep('if (cDrop(I, g, W.a.x, W.a.y + lane, agg)) { return; }', 'if (cvDrop(I, g, W.a.x, W.a.y + lane)) { return; }');
  const i = src.indexOf('if (cc.w < -ext3) { return; }'),
    j = src.indexOf('let d = B - A; let len = length(d);');
  if (i < 0 || j < 0) throw new Error('dense cover: culling block');
  src =
    src.slice(0, i) +
    'let fk = unpack4x8snorm(g.d.x).w; let cr0 = select(0.0, 1.0, fk > 0.1 && fk < 0.4);\n' +
    src.slice(j);
  const k = src.lastIndexOf('emit(s);');
  return src.slice(0, k) + EMIT_POST + src.slice(k + 8);
}

const DRAW =
  SHARED +
  /* wgsl */ `
struct CvU { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
// a: strength, mode, self, light   b: gain, glow, frost, wide   c: px per metre at 1 m, wood gain, class offset, warmth   d: shading on, foreground warmth, 0, 0
struct CvDraw { a: vec4u, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f };
// f: height kept, lean x, lean z, 0
// a: inst, seg base, first source seg, flags   b: keep, widen, handoff, relax
// c: mean sun, mean ao, mean tone, level   d: seed lo, seed hi, band, growth of added parts   e: air, layers, 1 for tufts in front of the subject, body
@group(2) @binding(2) var<storage, read> cvSeg: array<CSeg>;
@group(2) @binding(3) var<storage, read> cvV: array<vec4u>;
@group(2) @binding(4) var<storage, read> cvS: array<CvSeg>;
@group(2) @binding(5) var<storage, read> cvD: array<CvDraw>;
@group(2) @binding(6) var<uniform> cvU: CvU;
@group(2) @binding(7) var cvBg: texture_2d<f32>;
fn cvN(v: vec3f) -> vec3f { return v * inverseSqrt(max(dot(v, v), 1e-14)); }
fn cvLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
struct CvO {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) col: vec4f,    // colour, height share
  @location(3) uv: vec4f,     // across, along, tone, ao
  @location(4) lt: vec4f,     // direct share, sun seen, fine sun, frost
  @location(5) fc: vec4f,     // frost colour, relax
  @location(6) tg: vec4f,     // tangent, half width in px
  @location(7) gl: vec4f,     // light through the straw
  @location(8) @interpolate(flat) ex: vec4u,   // kind|flags, vel, amb+level, seed
  @location(9) @interpolate(flat) air: vec4f,   // air, layers, body, lit snow
};
@vertex fn vsCv(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> CvO {
  var o: CvO; o.pos = vec4f(0, 0, -1, 1);
  let D = cvD[ii];
  let v0 = cvV[vi * 2u]; let v1 = cvV[vi * 2u + 1u];
  let seg = v0.w & 0xffffu; let t = f32((v0.w >> 16u) & 255u) / 255.0; let kind = (v0.w >> 24u) & 15u; let strip = ((v0.w >> 28u) & 1u) == 1u; let grown = v0.w >> 29u;
  let S = cvS[D.a.y + seg];
  if ((S.e.y & 1u) == 0u) { return o; }
  let el = unpack4x8unorm(v1.w); let at = unpack4x8unorm(v1.y);
  // each element belongs to one level while two overlap
  if (el.y < D.d.x || el.y >= D.d.y) { return o; }
  var live = saturate((D.b.x - el.x) / D.d.z);
  // handing back to the ribbons, element by element
  if (D.b.z > 0.0) { let h = fract(el.y * 7.31 + 0.13); live *= saturate((h * 0.75 + 0.25 - D.b.z) / 0.25); }
  // grown blades and stalks differ from plant to plant, and give way where the fox passes
  var gsc = 1.0; var gcs = vec2f(1.0, 0.0);
  if (grown > 0u) {
    let gs = cinst[D.a.x].c.w;
    let h1 = fract(sin(f32(grown) * 12.9898 + gs * 78.233) * 437.5453);
    let h2 = fract(h1 * 17.31 + 0.37);
    gsc = mix(0.65, 1.2, h1);
    live *= saturate((D.d.w * 1.3 - h2) / 0.3);
    let an = (h2 - 0.5) * 0.9;
    gcs = vec2f(cos(an), sin(an));
  }
  if (live <= 0.02) { return o; }
  let I = cinst[D.a.x]; let g = cvSeg[D.a.z + seg];
  let gh = unpack2x16float(S.e.x);
  let off0 = bitcast<vec3f>(v0.xyz);
  let anc = mix(g.a.xyz, g.b.xyz, t);
  let base = mix(S.a.xyz, S.b.xyz, t);
  let relax = D.b.w;
  let str = cvU.a.x;
  var k = D.b.y * cvU.b.w;
  if (kind == 0u || kind == 7u) { k *= mix(1.0, 0.85, relax * D.e.z); }
  // added snow and frost crystals grow in with the strength
  if (kind == 5u && (S.e.y & 2u) == 0u) { k *= saturate(cvU.b.z * str) * (1.0 - relax); if (k < 0.05) { return o; } }
  let hw0 = el.w * el.w * 0.03;
  let vd = max(viewDepth(base), 0.05);
  let mpp = vd / cvU.c.x;
  // what the ribbon left see-through, the solid part gives back in girth
  let opq = unpack2x16float(S.e.z).x;
  k *= mix(mix(clamp(unpack2x16float(S.e.z).y, 0.5, 1.1), 1.0, saturate(D.e.w)), mix(0.6, 1.0, opq), D.e.z);
  // thin parts keep most of a pixel so they hold still; the plant thins to pay for it
  let hpx0 = hw0 * I.a.w * k / mpp;
  let minpx = ${MINPX.toFixed(2)};
  var cover = 1.0;
  if (hpx0 < minpx && hpx0 > 1e-4 && kind != 5u) { let inf = min(minpx / hpx0, 2.5); k *= inf; cover = mix(1.0, 1.0 / inf, 0.6 * saturate(D.e.w)); }
  k *= live;
  var off = off0;
  let ol = length(off0);
  if (!strip && ol > 1e-7) {
    // widen the girth, not the reach of a part that stands off its strand
    let girth = min(ol, hw0 * 1.6 + 0.0005);
    if (k >= 1.0) { off = off0 * (1.0 + (k - 1.0) * girth / ol); } else if (live < 1.0) { off = off0 * k; } else { off = off0 * (1.0 + (k - 1.0) * girth / ol); }
  }
  let p0 = cPos(I, anc);
  var lp = anc + off;
  var nl = octDecode(unpack2x16snorm(v1.x));
  if (grown > 0u) {
    lp = vec3f(gcs.x * lp.x - gcs.y * lp.z, lp.y, gcs.y * lp.x + gcs.x * lp.z) * gsc;
    nl = vec3f(gcs.x * nl.x - gcs.y * nl.z, nl.y, gcs.y * nl.x + gcs.x * nl.z);
  }
  var wp = base + (cPos(I, lp) - p0);
  // held low in front of a hero trunk, or leaned off the fox's head
  if (D.f.w > 0.5) { let rel = wp - I.a.xyz; let up = max(rel.y, 0.0); wp = I.a.xyz + vec3f(rel.x + D.f.y * up, rel.y * D.f.x, rel.z + D.f.z * up); }
  var n = cvN(cRot(I, vec3f(nl.x, nl.y / max(I.c.z, 0.2), nl.z)));
  var T = cvN(S.b.xyz - S.a.xyz + vec3f(0.0, 1e-6, 0.0));
  let x = at.x * 2.0 - 1.0;
  if (strip) {
    T = n; let V = cvN(frame.camPos.xyz - wp); let sd = cvN(cross(T, V) + vec3f(1e-7, 0.0, 0.0));
    wp += sd * x * hw0 * I.a.w * k;
    n = cvN(cvN(V - T * dot(V, T)) + sd * x * 0.9);
  }
  let ext = unpack4x8unorm(I.d.y);
  let sv = unpack4x8unorm(v1.z); var sv4 = array<f32, 4>(sv.x, sv.y, sv.z, sv.w);
  let az = fract(ext.z) * 4.0; let ai = u32(az) & 3u;
  let fine = mix(sv4[ai], sv4[(ai + 1u) & 3u], fract(az));
  let ad = unpack2x16float(S.d.y); let fb = unpack2x16float(S.d.w);
  o.wp = wp; o.n = n;
  o.col = vec4f(S.c.rgb, gh.y);
  let gl = length(g.b.xyz - g.a.xyz);
  let along = select(at.y * 2.0, f32(g.d.w & 0xffffu) * 0.001 + t * gl, (kind == 0u || kind == 1u || kind == 3u) && ol < 0.02);
  o.uv = vec4f(x, along, at.z * 2.0 / D.c.z, at.w / D.c.y);
  o.lt = vec4f(ad.y, fb.y, clamp(fine / max(D.c.x, 0.2), 0.0, 2.0), el.z);
  o.fc = vec4f(unpack2x16float(S.d.z), fb.x, relax);
  o.tg = vec4f(T, max(hpx0, minpx));
  o.gl = vec4f(S.b.w, S.c.w, gh.x, cover); o.air = vec4f(D.e.xy, D.e.w, unpack2x16float(S.e.w).x);
  if (D.a.w == 1u) { o.air.z = -max(D.e.w, 0.001); }
  o.ex = vec4u(kind | (S.e.y << 4u) | (select(0u, 1u, strip) << 8u) | (u32(clamp(at.w, 0.0, 1.0) * 255.0) << 16u), S.d.x, pack2x16float(vec2f(ad.x, D.c.w)), bitcast<u32>(fract(el.y + I.c.w * 0.37)));
  var cp = frame.viewProj * vec4f(wp, 1.0);
  if (S.a.w > 0.0) { cp.z = cp.z * cp.w / (cp.w + S.a.w); }
  o.pos = cp;
  return o;
}
fn cvVis(per: f32, m: f32) -> f32 { return smoothstep(2.5, 7.0, per / max(m, 1e-6)); }
// The ribbons lay their light over what stands behind and hide only their ambient share of it, layer upon
// layer. The solid stem gives the same sum, so brush keeps its brightness and the wood shows through it.
fn cvOver(c: vec3f, amb: f32, air: vec2f, px: vec2f) -> vec4f {
  if (air.x <= 0.0) { return vec4f(c, amb); }
  let bg = textureLoad(cvBg, vec2i(px), 0);
  let T = pow(1.0 - amb, air.y);
  let w = (1.0 - T) / amb;
  let o = vec4f(min(c * w + bg.rgb * T, vec3f(32.0)), amb * w + bg.a * T);
  return mix(vec4f(c, amb), o, air.x);
}
@fragment fn fsCv(i: CvO) -> GOut {
  let kind = i.ex.x & 15u; let fl = (i.ex.x >> 4u) & 15u;
  let V = cvN(frame.camPos.xyz - i.wp); let L = frame.sunDir.xyz; let T = cvN(i.tg.xyz);
  var n = cvN(i.n);
  let flat_ = kind == 0u || kind == 7u;
  if (flat_ && dot(n, V) < 0.0) { n = -n; }
  let ax = unpack2x16float(i.ex.z);
  let mpp = max(viewDepth(i.wp), 0.05) / cvU.c.x;
  let n0 = cvN(V - T * dot(V, T) + vec3f(0.0, 0.2, 0.0));
  var o: GOut;
  o.vel = unpack2x16float(i.ex.y);
  o.normal = vec4f(octEncode(cvN(mix(n0, n, 0.35))), 0.7, select(0.6, 1.0, kind == 5u) + cvU.c.z);
  let amb = 0.02 + 0.96 * saturate(ax.x);
  if (cvU.a.y > 0.5) {
    let ao = f32((i.ex.x >> 16u) & 255u) / 255.0;
    o.color = cvOver(lodShade(cvU.a.y, ax.y, i.wp, n, mix(0.35, 1.0, ao), i.col.rgb), amb, i.air.xy, i.pos.xy);
    return o;
  }
  if (cvU.d.x < 0.5) { o.color = cvOver(i.col.rgb, amb, i.air.xy, i.pos.xy); return o; }
  let sd = bitcast<f32>(i.ex.w) * 61.0;
  let x = i.uv.x; let u = i.uv.y; let axx = abs(x);
  let str = cvU.a.x * (1.0 - 0.6 * i.fc.w);
  let wide = smoothstep(0.8, 2.5, i.tg.w);
  let woody = kind == 3u || kind == 4u;
  // surface beneath the geometry
  var k = 1.0; var warm = 0.0; var fr = 0.0; var gloss = 0.0; var thin = 0.0; var edge = 0.0;
  let slow = vnoise(vec2f(u / 0.06, sd));
  let mid = mix(0.5, vnoise(vec2f(u / 0.015, sd + 7.0 + x * 0.7)), cvVis(0.02, mpp));
  let graze = 1.0 - saturate(abs(dot(n, V)));
  if (flat_) {
    thin = 1.0; gloss = 1.0;
    let rib = 1.0 - smoothstep(0.04, 0.22, axx);
    let veins = (sin(x * 14.0 + sd) * 0.5) * smoothstep(3.0, 7.0, i.tg.w);
    let streak = mix(0.5, vnoise(vec2f(x * 3.0 + sd, u / 0.05)), wide);
    k = (0.88 + 0.24 * slow) * (0.93 + 0.14 * mid) * (0.9 + 0.2 * streak) * (1.0 + 0.1 * veins);
    k *= 1.0 + wide * 0.18 * rib;
    edge = mix(0.45, smoothstep(0.35, 1.0, axx), wide);
    warm = smoothstep(0.55, 0.85, vnoise(vec2f(u / 0.1, sd * 1.3))) * 0.6;
    let fz = vnoise(vec2f(u / 0.012, x * 2.0 + sd));
    fr = i.lt.w * saturate(smoothstep(0.5, 0.95, axx) * 0.8 + 0.4 * smoothstep(0.5, 0.8, slow)) * mix(0.6, smoothstep(0.3, 0.7, fz), cvVis(0.012, mpp));
  } else if (kind == 1u) {
    gloss = 1.2; thin = 0.6; edge = graze;
    k = (0.9 + 0.2 * slow) * (0.94 + 0.12 * mid);
    warm = smoothstep(0.6, 0.85, slow) * 0.5;
    fr = i.lt.w * smoothstep(0.4, 0.75, mid * 0.5 + slow * 0.5) * saturate(n.y + 0.6);
  } else if (kind == 2u || kind == 4u) {
    gloss = select(0.6, 1.3, kind == 4u); thin = select(0.6, 0.1, kind == 4u); edge = select(graze, mix(0.4, graze, wide), kind == 4u);
    // overlapping glumes or bud scales
    let sc = fract(u / 0.022 + x * 0.35);
    k = mix(1.0, 0.8 + 0.38 * sc, cvVis(0.006, mpp));
    warm = select(0.3, 0.9, kind == 4u);
    fr = i.lt.w * select(saturate(n.y * 0.8 + 0.3) * 0.7, 0.8 + 0.3 * saturate(n.y + 0.3), kind == 4u);
  } else if (kind == 3u) {
    gloss = 0.7; thin = 0.0; edge = mix(0.4, graze, wide);
    // bark: furrows along the stem, lenticels across it, paler scuffs
    let fur = mix(0.5, vnoise(vec2f(x * 4.0 + sd, u / 0.05)), wide);
    let per = 0.014; let ph = u / per + sd; let hc = hash11(floor(ph) + sd * 0.71);
    let f = fract(ph) - 0.5; let w = clamp(mpp / per, 0.1, 0.4);
    let lent = step(0.55, hc) * (1.0 - smoothstep(w * 0.5, w * 1.5, abs(f))) * (0.15 / max(w, 0.15)) * cvVis(0.014, mpp) * (1.0 - smoothstep(0.2, 0.6, abs(x - (hc - 0.78) * 3.5)));
    k = (0.8 + 0.4 * slow) * (0.88 + 0.24 * mid) * (0.8 + 0.4 * fur) * (0.97 + 1.0 * lent);
    n = cvN(n + cross(T, n) * (fur - 0.5) * 0.8 * wide);
    warm = smoothstep(0.55, 0.8, slow) * 0.6;
    // frost gathers on a few tips, heaviest on their upper side
    fr = i.lt.w * (0.65 + 0.35 * mid) * (0.7 + 0.5 * saturate(n.y + 0.4));
  } else if (kind == 6u) { thin = 1.0; gloss = 0.6; edge = 0.6; }

  // light on the form, as gains about the light the strand already has
  let key = cvN(vec3f(L.x, 0.0, L.z) * 0.8 + vec3f(0.0, 0.75, 0.0));
  let lc = cvU.a.w;
  let gA = clamp(exp2(select(1.1, 1.6, woody) * lc * dot(n - n0, key)), 0.55, 1.9);
  let nl = dot(n, L);
  let refl = saturate(nl * 0.85 + 0.15);
  let thru = saturate(-nl * 0.8 + 0.25) * thin;
  let fine = mix(1.0, clamp(i.lt.z, 0.55, 1.5), saturate(cvU.a.z) * select(0.6, 0.85, woody));
  let gD = clamp(exp2(lc * ((refl + thru) - select(0.5, 0.4, woody)) * select(1.6, 2.4, woody)), select(0.65, 0.45, woody), 2.2) * fine;
  let dsh = clamp(max(i.lt.x, i.lt.y * 0.6), 0.0, 1.0);
  var g = mix(gA, gD, dsh);
  let ao = clamp(i.uv.w, 0.6, 1.4);
  if (woody) {
    // about the light the strand has, so the shrub as a whole keeps its brightness
    let nr = cvN(V - T * dot(V, T));
    let wa = exp2(1.1 * lc * dot(n - nr, key));
    let wd = exp2(1.6 * lc * (dot(n, L) - dot(nr, L)));
    g = clamp(mix(wa, wd, dsh), 0.6, 1.7) * mix(1.0, clamp(i.lt.z, 0.7, 1.4), 0.5 * saturate(cvU.a.z));
  }
  g *= mix(1.0, ao, select(0.6, 0.7, woody)) * i.uv.z * k;
  // sheen along the fibres
  let H = cvN(L + V); let th = dot(T, H);
  let spec = exp(-th * th * 24.0) * gloss * i.lt.y * saturate(nl + 0.3) * saturate(fine);
  var c = i.col.rgb;
  let open = i.air.x;
  let body = saturate(abs(i.air.z));
  let fw = select(0.0, saturate(cvU.d.y), i.air.z < 0.0);
  var cc = c * g * select(cvU.b.x * mix(1.1, 0.9, open), cvU.c.y * mix(0.92, 1.0, body), woody);
  if (!woody) { cc = mix(vec3f(cvLum(cc)), cc, mix(0.85, 1.0, open)); }
  if (body > 0.0) {
    // nearer growth keeps a golden body that reads against the snow, held between shade and lit snow
    let l0 = max(cvLum(cc), 1e-4);
    // pale straw to grey tan, blade by blade
    let straw = mix(mix(vec3f(1.06, 1.0, 0.92), vec3f(1.16, 1.0, 0.8), fract(sd * 0.731)), vec3f(1.32, 0.98, 0.6), 0.5 * fw);
    let gold = select(straw, vec3f(1.3, 0.97, 0.72), woody);
    let hue = mix(c / max(cvLum(c), 1e-4), gold / cvLum(gold), saturate(select(mix(0.8, 0.62, fw), 0.4, woody) * cvU.c.w));
    let sn = max(i.air.w, 1e-3);
    let lf = max(l0 * 1.08, sn * 0.13 * g * cvU.b.x) * mix(1.0, 0.8 * pow(clamp(g, 0.4, 2.0), 0.5), fw);
    let l1 = select(lf, max(l0 * 1.5, sn * 0.13 * g * cvU.c.y), woody);
    let l2 = min(l1, sn * 0.62);
    cc = mix(cc, hue * l2, body);
  }
  cc *= mix(vec3f(1.0), vec3f(1.05, 0.98, 0.9), warm);
  // translucency through the blade and a warm rim along its edges
  let gk = cvU.b.y * saturate(fine * 1.1);
  cc += mix(i.gl.rgb, vec3f(cvLum(i.gl.rgb)) * vec3f(1.1, 1.0, 0.86), 0.6 * body * (1.0 - 0.5 * fw)) * gk * (thin * (0.06 + 0.14 * thru) + edge * select(0.30, 0.2, woody) * (0.5 + 0.5 * saturate(dot(n, L) + 0.6)));
  cc += c * vec3f(1.06, 1.0, 0.92) * spec * select(0.3, 0.15, woody);
  if (body > 0.0) {
    // warm light through thin straw and along the sunward edge, strongest toward the tips
    let sunw = mix(vec3f(1.25, 0.98, 0.72), vec3f(1.45, 0.95, 0.5), 0.5 * fw);
    let tipw = mix(0.35, 1.0, smoothstep(0.1, 0.8, i.col.w));
    let backw = 0.45 + 0.55 * saturate(dot(-V, L) * 0.8 + 0.5);
    let amt = select(thin * (0.03 + 0.08 * thru) + edge * 0.12, edge * 0.12 + 0.02, woody) * select(1.0, 1.3, kind == 2u || kind == 6u);
    cc += sunw * i.air.w * amt * tipw * backw * (0.35 + 0.65 * i.lt.y) * gk * body * (0.6 + 0.8 * fract(sd * 0.37));
  }
  c = max(mix(c, cc, str), vec3f(0.0));
  let fcol = i.fc.rgb * clamp(0.75 + 0.45 * n.y + 0.4 * refl * i.lt.y, 0.5, 1.5);
  if (kind == 5u) {
    c = select(fcol, i.col.rgb * clamp(0.8 + 0.35 * n.y + 0.3 * refl * i.lt.y, 0.6, 1.4), (fl & 2u) != 0u);
  } else {
    let rime = select(body * (1.0 - 0.4 * fw) * smoothstep(0.55, 1.0, i.col.w) * (0.25 + 0.5 * edge) * step(0.5, fract(sd * 0.193)), 0.0, woody);
    c = mix(c, max(fcol, c), saturate(max(fr, rime) * cvU.b.z * str) * select(0.6, 0.85, woody));
  }
  o.color = cvOver(clamp(c, vec3f(0.0), vec3f(24.0)), amb, i.air.xy, i.pos.xy);
  // a blade held wider than it is gives back part of what lies behind, so it holds still in motion
  if (i.gl.w < 0.999) { o.color = mix(textureLoad(cvBg, vec2i(i.pos.xy), 0), o.color, i.gl.w); }
  return o;
}
`;

export function createDense(ctx, H) {
  const r = ctx.renderer,
    dev = r.device,
    L = lodOf(ctx),
    P = H.P,
    arch = H.lib.arch;
  if (!L.loaded || ctx.options?.cover?.dense === false || !H.N) return null;
  const t0 = performance.now();
  const { F, aid, bnd, N, IW } = H;
  const scaleOf = (i) => F[i * IW + 3] * Math.max(1, F[i * IW + 10]);
  const distTo = (i, e) =>
    Math.max(0.1, Math.hypot(bnd[i * 4] - e[0], bnd[i * 4 + 1] - e[1], bnd[i * 4 + 2] - e[2]) - bnd[i * 4 + 3] * 0.3);
  const usable = (A) =>
    A.levels.length && !A.debris && !A.stand && !A.small && !A.flat && !SKIP.has(A.group) && A.levels[0].n < 8000;
  const shotFoot = (S, i) => {
    let b = 1e9;
    const x = bnd[i * 4],
      y = bnd[i * 4 + 1],
      z = bnd[i * 4 + 2],
      rr = bnd[i * 4 + 3];
    for (const c of S.cams) {
      if (c.inF(x, y, z, rr) === -1e9) continue;
      const m = (distTo(i, c.position) * 2 * Math.tan(c.fovY / 2)) / 1080;
      if (m < b) b = m;
    }
    return b / scaleOf(i);
  };
  const plans = H.fixed?.() || null;
  const appr = footprint(
    APPROACH.map((a) => viewOf(a.slice(0, 3), a.slice(3), 30)),
    { margin: 0.3, off: Infinity },
  );
  const any = plans ? null : footprint(L.views(5), { margin: 0.4, off: Infinity });
  const best = new Map();
  for (let i = 0; i < N; i++) {
    const A = arch[aid[i]];
    if (!usable(A)) continue;
    let m = appr(bnd[i * 4], bnd[i * 4 + 1], bnd[i * 4 + 2]) / scaleOf(i);
    if (plans) {
      for (const S of plans) {
        const R = S.rec[i];
        if (R && !R[0].agg) m = Math.min(m, shotFoot(S, i));
      }
    } else m = Math.min(m, any(bnd[i * 4], bnd[i * 4 + 1], bnd[i * 4 + 2]) / scaleOf(i));
    if (m < (best.get(A.id) ?? 1e9)) best.set(A.id, m);
  }
  const want = [...best]
    .map(([id, m]) => [id, m, m / errorsOf(arch[id]).eh])
    .filter((w) => w[2] < 1.1)
    .sort((a, b) => a[2] - b[2]);
  const sunEl = Math.asin(Math.min(0.9, Math.max(0.05, r.sun?.dir?.[1] ?? 0.1)));
  const built = new Array(arch.length).fill(null),
    list = [];
  let nv = 0,
    ni = 0,
    source = 0,
    base = 0;
  const budget = Math.max(L.budget?.cover?.source || 8e5, 1e6) * 0.95;
  for (const [id, m] of want) {
    const A = arch[id],
      E = errorsOf(A);
    let D;
    const from = m > E.e1 * 1.3 ? 1 : 0;
    const cap = Math.min(from ? 30000 : 26000, Math.max(12000, A.levels[0].n * 2 * 16));
    try {
      D = buildDense(H.lib, A, { sunEl, cap, from, foot: m, e1: E.e1, e2: E.e2 });
    } catch (e) {
      console.warn('[cover dense]', A.group, e);
      continue;
    }
    if (!D || !D.levels[from].count) continue;
    if (source + D.levels[from].tris > budget) continue;
    Object.assign(D, E);
    D.layers = A.under ? 1.3 : 1;
    D.v0 = nv;
    D.i0 = ni;
    D.A = A;
    D.foot = m;
    nv += D.nv;
    ni += D.index.length;
    source += D.levels[from].tris;
    base += D.segs * 2;
    built[id] = D;
    list.push(D);
  }
  if (!list.length) return null;
  const verts = new Float32Array(nv * VW),
    index = new Uint32Array(ni),
    map = new Uint32Array(H.lib.nseg);
  for (const D of list) {
    verts.set(D.verts, D.v0 * VW);
    for (let i = 0; i < D.index.length; i++) index[D.i0 + i] = D.index[i] + D.v0;
    map.set(D.map, D.A.levels[0].first);
    D.verts = D.index = D.map = null;
  }
  const vb = storageBuffer(dev, verts, 'coverDenseV'),
    ixb = indexBuffer(dev, index, 'coverDenseI'),
    mb = storageBuffer(dev, map, 'coverDenseMap');
  const mk = (size, label) =>
    dev.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label });
  const segB = mk(MAXSEG * SEGB, 'coverDenseSeg'),
    workB = mk(MAXWORK * 32, 'coverDenseWork'),
    drawB = mk(MAXDRAW * DW * 4, 'coverDenseDraw');
  const wf = new Float32Array(MAXWORK * 8),
    wu = new Uint32Array(wf.buffer),
    df = new Float32Array(MAXDRAW * DW),
    du = new Uint32Array(df.buffer);
  const ubo = uniformBuffer(dev, 64, 'coverDenseU'),
    U = new Float32Array(16);
  const CS = GPUShaderStage.COMPUTE,
    VS = GPUShaderStage.VERTEX,
    VF = VS | GPUShaderStage.FRAGMENT;
  const lay = (spec) =>
    dev.createBindGroupLayout({
      entries: spec.map(([t, v], binding) => ({
        binding,
        visibility: v,
        buffer: { type: t === 'u' ? 'uniform' : t === 'w' ? 'storage' : 'read-only-storage' },
      })),
    });
  const bind = (layout, rs) =>
    dev.createBindGroup({ layout, entries: rs.map((b, binding) => ({ binding, resource: { buffer: b } })) });
  const lE = lay([
    ['u', CS],
    ['r', CS],
    ['r', CS],
    ['r', CS],
    ['w', CS],
    ['r', CS],
  ]);
  const gE = bind(lE, [H.ubo, H.ib, H.sb, workB, segB, mb]);
  const body = emitVariant(H.emitBody({ ...H.hooks, pre: (H.hooks.pre || '') + EMIT_PRE }));
  const kE = dev.createComputePipeline({
    label: 'coverDenseEmit',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, H.core.emitLayout, lE] }),
    compute: { module: shader(dev, H.emitSrc + H.common + H.fib + body, 'coverDenseEmit'), entryPoint: 'emitC' },
  });
  const lD = dev.createBindGroupLayout({
    entries: [...'urrrrru']
      .map((t, binding) => ({
        binding,
        visibility: t === 'u' ? VF : VS,
        buffer: { type: t === 'u' ? 'uniform' : 'read-only-storage' },
      }))
      .concat([{ binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } }]),
  });
  let gD = null,
    bg = null;
  const behind = () => {
    if (bg && bg.width === r.hdr.width && bg.height === r.hdr.height) return;
    bg?.destroy();
    bg = texture(
      dev,
      r.hdr.width,
      r.hdr.height,
      HDR_FORMAT,
      GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
      { label: 'coverDenseBg' },
    );
    gD = dev.createBindGroup({
      layout: lD,
      entries: [H.ubo, H.ib, H.sb, vb, segB, drawB, ubo]
        .map((b, binding) => ({ binding, resource: { buffer: b } }))
        .concat([{ binding: 7, resource: bg.createView() }]),
    });
  };
  const mod = shader(dev, H.lit + H.common + L.wgsl + DRAW, 'coverDense');
  const pD = dev.createRenderPipeline({
    label: 'coverDense',
    layout: r.pipelineLayout([lD]),
    vertex: { module: mod, entryPoint: 'vsCv' },
    fragment: { module: mod, entryPoint: 'fsCv', targets: OPAQUE_TARGETS },
    depthStencil: DEPTH_STATE,
    primitive: { cullMode: 'none' },
  });
  const own = /fn flOn\(\) -> f32 \{ return flP/.test(r.commonWGSL) ? 8 : 0;
  const BAND = 0.12;
  const press = (t, back) => (t > 1 ? 1 + (t - 1) * (0.3 + 1.2 * ss(0, 20, back)) : t);
  function choose(D, i, x0, held, sel) {
    const x = (x0 * (0.92 + 0.16 * (F[i * IW + 11] % 1))) / Math.max(0.05, P.denseReach);
    if (x >= D.eh * (held ? 1 : 1.15)) return null;
    sel.lv = 0;
    sel.mix = 0;
    if (held) sel.lv = x > D.e2 ? 2 : x > D.e1 ? 1 : 0;
    else {
      if (x > D.e2 * 0.85) {
        sel.lv = 1;
        sel.mix = ss(D.e2 * 0.85, D.e2 * 1.1, x);
      } else if (x > D.e1 * 0.85) {
        sel.mix = ss(D.e1 * 0.85, D.e1 * 1.1, x);
      }
      if (sel.mix >= 1) {
        sel.lv++;
        sel.mix = 0;
      }
    }
    if (sel.lv < D.from) {
      sel.lv = D.from;
      sel.mix = 0;
    }
    sel.keep = 1 - 0.45 * ss(D.e1 * 1.2, D.eh, x);
    sel.x = x0;
    sel.xn = x;
    sel.far = ss(D.e2, D.eh, x);
    sel.hand = held ? 0 : ss(D.eh * 0.8, D.eh * 1.15, x);
    sel.relax = ss(D.e2, D.eh * 1.05, x);
    return sel;
  }
  const cutOf = (Lv, keep) => {
    if (keep >= 1) return [Lv.count, 1e9];
    for (const c of Lv.cut) if (c[0] >= keep) return [c[1], c[2]];
    return [Lv.count, 1e9];
  };
  const inside = (v, i) => {
    if (!v.planes) return true;
    const x = bnd[i * 4],
      y = bnd[i * 4 + 1],
      z = bnd[i * 4 + 2],
      rr = bnd[i * 4 + 3];
    for (const p of v.planes) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -rr) return false;
    return true;
  };
  const cand = [];
  for (let i = 0; i < N; i++) if (built[aid[i]]) cand.push(i);
  const shareOf = (Lv, drawn) =>
    drawn < Lv.n ? Lv.cum[Math.min(Lv.n, Math.ceil(drawn))] / Math.max(Lv.A, 1e-12) : Lv.part ? Lv.cum[Lv.n] / Lv.A : 1;
  const HW = Array.from({ length: HWB }, (_, k) => hwBin(k));
  const inflOf = (L, k, mpp) => {
    let s = 0;
    for (let b = 0; b < HWB; b++)
      if (L.bins[b] > 0) s += L.bins[b] * Math.min(2, Math.max(1, (MINPX * mpp) / (HW[b] * k)));
    return s || 1;
  };
  const oldOf = (D, Lv, drawn, gmax, mpp) => {
    let band = 0,
      gain = 1,
      share = shareOf(Lv, drawn);
    if (drawn < Lv.n) {
      band = Math.max(drawn * 0.3, 1);
      gain = Math.min(gmax, H.gainOf(Lv, drawn, band));
      share = 1 / H.gainOf(Lv, drawn, band);
    } else if (Lv.part) gain = Math.min(gmax, Lv.A / Lv.cum[Lv.n]);
    const px = Math.max((Lv.wid * 0.5) / mpp, 1e-3);
    if (D.A.under) {
      const f = gain * P.backFill;
      return share * Math.max(Math.min(Math.max(f, 0.3), Math.max(1, 2.2 / px)), Math.min(f, 1));
    }
    const wid = Math.min(1 + (gain - 1) * P.wid, Math.max(1, (P.maxW * 0.7) / px));
    return share * wid * (1 + 0.12 * Math.min(1, Math.max(0, gain / wid - 1)));
  };
  const massOf = (D, q, lv, old, mpp, body = 0) => {
    const L = D.levels[lv];
    const full = 1 + (D.woody ? 0.9 : 0.6) * body;
    const want = (old * Math.max(0.05, P.denseDensity) * FIT * full) / L.cover;
    let keep = Math.min(1, q.keep * Math.min(1, old * 1.15 * full + 0.1));
    let k = 1;
    for (let it = 0; it < 2; it++) {
      const need = want / inflOf(L, k, mpp);
      k = need / keep;
      const lo = 0.72,
        hi = 1.8 + 0.4 * body;
      if (k < lo) {
        k = lo;
        keep = need / lo;
      } else if (k > hi) {
        keep = Math.min(1, need / hi);
        k = Math.min(hi, need / keep);
      }
    }
    return [Math.max(0.08, Math.min(1, keep)), k];
  };
  const foreOf = (D, noZ, soft) => !D.A.under && !D.woody && (noZ || soft || !!D.A.form || D.A.group === 'mat');
  const foreMass = (D, q, share) => {
    let keep = Math.min(1, share) * q.keep,
      widen = Math.min(1.6, Math.pow(1 / Math.max(keep, 0.1), 0.55));
    const px = (D.meanHw * widen) / Math.max(q.x * 1.1, 1e-6),
      infl = Math.min(2, Math.max(1, MINPX / Math.max(px, 1e-3)));
    keep = (keep * (P.denseDensity / DENSE_LOOK.denseDensity)) / infl;
    return [Math.max(0.12, Math.min(1, keep)), widen];
  };
  const film = ctx.film || ctx.world?.film,
    heroes = film?.heroes || film?.layout?.heroes || [];
  const olds = (Array.isArray(heroes) ? heroes : [])
    .filter((h) => h && Number.isFinite(h.x) && /lean|elder|veteran/.test(`${h.kind} ${h.form} ${h.asset}`))
    .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))
    .slice(0, 1);
  const byOld = new Float32Array(N);
  for (const i of cand)
    for (const h of olds) {
      const dx = F[i * IW] - h.x,
        dz = F[i * IW + 2] - h.z;
      byOld[i] = Math.max(byOld[i], 1 - ss(9, 14, Math.hypot(dx, dz + 5)));
    }
  const trunks = (Array.isArray(heroes) ? heroes : []).filter(
    (h) => h && Number.isFinite(h.x) && /birch/.test(h.kind) && (h.owner === 'hero' || h.asset || h.form),
  );
  const atFoot = new Float32Array(N);
  for (const i of cand)
    if (built[aid[i]].woody && built[aid[i]].A.under)
      for (const h of trunks) {
        const dx = F[i * IW] - h.x,
          dz = F[i * IW + 2] - h.z;
        atFoot[i] = Math.max(atFoot[i], 1 - ss(1.6, 2.6, Math.hypot(dx * 1.3, (dz - 1.6) * 0.6)));
      }
  const bodyOf = (D, i, back) => {
    const k = Math.max(0, P.denseBody) * Math.min(1, P.dense);
    if (k <= 0) return 0;
    return k * (D.woody ? Math.max(1 - ss(13, 22, back), byOld[i]) : 1 - ss(12, 20, back));
  };
  const backOf = (S, i) => {
    if (!S.cvBack) {
      S.cvBack = new Float32Array(N);
      const c = S.cams[S.cams.length >> 1],
        M = c.M;
      for (const j of cand)
        S.cvBack[j] = M[3] * bnd[j * 4] + M[7] * bnd[j * 4 + 1] + M[11] * bnd[j * 4 + 2] + M[15] - S.foc;
    }
    return S.cvBack[i];
  };
  const clearOf = (S, i) => {
    if (!S.cvClear) {
      S.cvClear = new Float32Array(N).fill(1);
      const pr = (M, x, y, z) => {
        const w = M[3] * x + M[7] * y + M[11] * z + M[15];
        return [(M[0] * x + M[4] * y + M[8] * z + M[12]) / w, (M[1] * x + M[5] * y + M[9] * z + M[13]) / w, w];
      };
      for (const c of S.cams) {
        if (!c.fox) continue;
        const M = c.M,
          f = pr(M, c.fox[0], c.fox[1], c.fox[2]);
        if (f[2] < 1) continue;
        const sx = Math.hypot(M[0], M[4], M[8]);
        for (const j of cand) {
          const D = built[aid[j]];
          if (!D.bold || D.A.form || H.extra?.[j]) continue;
          const q = pr(M, bnd[j * 4], bnd[j * 4 + 1], bnd[j * 4 + 2]);
          if (q[2] < 0.5 || q[2] > f[2] + 12) continue;
          const off = (Math.abs(q[0] - f[0]) * f[2]) / sx;
          S.cvClear[j] = Math.min(S.cvClear[j], 0.25 + 0.75 * ss(0.35, 0.8, off));
        }
      }
    }
    return S.cvClear[i];
  };
  const headsOf = (S) => {
    if (S.cvHeads) return S.cvHeads;
    const out = (S.cvHeads = []),
      sh = (film?.shots || []).find((s) => s.id === S.id),
      w = ctx.world || {};
    if (!sh?.at || !film.foxAt) return out;
    let read = null;
    for (const hero of [w.physics?.authored?.camera?.fox?.hero, w.fox?.hero, w.fox]) {
      if (!hero || !Array.isArray(hero.bones) || typeof hero.joints !== 'function') continue;
      let names = hero.bones.map((b) => b.name || b),
        j0;
      try {
        j0 = hero.joints(sh.t0);
      } catch {
        continue;
      }
      if (!j0) continue;
      if (j0.length !== names.length * 3) names = names.filter((n) => !/^(lid|eye|earTip)/.test(n));
      const ks = names.map((n, k) => (/^(head|jaw|neck)/.test(n) ? k : -1)).filter((k) => k >= 0);
      if (j0.length === names.length * 3 && ks.length) {
        read = (t) => {
          const j = hero.joints(t);
          return ks.map((k) => [j[k * 3], j[k * 3 + 1], j[k * 3 + 2]]);
        };
        break;
      }
    }
    S.cvRead = !!read;
    const a = Math.max(sh.t0, film.cut?.t0 ?? sh.t0),
      b = Math.min(sh.t1, film.cut?.t1 ?? sh.t1);
    for (let t = a + 0.02; t < b - 0.1; t += 0.1) {
      const c = sh.at(t),
        v = viewOf(c.position, c.target, c.fovY > 3 ? c.fovY : (c.fovY * 180) / Math.PI),
        f = film.foxAt(t);
      let pts = null;
      try {
        pts = read && read(t);
      } catch {}
      if (!pts) {
        const g = film.foxAt(t + 0.3),
          dx = g[0] - f[0],
          dz = g[2] - f[2],
          l = Math.hypot(dx, dz);
        pts = l > 0.03 ? [[f[0] + (dx / l) * 0.3, f[1] + 0.1, f[2] + (dz / l) * 0.3]] : [];
      }
      for (const q of pts) out.push({ v, q: toView(v, q[0], q[1], q[2]) });
    }
    return out;
  };
  const toView = (v, x, y, z) => {
    const a = x - v.eye[0],
      b = y - v.eye[1],
      c = z - v.eye[2],
      d = (w) => a * w[0] + b * w[1] + c * w[2],
      f = d(v.fwd);
    return [d(v.right) / f, d(v.up) / f, f];
  };
  const shapeOf = (S, i) => {
    if (!S.cvShape) {
      S.cvShape = new Map();
      const heads = headsOf(S),
        segs = H.lib.segs;
      for (const j of cand) {
        if (!S.rec[j] || !heads.length) continue;
        const D = built[aid[j]];
        if (!D.A.form && D.A.group !== 'mat') continue;
        const o = j * IW,
          X = F[o],
          Y = F[o + 1],
          Z = F[o + 2],
          s = F[o + 3],
          cs = F[o + 4],
          sn = F[o + 5],
          sy = F[o + 10],
          L0 = D.A.levels[0];
        const near = heads.filter((h) => {
          const q = toView(h.v, X, Y, Z);
          return q[2] > 0.5 && q[2] < h.q[2] - 0.2 && Math.abs(q[0] - h.q[0]) * h.q[2] < 0.9;
        });
        if (!near.length) continue;
        const pts = [];
        for (let k = 0; k < L0.n; k += 2) {
          const w = (L0.first + k) * 16,
            x = segs[w + 4],
            y = segs[w + 5] * sy * s,
            z = segs[w + 6];
          if (y > 0.03) pts.push([(cs * x - sn * z) * s, y, (sn * x + cs * z) * s]);
        }
        const hits = (k, lx, lz) => {
          let n = 0;
          for (const h of near)
            for (const q of pts) {
              const r = toView(h.v, X + q[0] + lx * q[1], Y + q[1] * k, Z + q[2] + lz * q[1]);
              const dx = (r[0] - h.q[0]) * h.q[2],
                dy = (r[1] - h.q[1]) * h.q[2];
              if (Math.abs(dx) < 0.14 && dy > -0.16 && dy < 0.1) {
                n++;
                break;
              }
            }
          return n;
        };
        if (!hits(1, 0, 0)) continue;
        const h0 = near[0],
          side = toView(h0.v, X, Y, Z)[0] < h0.q[0] ? -1 : 1,
          rx = h0.v.right[0] * side,
          rz = h0.v.right[2] * side;
        let pick = [0.68, rx * 0.6, rz * 0.6];
        for (const [k, l] of [
          [0.9, 0.25],
          [0.82, 0.4],
          [0.75, 0.5],
          [0.68, 0.6],
        ])
          if (!hits(k, rx * l, rz * l)) {
            pick = [k, rx * l, rz * l];
            break;
          }
        S.cvShape.set(j, pick);
      }
    }
    return S.cvShape.get(i);
  };
  const lookOf = (D, i, q, Lv, drawn, gmax, mpp, fore, body, o) => {
    o.body = body;
    const thinF = atFoot[i] * Math.min(1, Math.max(0, P.denseFoot));
    if (fore) {
      o.fore = 1;
      o.m0 = o.m1 = foreMass(D, q, shareOf(Lv, drawn));
      o.air = 0;
      o.body = Math.min(1, body * 1.2);
      return o;
    }
    {
      const old = oldOf(D, Lv, drawn, gmax, mpp);
      q.keep = 1 - 0.3 * q.far * (1 - 0.6 * Math.min(1, body));
      o.fore = 0;
      o.m0 = massOf(D, q, q.lv, old, mpp, body);
      o.m1 = q.mix > 0 ? massOf(D, q, q.lv + 1, old, mpp, body) : o.m0;
      o.air = Math.min(1, Math.max(0, P.denseAir * (1 - 0.6 * Math.min(1.3, body))));
      if (!D.woody && body > 0) {
        const w = Math.min(1, body * 1.2),
          f = foreMass(D, q, Math.max(shareOf(Lv, drawn), 0.7)),
          mixm = (m) => [m[0] + (f[0] - m[0]) * w, m[1] + (f[1] - m[1]) * w];
        o.m0 = mixm(o.m0);
        o.m1 = mixm(o.m1);
        o.air *= 1 - w;
        o.fore = w;
      }
      if (thinF > 0) {
        const t = (m) => [Math.max(0.08, m[0] * (1 - 0.5 * thinF)), m[1] * (1 - 0.2 * thinF)];
        o.m0 = t(o.m0);
        o.m1 = t(o.m1);
      }
    }
    return o;
  };
  const edgeOf = (keep) => (keep >= 0.999 ? 2 : keep + BAND * 0.5);
  const feet = (S) => {
    if (!S.cvFoot) {
      S.cvFoot = new Float32Array(N).fill(1e9);
      for (const i of cand) if (S.rec[i] && !S.rec[i][0].agg) S.cvFoot[i] = shotFoot(S, i);
    }
    return S.cvFoot;
  };
  const tmp = {},
    lk = {};
  L.part('cover', {
    budget: Math.max(L.budget?.cover?.drawn || 0, BUDGET),
    cost: (v) => {
      let t = 0;
      const pl = H.fixed?.();
      const S =
        pl &&
        pl.find((q) =>
          q.cams.some(
            (c) =>
              Math.hypot(c.position[0] - v.eye[0], c.position[1] - v.eye[1], c.position[2] - v.eye[2]) < 1.5 &&
              Math.abs(540 / Math.tan(c.fovY / 2) / v.ppu - 1) < 0.3,
          ),
        );
      const ft = S ? feet(S) : null;
      for (const i of cand) {
        if (!inside(v, i)) continue;
        const D = built[aid[i]];
        let x, keep;
        if (S) {
          if (ft[i] > 1e8) continue;
          x = (ft[i] * press(v.threshold, backOf(S, i)) * 1080) / L.height();
        } else x = (v.threshold * distTo(i, v.eye)) / (v.ppu * scaleOf(i));
        const q = choose(D, i, x, true, tmp);
        if (!q) continue;
        const R = S ? S.rec[i] : [D.A.levels[0], D.A.levels[0].n, 1, 0, 4],
          mpp = (S ? ft[i] : x) * 1.1;
        keep = lookOf(
          D,
          i,
          q,
          R[0],
          R[1],
          R[4],
          mpp,
          foreOf(D, S && S.noZ && S.noZ[i], S && S.soft[i]),
          bodyOf(D, i, S ? backOf(S, i) : 0),
          lk,
        ).m0[0];
        t += cutOf(D.levels[q.lv], edgeOf(keep))[0] / 3;
      }
      return t;
    },
  });
  const mbUsed = (verts.byteLength + index.byteLength + map.byteLength) / 1048576;
  L.report('cover', {
    source,
    base,
    drawn: 0,
    clusters: 0,
    draws: 0,
    ms: 0,
    buildMs: Math.round(performance.now() - t0),
    mb: +mbUsed.toFixed(1),
  });
  let shot = null,
    focus = 10,
    view = null,
    held = null,
    nW = 0,
    nS = 0,
    nD = 0,
    tris = 0,
    plants = 0,
    cpu = 0,
    ppm = 1000,
    stamp = 0;
  const draws = [],
    seen = new Int32Array(N),
    sel = {};
  const api = {
    active: false,
    tufts: false,
    list,
    shaped: () =>
      (H.fixed?.() || [])
        .filter((S) => S.cvShape?.size)
        .map((S) => [
          S.id,
          S.cvRead,
          ...[...S.cvShape].map(([i, s]) => [
            built[aid[i]].A.form || built[aid[i]].A.group,
            ...s.map((v) => +v.toFixed(2)),
          ]),
        ]),
    feet: () => atFoot.reduce((a, b) => a + (b > 0.5), 0),
    get groups() {
      return nW;
    },
    get any() {
      return nD > 0;
    },
    mode: () => L.mode(),
    casts: () => L.on('cover') && P.dense > 0,
    away(S, fr) {
      const c = fr.cam.position;
      for (const q of S.cams)
        if (
          Math.hypot(q.position[0] - c[0], q.position[1] - c[1], q.position[2] - c[2]) < 1.5 &&
          Math.abs(Math.log(q.fovY / fr.cam.fovY)) < 0.4
        )
          return false;
      return true;
    },
    begin(fr, S) {
      cpu = performance.now();
      nW = nS = nD = tris = plants = 0;
      draws.length = 0;
      stamp++;
      api.active = L.on('cover') && P.dense > 0;
      api.tufts = api.active && P.denseTufts > 0;
      if (!api.active) return;
      view = L.view(fr, 'cover');
      held = S && fr.cam.shotId != null ? feet(S) : null;
      shot = S;
      focus = S
        ? S.foc
        : Math.hypot(
            fr.cam.target[0] - fr.cam.position[0],
            fr.cam.target[1] - fr.cam.position[1],
            fr.cam.target[2] - fr.cam.position[2],
          );
      ppm = r.height / (2 * Math.tan(fr.cam.fovY / 2));
    },
    take(i, Lv, drawn, fade, reach, noZ, soft, gmax = 4) {
      const D = built[aid[i]];
      if (!D || Lv.agg || seen[i] === stamp) return 1;
      let q;
      if (held) {
        if (held[i] > 1e8) return 1;
        q = choose(
          D,
          i,
          view.full ? 0 : (held[i] * press(view.threshold, backOf(shot, i)) * 1080) / L.height(),
          true,
          sel,
        );
      } else {
        if (!inside(view, i)) return 1;
        const d = distTo(i, view.eye);
        q = choose(D, i, view.full ? 0 : (view.threshold * L.soft(view, d) * d) / (view.ppu * scaleOf(i)), false, sel);
      }
      if (!q) return 1;
      const L0 = D.A.levels[0];
      const mpp = Math.max(1e-5, (held ? held[i] : distTo(i, view.eye) / (ppm * scaleOf(i))) * 1.1);
      const body =
        bodyOf(D, i, held ? backOf(shot, i) : distTo(i, view.eye) - focus) *
        (held ? 1 : 1 - ss(D.e2, D.eh * 0.85, q.xn));
      const grow = (held ? clearOf(shot, i) : 1 - ss(D.e2, D.eh * 0.85, q.xn)) * Math.min(1, Math.max(0, P.denseGrow));
      const front = foreOf(D, noZ, soft);
      const { fore, m0, m1, air } = lookOf(D, i, q, Lv, drawn, gmax, mpp, front, body, lk),
        layers = D.layers,
        bd = lk.body;
      const c0 = cutOf(D.levels[q.lv], edgeOf(m0[0])),
        c1 = q.mix > 0 ? cutOf(D.levels[q.lv + 1], edgeOf(m1[0])) : null;
      if (c0[0] <= 48) return 1;
      const ns = Math.min(L0.n, Math.max(c0[1], c1 ? c1[1] : 0));
      if (nS + ns > MAXSEG || nW + Math.ceil(ns / 64) > MAXWORK || nD + 2 > MAXDRAW) return 1;
      seen[i] = stamp;
      const rc = noZ ? -Math.max(reach, 0.01) : reach,
        zf = (noZ || soft) && P.denseZ > 0 ? 0x100 : 0;
      for (let k = 0; k < ns; k += 64) {
        const o = nW++ * 8,
          c = Math.min(64, ns - k);
        wu[o] = i;
        wu[o + 1] = L0.first + k;
        wu[o + 2] = (c | zf | ((nS + k) << 9)) >>> 0;
        wf[o + 3] = rc;
        wf[o + 4] = 1e6;
        wf[o + 5] = 1;
        wf[o + 6] = Math.max(fade, 0.01);
        wf[o + 7] = 0;
      }
      const thinF = atFoot[i] * Math.min(1, Math.max(0, P.denseFoot)) * (held ? 1 : 1 - ss(D.e2, D.eh * 0.85, q.xn));
      const shp = thinF > 0 ? [1 - 0.4 * thinF, 0, 0] : held && P.denseClear > 0 ? shapeOf(shot, i) : null;
      const put = (lv, cut, lo, hi, m) => {
        const o4 = nD * DW + 20;
        if (shp) {
          df[o4] = shp[0];
          df[o4 + 1] = shp[1];
          df[o4 + 2] = shp[2];
          df[o4 + 3] = 1;
        } else df[o4 + 3] = 0;
        const o = nD * DW,
          Q = D.levels[lv];
        du[o] = i;
        du[o + 1] = nS;
        du[o + 2] = L0.first;
        du[o + 3] = front ? 1 : 0;
        df[o + 4] = edgeOf(m[0]);
        df[o + 5] = m[1];
        df[o + 6] = q.hand;
        df[o + 7] = q.relax;
        df[o + 8] = Q.sun + (D.meanSun - Q.sun) * fore;
        df[o + 9] = Q.ao + (D.meanAo - Q.ao) * fore;
        df[o + 10] = Q.tone + (D.meanTone - Q.tone) * fore;
        df[o + 11] = lv;
        df[o + 12] = lo;
        df[o + 13] = hi;
        df[o + 14] = BAND;
        df[o + 15] = grow;
        df[o + 16] = air;
        df[o + 17] = layers;
        df[o + 18] = fore;
        df[o + 19] = bd;
        draws.push(cut[0], D.i0 + D.levels[lv].first, nD);
        nD++;
        tris += cut[0] / 3;
      };
      if (c1 && c1[0] > 48) {
        put(q.lv, c0, q.mix, 2, m0);
        put(q.lv + 1, c1, -1, q.mix, m1);
      } else put(q.lv, c0, -1, 2, m0);
      nS += ns;
      plants++;
      return q.hand;
    },
    end() {
      if (nW) {
        dev.queue.writeBuffer(workB, 0, wu, 0, nW * 8);
        dev.queue.writeBuffer(drawB, 0, du, 0, nD * DW);
        U.set([
          P.dense,
          L.mode(),
          L.params.self ?? 1,
          P.denseLight,
          P.denseGain,
          P.denseGlow,
          P.denseFrost,
          P.denseWide,
          ppm,
          P.denseWood,
          own,
          P.denseWarm,
          P.denseShade,
          P.denseFore,
          0,
          0,
        ]);
        dev.queue.writeBuffer(ubo, 0, U);
      }
      L.report('cover', {
        drawn: tris,
        clusters: plants,
        draws: nD,
        ms: +(performance.now() - cpu).toFixed(2),
        thr: view ? +view.threshold.toFixed(2) : 1,
      });
    },
    clear(enc) {
      if (nS) {
        enc.clearBuffer(segB, 0, nS * SEGB);
        behind();
        enc.copyTextureToTexture({ texture: r.hdr }, { texture: bg }, [bg.width, bg.height]);
      }
    },
    emit(cp) {
      if (!nW) return;
      cp.setPipeline(kE);
      cp.setBindGroup(2, gE);
      cp.dispatchWorkgroups(nW);
    },
    draw(p) {
      if (!nD) return;
      p.setPipeline(pD);
      p.setBindGroup(2, gD);
      p.setIndexBuffer(ixb, 'uint32');
      for (let k = 0; k < draws.length; k += 3) p.drawIndexed(draws[k], 1, draws[k + 1], 0, draws[k + 2]);
    },
  };
  return api;
}
