import { COMMON } from './common.js';
import { RAY } from './raster.js';
import { lensFinal } from './lens.js';
export const TAA =
  COMMON +
  RAY +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var cur: texture_2d<f32>;
@group(0) @binding(2) var hist: texture_2d<f32>;
@group(0) @binding(3) var gD: texture_2d<f32>;
@group(0) @binding(4) var gM: texture_2d<f32>;
@group(0) @binding(5) var linS: sampler;
@group(0) @binding(6) var o: texture_storage_2d<rgba16float, write>;
fn tm(c: vec3f) -> vec3f { let e = c * F.jit.w; return e / (1.0 + max(e.r, max(e.g, e.b))); }
fn itm(c: vec3f) -> vec3f { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3) / F.jit.w; }
fn ycc(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn rgb(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
fn sampleH(uv: vec2f) -> vec3f {
  let sz = F.res.xy; let sp = uv * sz; let tc = floor(sp - 0.5) + 0.5; let f = sp - tc;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let t0 = (tc - 1.0) / sz; let t3 = (tc + 2.0) / sz; let t12 = (tc + w2 / w12) / sz;
  var r = vec4f(0);
  r += vec4f(textureSampleLevel(hist, linS, vec2f(t12.x, t0.y), 0).rgb, 1) * w12.x * w0.y;
  r += vec4f(textureSampleLevel(hist, linS, vec2f(t0.x, t12.y), 0).rgb, 1) * w0.x * w12.y;
  r += vec4f(textureSampleLevel(hist, linS, t12, 0).rgb, 1) * w12.x * w12.y;
  r += vec4f(textureSampleLevel(hist, linS, vec2f(t3.x, t12.y), 0).rgb, 1) * w3.x * w12.y;
  r += vec4f(textureSampleLevel(hist, linS, vec2f(t12.x, t3.y), 0).rgb, 1) * w12.x * w3.y;
  return max(r.rgb / r.a, vec3f(0));
}
@compute @workgroup_size(8, 8) fn taa(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= F.res.x || f32(g.y) >= F.res.y) { return; }
  let pix = vec2i(g.xy); let mx = vec2i(F.res.xy) - 1;
  var m1 = vec3f(0); var m2 = vec3f(0); var c0 = vec3f(0); var acc = vec3f(0); var wacc = 0.0;
  var dmin = 2e9; var dp = pix;
  let jp = vec2f(F.jit.x, -F.jit.y) * 0.5 * F.res.xy;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let q = clamp(pix + vec2i(i, j), vec2i(0), mx);
    let c = tm(clamp(textureLoad(cur, q, 0).rgb, vec3f(0), vec3f(4000)));
    if (i == 0 && j == 0) { c0 = c; }
    let dd = vec2f(f32(i), f32(j)) - jp; let w = exp(-2.3 * dot(dd, dd)); acc += c * w; wacc += w;
    let y = ycc(c); m1 += y; m2 += y * y;
    let d = textureLoad(gD, q, 0).x; if (d < dmin) { dmin = d; dp = q; }
  } }
  let uv = (vec2f(g.xy) + 0.5) * F.res.zw;
  let filt = acc / wacc;
  if (F.camDelta.w > 0.5) { textureStore(o, pix, vec4f(itm(filt), 1)); return; }
  let mo = textureLoad(gM, dp, 0);
  let mv = -mo.xy;
  let huv = uv + mo.xy;
  if (any(huv < vec2f(0)) || any(huv > vec2f(1))) { textureStore(o, pix, vec4f(itm(filt), 1)); return; }
  let mean = m1 / 9.0; let sig = sqrt(max(m2 / 9.0 - mean * mean, vec3f(0)));
  let speed = length(mv * F.res.xy);
  let gam = mix(1.6, 1.0, clamp(speed / 4.0, 0.0, 1.0));
  let hraw = textureSampleLevel(hist, linS, huv, 0);
  var age = hraw.a;
  let h = ycc(tm(sampleH(huv))) - mean;
  let ext = sig * gam + 0.002;
  let u = abs(h / ext); let mu = max(u.x, max(u.y, u.z));
  let hc = select(h, h / mu, mu > 1.0);
  let still = F.volInv.w; //                                  
  age = min(age + 1.0, select(12.0, 32.0, still > 0.5));
  let alpha = max(max(1.0 / age, select(0.08, 0.03, still > 0.5)), saturate(textureLoad(gM, pix, 0).z));
  let res = mix(rgb(hc + mean), mix(c0, filt, 0.35), alpha);
  textureStore(o, pix, vec4f(itm(max(res, vec3f(0))), age));
}`;
export const BLOOM = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var add_: texture_2d<f32>;
fn tap(uv: vec2f) -> vec3f { return min(textureSampleLevel(src, s, uv, 0).rgb, vec3f(100)); }
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(dst); if (any(g.xy >= dim)) { return; }
  let uv = (vec2f(g.xy) + 0.5) / vec2f(dim); let t = 1.0 / vec2f(textureDimensions(src));
  var c = tap(uv) * 0.25;
  c += (tap(uv + t * vec2f(-1, -1)) + tap(uv + t * vec2f(1, -1)) + tap(uv + t * vec2f(-1, 1)) + tap(uv + t * vec2f(1, 1))) * 0.125;
  c += (tap(uv + t * vec2f(-2, 0)) + tap(uv + t * vec2f(2, 0)) + tap(uv + t * vec2f(0, -2)) + tap(uv + t * vec2f(0, 2))) * 0.0625;
  textureStore(dst, g.xy, vec4f(c, 1));
}
@compute @workgroup_size(8, 8) fn up(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(dst); if (any(g.xy >= dim)) { return; }
  let uv = (vec2f(g.xy) + 0.5) / vec2f(dim); let t = 1.0 / vec2f(textureDimensions(src));
  var c = vec3f(0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let w = f32((2 - abs(i)) * (2 - abs(j))) / 16.0; c += tap(uv + t * vec2f(f32(i), f32(j))) * w; } }
  textureStore(dst, g.xy, vec4f(c + textureLoad(add_, vec2i(g.xy), 0).rgb, 1));
}`;
export const FINAL = /* wgsl */ `
struct Fin { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f } //                                                      
@group(0) @binding(0) var<uniform> U: Fin;
@group(0) @binding(1) var img: texture_2d<f32>;
@group(0) @binding(2) var bl: texture_2d<f32>;
@group(0) @binding(3) var s: sampler;
@group(0) @binding(4) var<storage, read> glare: array<vec4f>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1); }
fn agxC(x: vec3f) -> vec3f { let x2 = x * x; let x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
fn agx(c0: vec3f) -> vec3f {
  let i = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  let o = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  var c = i * max(c0, vec3f(1e-10));
  c = (clamp(log2(c), vec3f(-12.47393), vec3f(4.026069)) + 12.47393) / 16.5;
  c = agxC(c);
  
  c = pow(max(c, vec3f(0)), vec3f(U.e.x)); let l = dot(c, vec3f(0.2126, 0.7152, 0.0722)); c = l + U.e.y * (c - l);
  c = o * c;
  return clamp(c, vec3f(0), vec3f(1));
}
fn hs(p: vec2u, f: u32) -> f32 { var s = (p.x * 1973u + p.y * 9277u + f * 26699u) * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return f32(((w >> 22u) ^ w) >> 8u) / 16777216.0; }
//                                                                                     
fn filmic(x: vec3f) -> vec3f {
  let a = x * (x + 0.0245786) - 0.000090537; let b = x * (0.983729 * x + 0.4329510) + 0.238081;
  return clamp(a / b, vec3f(0), vec3f(1));
}
fn tone(c: vec3f) -> vec3f {
  let base = agx(c);
  if (U.e.w <= 0.0) { return base; }
  let i = mat3x3f(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  let o = mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  var f = clamp(o * filmic(i * (c * 1.25)), vec3f(0), vec3f(1));
  f = select(1.055 * pow(f, vec3f(1.0 / 2.4)) - 0.055, f * 12.92, f < vec3f(0.0031308));
  return mix(base, f, U.e.w);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let p = vec2i(fc.xy); let mx = vec2i(U.b.xy) - 1; let uv = fc.xy / U.b.xy;
  var c = textureLoad(img, p, 0).rgb;
  let nb = (textureLoad(img, clamp(p + vec2i(1, 0), vec2i(0), mx), 0).rgb + textureLoad(img, clamp(p - vec2i(1, 0), vec2i(0), mx), 0).rgb + textureLoad(img, clamp(p + vec2i(0, 1), vec2i(0), mx), 0).rgb + textureLoad(img, clamp(p - vec2i(0, 1), vec2i(0), mx), 0).rgb) * 0.25;
  if (U.c.w > 1.01) { //                                 
    let st = 0.25 / U.b.xy;
    c = 0.25 * (textureSampleLevel(img, s, uv + st, 0).rgb + textureSampleLevel(img, s, uv - st, 0).rgb + textureSampleLevel(img, s, uv + vec2f(st.x, -st.y), 0).rgb + textureSampleLevel(img, s, uv + vec2f(-st.x, st.y), 0).rgb);
    let sp = 1.0 / U.b.xy;
    let nb2 = 0.25 * (textureSampleLevel(img, s, uv + vec2f(sp.x, 0), 0).rgb + textureSampleLevel(img, s, uv - vec2f(sp.x, 0), 0).rgb + textureSampleLevel(img, s, uv + vec2f(0, sp.y), 0).rgb + textureSampleLevel(img, s, uv - vec2f(0, sp.y), 0).rgb);
    c = clamp(c + (c - nb2) * U.b.z, c * 0.6, c * 1.5 + 0.001);
  } else { c = clamp(c + (c - nb) * U.b.z, c * 0.6, c * 1.5 + 0.001); }
  let b = textureSampleLevel(bl, s, uv, 0).rgb / 6.0;
  c = mix(c, b, U.a.y * mix(0.15, 1.0, smoothstep(0.4, 1.6, dot(b, vec3f(0.2126, 0.7152, 0.0722)) * U.a.x))) * U.a.x;
  let q = (uv - 0.5) * vec2f(U.b.x / U.b.y, 1.0);
  if (U.c.z > 0.0) { //                                                       
    let dl = length(q - U.c.xy);
    let dq = (q - U.c.xy);
    let g = 0.6 / (1.0 + dl * dl * 900.0) + 0.07 / (1.0 + dl * dl * 60.0) + 0.004 / (1.0 + dl * dl * 10.0);
    let streak = 0.07 * exp(-abs(dq.y) * 160.0) / (1.0 + dq.x * dq.x * 30.0); //                            
    c += U.d.rgb * (g * vec3f(1.0, 0.93, 0.85) + streak * vec3f(1.0, 0.85, 0.7)) * U.c.z * glare[0].x;
  }
  // split tone: cool shadows, warm highlights
  let lum = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  c *= mix(vec3f(1.0), mix(vec3f(0.9, 0.98, 1.12), vec3f(1.06, 1.0, 0.93), smoothstep(0.03, 0.8, lum)), U.e.z);
  c *= 1.0 - U.a.w * smoothstep(0.3, 1.1, length(q));
  var o = tone(c);
  let f = u32(U.a.z);
  let n = hs(vec2u(p), f) + hs(vec2u(p) + 7u, f + 101u) - 1.0;
  o += n * U.b.w;
  return vec4f(clamp(o, vec3f(0), vec3f(1)), 1);
}`;

