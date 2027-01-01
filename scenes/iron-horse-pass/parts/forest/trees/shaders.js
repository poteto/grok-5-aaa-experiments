import { CARD_BUILD, CARD_DRAW, FARTRUNK } from './card.js';
import { EXPAND_TAIL, EXPAND_MAIN } from './compact.js';
import * as LK from '../fir/near/look.js';
import { GROWN } from '../../../core/x/leaf/trees.js';
export const COMMON = `
struct TU {
  cam: vec4f,        // xyz, pxScale
  pl: array<vec4f, 5>, // [4] of the main view holds the lens blur, see dof.js
  lod: vec4f,        // target px^2 per element, max budget scale, time, prevTime
  cap: vec4u,        // element capacity of tiers 0..3? 
  cap0: vec4u,       // chunk capacity per tier
  base0: vec4u,      // chunk base per tier
  misc: vec4f,       // wind gain, mode (0 main, 1 shadow), shadow texel, nTrees
  look: vec4f,
  look2: vec4f,
  agg: vec4f,        // handoff px, overlap band, jitter, keep trunks
};
struct Tree {
  p: vec4f,    // xyz base, y scale? 
  x0: vec4f,   // rows of 3x3 rotation*scale; w: transmittance over reflectance
  x1: vec4f,
  x2: vec4f,
  col: vec4f,  // foliage albedo, vigor
  info: vec4f, // H, radius, seed, sun azimuth index in local (0..8)
  id: vec4u,   // archetype, species, trunkFirst|count, flags
  ext: vec4f,  // crown base, crown top, neighbourhood occlusion, far shadow
  nb0: vec4f, nb1: vec4f, // overlapping neighbour crowns: x, top, z, radius (<0 for larch)
};
struct TF { sw0: vec4f, sw1: vec4f, f0: vec4f, f1: vec4f, amb: vec4f, ambD: vec4f, lod: vec4f };
struct Arch { lv: array<vec4f, 5>, dim: vec4f }; // lv: first(bits), count(bits), meanArea, 0 ; dim: H, R, nb, r0
struct Elem { c: vec4f, a: vec4f, l: vec4u, m: vec4u };
`;
const SHARED =
  LK.LK_COMMON +
  `
fn trX(T: Tree, v: vec3f) -> vec3f { return vec3f(dot(T.x0.xyz, v), dot(T.x1.xyz, v), dot(T.x2.xyz, v)); }
// Each instance bends the outline of its archetype low down: its own flare, fuller flank and swells (bits 8-31 of T.id.w).
// The upper crown is only ever drawn in, so every top stays sharp.
fn trShape(T: Tree, v: vec3f) -> f32 {
  let b = T.id.w >> 8u;
  if (b == 0u) { return 1.0; }
  let s = vec3f(f32(b & 255u), f32((b >> 8u) & 255u), f32((b >> 16u) & 255u)) / 255.0;
  let u = saturate((v.y * T.p.w - T.ext.x) / max(T.ext.y - T.ext.x, 0.5));
  let sx = clamp(v.x * T.p.w / max(T.info.y * 0.5, 0.2), -1.0, 1.0);
  let amp = select(0.75, 1.0, T.id.y == 0u) * (1.0 - smoothstep(0.45, 0.95, u));
  let d = amp * ((s.x - 0.5) * 0.9 * (0.45 - u) + (s.y - 0.5) * 0.32 * sx + 0.08 * sin(u * 7.0 + s.z * 6.283 + 1.2 * sx));
  return clamp(1.0 + d, 0.72, mix(1.28, 1.0, smoothstep(0.35, 0.7, u)));
}
fn trXS(T: Tree, v: vec3f, k: f32) -> vec3f { return trX(T, vec3f(v.x * k, v.y, v.z * k)); }
fn trHash(v: u32) -> u32 { var x = v * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return (x >> 22u) ^ x; }
fn trRnd(v: u32) -> f32 { return f32(trHash(v) >> 8u) / 16777216.0; }
fn trPack(c: vec3f) -> u32 { let q = vec3u(clamp(sqrt(max(c, vec3f(0.0)) / 8.0), vec3f(0.0), vec3f(1.0)) * vec3f(2047.0, 2047.0, 1023.0) + 0.5); return q.x | (q.y << 11u) | (q.z << 22u); }
fn trUnpack(u: u32) -> vec3f { let q = vec3f(f32(u & 2047u) / 2047.0, f32((u >> 11u) & 2047u) / 2047.0, f32(u >> 22u) / 1023.0); return q * q * 8.0; }
`;
export { SHARED };
export const CULL = (CH, TM = [1, 6, 16, 64], SPL = 6, W0 = 2, W1 = 3, CARD = false, AGG = false, REC = 0) => `
@group(1) @binding(0) var<uniform> tu: TU;
@group(1) @binding(1) var<storage, read> trees: array<Tree>;
@group(1) @binding(2) var<storage, read> archs: array<Arch>;
@group(1) @binding(3) var<storage, read_write> tfs: array<TF>;
@group(1) @binding(4) var<storage, read_write> chunks: array<vec4u>;
@group(1) @binding(5) var<storage, read_write> cnt: array<atomic<u32>>;
fn trEmit(tier0: u32, i: u32, first: u32, n: u32) {
  let nc = (n + 63u) / 64u;
  if (nc == 0u) { return; }
  var tier = tier0;
  var c0 = atomicAdd(&cnt[tier], nc);
  if (c0 + nc > tu.cap0[tier]) {
    if (tier == 0u) { return; }
    tier = 0u; c0 = atomicAdd(&cnt[0], nc);
    if (c0 + nc > tu.cap0[0]) { return; }
  }
  for (var k = 0u; k < min(nc, 1024u); k++) { chunks[tu.base0[tier] + c0 + k] = vec4u(i, first + k * 64u, min(64u, n - k * 64u), 0u); }
}
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x + gid.y * 65535u * 64u;
  if (i >= u32(tu.misc.w)) { return; }
${REC ? `  var R8 = vec4u(0u); chunks[${REC}u + i] = R8;` : ''}
  let T = trees[i]; let A = archs[T.id.x];
  let H = T.info.x; let Rr = T.info.y;
  let isLog = T.id.y == 5u;
  let ctr = T.p.xyz + select(vec3f(0.0, H * 0.5, 0.0), vec3f(0.0), isLog);
  let rad = H * 0.5 + Rr + 1.0;
  for (var k = 0; k < ${CARD ? 'select(4, 5, tu.misc.y > 0.5)' : '5'}; k++) { if (dot(tu.pl[k].xyz, ctr) + tu.pl[k].w < -rad) { ${AGG ? 'if (tu.misc.y < 0.5) { tfs[i].lod = vec4f(0.0); } ' : ''}return; } }
  let sc = T.p.w;
  var lvl = 0; var morph = 1.0; var tier = 0u; var sub = 1.0; var psub = 0.0;
  let shadow = tu.misc.y > 0.5;
  var pxu: f32;
  if (shadow) { pxu = 1.0 / tu.misc.z; } else { pxu = tu.cam.w / max(distance(ctr, tu.cam.xyz) - Rr * 0.5, 1.0); }
  let s2 = pxu * pxu * sc * sc;
  // Trees that stand tallest in view keep their detail when the budget tightens.
  let hpx0 = H * pxu;
  let prio = select(mix(1.0, ${CARD ? '0.45' : '0.55'}, smoothstep(350.0, 800.0, hpx0)), 1.0, shadow);
  let lodx = ${CARD ? 'mix(tu.lod.x, clamp(bitcast<f32>(tu.cap.x) * 1.2, tu.lod.x * 0.5, tu.lod.x), smoothstep(250.0, 600.0, hpx0) * select(0.7, 0.0, shadow))' : 'tu.lod.x'};
  // live larches keep finer cards, since their open crowns show clumping first
  ${
    CARD
      ? `// crowns laid out for middle distance take finer cards while the view has budget to spare
  let slack = select(0.0, tu.misc.z, (T.id.w & 4u) != 0u && !shadow);`
      : ''
  }
  let tgt0 = lodx * ${CARD ? 'select(1.0, 0.5, T.id.y == 0u && !shadow) * mix(1.0, 0.65, slack) * ' : ''}select(pow(max(0.5, 30.0 / max(pxu, 0.1)), tu.look2.w), 1.0, shadow) * prio;
  var tgt = tgt0;${REC ? LK.LK_LOD : ''}
  // Trees the lens blurs give up fine detail, each by its own blur. Zero in sharp views.
  var soft = 0.0;
${
  CARD
    ? `  if (!shadow && tu.pl[4].w > 0.0) {
    soft = trSoft(T, tu.cam, tu.pl[4]) * (1.0 - 0.6 * slack);
    if (soft > 0.0) { tgt = mix(tgt0, max(tgt0, tu.lod.x * 3.0), soft); }
  }`
    : ''
}
  // choose the coarsest level whose elements are not much larger than the target;
  // aggregates above the target open into several shoots
  let split = select(tu.look2.y, 1.0, shadow);
  let lim = tgt * 2.0 * split;
  lvl = 4;
  for (var k = 4; k > 0; k--) {
    let sz = A.lv[k].z * s2;
    if (sz > lim) { lvl = k - 1; } else { break; }
  }
  if (lvl < 4) {
    let ratio = max(A.lv[lvl + 1].z / A.lv[lvl].z, 1.2);
    let r = A.lv[lvl + 1].z * s2 / lim;
    morph = saturate(log(max(r, 1.0)) / (log(ratio) * ${CARD ? '0.25' : '0.35'}));
    // is the coarser level drawn split at the switch?
    if (!shadow && split > 1.0) { psub = saturate((lim * tu.lod.y / tgt - ${W0.toFixed(2)}) / ${W1.toFixed(2)}); }
  }
  var cntv = 0.0;
  if (!shadow && (lvl == 0 || split > 1.0) && soft < 0.5) {
    // continuous count of child shoots
    let want = clamp(A.lv[lvl].z * s2 * tu.lod.y / ${CARD ? 'max(tgt, bitcast<f32>(tu.cap.x) * 1.18)' : 'tgt'}, 1.0, select(${SPL}.0, tu.look2.z, lvl == 0));
    cntv = want;
    if (want > ${TM[2]}.0) { tier = 3u; } else if (want > ${TM[1]}.0) { tier = 2u; } else if (want > ${W0.toFixed(2)}) { tier = 1u; }
    sub = ${CARD ? '1.0' : `saturate((want - ${W0.toFixed(2)}) / ${W1.toFixed(2)})`};
    cntv = max(want, ${W0 < 2 ? '3.0' : '1.0'} * saturate(want / ${W0.toFixed(2)}));
  }
${REC ? LK.LK_TIER : ''}  let L = A.lv[lvl]; let first = bitcast<u32>(L.x); let n = bitcast<u32>(L.y); let nfo = bitcast<u32>(L.w);
  var F: TF;
  let stiff = select(1.0, 0.0, isLog) * tu.misc.x;
  F.sw0 = vec4f(0.0); F.sw1 = vec4f(0.0);
  if (stiff > 0.0 && H * pxu > 30.0) { F.sw0 = trTip(T, tu.lod.z) * stiff; F.sw1 = trTip(T, tu.lod.w) * stiff; }
  F.lod = vec4f(morph, sub, pxu, cntv);
  let cp = T.p.xyz + vec3f(0.0, T.ext.y * 0.8, 0.0);
  if (!shadow) {
    let Fd = field(cp);
    let m = fieldM(Fd);
    let up = fieldE(Fd, vec3f(0.0, 1.0, 0.0));
    let hz = vec3f(Fd.g.y, Fd.g.z, Fd.g.w) / max(Fd.g.x, 1e-4);
    let lo = ambientAvg(T.p.xyz + vec3f(0.0, max(T.ext.x, 1.0), 0.0));
    var vis = terrainSunVis(T.p.xyz + vec3f(0.0, T.ext.y, 0.0));
    var vis0 = terrainSunVis(T.p.xyz + vec3f(0.0, T.ext.x, 0.0));
    var att = 0.0; var att0 = 0.0;
    if (vis > 0.001) { att = sunAtt(T.p.xyz + vec3f(0.0, T.ext.y, 0.0)); att0 = sunAtt(T.p.xyz + vec3f(0.0, T.ext.x, 0.0)); }
    F.f0 = vec4f(m, vis * att); F.f1 = vec4f(hz, vis0 * att0);
    F.amb = vec4f(lo / max(m, vec3f(1e-4)), stiff);
    let tq = cp;
    // a cast shade edge crossing this crown is resolved per element: keep the terrain term apart
    F.ambD = vec4f(0.0, psub, select(-1.0, vis0, abs(att - att0) > 0.03), vis);
    if (distance(frame.trainPos.xyz, cp) < 150.0) { F.ambD.x = 1.0; }
  } else { F.f0 = vec4f(1.0); F.f1 = vec4f(0.0, 1.0, 0.0, 1.0); F.amb = vec4f(1.0, 1.0, 1.0, 0.0); F.ambD = vec4f(0.0); }
  tfs[i] = F;
  // trunks
  let nt = T.id.z >> 24u; let t0 = T.id.z & 0xffffffu;
  let hpx = H * pxu;
${AGG ? '  let gone = !shadow && trAggRel(T, tu.cam, tu.agg) < 1.0 - tu.agg.y;' : '  let gone = false;'}
${
  REC
    ? `  if (hpx > 6.0 && (!gone || tu.agg.w > 0.5)) {
    // logs and sizable snags keep a real tube
    let strip = (hpx < 260.0 || soft > 0.5) && !isLog && (T.id.y < 4u || hpx < 100.0);
    R8.z = t0 << 4u; R8.w = select(min(nt, 4u), min(nt, 1u) | 256u, strip);
  }
  if (!gone) {
    var nw = n - nfo;
    // limbs inside a dense conifer crown stay hidden at a distance
    if (nfo > 0u && lvl >= 1 && (T.id.y == 1u || T.id.y == 2u)) { nw = 0u; }
    R8.x = first; R8.y = nfo | (nw << 16u); R8.z |= tier;
  }
  chunks[${REC}u + i] = R8;
