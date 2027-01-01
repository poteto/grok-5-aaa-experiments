export const NOISE_N = 512;
export const NOISE = /* wgsl */ `
@group(0) @binding(0) var dst: texture_storage_2d<rgba16float, write>;
fn hsh(c: vec2i, n: i32, s: u32) -> vec3f {
  let w = ((c % n) + n) % n;
  var v = vec3u(u32(w.x), u32(w.y), s * 7919u + 13u) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777216.0;
}
fn gr(c: vec2i, o: vec2i, n: i32, f: vec2f, s: u32) -> f32 {
  let a = hsh(c + o, n, s).x * 6.2831853; return dot(vec2f(cos(a), sin(a)), f - vec2f(o));
}
fn per(uv: vec2f, n: i32, s: u32) -> f32 {
  let p = uv * f32(n); let c = vec2i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(gr(c, vec2i(0, 0), n, f, s), gr(c, vec2i(1, 0), n, f, s), u.x), mix(gr(c, vec2i(0, 1), n, f, s), gr(c, vec2i(1, 1), n, f, s), u.x), u.y);
}
fn fbm(uv: vec2f, n0: i32, oct: i32, s: u32) -> f32 {
  var a = 0.5; var n = n0; var r = 0.0; var t = 0.0;
  for (var k = 0; k < oct; k++) {
    r += a * per(uv, n, s + u32(k)); t += a; a *= 0.55; n *= 2;
  }
  return r / t;
}
fn cells(uv: vec2f, n: i32, s: u32) -> f32 {
  let p = uv * f32(n); let c = vec2i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let o = vec2i(i, j); let d = length(vec2f(o) + 0.1 + 0.8 * hsh(c + o, n, s).xy - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
  }
  return d2 - d1;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / ${NOISE_N}.0;
  let w = vec2f(fbm(uv, 4, 3, 1u), fbm(uv, 4, 3, 11u));
  let r = fbm(uv, 4, 5, 21u) * 2.2 + 0.5;
  let gg = fbm(uv + w * 0.18, 6, 5, 31u) * 2.2 + 0.5;
  let b = 1.0 - smoothstep(0.0, 0.35, cells(uv + w * 0.05, 24, 41u));
  let a = fbm(uv, 16, 4, 51u) * 2.2 + 0.5;
  textureStore(dst, g.xy, vec4f(r, gg, b, a));
}`;
export const MIP1 = /* wgsl */ `
@group(0) @binding(0) var s: texture_2d<f32>;
@group(0) @binding(1) var d: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dm = textureDimensions(d); if (g.x >= dm.x || g.y >= dm.y) { return; } let p = vec2i(g.xy) * 2;
  textureStore(d, g.xy, 0.25 * (textureLoad(s, p, 0) + textureLoad(s, p + vec2i(1, 0), 0) + textureLoad(s, p + vec2i(0, 1), 0) + textureLoad(s, p + vec2i(1, 1), 0)));
}`;
