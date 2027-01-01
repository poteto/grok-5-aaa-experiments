import { shader } from '../../engine/gpu.js';

export function buildNoise3D(device, seed = 1) {
  const N = 64;
  const tex = device.createTexture({
    size: [N, N, N],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    label: 'mistNoise',
  });
  const mod = shader(
    device,
    /* wgsl */ `
@group(0) @binding(0) var outT: texture_storage_3d<rgba8unorm, write>;
fn hu(x: u32) -> u32 { var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v; }
fn h3(p: vec3i, per: i32, s: u32) -> vec3f {
  let q = vec3u(((p % per) + per) % per);
  let a = hu(q.x + hu(q.y + hu(q.z + s * 7919u + ${seed >>> 0}u)));
  let b = hu(a); let c = hu(b);
  return vec3f(f32(a & 0xffffu), f32(b & 0xffffu), f32(c & 0xffffu)) / 65535.0;
}
fn vnoise(x: vec3f, per: i32, s: u32) -> f32 {
  let i = vec3i(floor(x)); let f = fract(x); let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(h3(i, per, s).x, h3(i + vec3i(1, 0, 0), per, s).x, u.x), mix(h3(i + vec3i(0, 1, 0), per, s).x, h3(i + vec3i(1, 1, 0), per, s).x, u.x), u.y);
  let b = mix(mix(h3(i + vec3i(0, 0, 1), per, s).x, h3(i + vec3i(1, 0, 1), per, s).x, u.x), mix(h3(i + vec3i(0, 1, 1), per, s).x, h3(i + vec3i(1, 1, 1), per, s).x, u.x), u.y);
  return mix(a, b, u.z);
}
fn worley(x: vec3f, per: i32, s: u32) -> f32 {
  let i = vec3i(floor(x)); let f = fract(x);
  var d = 1.0;
  for (var k = -1; k <= 1; k++) { for (var j = -1; j <= 1; j++) { for (var l = -1; l <= 1; l++) {
    let o = vec3i(l, j, k);
    let c = vec3f(o) + h3(i + o, per, s) - f;
    d = min(d, dot(c, c));
  } } }
  return sqrt(d);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uvw = (vec3f(g) + 0.5) / f32(${N});
  var f = 0.0; var amp = 0.5; var per = 4; var norm = 0.0;
  for (var o = 0; o < 4; o++) { f += amp * vnoise(uvw * f32(per), per, u32(o)); norm += amp; amp *= 0.5; per *= 2; }
  f /= norm;
  let w = 1.0 - worley(uvw * 6.0, 6, 11u);
  let w2 = 1.0 - worley(uvw * 12.0, 12, 17u);
  let pw = clamp(f * 0.6 + (w * 0.65 + w2 * 0.35) * 0.6 - 0.1, 0.0, 1.0);
  var f2 = 0.0; amp = 0.5; per = 8; norm = 0.0;
  for (var o = 0; o < 3; o++) { f2 += amp * vnoise(uvw * f32(per), per, u32(o) + 40u); norm += amp; amp *= 0.5; per *= 2; }
  textureStore(outT, g, vec4f(f, pw, f2 / norm, w));
}`,
    'mistNoise',
  );
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
  const bg = device.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: tex.createView() }],
  });
  const enc = device.createCommandEncoder();
  const p = enc.beginComputePass();
  p.setPipeline(pipe);
  p.setBindGroup(0, bg);
  p.dispatchWorkgroups(N / 4, N / 4, N / 4);
  p.end();
  device.queue.submit([enc.finish()]);
  return tex;
}
