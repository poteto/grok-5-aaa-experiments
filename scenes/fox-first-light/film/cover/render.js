import { storageBuffer, uniformBuffer, shader, indexBuffer } from '../../engine/gpu.js';
import { SHADOW_PASS_WGSL } from '../../engine/common.js';
import { DEPTH_STATE, OPAQUE_TARGETS } from '../../engine/renderer.js';
import { lookAt, perspectiveRevInf, mul } from '../../engine/math.js';
import { SW, SWAY_MAX, TAU_MAX, un8 } from './lib.js';
import { withLight } from './fl-shim-1.js';
import { nearZone, isWide } from './util.js';
import { tangle, packEase, EASE_FN, EASE_POST, EASE_TAU, EASE_SOFT } from './ease.js';
import { createDense, DENSE_LOOK } from './dense.js';
import { LOD_WGSL } from '../lod/wgsl.js';

export const IW = 16;

export const LOOK = {
  amb: 1.6,
  trans: 0.45,
  self: 0.55,
  glow: 0.6,
  plume: 1.0,
  wood: 1.1,
  grass: 0.75,
  sat: 0.85,
  rime: 0.06,
  frost: 0.4,
  pale: 0.45,
  quality: 1,
  pxArea: 4,
  budget: 52000,
  work: 5000000,
  prio: 1.6,
  warm: 0.15,
  wid: 0.15,
  maxGain: 6,
  aggK: 1.3,
  aggPx: 12,
  minPx: 1.5,
  crowd: 0.6,
  knee: 1.1,
  sun: 1.0,
  coarse: 0.004,
  mesh: 1,
  maxW: 1.2,
  soft: 1,
  fine: 1,
  detail: 1,
  debris: 0.8,
  rim: 0.15,
  fill: 1.0,
  stable: 1,
  tone: 0.62,
  back: 1.5,
  gold: 1.35,
  ceil: 0.42,
  backAir: 1.0,
  backGlow: 1.0,
  backSoft: 1.0,
  backWarm: 1.6,
  backFill: 1.0,
  nearCut: 1,
  sparse: 1,
  calm: 1,
  wind: 1.0,
  shadow: 1.0,
  shadowK: 0.45,
  slab: 0.08,
  aoShare: 1.0,
  far: 420,
  snow: 1.0,
  bark: 1.0,
  bounce: 1.0,
  needle: 1.3,
  clump: 0.5,
  solid: 1.2,
  ease: 1,
  easeThin: 0.65,
  easeSoft: 1.2,
  easeLift: 1.2,
  easeBow: 0.8,
  ...DENSE_LOOK,
};

const COMMON = (X) => /* wgsl */ `
struct CU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, i: vec4f, j: vec4f, k: vec4f, l: vec4f, m: vec4f, n: vec4f };
// a: work64, work8, amb, trans   b: self, glow, plume, wood   c: grass, sat, rime, wind   d: wid, slab, aoShare, shadowK
// e: snow, bark, bounce, needle   f: clump, aggK, time-free spare
struct CSeg { a: vec4f, b: vec4f, c: vec4u, d: vec4u };
struct CInst { a: vec4f, b: vec4f, c: vec4f, d: vec4u };
@group(2) @binding(0) var<uniform> cu2: CU;
@group(2) @binding(1) var<storage, read> cinst: array<CInst>;

fn cRot(I: CInst, p: vec3f) -> vec3f { return vec3f(I.b.x * p.x - I.b.y * p.z, p.y, I.b.y * p.x + I.b.x * p.z); }
fn cPos(I: CInst, p0: vec3f) -> vec3f {
  let p = cBow(I, p0);
  var q = cRot(I, vec3f(p.x, p.y * I.c.z, p.z)) * I.a.w;
  let h = max(q.y, 0.0);
  return vec3f(q.x + I.c.x * h, q.y + I.b.z * q.x + I.b.w * q.z, q.z + I.c.y * h) + I.a.xyz;
}
// travelling gusts with lulls; each plant answers on its own phase
fn cSway(p: vec3f, w: f32, t: f32, ph: f32) -> vec3f {
  let k = w * frame.wind.z * cu2.c.w;
  if (k <= 0.0) { return vec3f(0.0); }
  let wd = normalize(frame.wind.xy + vec2f(1e-5)); let wx = vec2f(-wd.y, wd.x);
  let s = dot(p.xz, wd); let c = dot(p.xz, wx);
  let g1 = sin(s * 0.21 - t * 0.9 + sin(c * 0.13) * 2.0); let g2 = sin(s * 0.53 + c * 0.31 - t * 1.7);
  let g = saturate(0.45 + 0.4 * g1 + 0.25 * g2);
  let f = 5.0 + 3.0 * fract(ph * 7.31);
  let lp = p.x * 3.1 + p.z * 2.7 + p.y * 2.0;
  let a = g * 1.1 + (0.25 + 0.5 * g) * sin(t * f + ph * 6.283 + lp * 0.6);
  let b = 0.3 * sin(t * f * 0.77 + ph * 11.0 + lp);
  let d = (wd * a + wx * b) * k * 1.5;
  return vec3f(d.x, -abs(a) * k * 0.2, d.y);
}
${X || ''}
${EASE_FN}
`;

const FIB = /* wgsl */ `
struct CWork { a: vec4u, b: vec4f };   // a: inst, first seg, count|flags, 0   b: drawn (relative), gain, fade, band
@group(2) @binding(2) var<storage, read> cseg: array<CSeg>;
@group(2) @binding(3) var<storage, read> cwork: array<CWork>;
`;

