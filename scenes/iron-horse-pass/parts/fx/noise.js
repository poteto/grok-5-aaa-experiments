//
//
export const NOISE_N = 64;
const WGSL = /*wgsl*/ `
@group(0) @binding(0) var dst: texture_storage_3d<rgba8unorm, write>;
fn hs(c: vec3i, per: i32, sd: u32) -> vec3f {
  let q = vec3u((c % per + per) % per);
  var v = q * vec3u(1664525u, 1013904223u, 2654435769u) + vec3u(sd * 747796405u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(15u);
  return vec3f(v & vec3u(0xffffu)) / 65535.0;
}
fn gn(p: vec3f, per: i32, sd: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var acc = 0.0;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    let g = normalize(hs(i + o, per, sd) * 2.0 - 1.0 + 1e-4);
    let w3 = mix(1.0 - u, u, vec3f(o));
    acc += dot(g, f - vec3f(o)) * w3.x * w3.y * w3.z;
  }
  return acc;
}
fn cell(p: vec3f, per: i32, sd: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); var m = 4.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec3i(x, y, z); let d = vec3f(o) + hs(i + o, per, sd) - f; m = min(m, dot(d, d));
  } } }
  return sqrt(m);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / ${NOISE_N}.0;
  var a = 0.0; var c = 0.0; var amp = 0.5; var per = 4;
  // domain-warped fbm gives folded, fluid-like structure
  let w = vec3f(gn(p * 3.0, 3, 11u), gn(p * 3.0, 3, 12u), gn(p * 3.0, 3, 13u));
  let q = fract(p + w * 0.16 + 1.0);
  for (var o = 0; o < 4; o++) {
    let n = gn(q * f32(per), per, u32(o) + 1u);
    a += amp * n; c += amp * (1.0 - abs(n) * 2.2); amp *= 0.55; per *= 2;
  }
  let b = (1.0 - cell(q * 4.0, 4, 5u)) * 0.6 + (1.0 - cell(q * 8.0, 8, 6u)) * 0.28 + (1.0 - cell(q * 16.0, 16, 7u)) * 0.14;
  let s = gn(p * 2.0, 2, 21u) * 0.7 + gn(p * 4.0, 4, 22u) * 0.35;
  textureStore(dst, id, vec4f(saturate(0.5 + (a - 0.008) * 1.9), saturate(0.5 + (b - 0.12 - 0.365) * 2.0), saturate((c - 0.35) * 1.5), saturate(0.5 + s * 1.5)));
}`;
export async function makeNoise(ctx) {
  const d = ctx.device;
  const tex = d.createTexture({
    size: [NOISE_N, NOISE_N, NOISE_N],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
  });
  const mod = await ctx.shader(WGSL, 'fx-noise');
  const pipe = await d.createComputePipelineAsync({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
  const e = d.createCommandEncoder(),
    p = e.beginComputePass();
  p.setPipeline(pipe);
  p.setBindGroup(
    0,
    d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: tex.createView() }] }),
  );
  p.dispatchWorkgroups(NOISE_N / 4, NOISE_N / 4, NOISE_N / 4);
  p.end();
  d.queue.submit([e.finish()]);
  return tex;
}
