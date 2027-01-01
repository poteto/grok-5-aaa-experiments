import { OCT } from '../../../../../engine/fx/probes.js';

export const POUR_TONE = /* wgsl */ `
fn ptAces(x: vec3f) -> vec3f {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}
fn ptAcesInv(y0: vec3f) -> vec3f {
  let y = min(y0, vec3f(0.97)); let a = 2.51 - 2.43 * y; let b = 0.03 - 0.59 * y;
  return (-b + sqrt(b * b + 0.56 * a * y)) / (2.0 * a);
}
fn ptCurve(c: vec3f, k: f32) -> vec3f {
  let x = log2(max(c, vec3f(1e-6)) / 0.18); let p = 0.47;
  let up = p + (1.0 - p) * (1.0 - pow(1.0 - clamp(x / 5.0, vec3f(0.0), vec3f(1.0)), vec3f(k * 5.0 / (1.0 - p))));
  let dn = p * pow(1.0 - clamp(-x / 8.0, vec3f(0.0), vec3f(1.0)), vec3f(k * 8.0 / p));
  return select(dn, up, x >= vec3f(0.0));
}
fn ptCurveInv(o: vec3f, k: f32) -> vec3f {
  let p = 0.47;
  let up = 5.0 * (1.0 - pow(1.0 - clamp((o - p) / (1.0 - p), vec3f(0.0), vec3f(0.98)), vec3f((1.0 - p) / (k * 5.0))));
  let dn = -8.0 * (1.0 - pow(clamp(o / p, vec3f(0.002), vec3f(1.0)), vec3f(p / (k * 8.0))));
  return 0.18 * exp2(select(dn, up, o >= vec3f(p)));
}

const PT_LO = 0.0; const PT_G = 1.0;
fn ptShow(w: vec3f, T: vec4f) -> vec3f {
  let s = pow(ptAces(max(w, vec3f(0.0)) * T.x), vec3f(1.0 / 2.2)); return pow(s, vec3f(PT_G)) * T.y;
}
fn ptHide(s: vec3f, T: vec4f) -> vec3f { return pow(pow(max(s, vec3f(0.0)) / T.y, vec3f(1.0 / PT_G)), vec3f(2.2)); }
fn ptOut(w: vec3f, T: vec4f) -> vec3f { return ptCurveInv(ptShow(w, T), T.w) / T.z; }
fn ptIn(c: vec3f, T: vec4f) -> vec3f { return ptAcesInv(ptHide(ptCurve(c * T.z, T.w), T)) / T.x; }
`;

export const POUR_HOST_U = `struct HU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, g: vec4f, h: vec4f };\n`;

export const POUR_LIGHT =
  OCT +
  POUR_HOST_U +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> U: HU;