const EMIT = (L) => /* wgsl */ `
fn cCyl(T: vec3f, V: vec3f, L: vec3f) -> f32 {
  let lp = L - T * dot(L, T); let vp = V - T * dot(V, T); let ll = length(lp); let vl = length(vp);
  if (ll < 1e-4 || vl < 1e-4) { return 0.0; }
  let ca = clamp(dot(lp, vp) / (ll * vl), -1.0, 1.0); let an = acos(ca);
  return ll * (sin(an) + (PI - an) * ca) / 4.0;
}
fn cTau(g: CSeg, az: f32) -> f32 {
  let t0 = unpack4x8unorm(g.c.z); let t1 = unpack4x8unorm(g.c.w);
  var t = array<f32, 8>(t0.x, t0.y, t0.z, t0.w, t1.x, t1.y, t1.z, t1.w);
  let x = fract(az) * 8.0; let i = u32(x) & 7u; let j = (i + 1u) & 7u;
  return mix(t[i], t[j], fract(x)) * ${TAU_MAX.toFixed(1)};
}
${L.pre || ''}
@compute @workgroup_size(64) fn emitC(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32, @builtin(num_workgroups) nw: vec3u) {
  let wi = wg.x + wg.y * nw.x;
  let n64 = u32(cu2.a.x); let n8 = u32(cu2.a.y);
  var ri: u32; var lane: u32;
  if (wi < n64) { ri = wi; lane = li; }
  else { let k = (wi - n64) * 8u + (li >> 3u); if (k >= n8) { return; } ri = n64 + k; lane = li & 7u; }
  let W = cwork[ri];
  let cnt = W.a.z & 0xffu; let agg = (W.a.z & 0x100u) != 0u;
  if (lane >= cnt) { return; }
  ${L.slot || ''}
  let drawn = W.b.x; let band = W.b.w;
  var fade = W.b.z;
  if (band > 0.0) { fade *= saturate((drawn - f32(lane)) / band); }
  if (fade <= 0.003) { return; }
  let I = cinst[W.a.x]; let g = cseg[W.a.y + lane];
  if (cDrop(I, g, W.a.x, W.a.y + lane, agg)) { return; }
  let gain = W.b.y;
  let tint = unpack4x8unorm(I.d.x); let ext = unpack4x8unorm(I.d.y);
  let cm = unpack4x8unorm(g.c.y); let mat = u32(round(cm.x * 8.0));
  let merge = select(0.7 * (1.0 - 1.0 / sqrt(max(gain, 1.0))), 0.3, agg);
  let ca = mix(unpack4x8unorm(g.c.x), unpack4x8unorm(g.d.y), merge);
  var alb = ca.rgb * ca.rgb;
  let isWood = mat == 1u; let isNeedle = mat == 4u; let isSnow = mat == 2u;
  if (!isSnow) { alb *= select(tint.rgb * 2.0, mix(vec3f(1.0), tint.rgb * 2.0, 0.5), isWood || isNeedle); }
  let sky = tint.a;
  let ao0 = ca.a * sky;
  let sa = cm.y * ${SWAY_MAX} * ext.w; let sb = cm.z * ${SWAY_MAX} * ext.w;
  let t = frame.camPos.w; let tp = frame.misc.z;
  let A0 = cPos(I, g.a.xyz); let B0 = cPos(I, g.b.xyz);
  let A = A0 + cSway(A0, sa, t, I.c.w); let B = B0 + cSway(B0, sb, t, I.c.w);
  let M = 0.5 * (A + B);
  // reject what lies outside the frame before shading
  let cc = frame.viewProj * vec4f(M, 1.0);
  let ext3 = length(B - A) + 0.3;
  if (cc.w < -ext3) { return; }
  let limx = cc.w + ext3 * (1.0 + frame.proj[0][0]); let limy = cc.w + ext3 * (1.0 + frame.proj[1][1]);
  if (abs(cc.x) > limx || abs(cc.y) > limy) { return; }
  let fk = unpack4x8snorm(g.d.x).w; let cr0 = select(0.0, 1.0, fk > 0.1 && fk < 0.4);
  if (cc.w > ext3 + 1.0) {
    let qa = frame.viewProj * vec4f(A, 1.0); let qb = frame.viewProj * vec4f(B, 1.0);
    let pa = toPx(qa); let pb = toPx(qb);
    let mg = 4.0 + max(cu2.g.z, max(g.a.w, g.b.w) * I.a.w * cu.res.z / cc.w);
    if (max(pa.x, pb.x) < -mg || max(pa.y, pb.y) < -mg || min(pa.x, pb.x) > cu.res.x + mg || min(pa.y, pb.y) > cu.res.y + mg) { return; }
    let lie = cr0 > 0.5;
    if (!lie && (W.a.z & 0x80000000u) == 0u && mg < 8.0 && length(pb - pa) < 48.0 && min(qa.w, qb.w) > max(sceneDepthAt(pa), max(sceneDepthAt(pb), sceneDepthAt(0.5 * (pa + pb))))) { return; }
  }

  let d = B - A; let len = length(d); let V = sN(frame.camPos.xyz - M); let L = frame.sunDir.xyz;
  let sc = I.a.w;
  var ra = g.a.w * sc; var rb = g.b.w * sc;
  let blob = len < (ra + rb) * 0.75;
  let T = select(d / max(len, 1e-6), vec3f(0, 1, 0), blob);
  var N = V - T * dot(V, T); N = select(V, sN(N), dot(N, N) > 1e-4 && !blob);
  let E = sN(cRot(I, unpack4x8snorm(g.d.x).xyz));

  // look the sun up outside this plant's own casters; its inside is in the baked depth
  let vd = max(cc.w, 0.1);
  let reach0 = bitcast<f32>(W.a.w); let reach = abs(reach0);
  var sh = flSunVisCheap(M + L * reach + vec3f(0.0, 0.12, 0.0)) * ext.x;
  ${L.shadow || ''}
  let cr = unpack4x8unorm(I.d.z);
  let under = cr.w > 0.25 && cr.w < 0.75;
  // a plant the plan never saw this close to the lens eases out instead of sweeping across the frame
  if (cu2.l.x > 0.0 && cr0 < 0.5) { let zc = (frame.viewProjNJ * vec4f(I.a.xyz, 1.0)).w; fade *= smoothstep(cu2.l.x * 0.55, cu2.l.x, zc); if (fade <= 0.003) { return; } }
  let isFine = fk > 0.45;
  let hgt = select(saturate((g.a.y + g.b.y) * 0.5 / max(cr.z * 4.0, 0.1)), saturate(fk * 2.0 - 1.0), isFine);
  let tauS = cTau(g, ext.z) * cu2.b.x + cr.x * 3.0 * (1.0 - hgt * hgt * 0.85) * cu2.f.w;
  let ao = ao0 * (1.0 - 0.3 * cr.y * (1.0 - 0.65 * hgt) * min(cu2.f.w, 1.5));
  let T1 = exp(-tauS);
  let sunC = flSunColor() * cu2.g.y;
  // straw takes only part of the sun's hue; the warm edges get it back below
  let sun = mix(sunC, vec3f(sLum(sunC)), cu2.h.z * select(0.8, 0.6, isFine)) * sh;
  let up = skyIrradiance(vec3f(0, 1, 0));
  let bounce = flBounce(M) * cu2.e.z;
  let Na = sN(mix(N, E, cu2.f.x) + vec3f(0, 0.25, 0));
  let amb = flAmbient(M, Na, 1.0);
  let ct = dot(-V, L);
  let h = rnd(W.a.y + lane + W.a.x * 7919u);
  let hv = mix(h, 0.5, merge);
  var dir: vec3f; var am: vec3f;
  var s: Splat; s.cls = CL_LEAF; s.round = 0.0; s.caps = blob; s.prior = 0.0;
  // light across the whole clump: the sunward flank is brighter
  let flank = mix(1.0, 0.55 + 0.9 * saturate(dot(E, L) * 0.6 + 0.5), cu2.f.x);
  if (isSnow) {
    let n = sN(N + vec3f(0, 1.2, 0)); let al = vec3f(0.9, 0.92, 0.95);
    dir = al / PI * sun * (saturate(dot(n, L) * 0.8 + 0.2) * T1 + 0.1 * exp(-tauS * 0.4)) + vec3f(0.8, 0.9, 1.0) * sun * phaseHG(ct, 0.6) * 0.12 * exp(-tauS * 0.6);
    am = al * (amb * (1.0 / (1.0 - 0.8 * (1.0 - ao))) * ao * 0.9 + bounce * 0.1) * cu2.e.x;
    s.cls = CL_SNOW; s.n = n; s.round = 0.5;
  } else {
    var dif = select(cCyl(T, V, L), saturate(dot(N, L)) * 0.7 + 0.3 * saturate(0.8 + 0.5 * L.y), blob);
    let tl = dot(T, L); let sinL = sqrt(saturate(1.0 - tl * tl));
    if (under) {
      // Undergrowth of the wood: muted bark and straw lit like the trunks around it, a warm glow carried through
      // sunlit twigs and blades, less sky low inside a clump, and air that draws the deeper layers together.
      let h2 = select(rnd((g.d.w >> 16u) + W.a.x * 104729u), 0.5, agg);
      let woody = isWood;
      // thin stems mix with blue snow on screen, so their body leans warm to land on muted brown
      let al = alb * cu2.j.y * max(mix(vec3f(1.0), select(vec3f(1.2, 1.0, 0.7), vec3f(1.25, 1.0, 0.7), woody), cu2.l.y), vec3f(0.1));
      let sunU = mix(sunC, vec3f(sLum(sunC)), 0.25) * sh;
      let occ = mix(0.72, 1.1, smoothstep(0.0, 1.0, hgt)) * mix(0.8, 1.06, exp(-tauS * 0.8));
      let skyU = mix(vec3f(sLum(amb)), amb, 0.35);
      dir = al / PI * dif * sunU * T1 * select(0.7, 1.1, woody);
      am = al * skyU * ao * occ;
      if (!woody) {
        let bk = saturate(0.55 - 0.6 * dot(N, L)) * sinL;
        let trans = (0.5 / PI * bk + phaseHG(ct, 0.55) * 1.3) * 0.3 * (0.6 + 0.8 * h2);
        dir += al * vec3f(1.0, 0.88, 0.76) * sunU * mix(vec3f(T1), pow(vec3f(0.6, 0.5, 0.4), vec3f(tauS)), 0.25) * trans;
        dir += al * sunU * (exp(-tauS * 0.4) - T1) * 0.12 / PI;
        let sb2 = skyIrradiance(sN(vec3f(-V.x, 0.6, -V.z))) * flSkyVis(M) * 0.3 + bounce * 0.12; am += al * ao * mix(vec3f(sLum(sb2)), sb2, 0.4);
      } else {
        s.cls = CL_WOOD; s.round = 0.7;
        dir += al * sunU * T1 * pow(saturate(ct), 6.0) * 0.2;
      }
      let fwd = 0.35 + 0.65 * pow(saturate(ct * 0.8 + 0.3), 3.0);
      let across = 1.0 - abs(tl) * 0.6;
      dir += (al * 1.3 + vec3f(0.07, 0.055, 0.04) * cu2.j.y) * sunU * fwd * across * exp(-tauS * 0.5) * (0.6 + 0.8 * h2) * select(0.04, 0.12, woody) * cu2.k.y;
      s.n = N;
      am *= 1.2 / cu2.a.z;
      let dd = max(vd - cu2.k.z, 0.0) + 1.5 * sin(M.x * 0.45 + 0.7);
      let mid = smoothstep(8.0, 12.0, dd) * (1.0 - smoothstep(16.0, 21.0, dd));
      let deepL = saturate((0.14 * smoothstep(15.0, 35.0, dd) + 0.22 * smoothstep(35.0, 130.0, dd)) * cu2.k.x);
      let airC = mix(vec3f(sLum(up)), up, 0.35) * 0.62 + sLum(sunC) * vec3f(1.1, 1.0, 0.9) * 0.012;
      let tintM = mix(vec3f(1.0), vec3f(0.82, 0.84, 0.9), saturate(mid * cu2.k.x));
      dir = mix(dir * tintM, dir * 0.25, deepL);
      am = mix(am * tintM, airC / cu2.a.z + am * 0.25, deepL);
    } else if (isWood) {
      alb *= cu2.b.w; alb = mix(vec3f(sLum(alb)), alb, select(0.7, 1.0, isFine || cr0 > 0.5));
      s.cls = CL_WOOD; s.round = select(0.7, 0.0, agg);
      dir = alb / PI * dif * sun * T1;
      dir += alb * sun * T1 * pow(saturate(ct), 6.0) * 0.2;
      am = alb * amb * ao;
      // hoar frost lifts fine twigs
      let rime = select(cu2.c.z, 0.0, isFine || cr0 > 0.5) * (0.5 + ao * 0.5) * (0.5 + fract(I.c.w * 7.7)) * (1.0 - smoothstep(0.004, 0.012, ra));
      dir = mix(dir, sun * T1 * (0.1 + 0.25 * pow(saturate(ct), 4.0)), rime);
      am = mix(am, vec3f(0.8, 0.83, 0.88) * up * 0.8 * ao, rime);
    } else if (isNeedle) {
      alb *= cu2.e.w;
      let w = saturate((dot(E, L) + 0.4) / 1.4);
      dir = alb / PI * sun * (w * 0.9 + 0.1) * mix(T1, 1.0, 0.15) * 1.3;
      dir += alb * vec3f(1.1, 1.0, 0.6) * sun * phaseHG(ct, 0.6) * 0.25 * exp(-tauS * 0.7);
      am = alb * flAmbient(M, sN(E + vec3f(0, 0.5, 0)), 1.0) * ao;
      s.round = 0.2;
    } else if ((isFine || cr0 > 0.5) && cu2.h.w > 0.0) {
      // Close-range stems are held against the snow they stand in: a fixed share of shaded snow in shade and a
      // smaller share of lit snow in sun, so they stay darker than sunlit snow and keep their ochre body.
      let h2 = select(rnd((g.d.w >> 16u) + W.a.x * 104729u), rnd(W.a.y / 6u + W.a.x * 104729u), agg);
      let sy = max(L.y, 0.06);
      let snowA = sLum(up) * 1.15;
      let snowD = sLum(sunC) * (0.6 * sy + 0.4 * (sy + 0.3) / 1.3) / PI * 1.06;
      let snowL = snowA + snowD;
      let al = max(sLum(alb), 1e-3);
      let lie = cr0 > 0.5;
      let rel = clamp(al / 0.26, 0.45, select(1.35, 1.8, lie));
      // straw hue, strengthened because thin stems mix with blue snow on screen
      let own = clamp(alb / al, vec3f(0.2), vec3f(2.0));
      let hue0 = select(mix(vec3f(1.45, 0.97, 0.3), own, 0.35), own, lie);
      let hue1 = max(mix(vec3f(1.0), hue0, cu2.j.z * select(1.0, 0.8, lie)), vec3f(0.03));
      let hueA = hue1 / max(sLum(hue1), 1e-3);
      let loc = clamp(sLum(amb) / max(sLum(up), 1e-4), 0.7, 1.2);
      let grad = select(0.85 + 0.25 * hgt, 1.0, lie);
      let vary = 0.9 + 0.2 * h2;
      let body = select(mix(1.0, rel, 0.7), rel, lie) * grad * vary * mix(ao, 1.0, 0.5) * select(cu2.j.x, 1.0, lie);
      let hueB = hueA;
      am = hueB * snowA * 0.55 * loc * body * cu2.i.w / cu2.a.z;
      // direct light: the sunward side of each stem, a little through the thin ones
      let face = 0.6 + 0.8 * saturate(dif * 2.2);
      let thru = cu2.i.z * (0.3 + pow(saturate(ct), 3.0)) * smoothstep(0.3, 1.0, hgt) * (0.5 + h2) * select(1.0, 0.4, mat == 3u);
      let lit = sh * mix(T1, 1.0, 0.5) * mix(1.0, flank, 0.5);
      dir = hueB * snowD * (0.45 * face + 0.3 * thru) * lit * body * select(1.0, 0.8, lie);
      s.n = N;
      am *= cu2.a.z;
      // never near the brightness of lit snow
      let top = snowL * select(cu2.j.w, 0.55, lie) * select(1.0, 0.8, mat == 3u);
      let tot = sLum(am + dir);
      let k0 = top * 0.75;
      if (tot > k0) { let e = tot - k0; let sc2 = (k0 + e / (1.0 + e / (top * 0.25))) / tot; am *= sc2; dir *= sc2; }
    } else {
      // weathered winter straw: paler and greyer than fresh dry grass, with hoar frost toward the tips
      let h2 = select(rnd((g.d.w >> 16u) + W.a.x * 104729u), rnd(W.a.y / 6u + W.a.x * 104729u), agg);
      let plant = fract(I.c.w * 13.37);
      // fine grass keeps its own authored tones and takes more light bounced off the snow
      let fine = select(0.0, cu2.h.w, isFine || mat == 7u);
      alb *= mix(cu2.c.x, cu2.c.x * 1.1, fine);
      alb = max(mix(vec3f(sLum(alb)), alb, 1.0 + 0.25 * fine), vec3f(0.0));
      alb = mix(alb, vec3f(sLum(alb)) * vec3f(1.0, 1.02, 0.96) * 1.05, cu2.h.z * (0.7 + 0.6 * plant) * (1.0 - 0.85 * fine));
      let frost = saturate(cu2.h.y * (0.25 + 0.9 * hgt) * (0.4 + 1.2 * mix(h2, 0.5, merge)) * (0.6 + 0.8 * fract(I.c.w * 5.1)) * select(select(1.0, 1.2, mat == 5u), 0.4, mat == 3u)) * (1.0 - 0.8 * fine);
      alb = mix(alb, vec3f(0.6, 0.62, 0.66), frost * 0.55);
      dir = alb / PI * dif * sun * T1 * 1.0 * mix(1.0, flank, 0.5);
      am = alb * amb * ao;
      let back = saturate(0.55 - 0.6 * dot(N, L)) * sinL;
      // only the exposed upper edges of some stems carry the warm glow
      var edge = smoothstep(0.35, 0.95, hgt) * T1 * smoothstep(0.35, 0.9, mix(h2, 0.55, merge) + 0.25 * (plant - 0.5)) * select(1.0, 1.5, mat == 5u);
      // detailed tufts: the upper half of most stems and every head catch a lit edge
      edge = mix(edge, smoothstep(0.25, 0.9, hgt) * mix(T1, 1.0, 0.3) * (0.45 + 0.75 * h2) * select(1.0, 1.4, mat == 5u), fine);
      let warmK = mix(cu2.g.w, cu2.i.z, fine);
      let hueS = sunC / max(mix(sunC, vec3f(sLum(sunC)), cu2.h.z * 0.8), vec3f(1e-4));
      let tr = alb * mix(vec3f(1.0, 0.98, 0.94), hueS * vec3f(1.12, 0.88, 0.6), saturate(warmK * (0.2 + 2.0 * edge)));
      dir *= mix(vec3f(1.0), vec3f(1.06, 0.98, 0.88), warmK * edge);
      var fl = 1.0; var gl = 0.55;
      if (mat == 3u) { fl = 1.1; } else if (mat == 5u) { fl = cu2.b.z * 1.4; gl = 0.55; } else if (mat == 6u) { fl = 1.1; }
      let trans = (0.45 / PI * back + phaseHG(ct, gl) * 1.2 * fl) * cu2.a.w * (0.6 + 0.8 * hv) * (0.45 + 1.5 * edge) * (1.0 - 0.4 * frost) * mix(1.0, 0.35 + 0.6 * edge, fine);
      dir += tr * sun * mix(vec3f(T1), pow(vec3f(0.58, 0.56, 0.53), vec3f(tauS)), 0.2) * trans;
      dir += alb * sun * (exp(-tauS * 0.4) - T1) * 0.18 / PI;
      // in shade, detailed tufts keep a tan body from light bounced around them
      let skyB = skyIrradiance(sN(vec3f(-V.x, 0.6, -V.z))) * flSkyVis(M);
      am += alb * min(fl, 1.6) * ao * (skyB * 0.3 + bounce * 0.12);
      let a0 = amb + skyB * 0.3 + bounce * 0.2;
      let fill = mix(a0, vec3f(sLum(a0)) * vec3f(1.12, 1.04, 0.7), 0.9);
      am = mix(am, alb * mix(ao, 1.0, 0.3) * fill * cu2.i.w * (0.85 + 0.35 * hgt), fine * select(1.0, 0.5, cr0 > 0.5));
      dir *= mix(1.0, 0.8, fine);
      let hh = dot(T, sN(L + V));
      dir += sun * T1 * exp(-hh * hh * 30.0) * 0.012 * (0.5 + hv) * (1.0 - merge);
    }
    // glow carried through backlit stands
    let fwd = 0.35 + 0.65 * pow(saturate(ct * 0.8 + 0.3), 3.0);
    dir += (alb * 1.2 + vec3f(0.045, 0.045, 0.045)) * mix(vec3f(1.0), vec3f(1.1, 0.92, 0.7), cu2.g.w) * sun * fwd * exp(-tauS * 0.8) * (0.5 + 1.0 * hv) * mix(0.4, 1.3, hgt) * select(select(0.10, 0.08, isWood), 0.03, isNeedle) * cu2.b.y * select(1.0, 0.0, under || ((isFine || cr0 > 0.5) && cu2.h.w > 0.0));
    am *= select(mix(1.0, mix(0.78, 1.06, exp(-tauS * 0.8)), saturate(cu2.b.y)), 1.0, under || ((isFine || cr0 > 0.5) && cu2.h.w > 0.0));
    s.n = N;
    am *= cu2.a.z;
  }
  // hold the hottest backlit strands inside the range the grade expects
  let lm = sLum(dir); let sy0 = max(L.y, 0.06); let litSnow = sLum(sunC) * (0.6 * sy0 + 0.4 * (sy0 + 0.3) / 1.3) / PI * 1.06 + sLum(up) * 1.15; let kn = max(cu2.g.x * litSnow, 0.05); if (lm > kn && !isSnow && !isFine) { dir *= (kn + (lm - kn) / (1.0 + (lm - kn) / kn)) / lm; }
  var c = am + dir;
  // litter lies flat in its own small shadow on the snow
  if (cr0 > 0.5 && !isSnow) { c *= cu2.i.y; }
  if (!isSnow) { c = max(mix(vec3f(sLum(c)), c, select(cu2.c.y, 1.0, isFine || cr0 > 0.5)), vec3f(0.0)); }
  ${EASE_POST}
  ${L.post || ''}

  var tau: f32;
  if (agg) {
    var wk = mix(1.0, gain, 0.4);
    let px = max(ra, rb) * cu.res.z / vd;
    wk = min(wk, max(cu2.g.z / max(px, 1e-3), 0.05));
    ra *= wk; rb *= wk;
    tau = bitcast<f32>(g.d.w) * cu2.f.y * gain / wk * select(1.0, cu2.l.w, under);
  } else {
    let full = -log(1.0 - min(cm.w, select(0.92, 0.97, under || ((isFine || cr0 > 0.5) && cu2.h.w > 0.0))));
    // survivors stay thin; what widening cannot carry goes to depth
    let px = max(ra, rb) * cu.res.z / vd;
    var wid = min(mix(1.0, gain, cu2.d.x), max(1.0, cu2.g.z * 0.7 / max(px, 1e-3)));
    // undergrowth keeps the body of its clumps: survivors carry the width of the twigs they stand for
    if (under) { wid = clamp(gain * cu2.l.w, 0.3, max(1.0, 2.2 / max(px, 1e-3))); wid = max(wid, min(gain * cu2.l.w, 1.0)); }
    ra *= wid; rb *= wid;
    tau = full * min(gain / wid, 3.0);
  }
  s.tau = min(tau, 6.0) * fade * ext.y;
  ${EASE_TAU}
  s.ra = ra; s.rb = rb; s.a = A; s.b = B; s.col = c; s.gainB = select(1.0, 1.15, agg);
  let M0 = 0.5 * (A0 + B0);
  s.vel = velOf(M, M0 + cSway(M0, 0.5 * (sa + sb), tp, I.c.w));
  s.amb = saturate(sLum(am) / max(sLum(c), 1e-5)) * cu2.d.z * select(1.0, 0.5, isFine || cr0 > 0.5 || under);
  s.slab = cu2.d.y + vd * 0.003;
  ${L.soft || ''}
  emit(s);
}`;

