import { AX, TU, TV, WARP } from './projection.js';
import { STAIN_WGSL } from '../lib/habitat-shade.js';
import { FLOOR_CANOPY as FC } from './canopy.js';
import { MON_ALBEDO, MON_LIGHT, MON_FUNCS, MON_PRE } from '../monument/look.js';
import { CRUST_FUNCS, CRUST_ALBEDO } from '../cover-crust.js';
import { TILE, RES, HRANGE, SRANGE, MICRO, MRES, BROAD, BRES, BRANGE } from './relief.js';

export const TBASE = 0x40000000;
export const GBASE = 0x60000000;
export const MAXI = 120000;
export const LOD = { k: 0.0085, smin: 0.015, end: 15.0, fade0: 14.0, far: 26.0, maxL: 4 };

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

const arr = (A) => `array<vec3f, 7>(${A.map((a) => `vec3f(${a.map((v) => v.toFixed(5)).join(', ')})`).join(', ')})`;

export const SHADOW = `
@vertex fn vsShadow(@location(0) p: vec3f) -> @builtin(position) vec4f { return shadowView.viewProj * vec4f(p, 1.0); }`;

export const MATERIAL = `
struct BV { p: vec3f, n: u32, l: u32, m: u32, c: u32, e: u32 };
@group(2) @binding(0) var tA: texture_2d<f32>;
@group(2) @binding(1) var tB: texture_2d<f32>;
@group(2) @binding(2) var tC: texture_2d<f32>;
@group(2) @binding(3) var tD: texture_2d<f32>;
@group(2) @binding(4) var tE: texture_2d<f32>;
@group(2) @binding(5) var tM: texture_3d<f32>;
@group(2) @binding(6) var<storage, read> verts: array<BV>;
@group(2) @binding(7) var<storage, read> idx: array<u32>;
@group(2) @binding(8) var<storage, read> inst: array<u32>;

const TILE = ${f(TILE)};
const TEXEL = ${f(TILE / RES)};
const HRANGE = ${f(HRANGE)};
const HZERO = 0.5;
const MICRO = ${f(MICRO)};

fn macroN(p: vec3f) -> vec4f {
  let i = floor(p); var t = p - i; t = t * t * (3.0 - 2.0 * t);
  return textureSampleLevel(tM, linearRepeat, (i + t + 0.5) / 32.0, 0.0);
}
const ROT = mat3x3f(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);

//
fn warpP(p: vec3f, m: vec4f) -> vec3f { return p + (m.xyz - 0.5) * ${f(WARP)}; }

//
const AX = ${arr(AX)};
const TU = ${arr(TU)};
const TV = ${arr(TV)};
struct Proj { i: vec3i, w: vec3f };
fn projW(N: vec3f, band: f32) -> Proj {
  var ax = AX;
  var i0 = 0; var i1 = 0; var i2 = 0; var d0 = -1.0; var d1 = -1.0; var d2 = -1.0; var d3 = -1.0;
  for (var k = 0; k < 7; k++) {
    let v = abs(dot(N, ax[k]));
    if (v > d0) { d3 = d2; d2 = d1; i2 = i1; d1 = d0; i1 = i0; d0 = v; i0 = k; }
    else if (v > d1) { d3 = d2; d2 = d1; i2 = i1; d1 = v; i1 = k; }
    else if (v > d2) { d3 = d2; d2 = v; i2 = k; }
    else if (v > d3) { d3 = v; }
  }
  let lo = max(d0 - band, d3);
  var w = max(vec3f(d0, d1, d2) - lo, vec3f(0.0)) / max(d0 - lo, 1e-4);
  w = w * w;
  var o: Proj; o.i = vec3i(i0, i1, i2); o.w = w / (w.x + w.y + w.z); return o;
}
fn projOf(N: vec3f) -> Proj { return projW(N, 0.06); }
fn projD(q: vec3f, a: i32) -> vec2f { var tu = TU; var tv = TV; return vec2f(dot(q, tu[a]), dot(q, tv[a])); }
fn projUV(q: vec3f, a: i32) -> vec2f { return projD(q, a) + vec2f(f32(a) * 0.371, f32(a) * 0.613); }
fn unproj(s: vec2f, a: i32) -> vec3f { var tu = TU; var tv = TV; return tu[a] * s.x + tv[a] * s.y; }

fn spacing(d: f32) -> f32 { return max(${f(LOD.smin)}, d * ${f(LOD.k)}); }
fn lodAt(d: f32, cell: f32) -> f32 {
  return min(min(log2(cell / spacing(d)), ${f(LOD.maxL)}), (${f(LOD.end)} - d) * 0.5);
}
fn dispFade(d: f32) -> f32 { return 1.0 - smoothstep(${f(LOD.fade0)}, ${f(LOD.far)}, d); }
//
fn dispLod(d: f32) -> f32 { return max(log2(spacing(d) * 2.0 / TEXEL), 0.0); }
//
fn hold(h: f32, free: f32) -> f32 { return mix(clamp(h - 0.02, -0.025, 0.0) * 0.6, h, free); }

//
fn gain(m: vec4f) -> f32 { return 0.7 + 0.4 * m.w; }

//
const BK = TILE / ${f(BROAD)};
const BRANGE = ${f(BRANGE)};
const BG = 0.6;
fn bigUV(uv: vec2f) -> vec2f { return vec2f(uv.y, -uv.x) * BK + 0.37; }
fn bigD(d: vec2f) -> vec2f { return vec2f(d.y, -d.x) * BK; }
fn tapH(q: vec3f, a: i32, lod: f32) -> f32 {
  let uv = projUV(q, a);
  let h = textureSampleLevel(tA, linearRepeat, uv, lod).x;
  let b = textureSampleLevel(tD, linearRepeat, bigUV(uv), max(lod - 3.2, 0.0)).x;
  return (h - HZERO) * HRANGE + (b - HZERO) * BRANGE * BG;
}
//
fn heightAt(q: vec3f, N: vec3f, lod: f32) -> f32 {
  let P = projW(N, 0.2); let qt = q / TILE;
  var h = tapH(qt, P.i.x, lod) * P.w.x;
  if (P.w.y > 0.0) {
    h += tapH(qt, P.i.y, lod) * P.w.y;
    if (P.w.z > 0.0) { h += tapH(qt, P.i.z, lod) * P.w.z; }
  }
  return h;
}

//
fn shadeAt(p: vec3f, N: vec3f, l: vec4f, mac: vec4f) -> f32 {
  let m3 = macroN(ROT * p * 0.07 + 5.0);
  return clamp((0.62 - l.y - N.y * 0.15 + l.z * 0.25 + (mac.x - 0.5) * 0.5 + (m3.y - 0.5) * 0.4) * 2.5, 0.0, 1.0);
}

//
const WROCK = 0.55;
fn vary(c: vec3f, p: vec3f, N: vec3f, mac: vec4f, tone: f32, form: f32, hgt: f32) -> vec3f {
  let mac2 = macroN(p * 1.1 + 11.0);
  let mac3 = macroN(ROT * p * 0.07 + 5.0);
  var alb = c * (0.68 + 0.68 * tone) * (0.85 + 0.3 * mac3.w) * (0.88 + 0.24 * mac2.y);
  alb *= mix(vec3f(1.08, 0.98, 0.95), vec3f(0.95, 1.04, 0.97), smoothstep(0.3, 0.7, mac2.z));
  //
  let dom = smoothstep(0.58, 0.64, mac.z * 0.7 + mac2.x * 0.4 + (hgt - 0.5) * 1.2 - 0.05);
  let lum = luminance(alb);
  alb = mix(alb, mix(vec3f(lum), alb, 0.6) * mix(vec3f(1.18, 0.97, 0.92), vec3f(1.0, 1.06, 0.95), mac3.z) * (0.8 + 0.45 * hgt), dom * 0.45);
  //
  let cm = macroN(ROT * p * 1.9 + 3.0);
  let edge = (hgt - 0.5) * 0.9;
  let cA = smoothstep(0.6, 0.66, cm.x + edge * 0.6);
  let cB = smoothstep(0.62, 0.68, cm.y + edge);
  alb *= mix(vec3f(1.03), vec3f(0.74, 0.78, 0.72), cA * 0.5);
  alb *= mix(vec3f(1.0), vec3f(1.22, 1.12, 1.06), cB * 0.4);
  let steep = 1.0 - smoothstep(0.3, 0.85, N.y);
  alb *= (1.0 + steep * (0.2 + 0.3 * smoothstep(0.5, 0.75, hgt)));
  //
  //
  let l2 = luminance(alb);
  let film = mix(vec3f(1.12, 0.98, 0.86), vec3f(1.04, 1.0, 0.9), smoothstep(0.35, 0.65, mac.y));
  alb = mix(alb, (l2 * 0.97) * film, WROCK);
  return alb;
}
fn broadTone(G2: vec4f) -> f32 { return mix(0.68, 1.36, smoothstep(0.32, 0.68, G2.x)); }

//
//
struct VO {
  @builtin(position) clip: vec4f,
  @location(0) p: vec3f,
  @location(1) @interpolate(perspective, centroid) n: vec4f,
  @location(2) @interpolate(perspective, centroid) l: vec4f,
  @location(3) @interpolate(perspective, centroid) m: vec4f,
  @location(4) @interpolate(perspective, centroid) g: vec4f,
  @location(5) st: vec4f,
  @location(6) cs: vec2f,
};
//
fn oldOf(c: u32) -> f32 { return f32((c >> 12u) & 15u) / 15.0; }
fn csOf(c: u32) -> f32 { return f32((c >> 8u) & 15u) / 15.0; }
${STAIN_WGSL}
${MON_FUNCS}
${CRUST_FUNCS}

fn key(v: vec3f) -> f32 { return v.x + v.y * 1.618 + v.z * 2.414; }

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  if (vi >= ${GBASE}u) {
    let v = verts[vi - ${GBASE}u];
    let va = unpack4x8snorm(v.n);
    let root = vec2f(bitcast<f32>(v.l), bitcast<f32>(v.m));
    let tip = bitcast<f32>(v.c); let eid = bitcast<f32>(v.e);
    let k = ${MAXI}u + ii * 16u;
    let ap = vec3f(bitcast<f32>(inst[k]), bitcast<f32>(inst[k + 1u]), bitcast<f32>(inst[k + 2u]));
    let size = bitcast<f32>(inst[k + 3u]);
    let nn = unpack4x8snorm(inst[k + 4u]);
    let up = normalize(nn.xyz);
    let l = unpack4x8unorm(inst[k + 5u]);
    let q = unpack4x8unorm(inst[k + 6u]);
    let end = bitcast<f32>(inst[k + 7u]);
    let fit = vec4f(bitcast<f32>(inst[k + 8u]), bitcast<f32>(inst[k + 9u]), bitcast<f32>(inst[k + 10u]), bitcast<f32>(inst[k + 11u]));
    let d = distance(ap, frame.camPos.xyz);
    let rf = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(up.y) > 0.9);
    let t0 = normalize(cross(rf, up)); let b0 = cross(t0, up);
    let an = q.x * 6.2832; let cs = cos(an); let sn = sin(an);
    let T = t0 * cs + b0 * sn; let Bt = b0 * cs - t0 * sn;
    let rw = (T * root.x + Bt * root.y) * size;
    let lx = dot(rw, t0); let lz = dot(rw, b0);
    let bend = clamp(fit.x * lx + fit.y * lz + 0.5 * (fit.z * lx * lx + fit.w * lz * lz), -0.5 * size, 0.5 * size);
    let foot = ap + rw + up * bend;
    let mac = macroN(ROT * foot * 0.23);
    let lod = dispLod(d);
    let wq = warpP(foot, mac);
    let pv = unpack4x8snorm(inst[k + 12u]); let pn = normalize(pv.xyz);
    let kind = i32(round(nn.w * 127.0));
    //
    let h0 = heightAt(wq, pn, lod + tip * 1.5 * step(0.5, select(0.0, 1.0, kind == 2 || kind == 5 || kind == 6)));
    let hh = hold(h0 * gain(mac) * pv.w, q.w) * dispFade(d);
    let er = fract(eid * 7.31 + q.y * 3.17);
    var on = 1.0; var resp = 0.5; var col = vec3f(0.0);
    let skin = kind == 2 || kind == 5 || kind == 6;
    if (kind != 6) {
      //
      let am = macroN(ROT * ap * 0.23);
      let auv = projUV(warpP(ap, am) / TILE, projOf(pn).i.x);
      let ash = shadeAt(ap, up, l, am);
      var C = textureSampleLevel(tB, linearRepeat, auv, 4.0);
      if (ash > 0.5) { C = textureSampleLevel(tC, linearRepeat, auv, 4.0); }
      let AG = textureSampleLevel(tD, linearRepeat, bigUV(auv), 1.0);
      col = vary(C.rgb * C.rgb * broadTone(AG), ap, up, am, q.z, 0.0, 0.6);
      resp = C.w;
      if (kind == 2) { on = smoothstep(0.25, 0.4, C.w) * (1.0 - smoothstep(0.6, 0.75, C.w)); }
      else if (kind == 5) { on = 1.0 - smoothstep(0.15, 0.3, C.w); }
      else if (kind == 4) { col = mix(col, vec3f(0.2, 0.168, 0.135) * (0.8 + 0.4 * q.z), 0.5); resp = 0.5; on = step(er, 0.8); }
      else { on = smoothstep(0.5, 0.8, C.w); }
    }
    let e2 = end * (0.9 + 0.1 * er);
    let fd = (1.0 - smoothstep(e2 * 0.6, e2, d)) * on;
    let sc = size * mix(0.7, 1.0, fd) * step(0.02, fd);
    let rel = (v.p.xz - root) * sc;
    let ly = v.p.y * size * fd - (1.0 - fd) * 0.02 - 0.004;
    let wp = foot + T * rel.x + Bt * rel.y + up * (hh + ly);
    let vn = normalize(va.xyz + vec3f(0.0, 1e-4, 0.0));
    let wn = T * vn.x + up * vn.y + Bt * vn.z;
    o.clip = frame.viewProj * vec4f(wp, 1.0);
    if (skin) {
      //
      let lift = max(ly, 0.0); let own = smoothstep(0.0, 0.5, tip) * fd;
      o.p = foot + T * rel.x + Bt * rel.y + up * lift;
      o.n = vec4f(normalize(mix(up, wn, 0.3 + 0.6 * own)), q.z);
      o.l = vec4f(l.x * va.w, l.y, l.z, 0.0); o.m = vec4f(l.w, 0.0, -1.0, 0.55);
      o.g = vec4f(normalize(mix(pn, wn, 0.75 * own)), hh + min(ly, 0.0));
      o.cs = vec2f((1.0 - smoothstep(0.3, 0.8, l.x)) * 0.6, 0.0);
      return o;
    }
    o.p = wp;
    o.n = vec4f(wn, resp);
    o.l = vec4f(l.xyz, f32(kind) + 2.0 + l.w * 0.9);
    o.m = vec4f(col, va.w);
    o.g = vec4f(up, tip);
    return o;
  }
  if (vi < ${TBASE}u) {
    let v = verts[vi];
    let n = unpack4x8snorm(v.n);
    var m = unpack4x8unorm(v.m); m.y = oldOf(v.m); o.cs = vec2f(csOf(v.m), 0.0);
    let nn = normalize(n.xyz); let pn = normalize(unpack4x8snorm(v.e).yzw);
    var hh = 0.0;
    let d = distance(v.p, frame.camPos.xyz);
    let fade = dispFade(d);
    if (fade > 0.0) {
      let mac = macroN(ROT * v.p * 0.23);
      hh = hold(heightAt(warpP(v.p, mac), pn, dispLod(d)) * gain(mac) * n.w, m.z) * fade;
    }
    o.clip = frame.viewProj * vec4f(v.p + nn * hh, 1.0);
    o.p = v.p; o.g = vec4f(pn, hh); o.n = vec4f(n.xyz, unpack4x8unorm(v.e).x); o.l = unpack4x8unorm(v.l); o.m = m; o.st = stainOf(v.c);
    if (ii == 1u) { o.m.y = 2.0; }
    return o;
  }
  let code = vi - ${TBASE}u;
  let K = i32(code >> 16u);
  var g = vec2i(i32((code >> 8u) & 255u), i32(code & 255u));
  let N1 = f32(1 << u32(K));
  let t = inst[ii] * 3u;
  let A = verts[idx[t]]; let B = verts[idx[t + 1u]]; let C = verts[idx[t + 2u]];
  let cell = cellOf(A.c);
  let cam = frame.camPos.xyz;

  //
  var gf = vec2f(g);
  var s = 1;
  for (var lv = K; lv > 0; lv--) {
    let odd = (g / s) & vec2i(1);
    if (odd.x == 0 && odd.y == 0) { s *= 2; continue; }
    let b = vec2f(g) / N1;
    let pp = A.p + (B.p - A.p) * b.x + (C.p - A.p) * b.y;
    let mo = clamp(f32(lv) - lodAt(distance(pp, cam), cell), 0.0, 1.0);
    if (mo <= 0.0) { break; }
    var dir = vec2i(odd.x, odd.y) * s;
    if (odd.x == 1 && odd.y == 1) { dir = vec2i(s, -s); }
    let g0 = g - dir; let g1 = g + dir;
    let b0 = vec2f(g0) / N1; let b1 = vec2f(g1) / N1;
    let k0 = key(A.p + (B.p - A.p) * b0.x + (C.p - A.p) * b0.y);
    let k1 = key(A.p + (B.p - A.p) * b1.x + (C.p - A.p) * b1.y);
    let gp = select(g1, g0, k0 < k1);
    gf = mix(vec2f(g), vec2f(gp), mo);
    if (mo < 1.0) { break; }
    g = gp; s *= 2;
  }
  let bb = gf / N1;
  let w = vec3f(1.0 - bb.x - bb.y, bb.x, bb.y);
  let p = A.p * w.x + B.p * w.y + C.p * w.z;
  let na = unpack4x8snorm(A.n).xyz; let nb = unpack4x8snorm(B.n).xyz; let nc = unpack4x8snorm(C.n).xyz;
  let n = normalize(na * w.x + nb * w.y + nc * w.z);
  let l = unpack4x8unorm(A.l) * w.x + unpack4x8unorm(B.l) * w.y + unpack4x8unorm(C.l) * w.z;
  var m = unpack4x8unorm(A.m) * w.x + unpack4x8unorm(B.m) * w.y + unpack4x8unorm(C.m) * w.z;
  m.y = oldOf(A.m) * w.x + oldOf(B.m) * w.y + oldOf(C.m) * w.z; o.cs = vec2f(csOf(A.m) * w.x + csOf(B.m) * w.y + csOf(C.m) * w.z, 0.0);
  let d = distance(p, cam);
  let fade = dispFade(d);
  let pn = normalize(unpack4x8snorm(A.e).yzw * w.x + unpack4x8snorm(B.e).yzw * w.y + unpack4x8snorm(C.e).yzw * w.z);
  var off = 0.0;
  if (fade > 0.0) {
    //
    let ph = -(na * dot(p - A.p, na) * w.x + nb * dot(p - B.p, nb) * w.y + nc * dot(p - C.p, nc) * w.z);
    let mac = macroN(ROT * p * 0.23);
    let h = heightAt(warpP(p, mac), pn, dispLod(d)) * gain(mac) * (unpack4x8snorm(A.n).w * w.x + unpack4x8snorm(B.n).w * w.y + unpack4x8snorm(C.n).w * w.z);
    off = (dot(ph, n) * 0.6 * mix(0.3, 1.0, m.z) + hold(h, m.z)) * fade;
  }
  o.clip = frame.viewProj * vec4f(p + n * off, 1.0);
  o.p = p; o.g = vec4f(pn, off); o.n = vec4f(n, unpack4x8unorm(A.e).x * w.x + unpack4x8unorm(B.e).x * w.y + unpack4x8unorm(C.e).x * w.z); o.l = l; o.m = m; o.st = stainOf(A.c) * w.x + stainOf(B.c) * w.y + stainOf(C.c) * w.z;
  return o;
}

@fragment fn fs(i: VO) -> @location(0) vec4f {
  let p = i.p;
  var N = normalize(i.n.xyz);
  let kind = i32(floor(i.l.w + 0.02)) - 2;
  let l = clamp(i.l, vec4f(0.0), vec4f(1.0));
  var m = clamp(i.m, vec4f(0.0), vec4f(1.0));
  if (i.m.y > 1.5) { m.y = 0.0; ${MON_PRE} }
  if (kind >= 0) { m = vec4f(clamp((i.l.w - f32(kind + 2)) / 0.9, 0.0, 1.0), 0.0, 1.0, 0.5); }
  let ao = l.x; let sky = l.y; let cav = l.z; let sed = l.w;
  let toCam = frame.camPos.xyz - p;
  let dist = length(toCam);
  let V = toCam / max(dist, 1e-3);
  let L = frame.sunDir.xyz;
  //
  let pd = p + select(vec3f(0.0), select(N, normalize(i.g.xyz), i.m.z < 0.0) * i.g.w, kind < 0);
  //
  //
  let fk = mix(0.8, 1.1, smoothstep(3.0, 9.0, dist)) * mix(1.6, 1.0, smoothstep(0.15, 0.6, abs(dot(N, V)))) / TILE;
  let fp = dist * 2.0 / (frame.resolution.y * frame.proj[1][1]); //
  //
  let qx0 = dpdx(pd) * fk; let qy0 = dpdy(pd) * fk; let qmin = 0.9 * fp / TILE;
  let qx = qx0 * max(1.0, qmin / max(length(qx0), 1e-9)); let qy = qy0 * max(1.0, qmin / max(length(qy0), 1e-9));
  let mac = macroN(ROT * p * 0.23);
  let mac2 = macroN(p * 0.9 + 11.0);
  
  var alb = vec3f(0.0); var occ = 0.0; var live = 0.0; var fuzzA = 0.0; var selfS = 0.0; var Nb = N;
  var Ns = N; var relief = 1.0; var wrap = 0.0; var calm = 0.0; var crevK = 1.0;
  let near = 1.0 - smoothstep(5.0, 10.0, dist);
  let farK = smoothstep(5.0, 14.0, dist);
  if (kind < 0) {
    let q = warpP(p, mac) / TILE;
    let sh = shadeAt(p, N, l, mac);
    //
    let pn = normalize(i.g.xyz);
    let Nq = normalize(mix(pn, N, 0.6 * (1.0 - smoothstep(0.85, 0.97, dot(pn, N)))));
    let P = projOf(Nq);
    var g = vec3f(0.0); var gb = vec3f(0.0); var hgt = 0.0; var ws = 0.0; var resp = 0.0; var bh = 0.0;
    let ms = TILE / MICRO;
    for (var k = 0; k < 3; k++) {
      let wa = P.w[k]; let a = P.i[k];
      if (wa <= 0.0) { break; }
      let uv = projUV(q, a); let dx = projD(qx, a); let dy = projD(qy, a);
      let A = textureSampleGrad(tA, linearRepeat, uv, dx, dy);
      let G2 = textureSampleGrad(tD, linearRepeat, bigUV(uv), bigD(dx), bigD(dy));
      var s = (A.zw - 0.5) * ${f(2 * SRANGE)};
      let t = smoothstep(0.44, 0.56, sh + (A.x - 0.5) * 1.2 * (1.0 - abs(sh * 2.0 - 1.0)));
      var C = vec4f(0.0);
      if (t < 1.0) { let B = textureSampleGrad(tB, linearRepeat, uv, dx, dy); C += vec4f(B.rgb * B.rgb, B.w) * (1.0 - t); }
      if (t > 0.0) { let B = textureSampleGrad(tC, linearRepeat, uv, dx, dy); C += vec4f(B.rgb * B.rgb, B.w) * t; }
      //
      var col = C.rgb * mix(1.02, broadTone(G2), mix(0.7, 1.0, farK)) * (1.0 + clamp((A.x - 0.52) * 1.6, -0.3, 0.3) * smoothstep(4.0, 10.0, dist));
      let sb = (G2.zw - 0.5) * ${f(2 * SRANGE)};
      s *= 1.0 + 0.5 * farK; let sbr = vec2f(-sb.y, sb.x) * mix(0.8, 1.5, farK);
      var oc = A.y * mix(0.5, 1.22, G2.y);
      let lv = smoothstep(0.5, 1.0, C.w);
      if (near > 0.0) {
        let D = textureSampleGrad(tE, linearRepeat, uv * ms, dx * ms, dy * ms);
        let rough = 1.0 - C.w * 0.6;
        s += (D.xy - 0.5) * 5.0 * rough * near * 0.5;
        col *= mix(1.0, mix(0.76 + 0.42 * D.z, 0.86 + 0.2 * D.w, lv), near);
        if (k == 0) {
          let lt = projD(L, a);
          let h1 = textureSampleLevel(tA, linearRepeat, uv + lt * (0.025 / TILE), 2.5).x;
          let h2 = textureSampleLevel(tA, linearRepeat, uv + lt * (0.07 / TILE), 3.5).x;
          let rise = max(dot(N, L), 0.05);
          let b1 = (h1 - A.x) * HRANGE - rise * 0.025; let b2 = (h2 - A.x) * HRANGE - rise * 0.07;
          selfS = clamp(max(b1, b2) * 60.0, 0.0, 1.0) * near;
        }
      }
      //
      let wb = wa * wa * wa * (0.2 + A.x * 1.6);
      alb += col * wb; g += unproj(s, a) * wb; gb += unproj(sbr, a) * wb; occ += oc * wb; hgt += A.x * wb; live += lv * wb; resp += C.w * wb; bh += G2.x * wb; ws += wb;
    }
    let iw = 1.0 / ws;
    alb *= iw; g *= iw; gb *= iw; occ *= iw; hgt *= iw; live *= iw; resp *= iw; bh *= iw;
    fuzzA = 1.0 - clamp(resp * 2.0, 0.0, 1.0);
    wrap = 0.2 * live;

    let form = m.w * 2.0 - 1.0;
    alb = vary(alb, p, N, mac, i.n.w, form, hgt);
    relief = (1.0 + form * 0.45) * (1.08 + 0.12 * farK);
    //
    if (i.st.w > 0.01 && !(i.m.y > 1.5)) {
      let sc = i.st.rgb / i.st.w; let sl = max(luminance(alb), 0.02);
      let amt = smoothstep(0.1, 0.9, i.st.w * 1.15 + (hgt - 0.5) * 1.2 + (mac2.z - 0.5) * 0.6);
      let film2 = sc * 0.55 * clamp(sqrt(sl / 0.13), 0.55, 1.6);
      alb = mix(alb, film2, amt * 0.6);
      wrap = max(wrap, amt * 0.15);
    }

    if (!(i.m.y > 1.5)) {
      let rec = saturate(max(smoothstep(0.1, 0.75, cav), (1.0 - smoothstep(-0.8, 0.1, form)) * 0.8));
      let broken = smoothstep(0.3, 0.62, mac.w + rec * 0.3);
      //
      let mute = monNear(dist); let bt = clamp((bh - 0.5) * 5.0, -1.5, 1.5);
      let fam = monMute(monFamily(p, (hgt - 0.5) * 1.5 + bt * 0.5), mute);
      alb = mix(alb, monHue(fam.x, fam.y) * luminance(alb), ${FC.warm.toFixed(3)}) * mix(1.0, fam.z * clamp(1.0 + 0.2 * bt, 0.7, 1.3), ${FC.vary.toFixed(3)} * (1.0 - 0.5 * mute));
      //
      let hol = 1.0 - smoothstep(0.3, 0.72, occ + (bh - 0.45) * 0.6);
      crevK = (1.0 - ${FC.crack.toFixed(3)} * hol * mix(0.55, 1.0, broken)) * (1.0 - ${FC.crease.toFixed(3)} * rec);
      crevK = mix(crevK, 1.0, 0.5 * mute);
    }
    alb = mix(alb, vec3f(0.24, 0.205, 0.165) * (0.5 + hgt), m.y * 0.5);
    //
    let high = smoothstep(1.0, 3.5, m.x * 4.0);
    let sd = smoothstep(0.5, 0.72, sed - 0.06 * high + (0.55 - hgt) * 1.5 + (0.55 - bh) * 0.8 + (mac2.w - 0.5) * 0.5);
    alb = mix(alb, vec3f(0.4, 0.37, 0.32) * (0.65 + 0.45 * occ), sd * 0.85);
    var gt = g - N * dot(g, N);
    let gbt = gb - N * dot(gb, N);
    //
    //
    let nvq = dot(Nq, V); let vq = V - Nq * nvq;
    let along = vq / max(length(vq), 1e-3);
    let obl = (1.0 - smoothstep(0.42, 0.85, nvq)) * mix(0.5, 1.0, 1.0 - smoothstep(0.6, 0.9, Nq.y));
    let ga = along * dot(gt, along);
    //
    calm = obl * (1.0 - smoothstep(0.15, 0.65, dot(N, L)));
    gt = (gt - ga) * (1.0 + 0.2 * obl) + ga * (1.0 - 0.95 * obl) + gbt - along * dot(gbt, along) * (0.6 * obl);
    crevK = mix(crevK, 1.0, 0.7 * sd);
    if (i.m.y > 1.5) {
${MON_ALBEDO}
    }
${CRUST_ALBEDO}
    Nb = normalize(N - gt * (1.0 - sd * 0.6));
  } else {
    //
    let an = abs(N);
    var T1 = vec3f(1.0, 0.0, 0.0); var T2 = vec3f(0.0, 1.0, 0.0);
    if (an.x > an.y && an.x > an.z) { T1 = vec3f(0.0, 0.0, 1.0); } else if (an.y > an.z) { T2 = vec3f(0.0, 0.0, 1.0); }
    let st = vec2f(dot(p, T1), dot(p, T2));
    let gl = max(log2(fp / (MICRO / ${f(MRES)})), 0.0);
    let D = textureSampleLevel(tE, linearRepeat, st / MICRO, gl);
    let E = textureSampleLevel(tA, linearRepeat, st / (TILE * 0.5), max(log2(fp / (TEXEL * 0.5)), 0.0));
    let tip = i.g.w; let resp = i.n.w;
    live = smoothstep(0.5, 1.0, resp);
    fuzzA = 1.0 - clamp(resp * 2.0, 0.0, 1.0);
    alb = i.m.rgb;
    let pat = mix(0.8 + 0.35 * D.z, 0.8 + 0.3 * D.w, live);
    alb *= pat * (0.8 + 0.35 * tip);
    let bump = mix(0.6, 0.3, resp);
    let sm = (D.xy - 0.5) * 5.0 * bump + (E.zw - 0.5) * ${f(2 * SRANGE)} * mix(0.4, 0.12, resp);
    let pert = T1 * sm.x + T2 * sm.y;
    Ns = normalize(i.g.xyz);
    //
    Nb = normalize(mix(Ns, N, 0.5 + 0.5 * smoothstep(0.0, 0.5, tip)) - (pert - N * dot(pert, N)));
    occ = i.m.w * mix(0.85, 1.05, E.y) * 0.85;
    relief = 1.08;
    wrap = 0.2 * live;
    crevK = ${(1.14).toFixed(3)} / ${FC.gain.toFixed(3)} * (1.0 - 0.35 * cav);
  }

  let nl0 = dot(Ns, L);
  let nl = max((mix(dot(Nb, L), nl0 + 0.05, 0.35 * calm) + wrap) / (1.0 + wrap), 0.0) * smoothstep(-0.15, 0.2, nl0);
  let sun = sunIrradiance(p);
  var col = vec3f(0.0);
  if (nl > 0.0) {
    let sh = sunShadow(p + Ns * 0.04, Ns);
    if (sh > 0.0) { col = alb * sun * causticFactor(p, Ns) * (sh * nl * (1.0 - 0.7 * selfS) * mix(0.55, 1.0, occ)); }
  }
  //
  //
  let shade = (1.0 - smoothstep(0.0, 0.25, luminance(col) / max(luminance(alb * sun), 1e-4))) * mix(0.5, 1.0, smoothstep(3.0, 9.0, dist));
  let aoS = mix(ao, 0.35 + 0.65 * ao, shade);
  let amb = ambientIrradiance(p, Nb) * (aoS * aoS * 0.4 + aoS * 0.6) * occ;
  let rise = m.x * 4.0;
  let wrapL = clamp(dot(Nb, L) * 0.6 + 0.55, 0.0, 1.0);
  let bounce = clamp(0.45 - Nb.y * 0.6, 0.0, 1.0) * (1.0 - 0.6 * smoothstep(0.5, 4.0, rise));
  let scat = clamp(0.55 + Nb.y * 0.6 + dot(Nb, L) * 0.25, 0.1, 1.3) * shade * 0.07;
  let fill = sun * (0.16 * wrapL * (0.4 + 0.6 * sky) + 0.12 * bounce + scat) * aoS * occ;
  let nv = clamp(dot(Nb, V), 0.0, 1.0);
  let fuzz = fuzzA * 0.35 * (1.0 - nv) * (1.0 - nv);
  col += alb * (amb + fill) * relief * (1.0 + fuzz);
  if (i.m.y > 1.5) {
${MON_LIGHT}
  } else {
    //
    if (kind < 0) { col += alb * (amb + fill) * relief * (monSky(Ns, Nb, L, ${FC.skyK.toFixed(3)}) - 1.0); }
    //
    let muteL = select(0.0, monNear(dist), kind < 0);
    col *= (1.0 - mix(${FC.depth.toFixed(3)}, 0.55, muteL) * clamp(i.cs.x, 0.0, 1.0)) * crevK * mix(${FC.gain.toFixed(3)}, 1.2, muteL);
  }
  return vec4f(applyMedium(col / PI, p), 1.0);
}
`;