@group(1) @binding(1) var probeC: texture_2d_array<f32>;
@group(1) @binding(2) var<storage, read_write> O: array<vec4f, 4>;
@group(1) @binding(3) var meter: texture_2d<f32>;
fn envL(d: vec3f) -> vec3f { return textureSampleLevel(probeC, linSamp, octEnc(normalize(d)), 0, 4.0).rgb * ambGain(); }
@compute @workgroup_size(1) fn main() {
  var amb = vec3f(0.0); var vis = 0.0;
  for (var i = 0; i < 6; i++) {
    let p = mix(U.d.xyz, U.e.xyz, f32(i) / 5.0);
    amb += probeAmbientMean(p).rgb / 6.0;
    vis += ssvQuick(p) * dynShadow(p + F.sunDir.xyz * 0.03) / 6.0;
  }
  let wide = 0.5 * (envL(vec3f(0.0, 1.0, 0.0)) + 0.25 * (envL(vec3f(1.0, 1.2, 0.0)) + envL(vec3f(-1.0, 1.2, 0.0)) + envL(vec3f(0.0, 1.2, 1.0)) + envL(vec3f(0.0, 1.2, -1.0))));
  let sun = F.sunColor.rgb * F.skyHorizon.rgb / 3.14159;
  let lit = mix(amb, wide, 0.5) + sun * vis * U.c.w;
  let l = max(luma(lit), 1e-3);
  let X = max(U.b.z * textureLoad(meter, vec2i(0), 0).r, 0.05);
  let follow = pow(clamp(l * X / 1.95, 0.25, 4.0), 1.0 - U.e.w);
  let tint = mix(vec3f(1.0), lit / l, U.c.y) * vec3f(1.0 + U.d.w, 1.0, 1.0 - U.d.w);
  let T = vec4f(U.b.x * follow, U.b.y, X, U.c.x);
  O[0] = vec4f(tint, vis);
  O[1] = vec4f(U.h.z, U.h.w, 1.0, U.g.x);
  O[2] = T;
  O[3] = vec4f(l, X, follow, 0.0);
}`;

export const POUR_MIPA = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (g.x >= d.x || g.y >= d.y) { return; }
  let p = vec2i(g.xy) * 2; let l = i32(g.z);
  textureStore(dst, g.xy, l, 0.25 * (textureLoad(src, p, l, 0) + textureLoad(src, p + vec2i(1, 0), l, 0) + textureLoad(src, p + vec2i(0, 1), l, 0) + textureLoad(src, p + vec2i(1, 1), l, 0)));
}`;

export const POUR_PLUNGE = /* wgsl */ `
struct CU { a: vec4f, b: vec4f, c: vec4f };
@group(0) @binding(0) var<uniform> U: CU;
@group(0) @binding(1) var RT: texture_2d<f32>;
@group(0) @binding(2) var PT: texture_2d<f32>;
@group(0) @binding(3) var LS: sampler;
@group(0) @binding(4) var O: texture_storage_3d<rgba8unorm, write>;

fn enc(v: vec2f) -> vec2f { return (clamp(v, vec2f(-1.0), vec2f(1.0)) * 127.0 + 128.0) / 255.0; }
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) g: vec3u) {
  let x = i32(g.x); let y = i32(g.y); let z = i32(g.z);
  if (x >= 136 || y >= 80) { return; }
  if (x < 96) {
    if (z > 1 || x >= 80) { return; }
    let q = ((vec2f(f32(x), f32(y)) + 0.5) / 80.0 - 0.5) * U.b.z;
    // pond field axes are the solve frame's x and z: heavy (q.y, -q.x)
    let h = U.a.xy + vec2f(q.y, -q.x);
    let uv = (h - U.a.zw) * U.b.x;
    let r = length(q) / (U.b.z * 0.5);
    let w = 1.0 - smoothstep(0.55, 1.0, r);
    if (z == 1) { textureStore(O, vec3i(x, y, 1), vec4f(enc(vec2f(0.0)), 0.0, 1.0)); return; }
    let s = textureSampleLevel(RT, LS, uv, 0.0).xy;
    var k = vec2f(-s.y, s.x) * U.b.y; k *= inverseSqrt(1.0 + dot(k, k) * 6.0);
    textureStore(O, vec3i(x, y, 0), vec4f(enc(k * w), 0.0, 1.0)); return;
  }
  if (y >= 40) { return; }
  let u = (vec3f(f32(x - 96), f32(z), f32(y)) + 0.5) / vec3f(40.0, 12.0, 40.0);
  let q = (u.xz - 0.5) * U.c.x;
  let cl = textureSampleLevel(PT, LS, (U.a.xy + vec2f(q.y, -q.x) - U.a.zw) * U.b.x, 0.0).z;
  let o = cl * U.b.w * (1.0 - smoothstep(0.3, 0.5, length(u.xz - 0.5))) * (1.0 - u.y);
  textureStore(O, vec3i(x, y, z), vec4f(sqrt(saturate(o / 1.5)), 0.0, 0.0, 1.0));
}`;
