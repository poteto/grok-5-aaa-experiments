import { NS, NS0, NT } from './sprays.js';
import { K, NK } from './look.js';
import { TUFT, CLUSTER } from './tuft.js';
import { LARCHW } from './larch.js';

export const NV = 16,
  TW = 128,
  TH = 256,
  MIPS = 6,
  SPLIT = 2;
export const MESH = [
  [1, 3],
  [2, 6],
];
export const REF = [
  [0.3, 0.2, 0.042],
  [0.0525, 0.079, 0.042],
  [0.15, 0.14, 0.13],
];
export const RANGE = [
  [1.6, 1.0],
  [0.5, 0.25],
  [1.0, 0.6],
];
const v3 = (a) => `vec3f(${a.map((v) => v.toFixed(4)).join(',')})`;
const rng = (i, c = 'kind') =>
  `select(select(${RANGE[1][i].toFixed(3)}, ${RANGE[2][i].toFixed(3)}, ${c} > 1.5), ${RANGE[0][i].toFixed(3)}, ${c} < 0.5)`;

export const COMMON = /*wgsl*/ `
struct FU { k: array<vec4f, ${NK}> };
struct FT { p: vec4f, r: vec4f, ln: vec4f, col: vec4f, nb: vec4f, nb2: vec4f, st: vec4f, cp: vec4f, gr: vec4f };
struct FE { c: vec4f, a: vec4f, l: vec4u };
struct FC { amb: vec4f, lo: vec4f, dir: vec4f, s0: vec4f, s1: vec4f, s2: vec4f };
@group(1) @binding(0) var<storage, read> ft: array<FT>;
@group(1) @binding(1) var<storage, read> fe: array<FE>;

fn fshape(T: FT, v: vec3f) -> f32 {
  if (T.nb2.z <= 0.0) { return 1.0; }
  let sh = vec2f(floor(T.nb2.z) / 255.0 - 0.5, fract(T.nb2.z) - 0.5);
  let ph = T.nb2.z * 0.37 + T.p.x * 0.71;
  let sx = clamp(v.z * 10.0, -1.0, 1.0);
  let u = saturate((v.y - T.ln.z) / max(T.ln.w - T.ln.z, 0.2));
  let d = (sh.x * 0.9 * (0.45 - u) + sh.y * 0.4 * sx + 0.06 * sin(u * 8.0 + ph + 1.4 * sx)) * (1.0 - smoothstep(0.45, 0.95, u));
  return clamp(1.0 + d, 0.75, mix(1.25, 1.0, smoothstep(0.35, 0.7, u)));
}
fn frot(T: FT, v: vec2f) -> vec2f { let z = v.y * T.nb.w; return vec2f(T.r.x * v.x - T.r.y * z, T.r.y * v.x + T.r.x * z); }
fn fx(T: FT, v: vec3f, k: f32) -> vec3f {
  let y = v.y * T.p.w; let o = frot(T, v.xz * k); let q = max(v.y, 0.0);
  return vec3f(o.x + T.ln.x * y * (0.6 + 0.4 * q), y, o.y + T.ln.y * y * (0.6 + 0.4 * q));
}
`;

export const CACHE =
  COMMON +
  /*wgsl*/ `
@group(1) @binding(3) var<storage, read_write> fc: array<FC>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= arrayLength(&ft)) { return; }
  let T = ft[i]; let H = T.p.w; let L = frame.sunDir.xyz;
  let cp = T.p.xyz + vec3f(0.0, H * 0.8, 0.0);
  let Fd = field(cp); let m = fieldM(Fd);
  var F: FC;
  F.amb = vec4f(m, sunAtt(cp));
  F.lo = vec4f(clamp(ambientAvg(T.p.xyz + vec3f(0.0, max(H * T.ln.z, 1.5), 0.0)) / max(m, vec3f(1e-4)), vec3f(0.2), vec3f(2.0)), T.nb2.x);
  F.dir = vec4f(vec3f(Fd.g.y, Fd.g.z, Fd.g.w) / max(Fd.g.x, 1e-4), 0.0);
  let c2 = smUV(frame.sm1, cp);
  let inmap = max(abs(c2.x - 0.5), abs(c2.y - 0.5)) < 0.49;
  let lh = normalize(L.xz + vec2f(1e-4)); let pp = vec2f(-lh.y, lh.x);
  let Rr = T.r.z;
  var acc: array<f32, 12>; var open = 0.0;
  for (var b = 0; b < 4; b++) {
    let u = f32(b) / 3.0; let hh = mix(min(T.ln.z, 0.6) * 0.8, 0.95, u) * H;
    let base = T.p.xyz + vec3f(T.ln.x * hh, hh, T.ln.y * hh);
    let tv = terrainSunVis(base + vec3f(0.0, 0.5, 0.0));
    if (b > 0) { open = max(open, tv); }
    let rr = Rr * mix(1.0, 0.4, u);
    let nbv = mix(mix(T.nb.x, T.nb.y, saturate(u * 2.0)), T.nb.z, saturate(u * 2.0 - 1.0));
    for (var s = 0; s < 3; s++) {
      let off = pp * (f32(s) - 1.0) * rr * 0.85;
      var o = 1.0;
      if (inmap) {
        let ex = clamp(Rr * 1.25 / max(length(L.xz), 0.3), 0.5, (H - hh) / max(L.y, 0.1) + 0.6);
        let q = base + vec3f(off.x, 0.0, off.y) + L * ex;
        o = 0.0;
        for (var k = 0; k < 4; k++) { let d = rot2(k, f32(b + s), 4.0); o += objShadow1(q + vec3f(pp.x * d.x, d.y, pp.y * d.x) * (0.5 + Rr * 0.3)); }
        o = min(o * 0.25, 0.15 + 0.85 * nbv);
      } else { o = nbv; }
      acc[b * 3 + s] = tv * select(0.14 + 0.86 * o, 0.16 + 0.84 * sqrt(o), T.col.w < 0.5);
    }
  }
  F.s0 = vec4f(acc[0], acc[1], acc[2], acc[3]); F.s1 = vec4f(acc[4], acc[5], acc[6], acc[7]); F.s2 = vec4f(acc[8], acc[9], acc[10], acc[11]);
  F.dir.w = open;
  fc[i] = F;
}`;

const REF3 = `select(select(${v3(REF[1])}, ${v3(REF[2])}, kind > 1.5), ${v3(REF[0])}, kind < 0.5)`;