export function graded(wgsl) {
  const i = FINAL.indexOf('  // split tone'),
    j = FINAL.indexOf('@fragment fn fs(');
  return lensFinal(
    FINAL.slice(0, j) +
      wgsl +
      '\n' +
      FINAL.slice(j, i) +
      /* wgsl */ `  let o = clamp(of_grade(c, uv, U.e), vec3f(0), vec3f(1));
  let n = (hs(vec2u(p), 0u) + hs(vec2u(p) + vec2u(7u, 13u), 101u) - 1.0) / 255.0;
  return vec4f(o + n * min(vec3f(1), min(o, 1.0 - o) * 255.0), 1);
}`,
  );
}

export const SUNVIS =
  COMMON +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var gD: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> o: array<vec4f>;
@compute @workgroup_size(1) fn sunvis() {
  let z = dot(F.sun.xyz, F.fwd.xyz); var v = 0.0;
  if (z > 0.05) {
    let c = vec2f(dot(F.sun.xyz, F.right.xyz) / z / F.right.w * 0.5 + 0.5, 0.5 - dot(F.sun.xyz, F.up.xyz) / z / F.up.w * 0.5);
    for (var i = 0; i < 16; i++) { let a = f32(i) * 2.39996; let r = sqrt((f32(i) + 0.5) / 16.0) * 0.012;
      let q = clamp(vec2i((c + vec2f(cos(a), sin(a) * 1.7) * r) * F.res.xy), vec2i(0), vec2i(F.res.xy) - 1);
      v += select(0.0, 1.0, textureLoad(gD, q, 0).x > 1e8); }
  }
  o[0] = vec4f(v / 16.0, 0, 0, 0);
}`;
