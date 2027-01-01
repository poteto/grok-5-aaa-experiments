import { offsets, fieldOn } from '../../../core/eng/open-spread-cull.js';
//
import { valleyTree, VALLEY_S2 } from '../valleylook.js';
import { landHidden } from '../valleyhide.js';
import { loadHidden } from './hidden.js';
import { SPECS as BASE, pickSpec, VARIANTS, variantOf } from './specimens.js';
import { seamWGSL } from './seamfit.js';
import { buildSpec, NSPR } from './bake2.js';
import { packSpec } from './jobs.js';
import { lensBlur, blurAt } from './dof.js';
import { SPRAYS, standPack } from '../../../core/x/leaf/trees.js';
import { packCrown } from '../../../core/x/leaf/boughs.js';
import { prebuildClose, initClose, lightPipe, split as splitClose } from '../fir/close/host.js';

//
const swell = (t) => 0.6 * Math.sin(t.x * 0.11 + t.z * 0.07 + 1.3) + 0.4 * Math.sin(t.x * -0.05 + t.z * 0.13 + 4.1);
//
const mix2 = (a, w) => a + (1 - a) * 0.4 * w;
export const takes = (t, ctx) => !!t.s2 && t.species !== 'log';
function hsh(i) {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
}

const RAMP = [
  [0.238, 0.202, 0.05],
  [0.292, 0.205, 0.05],
  [0.295, 0.186, 0.051],
  [0.275, 0.166, 0.052],
  [0.25, 0.148, 0.053],
];
const CONI = { spruce: [0.05, 0.076, 0.046], fir: [0.05, 0.079, 0.049], pine: [0.058, 0.077, 0.045] };
//
const SPECS = Array.from({ length: VARIANTS }, (_, v) => BASE.map((s) => variantOf(s, v))).flat();
const KIND = { larch: 0, conifer: 1, snag: 2, scrub: 3 };
const TIERS = [128, 256, 512, 1024, 1792, NSPR, NSPR],
  FINE = TIERS.length - 1,
  FINE_N = NSPR / 0.92; //

const COMMON = /*wgsl*/ `
struct S2T { p: vec4f, r: vec4f, ln: vec4f, col: vec4f, nb: vec4f, nb2: vec4f };
struct S2E { c: vec4f, a: vec4f, l: vec4u };
struct S2F { amb: vec4f, lo: vec4f, dir: vec4f, sh0: vec4f, sh1: vec4f, sh2: vec4f };
// each tree reshapes its specimen low down: its own flare, one fuller flank and swells. Tops are only drawn in.
fn s2k(T: S2T, v: vec3f) -> f32 {
  if (T.nb2.w <= 0.0) { return 1.0; }
  let sh = vec2f(floor(T.nb2.w) / 255.0 - 0.5, fract(T.nb2.w) - 0.5);
  let ph = T.nb2.w * 0.37 + T.p.x * 0.71;
  let sx = clamp(v.x * 12.0, -1.0, 1.0);
  let u = saturate((v.y - T.ln.w) / max(T.ln.z - T.ln.w, 0.2));
  let lobe = 0.07 * sin(u * 8.0 + ph + 1.4 * sx);
  let d = (sh.x * 1.1 * (0.45 - u) + sh.y * 0.5 * sx + lobe) * (1.0 - smoothstep(0.45, 0.95, u));
  return clamp(1.0 + d, 0.7, mix(1.3, 1.0, smoothstep(0.35, 0.7, u)));
}
fn s2x(T: S2T, v: vec3f, k: f32) -> vec3f {
  let y = v.y * T.p.w;
  let w = v.xz * k;
  let o = vec2f(T.r.x * w.x - T.r.y * w.y, T.r.y * w.x + T.r.x * w.y);
  let q = max(v.y, 0.0); 
  return vec3f(o.x + T.ln.x * y * (0.6 + 0.4 * q), y, o.y + T.ln.y * y * (0.6 + 0.4 * q));
}
`;
const CACHE =
  COMMON +
  /*wgsl*/ `
@group(1) @binding(0) var<storage, read> trees: array<S2T>;
@group(1) @binding(1) var<storage, read_write> sf: array<S2F>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= arrayLength(&trees)) { return; }
  let T = trees[i]; let H = T.p.w; let L = frame.sunDir.xyz;
  let cp = T.p.xyz + vec3f(0.0, H * 0.8, 0.0);
  let Fd = field(cp); let m = fieldM(Fd);
  var F: S2F;
  F.amb = vec4f(m, sunAtt(cp));
  F.lo = vec4f(clamp(ambientAvg(T.p.xyz + vec3f(0.0, max(H * T.ln.w, 1.5), 0.0)) / max(m, vec3f(1e-4)), vec3f(0.2), vec3f(2.0)), T.nb2.x);
  F.dir = vec4f(vec3f(Fd.g.y, Fd.g.z, Fd.g.w) / max(Fd.g.x, 1e-4), 0.0);
  let c2 = smUV(frame.sm1, cp);
  let inmap = max(abs(c2.x - 0.5), abs(c2.y - 0.5)) < 0.49;
  let lh = normalize(L.xz + vec2f(1e-4)); let pp = vec2f(-lh.y, lh.x);
  let Rr = T.r.z;
  var acc: array<f32, 12>;
  for (var b = 0; b < 4; b++) {
    let u = f32(b) / 3.0; let hh = mix(min(T.ln.w, 0.6) * 0.8, 0.95, u) * H;
    let base = T.p.xyz + vec3f(T.ln.x * hh, hh, T.ln.y * hh);
    let tv = terrainSunVis(base + vec3f(0.0, 0.5, 0.0));
    let rr = Rr * mix(1.0, 0.4, u);
    for (var s = 0; s < 3; s++) {
      let off = pp * (f32(s) - 1.0) * rr * 0.85;
      var o = 1.0;
      if (inmap) {
        let ex = clamp(Rr * 1.25 / max(length(L.xz), 0.3), 0.5, (H - hh) / max(L.y, 0.1) + 0.6);
        let q = base + vec3f(off.x, 0.0, off.y) + L * ex;
        o = 0.0;
        for (var k = 0; k < 4; k++) { let d = rot2(k, f32(b + s), 4.0); o += objShadow1(q + vec3f(pp.x * d.x, d.y, pp.y * d.x) * (0.5 + Rr * 0.3)); }
        o *= 0.25;
      }
      let nbv = mix(mix(T.nb.x, T.nb.y, saturate(u * 2.0)), T.nb.z, saturate(u * 2.0 - 1.0)); o = select(min(o, 0.15 + 0.85 * nbv), nbv, !inmap);
      acc[b * 3 + s] = tv * select(0.14 + 0.86 * o, 0.16 + 0.84 * sqrt(o), T.nb.w < 0.5);
    }
  }
  F.sh0 = vec4f(acc[0], acc[1], acc[2], acc[3]); F.sh1 = vec4f(acc[4], acc[5], acc[6], acc[7]); F.sh2 = vec4f(acc[8], acc[9], acc[10], acc[11]);
  sf[i] = F;
}`;