export const BAKE = (body) =>
  COMMON +
  body +
  TUFT +
  CLUSTER +
  LARCHW +
  /*wgsl*/ `
struct FB { v: vec4f, f: vec4f, g: vec4f, h: vec4f };
@group(1) @binding(2) var<storage, read> fb: array<FB>;
@group(1) @binding(4) var<uniform> fu: FU;
struct BO { @builtin(position) pos: vec4f, @location(0) d: vec4f, @location(1) a: vec4f, @location(2) q: vec4f, @location(3) @interpolate(flat) m: vec4f, @location(4) w: vec4f };
struct BT { @location(0) d: vec4f, @location(1) a: vec4f };
fn fh(x: f32) -> f32 { return fract(sin(x * 12.9898) * 4375.5453); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BO {
  let B = fb[ii]; let cn = vi % 3u; let e = vi / ${3 * SPLIT}u; let sub = (vi / 3u) % ${SPLIT}u;
  let E = fe[u32(B.v.z) * ${NS}u + e];
  var O: BO; O.pos = vec4f(2.0, 2.0, 2.0, 0.5); O.d = vec4f(0.0); O.a = vec4f(0.0); O.q = vec4f(0.0); O.m = vec4f(0.0); O.w = vec4f(0.0);
  let kind = B.v.w; let ek = E.l.z >> 24u; let larch = kind < 0.5; let snag = kind > 1.5;
  if (E.c.w <= 0.0 || (ek != 0u && sub > 0u)) { return O; }
  let cn0 = B.g.z; let tot = max(B.h.y, 100.0); let s = clamp(sqrt(tot / (cn0 * 0.92)), 1.0, 3.0 * sqrt(tot / ${NS0}.0));
  let s0 = s / sqrt(max(tot / ${NS0}.0, 1.0));
  let nr = saturate(${K('near')}) * smoothstep(50.0, 120.0, B.g.w);
  let bd = ${K('bdist')} * smoothstep(40.0, 90.0, B.g.w);
  let airy = B.h.z; let mine = 1.0 - airy;
  let arch = select(0.0, 1.0, B.h.w > 0.5); let stemS = select(0.0, 1.0, B.h.w < -0.5);
  let lopen = select(${K('lopen')}, (B.h.w - 1.0) * ${K('larcho')}, arch > 0.5);
  let grow = select(saturate(1.0 - (f32(e) - cn0 * 0.85) / (cn0 * 0.15)), 1.0, e < ${NT}u);
  if (grow <= 0.0) { return O; }
  let trunk = e < ${NT}u && ek != 0u;
  let lt = unpack4x8unorm(E.l.x); let lx = unpack4x8unorm(E.l.w);
  let own = min(0.45 * nr + 0.25 * bd, 0.9);
  let tau = mix(lt.x, lx.x, own) * 4.0; let ao = mix(lt.y, lx.y, own); var tone = lt.z; let msc = lt.w;
  if (ek == 0u) { tone = saturate(tone + (lx.z - 0.5) * 0.3 * ${K('limb')} * (0.4 + 0.6 * nr)); }
  let nm = unpack4x8unorm(E.l.y); let ex = nm.w * 2.0 - 1.0;
  let fq4 = unpack4x8unorm(E.l.z); let fq = fq4.xy * 3.0 - 1.5;
  let fe_ = f32(e);
  let eh = vec2f(cos(B.v.x), sin(B.v.x)); let rt = vec2f(eh.y, -eh.x);
  let ce = cos(B.v.y); let se = sin(B.v.y);
  let V = vec3f(eh.x * ce, se, eh.y * ce); let up = vec3f(-eh.x * se, ce, -eh.y * se);
  let L = vec3f(length(frame.sunDir.xz), frame.sunDir.y, 0.0);
  let base = B.g.x; let top = B.g.y; let seed = B.f.w;
  let b0 = min(base, 0.6) * 0.8;
  let u = saturate((E.c.y - b0) / max(0.95 - b0, 0.2));
  var C = E.c.xyz; var A = E.a.xyz; var w = E.c.w; var grad = 1.0;
  if (ek == 0u) {
    let sa = mix(1.0, s, 0.85);
    C -= A * (sa - 1.0) * 0.6; A *= sa * grow; w *= s * s / sa * grow;
    let sb = ${K('split')} * (1.0 - 0.5 * nr) * (1.0 - 0.4 * arch);
    let r1 = fh(fe_ * 0.9173 + f32(sub) * 7.13); let r2 = fract(r1 * 91.7); let r3 = fract(r2 * 37.3);
    let sd = normalize(cross(A, vec3f(0.0, 1.0, 0.1))); let sg2 = f32(sub) * 2.0 - 1.0;
    tone = saturate(tone + (r3 - 0.5) * 0.2 * sb);
    let a0 = A; let la = length(a0);
    C += (a0 * sg2 * 0.35 + sd * w * sg2 * (0.5 + 0.6 * r1) + vec3f(0.0, w * (r2 - 0.5), 0.0)) * sb;
    A = (a0 + (sd * sg2 * (0.15 + 0.3 * r1) + vec3f(0.0, (r2 - 0.5) * 0.4, 0.0)) * la * sb) * mix(1.0, 0.9, sb);
    w *= mix(select(0.0, 1.0, sub == 0u), 0.58, sb);
    w *= ${K('full')} * select(1.0, ${K('lfill')}, larch);
    if (lx.w > 0.5) { w *= 1.0 - select(0.5, 0.8, larch) * nr; if (w < 1e-4) { return O; } }
    else { w *= 1.0 + select(0.04, 0.03, larch) * nr; }
    if (!larch && !snag) {
      let uc = saturate((E.c.y - base) / max(top - base, 0.2));
      let gp = ${K('cgap')} * mine * (1.0 - stemS) * nr * (0.5 + fh(seed * 9.1));
      let lost = step(fract(lx.z * 7.77), 0.13 * gp * (1.0 - smoothstep(0.3, 0.7, uc)));
      if (lost > 0.5 && lx.w < 0.5) { return O; }
    }
    let lenPx = 2.0 * length(A) * B.g.w;
    let fk = saturate(select(${K('ctuft')}, ${K('tuft')}, larch) * smoothstep(4.0, 8.0, lenPx));
    w *= 1.0 + select(0.45, 0.6, larch) * fk; A *= 1.0 + 0.1 * fk;
    O.q = vec4f(select(0.0, 1.0, cn == 2u), select(select(-1.0, 1.0, cn == 1u), 0.0, cn == 2u), saturate((length(fq) - 0.35) / 0.6), 0.0);
    O.m = vec4f(clamp(round(lenPx / 4.0), 2.0, 6.0), fract(r1 * 7.31 + fe_ * 0.618) * 20.0, fk, select(1.0, 0.0, larch));
    grad = 1.0 + (0.6 + 0.4 * saturate((s0 - 1.2) / 1.5)) * ${K('tip')} * select(select(-0.22, -0.05, cn == 1u), 0.27, cn == 2u);
    if (larch && mine > 0.0 && x_leaf_on() && x_leaf_body()) {
      let uc = saturate((E.c.y - base) / max(top - base, 0.2));
      var xk = x_leaf_bkeep(fq / 0.9, uc, seed, fq4.z, 0.7, 0.9 * ${K('notch')} * (1.0 - 0.5 * arch), 1.1);
      xk = mix(select(xk, 1.0 + (xk - 1.0) * 0.7, xk > 1.0), 1.0, airy);
      if (xk < 0.05) { return O; }
      w *= xk; A *= 0.4 + 0.6 * xk;
    }
    if (larch) {
      let uc = saturate((E.c.y - base) / max(top - base, 0.2));
      let kp = ltKeep(fq / 0.9, uc, vec2f(seed * 91.0, seed * 37.0), r2, lopen * mine * smoothstep(45.0, 100.0, B.g.w));
      if (kp < 0.08) { return O; }
      w *= kp; A *= 0.5 + 0.5 * kp;
    }
  } else {
    let pxw = 2.0 * B.f.y / (${TH}.0 * max(B.h.x, 1.0));
    w = max(w * 0.8, pxw * select(0.3, 0.5, trunk)) * grow;
    let px0 = 1.0 / max(B.g.w, 25.0);
    if (snag) { w = max(w * 1.2, min(px0 * select(0.25, 0.5, trunk), pxw * 3.0)) * grow * ${K('snagw')}; }
    else if (trunk) { w = max(w, min(px0 * 0.45, pxw * 2.4) * grow * saturate(${K('bark')}) * (1.0 - smoothstep(0.3, 0.6, E.c.y))); }
    if (!snag && lopen + airy + stemS > 0.0) {
      let px1 = 1.0 / max(B.g.w, 30.0); let kk = max(select(nr * max(saturate(${K('cgap')}), stemS), saturate(lopen + 0.5 * arch), larch), airy * select(nr, 1.0, larch));
      w = max(w, min(px1 * select(0.3, 0.7, trunk), pxw * select(1.0, 2.4, trunk)) * grow * kk);
    }
    O.q = vec4f(select(-0.8, 1.0, cn == 2u), select(select(-1.0, 1.0, cn == 1u), 0.0, cn == 2u), 0.0, 0.0);
    O.m = vec4f(length(A) * 60.0, fe_ * 0.37, saturate((w * B.g.w - 1.0) / 1.5), 2.0);
  }
  let side = normalize(cross(A, V) + vec3f(1e-6, 0.0, 0.0));
  let sgn = select(-1.0, 1.0, cn == 1u);
  var P: vec3f;
  if (trunk) { P = select(C - A * 1.6 + side * sgn * w * 2.0, C + A * 2.0, cn == 2u); }
  else { P = select(C - A * 0.9 + side * sgn * w, C + A * 1.1, cn == 2u); }
  let Q = P - vec3f(0.0, B.f.z, 0.0);
  if (ek == 0u) {
    let cs = max(0.028, 5.0 / max(B.g.w, 20.0));
    O.w = vec4f(P / cs * select(vec3f(0.8, 1.5, 0.8), vec3f(1.3, 0.75, 1.3), larch), saturate(select(${K('cclus')}, ${K('clus')}, larch) * smoothstep(50.0, 110.0, B.g.w)));
  }
  let lift = select(0.0, 0.05 * saturate(max(lopen + 0.5 * arch, airy)) * (1.0 - smoothstep(0.4, 0.8, E.c.y)), larch && ek != 0u)
    + select(0.0, 0.04 * ${K('lstem')} * smoothstep(40.0, 90.0, B.g.w) * (1.0 - smoothstep(0.35, 0.7, E.c.y)), trunk && arch > 0.5)
    + select(0.0, 0.03 * saturate(${K('bark')}) * (1.0 - smoothstep(base, base + 0.2, E.c.y)), trunk && !snag);
  O.pos = vec4f(dot(Q.xz, rt) / B.f.x, dot(Q, up) / B.f.y, clamp(0.5 - (dot(Q, V) + lift) * 0.8, 0.0, 1.0), 1.0);

  let N = normalize(nm.xyz * 2.0 - 1.0 + vec3f(0.0, 1e-4, 0.0));
  let cs = dot(V, -L);
  let refc = ${REF3};
  var D: vec3f; var Am: vec3f; var form2 = 0.5;
  if (ek != 0u) {
    let grey = snag || ek == 3u; let bk0 = ${K('bark')};
    var alb = select(select(vec3f(0.055, 0.05, 0.046), vec3f(0.065, 0.055, 0.048), larch) * (1.0 + 0.3 * bk0), vec3f(0.17, 0.165, 0.16), grey) * (0.8 + 0.4 * tone);
    if (grey && !snag) { alb = mix(refc, vec3f(lum(refc)), 0.6) * 1.3 * (0.8 + 0.4 * tone); }
    let fac = 0.25 + 0.35 * saturate(dot(V, L) * 0.5 + 0.5) + 0.15 * saturate(V.y);
    D = frame.sunE.rgb * alb * fac * exp(-tau * select(1.4, 0.8, grey)) * select(0.8, 1.0, trunk);
    Am = alb * (0.5 + 0.7 * ao);
    let ks0 = clamp(dot(vec2f(1.0, 0.0), rt) * 4.0 + 0.3, -1.0, 1.0);
    let sx0 = select(sgn * sign(dot(side.xz, rt)), 0.3, cn == 2u);
    form2 = select(0.5, saturate(0.55 + 0.25 * sx0 * ks0), grey);
  } else {
    let tn = tone - 0.5;
    var alb = refc * (1.0 + select(0.8, 0.7, larch) * tn);
    if (larch) { let hk = (ex * 0.7 + (fq4.z - 0.5) * 0.6) * ${K('lhue')}; alb *= vec3f(1.0 + 0.04 * tn, 1.0 - 0.03 * tn, 1.0) * vec3f(1.0 + 0.08 * hk, 1.0 - 0.07 * hk, 1.0); }
    else {
      alb *= 0.5 + 0.6 * ao; alb = mix(alb, vec3f(lum(alb)), 0.12 * tone);
      let ag = clamp(ex * 0.8 + (length(fq) - 0.6) * 0.8 + select(-0.3, 0.6, cn == 2u), -1.0, 1.0) * ${K('age')};
      alb *= vec3f(1.0 + 0.14 * ag, 1.0 + 0.05 * ag, 1.0 - 0.1 * ag);
    }
    let k = select(2.2, 1.6, larch);
    var t1 = exp(-max(tau - 0.15 - tn * 0.6, 0.0) * k);
    let t2 = exp(-tau * k * 0.3);
    let lh = vec2f(1.0, 0.0); let acr = lh - eh * dot(lh, eh) * 0.6;
    let fdir = normalize(acr + lh * 0.15 + vec2f(1e-4));
    let bo = ex * ${K('bough')} * (1.0 + 0.5 * bd) * select(1.0, 1.0 + 0.6 * ${K('ldeep')}, larch);
    let fl = dot(fq, fdir) + tn + (u - 0.5) * 0.3 + bo * 0.5;
    let flank = select(smoothstep(-0.3, 0.8, fl), smoothstep(-0.5, 0.6, fl), larch);
    let ld = select(0.0, ${K('ldeep')}, larch);
    let side2 = mix(select(0.35, 0.28 - 0.1 * ld, larch), select(1.3, 1.2 + 0.15 * ld, larch), flank);
    t1 = mix(flank * (0.55 + 0.85 * tone), t1 * mix(0.5, 1.45, tone), min(1.0, ${K('trace')} + 0.15 * ld + 0.2 * nr + 0.15 * bd));
    let bk = max(1.0 + 0.6 * bo, 0.3);
    let form = clamp(0.75 + 0.6 * dot(N, L), 0.3, 1.4);
    let refl = select((0.26 + 0.14 * saturate(0.5 - 0.6 * cs) + 0.08 * saturate(cs + 0.3)) * 1.15, (0.36 + 0.22 * saturate(0.5 - 0.6 * cs)) * 1.65, larch);
    let fw = (0.05 + 0.6 * pow(saturate(cs * 0.5 + 0.5), 5.0) + 0.5 * pow(saturate(cs), 10.0)) * ${K('glow')};
    let alb2 = alb * alb / max(lum(alb), 1e-3);
    let ms = select(alb * 0.1, mix(alb2, alb, 0.8) * vec3f(1.0, 1.0, 1.3) * 0.128, larch);
    let lit = select(alb, alb * mix(vec3f(1.0, 1.02, 1.5), mix(vec3f(1.0), vec3f(lum(alb)) / max(alb, vec3f(1e-3)), 0.08), flank), larch);
    D = frame.sunE.rgb * (lit * refl * form * t1 * side2 * bk * 1.1 + alb2 * fw * (0.3 + 1.2 * ao * ao) * mix(t1, t2, 0.3) * select(0.12, 0.7, larch) + ms * mix(t2, msc, ${K('scat')}) * mix(0.6, 1.1, flank));
    let gl = step(0.93, fract(fq4.z * 13.7 + f32(sub) * 0.41)) * saturate(t1) * ${K('glint')};
    D += frame.sunE.rgb * gl * select(vec3f(0.012, 0.013, 0.011), vec3f(0.05, 0.04, 0.025), larch);
    if (larch) { let kk = 0.306 * (1.0 + 0.5 * ld) * lum(frame.sunE.rgb); D = D / (1.0 + lum(D) / kk) * (1.3 - 0.08 * ld); }
    let upk = clamp(1.0 + 0.6 * (N.y - 0.55), 0.6, 1.5);
    var amb: vec3f;
    if (larch) { amb = mix(vec3f(upk), alb * vec3f(0.98, 1.03, 1.3) / max(lum(alb), 1e-3), 0.75) * alb * (0.5 + 1.5 * ao) * 0.9; }
    else { amb = upk * alb * (0.25 + 2.2 * ao) * 0.5; }
    Am = amb * mix(0.6, 1.15, flank) * mix(1.0, bk, 0.7 + 0.3 * min(ld, 1.0));
    let ks = clamp(dot(lh, rt) * 4.0 + 0.3, -1.0, 1.0);
    let rad = length(fq);
    let acr2 = clamp(dot(fq, rt) * ks * 1.5, -1.2, 1.2);
    let tru = dot(fq, lh) - 0.45 * dot(eh, lh);
    let face = mix(tru * 1.3, acr2, ${K('tside')});
    let relf = E.a.w * 1.3 + (lx.y - 0.5) * 0.4;
    let uc2 = saturate((E.c.y - base) / max(top - base, 0.2));
    let tv = face + select(${K('trel')}, ${K('lrel')}, larch) * (1.0 + 0.5 * bd) * relf + 0.25 * bd * ex + ${K('tvert')} * (uc2 - 0.55) + ${K('tinner')} * (saturate(rad * 1.1) - 0.75);
    form2 = saturate(0.5 + tv / 3.0);
  }
  O.d = vec4f(sqrt(saturate(D * grad / ${rng(0)})), 1.0);
  O.a = vec4f(sqrt(saturate(Am * grad / ${rng(1)})), form2);
  return O;
}
@fragment fn fs(i: BO) -> BT {
  var k = vec3f(1.0);
  let fk = i.m.z;
  if (fk > 0.01) {
    if (i.m.w > 1.5) {
      let x = i.q.y / max((1.0 - i.q.x) / 1.8, 0.1);
      k = vec3f(mix(1.0, barkPlates(i.q.x * i.m.x, x, i.m.y) * 1.25, fk));
    } else {
      let t = i.q.x; let x = clamp(i.q.y / max(1.0 - t, 0.08), -1.0, 1.0);
      var r: vec3f;
      if (i.m.w < 0.5) { r = tuftLarch(t, x, i.m.x, i.m.y); } else { r = tuftFir(t, x, i.m.x, i.m.y); }
      if (r.x < 0.5 && fk > 0.35 + 0.5 * r.z) { discard; }
      k = vec3f(mix(1.0, r.y, fk));
      if (i.m.w < 0.5) { let g = (r.z - 0.5) * fk; k *= vec3f(1.0 + 0.12 * g, 1.0 - 0.1 * g, 1.0); }
    }
  }
  if (i.w.w > 0.01) {
    let c = tfc(i.w.xyz); let ck = i.w.w;
    if (c.y < (0.08 + 0.28 * i.q.z) * ck) { discard; }
    let lit = (0.62 + 0.8 * c.x) * (0.8 + 0.4 * c.y) * (1.0 + 0.5 * c.z);
    k *= mix(1.0, clamp(lit, 0.4, 1.8) * 1.12, ck);
    if (i.m.w < 0.5) { let g = (fract(c.x * 5.3) - 0.5) * ck; k *= vec3f(1.0 + 0.14 * g, 1.0 - 0.12 * g, 1.0); }
    else { let g = (fract(c.x * 5.3) - 0.5) * ck; k *= vec3f(1.0 + 0.16 * g, 1.0 + 0.04 * g, 1.0 - 0.12 * g); }
  }
  let kk = sqrt(max(k, vec3f(0.2)));
  return BT(vec4f(min(i.d.rgb * kk, vec3f(1.0)), 1.0), vec4f(min(i.a.rgb * mix(vec3f(1.0), kk, 0.7), vec3f(1.0)), i.a.a));
}`;

