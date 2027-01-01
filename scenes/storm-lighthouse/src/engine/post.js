import { EvoPost, EV_CURVE } from '../evo/post.js';

import { fullscreenPipeline, computePipeline, HDR_FORMAT } from './gpu.js';
import { keep, whenReady } from './loader.js';
import { Upscaler } from '../modules/look/upscaler.js';
import { Lens } from './lens.js';
import { alternateChains } from '../modules/speed-post/chains.js';

const TAA = /* wgsl */ `
// #include globals
// #include math
@group(1) @binding(0) var curTex: texture_2d<f32>;
@group(1) @binding(1) var histTex: texture_2d<f32>;
@group(1) @binding(2) var velTex: texture_2d<f32>;
@group(1) @binding(3) var depthTex: texture_depth_2d;
@group(1) @binding(4) var<uniform> taaU: vec4f; //

fn toYCoCg(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0.0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn fromYCoCg(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
fn tonemapW(c: vec3f) -> vec3f { return c / (1.0 + luminance(c)); }
fn untonemapW(c: vec3f) -> vec3f { return c / max(1.0 - luminance(c), 1e-4); }

//
fn sampleHistory(uv: vec2f) -> vec3f {
  let size = frame.resolution.xy;
  let pos = uv * size;
  let tc = floor(pos - 0.5) + 0.5;
  let f = pos - tc;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let tc0 = (tc - 1.0) / size; let tc3 = (tc + 2.0) / size; let tc12 = (tc + w2 / w12) / size;
  var r = textureSampleLevel(histTex, sampClamp, vec2f(tc12.x, tc0.y), 0.0).rgb * (w12.x * w0.y);
  r += textureSampleLevel(histTex, sampClamp, vec2f(tc0.x, tc12.y), 0.0).rgb * (w0.x * w12.y);
  r += textureSampleLevel(histTex, sampClamp, vec2f(tc12.x, tc12.y), 0.0).rgb * (w12.x * w12.y);
  r += textureSampleLevel(histTex, sampClamp, vec2f(tc3.x, tc12.y), 0.0).rgb * (w3.x * w12.y);
  r += textureSampleLevel(histTex, sampClamp, vec2f(tc12.x, tc3.y), 0.0).rgb * (w12.x * w3.y);
  let wsum = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(r / wsum, vec3f(0.0));
}

@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let size = vec2i(frame.resolution.xy);
  //
  var best = px; var bestD = -1.0;
  var m1 = vec3f(0.0); var m2 = vec3f(0.0);
  var c0 = vec3f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = clamp(px + vec2i(x, y), vec2i(0), size - 1);
    let d = textureLoad(depthTex, q, 0);
    if (d > bestD) { bestD = d; best = q; }
    let c = toYCoCg(tonemapW(textureLoad(curTex, q, 0).rgb));
    if (x == 0 && y == 0) { c0 = c; }
    m1 += c; m2 += c * c;
  } }
  let vel = textureLoad(velTex, best, 0).xy;
  let huv = i.uv - vel;
  if (taaU.y > 0.5 || any(huv < vec2f(0.0)) || any(huv > vec2f(1.0))) {
    return vec4f(untonemapW(fromYCoCg(c0)), 1.0);
  }
  let mean = m1 / 9.0;
  let sigma = sqrt(max(m2 / 9.0 - mean * mean, vec3f(0.0)));
  let gam = 1.25;
  let bmin = mean - gam * sigma; let bmax = mean + gam * sigma;
  var h = toYCoCg(tonemapW(sampleHistory(huv)));
  //
  let center = 0.5 * (bmax + bmin); let ext = 0.5 * (bmax - bmin) + 1e-5;
  let off = h - center; let ts = abs(off / ext); let mt = max(ts.x, max(ts.y, ts.z));
  if (mt > 1.0) { h = center + off / mt; }
  let speed = length(vel * frame.resolution.xy);
  let alpha = clamp(taaU.x + speed * 0.01, taaU.x, 0.5);
  let r = mix(h, c0, alpha);
  return vec4f(untonemapW(fromYCoCg(r)), 1.0);
}`;