const vf = (a) => `vec3f(${a.map((v) => (+v).toFixed(4)).join(',')})`;
const GEOM =
  COMMON +
  /*wgsl*/ `
@group(1) @binding(0) var<storage, read> trees: array<S2T>;
@group(1) @binding(1) var<storage, read> elems: array<S2E>;
@group(1) @binding(2) var<storage, read> vis: array<vec4f>;
fn s2tau(l: vec4u, k: u32) -> f32 { let w = select(l.x, l.y, k >= 4u); return f32((w >> ((k & 3u) * 8u)) & 255u) * (8.0 / 255.0); }
`;
const DRAW = (K, SUB = false) =>
  GEOM +
  /*wgsl*/ `
@group(1) @binding(3) var<storage, read> sf: array<S2F>;
${K.seam}
${SPRAYS}
struct VO { @builtin(position) pos: vec4f, @location(0) c: vec3f, @location(1) mv: vec2f };
fn s2sh(F: S2F, u: f32, s: f32) -> f32 {
  var b = array<vec3f, 4>(F.sh0.xyz, vec3f(F.sh0.w, F.sh1.xy), vec3f(F.sh1.zw, F.sh2.x), F.sh2.yzw);
  let x = clamp(u, 0.0, 0.999) * 3.0; let i = u32(x);
  let r = mix(b[i], b[i + 1u], x - f32(i));
  let q = clamp(s, -1.0, 1.0);
  return mix(r.y, select(r.x, r.z, q > 0.0), abs(q));
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let I = vis[ii]; let ti = bitcast<u32>(I.x); let cn = vi % 3u; ${SUB ? 'let e = vi / 9u; let sub = (vi / 3u) % 3u;' : 'let e = vi / 3u;'}
  let T = trees[ti];
  var E = elems[u32(T.r.w) * ${NSPR}u + e]; let xw = bitcast<u32>(E.a.w);
  ${SUB ? 'let sb = saturate((1.0 - I.z) / 0.3);' : ''}
  let sc2 = max(I.z, 1.0);
  var O: VO; O.pos = vec4f(2.0, 2.0, 2.0, 0.5); O.c = vec3f(0.0); O.mv = vec2f(0.0);
  if (E.c.w <= 0.0) { return O; }
  let F = sf[ti];
  let kind = E.l.w & 3u; let sp = u32(T.nb.w);
  var tone = f32((E.l.w >> 8u) & 255u) / 255.0;
  let fe = f32(e); let grow = select(saturate(1.0 - (fe - I.y * 0.85) / (I.y * 0.15)), 1.0, fe < 10.0 || kind == 1u);
  ${SUB ? 'if (kind != 0u && sub > 0u) { return O; } if (kind == 0u) { let r1 = fract(sin(fe * 0.9173 + f32(sub) * 7.13) * 4375.5453); let r2 = fract(r1 * 91.7); tone = saturate(tone + (fract(r2 * 37.3) - 0.5) * 0.4 * sb); let a0 = E.a.xyz; let sd = normalize(cross(a0, vec3f(0.0, 1.0, 0.1))); let sg2 = f32(sub) - 1.0; let sk = select(sb, 1.0, sub == 1u); E.c = vec4f(E.c.xyz + (a0 * sg2 * 0.7 + sd * E.c.w * (r1 - 0.5) * 1.4 - vec3f(0.0, E.c.w * (1.0 * r2), 0.0)) * sb, E.c.w * mix(1.0, 0.48, sb) * sk); E.a = vec4f((a0 + (sd * (r1 - 0.5) + vec3f(0.0, r2 - 0.6, 0.0)) * length(a0) * 0.8 * sb) * mix(1.0, 0.95, sb) * sk, 0.0); }' : ''}
  let rk = s2k(T, E.c.xyz);
  let C = T.p.xyz + s2x(T, E.c.xyz, rk);
  var A = s2x(T, E.a.xyz, select(mix(1.0, rk, 0.5), rk, kind == 2u));
  let V = normalize(frame.camPos.xyz - C);
  let pxw = distance(frame.camPos.xyz, C) / I.w;
  var w = E.c.w * T.p.w; var cov = 1.0;
  var C2 = C; var grad = 1.0;
  if (kind == 0u) { let s = sc2; let sa = mix(1.0, s, select(${K.elong.toFixed(3)}, 0.75, sp == 3u));
    if (sp < 2u) {
      // an enlarged spray grows back toward the stem, so the outline holds and the crown fills in
      let A1 = A * sa * grow; C2 = C - (A1 - A * grow) * 0.6;
      let gk = saturate((s - 1.2) / 1.5);
      grad = 1.0 + gk * select(select(-0.22, -0.05, cn == 1u), 0.27, cn == 2u);
    }
    A *= sa * grow; w *= (s * s / sa) * grow; if (sp == 0u && x_leaf_on()) { let xk = x_leaf_s2keep(E, e, T); if (xk < 0.05) { return O; } w *= xk; A *= 0.4 + 0.6 * xk; } }
  else { let w0 = w * 0.8; let mn = select(pxw * 0.25, pxw * 0.42, kind == 1u); w = max(w0, mn); if (kind == 2u) { w *= grow * smoothstep(0.08, 0.12, w0 / pxw); if (w <= 0.0) { return O; } } }
  let side = normalize(cross(A, V) + vec3f(1e-5, 0.0, 0.0));
  var P: vec3f;
  if (kind == 1u) { let sg = select(-1.0, 1.0, cn == 1u); P = select(C - A * 1.6 + side * sg * w * 2.0, C + A * 2.0, cn == 2u); }
  else if (cn == 2u) { P = C2 + A * 1.1; } else { let sg = select(-1.0, 1.0, cn == 1u); P = C2 - A * 0.9 + side * sg * w; }

  let L = frame.sunDir.xyz;
  let tau = mix(s2tau(E.l, u32(floor(T.col.w)) & 7u), s2tau(E.l, (u32(floor(T.col.w)) + 1u) & 7u), fract(T.col.w));
  var na = unpack4x8unorm(E.l.z); na = vec4f(na.xyz * 2.0 - 1.0, na.w);
  let N = normalize(vec3f(T.r.x * na.x - T.r.y * na.z, na.y * length(T.r.xy), T.r.y * na.x + T.r.x * na.z) + vec3f(0, 1e-4, 0));
  let ao = na.w;
  let lh = normalize(L.xz + vec2f(1e-4)); let pp = vec2f(-lh.y, lh.x);
  let rel = C.xz - T.p.xz - T.ln.xy * (C.y - T.p.y);
  let u = saturate((E.c.y - min(T.ln.w, 0.6) * 0.8) / (0.95 - min(T.ln.w, 0.6) * 0.8));
  let sh = s2sh(F, u, dot(rel, pp) / max(T.r.z * mix(1.0, 0.4, u) * 0.85, 0.3)) * F.amb.w;
  let sun = frame.sunE.rgb * sh;
  let am = F.amb.rgb * mix(F.lo.rgb, vec3f(1.0), u);
  let amE = am * clamp(1.0 + dot(F.dir.xyz, N), 0.4, 2.2);
  let cs = dot(V, -L);
  let larch = sp == 0u;
  var col: vec3f;
  if (kind != 0u) { let dk = mix(F.lo.w, 1.0, 0.4);
    let tipz = E.c.y;
    var alb = select(vec3f(0.055, 0.05, 0.046), vec3f(0.065, 0.055, 0.048), larch);
    if (sp == 2u || tipz > T.ln.z) { alb = vec3f(0.15, 0.14, 0.128); }
    alb *= 0.8 + 0.4 * tone;
    let fac = 0.2 + 0.35 * saturate(dot(V, L) * 0.5 + 0.5) + 0.15 * saturate(V.y);
    col = alb * (sun * fac * exp(-tau * 2.2) * select(0.8, 1.0, kind == 1u) + amE * (0.4 + 0.7 * ao) * dk);
  } else {
    let tn = tone - 0.5;
    var alb = T.col.rgb * (1.0 + select(0.8, 0.7, larch) * tn);
    if (larch) { alb *= vec3f(1.0 + 0.04 * tn, 1.0 - 0.03 * tn, 1.0); }
    else { alb *= 0.5 + 0.6 * ao; alb = mix(alb, vec3f(lum(alb)), 0.12 * tone); }
    let k = select(${K.k1.toFixed(3)}, ${K.k0.toFixed(3)}, larch);
    var t1 = exp(-max(tau - 0.15 - tn * 0.6, 0.0) * k);
    let t2 = exp(-tau * k * 0.3);
    // one lit flank and one shaded flank over the whole crown
    let fq = vec2f(f32((E.l.w >> 16u) & 255u), f32(E.l.w >> 24u)) * (3.0 / 255.0) - 1.5;
    let rn = normalize(T.r.xy); let fw2 = vec2f(rn.x * fq.x - rn.y * fq.y, rn.y * fq.x + rn.x * fq.y);
    // widen the flank the viewer sees across the sun, so a front-lit crown still turns
    let vh = normalize(V.xz + vec2f(1e-4)); let acr = lh - vh * dot(lh, vh) * 0.6;
    let fdir = normalize(acr + lh * 0.15 + vec2f(1e-4));
    let fl = dot(fw2, fdir) + tn * 1.0 + (u - 0.5) * 0.3;
    let flank = select(smoothstep(-0.3, 0.8, fl), smoothstep(-0.5, 0.6, fl), larch);
    let side2 = mix(select(0.35, ${K.fl.toFixed(3)}, larch), select(1.3, 1.2, larch), flank);
    t1 = mix(t1 * mix(0.5, 1.45, tone), flank * (0.55 + 0.85 * tone), ${K.fm.toFixed(3)});
    let stand = 0.3 + 0.7 * saturate((1.0 - F.lo.w) * 2.0);
    let low = mix(mix(0.95, ${K.low.toFixed(3)}, stand), 1.05, smoothstep(0.05, 0.85, u));
    let nl = dot(N, L);
    let form = clamp(0.75 + 0.6 * nl, 0.3, 1.4);
    let refl = select((0.26 + 0.14 * saturate(0.5 - 0.6 * cs) + 0.08 * saturate(cs + 0.3)) * ${K.g1.toFixed(3)}, (0.36 + 0.22 * saturate(0.5 - 0.6 * cs)) * ${K.g0.toFixed(3)}, larch);
    let fw = 0.05 + 0.6 * pow(saturate(cs * 0.5 + 0.5), 5.0) + 0.5 * pow(saturate(cs), 10.0);
    let alb2 = alb * alb / max(lum(alb), 1e-3);
    let ms = select(alb * 0.1, mix(alb2, alb, 0.8) * vec3f(1.0, 1.0, 1.3) * 0.8 * ${K.ms.toFixed(3)}, larch);
    // shaded and transmitted light is deeper in hue than the lit face
    let lit = select(alb, alb * mix(vec3f(1.0, 1.02, 1.5), mix(vec3f(1.0), vec3f(lum(alb)) / max(alb, vec3f(1e-3)), 0.08), flank), larch);
    var D = sun * (lit * refl * form * t1 * side2 * 1.1 + alb2 * fw * (0.3 + 1.2 * ao * ao) * mix(t1, t2, 0.3) * select(0.12, 0.7, larch) + ms * t2 * mix(0.6, 1.1, flank));
    // hold the brightest larch below the shoulder of the tone curve so gold stays rich
    if (larch) { let kk = (0.9 * lum(frame.sunE.rgb) * ${K.cap.toFixed(3)}); D = D / (1.0 + lum(D) / kk) * 1.3; }
    var amb: vec3f;
    if (larch) { amb = mix(amE, vec3f(lum(am)) * alb * vec3f(0.98, 1.03, 1.3) / max(lum(alb), 1e-3), 0.75) * alb * (0.5 + 1.5 * ao) * ${K.a0.toFixed(3)}; }
    else { amb = amE * alb * (0.25 + 2.2 * ao) * vec3f(1.0); amb = mix(amb, vec3f(lum(amE)) * alb * (0.25 + 2.2 * ao), 0.6) * ${K.a1.toFixed(3)}; }
    let xd = seamSun(D * low, larch, T.nb2.y, lum(frame.sunE.rgb)); let xa = seamSky(larch, T.nb2.y) * amb * mix(0.6, 1.15, flank) * mix(F.lo.w, 1.0, smoothstep(0.2, 0.95, u)) * mix(0.7, 1.1, u);
    col = xd + xa;
    ${VALLEY_S2}
    if (larch && x_leaf_on()) { col = x_leaf_s2(xd, xa, T, C, V, fw2, u, tone, sh, xw, cn); }
  }
    ${K.dbg ? 'col = select(select(vec3f(0.0), vec3f(0.0, 1.2, 0.0), sp == 1u), vec3f(1.6, 0.0, 0.0), sp == 0u);' + (K.dbg == 2 ? ' if (T.nb2.z < 0.5) { col = vec3f(0.1); }' : '') : ''}
  O.pos = frame.viewProj * vec4f(P, 1.0); O.c = finite3(col * grad); O.mv = motion(P, P);
  return O;
}
@fragment fn fs(i: VO) -> GOut { return GOut(vec4f(i.c, 1.0), i.mv); }`;