export const HALF = (first) => /*wgsl*/ `
@group(0) @binding(0) var s0: texture_2d<f32>;
@group(0) @binding(1) var s1: texture_2d<f32>;
struct BT { @location(0) d: vec4f, @location(1) a: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> BT {
  let q = vec2i(p.xy) * 2; var d = vec4f(0.0); var a = vec4f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = q + vec2i(k & 1, k >> 1); let x = textureLoad(s0, o, 0); let y = textureLoad(s1, o, 0);
    d += x; a += ${first ? 'y * x.a' : 'y'};
  }
  return BT(d * 0.25, a * 0.25);
}`;

export const DRAW = (seam, body) =>
  COMMON +
  seam +
  body +
  /*wgsl*/ `
struct FL { f: vec4f, e0: vec4f, e1: vec4f, e2: vec4f };
@group(1) @binding(2) var<storage, read> fv: array<u32>;
@group(1) @binding(3) var<storage, read> fc: array<FC>;
@group(1) @binding(4) var<uniform> fu: FU;
@group(1) @binding(5) var<storage, read> fl: array<FL>;
@group(1) @binding(6) var<storage, read> fmap: array<u32>;
@group(1) @binding(7) var tA: texture_2d<f32>;
@group(1) @binding(8) var tB: texture_2d<f32>;
struct VO {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec4f,
  @location(1) d: vec4f,
  @location(2) a: vec4f,
  @location(3) g: vec4f,
  @location(4) mv: vec4f,
  @location(5) @interpolate(flat) k: vec4f,
  @location(6) @interpolate(flat) id: vec4f,
  @location(7) l0: vec4f,
  @location(8) @interpolate(flat) l1: vec4f,
  @location(9) @interpolate(flat) l2: vec4f,
  @location(10) @interpolate(flat) tv: vec4f, // this larch's own tint, saturation
  @location(11) @interpolate(flat) cp: vec4f,
  @location(12) cpv: vec4f,
};
${LARCHW}
fn fsh(F: FC, u: f32, s: f32) -> f32 {
  var b = array<vec3f, 4>(F.s0.xyz, vec3f(F.s0.w, F.s1.xy), vec3f(F.s1.zw, F.s2.x), F.s2.yzw);
  let x = clamp(u, 0.0, 0.999) * 3.0; let i = u32(x);
  let r = mix(b[i], b[i + 1u], x - f32(i));
  let q = clamp(s, -1.0, 1.0);
  return mix(r.y, select(r.x, r.z, q > 0.0), abs(q));
}
fn fext(B: FL, r: u32) -> f32 { let e = select(select(B.e2, B.e1, r < 8u), B.e0, r < 4u); return e[r & 3u]; }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let ti = fv[ii]; let T = ft[ti]; let F = fc[ti]; let m = u32(T.r.w); let B = fl[m];
  let mesh = vi >> 8u; let row = (vi >> 4u) & 15u; let colm = f32(vi & 15u);
  var sx: f32; var v: f32; var side: f32;
  if (mesh == 0u) {
    let lo = max(max(B.e0.x, B.e0.y), max(B.e0.z, B.e0.w)); let md = max(max(B.e0.w, B.e1.x), max(B.e1.y, B.e1.z)); let hi = max(max(B.e1.z, B.e1.w), B.e2.x);
    let e = select(select(select(hi, max(md, hi), row == 2u), max(lo, md), row == 1u), lo, row == 0u);
    side = colm * 2.0 - 1.0; sx = side * e; v = select(f32(row) * 3.0, 8.0, row == 3u) / 8.0;
  } else {
    let r = min(u32(round(f32(row) * 8.0 / 6.0)), 8u);
    let e = max(fext(B, r), max(fext(B, max(r, 1u) - 1u), fext(B, min(r + 1u, 8u))));
    side = colm - 1.0; sx = side * e; v = f32(r) / 8.0;
  }
  let H = T.p.w; let sc0 = length(T.r.xy); let kind = T.col.w; let larch = kind < 0.5; let snag = kind > 1.5;
  let sc = sc0 * select(select(${K('wc')}, ${K('wl')}, larch) * (1.0 + ${K('wseam')} * saturate(T.nb2.y)), 1.0, snag);
  let ctr = T.p.xyz + vec3f(0.0, B.f.z * H, 0.0);
  let toE = frame.camPos.xyz - ctr; let dist = max(length(toE), 0.5); let V = toE / dist;
  let eh = normalize(toE.xz + vec2f(1e-4, 0.0)); let rt = vec2f(eh.y, -eh.x);
  let el = clamp(asin(clamp(V.y, -1.0, 1.0)), -0.4, 0.8);
  let up = vec3f(-eh.x * sin(el), cos(el), -eh.y * sin(el));
  let yN = B.f.z + (v * 2.0 - 1.0) * B.f.y;
  let b0 = min(T.ln.z, 0.6) * 0.8;
  let u = saturate((yN - b0) / max(0.95 - b0, 0.2));
  let inC = smoothstep(T.ln.z - 0.12, T.ln.z + 0.05, yN);
  let sh2 = vec2f(floor(T.nb2.z) / 255.0 - 0.5, fract(T.nb2.z) - 0.5);
  let ph = T.nb2.z * 0.37 + T.p.x * 0.71 + side * 2.0;
  let shape = select(1.0, clamp(1.0 + (sh2.x * 0.8 * (0.45 - u) + sh2.y * 0.35 * side + 0.07 * sin(u * 8.0 + ph)) * (1.0 - smoothstep(0.55, 0.97, u)) * inC * 1.3, 0.7, 1.35), !snag);
  let ch = select(${K('char')}, 0.0, snag) * inC * (1.0 - 0.2 * B.e2.y);
  let c1 = ltH(T.p.xz, 11.0); let c2 = ltH(T.p.xz, 12.0); let c3 = ltH(T.p.xz, 13.0);
  let bu = (u - (0.15 + 0.5 * c2)) / 0.13; let bite = exp(-bu * bu) * step(0.0, side * (c1 - 0.5)) * step(0.35, c3);
  let c4 = ltH(T.p.xz, 14.0); let c5 = ltH(T.p.xz, 15.0);
  let su = (u - (0.2 + 0.5 * select(c4, c5, side > 0.0))) / 0.16;
  let bulge = (c1 - 0.5) * side * 0.6 * sin(u * 3.1416) + (fract(c4 * 7.3 + side * 0.37) - 0.5) * 0.6 * exp(-su * su) * step(0.5, abs(side));
  let flr = 1.0 + select(${K('flare')} * select(1.0, 0.6, larch) * (0.6 + 0.6 * T.cp.w), 0.0, snag) * (1.0 - smoothstep(0.25, 0.85, u)) * inC;
  let shape2 = shape * flr * clamp(1.0 + ch * (bulge - 0.45 * bite * (0.5 + c3)), 0.55, 1.35);
  let bend = ch * (c3 - 0.5) * 0.07 * H * sin(u * 3.1416) + select(0.0, 0.025 * H * sin(yN * 7.0 + c3 * 20.0) * saturate(yN * 3.0), snag);
  let across = sx * B.f.x * sc;
  let yq = max(yN, 0.0);
  let o2 = rt * (across * shape2 + bend) + T.ln.xy * yN * H * (0.6 + 0.4 * yq);
  let P = ctr + up * ((v * 2.0 - 1.0) * B.f.y * H) + vec3f(o2.x, 0.0, o2.y);
  let Rr = max(T.r.z, 0.3);
  let env = Rr * mix(1.1, 0.3, u);

  var O: VO;
  O.pos = frame.viewProj * vec4f(P, 1.0);
  let front = env * (0.25 + 0.4 * (1.0 - abs(side))) * inC;
  let zd = frame.viewProj * vec4f(P + V * min(front, dist * 0.5), 1.0); O.pos.z = zd.z / max(zd.w, 1e-3) * O.pos.w;

  let c = T.r.xy / sc0; let lv = vec2f(c.x * eh.x + c.y * eh.y, (-c.y * eh.x + c.x * eh.y) * T.nb.w);
  let fa = fract(atan2(lv.y, lv.x) / 6.2831853 + 1.0) * ${NV}.0; let v0 = u32(fa) % ${NV}u;
  let pxPerM = frame.res.y * 0.5 * length(vec3f(frame.viewProj[0][1], frame.viewProj[1][1], frame.viewProj[2][1])) / dist;
  let far0 = select(0.0, smoothstep(600.0, 1400.0, dist) * saturate(${K('lrec')}), larch);
  let ta = fmap[m * ${NV}u + v0]; let tb = fmap[m * ${NV}u + (v0 + 1u) % ${NV}u];
  let bw = mix(0.06, 0.3, fu.k[${NK - 1}].w);
  let bl = select(smoothstep(0.5 - bw, 0.5 + bw, fract(fa)), 0.0, ta == tb);
  let hiA = f32(ta >> 16u); let hiB = f32(tb >> 16u); let hi = min(hiA, hiB);
  let lod = clamp(log2(${TH}.0 / max(2.0 * B.f.y * H * pxPerM, 1.0)) + ${K('lod')} + 0.8 * far0, -hi, ${MIPS - 2}.0);
  O.k = vec4f(f32(ta), f32(tb), bl, lod);

  let L = frame.sunDir.xyz; let lh = normalize(L.xz + vec2f(1e-4)); let pp = vec2f(-lh.y, lh.x);
  let rel = rt * clamp(across, -env, env);
  let sh0 = fsh(F, u, dot(rel, pp) / max(Rr * mix(1.0, 0.4, u) * 0.85, 0.3));
  let sh1 = saturate(mix(1.0, sh0, ${K('shk')})) * F.amb.w;
  let son = select(${K('son')}, 0.0, snag);
  let closed = T.cp.w; let openS = F.dir.w * F.amb.w;
  let go = vec2f(floor(T.gr.w / 4096.0), T.gr.w - floor(T.gr.w / 4096.0) * 4096.0) / 2000.0 - 1.0;
  let gks = clamp(dot(lh, rt) * 4.0 + 0.3, -1.0, 1.0);
  let gt = clamp(dot(go, rt) * gks * 1.1 + dot(go, lh) * 0.4, -1.0, 1.0);
  let ln = clamp(${K('sline')} * closed + T.cp.x * ${K('slinev')} * closed - 0.15 * T.cp.y + (0.35 * T.gr.z - 0.2 * gt) * (0.75 * ${K('grp')}) * ${K('gseam')} * closed, 0.0, 0.85);
  let smix = saturate(select(${K('smix')}, ${K('lsmix')}, larch) * son) * (0.35 + 0.65 * closed);
  let meanS = saturate(mix(1.0, (F.s0.y + F.s1.x + F.s1.w + F.s2.z + F.s0.x + F.s2.w) / 6.0, ${K('shk')})) * F.amb.w;
  let und = select(${K('sunder')}, ${K('lunder')}, larch);
  let share = mix(und, 1.0, saturate((0.95 - max(ln, b0)) / max(0.95 - b0, 0.2)));
  let tot = mix(meanS, max(meanS, openS * 0.6), ${K('slift')});
  let sh = mix(sh1, min(tot / share, max(openS, meanS) * 1.3) * ${K('sgain')}, smix);
  let ex2 = T.cp.y - 0.35 * closed;
  let sgk = son * select(1.0, ${K('lstand')}, larch);
  let gk = (0.75 * ${K('grp')}) * son * (0.5 + 0.5 * closed);
  let gseam = T.gr.z * gk * ${K('gseam')};
  let gg = clamp(exp2(gk * (0.7 * gt + select(0.55, 0.2, larch) * T.gr.y + 0.35 * ${K('gseam')} + select(0.13, 0.0, larch)) - 0.9 * gseam), 0.35, 2.2);
  let sg = clamp((1.0 + ${K('sexpo')} * ex2 * sgk) * (1.0 + ${K('smacro')} * T.cp.z * sgk), 0.45, 1.5) * select(gg, 1.0, kind > 0.5 && !snag);
  O.cp = vec4f(ln, openS, sg, smix);
  let N = normalize(vec3f(rel.x + eh.x * env * 0.7, env * 0.6, rel.y + eh.y * env * 0.7) + vec3f(0.0, 1e-3, 0.0));
  let am = F.amb.rgb * mix(F.lo.rgb, vec3f(1.0), u) * ${K('expo')};
  let amE = am * clamp(1.0 + dot(F.dir.xyz, N), 0.4, 2.2);
  let refc = ${REF3};
  var tint = T.col.rgb / refc;
  var lval = 1.0; if (larch) { lval = clamp(lum(T.col.rgb) / 0.22, 0.6, 1.5); tint /= lval; }
  if (larch) { tint *= vec3f(${K('lr')}, 1.0, ${K('lb')}); } else if (!snag) { tint *= vec3f(${K('cr')}, 1.0, ${K('cb')}); }
  let stand = select(0.6, 0.3, larch) + select(0.4, 0.7, larch) * saturate((1.0 - F.lo.w) * 2.0);
  let low = mix(mix(0.95, ${K('lowk')}, stand), 1.05, smoothstep(0.05, 0.85, u));
  let sw = T.nb2.y * ${K('seam')};
  let gain = select(select(${K('cg')}, ${K('wood')}, snag), 1.0, larch);
  let again = select(select(${K('ca')}, ${K('wood')}, snag), 1.0, larch);
  let dm = tint * sh * mix(1.0, low, inC) * gain * ${K('expo')};
  var sky = mix(amE, vec3f(lum(amE)), select(0.6, 0.75, larch));
  var amul = tint * sky * seamSky(larch, sw) * mix(F.lo.w, 1.0, smoothstep(0.2, 0.95, u)) * mix(0.7, 1.1, u) * again;
  if (snag) { amul = sky * mix(F.lo.w, 1.0, 0.4) * again; }

  let dim = (1.0 - smoothstep(0.1, 0.6, F.dir.w * F.amb.w)) * ${K('dimf')};
  let hv = fract(T.nb2.w * 7.13 + 0.31); let hc = fract(T.nb2.w * 13.7 + 0.57);
  let clump = 0.5 + 0.5 * sin(T.p.x * 0.09 + 1.7 * sin(T.p.z * 0.05)) * sin(T.p.z * 0.08 + T.p.x * 0.03);
  let vary = mix(1.0, (0.55 + 0.9 * hv) * (0.7 + 0.6 * clump) * mix(0.7, 1.25, saturate((F.lo.w - 0.3) / 0.6)) * mix(0.8, 1.15, saturate((H - 8.0) / 20.0)), ${K('dimv')});
  let farS = (1.0 - 0.6 * saturate(sw)) * mix(1.0, 1.0 - 0.7 * smoothstep(0.0, 1.0, T.st.y + (hc - 0.5) * 0.3), saturate(${K('dimfall')}));
  amul *= 1.0 + 0.5 * dim * vary * farS;
  let skyF = vec3f(lum(frame.sunE.rgb)) * mix(vec3f(0.92, 1.0, 1.1), mix(vec3f(0.84, 0.98, 1.22), vec3f(1.04, 1.02, 0.94), hc), saturate(${K('dimv')})) * ${K('dimk')} * 0.01 * select(1.0, 0.4, larch);
  let turn = 1.0 + 0.45 * ${K('dimc')} * dot(N, normalize(F.dir.xyz + vec3f(0.3, 0.5, 0.2)));
  let rise = mix(0.4 + 1.0 * u, 0.2 + 1.5 * u * u + 0.2 * u, saturate(${K('dimc')}));
  let g = skyF * T.col.rgb * dim * farS * rise * vary * turn * ${K('expo')} * mix(0.6, 1.0, inC);

  O.uv = vec4f(0.5 + 0.5 * sx * T.nb.w, 1.0 - v, sh, dim);
  O.cpv = vec4f(clamp(1.0 + 0.7 * ${K('sexpo')} * ex2 * sgk + 0.4 * ${K('smacro')} * T.cp.z * sgk, 0.45, 1.35) * select(mix(1.0, gg, 0.9), 1.0, kind > 0.5 && !snag), yN, closed * son, T.cp.y);
  O.d = vec4f(dm * ${rng(0)}, u);
  let q = (rt * across + eh * env * 0.6) / max(env * 0.9, 0.2);
  let pk = ${K('dimp')};
  let pocket = mix(1.0, 0.4 + 1.0 * smoothstep(0.15, 0.85, clump * 0.6 + hv * 0.4), saturate(pk));
  let g2 = g * pocket * mix(1.0, mix(0.5, 1.25, u), saturate(pk));
  amul *= mix(1.0, pocket, saturate(dim));
  let vf = T.st.x * ${K('vfill')} * (1.0 - saturate(sh1 * 3.0));
  let vk = mix(0.55, 1.35, smoothstep(0.0, 0.9, u)) * clamp(mix(1.0, turn, 0.6) * mix(1.0, vary, 0.4) * mix(1.0, pocket, 0.5 * saturate(pk)), 0.6, 1.3);
  O.g = vec4f(g2, vf * vk);
  O.a = vec4f(amul * ${rng(1)}, select(sw, 0.0, snag));
  O.mv = vec4f(motion(P, P), q / 0.9);
  let air = mix(1.0, 0.78 + 0.36 * ltH(T.p.xz, 8.0), saturate(${K('lair')}));
  O.id = vec4f(kind, T.nb2.w, select(select(${K('cov')}, ${K('snagc')}, snag), ${K('cov0')} * air, larch), select(${K('ccon')}, ${K('lcon')}, larch));
  let fl2 = u32(B.e2.w + 0.5);
  let freeS = saturate((F.lo.w - 0.5) * 2.5);
  let up2 = 0.12 + 0.16 * fract(T.nb2.w * 31.7);
  var bare = 0.0;
  if (!snag && (fl2 & 1u) == 0u && H > 12.0) {
    if ((fl2 & 4u) != 0u) { if (fract(T.nb2.w * 23.9) < 0.35) { bare = max(T.ln.z, 0.1 + up2 * ${K('bare')}); } }
    else if (fract(T.nb2.w * 17.3 + 0.11) < ${K('bares')} * (0.4 + 1.6 * max(freeS, T.gr.z))) { bare = T.ln.z + ${K('bare')} * up2; }
  }
  let cut = bare > T.ln.z + 0.01;
  O.uv.w = select(select(max(T.ln.z - 0.03, 0.0), 0.0, snag), -bare, cut);
  O.cpv.w = select(9.0, T.ln.w - 0.02, (fl2 & 2u) != 0u);
  let zoom = clamp(1.0 / max(length(vec3f(frame.viewProj[0][1], frame.viewProj[1][1], frame.viewProj[2][1])) * 0.42, 0.3), 0.3, 1.5);
  let rc = select(0.0, saturate(smoothstep(500.0, 1200.0, dist * mix(1.0, zoom, 0.35)) * ${K('lrec')}), larch);
  O.l0 = vec4f(P, rc);
  O.l1 = vec4f(T.col.rgb / lval, select(0.0, x_leaf_big(T.p.xyz, H), larch));
  O.l2 = vec4f(V, 0.85 + 0.3 * T.st.z);
  if (!larch) { O.l2 = vec4f(select(gg, 1.0, snag), gk * (0.45 * gt + 0.2 * T.gr.y - 0.3 * (T.gr.z - 0.3)) + select((ltH(T.p.xz, 16.0) - 0.5) * 0.4 * ${K('tvar')}, 0.0, snag), mix(1.0, 0.7 + 0.6 * ltH(T.p.xz, 17.0), ${K('tvar')}), 0.0); }
  O.tv = vec4f(0.0, 1.0, 1.0, 0.0);
  if (larch) {
    O.tv = ltTurn(T.p.xz, saturate(${K('lvar')}), mix(ltH(T.p.xz, 9.0), T.gr.x, saturate(${K('lgrp')})), T.gr.y * ${K('lgrp')}, ${K('lhi')}, ${K('llo')}, ${K('lbl')});
    let fd = smoothstep(450.0, 900.0, dist);
    O.tv.x *= 1.0 + ${K('lfarh')} * fd; O.tv.z *= 1.0 - 0.45 * fd; O.tv.y *= lval;
  }
  O.tv.w = max(0.011 * H, 0.5 / pxPerM) / max(B.f.x * sc, 0.1);
  return O;
}
fn tlod(t: f32, lod: f32) -> f32 { return max(lod + step(65535.5, t), 0.0); }
fn tuv(uv: vec2f, t: f32, lod: f32, dim: vec2f) -> vec2f {
  let hi = step(65535.5, t); let c = t - hi * 65536.0; let k = 1.0 + hi;
  let tile = vec2f(${TW}.0, ${TH}.0); let inset = 0.5 * exp2(ceil(tlod(t, lod))) / (tile * k);
  let cols = u32(dim.x) / ${TW}u; let ci = u32(c); let cell = vec2f(f32(ci % cols), f32(ci / cols));
  return (cell + clamp(uv, inset, 1.0 - inset) * k) * tile / dim;
}
@fragment fn fs(i: VO) -> GOut {
  let dim = vec2f(textureDimensions(tA)); let lod = i.k.w;
  let t = select(i.k.x, i.k.y, i.k.z > 0.5);
  let n0 = ign(i.pos.xy);
  let uv = tuv(i.uv.xy, t, lod, dim);
  let lt = tlod(t, lod); let la = tlod(i.k.x, lod); let lb = tlod(i.k.y, lod);
  var A = textureSampleLevel(tA, sLin, uv, lt);
  let blend = i.k.z > 0.001 && i.k.z < 0.999;
  var uvA = uv; var uvB = uv;
  if (blend) { uvA = tuv(i.uv.xy, i.k.x, lod, dim); uvB = tuv(i.uv.xy, i.k.y, lod, dim); A = mix(textureSampleLevel(tA, sLin, uvA, la), textureSampleLevel(tA, sLin, uvB, lb), i.k.z); }
  let rc = i.l0.w;
  let firm = select(${K('edge')} * (1.0 - 0.6 * saturate(lod / 3.0)) * (1.0 - rc), 0.0, i.id.x > 1.5);
  var a = mix(A.a, smoothstep(0.2, 0.7, A.a), firm) * i.id.z * (1.0 - 0.15 * rc) * (1.0 + select(${K('body')}, ${K('lbody')}, i.id.x < 0.5) * smoothstep(0.3, 0.7, A.a) * (1.0 - 0.7 * smoothstep(0.6, 1.0, i.d.w)));
  let fb = abs(i.uv.w); var wood = 0.0;
  if (i.cpv.y < fb + 0.06) {
    if (i.uv.w < 0.0) {
      let sxn = abs(i.uv.x - 0.5) * 2.0;
      wood = 1.0 - smoothstep(fb - 0.02, fb + 0.03, i.cpv.y + 0.08 * sxn + 0.025 * sin(i.uv.x * 37.0 + i.id.y * 50.0));
      a = mix(a, (1.0 - smoothstep(i.tv.w * 0.6, i.tv.w * 1.4, sxn)) * step(-0.02, i.cpv.y), wood);
    } else { wood = 1.0 - smoothstep(fb - 0.02, fb + 0.03, i.cpv.y); }
  }
  if (a <= fract(n0 + i.id.z * 7.31)) { discard; }
  var Bt = textureSampleLevel(tB, sLin, uv, lt);
  if (blend) { Bt = mix(textureSampleLevel(tB, sLin, uvA, la), textureSampleLevel(tB, sLin, uvB, lb), i.k.z); }
  let inv = 1.0 / max(A.a, 0.02);
  let kind = i.id.x; let larch = kind < 0.5;
  var d = min(A.rgb * inv, vec3f(1.0)); d *= d;
  var s = min(Bt.rgb * inv, vec3f(1.0)); s *= s;
  let tv = (saturate(Bt.a * inv) - 0.5) * 3.0;
  let W2 = textureSampleLevel(tA, sLin, uv, min(tlod(t, max(lod, 0.0) + 2.0), ${MIPS - 1}.0));
  let y0 = lum(d); let y1 = lum(W2.rgb / max(W2.a, 0.05)); let wide = y1 * y1;
  let nrn = (1.0 - smoothstep(1.1, 2.2, lod - ${K('lod')})) * ${K('ncrisp')};
  let ks = clamp(1.0 + select(select(${K('crisp')}, 0.0, kind > 1.5), ${K('lcrisp')} * (1.0 - rc), larch) * (1.0 + nrn) * (y0 - wide) / (wide + 0.01), 0.4, 2.4);
  d *= ks; s *= mix(1.0, ks, 0.6);
  let relief = clamp((y0 - wide) / (wide + 0.01), -1.0, 1.0);
  let fm = saturate(0.5 + 0.22 * tv + 0.5 * relief);
  let hd = ${K('thard')} * (1.0 - 0.3 * saturate(nrn)) * select(i.l2.z, 1.0, larch);
  let lit = smoothstep(-hd, hd, tv + ${K('tbias')} + select(i.l2.y, 0.0, larch));
  let tk = select(select(${K('turn')}, 0.0, kind > 1.5), ${K('lturn')}, larch);
  let con = mix(i.id.w, min(i.id.w, 0.9), rc);
  if (con != 1.0 && !larch) { let mid = select(0.08, 0.15, larch); let y = max(lum(d), 1e-4); d *= clamp(pow(y / mid, con - 1.0), 0.3, 3.0); }
  var D = seamSun(d * i.d.rgb, larch, i.a.w, lum(frame.sunE.rgb));
  var Am = s * i.a.rgb;
  if (larch && x_leaf_on() && x_leaf_body()) {
    let ex = clamp(relief * 1.6 + tv * 0.25, -1.0, 1.0);
    let o = x_leaf_bcrown(D, Am * i.l2.w, i.l1.rgb, i.l0.xyz, i.mv.zw, i.l2.xyz, i.d.w, ex, ex * 0.6, i.id.y, i.uv.z, i.l1.w, 1.0, 1.06);
    D = o.d; Am = o.a;
  }
  if (larch) {
    let y = max(lum(D), 1e-4);
    D *= clamp(pow(y / 0.15, con - 1.0), 0.5, 1.8) * ${K('lg')}; Am *= ${K('la')};
    let yd = lum(D) / 0.9; D *= inverseSqrt(1.0 + yd * yd);
    D *= i.tv.y; Am *= i.tv.y;
  }
  if (i.g.w > 0.0) {
    let vt = select(vec3f(0.95, 1.0, 1.08), vec3f(${K('vlr')}, ${K('vlg')}, ${K('vlb')}), larch);
    let form3 = mix(1.0, 0.35 + 0.8 * fm + 1.0 * fm * fm, saturate(${K('vform')}));
    let add = Am * 2.2 * ${K('vflat')} + i.l1.rgb * frame.sunE.rgb * 0.012 * ${K('vlift')} * vec3f(0.8, 0.95, 1.2);
    if (larch) { Am *= mix(vec3f(1.0), vt, saturate(i.g.w * 4.0) * 0.6); }
    Am += add * vt * i.g.w * form3;
  }
  Am += i.g.rgb * mix(0.3 + 0.6 * fm + 1.6 * fm * fm, 0.15 + 0.5 * fm + 2.4 * fm * fm, saturate(${K('dimc')}));
  {
    let lo = select(${K('tlo')}, ${K('llo2')}, larch); let hi = select(${K('thi')}, ${K('lhi2')}, larch);
    let td = mix(1.0, mix(lo, hi, lit) * (0.9 + 0.2 * saturate(tv)), tk);
    let ln = i.cp.x; let sf = ${K('ssoft')};
    let above = smoothstep(ln - sf, ln + sf, i.cpv.y + 0.07 * tv);
    let ab = mix(1.0, mix(select(${K('sunder')}, ${K('lunder')}, larch), 1.0, above), i.cp.w);
    let tw = (lit - 0.5) * 2.0 * ${K('twarm')} * tk;
    let tint2 = select(vec3f(1.0 + 0.08 * tw, 1.0 + 0.02 * tw, 1.0 - 0.14 * tw), vec3f(1.0), larch);
    D *= td * ab * i.cp.z * tint2;
    let dark = 1.0 - smoothstep(0.05, 0.5, i.cp.y);
    let ta = tk * mix(${K('ta')}, ${K('tshade')}, dark);
    let deep = 1.0 - ${K('sdeep')} * i.cpv.z * (1.0 - smoothstep(0.1, 0.8, i.d.w + 0.1 * tv));
    Am *= mix(1.0, mix(${K('tal')}, ${K('tah')}, lit), ta) * i.cpv.x * deep * (1.0 + 0.15 * ${K('sdeep')} * i.cpv.z) * mix(vec3f(1.0), tint2, 0.5);
    if (kind > 0.5 && kind < 1.5) { let g = ${K('ccool')}; Am *= vec3f(1.0 - 0.06 * g, 1.0, 1.0 + 0.3 * g) * mix(${K('calo')}, 1.0, lit); }
  }
  var col = D + Am;
  if (kind > 1.5) { col *= mix(0.35, 1.0, smoothstep(0.2, 0.8, i.cpv.y)) * (0.75 + 0.4 * fract(i.id.y * 3.7)); }
  var sat = select(select(${K('csat')}, 1.0, kind > 1.5), ${K('lsat')} * (1.0 - 0.15 * rc), larch);
  let y = lum(col) / max(lum(frame.sunE.rgb), 1e-3);
  let knee = select(${K('cknee')}, ${K('lknee')}, larch);
  if (kind < 1.5 && y > knee) {
    let o = (y - knee) / knee; let o2 = o / (1.0 + o * select(${K('ckneek')}, ${K('kneek')}, larch));
    col *= (1.0 + o2) / (1.0 + o);
    sat += select(0.1, 0.0, larch) * saturate(o);
  }
  if (!larch) { col *= i.l2.x; }
  if (larch) { col = ltGrade(col, i.tv, lit * 2.0 - 1.0, ${K('lksat')} * smoothstep(0.05, 0.16, y), ${K('lhi')} + 0.06); }
  col = max(mix(vec3f(lum(col)), col, sat), vec3f(0.0));
  let top2 = smoothstep(i.cpv.w + 0.02, i.cpv.w + 0.06, i.cpv.y);
  let wk = max(wood, top2) * saturate(${K('bark')});
  if (wk > 0.0) {
    let E0 = frame.sunE.rgb; let s0 = saturate(i.uv.z);
    let bark = mix(vec3f(0.07, 0.06, 0.052), vec3f(0.14, 0.136, 0.13), top2) * ${K('bark')} * (0.7 + 0.5 * fract(i.id.y * 5.3));
    col = mix(col, bark * (E0 * 0.32 * s0 * mix(0.6, 1.0, top2) + vec3f(lum(E0)) * vec3f(0.9, 1.0, 1.15) * 0.05), wk);
  }
  if (rc > 0.0) { col = mix(col, vec3f(lum(col)) * vec3f(0.95, 1.0, 1.08), 0.1 * rc) * (1.0 - 0.4 * rc); }
  if (${K('clay')} > 0.5) {
    let kd = select(select(30.0, 8.0, kind > 1.5), 3.0, larch); let ka = select(select(14.0, 4.0, kind > 1.5), 1.2, larch);
    col = vec3f(0.06) * (lum(d) * kd * i.uv.z * 1.5 * mix(1.0, mix(0.45, 1.45, lit), tk) + lum(s) * ka * 0.6 * mix(1.0, mix(0.6, 1.4, lit), tk));
  }
  let dbg = i32(${K('dbg')});
  if (dbg == 1) { col = vec3f(lit * 0.3); } else if (dbg == 2) { col = vec3f(i.cp.x * 0.3); } else if (dbg == 3) { col = vec3f(max(i.cp.z - 0.7, 0.0) * 0.5); } else if (dbg == 6) { col = vec3f(i.cpv.z * 0.3); }
  if (dbg == 4) { col = vec3f(i.uv.z); } else if (dbg == 9) { col = select(vec3f(0.0, 1.2, 0.0), vec3f(1.6, 0.0, 0.0), larch); }
  return GOut(vec4f(finite3(col), 1.0), i.mv.xy);
}`;

