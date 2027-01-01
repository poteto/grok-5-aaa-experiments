import { TEX } from '../mesh.js';
import { HALF } from '../shape.js';
import { HIDE, NOISE_WGSL, GILL_WGSL } from '../body-hide.js';
import { MARKS } from '../skin.wgsl.js';
import { GEN_WGSL } from './gen.wgsl.js';
import { FINE_WGSL, FINE_TILE, FINE_RES } from './fine.wgsl.js';

const f = (v) => (+v).toFixed(5);
export const GAIN = { belly: 1.0, back: 1.0, slope: 1.6, tone: 1.15, gill: 0.85, form: 0.85, most: 0.5 };

export const VS = `
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VO; o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}`;

const HEAD = `
@group(0) @binding(0) var<storage, read> plan: array<vec4f>;
@group(0) @binding(1) var<uniform> skinU: vec4f;
@group(0) @binding(2) var<storage, read> hideBuf: array<u32>;
@group(0) @binding(3) var<storage, read> marks: array<vec4f>;
@group(0) @binding(4) var<uniform> genU: vec4f;   //
fn gillA(i: i32) -> vec4f { return marks[i]; }
fn gillB(i: i32) -> vec4f { return marks[i + 10]; }
fn hideByte(i: u32) -> f32 { return f32((hideBuf[i >> 2u] >> ((i & 3u) * 8u)) & 255u) / 255.0; }
fn planAt(x: f32) -> vec4f {
  let n = f32(arrayLength(&plan) - 1u);
  let t = clamp((x / 1.8) * 0.5 + 0.5, 0.0, 1.0) * n;
  let i = u32(floor(t)); let i2 = min(i + 1u, u32(n));
  return mix(plan[i], plan[i2], t - floor(t));
}
const TX = vec4f(${f(TEX.x0)}, ${f(TEX.x1)}, ${f(TEX.z0)}, ${f(TEX.z1)});
const TEXEL = ${f((TEX.x1 - TEX.x0) / 2048)};
fn toRest(uv: vec2f) -> vec2f { return vec2f(mix(TX.x, TX.y, uv.x), mix(TX.w, TX.z, uv.y)); }
fn toTex(p: vec2f) -> vec2f { return vec2f((p.x - TX.x) / (TX.y - TX.x) * 2048.0, (TX.w - p.y) / (TX.w - TX.z) * 1024.0); }
fn markT(c: vec2i, part: u32, plane: u32) -> f32 {
  let q = clamp(c, vec2i(0), vec2i(2047, 1023)) + vec2i(0, i32(part) * 1024);
  return hideByte(u32(q.y * 2048 + q.x) + plane * 4194304u);
}
fn markAt(p: vec2f, part: u32, plane: u32) -> f32 {
  let t = toTex(p) - 0.5; let i = vec2i(floor(t)); let u = t - floor(t);
  return mix(mix(markT(i, part, plane), markT(i + vec2i(1, 0), part, plane), u.x), mix(markT(i + vec2i(0, 1), part, plane), markT(i + vec2i(1, 1), part, plane), u.x), u.y);
}
//
fn markNear(p: vec2f, part: u32) -> f32 {
  if (part == 1u && (abs(p.x) > 1.1 || p.y > 0.65 || p.y < -0.85)) { return 0.0; }
  let c = vec2i(toTex(p));
  var s = 0.0;
  for (var k = 0; k < 12; k++) {
    let a = f32(k) * 2.39996; let r = 8.0 + 30.0 * sqrt((f32(k) + 0.5) / 12.0);
    s += markT(c + vec2i(vec2f(cos(a), sin(a)) * r), part, 0u);
  }
  return s / 12.0;
}
`;