const SCN = 320;
const CAST =
  COMMON +
  /*wgsl*/ `
@group(1) @binding(0) var<storage, read> trees: array<S2T>;
@group(1) @binding(1) var<storage, read> elems: array<S2E>;
@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let T = trees[ii]; let e = vi / 3u; let cn = vi % 3u; let E = elems[u32(T.r.w) * ${NSPR}u + e];
  let kind = E.l.w & 3u;
  if (E.c.w <= 0.0 || kind == 2u) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  let s = select(clamp(sqrt(s2n(T) / ${SCN}.0), 1.0, 2.6) * 0.95, 1.0, kind == 1u);
  let rk = s2k(T, E.c.xyz); let C = T.p.xyz + s2x(T, E.c.xyz, rk); let A = s2x(T, E.a.xyz, mix(1.0, rk, 0.5)) * s; let w = E.c.w * T.p.w * s;
  let side = normalize(cross(A, frame.sunDir.xyz + vec3f(0.01, 0.0, 0.02)) + 1e-5);
  let sg = select(-1.0, 1.0, cn == 1u);
  if (kind == 1u) { return shadowClip(select(C - A * 1.6 + side * sg * w * 2.0, C + A * 2.0, cn == 2u)); }
  return shadowClip(select(C - A * 0.9 + side * sg * w, C + A * 1.1, cn == 2u));
}
fn s2n(T: S2T) -> f32 { return select(${NSPR}.0 - 200.0, 700.0, T.nb.w > 2.5); }
@vertex fn vs() -> @builtin(position) vec4f { return vec4f(2.0, 2.0, 2.0, 1.0); }
@fragment fn fs() -> GOut { return GOut(vec4f(0.0), vec2f(0.0)); }`;

