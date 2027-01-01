import { SETS } from './sets.js';
import { BIND, LAYER, LIVE } from './load.js';

const f = (v) => (+v).toFixed(4),
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`,
  v2 = (a) => `vec2f(${a.map(f).join(', ')})`;
const CA = SETS.carve,
  FL = SETS.flag,
  MO = SETS.moss,
  DR = SETS.dress;

export const LIB = /* wgsl */ `
@group(0) @binding(${BIND}) var heirSurfTex: texture_2d_array<f32>;
const heirSurfCarve: i32 = ${LAYER.carve};
const heirSurfFlag: i32 = ${LAYER.flag};
const heirSurfMoss: i32 = ${LAYER.moss};
const heirSurfWeA: i32 = ${LAYER.weather};      //
const heirSurfWeB: i32 = ${LAYER.weather + 1};  //
const heirSurfMaA: i32 = ${LAYER.macro};        //
const heirSurfMaB: i32 = ${LAYER.macro + 1};    //
const heirSurfDress: i32 = ${LAYER.dress};      //

//
struct HeirSurfF { uv: vec2f, dx: vec2f, dy: vec2f, T: vec3f, B: vec3f };
//
struct HeirSurfS { c: vec3f, m: f32, g: vec3f, h: f32, ao: f32, p: vec2f };

fn heirSurfAt(p: vec2f, l: i32, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(heirSurfTex, anisoSamp, p, l, dx, dy); }
fn heirSurfLod(p: vec2f, l: i32, lod: f32) -> vec4f { return textureSampleLevel(heirSurfTex, repSamp, p, l, lod); }
fn heirSurfF4(fr: HeirSurfF, l: i32, k: vec2f, o: vec2f) -> vec4f { return heirSurfAt(fr.uv * k + o, l, fr.dx * k, fr.dy * k); }
// coverage of a rank-equalised order field
fn heirSurfCov(o: f32, c: f32, w: f32) -> f32 { return smoothstep(1.0 - c - w, 1.0 - c + w, o) * smoothstep(0.0, w + 0.02, c); }
// Blend of two order fields that keeps most of their spread.
fn heirSurfBlend(a: f32, b: f32, t: f32) -> f32 { return saturate(0.5 + (mix(a, b, t) - 0.5) / sqrt((1.0 - t) * (1.0 - t) + t * t)); }
fn heirSurfTilt(t: vec2f) -> vec2f { return t / sqrt(max(1.0 - dot(t, t), 0.15)); }
fn heirSurfFrame(p: vec3f, d1: vec3f, d2: vec3f, T: vec3f, B: vec3f) -> HeirSurfF {
  var o: HeirSurfF; o.T = T; o.B = B;
  o.uv = vec2f(dot(p, T), dot(p, B)); o.dx = vec2f(dot(d1, T), dot(d1, B)); o.dy = vec2f(dot(d2, T), dot(d2, B)); return o;
}
fn heirSurfTap(fr: HeirSurfF, l: i32, k: f32, o: vec2f, R: mat2x2f, mean: vec3f, nmax: f32) -> HeirSurfS {
  let p = R * fr.uv * k + o; let dx = R * fr.dx * k; let dy = R * fr.dy * k;
  let a = heirSurfAt(p, l, dx, dy); let b = heirSurfAt(p, l + 1, dx, dy);
  let t = transpose(R) * heirSurfTilt((b.xy * 2.0 - 1.0) * nmax);
  var s: HeirSurfS; s.c = srgbToLinear(a.rgb) / mean; s.m = a.a; s.g = fr.T * t.x + fr.B * t.y; s.h = b.z; s.ao = b.w; s.p = p; return s;
}
fn heirSurfMix(a: HeirSurfS, b: HeirSurfS, t: f32) -> HeirSurfS {
  var s: HeirSurfS; s.c = mix(a.c, b.c, t); s.m = mix(a.m, b.m, t); s.g = mix(a.g, b.g, t); s.h = mix(a.h, b.h, t); s.ao = mix(a.ao, b.ao, t); s.p = select(a.p, b.p, t > 0.5); return s;
}
//
fn heirSurfShadow(fr: HeirSurfF, n: vec3f, L: vec3f, l: i32, k: f32, R: mat2x2f, s: HeirSurfS, depth: f32, lod: f32) -> f32 {
  let nl = dot(n, L); if (nl < 0.04) { return 0.0; }
  let rise = min(1.0 - s.h, 0.55);
  let dp = R * (vec2f(dot(L, fr.T), dot(L, fr.B)) / max(nl, 0.22) * depth * rise) * k;
  var occ = 0.0;
  for (var i = 1; i <= 5; i++) { let t = f32(i) / 5.0; let t2 = t * (0.35 + 0.65 * t);
    occ = max(occ, (heirSurfLod(s.p + dp * t2, l + 1, lod).z - (s.h + rise * t2)) * (1.25 - 0.6 * t)); }
  return saturate(occ * 9.0) * smoothstep(0.04, 0.15, nl);
}
fn heirSurfRot(a: f32) -> mat2x2f { let c = cos(a); let s = sin(a); return mat2x2f(c, s, -s, c); }
//
fn heirSurfMossAt(fr: HeirSurfF, o: vec2f) -> HeirSurfS {
  var s = heirSurfTap(fr, heirSurfMoss, ${f(1 / (MO.tile * 1.3))}, o, mat2x2f(1.0, 0.0, 0.0, 1.0), vec3f(${f(MO.mean[1])}), ${f(MO.nmax)});
  let cu = heirSurfF4(fr, heirSurfMaB, vec2f(${f(1 / 0.7)}), o + 0.3);
  let t = (cu.xy * 2.0 - 1.0) * 0.8;
  s.g = s.g * 0.6 + fr.T * t.x + fr.B * t.y;
  let tone = saturate(cu.z * 0.7 + (cu.w - 0.5) * 0.9 + 0.15);
  let fine = clamp(luma(s.c) / 0.9, 0.5, 1.6);
  s.c = mix(vec3f(0.028, 0.036, 0.012), vec3f(0.075, 0.095, 0.028), tone) * mix(1.0, fine, 0.7);
  s.h = mix(s.h, cu.z, 0.6); s.ao = mix(s.ao, 0.6 + 0.4 * cu.z, 0.5);
  return s;
}
//
fn heirSurfDressAt(fr: HeirSurfF, k: f32, o: vec2f, R: mat2x2f) -> HeirSurfS {
  let p = R * fr.uv * k + o;
  let a = heirSurfAt(p, heirSurfDress, R * fr.dx * k, R * fr.dy * k);
  let t = transpose(R) * ((a.xy * 2.0 - 1.0) / 1.5);
  var s: HeirSurfS; s.c = vec3f(1.0); s.g = fr.T * t.x + fr.B * t.y; s.h = a.z; s.m = a.w; s.ao = 1.0; s.p = p; return s;
}
`;

function knobs(defs, K, row) {
  const names = Object.keys(defs);
  const decl = names
    .map((n, i) => (K.live ? `var<private> heirK_${n}: f32;` : `const heirK_${n}: f32 = ${f(K[n] ?? defs[n])};`))
    .join('\n');
  const init = K.live ? names.map((n, i) => `heirK_${n} = heirSurfLive(${i}, ${row});`).join(' ') : '';
  return {
    decl:
      (K.live
        ? `fn heirSurfLive(i: i32, row: i32) -> f32 { let v = textureLoad(heirSurfTex, vec2i(i, row), ${LIVE}, 0); return (round(v.x * 255.0) * 256.0 + round(v.y * 255.0)) / 4096.0; }\n`
        : '') + decl,
    init,
  };
}

export const FONT_K = {
  gain: 0.76,
  bump: 1.6,
  scale: 1.0,
  shadow: 0.75,
  sky: 0.9,
  tex: 1,
  form: 1.25,
  chip: 1.3,
  warm: 1.3,
  wet: 1,
  dark: 1.2,
  streak: 1.2,
  lime: 1.2,
  moss: 1.4,
  dbg: 0,
};

export function fontWgsl(S, K = {}) {
  const KN = knobs(FONT_K, K, 0);
  const lips = S.lips
    .map(([a, w, s]) => `heirSurfLip(arc, drop, ${f(a * S.bowlR)}, ${f(w)}, ${f(s)}, st, &lw, &lf);`)
    .join('\n  ');
  return (
    LIB +
    KN.decl +
    /* wgsl */ `