`
    : `  if ((hpx > 6.0 || shadow) && (!gone || tu.agg.w > 0.5)) {
    let far = select(0u, 1u, hpx < 260.0 || soft > 0.5);
    let cc = select(nt, min(nt, 1u), far == 1u);
    let slot = atomicAdd(&cnt[4u + far], cc);
    for (var k = 0u; k < min(cc, 4u); k++) { if (slot + k < ${CH}u) { chunks[tu.cap.z + far * ${CH}u + slot + k] = vec4u(i, t0 + k, 0u, 0u); } }
  }
  if (gone) { return; }
  if (tier == 0u) { trEmit(0u, i, first, n); } else { trEmit(tier, i, first, nfo); trEmit(0u, i, first + nfo, n - nfo); }
`
}}
`;
export const ARGS = (TIERS, TR) => `
struct TU2 { cam: vec4f, pl: array<vec4f, 5>, lod: vec4f, cap: vec4u, cap0: vec4u, base0: vec4u, misc: vec4f, look: vec4f, look2: vec4f };
@group(0) @binding(0) var<uniform> tu: TU2;
@group(0) @binding(1) var<storage, read> cnt: array<u32>;
@group(0) @binding(2) var<storage, read_write> args: array<u32>;
var<private> VC = array<u32, 4>(${TIERS.map((t) => t.idx + 'u').join(',')});
@compute @workgroup_size(8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i < 4u) {
    let n = min(cnt[i], tu.cap0[i]);
    args[i * 8u] = VC[i]; args[i * 8u + 1u] = n; args[i * 8u + 2u] = 0u; args[i * 8u + 3u] = 0u; args[i * 8u + 4u] = 0u;
    args[64u + i * 4u] = min(n, 32768u); args[65u + i * 4u] = max((n + 32767u) / 32768u, 1u) * min(n, 1u); args[66u + i * 4u] = 1u;
    args[100u + i] = n;
  } else if (i < 6u) {
    let n = min(cnt[i], ${TR}u);
    args[i * 8u] = select(${16 * 8 * 6}u, ${6 * 4 * 6}u, i == 5u); args[i * 8u + 1u] = n; args[i * 8u + 2u] = 0u; args[i * 8u + 3u] = 0u; args[i * 8u + 4u] = 0u;
  }
}`;
export const OUTS = `
struct Lit { c: vec4f, a: vec4f, v: vec4f, k: vec4u }; // c.w halfwidth; a.w bend; v.xyz motion delta; v.w child count; k: direct, ambient, misc, flags
fn trTau(l: vec4u, k: u32) -> f32 { let w = select(l.x, l.y, k >= 4u); return f32((w >> ((k & 3u) * 8u)) & 255u) * (8.0 / 255.0); }
fn trTauAt(l: vec4u, x: f32) -> f32 { let k = u32(floor(x)) & 7u; return mix(trTau(l, k), trTau(l, (k + 1u) & 7u), fract(x)); }
`;
export const LIGHT = (CARD = false) =>
  `
// Optical depth that an overlapping neighbouring crown adds at p.
fn trNear(nb: vec4f, p: vec3f, toward: vec2f) -> f32 {
  let r = abs(nb.w); if (r < 0.1) { return 0.0; }
  let down = nb.y - p.y; if (down < 0.0) { return 0.0; }
  let re = r * (0.35 + 0.65 * saturate(down / (r * 3.0)));
  let dist = length(p.xz + toward - nb.xz);
  return saturate(1.15 - dist / re) * saturate(down / 1.5) * select(0.9, 0.6, nb.w < 0.0);
}
struct TrLight { d: vec3f, a: vec3f, k: f32 }; // radiance from the sun, from the sky, 0..1 share of mixed light
fn trHu(T: Tree, p: vec3f) -> f32 { return saturate((max(p.y - T.p.y, 0.0) - T.ext.x) / max(T.ext.y - T.ext.x, 0.5)); }
// Sunlight reaching the rest position p past terrain and other crowns; taps 1..4 soften it over radius spread.
fn trSunVis(T: Tree, F: TF, P0: vec3f, kind: u32, spread: f32, an: f32, taps: i32) -> f32 {
  let L = frame.sunDir.xyz; let hgt = max(P0.y - T.p.y, 0.0); let hu = trHu(T, P0);
  var vis = mix(F.f1.w, F.f0.w, hu);
  if (F.ambD.z >= 0.0) { vis = mix(F.ambD.z, F.ambD.w, hu) * sunAtt(P0); }
  if (vis > 0.002) {
    let c2 = smUV(frame.sm1, P0);
    if (max(abs(c2.x - 0.5), abs(c2.y - 0.5)) < 0.49) {
      // look up casters outside this crown
      let rel = P0.xz - T.p.xz; let lh = L.xz / max(length(L.xz), 1e-3);
      let along = dot(rel, lh); let perp2 = max(dot(rel, rel) - along * along, 0.0);
      let rr = T.info.y * mix(1.0, 0.45, hu);
      var ex = (sqrt(max(rr * rr - perp2, 0.0)) - along) / max(length(L.xz), 0.2);
      ex = clamp(ex, 0.3, (T.info.x - hgt) / max(L.y, 0.1) + 0.5) + 0.4;
      let q = P0 + L * ex;
      let sx = normalize(cross(L, vec3f(0.0, 1.0, 0.0))); let sy = cross(sx, L);
      var s = 0.0;
      if (taps >= 4) { for (var t = 0; t < 4; t++) { let rr = (0.4 + 0.2 * f32(t)) * spread; let aa = an + f32(t) * 2.4; s += objShadow1(q + (sx * cos(aa) + sy * sin(aa)) * rr); } s *= 0.25; }
      else { for (var t = 0; t < min(taps, 3); t++) { let rr = (0.5 + 0.4 * f32(t)) * spread * select(0.0, 1.0, taps > 1); let aa = an + f32(t) * 2.8; s += objShadow1(q + (sx * cos(aa) + sy * sin(aa)) * rr); } s /= f32(max(taps, 1)); }
      // light leaking through neighbouring crowns
      s = select(select(0.09, 0.16, kind == 0u) * (1.0 - s) + s, s, kind >= 4u);
      if (F.ambD.x > 0.0) { s *= dynShadow1(P0); }
      vis *= s;
    } else { vis *= mix(T.ext.w, 1.0, smoothstep(0.5, 1.0, hu) * 0.7); }
  }
  return vis;
}
fn trWoodLight(T: Tree, F: TF, S: vec3f, ax: vec3f, V: vec3f, vis: f32, kind: u32, tone: f32, tau: f32, N: vec3f, ao: f32) -> TrLight {
  let P0 = S; let L = frame.sunDir.xyz; let hu = trHu(T, P0); let occ = T.ext.z;
  let ambM = F.f0.rgb * mix(F.amb.rgb, vec3f(1.0), hu);
  let ambE = ambM * clamp(1.0 + dot(F.f1.xyz, N), 0.3, 2.5);
  let sun = frame.sunE.rgb * vis;
  var D: vec3f; var Am: vec3f;
    var alb = select(vec3f(0.08, 0.068, 0.058), mix(vec3f(0.13, 0.115, 0.1), vec3f(0.2, 0.185, 0.165), tone), kind == 5u);
    if (T.id.y <= 3u && kind == 5u) { alb *= 0.85; }
    if ((T.id.w & 1u) != 0u) { alb = vec3f(0.022, 0.02, 0.019) * (0.7 + 0.6 * tone); }
    let sp = T.id.y;
    let tl = dot(ax, L); let cyl = sqrt(max(1.0 - tl * tl, 0.0));
    let facing = 0.22 + 0.3 * (dot(V, L) * 0.5 + 0.5) + 0.25 * saturate(V.y);
    let selfT = exp(-tau * 0.9);
    D = alb * sun * selfT * cyl * facing * select(1.5, 0.8, kind == 4u);
    Am = alb * ambE * (0.35 + 0.65 * ao) * occ * select(1.3, 0.8, kind == 4u);
  return TrLight(D, Am, 0.0);
}
// S rest position, V toward the eye, N world normal, tau self-shadow depth, tone about -1..1, relief 0..1, rnd 0..1.
fn trFoliageLight0(T: Tree, F: TF, S: vec3f, V: vec3f, vis: f32, kind: u32, N: vec3f, ao: f32, tau: f32, tn: f32, relief0: f32, rnd: f32, calm0: f32, look: vec4f) -> TrLight {
  let calm = min(calm0, 1.0); let midK = saturate(calm0 - 1.0);
  let P0 = S; let L = frame.sunDir.xyz; let hu = trHu(T, P0); let occ = T.ext.z;
  let ambM = F.f0.rgb * mix(F.amb.rgb, vec3f(1.0), hu);
  let ambE = ambM * clamp(1.0 + dot(F.f1.xyz, N), 0.3, 2.5);
  let sun = frame.sunE.rgb * vis;
  var D: vec3f; var Am: vec3f; var spreadK = 0.0; var relief = relief0;
${CARD ? '    relief = mix(relief, 0.55, 0.15 * calm);' : ''}
    let larch = kind == 0u;
    var alb = T.col.rgb;
    let tk = vec3f(T.x0.w, T.x1.w, T.x2.w);
    if (larch) {
      // outer and upper shoots turn earlier; sheltered ones keep some green
      let sh = clamp(tn * 0.7 + (ao - 0.4) * 1.3 + (hu - 0.5) * 0.5, -1.2, 1.0);
      alb *= select(vec3f(1.0 + 0.2 * sh, 1.0, 1.0), vec3f(1.0, 1.0 - 0.08 * sh, 1.0), sh > 0.0) * (1.0 + 0.1 * clamp(tn, -1.2, 1.2));
    } else {
      // dark core, lighter young tips
      alb *= (0.62 + 0.45 * saturate(relief * 0.8 + ao * 0.4)) * (1.0 + 0.14 * tn);
    }
    alb *= 0.94 + 0.12 * rnd;
    let wshare = select(0.06, 0.05, larch);
    let trn = alb * tk * select(0.8, 1.0, larch) * look.y * (1.0 - wshare);
    alb = mix(alb, vec3f(0.1, 0.088, 0.075) * select(0.5, 1.0, larch), wshare);

    // steepened self-shadow separates the lit shell from the interior
    let k = look.z * select(4.4, 4.0, larch);
    let lh2 = L.xz / max(length(L.xz), 1e-3);
    let nbA = trNear(T.nb0, P0, vec2f(0.0)) + trNear(T.nb1, P0, vec2f(0.0));
    let nbS = trNear(T.nb0, P0 + L * 1.5, lh2 * 0.8) + trNear(T.nb1, P0 + L * 1.5, lh2 * 0.8);
    let tauL = max(tau - select(0.12, 0.15, larch) - (relief - 0.5) * 0.7, 0.0) + nbS * 0.9;
${
  CARD
    ? `    // coarse live aggregates lean on broad crown form so single cards do not stand out
    let fl0 = dot(P0.xz - T.p.xz, lh2) / max(T.info.y * (1.0 - 0.55 * hu * hu), 0.4);
    let t0 = exp(-mix(tauL, max(0.42 - fl0 * 0.8, 0.0) * (1.0 - 0.6 * hu * hu) + nbS * 0.9, calm * 0.6) * k * 1.1);`
    : '    let t0 = exp(-tauL * k);'
}
    let tipK = smoothstep(0.82, 1.0, hu);
    let t1 = mix(mix(t0, smoothstep(0.05, 0.75, t0), select(0.55, 0.5, larch) * (1.0 - 0.5 * midK)), 0.3 * saturate(1.0 - nbS) + 0.7 * t0, tipK);
    let t2 = exp(-(tau + nbS) * k * 0.3);
    spreadK = saturate(1.6 * (t2 - 0.1)) * (1.0 - 0.5 * t1) * min(vis * 3.0, 1.0);

    let rv = vec3f(P0.x - T.p.x, 0.0, P0.z - T.p.z) - vec3f(T.x0.y, 0.0, T.x2.y) * max(P0.y - T.p.y, 0.0) / max(T.x1.y, 1e-3);
    let envR = max(T.info.y * (1.0 - 0.55 * hu * hu), 0.4);
    let lh = vec3f(L.x, 0.0, L.z) / max(length(L.xz), 1e-3);
    let flank = dot(rv, lh) / envR;
    // which side of the crown faces the sun, measured across the view so that front light still models it
      let vh = normalize(vec3f(V.x, 0.0, V.z) + vec3f(1e-4)); let rt = vec3f(-vh.z, 0.0, vh.x);
    let acr = rt * clamp(dot(lh, rt) * 3.0, -1.0, 1.0) + vh * dot(lh, vh) * 0.35;
    let envM = max(T.info.y * (0.75 - 0.6 * hu * hu), 0.3);
    let sideK = smoothstep(-0.7, 0.6, dot(rv, acr) / envM * 1.4 + (relief - 0.55) * 0.5);
    let flankK = mix(mix(${CARD ? 'select(0.32, 0.34, larch), 1.34,' : 'select(0.3, 0.35, larch), 1.45,'} sideK), 1.1, tipK * 0.35) * mix(0.85, 1.1, smoothstep(0.0, 0.7, hu));
    let cav = clamp(select(0.6, 0.7, larch) + select(0.58, 0.5, larch) * min(length(rv) / envR, 1.2) + 0.25 * clamp(dot(rv, V) / envR, -1.0, 1.0), 0.5, 1.3);
    let micro = clamp(1.1 + (relief - 0.55) * select(${CARD ? '1.0' : '1.5'}, 1.4, larch) * (1.0 - 0.25 * midK), 0.4, select(1.5, 1.5, larch));

    let nl = ${CARD ? 'mix(dot(N, L), fl0 * 0.8, calm * 0.35 + midK * 0.15)' : 'dot(N, L)'};
    let cs = dot(V, -L);
    let shape = clamp(0.6 + select(1.0, 0.8, larch) * nl, 0.25, 1.5) * flankK;
    let refl = (0.2 + 0.46 * saturate(0.5 - 0.6 * cs)) * select(0.66, 0.9, larch) + select((0.18 * saturate(cs + 0.6) - 0.04), 0.0, larch);
    let fw = select(0.1, 0.12, larch) + 0.8 * pow(saturate(cs * 0.5 + 0.5), 5.0) + 0.7 * pow(saturate(cs), 10.0);
    let wsum = min(alb + trn, vec3f(0.9));
    let pc = clamp(0.9 - ao, 0.1, 0.8);
    let w2 = select(wsum, mix(wsum, vec3f(dot(wsum, vec3f(0.2126, 0.7152, 0.0722))), 0.2), larch);
    let multi = wsum * (w2 * pc / (1.0 - w2 * pc)) * select(0.5, 1.0, larch) * mix(${CARD ? '0.2' : '0.22'}, 1.0, t2) * look.w;
    // through-light reaches the eye mainly from thin rims and the sunward flank
    let rim = (0.3 + 1.4 * ao * ao * 2.0) * mix(0.6, 1.25, smoothstep(-0.5, 0.7, flank));
    D = sun * ((alb * refl * shape * t1 + trn * fw * rim * mix(t1, t2, 0.6)) * micro + multi * mix(1.0, micro, 0.5)) * cav * mix(0.45, 1.3, sideK);
    if (frame.tm.w < 0.5) {
      let hv = normalize(V + L); let nh = max(dot(N, hv), 0.0);
      D += sun * t1 * (select(0.006, 0.004, larch) * pow(nh, 5.0));
    }
    let occA = select(0.6 + 1.4 * pow(ao / 0.8, 1.4), 0.65 + 1.5 * pow(ao / 0.8, 1.3), larch) * look.x;
    Am = (alb + trn * 0.55) * ambE * occA * occ * (1.0 - 0.55 * saturate(nbA)) * mix(1.0, micro, 0.7) * mix(1.0, cav, 0.6);
    Am += alb * wsum * ambM * 0.6 * (1.0 - ao) * occ;
    // light that has passed through needles warms the shaded side of a larch
    if (larch) { Am = mix(Am, (alb * vec3f(1.05, 0.97, 1.05) + vec3f(0.0, 0.0, 0.05) * alb.g) * dot(ambM, vec3f(0.2126, 0.7152, 0.0722)) * occA * occ * (1.0 - 0.4 * saturate(nbA)) * mix(1.0, micro, 0.7) * mix(1.0, cav, 0.4), 0.6); Am = mix(Am, vec3f(dot(Am, vec3f(0.2126, 0.7152, 0.0722))), 0.12); }
  // thin outer sprays glow where light has passed through them
  let thin = smoothstep(0.55, 1.1, length(rv) / envR) * smoothstep(0.3, 0.7, ao) * t2;
  D += sun * trn * thin * select(0.04, 0.1, larch) * mix(0.5, 1.5, sideK) * look.y;
  Am *= mix(0.7, 1.15, sideK);
  let pkd = max(D.r, max(D.g, D.b)) / max(frame.sunE.g, 1e-4);
  D *= 1.0 / (1.0 + max(pkd - select(0.35, 0.33, larch), 0.0) * select(1.5, 1.8, larch));
  if (larch) { D = mix(D, vec3f(dot(D, vec3f(0.2126, 0.7152, 0.0722))), max(0.18 * (1.0 - saturate(t1)), 0.1 * (1.0 - sideK))); }
  return TrLight(D, Am, spreadK);
}
` + GROWN;
export const LIGHT_ELEM = (look) => `
const TR_LOOK = vec4f(${look.map((v) => (+v).toFixed(4)).join(', ')});
struct TrLit { D: vec3f, Am: vec3f };
fn trElemVis(T: Tree, F: TF, P0: vec3f, kind: u32, lvl: u32, seed: u32, reach: f32) -> f32 { return trSunVis(T, F, P0, kind, 0.35 + 0.25 * f32(lvl) + reach, trRnd(seed + 7u) * 6.28, 4); }
fn trLightV(T: Tree, F: TF, P0: vec3f, V: vec3f, vis: f32, na: vec4f, tau: f32, tone: f32, relief: f32, kind: u32, seed: u32) -> TrLit {
  let N = normalize(trX(T, na.xyz) + vec3f(0.0, 1e-4, 0.0));
  if (kind >= 4u) { let W = trWoodLight(T, F, P0, normalize(vec3f(P0.x - T.p.x, 0.2, P0.z - T.p.z)), V, vis, kind, tone, tau, N, na.w); return TrLit(W.d, W.a); }
  let R = trFoliageLight(T, F, P0, V, vis, kind, N, na.w, tau, (tone - 0.5) * 2.5, relief, trRnd(seed + 3u), 0.0, TR_LOOK);
  return TrLit(R.d, R.a);
}
fn trLight(T: Tree, F: TF, P0: vec3f, P: vec3f, V: vec3f, na: vec4f, tau: f32, tone: f32, relief: f32, kind: u32, lvl: u32, seed: u32, reach: f32) -> TrLit {
  return trLightV(T, F, P0, V, trElemVis(T, F, P0, kind, lvl, seed, reach), na, tau, tone, relief, kind, seed);
}
`;
export const EXPAND = (CARD = false, AGG = false, S = null) =>
  LIGHT(CARD) +
  (CARD ? CARD_BUILD(CARD) + (S ? LK.LK_EXPAND : '') : '') +
  `
@group(1) @binding(0) var<uniform> tu: TU;
@group(1) @binding(1) var<storage, read> trees: array<Tree>;
@group(1) @binding(2) var<storage, read> elems: array<Elem>;
@group(1) @binding(3) var<storage, read> tfs: array<TF>;
@group(1) @binding(4) var<storage, read> chunks: array<vec4u>;
@group(1) @binding(5) var<storage, read_write> lits: array<Lit>;
@group(1) @binding(6) var<uniform> tierU: vec4u;

fn hshare(h: u32) -> vec4f { return unpack4x8unorm(trHash(h ^ 0x9e3779b9u)) * vec4f(2.0, 2.0, 2.0, 1.0) - vec4f(1.0, 1.0, 1.0, 0.0); }
${
  S
    ? EXPAND_TAIL(S) + 'fn expand1(C: vec4u, li: u32) {'
    : `@compute @workgroup_size(64) fn expand(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let ci = tierU.x + wg.x + wg.y * 32768u;
  let C = chunks[min(ci, arrayLength(&chunks) - 1u)];
  trPrep(trees[C.x], tfs[C.x], li);
  workgroupBarrier();`
}
  let oi = ${S ? 'C.w + li' : 'ci * 64u + li'};
  var O: Lit; O.c = vec4f(0.0); O.a = vec4f(0.0); O.v = vec4f(0.0); O.k = vec4u(0u);
  if (li >= C.z) { lits[oi] = O; return; }
  let T = trees[C.x]; let F = tfs[C.x];
  var E = elems[C.y + li];
  var c = E.c.xyz; var w = E.c.w; var a = E.a.xyz; var bend = E.a.w;
  let kind = E.l.w & 15u; let lvl = E.l.w >> 28u;
  var tone = f32((E.l.w >> 4u) & 255u) / 255.0;
  var flex = f32((E.l.w >> 12u) & 255u) / 255.0 * 8.0;
  let ph = f32((E.l.w >> 20u) & 255u) / 255.0;
  ${CARD ? 'var ag4 = cdAgg(E.m.z);' : ''} var na = unpack4x8unorm(E.l.z); na = vec4f(na.xyz * 2.0 - 1.0, na.w);
  var tau = trTauAt(E.l, T.info.w);
  let shadow = tu.misc.y > 0.5;
  let wood = kind >= 4u;
  var fl2 = flex + select(0.0, bend, wood);
  flex = select(flex, flex + bend * 0.5, wood);
  let morph = F.lod.x; var seed = E.m.w; var lvlf = f32(lvl); var relief = f32(E.m.z & 255u) / 255.0;
  let share = f32((E.m.z >> 8u) & 255u) / 255.0;
  if (!shadow && morph < 1.0) {
    if (E.m.x != 0xffffffffu) {
      let P = elems[tierU.z + E.m.x];
      let m = morph;
      var pa = P.a.xyz; if (dot(pa, a) < 0.0) { pa = -pa; }
      // children leave the parent: each starts as its share of the parent's area inside the parent volume
      let hr = hshare(E.m.w);
      let pax = normalize(P.a.xyz + vec3f(1e-5));
      var px = cross(pax, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-3, 0.0, 0.0); px = normalize(px); let py = cross(pax, px);
      let full = (E.m.z & 65536u) != 0u;
      let sp0 = ${CARD ? '1.0' : 'max(F.ambD.y, select(0.0, F.lod.y, tierU.y > 0u))'};
      let one = select(0.02, 1.0, full); let s0 = mix(one, min(share * 1.1, 1.0), sp0);
      let ins = 0.8 * sp0 * max(0.0, 1.0 - s0);
      let c0 = P.c.xyz + (P.a.xyz * hr.x + (px * hr.y + py * hr.z) * P.c.w) * ins;
      c = mix(c0, c, m); a = mix(pa * s0, a, m); w = mix(P.c.w * s0, w, m); bend = mix(P.a.w, bend, m);
      ${CARD ? 'ag4 = mix(cdAgg(P.m.z), ag4, m); lvlf = f32(lvl) + 1.0 - m; if (m < 0.5 && (E.m.z & 65536u) != 0u) { seed = P.m.w; }' : ''}
      var pn = unpack4x8unorm(P.l.z); pn = vec4f(pn.xyz * 2.0 - 1.0, pn.w);
      na = mix(pn, na, m); tau = mix(trTauAt(P.l, T.info.w), tau, m);
      tone = mix(f32((P.l.w >> 4u) & 255u) / 255.0, tone, m); relief = mix(f32(P.m.z & 255u) / 255.0, relief, m);
    } else { w *= morph; }
  }
  // vigor thins foliage
  if (!wood) { w *= T.col.w; }
${S ? '  let own = lkOn(T); let lg = lkCode(E.m.y);' : ''}
  if (kind == 0u && !shadow && x_leaf_on()) { let kp = x_leaf_tkeep(T, c, trRnd(E.m.w + 11u)); w *= ${S ? 'select(kp, mix(1.0, kp, 0.9), own)' : 'kp'}; }
${AGG ? '  w *= trAggKeep(T, tu.cam, tu.agg);' : ''}

  let shp = trShape(T, c);
  var P0 = T.p.xyz + trXS(T, c, shp);
  let hgt = max(P0.y - T.p.y, 0.0);
  let sc = T.p.w;
  let wa = trXS(T, a, select(mix(1.0, shp, 0.5), shp, wood));
  O.c = vec4f(P0, w * sc);
  O.a = vec4f(wa, select(bend * sc, 0.0, wood));
  O.k.w = (((seed ^ (C.x * 2654435761u)) & 0xffffff00u) | kind) | (min(lvl, 7u) << 4u);
  O.v = vec4f(0.0, 0.0, 0.0, 1.0);
  if (shadow) { lits[oi] = O; return; }
${
  S
    ? `  // test each element, with room for its extent and sway, before lighting it
  let ext = length(wa); let ww = w * sc;
  let rb = select(max(ext * 1.2, sqrt(ext * ww) * 2.8) + ww + abs(bend) * sc + 0.1, ext * 3.2 + ww * 3.0 + abs(bend) * sc + 0.2, tierU.y > 0u);
  if (w <= 0.0 || !inView(P0, rb + select(0.0, 0.3 + 0.02 * hgt, F.amb.w > 0.0))) { return; }`
    : ''
}
  let g = F.amb.w;
  let fr = bitcast<f32>(E.m.y);
  var d0 = vec3f(0.0); var d1 = vec3f(0.0); var sheen = 1.0;
  ${
    CARD
      ? `  // the far side of a dense conifer crown is hidden behind the near side
  if (kind < 4u) {
    let cut = mix(0.0, select(0.12, 0.12, kind == 0u), saturate(2.0 - lvlf));
    var keep = saturate((na.w - cut) / 0.03 + 0.5 + select(0.0, 1.0, cut < 0.05));
    if (kind < 3u && kind > 0u) { let hb = saturate((hgt - T.ext.x) / max(T.ext.y - T.ext.x, 0.5)); let ce = normalize(tu.cam.xz - T.p.xz + vec2f(1e-3)); let bk = dot(P0.xz - T.p.xz, ce) / max(T.info.y * (1.0 - hb * 0.6), 0.2); keep *= 1.0 - saturate(3.0 - lvlf) * saturate((-0.3 - bk) * 5.0) * saturate((0.8 - hb) * 8.0) * saturate((0.62 - na.w) * 10.0) * saturate(T.col.w * 10.0 - 7.5); }
    if (keep <= 0.01) { ${S ? '' : 'O.c.w = 0.0; lits[oi] = O; '}return; }
    w *= sqrt(keep);
  }`
      : ''
  }
  if (g > 0.0 && F.lod.z * T.info.x > 30.0) {
    let M = trMove(T, F, P0, smoothstep(f32(tu.cap.w), f32(tu.cap.w) * 2.0, F.lod.z), flex * sc, ph, fr);
    d0 = M.a; d1 = M.b; sheen = M.k;
  }
  let P = P0 + d0;
  O.c = vec4f(P, w * sc);
  O.v = vec4f(d1 - d0, select(1.0, F.lod.w${CARD ? ' * 3.6' : ''}, tierU.y > 0u));
  O.k.z = pack2x16float(vec2f(F.lod.y, trRnd(E.m.w)));${S ? '  if (own && tierU.y > 0u) { O.k.z = 0x8000u | u32(saturate(lg.x * 0.5 + 0.5) * 15.0 + 0.5) | (O.k.z & 0xffff0000u); O.v.w = lkStrands(E.m.y, f32(tierU.w), kind, 2.0 * ext * ww * F.lod.z * F.lod.z); }' : ''}

  // ---- light
  let V = normalize(tu.cam.xyz - P);
  let vis = trSunVis(T, F, P0, kind, 0.35 + 0.25 * f32(lvl) + length(wa)${CARD ? ' + select(0.0, 0.5, (T.id.w & 4u) != 0u)' : ''}, trRnd(E.m.w + 7u) * 6.28, ${CARD ? 2 : 4});
  let N = normalize(trX(T, na.xyz) + vec3f(0.0, 1e-4, 0.0));
  var D: vec3f; var Am: vec3f; var spreadK = 0.0;
  var ao = na.w;
${CARD ? '  let midT = (T.id.w & 4u) != 0u && !wood;\n  if (midT) { ao = mix(ao, 0.42, 0.25); ag4.z = 1.0; }' : ''}
  if (wood) {
    let R = trWoodLight(T, F, P0, normalize(wa + vec3f(0.0, 1e-5, 0.0)), V, vis, kind, tone, tau, N, ao); D = R.d; Am = R.a;
  } else {
    let R = trFoliageLight(T, F, P0, V, vis, kind, N, ao, tau, (tone - 0.5) * 2.5, relief, trRnd(E.m.w + 3u), ${CARD ? 'select(saturate(lvlf / 2.0), 2.0, midT)' : '0.0'}, tu.look); D = R.d; Am = R.a; spreadK = R.k;
  }
  ${
    CARD
      ? `if (!wood && tierU.y > 0u) { D *= 1.04; Am *= 1.05; }
  // take the blue of the sky out of the light on prominent conifers of the later shots
  if ((T.id.w & 8u) != 0u && !wood) { let ya = dot(Am, vec3f(0.2126, 0.7152, 0.0722)); Am = mix(Am, T.col.rgb / max(dot(T.col.rgb, vec3f(0.2126, 0.7152, 0.0722)), 1e-4) * ya * 1.15, 0.6); D *= vec3f(1.15, 1.15, 0.98); }`
      : ''
  }
${S ? '  if (own && !wood) { let Q = lkFoliage(T, P0, kind, lg, F.lod.z, D, Am); D = Q.d; Am = Q.a; }' : ''}
  O.k.x = trPack(D * sheen); O.k.y = trPack(Am * sheen);
${
  S
    ? `  outN = outNeed(O);
  if (tierU.y == 0u) {
    D *= sheen; Am *= sheen;
    if (wood) { lits[oi] = cdWood(O, (D + Am)${S ? ' * select(vec3f(1.0), select(vec3f(0.9, 0.85, 0.85), vec3f(0.75, 0.7, 0.65), T.id.y == 0u), own)' : ''}, V); return; }
    let hc = trHu(T, P0); let rc = max(T.info.y * (1.0 - 0.55 * hc * hc), 0.4);
    if (own) { lits[oi] = lkCard(O, D, Am, V, F.lod.z, lvlf, kind, vec4f((P0.xz - T.p.xz) / rc, rc, smoothstep(0.6, 0.95, hc)), spreadK, ag4); return; }
    lits[oi] = cdBuild(O, D, Am, V, frame.res.y * 0.5 * length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y)) / max(distance(P, tu.cam.xyz), 0.3), lvlf, kind, vec4f((P0.xz - T.p.xz) / rc, rc, smoothstep(0.6, 0.95, hc)), spreadK, ag4); return;
  }`
    : ''
}
  lits[oi] = O;
}
` +
  (S ? EXPAND_MAIN : '');