const BLOOM_DOWN = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> u: vec4f; //
fn karisW(c: vec3f) -> f32 { return 1.0 / (1.0 + 0.15 * dot(c, vec3f(0.2126, 0.7152, 0.0722))); }
fn prefilter(c: vec3f) -> vec3f {
  let br = max(c.r, max(c.g, c.b));
  let knee = u.w * 0.5;
  var soft = clamp(br - u.w + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  let contrib = max(soft, br - u.w) / max(br, 1e-4);
  return min(c * contrib, vec3f(40.0));
}
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let uv = i.uv;
  //
  let t = u.xy * 1.2247;
  var a = textureSampleLevel(src, smp, uv - t, 0.0).rgb;
  var b = textureSampleLevel(src, smp, uv + vec2f(t.x, -t.y), 0.0).rgb;
  var c = textureSampleLevel(src, smp, uv + vec2f(-t.x, t.y), 0.0).rgb;
  var d = textureSampleLevel(src, smp, uv + t, 0.0).rgb;
  if (u.z > 0.5) {
    a = prefilter(a); b = prefilter(b); c = prefilter(c); d = prefilter(d);
    let w = vec4f(karisW(a), karisW(b), karisW(c), karisW(d));
    return vec4f((a * w.x + b * w.y + c * w.z + d * w.w) / (w.x + w.y + w.z + w.w), 1.0);
  }
  return vec4f((a + b + c + d) * 0.25, 1.0);
}`;

const UP_FN = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> u: vec4f; //
fn up(i: FsOut) -> vec4f {
  let t = u.xy * u.z;
  let uv = i.uv;
  //
  let q = t * 0.7071;
  let r = textureSampleLevel(src, smp, uv - q, 0.0).rgb + textureSampleLevel(src, smp, uv + q, 0.0).rgb
        + textureSampleLevel(src, smp, uv + vec2f(q.x, -q.y), 0.0).rgb + textureSampleLevel(src, smp, uv + vec2f(-q.x, q.y), 0.0).rgb;
  return vec4f(r * 0.25, u.w);
}`;
const BLOOM_UP =
  UP_FN +
  /* wgsl */ `
@fragment fn fs(i: FsOut) -> @location(0) vec4f { return up(i); }`;

const GLARE = /* wgsl */ `//
fn glare(uv: vec2f, k: i32) -> vec3f {
  if (lensG[k].z <= 0.0 || lensG[2].z <= 0.0) { return vec3f(0.0); }
  let m = textureLoad(meterTex, vec2i(k, 0), 0).rgb * lensG[2].z;
  let peak = max(m.x, max(m.y, m.z));
  if (peak < 0.02) { return vec3f(0.0); }
  let asp = vec2f(lensG[2].y, 1.0);
  let src = (lensG[k].xy - 0.5) * asp;
  let q = (uv - 0.5) * asp;
  let d = q - src; let r = length(d) + 1e-5;
  let tiny = 2e-4 / (peak * 8.0);
  var g = m * (0.004 / (1.0 + r * r * 400.0));
  let reach = 0.010 * exp(-r * 7.0) / (r * 18.0 + 0.6);
  if (reach * 1.4 > tiny) {
    let th = atan2(d.y, d.x) + 0.3;
    let spike = pow(abs(cos(th * 4.5)), 60.0) + 0.4 * pow(abs(cos(th * 9.0 + 0.2)), 90.0);
    g += m * (spike * reach);
  }
  let streak = 0.006 * exp(-abs(d.y) * 160.0 - abs(d.x) * 3.5);
  g += m * vec3f(0.5, 0.7, 1.0) * streak;
  let lum = dot(m, vec3f(0.3, 0.6, 0.1)) * 0.0005;
  if (0.0005 > tiny && abs(src.y * q.x - src.x * q.y) < 0.13 * (length(src) + 1e-6)) {
    let ks = vec4f(-0.35, -0.7, 0.45, -1.25);
    let rs = vec4f(0.035, 0.08, 0.02, 0.13);
    const ts = array<vec3f, 4>(vec3f(0.5, 1.0, 0.6), vec3f(0.8, 0.5, 1.0), vec3f(1.0, 0.7, 0.4), vec3f(0.4, 0.8, 1.0));
    for (var i = 0; i < 4; i++) {
      let o = q - src * ks[i];
      if (dot(o, o) < rs[i] * rs[i]) {
        let gd = length(o) / rs[i];
        let disc = (1.0 - smoothstep(0.8, 1.0, gd)) * (0.4 + 0.6 * smoothstep(0.3, 0.95, gd));
        g += ts[i] * lum * disc;
      }
    }
  }
  return g;
}`;