const heirSurfO: vec2f = ${v2(S.o)};
const heirSurfX: vec2f = ${v2(S.X)};
const heirSurfZ: vec2f = ${v2(S.F)};

fn heirSurfLoc(v: vec3f) -> vec3f { return vec3f(dot(v.xz, heirSurfX), v.y, dot(v.xz, heirSurfZ)); }
fn heirSurfWld(v: vec3f) -> vec3f { let q = heirSurfX * v.x + heirSurfZ * v.z; return vec3f(q.x, v.y, q.y); }

//
fn heirSurfLip(arc: f32, drop: f32, at: f32, w: f32, s: f32, st: f32, lw: ptr<function, f32>, lf: ptr<function, f32>) {
  let d = abs(arc - at) - w; let dd = max(drop, 0.0);
  let reach = 0.04 + dd * (0.2 + 0.45 * s);
  let on = smoothstep(-0.08, -0.01, drop);
  *lw = max(*lw, on * s * (1.0 - smoothstep(reach * 0.4, reach + 0.04, d + st * 0.1)));
  *lf = max(*lf, on * (0.6 + 0.4 * s) * (1.0 - smoothstep(reach, reach + 0.1 + dd * 0.2, d + st * 0.12)));
}
//
fn heirSurfComb(u: f32, y: f32, top: f32, len: f32, sp: f32, seed: f32, dens: f32, wob: f32) -> f32 {
  let d = top - y; if (d < -0.03 || d > len) { return 0.0; }
  let q = (u + wob * (0.01 + 0.03 * max(d, 0.0))) / sp; let c = floor(q);
  var o = 0.0;
  for (var i = -1; i <= 1; i++) {
    let id = c + f32(i); let h = hash33(vec3f(id, seed, 7.0)); let h2 = hash22(vec2f(id * 1.7, seed + 3.0));
    if (h2.x > dens) { continue; }
    let t = d / (len * (0.35 + 0.65 * h.y)); if (t > 1.0) { continue; }
    let w = (0.2 + 0.35 * h.z) * (1.0 - 0.7 * saturate(t));
    let x = abs(q - (id + 0.2 + 0.6 * h.x)) / w;
    o = max(o, (1.0 - smoothstep(0.3, 1.0, x)) * (1.0 - smoothstep(0.3, 1.0, t)) * (0.6 + 0.4 * h2.y));
  }
  return o * smoothstep(-0.03, 0.03, d);
}

