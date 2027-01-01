import { COMMON } from './common.js';

export const BLOOM_DOWN_WGSL =
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var src: texture_2d<f32>;
@group(1) @binding(1) var<uniform> U: PostU;
@group(1) @binding(2) var<uniform> L: vec4f; // x = first level flag
fn karis(c: vec3f) -> f32 { return 1.0 / (1.0 + luma(c) * U.a.x); }
// soft ceiling on what feeds the bloom, so the sun and its glare do not wash out the frame
fn s(uv: vec2f) -> vec3f {
  let c = min(sanitize(textureSampleLevel(src, linearSmp, uv, 0.0).rgb), vec3f(4000.0));
  if (L.x < 0.5) { return c; }
  let l = luma(c) * U.a.x;
  return c / (1.0 + max(l - 4.0, 0.0) * 0.25);
}
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(src));
  let uv = i.uv;
  // 4 bilinear taps covering a 4x4 footprint + center (dual-filter downsample)
  let d = s(uv + t * vec2f(-1, -1)); let e = s(uv + t * vec2f(1, -1));
  let j = s(uv + t * vec2f(-1, 1));  let k = s(uv + t * vec2f(1, 1));
  let g = s(uv);
  if (L.x > 0.5) {
    // Karis-weighted to suppress fireflies before they spread
    let wd = karis(d); let we = karis(e); let wj = karis(j); let wk = karis(k); let wg = karis(g) * 2.0;
    return vec4f((d * wd + e * we + j * wj + k * wk + g * wg) / (wd + we + wj + wk + wg), 1.0);
  }
  return vec4f((d + e + j + k) * 0.125 + g * 0.5, 1.0);
}`;

export const BLOOM_UP_WGSL =
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var src: texture_2d<f32>;
@group(1) @binding(1) var<uniform> U: PostU;
@group(1) @binding(2) var<uniform> L: vec4f; // x = weight of this (lower) level
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(src)) * L.y;
  let uv = i.uv;
  // 4-tap bilinear tent (equivalent to a 3x3 tent at half-texel offsets)
  var c = textureSampleLevel(src, linearSmp, uv + t * vec2f(-0.5, -0.5), 0.0).rgb;
  c += textureSampleLevel(src, linearSmp, uv + t * vec2f(0.5, -0.5), 0.0).rgb;
  c += textureSampleLevel(src, linearSmp, uv + t * vec2f(-0.5, 0.5), 0.0).rgb;
  c += textureSampleLevel(src, linearSmp, uv + t * vec2f(0.5, 0.5), 0.0).rgb;
  return vec4f(c * 0.25 * L.x, L.x);
}`;

export const SUNVIS_WGSL =
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var depthTex: texture_depth_2d;
@group(1) @binding(1) var colTex: texture_2d<f32>;
@group(1) @binding(2) var<uniform> U: PostU;
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  if (U.e.z <= 0.0) { return vec4f(0.0); }
  let dim = vec2f(textureDimensions(depthTex));
  let suv = clamp(U.e.xy, vec2f(0.02), vec2f(0.98));
  let off = length(U.e.xy - suv);
  let r = (0.015 + min(off, 1.0) * 0.08) * dim.y;
  var vis = 0.0;
  for (var k = 0; k < 32; k++) {
    let a = f32(k) * 2.39996;
    let rr = sqrt((f32(k) + 0.5) / 32.0) * r;
    let q = vec2i(clamp(suv * dim + vec2f(cos(a), sin(a)) * rr, vec2f(0.0), dim - 1.0));
    vis += select(0.0, 1.0, textureLoad(depthTex, q, 0) <= 0.0);
  }
  return vec4f(vis / 32.0 * U.e.z, 0.0, 0.0, 1.0);
}`;