const BLOOM_TOP =
  UP_FN +
  /* wgsl */ `
@group(0) @binding(3) var meterTex: texture_2d<f32>;
@group(0) @binding(4) var<uniform> lensG: array<vec4f, 4>;
` +
  GLARE +
  /* wgsl */ `
struct Top { @location(0) b: vec4f, @location(1) g: vec4f };
@fragment fn fs(i: FsOut) -> Top { return Top(up(i), vec4f(glare(i.uv, 0) + glare(i.uv, 1), 0.0)); }`;

const EXPOSURE = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<storage, read_write> state: array<f32, 4>; //
@group(0) @binding(3) var<uniform> u: vec4f; //
@group(0) @binding(4) var<uniform> u2: vec4f; //
var<workgroup> sl: array<f32, 256>;
var<workgroup> sw: array<f32, 256>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
  var s = 0.0; var w = 0.0;
  for (var k = li; k < 4096u; k += 256u) {
    let uv = (vec2f(f32(k % 64u), f32(k / 64u)) + 0.5) / 64.0;
    let c = textureSampleLevel(src, smp, uv, 0.0).rgb;
    let l = dot(c, vec3f(0.2126, 0.7152, 0.0722));
    let cd = length(uv - 0.5) * 1.4;
    let wt = 1.0 - 0.6 * cd * cd;
    s += log2(max(l, 1e-5)) * wt; w += wt;
  }
  sl[li] = s; sw[li] = w;
  workgroupBarrier();
  for (var st = 128u; st > 0u; st >>= 1u) {
    if (li < st) { sl[li] += sl[li + st]; sw[li] += sw[li + st]; }
    workgroupBarrier();
  }
  if (li == 0u) {
    let avg = exp2(sl[0] / sw[0]);
    var tgt = clamp(u.y / avg, u.z, u.w) * exp2(u2.w);
    if (u2.z > 0.0) { tgt = u2.z; }
    if (state[2] < 0.5 || u2.y > 0.5) { state[0] = tgt; state[2] = 1.0; }
    else { state[0] = exp2(mix(log2(state[0]), log2(tgt), 1.0 - exp(-u.x * u2.x))); }
    state[1] = avg;
  }
}`;

const LUT =
  /* wgsl */ `
@group(0) @binding(0) var<uniform> k: array<vec4f, 4>;
@group(0) @binding(1) var dst: texture_storage_3d<rgba16float, write>;
//
fn agxContrast(x: vec3f) -> vec3f {
  let x2 = x * x; let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
fn agx(c: vec3f) -> vec3f {
  let m = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                  0.0784335999999992, 0.878468636469772, 0.0784336,
                  0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  let minEv = -12.47393; let maxEv = 4.026069;
  var v = m * c;
  v = clamp(log2(max(v, vec3f(1e-10))), vec3f(minEv), vec3f(maxEv));
  v = (v - minEv) / (maxEv - minEv);
  return agxContrast(v);
}
fn agxEotf(v: vec3f) -> vec3f {
  let m = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                  -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                  -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  return m * v;
}
fn agxLook(v: vec3f, sat: f32, power: f32) -> vec3f {
  let l = dot(v, vec3f(0.2126, 0.7152, 0.0722));
  let p = pow(max(v, vec3f(0.0)), vec3f(power));
  return l + sat * (p - l);
}
` +
  EV_CURVE +
  /* wgsl */ `
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let grade = k[0]; var lensG = array<vec4f, 4>(vec4f(0.0), vec4f(0.0), vec4f(0.0), k[1]);
  let x = vec3f(g) / 63.0;
  var c = (exp2(x * 11.0) - 1.0) / 64.0;
  let y = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  let hi = smoothstep(0.05, 1.2, y);
  if (k[3].x > 0.5) {
    let sp = k[3].y;
    c *= max(mix(vec3f(1.0), mix(vec3f(0.88, 1.0, 1.14), vec3f(1.0, 1.0, 1.0), hi), vec3f(sp)), vec3f(0.1));
    if (k[2].x > 0.5) {
      var q = evCurve(c, i32(k[2].x + 0.5), k[2].y, k[2].z, k[2].w);
      q = clamp(q * (1.0 - k[3].z) + k[3].z, vec3f(0.0), vec3f(1.0));
      textureStore(dst, g, vec4f(q, 1.0)); return;
    }
    c = 0.18 * pow(max(c, vec3f(1e-7)) / 0.18, vec3f(k[2].y));
    let yy = max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 1e-6);
    c *= mix(1.0, pow(max(yy, 0.5) / 0.5, (1.0 - k[2].z) * 0.5), 1.0);
    c = max(mix(vec3f(yy), c, k[2].w), vec3f(0.0));
  }
  let st = lensG[3].x;
  c *= mix(vec3f(1.0), mix(vec3f(0.84, 1.0, 1.18), vec3f(1.06, 1.0, 0.93), hi), st);
  let gx = max(c.g - max(c.r, c.b * 0.95), 0.0);
  c = vec3f(c.r + gx * 0.25, c.g - gx * 0.15, c.b + gx * 0.3);
  var a = agx(c);
  a = agxLook(a, grade.x, grade.y);
  var o = clamp(agxEotf(a), vec3f(0.0), vec3f(1.0));
  let s = o * o * (3.0 - 2.0 * o);
  o = mix(o, s, lensG[3].y);
  o = o * (1.0 - lensG[3].z) + vec3f(0.85, 0.95, 1.1) * lensG[3].z;
  if (k[3].x > 0.5) { o = clamp(o * (1.0 - k[3].z) + k[3].z, vec3f(0.0), vec3f(1.0)); }
  textureStore(dst, g, vec4f(o, 1.0));
}`;

const FINAL = /* wgsl */ `
@group(0) @binding(0) var hdrTex: texture_2d<f32>;
@group(0) @binding(1) var bloomTex: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var<storage, read> expo: array<f32, 4>;
@group(0) @binding(4) var<uniform> u: vec4f;  //
@group(0) @binding(5) var<uniform> grade: vec4f; //
@group(0) @binding(6) var<uniform> lift: vec4f;
@group(0) @binding(7) var<uniform> gain: vec4f;
@group(0) @binding(8) var<uniform> outInfo: vec4f; //