const pickAll = (trees) =>
  trees.map(
    (t, i) =>
      pickSpec(t, hsh((t.id ?? i) * 13 + 5)) +
      BASE.length * Math.min(VARIANTS - 1, (hsh(((t.id ?? i) | 0) * 29 + 11) * VARIANTS) | 0),
  );
//
const srcOf = (i) =>
  i >= BASE.length && SPECS[i].kind !== 'larch' && SPECS[i].kind !== 'conifer' ? i % BASE.length : i;
//
//
export function prebuild(ctx, trees, pool) {
  const r = splitClose(ctx, trees).rest;
  return { close: prebuildClose(ctx, trees, pool, CACHE), rest: r.length ? preStock(ctx, r, pool) : null };
}
export async function initTrees(ctx, trees, pre = null) {
  const S = await (pre?.close || prebuildClose(ctx, trees, null, CACHE));
  const [a, b] = (
    await Promise.all([initClose(ctx, S), S.rest.length ? initStock(ctx, S.rest, pre?.rest || null) : {}])
  ).map((h) => h || {});
  const h = {
    lateInit: async (c) => {
      await Promise.all([a.lateInit?.(c), b.lateInit?.(c)]);
    },
    bakeInput: () => ({ meshes: [...(a.bakeInput?.().meshes || []), ...(b.bakeInput?.().meshes || [])] }),
  };
  for (const k of ['update', 'prepare'])
    h[k] = (...x) => {
      a[k]?.(...x);
      b[k]?.(...x);
    };
  return h;
}
function preStock(ctx, trees, pool) {
  const sunEl = Math.asin(ctx.layout.SUN_DIR[1]),
    ids = [...new Set(pickAll(trees).map(srcOf))];
  return { ids, wait: pool.start(ids.map((i) => ({ k: 'spec', spec: SPECS[i], i, sunEl }))) };
}