export const GEN_PASS =
  VS +
  HEAD +
  GEN_WGSL +
  NOISE_WGSL +
  GILL_WGSL +
  `
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
fn soft(p: vec2f, part: u32, r: f32) -> f32 {
  var s = markAt(p, part, 0u) * 2.0;
  for (var k = 0; k < 6; k++) { let a = f32(k) * 1.0472; s += markAt(p + r * vec2f(cos(a), sin(a)), part, 0u); }
  return s / 8.0;
}
@fragment fn fs(i: VO) -> O {
  let part = select(0u, 1u, i.uv.y >= 0.5);
  let p = toRest(vec2f(i.uv.x, fract(i.uv.y * 2.0)));
  let g = skinGen(p, TEXEL, part);
  let c = vec2i(i.pos.xy) - vec2i(0, i32(part) * 1024);
  var cover = 0.0; var strength = 0.0;
  let m0 = markT(c, part, 0u);
  if (part == 1u) {
    if (abs(p.x) < 1.1 && p.y < 0.65 && p.y > -0.85) {
      strength = 0.45;
      let wide = soft(p, 1u, 0.008);
      if (wide > 0.002 || m0 > 0.0) {
        //
        let q = p + genU.x;
        let w = (vec2f(sdF(q * 35.0, 2), sdF(q * 35.0 + 3.7, 2)) - 0.5) * 0.009;
        let s = soft(p + w, 1u, 0.006);
        let lobe = (sdF(q * 55.0, 3) - 0.5) * 0.5;
        cover = clamp(s + lobe * (1.0 - abs(s * 2.0 - 1.0)), 0.0, 1.0);
        //
        var st = 0.0; var ws = 0.0;
        for (var k = 0; k < 13; k++) {
          let a = f32(k) * 2.39996; let o = vec2i(vec2f(cos(a), sin(a)) * 1.0 * f32(k) * 0.8);
          let m = markT(c + o, 1u, 0u);
          st += m * markT(c + o, 1u, 1u); ws += m;
        }
        if (ws > 0.0) { strength = st / ws; }
        let Gl = gillAt(p, 0.002, 0.0);
        cover *= 1.0 - clamp(Gl.open * 2.0 + Gl.hz, 0.0, 1.0);
      }
      if (g.fleck > cover) { strength = mix(strength, 0.3, saturate((g.fleck - cover) * 3.0)); cover = g.fleck * 0.85; }
    }
  } else {
    let wide = soft(p, 0u, 0.012);
    cover = m0;
    if (wide > 0.01) {
      let q = p + genU.x;
      let w = (vec2f(sdF(q * 16.0, 3), sdF(q * 16.0 + 3.7, 3)) - 0.5) * 0.03;
      let s = soft(p + w, 0u, 0.010);
      let lobe = (sdF(q * 18.0 + w * 20.0, 3) - 0.5) * 0.6;
      let v = s + lobe * (1.0 - abs(s * 2.0 - 1.0)) * 1.2;
      cover = mix(s, smoothstep(0.18, 0.72, v) * 0.9, 0.55);
      //
      cover = mix(m0, cover, smoothstep(0.08, 0.25, wide));
    }
  }
  var o: O;
  o.a = vec4f(g.height, g.tone, g.gloss, g.edge);
  o.b = vec4f(g.mark, g.fleck, cover, strength);
  return o;
}`;