const FSH = /* wgsl */ `
@vertex fn vsC(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let W = cwork[ii]; let lane = vi >> 2u;
  let cnt = W.a.z & 0xffu;
  if (lane >= cnt) { return vec4f(0, 0, -1, 1); }
  let I = cinst[W.a.x]; let g = cseg[W.a.y + lane];
  let cm = unpack4x8unorm(g.c.y);
  let end = (vi & 2u) != 0u; let side = f32(vi & 1u) * 2.0 - 1.0;
  let agg = (W.a.z & 0x100u) != 0u;
  if (cDrop(I, g, W.a.x, W.a.y + lane, agg)) { return vec4f(0, 0, -1, 1); }
  var k = W.b.y * cm.w * cu2.d.w * I.a.w;
  if (agg) { k = (1.0 - exp(-bitcast<f32>(g.d.w))) * W.b.y * cu2.d.w * I.a.w; }
  let rm = 0.5 * (g.a.w + g.b.w) * k;
  let tex = shadowPass.cascade.y * 0.6;
  var r = select(g.a.w, g.b.w, end) * k;
  if (rm < tex) { if (hashUf((W.a.y + lane) * 7919u + W.a.x * 104729u) * tex > rm) { return vec4f(0, 0, -1, 1); } r = tex; }
  let A = cPos(I, g.a.xyz); let B = cPos(I, g.b.xyz);
  let d = B - A;
  var sd = cross(d, frame.sunDir.xyz);
  if (dot(sd, sd) < 1e-12) { sd = cross(frame.sunDir.xyz, vec3f(0, 1, 0)); }
  sd = normalize(sd);
  var p = select(A, B, end);
  if (dot(d, d) < r * r * 4.0) { p += normalize(cross(sd, frame.sunDir.xyz)) * select(-r, r, end); }
  return shadowPass.viewProj * vec4f(p + sd * side * r, 1.0);
}`;