async function initStock(ctx, trees, pre = null) {
  ctx.treeStats ||= {};
  const N = trees.length;
  if (!N) return {};
  const t0 = performance.now();
  const G = (k, d) => +(ctx.param?.(k, d) ?? d);
  const sun = ctx.layout.SUN_DIR,
    sunAz = Math.atan2(sun[2], sun[0]),
    sunEl = Math.asin(sun[1]);
  const lh = Math.hypot(sun[0], sun[2]) || 1,
    sdx = sun[0] / lh,
    sdz = sun[2] / lh,
    rise = sun[1] / lh;
  const pick = pickAll(trees);
  const tintC = [G('f2cr', 1.05), G('f2cg', 1.02), G('f2cb', 0.88)],
    csat = G('f2cs', 1.02);
  const tintL = [G('f2lr', 1.03), G('f2lg', 1.04), G('f2lb', 0.82)];
  const colOf = (t, i) => {
    const id = (t.id ?? i) | 0,
      S = SPECS[pick[i]],
      v = S.kind === 'larch' ? 0.82 + 0.3 * hsh(id + 17) : 0.76 + 0.5 * hsh(id + 17);
    if (S.kind === 'larch') {
      let h =
        0.4 +
        Math.max(-0.12, Math.min(0.12, ((t.hue ?? 0.45) - 0.45) * 0.4)) +
        (hsh(id + 5) + hsh(id + 8) * 0.5 - 0.75) * 0.6 +
        0.08 * Math.sin(t.x * 0.07 - t.z * 0.09);
      if (h > 0.6) h = 0.6 + (h - 0.6) * 0.5;
      const x = Math.max(0, Math.min(3.999, h * 4)),
        a = x | 0;
      return RAMP[a].map((c, j) => (c + (RAMP[a + 1][j] - c) * (x - a)) * v * tintL[j]);
    }
    if (S.kind === 'scrub') return (hsh(id + 3) < 0.5 ? [0.085, 0.08, 0.045] : [0.13, 0.085, 0.045]).map((c) => c * v);
    if (S.kind === 'snag') return [0.15, 0.14, 0.13];
    const w = Math.max(-0.5, Math.min(0.5, (t.hue ?? 0.5) - 0.5)) * 0.5 + (hsh(id + 6) - 0.3) * 0.9,
      gr = hsh(id + 61);
    const cc = (CONI[t.species] || CONI.fir).map((c, j) => c * v * (1 + [0.2, 0.02, -0.18][j] * w) * tintC[j]),
      cy = 0.2126 * cc[0] + 0.7152 * cc[1] + 0.0722 * cc[2];
    return cc.map((c) => Math.max(0.002, cy + (c - cy) * (0.75 + 0.5 * gr) * csat));
  };
  //
  const wk = trees.map(
    (t, i) =>
      (0.82 + 0.46 * hsh(((t.id ?? i) | 0) + 9)) *
      (t.height > 8
        ? SPECS[pick[i]].kind === 'conifer'
          ? 0.95
          : 1.03 * Math.min(1, (0.26 / SPECS[pick[i]].w) * 0.6 + 0.4)
        : 1) *
      (1 + (SPECS[pick[i]].kind === 'larch' ? 0.15 : 0.14) * (t.s2w || 0)) *
      (t.s2 === 2 ? 1.08 : 1) *
      (SPECS[pick[i]].kind === 'scrub' ? 1 : Math.min(1.1, Math.max(0.92, 1.15 - 0.01 * (t.height - 4)))),
  );
  const radOf = (i) => trees[i].height * SPECS[pick[i]].w * 0.5 * wk[i];
  const bakeInput = () => {
    const grp = [[], [], []];
    pick.forEach((p, i) => {
      const k = KIND[SPECS[p].kind];
      grp[k === 0 ? 0 : k === 2 ? 2 : 1].push(i);
    });
    const pos = [];
    for (let k = 0; k < 3; k++) {
      const a = k * 1.0472,
        x = Math.cos(a),
        z = Math.sin(a);
      pos.push(-x, 0.25, -z, x, 0.25, z, 0, 1, 0);
    }
    const C = [[0.28, 0.19, 0.052], CONI.fir, [0.15, 0.14, 0.13]];
    return {
      meshes: grp.flatMap((l, g) => {
        if (!l.length) return [];
        const X = new Float32Array(l.length * 12);
        l.forEach((i, k) => {
          const t = trees[i],
            r = g === 2 ? 0.25 : radOf(i);
          X.set([r, 0, 0, 0, t.height, 0, 0, 0, r, t.x, t.y, t.z], k * 12);
        });
        return [
          {
            positions: new Float32Array(pos),
            indices: Uint32Array.from({ length: 9 }, (_, i) => i),
            albedo: C[g],
            rough: 0.7,
            transforms: X,
            ...(g < 2 ? { transmit: C[g].map((v) => v * 0.6), coverage: g ? 0.75 : 0.55 } : {}),
          },
        ];
      }),
    };
  };
  const hooks = { bakeInput };
  if (ctx.baking || !ctx.device) return hooks;
  const usedS = new Set(pick);
  const built = [];
  const eb = new ArrayBuffer(SPECS.length * NSPR * 48),
    ef = new Float32Array(eb),
    eu = new Uint32Array(eb);
  if (pre) {
    const got = await pre.wait(),
      by = new Map(pre.ids.map((id, k) => [id, got[k]]));
    SPECS.forEach((s, i) => {
      const B = usedS.has(i) ? by.get(srcOf(i)) : { n: 0, A: 0 };
      built.push(B);
      if (B.buf) eu.set(new Uint32Array(B.buf), i * NSPR * 12);
    });
  } else {
    SPECS.forEach((s, i) =>
      built.push(
        !usedS.has(i)
          ? { el: [], n: 0, A: 0 }
          : i >= BASE.length && s.kind !== 'larch' && s.kind !== 'conifer'
            ? built[i % BASE.length].n
              ? built[i % BASE.length]
              : buildSpec(SPECS[i % BASE.length], i % BASE.length, sunEl)
            : buildSpec(s, i, sunEl),
      ),
    );
    built.forEach((B, s) => {
      packCrown(B.el, SPECS[s].kind === 'larch', sunEl, s + 1);
      packSpec(B, ef, eu, s * NSPR * 12);
    });
  }
  //
  const C = 6,
    cells = new Map(),
    key = (i, j) => (i + 8192) * 16384 + j + 8192;
  for (const t of ctx.forest?.trees || trees) {
    if (t.height < 3 || t.species === 'log' || t.species === 'snag' || t.specimen === 'B1') continue;
    if (!t.s2 && (t.x < -900 || t.x > 900 || t.z < -900 || t.z > 600)) continue;
    const k = key(Math.floor(t.x / C), Math.floor(t.z / C));
    let l = cells.get(k);
    if (!l) cells.set(k, (l = []));
    l.push(t);
  }
  const crow = (o) => ({
    o,
    r: o.height * 0.15,
    top: o.y + o.height,
    base: o.y + o.height * 0.2,
    d: o.species === 'larch' ? 0.65 : 0.9,
  });
  for (const [k, l] of cells) cells.set(k, l.map(crow));
  const nbLight = (t, r) => {
    const res = [0, 0, 0, 1],
      near = [],
      ci = Math.floor(t.x / C),
      cj = Math.floor(t.z / C),
      seen = new Set();
    for (let d = 0; d < 90; d += C / 2) {
      const i0 = Math.floor((t.x + sdx * d) / C),
        j0 = Math.floor((t.z + sdz * d) / C);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const k = key(i0 + a, j0 + b);
          if (seen.has(k)) continue;
          seen.add(k);
          for (const c of cells.get(k) || []) if (c.o !== t) near.push(c);
        }
    }
    let cover = 0;
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++)
        for (const c of cells.get(key(ci + a, cj + b)) || []) {
          if (c.o === t) continue;
          const d = Math.hypot(c.o.x - t.x, c.o.z - t.z),
            up = c.top - (t.y + t.height * 0.4);
          if (d < 12 && up > 0) cover += ((c.r * c.r * c.d) / (d * d + 8)) * Math.min(1, up / 8);
        }
    res[3] = 0.25 + 0.75 / (1 + cover * 5);
    for (let q = 0; q < 3; q++) {
      const y0 = t.y + t.height * [0.3, 0.6, 0.9][q];
      let v = 0;
      for (const off of [-0.6, 0, 0.6]) {
        const x0 = t.x - sdz * r * off,
          z0 = t.z + sdx * r * off;
        let tau = 0;
        for (const c of near) {
          const dx = c.o.x - x0,
            dz = c.o.z - z0,
            al = dx * sdx + dz * sdz;
          if (al < 0.5) continue;
          const pe = Math.abs(dx * sdz - dz * sdx);
          if (pe > c.r) continue;
          const y = y0 + al * rise;
          if (y > c.top || y < c.base) continue;
          const re = c.r * Math.min(1, 0.25 + (c.top - y) / (c.o.height * 0.6));
          if (pe > re) continue;
          tau += c.d * 2.2 * Math.sqrt(1 - (pe / re) ** 2);
          if (tau > 5) break;
        }
        v += Math.exp(-tau) / 3;
      }
      res[q] = v;
    }
    return res;
  };
  const F = new Float32Array(N * 24),
    AREA = new Float32Array(N);
  trees.forEach((t, i) => {
    const id = (t.id ?? i) | 0,
      s = pick[i],
      S = SPECS[s],
      B = built[s],
      H =
        t.height *
        (KIND[S.kind] < 2 && t.height > 6 && !t.hero && !t.framing && !t.seat
          ? 0.88 + 0.26 * hsh(id + 12) + 0.08 * swell(t)
          : 1);
    //
    let yaw = (t.s2face ?? 0) + Math.PI / 2 + (hsh(id + 31) < 0.5 ? 0 : Math.PI) + (hsh(id + 32) - 0.5) * 1.0;
    if (Number.isFinite(t.openYaw) && (S.id === 'L5' || (t.edge ?? 0) > 0.5) && hsh(id + 33) < 0.6)
      yaw = -t.openYaw + (hsh(id + 3) - 0.5) * 0.6;
    const sc = H * wk[i],
      r = radOf(i);
    const lean = Math.min(0.14, Math.max(0, Math.abs(t.lean ?? 0.025 * hsh(id + 21)))),
      la = Number.isFinite(t.leanYaw) ? t.leanYaw : hsh(id + 22) * 6.283;
    let li = (sunAz - yaw) / (Math.PI / 4);
    li = ((li % 8) + 8) % 8;
    const nl = nbLight(t, r);
    if (t.s2w) for (let q = 0; q < 3; q++) nl[q] += (1 - nl[q]) * 0.3 * t.s2w;
    F.set(
      [
        t.x,
        t.y,
        t.z,
        H,
        Math.cos(yaw) * sc,
        Math.sin(yaw) * sc,
        r,
        s,
        Math.cos(la) * lean,
        Math.sin(la) * lean,
        1 - S.dead + 0.01,
        (B.sp || S).base,
        ...colOf(t, i),
        li,
        nl[0],
        nl[1],
        nl[2],
        KIND[S.kind] || standPack(t, S),
        mix2(nl[3], t.s2w || 0),
        t.s2w || 0,
        t.s2cal || 0,
        KIND[S.kind] < 2 ? 1 + Math.floor(hsh(id + 71) * 254) + 0.02 + 0.96 * hsh(id + 72) : 0,
      ],
      i * 24,
    );
    valleyTree(F, i * 24, t);
    AREA[i] = B.A * sc * H;
  });
  const dev = ctx.device,
    U = GPUBufferUsage;
  const bufT = ctx.buffer(F, U.STORAGE),
    bufE = ctx.buffer(eu, U.STORAGE);
  const bufV = dev.createBuffer({ size: N * 16, usage: U.STORAGE | U.COPY_DST }),
    bufF = dev.createBuffer({ size: N * 96, usage: U.STORAGE });
  const lay = (kinds, v) =>
    dev.createBindGroupLayout({
      entries: kinds.map((k, binding) => ({
        binding,
        visibility: v,
        buffer: { type: k ? 'storage' : 'read-only-storage' },
      })),
    });
  const grp = (layout, bs) =>
    dev.createBindGroup({ layout, entries: bs.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const K = {
    k0: G('f2k0', 1.6),
    k1: G('f2k1', 2.2),
    g0: G('f2g0', 1.65),
    g1: G('f2g1', 1.15),
    ms: G('f2ms', 0.16),
    a0: G('f2a0', 0.9),
    a1: G('f2a1', 0.5),
    elong: G('f2el', 0.85),
    fl: G('f2fl', 0.28),
    low: G('f2low', 0.4),
    cap: G('f2cap', 0.34),
    dbg: G('f2dbg', 0),
    fm: G('f2fm', 0.75),
    seam: seamWGSL(ctx),
  };
  const stats = { trees: N, genMs: performance.now() - t0, MB: eb.byteLength / 1e6, picks: {} };
  pick.forEach((p) => (stats.picks[SPECS[p].id] = (stats.picks[SPECS[p].id] || 0) + 1));
  ctx.treeStats.second = stats;
  const ranges = TIERS.map(() => [0, 0]);
  const vb = new ArrayBuffer(N * 16),
    vF = new Float32Array(vb),
    vU = new Uint32Array(vb);
  const tier = new Int8Array(N),
    dist = new Float32Array(N),
    cnts = new Float32Array(N);
  const ref = ctx.quality === 'ref';
  const budget = G('f2bud', ref ? 6e6 : 1.75e6),
    ppx = G('f2px', ref ? 1 : 3.1);
  const fine0 = Math.max(G('f2fine', 7000), (ppx * (FINE_N - 30)) / 1.4);
  let cacheP = null,
    cacheG = null,
    cached = 0;
  const lens = ref ? null : lensBlur(ctx);
  let hidden = await loadHidden(ctx, F, '', globalThis.__hiddenProbe && { N, tier, stats });
  hidden ||= await landHidden(ctx, F);
  hooks.lateInit = async () => {
    const V = GPUShaderStage.VERTEX,
      l1 = lay([0, 0, 0, 0], V),
      l2 = lay([0, 0], V),
      l3 = lightPipe(ctx, CACHE).l3;
    cacheG = grp(l3, [bufT, bufF]);
    const d1 = ctx.addDrawable({
      label: 'trees-s2',
      code: DRAW(K),
      bindGroupLayout: l1,
      bindGroup: grp(l1, [bufT, bufE, bufV, bufF]),
      draw(p, v) {
        if (v.kind !== 'main' || ctx.treeStats?.off) return;
        for (let k = FINE - 1; k >= 0; k--) if (ranges[k][1]) p.draw(TIERS[k] * 3, ranges[k][1], 0, ranges[k][0]);
      },
    });
    const d3 = ctx.addDrawable({
      label: 'trees-s2-fine',
      code: DRAW(K, true),
      bindGroupLayout: l1,
      bindGroup: grp(l1, [bufT, bufE, bufV, bufF]),
      draw(p, v) {
        if (v.kind !== 'main' || ctx.treeStats?.off) return;
        if (ranges[FINE][1]) p.draw(NSPR * 9, ranges[FINE][1], 0, ranges[FINE][0]);
      },
    });
    const d2 = ctx.addDrawable({
      label: 'trees-s2-cast',
      code: CAST,
      bindGroupLayout: l2,
      bindGroup: grp(l2, [bufT, bufE]),
      castsStaticShadow: true,
      draw(p, v) {
        if (v.kind === 'shadow') p.draw(SCN * 3, N);
      },
    });
    cacheP = await lightPipe(ctx, CACHE).p;
    await Promise.all([d1.job, d2.job, d3.job]);
  };
  const owO = offsets(F, N, 24);
  hooks.update = (t, fr) => {
    const ow = owO(),
      m = fr.viewProj,
      c = fr.camPos,
      r = (i) => [m[i], m[i + 4], m[i + 8], m[i + 12]],
      R3 = r(3),
      pl = [];
    for (const [a, s] of [
      [r(0), 1],
      [r(0), -1],
      [r(1), 1],
      [r(1), -1],
    ]) {
      const p = a.map((v, i) => R3[i] + s * v),
        l = Math.hypot(p[0], p[1], p[2]) || 1;
      pl.push(p.map((v) => v / l));
    }
    const fov = ((fr.lens?.fovY || fr.cam?.fovY || 40) * Math.PI) / 180,
      ps = fr.pxScale || (fr.outHeight || fr.height || 1080) / (2 * Math.tan(fov / 2));
    let tot = 0;
    const dof = lens ? lens.update(fr) : null,
      blurred = !!dof && dof[3] > 0;
    for (let i = 0; i < N; i++) {
      const o = i * 24,
        H = F[o + 3],
        x = F[o],
        y = F[o + 1] + H / 2,
        z = F[o + 2],
        rad = H / 2 + F[o + 6] + 1;
      let ok = true;
      for (let q = 0; q < 4; q++) {
        const p = pl[q];
        if (p[0] * (x + ow[i * 3]) + p[1] * (y + ow[i * 3 + 1]) + p[2] * (z + ow[i * 3 + 2]) + p[3] < -rad) {
          ok = false;
          break;
        }
      }
      if (!ok) {
        cnts[i] = 0;
        continue;
      }
      const k = ps / Math.max(1, Math.hypot(x - c[0], y - c[1], z - c[2]));
      const ar = AREA[i] * k * k;
      cnts[i] = Math.max(
        100,
        20 +
          (ar / ppx) *
            (0.9 +
              0.6 * Math.min(1, Math.max(0, (ar - 250) / 500)) -
              0.2 * Math.min(1, Math.max(0, (ar - 2500) / 3000))),
      );
      dist[i] = k;
      //
      if (blurred) {
        const sf = Math.min(1, Math.max(0, (blurAt(x, y, z, c, dof) - 0.6) / 0.4));
        if (sf > 0) {
          const f = 1 - 0.35 * sf;
          cnts[i] = Math.max(110, cnts[i] * f);
          dist[i] = k * Math.sqrt(f);
        }
      }
      tot += Math.min(NSPR, cnts[i]);
    }
    const sc = tot > budget ? budget / tot : 1;
    const n = TIERS.map(() => 0);
    let drawn = 0,
      vis = 0;
    const hid = hidden && !fieldOn() ? hidden.at(fr) : null;
    for (let i = 0; i < N; i++) {
      if (!cnts[i] || (hid && hid[i])) {
        tier[i] = -1;
        continue;
      }
      const B = built[pick[i]],
        cn = Math.min(
          B.n / 0.85,
          Math.max(70, cnts[i] * (sc + (Math.sqrt(sc) - sc) * Math.min(1, Math.max(0, (cnts[i] - 500) / 400)))),
        );
      cnts[i] = cn;
      let k = 0;
      while (k < FINE - 1 && TIERS[k] < cn) k++;
      if (B.n > NSPR - 300 && AREA[i] * dist[i] * dist[i] > fine0) k = FINE;
      tier[i] = k;
      n[k]++;
      drawn += TIERS[k] * (k === FINE ? 3 : 1);
      vis++;
    }
    let off = 0;
    const at = n.map((c, k) => {
      const o = off;
      ranges[k] = [o, c];
      off += c;
      return o;
    });
    for (let i = 0; i < N; i++) {
      if (tier[i] < 0) continue;
      const o = at[tier[i]]++ * 4,
        B = built[pick[i]],
        cn = cnts[i];
      vU[o] = i;
      vF[o + 1] = cn;
      vF[o + 2] = Math.max(1, Math.min(4, Math.sqrt(B.n / (cn * 0.92))));
      if (tier[i] === FINE) {
        const ar = AREA[i] * dist[i] * dist[i];
        vF[o + 1] = NSPR * 1.3;
        vF[o + 2] = 1 - 0.3 * Math.min(1, Math.max(0, ar / fine0 - 1) / 0.5);
      }
      vF[o + 3] = ps;
    }
    stats.vis = vis;
    stats.drawn = drawn;
    if (off) dev.queue.writeBuffer(bufV, 0, vb, 0, off * 16);
  };
  hooks.prepare = (e) => {
    if (!cacheP || cached > 2) return;
    cached++;
    const p = e.beginComputePass();
    p.setPipeline(cacheP);
    p.setBindGroup(0, ctx.engine.mainView.bg);
    p.setBindGroup(1, cacheG);
    p.dispatchWorkgroups(Math.ceil(N / 64));
    p.end();
  };
  return hooks;
}