fn srgbOETF(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}
//
fn agxContrast(x: vec3f) -> vec3f {
  let x2 = x * x; let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
fn agx(c: vec3f) -> vec3f {
  let m = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                  0.0784335999999992, 0.878468636469772, 0.0784336,
                  0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  let minEv = -12.47393; let maxEv = 4.026069;
  var v = m * c;
  v = clamp(log2(max(v, vec3f(1e-10))), vec3f(minEv), vec3f(maxEv));
  v = (v - minEv) / (maxEv - minEv);
  return agxContrast(v);
}
fn agxEotf(v: vec3f) -> vec3f {
  let m = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                  -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                  -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  return m * v;
}
fn agxLook(v: vec3f, sat: f32, power: f32) -> vec3f {
  let l = dot(v, vec3f(0.2126, 0.7152, 0.0722));
  let p = pow(max(v, vec3f(0.0)), vec3f(power));
  return l + sat * (p - l);
}
//
fn acesFit(c: vec3f) -> vec3f {
  let mi = mat3x3f(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  let mo = mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  var v = mi * c;
  let a = v * (v + 0.0245786) - 0.000090537;
  let b = v * (0.983729 * v) + 0.4329510;
  v = mo * (a / b);
  return clamp(v, vec3f(0.0), vec3f(1.0));
}
fn hash(p: vec3f) -> f32 {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.x + q.y) * q.z);
}

@group(0) @binding(11) var lut: texture_3d<f32>;
@group(0) @binding(9) var glareTex: texture_2d<f32>;
@group(0) @binding(10) var<uniform> lensG: array<vec4f, 4>; //

