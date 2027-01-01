import { nearActive, NEAR_STUB } from './near.js';

export function terrainWGSL(lib, nGrids, gains = {}) {
  const id = Object.fromEntries(lib.mats.map((m, i) => [m.name, i]));
  const f = (v) => v.toFixed(5);
  const consts = lib.mats.map((m, i) => `const M_${m.name.toUpperCase()} = ${i};`).join('\n');
  return /* wgsl */ `
${consts}
const MAT = array<vec4f, ${lib.mats.length}>(${lib.mats.map((m) => `vec4f(${f(1 / m.size)}, ${f(m.range)}, ${f(m.rough)}, ${f(m.ao)})`).join(',')});
const GAIN = array<vec3f, ${lib.mats.length}>(${lib.mats.map((m) => `vec3f(${(gains[m.name] || [1, 1, 1]).map(f).join(',')})`).join(',')});
const MEAN = array<vec3f, ${lib.mats.length}>(${lib.mats.map((m) => `vec3f(${m.mean.map((v, i) => f(v * (gains[m.name] || [1, 1, 1])[i])).join(',')})`).join(',')});
const NG = ${nGrids};
const MESO = ${f(1 / lib.meso.size)};
const MESOR = ${f(lib.meso.range)};
const LIBN = ${f(lib.albedo)};
const LIBD = ${f(lib.data)};

struct TU {
  grid: array<vec4f, 4>,
  lod: vec4f,
  tune: vec4f,
};
@group(1) @binding(0) var<uniform> T: TU;
@group(1) @binding(1) var tH: texture_2d_array<f32>;
@group(1) @binding(2) var tG: texture_2d_array<f32>;
@group(1) @binding(3) var tM0: texture_2d_array<f32>;
@group(1) @binding(4) var tM1: texture_2d_array<f32>;
@group(1) @binding(5) var tA: texture_2d_array<f32>;
@group(1) @binding(6) var tD: texture_2d_array<f32>;
@group(1) @binding(7) var tS0: texture_2d<f32>;
@group(1) @binding(8) var tS1: texture_2d<f32>;
@group(1) @binding(9) var<storage, read> tiles: array<vec4f>;
@group(1) @binding(10) var sRep: sampler;
@group(1) @binding(11) var sCl: sampler;

fn hLoad(p: vec2f, l: i32) -> f32 {
  let n = i32(T.lod.w); let g = (p - T.grid[l].xy) * T.grid[l].z * f32(n) - 0.5;
  let fl = floor(g); let u = g - fl; let i = clamp(vec2i(fl), vec2i(0), vec2i(n - 2));
  let a = textureLoad(tH, i, l, 0).r; let b = textureLoad(tH, i + vec2i(1, 0), l, 0).r;
  let c = textureLoad(tH, i + vec2i(0, 1), l, 0).r; let d = textureLoad(tH, i + vec2i(1, 1), l, 0).r;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn gUV(p: vec2f, l: i32) -> vec2f { return (p - T.grid[l].xy) * T.grid[l].z; }
fn gIn(uv: vec2f) -> f32 { let e = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)); return e; }
fn ctHeight(p: vec2f) -> f32 {
  for (var l = NG - 1; l > 0; l--) { if (gIn(gUV(p, l)) > 0.002) { return hLoad(p, l); } }
  return hLoad(p, 0);
}
fn gLevel(p: vec2f) -> i32 { for (var l = NG - 1; l > 0; l--) { if (gIn(gUV(p, l)) > 0.03) { return l; } } return 0; }

fn decG(e: vec2f) -> vec2f { let g = clamp(e * 2.0 - 1.0, vec2f(-0.97), vec2f(0.97)); return g / (1.0 - abs(g)); }

struct VO { @builtin(position) pos: vec4f, @location(0) w: vec3f };
fn mesoDisp(p: vec2f, fade: f32) -> f32 {
  if (fade <= 0.0) { return 0.0; }
  let l = gLevel(p); let m = textureSampleLevel(tM0, sCl, gUV(p, l), l, 0.0);
  let s = textureSampleLevel(tS0, sRep, p * MESO, 2.0).r - 0.5;
  let own = select(1.0, 1.0 - T.tune.w * smoothstep(0.03, 0.1, gIn(gUV(p, l))), l == NG - 1 && l > 0);
  return s * MESOR * fade * own * mix(0.5, 1.0, smoothstep(0.4, 0.6, m.r))${nearActive() ? ' * (1.0 - nearCover(p))' : ''};
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let t = tiles[ii];
  var g = vec2f(f32(vi % 33u), f32(vi / 33u));
  var p = t.xy + g * t.z;
  let cam = hostEye();
  let h0 = ctHeight(p);
  let d = distance(vec3f(p.x, h0, p.y), cam);
  let k = saturate((d - t.w * 0.78) / (t.w * 0.2));
  g -= fract(g * 0.5) * 2.0 * k;
  p = t.xy + g * t.z;
  var h = ctHeight(p);
  let q = t.z * (1.0 + k);
  h += mesoDisp(p, 1.0 - smoothstep(0.03, 0.12, q));
  ${nearActive() ? '  h += nearDisp(p, h, q);\n' : ''}  let w = vec3f(p.x, h, p.y);
  return VO(hostClip(w), w);
}

struct Fr { p: vec2f, dx: vec2f, dy: vec2f, fp: f32, ca: vec2f, cb: vec2f, cw: f32, par: vec2f };
var<private> fr: Fr;
fn hsh2(c: vec2f, s: f32) -> vec2f {
  let i = bitcast<vec2u>(vec2i(c)); var h = (i.x * 1597334677u) ^ (i.y * 3812015801u) ^ (u32(s) * 2654435769u);
  h = (h ^ (h >> 16u)) * 0x7feb352du; h = (h ^ (h >> 15u)) * 0x846ca68bu; h ^= h >> 16u;
  return vec2f(vec2u(h, h >> 12u) & vec2u(4095u)) / 4095.0;
}
fn hexSetup(q: vec2f, R: f32) {
  let g = q / R; let sk = vec2f(g.x - 0.57735027 * g.y, 1.1547005 * g.y); let b = floor(sk); let f = sk - b;
  let z = 1.0 - f.x - f.y;
  let up = z < 0.0; let sg = select(1.0, -1.0, up); let o1 = select(0.0, 1.0, up);
  let c0 = b + o1; let c1 = b + select(vec2f(1, 0), vec2f(0, 1), up); let c2 = b + select(vec2f(0, 1), vec2f(1, 0), up);
  let w = vec3f(z * sg, f.x * sg + o1, f.y * sg + o1);
  var A = c0; var B = c1; var wa = w.x; var wb = w.y;
  if (w.y > w.x) { A = c1; B = c0; wa = w.y; wb = w.x; }
  if (w.z > wa) { B = A; wb = wa; A = c2; wa = w.z; } else if (w.z > wb) { B = c2; wb = w.z; }
  fr.ca = A; fr.cb = B; fr.cw = 0.5 - (wa - wb) * 6.0;
}
struct Mt { c: vec3f, h: f32, g: vec2f, ao: f32, sh: f32, r: f32 };
fn hb(w: f32, ha: f32, hb_: f32, soft: f32) -> f32 {
  let d = clamp((hb_ - ha) * 0.9, -0.6, 0.6); return smoothstep(-soft, soft, (w * 2.0 - 1.0) * (0.6 + soft) + d);
}
fn mixM(a: Mt, b: Mt, w: f32) -> Mt {
  return Mt(mix(a.c, b.c, w), mix(a.h, b.h, w), mix(a.g, b.g, w), mix(a.ao, b.ao, w), mix(a.sh, b.sh, w), mix(a.r, b.r, w));
}
fn tap(m: i32, off: vec2f) -> Mt {
  let k = MAT[m].x; let uv = (fr.p + fr.par) * k + off;
  let a = textureSampleGrad(tA, sRep, uv, m, fr.dx * k, fr.dy * k);
  let d = textureSampleLevel(tD, sRep, uv, m, max(log2(fr.fp * k * LIBD) + 0.6, 0.0));
  return Mt(a.rgb * a.rgb * GAIN[m], a.a, decG(d.xy), d.z, d.w, MAT[m].z);
}
fn mat(m: i32, full: bool) -> Mt {
  let s = f32(m * 7 + 1);
  var a = tap(m, hsh2(fr.ca, s));
  if (full && fr.cw > 0.0) {
    let b = tap(m, hsh2(fr.cb, s)); a = mixM(a, b, hb(fr.cw, a.h, b.h, 0.2 + saturate(fr.fp * 20.0)));
  }
  return a;
}
fn parallax(m: i32, v: vec3f, amt: f32) {
  let k = MAT[m].x; let off = hsh2(fr.ca, f32(m * 7 + 1));
  let depth = min(MAT[m].y, 0.02) * amt * smoothstep(0.25, 0.6, v.y);
  let tv = v.xz / max(v.y, 0.5) * depth;
  let lod = max(log2(fr.fp * k * LIBN), 0.0) + 0.5;
  if (depth < 0.0005) { return; }
  let o0 = (fr.p + tv * 0.5) * k + off; let st = tv * k;
  var t0 = 0.0; var d0 = 1.0 - textureSampleLevel(tA, sRep, o0, m, lod).a; var hit = 1.0;
  for (var i = 1; i <= 6; i++) {
    let t1 = f32(i) / 6.0; let d1 = (1.0 - t1) - textureSampleLevel(tA, sRep, o0 - st * t1, m, lod).a;
    if (d1 < 0.0) { hit = mix(t0, t1, saturate(d0 / max(d0 - d1, 1e-4))); break; }
    t0 = t1; d0 = d1;
  }
  fr.par = tv * (0.5 - hit);
}

struct Pick { a: i32, b: i32, w: f32 };
fn over(pk: ptr<function, Pick>, m: i32, c: f32) {
  if (c <= 0.02) { return; }
  if ((*pk).w > 0.5) { (*pk).a = (*pk).b; }
  if (c >= 0.98) { (*pk).a = m; (*pk).b = m; (*pk).w = 0.0; return; }
  (*pk).b = m; (*pk).w = c;
}

struct Ctl { g: vec4f, m0: vec4f, m1: vec4f };
fn ctlAt(p: vec2f, l: i32, fp: f32) -> Ctl {
  let uv = gUV(p, l); let lod = max(log2(fp / T.grid[l].w), 0.0);
  return Ctl(textureSampleLevel(tG, sCl, uv, l, lod), textureSampleLevel(tM0, sCl, uv, l, lod), textureSampleLevel(tM1, sCl, uv, l, lod));
}

struct TS { alb: vec3f, n: vec3f, n0: vec3f, rough: f32, ao: f32, sh: f32, rock: f32 };
fn meanM(P: Pick) -> Mt {
  return Mt(mix(MEAN[P.a], MEAN[P.b], P.w), 0.5, vec2f(0), mix(MAT[P.a].w, MAT[P.b].w, P.w), 0.92, mix(MAT[P.a].z, MAT[P.b].z, P.w));
}

${nearActive() ? '' : NEAR_STUB}
fn shadeTerrain(w: vec3f, dpx: vec3f, dpy: vec3f, cheap: bool) -> TS {
  ${nearActive() ? '  return nearShade(w, dpx, dpy, cheap);' : '  return shadeLib(w, dpx, dpy, cheap);'}
}

fn shadeLib(w: vec3f, dpx: vec3f, dpy: vec3f, cheap: bool) -> TS {
  let p = w.xz; let cam = hostCam(); let V = normalize(cam - w);
  fr.p = p; fr.dx = dpx.xz; fr.dy = dpy.xz; fr.par = vec2f(0);
  let lx = length(fr.dx); let ly = length(fr.dy);
  let lim = max(min(lx, ly) * 3.0, 1e-5);
  fr.dx *= min(1.0, lim / max(lx, 1e-6)) * 0.85; fr.dy *= min(1.0, lim / max(ly, 1e-6)) * 0.85;
  fr.fp = max(min(lx, ly), max(lx, ly) * 0.2);
  let fp = fr.fp;

  var l = 0; var C: Ctl;
  for (var i = NG - 1; i > 0; i--) { if (gIn(gUV(p, i)) > 0.0) { l = i; break; } }
  C = ctlAt(p, l, fp);
  if (l > 0) {
    let e = smoothstep(0.0, 0.06, gIn(gUV(p, l)));
    if (e < 1.0) {
      let D = ctlAt(p, l - 1, fp); C = Ctl(mix(D.g, C.g, e), mix(D.m0, C.m0, e), mix(D.m1, C.m1, e));
    }
  }

  let nxz = C.g.xy * 2.0 - 1.0; let n0 = vec3f(nxz.x, sqrt(max(1.0 - dot(nxz, nxz), 0.02)), nxz.y);
  let far = smoothstep(0.02, 0.2, fp);
  let k2 = MESO * 0.23;
  var s0 = vec4f(0.5, 0.5, 0.5, 0.0); var s2 = vec4f(0.5, 0.5, 0.5, 0.0);
  let mlod = log2(max(fp * MESO * 2048.0, 1.0));
  if (mlod < 7.0) { s0 = textureSampleGrad(tS0, sRep, p * MESO, fr.dx * MESO, fr.dy * MESO); }
  s2 = textureSampleLevel(tS0, sRep, p * k2 + 0.37, max(mlod - 2.1, 0.0));
  let brk = (s0.b - 0.5) * 0.8 + (s2.b - 0.5) * 0.6;
  let field = (C.m0.r - 0.5) * 0.8;
  let ew = 0.025 + far * 0.06 + 0.03 * (1.0 - smoothstep(0.004, 0.012, fp));
  let rockC = smoothstep(-ew, ew, field + brk * 0.22 * (1.0 - far * 0.6) * (1.0 - smoothstep(0.3, 0.4, abs(field))));
  let lead = abs(C.m0.g - 0.5) * 2.0;
  let calm = (1.0 - smoothstep(0.006, 0.015, fp)) * smoothstep(0.36, 0.7, C.m0.g);
  let tone = saturate(C.m0.g + (s0.g - 0.5) * kContrast() * (0.75 - 0.4 * lead) * (1.0 - 0.45 * calm) + (s2.g - 0.5) * 0.12);
  let shore = C.m1.a; let path = C.m1.b; let soil = C.m1.g;
  let verge = smoothstep(0.02, 0.3, path); let tread = saturate((path - 0.3) / 0.7);
  let dry = max(C.m1.r, verge * 0.85);
  let wet = 1.0 - smoothstep(0.1, 0.4, w.y + (s0.b - 0.5) * 0.3 + (s2.g - 0.5) * 0.3);

  var R = Pick(M_LICHEN, M_LICHEN, 0.0); var Gd = Pick(M_TURF, M_TURF, 0.0);
  if (rockC > 0.0) {
    let tl = tone * 2.0;
    if (tl < 1.0) {
      R = Pick(M_LICHENDARK, M_LICHEN, smoothstep(0.55, 0.85, tl));
    } else {
      R = Pick(M_LICHEN, M_LICHENPALE, smoothstep(0.3, 0.6, tl - 1.0));
    }
    over(&R, M_GRANITE, smoothstep(0.35, 0.6, tread * 0.8 + brk * 0.5 * saturate(tread * 4.0)));
    over(&R, M_SHORE, smoothstep(0.45, 0.65, shore + brk * 0.6 + (0.5 - tone) * -0.3));
    over(&R, M_WET, smoothstep(0.2, 0.5, wet + (1.0 - smoothstep(0.25, 0.7, w.y + brk)) * 0.6));
  }
  if (rockC < 1.0) {
    Gd = Pick(M_TURF, M_DRYTURF, smoothstep(0.3, 0.7, dry + brk * 0.6));
    over(&Gd, M_LITTER, smoothstep(0.4, 0.6, soil + brk * 0.6));
    over(&Gd, M_GRIT, smoothstep(0.4, 0.6, tread + brk * 0.7 * saturate(tread * 4.0)));
  }
  var P = Gd; if (rockC > 0.5) { P = R; }
  let crop = smoothstep(0.22, 0.62, C.m0.a + (s0.g - 0.5) * 0.9 * saturate(C.m0.a * 4.0));
  if (rockC > 0.03 && rockC < 0.97 && crop <= 0.02) {
    P = Pick(select(Gd.a, Gd.b, Gd.w > 0.5), select(R.a, R.b, R.w > 0.5), rockC);
  } else {
    over(&P, M_MOSS, smoothstep(0.38, 0.55, C.m0.b + (s0.b - 0.5) * 0.9 * saturate(C.m0.b * 4.0)) * (1.0 - smoothstep(0.2, 0.5, shore)));
    over(&P, M_STONECROP, crop);
  }

  var m: Mt;
  var detail = 1.0 - smoothstep(0.025, 0.06, fp);
  if (cheap) { detail = 0.0; }
  if (detail <= 0.0) { m = meanM(P); }
  else {
    hexSetup(p, 1.3);
    let near = 1.0 - smoothstep(0.002, 0.005, fp);
    if (near > 0.0 && T.tune.z > 0.0) { parallax(select(P.a, P.b, P.w > 0.5), V, near * T.tune.z); }
    let full = fp < 0.008;
    if (P.w <= 0.02 || P.a == P.b) { m = mat(P.a, full); }
    else if (P.w >= 0.98) { m = mat(P.b, full); }
    else if (P.a == M_TURF && P.b == M_DRYTURF) {
      let lead = P.w > 0.5; let id = select(P.a, P.b, lead); m = mat(id, full);
      m.c *= mix(MEAN[P.a], MEAN[P.b], P.w) / MEAN[id];
    }
    else { let a = mat(P.a, false); let b = mat(P.b, false);
      let il = 1.0 - smoothstep(0.004, 0.012, fp);
      m = mixM(a, b, hb(P.w, a.h + il * (a.h - 0.5) * 1.2, b.h + il * (b.h - 0.5) * 1.2, 0.12 + far + 0.08 * il));
    }
    if (detail < 1.0) { m = mixM(meanM(P), m, detail); }
  }

  let isRock = rockC;
  var s1 = vec4f(0.5, 0.5, 1.0, 1.0);
  if (!cheap && mlod < 6.0) { s1 = textureSampleLevel(tS1, sRep, p * MESO, mlod + 0.5); }
  let crack = s0.a * isRock * (1.0 - 0.5 * calm);
  let g = (m.g + decG(s1.xy) * mix(0.5, 1.2, isRock)) * kBump();
  var alb = m.c * (1.0 + (s2.g - 0.5) * 0.18 + (s0.g - 0.5) * 0.3 * (1.0 - isRock * 0.5));
  alb *= 1.0 - crack * 0.6;
  let pure = 1.0 - max(smoothstep(0.4, 0.7, shore), smoothstep(0.4, 0.7, tread));
  alb *= mix(1.0, 0.78 + 0.44 * tone, isRock * pure * detail * (1.0 - 0.3 * calm));
  alb *= mix(1.0, 0.7 + 0.6 * tone, isRock * smoothstep(0.4, 0.7, shore));
  let lost = 1.0 - detail;
  if (lost > 0.0) {
    let lich = mix(mix(MEAN[M_LICHENDARK] * 1.25, MEAN[M_LICHEN], smoothstep(0.1, 0.5, tone)), MEAN[M_LICHENPALE] * 0.92, smoothstep(0.5, 0.95, tone)) * (0.85 + 0.3 * s2.b);
    var farc = mix(lich, MEAN[M_GRANITE], tread * 0.7);
    farc = mix(farc, MEAN[M_SHORE] * (0.75 + 0.5 * tone) * (0.9 + 0.2 * s2.b), smoothstep(0.3, 0.8, shore));
    farc = mix(farc, MEAN[M_WET] * 1.3, smoothstep(0.2, 0.6, wet + (1.0 - smoothstep(0.25, 0.7, w.y + brk)) * 0.6));
    var gnd = mix(MEAN[M_TURF], MEAN[M_DRYTURF], smoothstep(0.2, 0.8, dry + brk * 0.5)) * (0.8 + 0.4 * s2.b);
    gnd = mix(gnd, MEAN[M_LITTER], smoothstep(0.3, 0.7, soil + brk * 0.5));
    gnd = mix(gnd, MEAN[M_GRIT], saturate(tread + brk * 0.5 * saturate(tread * 4.0)));
    var fc = mix(gnd, farc, rockC);
    fc = mix(fc, MEAN[M_MOSS], smoothstep(0.35, 0.6, C.m0.b) * 0.8);
    fc = mix(fc, MEAN[M_STONECROP], smoothstep(0.35, 0.6, C.m0.a) * 0.6);
    fc *= (1.0 - crack * 0.6) * (1.0 + (s0.g - 0.5) * 0.35);
    alb = mix(fc, alb, detail);
  }
  alb *= mix(kGround(), kGain(), isRock) * kTint();
  let cn = kCanopy(p); alb = mix(alb, cn.rgb, cn.a * (1.0 - isRock * 0.7));

  var n = normalize(n0 + vec3f(-g.x, 0.0, -g.y));
  let nv = dot(n, V); if (nv < 0.08) { n = normalize(n + V * (0.08 - nv)); }
  var rough = mix(max(m.r, 0.85 * isRock * (1.0 - wet)), 0.95, far * 0.5);
  let wt = wet * isRock;
  alb = mix(alb, alb * 0.8, wt);
  rough = mix(rough, 0.35 + 0.3 * s0.b, wt * (1.0 - smoothstep(0.0, 0.3, w.y)));
  let cav = kCavity();
  let ao = saturate(1.0 - (1.0 - C.g.z * mix(1.0, m.ao, 0.8) * mix(1.0, s1.z, isRock) * (1.0 - crack * 0.6)) * cav);
  alb *= mix(1.0, 0.55 + 0.45 * C.g.z, isRock);
  let sh = min(mix(1.0, C.g.w, 0.9), saturate(1.0 - (1.0 - mix(1.0, m.sh, 0.8) * mix(1.0, s1.w, isRock * 0.8)) * cav));
  if (T.lod.z > 0.5) {
    alb = select(vec3f(C.g.w, C.g.z, s0.g), vec3f(C.m0.g, rockC, tone), T.lod.z < 1.5);
    if (T.lod.z > 2.5) { alb = vec3f(f32(P.a) / 12.0, f32(P.b) / 12.0, P.w); }
  }
  return TS(alb, n, n0, rough, ao, sh, isRock);
}
`;
}
