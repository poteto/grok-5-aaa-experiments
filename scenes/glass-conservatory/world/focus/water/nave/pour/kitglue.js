import { OCT } from '../../../../../engine/fx/probes.js';
import { POUR_TONE, POUR_HOST_U } from './host.js';

const MAP =
  POUR_HOST_U +
  POUR_TONE +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> U: HU;
@group(0) @binding(1) var<storage, read> L: array<vec4f, 4>;
fn lm(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn kIn(c: vec3f) -> vec3f { let x = max(c, vec3f(0.0)); if (U.a.x < 0.5) { return x / U.a.y; } return ptIn(x, L[2]); }
fn kOut(c: vec3f) -> vec3f { let x = max(c, vec3f(0.0)); if (U.a.x < 0.5) { return x * U.a.y; } return ptOut(x, L[2]); }
`;

export const KIT_IN =
  MAP +
  /* wgsl */ `
@group(0) @binding(2) var bT: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  return vec4f(min(kIn(textureLoad(bT, vec2i(fc.xy), 0).rgb), vec3f(2000.0)), 1.0);
}`;

export const KIT_ENV =
  OCT +
  MAP.replace(/@group\(0\)/g, '@group(1)') +
  /* wgsl */ `
@group(1) @binding(2) var probeC: texture_2d_array<f32>;
@group(1) @binding(3) var o: texture_storage_2d_array<rgba16float, write>;
fn cubeDir(face: u32, uv: vec2f) -> vec3f {
  let a = uv * 2.0 - 1.0;
  switch face {
    case 0u: { return vec3f(1, -a.y, -a.x); } case 1u: { return vec3f(-1, -a.y, a.x); }
    case 2u: { return vec3f(a.x, 1, a.y); } case 3u: { return vec3f(a.x, -1, -a.y); }
    case 4u: { return vec3f(a.x, -a.y, 1); } default: { return vec3f(-a.x, -a.y, -1); }
  }
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(o).x);
  let d = normalize(cubeDir(g.z, (vec2f(g.xy) + 0.5) / n));
  let c = kIn(textureSampleLevel(probeC, linSamp, octEnc(d), 0, 0.0).rgb * ambGain()) * U.g.x;
  textureStore(o, g.xy, g.z, vec4f(min(c, vec3f(8.0) * select(1.0, U.a.w, U.a.w > 0.0)), 1.0));
}`;

export const KIT_COMP =
  MAP +
  /* wgsl */ `
@group(0) @binding(2) var cT: texture_2d<f32>;
@group(0) @binding(3) var iT: texture_2d<f32>;
@group(0) @binding(4) var bT: texture_2d<f32>;
@group(0) @binding(5) var<uniform> RC: vec4f;
struct FO { @location(0) c: vec4f, @location(1) m: vec4f };
@fragment fn fs(@builtin(position) fc: vec4f) -> FO {
  var o: FO;
  let p = vec2i(fc.xy);
  let c = max(textureLoad(cT, p, 0).rgb, vec3f(0.0));
  let i = max(textureLoad(iT, p, 0).rgb, vec3f(0.0));
  let bg = max(textureLoad(bT, p, 0).rgb, vec3f(0.0));
  let df = abs(c - i);
  let dm = max(max(df.r, df.g), df.b);
  let rel = dm / max(max(lm(c), lm(i)), 0.02);
  if (rel < 0.004) { discard; }
  let a = saturate(rel * U.a.z);
  let e = min(fc.xy - RC.xy, RC.zw - fc.xy);
  let edge = smoothstep(0.0, 6.0, min(e.x, e.y)) * U.b.w;
  var w = max(mix(vec3f(lm(c)), c, U.g.y), vec3f(0.0));
  w = mix(c, w * L[0].rgb, a);
  var full = kOut(w);
  if (U.a.x > 0.5) { full = max(full + (bg - kOut(i)) * (1.0 - a), vec3f(0.0)); }
  full = mix(bg, full, edge);
  o.c = vec4f(min(full, vec3f(1000.0)), 1.0);
  o.m = vec4f(a * U.c.z * edge);
  return o;
}`;