@group(0) @binding(12) var<uniform> ev: array<vec4f, 6>;
@group(0) @binding(13) var evAcc: texture_2d<f32>;
fn evLg(c: vec3f) -> f32 { return log2(max(dot(min(c, vec3f(30.0)), vec3f(0.2126, 0.7152, 0.0722)), 2e-3)); }
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let uv = i.uv;
  var c: vec3f;
  let ca = outInfo.z;
  let cc = uv - 0.5;
  if (ca > 0.0) {
    let d = cc * dot(cc, cc) * ca;
    c = vec3f(textureSampleLevel(hdrTex, smp, uv - d, 0.0).r, textureSampleLevel(hdrTex, smp, uv, 0.0).g, textureSampleLevel(hdrTex, smp, uv + d, 0.0).b);
  } else {
    c = textureSampleLevel(hdrTex, smp, uv, 0.0).rgb;
  }
  if (grade.w > 0.0) {
    let t = 1.0 / vec2f(textureDimensions(hdrTex));
    let n = textureSampleLevel(hdrTex, smp, uv + vec2f(t.x, 0.0), 0.0).rgb + textureSampleLevel(hdrTex, smp, uv - vec2f(t.x, 0.0), 0.0).rgb
          + textureSampleLevel(hdrTex, smp, uv + vec2f(0.0, t.y), 0.0).rgb + textureSampleLevel(hdrTex, smp, uv - vec2f(0.0, t.y), 0.0).rgb;
    c = max(c + (c - n * 0.25) * grade.w, vec3f(0.0));
  }
  if (ev[0].x > 0.5) {
    //
    let l0 = evLg(c);
    let sz = vec2f(textureDimensions(evAcc));
    let pp = uv * sz - 0.5; let b0 = floor(pp); let fr = pp - b0; let mx = vec2i(sz) - 1;
    var gs = 0.0; var ws = 0.0; var ls = 0.0; var lw = 0.0;
    for (var j = 0; j < 4; j++) {
      let o2 = vec2f(f32(j & 1), f32(j >> 1u));
      let s = textureLoad(evAcc, clamp(vec2i(b0 + o2), vec2i(0), mx), 0).rg;
      let bw = mix(1.0 - fr.x, fr.x, o2.x) * mix(1.0 - fr.y, fr.y, o2.y);
      let w = bw * (exp(-abs(s.g - l0) * 3.0) + 0.02);
      gs += s.r * w; ws += w; ls += s.g * bw; lw += bw;
    }
    var g = gs / ws;
    //
    let z0 = l0 - ls / lw;
    g += ev[2].z * 0.8 * z0 * (ev[2].w * 0.5 / (ev[2].w * 0.5 + abs(z0)));
    c *= exp2(clamp(g, -1.6, 1.2)) * ev[1].rgb;
  }
  let b = textureSampleLevel(bloomTex, smp, uv, 0.0).rgb;
  //
  c = mix(c, b, u.x);
  c += vec3f(1.0, 0.28, 0.08) * max(dot(b, vec3f(0.33)) - dot(c, vec3f(0.33)), 0.0) * lensG[2].w;
  c += textureSampleLevel(glareTex, smp, uv, 0.0).rgb;
  c *= expo[0];
  c = c * gain.rgb + lift.rgb * lift.a;
  //
  let f = cc * vec2f(lensG[2].y, 1.0) * 2.0 * max(lensG[2].x, 0.42);
  let c2 = 1.0 / (1.0 + dot(f, f));
  c *= mix(1.0, c2 * c2, u.y);
  var o = textureSampleLevel(lut, smp, (clamp(log2(1.0 + max(c, vec3f(0.0)) * 64.0) / 11.0, vec3f(0.0), vec3f(1.0)) * 63.0 + 0.5) / 64.0, 0.0).rgb;
  let px = floor(uv * outInfo.xy);
  let fi = floor(lensG[3].w);
  let g1 = hash(vec3f(px, fi));
  let g2 = hash(vec3f(px + 71.3, fi + 13.0));
  let gp = floor(px / 1.5);
  let g3 = hash(vec3f(gp + 17.0, fi + 29.0)) - 0.5;
  let tri = (g1 + g2 - 1.0) * 0.7 + g3 * 0.8;
  let lum = dot(o, vec3f(0.2126, 0.7152, 0.0722));
  o += tri * (u.z * (0.35 + 2.2 * lum * (1.0 - lum)) + 1.0 / 255.0);
  o *= outInfo.w;
  return vec4f(clamp(o, vec3f(0.0), vec3f(1.0)), 1.0);
}`;

export const DEFAULT_POST = {
  taaBlend: 0.1,
  bloomStrength: 0.07,
  glare: 1.0,
  halation: 0.12,
  split: 0.8,
  print: 0.35,
  black: 0.012,
  spread: 0.72,
  bloomThreshold: 0.0,
  bloomRadius: 1.0,
  exposureKey: 0.16,
  exposureMin: 0.5,
  exposureMax: 12.0,
  exposureSpeed: 1.5,
  manualExposure: 1.6,
  exposureComp: 0,
  vignette: 0.8,
  grain: 0.014,
  saturation: 1.05,
  contrast: 1.34,
  tonemapper: 0,
  sharpen: 0.2,
  lift: [0.0, 0.0, 0.0, 0.0],
  gain: [0.96, 1.0, 1.08],
  chromaticAberration: 0.0,
};

export class PostChain {
  constructor(engine) {
    this.engine = engine;
    const device = engine.device;
    this.device = device;
    this.settings = { ...DEFAULT_POST };
    this.taaPipe = null;
    keep(
      device,
      this,
      'downPipe',
      fullscreenPipeline(device, null, { label: 'bloomDown', code: BLOOM_DOWN, targets: [HDR_FORMAT], later: true }),
    );
    keep(
      device,
      this,
      'upPipe',
      fullscreenPipeline(device, null, {
        label: 'bloomUp',
        code: BLOOM_UP,
        targets: [
          {
            format: HDR_FORMAT,
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
              alpha: { srcFactor: 'one', dstFactor: 'zero' },
            },
          },
        ],
        later: true,
      }),
    );
    keep(
      device,
      this,
      'topPipe',
      fullscreenPipeline(device, null, {
        label: 'bloomTop',
        code: BLOOM_TOP,
        targets: [
          {
            format: HDR_FORMAT,
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
              alpha: { srcFactor: 'one', dstFactor: 'zero' },
            },
          },
          HDR_FORMAT,
        ],
        later: true,
      }),
    );
    keep(device, this, 'expoPipe', computePipeline(device, null, { label: 'exposure', code: EXPOSURE, later: true }));
    this.expoState = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    keep(device, this, 'lutPipe', computePipeline(device, null, { label: 'gradeLut', code: LUT, later: true }));
    this.lutT = device.createTexture({
      size: [64, 64, 64],
      dimension: '3d',
      format: HDR_FORMAT,
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.lutV = this.lutT.createView();
    this.lutU = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.finalPipes = new Map();
    const format = engine.canvasFormat;
    whenReady(
      device,
      [fullscreenPipeline(device, null, { label: 'final', code: FINAL, targets: [format], later: true })],
      (p) => {
        this.finalPipes.set(format, p);
      },
    );
    this.up = new Upscaler(this);
    this.evo = new EvoPost(this);
    alternateChains(this);
    this.taaU = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.expoU = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.expoU2 = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.finalU = [];
    for (let i = 0; i < 5; i++)
      this.finalU.push(device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    this.histIdx = 0;
    this.lens = new Lens(engine);
    this.lensG = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }
  taaLayout() {
    if (!this._taaLayout) {
      this._taaLayout = this.device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
          { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
          { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
          { binding: 4, visibility: GPUShaderStage.FRAGMENT, buffer: {} },
        ],
      });
    }
    return this._taaLayout;
  }
  finalPipe(format) {
    if (!this.finalPipes.has(format))
      this.finalPipes.set(
        format,
        fullscreenPipeline(this.device, null, { label: 'final', code: FINAL, targets: [format] }),
      );
    return this.finalPipes.get(format);
  }
  resize(w, h, W = w, H = h) {
    const d = this.device;
    if (this.hist && !this.up.on) this.hist.forEach((t) => t.destroy());
    this.up.free();
    if (this.bloom) this.bloom.forEach((b) => b.tex.destroy());
    this.glareT?.destroy();
    this.w = w;
    this.h = h;
    const ups = W > w && H > h;
    if (ups) this.up.resize(w, h, W, H);
    const mk = (label, ww, hh) =>
      d.createTexture({
        label,
        size: [ww, hh],
        format: HDR_FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
      });
    this.hist = ups ? this.up.hist : [mk('taaHist0', w, h), mk('taaHist1', w, h)];
    this.histViews = ups ? this.up.histV : this.hist.map((t) => t.createView());
    this.bloom = [];
    let bw = w >> 1,
      bh = h >> 1;
    for (let i = 0; i < 6 && bw >= 4 && bh >= 4; i++) {
      const tex = mk('bloom' + i, bw, bh);
      this.bloom.push({ tex, view: tex.createView(), w: bw, h: bh });
      bw >>= 1;
      bh >>= 1;
    }
    this.glareT = mk('glare', this.bloom[0]?.w || 1, this.bloom[0]?.h || 1);
    this.glareV = this.glareT.createView();
    this.topBG = null;
    this.bloomU = this.bloom.map(() => [
      d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
    ]);
    this.taaBGs = null;
    this.lens.resize(ups ? W : w, ups ? H : h);
    this.resetHistory = true;
  }
  runTAA(enc, srcView, velView, depthView, frame) {
    const d = this.device;
    const s = this.settings;
    const reset = this.resetHistory || !frame.historyValid || s.taaBlend >= 1;
    if (this.up.on) {
      const v = this.up.resolve(enc, frame, reset);
      this.histIdx = this.up.cur;
      this.resetHistory = false;
      return v;
    }
    if (!this.taaPipe)
      this.taaPipe = fullscreenPipeline(d, this.engine.lib, {
        label: 'taa',
        code: TAA,
        targets: [HDR_FORMAT],
        bindGroupLayouts: [this.engine.globalLayout, this.taaLayout()],
      });
    d.queue.writeBuffer(this.taaU, 0, new Float32Array([this.taaBlendOverride ?? s.taaBlend, reset ? 1 : 0, 0, 0]));
    const out = this.histIdx ^ 1;
    const bg = d.createBindGroup({
      layout: this.taaLayout(),
      entries: [
        { binding: 0, resource: srcView },
        { binding: 1, resource: this.histViews[this.histIdx] },
        { binding: 2, resource: velView },
        { binding: 3, resource: depthView },
        { binding: 4, resource: { buffer: this.taaU } },
      ],
    });
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: this.histViews[out], loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    pass.setPipeline(this.taaPipe);
    pass.setBindGroup(0, this.engine.globalBG);
    pass.setBindGroup(1, bg);
    pass.draw(3);
    pass.end();
    this.histIdx = out;
    this.resetHistory = false;
    return this.histViews[out];
  }
  runBloom(enc, srcView) {
    const d = this.device,
      s = this.settings,
      smp = this.engine.samplers.clamp;
    let prev = srcView,
      pw = this.w,
      ph = this.h;
    this.bloom.forEach((b, i) => {
      d.queue.writeBuffer(this.bloomU[i][0], 0, new Float32Array([1 / pw, 1 / ph, i === 0 ? 1 : 0, s.bloomThreshold]));
      const bg = d.createBindGroup({
        layout: this.downPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: prev },
          { binding: 1, resource: smp },
          { binding: 2, resource: { buffer: this.bloomU[i][0] } },
        ],
      });
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: b.view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      pass.setPipeline(this.downPipe);
      pass.setBindGroup(0, bg);
      pass.draw(3);
      pass.end();
      prev = b.view;
      pw = b.w;
      ph = b.h;
    });
    for (let i = this.bloom.length - 1; i > 0; i--) {
      const src = this.bloom[i],
        dst = this.bloom[i - 1];
      d.queue.writeBuffer(this.bloomU[i][1], 0, new Float32Array([1 / src.w, 1 / src.h, s.bloomRadius, s.spread]));
      if (i === 1) {
        this.writeLensG();
        this.topBG ||= d.createBindGroup({
          layout: this.topPipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: src.view },
            { binding: 1, resource: smp },
            { binding: 2, resource: { buffer: this.bloomU[i][1] } },
            { binding: 3, resource: this.lens.v.meter },
            { binding: 4, resource: { buffer: this.lensG } },
          ],
        });
        const pass = enc.beginRenderPass({
          colorAttachments: [
            { view: dst.view, loadOp: 'load', storeOp: 'store' },
            { view: this.glareV, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
          ],
        });
        pass.setPipeline(this.topPipe);
        pass.setBindGroup(0, this.topBG);
        pass.draw(3);
        pass.end();
        continue;
      }
      const bg = d.createBindGroup({
        layout: this.upPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: src.view },
          { binding: 1, resource: smp },
          { binding: 2, resource: { buffer: this.bloomU[i][1] } },
        ],
      });
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: dst.view, loadOp: 'load', storeOp: 'store' }] });
      pass.setPipeline(this.upPipe);
      pass.setBindGroup(0, bg);
      pass.draw(3);
      pass.end();
    }
    return this.bloom[0].view;
  }
  runExposure(enc, srcView, dt, reset) {
    const d = this.device,
      s = this.settings;
    if (s.manualExposure > 0 && this.expoNow !== -1) {
      const tgt = s.manualExposure;
      this.expoNow =
        !this.expoNow || reset
          ? tgt
          : 2 **
            (Math.log2(this.expoNow) +
              (Math.log2(tgt) - Math.log2(this.expoNow)) * (1 - Math.exp(-dt * s.exposureSpeed)));
      const v = Math.fround(this.expoNow);
      if (v !== this.expoSent) {
        this.expoSent = v;
        d.queue.writeBuffer(this.expoState, 0, new Float32Array([v, 0, 1, 0]));
      }
      return;
    }
    this.expoNow = -1;
    d.queue.writeBuffer(this.expoU, 0, new Float32Array([dt, s.exposureKey, s.exposureMin, s.exposureMax]));
    d.queue.writeBuffer(
      this.expoU2,
      0,
      new Float32Array([s.exposureSpeed, reset ? 1 : 0, s.manualExposure, s.exposureComp]),
    );
    const bg = d.createBindGroup({
      layout: this.expoPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: srcView },
        { binding: 1, resource: this.engine.samplers.clamp },
        { binding: 2, resource: { buffer: this.expoState } },
        { binding: 3, resource: { buffer: this.expoU } },
        { binding: 4, resource: { buffer: this.expoU2 } },
      ],
    });
    const cp = enc.beginComputePass();
    cp.setPipeline(this.expoPipe);
    cp.setBindGroup(0, bg);
    cp.dispatchWorkgroups(1);
    cp.end();
  }
  writeLensG() {
    const s = this.settings,
      V = this.engine.frame.views,
      on = this.engine.off.has('lens') ? 0 : 1;
    const S = this.lens.sources || [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    this.device.queue.writeBuffer(
      this.lensG,
      0,
      new Float32Array([
        ...S[0],
        ...S[1],
        V.camRight[3],
        V.camUp[3],
        s.glare * on,
        s.halation * on,
        s.split * on,
        s.print * on,
        s.black * on,
        Math.floor(V.camPos[3] * 24),
      ]),
    );
  }
  runFinal(enc, hdrView, bloomView, outView, outFormat, outW, outH, frameIdx, fade = 1) {
    const d = this.device,
      s = this.settings,
      on = this.engine.off.has('lens') ? 0 : 1;
    this.writeLensG();
    const EP = this.evo.on ? this.engine.evo.P : null;
    const lk = [
      s.saturation,
      s.contrast,
      0,
      0,
      s.split * on,
      s.print * on,
      s.black * on,
      0,
      ...(EP ? [EP.curve, EP.slope, EP.shoulder, EP.sat, 1, EP.split, EP.toe, 0] : [0, 0, 0, 0, 0, 0, 0, 0]),
    ];
    this.evo.writeFinal();
    if (!this.lutK || lk.some((v, i) => v !== this.lutK[i])) {
      this.lutK = lk;
      d.queue.writeBuffer(this.lutU, 0, new Float32Array(lk));
      this.lutBG ||= d.createBindGroup({
        layout: this.lutPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.lutU } },
          { binding: 1, resource: this.lutV },
        ],
      });
      const cp = enc.beginComputePass({ label: 'gradeLut' });
      cp.setPipeline(this.lutPipe);
      cp.setBindGroup(0, this.lutBG);
      cp.dispatchWorkgroups(16, 16, 16);
      cp.end();
    }
    const vals = [
      [on ? s.bloomStrength : 0.02, s.vignette * on, s.grain * on + 0.004, frameIdx],
      [s.saturation, s.contrast, s.tonemapper, this.up.on ? 0 : s.sharpen],
      s.lift,
      [...s.gain, 1],
      [outW, outH, s.chromaticAberration * on, fade],
    ];
    vals.forEach((v, i) => d.queue.writeBuffer(this.finalU[i], 0, new Float32Array(v)));
    const pipe = this.finalPipe(outFormat);
    const bg = d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: hdrView },
        { binding: 1, resource: bloomView },
        { binding: 2, resource: this.engine.samplers.clamp },
        { binding: 3, resource: { buffer: this.expoState } },
        ...this.finalU.map((b, i) => ({ binding: 4 + i, resource: { buffer: b } })),
        { binding: 9, resource: this.glareV },
        { binding: 10, resource: { buffer: this.lensG } },
        { binding: 11, resource: this.lutV },
        { binding: 12, resource: { buffer: this.evo.fu } },
        { binding: 13, resource: this.evo.ac[0] },
      ],
    });
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: outView, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, bg);
    pass.draw(3);
    pass.end();
  }
}