//
fn heirSurfChip(q: vec2f, dens: f32, aa: f32) -> vec4f {
  let cell = floor(q); var o = vec4f(0.0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let id = cell + vec2f(f32(i), f32(j)); let h = hash33(vec3f(id, 11.0));
    if (h.z > dens) { continue; }
    let h2 = hash33(vec3f(id, 23.0));
    let r = 0.3 + 0.4 * h2.x;
    let d0 = (q - id - 0.15 - 0.7 * h.xy) / r;
    if (dot(d0, d0) > 2.6) { continue; }
    let R = heirSurfRot(h2.y * 6.283);
    let d = (R * d0) * vec2f(0.75, 1.25);
    //
    var sd = -1.0;
    for (var k = 0; k < 5; k++) { let a = f32(k) * 1.2566 + (fract(h2.z * (3.1 + f32(k) * 1.7)) - 0.5) * 0.7;
      sd = max(sd, dot(d, vec2f(cos(a), sin(a))) - (0.65 + 0.35 * fract(h.x * (5.3 + f32(k) * 2.9)))); }
    let w = aa / r + 0.03;
    let c = 1.0 - smoothstep(-w, w, sd);
    if (c > o.z) { o = vec4f(transpose(R) * vec2f(1.0, 0.0) * (0.6 + 0.5 * h2.z), c, o.w); }
    o.w = max(o.w, (1.0 - smoothstep(0.0, 0.18 + w, abs(sd + 0.05))) * saturate(d.x * 1.5 + 0.3));
  } }
  return o;
}

fn heirSurfAxisF(p: vec3f, d1: vec3f, d2: vec3f, ax: i32, n: vec3f) -> HeirSurfF {
  //
  if (ax == 0) { let s = select(-1.0, 1.0, n.x >= 0.0); return heirSurfFrame(p, d1, d2, vec3f(0.0, 0.0, -s), vec3f(0.3 * s, -1.0, 0.0)); }
  if (ax == 1) { return heirSurfFrame(p, d1, d2, vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0)); }
  let s = select(-1.0, 1.0, n.z >= 0.0); return heirSurfFrame(p, d1, d2, vec3f(s, 0.0, 0.0), vec3f(0.0, -1.0, 0.3 * s));
}