const MESH = (L) => /* wgsl */ `
@group(2) @binding(2) var<storage, read> cverts: array<vec4f>;
@group(2) @binding(3) var<storage, read> cdraw: array<u32>;
struct MVO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) lp: vec3f, @location(3) col: vec4f, @location(4) m: vec4f, @location(5) @interpolate(flat) k: vec4f, @location(6) uv: vec2f };
@vertex fn vsM(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> MVO {
  let I = cinst[cdraw[ii]]; let o4 = vi * 4u;
  let p = cverts[o4]; let q = cverts[o4 + 1u]; let c = cverts[o4 + 2u]; let m = cverts[o4 + 3u];
  var o: MVO;
  let wp = cPos(I, p.xyz);
  var n = cRot(I, vec3f(p.w, q.x / I.c.z, q.y));
  n = normalize(vec3f(n.x - I.b.z * n.y, n.y, n.z - I.b.w * n.y));
  o.wp = wp; o.n = n; o.lp = p.xyz + I.c.w * 17.0; o.uv = q.zw; o.col = c; o.m = m;
  let e = unpack4x8unorm(I.d.y); let t = unpack4x8unorm(I.d.x);
  o.k = vec4f(m.x, e.x, t.a, I.c.w);
  o.pos = frame.viewProj * vec4f(wp, 1.0);
  return o;
}
fn cnz(p: vec2f) -> vec4f { return textureSampleLevel(noiseTex, repeatSmp, p, 0.0); }
${L.pre || ''}
@fragment fn fsM(i: MVO, @builtin(front_facing) ff: bool) -> GOut {
  let kind = u32(i.k.x + 0.5);
  var n = normalize(i.n); let V = normalize(frame.camPos.xyz - i.wp); let L = frame.sunDir.xyz;
  if (dot(n, V) < -0.2 && kind != 0u && kind != 3u) { n = -n; }
  let ng = n;
  let vd = viewDepth(i.wp);
  let detail = 1.0 - smoothstep(0.004, 0.03, vd / frame.resolution.y * 2.0 / frame.proj[1][1]);
  let ao = i.col.a * i.k.z;
  let q1 = cnz(i.lp.xz * 0.9 + i.lp.y * 0.7); let q2 = cnz(i.lp.xz * 4.1 + vec2f(i.lp.y * 3.0, 0.3)); let q3 = cnz(i.lp.xz * 13.0 + i.lp.y * 9.0);
  var snow = 0.0; var alb = i.col.rgb; var sn = n;
  if (kind == 0u || kind == 3u) {
    snow = select(1.0, smoothstep(0.4, 0.6, i.m.y + (q2.r - 0.5) * 1.2 + (q3.g - 0.5) * 0.6), kind == 3u);
    // thatch: combed strands
    let st = cnz(vec2f(atan2(i.lp.x - i.k.w * 17.0, i.lp.z - i.k.w * 17.0) * 3.0, i.lp.y * 0.6)).r;
    alb *= 0.5 + 1.0 * st * (0.6 + 0.8 * q3.r);
    sn = normalize(n + (vec3f(q2.r, 0.5, q2.g) - 0.5) * 0.5 * detail + (vec3f(q3.g, 0.5, q3.r) - 0.5) * 0.35 * detail);
    // the skirt melts into the ground around it
    sn = normalize(mix(sn, normalize(vec3f(n.x * 0.3, 1.0, n.z * 0.3)), 1.0 - smoothstep(-0.01, 0.05, i.m.z)));
  } else {
    let rad = max(i.m.z, 0.004);
    let bu = vec2f(i.uv.x * max(1.0, round(rad * 40.0)) * 0.25, i.uv.y);
    let f1 = cnz(vec2f(bu.x * 2.0, bu.y * 0.35) + i.k.w).r; let f2 = cnz(vec2f(bu.x * 6.0, bu.y * 1.5)).g; let f3 = cnz(vec2f(i.uv.x * 0.5, bu.y * 9.0) + i.k.w).r;
    if (kind == 2u) {
      // birch bark: pale, dark lenticels across, peeled and weathered patches
      let lent = smoothstep(0.60, 0.68, f3) * detail;
      let peel = smoothstep(0.52, 0.62, cnz(vec2f(bu.x, bu.y * 0.8) + 0.37).g);
      alb = mix(alb * (0.8 + 0.4 * f1), vec3f(0.20, 0.15, 0.12), peel * 0.75);
      alb = mix(alb, vec3f(0.05, 0.045, 0.04), lent * 0.85);
    } else {
      alb *= 0.55 + 0.9 * f1 * (0.5 + f2);
      alb = mix(alb, vec3f(0.16, 0.17, 0.13), smoothstep(0.6, 0.7, q1.g) * 0.4);
    }
    alb *= cu2.e.y;
    n = normalize(n + (vec3f(f1, f2, f3) - 0.5) * 0.9 * detail);
    snow = smoothstep(0.55, 0.8, ng.y + (q2.r - 0.5) * 0.9) * i.m.y;
    sn = normalize(ng + vec3f(0, 0.6, 0));
  }
  n = normalize(mix(n, sn, snow));
  var S = flSurf(i.wp, n, mix(alb * cu2.f.z, vec3f(0.93, 0.95, 0.97) * cu2.e.x, snow));
  S.ng = normalize(mix(ng, sn, snow * 0.5)); S.ao = ao; S.snow = snow; S.rough = mix(0.75, 0.6, snow); S.wrap = 0.25 * (1.0 - snow); S.vis = i.k.y;
  S.trans = select(0.0, 0.3, kind == 0u && i.uv.y <= 1.0 && i.m.w > 0.5);
  var c = flShade(S, i.pos.xy);
  ${L.mpost || ''}
  return flOut(c, staticVelocity(i.wp), n, S.rough, select(FL_BARK, FL_SNOW, snow > 0.5));
}`;

const MSH = /* wgsl */ `
@group(2) @binding(2) var<storage, read> cverts: array<vec4f>;
@group(2) @binding(3) var<storage, read> cdraw: array<u32>;
@vertex fn vsMS(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  return shadowPass.viewProj * vec4f(cPos(cinst[cdraw[ii]], cverts[vi * 4u].xyz), 1.0);
}`;

