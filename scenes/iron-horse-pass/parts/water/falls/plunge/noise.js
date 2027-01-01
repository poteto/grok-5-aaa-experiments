export const HASH = /* wgsl */ `
fn pcg3(v0: vec3u) -> vec3u {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v;
}
fn hash3(v: vec3u) -> vec3f { return vec3f(pcg3(v) >> vec3u(8u)) / 16777216.0; }
`;
const N3 =
  HASH +
  /* wgsl */ `
fn h3(i: vec3i, n: vec3i, s: u32) -> vec3f { let w = ((i % n) + n) % n; return hash3(vec3u(w) + vec3u(s * 977u, s * 131u, 7u)); }
fn g3(p: vec3f, n: vec3i, s: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); var r = 0.0;
  for (var k = 0; k < 8; k++) { let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); let gr = normalize(h3(i + o, n, s) - 0.5 + 1e-3);
    let w = mix(1.0 - u, u, vec3f(o)); r += dot(gr, f - vec3f(o)) * w.x * w.y * w.z; }
  return r;
}
fn f3(uv: vec3f, n0: vec3i, oct: i32, s: u32) -> f32 { var r = 0.0; var a = 0.5; var n = n0; var t = 0.0;
  for (var k = 0; k < oct; k++) { r += a * g3(uv * vec3f(n), n, s + u32(k)); t += a; n *= 2; a *= 0.5; } return r / t; }

fn w3(p: vec3f, n: vec3i, s: u32) -> vec3f {
  let i = vec3i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec3i(x, y, z); let h = h3(i + o, n, s); let c = vec3f(o) + 0.1 + 0.8 * h - f; let d = dot(c, c);
    if (d < d1) { d2 = d1; d1 = d; id = fract(h.x * 7.13 + h.y * 3.7); } else if (d < d2) { d2 = d; } } } }
  return vec3f(sqrt(d1), sqrt(d2) - sqrt(d1), id);
}`;
export const VOL =
  N3 +
  /* wgsl */ `
@group(0) @binding(0) var outT: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(outT).x); let uv = (vec3f(g) + 0.5) / n;
  let w = vec3f(f3(uv, vec3i(4), 2, 50u), f3(uv, vec3i(4), 2, 60u), f3(uv, vec3i(4), 2, 70u));
  let q = uv + w * 0.08;
  let a = f3(q, vec3i(4), 5, 1u); let b = f3(q + 0.37, vec3i(6), 4, 11u);
  let c1 = w3(q * 8.0, vec3i(8), 31u); let c2 = w3(q * 16.0 + 0.3, vec3i(16), 32u);
  let cl = (1.0 - smoothstep(0.1, 0.9, c1.x)) * (0.5 + 0.5 * c1.z) * 0.6 + (1.0 - smoothstep(0.1, 0.8, c2.x)) * (0.4 + 0.6 * c2.z) * 0.5;
  var rg = 0.0; var am = 0.5; var m = 4;
  for (var k = 0; k < 4; k++) { let v = 1.0 - abs(g3(q * f32(m) + 0.1, vec3i(m), 40u + u32(k))) * 2.2; rg += am * v * v; m *= 2; am *= 0.5; }
  textureStore(outT, g, saturate(vec4f(a * 2.2 + 0.5, b * 2.2 + 0.5, (cl - 0.42) * 1.6 + 0.5, (rg - 0.5) * 1.8 + 0.5)));
}`;