export const MIX_PASS =
  VS +
  HEAD +
  NOISE_WGSL +
  `
@group(0) @binding(5) var srcC: texture_2d<f32>;
@group(0) @binding(6) var srcN: texture_2d<f32>;
@group(0) @binding(7) var gA: texture_2d<f32>;
@group(0) @binding(8) var gB: texture_2d<f32>;
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
fn cl(c: vec2i, y0: i32) -> vec2i { return vec2i(clamp(c.x, 0, 2047), clamp(c.y, y0, y0 + 1023)); }
fn hAt(c: vec2i, y0: i32) -> f32 { return textureLoad(gA, cl(c, y0), 0).x; }
//
//
fn formAt(c: vec2i, y0: i32, p: vec2f) -> f32 {
  let h = hAt(c, y0);
  let ax = abs(p.x);
  let gill = smoothstep(0.06, 0.14, ax) * (1.0 - smoothstep(0.40, 0.50, ax)) * smoothstep(-0.14, -0.04, p.y) * (1.0 - smoothstep(0.46, 0.54, p.y));
  let inner = mix(mix(11.0, 16.0, smoothstep(0.55, 0.8, ax)), 6.0, gill);
  var avg = 0.0; var g = vec2f(0.0); var hc = h * 2.0;
  for (var k = 0; k < 12; k++) {
    let a = f32(k) * 0.5236 + 0.26; let d = vec2f(cos(a), sin(a));
    let r = select(34.0, 20.0, (k & 1) == 0) * mix(1.0, 1.35, smoothstep(0.55, 0.8, ax));
    let v = hAt(c + vec2i(d * r), y0);
    avg += v; g += d * (v - h) / r;
    hc += hAt(c + vec2i(d * inner), y0) * 0.5;
  }
  avg /= 12.0; hc /= 8.0; g /= 6.0;
  //
  let L = normalize(vec2f(0.5000 * sign(p.x), 0.8500));
  let lit = -dot(vec2f(g.x, -g.y), L) / 0.0018;
  //
  let pl = planAt(p.x); let ch = clamp((pl.x - p.y) / max(pl.x - pl.y, 0.03), 0.0, 1.0);
  let calm = mix(0.6, 1.0, smoothstep(0.04, 0.22, ax)) * mix(1.0, mix(0.55, 1.0, smoothstep(0.12, 0.3, ch)), smoothstep(0.5, 0.8, ax)) * mix(1.0, 0.85, smoothstep(0.6, 0.9, ax));
  let v = (hc - avg) * 85.0000 + lit * 3.0000;
  let most = ${f(GAIN.most)};
  return most * tanh(v * mix(${f(GAIN.form)} * calm, ${f(GAIN.gill)}, gill) / most);
}
//
fn washAt(p: vec2f, sd: f32) -> vec2f {
  let ax = abs(p.x); let pl = planAt(p.x); let ch = max(pl.x - pl.y, 0.02);
  let cc = clamp((pl.x - p.y) / ch, 0.0, 1.0);
  let q = p + vec2f(sd * 3.1, sd * 1.7);
  let wn = hFbm(q * 4.0, 4) - 0.5; let wn2 = hFbm(q * 14.0 + 3.0, 3) - 0.5;
  let s = ax / ${f(HALF)};
  let reach = smoothstep(0.38, 0.92, s);
  let band = (0.07 + 0.34 * reach * reach + 0.5 * smoothstep(0.82, 1.0, s)) * (1.0 + 0.8 * wn + 0.4 * wn2);
  let gate = smoothstep(0.36, 0.6, s + 0.06 * wn) * mix(0.75, 1.0, reach);
  return vec2f(clamp((cc - (1.0 - 2.0 * band)) / (1.55 * band), 0.0, 1.0), gate);
}
@fragment fn fs(i: VO) -> O {
  let c = vec2i(i.pos.xy);
  let top = c.y < 1024; let y0 = select(1024, 0, top);
  let p = toRest(vec2f(i.uv.x, fract(i.uv.y * 2.0)));
  let C0 = textureLoad(srcC, c, 0); let N0 = textureLoad(srcN, c, 0);
  let A = textureLoad(gA, c, 0); let B = textureLoad(gB, c, 0);
  let dx = (TX.y - TX.x) / 2048.0; let dz = (TX.w - TX.z) / 1024.0;
  //
  let sl = vec2f((hAt(c + vec2i(1, 0), y0) - hAt(c - vec2i(1, 0), y0)) / (2.0 * dx), (hAt(c - vec2i(0, 1), y0) - hAt(c + vec2i(0, 1), y0)) / (2.0 * dz));
  //
  var avg = 0.0;
  for (var k = 0; k < 8; k++) { let a = f32(k) * 0.7854; avg += hAt(c + vec2i(vec2f(cos(a), sin(a)) * 7.0), y0); }
  let rel = A.x - avg / 8.0;
  let cav = clamp(1.0 + min(rel, 0.0) * 45.0, 0.7, 1.0);
  var col = C0.rgb * C0.rgb;
  var alpha = C0.a; var extra = A.z;
  let tone = 1.0 + clamp(A.y * ${f(GAIN.tone)}, -0.6, 0.8);
  if (top) {
    let m0 = markT(c, 0u, 0u);
    let pale = vec3f(${f(MARKS.patch)}, ${f(MARKS.patch * 1.02)}, ${f(MARKS.patch * 1.02)});
    let dark = vec3f(0.044, 0.046, 0.051) * ${f(MARKS.ground)};
    //
    let ground = clamp((col - pale * m0) / max(1.0 - m0, 0.05), dark * 0.6, dark * 1.8);
    let g2 = mix(ground, dark, smoothstep(0.5, 0.9, m0));
    let grain = clamp(dot(col, vec3f(0.333)) / max(dot(mix(dark, pale, m0), vec3f(0.333)), 0.01), 0.85, 1.15);
    let nc = mix(g2, pale * grain, B.z);
    col = mix(col, nc, saturate(abs(B.z - m0) * 8.0));
    col *= mix(tone, 1.0 + (tone - 1.0) * 0.5, B.z) * genU.w;
    col = mix(col, vec3f(0.20, 0.20, 0.21), B.x * 0.3 * (1.0 - B.z));
    alpha = B.z;
  } else {
    let W = washAt(p, skinU.z);
    let w0 = clamp(W.x * W.x * (3.0 - 2.0 * W.x) * W.y * ${f(HIDE.margin)}, 0.0, 1.0) * 0.92;
    if (w0 > 0.001 || (W.y > 0.0 && W.x > 0.0)) {
      let band = vec3f(0.085, 0.088, 0.098);
      let under = clamp((col - band * w0) / max(1.0 - w0, 0.08), vec3f(0.2), vec3f(0.9));
      //
      let t = clamp(W.x + A.w * 0.5 * sqrt(sin(3.14159 * W.x)), 0.0, 1.0);
      let w1 = clamp(mix(smoothstep(0.0, 1.0, t), smoothstep(0.3, 0.7, t), 0.8) * W.y * ${f(HIDE.margin)}, 0.0, 1.0) * 0.92;
      col = mix(col, mix(under, band, w1), 1.0 - smoothstep(0.8, 0.9, w0));
    }
    let fm = formAt(c, y0, p);
    //
    let fs = fm * mix(1.0, 0.45, smoothstep(0.3, 0.7, B.z));
    col *= clamp(tone * (1.0 + fs), 0.35, 1.9) * genU.z;
    col = mix(col, col * vec3f(0.74, 0.72, 0.74), B.x * 0.8);
    //
    alpha = smoothstep(0.22, 0.74, B.z);
    extra = B.w;
  }
  var o: O;
  o.a = vec4f(sqrt(clamp(col, vec3f(0.0), vec3f(1.0))), alpha);
  let s0 = (N0.xy - 0.5) * 2.0;
  o.b = vec4f(clamp((s0 + sl * ${f(GAIN.slope)}) * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)), N0.z * cav, extra);
  return o;
}`;

export const FINE_PASS =
  VS +
  FINE_WGSL +
  `
@fragment fn fs(i: VO) -> @location(0) vec4f { return fineAt(i.uv); }`;

export const FINE_PACK =
  VS +
  `
@group(0) @binding(0) var src: texture_2d<f32>;
const N = ${FINE_RES};
fn at(c: vec2i) -> vec4f { return textureLoad(src, (c + N) % N, 0); }
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let e = ${(FINE_TILE / FINE_RES).toFixed(7)};
  let a = at(c);
  let s = vec2f(at(c + vec2i(1, 0)).x - at(c - vec2i(1, 0)).x, at(c + vec2i(0, 1)).x - at(c - vec2i(0, 1)).x) / (2.0 * e);
  return vec4f(clamp(s * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)), clamp(a.y * 0.5 + 0.5, 0.0, 1.0), clamp((a.z - 0.5) * 2.2 + 0.5, 0.0, 1.0));
}`;

export const MIP_PASS =
  VS +
  `
@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;
@fragment fn fs(i: VO) -> @location(0) vec4f { return textureSampleLevel(t, s, i.uv, 0.0); }`;