function layout(dev, spec, vis) {
  const entries = [...spec].map((c, binding) => ({
    binding,
    visibility: vis,
    buffer: { type: c === 'u' ? 'uniform' : 'read-only-storage' },
  }));
  const l = dev.createBindGroupLayout({ entries });
  return {
    layout: l,
    bind: (rs) =>
      dev.createBindGroup({ layout: l, entries: rs.map((b, binding) => ({ binding, resource: { buffer: b } })) }),
  };
}
function workBuf(dev, cap) {
  const f = new Float32Array(cap * 8);
  return {
    f,
    u: new Uint32Array(f.buffer),
    n: 0,
    cap,
    buf: dev.createBuffer({ size: cap * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
  };
}

export function createRenderer(ctx, core, lib, inst, opt = {}) {
  const r = ctx.renderer,
    dev = r.device,
    P = { ...LOOK, ...(opt.look || {}) },
    hooks = opt.hooks || {};
  const arch = lib.arch,
    N = inst.n;
  const CELL = 12,
    keyOf = (i) => (Math.floor(inst.f[i * IW] / CELL) + 2048) * 4096 + Math.floor(inst.f[i * IW + 2] / CELL) + 2048;
  const keys = new Float64Array(N);
  for (let i = 0; i < N; i++) keys[i] = keyOf(i);
  const order = Uint32Array.from({ length: N }, (_, i) => i).sort(
    (a, b) => keys[a] - keys[b] || inst.f[a * IW + 15] - inst.f[b * IW + 15],
  );
  const F = new Float32Array(Math.max(1, N) * IW),
    U = new Uint32Array(F.buffer);
  const src = new Uint32Array(inst.f.buffer, inst.f.byteOffset, inst.f.length);
  const softI = new Uint8Array(N),
    gone = new Uint8Array(N),
    prio = new Float32Array(N).fill(1),
    bnd = new Float32Array(N * 4),
    aid = new Uint16Array(N),
    cells = [];
  const extraI = new Uint8Array(N),
    xFrom = opt.extra ? opt.extra.from : 1e9;
  let cell = null;
  for (let j = 0; j < N; j++) {
    const i = order[j];
    U.set(src.subarray(i * IW, i * IW + IW), j * IW);
    const o = j * IW,
      A = arch[F[o + 15]],
      s = F[o + 3];
    aid[j] = A.id;
    if (i >= xFrom) extraI[j] = 1;
    if (U[o + 14] >>> 24) prio[j] = P.prio;
    softI[j] = A.soft || (U[o + 14] >>> 24 > 64 && U[o + 14] >>> 24 < 192) ? 1 : 0;
    const cx = F[o],
      cy = F[o + 1] + A.cy * s * F[o + 10],
      cz = F[o + 2],
      rad = A.rad * s * Math.max(1, F[o + 10]) + 0.1;
    bnd[j * 4] = cx;
    bnd[j * 4 + 1] = cy;
    bnd[j * 4 + 2] = cz;
    bnd[j * 4 + 3] = rad;
    if (!cell || cell.key !== keys[i])
      cells.push((cell = { key: keys[i], i0: j, i1: j, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
    cell.i1 = j + 1;
    for (let k = 0; k < 3; k++) {
      cell.lo[k] = Math.min(cell.lo[k], bnd[j * 4 + k] - rad);
      cell.hi[k] = Math.max(cell.hi[k], bnd[j * 4 + k] + rad);
    }
  }
  if (N) {
    const sd = r.sun.dir,
      hl = Math.hypot(sd[0], sd[2]) || 1,
      ux = sd[0] / hl,
      uz = sd[2] / hl,
      rise = sd[1] / hl;
    const CS = 0.5,
      G = new Map(),
      key = (i, j) => (i + 8192) * 16384 + j + 8192;
    for (let j = 0; j < N; j++) {
      const o = j * IW,
        A = arch[aid[j]];
      if (!A.area || A.small || extraI[j]) continue;
      const s = F[o + 3],
        h = A.top * s * F[o + 10],
        rad = Math.max(0.2, A.foot * s),
        dens = (A.area * s * s) / (Math.PI * rad * rad + 0.05);
      const ci = Math.floor(F[o] / CS),
        cj = Math.floor(F[o + 2] / CS),
        m = Math.min(4, Math.ceil(rad / CS));
      for (let b = -m; b <= m; b++)
        for (let a = -m; a <= m; a++) {
          const dd = Math.hypot((ci + a + 0.5) * CS - F[o], (cj + b + 0.5) * CS - F[o + 2]);
          if (dd > rad + CS * 0.5) continue;
          const k = key(ci + a, cj + b);
          let c = G.get(k);
          if (!c) G.set(k, (c = [0, 0, -1e9]));
          c[0] += dens * (A.dense ? 1 : 0.6);
          c[1] = Math.max(c[1], h);
          c[2] = Math.max(c[2], F[o + 1] + h * 0.8);
        }
    }
    for (let j = 0; j < N; j++) {
      const o = j * IW,
        A = arch[aid[j]];
      if (!A.area || A.small || extraI[j]) continue;
      const x = F[o],
        y = F[o + 1],
        z = F[o + 2],
        s = F[o + 3],
        own = Math.max(0.3, A.foot * s * 0.8);
      let tau = 0;
      for (let q = 0; q < 6; q++) {
        const d = own + 0.25 + q * 0.5,
          c = G.get(key(Math.floor((x + ux * d) / CS), Math.floor((z + uz * d) / CS)));
        if (c && c[2] > y + 0.15 + d * rise)
          tau += Math.min(c[0], 1.2) * 0.6 * Math.min(1, (c[2] - y - d * rise) / 0.4);
      }
      const c0 = G.get(key(Math.floor(x / CS), Math.floor(z / CS)));
      U[o + 14] = un8(
        Math.min(1, tau / 3),
        Math.min(1, (c0 ? c0[0] : 0) / 1.5),
        Math.max(0.1, (A.top || A.h) / 4),
        A.under ? 0.5 : prio[j] > 1 ? 1 : 0,
      );
    }
  }
  for (const c of cells) {
    c.c = c.lo.map((l, k) => (l + c.hi[k]) / 2);
    c.r = Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]) / 2;
  }
  const tw = tangle(opt.shots, F, N, IW, arch, aid, opt.dress || {});
  let nThin = 0;
  for (let j = 0; j < N; j++) {
    F[j * IW + 15] = packEase(tw[j], arch[aid[j]]);
    if (tw[j] > 0.05) nThin++;
  }
  if (opt.dress?.thin != null && opt.look?.easeThin == null) P.easeThin = opt.dress.thin;
  const easeK = () => Math.max(0, P.ease * (opt.knob ? opt.knob.strength * opt.knob.grass : 1));
  const ib = storageBuffer(dev, F, 'coverInst'),
    sb = storageBuffer(dev, lib.segs.length ? lib.segs : new Float32Array(SW), 'coverSegs');
  const ubo = uniformBuffer(dev, 224, 'coverU'),
    U8 = new Float32Array(56);
  const MAXW = 60000;
  const W = workBuf(dev, MAXW),
    tmp8 = { f: new Float32Array(MAXW * 8), n: 0 };
  tmp8.u = new Uint32Array(tmp8.f.buffer);
  const gE = layout(dev, 'urrr', GPUShaderStage.COMPUTE),
    bgE = gE.bind([ubo, ib, sb, W.buf]);
  const common = COMMON(hooks.common);
  const lit = opt.lit || withLight(r.commonWGSL);
  const emitSrc =
    lit === r.commonWGSL
      ? core.EMIT
      : core.EMIT.startsWith(r.commonWGSL)
        ? lit + core.EMIT.slice(r.commonWGSL.length)
        : withLight(core.EMIT);
  if (/fn flCalm\(/.test(emitSrc)) hooks.shadow = (hooks.shadow || '') + 'sh *= 1.0 - 0.2 * flCalm(M);';
  if (core.ribbons)
    hooks.soft =
      `if ((W.a.z & 0x80000000u) != 0u) { s.blur = cu2.h.x * cu.res.y / 1080.0; }
  if (reach0 < 0.0) { s.noZ = true; }
  // undergrowth behind focus softens a little with distance, so thin stems hold steady as the camera travels
  if (under && cu2.k.w > 0.0 && (W.a.z & 0x80000000u) == 0u) { let zc = max((frame.viewProjNJ * vec4f(I.a.xyz, 1.0)).w, 0.1); let dz2 = max(zc - cu2.k.z, 0.0); s.wide = min(1.8, (cu2.k.w * dz2 / zc * 0.3 + 0.5 * smoothstep(2.0, 12.0, dz2) * cu2.l.z)) * cu.res.y / 1080.0; }
  let lying = cr0 > 0.5;
  // pieces lying on the snow are tested a little nearer the lens so that small mismatches of the ground do not swallow them
  if (lying) { s.pull = clamp(0.025 / max(abs(V.y), 0.03), 0.05, 0.7); }
  if (!agg && !isSnow && !isNeedle && !under && cu2.i.x > 0.0) {
    let ssd = f32(hashU((g.d.w >> 16u) * 31u + W.a.x * 7919u) & 255u) / 255.0;
    var kind = 2.0;
    if (mat == 7u) { kind = 1.0; } else if (isWood) { kind = select(3.0, 6.0, isFine || lying); } else if (mat == 3u || mat == 5u) { kind = 4.0; } else if (mat == 6u) { kind = 5.0; }
    let pf = 0.4 + 1.2 * fract(I.c.w * 5.1);
    var fa = cu2.h.y * select(1.8, 0.08, isFine) * (0.1 + 1.0 * hgt) * pf * smoothstep(0.35, 0.9, ssd + 0.1);
    if (isWood) { fa *= 0.6; }
    if (lying) { fa = 0.0; }
    s.det = vec4f(f32(g.d.w & 0xffffu) * 0.001, ssd, kind, fa * cu2.i.x);
    s.frostC = vec3f(0.86, 0.89, 0.94) * (amb * ao * 1.3 + sun * T1 * (0.1 + 0.2 * pow(saturate(ct), 4.0)));
  }` +
      EASE_SOFT +
      `
  if (cu2.n.y > 0.5) { s.col = lodShade(cu2.n.y, 5.0, M, sN(N + vec3f(0.0, 0.3, 0.0)), 0.85, s.col); s.det = vec4f(0.0); }`;
  if (core.ribbons) hooks.pre = (hooks.pre || '') + LOD_WGSL;
  if (core.ribbons)
    hooks.slot = 'ribSlot = ((W.a.z >> 9u) & 0x3fffffu) + lane; if (ribSlot >= u32(cu.res.w)) { return; }';
  const kE = dev.createComputePipeline({
    label: 'coverEmit',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, core.emitLayout, gE.layout] }),
    compute: { module: shader(dev, emitSrc + common + FIB + EMIT(hooks), 'coverEmit'), entryPoint: 'emitC' },
  });
  let dense = null;
  const NC = 4,
    SMAX = 12000;
  const SWs = [0, 1, 2, 3].map(() => workBuf(dev, SMAX));
  const gS = layout(dev, 'urrr', GPUShaderStage.VERTEX),
    bgS = SWs.map((w) => gS.bind([ubo, ib, sb, w.buf]));
  const qi = new Uint16Array(64 * 6);
  for (let i = 0; i < 64; i++) qi.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
  const qib = indexBuffer(dev, qi, 'coverQuad');
  const pS = dev.createRenderPipeline({
    label: 'coverFibSh',
    layout: r.pipelineLayout([gS.layout], true),
    vertex: {
      module: shader(dev, r.commonWGSL + SHADOW_PASS_WGSL + common + FIB + FSH, 'coverFibSh'),
      entryPoint: 'vsC',
    },
    depthStencil: DEPTH_STATE,
  });
  let mesh = null;
  if (lib.mi.length) {
    const vb = storageBuffer(dev, lib.mv, 'coverVerts'),
      mib = indexBuffer(dev, lib.mi, 'coverIdx');
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const gM = layout(dev, 'urrr', VF),
      gMS = layout(dev, 'urrr', GPUShaderStage.VERTEX);
    const lists = [0, 1, 2, 3, 4].map(() => ({
      d: new Uint32Array(8192),
      buf: dev.createBuffer({ size: 8192 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
      draws: [],
    }));
    lists.forEach((l, i) => (l.bg = (i ? gMS : gM).bind([ubo, ib, vb, l.buf])));
    const mod = shader(dev, lit + common + MESH(hooks), 'coverMesh');
    const pM = dev.createRenderPipeline({
      label: 'coverMesh',
      layout: r.pipelineLayout([gM.layout]),
      vertex: { module: mod, entryPoint: 'vsM' },
      fragment: { module: mod, entryPoint: 'fsM', targets: OPAQUE_TARGETS },
      depthStencil: DEPTH_STATE,
      primitive: { cullMode: 'none' },
    });
    const pMS = dev.createRenderPipeline({
      label: 'coverMeshSh',
      layout: r.pipelineLayout([gMS.layout], true),
      vertex: {
        module: shader(dev, r.commonWGSL + SHADOW_PASS_WGSL + common + MSH, 'coverMeshSh'),
        entryPoint: 'vsMS',
      },
      depthStencil: DEPTH_STATE,
    });
    const buckets = arch.map((A) => (A.mesh ? [] : null));
    mesh = { lists, buckets, pM, pMS, mib };
  }
  const flushMesh = (l) => {
    l.draws.length = 0;
    let n = 0;
    for (let a = 0; a < arch.length; a++) {
      const b = mesh.buckets[a];
      if (!b || !b.length) continue;
      const k = Math.min(b.length, 8192 - n);
      if (k > 0) {
        for (let i = 0; i < k; i++) l.d[n + i] = b[i];
        l.draws.push(arch[a].mesh.first, arch[a].mesh.count, n, k);
        n += k;
      }
      b.length = 0;
    }
    if (n) dev.queue.writeBuffer(l.buf, 0, l.d, 0, n);
  };
  const gainOf = (Lv, drawn, band) => {
    if (drawn >= Lv.n) return 1;
    const full = Math.max(0, Math.ceil(drawn - band));
    let a = Lv.cum[Math.min(full, Lv.n)];
    for (let j = full; j < drawn && j < Lv.n; j++) a += (Lv.cum[j + 1] - Lv.cum[j]) * Math.min(1, (drawn - j) / band);
    return Lv.A / Math.max(a, 1e-12);
  };
  const push = (B, i, first, cnt, flags, reach, drawn, gain, fade, band) => {
    if (B.n >= (B.cap || MAXW)) return;
    const o = B.n++ * 8;
    B.u[o] = i;
    B.u[o + 1] = first;
    B.u[o + 2] = cnt | flags;
    B.f[o + 3] = reach;
    B.f[o + 4] = drawn;
    B.f[o + 5] = gain;
    B.f[o + 6] = fade;
    B.f[o + 7] = band;
  };
  let total = 0,
    slots = 0,
    by = null,
    softNow = softI,
    noZ = null;
  const emitLevel = (i, Lv, drawn, fade, reach, gmax) => {
    if (extraI[i] && !dense?.tufts) return;
    if (dense?.active) {
      const left = dense.take(i, Lv, drawn, fade, reach, !!(noZ && noZ[i]), !!softNow[i], gmax);
      if (left <= 0.003 || extraI[i]) return;
      if (left < 1) fade *= -Math.log(1 - 0.95 * left) / 3;
    }
    let band = 0,
      gain = 1;
    if (drawn < Lv.n) {
      band = Math.max(drawn * 0.3, 1);
      gain = Math.min(gmax, gainOf(Lv, drawn, band));
    } else if (Lv.part) gain = Math.min(gmax, Lv.A / Lv.cum[Lv.n]);
    const n = Math.min(Lv.n, Math.ceil(drawn)),
      fl = (Lv.agg ? 0x100 : 0) | (softNow[i] ? 0x80000000 : 0);
    total += n;
    if (by) {
      const g = arch[aid[i]].group + (Lv.agg ? '*' : '');
      by[g] = (by[g] || 0) + n;
    }
    if (noZ && noZ[i]) reach = -Math.max(reach, 0.01);
    let k = 0;
    for (; n - k > 16; k += 64) {
      const c = Math.min(64, n - k);
      push(W, i, Lv.first + k, c, (fl | (slots << 9)) >>> 0, reach, drawn - k, gain, fade, band);
      slots += c;
    }
    for (; k < n; k += 8) {
      const c = Math.min(8, n - k);
      push(tmp8, i, Lv.first + k, c, (fl | (slots << 9)) >>> 0, reach, drawn - k, gain, fade, band);
      slots += c;
    }
  };
  let vis = new Int32Array(4096),
    visW = new Float32Array(4096 * 2);
  const dynA = new Float32Array(N),
    dynL = new Float32Array(N);
  const stats = {
    instances: N,
    cells: cells.length,
    libSegs: lib.nseg,
    drawn: 0,
    visible: 0,
    cpuMs: 0,
    scale: 1,
    thinned: nThin,
  };
  const cost = (Lv, lf) => 30 + ((Lv.len / lf) * 0.8 + 1) * (2 + Math.min(Lv.wid / lf, 6)) * 0.5;
  const resH = () => (r.outH && r.outH > r.height ? r.height + (r.outH - r.height) * 0.7 : r.height);
  const frustum = (M, pad = 0.1) => {
    const sx = Math.hypot(M[0], M[4], M[8]),
      sy = Math.hypot(M[1], M[5], M[9]);
    return (x, y, z, rad) => {
      const w = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (w < -rad) return -1e9;
      const cx = M[0] * x + M[4] * y + M[8] * z + M[12];
      if (Math.abs(cx) > w * (1 + pad - 0.1) + rad * (sx + 0.1)) return -1e9;
      const cy = M[1] * x + M[5] * y + M[9] * z + M[13];
      if (Math.abs(cy) > w * (1 + pad - 0.1) + rad * (sy + 0.1)) return -1e9;
      return w;
    };
  };
  const zFrom = (fovY, foc) => (P.nearCut > 0 && fovY < 0.2 ? foc * 0.75 : 0);
  const cocOf = (lens) => (z) =>
    !lens
      ? 0
      : lens.cocAt
        ? lens.cocAt(z)
        : Math.min(lens.maxCoc, Math.abs((lens.cocInf * (z - lens.focus)) / Math.max(z, 1e-3)));
  const askOf = (i, foot) => {
    const s = F[i * IW + 3];
    return ((arch[aid[i]].ask * s * s * F[i * IW + 10]) / (foot * foot)) * prio[i];
  };
  const fit = (n, k) => (k <= 1 ? n : n / (1 + (k - 1) * Math.min(2, 0.7 + Math.sqrt(n / 600) * 0.6)));
  const plan = (i, apx, lf, k, out) => {
    const A = arch[aid[i]],
      s = F[i * IW + 3],
      jit = F[i * IW + 11],
      q = Math.max(0.05, P.quality);
    const [L0, L1, L2] = A.levels;
    const reach = Math.min(2.0, 0.5 + A.foot * s * 1.6),
      hp = A.top / lf;
    let fade = Math.min(1, (apx - P.minPx * 0.5) / P.minPx);
    const Lv = lf * (0.8 + 0.4 * jit) < P.coarse || A.small ? L0 : L1;
    const n = fit(Math.min(apx / P.pxArea, Lv.n * 1.5), k);
    if (A.debris) {
      const m = fit(Math.min(L0.n, apx / P.pxArea), 1 + (k - 1) * 0.5);
      if (m < 1) return;
      out(i, L0, Math.min(L0.n, m), fade, 0.3, 1.6, lf);
      return;
    }
    if (A.under) {
      const Lv = hp > 500 ? L0 : L1,
        m = Math.min(Lv.n, 420, (apx / 14 + hp * 0.5) * Math.min(1, q)) / Math.pow(Math.max(1, k), 0.8);
      if (hp > 30 && m > L2.n * 1.5) {
        out(i, Lv, m > Lv.n * 0.95 ? Lv.n : m, fade, reach, 4, lf);
        return;
      }
      if (hp > 4)
        out(
          i,
          L2,
          Math.min(L2.n, Math.max(3, (hp * 0.6) / Math.sqrt(Math.max(1, k)))),
          fade * Math.min(1, (hp - 4) / 6),
          reach,
          5,
          lf,
        );
      return;
    }
    if (A.form) {
      if (hp > 12) {
        out(i, L0, L0.n, fade, reach, 1, lf);
        return;
      }
    }
    if (A.fine && !A.soft) {
      if (hp > 50) {
        const fl =
          (L0.n * Math.min(1, (0.2 + 0.8 * Math.min(1, (hp - 50) / 200)) * Math.min(1, q))) / Math.sqrt(Math.max(1, k));
        out(i, L0, Math.min(L0.n, Math.max(n, fl)), fade, reach, 1.6, lf);
        return;
      }
    } else if (A.thin && hp > 40) {
      const fl = L0.n * Math.min(1, (hp > 120 ? 0.8 : 0.4) * Math.min(1, q));
      out(i, L0, Math.min(L0.n, Math.max(n, fl)), fade, reach, 1.5, lf);
      return;
    }
    if (A.soft) {
      out(i, L0, Math.min(L0.n, Math.max(n, L0.n * 0.6 * Math.min(1, hp / 150))), fade, reach, 2, lf);
      return;
    }
    if (A.small) {
      if (n < 2) {
        fade *= Math.max(0, n - 1);
        if (fade <= 0) return;
      }
      out(i, Lv, Math.min(Lv.n, Math.max(n, 2)), fade, reach, 12, lf);
      return;
    }
    const lim =
      hp > 50 ? Math.max(6, Math.min(L2.n, Lv.n / 30)) : Math.max(L2.n * 0.8, Lv.n / (Lv.part ? 6 : P.maxGain));
    const x = (n - lim) / (lim * 0.5);
    if (x > 0) out(i, Lv, n > Lv.n * 0.95 ? Lv.n : n, fade * Math.min(1, x), reach, P.maxGain, lf);
    if (x < 1) {
      const na = Math.max(1, Math.min(L2.n, (n * P.pxArea) / P.aggPx));
      out(i, L2, na > L2.n * 0.9 ? L2.n : na, fade * Math.min(1, 1 - Math.max(0, x)), reach, 8, lf);
    }
  };
  let fixed = null,
    fixedKey = '';
  const buildFixed = () => {
    const H = resH(),
      aspect = r.width / Math.max(1, r.height) || 16 / 9;
    fixed = opt.shots.map((S) => {
      const cams = S.cams.map((c) => {
        const M = mul(perspectiveRevInf(c.fovY, aspect, 0.05), lookAt(c.position, c.target, [0, 1, 0]));
        return {
          ...c,
          M,
          ppm: H / (2 * Math.tan(c.fovY / 2)),
          inF: frustum(M),
          wide: frustum(M, 0.5),
          coc: cocOf(c.lens),
        };
      });
      const foot = new Float32Array(N).fill(1e9),
        meshOn = new Uint8Array(N),
        sets = [];
      const near = new Uint8Array(N),
        soft = new Uint8Array(N);
      let cut = 0,
        nCut = 0;
      for (const c of cams) {
        const foc =
          c.lens?.focus ||
          Math.hypot(c.target[0] - c.position[0], c.target[1] - c.position[1], c.target[2] - c.position[2]);
        c.foc = foc;
        c.cut = P.nearCut * nearZone(c.fovY, foc);
        cut = Math.max(cut, c.cut);
        for (let i = 0; i < N; i++) {
          if (near[i] || gone[i] || arch[aid[i]].debris) continue;
          const x = bnd[i * 4],
            y = bnd[i * 4 + 1],
            z = bnd[i * 4 + 2],
            M = c.M,
            d = M[3] * x + M[7] * y + M[11] * z + M[15];
          if (d < c.cut && d > -bnd[i * 4 + 3] && c.wide(x, y, z, bnd[i * 4 + 3]) > -1e8) {
            near[i] = 1;
            nCut++;
          } else if (softI[i] && d > 0 && d < foc && c.fovY < 0.4) soft[i] = 1;
        }
      }
      const mc = cams[cams.length >> 1],
        half = mc.foc * Math.tan(mc.fovY / 2) * aspect;
      if (P.sparse > 0 && mc.fovY >= 0.15 && mc.fovY < 0.4 && half < 4.5)
        for (let i = 0; i < N; i++) {
          const A = arch[aid[i]];
          if (A.debris || A.under || near[i]) continue;
          for (const c of cams) {
            const M = c.M,
              d = M[3] * bnd[i * 4] + M[7] * bnd[i * 4 + 1] + M[11] * bnd[i * 4 + 2] + M[15];
            if (d > 0 && d < c.foc - 1.5 && c.wide(bnd[i * 4], bnd[i * 4 + 1], bnd[i * 4 + 2], bnd[i * 4 + 3]) > -1e8) {
              if (!softI[i] && F[i * IW + 11] % 1 < 0.5 * P.sparse) near[i] = 1;
              else soft[i] = 1;
              break;
            }
          }
        }
      if (P.calm > 0 && S.calm) {
        const path = cams.filter(
          (c) => c.fox && (c.fovY > 0.3 || isWide(c.fovY, c.foc * Math.tan(c.fovY / 2) * aspect)),
        );
        for (let i = 0; i < N && path.length; i++) {
          if (near[i] || gone[i]) continue;
          const o = i * IW,
            A = arch[aid[i]],
            x = F[o],
            y = F[o + 1],
            z = F[o + 2],
            wob = 0.85 + 0.3 * (F[o + 11] % 1);
          let hit = S.patch ? S.patch(x, z) > 0.25 : false;
          for (let j = 0; j < path.length && !hit; j++) {
            const c = path[j],
              M = c.M,
              fx = c.fox;
            const dx = x - fx[0],
              dz = z - fx[2];
            if (Math.hypot(dx, dz) < 3.4 * P.calm * wob) {
              hit = true;
              break;
            }
            const pr = (X, Y, Z) => {
              const w = M[3] * X + M[7] * Y + M[11] * Z + M[15];
              return [(M[0] * X + M[4] * Y + M[8] * Z + M[12]) / w, (M[1] * X + M[5] * Y + M[9] * Z + M[13]) / w, w];
            };
            const f = pr(fx[0], fx[1], fx[2]),
              q = pr(x, y, z);
            if (f[2] < 1 || q[2] < 1 || q[2] > f[2] + 9 * P.calm) continue;
            const sy = Math.hypot(M[1], M[5], M[9]),
              top = q[1] + (A.top * F[o + 3] * F[o + 10] * sy) / q[2];
            const back = Math.max(0, q[2] - f[2]),
              hw =
                Math.max(0.4 * P.calm, (3.0 * P.calm * sy) / aspect / f[2]) *
                (1 - 0.5 * Math.min(1, Math.max(0, (back - 3) / 6)));
            if (Math.abs(q[0] - f[0]) < hw * wob && top > f[1] - 0.45 * P.calm && q[1] < f[1] + 0.25) hit = true;
          }
          if (hit) {
            near[i] = 1;
            nCut++;
          }
        }
      }
      let softZ = 0;
      for (const c of cams) {
        const set = [];
        for (let i = 0; i < N; i++) {
          if (gone[i]) continue;
          const x = bnd[i * 4],
            y = bnd[i * 4 + 1],
            z = bnd[i * 4 + 2],
            rad = bnd[i * 4 + 3],
            A = arch[aid[i]];
          const dist = Math.max(0.3, Math.hypot(x - c.position[0], y - c.position[1], z - c.position[2]));
          const w = c.wide(x, y, z, rad),
            ft = (dist / c.ppm) * (A.soft ? 1 : 1 + 0.18 * c.coc(Math.max(w > -1e8 ? w : dist, 0.2)));
          if (ft < foot[i]) foot[i] = ft;
          if (dist > P.far || near[i]) continue;
          if (w > -1e8 && A.mesh && rad / ft > 4 && dist < 120) meshOn[i] = 1;
          const w0 = c.inF(x, y, z, rad);
          if (w0 === -1e9) continue;
          if (soft[i]) softZ = Math.max(softZ, w0, 0.5);
          if (A.levels.length && askOf(i, ft) >= P.minPx * 0.5) set.push(i);
        }
        sets.push(set);
      }
      const apx = new Float32Array(N),
        lf = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        apx[i] = askOf(i, foot[i]);
        lf[i] = foot[i] / F[i * IW + 3];
      }
      const k = solveFixed(sets, apx, lf);
      const rec = new Array(N);
      const keep = (i, Lv, dr, f, rc, g) => {
        (rec[i] ||= []).push(Lv, dr, f, rc, g);
      };
      for (let i = 0; i < N; i++)
        if (
          !gone[i] &&
          !near[i] &&
          (!extraI[i] || S.id === opt.extra.shot) &&
          arch[aid[i]].levels.length &&
          apx[i] >= P.minPx * 0.5
        )
          plan(i, apx[i], lf[i], k, keep);
      const mid = cams[cams.length >> 1],
        key = new Float32Array(N);
      for (let i = 0; i < N; i++)
        key[i] = Math.hypot(
          bnd[i * 4] - mid.position[0],
          bnd[i * 4 + 1] - mid.position[1],
          bnd[i * 4 + 2] - mid.position[2],
        );
      const cocS = softZ && mid.lens ? mid.coc(softZ) : -1;
      const zf = zFrom(mid.fovY, mid.foc);
      let nz = null;
      if (zf > 0) {
        nz ||= new Uint8Array(N);
        for (const c of cams) {
          const lim = c.foc * 0.75,
            M = c.M;
          for (let i = 0; i < N; i++) {
            if (!rec[i] || nz[i]) continue;
            const d = M[3] * bnd[i * 4] + M[7] * bnd[i * 4 + 1] + M[11] * bnd[i * 4 + 2] + M[15];
            if (d < lim && d > -2 && c.wide(bnd[i * 4], bnd[i * 4 + 1], bnd[i * 4 + 2], bnd[i * 4 + 3]) > -1e8)
              nz[i] = 1;
          }
        }
      }
      let cmin = 1e9;
      for (const c of cams) cmin = Math.min(cmin, c.cut);
      return {
        id: S.id,
        t0: S.t0,
        t1: S.t1,
        cams,
        rec,
        meshOn,
        key,
        k,
        softZ,
        cocS,
        soft,
        cut,
        nCut,
        zFrom: 0,
        noZ: nz,
        foc: mid.foc,
        fov: mid.fovY,
        cocK: mid.lens ? ((mid.lens.cocInf || 0) * 1080) / Math.max(1, r.height) : 0,
        guard: Math.min(cmin, 6) * 0.8,
      };
    });
    stats.shots = fixed.map((f) => +f.k.toFixed(2));
    stats.nearCut = fixed.map((f) => f.cut.toFixed(1) + 'm/' + f.nCut).join(' ');
  };
  const solveFixed = (sets, apx, lf) => {
    const q = Math.max(0.05, P.quality),
      bud = P.budget * q,
      wk = P.work * q;
    let used = 0,
      usedW = 0;
    const count = (i, Lv, dr, f, rc, g, l) => {
      const n = Math.min(Lv.n, Math.ceil(dr));
      used += n;
      usedW += n * cost(Lv, l);
    };
    const overAt = (k) => {
      let o = 0;
      for (const S of sets) {
        used = usedW = 0;
        for (let v = 0; v < S.length; v++) {
          const i = S[v];
          plan(i, apx[i], lf[i], k, count);
        }
        o = Math.max(o, used / bud, usedW / wk);
      }
      return o;
    };
    const o1 = overAt(1);
    if (o1 <= 1) return 1;
    let lo = 1,
      hi = Math.max(2, o1);
    for (let it = 0; it < 6 && overAt(hi) > 1; it++) {
      lo = hi;
      hi *= 2;
    }
    for (let it = 0; it < 6; it++) {
      const m = Math.sqrt(lo * hi);
      if (overAt(m) > 1) lo = m;
      else hi = m;
    }
    return hi;
  };
  const ensureFixed = () => {
    if (!opt.shots?.length || !P.stable) return null;
    const key = [
      P.quality,
      P.budget,
      P.work,
      P.pxArea,
      P.maxGain,
      P.aggPx,
      P.minPx,
      P.coarse,
      P.far,
      P.nearCut,
      P.calm,
      P.sparse,
      resH(),
      r.width,
      stats.cleared || 0,
    ].join();
    if (key !== fixedKey) {
      fixedKey = key;
      buildFixed();
    }
    return fixed;
  };
  if (core.ribbons)
    try {
      dense = createDense(ctx, {
        extra: extraI,
        lib,
        F,
        U,
        aid,
        bnd,
        N,
        IW,
        P,
        gainOf,
        ubo,
        ib,
        sb,
        common,
        fib: FIB,
        emitSrc,
        emitBody: EMIT,
        lit,
        core,
        hooks,
        fixed: () => (r.height > 16 ? ensureFixed() : null),
      });
    } catch (e) {
      console.error('[cover dense]', e);
      if (ctx.options?.filmStrict) throw e;
    }
  const miss = (S, fr) => {
    let b = 1e9;
    const c = fr.cam,
      M = fr.viewProjNJ;
    for (const q of S.cams)
      b = Math.min(
        b,
        Math.hypot(q.position[0] - c.position[0], q.position[1] - c.position[1], q.position[2] - c.position[2]) +
          20 * (1 - (q.M[3] * M[3] + q.M[7] * M[7] + q.M[11] * M[11])) +
          10 * Math.abs(Math.log(q.fovY / c.fovY)),
      );
    return b;
  };
  const shotFor = (fr) => {
    const L = ensureFixed();
    if (!L) return null;
    const t = fr.time ?? 0;
    let j = L.findIndex((S) => t >= S.t0 && t < S.t1);
    if (j < 0) j = t < L[0].t0 ? 0 : L.length - 1;
    for (const o of [j - 1, j + 1]) {
      if (!L[o] || Math.min(Math.abs(t - L[j].t0), Math.abs(t - L[j].t1)) > 0.1) continue;
      const a = miss(L[j], fr);
      if (a > 0.5 && miss(L[o], fr) < a * 0.2) return L[o];
    }
    return L[j];
  };
  if (opt.extra) stats.tufts = { list: opt.extra.list, why: opt.extra.list.why };
  const gen = {
    name: 'cover',
    params: P,
    stats,
    on: true,
    clear(test) {
      let n = 0;
      for (let i = 0; i < N; i++) {
        if (gone[i]) continue;
        const o = i * IW,
          A = arch[aid[i]],
          s = F[o + 3];
        if (test(F[o], F[o + 1], F[o + 2], Math.min(A.foot * s, 1.5), A.top * s * F[o + 10])) {
          gone[i] = 1;
          n++;
        }
      }
      if (n) for (const S of SWs) S.key = '';
      stats.cleared = (stats.cleared || 0) + n;
      return n;
    },
    replan(shots) {
      if (shots?.length) opt.shots = shots;
      fixedKey = '';
      if (r.height > 16) ensureFixed();
    },
    update(fr) {
      const t0 = performance.now();
      const M = fr.viewProjNJ,
        cam = fr.cam.position,
        H = resH();
      const ppm = H / (2 * Math.tan(fr.cam.fovY / 2));
      const FX = shotFor(fr);
      const free = !!FX && !!dense && fr.cam.shotId == null && dense.away(FX, fr);
      const lens = FX ? null : r.lens ? r.lens(fr) : opt.lens?.(fr);
      const coc = cocOf(lens);
      let softZ = FX ? FX.softZ : 0;
      softNow = FX ? FX.soft : softI;
      const foc =
          lens?.focus || Math.hypot(fr.cam.target[0] - cam[0], fr.cam.target[1] - cam[1], fr.cam.target[2] - cam[2]),
        cut = FX ? 0 : P.nearCut * nearZone(fr.cam.fovY, foc);
      gen.zFrom = FX ? FX.zFrom : zFrom(fr.cam.fovY, foc);
      noZ = FX ? FX.noZ : null;
      W.n = 0;
      tmp8.n = 0;
      total = 0;
      slots = 0;
      by = gen.profile ? {} : null;
      dense?.begin(fr, FX);
      let nv = 0,
        load = 0;
      const inF = frustum(M);
      for (const c of cells) {
        const dx = c.c[0] - cam[0],
          dz = c.c[2] - cam[2];
        if (dx * dx + dz * dz > (P.far + c.r) ** 2) continue;
        if (inF(c.c[0], c.c[1], c.c[2], c.r) === -1e9) continue;
        for (let i = c.i0; i < c.i1; i++) {
          if (gone[i]) continue;
          const x = bnd[i * 4],
            y = bnd[i * 4 + 1],
            z = bnd[i * 4 + 2],
            rad = bnd[i * 4 + 3];
          const w = inF(x, y, z, rad);
          if (w === -1e9) continue;
          const A = arch[aid[i]],
            s = F[i * IW + 3];
          if (nv >= vis.length) {
            const a = new Int32Array(nv * 2);
            a.set(vis);
            vis = a;
            const b = new Float32Array(nv * 4);
            b.set(visW);
            visW = b;
          }
          if (FX) {
            if (FX.meshOn[i] && P.mesh > 0) mesh.buckets[A.id].push(i);
            if (FX.rec[i]) vis[nv++] = i;
            continue;
          }
          if (w < cut * 0.55 - rad && !A.debris) continue;
          if (extraI[i]) continue;
          const dist = Math.max(0.3, Math.hypot(x - cam[0], y - cam[1], z - cam[2]));
          const foot = (dist / ppm) * (A.soft ? 1 : 1 + 0.18 * coc(Math.max(w, 0.2)));
          if (softI[i]) softZ = Math.max(w, 0.5);
          if (A.mesh && P.mesh > 0 && rad / foot > 4 && dist < 120) mesh.buckets[A.id].push(i);
          if (!A.levels.length) continue;
          const apx = askOf(i, foot);
          if (apx < P.minPx * 0.5) continue;
          vis[nv] = i;
          dynA[i] = apx;
          dynL[i] = foot / s;
          nv++;
        }
      }
      let ord = null;
      if (core.ribbons) {
        ord = new Uint32Array(nv);
        const key = new Float64Array(nv);
        for (let v = 0; v < nv; v++) {
          const i = vis[v] * 4;
          const w = FX ? FX.key[vis[v]] : M[3] * bnd[i] + M[7] * bnd[i + 1] + M[11] * bnd[i + 2] + M[15];
          key[v] = Math.max(0, Math.min(1e6, Math.round(4000 * 100 - w * 100))) * 65536 + v;
        }
        key.sort();
        for (let v = 0; v < nv; v++) ord[v] = key[v] % 65536;
      }
      let k;
      if (FX) {
        k = FX.k;
        for (let vv = 0; vv < nv; vv++) {
          const i = vis[ord ? ord[vv] : vv],
            R = FX.rec[i];
          for (let j = 0; j < R.length; j += 5) emitLevel(i, R[j], R[j + 1], R[j + 2], R[j + 3], R[j + 4]);
        }
      } else {
        k = solveFixed([vis.subarray(0, nv)], dynA, dynL);
        for (let vv = 0; vv < nv; vv++) {
          const i = vis[ord ? ord[vv] : vv];
          plan(i, dynA[i], dynL[i], k, emitLevel);
        }
      }
      dense?.end();
      const n64 = W.n,
        n8 = Math.min(tmp8.n, MAXW - n64);
      W.u.set(tmp8.u.subarray(0, n8 * 8), n64 * 8);
      if (n64 + n8) dev.queue.writeBuffer(W.buf, 0, W.u, 0, (n64 + n8) * 8);
      gen.groups = n64 + Math.ceil(n8 / 8);
      gen.slots = slots;
      if (mesh) flushMesh(mesh.lists[0]);
      slots = 0;
      for (let c = 0; c < NC; c++) {
        if (r.cascades) {
          const m = r.cascades.mats[c],
            key = m[0] + ',' + m[12] + ',' + m[13] + ',' + m[14] + ',' + P.shadow + ',' + P.shadowK;
          if (SWs[c].key === key) continue;
          SWs[c].key = key;
        }
        const S = SWs[c];
        S.n = 0;
        S.n8 = 0;
        tmp8.n = 0;
        if (P.shadow > 0 && r.cascades) {
          const m = r.cascades.mats[c],
            ax = Math.hypot(m[0], m[4], m[8]),
            ay = Math.hypot(m[1], m[5], m[9]),
            tx = r.cascades.texels[c];
          const inS = (x, y, z, rad) =>
            Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) <= 1 + rad * ax &&
            Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) <= 1 + rad * ay;
          let cnt = 0;
          for (const ce of cells) {
            if (!inS(ce.c[0], ce.c[1], ce.c[2], ce.r)) continue;
            for (let i = ce.i0; i < ce.i1; i++) {
              if (gone[i]) continue;
              if (!inS(bnd[i * 4], bnd[i * 4 + 1], bnd[i * 4 + 2], bnd[i * 4 + 3])) continue;
              const A = arch[aid[i]],
                s = F[i * IW + 3];
              if (A.mesh && bnd[i * 4 + 3] / tx > 6) mesh.buckets[A.id].push(i);
              if (!A.levels.length || A.small || A.soft || extraI[i] || cnt > 60000) continue;
              if (dense?.casts() && A.top * s * F[i * IW + 10] < 2 * tx) continue;
              const n = (A.area * s * s) / (tx * tx) / 8;
              if (n < 1.5) continue;
              let Lv = A.levels[1],
                fl = 0,
                dr = Math.min(n, Lv.n * 0.6, 600),
                gain;
              if (A.under) dr = Math.min(dr, 120);
              if (dr < Lv.n / 12) {
                Lv = A.levels[2];
                fl = 0x100;
                dr = Math.min(Lv.n, Math.max(1, n / 3));
              }
              dr = Math.max(1, Math.floor(dr));
              gain = Math.min(10, Lv.A / Math.max(Lv.cum[dr], 1e-12));
              cnt += dr;
              for (let q = 0; q < dr; q += 64) {
                const cc = Math.min(64, dr - q);
                if (cc <= 8) push(tmp8, i, Lv.first + q, cc, fl, 0, 0, gain, 1, 0);
                else push(S, i, Lv.first + q, cc, fl, 0, 0, gain, 1, 0);
              }
            }
          }
          S.n64 = S.n;
          S.n8 = Math.min(tmp8.n, SMAX - S.n);
          S.u.set(tmp8.u.subarray(0, S.n8 * 8), S.n * 8);
          if (S.n + S.n8) dev.queue.writeBuffer(S.buf, 0, S.u, 0, (S.n + S.n8) * 8);
        } else S.n64 = 0;
        if (mesh) flushMesh(mesh.lists[c + 1]);
      }
      const sc0 = FX ? FX.cocS : lens ? coc(softZ) : -1;
      const softPx = softZ
        ? P.soft * Math.min(1.5, Math.max(1.0, sc0 >= 0 ? ((sc0 * 1080) / Math.max(1, r.height)) * 0.3 : 1.2))
        : 0;
      U8.set([
        n64,
        n8,
        P.amb,
        P.trans,
        P.self,
        P.glow,
        P.plume,
        P.wood,
        P.grass,
        P.sat,
        P.rime,
        P.wind,
        P.wid,
        P.slab,
        P.aoShare,
        P.shadowK,
        P.snow,
        P.bark,
        P.bounce,
        P.needle,
        P.clump,
        P.aggK,
        P.solid,
        P.crowd,
        P.knee,
        P.sun,
        P.maxW,
        P.warm,
        softPx,
        P.frost,
        P.pale,
        P.fine,
        P.detail,
        P.debris,
        P.rim,
        P.fill,
        P.tone,
        P.back,
        P.gold,
        P.ceil,
        P.backAir,
        P.backGlow,
        FX ? FX.foc : foc,
        P.backSoft * (FX ? FX.cocK : lens ? ((lens.cocInf || 0) * 1080) / Math.max(1, r.height) : 0),
        FX ? (free ? Math.min(FX.guard, 0.6) : FX.guard) : cut,
        P.backWarm,
        P.backSoft * ((FX ? FX.fov : fr.cam.fovY) < 0.4 ? 1 : 0),
        P.backFill,
        easeK(),
        Math.min(0.95, P.easeThin * easeK()),
        P.easeSoft,
        P.easeLift,
        P.easeBow * Math.min(1.5, easeK()),
        dense ? dense.mode() : 0,
        dense ? dense.groups : 0,
        0,
      ]);
      dev.queue.writeBuffer(ubo, 0, U8);
      if (gen.trace) {
        gen.trace.clear();
        for (let o = 0; o < (n64 + n8) * 8; o += 8) {
          const u = W.u;
          gen.trace.set(
            u[o],
            ((gen.trace.get(u[o]) || 0) +
              u[o + 1] * 7 +
              (u[o + 2] & 511) * 131 +
              u[o + 4] +
              u[o + 5] * 3 +
              u[o + 6] * 5) %
              1e12,
          );
        }
        stats.soft = softPx;
      }
      if (by) stats.by = by;
      stats.drawn = total;
      stats.visible = nv;
      stats.scale = +k.toFixed(2);
      stats.load0 = Math.round(load);
      stats.cpuMs = +(performance.now() - t0).toFixed(2);
    },
    drawShadow(pass, c) {
      if (c >= NC) return;
      const S = SWs[c];
      if (S.n64 || S.n8) {
        pass.setPipeline(pS);
        pass.setBindGroup(2, bgS[c]);
        pass.setIndexBuffer(qib, 'uint16');
        if (S.n64) pass.drawIndexed(384, S.n64, 0, 0, 0);
        if (S.n8) pass.drawIndexed(48, S.n8, 0, 0, S.n64);
      }
      if (mesh) {
        const l = mesh.lists[c + 1];
        if (l.draws.length) {
          pass.setPipeline(mesh.pMS);
          pass.setBindGroup(2, l.bg);
          pass.setIndexBuffer(mesh.mib, 'uint32');
          for (let i = 0; i < l.draws.length; i += 4)
            pass.drawIndexed(l.draws[i + 1], l.draws[i + 3], l.draws[i], 0, l.draws[i + 2]);
        }
      }
    },
    drawOpaque(pass) {
      if (!mesh) return;
      const l = mesh.lists[0];
      if (!l.draws.length) return;
      pass.setPipeline(mesh.pM);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, l.bg);
      pass.setIndexBuffer(mesh.mib, 'uint32');
      for (let i = 0; i < l.draws.length; i += 4)
        pass.drawIndexed(l.draws[i + 1], l.draws[i + 3], l.draws[i], 0, l.draws[i + 2]);
    },
    emit(cp) {
      dense?.emit(cp);
      if (!gen.groups) return;
      cp.setPipeline(kE);
      cp.setBindGroup(2, bgE);
      const x = Math.min(gen.groups, 4096);
      cp.dispatchWorkgroups(x, Math.ceil(gen.groups / x));
    },
    dense,
  };
  return gen;
}