const PLAIN_DRAW = (
  TRI,
  LIST = false,
) => `struct VO { @builtin(position) pos: vec4f, @location(0) c: vec3f, @location(1) @interpolate(flat) mv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let per = ${TRI ? 'NS * 3u' : 'NS * 4u'};
${LIST ? '  let fk = strandList[vi / 3u]; let E = lits[fk >> 5u];' : '  let E = lits[(tierU.x + ii) * 64u + vi / per];'}
  var o = VO(vec4f(2.0, 2.0, 2.0, 1.0), vec3f(0.0), vec2f(0.0));
  if (E.c.w <= 0.0) { return o; }
  let r = ${LIST ? '(fk & 31u) * 3u + vi % 3u' : 'vi % per'};
  let kind = E.k.w & 15u;
  let s = strand(frame.camPos.xyz, E, r / ${TRI ? 3 : 4}u, vec3f(0.0), false);
  if (!s.on) { return o; }
  ${LIST && TRI ? 'var' : 'let'} rel = ${TRI ? 'needleOff(s, r % 3u)' : 'kiteOff(s, r % 4u, kind)'};${LIST && TRI ? ' if (s.g.x < 0.0) { rel = s.a * select(-1.0, 1.0, r % 3u == 2u) + s.side * s.w * select(-1.0, 1.0, r % 3u == 1u) * select(1.0, 0.0, r % 3u == 2u); }' : ''}
  var D = trUnpack(E.k.x); var A = trUnpack(E.k.y);
  if (kind < 4u) {
    let ext = length(rel) + 1e-4; let g = tu.look2.x;
    let up = clamp((rel.y * 0.8 + dot(rel, frame.sunDir.xyz) * 0.7) / ext, -1.0, 1.0);
    D *= s.shade * max(1.0 + g * up, 0.2); A *= mix(1.0, s.shade, 0.7) * (1.0 + g * 0.6 * rel.y / ext);
    if (kind == 0u) { D *= vec3f(1.0 - s.tone * 0.12, 1.0 + s.tone * 0.06, 1.0); }${LIST ? '\n    if ((E.k.z & 0x8000u) != 0u) { let t = lkTint(E, s, kind, r % 3u); D *= t; A *= t; }' : ''}
  }
  o.pos = frame.viewProj * vec4f(s.c + rel, 1.0);
  o.c = D + A;
  o.mv = motion(s.c, s.c + E.v.xyz);
  return o;
}
@fragment fn fs(i: VO) -> GOut { return GOut(vec4f(finite3(i.c), 1.0), i.mv); }

`;
export const STRAND = (S, LIVE = false, OWN = false) => `
const NS: u32 = ${S}u;

struct Strand { c: vec3f, a: vec3f, side: vec3f, mid: vec3f, w: f32, shade: f32, tone: f32, on: bool, r: vec3f${OWN ? ', g: vec2f' : ''} };

fn h3(h: u32) -> vec3f { return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; }

// Feathered sprays: each element opens into a few curved twigs, and every twig carries tufts of narrow needles.
fn feather(E: Lit, j: u32, kind: u32, r: vec3f, s0: Strand) -> Strand {
  var s = s0;
  ${OWN ? 'let own = (E.k.z & 0x8000u) != 0u; let misc = select(unpack2x16float(E.k.z), vec2f(1.0, unpack2x16float(E.k.z).y), own);' : 'let misc = unpack2x16float(E.k.z);'}
  let cnt = clamp(E.v.w, 1.0, ${OWN && S > 24 ? 'select(24.0, f32(NS), own)' : 'f32(NS)'});
  if (f32(j) >= cnt) { s.on = false; return s; }
  let len = length(E.a.xyz) + 1e-5; let ax = E.a.xyz / len;
  let grow = saturate(cnt - f32(j));
  let fineK = saturate((cnt - 4.0) / 30.0);
  let area = 2.0 * len * E.c.w;
  let each = area / max(cnt, 1.0) * mix(${LIVE ? '1.5' : '1.35'}, select(1.9, 1.6, kind == 0u), fineK)${OWN ? ' * ' + LK.LK_AREA : ''};
  var hx = cross(ax, vec3f(0.0, 1.0, 0.0)); let hl = length(hx);
  hx = select(hx / max(hl, 1e-4), vec3f(1.0, 0.0, 0.0), hl < 0.05);
  let hy = cross(hx, ax);
  // children are interleaved over twigs
  let G = select(select(select(select(6u, ${LIVE ? '4u' : '2u'}, cnt > 6.5), ${LIVE ? '5u' : '4u'}, cnt > 14.0), 8u, cnt > 48.0), 12u, cnt > 120.0);
  let g = j % G; let k = j / G;
  let per = max(cnt / f32(G), 1.0);
  let gr = h3(trHash(E.k.w * 31u + g * 7919u + 17u));
  // needles of a larch sit in tufts at nodes of the twig
  let Q = select(1u, 3u, per > 12.0 && (kind == 0u || kind == 3u));
  let node = k / Q; let nodes = max(per / f32(Q), 1.0);
  let nr3 = h3(trHash(E.k.w * 13u + g * 131u + node * 4099u));
  let t = min((f32(node) + 0.1 + 0.6 * nr3.x + 0.35 * r.x) / (nodes + 0.4), 1.0);
  let tt = -0.85 + 1.3 * fract(f32(g) * 0.618034 + misc.y);
  let base = E.c.xyz + E.a.xyz * tt + vec3f(0.0, E.a.w, 0.0) * (1.0 - tt * tt);
  let gang = f32(g) * 2.39996 + misc.y * 6.28;
  var rad = hx * cos(gang) + hy * sin(gang);
  let sg = select(-1.0, 1.0, (g & 1u) == 0u);
  var d0: vec3f; var bendv: vec3f; var tl = len * (0.85 + 0.6 * gr.y); var aspect = mix(3.2, 4.8, fineK); var spread = mix(0.6, 0.8, fineK); var reach = E.c.w * 0.55;
  let wprof = 1.0 - 0.5 * abs(tt);
  if (kind == 0u) {
    d0 = normalize(ax * 1.1 + rad * (0.2 + 0.35 * gr.z));
    bendv = vec3f(0.0, -0.25 - 0.35 * gr.x, 0.0);
    rad = normalize(hx * sg + hy * (gr.z - 0.6) * 1.0);
    d0 = normalize(ax * 1.1 + rad * (0.35 + 0.4 * gr.x));
    bendv = vec3f(0.0, -0.15 - 0.3 * gr.x, 0.0);
    tl = len * (0.9 + 0.6 * gr.y); aspect = mix(4.2, 6.0, fineK); spread = mix(0.4, 0.6, fineK); reach = E.c.w * 0.6;
${
  LIVE
    ? `    // few needles per spray live: keep them short, airy and off the hanging line
    d0 = normalize(ax * 1.3 + rad * (0.4 + 0.5 * gr.z));
    bendv = vec3f(0.0, -0.15 - 0.35 * gr.x, 0.0);
    tl = len * (0.8 + 0.7 * gr.y); aspect = 3.6; spread = 1.1; reach = E.c.w * 0.78;`
    : ''
}
  } else if (kind == 3u) {
    d0 = normalize(ax * 0.8 + rad * 0.9); bendv = vec3f(0.0, 0.25, 0.0); spread = 1.3; aspect = mix(3.5, 6.0, fineK); reach = E.c.w * 0.5;
  } else {
    rad = normalize(hx * sg + hy * (gr.z - 0.5) * 0.7);
    d0 = normalize(ax * (1.0 + 0.5 * tt) + rad * (0.65 + 0.3 * gr.x));
    bendv = vec3f(0.0, select(-0.15, -0.4, kind == 2u), 0.0);
    tl = (E.c.w * 1.6 + len * 0.6) * wprof * (0.8 + 0.5 * gr.y); aspect = mix(4.2, 6.0, fineK); spread = 0.6; reach = E.c.w * 0.4;${OWN ? LK.LK_CON : ''}
  }
  let root = base + rad * E.c.w * 0.3 * gr.z - ax * tl * 0.15;
  let along = root + (d0 * t + bendv * t * t) * tl;
  let tg = normalize(d0 + bendv * 2.0 * t);
  let na = f32(k) * 2.39996 + gr.y * 6.28;
  var nx = normalize(cross(tg, hy) + vec3f(1e-3, 0.0, 1e-3)); let ny = cross(tg, nx);
  var nr = nx * cos(na) + ny * sin(na);
  // conifer needles fan in the plane of the spray
  if (kind == 1u || kind == 2u) { nr = normalize(nr - hy * dot(nr, hy) * ${OWN ? 'select(0.45, 0.15, own)' : '0.45'}); }
  let prof = 1.0 - 0.55 * t * t;
  let dir = normalize(tg * (0.8 + 0.6 * t) + nr * spread * (0.4 + 0.7 * r.y) + vec3f(0.0, select(0.0, -0.05, kind == 0u), 0.0));
  let sz = (0.8 + 0.4 * r.z) * select(1.0, 0.75 + 0.5 * nr3.y, Q > 1u);
  var cl = sqrt(each * aspect * 0.5) * sz * sqrt(grow) + 1e-4;
  var cw = each * sz * sz * grow / (2.0 * cl) * (0.8 + 0.25 * prof);
  let cmax = len * 1.5 + E.c.w;
  if (cl > cmax) { cw *= sqrt(cl / cmax); cl = max(cmax, sqrt(cmax * cl)); }
  var cc = along + nr * reach * prof * (0.15 + 0.45 * r.z) + dir * cl * 0.6;
  var fd = dir;
  if (cnt <= 6.5) {
    // few shards: spread them through the whole volume of the element
    let u5 = 1.7 * ((f32(j) + r.x) / max(cnt, 1.0)) - 0.85;
    let w5 = E.c.w * (1.0 - 0.4 * abs(u5));
    cc = E.c.xyz + E.a.xyz * u5 + rad * w5 * (0.3 + 0.7 * r.z) + vec3f(0.0, E.a.w * (1.0 - u5 * u5) - w5 * 0.3, 0.0);
    fd = normalize(ax + rad * (0.3 + 0.5 * r.y) + vec3f(0.0, select(-0.1, -0.3, kind == 0u), 0.0));
  }
  let m = misc.x;
  if (j == 0u) { s.c = mix(E.c.xyz, cc, m); s.a = mix(E.a.xyz, fd * cl, m); s.w = mix(E.c.w, cw, m); } else { s.c = cc; s.a = fd * cl; s.w = cw * m; }
  s.mid *= 1.0 - m;
  let off = normalize(cc - E.c.xyz + vec3f(0.0, 1e-4, 0.0));
  let loc = dot(off, normalize(frame.sunDir.xyz + vec3f(0.0, 0.7, 0.0)));
  s.shade = mix(1.0, clamp((0.9 + 0.2 * r.y) * (0.68 + 0.64 * gr.z) * (0.78 + 0.44 * nr3.z) * (select(0.8, 0.88, kind == 0u) + select(0.4, 0.3, kind == 0u) * t) * (1.0 + select(0.45, 0.6, kind == 0u) * loc), 0.35, 1.7), m);
  s.tone = (gr.x - 0.5) * m;${OWN ? LK.LK_SHADE : ''}
  return s;
}

// Cheaper split for the live path: needles scattered through the volume of the aggregate.
fn scatter(E: Lit, j: u32, kind: u32, r: vec3f, s0: Strand) -> Strand {
  var s = s0;
  let cnt = clamp(E.v.w, 1.0, f32(NS));
  if (f32(j) >= cnt) { s.on = false; return s; }
  let misc = unpack2x16float(E.k.z);
  let len = length(E.a.xyz) + 1e-5; let ax = E.a.xyz / len;
  let grow = saturate(cnt - f32(j));
  let sz = (0.8 + 0.4 * r.z) * sqrt(grow);
  let each = 2.0 * len * E.c.w / cnt * 1.7;
  let u5 = 1.7 * (f32(j) + r.x) / cnt - 0.85;
  var hx = cross(ax, vec3f(0.31, 1.0, 0.17)); hx = normalize(hx); let hy = cross(hx, ax);
  let w5 = max(E.c.w, len * 0.3) * (1.0 - 0.45 * abs(u5));
  let o2 = (vec2f(r.y, s.r.x) * 2.0 - 1.0);
  let offv = (hx * o2.x + hy * o2.y) * w5 * 1.1;
  let off = E.a.xyz * u5 + offv + vec3f(0.0, E.a.w * (1.0 - u5 * u5), 0.0);
  let hangK = select(select(-0.25, 0.2, kind == 3u), -0.5, kind == 0u);
  let d = normalize(ax * 1.0 + (hx * o2.x + hy * o2.y) * select(0.5, 0.9, kind == 1u || kind == 2u) + vec3f(0.0, hangK, 1e-4));
  let cl = min(sqrt(each * 1.1), len * 1.2 + E.c.w) * sz + 1e-4;
  let cw = each * sz * sz / (2.0 * cl);
  let m = misc.x; let cc = E.c.xyz + off;
  if (j == 0u) { s.c = mix(E.c.xyz, cc, m); s.a = mix(E.a.xyz, d * cl, m); s.w = mix(E.c.w, cw, m); } else { s.c = cc; s.a = d * cl; s.w = cw * m; }
  s.mid *= 1.0 - m;
  let loc = dot(off, frame.sunDir.xyz + vec3f(0.0, 0.6, 0.0)) / (len + w5);
  s.shade = mix(1.0, clamp((0.85 + 0.3 * s.r.y) * (1.05 + 1.1 * loc), 0.4, 1.7), m);
  s.tone = (r.x - 0.5) * m;
  return s;
}

fn strand(eye: vec3f, E: Lit, j: u32, fwd: vec3f, ortho: bool) -> Strand {
  var s: Strand;
  let kind = E.k.w & 15u;
  let hs = trHash(E.k.w + j * 9781u);
  let r = h3(hs);
  s.c = E.c.xyz; s.a = E.a.xyz; s.w = E.c.w; s.on = true; s.shade = 1.0; s.tone = 0.0; s.r = h3(trHash(hs));
  s.mid = vec3f(0.0, E.a.w * 0.6, 0.0);
  if (NS > 1u) { ${OWN ? 'if ((E.k.z & 0x8000u) != 0u && kind == 0u) { s = lkTuft(E, j, r, s); } else { ' : ''}s = ${LIVE && S <= 8 ? 'scatter' : 'feather'}(E, j, kind, r, s);${OWN ? ' }' : ''} if (!s.on) { return s; } }
  let v = select(normalize(eye - s.c), fwd, ortho);
  var sd = cross(s.a, v); let l = length(sd);
  sd = select(sd / max(l, 1e-7), vec3f(1.0, 0.0, 0.0), l < 1e-7);
  s.side = sd;
  return s;
}

fn kiteOff(s: Strand, k: u32, kind: u32) -> vec3f {
  if (kind >= 4u) { return s.a * select(-1.04, 1.04, k >= 2u) + s.side * select(-1.0, 1.0, (k & 1u) == 1u) * s.w * select(1.0, 0.8, k >= 2u); }
  let at = select(select(-0.25, 0.15, kind == 3u), -0.3, kind == 0u);
  let wl = 0.6 + 0.8 * s.r.x; let sk = (s.r.y - 0.5) * 0.9;
  switch k {
    case 0u: { return -s.a; }
    case 1u: { return s.a * (at + sk) - s.side * s.w * wl + s.mid; }
    case 2u: { return s.a * (at - sk) + s.side * s.w * (2.0 - wl) + s.mid; }
    default: { return s.a + s.side * s.w * (s.r.z - 0.5) * 0.7; }
  }
}

// one needle as a single triangle of the same area as a kite
fn needleOff(s: Strand, k: u32) -> vec3f {
  let w = s.w; let sk = (s.r.y - 0.5);
  switch k {
    case 0u: { return -s.a * (0.9 + 0.4 * sk) - s.side * w + s.mid; }
    case 1u: { return -s.a * (0.7 - 0.4 * sk) + s.side * w + s.mid; }
    default: { return s.a * 1.2; }
  }
}
`;
const SHADOW_KIT = ((c) =>
  c.slice(0, c.indexOf('fn h3')) + c.slice(c.indexOf('fn kiteOff'), c.indexOf('// one needle')))(STRAND(1));