fn materialSurface(si: SurfaceIn) -> Surface {
  ${KN.init}
  var s = defaultSurface(si);
  let wp = si.wp;
  let p = heirSurfLoc(vec3f(wp.x - heirSurfO.x, wp.y, wp.z - heirSurfO.y));
  let n = heirSurfLoc(si.n); let L = heirSurfLoc(F.sunDir.xyz);
  var d1 = heirSurfLoc(dpdx(wp)); var d2 = heirSurfLoc(dpdy(wp));
  let fp = max(length(d1), length(d2)); let live = fp > 0.0;
  let N = n;
  if (!live) { d1 = vec3f(0.1, 0.1, 0.0); d2 = vec3f(0.0, 0.1, 0.1); }
  let curv = clamp(gVary.y, -1.0, 1.0); let cav = saturate(gVary.w);
  let wear = saturate(si.extra.x); let moss0 = saturate(si.extra.y); let wet0 = saturate(si.extra.z); let rnd = si.extra.w;
  let soft = 0.03 + saturate(fp * 10.0) * 0.08;
  let tile = ${f(1 / CA.tile)} / heirK_scale; let depth = ${f(CA.depth)} * heirK_scale;

  //
  let an = abs(n) + 1e-4; let a2 = an * an; var w3 = a2 * a2 * a2; w3 /= (w3.x + w3.y + w3.z); w3 = max(w3 - 0.08, vec3f(0.0)); w3 /= max(w3.x + w3.y + w3.z, 1e-5);
  var ax = 2; if (an.x > an.y && an.x > an.z) { ax = 0; } else if (an.y >= an.z) { ax = 1; }
  var ax2 = (ax + 1) % 3; let ax3 = (ax + 2) % 3; if (w3[ax3] > w3[ax2]) { ax2 = ax3; }
  let fr = heirSurfAxisF(p, d1, d2, ax, n);

  //
  let bowlY = ${f(S.bowlY)}; let rel = vec2f(p.x, p.z - ${f(S.bowlZ)}); let rr = length(rel);
  let arc = atan2(rel.x, rel.y) * ${f(S.bowlR)};
  let onBowl = step(0.52, p.z) * step(0.6, p.y) * step(p.y, bowlY + 0.06) * step(0.12, rr);
  let wall = 1.0 - smoothstep(0.6, 0.9, abs(n.y));
  let up = smoothstep(0.4, 0.85, n.y);
  let ax_ = abs(p.x);
  let front = smoothstep(0.0, 0.15, p.z);
  let su = select(p.x + (p.z - 0.4) * 0.8 * sign(p.x + 1e-4) * smoothstep(0.3, 0.7, ax_), arc + 3.0, onBowl > 0.5);
  let fl = max(length(d1), length(d2));
  let sdx = vec2f(fl, 0.0); let sdy = vec2f(0.0, fl);
  let sq = vec2f(su, -p.y);
  let runs = heirSurfAt(sq * vec2f(0.8, 0.5) + vec2f(0.13, 0.4), heirSurfMaA, sdx * 0.8, sdy * 0.5).r;
  let wA = heirSurfAt(sq * vec2f(0.5, 0.32) + 0.21, heirSurfWeA, sdx * 0.5, sdy * 0.35);
  let st = (runs * 0.6 + wA.r * 0.4) - 0.5;
  let mq = vec2f(p.x + p.z * 0.7, -p.y + p.z * 0.6);
  let M1 = heirSurfAt(mq * 0.4 + vec2f(0.27, 0.11), heirSurfMaA, sdx * 0.4, sdy * 0.4);
  let M2 = heirSurfAt(mq * 0.9 + vec2f(0.71, 0.53), heirSurfMaA, sdx * 0.9, sdy * 0.9);
  let wB = heirSurfF4(fr, heirSurfWeB, vec2f(0.6), vec2f(0.3, 0.6) * f32(ax));

  //
  let ph = hash33(vec3f(floor(rnd * 997.0 + 0.5), 3.0, 1.0));
  let R = heirSurfRot(select(select(0.0, 0.6, ph.x > 0.6), -0.5, ph.x > 0.8) + (ph.z - 0.5) * 0.15);
  let mean = ${v3(CA.mean)};
  var b = heirSurfTap(fr, heirSurfCarve, tile, ph.yz * 3.1, R, mean, ${f(CA.nmax)});
  let t0 = w3[ax2] / max(w3[ax] + w3[ax2], 1e-4);
  //
  let orn = saturate(smoothstep(0.15, 0.7, abs(curv)) + 0.5 * smoothstep(0.5, 1.0, cav));
  let niche = (1.0 - smoothstep(0.3, 0.36, ax_)) * (1.0 - smoothstep(0.4, 0.46, p.z)) * step(bowlY - 0.1, p.y) * step(0.0, p.z);
  //
  let flute = smoothstep(0.27, 0.31, ax_) * (1.0 - smoothstep(0.6, 0.65, ax_)) * smoothstep(1.2, 1.3, p.y) * (1.0 - smoothstep(2.3, 2.4, p.y)) * smoothstep(0.3, 0.36, p.z);
  let mask = (1.0 - smoothstep(0.16, 0.26, length(vec2f(p.x - ${f(S.spout[0])}, p.y - ${f(S.spout[1])})))) * smoothstep(0.22, 0.28, p.z);
  let relief = (1.0 - 0.75 * orn) * (0.8 + 0.4 * ph.z) * (0.7 + 0.5 * M1.g) * (1.0 - 0.4 * niche) * (1.0 - 0.5 * onBowl) * (1.0 - 0.65 * flute) * (1.0 - 0.8 * mask);
  var sh = 0.0;
  if (live) { sh = heirSurfShadow(fr, n, L, heirSurfCarve, tile, R, b, depth * 2.0 * relief, log2(max(fp * tile * 1024.0, 1.0)) - 0.3); }
  if (t0 > 0.03) {
    let f2 = heirSurfAxisF(p, d1, d2, ax2, n);
    let b2 = heirSurfTap(f2, heirSurfCarve, tile, ph.yz * 3.1 + 0.37, R, mean, ${f(CA.nmax)});
    let t = saturate((t0 - 0.5 + (b2.h - b.h) * 0.5) * 3.0 + 0.5) * smoothstep(0.03, 0.15, t0);
    b = heirSurfMix(b, b2, t); sh *= 1.0 - t;
  }
  let hz = (b.h - ${f(CA.hmean)}) / ${f(CA.spread)};
  let low = saturate(0.5 - hz * 0.3);
  var g = b.g * heirK_bump * relief;

  //
  let base = si.col.rgb;
  let hi = saturate(curv * 2.0 + wear * 0.3); let lo = saturate(max(-curv * 2.2, smoothstep(0.2, 1.0, cav)));
  let clean = vec3f(0.285, 0.258, 0.215) * (1.0 + 0.1 * hi - 0.5 * cav * (0.5 + 0.5 * cav));
  let upper = smoothstep(0.7, 1.3, p.y);
  var col = mix(base, clean, mix(0.5, 0.8, upper));
  col = mix(vec3f(luma(col)), col, 0.95) * mix(vec3f(1.0), vec3f(1.05, 1.0, 0.91), heirK_warm * (0.4 + 0.6 * upper)) * heirK_gain;
  col *= max(mix(vec3f(1.0), b.c, heirK_tex * (0.4 + 0.6 * relief)), vec3f(0.5));
  col *= 1.0 + (ph.y - 0.5) * 0.08 + (M1.g - 0.5) * 0.08;

  //
  col *= max(vec3f(1.0) + heirK_form * (vec3f(0.2, 0.2, 0.19) * hi - vec3f(0.34, 0.37, 0.42) * lo), vec3f(0.45));
  var rough = 0.85 - 0.12 * hi - 0.06 * wear;
  var ao = mix(1.0, b.ao / ${f(CA.ao)}, 0.8) * (1.0 - 0.25 * lo * min(heirK_form, 1.5));

  //
  let edge = smoothstep(0.08, 0.3, curv + wear * 0.4) * (1.0 - smoothstep(0.4, 0.8, cav));
  if (edge > 0.01 && live) {
    let ck = 11.0;
    let ch = heirSurfChip(fr.uv * ck + f32(ax) * 17.0, saturate(0.4 * heirK_chip * (0.5 + M2.g)), fp * ck);
    let chip = ch.z * edge; let lipc = ch.w * edge;
    col = mix(col, col * vec3f(1.14, 1.13, 1.11), chip) * (1.0 - 0.3 * lipc);
    g = mix(g, (fr.T * ch.x + fr.B * ch.y) * 0.9, chip);
    sh = max(sh, lipc * 0.7);
    rough = mix(rough, 0.9, chip);
  }

  //
  let wob = (M2.a - 0.5) + st * 0.5;
  let spoutY = ${f(S.spout[1])}; let dy = spoutY - p.y; let dd = max(dy, 0.0);
  let inNiche = (1.0 - smoothstep(0.3, 0.36, ax_)) * (1.0 - smoothstep(0.44, 0.5, p.z)) * smoothstep(bowlY - 0.08, bowlY - 0.02, p.y) * front;
  let du = abs(p.x - ${f(S.spout[0])} - 0.05 * dd);
  let rag = st * 0.1 + (M2.a - 0.5) * 0.05;
  let coneW = 0.1 + dd * 0.32;
  let core = (1.0 - smoothstep(coneW * 0.5, coneW + 0.08, du + rag)) * smoothstep(0.04, 0.16, dy + st * 0.08) * inNiche;
  //
  let sprayH = 0.1 + 0.22 * exp(-du * du / 0.04) + st * 0.12 + (M2.a - 0.5) * 0.05;
  let spray = (1.0 - smoothstep(sprayH - 0.06, sprayH + 0.03, p.y - bowlY)) * inNiche;
  let halo = (1.0 - smoothstep(coneW, coneW + 0.12, du + st * 0.14)) * smoothstep(0.0, 0.15, dy + st * 0.12) * inNiche;
  var lw = 0.0; var lf = 0.0; let drop = bowlY - p.y;
  ${lips}
  lw *= onBowl; lf *= onBowl;
  let hit = ${v2(S.hit)}; let dh = length(p.xz - hit); let above = p.y - ${f(S.water)};
  let under = smoothstep(0.25, 0.4, p.z) * (1.0 - smoothstep(0.65, 0.9, p.y)) * (1.0 - onBowl);
  let bx = abs(p.x - hit.x) - (0.7 - p.y) * 0.12;
  let behind = (1.0 - smoothstep(0.08, 0.28, bx + st * 0.16)) * under;
  let behindF = (1.0 - smoothstep(0.2, 0.38, bx + st * 0.2)) * under;
  let near = 1.0 - smoothstep(0.9, 1.6, dh);
  let climbH = 0.18 + 0.25 * near + st * 0.16 + (M1.b - 0.5) * 0.1;
  let climb = (1.0 - smoothstep(climbH - 0.1, climbH + 0.04, above)) * (1.0 - onBowl);
  let own = smoothstep(0.3, 0.7, wet0) * (1.0 - smoothstep(spoutY - 0.1, spoutY, p.y));
  let wet = saturate(max(max(max(core, spray * 0.85), max(lw, behind * 0.9)), max(climb * 0.7, own * 0.7)) * heirK_wet);
  let fringe = saturate(max(max(halo, lf), max(behindF, (1.0 - smoothstep(0.0, 0.1, abs(above - climbH - 0.05))) * (1.0 - onBowl) * 0.6)) * heirK_wet);

  //
  var comb = 0.0; var limeC0 = 0.0;
  if (fringe + wet > 0.01) {
    if (inNiche > 0.0) { comb = heirSurfComb(su, p.y, spoutY - 0.1, 0.75, 0.07, 6.0, 0.6, wob); limeC0 = heirSurfComb(su, p.y, spoutY - 0.15, 0.7, 0.08, 8.0, 0.5, wob); }
    else if (onBowl > 0.5) { comb = heirSurfComb(arc, p.y, bowlY, 0.4, 0.07, 7.0, 0.7, wob); limeC0 = heirSurfComb(arc, p.y, bowlY - 0.02, 0.38, 0.08, 9.0, 0.6, wob); }
    else if (under > 0.0) { comb = heirSurfComb(su, p.y, 0.72, 0.7, 0.08, 4.0, 0.7, wob); limeC0 = heirSurfComb(su, p.y, 0.7, 0.6, 0.09, 10.0, 0.5, wob); }
  }
  let streak = saturate(comb * saturate(fringe * 1.5) * heirK_streak) * wall;
  col = mix(col, col * vec3f(0.8, 0.7, 0.56), streak * 0.8);
  //
  col *= 1.0 - 0.25 * lo * saturate(fringe + wet) * heirK_streak;
  let shed = (1.0 - smoothstep(0.0, 0.5, 0.93 - p.y)) * step(p.y, 0.93) * (1.0 - onBowl);
  col *= 1.0 - 0.15 * heirSurfCov(runs, 0.3 * shed, 0.12) * wall * heirK_streak;

  //
  let damp = saturate(wet * 1.15 + (low - 0.5) * 0.2 * saturate(wet * 4.0));
  let deep = saturate(max(core, max(spray * 0.8, max(lw, behind * 0.8))) * heirK_wet);
  col = mix(col, wetAlbedo(col, 0.7), damp);
  let bio = smoothstep(0.3, 0.85, wet) * (0.75 + 0.25 * runs);
  col = mix(col, col * mix(vec3f(0.62, 0.58, 0.46), vec3f(0.55, 0.64, 0.38), saturate(M2.b * 0.6 + spray * 0.4 + climb * 0.4 - core * 0.3)), bio * 0.85);
  col *= 1.0 - saturate(0.5 * heirK_dark) * deep * (0.85 + 0.15 * runs);
  let limeK = saturate(limeC0 * saturate(fringe * 1.4) * heirK_lime) * wall * (1.0 - 0.7 * deep);
  let limeC = vec3f(0.34, 0.325, 0.29);
  col = mix(col, mix(limeC, limeC * 0.7, damp), limeK * 0.6);
  rough = mix(rough, 0.92, limeK);
  let band = 1.0 - smoothstep(-0.02, 0.12, abs(above - 0.01 + st * 0.08));
  col = mix(col, vec3f(0.026, 0.03, 0.016), band * 0.7);

  //
  let lush = saturate(max(max(halo * 0.5, lf * 0.8), max(behindF * 0.7, climb * 0.7 * (1.0 - band)))) * (1.0 - 0.85 * smoothstep(0.6, 1.0, core));
  let mA = saturate((lush * (0.35 + 0.5 * lo + 0.3 * up + 0.4 * moss0) - hi * 0.2 - 0.12) * heirK_moss) * smoothstep(0.3, 0.55, M1.b + 0.15);
  var mc = 0.0;
  if (mA > 0.02) {
    let ord0 = heirSurfBlend(heirSurfBlend(M2.b, wB.a, 0.5), low, 0.2);
    if (ord0 > 1.0 - mA - 0.3) {
      let m = heirSurfMossAt(fr, vec2f(0.2, 0.7));
      let ord = saturate(ord0 + (m.h - 0.5) * 0.4);
      mc = heirSurfCov(ord, mA, soft + 0.03);
      let rim = heirSurfCov(ord, mA + 0.12, 0.1) * (1.0 - mc);
      col *= mix(vec3f(1.0), vec3f(0.7, 0.76, 0.55), rim * 0.7);
      col = mix(col, m.c * 1.2 * (1.0 - 0.25 * damp), mc * 0.95);
      g = mix(g, m.g, mc); ao = mix(ao, 0.7 + 0.4 * m.ao, mc); rough = mix(rough, 0.9, mc); sh *= 1.0 - mc * 0.7;
    }
  }

  //
  let film = smoothstep(0.55, 1.0, wet + st * 0.3) * (1.0 - mc) * smoothstep(0.0, 0.03, above) * (1.0 - limeK * 0.7);
  rough = mix(rough, 0.4 + 0.12 * runs, film);
  g *= 1.0 - 0.4 * film;

  let nn = g - N * dot(g, N);
  //
  let ind = clamp(dot(nn, normalize(vec3f(0.0, 1.0, 0.0) + L * 0.6)) * 0.9 * heirK_sky, -0.45, 0.4) * (1.0 - mc);
  s.albedo = max(col, vec3f(0.0)); s.roughness = clamp(rough, 0.2, 1.0); s.n = norm_safe(heirSurfWld(normalize(N + nn)));
  s.ao = saturate(ao) * si.col.a; s.specular = mix(0.45, 0.25, mc); s.sheen = mc * 0.1;
  s.model = vec4f(0.0, 0.0, (0.45 + 0.4 * low) * (1.0 - 0.8 * mc) - 1.0, 6.0);
  s.aux = vec4f(saturate(sh * heirK_shadow), ind, 0.0, 2.0);
  ${K.live || K.dbg ? 'if (heirK_dbg > 0.5) { s.albedo = select(vec3f(hi, lo, relief), vec3f(wet, fringe, mc), heirK_dbg > 1.5) * 0.5; }' : ''}
  return s;
}
`
  );
}

export const PAVE_K = {
  gain: 0.74,
  cgain: 0.48,
  bump: 2.4,
  gscale: 1.1,
  tool: 1.3,
  tscale: 1.2,
  lie: 2.4,
  tex: 2.4,
  worn: 0.45,
  soil: 1.2,
  margin: 1.1,
  damp: 1.2,
  moss: 1,
  warm: 0.8,
  edge: 0.85,
  vary: 2.2,
  polish: 1,
};

export function paveWgsl(K = {}) {
  const KN = knobs(PAVE_K, K, 1);
  return (
    LIB +
    KN.decl +
    /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  ${KN.init}
  var s = defaultSurface(si);
  let wp = si.wp; let n = si.n; let L = F.sunDir.xyz;
  var d1 = dpdx(wp); var d2 = dpdy(wp);
  let fp = max(length(d1), length(d2)); let live = fp > 0.0;
  if (!live) { d1 = vec3f(0.1, 0.0, 0.05); d2 = vec3f(0.0, 0.1, 0.1); }
  let tg = -gVary.x - 1.0 + 0.02; let kind = i32(floor(tg)); let turn = saturate((tg - 0.02 - f32(kind)) / 0.9) * 3.14159;
  let marg = saturate(gVary.y); let fresh = saturate(-gVary.z - 1.0); let hollow = saturate(gVary.w);
  let e = max(si.uv.x, 0.0); let e2 = max(si.uv.y, 0.0);
  let wear = saturate(si.extra.x); let moss0 = saturate(si.extra.y); let damp0 = saturate(si.extra.z);
  let code = floor(si.extra.w + 0.5); let make = floor(code / 100.0 + 0.001); let rnd = code - make * 100.0;
  let soft = 0.03 + saturate(fp * 8.0) * 0.1;
  let an = abs(n);
  let top = heirSurfFrame(wp, d1, d2, vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0));
  var fr = top;
  let side = an.y < 0.6;
  if (side) { let T = norm_safe(vec3f(n.z, 0.0, -n.x)); fr = heirSurfFrame(wp, d1, d2, T, vec3f(0.0, -1.0, 0.0)); }
  let M1 = heirSurfF4(top, heirSurfMaA, vec2f(0.3), vec2f(0.4, 0.2));
  let M2 = heirSurfF4(top, heirSurfMaA, vec2f(0.75), vec2f(0.1, 0.7));
  let wB = heirSurfF4(fr, heirSurfWeB, vec2f(0.6), vec2f(0.2, 0.5));
  var col = si.col.rgb; var g = vec3f(0.0); var rough = 0.85; var ao = 1.0; var sh = 0.0; var mc = 0.0; var N = n;

  if (kind >= 2) {
    let m = heirSurfMossAt(top, vec2f(0.5, 0.1));
    let grit = heirSurfTap(top, heirSurfFlag, 1.7, vec2f(0.3), mat2x2f(1.0, 0.0, 0.0, 1.0), ${v3(FL.mean)}, ${f(FL.nmax)});
    col *= mix(vec3f(1.0), grit.c, 1.5) * (0.9 + 0.2 * wB.g);
    g = grit.g;
    mc = select(heirSurfCov(saturate(heirSurfBlend(M2.b, wB.a, 0.4) + (m.h - 0.5) * 0.4), saturate(moss0 * 1.3 * heirK_moss), soft), 1.0, kind == 3);
    col = mix(col, m.c, mc); g = mix(g, m.g, mc); ao = mix(1.0, 0.7 + 0.4 * m.ao, mc); rough = 0.92;
  } else {
    let curb = kind == 1;
    let ph = hash33(vec3f(rnd, 5.0, make));
    let tooled = select(0.0, 1.0, make == 1.0 || make == 3.0);
    let pitted = select(0.85, 1.25, make >= 2.0);
    let R = heirSurfRot(turn + select(0.0, 3.14159, ph.x > 0.5));
    let tk = ${f(1 / FL.tile)} * (0.9 + 0.2 * ph.y) / heirK_gscale;
    let bb = heirSurfTap(fr, heirSurfFlag, tk, ph.yz * 5.0, R, ${v3(FL.mean)}, ${f(FL.nmax)});
    let hz = (bb.h - ${f(FL.hmean)}) / ${f(FL.spread)};
    let low = saturate(0.5 - hz * 0.3);
    let own = heirSurfAt(R * fr.uv * 0.8 + ph.zy * 3.0, heirSurfMaA, R * fr.dx * 0.8, R * fr.dy * 0.8);
    let rag = (own.a - 0.5) * 0.04 + (wB.g - 0.5) * 0.03;
    let corner = exp(-e2 / 0.1);
    //
    let shelter = max(1.0 - smoothstep(0.015, 0.1 + 0.06 * ph.z, e + rag), corner * 0.8);
    //
    let worn = select(saturate((0.6 + 0.5 * wear) * heirK_worn * (1.0 - shelter * 0.85) + (own.g - 0.5) * 0.15), wear, curb);
    let relief = heirK_bump * pitted * mix(1.0, 0.25, worn);
    g = bb.g * relief;
    if (live) { sh = heirSurfShadow(fr, n, L, heirSurfFlag, tk, R, bb, ${f(FL.depth)} * relief, log2(max(fp * tk * 1024.0, 1.0)) + 0.5) * 0.6; }
    var furrow = 0.0; var kept = 0.0;
    if (tooled > 0.5 && !side) {
      let dr = heirSurfDressAt(fr, ${f(1 / DR.tile)} / (heirK_tscale * (0.85 + 0.3 * ph.z)), ph.xy * 3.0, R);
      kept = heirSurfCov(dr.m, select(saturate(0.85 - worn * 1.1), 0.5 * smoothstep(0.8, 0.95, n.y), curb), 0.3);
      g += dr.g * heirK_tool * kept; furrow = dr.h * kept;
      sh = max(sh, furrow * 0.15);
    }
    //
    if (!curb && n.y > 0.97) { N = normalize(vec3f(n.x * heirK_lie, n.y, n.z * heirK_lie)); }

    col *= select(heirK_gain, heirK_cgain, curb);
    //
    col *= 1.0 + (ph.y - 0.5) * 0.16 * heirK_vary * (1.0 + vec3f(0.0, 0.1, 0.2));
    col = mix(col, vec3f(luma(col)), select(0.0, 0.2, curb)) * mix(vec3f(1.0), vec3f(1.04, 1.0, 0.93), heirK_warm);
    col *= max(mix(vec3f(1.0), bb.c, heirK_tex * (0.6 + 0.5 * pitted) * mix(1.0, 0.55, worn)), vec3f(0.5));
    col *= 0.95 + 0.1 * own.g;
    col *= 1.0 - 0.03 * kept - 0.12 * furrow;
    //
    col = mix(col, col * 1.12, worn * (0.6 + 0.4 * wear));
    rough = mix(0.9, clamp(0.9 - 0.35 * heirK_polish, 0.4, 0.9), worn);
    ao = mix(1.0, bb.ao / ${f(FL.ao)}, saturate(relief)) * (1.0 - 0.15 * furrow);

    //
    let reachS = (0.004 + 0.035 * marg + 0.01 * (1.0 - wear) * ph.z + 0.025 * corner + 0.012 * hollow) * heirK_soil;
    let soil = select((1.0 - smoothstep(reachS * 0.5, reachS + 0.01, e + rag * 0.5)) * (0.7 + 0.3 * own.b), 0.0, curb);
    col = mix(col, col * vec3f(0.72, 0.67, 0.58), soil * 0.8);
    let margin = smoothstep(0.1, 1.0, marg + (M1.g - 0.5) * 0.3 + (M2.a - 0.5) * 0.15);
    col = mix(col, col * vec3f(0.74, 0.74, 0.64), saturate(margin * select(0.9, 0.6, curb) * heirK_margin));
    //
    let rub = (1.0 - smoothstep(0.0, 0.02, e + rag * 0.3)) * smoothstep(0.45, 0.7, own.b) * (1.0 - soil);
    col *= 1.0 + 0.12 * rub + 0.25 * fresh * (1.0 - soil * 0.6);
    //
    let jw = max(fp * 0.6, 0.0015);
    let joint = select((1.0 - smoothstep(0.006 - jw, 0.008 + jw, e)) * heirK_edge, 0.0, curb);
    let arris = select(smoothstep(0.006, 0.009 + jw, e) * (1.0 - smoothstep(0.012, 0.02 + jw, e)) * heirK_edge, 0.0, curb);
    col *= (1.0 - 0.45 * saturate(joint)) * (1.0 + 0.1 * arris * (1.0 - soil));
    sh = max(sh, 0.6 * saturate(joint));
    if (curb) {
      let foot = 1.0 - smoothstep(0.0, 0.04, wp.y + rag * 0.4); col = mix(col, col * vec3f(0.65, 0.62, 0.56), foot);
    }

    //
    let damp = saturate(smoothstep(0.3, 0.65, damp0 * (0.7 + 0.5 * hollow) + (own.g - 0.5) * 0.2 + (ph.x - 0.5) * 0.15) * smoothstep(0.1, 0.2, damp0)) * heirK_damp;
    col = mix(col, wetAlbedo(col, 0.45), damp);
    rough = mix(rough, 0.6, damp);


    //
    let mreach = (0.012 + 0.05 * moss0) * (0.6 + 0.8 * M2.b) + 0.04 * corner;
    var mA = select(moss0 * (1.0 - smoothstep(mreach * 0.3, mreach, e + rag * 0.5)) * 1.6 + moss0 * margin * 0.15, moss0 * 0.6 * smoothstep(0.5, 0.85, n.y), curb) * heirK_moss;
    mA = saturate(mA);
    if (mA > 0.02) {
      let m = heirSurfMossAt(fr, vec2f(0.5, 0.1));
      let ord = saturate(heirSurfBlend(heirSurfBlend(M2.b, wB.a, 0.5), low, 0.2) + (m.h - 0.5) * 0.4);
      mc = heirSurfCov(ord, mA, soft + 0.03);
      let rim = heirSurfCov(ord, mA + 0.15, 0.08) * (1.0 - mc);
      col *= mix(vec3f(1.0), vec3f(0.7, 0.75, 0.58), rim * 0.7);
      col = mix(col, m.c, mc * 0.95);
      g = mix(g, m.g, mc); ao = mix(ao, 0.7 + 0.4 * m.ao, mc); rough = mix(rough, 0.92, mc); sh *= 1.0 - mc;
    }
    ao *= mix(0.8, 1.0, smoothstep(0.0, 0.015, e));
  }
  let nn = g - N * dot(g, N);
  s.albedo = max(col, vec3f(0.0)); s.roughness = clamp(rough, 0.3, 1.0); s.n = norm_safe(N + nn); s.ao = saturate(ao) * si.col.a;
  s.specular = mix(0.4, 0.25, mc); s.sheen = mc * 0.08;
  s.model = vec4f(0.0, 0.0, 0.0, 5.0);
  s.aux = vec4f(sh * 0.7, 0.0, 0.0, 2.0);
  return s;
}
`
  );
}