export class Instances {
  constructor(cap = 20000) {
    this.f = new Float32Array(cap * IW);
    this.u = new Uint32Array(this.f.buffer);
    this.n = 0;
    this.sunAz = 0;
  }
  add(A, x, y, z, s, rot, o = {}) {
    if ((this.n + 1) * IW > this.f.length) {
      const g = new Float32Array(this.f.length * 2);
      g.set(this.f);
      this.f = g;
      this.u = new Uint32Array(g.buffer);
    }
    const q = this.n++ * IW,
      f = this.f,
      t = o.tint || [1, 1, 1];
    f[q] = x;
    f[q + 1] = y;
    f[q + 2] = z;
    f[q + 3] = s;
    f[q + 4] = Math.cos(rot);
    f[q + 5] = Math.sin(rot);
    f[q + 6] = o.sx || 0;
    f[q + 7] = o.sz || 0;
    f[q + 8] = o.lx || 0;
    f[q + 9] = o.lz || 0;
    f[q + 10] = o.sy ?? 1;
    f[q + 11] = o.seed ?? (this.n * 0.618034) % 1;
    this.u[q + 12] = un8(t[0] / 2, t[1] / 2, t[2] / 2, o.sky ?? 1);
    const az = ((((this.sunAz - rot) / (Math.PI * 2)) % 1) + 1) % 1;
    this.u[q + 13] = un8(o.sun ?? 1, o.alpha ?? 1, az, o.sway ?? 1);
    this.u[q + 14] = un8(0, 0, A.debris ? 0 : Math.max(0.1, (A.top || A.h) / 4), o.tag === 2 ? 0.5 : o.tag ? 1 : 0);
    f[q + 15] = A.id;
    return this.n - 1;
  }
}