export const SCN = 320;
export const CAST =
  COMMON +
  /*wgsl*/ `
@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let T = ft[ii]; let e = vi / 3u; let cn = vi % 3u; let E = fe[u32(T.r.w) * ${NS}u + e];
  let kind = E.l.z >> 24u; let trunk = e < ${NT}u && kind != 0u;
  if (E.c.w <= 0.0 || (kind != 0u && !trunk)) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  let s = select(clamp(sqrt(T.st.w / ${SCN}.0), 1.0, 2.6 * sqrt(max(T.st.w / ${NS0}.0, 1.0))) * 0.95, 1.0, trunk);
  let rk = fshape(T, E.c.xyz); let C = T.p.xyz + fx(T, E.c.xyz, rk); let A = fx(T, E.a.xyz, mix(1.0, rk, 0.5)) * s; let w = E.c.w * T.p.w * s;
  let side = normalize(cross(A, frame.sunDir.xyz + vec3f(0.01, 0.0, 0.02)) + 1e-5);
  let sgn = select(-1.0, 1.0, cn == 1u);
  if (trunk) { return shadowClip(select(C - A * 1.6 + side * sgn * w * 2.0, C + A * 2.0, cn == 2u)); }
  return shadowClip(select(C - A * 0.9 + side * sgn * w, C + A * 1.1, cn == 2u));
}
@vertex fn vs() -> @builtin(position) vec4f { return vec4f(2.0, 2.0, 2.0, 1.0); }
@fragment fn fs() -> GOut { return GOut(vec4f(0.0), vec2f(0.0)); }`;