export const DRAW = (S, TRI = false, LIVE = false, CARD = null, LIST = false) =>
  `
@group(1) @binding(0) var<uniform> tu: TU;
@group(1) @binding(1) var<storage, read> lits: array<Lit>;
${LIST && !CARD ? '@group(1) @binding(2) var<storage, read> strandList: array<u32>;' : '@group(1) @binding(2) var<uniform> tierU: vec4u;'}
${LIST && CARD ? '@group(1) @binding(4) var<storage, read> strandList: array<u32>;' : ''}
` +
  (CARD ? '' : LIST ? STRAND(S, LIVE, true) + LK.LK_STRAND : STRAND(S, LIVE)) +
  `
${CARD ? CARD_DRAW() : PLAIN_DRAW(TRI, LIST)}
` +
  (LIST && !CARD
    ? ''
    : (CARD ? SHADOW_KIT : '') +
      `@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let E = lits[(tierU.x + ii) * 64u + vi / 4u];
  if (E.c.w <= 0.0) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  var s: Strand; s.c = E.c.xyz; s.a = E.a.xyz; s.w = E.c.w; s.mid = vec3f(0.0); s.r = vec3f(0.5);
  let fwd = normalize(vec3f(view.vp[0].z, view.vp[1].z, view.vp[2].z));
  let sd = cross(s.a, fwd); let l = length(sd);
  s.side = select(sd / max(l, 1e-7), vec3f(1.0, 0.0, 0.0), l < 1e-7);
  return shadowClip(s.c + kiteOff(s, vi % 4u, E.k.w & 15u));
}
`);
const v3 = (c) => `vec3f(${c.map((x) => (+x).toFixed(4)).join(', ')})`;
export const STRIPS = (BK) => {
  const c = TRUNK(6, 4, BK),
    i = c.indexOf('struct VO {');
  return FARTRUNK(BK, c.slice(0, i), c.slice(c.indexOf('@vertex fn vsShadow')));
};
export const TRUNK = (NR, NSIDE, BK) => `
struct Trunk { h: vec4f, ring: array<vec4f, 17>, tau: array<vec4u, 9> }; // h: axis kind(0 up,1 log), dead, char, material
@group(1) @binding(0) var<uniform> tu: TU;
@group(1) @binding(1) var<storage, read> trees: array<Tree>;
@group(1) @binding(2) var<storage, read> tfs: array<TF>;
@group(1) @binding(3) var<storage, read> chunks: array<vec4u>;
@group(1) @binding(4) var<storage, read> trunks: array<Trunk>;
@group(1) @binding(5) var<uniform> tierU: vec4u;
fn trTau(l: vec4u, k: u32) -> f32 { let w = select(l.x, l.y, k >= 4u); return f32((w >> ((k & 3u) * 8u)) & 255u) * (8.0 / 255.0); }

struct TV { p: vec3f, pp: vec3f, n: vec3f, uv: vec2f, r: f32, tau: f32, ao: f32 };
fn trunkV(vi: u32, ii: u32, T: Tree, K: u32) -> TV {
  let quad = vi / 6u; let cidx = vi % 6u;
  let ri = (quad / ${NSIDE}u + ((44u >> cidx) & 1u)) * 16u / ${NR}u; let si = quad % ${NSIDE}u + ((50u >> cidx) & 1u);
  let R = trunks[K].ring[ri];
  let A = trunks[K].ring[max(ri, 1u) - 1u].xyz; let B = trunks[K].ring[min(ri + 1u, 16u)].xyz;
  let ax = normalize(B - A);
  let ref0 = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), trunks[K].h.x > 0.5);
  let b1 = normalize(cross(ax, ref0)); let b2 = cross(ax, b1);
  let an = f32(si) / ${NSIDE}.0 * 6.2832;
  let n = b1 * cos(an) + b2 * sin(an);
  // buttress fluting near the ground
  let fl = select(1.0 + 0.16 * sin(an * 3.0 + T.info.z * 40.0) * exp(-max(R.y, 0.0) / 0.8), 1.0, trunks[K].h.x > 0.5);
  var q = R.xyz + n * R.w * fl;
  if (ri >= 16u && trunks[K].ring[16].w > 0.02 && trunks[K].h.x < 0.5) { q += ax * (sin(an * 2.0 + 1.0) + 0.5 * sin(an * 5.0)) * trunks[K].ring[14].w * 1.2; }
  let P0 = T.p.xyz + trX(T, q + (trShape(T, R.xyz) - 1.0) * vec3f(R.x, 0.0, R.z));
  let F = tfs[chunks[tierU.x + ii].x];
  let h = max(P0.y - T.p.y, 0.0);
  var o: TV;
  o.p = P0; o.pp = P0;
  if (F.amb.w > 0.0) { o.p = P0 + trTrunkMove(T, F.sw0, P0, tu.lod.z); o.pp = P0 + trTrunkMove(T, F.sw1, P0, tu.lod.w); }
  o.n = normalize(trX(T, n));
  let along = select(R.y, R.x, trunks[K].h.x > 0.5) * T.p.w;
  o.r = R.w * T.p.w;
  o.uv = vec2f(f32(si) / ${NSIDE}.0, along);
  let tq = trunks[K].tau[ri / 2u]; let lw = select(tq, tq.zwxy, (ri & 1u) == 1u);
  let k = u32(floor(T.info.w)) & 7u;
  o.tau = mix(trTau(lw, k), trTau(lw, (k + 1u) & 7u), fract(T.info.w));
  return o;
}
struct VO { @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) lt: vec4f, @location(4) am: vec3f, @location(5) @interpolate(flat) mat: vec4f, @location(6) mv: vec2f, @location(7) q: vec3f, @location(8) @interpolate(flat) bk: f32 };${LK.LK_BARK}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let C = chunks[tierU.x + ii]; let T = trees[C.x]; let F = tfs[C.x];
  let v = trunkV(vi, ii, T, C.y);
  let H = trunks[C.y].h;
  var o: VO; o.pos = frame.viewProj * vec4f(v.p, 1.0); o.p = v.p; o.n = v.n; o.uv = v.uv * vec2f(max(T.p.w * trunks[C.y].ring[3].w * 6.283, 0.2), 1.0);
  let hgt = max(v.p.y - T.p.y, 0.0);
  let hu = saturate((hgt - T.ext.x) / max(T.ext.y - T.ext.x, 0.5));
  var vis = mix(F.f1.w, F.f0.w, hu);
  let dead = select(H.y, 1.0, v.uv.y / T.p.w > H.w);
  if (vis > 0.002) {
    let c2 = smUV(frame.sm1, v.p);
    if (max(abs(c2.x - 0.5), abs(c2.y - 0.5)) < 0.49) {
      let ex = select(v.r * 1.5 + 0.25, T.info.y * 0.9, hgt > T.ext.x - T.info.y * 0.25 && T.id.y < 4u);
      let L = frame.sunDir.xyz; let sx = normalize(cross(L, vec3f(0.0, 1.0, 0.0))) * 0.2; let q = v.p + L * ex + v.n * 0.05;
      vis *= 0.333 * (objShadow1(q) + objShadow1(q + sx) + objShadow1(q - sx)) * dynShadow1(v.p);
    } else { vis *= T.ext.w; }
  }
  let inCrown = select(0.0, smoothstep(-1.0, 1.5, hgt - T.ext.x) * (1.0 - dead), T.id.y < 4u);
  o.lt = vec4f(vis * exp(-v.tau * 0.6) * mix(1.15, 0.6, inCrown), v.r, hgt, exp(-v.tau * 0.25));
  o.am = F.f0.rgb * mix(F.amb.rgb, vec3f(1.0), hu) * T.ext.z * mix(0.55, 1.0, saturate(hgt / 1.5) ) * (0.75 + 0.45 * v.n.y) * mix(1.0, 0.7, saturate(v.tau * 0.2)) * mix(1.2, 0.85, inCrown);
  o.mat = vec4f(f32(T.id.y), dead, max(H.z, f32(T.id.w & 1u)), T.info.z);
  o.mv = motion(v.p, v.pp); o.bk = f32(lkOn(T) && dead < 0.5);
  if (o.bk > 0.5) { o.lt.x = vis * exp(-v.tau * 0.4) * mix(1.15, 0.8, inCrown); }
  let an = v.uv.x * 6.2832; o.q = vec3f(cos(an), v.uv.y, sin(an));
  return o;
}
@fragment fn fs(i: VO) -> GOut {
  let sp = u32(i.mat.x + 0.5); let dead = i.mat.y; let chr = i.mat.z;
  var alb = ${v3(BK[1])};
  if (sp == 0u) { alb = ${v3(BK[0].map((v) => v * 1.08))}; }
  else if (sp == 2u) { alb = ${v3(BK[2].map((v) => v * 0.9))}; }
  else if (sp == 3u) { alb = ${v3(BK[3].map((v) => v * 1.08))}; }
  alb = mix(alb, vec3f(0.2, 0.185, 0.168), dead);
  alb = mix(alb, vec3f(0.025, 0.023, 0.022), chr);
  alb *= 0.85 + 0.3 * i.mat.w;
  var n = normalize(i.n);
  if (i.bk > 0.5) { return GOut(vec4f(finite3(lkBark(alb, n, i.p, i.lt, i.am, i.q, i.mat.w, sp == 0u)), 1.0), i.mv); }
  let rr = 0.3;
  if (${NR}u > 8u) {
    let q = vec3f(i.q.x * rr, i.q.y, i.q.z * rr) + i.mat.w * 7.0;
    let big = noise3(q * vec3f(0.5, 0.12, 0.5));
    let sc = select(vec3f(2.2, 0.7, 2.2), vec3f(3.0, 0.25, 3.0), dead > 0.5);
    let a = noise3(q * sc * 0.6); let b = noise3(q * sc * 2.3);
    let fis = smoothstep(0.35, 0.62, a.r * 0.7 + b.g * 0.3);
    alb *= mix(select(0.45, 0.7, dead > 0.5), 1.2, fis) * (0.75 + 0.5 * big.g);
    if (sp == 0u && dead < 0.5) { alb = mix(alb * vec3f(1.1, 0.98, 0.92), alb, fis); }
    // lichen flecks and old fire scarring low on larch
    let lich = smoothstep(0.62, 0.75, noise3(q * 0.9).b * 0.6 + b.r * 0.5) * smoothstep(1.0, 5.0, i.lt.z);
    alb = mix(alb, vec3f(0.17, 0.18, 0.07), lich * 0.35 * (1.0 - chr));
    n = normalize(n + (vec3f(a.g, b.r, b.g) - 0.5) * 0.9);
  }
  let V = normalize(frame.camPos.xyz - i.p);
  let nl = pow(saturate(dot(n, frame.sunDir.xyz) * 0.8 + 0.15), 1.2);
  let c = alb * (i.am + frame.sunE.rgb * nl * i.lt.x);
  return GOut(vec4f(finite3(c), 1.0), i.mv);
}
@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let C = chunks[tierU.x + ii]; let T = trees[C.x];
  return shadowClip(trunkV(vi, ii, T, C.y).p);
}
`;
